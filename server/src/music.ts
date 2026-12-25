import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import type { PreviewSource, PublicSong, SongPreviewView } from '../../shared/types';

// ---------------------------------------------------------------------------
// Şarkı kayıtları (arama sonuçları + seçilen şarkılar burada tutulur)
// ---------------------------------------------------------------------------

export interface SongRecord {
  key: string;
  title: string;
  artist: string;
  artwork: string | null;
  durationSec: number;
  /** Upstream (ham) önizleme adresleri. İstemciye asla doğrudan verilmez. */
  previews: Partial<Record<PreviewSource, string>>;
  appleMusicUrl: string | null;
  deezerUrl: string | null;
}

const SONG_STORE_MAX = 4000;
const SONG_TTL_MS = 12 * 60 * 60 * 1000;
const songStore = new Map<string, { rec: SongRecord; at: number }>();

export function putSongRecord(rec: SongRecord): void {
  songStore.delete(rec.key);
  songStore.set(rec.key, { rec, at: Date.now() });
  while (songStore.size > SONG_STORE_MAX) {
    const first = songStore.keys().next().value;
    if (first === undefined) break;
    songStore.delete(first);
  }
}

export function getSongRecord(key: string): SongRecord | null {
  const entry = songStore.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > SONG_TTL_MS) {
    songStore.delete(key);
    return null;
  }
  // LRU: son kullanılan sona
  songStore.delete(key);
  songStore.set(key, entry);
  return entry.rec;
}

// ---------------------------------------------------------------------------
// İmzalı ses proxy adresleri
// ---------------------------------------------------------------------------

const AUDIO_SECRET = process.env.AUDIO_SECRET || randomBytes(32).toString('hex');
const AUDIO_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

export function isAllowedAudioUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return h === 'audio-ssl.itunes.apple.com' || h.endsWith('.itunes.apple.com') || h.endsWith('.dzcdn.net');
  } catch {
    return false;
  }
}

// Aynı ses adresi için imzalı token'ı önbellekle: her durum yayınında adres değişmesin
// (istemcilerde gereksiz yeniden yüklemeyi / sesin baştan başlamasını önler).
const signedCache = new Map<string, { url: string; exp: number }>();
const SIGNED_CACHE_MAX = 3000;
const SIGNED_REUSE_MARGIN_MS = 60 * 60 * 1000; // en az 1 saat geçerliliği kaldıysa aynı token kullanılır

export function signAudioUrl(raw: string, now = Date.now()): string {
  const cached = signedCache.get(raw);
  if (cached && cached.exp - now > SIGNED_REUSE_MARGIN_MS) return cached.url;
  const exp = now + AUDIO_TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ u: raw, e: exp })).toString('base64url');
  const sig = createHmac('sha256', AUDIO_SECRET).update(payload).digest('base64url');
  const url = `/api/audio?t=${payload}.${sig}`;
  signedCache.delete(raw);
  signedCache.set(raw, { url, exp });
  while (signedCache.size > SIGNED_CACHE_MAX) {
    const first = signedCache.keys().next().value;
    if (first === undefined) break;
    signedCache.delete(first);
  }
  return url;
}

export function verifyAudioToken(token: string): string | null {
  if (typeof token !== 'string' || token.length < 8 || token.length > 4096) return null;
  const idx = token.lastIndexOf('.');
  if (idx <= 0) return null;
  const payload = token.slice(0, idx);
  const sig = token.slice(idx + 1);
  const expected = createHmac('sha256', AUDIO_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { u?: unknown; e?: unknown };
    if (typeof data.u !== 'string' || typeof data.e !== 'number' || data.e < Date.now()) return null;
    return isAllowedAudioUrl(data.u) ? data.u : null;
  } catch {
    return null;
  }
}

export function toPublicSong(rec: SongRecord): PublicSong {
  const previews: SongPreviewView[] = [];
  for (const source of ['itunes', 'deezer'] as const) {
    const raw = rec.previews[source];
    if (raw && isAllowedAudioUrl(raw)) previews.push({ source, url: signAudioUrl(raw) });
  }
  return {
    key: rec.key,
    title: rec.title,
    artist: rec.artist,
    artwork: rec.artwork,
    durationSec: rec.durationSec,
    previews,
    appleMusicUrl: rec.appleMusicUrl,
    deezerUrl: rec.deezerUrl,
  };
}

// ---------------------------------------------------------------------------
// Arama: iTunes (birincil) + Deezer (ikincil / yedek kesit)
// ---------------------------------------------------------------------------

interface ITunesItem {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  artistName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
  trackViewUrl?: string;
}

interface DeezerItem {
  id?: number;
  title?: string;
  duration?: number;
  preview?: string;
  link?: string;
  artist?: { name?: string };
  album?: { cover_medium?: string; cover_big?: string };
}

const SEARCH_TTL_MS = 10 * 60 * 1000;
const SEARCH_CACHE_MAX = 150;
const searchCache = new Map<string, { at: number; records: SongRecord[] }>();

function normalizeText(s: string): string {
  return s
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[’'`´]/g, '')
    .replace(/&/g, ' ve ')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\b(feat|ft|featuring)\b.*$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function artistsMatch(a: string, b: string): boolean {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

async function fetchItunes(query: string): Promise<ITunesItem[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=20&country=TR`;
  const res = await fetch(url, { signal: AbortSignal.timeout(7000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`iTunes HTTP ${res.status}`);
  const data = (await res.json()) as { results?: ITunesItem[] };
  return Array.isArray(data.results) ? data.results : [];
}

async function fetchDeezer(query: string): Promise<DeezerItem[]> {
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=20`;
  const res = await fetch(url, { signal: AbortSignal.timeout(7000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Deezer HTTP ${res.status}`);
  const data = (await res.json()) as { data?: DeezerItem[] };
  return Array.isArray(data.data) ? data.data : [];
}

function mergeResults(itunes: ITunesItem[], deezer: DeezerItem[]): SongRecord[] {
  const records: SongRecord[] = [];
  const seen = new Set<string>();

  for (const it of itunes) {
    if (it.kind !== 'song' || !it.trackName || !it.artistName || !it.previewUrl || !it.trackId) continue;
    if (!isAllowedAudioUrl(it.previewUrl)) continue;
    const k = `${normalizeText(it.trackName)}|${normalizeText(it.artistName)}`;
    if (!k || seen.has(k)) continue;
    seen.add(k);
    records.push({
      key: `itunes:${it.trackId}`,
      title: it.trackName,
      artist: it.artistName,
      artwork: it.artworkUrl100 ? it.artworkUrl100.replace('100x100bb', '300x300bb') : null,
      durationSec: Math.round((it.trackTimeMillis ?? 0) / 1000),
      previews: { itunes: it.previewUrl },
      appleMusicUrl: it.trackViewUrl ?? null,
      deezerUrl: null,
    });
    if (records.length >= 14) break;
  }

  let deezerOnly = 0;
  for (const dz of deezer) {
    if (!dz.title || !dz.artist?.name || !dz.preview || !isAllowedAudioUrl(dz.preview)) continue;
    if (deezerOnly >= 10) break;
    const tKey = normalizeText(dz.title);
    const match = records.find((r) => normalizeText(r.title) === tKey && artistsMatch(r.artist, dz.artist!.name!) && !r.previews.deezer);
    if (match) {
      match.previews.deezer = dz.preview;
      if (!match.deezerUrl && dz.link) match.deezerUrl = dz.link;
      continue;
    }
    if (records.length >= 18) continue;
    const k = `${tKey}|${normalizeText(dz.artist.name)}`;
    if (!tKey || seen.has(k)) continue;
    seen.add(k);
    records.push({
      key: `deezer:${dz.id}`,
      title: dz.title,
      artist: dz.artist.name,
      artwork: dz.album?.cover_big ?? dz.album?.cover_medium ?? null,
      durationSec: dz.duration ?? 0,
      previews: { deezer: dz.preview },
      appleMusicUrl: null,
      deezerUrl: dz.link ?? null,
    });
    deezerOnly++;
  }

  return records.filter((r) => r.previews.itunes || r.previews.deezer).slice(0, 12);
}

export async function searchSongs(query: string): Promise<PublicSong[]> {
  const raw = query.trim().slice(0, 80);
  const cacheKey = raw.toLocaleLowerCase('tr-TR');
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < SEARCH_TTL_MS) {
    return cached.records.map(toPublicSong);
  }

  const [itRes, dzRes] = await Promise.allSettled([fetchItunes(raw), fetchDeezer(raw)]);
  if (itRes.status === 'rejected' && dzRes.status === 'rejected') {
    throw new Error('Tüm arama kaynakları başarısız oldu');
  }
  const itunes = itRes.status === 'fulfilled' ? itRes.value : [];
  const deezer = dzRes.status === 'fulfilled' ? dzRes.value : [];
  const records = mergeResults(itunes, deezer);
  for (const rec of records) putSongRecord(rec);

  searchCache.set(cacheKey, { at: Date.now(), records });
  while (searchCache.size > SEARCH_CACHE_MAX) {
    const first = searchCache.keys().next().value;
    if (first === undefined) break;
    searchCache.delete(first);
  }
  return records.map(toPublicSong);
}

// ---------------------------------------------------------------------------
// HTTP: /api/search ve /api/audio
// ---------------------------------------------------------------------------

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 45;
const RATE_WINDOW_MS = 60_000;

function allowSearch(ip: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (bucket && now < bucket.resetAt) {
    if (bucket.count >= RATE_LIMIT) return false;
    bucket.count += 1;
    return true;
  }
  rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
  if (rateBuckets.size > 4000) {
    for (const [key, value] of rateBuckets) if (value.resetAt <= now) rateBuckets.delete(key);
  }
  return true;
}

export async function handleSearch(req: Request, res: Response): Promise<void> {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!allowSearch(ip)) {
    res.status(429).json({ error: 'RATE_LIMITED' });
    return;
  }
  const q = String(req.query.q ?? '').trim();
  if (q.length < 1 || q.length > 80) {
    res.status(400).json({ error: 'BAD_QUERY' });
    return;
  }
  try {
    const results = await searchSongs(q);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ results });
  } catch (err) {
    console.error('[search] upstream failed:', err);
    res.status(502).json({ error: 'SEARCH_FAILED' });
  }
}

const audioCache = new Map<string, { buf: Buffer; type: string }>();
const AUDIO_CACHE_MAX = 80;

async function fetchAudioCached(raw: string): Promise<{ buf: Buffer; type: string }> {
  const cached = audioCache.get(raw);
  if (cached) {
    audioCache.delete(raw);
    audioCache.set(raw, cached);
    return cached;
  }
  const upstream = await fetch(raw, {
    signal: AbortSignal.timeout(15000),
    redirect: 'follow',
    headers: { Accept: '*/*', 'User-Agent': 'SarkiDuellosu/1.0' },
  });
  if (!upstream.ok) throw new Error(`audio upstream HTTP ${upstream.status}`);
  const buf = Buffer.from(await upstream.arrayBuffer());
  if (buf.length === 0 || buf.length > 8 * 1024 * 1024) throw new Error('audio size out of bounds');
  let type = (upstream.headers.get('content-type') || '').split(';')[0]!.trim().toLowerCase();
  if (!type.startsWith('audio/')) type = raw.includes('.mp3') || raw.includes('dzcdn') ? 'audio/mpeg' : 'audio/mp4';
  const entry = { buf, type };
  audioCache.set(raw, entry);
  while (audioCache.size > AUDIO_CACHE_MAX) {
    const first = audioCache.keys().next().value;
    if (first === undefined) break;
    audioCache.delete(first);
  }
  return entry;
}

export async function handleAudio(req: Request, res: Response): Promise<void> {
  const raw = verifyAudioToken(String(req.query.t ?? ''));
  if (!raw) {
    res.status(403).json({ error: 'BAD_TOKEN' });
    return;
  }
  try {
    const { buf, type } = await fetchAudioCached(raw);
    const total = buf.length;
    res.setHeader('Content-Type', type);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    const range = req.headers.range;
    const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
    if (m) {
      let start = m[1] ? Number.parseInt(m[1], 10) : 0;
      let end = m[2] ? Number.parseInt(m[2], 10) : total - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`);
        res.end();
        return;
      }
      if (!m[1] && m[2]) {
        // "bytes=-500" → son 500 bayt
        start = Math.max(0, total - end);
        end = total - 1;
      }
      end = Math.min(end, total - 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));
      res.end(buf.subarray(start, end + 1));
      return;
    }
    res.setHeader('Content-Length', String(total));
    res.end(buf);
  } catch (err) {
    console.error('[audio] upstream failed:', err);
    res.status(502).json({ error: 'AUDIO_FAILED' });
  }
}

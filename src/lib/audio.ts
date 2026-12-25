import { useSyncExternalStore } from 'react';
import type { PreviewAnalysis } from '../../shared/drop';
import { getServerNow } from './socket';

export { computeDropStart } from '../../shared/drop';
export type { PreviewAnalysis } from '../../shared/drop';

export interface AudioSnapshot {
  ctxState: string;
  playingKey: string | null;
  bufferingKey: string | null;
  /** 0..1 arası ana ses seviyesi (0 = sessiz). Tüm seslere uygulanır. */
  volume: number;
}

const VOLUME_KEY = 'sd:volume';
const DEFAULT_VOLUME = 0.8;

function readStoredVolume(): number {
  try {
    const raw = window.localStorage.getItem(VOLUME_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n)) return Math.min(1, Math.max(0, n));
    }
  } catch {
    /* depolama kapalıysa varsayılan */
  }
  return DEFAULT_VOLUME;
}

const listeners = new Set<() => void>();
let volume = typeof window === 'undefined' ? DEFAULT_VOLUME : readStoredVolume();
let lastNonZeroVolume = volume > 0 ? volume : DEFAULT_VOLUME;
let snapshot: AudioSnapshot = { ctxState: 'none', playingKey: null, bufferingKey: null, volume };
let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;

function notify(): void {
  for (const l of listeners) l();
}

function setSnapshot(patch: Partial<AudioSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  notify();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useAudio(): AudioSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

/** Kaydırıcı hissi için karesel eğri: %80 → 0.64, %100 → 1.0 */
function effectiveGain(): number {
  return volume * volume;
}

function applyVolume(): void {
  if (!masterGain || !ctx) return;
  try {
    masterGain.gain.setTargetAtTime(effectiveGain(), ctx.currentTime, 0.02);
  } catch {
    masterGain.gain.value = effectiveGain();
  }
}

export function setVolume(v: number): void {
  if (!Number.isFinite(v)) return;
  const next = Math.min(1, Math.max(0, v));
  volume = next;
  if (next > 0) lastNonZeroVolume = next;
  try {
    window.localStorage.setItem(VOLUME_KEY, String(next));
  } catch {
    /* yoksay */
  }
  applyVolume();
  setSnapshot({ volume: next });
}

export function toggleMute(): void {
  setVolume(volume > 0.001 ? 0 : lastNonZeroVolume || DEFAULT_VOLUME);
}

function getCtx(): AudioContext {
  if (!ctx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Tarayıcın Web Audio desteklemiyor.');
    ctx = new Ctor();
    ctx.onstatechange = () => syncCtxState();
    syncCtxState();
  }
  return ctx;
}

function ensureMaster(c: AudioContext): GainNode {
  if (!masterGain) {
    masterGain = c.createGain();
    masterGain.gain.value = effectiveGain();
    masterGain.connect(c.destination);
  }
  return masterGain;
}

function syncCtxState(): void {
  if (!ctx) return;
  const state = ctx.state;
  if (state !== snapshot.ctxState) setSnapshot({ ctxState: state });
}

export function getAudioContext(): AudioContext {
  return getCtx();
}

/** Tarayıcı sesi kilitlediyse (kullanıcı etkileşimi bekliyorsa) ses bağlamını açar. */
export async function unlockAudio(): Promise<boolean> {
  try {
    const c = getCtx();
    ensureMaster(c);
    if (c.state !== 'running') {
      await c.resume();
    }
    syncCtxState();
    return c.state === 'running';
  } catch {
    return false;
  }
}

/** İlk dokunuş/tuşta ses bağlamını aç (tarayıcı otomatik oynatma kuralı). */
export function installAudioUnlock(): () => void {
  const handler = (): void => {
    try {
      const c = getCtx();
      ensureMaster(c);
      if (c.state === 'suspended') {
        void c
          .resume()
          .then(() => syncCtxState())
          .catch(() => undefined);
      }
    } catch {
      /* Web Audio yoksa geç */
    }
  };
  window.addEventListener('pointerdown', handler, { capture: true, passive: true });
  window.addEventListener('keydown', handler, { capture: true, passive: true });
  return () => {
    window.removeEventListener('pointerdown', handler, { capture: true });
    window.removeEventListener('keydown', handler, { capture: true });
  };
}

// ---------------------------------------------------------------------------
// Ham ses ve çözülmüş tampon önbellekleri
// ---------------------------------------------------------------------------

const rawCache = new Map<string, ArrayBuffer>();
const RAW_MAX = 40;
const decodedCache = new Map<string, AudioBuffer>();
const DECODED_MAX = 6;
const gainCache = new Map<string, number>();
const analysisCache = new Map<string, PreviewAnalysis>();

async function fetchRaw(url: string): Promise<ArrayBuffer> {
  const hit = rawCache.get(url);
  if (hit) {
    rawCache.delete(url);
    rawCache.set(url, hit);
    return hit;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Ses indirilemedi (${res.status})`);
  const ab = await res.arrayBuffer();
  rawCache.set(url, ab);
  while (rawCache.size > RAW_MAX) {
    const first = rawCache.keys().next().value;
    if (first === undefined) break;
    rawCache.delete(first);
  }
  return ab;
}

function rmsOfBuffer(buf: AudioBuffer): number {
  const channels = Math.min(buf.numberOfChannels, 2);
  const len = buf.length;
  const step = Math.max(1, Math.floor(len / 24000));
  let sum = 0;
  let count = 0;
  for (let c = 0; c < channels; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < len; i += step) {
      const v = data[i]!;
      sum += v * v;
      count++;
    }
  }
  return Math.sqrt(sum / Math.max(1, count));
}

function computeGain(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 0.0001) return 1;
  // Şarkılar arası ses seviyesi farkını azalt (çok sessizleri açar, çok yüksekleri kısar).
  return Math.min(2.2, Math.max(0.55, 0.135 / rms));
}

export function gainFor(url: string): number {
  return gainCache.get(url) ?? 1;
}

export async function loadBuffer(url: string): Promise<AudioBuffer> {
  const hit = decodedCache.get(url);
  if (hit) {
    decodedCache.delete(url);
    decodedCache.set(url, hit);
    return hit;
  }
  const raw = await fetchRaw(url);
  const c = getCtx();
  ensureMaster(c);
  const buf = await c.decodeAudioData(raw.slice(0));
  decodedCache.set(url, buf);
  while (decodedCache.size > DECODED_MAX) {
    const first = decodedCache.keys().next().value;
    if (first === undefined) break;
    decodedCache.delete(first);
  }
  gainCache.set(url, computeGain(rmsOfBuffer(buf)));
  return buf;
}

// ---------------------------------------------------------------------------
// Tek seferlik (manuel) oynatma: önizleme, tekrar dinle, oy ekranı
// ---------------------------------------------------------------------------

interface ManualNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
  key: string;
}

let manual: ManualNode | null = null;
let manualSeq = 0;

export function stopManual(): void {
  manualSeq++;
  const m = manual;
  manual = null;
  if (m) {
    try {
      const c = getCtx();
      const t = c.currentTime;
      m.gain.gain.setTargetAtTime(0, t, 0.015);
      m.source.stop(t + 0.08);
    } catch {
      /* zaten bitmiş olabilir */
    }
  }
  if (snapshot.playingKey !== null || snapshot.bufferingKey !== null) {
    setSnapshot({ playingKey: null, bufferingKey: null });
  }
}

export async function playManual(key: string, url: string, startAt: number, durationSec: number): Promise<void> {
  stopManual();
  const seq = ++manualSeq;
  setSnapshot({ bufferingKey: key });
  try {
    const ok = await unlockAudio();
    if (!ok) throw new Error('Ses açılamadı');
    const buf = await loadBuffer(url);
    if (seq !== manualSeq) return;
    const c = getCtx();
    const offset = Math.min(Math.max(0, startAt), Math.max(0, buf.duration - 0.05));
    const dur = Math.min(Math.max(0.1, durationSec), Math.max(0.1, buf.duration - offset));
    const source = c.createBufferSource();
    source.buffer = buf;
    const gain = c.createGain();
    gain.gain.value = gainFor(url);
    source.connect(gain).connect(ensureMaster(c));
    const node: ManualNode = { source, gain, key };
    manual = node;
    source.onended = () => {
      if (manual === node) {
        manual = null;
        setSnapshot({ playingKey: null, bufferingKey: null });
      }
    };
    source.start(0, offset, dur);
    // Sert bitiş sınırı (tarayıcı farklılıklarına karşı)
    try {
      source.stop(c.currentTime + dur + 0.08);
    } catch {
      /* yoksay */
    }
    setSnapshot({ bufferingKey: null, playingKey: key });
  } catch (err) {
    if (seq === manualSeq) setSnapshot({ bufferingKey: null, playingKey: null });
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Düello dinleme: A ve B'yi sunucu zaman çizelgesine göre planla
// ---------------------------------------------------------------------------

export interface DuelAudioOptions {
  clips: { A: { url: string; startAt: number }; B: { url: string; startAt: number } };
  listenStartAt: number;
  listenSeconds: number;
}

interface DuelNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const duelNodes = new Set<DuelNode>();
let duelEpoch = 0;

function killDuelNodes(set: Set<DuelNode>): void {
  if (set.size === 0) return;
  const c = ctx;
  const t = c ? c.currentTime : 0;
  for (const n of set) {
    duelNodes.delete(n);
    try {
      n.source.onended = null;
    } catch {
      /* yoksay */
    }
    try {
      if (c) n.gain.gain.setTargetAtTime(0, t, 0.015);
      n.source.stop(t + 0.1);
    } catch {
      /* bitmiş olabilir */
    }
  }
  set.clear();
}

/** Çalan/planlanmış tüm düello seslerini anında keser. */
export function stopDuelAudio(): void {
  duelEpoch++;
  killDuelNodes(duelNodes);
}

/** Ne çalıyorsa (düello + manuel tekrar dinleme) hepsini anında keser. */
export function stopAllAudio(): void {
  stopManual();
  stopDuelAudio();
}

/**
 * A ve B'yi sunucu takvimine göre planlar. Dönen fonksiyon bu planı iptal eder.
 * Ses bağlamı çalışmıyorsa hiçbir şey planlamaz (arayüz "Sesi başlat" gösterir).
 * Her kaynak, süresi dolunca (cleanup çağrılmasa bile) kendiliğinden susar.
 */
export function startDuelAudio(opts: DuelAudioOptions): () => void {
  let cancelled = false;
  let c: AudioContext;
  try {
    c = getCtx();
    ensureMaster(c);
  } catch {
    return () => undefined;
  }
  if (c.state !== 'running') return () => undefined;

  // Önceki düellodan kalan ses varsa temizle
  killDuelNodes(duelNodes);
  const epoch = duelEpoch;
  const myNodes = new Set<DuelNode>();

  void (async () => {
    try {
      const [bufA, bufB] = await Promise.all([loadBuffer(opts.clips.A.url), loadBuffer(opts.clips.B.url)]);
      if (cancelled || epoch !== duelEpoch || c.state !== 'running') return;
      const L = opts.listenSeconds;
      const master = ensureMaster(c);
      for (const side of ['A', 'B'] as const) {
        const clip = opts.clips[side];
        const buf = side === 'A' ? bufA : bufB;
        const nowS = getServerNow();
        const startSrv = opts.listenStartAt + (side === 'B' ? L * 1000 : 0);
        const endSrv = startSrv + L * 1000;
        if (nowS >= endSrv) continue;
        const lateBy = Math.max(0, (nowS - startSrv) / 1000);
        const offset = clip.startAt + lateBy;
        if (offset >= buf.duration - 0.05) continue;
        const remaining = Math.min(L - lateBy, buf.duration - offset);
        if (remaining <= 0.05) continue;
        const delay = Math.max(0, (startSrv - nowS) / 1000) + 0.05;
        const when = c.currentTime + delay;
        const source = c.createBufferSource();
        source.buffer = buf;
        const gain = c.createGain();
        gain.gain.value = gainFor(clip.url);
        source.connect(gain).connect(master);
        const node: DuelNode = { source, gain };
        myNodes.add(node);
        duelNodes.add(node);
        source.onended = () => {
          myNodes.delete(node);
          duelNodes.delete(node);
        };
        source.start(when, offset, remaining);
        // Sert bitiş sınırı: arayüz/cleanup gecikse bile ses süresinden uzun çalamaz.
        try {
          source.stop(when + remaining + 0.08);
        } catch {
          /* yoksay */
        }
      }
    } catch (err) {
      console.warn('[audio] düello sesi planlanamadı:', err);
    }
  })();

  return () => {
    cancelled = true;
    for (const n of myNodes) {
      duelNodes.delete(n);
      try {
        n.source.onended = null;
      } catch {
        /* yoksay */
      }
      try {
        n.gain.gain.setTargetAtTime(0, c.currentTime, 0.02);
        n.source.stop(c.currentTime + 0.12);
      } catch {
        /* bitmiş olabilir */
      }
    }
    myNodes.clear();
  };
}

// ---------------------------------------------------------------------------
// "Patlama noktası" analizi: 30 sn'lik önizlemenin en hareketli yerini bul
// ---------------------------------------------------------------------------

export async function analyzePreview(url: string): Promise<PreviewAnalysis> {
  const cached = analysisCache.get(url);
  if (cached) return cached;
  const buf = await loadBuffer(url);
  const frameSec = 0.05;
  const sr = buf.sampleRate;
  const frameLen = Math.max(1, Math.floor(sr * frameSec));
  const frames = Math.max(1, Math.floor(buf.length / frameLen));
  const chCount = Math.min(buf.numberOfChannels, 2);
  const ch0 = buf.getChannelData(0);
  const ch1 = chCount > 1 ? buf.getChannelData(1) : null;
  const powers = new Array<number>(frames).fill(0);
  let maxPower = 0;

  for (let f = 0; f < frames; f++) {
    const start = f * frameLen;
    const end = Math.min(buf.length, start + frameLen);
    const step = Math.max(1, Math.floor((end - start) / 350));
    let sum = 0;
    let count = 0;
    for (let i = start; i < end; i += step) {
      const v = ch1 ? (ch0[i]! + ch1[i]!) * 0.5 : ch0[i]!;
      sum += v * v;
      count++;
    }
    const p = sum / Math.max(1, count);
    powers[f] = p;
    if (p > maxPower) maxPower = p;
  }
  if (maxPower > 0) {
    for (let i = 0; i < frames; i++) powers[i] = powers[i]! / maxPower;
  }

  const numBars = 56;
  const bars: number[] = [];
  for (let b = 0; b < numBars; b++) {
    const a = Math.floor((b * frames) / numBars);
    const e = Math.max(a + 1, Math.floor(((b + 1) * frames) / numBars));
    let sum = 0;
    let count = 0;
    for (let i = a; i < e && i < frames; i++) {
      sum += powers[i]!;
      count++;
    }
    const avg = sum / Math.max(1, count);
    bars.push(Math.max(0.06, Math.min(1, Math.sqrt(avg))));
  }

  const analysis: PreviewAnalysis = {
    duration: buf.duration,
    powers,
    frameSec: frameLen / sr,
    bars,
    rms: rmsOfBuffer(buf),
  };
  analysisCache.set(url, analysis);
  while (analysisCache.size > 80) {
    const first = analysisCache.keys().next().value;
    if (first === undefined) break;
    analysisCache.delete(first);
  }
  return analysis;
}

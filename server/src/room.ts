import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import {
  COLORS,
  CUSTOM_TOPIC_MAX,
  DEFAULT_SETTINGS,
  EMOJIS,
  HOST_GRACE_MS,
  LISTEN_OPTIONS,
  MAX_CUSTOM_TOPICS,
  MAX_PLAYERS,
  MAX_PREVIEW_SECONDS,
  MIN_PLAYERS,
  NAME_MAX,
  PICK_OPTIONS,
  PRE_ROLL_MS,
  PREVIEW_MS,
  REVEAL_MS,
  VOTE_OPTIONS,
} from '../../shared/constants';
import { BUILTIN_TOPICS } from '../../shared/topics';
import type {
  Ack,
  BracketMatchView,
  CurrentMatchView,
  GameView,
  HistoryItemView,
  MatchStatus,
  Phase,
  PickPayload,
  PickedSongView,
  PlayerView,
  PreviewSource,
  RevealSideView,
  RevealView,
  RoomState,
  Settings,
  Side,
  TopicsView,
} from '../../shared/types';
import { getSongRecord, signAudioUrl, toPublicSong } from './music';

export function ok(extra?: Partial<Ack>): Ack {
  return { ok: true, ...extra };
}
export function fail(error: string): Ack {
  return { ok: false, error };
}

const LOBBY_GHOST_TTL_MS = 120_000;
/** İlk turda kimse şarkı seçemezse kaç kez yeni konuyla tekrar denenir? (0 = tekrar yok) */
const PICK_RETRIES = 1;

export interface InternalTopic {
  id: string;
  emoji: string;
  text: string;
}

interface Pick {
  songKey: string;
  source: PreviewSource;
  startAt: number;
  pickedAt: number;
  /** Seçim anındaki upstream ses adresi (mağazadan bağımsız kalsın diye) */
  rawUrl: string;
}

interface InternalMatch {
  id: string;
  round: number;
  index: number;
  number: number | null;
  a: string | null;
  b: string | null;
  bye: boolean;
  status: MatchStatus;
  topic: InternalTopic | null;
  phaseStartedAt: number;
  phaseEndsAt: number;
  picks: Map<string, Pick>;
  attempt: number;
  sides: { A: string; B: string } | null;
  listenStartAt: number | null;
  votes: Map<string, Side>;
  reveal: RevealView | null;
  winnerId: string | null;
  loserId: string | null;
}

export interface InternalPlayer {
  id: string;
  token: string;
  name: string;
  emoji: string;
  color: string;
  socketId: string | null;
  connected: boolean;
  joinedAt: number;
  score: number;
  alive: boolean;
  spectator: boolean;
  audioOn: boolean;
  wins: number;
  votesReceived: number;
  left: boolean;
  lobbyTimer: NodeJS.Timeout | null;
}

interface Tournament {
  bracketSize: number;
  rounds: InternalMatch[][];
  roundIndex: number;
  matchIndex: number;
  totalMatches: number;
  matchCounter: number;
}

export type JoinOutcome = { ok: true; player: InternalPlayer } | { ok: false; error: string };

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  // Kontrol karakterlerini temizle, boşlukları topla, kırp.
  let out = '';
  for (const ch of raw) {
    const code = ch.codePointAt(0)!;
    if (code < 32 || code === 127) out += ' ';
    else out += ch;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, max);
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export class Room {
  readonly code: string;
  private readonly io: Server;
  private readonly onActivity: () => void;

  hostId = '';
  phase: Phase = 'lobby';
  settings: Settings = { ...DEFAULT_SETTINGS };
  players = new Map<string, InternalPlayer>();

  private customTopics: InternalTopic[] = [];
  private customCounter = 0;
  private usedTopics = new Set<string>();
  private tournament: Tournament | null = null;
  private championId: string | null = null;

  private timer: NodeJS.Timeout | null = null;
  private hostGraceTimer: NodeJS.Timeout | null = null;
  private hostGraceFor: string | null = null;
  private destroyed = false;
  readonly createdAt = Date.now();
  lastActivity = Date.now();

  constructor(code: string, io: Server, onActivity: () => void) {
    this.code = code;
    this.io = io;
    this.onActivity = onActivity;
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  connectedPlayers(): InternalPlayer[] {
    return [...this.players.values()].filter((p) => p.connected && !p.left);
  }

  connectedCount(): number {
    let n = 0;
    for (const p of this.players.values()) if (p.connected && !p.left) n++;
    return n;
  }

  // -------------------------------------------------------------------------
  // Katılım / ayrılma
  // -------------------------------------------------------------------------

  addPlayer(raw: { name?: unknown; emoji?: unknown }, socketId: string): JoinOutcome {
    if (this.players.size >= MAX_PLAYERS) return { ok: false, error: 'ROOM_FULL' };
    const name = cleanText(raw.name, NAME_MAX);
    if (name.length < 1) return { ok: false, error: 'INVALID_NAME' };
    const emoji =
      typeof raw.emoji === 'string' && EMOJIS.includes(raw.emoji)
        ? raw.emoji
        : EMOJIS[Math.floor(Math.random() * EMOJIS.length)]!;
    const isFirst = this.players.size === 0;
    const player: InternalPlayer = {
      id: randomUUID(),
      token: randomBytes(18).toString('base64url'),
      name,
      emoji,
      color: this.pickColor(),
      socketId,
      connected: true,
      joinedAt: Date.now(),
      score: 0,
      alive: false,
      spectator: this.phase !== 'lobby',
      audioOn: isFirst, // ilk giren (host) varsayılan hoparlör; diğerleri kendi cihazından açabilir
      wins: 0,
      votesReceived: 0,
      left: false,
      lobbyTimer: null,
    };
    this.players.set(player.id, player);
    if (isFirst) this.hostId = player.id;
    return { ok: true, player };
  }

  rejoin(token: string, socketId: string): InternalPlayer | null {
    if (!token) return null;
    for (const p of this.players.values()) {
      if (p.left || !p.token || p.token !== token) continue;
      if (p.lobbyTimer) {
        clearTimeout(p.lobbyTimer);
        p.lobbyTimer = null;
      }
      if (p.socketId && p.socketId !== socketId) {
        const old = this.io.sockets.sockets.get(p.socketId);
        if (old) {
          old.emit('replaced');
          old.data = {};
        }
      }
      p.socketId = socketId;
      p.connected = true;
      if (this.hostGraceFor === p.id) this.clearHostGrace();
      return p;
    }
    return null;
  }

  handleDisconnect(playerId: string, socketId: string): void {
    const p = this.players.get(playerId);
    if (!p || p.socketId !== socketId) return;
    p.socketId = null;
    p.connected = false;
    if (this.phase === 'lobby' && !p.left) {
      if (p.lobbyTimer) clearTimeout(p.lobbyTimer);
      p.lobbyTimer = setTimeout(() => {
        p.lobbyTimer = null;
        if (!p.connected && !p.left && this.phase === 'lobby' && this.players.has(p.id)) {
          this.removeLobbyPlayer(p.id);
          this.commit();
        }
      }, LOBBY_GHOST_TTL_MS);
    }
    if (p.id === this.hostId) this.startHostGrace(p.id);
    this.commit();
  }

  /** Oyuncu odadan açıkça ayrıldı (veya başka odaya geçti). */
  leave(playerId: string, socketId?: string | null): void {
    const p = this.players.get(playerId);
    if (!p) return;
    if (socketId == null || p.socketId === socketId) p.socketId = null;
    if (this.phase === 'lobby') {
      this.removeLobbyPlayer(playerId);
    } else {
      p.left = true;
      p.connected = false;
      p.token = '';
      p.alive = false;
      p.spectator = true;
      if (p.lobbyTimer) {
        clearTimeout(p.lobbyTimer);
        p.lobbyTimer = null;
      }
      if (p.id === this.hostId) {
        if (this.hostGraceFor === p.id) this.clearHostGrace();
        this.hostId = '';
        this.transferHost();
      }
    }
    this.commit();
  }

  private removeLobbyPlayer(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    if (p.lobbyTimer) {
      clearTimeout(p.lobbyTimer);
      p.lobbyTimer = null;
    }
    this.players.delete(id);
    if (this.hostId === id) {
      this.hostId = '';
      if (this.hostGraceFor === id) this.clearHostGrace();
      this.transferHost();
    }
  }

  private pickColor(): string {
    const usage = new Map<string, number>(COLORS.map((c) => [c, 0]));
    for (const p of this.players.values()) usage.set(p.color, (usage.get(p.color) ?? 0) + 1);
    let best = COLORS[0]!;
    let bestCount = Number.POSITIVE_INFINITY;
    for (const c of COLORS) {
      const n = usage.get(c) ?? 0;
      if (n < bestCount) {
        best = c;
        bestCount = n;
      }
    }
    return best;
  }

  private startHostGrace(hostId: string): void {
    this.clearHostGrace();
    this.hostGraceFor = hostId;
    this.hostGraceTimer = setTimeout(() => {
      this.hostGraceTimer = null;
      const id = this.hostGraceFor;
      this.hostGraceFor = null;
      const h = id ? this.players.get(id) : null;
      if (h && h.id === this.hostId && (!h.connected || h.left)) {
        this.transferHost();
        this.commit();
      }
    }, HOST_GRACE_MS);
  }

  private clearHostGrace(): void {
    if (this.hostGraceTimer) {
      clearTimeout(this.hostGraceTimer);
      this.hostGraceTimer = null;
    }
    this.hostGraceFor = null;
  }

  private transferHost(): void {
    const candidates = this.connectedPlayers().sort((a, b) => a.joinedAt - b.joinedAt);
    const next = candidates[0];
    if (next) this.hostId = next.id;
  }

  private removeLobbyPlayerIfHostLeft(): void {
    const h = this.players.get(this.hostId);
    if (!h || !h.connected) this.transferHost();
  }

  // -------------------------------------------------------------------------
  // Lobiyi ilgilendiren eylemler
  // -------------------------------------------------------------------------

  setAudio(playerId: string, on: boolean): Ack {
    const p = this.players.get(playerId);
    if (!p || p.left) return fail('NOT_IN_ROOM');
    p.audioOn = !!on;
    this.commit();
    return ok();
  }

  updateSettings(actorId: string, raw: unknown): Ack {
    if (actorId !== this.hostId) return fail('NOT_HOST');
    if (this.phase !== 'lobby') return fail('BAD_PHASE');
    const patch = (raw ?? {}) as Partial<Settings>;
    const next: Settings = { ...this.settings };
    if (patch.pickSeconds !== undefined) {
      if (!PICK_OPTIONS.includes(patch.pickSeconds)) return fail('BAD_SETTING');
      next.pickSeconds = patch.pickSeconds;
    }
    if (patch.listenSeconds !== undefined) {
      if (!LISTEN_OPTIONS.includes(patch.listenSeconds)) return fail('BAD_SETTING');
      next.listenSeconds = patch.listenSeconds;
    }
    if (patch.voteSeconds !== undefined) {
      if (!VOTE_OPTIONS.includes(patch.voteSeconds)) return fail('BAD_SETTING');
      next.voteSeconds = patch.voteSeconds;
    }
    this.settings = next;
    this.commit();
    return ok();
  }

  addTopic(actorId: string, rawText: unknown): Ack {
    if (!this.players.has(actorId)) return fail('NOT_IN_ROOM');
    if (this.phase !== 'lobby') return fail('BAD_PHASE');
    if (this.customTopics.length >= MAX_CUSTOM_TOPICS) return fail('TOPICS_FULL');
    const text = cleanText(rawText, CUSTOM_TOPIC_MAX);
    if (text.length < 2) return fail('INVALID_TOPIC');
    const lower = text.toLocaleLowerCase('tr-TR');
    const all = [...BUILTIN_TOPICS, ...this.customTopics];
    if (all.some((t) => t.text.toLocaleLowerCase('tr-TR') === lower)) return fail('DUPLICATE_TOPIC');
    const emojis = ['🎯', '🔥', '💡', '🌈', '🎵', '🎲', '⭐', '🎈'];
    this.customTopics.push({
      id: `c${++this.customCounter}`,
      emoji: emojis[(this.customCounter - 1) % emojis.length]!,
      text,
    });
    this.commit();
    return ok();
  }

  removeTopic(actorId: string, rawId: unknown): Ack {
    if (actorId !== this.hostId) return fail('NOT_HOST');
    if (this.phase !== 'lobby') return fail('BAD_PHASE');
    const id = typeof rawId === 'string' ? rawId : '';
    const idx = this.customTopics.findIndex((t) => t.id === id);
    if (idx < 0) return fail('TOPIC_NOT_FOUND');
    this.customTopics.splice(idx, 1);
    this.commit();
    return ok();
  }

  // -------------------------------------------------------------------------
  // Oyun kurulumu
  // -------------------------------------------------------------------------

  startGame(actorId: string): Ack {
    const now = Date.now();
    this.sync(now);
    if (actorId !== this.hostId) return fail('NOT_HOST');
    if (this.phase === 'playing') return fail('BAD_PHASE');
    const active = shuffle([...this.players.values()].filter((p) => p.connected && !p.left));
    if (active.length < MIN_PLAYERS) return fail('NOT_ENOUGH_PLAYERS');
    if (active.length > MAX_PLAYERS) return fail('TOO_MANY_PLAYERS');

    const activeIds = new Set(active.map((p) => p.id));
    for (const p of this.players.values()) {
      p.score = 0;
      p.wins = 0;
      p.votesReceived = 0;
      p.alive = false;
      p.spectator = !activeIds.has(p.id);
    }
    for (const p of active) p.alive = true;

    const n = active.length;
    let size = 1;
    while (size < n) size *= 2;
    const roundCount = Math.log2(size);
    const rounds: InternalMatch[][] = [];
    for (let r = 0; r < roundCount; r++) {
      const count = size >> (r + 1);
      const round: InternalMatch[] = [];
      for (let i = 0; i < count; i++) round.push(this.blankMatch(r, i));
      rounds.push(round);
    }
    const byes = size - n;
    let idx = 0;
    for (let i = 0; i < rounds[0]!.length; i++) {
      const m = rounds[0]![i]!;
      if (i < byes) {
        m.a = active[idx++]!.id;
        m.b = null;
        m.bye = true;
        m.status = 'done';
        m.winnerId = m.a;
      } else {
        m.a = active[idx++]!.id;
        m.b = active[idx++]!.id;
      }
    }

    this.tournament = {
      bracketSize: size,
      rounds,
      roundIndex: 0,
      matchIndex: 0,
      totalMatches: n - 1,
      matchCounter: 0,
    };
    this.usedTopics.clear();
    this.championId = null;
    this.phase = 'playing';
    this.advancePointer();
    this.commit();
    return ok();
  }

  private blankMatch(round: number, index: number): InternalMatch {
    return {
      id: randomUUID(),
      round,
      index,
      number: null,
      a: null,
      b: null,
      bye: false,
      status: 'pending',
      topic: null,
      phaseStartedAt: 0,
      phaseEndsAt: 0,
      picks: new Map(),
      attempt: 0,
      sides: null,
      listenStartAt: null,
      votes: new Map(),
      reveal: null,
      winnerId: null,
      loserId: null,
    };
  }

  // -------------------------------------------------------------------------
  // Oyun eylemleri
  // -------------------------------------------------------------------------

  skipPreview(actorId: string): Ack {
    const now = Date.now();
    this.sync(now);
    if (actorId !== this.hostId) return fail('NOT_HOST');
    const m = this.pointerMatch();
    if (this.phase !== 'playing' || !m || m.status !== 'preview') return fail('NOTHING_TO_SKIP');
    m.phaseEndsAt = now - 1;
    this.commit();
    return ok();
  }

  skipReveal(actorId: string): Ack {
    const now = Date.now();
    this.sync(now);
    if (actorId !== this.hostId) return fail('NOT_HOST');
    const m = this.pointerMatch();
    if (this.phase !== 'playing' || !m || m.status !== 'reveal') return fail('NOTHING_TO_SKIP');
    m.phaseEndsAt = now - 1;
    this.commit();
    return ok();
  }

  submitPick(playerId: string, raw: unknown): Ack {
    const now = Date.now();
    this.sync(now);
    const m = this.pointerMatch();
    if (this.phase !== 'playing' || !m || m.status !== 'picking') return fail('BAD_PHASE');
    if (playerId !== m.a && playerId !== m.b) return fail('NOT_PICKER');
    if (m.picks.has(playerId)) return fail('ALREADY_PICKED');
    const payload = (raw ?? {}) as Partial<PickPayload>;
    const songKey = typeof payload.songKey === 'string' ? payload.songKey : '';
    const source: PreviewSource | null = payload.source === 'itunes' || payload.source === 'deezer' ? payload.source : null;
    const rec = songKey ? getSongRecord(songKey) : null;
    if (!rec) return fail('SONG_NOT_FOUND');
    if (!source) return fail('BAD_SOURCE');
    const rawUrl = rec.previews[source];
    if (!rawUrl) return fail('BAD_SOURCE');
    let startAtNum = Number(payload.startAt);
    if (!Number.isFinite(startAtNum)) startAtNum = 0;
    const maxStart = Math.max(0, MAX_PREVIEW_SECONDS - this.settings.listenSeconds);
    const startAt = Math.round(Math.min(Math.max(0, startAtNum), maxStart) * 10) / 10;
    m.picks.set(playerId, { songKey, source, startAt, pickedAt: Date.now(), rawUrl });
    this.commit();
    return ok();
  }

  submitVote(playerId: string, rawSide: unknown): Ack {
    const now = Date.now();
    this.sync(now);
    const m = this.pointerMatch();
    if (this.phase !== 'playing' || !m || m.status !== 'voting' || !m.sides) return fail('BAD_PHASE');
    if (playerId === m.a || playerId === m.b) return fail('NOT_ELIGIBLE');
    const p = this.players.get(playerId);
    if (!p || !p.connected || p.left) return fail('NOT_ELIGIBLE');
    if (m.votes.has(playerId)) return fail('ALREADY_VOTED');
    const side: Side | null = rawSide === 'A' || rawSide === 'B' ? rawSide : null;
    if (!side) return fail('BAD_VOTE');
    m.votes.set(playerId, side);
    this.commit();
    return ok();
  }

  // -------------------------------------------------------------------------
  // Durum makinesi
  // -------------------------------------------------------------------------

  commit(): void {
    if (this.destroyed) return;
    const now = Date.now();
    this.lastActivity = now;
    this.sync(now);
    this.reschedule();
    this.broadcast();
    this.onActivity();
  }

  private pointerMatch(): InternalMatch | null {
    const t = this.tournament;
    if (!t) return null;
    return t.rounds[t.roundIndex]?.[t.matchIndex] ?? null;
  }

  private advancePointer(): void {
    const t = this.tournament;
    if (!t) return;
    for (;;) {
      const round = t.rounds[t.roundIndex];
      if (!round) return;
      while (t.matchIndex < round.length && round[t.matchIndex]!.status === 'done') t.matchIndex++;
      if (t.matchIndex < round.length) return;
      if (t.roundIndex + 1 < t.rounds.length) {
        const prev = round;
        const next = t.rounds[t.roundIndex + 1]!;
        for (let j = 0; j < next.length; j++) {
          const m = next[j]!;
          const first = prev[2 * j]!;
          const second = prev[2 * j + 1]!;
          m.a = first.winnerId;
          m.b = second.winnerId;
          m.bye = false;
          m.status = 'pending';
        }
        t.roundIndex += 1;
        t.matchIndex = 0;
        continue;
      }
      t.roundIndex += 1;
      t.matchIndex = 0;
      return;
    }
  }

  /** Maçı "Sıradaki Düello" önizlemesiyle açar; tema ve seçim süresi önizleme bitince başlar. */
  private beginMatch(m: InternalMatch, now: number): void {
    const t = this.tournament!;
    m.number = ++t.matchCounter;
    m.topic = null;
    m.status = 'preview';
    m.phaseStartedAt = now;
    m.phaseEndsAt = now + PREVIEW_MS;
    m.picks.clear();
    m.votes.clear();
    m.attempt = 0;
    m.sides = null;
    m.reveal = null;
    m.listenStartAt = null;
    m.winnerId = null;
    m.loserId = null;
  }

  /** Önizleme bittiğinde temayı çeker ve şarkı seçim süresini başlatır. */
  private beginPicking(m: InternalMatch, now: number): void {
    m.topic = this.drawTopic();
    m.status = 'picking';
    m.phaseStartedAt = now;
    m.phaseEndsAt = now + this.settings.pickSeconds * 1000;
  }

  private drawTopic(): InternalTopic {
    const pool: InternalTopic[] = [...BUILTIN_TOPICS, ...this.customTopics];
    let available = pool.filter((t) => !this.usedTopics.has(t.id));
    if (available.length === 0) {
      this.usedTopics.clear();
      available = pool;
    }
    const topic = available[Math.floor(Math.random() * available.length)]!;
    this.usedTopics.add(topic.id);
    return { id: topic.id, emoji: topic.emoji, text: topic.text };
  }

  private eligibleVoters(m: InternalMatch): InternalPlayer[] {
    return [...this.players.values()].filter((p) => p.connected && !p.left && p.id !== m.a && p.id !== m.b);
  }

  private allEligibleVoted(m: InternalMatch): boolean {
    for (const p of this.eligibleVoters(m)) if (!m.votes.has(p.id)) return false;
    return true;
  }

  private startListening(m: InternalMatch, now: number): void {
    const a = m.a!;
    const b = m.b!;
    m.sides = Math.random() < 0.5 ? { A: a, B: b } : { A: b, B: a };
    const L = this.settings.listenSeconds;
    m.listenStartAt = now + PRE_ROLL_MS;
    m.phaseStartedAt = now;
    m.phaseEndsAt = m.listenStartAt + 2 * L * 1000;
    m.status = 'listening';
    m.votes.clear();
  }

  private startVoting(m: InternalMatch, now: number): void {
    m.status = 'voting';
    m.phaseStartedAt = now;
    m.phaseEndsAt = now + this.settings.voteSeconds * 1000;
    m.votes.clear();
  }

  private finishVoting(m: InternalMatch, now: number): void {
    const sides = m.sides!;
    const aId = sides.A;
    const bId = sides.B;
    const pa = m.picks.get(aId);
    const pb = m.picks.get(bId);
    if (!pa || !pb) {
      const winnerId = pa ? aId : pb ? bId : Math.random() < 0.5 ? aId : bId;
      this.finishWalkover(m, winnerId, now);
      return;
    }
    let va = 0;
    let vb = 0;
    for (const side of m.votes.values()) {
      if (side === 'A') va++;
      else vb++;
    }
    let winnerSide: Side;
    let tieBreak = false;
    if (va > vb) winnerSide = 'A';
    else if (vb > va) winnerSide = 'B';
    else {
      tieBreak = true;
      winnerSide = pa.pickedAt <= pb.pickedAt ? 'A' : 'B';
    }
    const winnerId = winnerSide === 'A' ? aId : bId;
    const loserId = winnerSide === 'A' ? bId : aId;
    const winVotes = winnerSide === 'A' ? va : vb;
    const loseVotes = winnerSide === 'A' ? vb : va;
    const wp = this.players.get(winnerId);
    const lp = this.players.get(loserId);
    if (wp) {
      wp.score += 100 + winVotes;
      wp.wins += 1;
      wp.votesReceived += winVotes;
      wp.alive = true;
    }
    if (lp) {
      lp.score += loseVotes;
      lp.votesReceived += loseVotes;
      lp.alive = false;
    }
    m.winnerId = winnerId;
    m.loserId = loserId;
    const revealSides: RevealSideView[] = [
      { side: 'A', pickerId: aId, pick: this.buildPickedView(pa), votes: va },
      { side: 'B', pickerId: bId, pick: this.buildPickedView(pb), votes: vb },
    ];
    m.reveal = {
      kind: 'votes',
      sides: revealSides,
      votes: [...m.votes.entries()].map(([voterId, side]) => ({ voterId, side })),
      winnerId,
      winnerSide,
      tieBreak,
      totalVotes: va + vb,
    };
    m.status = 'reveal';
    m.phaseStartedAt = now;
    m.phaseEndsAt = now + REVEAL_MS;
  }

  private finishWalkover(m: InternalMatch, winnerId: string, now: number): void {
    const otherId = m.a === winnerId ? m.b : m.a;
    const pick = m.picks.get(winnerId);
    const wp = this.players.get(winnerId);
    const lp = otherId ? this.players.get(otherId) : null;
    if (wp) {
      wp.score += 100;
      wp.wins += 1;
      wp.alive = true;
    }
    if (lp) lp.alive = false;
    m.winnerId = winnerId;
    m.loserId = otherId ?? null;
    const sides: RevealSideView[] = pick
      ? [{ side: 'A', pickerId: winnerId, pick: this.buildPickedView(pick), votes: 0 }]
      : [];
    m.reveal = {
      kind: 'walkover',
      sides,
      votes: [],
      winnerId,
      winnerSide: pick ? 'A' : null,
      tieBreak: false,
      totalVotes: 0,
    };
    m.status = 'reveal';
    m.phaseStartedAt = now;
    m.phaseEndsAt = now + REVEAL_MS;
  }

  private finishCoinFlip(m: InternalMatch, now: number): void {
    const a = m.a!;
    const b = m.b!;
    const winnerId = Math.random() < 0.5 ? a : b;
    const loserId = winnerId === a ? b : a;
    const wp = this.players.get(winnerId);
    const lp = this.players.get(loserId);
    if (wp) {
      wp.score += 100;
      wp.wins += 1;
      wp.alive = true;
    }
    if (lp) lp.alive = false;
    m.winnerId = winnerId;
    m.loserId = loserId;
    m.reveal = {
      kind: 'coinflip',
      sides: [],
      votes: [],
      winnerId,
      winnerSide: null,
      tieBreak: false,
      totalVotes: 0,
    };
    m.status = 'reveal';
    m.phaseStartedAt = now;
    m.phaseEndsAt = now + REVEAL_MS;
  }

  private finishGame(): void {
    this.phase = 'finished';
    const t = this.tournament;
    if (t) {
      const finalRound = t.rounds[t.rounds.length - 1];
      this.championId = finalRound?.[0]?.winnerId ?? null;
    }
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private sync(now: number): void {
    for (let guard = 0; guard < 100; guard++) {
      if (this.phase !== 'playing' || !this.tournament) return;
      const t = this.tournament;
      if (t.roundIndex >= t.rounds.length) {
        this.finishGame();
        return;
      }
      const m = t.rounds[t.roundIndex]?.[t.matchIndex];
      if (!m) {
        this.finishGame();
        return;
      }
      if (m.status === 'pending') {
        this.beginMatch(m, now);
        continue;
      }
      if (m.status === 'preview') {
        if (now >= m.phaseEndsAt) {
          this.beginPicking(m, now);
          continue;
        }
        return;
      }
      if (m.status === 'picking') {
        if (m.picks.size >= 2) {
          this.startListening(m, now);
          continue;
        }
        if (m.picks.size === 1) {
          const pickerId = [...m.picks.keys()][0]!;
          const otherId = m.a === pickerId ? m.b : m.a;
          const other = otherId ? this.players.get(otherId) : null;
          if (!other || other.left) {
            this.finishWalkover(m, pickerId, now);
            continue;
          }
        }
        if (m.picks.size === 0) {
          const aLeft = !this.players.get(m.a!) || this.players.get(m.a!)!.left;
          const bLeft = !this.players.get(m.b!) || this.players.get(m.b!)!.left;
          if (aLeft && bLeft) {
            this.finishCoinFlip(m, now);
            continue;
          }
        }
        if (now >= m.phaseEndsAt) {
          if (m.picks.size === 1) {
            this.finishWalkover(m, [...m.picks.keys()][0]!, now);
            continue;
          }
          if (m.attempt < PICK_RETRIES) {
            m.attempt += 1;
            m.topic = this.drawTopic();
            m.phaseStartedAt = now;
            m.phaseEndsAt = now + this.settings.pickSeconds * 1000;
            continue;
          }
          this.finishCoinFlip(m, now);
          continue;
        }
        return;
      }
      if (m.status === 'listening') {
        if (now >= m.phaseEndsAt) {
          this.startVoting(m, now);
          continue;
        }
        return;
      }
      if (m.status === 'voting') {
        if (now >= m.phaseEndsAt || this.allEligibleVoted(m)) {
          this.finishVoting(m, now);
          continue;
        }
        return;
      }
      if (m.status === 'reveal') {
        if (now >= m.phaseEndsAt) {
          m.status = 'done';
          m.phaseEndsAt = 0;
          this.advancePointer();
          continue;
        }
        return;
      }
      if (m.status === 'done') {
        this.advancePointer();
        continue;
      }
      return;
    }
  }

  private reschedule(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.destroyed || this.phase !== 'playing') return;
    const m = this.pointerMatch();
    if (!m) return;
    if (
      m.status !== 'preview' &&
      m.status !== 'picking' &&
      m.status !== 'listening' &&
      m.status !== 'voting' &&
      m.status !== 'reveal'
    )
      return;
    const delay = Math.max(0, m.phaseEndsAt - Date.now()) + 10;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.destroyed) return;
      this.commit();
    }, delay);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.clearHostGrace();
    for (const p of this.players.values()) {
      if (p.lobbyTimer) {
        clearTimeout(p.lobbyTimer);
        p.lobbyTimer = null;
      }
    }
  }

  // -------------------------------------------------------------------------
  // İstemciye gönderilen (sanitize edilmiş) durum
  // -------------------------------------------------------------------------

  private buildPickedView(pick: Pick): PickedSongView {
    const rec = getSongRecord(pick.songKey);
    if (!rec) throw new Error(`Song record missing: ${pick.songKey}`);
    return {
      song: toPublicSong(rec),
      source: pick.source,
      startAt: pick.startAt,
      listenSeconds: this.settings.listenSeconds,
    };
  }

  private clipFor(m: InternalMatch, side: Side): { url: string; startAt: number } | null {
    const pid = m.sides?.[side];
    if (!pid) return null;
    const pick = m.picks.get(pid);
    if (!pick) return null;
    return { url: signAudioUrl(pick.rawUrl), startAt: pick.startAt };
  }

  buildState(viewerId: string, now = Date.now()): RoomState {
    const players: PlayerView[] = [...this.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id,
        name: p.name,
        emoji: p.emoji,
        color: p.color,
        isHost: p.id === this.hostId,
        connected: p.connected,
        audioOn: p.audioOn,
        score: p.score,
        alive: p.alive,
        spectator: p.spectator,
        wins: p.wins,
        votesReceived: p.votesReceived,
      }));
    const topics: TopicsView = {
      builtInCount: BUILTIN_TOPICS.length,
      sample: BUILTIN_TOPICS.slice(0, 8).map((t) => ({ emoji: t.emoji, text: t.text })),
      custom: this.customTopics.map((t) => ({ id: t.id, emoji: t.emoji, text: t.text })),
    };
    let game: GameView | null = null;
    let championId: string | null = null;
    if (this.phase !== 'lobby' && this.tournament) {
      game = this.buildGame(viewerId);
      championId = this.championId;
    }
    return {
      code: this.code,
      phase: this.phase,
      serverNow: now,
      you: viewerId,
      hostId: this.hostId,
      settings: { ...this.settings },
      players,
      topics,
      game,
      championId,
    };
  }

  private buildGame(viewerId: string): GameView {
    const t = this.tournament!;
    const bracket: BracketMatchView[] = [];
    t.rounds.forEach((round, r) =>
      round.forEach((m, i) =>
        bracket.push({
          id: m.id,
          round: r,
          index: i,
          a: m.a,
          b: m.b,
          winnerId: m.winnerId,
          status: m.status,
          bye: m.bye,
          number: m.number,
        }),
      ),
    );
    const m = this.phase === 'playing' ? this.pointerMatch() : null;
    let current: CurrentMatchView | null = null;
    if (m && m.status !== 'pending' && m.status !== 'done') current = this.buildCurrent(m, viewerId);

    let recap: HistoryItemView[] | null = null;
    if (this.phase === 'finished') {
      recap = [];
      for (const round of t.rounds) {
        for (const mm of round) {
          if (mm.number != null && mm.reveal && mm.topic) {
            recap.push({
              number: mm.number,
              round: mm.round,
              topic: { emoji: mm.topic.emoji, text: mm.topic.text },
              reveal: mm.reveal,
            });
          }
        }
      }
      recap.sort((x, y) => x.number - y.number);
    }

    return {
      roundIndex: Math.min(t.roundIndex, t.rounds.length - 1),
      roundCount: t.rounds.length,
      matchNumber: t.matchCounter,
      totalMatches: t.totalMatches,
      bracket,
      current,
      recap,
    };
  }

  private buildCurrent(m: InternalMatch, viewerId: string): CurrentMatchView {
    const t = this.tournament!;
    const L = this.settings.listenSeconds;
    const isPicker = viewerId === m.a || viewerId === m.b;
    const pickedIds = [...m.picks.keys()];
    const myPick = isPicker && m.picks.has(viewerId) ? this.buildPickedView(m.picks.get(viewerId)!) : null;
    const v: CurrentMatchView = {
      id: m.id,
      number: m.number ?? 0,
      total: t.totalMatches,
      round: m.round,
      roundCount: t.rounds.length,
      topic: m.topic ? { emoji: m.topic.emoji, text: m.topic.text } : null,
      pickerIds: [m.a!, m.b!],
      status: m.status as CurrentMatchView['status'],
      phaseStartedAt: m.phaseStartedAt,
      phaseEndsAt: m.phaseEndsAt,
      pickedIds,
      myPick,
      clips: null,
      listenStartAt: m.listenStartAt,
      eligibleVoterIds: [],
      votedIds: [],
      myVote: null,
      reveal: null,
      listenSeconds: L,
      pickAttempt: m.attempt,
    };
    if ((m.status === 'listening' || m.status === 'voting') && m.sides) {
      const a = this.clipFor(m, 'A');
      const b = this.clipFor(m, 'B');
      if (a && b) v.clips = { A: a, B: b };
    }
    if (m.status === 'voting') {
      v.eligibleVoterIds = this.eligibleVoters(m).map((p) => p.id);
      for (const id of m.votes.keys()) if (!v.eligibleVoterIds.includes(id)) v.eligibleVoterIds.push(id);
      v.votedIds = [...m.votes.keys()];
      v.myVote = m.votes.get(viewerId) ?? null;
    }
    if (m.status === 'reveal') v.reveal = m.reveal;
    return v;
  }

  broadcast(): void {
    if (this.destroyed) return;
    const now = Date.now();
    for (const p of this.players.values()) {
      if (!p.connected || !p.socketId || p.left) continue;
      this.io.to(p.socketId).emit('state', this.buildState(p.id, now));
    }
  }
}

// Yalnızca tip denetimi için kullanılmayan importları dışa aktar (tree-shake edilir).
export type { CurrentMatchView, HistoryItemView };

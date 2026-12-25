import type { Server } from 'socket.io';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOST_GRACE_MS, PREVIEW_MS, PRE_ROLL_MS, REVEAL_MS } from '../shared/constants';
import type { CurrentMatchView, RoomState } from '../shared/types';
import { putSongRecord, type SongRecord } from '../server/src/music';
import { Room, type InternalPlayer } from '../server/src/room';

function makeIo(): Server {
  const io = {
    sockets: { sockets: new Map() },
    to() {
      return { emit() {} };
    },
  };
  return io as unknown as Server;
}

let songSeq = 0;
function regSong(title?: string): string {
  songSeq += 1;
  const id = String(songSeq);
  const rec: SongRecord = {
    key: `itunes:${id}`,
    title: title ?? `Gizli Şarkı ${id}`,
    artist: `Test Sanatçı ${id}`,
    artwork: null,
    durationSec: 180,
    previews: {
      itunes: `https://audio-ssl.itunes.apple.com/preview/${id}.m4a`,
      deezer: `https://cdnt-preview.dzcdn.net/api/1/1/x/${id}.mp3`,
    },
    appleMusicUrl: `https://music.apple.com/tr/song/${id}`,
    deezerUrl: `https://www.deezer.com/track/${id}`,
  };
  putSongRecord(rec);
  return rec.key;
}

interface Ctx {
  room: Room;
  players: InternalPlayer[];
  host: InternalPlayer;
  state: (playerId?: string) => RoomState;
  current: (playerId?: string) => CurrentMatchView;
}

function makeRoom(
  n: number,
  settings?: Partial<{ pickSeconds: number; listenSeconds: number; voteSeconds: number }>,
): Ctx {
  const room = new Room('TEST', makeIo(), () => undefined);
  const players: InternalPlayer[] = [];
  for (let i = 0; i < n; i++) {
    const res = room.addPlayer({ name: `Oyuncu ${i + 1}`, emoji: '🦊' }, `sock-${i}`);
    if (!res.ok) throw new Error('addPlayer failed');
    players.push(res.player);
  }
  room.commit();
  if (settings) {
    const res = room.updateSettings(players[0]!.id, settings);
    if (!res.ok) throw new Error(`settings failed: ${res.error}`);
  }
  const state = (playerId: string = players[0]!.id) => room.buildState(playerId);
  const current = (playerId: string = players[0]!.id) => {
    const s = state(playerId);
    if (!s.game?.current) throw new Error('no current match');
    return s.game.current;
  };
  return { room, players, host: players[0]!, state, current };
}

function advance(ms: number): void {
  vi.advanceTimersByTime(ms);
}

/** Açık olan maç önizlemesini, host "hemen başlat" demiş gibi atlar. */
function skipPreviewIfNeeded(ctx: Ctx): void {
  if (ctx.current().status !== 'preview') return;
  const res = ctx.room.skipPreview(ctx.host.id);
  if (!res.ok) throw new Error(`skipPreview failed: ${res.error}`);
  expect(ctx.current().status).toBe('picking');
}

/** Sıradaki düelloyu baştan sona oynatır (seçim + dinleme + oylama) ve reveal'e getirir. */
function playMatch(
  ctx: Ctx,
  opts: {
    vote?: (eligible: string[]) => Record<string, 'A' | 'B'> | null;
    pick?: (
      pickerId: string,
      order: 'first' | 'second',
    ) => { songKey: string; source: 'itunes' | 'deezer'; startAt: number } | null;
  } = {},
): void {
  skipPreviewIfNeeded(ctx);
  const m = ctx.current();
  expect(m.status).toBe('picking');
  const [p1, p2] = m.pickerIds;
  const d1 = opts.pick ? opts.pick(p1, 'first') : { songKey: regSong(), source: 'itunes' as const, startAt: 5 };
  const d2 = opts.pick ? opts.pick(p2, 'second') : { songKey: regSong(), source: 'itunes' as const, startAt: 3 };
  if (d1) expect(ctx.room.submitPick(p1, d1).ok).toBe(true);
  advance(5); // seçim zamanları farklı olsun (beraberlikte "önce seçen" belirlenebilsin)
  if (d2) expect(ctx.room.submitPick(p2, d2).ok).toBe(true);
  advance(20);
  if (!d1 && !d2) {
    // iki deneme de boş geçerse kura reveal'i oluşur
    advance(ctx.state().settings.pickSeconds * 1000 + 60);
    advance(ctx.state().settings.pickSeconds * 1000 + 60);
    expect(ctx.current().status).toBe('reveal');
    return;
  }
  const afterPicks = ctx.current();
  expect(['listening', 'reveal']).toContain(afterPicks.status);
  if (afterPicks.status === 'listening') {
    advance(PRE_ROLL_MS + 2 * ctx.state().settings.listenSeconds * 1000 + 80);
    expect(ctx.current().status).toBe('voting');
    const v = ctx.current();
    const votes = opts.vote ? opts.vote(v.eligibleVoterIds) : Object.fromEntries(v.eligibleVoterIds.map((id) => [id, 'A']));
    if (votes) {
      for (const [voterId, side] of Object.entries(votes)) {
        expect(ctx.room.submitVote(voterId, side).ok).toBe(true);
      }
    } else {
      advance(ctx.state().settings.voteSeconds * 1000 + 80);
    }
    advance(30);
  }
  expect(ctx.current().status).toBe('reveal');
}

function finishReveal(ctx: Ctx): void {
  advance(REVEAL_MS + 80);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('oda ve lobi kuralları', () => {
  it('oyuncu sınırı ve isim doğrulaması', () => {
    const room = new Room('ABCD', makeIo(), () => undefined);
    expect(room.addPlayer({ name: '   ' }, 's1').ok).toBe(false);
    for (let i = 0; i < 8; i++) {
      expect(room.addPlayer({ name: `P${i}`, emoji: '🐸' }, `s${i}`).ok).toBe(true);
    }
    expect(room.addPlayer({ name: 'Fazla', emoji: '🐸' }, 's9')).toMatchObject({ ok: false, error: 'ROOM_FULL' });
  });

  it('başlatma kuralları: sadece host, en az 3 oyuncu, ayar doğrulama', () => {
    const two = makeRoom(2);
    expect(two.room.startGame(two.players[0]!.id)).toMatchObject({ ok: false, error: 'NOT_ENOUGH_PLAYERS' });

    const three = makeRoom(3);
    expect(three.room.updateSettings(three.players[1]!.id, { pickSeconds: 20 })).toMatchObject({
      ok: false,
      error: 'NOT_HOST',
    });
    expect(three.room.updateSettings(three.host.id, { pickSeconds: 21 })).toMatchObject({ ok: false, error: 'BAD_SETTING' });
    expect(three.room.updateSettings(three.host.id, { listenSeconds: 20 })).toMatchObject({ ok: true });
    expect(three.room.startGame(three.players[1]!.id)).toMatchObject({ ok: false, error: 'NOT_HOST' });
    expect(three.room.startGame(three.host.id)).toMatchObject({ ok: true });
    expect(three.state().phase).toBe('playing');
    // Maç önce "Sıradaki Düello" önizlemesiyle açılır; tema henüz açıklanmaz.
    expect(three.current().status).toBe('preview');
    expect(three.current().topic).toBeNull();
    expect(three.state().game?.totalMatches).toBe(2);
    expect(three.state().settings.listenSeconds).toBe(20);
    advance(PREVIEW_MS - 100);
    expect(three.current().status).toBe('preview');
    advance(200);
    const opened = three.current();
    expect(opened.status).toBe('picking');
    expect(opened.topic?.text.length).toBeGreaterThan(1);
  });

  it('özel konu ekleme / kaldırma ve tekrar kontrolü', () => {
    const ctx = makeRoom(3);
    expect(ctx.room.addTopic(ctx.players[1]!.id, 'a').ok).toBe(false);
    expect(ctx.room.addTopic(ctx.players[1]!.id, 'Kahvaltıda kavga').ok).toBe(true);
    expect(ctx.room.addTopic(ctx.players[2]!.id, 'kahvaltıda kavga').ok).toBe(false);
    expect(ctx.room.addTopic(ctx.players[2]!.id, 'Yol şarkısı').ok).toBe(false); // hazır temayla aynı (Guezzer örnek teması)
    const st = ctx.state();
    expect(st.topics.custom).toHaveLength(1);
    const id = st.topics.custom[0]!.id;
    expect(ctx.room.removeTopic(ctx.players[1]!.id, id)).toMatchObject({ ok: false, error: 'NOT_HOST' });
    expect(ctx.room.removeTopic(ctx.host.id, id)).toMatchObject({ ok: true });
    expect(ctx.state().topics.custom).toHaveLength(0);
  });

  it('host bağlantısı koparsa grace süresi sonunda yetki devredilir', () => {
    const ctx = makeRoom(3);
    ctx.room.handleDisconnect(ctx.host.id, 'sock-0');
    advance(HOST_GRACE_MS - 100);
    expect(ctx.state(ctx.players[1]!.id).hostId).toBe(ctx.host.id);
    advance(200);
    expect(ctx.state(ctx.players[1]!.id).hostId).toBe(ctx.players[1]!.id);
  });
});

describe('turnuva ağacı', () => {
  const cases: Array<[number, number, number]> = [
    // oyuncu sayısı, toplam gerçek maç, ilk turdaki bay sayısı
    [3, 2, 1],
    [4, 3, 0],
    [5, 4, 3],
    [6, 5, 2],
    [7, 6, 1],
    [8, 7, 0],
  ];
  it.each(cases)('%i oyuncu → %i maç, %i bay', (n, totalMatches, byes) => {
    const ctx = makeRoom(n);
    expect(ctx.room.startGame(ctx.host.id)).toMatchObject({ ok: true });
    const g = ctx.state().game!;
    expect(g.totalMatches).toBe(totalMatches);
    expect(g.bracket.filter((m) => m.round === 0 && m.bye)).toHaveLength(byes);
    expect(g.bracket.filter((m) => m.round === 0 && m.bye).every((m) => m.winnerId != null)).toBe(true);
    expect(g.bracket.filter((m) => m.round === 0 && !m.bye).every((m) => m.a && m.b)).toBe(true);
    const m = ctx.current();
    expect(m.status).toBe('preview');
    expect(m.topic).toBeNull();
    expect(m.number).toBe(1);
    advance(PREVIEW_MS + 30);
    expect(ctx.current().status).toBe('picking');
    expect(ctx.current().number).toBe(1);
  });
});

describe('düello akışı', () => {
  it('seçimler oylama bitene kadar gizli kalır, oylama erken bitince sonuç açılır', () => {
    const ctx = makeRoom(4, { listenSeconds: 15 });
    ctx.room.startGame(ctx.host.id);
    advance(PREVIEW_MS + 30);
    const m = ctx.current();
    expect(m.status).toBe('picking');
    const [p1, p2] = m.pickerIds;
    const voterA = ctx.players.find((p) => p.id !== p1 && p.id !== p2)!;
    const voterB = ctx.players.find((p) => p.id !== p1 && p.id !== p2 && p.id !== voterA.id)!;
    const song1 = regSong('Gizli Şarkı Alfa');
    const song2 = regSong('Gizli Şarkı Beta');

    expect(ctx.room.submitPick(voterA.id, { songKey: song1, source: 'itunes', startAt: 2 })).toMatchObject({
      ok: false,
      error: 'NOT_PICKER',
    });
    expect(ctx.room.submitPick(p1, { songKey: 'yok', source: 'itunes', startAt: 0 })).toMatchObject({
      ok: false,
      error: 'SONG_NOT_FOUND',
    });

    expect(ctx.room.submitPick(p1, { songKey: song1, source: 'itunes', startAt: 9.26 }).ok).toBe(true);
    // Sadece bir seçim varken dinleme başlamaz; diğer oyuncu şarkıyı göremez.
    const midState = ctx.state(voterA.id);
    expect(midState.game!.current!.status).toBe('picking');
    expect(JSON.stringify(midState)).not.toContain('Gizli Şarkı Alfa');
    expect(midState.game!.current!.pickedIds).toEqual([p1]);
    // Kendi seçimini görür; başlangıç 30-15=15 sınırına kırpılır (9.3).
    const own = ctx.current(p1);
    expect(own.myPick?.song.title).toBe('Gizli Şarkı Alfa');
    expect(own.myPick?.startAt).toBe(9.3);

    // Aynı oyuncu tekrar seçemez.
    expect(ctx.room.submitPick(p1, { songKey: song2, source: 'itunes', startAt: 0 })).toMatchObject({
      ok: false,
      error: 'ALREADY_PICKED',
    });
    advance(5);
    expect(ctx.room.submitPick(p2, { songKey: song2, source: 'deezer', startAt: 30 }).ok).toBe(true);

    // Dinleme başladı; istemcilere sadece imzalı ses adresleri gider, şarkı adları gizli kalır.
    const listening = ctx.current(voterA.id);
    expect(listening.status).toBe('listening');
    expect(listening.clips).not.toBeNull();
    const listenJson = JSON.stringify(ctx.state(voterA.id));
    expect(listenJson).not.toContain('Gizli Şarkı Alfa');
    expect(listenJson).not.toContain('Gizli Şarkı Beta');
    expect(listenJson).not.toContain('Test Sanatçı');
    // İkinci seçimin başlangıcı 15 sınırına kırpılır; ilk seçimin 9.3'ü A ya da B'dedir.
    expect(ctx.current(p2).myPick?.startAt).toBe(15);
    expect(ctx.current(p2).myPick?.song.previews[0]!.url).toMatch(/^\/api\/audio\?t=/);
    expect([listening.clips!.A.startAt, listening.clips!.B.startAt].sort((a, b) => a - b)).toEqual([9.3, 15]);

    // Dinleme süresi dolunca oylama başlar.
    advance(PRE_ROLL_MS + 2 * 15 * 1000 + 80);
    const voting = ctx.current(voterA.id);
    expect(voting.status).toBe('voting');
    const expectedVoters = ctx.players
      .filter((p) => p.id !== p1 && p.id !== p2)
      .map((p) => p.id)
      .sort();
    expect([...voting.eligibleVoterIds].sort()).toEqual(expectedVoters);

    // Seçiciler oy veremez, geçersiz oy reddedilir, aynı oyuncu iki kez oy veremez.
    expect(ctx.room.submitVote(p1, 'A')).toMatchObject({ ok: false, error: 'NOT_ELIGIBLE' });
    expect(ctx.room.submitVote(voterA.id, 'X')).toMatchObject({ ok: false, error: 'BAD_VOTE' });
    expect(ctx.room.submitVote(voterA.id, 'A').ok).toBe(true);
    expect(ctx.room.submitVote(voterA.id, 'B')).toMatchObject({ ok: false, error: 'ALREADY_VOTED' });
    expect(ctx.current().status).toBe('voting');
    // Son uygun oy gelince oylama beklemeden biter.
    expect(ctx.room.submitVote(voterB.id, 'A').ok).toBe(true);

    const revealState = ctx.state(p1);
    const reveal = revealState.game!.current!;
    expect(reveal.status).toBe('reveal');
    expect(reveal.reveal!.kind).toBe('votes');
    expect(reveal.reveal!.winnerSide).toBe('A');
    expect(reveal.reveal!.totalVotes).toBe(2);
    expect(reveal.reveal!.tieBreak).toBe(false);
    expect(new Set(reveal.reveal!.sides.map((s) => s.pickerId))).toEqual(new Set([p1, p2]));
    const sideA = reveal.reveal!.sides.find((s) => s.side === 'A')!;
    const sideB = reveal.reveal!.sides.find((s) => s.side === 'B')!;
    expect(sideA.votes).toBe(2);
    expect(sideB.votes).toBe(0);
    expect([sideA.pick.song.title, sideB.pick.song.title].sort()).toEqual(['Gizli Şarkı Alfa', 'Gizli Şarkı Beta']);

    // Puanlar: kazanan +100 + 2 oy, kaybeden 0.
    const winnerId = reveal.reveal!.winnerId;
    const pWinner = ctx.state().players.find((p) => p.id === winnerId)!;
    expect(pWinner.score).toBe(102);
    expect(pWinner.wins).toBe(1);
    expect(pWinner.votesReceived).toBe(2);
    expect(pWinner.alive).toBe(true);
    const loserId = winnerId === p1 ? p2 : p1;
    const pLoser = ctx.state().players.find((p) => p.id === loserId)!;
    expect(pLoser.score).toBe(0);
    expect(pLoser.alive).toBe(false);
  });

  it('beraberlikte önce seçimi kilitleyen kazanır', () => {
    const ctx = makeRoom(4, { listenSeconds: 15, voteSeconds: 15 });
    ctx.room.startGame(ctx.host.id);
    advance(PREVIEW_MS + 30);
    const m = ctx.current();
    expect(m.status).toBe('picking');
    const [p1, p2] = m.pickerIds;
    expect(ctx.room.submitPick(p1, { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(7);
    expect(ctx.room.submitPick(p2, { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(PRE_ROLL_MS + 2 * 15 * 1000 + 30);
    const v = ctx.current();
    expect(v.status).toBe('voting');
    expect(v.eligibleVoterIds).toHaveLength(2);
    const [va, vb] = v.eligibleVoterIds;
    expect(ctx.room.submitVote(va!, 'A').ok).toBe(true);
    expect(ctx.room.submitVote(vb!, 'B').ok).toBe(true);
    const r = ctx.current().reveal!;
    expect(r.kind).toBe('votes');
    expect(r.tieBreak).toBe(true);
    expect(r.totalVotes).toBe(2);
    expect(r.sides.find((s) => s.side === 'A')!.votes).toBe(1);
    expect(r.sides.find((s) => s.side === 'B')!.votes).toBe(1);
    expect(r.winnerId).toBe(p1); // önce kilitleyen
    expect(ctx.state().players.find((p) => p.id === p1)!.score).toBe(101); // 100 + 1 oy
    expect(ctx.state().players.find((p) => p.id === p2)!.score).toBe(1); // kaybeden de aldığı oy kadar puan alır
  });

  it('hiç oy gelmezse süre sonunda önce seçen kazanır', () => {
    const ctx = makeRoom(3, { listenSeconds: 15, voteSeconds: 15 });
    ctx.room.startGame(ctx.host.id);
    advance(PREVIEW_MS + 30);
    const m = ctx.current();
    expect(m.status).toBe('picking');
    const [p1, p2] = m.pickerIds;
    expect(ctx.room.submitPick(p1, { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(7);
    expect(ctx.room.submitPick(p2, { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(PRE_ROLL_MS + 2 * 15 * 1000 + 30);
    const v = ctx.current();
    expect(v.status).toBe('voting');
    expect(v.eligibleVoterIds).toHaveLength(1);
    // Oy verilmezse süre dolar.
    advance(15 * 1000 + 60);
    const r = ctx.current().reveal!;
    expect(r.kind).toBe('votes');
    expect(r.tieBreak).toBe(true);
    expect(r.totalVotes).toBe(0);
    expect(r.winnerId).toBe(p1);
    expect(ctx.state().players.find((p) => p.id === p1)!.score).toBe(100);
  });

  it('kimse seçemezse yeni konuyla bir kez tekrar denenir, yine olmazsa kura', () => {
    const ctx = makeRoom(3, { pickSeconds: 20, listenSeconds: 15, voteSeconds: 15 });
    ctx.room.startGame(ctx.host.id);
    advance(PREVIEW_MS + 30);
    const first = ctx.current();
    expect(first.status).toBe('picking');
    expect(first.pickAttempt).toBe(0);
    advance(20 * 1000 + 80);
    const again = ctx.current();
    expect(again.status).toBe('picking');
    expect(again.pickAttempt).toBe(1);
    expect(again.pickerIds).toEqual(first.pickerIds);
    advance(20 * 1000 + 80);
    const reveal = ctx.current();
    expect(reveal.status).toBe('reveal');
    expect(reveal.reveal!.kind).toBe('coinflip');
    const winnerId = reveal.reveal!.winnerId;
    expect([again.pickerIds[0], again.pickerIds[1]]).toContain(winnerId);
    expect(ctx.state().players.find((p) => p.id === winnerId)!.score).toBe(100);
    expect(reveal.reveal!.sides).toHaveLength(0);
    // Kura sonrası oylama yok; reveal süresi dolunca sıradaki maç önce önizlemeyle açılır.
    advance(REVEAL_MS + 80);
    const next = ctx.current();
    expect(next.status).toBe('preview');
    expect(next.number).toBe(2);
    expect(next.topic).toBeNull();
    advance(PREVIEW_MS + 40);
    expect(ctx.current().status).toBe('picking');
  });

  it('süre bitince yalnızca bir rakip seçtiyse hükmen kazanır', () => {
    const ctx = makeRoom(3, { pickSeconds: 20, listenSeconds: 15, voteSeconds: 15 });
    ctx.room.startGame(ctx.host.id);
    advance(PREVIEW_MS + 30);
    const m = ctx.current();
    expect(m.status).toBe('picking');
    const p2 = m.pickerIds[1];
    expect(ctx.room.submitPick(p2, { songKey: regSong(), source: 'itunes', startAt: 4 }).ok).toBe(true);
    advance(20 * 1000 + 80);
    const reveal = ctx.current();
    expect(reveal.status).toBe('reveal');
    expect(reveal.reveal!.kind).toBe('walkover');
    expect(reveal.reveal!.winnerId).toBe(p2);
    expect(reveal.reveal!.sides).toHaveLength(1);
    expect(reveal.reveal!.sides[0]!.pickerId).toBe(p2);
    expect(reveal.reveal!.sides[0]!.pick.startAt).toBe(4);
    expect(ctx.state().players.find((p) => p.id === p2)!.score).toBe(100);
  });
});

describe('tam turnuva (4 oyuncu)', () => {
  it('yarı finaller, final, şampiyon, geri sayım ve tekrar oynama', () => {
    const ctx = makeRoom(4, { listenSeconds: 15, voteSeconds: 15 });
    expect(ctx.room.startGame(ctx.host.id)).toMatchObject({ ok: true });

    // 1. yarı final: kimse oy vermezse süre sonunda önce seçen kazanır.
    playMatch(ctx, { vote: () => null });
    const r1 = ctx.current().reveal!;
    expect(r1.kind).toBe('votes');
    expect(r1.tieBreak).toBe(true);
    expect(r1.totalVotes).toBe(0);
    finishReveal(ctx);

    // 2. yarı final: 1-1 beraberlik → önce seçen kazanır.
    const m2 = ctx.current();
    expect(m2.number).toBe(2);
    const a2 = m2.pickerIds[0];
    playMatch(ctx, { vote: (elig) => ({ [elig[0]!]: 'A', [elig[1]!]: 'B' }) });
    const r2 = ctx.current().reveal!;
    expect(r2.tieBreak).toBe(true);
    expect(r2.winnerId).toBe(a2);
    expect(ctx.state().players.find((p) => p.id === a2)!.score).toBe(101);
    const preFinal = new Map(ctx.state().players.map((p) => [p.id, p.score]));
    finishReveal(ctx);

    // Final
    const final = ctx.current();
    expect(final.number).toBe(3);
    expect(final.total).toBe(3);
    const [f1, f2] = final.pickerIds;
    expect(new Set([f1, f2]).size).toBe(2);
    playMatch(ctx, { vote: (elig) => Object.fromEntries(elig.map((id) => [id, 'A' as const])) });
    const fr = ctx.current().reveal!;
    expect(fr.kind).toBe('votes');
    expect(fr.winnerId).toBe(fr.sides.find((s) => s.side === 'A')!.pickerId);
    // Finalde elenen iki oyuncu oy verdi.
    expect(fr.totalVotes).toBe(2);
    // Şampiyon: önceki puanı + 100 + 2 oy
    expect(ctx.state().players.find((p) => p.id === fr.winnerId)!.score).toBe(preFinal.get(fr.winnerId)! + 102);
    // Final sırasında host "şampiyonu gör" ile reveal'i atlayabilir; host olmayan atlayamaz.
    expect(ctx.room.skipReveal(ctx.players[1]!.id)).toMatchObject({ ok: false, error: 'NOT_HOST' });
    expect(ctx.room.skipReveal(ctx.host.id)).toMatchObject({ ok: true });
    const done = ctx.state();
    expect(done.phase).toBe('finished');
    expect(done.championId).toBe(fr.winnerId);
    expect(done.game!.current).toBeNull();
    expect(done.game!.recap).toHaveLength(3);
    expect(done.game!.recap!.map((r) => r.number)).toEqual([1, 2, 3]);
    expect(done.game!.bracket.every((b) => b.status === 'done')).toBe(true);
    expect(done.players.find((p) => p.id === done.championId)!.wins).toBeGreaterThanOrEqual(1);

    // Yeniden başlatma: sadece host, puanlar sıfır, yeni ağaç kurulur.
    expect(ctx.room.startGame(ctx.players[1]!.id)).toMatchObject({ ok: false, error: 'NOT_HOST' });
    expect(ctx.room.startGame(ctx.host.id)).toMatchObject({ ok: true });
    const fresh = ctx.state();
    expect(fresh.phase).toBe('playing');
    expect(fresh.players.every((p) => p.score === 0 && p.wins === 0 && p.votesReceived === 0)).toBe(true);
    expect(fresh.players.every((p) => p.alive)).toBe(true);
    expect(fresh.game!.recap).toBeNull();
    expect(fresh.game!.bracket.filter((b) => b.status === 'pending')).toHaveLength(2);
    expect(fresh.game!.bracket.filter((b) => b.status === 'preview')).toHaveLength(1);
    expect(fresh.game!.current!.number).toBe(1);
    expect(fresh.game!.current!.status).toBe('preview');
    expect(fresh.championId).toBeNull();
  });

  it('3 oyunculu turnuva: bay geçen finalde yarışır, elenen oy verir', () => {
    const ctx = makeRoom(3, { listenSeconds: 15, voteSeconds: 15 });
    expect(ctx.room.startGame(ctx.host.id)).toMatchObject({ ok: true });
    const g = ctx.state().game!;
    expect(g.bracket.filter((b) => b.round === 0)).toHaveLength(2);
    const byeMatch = g.bracket.find((b) => b.bye)!;
    const byeId = byeMatch.winnerId!;
    expect(g.bracket.find((b) => b.status === 'preview')!.number).toBe(1);
    const semi = ctx.current();
    expect(semi.status).toBe('preview');
    expect(semi.pickerIds).not.toContain(byeId);
    skipPreviewIfNeeded(ctx);
    expect(ctx.room.submitPick(semi.pickerIds[0], { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(5);
    expect(ctx.room.submitPick(semi.pickerIds[1], { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(PRE_ROLL_MS + 2 * 15 * 1000 + 80);
    const voting = ctx.current();
    expect(voting.status).toBe('voting');
    // Yarı finalde oy veren tek kişi bay geçen oyuncudur.
    expect(voting.eligibleVoterIds).toEqual([byeId]);
    expect(ctx.room.submitVote(byeId, 'A').ok).toBe(true);
    const semiReveal = ctx.current().reveal!;
    const semiWinner = semiReveal.winnerId;
    const semiLoser = semiReveal.sides.find((s) => s.pickerId !== semiWinner)!.pickerId;
    advance(REVEAL_MS + 80);
    // Final: bay oyuncu + yarı final kazananı
    const final = ctx.current();
    expect(final.number).toBe(2);
    expect(final.round).toBe(1);
    expect(final.status).toBe('preview');
    expect(final.topic).toBeNull();
    expect(new Set(final.pickerIds)).toEqual(new Set([byeId, semiWinner]));
    expect(ctx.state().game!.recap).toBeNull(); // turnuva bitmeden recap gönderilmez
    skipPreviewIfNeeded(ctx);
    expect(ctx.room.submitPick(final.pickerIds[0], { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(5);
    expect(ctx.room.submitPick(final.pickerIds[1], { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(PRE_ROLL_MS + 2 * 15 * 1000 + 80);
    const fv = ctx.current();
    expect(fv.status).toBe('voting');
    // Finalde oy veren: yarı finalde elenen oyuncu
    expect(fv.eligibleVoterIds).toEqual([semiLoser]);
    for (const id of fv.eligibleVoterIds) expect(ctx.room.submitVote(id, 'A').ok).toBe(true);
    const fr = ctx.current().reveal!;
    const championId = fr.winnerId;
    finishReveal(ctx);
    const done = ctx.state();
    expect(done.phase).toBe('finished');
    expect(done.championId).toBe(championId);
    expect(done.game!.recap).toHaveLength(2);
    expect(done.game!.recap!.map((r) => r.number)).toEqual([1, 2]);
    const roundsR1 = done.game!.bracket.filter((b) => b.round === 1);
    expect(roundsR1).toHaveLength(1);
    expect(new Set([roundsR1[0]!.a, roundsR1[0]!.b])).toEqual(new Set([byeId, semiWinner]));
  });

  it('5 oyunculu turnuvada bay geçenler otomatik ilerler ve final oynanır', () => {
    const ctx = makeRoom(5, { listenSeconds: 15, voteSeconds: 15 });
    expect(ctx.room.startGame(ctx.host.id)).toMatchObject({ ok: true });
    // İlk turda 1 gerçek maç + 3 bay var → toplam 4 gerçek maç.
    const g0 = ctx.state().game!;
    expect(g0.totalMatches).toBe(4);
    expect(g0.bracket.filter((b) => b.round === 0 && b.bye)).toHaveLength(3);
    // 1. tur maçı
    playMatch(ctx);
    finishReveal(ctx);
    // Yarı finaller (2 maç) — ikisinde de oy verilir, ilk seçen kazanır.
    for (let i = 0; i < 2; i++) {
      expect(ctx.current().number).toBe(i + 2);
      playMatch(ctx);
      finishReveal(ctx);
    }
    // Final
    const final = ctx.current();
    expect(final.number).toBe(4);
    expect(final.round).toBe(2);
    expect(final.total).toBe(4);
    playMatch(ctx);
    finishReveal(ctx);
    const done = ctx.state();
    expect(done.phase).toBe('finished');
    expect(done.championId).toBeTruthy();
    expect(done.game!.recap).toHaveLength(4);
    expect(done.players.every((p) => p.spectator === false)).toBe(true);
  });
});

describe('maç öncesi önizleme (Sıradaki Düello)', () => {
  it('maç önce önizlemeyle açılır, tema gizli kalır, süre bitince seçim başlar', () => {
    const ctx = makeRoom(4, { pickSeconds: 20, listenSeconds: 15, voteSeconds: 15 });
    expect(ctx.room.startGame(ctx.host.id)).toMatchObject({ ok: true });
    const m = ctx.current();
    expect(m.status).toBe('preview');
    expect(m.topic).toBeNull();
    expect(m.number).toBe(1);
    expect(m.phaseEndsAt - m.phaseStartedAt).toBe(PREVIEW_MS);
    expect(m.pickedIds).toEqual([]);
    expect(m.clips).toBeNull();
    expect(m.myPick).toBeNull();
    // Önizleme sırasında seçim yapılamaz.
    expect(ctx.room.submitPick(m.pickerIds[0], { songKey: regSong(), source: 'itunes', startAt: 0 })).toMatchObject({
      ok: false,
      error: 'BAD_PHASE',
    });
    // Önizlemeyi yalnızca oda sahibi atlayabilir.
    expect(ctx.room.skipPreview(ctx.players[1]!.id)).toMatchObject({ ok: false, error: 'NOT_HOST' });
    // Süre dolmadan seçim başlamaz; süre dolunca tema açıklanır ve tam seçim süresi başlar.
    advance(PREVIEW_MS - 150);
    expect(ctx.current().status).toBe('preview');
    expect(ctx.current().topic).toBeNull();
    advance(250);
    const pk = ctx.current();
    expect(pk.status).toBe('picking');
    expect(pk.topic).not.toBeNull();
    expect(pk.topic!.text.length).toBeGreaterThan(1);
    const remain = pk.phaseEndsAt - Date.now();
    expect(remain).toBeGreaterThan(20 * 1000 - 400);
    expect(remain).toBeLessThanOrEqual(20 * 1000);
    // Seçim başladıktan sonra önizleme atlanamaz.
    expect(ctx.room.skipPreview(ctx.host.id)).toMatchObject({ ok: false, error: 'NOTHING_TO_SKIP' });
  });

  it('host önizlemeyi hemen başlatabilir; sonraki maç da önizlemeyle açılır', () => {
    const ctx = makeRoom(3, { listenSeconds: 15, voteSeconds: 15 });
    ctx.room.startGame(ctx.host.id);
    expect(ctx.current().status).toBe('preview');
    expect(ctx.room.skipPreview(ctx.host.id)).toMatchObject({ ok: true });
    const pk = ctx.current();
    expect(pk.status).toBe('picking');
    expect(pk.topic).not.toBeNull();
    // Yarı finali oyna → final maçı yeniden önizlemeyle açılmalı.
    playMatch(ctx);
    finishReveal(ctx);
    const fin = ctx.current();
    expect(fin.status).toBe('preview');
    expect(fin.number).toBe(2);
    expect(fin.topic).toBeNull();
    expect(fin.pickerIds).toHaveLength(2);
    advance(PREVIEW_MS + 40);
    expect(ctx.current().status).toBe('picking');
    expect(ctx.current().topic).not.toBeNull();
  });
});

describe('bağlantı ve yeniden katılma', () => {
  it('token ile yeniden katılma oyuncuyu geri getirir, yanlış token reddedilir', () => {
    const ctx = makeRoom(3);
    ctx.room.handleDisconnect(ctx.players[1]!.id, 'sock-1');
    expect(ctx.state().players[1]!.connected).toBe(false);
    expect(ctx.room.rejoin('yanlis-token', 'new-sock')).toBeNull();
    const back = ctx.room.rejoin(ctx.players[1]!.token, 'new-sock');
    expect(back?.id).toBe(ctx.players[1]!.id);
    expect(ctx.state().players[1]!.connected).toBe(true);
  });

  it('oyun sırasında katılan seyirci oy verir, sonraki turnuvada yarışır', () => {
    const ctx = makeRoom(3, { listenSeconds: 15, voteSeconds: 15 });
    ctx.room.startGame(ctx.host.id);
    const late = ctx.room.addPlayer({ name: 'Geç Kalan', emoji: '🐼' }, 'sock-late');
    expect(late.ok).toBe(true);
    ctx.room.commit();
    const st = ctx.state();
    expect(st.players).toHaveLength(4);
    expect(st.players.find((p) => p.name === 'Geç Kalan')!.spectator).toBe(true);
    // Oynanan maçta seyirci de oy verenler arasında (4 kişiden 2 seçici → 2 oy veren).
    const m = ctx.current();
    expect(m.status).toBe('preview');
    skipPreviewIfNeeded(ctx);
    const [p1, p2] = m.pickerIds;
    expect(ctx.room.submitPick(p1, { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(5);
    expect(ctx.room.submitPick(p2, { songKey: regSong(), source: 'itunes', startAt: 0 }).ok).toBe(true);
    advance(PRE_ROLL_MS + 2 * 15 * 1000 + 80);
    const voting = ctx.current();
    expect(voting.status).toBe('voting');
    expect(voting.eligibleVoterIds).toHaveLength(2);
    expect(voting.eligibleVoterIds).toContain(late.ok ? late.player.id : '');
    for (const id of voting.eligibleVoterIds) expect(ctx.room.submitVote(id, 'A').ok).toBe(true);
    advance(30);
    expect(ctx.current().status).toBe('reveal');
    finishReveal(ctx);
    // İkinci maç (final) — 3 kişilik ağaçta 2 maç var; seyirci yarışmıyor.
    playMatch(ctx);
    finishReveal(ctx);
    const done = ctx.state();
    expect(done.phase).toBe('finished');
    expect(done.players.find((p) => p.name === 'Geç Kalan')!.score).toBe(0);
    expect(ctx.room.startGame(ctx.host.id)).toMatchObject({ ok: true });
    const fresh = ctx.state();
    expect(fresh.players.find((p) => p.name === 'Geç Kalan')!.spectator).toBe(false);
    expect(fresh.players.find((p) => p.name === 'Geç Kalan')!.alive).toBe(true);
    expect(fresh.game!.totalMatches).toBe(3);
  });
});

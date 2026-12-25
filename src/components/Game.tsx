import { useEffect, useState } from 'react';
import { PREVIEW_MS, PRE_ROLL_MS, REVEAL_MS } from '../../shared/constants';
import type { CurrentMatchView, PlayerView, RevealSideView, RevealVoteView, RoomState, Side } from '../../shared/types';
import type { RoomActions } from '../lib/actions';
import { playManual, startDuelAudio, stopAllAudio, stopManual, unlockAudio, useAudio } from '../lib/audio';
import { clamp, cls, roundLabel, ytMusicUrl } from '../lib/format';
import { useServerNow } from '../lib/useServerNow';
import { Artwork } from './Artwork';
import { Avatar } from './Avatar';
import { Bracket } from './Bracket';
import { Confetti } from './Confetti';
import { PickPanel } from './PickPanel';
import { VolumeSlider } from './VolumeSlider';
import {
  IconArrowRight,
  IconCheck,
  IconCrown,
  IconExternal,
  IconMic,
  IconPlay,
  IconSpeakerOff,
  IconSpeakerOn,
  IconStop,
  IconUsers,
} from './icons';

const RING_C = 2 * Math.PI * 33;

export function Game({ state, actions }: { state: RoomState; actions: RoomActions }) {
  const game = state.game;
  const match = game?.current ?? null;
  const me = state.players.find((p) => p.id === state.you);

  // Maç veya aşama değişince önceki aşamadan kalan tüm sesleri (düello + tekrar dinleme) kes.
  useEffect(
    () => () => {
      stopAllAudio();
    },
    [state.phase, match?.id, match?.status],
  );

  if (!game || !match || !me) {
    return (
      <main className="page game-page">
        <div className="card loading-card">
          <span className="spinner" /> Sıradaki düello hazırlanıyor…
        </div>
      </main>
    );
  }

  return (
    <main className="page game-page">
      <div className="game-layout">
        <section className="game-main">
          <MatchHeader state={state} match={match} />
          {match.status === 'preview' && <PreviewPanel state={state} match={match} actions={actions} />}
          {match.status === 'picking' && <PickPanel state={state} match={match} actions={actions} />}
          {match.status === 'listening' && <ListenPanel state={state} match={match} actions={actions} />}
          {match.status === 'voting' && <VotePanel state={state} match={match} actions={actions} />}
          {match.status === 'reveal' && <RevealPanel state={state} match={match} actions={actions} />}
        </section>

        <aside className="game-side">
          {match.status !== 'preview' && (
            <section className="side-card">
              <div className="side-head">
                <h3>🗺️ Turnuva ağacı</h3>
                <span className="side-sub">
                  Maç {match.number}/{match.total}
                </span>
              </div>
              <Bracket state={state} />
            </section>
          )}
          <Scoreboard state={state} />
        </aside>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Maç öncesi önizleme: "Sıradaki Düello" (kura ekranı)
// ---------------------------------------------------------------------------

function PreviewPanel({ state, match: m, actions }: { state: RoomState; match: CurrentMatchView; actions: RoomActions }) {
  const [skipping, setSkipping] = useState(false);
  const [pa, pb] = [state.players.find((p) => p.id === m.pickerIds[0]), state.players.find((p) => p.id === m.pickerIds[1])];
  if (!pa || !pb) return null;
  const meId = state.you;
  const isHost = state.hostId === meId;
  const iAmPicker = pa.id === meId || pb.id === meId;
  const opponent = pa.id === meId ? pb : pb.id === meId ? pa : null;
  const isDraw = m.round === 0 && m.number === 1;
  const isFinal = m.round === m.roundCount - 1;

  const skip = async () => {
    if (skipping) return;
    setSkipping(true);
    const res = await actions.skipPreview();
    if (!res.ok) setSkipping(false);
  };

  return (
    <section className="panel preview-panel">
      <div className="preview-head">
        <span className="kicker kicker-sun rotate-neg">{isDraw ? '🎲 kura çekildi' : '🎺 sıradaki düello'}</span>
        <h2>{isDraw ? 'Kura çekildi!' : isFinal ? 'Final zamanı!' : 'Sıradaki düello'}</h2>
        <p>
          {isDraw
            ? 'Eşleşmeler belli oldu. İlk düellonun teması birazdan açıklanacak.'
            : isFinal
              ? 'Şampiyonluk maçı birazdan başlıyor. Tema geri sayımdan sonra açıklanacak.'
              : 'Tema birazdan açıklanacak; ardından iki rakip şarkı aramaya başlayacak.'}
        </p>
      </div>

      <div className="versus-card">
        <VersusSide p={pa} isMe={pa.id === meId} />
        <div className="versus-mid" aria-hidden="true">
          <span className="vs-badge vs-big">VS</span>
        </div>
        <VersusSide p={pb} isMe={pb.id === meId} />
      </div>

      <div className="preview-note">
        {iAmPicker && opponent ? (
          <>
            <IconMic size={18} />
            <span>
              Sıra sende: <strong>{opponent.emoji} {opponent.name}</strong> ile karşılaşacaksın. Tema açılınca{' '}
              {state.settings.pickSeconds} saniyelik seçim süren başlayacak.
            </span>
          </>
        ) : (
          <>
            <IconUsers size={18} />
            <span>
              Bu düelloda yarışmıyorsun; ama birazdan <strong>oy vermen</strong> için A ve B çalacak. Şimdilik kimin
              kiminle eşleştiğine bak.
            </span>
          </>
        )}
      </div>

      <div className="preview-bracket">
        <div className="side-head">
          <h3>🗺️ Turnuva ağacı</h3>
          <span className="side-sub">
            Maç {m.number}/{m.total}
          </span>
        </div>
        <Bracket state={state} />
      </div>

      <div className="preview-foot">
        {isHost ? (
          <button type="button" className="btn btn-primary btn-lg" onClick={() => void skip()} disabled={skipping}>
            {skipping ? 'Başlatılıyor…' : 'Hemen başlat'} <IconArrowRight size={18} />
          </button>
        ) : (
          <span className="preview-wait">Tema birazdan açıklanacak — geri sayım sürüyor…</span>
        )}
      </div>
    </section>
  );
}

function VersusSide({ p, isMe }: { p: PlayerView; isMe: boolean }) {
  return (
    <div className={cls('versus-side', isMe && 'is-me')} style={{ ['--pcolor' as string]: p.color }}>
      <Avatar emoji={p.emoji} color={p.color} size={78} />
      <strong className="versus-name">{p.name}</strong>
      {isMe ? (
        <span className="versus-tag is-you">sen</span>
      ) : (
        <span className="versus-tag is-ghost">{p.isHost ? 'oda sahibi' : 'rakip'}</span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Maç başlığı: tur, tema ve sayaç
// ---------------------------------------------------------------------------

function MatchHeader({ state, match: m }: { state: RoomState; match: CurrentMatchView }) {
  const now = useServerNow(100);
  const roundMatches = state.game?.bracket.filter((b) => b.round === m.round).length ?? 1;
  const L = m.listenSeconds;

  let remainingMs = 0;
  let totalMs = 1000;
  let label = '';
  if (m.status === 'preview') {
    remainingMs = m.phaseEndsAt - now;
    totalMs = PREVIEW_MS;
    label = 'Hazırlık';
  } else if (m.status === 'picking') {
    remainingMs = m.phaseEndsAt - now;
    totalMs = state.settings.pickSeconds * 1000;
    label = 'Seçim';
  } else if (m.status === 'listening') {
    const start = m.listenStartAt ?? m.phaseStartedAt;
    totalMs = L * 1000;
    if (now < start) {
      remainingMs = start - now;
      totalMs = PRE_ROLL_MS;
      label = 'Hazırlık';
    } else if (now < start + L * 1000) {
      remainingMs = start + L * 1000 - now;
      label = 'Şarkı A';
    } else {
      remainingMs = Math.max(0, m.phaseEndsAt - now);
      label = 'Şarkı B';
    }
  } else if (m.status === 'voting') {
    remainingMs = m.phaseEndsAt - now;
    totalMs = state.settings.voteSeconds * 1000;
    label = 'Oylama';
  } else {
    remainingMs = m.phaseEndsAt - now;
    totalMs = REVEAL_MS;
    label = 'Sonuç';
  }

  const secs = Math.max(0, Math.ceil(remainingMs / 1000));
  const frac = clamp(remainingMs / totalMs, 0, 1);
  const urgent = remainingMs <= 5200 && remainingMs > 0;

  return (
    <header className="match-header">
      <div className="match-meta">
        <span className="kicker kicker-grape rotate-neg">{roundLabel(roundMatches)}</span>
        <span className="match-count">
          Maç {m.number} / {m.total}
        </span>
      </div>
      <div className={cls('topic-banner', !m.topic && 'is-preview')}>
        {m.topic ? (
          <>
            <span className="topic-emoji" aria-hidden="true">
              {m.topic.emoji}
            </span>
            <div className="topic-text">
              <span className="topic-kicker">Tema</span>
              <h2>{m.topic.text}</h2>
            </div>
          </>
        ) : (
          <>
            <span className="topic-emoji" aria-hidden="true">
              🎺
            </span>
            <div className="topic-text">
              <span className="topic-kicker">Sıradaki düello</span>
              <h2>Tema birazdan…</h2>
            </div>
          </>
        )}
        <div
          className={cls('timer-ring', urgent && 'is-urgent')}
          role="timer"
          aria-label={`${label}: ${secs} saniye kaldı`}
        >
          <svg viewBox="0 0 80 80" width="76" height="76" aria-hidden="true">
            <circle cx="40" cy="40" r="33" className="ring-bg" />
            <circle
              cx="40"
              cy="40"
              r="33"
              className="ring-fg"
              strokeDasharray={RING_C}
              strokeDashoffset={RING_C * (1 - frac)}
            />
          </svg>
          <div className="timer-center">
            <strong>{secs}</strong>
            <span>{label}</span>
          </div>
        </div>
      </div>
    </header>
  );
}

// ---------------------------------------------------------------------------
// Dinleme: A ve B kör olarak çalar
// ---------------------------------------------------------------------------

function ListenPanel({ state, match: m, actions }: { state: RoomState; match: CurrentMatchView; actions: RoomActions }) {
  const now = useServerNow(80);
  const audio = useAudio();
  const me = state.players.find((p) => p.id === state.you);
  const L = m.listenSeconds;
  const start = m.listenStartAt ?? m.phaseStartedAt;
  const aEnd = start + L * 1000;
  const pre = now < start;
  const side: Side | null = pre ? null : now < aEnd ? 'A' : 'B';
  const clips = m.clips;
  const audioRunning = audio.ctxState === 'running';
  const audioOn = !!me?.audioOn;
  const [stoppedByMe, setStoppedByMe] = useState(false);
  const [resumeTick, setResumeTick] = useState(0);

  useEffect(() => {
    setStoppedByMe(false);
  }, [m.id]);

  // Sekme arka plandan dönünce (ses güvenlik için kesilmişti) kaldığı yerden devam et.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') setResumeTick((t) => t + 1);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!audioOn || stoppedByMe || !clips || !audioRunning) return undefined;
    return startDuelAudio({ clips, listenStartAt: start, listenSeconds: L });
  }, [m.id, audioOn, stoppedByMe, clips?.A.url, clips?.B.url, audioRunning, start, L, resumeTick]);

  const speakers = state.players.filter((p) => p.connected && p.audioOn);
  const overall = clamp((now - start) / (2 * L * 1000), 0, 1);
  const sideProgress =
    pre ? 0 : side === 'A' ? clamp((now - start) / (L * 1000), 0, 1) : clamp((now - aEnd) / (L * 1000), 0, 1);

  return (
    <section className="panel listen-panel">
      <div className="listen-head">
        <span className="kicker kicker-sun rotate-1">🎧 kör dinleme</span>
        <h2>{pre ? 'Kulaklar hazır olsun…' : side === 'A' ? 'Şarkı A çalıyor' : 'Şarkı B çalıyor'}</h2>
        <p>Kimin seçtiği belli değil. Sadece kulağına ve temaya güven.</p>
      </div>

      {clips ? (
        <div className="stage">
          <StageCard side="A" status={pre ? 'wait' : side === 'A' ? 'playing' : 'done'} progress={side === 'A' ? sideProgress : pre ? 0 : 1} />
          <div className="stage-vs" aria-hidden="true">
            <span className="vs-badge">VS</span>
          </div>
          <StageCard side="B" status={pre ? 'wait' : side === 'B' ? 'playing' : 'next'} progress={side === 'B' ? sideProgress : 0} />
        </div>
      ) : (
        <div className="search-state">
          <span className="spinner" /> Ses hazırlanıyor…
        </div>
      )}

      <div className="listen-progress" aria-hidden="true">
        <div className="listen-progress-track">
          <div className="listen-progress-fill" style={{ width: `${overall * 100}%` }} />
        </div>
        <div className="listen-progress-labels">
          <span className={cls(pre && 'is-on')}>Hazırlık</span>
          <span className={cls(side === 'A' && 'is-on')}>Şarkı A</span>
          <span className={cls(side === 'B' && 'is-on')}>Şarkı B</span>
          <span>Oylama</span>
        </div>
      </div>

      {audioOn && !audioRunning && !stoppedByMe && (
        <button type="button" className="btn btn-sun btn-lg btn-block unlock-banner" onClick={() => void unlockAudio()}>
          <IconSpeakerOn size={20} /> Sesi başlat — tarayıcı sesi engelledi, buraya dokun
        </button>
      )}

      <div className="listen-controls-row">
        {audioOn ? (
          <button
            type="button"
            className={cls('btn btn-sm', stoppedByMe ? 'btn-mint' : 'btn-paper')}
            onClick={() => setStoppedByMe((s) => !s)}
            aria-pressed={stoppedByMe}
            title={stoppedByMe ? 'Sesi kaldığın yerden sürdür' : 'Bu cihazdaki sesi durdur'}
          >
            {stoppedByMe ? (
              <>
                <IconPlay size={15} /> Devam et
              </>
            ) : (
              <>
                <IconStop size={15} /> Sesi durdur
              </>
            )}
          </button>
        ) : (
          <button type="button" className="btn btn-sm btn-paper" onClick={() => void actions.setAudio(true)}>
            <IconSpeakerOn size={15} /> Bu cihazda da çal
          </button>
        )}
        <VolumeSlider compact label="Müzik ses seviyesi" />
      </div>

      {!audioOn ? (
        <div className="listen-device-note">
          <IconSpeakerOff size={18} />
          <span>Bu cihazda ses kapalı.</span>
        </div>
      ) : stoppedByMe ? (
        <div className="listen-device-note">
          <IconSpeakerOff size={18} />
          <span>Ses bu cihazda durduruldu. “Devam et” ile kaldığın yerden sürer.</span>
        </div>
      ) : (
        <div className="listen-device-note is-on">
          <IconSpeakerOn size={18} />
          <span>
            {pre
              ? 'Ses bu cihazda açık — birazdan başlıyor…'
              : side === 'A'
                ? 'Ses bu cihazda açık — Şarkı A çalıyor.'
                : 'Ses bu cihazda açık — Şarkı B çalıyor.'}{' '}
            Başka cihazlar da çalıyorsa yankı olabilir.
          </span>
        </div>
      )}

      <div className={cls('speakers-line', speakers.length === 0 && 'is-warning')}>
        {speakers.length === 0 ? (
          <>
            <IconSpeakerOff size={16} />
            <span>
              Şu an <strong>hiçbir cihazda ses açık değil</strong> — kimse duymuyor! Hemen bir cihazdan açın.
            </span>
          </>
        ) : (
          <>
            <IconSpeakerOn size={16} />
            <span>Ses çalan cihazlar: {speakers.map((p) => `${p.emoji} ${p.name}`).join(', ')}</span>
          </>
        )}
      </div>
    </section>
  );
}

function StageCard({
  side,
  status,
  progress,
}: {
  side: Side;
  status: 'wait' | 'playing' | 'next' | 'done';
  progress: number;
}) {
  const label =
    status === 'playing' ? 'Çalıyor' : status === 'done' ? 'Bitti' : status === 'next' ? 'Sırada' : 'Hazırlanıyor';
  return (
    <div className={cls('stage-card', `stage-${side.toLowerCase()}`, `is-${status}`)}>
      <div className="stage-top">
        <span className="stage-letter">{side}</span>
        <span className="stage-pill">
          {status === 'playing' && (
            <span className="eq" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
          )}
          {status === 'done' && <IconCheck size={14} />}
          {label}
        </span>
      </div>
      <div className={cls('vinyl stage-vinyl', status === 'playing' && 'is-spinning')} aria-hidden="true">
        <div className="vinyl-label">{side}</div>
      </div>
      <div className="stage-title">Şarkı {side}</div>
      <div className="stage-bar">
        <div className="stage-bar-fill" style={{ width: `${Math.round(clamp(progress, 0, 1) * 100)}%` }} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Oylama
// ---------------------------------------------------------------------------

function VotePanel({ state, match: m, actions }: { state: RoomState; match: CurrentMatchView; actions: RoomActions }) {
  const audio = useAudio();
  const me = state.players.find((p) => p.id === state.you);
  const L = m.listenSeconds;
  const isPicker = m.pickerIds.includes(state.you);
  const eligible = m.eligibleVoterIds.includes(state.you) && !isPicker;
  const voted = m.myVote;
  const canVote = eligible && !voted;
  const [selected, setSelected] = useState<Side | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [voteErr, setVoteErr] = useState<string | null>(null);

  useEffect(() => {
    setSelected(null);
    setSubmitting(false);
    setVoteErr(null);
  }, [m.id]);

  if (!m.clips || !me) {
    return (
      <section className="panel">
        <div className="search-state">
          <span className="spinner" /> Yükleniyor…
        </div>
      </section>
    );
  }
  const clips = m.clips;

  const play = (side: Side) => {
    const key = `vote:${m.id}:${side}`;
    if (audio.playingKey === key) {
      stopManual();
      return;
    }
    void playManual(key, clips[side].url, clips[side].startAt, L).catch(() => undefined);
  };

  const submit = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    setVoteErr(null);
    const res = await actions.vote(selected);
    if (!res.ok) {
      setVoteErr(res.error === 'ALREADY_VOTED' ? 'Oyini zaten kullandın.' : 'Oy verilemedi, tekrar dene.');
      setSubmitting(false);
    }
  };

  const votedCount = m.votedIds.length;
  const eligibleCount = m.eligibleVoterIds.length;
  const heading = isPicker
    ? 'Şarkılar dinlendi, oylama başladı!'
    : voted
      ? 'Oyun kilitlendi!'
      : 'Hangisi bu temaya daha uygun?';
  const sub = isPicker
    ? 'Sen bu düellonun yarışmacısısın; oyu diğerleri veriyor. İstersen A ve B’yi tekrar dinleyebilirsin.'
    : voted
      ? 'Diğerleri oy verirken A ve B’yi tekrar dinleyebilirsin.'
      : 'Şarkıların kime ait olduğu gizli. Temaya hangisi daha çok yakışıyorsa ona oy ver.';

  return (
    <section className="panel vote-panel">
      <div className="vote-head">
        <span className="kicker kicker-coral rotate-neg">🗳️ oylama zamanı</span>
        <h2>{heading}</h2>
        <p>{sub}</p>
      </div>

      <div className="vote-stage">
        {(['A', 'B'] as const).map((side) => {
          const key = `vote:${m.id}:${side}`;
          const playing = audio.playingKey === key;
          const buffering = audio.bufferingKey === key;
          const chosen = canVote ? selected === side : voted === side;
          return (
            <div
              key={side}
              className={cls(
                'vote-card',
                `vote-${side.toLowerCase()}`,
                chosen && 'is-selected',
                canVote && 'is-clickable',
                voted === side && 'is-voted',
              )}
              role={canVote ? 'button' : undefined}
              tabIndex={canVote ? 0 : undefined}
              aria-pressed={canVote ? selected === side : undefined}
              aria-label={canVote ? `Şarkı ${side}'ya oy ver` : undefined}
              onClick={() => {
                if (canVote) {
                  setSelected(side);
                  setVoteErr(null);
                }
              }}
              onKeyDown={(e) => {
                if (canVote && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setSelected(side);
                  setVoteErr(null);
                }
              }}
            >
              <div className="vote-top">
                <span className="stage-letter">{side}</span>
                {chosen && (
                  <span className="vote-check" aria-hidden="true">
                    <IconCheck size={20} />
                  </span>
                )}
              </div>
              <div className={cls('vinyl stage-vinyl', playing && 'is-spinning')} aria-hidden="true">
                <div className="vinyl-label">{side}</div>
              </div>
              <div className="vote-title">Şarkı {side}</div>
              <button
                type="button"
                className="btn btn-sm vote-play"
                onClick={(e) => {
                  e.stopPropagation();
                  play(side);
                }}
                aria-label={`Şarkı ${side}'yi ${playing ? 'durdur' : 'dinle'}`}
              >
                {buffering ? <span className="spinner spinner-sm" /> : playing ? <IconStop size={15} /> : <IconPlay size={15} />}
                {buffering ? 'Yükleniyor…' : playing ? 'Durdur' : 'Dinle'}
              </button>
            </div>
          );
        })}
      </div>

      {voteErr && (
        <p className="form-error" role="alert">
          {voteErr}
        </p>
      )}

      {canVote && (
        <div className="vote-confirm">
          <button
            type="button"
            className="btn btn-primary btn-xl btn-block"
            disabled={!selected || submitting}
            onClick={() => void submit()}
          >
            {submitting ? 'Oy kilitleniyor…' : selected ? `Oyumu ${selected}’ya ver` : 'Önce bir şarkı seç'}
          </button>
        </div>
      )}

      {voted && (
        <div className="vote-done">
          <IconCheck size={17} /> Oy verildi: <strong>Şarkı {voted}</strong> — diğerleri bekleniyor…
        </div>
      )}

      {isPicker && (
        <div className="vote-wait-picker">
          <span className="waiting-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>Oylar sayılıyor… Sonuç az sonra açıklanacak.</span>
        </div>
      )}

      <div className="vote-status">
        <div className="voter-dots" aria-label="Oy verenler">
          {m.eligibleVoterIds.map((id) => {
            const p = state.players.find((x) => x.id === id);
            if (!p) return null;
            const did = m.votedIds.includes(id);
            return (
              <span
                key={id}
                className={cls('voter-chip', did && 'is-done')}
                title={`${p.name}${did ? ' oy verdi' : ' henüz oy vermedi'}`}
              >
                <Avatar emoji={p.emoji} color={p.color} size={27} />
                {did && (
                  <span className="voter-check">
                    <IconCheck size={10} />
                  </span>
                )}
              </span>
            );
          })}
          {eligibleCount === 0 && <span className="no-voters">Oy verecek başka oyuncu yok.</span>}
        </div>
        <span className="vote-count">
          {votedCount}/{eligibleCount} oy kullanıldı
        </span>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Sonuç açıklama
// ---------------------------------------------------------------------------

function RevealPanel({ state, match: m, actions }: { state: RoomState; match: CurrentMatchView; actions: RoomActions }) {
  const r = m.reveal;
  const now = useServerNow(100);
  if (!r) return null;
  const winner = state.players.find((p) => p.id === r.winnerId);
  const isHost = state.hostId === state.you;
  const isFinal = m.number >= m.total;
  const remaining = Math.max(0, m.phaseEndsAt - now);
  const secs = Math.max(1, Math.ceil(remaining / 1000));
  const iWon = r.winnerId === state.you;

  let subtitle = '';
  if (r.kind === 'walkover') {
    subtitle = 'Rakibi süre dolmadan şarkı seçemedi.';
  } else if (r.kind === 'coinflip') {
    subtitle = 'İkisi de süre içinde şarkı seçemedi; kura atıldı.';
  } else {
    const winVotes = r.sides.find((s) => s.side === r.winnerSide)?.votes ?? 0;
    const loseVotes = r.sides.find((s) => s.side !== r.winnerSide)?.votes ?? 0;
    if (r.tieBreak) {
      subtitle =
        r.totalVotes === 0
          ? 'Kimse oy kullanmadı; önce seçtiği için kazandı.'
          : `Oylar berabere (${winVotes} - ${loseVotes}); önce seçtiği için kazandı.`;
    } else {
      subtitle = `${winVotes} - ${loseVotes} oyla kazandı.`;
    }
  }

  return (
    <section className="panel reveal-panel">
      {iWon && r.kind !== 'coinflip' && <Confetti fireKey={m.id} pieces={80} />}
      <div className="reveal-head">
        <span className="kicker kicker-mint rotate-neg">🏁 sonuç</span>
        <h2>
          {r.kind === 'coinflip'
            ? `🎲 Kura ${winner?.emoji ?? ''} ${winner?.name ?? ''}’e güldü!`
            : `🎉 ${winner?.emoji ?? ''} ${winner?.name ?? ''} tur atladı!`}
        </h2>
        <p>{subtitle}</p>
      </div>

      {r.kind === 'coinflip' ? (
        <div className="coinflip-box">
          <div className="coinflip-emoji" aria-hidden="true">
            🎲
          </div>
          <p>
            İkisi de süre içinde şarkı seçemedi. Kura ile <strong>{winner?.name}</strong> bir üst tura çıktı.
          </p>
        </div>
      ) : (
        <div className={cls('reveal-stage', r.sides.length === 1 && 'is-single')}>
          {r.sides.map((sv) => (
            <RevealSongCard
              key={sv.side}
              state={state}
              match={m}
              sideView={sv}
              isWinner={r.winnerId === sv.pickerId}
              voters={r.votes}
            />
          ))}
        </div>
      )}

      <div className="reveal-foot">
        {isHost ? (
          <button type="button" className="btn btn-primary btn-lg" onClick={() => void actions.skipReveal()}>
            {isFinal ? 'Şampiyonu gör 🏆' : 'Sonraki duello'} <IconArrowRight size={18} />
          </button>
        ) : (
          <span className="reveal-wait">
            {isFinal ? 'Şampiyon' : 'Sonraki duello'} {secs} sn içinde…
          </span>
        )}
        <div className="reveal-timer-track" aria-hidden="true">
          <div className="reveal-timer-fill" style={{ width: `${clamp(remaining / REVEAL_MS, 0, 1) * 100}%` }} />
        </div>
      </div>
    </section>
  );
}

function RevealSongCard({
  state,
  match: m,
  sideView,
  isWinner,
  voters,
}: {
  state: RoomState;
  match: CurrentMatchView;
  sideView: RevealSideView;
  isWinner: boolean;
  voters: RevealVoteView[];
}) {
  const audio = useAudio();
  const { pick, side } = sideView;
  const picker = state.players.find((p) => p.id === sideView.pickerId);
  const preview = pick.song.previews.find((p) => p.source === pick.source) ?? pick.song.previews[0]!;
  const key = `reveal:${m.id}:${side}`;
  const playing = audio.playingKey === key;
  const buffering = audio.bufferingKey === key;
  const sideVoters = voters.filter((v) => v.side === side);
  const points = (isWinner ? 100 : 0) + sideView.votes;
  const yt = ytMusicUrl(pick.song.title, pick.song.artist);

  const toggle = () => {
    if (playing) {
      stopManual();
      return;
    }
    // Kullanıcı açıkça istediği için cihazın hoparlör ayarından bağımsız çalar.
    void playManual(key, preview.url, pick.startAt, pick.listenSeconds).catch(() => undefined);
  };

  return (
    <div className={cls('reveal-card', `side-${side.toLowerCase()}`, isWinner ? 'is-winner' : 'is-loser')}>
      <div className="reveal-card-top">
        <span className="reveal-side">{side}</span>
        {isWinner ? (
          <span className="winner-chip">
            <IconCrown size={15} /> tur atlayan
          </span>
        ) : (
          <span className="loser-chip">elendi</span>
        )}
      </div>

      <div className="reveal-song">
        <Artwork song={pick.song} size={78} />
        <div className="reveal-song-info">
          <strong>{pick.song.title}</strong>
          <span className="reveal-artist">{pick.song.artist}</span>
          <span className="reveal-picker">
            Seçen: {picker?.emoji} {picker?.name}
            {picker?.id === state.you ? ' (sen)' : ''}
          </span>
        </div>
      </div>

      <div className="reveal-votes">
        <span className="votes-big">
          {sideView.votes}
          <small> oy</small>
        </span>
        <div className="vote-voters">
          {sideVoters.length > 0 ? (
            sideVoters.map((v) => {
              const vp = state.players.find((x) => x.id === v.voterId);
              return vp ? (
                <span key={v.voterId} className="voter-chip is-done" title={`${vp.name} bu şarkıya oy verdi`}>
                  <Avatar emoji={vp.emoji} color={vp.color} size={24} />
                </span>
              ) : null;
            })
          ) : (
            <span className="no-votes">{m.reveal?.kind === 'walkover' ? 'oy kullanılmadı' : 'bu şarkıya oy yok'}</span>
          )}
        </div>
      </div>

      <div className="reveal-actions">
        <button type="button" className={cls('btn btn-sm', playing ? 'btn-coral' : 'btn-paper')} onClick={toggle}>
          {playing ? (
            <>
              <IconStop size={14} /> Durdur
            </>
          ) : buffering ? (
            'Yükleniyor…'
          ) : (
            <>
              <IconPlay size={14} /> Tekrar dinle
            </>
          )}
        </button>
        <a className="btn btn-sm btn-yt" href={yt} target="_blank" rel="noreferrer">
          ▶ YouTube Music <IconExternal size={13} />
        </a>
        {pick.song.appleMusicUrl && (
          <a className="btn btn-sm btn-paper" href={pick.song.appleMusicUrl} target="_blank" rel="noreferrer">
            Apple Music <IconExternal size={13} />
          </a>
        )}
      </div>

      <div className="reveal-points">
        <span>
          {isWinner ? '+100 tur' : 'Tur atlayamadı'}
          {sideView.votes > 0 ? ` · +${sideView.votes} oy` : ''}
        </span>
        <strong>+{points} puan</strong>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Puan durumu
// ---------------------------------------------------------------------------

function Scoreboard({ state }: { state: RoomState }) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  return (
    <section className="side-card scoreboard">
      <div className="side-head">
        <h3>⭐ Puan durumu</h3>
      </div>
      <ul className="score-list">
        {sorted.map((p) => {
          const out = state.phase === 'playing' && !p.alive && !p.spectator;
          return (
            <li key={p.id} className={cls('score-row', out && 'is-out', p.id === state.you && 'is-me')}>
              <Avatar emoji={p.emoji} color={p.color} size={28} dim={out} />
              <span className="score-name">
                {p.name}
                {p.id === state.you ? ' (sen)' : ''}
              </span>
              {out && <span className="out-tag">elendi</span>}
              {p.connected && p.audioOn && <IconSpeakerOn size={13} />}
              <strong className="score-pts">{p.score}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

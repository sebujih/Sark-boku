import { useCallback, useEffect, useRef, useState } from 'react';
import type { Ack, CurrentMatchView, PlayerView, PreviewSource, PublicSong, RoomState } from '../../shared/types';
import type { RoomActions } from '../lib/actions';
import {
  analyzePreview,
  computeDropStart,
  playManual,
  stopManual,
  useAudio,
  type PreviewAnalysis,
} from '../lib/audio';
import { clamp, cls, errorText } from '../lib/format';
import { Artwork } from './Artwork';
import { Avatar } from './Avatar';
import { IconHeadphones, IconLock, IconPlay, IconSearch, IconSparkles, IconStop, IconX } from './icons';

interface PickPanelProps {
  state: RoomState;
  match: CurrentMatchView;
  actions: RoomActions;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function PickPanel({ state, match, actions }: PickPanelProps) {
  const pickerA = state.players.find((p) => p.id === match.pickerIds[0]);
  const pickerB = state.players.find((p) => p.id === match.pickerIds[1]);
  const isPicker = match.pickerIds.includes(state.you);
  const pickSeconds = state.settings.pickSeconds;

  if (pickerA && pickerB && isPicker) {
    const me = state.you === pickerA.id ? pickerA : pickerB;
    const opponent = state.you === pickerA.id ? pickerB : pickerA;
    const opponentPicked = match.pickedIds.includes(opponent.id);
    return (
      <section className="panel pick-panel">
        <div className="duel-strip">
          <div className="duel-side is-me">
            <Avatar emoji={me.emoji} color={me.color} size={34} />
            <span>
              <strong>{me.name}</strong> <em>(sen)</em>
            </span>
          </div>
          <span className="vs-badge vs-small">VS</span>
          <div className={cls('duel-side', opponentPicked && 'is-done')}>
            <Avatar emoji={opponent.emoji} color={opponent.color} size={34} />
            <span className="duel-opponent">
              <strong>{opponent.name}</strong>
              {opponentPicked ? (
                <span className="state-chip is-picked">
                  <IconLock size={13} /> seçti (gizli)
                </span>
              ) : (
                <span className="state-chip is-thinking">
                  düşünüyor<span className="dots">…</span>
                </span>
              )}
            </span>
          </div>
        </div>

        {match.myPick ? (
          <LockedPick pick={match.myPick} match={match} />
        ) : (
          <>
            {match.pickAttempt > 0 && (
              <p className="attempt-note">
                🎲 Süre doldu ama kimse seçememişti; yeni temayla tekrar deniyorsunuz:{' '}
                <strong>
                  {match.topic?.emoji} {match.topic?.text}
                </strong>
              </p>
            )}
            <PickSearch state={state} match={match} actions={actions} />
          </>
        )}
      </section>
    );
  }

  return (
    <section className="panel pick-panel pick-watch">
      <div className="watch-head">
        <span className="kicker kicker-sun rotate-neg">🎯 seçim zamanı</span>
        <h2>Rakipler şarkı arıyor…</h2>
        <p>
          Temaya en çok yakışan şarkıyı {pickSeconds} saniye içinde bulup kilitliyorlar. Seçimler oylama bitene kadar
          gizli!
        </p>
      </div>
      <div className="watch-cards">
        {pickerA && <WatchPicker p={pickerA} picked={match.pickedIds.includes(pickerA.id)} />}
        <span className="vs-badge">VS</span>
        {pickerB && <WatchPicker p={pickerB} picked={match.pickedIds.includes(pickerB.id)} />}
      </div>
      {match.pickAttempt > 0 && (
        <p className="attempt-note">
          🎲 İlk turda kimse seçemedi; yeni temayla tekrar deniyorlar:{' '}
          <strong>
            {match.topic?.emoji} {match.topic?.text}
          </strong>
        </p>
      )}
      <div className="watch-tip">
        <IconHeadphones size={19} />
        <span>Bu sırada sen de düşün: Bu temaya hangi şarkı çok yakışırdı? Birazdan oylayacaksın.</span>
      </div>
    </section>
  );
}

function WatchPicker({ p, picked }: { p: PlayerView; picked: boolean }) {
  return (
    <div className={cls('watch-picker', picked && 'is-picked')}>
      <Avatar emoji={p.emoji} color={p.color} size={64} />
      <strong className="watch-name">{p.name}</strong>
      {picked ? (
        <span className="watch-status is-picked">
          <IconLock size={14} /> Seçti! (gizli)
        </span>
      ) : (
        <span className="watch-status">
          düşünüyor
          <span className="waiting-dots waiting-dots-sm" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </span>
      )}
      <div className={cls('watch-eq', picked && 'is-locked')} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}

function LockedPick({ pick, match }: { pick: NonNullable<CurrentMatchView['myPick']>; match: CurrentMatchView }) {
  const audio = useAudio();
  const preview = pick.song.previews.find((p) => p.source === pick.source) ?? pick.song.previews[0]!;
  const key = `mypick:${match.id}`;
  const playing = audio.playingKey === key;
  const buffering = audio.bufferingKey === key;

  const toggle = () => {
    if (playing) {
      stopManual();
      return;
    }
    void playManual(key, preview.url, pick.startAt, match.listenSeconds).catch(() => undefined);
  };

  return (
    <div className="locked-pick">
      <div className="locked-banner">
        <IconLock size={16} /> Seçimin kilitlendi — rakip de seçince dinleme başlayacak
      </div>
      <div className="locked-card">
        <Artwork song={pick.song} size={96} />
        <div className="locked-info">
          <span className="kicker kicker-mint rotate-neg">🎵 seçimin</span>
          <h3>{pick.song.title}</h3>
          <p>{pick.song.artist}</p>
          <span className="pick-meta">
            {pick.startAt > 0 ? `${pick.startAt.toFixed(1)}. saniyeden` : 'Baştan'} itibaren {match.listenSeconds} sn çalacak
          </span>
        </div>
        <button type="button" className={cls('btn', playing ? 'btn-coral' : 'btn-mint')} onClick={toggle}>
          {playing ? (
            <>
              <IconStop size={16} /> Durdur
            </>
          ) : buffering ? (
            'Yükleniyor…'
          ) : (
            <>
              <IconPlay size={16} /> Kendi seçimini dinle
            </>
          )}
        </button>
      </div>
      <p className="locked-hint">Seçimini değiştirmek yok 😉 Ama merak etme: kimse ne seçtiğini göremiyor.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Arama + sonuç listesi
// ---------------------------------------------------------------------------

function PickSearch({ state, match, actions }: { state: RoomState; match: CurrentMatchView; actions: RoomActions }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PublicSong[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const queryTrim = query.trim();

  const runSearch = useCallback(async (q: string) => {
    const mySeq = ++seqRef.current;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    if (q.length < 2) {
      setResults(null);
      setSearching(false);
      setSearchErr(null);
      return;
    }
    setSearching(true);
    setSearchErr(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
      const data = (await res.json().catch(() => ({}))) as { results?: PublicSong[]; error?: string };
      if (mySeq !== seqRef.current) return;
      if (!res.ok) {
        setResults(null);
        setSearchErr(errorText(data.error ?? 'SEARCH_FAILED'));
      } else {
        setResults(data.results ?? []);
      }
    } catch (err) {
      if ((err as { name?: string } | null)?.name === 'AbortError' || mySeq !== seqRef.current) return;
      setResults(null);
      setSearchErr(errorText('SEARCH_FAILED'));
    } finally {
      if (mySeq === seqRef.current) setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (queryTrim.length < 2) {
      seqRef.current++;
      abortRef.current?.abort();
      setResults(null);
      setSearching(false);
      setSearchErr(null);
      return;
    }
    const t = window.setTimeout(() => void runSearch(queryTrim), 420);
    return () => window.clearTimeout(t);
  }, [queryTrim, runSearch]);

  useEffect(
    () => () => {
      seqRef.current++;
      abortRef.current?.abort();
      stopManual();
    },
    [],
  );

  return (
    <div className="pick-search">
      <div className="search-box">
        <IconSearch size={20} />
        <input
          ref={inputRef}
          className="search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Şarkı ya da sanatçı ara… (örn. Sezen Aksu)"
          maxLength={60}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          aria-label="Şarkı ara"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void runSearch(queryTrim);
            }
          }}
        />
        {query.length > 0 && (
          <button
            type="button"
            className="search-clear"
            onClick={() => {
              setQuery('');
              setOpenKey(null);
              inputRef.current?.focus();
            }}
            aria-label="Aramayı temizle"
          >
            <IconX size={16} />
          </button>
        )}
      </div>
      <p className="search-help">
        {queryTrim.length > 0 && queryTrim.length < 2
          ? 'En az 2 harf yaz…'
          : 'Şarkıyı bul → önizlemesini dinle → “Seç”e bas → patlama noktasını ayarla → kilitle.'}
      </p>

      {searching && (
        <div className="search-state">
          <span className="spinner" /> Şarkılar aranıyor…
        </div>
      )}
      {!searching && searchErr && (
        <div className="search-state search-error">
          {searchErr}{' '}
          <button type="button" className="link-btn" onClick={() => void runSearch(queryTrim)}>
            Tekrar dene
          </button>
        </div>
      )}
      {!searching && !searchErr && results && results.length === 0 && (
        <div className="search-state">
          “{queryTrim}” için sonuç bulunamadı. Şarkı adı + sanatçı şeklinde yazmayı dene.
        </div>
      )}
      {!searching && !searchErr && !results && (
        <div className="search-empty">
          <div className="search-empty-art" aria-hidden="true">
            <span>🔎</span>
            <span>🎧</span>
          </div>
          <p>
            Aklındaki şarkıyı yaz; 30 saniyelik önizlemesini dinle ve temaya uyup uymadığına karar ver. Beğenmezsen
            başka şarkıya bakmak serbest.
          </p>
        </div>
      )}

      {!searching && results && results.length > 0 && (
        <ul className="song-list">
          {results.map((song) => (
            <SongRow
              key={song.key}
              song={song}
              listenSeconds={match.listenSeconds}
              open={openKey === song.key}
              onToggleOpen={() => {
                stopManual();
                setOpenKey((k) => (k === song.key ? null : song.key));
              }}
              onPick={async (source, startAt) => actions.pick({ songKey: song.key, source, startAt })}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function SongRow({
  song,
  listenSeconds,
  open,
  onToggleOpen,
  onPick,
}: {
  song: PublicSong;
  listenSeconds: number;
  open: boolean;
  onToggleOpen: () => void;
  onPick: (source: PreviewSource, startAt: number) => Promise<Ack>;
}) {
  const audio = useAudio();
  const [busy, setBusy] = useState(false);
  const primary = song.previews[0]!;
  const rowKey = `row:${song.key}`;
  const playing = audio.playingKey === rowKey;
  const buffering = (audio.bufferingKey === rowKey) || busy;

  const togglePreview = async () => {
    if (playing) {
      stopManual();
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      let start = 0;
      try {
        const analysis = await analyzePreview(primary.url);
        start = computeDropStart(analysis, listenSeconds);
      } catch {
        start = 0;
      }
      await playManual(rowKey, primary.url, start, listenSeconds);
    } catch {
      /* detay panelinden tekrar denenebilir */
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={cls('song-row', open && 'is-open')}>
      <div className="song-row-main">
        <Artwork song={song} size={52} />
        <div className="song-meta">
          <strong className="song-title" title={song.title}>
            {song.title}
          </strong>
          <span className="song-artist" title={song.artist}>
            {song.artist}
          </span>
        </div>
        <button
          type="button"
          className={cls('icon-btn', playing && 'is-playing')}
          onClick={() => void togglePreview()}
          aria-label={playing ? `${song.title} önizlemesini durdur` : `${song.title} önizlemesini dinle`}
          title={playing ? 'Durdur' : 'Patlama noktasından dinle'}
        >
          {buffering ? <span className="spinner spinner-sm" /> : playing ? <IconStop size={17} /> : <IconPlay size={17} />}
        </button>
        <button type="button" className={cls('btn btn-sm', open ? 'btn-paper' : 'btn-sun')} onClick={onToggleOpen} aria-expanded={open}>
          {open ? 'Kapat' : 'Seç'}
        </button>
      </div>
      {open && <SongPickerDetail song={song} listenSeconds={listenSeconds} onPick={onPick} />}
    </li>
  );
}

function SongPickerDetail({
  song,
  listenSeconds,
  onPick,
}: {
  song: PublicSong;
  listenSeconds: number;
  onPick: (source: PreviewSource, startAt: number) => Promise<Ack>;
}) {
  const audio = useAudio();
  const [source, setSource] = useState<PreviewSource>(song.previews[0]!.source);
  const preview = song.previews.find((p) => p.source === source) ?? song.previews[0]!;
  const [analysis, setAnalysis] = useState<PreviewAnalysis | null>(null);
  const [autoStart, setAutoStart] = useState(0);
  const [startAt, setStartAt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmErr, setConfirmErr] = useState<string | null>(null);
  const analysesRef = useRef<Partial<Record<PreviewSource, PreviewAnalysis>>>({});
  const mountedRef = useRef(true);

  const detailKey = `detail:${song.key}:${preview.source}`;
  const playing = audio.playingKey === detailKey;
  const buffering = audio.bufferingKey === detailKey;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopManual();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    stopManual();
    setConfirmErr(null);
    const cached = analysesRef.current[preview.source];
    const apply = (a: PreviewAnalysis) => {
      const auto = computeDropStart(a, listenSeconds);
      setAnalysis(a);
      setAutoStart(auto);
      setStartAt(auto);
      setLoading(false);
    };
    if (cached) {
      setLoadErr(null);
      apply(cached);
      return;
    }
    setAnalysis(null);
    setLoading(true);
    setLoadErr(null);
    analyzePreview(preview.url)
      .then((a) => {
        if (cancelled) return;
        analysesRef.current[preview.source] = a;
        apply(a);
      })
      .catch(() => {
        if (cancelled) return;
        setLoading(false);
        setLoadErr('Ses analiz edilemedi; yine de baştan seçebilirsin.');
      });
    return () => {
      cancelled = true;
    };
  }, [preview.source, preview.url, listenSeconds]);

  const maxStart = analysis ? Math.max(0, round1(analysis.duration - listenSeconds - 0.05)) : 0;

  const setStart = (v: number) => {
    stopManual();
    setStartAt(round1(clamp(v, 0, maxStart)));
  };

  const togglePlay = () => {
    if (playing) {
      stopManual();
      return;
    }
    setConfirmErr(null);
    void playManual(detailKey, preview.url, analysis ? startAt : 0, listenSeconds).catch(() =>
      setLoadErr('Ses çalınamadı; başka bir kesit ya da şarkı dene.'),
    );
  };

  const confirm = async () => {
    if (confirming) return;
    setConfirmErr(null);
    setConfirming(true);
    stopManual();
    const res = await onPick(preview.source, analysis ? startAt : 0);
    if (!res.ok) {
      if (mountedRef.current) {
        setConfirmErr(errorText(res.error));
        setConfirming(false);
      }
    }
  };

  const onWaveClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!analysis) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    setStart(frac * analysis.duration);
  };

  const statusText = (() => {
    if (!analysis) return '';
    if (autoStart <= 0) return 'Şarkı baştan hareketli — baştan çalacak.';
    if (Math.abs(startAt - autoStart) < 0.06) return `✨ Patlama noktası bulundu: ${autoStart.toFixed(1)}. saniyeden başlayacak.`;
    if (startAt <= 0) return 'Baştan çalacak.';
    return `Başlangıcı elle ayarladın: ${startAt.toFixed(1)}. saniye.`;
  })();

  return (
    <div className="picker-detail">
      <div className="detail-top">
        <Artwork song={song} size={64} />
        <div className="detail-title">
          <strong>{song.title}</strong>
          <span>{song.artist}</span>
        </div>
        <span className="detail-len">
          {listenSeconds} sn çalacak
          {analysis ? ` · kesit ${Math.round(analysis.duration)} sn` : ''}
        </span>
      </div>

      {song.previews.length > 1 && (
        <div className="source-tabs" role="tablist" aria-label="Önizleme kesiti">
          <span className="source-tabs-label">Kesit:</span>
          {song.previews.map((p) => (
            <button
              key={p.source}
              type="button"
              role="tab"
              aria-selected={p.source === preview.source}
              className={cls('source-tab', p.source === preview.source && 'is-active')}
              disabled={confirming}
              onClick={() => {
                if (p.source === preview.source) return;
                stopManual();
                setSource(p.source);
              }}
            >
              {p.source === 'itunes' ? 'iTunes' : 'Deezer'}
            </button>
          ))}
          <span className="source-tabs-hint">İki kaynak farklı 30 sn’lik kesit verir; hangisi daha iyiyse onu seç.</span>
        </div>
      )}

      {loading ? (
        <div className="wave-skeleton">
          <span className="spinner" /> Ses analiz ediliyor, patlama noktası aranıyor…
        </div>
      ) : analysis ? (
        <>
          <div
            className="waveform"
            onClick={onWaveClick}
            role="slider"
            tabIndex={0}
            aria-label="Şarkının başlayacağı saniye"
            aria-valuemin={0}
            aria-valuemax={maxStart}
            aria-valuenow={startAt}
            aria-valuetext={`${startAt.toFixed(1)}. saniye`}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setStart(startAt - 0.5);
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                setStart(startAt + 0.5);
              }
            }}
          >
            <div className="wave-bars" aria-hidden="true">
              {analysis.bars.map((h, i) => (
                <span key={i} style={{ height: `${Math.max(8, Math.round(h * 100))}%` }} />
              ))}
            </div>
            <div
              className="wave-selection"
              aria-hidden="true"
              style={{
                left: `${(startAt / analysis.duration) * 100}%`,
                width: `${(Math.min(listenSeconds, Math.max(0, analysis.duration - startAt)) / analysis.duration) * 100}%`,
              }}
            >
              <span className="wave-handle" />
            </div>
          </div>
          {maxStart > 0.05 && (
            <input
              className="wave-range"
              type="range"
              min={0}
              max={maxStart}
              step={0.1}
              value={Math.min(startAt, maxStart)}
              onChange={(e) => setStart(Number(e.target.value))}
              aria-label="Başlangıç saniyesi"
            />
          )}
        </>
      ) : (
        <div className="wave-fallback">{loadErr ?? 'Ses analiz edilemedi; baştan çalınacak.'}</div>
      )}

      <div className="detail-controls">
        <button
          type="button"
          className={cls('btn', playing ? 'btn-coral' : 'btn-grape')}
          onClick={togglePlay}
          disabled={confirming}
        >
          {playing ? (
            <>
              <IconStop size={16} /> Durdur
            </>
          ) : buffering ? (
            'Yükleniyor…'
          ) : (
            <>
              <IconPlay size={16} /> Önizle
            </>
          )}
        </button>
        <button
          type="button"
          className="btn btn-paper btn-sm"
          onClick={() => setStart(autoStart)}
          disabled={!analysis || confirming}
          title="Otomatik bulunan patlama noktasına dön"
        >
          <IconSparkles size={15} /> Patlama noktası
        </button>
        <button
          type="button"
          className="btn btn-paper btn-sm"
          onClick={() => setStart(0)}
          disabled={!analysis || confirming}
          title="Şarkıyı baştan başlat"
        >
          ⏮ Baştan
        </button>
        <span className="detail-start-badge">{analysis ? `${startAt.toFixed(1)}. sn` : '0.0 sn'}</span>
      </div>
      {statusText && <p className="detail-status">{statusText}</p>}

      {confirmErr && (
        <p className="form-error" role="alert">
          {confirmErr}
        </p>
      )}

      <button
        type="button"
        className="btn btn-primary btn-lg btn-block detail-confirm"
        onClick={() => void confirm()}
        disabled={confirming || (loading && !loadErr)}
      >
        {confirming ? (
          'Kilitleniyor…'
        ) : (
          <>
            <IconLock size={18} /> Bu şarkıyla yarış
          </>
        )}
      </button>
      <p className="detail-footnote">
        Seçimi sen onaylayınca kilitlenir ve değiştirilemez. Rakibin ne seçtiğini oylama bitene kadar kimse görmez.
      </p>
    </div>
  );
}

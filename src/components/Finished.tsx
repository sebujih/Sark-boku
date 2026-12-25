import { useState } from 'react';
import { MIN_PLAYERS } from '../../shared/constants';
import type { HistoryItemView, PlayerView, RevealSideView, RoomState } from '../../shared/types';
import type { PushToast, RoomActions } from '../lib/actions';
import { playManual, stopManual, useAudio } from '../lib/audio';
import { cls, copyText, ytMusicUrl } from '../lib/format';
import { Artwork } from './Artwork';
import { Avatar } from './Avatar';
import { Bracket } from './Bracket';
import { Confetti } from './Confetti';
import { IconCrown, IconExternal, IconHome, IconPlay, IconRefresh, IconStop, IconTrophy } from './icons';

export function Finished({
  state,
  actions,
  pushToast,
}: {
  state: RoomState;
  actions: RoomActions;
  pushToast: PushToast;
}) {
  const champion = state.players.find((p) => p.id === state.championId);
  const isHost = state.hostId === state.you;
  const connected = state.players.filter((p) => p.connected).length;
  const [starting, setStarting] = useState(false);
  const standings = [...state.players].sort(
    (a, b) => b.score - a.score || b.wins - a.wins || b.votesReceived - a.votesReceived,
  );
  const recap = state.game?.recap ?? [];

  const rematch = async () => {
    if (starting) return;
    setStarting(true);
    await actions.startGame();
    setStarting(false);
  };

  const copyResult = async () => {
    const lines = [
      `🏆 Şarkı Düellosu — Şampiyon: ${champion?.emoji ?? ''} ${champion?.name ?? '?'} (${champion?.score ?? 0} puan)`,
    ];
    standings.forEach((p, i) => lines.push(`${i + 1}. ${p.emoji} ${p.name} — ${p.score} puan`));
    const ok = await copyText(lines.join('\n'));
    pushToast(ok ? 'Sonuç kopyalandı! 📋' : 'Kopyalanamadı.', ok ? 'success' : 'error');
  };

  return (
    <main className="page finished-page">
      <Confetti fireKey={`champ-${state.code}-${champion?.id ?? 'x'}`} pieces={160} />

      <section className="champ-hero">
        <div className="champ-copy">
          <span className="kicker kicker-sun rotate-neg">🏆 turnuva bitti</span>
          <p className="champ-label">Şampiyon</p>
          <h1 className="champ-name">{champion?.name ?? '—'}</h1>
          {champion && (
            <div className="champ-stats">
              <span className="stat-chip stat-sun">
                <strong>{champion.wins}</strong> galibiyet
              </span>
              <span className="stat-chip stat-mint">
                <strong>{champion.votesReceived}</strong> oy
              </span>
              <span className="stat-chip stat-coral">
                <strong>{champion.score}</strong> puan
              </span>
            </div>
          )}
          <div className="champ-actions">
            {isHost ? (
              <button
                type="button"
                className="btn btn-primary btn-xl"
                onClick={() => void rematch()}
                disabled={starting || connected < MIN_PLAYERS}
              >
                <IconRefresh size={19} /> {starting ? 'Kura çekiliyor…' : 'Yeni turnuva başlat'}
              </button>
            ) : (
              <span className="champ-wait">
                Yeni turnuvayı oda sahibi başlatabilir. Sen de kal, aynı kadroyla rövanş yapalım!
              </span>
            )}
            <button type="button" className="btn btn-paper btn-xl" onClick={() => void copyResult()}>
              📋 Sonucu kopyala
            </button>
            <button type="button" className="btn btn-paper btn-xl" onClick={() => void actions.leave()}>
              <IconHome size={18} /> Ana menüye dön
            </button>
          </div>
          {isHost && connected < MIN_PLAYERS && (
            <p className="field-hint">
              Yeni turnuva için en az {MIN_PLAYERS} bağlı oyuncu gerekli (şu an {connected}). Arkadaşların yeniden
              bağlanınca başlatabilirsin.
            </p>
          )}
        </div>
        <div className="champ-art" aria-hidden="true">
          <div className="champ-rays" />
          {champion && <Avatar emoji={champion.emoji} color={champion.color} size={140} ring className="champ-avatar" />}
          <span className="champ-crown">
            <IconCrown size={40} />
          </span>
          <span className="champ-trophy">🏆</span>
        </div>
      </section>

      <div className="finished-grid">
        <section className="card standings-card">
          <div className="card-head">
            <h2>🥇 Sıralama</h2>
            <span className="count-badge">{standings.length} oyuncu</span>
          </div>
          <ol className="standings">
            {standings.map((p, i) => (
              <StandingRow key={p.id} p={p} rank={i + 1} isChampion={p.id === state.championId} isMe={p.id === state.you} />
            ))}
          </ol>
        </section>

        <section className="card bracket-card">
          <div className="card-head">
            <h2>🗺️ Turnuva ağacı</h2>
          </div>
          <Bracket state={state} />
        </section>
      </div>

      <section className="recap" aria-label="Gecenin şarkıları">
        <div className="section-head">
          <span className="kicker kicker-coral rotate-1">🎶 gecenin şarkıları</span>
          <h2>Kim neyi seçti, kim kazandı?</h2>
          <p className="section-sub">Beğendiklerini tekrar dinle, tamamını YouTube Music’te aç.</p>
        </div>
        {recap.length === 0 ? (
          <p className="field-hint">Bu turnuvada oynanmış bir düello yok.</p>
        ) : (
          <div className="recap-list">
            {recap.map((item) => (
              <RecapItem key={item.number} item={item} players={state.players} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function StandingRow({ p, rank, isChampion, isMe }: { p: PlayerView; rank: number; isChampion: boolean; isMe: boolean }) {
  const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank);
  return (
    <li className={cls('standing-row', isChampion && 'is-champion', isMe && 'is-me')}>
      <span className="rank">{medal}</span>
      <Avatar emoji={p.emoji} color={p.color} size={42} />
      <div className="standing-name">
        <strong>
          {p.name}
          {isMe ? ' (sen)' : ''}
          {isChampion && <IconTrophy size={15} className="trophy-inline" />}
        </strong>
        <span>
          {p.wins} galibiyet · {p.votesReceived} oy{!p.connected ? ' · bağlantı koptu' : ''}
        </span>
      </div>
      <strong className="standing-score">
        {p.score}
        <small> puan</small>
      </strong>
    </li>
  );
}

function RecapItem({ item, players }: { item: HistoryItemView; players: PlayerView[] }) {
  const r = item.reveal;
  const winner = players.find((p) => p.id === r.winnerId);
  return (
    <article className="recap-item card">
      <header className="recap-head">
        <span className="recap-num">Maç {item.number}</span>
        <span className="recap-topic">
          {item.topic.emoji} {item.topic.text}
        </span>
        <span className="recap-winner">
          🏆 {winner?.emoji} {winner?.name}
          {r.kind === 'coinflip' ? ' (kura)' : r.tieBreak ? ' (önce seçen)' : ''}
        </span>
      </header>
      {r.kind === 'coinflip' ? (
        <p className="recap-none">İkisi de süre içinde şarkı seçemedi; kura ile {winner?.name} bir üst tura çıktı.</p>
      ) : (
        <div className="recap-songs">
          {r.sides.map((sv) => (
            <RecapSong key={sv.side} item={item} sv={sv} players={players} won={sv.pickerId === r.winnerId} />
          ))}
        </div>
      )}
    </article>
  );
}

function RecapSong({
  item,
  sv,
  players,
  won,
}: {
  item: HistoryItemView;
  sv: RevealSideView;
  players: PlayerView[];
  won: boolean;
}) {
  const audio = useAudio();
  const { pick, side } = sv;
  const picker = players.find((p) => p.id === sv.pickerId);
  const preview = pick.song.previews.find((p) => p.source === pick.source) ?? pick.song.previews[0]!;
  const key = `recap:${item.number}:${side}`;
  const playing = audio.playingKey === key;
  const buffering = audio.bufferingKey === key;

  const toggle = () => {
    if (playing) {
      stopManual();
      return;
    }
    void playManual(key, preview.url, pick.startAt, pick.listenSeconds).catch(() => undefined);
  };

  return (
    <div className={cls('recap-song', `side-${side.toLowerCase()}`, won ? 'is-winner' : 'is-loser')}>
      <span className="recap-side">{side}</span>
      <Artwork song={pick.song} size={46} />
      <div className="recap-info">
        <strong>{pick.song.title}</strong>
        <span>
          {pick.song.artist} · Seçen: {picker?.emoji} {picker?.name}
        </span>
      </div>
      <span className="recap-votes">{sv.votes} oy</span>
      <div className="recap-actions">
        <button
          type="button"
          className={cls('icon-btn icon-btn-sm', playing && 'is-playing')}
          onClick={toggle}
          aria-label={`${pick.song.title} şarkısını ${playing ? 'durdur' : 'tekrar dinle'}`}
          title={playing ? 'Durdur' : 'Tekrar dinle'}
        >
          {playing ? <IconStop size={14} /> : buffering ? <span className="spinner spinner-sm" /> : <IconPlay size={14} />}
        </button>
        <a
          className="btn btn-sm btn-yt"
          href={ytMusicUrl(pick.song.title, pick.song.artist)}
          target="_blank"
          rel="noreferrer"
          title="Şarkının tamamını YouTube Music’te ara"
        >
          YouTube Music <IconExternal size={12} />
        </a>
        {pick.song.appleMusicUrl && (
          <a
            className="btn btn-sm btn-paper"
            href={pick.song.appleMusicUrl}
            target="_blank"
            rel="noreferrer"
            title="Şarkıyı Apple Music’te aç"
          >
            Apple Music <IconExternal size={12} />
          </a>
        )}
      </div>
    </div>
  );
}

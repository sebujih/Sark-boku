import type { BracketMatchView, PlayerView, RoomState } from '../../shared/types';
import { cls, roundLabel } from '../lib/format';
import { Avatar } from './Avatar';
import { IconCheck, IconCrown } from './icons';

export function Bracket({ state }: { state: RoomState }) {
  const game = state.game;
  if (!game) return null;
  const byId = new Map<string, PlayerView>(state.players.map((p) => [p.id, p]));
  const rounds: BracketMatchView[][] = Array.from({ length: game.roundCount }, () => []);
  for (const m of game.bracket) {
    if (rounds[m.round]) rounds[m.round]!.push(m);
  }
  for (const r of rounds) r.sort((a, b) => a.index - b.index);
  const currentId = game.current?.id ?? null;
  const championId = state.phase === 'finished' ? state.championId : null;

  return (
    <div className="bracket-scroll">
      <div className="bracket">
        {rounds.map((matches, r) => (
          <div key={r} className="bracket-round">
            <div className="bracket-round-title">{roundLabel(matches.length)}</div>
            <div className="bracket-matches">
              {matches.map((m) => (
                <BracketMatch
                  key={m.id}
                  match={m}
                  byId={byId}
                  myId={state.you}
                  isCurrent={m.id === currentId}
                  championId={championId}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function BracketMatch({
  match: m,
  byId,
  myId,
  isCurrent,
  championId,
}: {
  match: BracketMatchView;
  byId: Map<string, PlayerView>;
  myId: string;
  isCurrent: boolean;
  championId: string | null;
}) {
  const decided = m.winnerId != null && (m.status === 'done' || m.status === 'reveal' || m.bye);
  return (
    <div
      className={cls(
        'bm',
        isCurrent && 'is-current',
        m.bye && 'is-bye',
        decided && 'is-decided',
      )}
    >
      <div className="bm-head">
        <span className="bm-num">{m.number != null ? `Maç ${m.number}` : m.bye ? 'Bay' : '\u00A0'}</span>
        {isCurrent && <span className="bm-live">● şimdi</span>}
      </div>
      <Slot playerId={m.a} byId={byId} myId={myId} m={m} decided={decided} championId={championId} />
      <Slot playerId={m.b} byId={byId} myId={myId} m={m} decided={decided} championId={championId} />
    </div>
  );
}

function Slot({
  playerId,
  byId,
  myId,
  m,
  decided,
  championId,
}: {
  playerId: string | null;
  byId: Map<string, PlayerView>;
  myId: string;
  m: BracketMatchView;
  decided: boolean;
  championId: string | null;
}) {
  const p = playerId ? byId.get(playerId) : undefined;
  if (!p) {
    return (
      <div className="bm-slot bm-empty">
        <span className="bm-q">{m.bye ? '–' : '?'}</span>
        <span className="bm-name">{m.bye ? 'bay geçti' : 'belli değil'}</span>
      </div>
    );
  }
  const isWinner = decided && m.winnerId === p.id;
  const isLoser = decided && !m.bye && m.winnerId != null && m.winnerId !== p.id;
  const isChampion = championId === p.id;
  return (
    <div
      className={cls(
        'bm-slot',
        isWinner && 'is-winner',
        isLoser && 'is-loser',
        p.id === myId && 'is-me',
        isChampion && 'is-champion',
      )}
      title={p.name}
    >
      <Avatar emoji={p.emoji} color={p.color} size={22} />
      <span className="bm-name">{p.name}</span>
      {isChampion ? (
        <span className="bm-mark bm-crown">
          <IconCrown size={13} />
        </span>
      ) : isWinner ? (
        <span className="bm-mark">
          <IconCheck size={13} />
        </span>
      ) : null}
    </div>
  );
}

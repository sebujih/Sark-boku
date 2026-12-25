export type PreviewSource = 'itunes' | 'deezer';
export type Side = 'A' | 'B';
export type Phase = 'lobby' | 'playing' | 'finished';
export type MatchStatus = 'pending' | 'preview' | 'picking' | 'listening' | 'voting' | 'reveal' | 'done';

export interface Settings {
  pickSeconds: number;
  listenSeconds: number;
  voteSeconds: number;
}

export interface TopicView {
  emoji: string;
  text: string;
}

export interface CustomTopicView extends TopicView {
  id: string;
}

export interface SongPreviewView {
  source: PreviewSource;
  url: string;
}

export interface PublicSong {
  key: string;
  title: string;
  artist: string;
  artwork: string | null;
  durationSec: number;
  previews: SongPreviewView[];
  appleMusicUrl: string | null;
  deezerUrl: string | null;
}

export interface PickedSongView {
  song: PublicSong;
  source: PreviewSource;
  startAt: number;
  listenSeconds: number;
}

export interface ClipView {
  url: string;
  startAt: number;
}

export interface PlayerView {
  id: string;
  name: string;
  emoji: string;
  color: string;
  isHost: boolean;
  connected: boolean;
  audioOn: boolean;
  score: number;
  alive: boolean;
  spectator: boolean;
  wins: number;
  votesReceived: number;
}

export interface BracketMatchView {
  id: string;
  round: number;
  index: number;
  a: string | null;
  b: string | null;
  winnerId: string | null;
  status: MatchStatus;
  bye: boolean;
  number: number | null;
}

export interface RevealSideView {
  side: Side;
  pickerId: string;
  pick: PickedSongView;
  votes: number;
}

export interface RevealVoteView {
  voterId: string;
  side: Side;
}

export interface RevealView {
  kind: 'votes' | 'walkover' | 'coinflip';
  sides: RevealSideView[];
  votes: RevealVoteView[];
  winnerId: string;
  winnerSide: Side | null;
  tieBreak: boolean;
  totalVotes: number;
}

export interface CurrentMatchView {
  id: string;
  number: number;
  total: number;
  round: number;
  roundCount: number;
  /** Önizleme aşamasında tema henüz açıklanmaz (null). */
  topic: TopicView | null;
  pickerIds: [string, string];
  status: 'preview' | 'picking' | 'listening' | 'voting' | 'reveal';
  phaseStartedAt: number;
  phaseEndsAt: number;
  pickedIds: string[];
  myPick: PickedSongView | null;
  clips: Record<Side, ClipView> | null;
  listenStartAt: number | null;
  eligibleVoterIds: string[];
  votedIds: string[];
  myVote: Side | null;
  reveal: RevealView | null;
  listenSeconds: number;
  pickAttempt: number;
}

export interface HistoryItemView {
  number: number;
  round: number;
  topic: TopicView;
  reveal: RevealView;
}

export interface GameView {
  roundIndex: number;
  roundCount: number;
  matchNumber: number;
  totalMatches: number;
  bracket: BracketMatchView[];
  current: CurrentMatchView | null;
  recap: HistoryItemView[] | null;
}

export interface TopicsView {
  builtInCount: number;
  sample: TopicView[];
  custom: CustomTopicView[];
}

export interface RoomState {
  code: string;
  phase: Phase;
  serverNow: number;
  you: string;
  hostId: string;
  settings: Settings;
  players: PlayerView[];
  topics: TopicsView;
  game: GameView | null;
  championId: string | null;
}

export interface Ack {
  ok: boolean;
  error?: string;
  code?: string;
  playerId?: string;
  token?: string;
}

export interface PickPayload {
  songKey: string;
  source: PreviewSource;
  startAt: number;
}

export interface SearchResponse {
  results?: PublicSong[];
  error?: string;
}

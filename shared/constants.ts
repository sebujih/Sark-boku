import type { Settings } from './types';

export const EMOJIS = [
  '🦊', '🐸', '🐼', '🐙', '🦄', '🐯', '🐨', '🐧', '🦁', '🐵',
  '🐰', '🐻', '🦖', '🐳', '🐝', '🦋', '🎧', '🎸', '🎤', '🪩',
];

export const COLORS = [
  '#FF6B4A', '#6C4CF5', '#2BC7A3', '#FFC83D',
  '#4BA8FF', '#FF86BD', '#9B6BFF', '#32B36B',
];

export const PICK_OPTIONS = [20, 30, 45];
export const LISTEN_OPTIONS = [15, 20, 30];
export const VOTE_OPTIONS = [15, 25, 40];

export const DEFAULT_SETTINGS: Settings = {
  pickSeconds: 30,
  listenSeconds: 15,
  voteSeconds: 25,
};

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const NAME_MAX = 16;
export const CUSTOM_TOPIC_MAX = 40;
export const MAX_CUSTOM_TOPICS = 20;

/** Kaç saniyelik önizlemenin başlangıcı ("patlama noktası") bulunurken en az bu kadar süre kalmalı. */
export const REVEAL_MS = 9000;
export const PRE_ROLL_MS = 1700;
/** Her düellodan önce gösterilen "Sıradaki Düello" önizlemesinin süresi. */
export const PREVIEW_MS = 4500;
export const HOST_GRACE_MS = 25000;

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** İki şarkı arasındaki 30 sn'lik önizlemeler için kullanılan üst sınır (sn). */
export const MAX_PREVIEW_SECONDS = 30;

import { EMOJIS } from '../../shared/constants';

export interface Profile {
  name: string;
  emoji: string;
}

export interface Session {
  token: string;
  playerId?: string;
}

const PROFILE_KEY = 'sd:profile';
const ROOM_KEY_PREFIX = 'sd:room:';
const THEME_KEY = 'sd:theme';

export type Theme = 'dark' | 'light';

export function loadTheme(): Theme {
  return readLocal(THEME_KEY) === 'light' ? 'light' : 'dark';
}

export function saveTheme(theme: Theme): void {
  writeLocal(THEME_KEY, theme);
}

function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* depolama kapalıysa sessizce geç */
  }
}

export function loadProfile(): Profile {
  const raw = readLocal(PROFILE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<Profile>;
      if (typeof parsed.name === 'string' && typeof parsed.emoji === 'string' && EMOJIS.includes(parsed.emoji)) {
        return { name: parsed.name, emoji: parsed.emoji };
      }
    } catch {
      /* bozuk kayıt */
    }
  }
  return { name: '', emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)]! };
}

export function saveProfile(profile: Profile): void {
  writeLocal(PROFILE_KEY, JSON.stringify(profile));
}

function roomKey(code: string): string {
  return `${ROOM_KEY_PREFIX}${code.toUpperCase()}`;
}

export function loadSession(code: string): Session | null {
  const raw = readLocal(roomKey(code));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (typeof parsed.token === 'string' && parsed.token.length > 0) {
      return { token: parsed.token, playerId: typeof parsed.playerId === 'string' ? parsed.playerId : undefined };
    }
  } catch {
    /* bozuk kayıt */
  }
  return null;
}

export function saveSession(code: string, session: Session): void {
  writeLocal(roomKey(code), JSON.stringify(session));
}

export function clearSession(code: string): void {
  writeLocal(roomKey(code), null);
}

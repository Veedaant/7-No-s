import type { Interest } from '@7nos/shared';

export interface StoredSession {
  code: string;
  token: string;
  playerId: string;
  name: string;
}

const KEY = '7nos:session';
const PROFILE_KEY = '7nos:profile';

function read(storage: Storage): StoredSession | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSession;
    return s && typeof s.code === 'string' && typeof s.token === 'string' ? s : null;
  } catch {
    return null;
  }
}

/**
 * Session tokens live in localStorage (survives closing the tab / relaunching the PWA).
 * A per-tab copy in sessionStorage lets several tabs of one browser play as different
 * players during testing, and lets a plain page refresh resume silently.
 */
export function saveSession(s: StoredSession) {
  const json = JSON.stringify(s);
  try {
    sessionStorage.setItem(KEY, json);
    localStorage.setItem(KEY, json);
  } catch {
    /* storage unavailable (private mode) - the game still works, just without resume */
  }
}

export const loadTabSession = (): StoredSession | null => read(sessionStorage);
export const loadSavedSession = (): StoredSession | null => read(localStorage);

export function clearSession(token?: string) {
  try {
    sessionStorage.removeItem(KEY);
    const saved = read(localStorage);
    if (!token || saved?.token === token) localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function loadProfile(): { name: string; interests: Interest[] } {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? '{}') as { name?: string; interests?: Interest[] };
    return { name: p.name ?? '', interests: Array.isArray(p.interests) ? p.interests : [] };
  } catch {
    return { name: '', interests: [] };
  }
}

export function saveProfile(name: string, interests: Interest[]) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name, interests }));
  } catch {
    /* ignore */
  }
}

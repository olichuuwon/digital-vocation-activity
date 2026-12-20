import { sgtLocal, sgtLocalToIso } from '../net/sgtTime';

// The session board's start time (Singapore wall clock, `YYYY-MM-DDTHH:MM`), kept on this device
// so the Leaderboard and /host remember the round a facilitator picked. Not personal data.
const KEY = 'ship-it-session-start';

/** The saved start time, or the start of the current hour if none (or it's unreadable). */
export function loadSessionStart(): string {
  try {
    const v = localStorage.getItem(KEY);
    if (v && sgtLocalToIso(v)) return v;
  } catch {
    // storage blocked: fall through
  }
  return `${sgtLocal().slice(0, 13)}:00`;
}

/** Whether a start time was saved (the booth shows Today until one is). */
export function hasSessionStart(): boolean {
  try {
    return !!sgtLocalToIso(localStorage.getItem(KEY) ?? '');
  } catch {
    return false;
  }
}

export function saveSessionStart(local: string) {
  try {
    localStorage.setItem(KEY, local);
  } catch {
    // storage blocked: the choice lasts until reload
  }
}

export function clearSessionStart() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

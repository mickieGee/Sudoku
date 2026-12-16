// Thin storage wrapper. In the Android build this is the one file to swap
// (e.g. for Capacitor Preferences) if localStorage is not wanted.
const PREFIX = 'sudoku.v1.';

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable: game still works, just isn't remembered */
  }
}

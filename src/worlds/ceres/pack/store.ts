/**
 * Which projects the visitor has switched on in the yard, kept between visits.
 *
 * Kept the way every place keeps what is its own beside the records (Saturn's laps, Neptune's
 * splits, the flag on Mars): one small entry under the site's `zemanister.` prefix, read once
 * when the yard is built and written whenever a stand changes. Projects are remembered by
 * their content id, so the order of the list may change without a stand going dark.
 */
const STORE_KEY = 'zemanister.ceres.v1';
/** More ids than this, or longer ones, are not ours: a damaged entry is not read into memory whole. */
const MOST = 64;

/** The ids of the projects that were switched on. Empty when nothing was kept. */
export function readSwitched(): Set<string> {
  const on = new Set<string>();
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { on?: unknown } | null) : null;
    if (stored && Array.isArray(stored.on)) {
      for (const id of stored.on.slice(0, MOST)) if (typeof id === 'string' && id.length <= MOST) on.add(id);
    }
  } catch {
    // Storage blocked or damaged: every stand starts dark.
  }
  return on;
}

export function writeSwitched(on: ReadonlySet<string>): void {
  try {
    if (on.size > 0) window.localStorage.setItem(STORE_KEY, JSON.stringify({ on: [...on] }));
    else window.localStorage.removeItem(STORE_KEY);
  } catch {
    /* see readSwitched */
  }
}

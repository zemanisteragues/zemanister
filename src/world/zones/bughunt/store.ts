/**
 * Which bugs are filed, kept between visits the way all progress here is: one small entry in
 * localStorage under the outpost's prefix (the records are 'zemanister.records.v1', the worlds
 * landed on 'zemanister.progress.v1'). The NUMBER filed is also reported to the activity service,
 * so the hunt shows with the other records and earns its medals there; this is the list behind
 * that number, and it is cleared when the records are (see the hunt).
 *
 * Nothing here needs the scene, so the debug API can read it whether the hunt was built or not.
 */
import { BUGS } from './bugs';

const STORE_KEY = 'zemanister.bughunt.v1';
const KNOWN: ReadonlySet<string> = new Set(BUGS.map((bug) => bug.id));

/** Read on first use, then kept here: the store is written, never read again. */
let filed: Set<string> | null = null;

function read(): Set<string> {
  const out = new Set<string>();
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { caught?: unknown }) : null;
    if (stored && Array.isArray(stored.caught)) {
      // A bug that is no longer in the hunt is forgotten, not counted.
      for (const id of stored.caught) if (typeof id === 'string' && KNOWN.has(id)) out.add(id);
    }
  } catch {
    // Private browsing, a full disk, a damaged entry: hunt on without what was kept.
  }
  return out;
}

function write(set: ReadonlySet<string>): void {
  try {
    if (set.size > 0) window.localStorage.setItem(STORE_KEY, JSON.stringify({ caught: [...set] }));
    else window.localStorage.removeItem(STORE_KEY);
  } catch {
    /* see read */
  }
}

function load(): Set<string> {
  filed ??= read();
  return filed;
}

export const bugStore = {
  has(id: string): boolean {
    return load().has(id);
  },
  /** File one. False when it was filed already, or is no bug of the hunt. */
  add(id: string): boolean {
    const set = load();
    if (!KNOWN.has(id) || set.has(id)) return false;
    set.add(id);
    write(set);
    return true;
  },
  /** Let them all loose again. */
  clear(): void {
    const set = load();
    if (set.size === 0) return;
    set.clear();
    write(set);
  },
  get count(): number {
    return load().size;
  },
};

/** For `window.__zemanister.state()`: the bugs filed, in the board's order, and how many there are to find. */
export function bugSummary(): { caught: string[]; total: number } {
  const set = load();
  return { caught: BUGS.filter((bug) => set.has(bug.id)).map((bug) => bug.id), total: BUGS.length };
}

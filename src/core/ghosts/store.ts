/**
 * What the ghosts keep in the browser, and the one switch that every ghost obeys.
 *
 * WHAT IS KEPT (the keys are `GHOST_KEYS`, src/contract/ghost.ts):
 *  - `zemanister.ghosts.v1`, the INDEX: `{"on":true,"met":true,"kept":{"lake.sprint":14.2}}`.
 *    `on` is the visitor's switch ("Ghost runs" in the pause menu), `met` that they have been
 *    told once that a run is kept, `kept` the result of each ghost that is stored. It is the
 *    ONE key read at boot, so the game can tell whether a world has a ghost to build for
 *    without opening the runs. It heals itself: whoever reads a run tells it what was really
 *    there (`note`), and a run that would not go in is struck from it.
 *  - `zemanister.ghost.v1.<activity id>`, one RUN each: the text `encodeGhost` wrote
 *    (codec.ts). Read when its place is entered or its first countdown begins, never at boot.
 * The circuit's `zemanister.circuit.ghost.v1` and the canyon's `zemanister.canyon.v1` are
 * theirs and are not touched here.
 *
 * THE SWITCH. `ghostsShown()` is asked by the ghost system and, on every frame their own
 * ghosts show, by the circuit and the canyon (one line each). So it READS STORAGE ONCE: the
 * first call reads the index and `?ghost` into a module variable, every later call returns
 * that variable, and `setShown` writes the variable. No storage read and no parse per frame.
 * `?ghost=0` hides the ghosts for one visit without touching what is kept. Off means not
 * drawn: runs are still recorded.
 *
 * WRITING. Never inside a frame: a change is queued and written in a `setTimeout(…, 0)`, and
 * the ghost system flushes on 'pagehide'. A run's text is made only then (`write` is handed a
 * function), so encoding 1,200 samples costs the finish nothing.
 *
 * WHEN IT FAILS. Nothing here throws.
 *  - FULL (the browser refuses a run for want of room): the activity's old key is removed, so
 *    that an older run cannot come back as the ghost of this result; the entry is struck from
 *    the index; `storage` reads 'full' and the listener given to `onFull` is called once a
 *    visit (the system says "This browser's storage is full: the ghost lasts for this visit
 *    only."). The ghost itself lives on in memory, with the system.
 *  - FORBIDDEN (private modes, a blocked site): memory only, silently; `storage` 'blocked'.
 *
 * RULES. Every key begins with "zemanister." (a key that began with "outpost." would be taken
 * away by src/core/migrate.ts on the next load). Importing this module touches nothing. It
 * imports the contract alone: the Moon's circuit and Mars's canyon import it for one function.
 *
 * DEBUG, through `window.__zemanister.systems.ghosts.debug`: `storage`, `reads` (times the
 * index was read from storage: 1 for the life of the page), `chars`, `flush()`,
 * `failWrites(count)` (the next `count` writes are refused as a full store refuses them),
 * and `counts.writes` / `counts.failedWrites`.
 */
import { GHOST_KEYS } from '../../contract/ghost';

/** 'ok': the last run went in (or none was tried). 'full': the browser had no room for it. 'blocked': storage is forbidden here. */
export type GhostStorage = 'ok' | 'full' | 'blocked';

interface Index {
  on: boolean;
  met: boolean;
  /** The result of each stored ghost, by activity id. */
  kept: Map<string, number>;
}

/** Read on first use, and once. */
let index: Index | null = null;
/** The switch as it stands for this visit: the stored choice, unless `?ghost=0` hid them. */
let shown = true;
let reads = 0;
let storage: GhostStorage = 'ok';
let writes = 0;
let failedWrites = 0;
/** Writes still to be refused (`failWrites`). */
let failing = 0;
/** Characters under each key, as last read or written. */
const sizes = new Map<string, number>();
/** Runs waiting to be written, by activity id: what makes the text when the time comes. */
const pending = new Map<string, () => string | null>();
let indexDirty = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let fullListener: (() => void) | null = null;
let fullSaid = false;

/** The browser's way of saying it has no room (by name, and by the two old codes). */
function isQuota(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014);
}

function open(): Index {
  if (index) return index;
  const fresh: Index = { on: true, met: false, kept: new Map() };
  index = fresh;
  reads++;
  try {
    const raw = window.localStorage.getItem(GHOST_KEYS.index);
    if (raw !== null) {
      sizes.set(GHOST_KEYS.index, raw.length);
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const { on, met, kept } = parsed as { on?: unknown; met?: unknown; kept?: unknown };
        fresh.on = on !== false;
        fresh.met = met === true;
        if (kept && typeof kept === 'object') {
          for (const [id, value] of Object.entries(kept as Record<string, unknown>)) {
            if (typeof value === 'number' && Number.isFinite(value)) fresh.kept.set(id, value);
          }
        }
      }
    }
  } catch (err) {
    // A damaged entry: the defaults, and the next change writes a sound one. Anything else: storage is forbidden.
    if (!(err instanceof SyntaxError)) storage = 'blocked';
  }
  let hidden = false;
  try {
    hidden = new URLSearchParams(window.location.search).get('ghost') === '0';
  } catch {
    // No address to read: they show.
  }
  shown = fresh.on && !hidden;
  return fresh;
}

/** Ghosts are drawn: the visitor's switch, or `?ghost=0`. One storage read for the life of the page. */
export function ghostsShown(): boolean {
  if (index === null) open();
  return shown;
}

/** The result of the stored ghost of an activity, as the index has it; null if none is kept. Reads no run. */
export function ghostKept(id: string): number | null {
  return open().kept.get(id) ?? null;
}

/** A change waits for the frame to end. */
function touch(): void {
  if (timer === null) timer = setTimeout(flush, 0);
}

/** Write one key. `run`: it is a ghost's own, so its fate is what `storage` reports. */
function put(key: string, text: string, run: boolean): boolean {
  try {
    if (failing > 0) {
      failing--;
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    window.localStorage.setItem(key, text);
    sizes.set(key, text.length);
    writes++;
    if (run) storage = 'ok';
    return true;
  } catch (err) {
    failedWrites++;
    storage = isQuota(err) ? 'full' : 'blocked';
    if (run && storage === 'full' && !fullSaid) {
      fullSaid = true;
      fullListener?.();
    }
    return false;
  }
}

function remove(key: string): void {
  sizes.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Forbidden: there was nothing of ours to remove.
  }
}

/** Write everything that waits, now. */
function flush(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  const kept = open().kept;
  for (const [id, make] of pending) {
    const key = GHOST_KEYS.run + id;
    const text = make();
    if (text !== null && put(key, text, true)) continue;
    // It did not go in: an older run must not come back as the ghost of this result.
    remove(key);
    if (kept.delete(id)) indexDirty = true;
  }
  pending.clear();
  if (!indexDirty) return;
  indexDirty = false;
  const { on, met } = open();
  put(GHOST_KEYS.index, JSON.stringify({ on, met, kept: Object.fromEntries(kept) }), false);
}

/** The ghost system's side of the store. */
export const ghostStore = {
  get storage(): GhostStorage {
    return storage;
  },
  /** Times the index was read from storage. */
  get reads(): number {
    return reads;
  },
  get writes(): number {
    return writes;
  },
  get failedWrites(): number {
    return failedWrites;
  },
  /** The visitor has been told once that a run is kept. */
  get met(): boolean {
    return open().met;
  },
  /** Characters this module holds in storage, as last read or written: the index and every run. */
  get chars(): number {
    let total = 0;
    for (const size of sizes.values()) total += size;
    return total;
  },
  /** Characters of one activity's stored run; 0 if it is not (yet) in storage. */
  size(id: string): number {
    return sizes.get(GHOST_KEYS.run + id) ?? 0;
  },
  /** The visitor's switch: for this visit at once, and kept. */
  setShown(on: boolean): void {
    const state = open();
    shown = on;
    if (state.on === on) return;
    state.on = on;
    indexDirty = true;
    touch();
  },
  setMet(): void {
    const state = open();
    if (state.met) return;
    state.met = true;
    indexDirty = true;
    touch();
  },
  /** The stored text of an activity's run, or null. */
  read(id: string): string | null {
    const key = GHOST_KEYS.run + id;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) sizes.set(key, raw.length);
      return raw;
    } catch {
      storage = 'blocked';
      return null;
    }
  },
  /** What a read of an activity's run really found (its result): the index is put right. */
  note(id: string, value: number): void {
    const kept = open().kept;
    if (kept.get(id) === value) return;
    kept.set(id, value);
    indexDirty = true;
    touch();
  },
  /** Keep a run worth `value`: listed at once, written after the frame from the text `make` returns then (null: it cannot be stored). */
  write(id: string, value: number, make: () => string | null): void {
    open().kept.set(id, value);
    pending.set(id, make);
    indexDirty = true;
    touch();
  },
  /** Forget an activity's run: its key now, its entry in the index after the frame. True if the index listed it or a write was waiting. */
  drop(id: string): boolean {
    const queued = pending.delete(id);
    const listed = open().kept.delete(id);
    remove(GHOST_KEYS.run + id);
    if (listed) {
      indexDirty = true;
      touch();
    }
    return listed || queued;
  },
  flush,
  /** Tests: the next `count` writes are refused as a full store refuses them. */
  failWrites(count: number): void {
    failing = Math.max(0, Math.floor(count) || 0);
  },
  /** Who is told, once a visit, that a run found no room. Null: nobody. */
  onFull(listener: (() => void) | null): void {
    fullListener = listener;
  },
};

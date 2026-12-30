/**
 * What the visitor has planted: the keeper of the marks left on the worlds (src/contract/mark.ts
 * has the law they grow by and the shape they are stored in).
 *
 * ONE KEEPER, READ FROM THREE SIDES, as the passport is (core/passport.ts): the game
 * (src/world/mark.ts, which offers a seed, stands what was planted and grows it), the companion
 * (which cheers a planting) and the interface (the passport's "Planted" panel, src/ui/mark.ts).
 * The panel also stands where the 3D world could not start, so what is held needs no game:
 * `marks` reads the store by itself on first use, importing this module touches nothing, and
 * nothing here knows three.js or the game. Nobody is told on the event bus: whoever wants to
 * know of a change asks `marks.onChange`.
 *
 * WHAT IS KEPT. One 'zemanister.mark.v1' entry (MARK_KEY): every planted thing as a short
 * tuple (world, species, centimetres from the world's centre, the second it was planted, its
 * heading, the height its kind grows to), when the last visit began and how often the offer
 * has been explained. Its size is not kept: it follows from its age. Under 4 kB with every
 * world full. Like the stamps these are marks left, not results: clearing the records leaves
 * them. They go one at a time, by digging up.
 *
 * RULES IT KEEPS
 *  - Reading never throws. A value over 12 000 characters, bad JSON, no object or another
 *    version is an empty garden in memory; the stored value is left alone until the next write.
 *    Every entry is checked alone and dropped alone: a world this build knows, a species id of
 *    at most 40 characters of [a-z0-9-], two whole numbers within 50 000 cm, a time after
 *    1 600 000 000, a heading (taken modulo 360), a height of 5 … 6000 cm. More than
 *    MARK.perWorld on a world: the oldest are kept.
 *  - A planting stamped more than a day in the future (the clock was wrong then) is stamped
 *    "now" once, as it is read, so it starts growing instead of waiting; the next write keeps it.
 *  - Writing is in a `try`: a store that is full or forbidden means what is planted lasts for
 *    the visit, and `storage` says which ('full': the write was refused; 'blocked': the store
 *    cannot be reached at all).
 *  - An id is '<world>:<the second it was planted>', unique, and stands for as long as the
 *    page lives (also when a test changes the time of planting).
 *  - `on(world)`, `all` and `worlds` hand out the same arrays until the next change, and new
 *    ones after it: a caller may walk one while it plants or digs.
 *  - Two tabs on one browser: the last to write wins, as with every keeper here.
 *
 * The words both the game and the panel say of a planted thing are here too (`ageWords`,
 * `agoWords`, `heightWords`, `stageWords`, `markLine`): none is about the owner.
 *
 * DEBUG: none of its own. The system's debug object (`window.__zemanister.systems.mark.debug`)
 * plants, digs, ages and clears through this; its `state` (`storage`, `told`) and `list('all')`
 * say what is held.
 */
import { WORLDS, WORLD_IDS, isWorldId } from '../config';
import { MARK, MARK_KEY, markDays, markHeight, markName, type Mark, type MarkRecord, type StoredMarks } from '../contract/mark';
import type { WorldId } from '../types';

/** A stored value longer than this is not read: all of every world's seeds come to under 4 000 characters. */
const LONGEST = 12_000;
/** A species id as the plants' data writes them. */
const SPECIES = /^[a-z0-9-]{1,40}$/;
/** Centimetres either way of a world's centre a spot may lie: a ground is at most 900 m across (worlds/layout.ts). */
const FARTHEST = 50_000;
/** No planting is older than this, seconds since 1970. */
const EARLIEST = 1_600_000_000;
/** The full-grown height of a kind, centimetres: between these. */
const LOWEST = 5;
const TALLEST = 6000;
const DEG = Math.PI / 180;
const DAY = 86_400;

/** A mark as its keeper holds it. */
type Kept = { -readonly [K in keyof Mark]: Mark[K] };

/** What `add` takes: a new planting, or a record `remove` handed back. */
export type MarkSeed = Pick<Mark, 'world' | 'species' | 'east' | 'south' | 'planted' | 'heading' | 'full'>;

interface Memory {
  /** Every planted thing, by world in the worlds' display order, the oldest first on each. */
  list: Kept[];
  /** When this visit began, to be stored; 0 until `visit`. */
  seen: number;
  /** When the visit before this one began, as it was read; null if nothing was. */
  before: number | null;
  told: number;
}

export interface Marks {
  /** Seeds a world. */
  readonly perWorld: number;
  /** How many are planted, on every world together. */
  readonly total: number;
  /** The worlds with something planted, in the worlds' display order. */
  readonly worlds: readonly WorldId[];
  /** Every planted thing, by world in display order, the oldest first on each. */
  readonly all: readonly Mark[];
  /** What is planted on one world, the oldest first. */
  on(world: WorldId): readonly Mark[];
  /** Seeds left for a world. */
  left(world: WorldId): number;
  /**
   * Plant one, or put back what `remove` handed out (its time of planting, place and heading
   * are kept). Null, and nothing happens, when the world has no seed left or the record is no
   * planting. The place is kept to the centimetre and the heading to the degree, as a reload
   * would read them.
   */
  add(seed: MarkSeed): Mark | null;
  /** Dig one up: the record that was taken out, so that `add` can put it back as it was; null for an id that is not held. */
  remove(id: string): Mark | null;
  /**
   * Change one: its kind (and the height that kind grows to), its place, its time of planting,
   * or whether it sleeps. Saved, but for `asleep`, which is for the visit. Null for an id that
   * is not held.
   */
  amend(id: string, patch: Partial<Pick<Mark, 'species' | 'east' | 'south' | 'planted' | 'full' | 'asleep'>>): Mark | null;
  /** Empty the garden: how many went. For tests. */
  clear(): number;
  /** When the visit before this one began, seconds since 1970; null on a first visit (and in a store that never held one). */
  readonly seen: number | null;
  /** This visit has begun: kept for the next one. `seen` goes on answering for the visit before. Written only where something is planted. */
  visit(nowMs: number): void;
  /** How often the offer has been explained (its full card shown), at most MARK.explain. */
  readonly told: number;
  /** It was explained `count` times more (default once). */
  tell(count?: number): void;
  /** How the last write went: 'ok'; 'full', the store refused it; 'blocked', the store cannot be reached. What is planted then lasts for the visit. */
  readonly storage: 'ok' | 'full' | 'blocked';
  /** Called after every change (a planting, a digging-up, an amendment, a clearing). Returns its removal. */
  onChange(listener: () => void): () => void;
}

/** Read on first use, so that importing this module touches nothing. */
let memory: Memory | null = null;
let storage: 'ok' | 'full' | 'blocked' = 'ok';
/** What is derived from the list, worked out again after a change. */
let byWorld: Map<WorldId, readonly Mark[]> | null = null;
let whole: readonly Mark[] | null = null;
let planted: readonly WorldId[] | null = null;
const listeners = new Set<() => void>();
const NONE: readonly Mark[] = [];

const order = (world: WorldId): number => WORLD_IDS.indexOf(world);
const sort = (list: Kept[]): void => {
  list.sort((a, b) => order(a.world) - order(b.world) || a.planted - b.planted);
};

/** A time of planting no other mark of that world has or is named by, at or after `wanted`: an id is made from it. `self`: the mark it is for, if it is in the list. */
function free(list: readonly Kept[], world: WorldId, wanted: number, self?: Kept): number | null {
  let at = Math.floor(wanted);
  if (at <= EARLIEST || !Number.isSafeInteger(at)) return null;
  while (list.some((mark) => mark !== self && mark.world === world && (mark.planted === at || mark.id === `${world}:${at}`))) {
    // Outside the safe range an increment can leave the same id forever.
    if (at === Number.MAX_SAFE_INTEGER) return null;
    at++;
  }
  return at;
}

/** One stored entry as a mark, or null if it is not one. */
function parse(entry: unknown): Kept | null {
  if (!Array.isArray(entry) || entry.length < 7) return null;
  const [world, species, east, south, at, heading, full] = entry as unknown[];
  if (!isWorldId(world)) return null;
  if (typeof species !== 'string' || !SPECIES.test(species)) return null;
  if (typeof east !== 'number' || !Number.isInteger(east) || Math.abs(east) > FARTHEST) return null;
  if (typeof south !== 'number' || !Number.isInteger(south) || Math.abs(south) > FARTHEST) return null;
  if (typeof at !== 'number' || !Number.isFinite(at) || at <= EARLIEST) return null;
  if (typeof heading !== 'number' || !Number.isFinite(heading)) return null;
  if (typeof full !== 'number' || !Number.isFinite(full) || full < LOWEST || full > TALLEST) return null;
  return { id: '', world, species, east: east / 100, south: south / 100, planted: Math.floor(at), heading: (((heading % 360) + 360) % 360) * DEG, full: full / 100, asleep: false };
}

function read(): Memory {
  const m: Memory = { list: [], seen: 0, before: null, told: 0 };
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(MARK_KEY);
  } catch {
    // Private mode, or storage forbidden: an empty garden that lasts for the visit.
    storage = 'blocked';
    return m;
  }
  if (!raw || raw.length > LONGEST) return m;
  let stored: Partial<Record<keyof StoredMarks, unknown>> | null = null;
  try {
    stored = JSON.parse(raw) as Partial<Record<keyof StoredMarks, unknown>> | null;
  } catch {
    return m;
  }
  if (!stored || typeof stored !== 'object' || stored.v !== 1) return m;
  const now = Math.floor(Date.now() / 1000);
  if (Array.isArray(stored.p)) {
    const found: Kept[] = [];
    for (const entry of stored.p) {
      const mark = parse(entry);
      if (!mark) continue;
      // Stamped more than a day ahead of the clock: the clock was wrong then. It starts growing now.
      if (mark.planted > now + DAY) mark.planted = now;
      found.push(mark);
    }
    sort(found);
    for (const mark of found) {
      // More than a world's seeds: the oldest are kept.
      let here = 0;
      for (const kept of m.list) if (kept.world === mark.world) here++;
      if (here >= MARK.perWorld) continue;
      const at = free(m.list, mark.world, mark.planted);
      if (at === null) continue;
      mark.planted = at;
      mark.id = `${mark.world}:${mark.planted}`;
      m.list.push(mark);
    }
  }
  if (typeof stored.seen === 'number' && Number.isFinite(stored.seen) && stored.seen > EARLIEST) m.before = Math.floor(stored.seen);
  m.seen = m.before ?? 0;
  if (typeof stored.told === 'number' && Number.isFinite(stored.told)) m.told = Math.min(MARK.explain, Math.max(0, Math.floor(stored.told)));
  return m;
}

const held = (): Memory => (memory ??= read());

const record = (mark: Mark): MarkRecord => [
  mark.world,
  mark.species,
  Math.round(mark.east * 100),
  Math.round(mark.south * 100),
  mark.planted,
  ((Math.round(mark.heading / DEG) % 360) + 360) % 360,
  Math.round(mark.full * 100),
];

function write(): void {
  const m = held();
  const stored: StoredMarks = { v: 1, p: m.list.map(record), seen: m.seen, told: m.told };
  try {
    window.localStorage.setItem(MARK_KEY, JSON.stringify(stored));
    storage = 'ok';
  } catch (err) {
    // What is planted lasts for this visit. Which of the two it was is said, for the planting's notice and for tests.
    storage = (err as { name?: unknown } | null)?.name === 'SecurityError' ? 'blocked' : 'full';
  }
}

function changed(): void {
  byWorld = null;
  whole = null;
  planted = null;
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (err) {
      console.error('[zemanister] a listener to what is planted threw', err);
    }
  }
}

const cm = (metres: number): number => Math.round(metres * 100) / 100;
const fits = (species: string, east: number, south: number, full: number): boolean =>
  SPECIES.test(species) && Math.abs(east) <= FARTHEST / 100 && Math.abs(south) <= FARTHEST / 100 && full >= LOWEST / 100 && full <= TALLEST / 100;

export const marks: Marks = {
  perWorld: MARK.perWorld,
  get total() {
    return held().list.length;
  },
  get worlds() {
    return (planted ??= WORLD_IDS.filter((id) => held().list.some((mark) => mark.world === id)));
  },
  get all() {
    return (whole ??= [...held().list]);
  },
  on(world) {
    if (!byWorld) {
      byWorld = new Map();
      for (const mark of held().list) {
        const here = byWorld.get(mark.world) as Mark[] | undefined;
        if (here) here.push(mark);
        else byWorld.set(mark.world, [mark]);
      }
    }
    return byWorld.get(world) ?? NONE;
  },
  left(world) {
    return Math.max(0, MARK.perWorld - marks.on(world).length);
  },
  add(seed) {
    const m = held();
    if (!isWorldId(seed.world) || marks.left(seed.world) <= 0) return null;
    if (!Number.isFinite(seed.heading) || !fits(seed.species, seed.east, seed.south, seed.full)) return null;
    const at = free(m.list, seed.world, seed.planted);
    if (at === null) return null;
    const mark: Kept = {
      id: `${seed.world}:${at}`,
      world: seed.world,
      species: seed.species,
      east: cm(seed.east),
      south: cm(seed.south),
      planted: at,
      heading: Math.round(seed.heading / DEG) * DEG,
      full: cm(seed.full),
      asleep: false,
    };
    m.list.push(mark);
    sort(m.list);
    write();
    changed();
    return mark;
  },
  remove(id) {
    const m = held();
    const at = m.list.findIndex((mark) => mark.id === id);
    if (at < 0) return null;
    const [mark] = m.list.splice(at, 1);
    write();
    changed();
    return mark;
  },
  amend(id, patch) {
    const m = held();
    const mark = m.list.find((candidate) => candidate.id === id);
    if (!mark) return null;
    const species = patch.species ?? mark.species;
    const east = patch.east ?? mark.east;
    const south = patch.south ?? mark.south;
    const full = patch.full ?? mark.full;
    let saved = false;
    if (fits(species, east, south, full) && (species !== mark.species || cm(east) !== mark.east || cm(south) !== mark.south || cm(full) !== mark.full)) {
      mark.species = species;
      mark.east = cm(east);
      mark.south = cm(south);
      mark.full = cm(full);
      saved = true;
    }
    if (patch.planted !== undefined && Math.floor(patch.planted) !== mark.planted) {
      // Its id stands (see the header): only the time moves, clear of every other on its world.
      const at = free(m.list, mark.world, patch.planted, mark);
      if (at !== null && at !== mark.planted) {
        mark.planted = at;
        sort(m.list);
        saved = true;
      }
    }
    const slept = patch.asleep !== undefined && patch.asleep !== mark.asleep;
    if (slept) mark.asleep = patch.asleep === true;
    if (saved) write();
    if (saved || slept) changed();
    return mark;
  },
  clear() {
    const m = held();
    const count = m.list.length;
    if (count === 0) return 0;
    m.list.length = 0;
    write();
    changed();
    return count;
  },
  get seen() {
    return held().before;
  },
  visit(nowMs) {
    const m = held();
    m.seen = Math.floor(nowMs / 1000);
    // A garden with nothing in it has nobody to welcome back: the store is not touched for it.
    if (m.list.length > 0) write();
  },
  get told() {
    return held().told;
  },
  tell(count = 1) {
    const m = held();
    const next = Math.min(MARK.explain, m.told + Math.max(0, Math.floor(count)));
    if (next === m.told) return;
    m.told = next;
    write();
  },
  get storage() {
    // (Reading may find the store forbidden: asked first, so that the answer is of this page.)
    held();
    return storage;
  },
  onChange(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/* ------------------------------------------------------------------ words */

const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** A span of days from one whole day up: "1 day", "5 days", "3 weeks", "2 months", "1 year". */
function span(days: number): string {
  if (days < 14) return plural(Math.floor(days), 'day');
  if (days < 61) return plural(Math.floor(days / 7), 'week');
  if (days < 365) return plural(Math.floor(days / 30.44), 'month');
  return plural(Math.floor(days / 365.25), 'year');
}

/** "a few minutes old", "a few hours old", "1 day old", "5 days old", "3 weeks old", "2 months old", "1 year old". */
export function ageWords(days: number): string {
  if (days < 1 / 24) return 'a few minutes old';
  if (days < 1) return 'a few hours old';
  return `${span(days)} old`;
}

/** The same as a time past: "a few minutes ago", "5 days ago". */
export function agoWords(days: number): string {
  if (days < 1 / 24) return 'a few minutes ago';
  if (days < 1) return 'a few hours ago';
  return `${span(days)} ago`;
}

/** A height as it is said: "72 cm" under a metre, "5.9 m" from there. */
export function heightWords(metres: number): string {
  return metres < 0.995 ? `${Math.round(metres * 100)} cm` : `${metres.toFixed(1)} m`;
}

/**
 * The stage in a sentence (contract/mark.ts, `markStage`), the same for every kind. `went`:
 * the height it went in at; `stands`: the height it stands at now. Both are said by
 * `heightWords`, so the first day's line is true of every kind: while the two read the same it
 * is still shooting up.
 */
export function stageWords(stage: number, went: number, stands: number): string {
  if (stage <= 0) {
    const first = heightWords(went);
    const now = heightWords(stands);
    return first === now ? 'Just planted and shooting up: watch it.' : `Just planted: it went in at ${first} and stands ${now}. Come back tomorrow.`;
  }
  if (stage === 1) return 'Taking root: taller every day.';
  if (stage === 2) return 'Growing well: past half its height.';
  if (stage === 3) return 'Nearly full grown.';
  return 'Full grown: a little taller than any wild one.';
}

/** One planted thing on one line, for a list: "Venus · Ember tree · 5 days old · 5.9 m" ("resting" for the height of one that sleeps). */
export function markLine(mark: Mark, nowMs: number): string {
  const days = markDays(mark.planted, nowMs);
  const name = markName(mark.species);
  return `${WORLDS[mark.world].words.short} · ${name.charAt(0).toUpperCase()}${name.slice(1)} · ${ageWords(days)} · ${mark.asleep ? 'resting' : heightWords(markHeight(mark.full, days))}`;
}

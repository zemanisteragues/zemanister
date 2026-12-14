/**
 * The passport: one stamp per world.
 *
 * A stamp is earned the first time the rover stands at a world's landing place (the zone its
 * `port` names). The home world's is earned the moment a visit first starts there, wherever
 * on it the rover stands: the visit begins on it, nobody has to drive to its launch complex
 * for it. (It is said a little later, when the opening sweep has handed the rover over.)
 * Holding every stamp but the black hole's own is what the finale at the black hole waits for
 * (src/worlds/blackhole/pack/finale.ts).
 *
 * The stamps are kept in localStorage, where the records and the unlocked worlds are, under
 * the same scheme (one 'zemanister.<what>.v1' entry per keeper). Like the unlocked worlds they
 * are places visited, not results: clearing the records leaves them.
 *
 * ONE PASSPORT, READ FROM THREE SIDES: the game (the system below, which watches the rover and
 * stamps), the interface (the passport dialog, the count on the page view) and the black
 * hole's pack (the finale). The page view also stands where the 3D world could not start, so
 * what is held needs no game: `passport` reads the store by itself, and `createPassport` only
 * adds the watching, the toast and the chime.
 *
 * A RIDER ON THE STAMP'S LINE. A stamp may earn something that is not the passport's to know
 * (the rover's outfit: src/core/outfit.ts). Whoever knows it gives `setStampRider` one
 * function; the line for a stamp then carries its words after the count ("Passport stamp:
 * Mars · 2 of <the number of worlds>. Rover: new paint Mars"), so that one arrival is one
 * toast. One rider at a time, asked only where the line is heard; one that throws is logged
 * and the line goes out without it.
 */
import { HOME_WORLD, WORLDS, WORLD_IDS, isWorldId } from '../config';
import type { AudioSystem, GameContext, System, WorldId } from '../types';

const STORE_KEY = 'zemanister.passport.v1';
/** The world the finale plays on. Its own stamp is not asked for: it is earned by being there. */
export const FINALE_WORLD: WorldId = 'blackhole';
/**
 * Seconds the rover has to have been at a landing place before its stamp lands. Long enough
 * for the place's banner and chime to have had their turn, short enough to be the arrival.
 */
const DWELL = 1;
/** The home world's is held from the start and said this long after: when the opening sweep has handed over. */
const HOME_SAID = 2.4;
/** The stamp's chime: three steps up the outpost's scale, laid out from one instant. */
const CHIME: readonly { degree: number; opts: { voice: 'chime'; volume: number; duration: number; delay: number } }[] = [
  { degree: 15, opts: { voice: 'chime', volume: 0.5, duration: 1.4, delay: 0 } },
  { degree: 18, opts: { voice: 'chime', volume: 0.45, duration: 1.6, delay: 0.11 } },
  { degree: 22, opts: { voice: 'chime', volume: 0.4, duration: 2.2, delay: 0.22 } },
];

interface Memory {
  /** When each stamp was earned, milliseconds since the epoch. */
  stamps: Map<WorldId, number>;
  /** The finale has been shown. */
  finale: boolean;
}

function read(): Memory {
  const memory: Memory = { stamps: new Map(), finale: false };
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { stamps?: unknown; finale?: unknown } | null) : null;
    if (stored && typeof stored === 'object') {
      if (stored.stamps && typeof stored.stamps === 'object') {
        // Ids this version does not know (a save from a later one) are dropped, not kept blind.
        for (const [id, at] of Object.entries(stored.stamps as Record<string, unknown>)) {
          if (isWorldId(id) && typeof at === 'number' && Number.isFinite(at)) memory.stamps.set(id, at);
        }
      }
      memory.finale = stored.finale === true;
    }
  } catch {
    // Private mode or a damaged entry: an empty passport.
  }
  return memory;
}

function write(memory: Memory): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ stamps: Object.fromEntries(memory.stamps), finale: memory.finale }));
  } catch {
    // Nothing to do: the stamps simply last for this visit.
  }
}

export interface Passport {
  /** How many stamps there are to earn: one per world. */
  readonly total: number;
  /** How many are held. */
  readonly count: number;
  /** The worlds stamped, in the worlds' display order. The same array until the next change. */
  readonly stamps: readonly WorldId[];
  has(world: WorldId): boolean;
  /** When a world's stamp was earned, milliseconds since the epoch; null if it is not held. */
  earned(world: WorldId): number | null;
  /** Every stamp is held. */
  readonly complete: boolean;
  /** Stamps still to earn before the finale: every world's but FINALE_WORLD's own. */
  readonly missing: number;
  /** The finale has been shown (it plays by itself once; after that, from its pad). */
  readonly finalePlayed: boolean;
  /**
   * Stamp a world, with its toast and its chime where a visit is under way. False, and
   * nothing happens, if the stamp is held already.
   */
  grant(world: WorldId): boolean;
  /** The finale has begun: it does not start by itself again. */
  markFinale(): void;
  /** Called after every change (a stamp, the finale, a reset). Returns its removal. */
  onChange(listener: () => void): () => void;
}

/** Read on first use, so that importing this module touches nothing. */
let memory: Memory | null = null;
const held = (): Memory => (memory ??= read());
/** What is derived from the stamps, worked out again after a change. */
let list: readonly WorldId[] | null = null;
let missing = -1;
const listeners = new Set<() => void>();
/** The game, once it runs: who a stamp is announced through. */
let host: GameContext | null = null;
/** Who adds words to a stamp's line (see `setStampRider`). */
let rider: ((world: WorldId) => string) | null = null;

/**
 * Have a stamp's line carry more: `next(world)` is asked as the line for `world`'s stamp is
 * put together, after the stamp has landed and every `onChange` listener has heard of it, and
 * what it answers follows the count as a sentence of its own (an empty answer adds nothing).
 * It is asked only where a visit is under way to hear the line. null takes the rider away;
 * whoever set one clears it in `dispose`.
 */
export function setStampRider(next: ((world: WorldId) => string) | null): void {
  rider = next;
}

function changed(): void {
  list = null;
  missing = -1;
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (err) {
      console.error('[zemanister] a passport listener threw', err);
    }
  }
}

/** The toast (through the interface's notices) and the chime, where there is a visit to hear them. */
function announce(text: string): void {
  const ctx = host;
  if (!ctx || !ctx.state.started) return;
  ctx.events.emit('ui:notice', { text });
  const audio = ctx.audio as AudioSystem | undefined;
  if (audio) for (const note of CHIME) audio.tone(note.degree, note.opts);
}

/** The line for a stamp that has landed, with the count as it stands. */
function say(world: WorldId): void {
  const m = held();
  let text = `Passport stamp: ${WORLDS[world].words.short} · ${m.stamps.size} of ${WORLD_IDS.length}`;
  // What the stamp earned besides (the rover's outfit), in the words of whoever knows.
  if (rider && host?.state.started) {
    try {
      const more = rider(world);
      if (more) text += `. ${more}`;
    } catch (err) {
      console.error('[zemanister] the rider on a passport stamp threw', err);
    }
  }
  // The last of the others: say where all of them lead.
  if (world !== FINALE_WORLD && !m.finale && passport.missing === 0) text += `. The finale waits ${WORLDS[FINALE_WORLD].words.where}.`;
  announce(text);
}

/** `quiet`: the stamp lands unsaid (whoever asked says it, or says one line for several). */
function stamp(world: WorldId, quiet: boolean): boolean {
  const m = held();
  if (m.stamps.has(world)) return false;
  m.stamps.set(world, Date.now());
  write(m);
  changed();
  if (!quiet) say(world);
  return true;
}

export const passport: Passport = {
  total: WORLD_IDS.length,
  get count() {
    return held().stamps.size;
  },
  get stamps() {
    if (!list) {
      const m = held();
      list = WORLD_IDS.filter((id) => m.stamps.has(id));
    }
    return list;
  },
  has: (world) => held().stamps.has(world),
  earned: (world) => held().stamps.get(world) ?? null,
  get complete() {
    return held().stamps.size >= WORLD_IDS.length;
  },
  get missing() {
    if (missing < 0) {
      const m = held();
      missing = 0;
      for (const id of WORLD_IDS) if (id !== FINALE_WORLD && !m.stamps.has(id)) missing++;
    }
    return missing;
  },
  get finalePlayed() {
    return held().finale;
  },
  grant: (world) => stamp(world, false),
  markFinale() {
    const m = held();
    if (m.finale) return;
    m.finale = true;
    write(m);
    changed();
  },
  onChange(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/**
 * The system that stamps: it watches where the rover stands. Never behind the start screen, a
 * cinematic or a quick trip's curtain, so that a stamp is always seen landing (and its toast,
 * which the interface drops during a cinematic, is always read): a stamp for a world reached
 * by rocket lands when the flight's pictures are over.
 */
export function createPassport(ctx: GameContext): System {
  host = ctx;
  /** Seconds the rover has stood where the current world's stamp is earned, and which world that is. */
  let dwell = 0;
  let at: WorldId | null = null;
  /** The home world's stamp has landed and is still to be said, in this many seconds. */
  let unsaid = -1;

  return {
    update(dt) {
      const state = ctx.state;
      if (!state.started || state.cinematic || state.transit || ctx.worlds.travelling) {
        dwell = 0;
        return;
      }
      if (unsaid >= 0) {
        unsaid -= dt;
        // Said only if it is still held (a reset may have emptied the passport meanwhile).
        if (unsaid < 0 && held().stamps.has(HOME_WORLD)) say(HOME_WORLD);
      }
      const world = ctx.worlds.current;
      if (held().stamps.has(world.id)) {
        dwell = 0;
        return;
      }
      if (world.id === HOME_WORLD) {
        if (stamp(HOME_WORLD, true)) unsaid = HOME_SAID;
        return;
      }
      if (state.zone !== world.port) {
        dwell = 0;
        return;
      }
      if (at !== world.id) {
        at = world.id;
        dwell = 0;
      }
      dwell += dt;
      if (dwell < DWELL) return;
      dwell = 0;
      stamp(world.id, false);
    },
    dispose() {
      if (host === ctx) host = null;
    },
  };
}

/** What the debug API's `state()` reports. */
export function passportState(): { stamps: string[]; complete: boolean; finalePlayed: boolean } {
  return { stamps: [...passport.stamps], complete: passport.complete, finalePlayed: passport.finalePlayed };
}

/**
 * DEBUG ONLY (`window.__zemanister.passport`): nothing in the game calls these.
 *  - `grant(id)` stamps one world as an arrival would, toast and chime included; `grant('all')`
 *    stamps every world that is missing, the black hole's included, with one line for the lot.
 *    Both return the stamps then held.
 *  - `reset()` empties the passport and forgets that the finale was shown.
 */
export const passportDebug = {
  grant(id: WorldId | 'all'): string[] {
    if (id === 'all') {
      let added = 0;
      for (const world of WORLD_IDS) if (stamp(world, true)) added++;
      if (added > 0) announce(`Passport: ${passport.count} of ${passport.total} stamps`);
    } else if (isWorldId(id)) {
      stamp(id, false);
    } else {
      console.warn(`[zemanister] passport: unknown world "${String(id)}"`);
    }
    return [...passport.stamps];
  },
  reset(): void {
    const m = held();
    m.stamps.clear();
    m.finale = false;
    write(m);
    changed();
  },
};

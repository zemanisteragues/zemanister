/**
 * THE READER'S CHECKLIST ON CERES: the watcher that counts a card as seen, and the board.
 *
 * On the college link (core/college.ts), and only there, Ceres's pack installs these two. What
 * is counted and for how long a card must be up is src/contract/checklist.ts; what was seen is
 * kept by core/checklist.ts; how it shows on the HUD, the maps, the pause menu and the page is
 * ui/checklist.ts. Here is what happens in the world.
 *
 * THE WATCHER (`createChecklistWatch`, installed first, as 'ceres:checklist'). A tracker, not a
 * guide: it reads four things (the pad in focus, where the rover is, the view's yaw, the
 * store) and writes to its own store and its one event. It calls nothing of the rover, the
 * camera, the input or the worlds.
 *  - ONE TEST, `free()`: started, on Ceres, no cinematic, no quick trip's curtain, no trip in
 *    the air, not stowed, not weightless, and no ship has the rover nor is it flying itself
 *    (`!ctx.flight?.busy`: aboard a parked ship none of the older flags is set). Outside it the
 *    watcher neither feeds nor reads; the marker, which is fed and not switched, then goes by
 *    itself. (A paused game steps nothing: no clock runs behind a dialog, the page or photo
 *    mode. On another world this system is not stepped at all.)
 *  - THE CLOCK. A card counts as seen when it has been on the HUD without a break for its
 *    reading time (`ChecklistItem.seconds`, divided by `debug.rate`). The pad in focus is
 *    polled, not paired from 'interact:focus' and 'interact:blur': the yard changes a pad's
 *    card under the rover and sends the focus again, and one object polled cannot get out of
 *    step. A pad that carries no card (a stand not switched on) is nothing being read. Leaving
 *    starts the clock again from nothing: five crossings are not a reading. So does a mark
 *    taken away (the page's undoing, either "Start over"): the card under the rover is read
 *    anew, not credited at once. The clock stands while a run is on (the stair's climb): a
 *    rover that crosses in a run has not come to read.
 *  - THE MARK is made `by: 'world'`, with a soft pluck; the mark that completes the count
 *    sends one notice and three chimes (degrees 14, 17, 21: one step under the passport's 15,
 *    18, 22, kin and not the same). Nothing sounds for a change made on the page or by a
 *    button: those come through the store's `onChange`, which turns the pointer and, for a
 *    mark taken away, starts the clock again.
 *  - THE POINTER, worked out every CHECKLIST.pointEvery seconds and at once after a change (a
 *    card seen, the focus moved, a place told): the nearest group that still holds something
 *    unseen, by its middle; on that group's own ground, the nearest pad of the group whose
 *    card is unseen (the pads are the interactables themselves, looked up once in
 *    `ctx.interactions.all` when the pack calls `stand`: a pad's place, and the focus by a
 *    pointer compare). A group that waits as a placeholder is never pointed at and gets no
 *    place in the feed. Past the world's edge no distance is said.
 *  - THE FEED: one 'ui:checklist' every frame it is free, the payload and its places one
 *    object each, written in place. Nothing is allocated per frame (the bus copies its
 *    listeners into one small array per emit, as for 'ui:readout').
 *
 * THE BOARD (`createChecklistBoard`, in the port's site, as 'ceres:checklist-board'): a
 * billboard west of the landing lane, turned to the spawn, that says the count, what is left
 * and one tag per group, with a pad of its own in front of it that shows the same card on the
 * HUD and opens the page view. It stands at the first of the port's `southWest` and `west`
 * spots where it and its pad are free (`port.blocked`), never east of the lane (the workshop's
 * walk begins there), and is left out with a warning if neither is. Its text ends with one uncounted line
 * that names the Workshop. When the store changes it only notes that it is stale; its
 * `update`, which no paused frame calls, then prints the billboard, swaps its pad's card and
 * sends the focus again if the rover is on the pad (the yard's way): once, however many cards
 * changed meanwhile. So a reader who ticks cards on the page view hears nothing from behind it.
 * Its interactable is registered directly and not through `props.beacon`, which copies the
 * item and would not show a changed card.
 *
 * RULES IT KEEPS. No cut-scene, nothing steered, held, gated or moved. No word about the owner:
 * titles are the content's, every other word is a label of the interface, and what they have not
 * written is listed with PLACEHOLDER_LABEL and not counted. The ship is "the ship on the pad".
 * No count of worlds is written: `WORLD_IDS.length`, in a string made once. Both give back
 * everything in `dispose`. Reckoned, not driven: the board's place and its pad's clearance, how
 * much of its text and how many of its tags fit the panel (the HUD card shows all of them).
 *
 * DEBUG.
 *  `window.__zemanister.systems['ceres:checklist'].debug` (ChecklistWatchDebug): `groups()`,
 *    `items()`, `seen`, `total`, `waiting`, `complete`, `reading` ({ key, clock, need } | null),
 *    `pointer` ({ group, here, pad, metres, turn } | null), `free`, `feeds`, `feeding`,
 *    `sounds`, `ends`, `rate` (settable: divides every reading time), `see(key)` (marks as the
 *    world would), `reset()`, `missing()` (counted groups whose pads could not be stood).
 *  `window.__zemanister.systems['ceres:checklist-board'].debug` (ChecklistBoardDebug): `at`,
 *    `spot`, `pad`, `interactable`, `stale`, `prints`, `card()`.
 */
import * as THREE from 'three';
import { PLACEHOLDER_LABEL, WORLDS, WORLD_IDS } from '../../../config';
import {
  CHECKLIST,
  CHECKLIST_WORLD,
  type ChecklistGroup,
  type ChecklistGroupId,
  type ChecklistItem,
  type ChecklistPlace,
} from '../../../contract/checklist';
import { checklist, furtherLine, leftLine, waitingLine } from '../../../core/checklist';
import type { CardData, GameContext, GameEvents, Interactable, System } from '../../../types';
import type { Port } from '../../../world/dress';
import { createPropSet, headingTo, makeBeaconPadRow, makeBillboard } from '../../../world/props';
import { LIGHT } from './layout';

/* ---------------------------------------------------------------- watcher */

/** The pluck of a card seen, and the three chimes of the last one, laid out from one instant a little after it. */
const PLUCK = { voice: 'pluck', volume: 0.4 } as const;
const END: readonly { degree: number; opts: { voice: 'chime'; volume: number; duration: number; delay: number } }[] = [
  { degree: 14, opts: { voice: 'chime', volume: 0.5, duration: 1.4, delay: 0.3 } },
  { degree: 17, opts: { voice: 'chime', volume: 0.45, duration: 1.6, delay: 0.41 } },
  { degree: 21, opts: { voice: 'chime', volume: 0.4, duration: 2.2, delay: 0.52 } },
];
/** One step of the arrow, radians. */
const TURN = (Math.PI * 2) / CHECKLIST.turns;

/** What a test reads of the watcher. */
export interface ChecklistWatchDebug {
  /** Groups as the watcher holds them. Allocates. */
  groups(): { id: string; title: string; placeholder: boolean; counted: boolean; seen: number; total: number; place: { x: number; z: number; radius: number } | null; pads: string[] }[];
  /** Every counted item: its key, title, reading time, whether seen, its pad, where that lies and how far it reaches (null until its place is built). Allocates. */
  items(): { key: string; title: string; group: string; seconds: number; seen: boolean; pad: string | null; at: { x: number; z: number; radius: number } | null }[];
  readonly seen: number;
  readonly total: number;
  readonly waiting: number;
  readonly complete: boolean;
  /** The card being read: its item, the seconds it has been up, the seconds it needs. Null when the pad in focus is no item, or none is. */
  readonly reading: { key: string; clock: number; need: number } | null;
  /** What the marker points at; null when nothing is left. `pad`: the one pad it points at on the group's own ground, null elsewhere. */
  readonly pointer: { group: string; here: boolean; pad: string | null; metres: number; turn: number } | null;
  /** The rover is free (the one test outside which nothing is fed or read). */
  readonly free: boolean;
  /** Feeds sent since it was built, and whether the last `update` fed. */
  readonly feeds: number;
  readonly feeding: boolean;
  /** Tones asked of the audio since it was built (a pluck is one, the end three), and times the end was told. */
  readonly sounds: number;
  readonly ends: number;
  /** Divides every reading time (default 1): a check sets 20. */
  rate: number;
  /** Mark an item as the world would (`by: 'world'`: its sound, its line). False if it is not a counted, unseen item. */
  see(key: string): boolean;
  reset(): void;
  /** Counted groups whose place is built but whose pads were not stood (the numbers disagree): must be empty. */
  missing(): string[];
}

export interface ChecklistWatch extends System {
  /** Where a group stands. Told as soon as it is known: an exhibit's is data, the chapter's comes with the port. */
  place(group: ChecklistGroupId, at: { x: number; z: number; radius: number; color: string }): void;
  /**
   * The pads of a group's items once its place is built: pads[i] is the interactable whose card is
   * item i. Each is looked up in `ctx.interactions.all` here, once, and kept: its place is where
   * the pointer goes on the group's own ground. A list of the wrong length, or an id nothing is
   * registered under, stands nothing. Called again (a place rebuilt), the last call stands.
   */
  stand(group: ChecklistGroupId, pads: readonly string[]): void;
  readonly debug: ChecklistWatchDebug;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** One group as the watcher holds it. */
interface Stood {
  readonly group: ChecklistGroup;
  /** Its items count: fixed for the visit (the content, and `?checklist=drafts`). */
  readonly counted: boolean;
  /** Where it stands, written in place once told; in the feed only if it counts. */
  readonly place: ChecklistPlace;
  placed: boolean;
  /** `stand` was called for it. */
  tried: boolean;
  /** pads[i] carries the card of item i; empty until its place is built and its numbers agree. */
  pads: Interactable[];
}

export function createChecklistWatch(ctx: GameContext): ChecklistWatch {
  const world = WORLDS[CHECKLIST_WORLD];
  const entries: Stood[] = checklist.groups.map((group) => ({
    group,
    counted: checklist.counted(group.id),
    place: { group: group.id, x: 0, z: 0, radius: 0, color: LIGHT },
    placed: false,
    tried: false,
    pads: [],
  }));
  /** The counted groups that have a place, in reading order, and their places beside them: what the feed carries. */
  const shown: Stood[] = [];
  const places: ChecklistPlace[] = [];
  /** Whose card a pad carries: the counted items only. */
  const itemOf = new Map<Interactable, ChecklistItem>();
  const payload: GameEvents['ui:checklist'] = { world: CHECKLIST_WORLD, stamp: 0, places, next: -1, here: false, metres: -1, turn: 0, reading: -1 };

  /** The card being read, and for how long it has been up without a break. */
  let current: ChecklistItem | null = null;
  let clock = 0;
  const reading = { key: '', clock: 0, need: 0 };
  /** What the marker points at, as `debug.pointer` reports it; `pointed` false: nothing is left. */
  const pointer: { group: string; here: boolean; pad: string | null; metres: number; turn: number } = { group: '', here: false, pad: null, metres: -1, turn: 0 };
  let pointed = false;
  /** Seconds since the pointer was worked out, and whether something changed that it must follow at once. */
  let pointClock = 0;
  let dirty = true;
  let lastFocused: Interactable | null = null;
  let rate = 1;
  let feeds = 0;
  let feeding = false;
  let sounds = 0;
  let ends = 0;

  const free = (): boolean => {
    const state = ctx.state;
    const rover = ctx.rover;
    return (
      state.started &&
      !state.cinematic &&
      !state.transit &&
      ctx.worlds.current.id === CHECKLIST_WORLD &&
      !ctx.worlds.travelling &&
      rover !== undefined &&
      !rover.stowed &&
      !rover.weightless &&
      !ctx.flight?.busy
    );
  };

  const tone = (degree: number, opts: { voice: 'chime' | 'pluck'; volume: number; duration?: number; delay?: number }): void => {
    sounds++;
    ctx.audio?.tone(degree, opts);
  };

  /** A card was read in the world: its mark, its pluck, and the end's notice and chimes if it was the last. */
  function see(item: ChecklistItem): boolean {
    if (!checklist.mark(item.key, 'world')) return false;
    tone(20, PLUCK);
    if (checklist.complete) {
      ends++;
      ctx.events.emit('ui:notice', { text: `Application: all ${checklist.total} seen` });
      for (const note of END) tone(note.degree, note.opts);
    }
    return true;
  }

  /** Where (tx, tz) lies on the screen from (x, z): sixteenths of a turn clockwise from straight ahead of the view. */
  function turnTo(x: number, z: number, tx: number, tz: number): number {
    // The heading from the rover to it (types.ts: 0 looks north, a turn to the left is positive) against the view's own.
    const bearing = Math.atan2(-(tx - x), -(tz - z));
    const yaw = ctx.cameraRig ? ctx.cameraRig.yaw : 0;
    const steps = Math.round((yaw - bearing) / TURN) % CHECKLIST.turns;
    return (steps + CHECKLIST.turns) % CHECKLIST.turns;
  }

  /** Work the pointer out for a rover at (x, z): into the payload and into `pointer`. */
  function point(x: number, z: number, focused: Interactable | null): void {
    let next = -1;
    let best = Infinity;
    for (let i = 0; i < places.length; i++) {
      const place = places[i];
      if (checklist.left(place.group) === 0) continue;
      const distance = Math.hypot(place.x - x, place.z - z);
      if (distance < best) {
        best = distance;
        next = i;
      }
    }
    payload.next = next;
    payload.here = false;
    payload.metres = -1;
    payload.turn = 0;
    pointer.here = false;
    pointer.pad = null;
    pointer.metres = -1;
    pointer.turn = 0;
    pointed = next >= 0;
    if (next < 0) return;
    const place = places[next];
    pointer.group = place.group;
    // Past the world's edge the minimap goes blank for the carry: no distance and no arrow there either, the name stays.
    if (Math.hypot(x - world.center[0], z - world.center[1]) > world.radius) return;
    let tx = place.x;
    let tz = place.z;
    let metres: number;
    const here = best <= place.radius;
    if (here) {
      // On the group's own ground the pointer is at ONE card: the nearest pad whose item is unseen.
      const entry = shown[next];
      let pad: Interactable | null = null;
      let near = Infinity;
      for (let i = 0; i < entry.pads.length; i++) {
        if (checklist.has(entry.group.items[i].key)) continue;
        const candidate = entry.pads[i];
        const distance = Math.hypot(candidate.position.x - x, candidate.position.z - z);
        if (distance < near) {
          near = distance;
          pad = candidate;
        }
      }
      if (pad === null) {
        // Its pads are not stood yet: the pointer stops at the ground.
        metres = -1;
      } else {
        pointer.pad = pad.id;
        tx = pad.position.x;
        tz = pad.position.z;
        // "Has the focus", not "is inside its radius": neighbouring pads overlap, and the arrow stays until the HUD shows this very card.
        metres = pad === focused ? 0 : Math.max(CHECKLIST.near, Math.round(near / CHECKLIST.near) * CHECKLIST.near);
      }
    } else {
      metres = Math.max(CHECKLIST.metres, Math.round(best / CHECKLIST.metres) * CHECKLIST.metres);
    }
    const turn = metres > 0 ? turnTo(x, z, tx, tz) : 0;
    payload.here = here;
    payload.metres = metres;
    payload.turn = turn;
    pointer.here = here;
    pointer.metres = metres;
    pointer.turn = turn;
  }

  // Whoever changed the count (the world, the page, a button), the pointer follows at once. A mark taken
  // away (a card un-ticked on the page, either "Start over") also starts the clock again from nothing:
  // the card under the rover is read anew, not credited at once by the time it had before.
  const offChange = checklist.onChange((change) => {
    dirty = true;
    if (change.kind !== 'seen') clock = 0;
  });

  const debug: ChecklistWatchDebug = {
    groups: () =>
      entries.map((entry) => ({
        id: entry.group.id,
        title: entry.group.title,
        placeholder: entry.group.placeholder,
        counted: entry.counted,
        seen: entry.counted ? entry.group.items.length - checklist.left(entry.group.id) : 0,
        total: entry.counted ? entry.group.items.length : 0,
        place: entry.placed ? { x: entry.place.x, z: entry.place.z, radius: entry.place.radius } : null,
        pads: entry.pads.map((pad) => pad.id),
      })),
    items: () =>
      entries
        .filter((entry) => entry.counted)
        .flatMap((entry) =>
          entry.group.items.map((item, i) => {
            const pad = entry.pads[i];
            return {
              key: item.key,
              title: item.title,
              group: item.group,
              seconds: item.seconds,
              seen: checklist.has(item.key),
              pad: pad ? pad.id : null,
              at: pad ? { x: pad.position.x, z: pad.position.z, radius: pad.radius } : null,
            };
          }),
        ),
    get seen() {
      return checklist.seen;
    },
    get total() {
      return checklist.total;
    },
    get waiting() {
      return checklist.waiting;
    },
    get complete() {
      return checklist.complete;
    },
    get reading() {
      if (current === null) return null;
      reading.key = current.key;
      reading.clock = clock;
      reading.need = current.seconds / rate;
      return reading;
    },
    get pointer() {
      return pointed ? pointer : null;
    },
    get free() {
      return free();
    },
    get feeds() {
      return feeds;
    },
    get feeding() {
      return feeding;
    },
    get sounds() {
      return sounds;
    },
    get ends() {
      return ends;
    },
    get rate() {
      return rate;
    },
    set rate(value: number) {
      rate = Number.isFinite(value) && value > 0 ? value : 1;
    },
    see(key) {
      const item = checklist.item(key);
      return item !== null && see(item);
    },
    reset: () => checklist.reset(),
    missing: () => entries.filter((entry) => entry.counted && entry.tried && entry.pads.length === 0).map((entry) => entry.group.id),
  };

  return {
    debug,
    place(id, at) {
      const entry = entries.find((candidate) => candidate.group.id === id);
      // A group with no item is not on the list: nothing to place.
      if (!entry) return;
      const place = entry.place;
      if (entry.placed && place.x === at.x && place.z === at.z && place.radius === at.radius && place.color === at.color) return;
      place.x = at.x;
      place.z = at.z;
      place.radius = at.radius;
      place.color = at.color;
      entry.placed = true;
      // A placeholder is listed and never pointed at: it has no place in the feed and no ring.
      if (!entry.counted) return;
      shown.length = 0;
      places.length = 0;
      for (const candidate of entries) {
        if (!candidate.counted || !candidate.placed) continue;
        shown.push(candidate);
        places.push(candidate.place);
      }
      payload.stamp++;
      dirty = true;
    },
    stand(id, ids) {
      const entry = entries.find((candidate) => candidate.group.id === id);
      if (!entry) return;
      entry.tried = true;
      for (const pad of entry.pads) itemOf.delete(pad);
      entry.pads = [];
      dirty = true;
      const items = entry.group.items;
      if (ids.length !== items.length) {
        console.warn(`[zemanister] ceres:checklist: "${id}" has ${items.length} items and ${ids.length} pads were stood for it; its cards are not watched`);
        return;
      }
      const all = ctx.interactions.all;
      const pads: Interactable[] = [];
      for (const name of ids) {
        const pad = all.find((candidate) => candidate.id === name);
        if (!pad) {
          console.warn(`[zemanister] ceres:checklist: nothing is registered as "${name}"; the cards of "${id}" are not watched`);
          return;
        }
        pads.push(pad);
      }
      entry.pads = pads;
      if (entry.counted) for (let i = 0; i < pads.length; i++) itemOf.set(pads[i], items[i]);
    },
    update(dt) {
      const rover = ctx.rover;
      // Nothing to count (every part a placeholder), or the rover is not free: neither fed nor read.
      if (!rover || checklist.total === 0 || !free()) {
        feeding = false;
        current = null;
        clock = 0;
        return;
      }

      // The card on the HUD. A pad without a card (a dark stand) is nothing being read.
      const focused = ctx.interactions.focused;
      const item = focused !== null && focused.card !== undefined ? (itemOf.get(focused) ?? null) : null;
      if (item !== current) {
        current = item;
        clock = 0;
      }
      let progress = -1;
      if (current !== null) {
        const need = current.seconds / rate;
        if (checklist.has(current.key)) {
          clock = need;
          progress = 1;
        } else {
          // (A run has the floor: the clock stands until it is over.)
          if (ctx.activities.current === null) clock += dt;
          if (clock >= need) {
            clock = need;
            see(current);
            progress = 1;
          } else {
            progress = clock / need;
          }
        }
      }
      payload.reading = progress;

      if (focused !== lastFocused) {
        lastFocused = focused;
        dirty = true;
      }
      pointClock += dt;
      if (dirty || pointClock >= CHECKLIST.pointEvery) {
        dirty = false;
        pointClock = 0;
        point(rover.position.x, rover.position.z, focused);
      }

      feeds++;
      feeding = true;
      ctx.events.emit('ui:checklist', payload);
    },
    dispose() {
      offChange();
      itemOf.clear();
      for (const entry of entries) entry.pads = [];
      shown.length = 0;
      places.length = 0;
      current = null;
      feeding = false;
    },
  };
}

/* ------------------------------------------------------------------ board */

const BOARD_ID = 'ceres:checklist';
/** The billboard (the yard's count board is 3.2 × 1.8), and the ground it asks the port for round its middle. */
const BOARD = { width: 3.6, height: 2, clearance: 1.2, room: 2.3 } as const;
/** Its pad: this far in front of it, of the kit boards' size and reach. */
const PAD = { out: 3, radius: 1.15, reach: 2.3 } as const;
/** The port's spots it may stand at, in turn: west of the lane only (the workshop's walk begins at `southEast`). */
const SPOTS = ['southWest', 'west'] as const;
const PAGE_PROMPT = 'View as a simple page';
/** The two ways on once everything is seen. The number of the other worlds is put in once, here. */
const ONWARD = `That is the whole application here. From here the ship on the pad flies on to the other ${WORLD_IDS.length - 1} worlds, and this pad opens the page view, which has all of it in writing.`;
/** The one uncounted line: what else stands on Ceres. */
const ALSO = 'Also here: the Workshop, east of the pad: how this site is built.';

/** What a test reads of the board. */
export interface ChecklistBoardDebug {
  /** Where it stands and the way it faces; null if neither spot was free. */
  readonly at: { x: number; z: number; heading: number } | null;
  readonly spot: 'southWest' | 'west' | null;
  readonly pad: { x: number; z: number } | null;
  readonly interactable: 'ceres:checklist';
  /** The count changed since the billboard was printed: it is printed again at its next step. */
  readonly stale: boolean;
  /** Times the billboard was printed. */
  readonly prints: number;
  /** The card as it would be printed now. Allocates. */
  card(): CardData;
}

export function createChecklistBoard(ctx: GameContext, port: Port, spawn: { x: number; z: number }): System & { debug: ChecklistBoardDebug } {
  /** The count as a card: what the billboard prints and its pad shows on the HUD. */
  const card = (): CardData => {
    const total = checklist.total;
    // The groups that count first, each with its fraction; then those that wait, marked as placeholders.
    const tags: string[] = [];
    for (const group of checklist.groups) {
      if (checklist.counted(group.id)) tags.push(`${group.short} ${group.items.length - checklist.left(group.id)}/${group.items.length}`);
    }
    for (const group of checklist.groups) {
      if (!checklist.counted(group.id)) tags.push(`${group.short}: ${PLACEHOLDER_LABEL}`);
    }
    const lines: string[] = [];
    let title: string;
    if (total === 0) {
      title = 'Nothing to count yet';
    } else if (checklist.complete) {
      title = `All ${total} seen`;
      lines.push(ONWARD);
      // What of the application stands further out, with each keeper's own count: only what is written.
      const further = furtherLine(ctx.content);
      if (further) lines.push(further);
    } else {
      title = `Seen ${checklist.seen} of ${total}`;
      lines.push(`Left: ${leftLine()}.`);
    }
    const waiting = waitingLine();
    if (waiting) lines.push(waiting);
    lines.push(ALSO);
    return { kicker: 'For the admissions reader', title, body: lines.join(' '), tags, accent: LIGHT };
  };

  /** Where the board and its pad would lie at one of the port's spots, turned to the spawn; null if either would reach into something of the port's. */
  const layAt = (name: (typeof SPOTS)[number]): { x: number; z: number; heading: number; padX: number; padZ: number } | null => {
    const at = port.spots[name];
    const heading = headingTo(at.x, at.z, spawn.x, spawn.z);
    // The pad, in front of the board on the spawn's side (forward of a heading is (-sin, -cos)).
    const padX = at.x - Math.sin(heading) * PAD.out;
    const padZ = at.z - Math.cos(heading) * PAD.out;
    if (port.blocked(at.x, at.z, BOARD.room) !== null || port.blocked(padX, padZ, PAD.radius) !== null) return null;
    return { x: at.x, z: at.z, heading, padX, padZ };
  };
  const spot = SPOTS.find((name) => layAt(name) !== null) ?? null;
  const lie = spot === null ? null : layAt(spot);
  if (spot === null || lie === null) {
    console.warn('[zemanister] the Commons: no room west of the lane for the checklist board; it is left out');
    return {
      debug: { at: null, spot: null, pad: null, interactable: BOARD_ID, stale: false, prints: 0, card },
    };
  }

  const props = createPropSet(ctx, 'ceres-checklist');
  const { heading, padX, padZ } = lie;
  let shown = card();
  const board = makeBillboard({ width: BOARD.width, height: BOARD.height, clearance: BOARD.clearance, color: LIGHT, card: shown });
  props.place(board, { x: lie.x, z: lie.z, heading });
  let prints = 1;
  let stale = false;

  const padAt = new THREE.Vector3(padX, ctx.terrain.heightAt(padX, padZ), padZ);
  const row = props.add(makeBeaconPadRow([padAt], { radius: PAD.radius, color: LIGHT }));
  const item: Interactable = {
    id: BOARD_ID,
    position: padAt,
    radius: PAD.reach,
    prompt: PAGE_PROMPT,
    card: shown,
    onActivate: () => ctx.events.emit('ui:page'),
    onFocus: () => row.setActive(0, true),
    onBlur: () => row.setActive(0, false),
  };
  ctx.interactions.add(item);

  // Only noted here: the page view may be open over a parked rover, and nothing of the world speaks while it is read.
  const offChange = checklist.onChange(() => {
    stale = true;
  });

  return {
    debug: {
      at: { x: lie.x, z: lie.z, heading },
      spot,
      pad: { x: padX, z: padZ },
      interactable: BOARD_ID,
      get stale() {
        return stale;
      },
      get prints() {
        return prints;
      },
      card,
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
      if (!stale) return;
      stale = false;
      shown = card();
      board.setCard(shown);
      prints++;
      item.card = shown;
      // What the HUD shows is the pad as it read when the rover came onto it: show it again, as it reads now.
      if (ctx.interactions.focused === item) ctx.events.emit('interact:focus', { item });
    },
    dispose() {
      offChange();
      ctx.interactions.remove(BOARD_ID);
      props.dispose();
    },
  };
}

/**
 * The rover's outfit: what the passport's stamps have earned it, what the visitor has it wear,
 * and the system that dresses the rover and says so.
 *
 * WHAT A STAMP EARNS (src/contract/outfit.ts holds the table and the numbers).
 *  - Every world's stamp but the Moon's: a paint in that world's colours (`LIVERIES`).
 *  - 3 stamps: a pennant on the whip, one band per stamp in the order they were earned.
 *  - 6 stamps: bright lamps. Every world's stamp: a ring of lights round the beacon, a light
 *    for every world.
 * The pennant is a streamer of the worlds' colours, never a flag of a country or a person.
 *
 * WANTED AND WORN ARE TWO THINGS. What is kept ('zemanister.outfit.v1') is what the visitor
 * WANTS: a paint, or "newest", and three switches. What the rover WEARS is worked out from
 * that and the passport on every read, so nothing kept can dress a rover in what it has not
 * earned, and a passport that is emptied undresses it:
 *     a paint is held      if it is the home world's (the stock paint) or its world is stamped
 *     "newest" is          the home world's while fewer than two stamps are held (the first
 *                          stamp of a passport never repaints: a college visit starts on Ceres),
 *                          else the paint of the stamp earned last
 *     the pennant flies    if it is wanted and 3 stamps are held; lamps at 6; the lights with
 *                          every world's stamp
 * A paint that is wanted and not held is the stock paint. Picking a paint pins it; until then
 * every new stamp repaints the rover by itself.
 *
 * ONE OUTFIT, READ FROM TWO SIDES, like the passport it leans on: the interface (the Rover
 * panel in the passport dialog, src/ui/outfit.ts) and the game (the system below). The
 * `outfit` object needs no game: it reads its store on first use and the passport by itself.
 *
 * THE SYSTEM (`createOutfit`) hands the rover what is worn (`RoverApi.wear`: colours and
 * vertices of meshes the rover already draws; no draw call is added) at boot and after every
 * change of the choice or the passport, and it puts the words on the stamp's own line through
 * the passport's rider, after the stamp's own count: "Rover: new paint Mars. Change it in the
 * passport" (the last sentence once ever). The rider says nothing with one stamp held,
 * and nothing when the black hole's stamp completes the passport with the finale unplayed.
 * What is still unsaid after 4 s of open game (started, no cinematic, no curtain) goes out as
 * a notice. A visitor who comes back with stamps from before there were outfits (two or more
 * held and nothing kept under the key) hears once, 10 s after the start: "Your stamps earned
 * the rover 4 paints and the pennant. Choose in the passport" (not if a stamp's line has said
 * so first in those seconds).
 *
 * RULES IT KEEPS. No cut and no dialog: the paint turns over 0.6 s while driving; it is cut
 * where the picture stands still anyway (the game paused, so also in photo mode: on 'pause' a
 * paint in mid-turn is snapped) and where stamps are lost (a reset). Nothing per frame: the
 * system's `update` counts two clocks and allocates nothing. Every word is the site's own,
 * none about the owner. `?outfit=all|stock` forces what is worn for one visit and keeps
 * nothing: `stock` is the rover as it left the outpost whatever is earned; `all` wears every
 * fitting, counts every paint as held, and with "newest" wears the paint of the world the
 * rover is on, so that each can be seen where it is earned. A rover that cannot be dressed
 * (no `RoverApi.wear`) is left alone and nothing is said.
 *
 * DEBUG (`window.__zemanister.systems.outfit.debug`):
 *   state()          the choice, what is worn, what is held, the newest paint, what is forced,
 *                    what waits to be said and the two clocks
 *   choose(partial)  set the choice as the panel does ({ paint, pennant, lamps, lights }); an
 *                    unearned paint may be chosen here, and wears stock. Returns what is worn.
 *   wear(partial)    dress the rover in this whatever is earned, cut ({ paint, pennant, lamps,
 *                    lights }; a pennant then flies a band for every world); null goes back to
 *                    what is worn
 *   reset()          forget the choice and the override
 *   rover            the live `RoverOutfitState`; null if the rover cannot be dressed
 *   colors()         the hull's three paints, '#rrggbb', read back from the mesh `rover-hull`
 *   ranges()         { lamps: [drawn, total], tip: [drawn, total] }: vertices of the two
 *                    lengthened geometries (stock draws total - 108 of the lamps' and, of the
 *                    tip's, total less 36 a world: a span of the pennant and a light)
 *   measure()        { hull, pennant, bar, lights }: boxes in CSS pixels of the page, as the
 *                    camera stood on the last frame; null for what is not worn or not in the
 *                    picture. `hull` is the stern plate: the one face of the hull's own paint
 *                    that a view from astern shows square (its middle is clear of the tail
 *                    lights and the nozzles).
 *   liveries()       the table, with what is held and what is worn
 *   say()            the line the panel's status reads: "Wearing Mars paint, pennant with 3
 *                    bands, bright lamps"
 */
import * as THREE from 'three';
import { HOME_WORLD, WORLDS, WORLD_IDS, isWorldId } from '../config';
import {
  LIVERIES,
  OUTFIT,
  PAINT,
  type Fitting,
  type Livery,
  type OutfitChoice,
  type OutfitWorn,
  type PaintTags,
  type RoverOutfit,
  type RoverOutfitState,
} from '../contract/outfit';
import type { GameContext, System, WorldId } from '../types';
import type { OutfitRanges } from '../vehicle/outfit';
import { FINALE_WORLD, passport, setStampRider } from './passport';

const STORE_KEY = 'zemanister.outfit.v1';
/** Seconds of open game after which what a stamp earned is said by itself, if no stamp's line carried it. */
const PENDING_AFTER = 4;
/** Seconds of open game after the start at which a returning visitor hears what the stamps already held have earned. */
const WELCOME_AFTER = 10;
const FITTINGS: readonly Fitting[] = ['pennant', 'lamps', 'lights'];
/** A fitting as the stamp's line names it (and, for the lamps and the lights, the line that says what is worn). The lights are named without their number: there is one for every world, however many worlds there are. */
const FITTING_WORDS: Readonly<Record<Fitting, string>> = { pennant: 'the pennant', lamps: 'bright lamps', lights: 'a light for every world' };
const CUT = { cut: true } as const;

export interface Outfit {
  /** What the visitor wants. The same object until it changes. */
  readonly choice: Readonly<OutfitChoice>;
  /** What the rover wears: the choice held against the passport. Worked out on every read: a new object. */
  readonly worn: OutfitWorn;
  /** A paint (by its world) or a fitting has been earned. */
  held(item: WorldId | Fitting): boolean;
  /** Stamps still to earn before a fitting is held; 0 once it is. */
  needs(fitting: Fitting): number;
  /** Pin a paint, or go back to wearing the newest. Kept, whether or not it is held. */
  setPaint(paint: 'newest' | WorldId): void;
  setFitting(fitting: Fitting, on: boolean): void;
  /** Called after every change of what is wanted or of what is held (a stamp, a reset). Returns its removal. */
  onChange(listener: () => void): () => void;
}

interface Kept {
  choice: OutfitChoice;
  /** Something stood under the key: the visitor has been here since there were outfits. */
  stored: boolean;
}

const fresh = (): OutfitChoice => ({ paint: 'newest', pennant: true, lamps: true, lights: true, told: false });

function read(): Kept {
  const choice = fresh();
  let stored = false;
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw !== null) {
      stored = true;
      const value = JSON.parse(raw) as Partial<Record<keyof OutfitChoice, unknown>> | null;
      if (value && typeof value === 'object') {
        // A paint this version does not know (a save from a later one) is not kept blind: newest.
        const paint = value.paint;
        if (paint === 'newest' || isWorldId(paint)) choice.paint = paint;
        for (const fitting of FITTINGS) {
          const on = value[fitting];
          if (typeof on === 'boolean') choice[fitting] = on;
        }
        choice.told = value.told === true;
      }
    }
  } catch {
    // Private mode or a damaged entry: the choice of a first visit.
  }
  return { choice, stored };
}

function write(choice: OutfitChoice): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(choice));
  } catch {
    // Nothing to do: the choice simply lasts for this visit.
  }
}

/** Read on first use, so that importing this module touches nothing. */
let kept: Kept | null = null;
const mine = (): Kept => (kept ??= read());
const listeners = new Set<() => void>();
/** The passport is listened to from the first listener here on: what is worn changes with it. */
let linked = false;
/** The game, once it runs: which world the rover is on, for a visit forced to wear everything. */
let host: GameContext | null = null;
/** `?outfit=all|stock`, for the length of the visit (set by `createOutfit`). */
let forced: 'all' | 'stock' | null = null;

function emit(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (err) {
      console.error('[zemanister] an outfit listener threw', err);
    }
  }
}

function change(next: OutfitChoice): void {
  const k = mine();
  k.choice = next;
  k.stored = true;
  write(next);
  emit();
}

/** The hint "Change it in the passport" has gone out: kept, so that it is said once ever. Nothing shown changes, so nobody is told. */
function markTold(): void {
  const k = mine();
  if (!k.choice.told) k.choice = { ...k.choice, told: true };
  k.stored = true;
  write(k.choice);
}

/** Stamps that count: all of them where the visit is forced to wear everything. */
const stamps = (): number => (forced === 'all' ? WORLD_IDS.length : passport.count);
const paintHeld = (world: WorldId): boolean => forced === 'all' || world === HOME_WORLD || passport.has(world);

function fittingHeld(fitting: Fitting): boolean {
  if (fitting === 'lights') return forced === 'all' || passport.complete;
  return stamps() >= (fitting === 'pennant' ? OUTFIT.pennantAt : OUTFIT.lampsAt);
}

/**
 * The paint "Newest" stands for now: the home world's (the stock paint) until a second stamp
 * is held, then the paint of the stamp earned last. (A visit forced to wear everything: the
 * paint of the world the rover is on.)
 */
export function newestPaint(): WorldId {
  if (forced === 'all') return host ? host.worlds.current.id : HOME_WORLD;
  // The first stamp of a passport never repaints.
  if (passport.count < 2) return HOME_WORLD;
  let best: WorldId = HOME_WORLD;
  let latest = -Infinity;
  // Two stamps of one instant (the debug API's grant of all): the later in the worlds' own order.
  for (const id of WORLD_IDS) {
    const at = passport.earned(id);
    if (at !== null && at >= latest) {
      latest = at;
      best = id;
    }
  }
  return best;
}

function wornNow(): OutfitWorn {
  if (forced === 'stock') return { paint: HOME_WORLD, pennant: false, lamps: false, lights: false };
  const choice = mine().choice;
  return {
    paint: choice.paint === 'newest' ? newestPaint() : paintHeld(choice.paint) ? choice.paint : HOME_WORLD,
    pennant: choice.pennant && fittingHeld('pennant'),
    lamps: choice.lamps && fittingHeld('lamps'),
    lights: choice.lights && fittingHeld('lights'),
  };
}

export const outfit: Outfit = {
  get choice() {
    return mine().choice;
  },
  get worn() {
    return wornNow();
  },
  held: (item) => (item === 'pennant' || item === 'lamps' || item === 'lights' ? fittingHeld(item) : paintHeld(item)),
  needs(fitting) {
    const at = fitting === 'pennant' ? OUTFIT.pennantAt : fitting === 'lamps' ? OUTFIT.lampsAt : WORLD_IDS.length;
    return Math.max(0, at - stamps());
  },
  setPaint(paint) {
    if (paint !== 'newest' && !isWorldId(paint)) return;
    const choice = mine().choice;
    if (choice.paint !== paint) change({ ...choice, paint });
  },
  setFitting(fitting, on) {
    if (!FITTINGS.includes(fitting)) return;
    const choice = mine().choice;
    if (choice[fitting] !== (on === true)) change({ ...choice, [fitting]: on === true });
  },
  onChange(listener) {
    if (!linked) {
      linked = true;
      passport.onChange(emit);
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** The stamped worlds in the order their stamps were earned (two of one instant in the worlds' own order); `full`: then every other world. */
function earnedOrder(full: boolean): WorldId[] {
  const list = [...passport.stamps].sort((a, b) => (passport.earned(a) ?? 0) - (passport.earned(b) ?? 0));
  if (full) for (const id of WORLD_IDS) if (!list.includes(id)) list.push(id);
  return list;
}

/**
 * What the rover is handed for `worn` (what is worn now, by default): the paint's three
 * colours, the pennant's bands hoist first (each stamped world's colour in the order earned;
 * `full`: every world), the lamps, and the lights, one per world in the worlds' own order.
 */
export function outfitFor(worn: Readonly<OutfitWorn> = wornNow(), full = forced === 'all'): RoverOutfit {
  const bands = worn.pennant ? earnedOrder(full).map((id) => WORLDS[id].words.accent) : [];
  return {
    livery: LIVERIES[worn.paint],
    pennant: bands.length > 0 ? bands : null,
    lamps: worn.lamps,
    lights: worn.lights ? WORLD_IDS.map((id) => WORLDS[id].words.accent) : null,
  };
}

/** What is worn, in a line: "Wearing Mars paint, pennant with 3 bands, bright lamps". */
export function outfitLine(worn: Readonly<OutfitWorn> = wornNow(), dressed: Readonly<RoverOutfit> = outfitFor(worn)): string {
  const parts = [worn.paint === HOME_WORLD ? 'Wearing stock paint' : `Wearing ${WORLDS[worn.paint].words.short} paint`];
  if (dressed.pennant) parts.push(`pennant with ${dressed.pennant.length} bands`);
  if (worn.lamps) parts.push(FITTING_WORDS.lamps);
  if (worn.lights) parts.push(FITTING_WORDS.lights);
  return parts.join(', ');
}

/** "a", "a and b", "a, b and c". */
function listed(parts: readonly string[]): string {
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** A box in the picture, CSS pixels of the page. */
export interface OutfitBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OutfitDebug {
  state(): {
    choice: OutfitChoice;
    worn: OutfitWorn;
    held: { paints: WorldId[]; pennant: boolean; lamps: boolean; lights: boolean };
    newest: WorldId;
    stamps: number;
    forced: 'all' | 'stock' | null;
    override: Partial<OutfitWorn> | null;
    /** The rover can be dressed. */
    fits: boolean;
    /** Earned and not said yet, and the seconds of open game it has waited. */
    pending: { paints: WorldId[]; fittings: Fitting[]; waited: number };
    /** Seconds to the returning visitor's line; -1: none is due. */
    welcome: number;
    /** A choice is kept in the browser. */
    stored: boolean;
  };
  choose(partial: Partial<Pick<OutfitChoice, 'paint' | 'pennant' | 'lamps' | 'lights'>>): OutfitWorn;
  wear(partial: Partial<OutfitWorn> | null): OutfitWorn;
  reset(): void;
  readonly rover: Readonly<RoverOutfitState> | null;
  colors(): Livery | null;
  ranges(): { lamps: [drawn: number, total: number]; tip: [drawn: number, total: number] } | null;
  measure(): { hull: OutfitBox | null; pennant: OutfitBox | null; bar: OutfitBox | null; lights: OutfitBox | null };
  liveries(): Record<string, Livery & { held: boolean; worn: boolean }>;
  say(): string;
}

const _point = new THREE.Vector3();
const _color = new THREE.Color();

/** The system: dresses the rover in what is worn, and says what a stamp earned. Installed after the rover. */
export function createOutfit(ctx: GameContext): System & { debug: OutfitDebug } {
  host = ctx;
  const param = ctx.params.get('outfit');
  forced = param === 'all' || param === 'stock' ? param : null;

  const rover = ctx.rover;
  const fits = typeof rover?.wear === 'function' && typeof rover.outfit === 'object' && rover.outfit !== null;
  if (!fits) console.warn('[zemanister] outfit: this rover cannot be dressed (RoverApi.wear is not there): it stays stock, and nothing is said');
  /** Only an ordinary visit is spoken to: a forced outfit is nobody's reward. */
  const speaks = fits && forced === null;

  /** DEBUG: what the rover is dressed in whatever is earned (`debug.wear`). */
  let override: Partial<OutfitWorn> | null = null;
  /** What the rover was last handed: what a paused game snaps to. */
  let dressed: RoverOutfit | null = null;
  let faulted = false;

  /** The stamps this system has seen, and what they earned that has not been said. */
  const seen = new Set<WorldId>(passport.stamps);
  const pending: { paints: WorldId[]; fittings: Fitting[] } = { paints: [], fittings: [] };
  /** Seconds of open game the pending words have waited. */
  let waited = 0;
  /** Seconds to the returning visitor's line; -1: none is due. Stamps from before there were outfits: two or more held, nothing kept. */
  let welcome = speaks && !mine().stored && passport.count >= 2 ? WELCOME_AFTER : -1;

  const worn = (): OutfitWorn => (override ? { ...wornNow(), ...override } : wornNow());

  function apply(cut: boolean): void {
    if (!fits) return;
    try {
      const now = worn();
      dressed = outfitFor(now, override !== null || forced === 'all');
      rover.wear(dressed, cut ? CUT : undefined);
    } catch (err) {
      if (!faulted) console.error('[zemanister] outfit: the rover could not be dressed', err);
      faulted = true;
    }
  }

  /** Hold the passport against what was seen of it: what is new waits to be said. True if stamps were lost (a reset). */
  function track(): boolean {
    if (passport.count < seen.size) {
      seen.clear();
      for (const id of passport.stamps) seen.add(id);
      pending.paints.length = 0;
      pending.fittings.length = 0;
      waited = 0;
      return true;
    }
    const before = seen.size;
    for (const id of passport.stamps) {
      if (seen.has(id)) continue;
      seen.add(id);
      // The first stamp of a passport is never spoken for, and the home world's earns no paint.
      if (speaks && seen.size >= 2 && id !== HOME_WORLD) pending.paints.push(id);
    }
    if (speaks && seen.size > before) {
      if (before < OUTFIT.pennantAt && seen.size >= OUTFIT.pennantAt) pending.fittings.push('pennant');
      if (before < OUTFIT.lampsAt && seen.size >= OUTFIT.lampsAt) pending.fittings.push('lamps');
      if (before < WORLD_IDS.length && passport.complete) pending.fittings.push('lights');
    }
    return false;
  }

  /** What waits to be said, as one sentence or two; nothing waits after it. Empty: nothing did. */
  function speak(): string {
    if (pending.paints.length === 0 && pending.fittings.length === 0) return '';
    const parts: string[] = [];
    if (pending.paints.length === 1) parts.push(`new paint ${WORLDS[pending.paints[0]].words.short}`);
    else if (pending.paints.length > 1) parts.push(`${pending.paints.length} new paints`);
    for (const fitting of pending.fittings) parts.push(FITTING_WORDS[fitting]);
    pending.paints.length = 0;
    pending.fittings.length = 0;
    waited = 0;
    let text = `Rover: ${listed(parts)}`;
    if (!mine().choice.told) {
      text += '. Change it in the passport';
      markTold();
    }
    return text;
  }

  /** The words a stamp's own line carries (core/passport.ts, `setStampRider`). */
  function rider(world: WorldId): string {
    if (passport.count < 2) return '';
    // The completing stamp's line is left as short as any: what it earned goes out by itself, as a notice, once
    // PENDING_AFTER seconds of open game have passed (`update`). Only a directed finale that has begun by then holds
    // it back until the show is over (a cinematic is not open game); the played finale takes nothing, so the notice
    // is not held for it.
    if (world === FINALE_WORLD && passport.complete && !passport.finalePlayed) return '';
    return speak();
  }

  const offs = [
    outfit.onChange(() => {
      const lost = track();
      apply(lost);
    }),
    // Paused, nothing turns: a paint caught in mid-turn would stand half done behind a dialog and in a photo.
    ctx.events.on('pause', ({ paused }) => {
      if (paused && fits && dressed && rover.outfit.blend < 1) rover.wear(dressed, CUT);
    }),
    // Forced to wear everything, "newest" is the paint of the world the rover is on.
    ctx.events.on('world:change', () => {
      if (forced === 'all') apply(false);
    }),
  ];
  if (speaks) setStampRider(rider);
  apply(true);

  /* ---- what the debug object reads back from the rover's meshes ---- */

  let hullMesh: THREE.Mesh | null = null;
  let lampsMesh: THREE.Mesh | null = null;
  let tipMesh: THREE.Mesh | null = null;
  /** The hull's stern plate: the vertices in the hull's own paint that lie furthest astern. */
  let plate: number[] | null = null;

  const rangesOf = (mesh: THREE.Mesh | null): OutfitRanges | null => (mesh?.geometry.userData.outfit as OutfitRanges | undefined) ?? null;

  function findMeshes(): void {
    if (hullMesh && lampsMesh && tipMesh) return;
    rover.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const mesh = object as THREE.Mesh;
      if (mesh.name === 'rover-hull') hullMesh = mesh;
      const marks = rangesOf(mesh);
      if (marks?.parts?.bar) lampsMesh = mesh;
      if (marks?.parts?.pennant) tipMesh = mesh;
    });
  }

  function plateOf(mesh: THREE.Mesh): number[] {
    if (plate) return plate;
    const tags = mesh.geometry.userData.paint as PaintTags | undefined;
    const position = mesh.geometry.getAttribute('position');
    const out: number[] = [];
    if (tags) {
      let stern = -Infinity;
      for (let i = 0; i < tags.roles.length; i++) if (tags.roles[i] === PAINT.hull) stern = Math.max(stern, position.getZ(i));
      for (let i = 0; i < tags.roles.length; i++) if (tags.roles[i] === PAINT.hull && position.getZ(i) > stern - 0.001) out.push(i);
    }
    plate = out;
    return out;
  }

  /** The box, in the picture, of some vertices of a mesh: `count` from `first`, or the ones listed. Null if any is out of the picture. */
  function boxOf(mesh: THREE.Mesh | null, first: number, count: number, only?: readonly number[]): OutfitBox | null {
    const total = only ? only.length : count;
    if (!mesh || total === 0) return null;
    const frame = ctx.canvas.getBoundingClientRect();
    const position = mesh.geometry.getAttribute('position');
    mesh.updateWorldMatrix(true, false);
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (let n = 0; n < total; n++) {
      _point.fromBufferAttribute(position, only ? only[n] : first + n).applyMatrix4(mesh.matrixWorld).project(ctx.camera);
      // Behind the lens, or past the far plane.
      if (!(_point.z > -1 && _point.z < 1)) return null;
      const x = frame.left + (_point.x * 0.5 + 0.5) * frame.width;
      const y = frame.top + (0.5 - _point.y * 0.5) * frame.height;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  const drawn = (mesh: THREE.Mesh): [number, number] => {
    const total = mesh.geometry.getAttribute('position').count;
    return [Math.min(mesh.geometry.drawRange.count, total), total];
  };

  const debug: OutfitDebug = {
    state: () => ({
      choice: { ...mine().choice },
      worn: worn(),
      held: {
        paints: WORLD_IDS.filter((id) => paintHeld(id)),
        pennant: fittingHeld('pennant'),
        lamps: fittingHeld('lamps'),
        lights: fittingHeld('lights'),
      },
      newest: newestPaint(),
      stamps: passport.count,
      forced,
      override: override ? { ...override } : null,
      fits,
      pending: { paints: [...pending.paints], fittings: [...pending.fittings], waited },
      welcome,
      stored: mine().stored,
    }),
    choose(partial) {
      if (partial.paint !== undefined) outfit.setPaint(partial.paint);
      for (const fitting of FITTINGS) {
        const on = partial[fitting];
        if (on !== undefined) outfit.setFitting(fitting, on);
      }
      return worn();
    },
    wear(partial) {
      override = partial ? { ...partial } : null;
      apply(true);
      return worn();
    },
    reset() {
      override = null;
      kept = { choice: fresh(), stored: false };
      try {
        window.localStorage.removeItem(STORE_KEY);
      } catch {
        // Nothing was kept there.
      }
      emit();
    },
    get rover() {
      return fits ? rover.outfit : null;
    },
    colors() {
      findMeshes();
      const mesh = hullMesh;
      const tags = mesh?.geometry.userData.paint as PaintTags | undefined;
      if (!mesh || !tags) return null;
      const color = mesh.geometry.getAttribute('color');
      // A vertex of each paint that was baked at a gain of 1: the paint itself.
      const read = (role: number): string | null => {
        for (let i = 0; i < tags.roles.length; i++) {
          if (tags.roles[i] === role && tags.gains[i] === 1) return `#${_color.setRGB(color.getX(i), color.getY(i), color.getZ(i)).getHexString()}`;
        }
        return null;
      };
      const hull = read(PAINT.hull);
      const shade = read(PAINT.shade);
      const accent = read(PAINT.accent);
      return hull && shade && accent ? { hull, shade, accent } : null;
    },
    ranges() {
      findMeshes();
      return lampsMesh && tipMesh ? { lamps: drawn(lampsMesh), tip: drawn(tipMesh) } : null;
    },
    measure() {
      findMeshes();
      const state = fits ? rover.outfit : null;
      const lampMarks = rangesOf(lampsMesh);
      const tipMarks = rangesOf(tipMesh);
      const part = (mesh: THREE.Mesh | null, marks: OutfitRanges | null, name: string, on: boolean): OutfitBox | null => {
        const range = marks?.parts?.[name];
        return on && range ? boxOf(mesh, range[0], range[1]) : null;
      };
      return {
        hull: hullMesh ? boxOf(hullMesh, 0, 0, plateOf(hullMesh)) : null,
        pennant: part(tipMesh, tipMarks, 'pennant', state !== null && state.bands > 0),
        bar: part(lampsMesh, lampMarks, 'bar', state !== null && state.lamps),
        lights: part(tipMesh, tipMarks, 'lights', state !== null && state.lights > 0),
      };
    },
    liveries() {
      const wearing = worn().paint;
      return Object.fromEntries(WORLD_IDS.map((id) => [id, { ...LIVERIES[id], held: paintHeld(id), worn: wearing === id }]));
    },
    say: () => {
      const now = worn();
      return outfitLine(now, outfitFor(now, override !== null || forced === 'all'));
    },
  };

  return {
    debug,
    update(dt) {
      if (!speaks || (welcome < 0 && pending.paints.length === 0 && pending.fittings.length === 0)) return;
      const state = ctx.state;
      const open = state.started && !state.cinematic && !state.transit && !ctx.worlds.travelling;
      if (pending.paints.length > 0 || pending.fittings.length > 0) {
        // A stamp's own line carries these at once (the rider); what it did not carry waits for open game.
        waited = open ? waited + dt : 0;
        if (waited >= PENDING_AFTER) {
          const text = speak();
          if (text) ctx.events.emit('ui:notice', { text });
        }
      }
      if (welcome >= 0 && open) {
        welcome -= dt;
        if (welcome < 0) {
          const earned: string[] = [];
          const paints = WORLD_IDS.filter((id) => id !== HOME_WORLD && passport.has(id)).length;
          if (paints > 0) earned.push(paints === 1 ? '1 paint' : `${paints} paints`);
          for (const fitting of FITTINGS) if (fittingHeld(fitting)) earned.push(FITTING_WORDS[fitting]);
          // Not if a stamp's line has sent them to the passport meanwhile (in this visit: this line is armed only with nothing kept).
          if (earned.length > 0 && !mine().choice.told) ctx.events.emit('ui:notice', { text: `Your stamps earned the rover ${listed(earned)}. Choose in the passport` });
          markTold();
        }
      }
    },
    dispose() {
      for (const off of offs) off();
      if (speaks) setStampRider(null);
      if (host === ctx) {
        host = null;
        forced = null;
      }
    },
  };
}

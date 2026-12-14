/**
 * LEAVE YOUR MARK: the visitor plants something, and it grows between visits.
 *
 * Stop the rover on open ground on any world and, a moment later, a ring of white light shows
 * on the ground just ahead of the nose and the ordinary interact prompt offers "Plant an ember
 * tree here": whatever THAT ground grows on THAT world, by the world's own rules of where each
 * of its species grows (`PlantLayers.rootAt`). Press interact: a sprout comes up, and it is
 * one more plant of its kind in the species' own instanced mesh (`standBy`), kept in the
 * browser (src/core/marks.ts) and grown by the visitor's clock (the law in
 * src/contract/mark.ts) whether the page is open or not. Drive up to it for its card; press
 * twice there to dig it up, once more to put it back.
 *
 * WHY IT IS BUILT THIS WAY
 *  - STOPPING is the gesture: every visitor does it on every device, with nothing to learn.
 *    The offer is a riding interactable, the code's own idiom, so keyboard, touch, pad, mouse
 *    and screen reader are served by what exists: no binding, no HUD element, no dialog.
 *  - THE RIDER IS ONE ITEM, never added and never removed: 'mark:offer' joins the interactions
 *    once and is PARKED (x = z = 1e7: in nobody's reach, on no map sheet) while nothing is
 *    offered. The list therefore does not change at a stop or a pull-away, and the HUD does not
 *    draw the minimap's static layer again for it. For an offer it stands at the SPOT, not at
 *    the rover, so the rover's head turns to the ring by the rover's own rule.
 *  - THE GROUND DECIDES what grows: the worlds' builders wrote, species by species, where a
 *    trunk is safe. Asking those rules makes a planted tree as safe as a wild one.
 *  - ALL OF A WORLD'S PLANTED THINGS STAND while the rover is on that world (a handful, one
 *    stood a frame on arrival): the map ticks every one however far off, and nothing has to be
 *    stood in a hurry after a carry. Out of view they cost no draw call.
 *  - IT TAKES NO FOR AN ANSWER: three offers in a row driven away from and it waits for a 4 s
 *    stop, six and it waits for 20 s, for the visit. It is never shut off.
 *
 * RULES IT KEEPS
 *  - No cut-scene: it calls none of `setScripted`, `setRest`, `setHeld`, no 'cine:*'; the HUD
 *    is up and the camera and the controls are the visitor's throughout.
 *  - RULE FREE: nothing is offered and nothing is said while `ctx.flight?.busy` (aboard a
 *    ship, on its lift or ramp, choosing, in a trip, flying itself), nor in a place, a run, the
 *    air, the water, a dialog, a photo.
 *  - What was just planted is TENDER for its first day (it never snaps: driving on cannot
 *    destroy it); a snapped one is stood again once the rover is 30 m on; a tree's collider is
 *    never grown into the hull (a size that has or brings one is not laid within 8 m of the
 *    rover, and a dug-up tree is not put back while the hull stands in its trunk).
 *  - What the card says is what stands: a plant is not sized again while its own card is up.
 *  - Nothing is ever deleted for the visitor but by digging: a spot that was built over is
 *    moved to clear ground within 12 m, or the plant sleeps in the store.
 *  - One way back at a time: nothing else is dug while a dug plant can still be put back (what
 *    was dug is held nowhere else), and a press on another plant's card from the dug spot is
 *    the press that puts it back.
 *  - Every distance from the rover to a planted thing is taken to its nearest image on a ring
 *    (`ringNear`, src/contract/ring.ts).
 *  - On a TIGHT world (MARK.tight) with the rover in a place the rings are not drawn and what
 *    was planted opens no shadow caster (`shareMeshes`); the rings are never drawn while
 *    `ctx.flight?.busy`.
 *  - Reduced motion: the sprout is simply there (no half-second rise) and the ring neither
 *    breathes nor sinks. The ten-minute spurt stays: it is growth in centimetre steps.
 *  - Sound is `audio.tone` alone (in tune with the world, refused while paused or muted). No
 *    readout is fed, so no `say` is owed: the prompt and the card's title are what a screen
 *    reader hears, and a notice is a `role="status"` line, never two for one event.
 *  - No allocation per frame: while the rover moves one speed is compared; `Date.now()` is
 *    read at the half-second looks only.
 *  - No word here is about the owner: plant names are the worlds' species in the singular.
 *  - Inert with `?mark=0` and where the rover, the terrain or the audio was not built: the
 *    rider is not added, nothing is stood, the store is not touched.
 *
 * Every number is in src/contract/mark.ts. Reckoned, not driven.
 *
 * DEBUG: `window.__zemanister.systems.mark.debug` (`MarkDebug` below): the state as of the last
 * frame, every planted thing, what a spot would grow, a search for open ground, and `plant`,
 * `dig`, `age`, `clock`, `welcome`, `audit`, `clear`. scripts/mark.mjs drives it.
 */
import * as THREE from 'three';
import { WORLDS, WORLD_IDS, isWorldId } from '../config';
import { MARK, MARK_NAMES, markDays, markFirst, markHeight, markName, markShare, markStage, withArticle, type Mark } from '../contract/mark';
import { ringNear } from '../contract/ring';
import { ageWords, agoWords, heightWords, marks, stageWords, type MarkSeed } from '../core/marks';
import type { CardData, GameContext, Interactable, System, WorldId } from '../types';
import type { PlantByHand, PlantLayers } from './life/plants/layers';
import { onPlants, plantsOf } from './life/plants/roster';
import type { PlantSpecies } from './life/plants/species';
import { createCollars } from './mark/collars';

export interface MarkDebug {
  /**
   * As of the last frame. `why`: the first condition of the offer that fails ('moving',
   * 'resting', 'zone', 'run', 'busy', 'no-soil', 'full', 'near-another', 'undo', …) or null
   * while it stands. `rest`: seconds at rest; `due`: the rest an offer takes now (1.4, 4 or
   * 20). `ignored`: offers in a row driven away from. `undo`: what was just dug up and can
   * still be put back. `collars`: bands drawn now; `collarRoot`: the world whose root the mesh
   * hangs under. `tight`: a TIGHT world with the rover in a place. `rider`: 'parked', 'offer'
   * or 'undo'. `clock`: days this system's clock is shifted by.
   */
  readonly state: {
    enabled: boolean;
    world: WorldId;
    offer: { species: string; x: number; z: number; card: boolean } | null;
    why: string | null;
    rest: number;
    due: number;
    ignored: number;
    undo: { species: string; x: number; z: number; left: number } | null;
    rider: 'parked' | 'offer' | 'undo';
    standing: number;
    collars: number;
    collarRoot: WorldId | null;
    tight: boolean;
    storage: 'ok' | 'full' | 'blocked';
    told: number;
    clock: number;
  };
  /** Every planted thing (default: on the rover's world): what is saved and what stands. `height`: by the law, now; `laid`: the height it stands at (0 where it does not stand). */
  list(world?: WorldId | 'all'): {
    id: string;
    world: WorldId;
    species: string;
    x: number;
    z: number;
    days: number;
    share: number;
    height: number;
    laid: number;
    stage: number;
    standing: boolean;
    asleep: boolean;
    firm: boolean;
    tender: boolean;
    broken: boolean;
  }[];
  /** What would take root at (x, z) on the rover's world: a species id or null. */
  soil(x: number, z: number): string | null;
  /** The nearest spot within `radius` (default 60) of (x, z) where the offer would stand, searched on a 4 m spiral: for scripts that need open ground. `species`: only a spot that grows that. */
  find(x: number, z: number, radius?: number, species?: string): { x: number; z: number; species: string } | null;
  /** Plant as the offer would, at (x, z) or at the spot ahead: the new id, or the reason it was refused. Asks every rule but "at rest" (and, given a spot, none of where the rover stands). */
  plant(at?: { x: number; z: number }): string;
  /** Dig one up, or all on a world, or 'all': how many went. No second press and nothing to put back. */
  dig(id: string): number;
  /** As if planted `days` earlier (one id or 'all'): saved, and what stands is sized again at once where the rules allow. The id stands. */
  age(id: string, days: number): void;
  /** Shift this system's clock by `days` (null: the real one) and size everything again. Storage is not touched. */
  clock(days: number | null): void;
  /** Say the returning visitor's line now, as if the last visit began `daysAway` ago (default: when it did): the text, or null if there is nothing to say. */
  welcome(daysAway?: number): string | null;
  /** Species of the worlds built so far that have a `where` and no singular; saved things that sleep, and why. */
  audit(): string[];
  /** Empty the store (and take down what stands): how many went. */
  clear(): number;
}

export interface MarkSystem extends System {
  readonly debug: MarkDebug;
}

/** One planted thing as it stands on the world on show. */
interface Standing {
  mark: Mark;
  plant: PlantByHand;
  item: Interactable;
  card: CardData;
  /** Its kind in the singular. */
  name: string;
  /** Scene coordinates of its spot. */
  x: number;
  z: number;
  /** The height of its kind's shape at size 1, metres; the size (the shape's scale) its kind is full grown at; the size it stands at or is rising to. */
  tall: number;
  fullSize: number;
  size: number;
  /** Its band among the rings of light. */
  slot: number;
  /** Snapped as last looked at: a fresh snap is said once. */
  broken: boolean;
  /** Sizes of a rise still to come (0: none), and seconds to the next. */
  rising: number;
  riseIn: number;
  /** Seconds left in which a second press digs it up. */
  confirm: number;
}

/** A line owed to the visitor: said once `after` seconds of free time have gone by since the line before it. */
interface Line {
  after: number;
  text(): string | null;
}

/** Height of the rover's centre above what its wheels stand on (vehicle/tuning.ts: `rideHeight`). */
const RIDE = 0.86;
/** Where the rider waits while nothing is offered: in nobody's reach and on no map sheet. */
const PARKED = 1e7;
/** The band of the white ring: the one after the planted things' own. */
const SEED = MARK.perWorld;
/** Seconds between two sizes of a rise. */
const RISE_EVERY = MARK.rise.seconds / (MARK.rise.steps - 1);
/** Steps of the spiral `debug.find` searches on, metres. */
const FIND_STEP = 4;
const DAY_MS = 86_400_000;
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
/** MARK.days as the first card says it. */
const GROWN_IN = MARK.days % 7 === 0 && MARK.days <= 28 ? ['one week', 'two weeks', 'three weeks', 'four weeks'][MARK.days / 7 - 1] : `${MARK.days} days`;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`;
/** The size (the shape's scale) a species is full grown at when planted, and the height that is. */
const fullSizeOf = (species: PlantSpecies): number => Math.max(species.size[0], species.size[1]) * MARK.over;
/** How far a species keeps from fenced ground, as its layers reckon it (plants/layers.ts, `margin`). */
const marginOf = (species: PlantSpecies): number => species.where?.margin ?? species.shape.spread * Math.max(species.size[0], species.size[1]) * 0.6 + 1;
/** Which of its species' tints a planted thing takes, 0 … 1: from its spot, so that it is the same on every visit. */
const tintOf = (east: number, south: number): number => (((Math.round(east * 100) * 73856093) ^ (Math.round(south * 100) * 19349663)) >>> 0) / 4294967296;

/** What the debug object answers where the feature is off. */
function inert(ctx: GameContext): MarkSystem {
  return {
    debug: {
      get state() {
        return {
          enabled: false,
          world: ctx.worlds.current.id,
          offer: null,
          why: 'off',
          rest: 0,
          due: MARK.rest,
          ignored: 0,
          undo: null,
          rider: 'parked' as const,
          standing: 0,
          collars: 0,
          collarRoot: null,
          tight: false,
          storage: 'ok' as const,
          told: 0,
          clock: 0,
        };
      },
      list: () => [],
      soil: () => null,
      find: () => null,
      plant: () => 'off',
      dig: () => 0,
      age: () => undefined,
      clock: () => undefined,
      welcome: () => null,
      audit: () => [],
      clear: () => 0,
    },
  };
}

export function createMark(ctx: GameContext): MarkSystem {
  const rover = ctx.rover;
  const terrain = ctx.terrain;
  const audio = ctx.audio;
  if (ctx.params.get('mark') === '0' || !rover || !terrain || !audio) return inert(ctx);

  const collars = createCollars(ctx);
  const white = new THREE.Color(1, 1, 1).multiplyScalar(MARK.collar.gain);
  const accent = new THREE.Color();
  const normal = new THREE.Vector3();

  /** The world whose planted things stand: the one the rover is on. Its centre, its plants (null until its pack has made them). */
  let here: WorldId = ctx.worlds.current.id;
  let cx = WORLDS[here].center[0];
  let cz = WORLDS[here].center[1];
  let plants: PlantLayers | null = null;
  const standing: Standing[] = [];
  /** Saved things of this world still to stand: one a frame. */
  let pending: Mark[] = [];
  /** Why each sleeping thing sleeps, by id: for `debug.audit`. */
  const asleep = new Map<string, string>();
  /** The worlds whose species a dev build has looked over for a missing singular. */
  const audited = new Set<WorldId>();
  /** A change of the keeper that this system is making itself: its own listener stands by. */
  let mine = false;

  /** The offer: seconds at rest, where the rover stood when the offer was made, what is offered, how many were driven away from, why none stands. */
  let resting = 0;
  let stoodX = 0;
  let stoodZ = 0;
  let offer: { species: PlantSpecies; x: number; y: number; z: number; card: boolean } | null = null;
  let mode: 'parked' | 'offer' | 'undo' = 'parked';
  let ignored = 0;
  let why: string | null = 'not-started';
  /** Seconds until the spot is asked again, since the rover was last placed, and where the rover stood at the last planting. */
  let askIn = 0;
  let placedFor = 0;
  let sownX = Number.NaN;
  let sownZ = Number.NaN;
  /** What `survey` found to take root. */
  let rooted: PlantSpecies | null = null;
  /**
   * What was just dug up and can still be put back. `plant` is what stood there, taken away: it
   * is asked only what its kind is and from which size that kind is a trunk; `fullSize` is the
   * size its kind is full grown at. `trunk`: the radius of the trunk that stood (0: it had no
   * collider), and `fromX`, `fromZ`: where the rover stood as it dug, outside that trunk.
   * `seed` is the only copy of its record (the keeper let it go): nothing else is dug while
   * this waits (`press`).
   */
  let undo: { seed: MarkSeed; name: string; x: number; y: number; z: number; left: number; plant: PlantByHand; fullSize: number; trunk: number; fromX: number; fromZ: number } | null = null;

  let lookIn = 0;
  /** Milliseconds this system's clock is shifted by (`debug.clock`). */
  let shift = 0;
  let tight = false;
  let hidden = false;
  /** The store's refusal has been said in this visit. */
  let refusalSaid = false;
  /** The worlds whose "Yours on …" has been said in this visit. */
  const greeted = new Set<WorldId>();
  const lines: Line[] = [];
  let lineClock = 0;

  const now = (): number => Date.now() + shift;
  const notice = (text: string): void => ctx.events.emit('ui:notice', { text });
  /** Metres from the rover to (x, z), to its nearest image on a ring. */
  const away = (x: number, z: number): number => Math.hypot(x - rover.position.x, ringNear(z, rover.position.z) - rover.position.z);
  const due = (): number => (ignored >= MARK.quietAfter ? MARK.restQuiet : ignored >= MARK.ignoredAfter ? MARK.restIgnored : MARK.rest);
  const say = (after: number, text: () => string | null): void => {
    if (lines.length === 0) lineClock = 0;
    lines.push({ after, text });
  };

  /** Planting and putting back: two plucked notes rising over a soft pad. Digging up: the two falling. */
  const sing = (up: boolean): void => {
    if (up) {
      audio.tone(13, { voice: 'pluck' });
      audio.tone(18, { voice: 'pluck', delay: 0.12 });
      audio.tone(8, { voice: 'pad', volume: 0.25, duration: 1.6 });
    } else {
      audio.tone(18, { voice: 'pluck' });
      audio.tone(13, { voice: 'pluck', delay: 0.12 });
    }
  };

  /* ---------------------------------------------------------------- the rider */

  const seedCard: CardData = { kicker: 'Leave your mark', title: '', body: '', facts: [{ label: '', value: '' }] };
  const rider: Interactable = {
    id: 'mark:offer',
    position: new THREE.Vector3(PARKED, 0, PARKED),
    radius: MARK.ahead + MARK.slack,
    prompt: '',
    yields: true,
    onActivate: () => {
      if (mode === 'offer') plantOffer();
      else if (mode === 'undo') putBack();
    },
  };
  ctx.interactions.add(rider);

  /** Nothing is offered: the rider is parked and the white ring sinks. `refused`: the rover drove away from an offer. */
  const withdraw = (refused: boolean): void => {
    if (mode !== 'offer') return;
    mode = 'parked';
    offer = null;
    rider.position.set(PARKED, 0, PARKED);
    collars.drop(SEED);
    if (refused) ignored++;
  };

  const endUndo = (): void => {
    if (undo === null) return;
    undo = null;
    mode = 'parked';
    rider.position.set(PARKED, 0, PARKED);
    collars.drop(SEED);
  };

  /* ------------------------------------------------------ what a spot grows */

  /** Is the game in a state in which a seed may go in at all? The first reason it is not, or null. */
  const blocked = (): string | null => {
    const state = ctx.state;
    if (!state.started) return 'not-started';
    if (state.paused) return 'paused';
    if (state.cinematic) return 'cinematic';
    if (state.transit) return 'transit';
    if (state.photo) return 'photo';
    // RULE FREE: not aboard a ship, on its lift or ramp, choosing, in a trip, or flying itself.
    if (ctx.flight?.busy) return 'busy';
    if (ctx.worlds.travelling) return 'travelling';
    if (ctx.cameraRig?.scripted) return 'scripted';
    // A run, its countdown included (the rover is held on its mark then: the run is the reason).
    if (ctx.activities.current !== null) return 'run';
    if (rover.stowed) return 'stowed';
    if (rover.held) return 'held';
    if (rover.weightless) return 'weightless';
    if (rover.swimming) return 'swimming';
    if (undo !== null) return 'undo';
    if (plants === null) return 'no-plants';
    if (marks.left(here) <= 0) return 'full';
    return null;
  };

  /** Does the rover stand where an offer may be made? The first reason it does not, or null. */
  const misplaced = (): string | null => {
    if (ctx.state.zone !== null) return 'zone';
    if (!rover.grounded) return 'airborne';
    // Nothing else in focus, another rider included (this one's own does not count).
    const focused = ctx.interactions.focused;
    if (focused !== null && focused !== rider) return 'card';
    return null;
  };

  /**
   * Would a seed take root at (x, z)? Null, with `rooted` what it would become, or the reason
   * it would not. `level`: also ask that the ground there lies at the rover's wheels.
   */
  const survey = (x: number, z: number, level: boolean): string | null => {
    rooted = null;
    const world = plants;
    if (world === null) return 'no-plants';
    // Not within reach of another planted thing of this world, standing, still to stand or asleep. (Asked first:
    // it is the cheapest, and a planted trunk's own berth would otherwise answer for it as "no soil".)
    const planted = marks.on(here);
    for (let i = 0; i < planted.length; i++) {
      const pz = cz + planted[i].south;
      if (Math.hypot(cx + planted[i].east - x, ringNear(pz, z) - z) < MARK.apart) return 'near-another';
    }
    let species: PlantSpecies | null = null;
    try {
      species = world.rootAt(x, z);
    } catch {
      // A rule of a species or of the fence threw: nothing takes root there.
      species = null;
    }
    if (species === null) return 'no-soil';
    // Nor at the foot of anything there is to drive up to (a prompt that rides with the rover is nowhere).
    const items = ctx.interactions.all;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.yields === true) continue;
      if (Math.hypot(item.position.x - x, item.position.z - z) < item.radius + MARK.item) return 'near-item';
    }
    if (level && Math.abs(terrain.heightAt(x, z) - (rover.position.y - RIDE)) > MARK.level) return 'ledge';
    rooted = species;
    return null;
  };

  /* --------------------------------------------------------- what stands */

  /**
   * The ring of light of one planted thing: lit within MARK.collarFar of the rover. It lies on the
   * ground at the spot, not at the plant's root: a root with a foot is let into a slope (`stand`
   * in plants/layers.ts), and a band laid there would go under the ground with it.
   */
  const ring = (s: Standing): void => {
    if (away(s.x, s.z) >= MARK.collarFar) {
      collars.drop(s.slot);
      return;
    }
    const plant = s.plant;
    const radius = Math.min(MARK.collar.most, Math.max(MARK.collar.least, MARK.collar.base + MARK.collar.perMetre * plant.height));
    collars.place(s.slot, plant.x, terrain.heightAt(plant.x, plant.z), plant.z, terrain.normalAt(plant.x, plant.z, normal), radius, accent);
  };

  /** What the card of a planted thing says: written as it comes into focus, so that it says what stands. */
  const fillCard = (s: Standing): void => {
    const days = markDays(s.mark.planted, now());
    const words = WORLDS[s.mark.world].words;
    const card = s.card;
    card.kicker = `Planted ${words.where}`;
    card.title = `Your ${s.name}, ${ageWords(days)}`;
    // (In the half second it takes to come up it is said at the height it is coming up to.)
    const stands = s.rising > 0 ? s.tall * s.size : s.plant.height;
    card.body = s.plant.broken ? 'You drove through it. It comes up again when you have driven on.' : stageWords(markStage(days), s.mark.full * markFirst(s.mark.full), stands);
    const facts = [
      { label: 'Height', value: heightWords(stands) },
      { label: 'Planted', value: agoWords(days) },
    ];
    if (days < MARK.days) facts.push({ label: 'Full grown', value: `in ${plural(Math.ceil(MARK.days - days), 'day')}` });
    facts.push({ label: capital(words.where), value: `${marks.on(s.mark.world).length} of ${MARK.perWorld}` });
    card.facts = facts;
    card.accent = words.accent;
  };

  /** Take one down: its plant with its collider, its card, its ring. The record is the keeper's. */
  const takeDown = (s: Standing): void => {
    const at = standing.indexOf(s);
    if (at < 0) return;
    standing.splice(at, 1);
    s.plant.remove();
    ctx.interactions.remove(s.item.id);
    collars.drop(s.slot);
  };

  /** It is kept and does not stand: said in the passport as "resting", listed by `debug.audit` with the reason. */
  const sleep = (mark: Mark, reason: string): null => {
    asleep.set(mark.id, reason);
    mine = true;
    marks.amend(mark.id, { asleep: true });
    mine = false;
    return null;
  };

  /** A plant that stands joins what this system minds: its card, its ring. `rise`: it comes up over the half second. */
  const enlist = (mark: Mark, species: PlantSpecies, plant: PlantByHand, size: number, rise: boolean): Standing => {
    let slot = 0;
    while (standing.some((other) => other.slot === slot)) slot++;
    const card: CardData = { title: '' };
    const s: Standing = {
      mark,
      plant,
      card,
      name: markName(species.id),
      x: plant.x,
      z: plant.z,
      tall: species.shape.height,
      fullSize: fullSizeOf(species),
      size,
      slot,
      broken: false,
      rising: rise ? MARK.rise.steps - 1 : 0,
      riseIn: RISE_EVERY,
      confirm: 0,
      item: {
        id: `mark:${mark.id}`,
        position: new THREE.Vector3(plant.x, plant.y, plant.z),
        radius: MARK.reach + plant.trunk,
        prompt: 'Dig it up',
        card,
        onFocus: () => fillCard(s),
        // Leaving the card forgets the first press.
        onBlur: () => {
          s.confirm = 0;
        },
        onActivate: () => press(s),
      },
    };
    fillCard(s);
    standing.push(s);
    ctx.interactions.add(s.item);
    ring(s);
    return s;
  };

  /**
   * Stand one saved thing of this world, as the world is now: its kind must still be one of
   * the world's (else it becomes what its spot grows now, or sleeps), and its spot must not
   * have been built over (else it is moved to clear ground near, or sleeps). `rise`: it comes
   * up over the half second (a putting-back).
   */
  const standOne = (mark: Mark, rise: boolean): Standing | null => {
    const world = plants;
    if (world === null) return null;
    let x = cx + mark.east;
    let z = cz + mark.south;
    let species: PlantSpecies | null = world.species.find((candidate) => candidate.id === mark.species) ?? null;
    if (species === null) {
      try {
        species = world.rootAt(x, z);
      } catch {
        species = null;
      }
      if (species === null) return sleep(mark, 'its kind no longer grows on this world, and nothing takes root at its spot');
    }
    let clear = false;
    let moved = 0;
    try {
      clear = world.fence.clear(x, z, MARK.onFence);
      if (!clear) {
        const spot = world.fence.nearest(x, z, marginOf(species), MARK.moveWithin);
        if (spot !== null) {
          moved = Math.hypot(spot.x - x, spot.z - z);
          x = spot.x;
          z = spot.z;
          clear = true;
        }
      }
    } catch {
      clear = false;
    }
    if (!clear) return sleep(mark, `its spot was built over and no clear ground lies within ${MARK.moveWithin} m`);
    const fullSize = fullSizeOf(species);
    const full = species.shape.height * fullSize;
    // Saved as it stands now: another kind, another place, or another height for its kind. (It no longer sleeps.)
    asleep.delete(mark.id);
    mine = true;
    marks.amend(mark.id, { species: species.id, east: x - cx, south: z - cz, full, asleep: false });
    mine = false;
    const days = markDays(mark.planted, now());
    const size = fullSize * markShare(mark.full, days);
    const comes = rise && !ctx.reducedMotion;
    const plant = world.standBy(species.id, {
      x: cx + mark.east,
      z: cz + mark.south,
      size: comes ? size * MARK.rise.from : size,
      heading: mark.heading,
      tint: tintOf(mark.east, mark.south),
      tender: days < MARK.tender,
    });
    if (plant === null) return sleep(mark, 'there is no room among its kind');
    const s = enlist(mark, species, plant, size, comes);
    if (moved > 0) {
      const text = `A place was built where your ${s.name} stood: it was moved ${Math.max(1, Math.round(moved))} m.`;
      say(MARK.arrive, () => (marks.all.includes(mark) ? text : null));
    }
    return s;
  };

  /** Every saved thing of the rover's world is to stand: queued, one a frame. What stands already stays. */
  const wake = (): void => {
    pending = marks.on(here).filter((mark) => !standing.some((s) => s.mark === mark));
    // A dev build says once, as a world's plants are first met, which of its species has no singular.
    if (import.meta.env.DEV && plants !== null && !audited.has(here)) {
      audited.add(here);
      for (const species of plants.species) {
        if (species.where && !Object.prototype.hasOwnProperty.call(MARK_NAMES, species.id)) console.warn(`[zemanister] mark: "${species.id}" of ${here} has no singular in MARK_NAMES (contract/mark.ts): it is called a plant`);
      }
    }
  };

  /** Everything of the world on show is taken down (the records stay): the rover leaves it, or its plants are gone. */
  const rest = (): void => {
    withdraw(false);
    endUndo();
    for (let i = standing.length - 1; i >= 0; i--) takeDown(standing[i]);
    pending = [];
  };

  /** TIGHT: a world with next to no draw call to spare, and the rover in a place. The plants and the rings are told. */
  const retight = (): void => {
    const next = MARK.tight.includes(here) && ctx.state.zone !== null;
    if (next === tight) return;
    tight = next;
    plants?.shareMeshes(tight);
  };

  /** The rover is on `world` now: its centre, its plants, its accent; the rings hang under its root. */
  const settle = (world: WorldId): void => {
    here = world;
    cx = WORLDS[world].center[0];
    cz = WORLDS[world].center[1];
    plants = plantsOf(world);
    accent.set(WORLDS[world].words.accent).multiplyScalar(MARK.collar.gain);
    collars.under(world);
    tight = false;
    plants?.shareMeshes(false);
    retight();
    wake();
  };

  /* ------------------------------------------------------------- planting */

  /** A seed goes in at (x, z) as `species`: the plant, the record, the notes, the ONE notice. Its id, or why it did not. */
  const sow = (species: PlantSpecies, x: number, z: number): string => {
    const world = plants;
    if (world === null) return 'no-plants';
    // To the centimetre from the world's centre, as it is kept: it stands there on every visit.
    const east = Math.round((x - cx) * 100) / 100;
    const south = Math.round((z - cz) * 100) / 100;
    const fullSize = fullSizeOf(species);
    const full = species.shape.height * fullSize;
    const size = fullSize * markFirst(full);
    const comes = !ctx.reducedMotion;
    const plant = world.standBy(species.id, { x: cx + east, z: cz + south, size: comes ? size * MARK.rise.from : size, tint: tintOf(east, south), tender: true });
    if (plant === null) return 'no-room';
    const first = marks.total === 0;
    mine = true;
    const mark = marks.add({ world: here, species: species.id, east, south, planted: Math.floor(now() / 1000), heading: plant.heading, full });
    // The offer needs no explaining from here on.
    marks.tell(MARK.explain);
    mine = false;
    if (mark === null) {
      plant.remove();
      return 'full';
    }
    const s = enlist(mark, species, plant, size, comes);
    sing(true);
    const what = `Planted: ${withArticle(s.name)}.`;
    const left = marks.left(here);
    if (marks.storage !== 'ok' && !refusalSaid) {
      refusalSaid = true;
      notice(`${what} This browser is not keeping it: it will last for this visit only.`);
    } else if (first && marks.storage === 'ok') {
      // (Said only where it is true: a store that refuses was spoken of once, and a later planting into an empty garden says the seeds that are left.)
      notice(`${what} This browser keeps it: it shoots up now and grows while you are away.`);
    } else {
      notice(`${what} ${left === 0 ? 'No seeds' : plural(left, 'seed')} left for ${WORLDS[here].words.inSentence}.`);
    }
    ignored = 0;
    sownX = rover.position.x;
    sownZ = rover.position.z;
    return mark.id;
  };

  function plantOffer(): void {
    const o = offer;
    if (o === null) return;
    withdraw(false);
    sow(o.species, o.x, o.z);
  }

  /** The first press on a planted thing's card asks; a second within MARK.confirm seconds digs. Neither while something dug up can still be put back. */
  function press(s: Standing): void {
    // One way back at a time: `undo` holds the only copy of what was dug, so nothing else is dug while it waits. Where the
    // rover still stands on the dug spot, another planted thing's card may hold the focus over the rider (which yields):
    // this press is then the one "Press again here to put it back" asked for.
    if (undo !== null) {
      if (away(undo.x, undo.z) <= rider.radius) putBack();
      else notice(`Put the ${undo.name} back first, or drive on.`);
      return;
    }
    if (s.confirm > 0) {
      dig(s);
      return;
    }
    s.confirm = MARK.confirm;
    notice(`Press again to dig up the ${s.name}, ${ageWords(markDays(s.mark.planted, now()))}.`);
  }

  /** It is taken out, and for a minute one press on the spot puts it back as it was. */
  function dig(s: Standing): void {
    const plant = s.plant;
    const x = plant.x;
    const z = plant.z;
    // The ground at the spot, as an offer's ring and rider have it: the root itself is let into a slope.
    const y = terrain.heightAt(x, z);
    const reach = s.item.radius * MARK.undoReach;
    // The trunk the physics kept the hull out of until now, if it was one.
    const trunk = plant.firm ? plant.trunk : 0;
    mine = true;
    const seed = marks.remove(s.mark.id);
    mine = false;
    takeDown(s);
    sing(false);
    if (seed === null) return;
    withdraw(false);
    undo = { seed, name: s.name, x, y, z, left: MARK.undo, plant, fullSize: s.fullSize, trunk, fromX: rover.position.x, fromZ: rover.position.z };
    mode = 'undo';
    rider.prompt = `Put the ${s.name} back`;
    rider.card = undefined;
    rider.radius = reach;
    rider.position.set(x, y, z);
    collars.place(SEED, x, y, z, terrain.normalAt(x, z, normal), MARK.collar.seed, white, true);
    notice('Dug up. Press again here to put it back.');
  }

  /** One press on the dug spot: it stands again as it was, its age kept. Never a trunk into the hull. */
  function putBack(): void {
    const u = undo;
    if (u === null) return;
    // It goes back at the law's size of this moment (`standOne`), whatever it stood at (one held small by MARK.clear
    // goes back a tree). Where that is a trunk, the hull may stand no further than MARK.inHull inside it. A rover
    // that has not moved since it dug is outside a trunk no thicker than the one that stood: the physics kept it out
    // of that one, so a mash in place toggles on any slope. Any other is measured, the hull's box (the belt round the
    // wheels) against the trunk in plan: one that drove onto the ring is asked to back up, and the undo and its
    // minute stand. (In plan: on a slope the belt lies a few centimetres outside that box uphill and further inside
    // it downhill, so a rover that rolled towards the spot from above may be asked for a hand's breadth it did not
    // owe. Reckoned, not driven.)
    const size = u.fullSize * markShare(u.seed.full, markDays(u.seed.planted, now()));
    if (u.plant.firmAt(size)) {
      const core = u.plant.species.shape.trunk * size - MARK.inHull;
      const inPlace = core <= u.trunk && Math.hypot(rover.position.x - u.fromX, rover.position.z - u.fromZ) < MARK.inHull;
      const forward = rover.forward;
      const flat = Math.hypot(forward.x, forward.z) || 1;
      const dx = u.x - rover.position.x;
      const dz = ringNear(u.z, rover.position.z) - rover.position.z;
      const along = Math.abs(dx * forward.x + dz * forward.z) / flat;
      const across = Math.abs(dx * forward.z - dz * forward.x) / flat;
      if (!inPlace && Math.hypot(Math.max(0, across - rover.footprint.halfWidth), Math.max(0, along - rover.footprint.halfLength)) < core) {
        notice(`Back up a little to put the ${u.name} back.`);
        return;
      }
    }
    endUndo();
    mine = true;
    const mark = marks.add(u.seed);
    mine = false;
    if (mark === null) return;
    const s = standOne(mark, true);
    if (s === null) return;
    sing(true);
    notice(`Put back: your ${s.name}, ${ageWords(markDays(mark.planted, now()))}.`);
  }

  /* ------------------------------------------------------------- the look */

  /** Twice a second: sizes by the law, the tender flag by the age, the snapped stood again, the rings. */
  const look = (): void => {
    const t = now();
    const focused = ctx.interactions.focused;
    for (let i = 0; i < standing.length; i++) {
      const s = standing[i];
      const plant = s.plant;
      const off = away(s.x, s.z);
      if (plant.broken) {
        if (!s.broken) {
          s.broken = true;
          notice(`You drove through your ${s.name}. It comes up again when you have driven on.`);
        }
        if (off > MARK.mend) {
          // It comes up again behind a rover that drove on: from a part of its size, like a planting.
          s.broken = false;
          if (ctx.reducedMotion) {
            plant.mend();
          } else {
            plant.resize(s.size * MARK.rise.from);
            plant.mend();
            s.rising = MARK.rise.steps - 1;
            s.riseIn = RISE_EVERY;
          }
        }
      } else if (s.rising === 0) {
        const days = markDays(s.mark.planted, t);
        const tender = days < MARK.tender;
        const want = s.fullSize * markShare(s.mark.full, days);
        // Laid again when the law's size is another by MARK.step: not under its own card (what the card says is what
        // stands), and never a collider into the hull (one that has or would get one waits for the rover to be gone).
        if (Math.abs(want - s.size) >= MARK.step * s.size && focused !== s.item && ((!plant.firm && !plant.firmAt(want)) || off > MARK.clear)) {
          plant.resize(want, tender);
          s.size = want;
          s.item.radius = MARK.reach + plant.trunk;
          s.item.position.y = plant.y;
        } else if (tender !== plant.tender) {
          plant.resize(s.size, tender);
        }
      }
      ring(s);
    }
  };

  /* ------------------------------------------------------------ the lines */

  /** Free time: the visitor is driving, with nothing over the picture and no trip under way. */
  const calm = (): boolean => {
    const state = ctx.state;
    return state.started && !state.paused && !state.inputLocked && !state.cinematic && !state.transit && !state.photo && !ctx.flight?.busy && !ctx.worlds.travelling;
  };

  /** The returning visitor's line: the planted thing that has grown most since `since` (ms), and how many more there are. */
  const welcomeText = (since: number): string | null => {
    const all = marks.all;
    const t = now();
    let best: Mark | null = null;
    let gain = -1;
    let awake = 0;
    for (let i = 0; i < all.length; i++) {
      const mark = all[i];
      if (mark.asleep) continue;
      awake++;
      const grown = markHeight(mark.full, markDays(mark.planted, t)) - markHeight(mark.full, markDays(mark.planted, since));
      // The oldest of those that grew the same (the list has the oldest first on each world).
      if (grown > gain + 1e-6 || (best !== null && Math.abs(grown - gain) <= 1e-6 && mark.planted < best.planted)) {
        gain = Math.max(gain, grown);
        best = mark;
      }
    }
    if (best === null) return null;
    const days = markDays(best.planted, t);
    const more = awake - 1;
    return `Welcome back. The ${markName(best.species)} you planted ${WORLDS[best.world].words.where} is ${ageWords(days)} and stands ${heightWords(markHeight(best.full, days))}.${more > 0 ? ` ${more} more ${more === 1 ? 'is' : 'are'} growing.` : ''}`;
  };

  /** On landing where something of the visitor's grows: the nearest of them, how old, and where it lies from the rover. */
  const arrivalText = (world: WorldId): string | null => {
    if (ctx.worlds.current.id !== world || greeted.has(world)) return null;
    const planted = marks.on(world);
    const t = now();
    let best: Mark | null = null;
    let nearest = Infinity;
    let awake = 0;
    for (let i = 0; i < planted.length; i++) {
      const mark = planted[i];
      if (mark.asleep) continue;
      awake++;
      const off = away(cx + mark.east, cz + mark.south);
      if (off < nearest) {
        nearest = off;
        best = mark;
      }
    }
    if (best === null) return null;
    greeted.add(world);
    const dx = cx + best.east - rover.position.x;
    const dz = ringNear(cz + best.south, rover.position.z) - rover.position.z;
    // North is -z, east is +x.
    const point = POINTS[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];
    const where = nearest < 8 ? 'beside the rover' : `${Math.round(nearest)} m to the ${point}`;
    const more = awake - 1;
    return `Yours ${WORLDS[world].words.where}: ${withArticle(markName(best.species))}, ${ageWords(markDays(best.planted, t))}, ${where}.${more > 0 ? ` ${more} more ${more === 1 ? 'grows' : 'grow'} here.` : ''}`;
  };

  /** The visit begins: kept for the next one, and whoever has been away is welcomed back once free. */
  const greet = (): void => {
    const t = Date.now();
    const before = marks.seen;
    marks.visit(t);
    if (before === null || marks.total === 0 || t - before * 1000 < MARK.away * 3_600_000) return;
    say(MARK.welcome, () => welcomeText(before * 1000));
  };

  /* --------------------------------------------------------------- events */

  /** The keeper changed behind this system's back (a test, another caller): what stands follows what is held. */
  const follow = (): void => {
    if (mine) return;
    const held = marks.on(here);
    for (let i = standing.length - 1; i >= 0; i--) if (!held.includes(standing[i].mark)) takeDown(standing[i]);
    for (let i = 0; i < held.length; i++) {
      const mark = held[i];
      if (!mark.asleep && !pending.includes(mark) && !standing.some((s) => s.mark === mark)) pending.push(mark);
    }
  };

  const placed = (): void => {
    placedFor = 0;
    resting = 0;
    withdraw(false);
  };

  const off = [
    ctx.events.on('start', greet),
    // Nothing of an offer is in a photo or under a dialog. A paused game steps nothing (no `update`, and the picture is
    // still drawn: photo mode), so the white ring is sunk here, whole: one whole sink, and with it whatever band was on
    // its way up or down. (What was dug up waits: a pause stops its clock, and its ring is left as it stands: stepped
    // here, its breath would jump.)
    ctx.events.on('pause', ({ paused }) => {
      if (!paused) return;
      withdraw(false);
      if (mode !== 'undo') collars.breathe(MARK.collar.sink);
    }),
    ctx.events.on('world:change', ({ to }) => {
      plants?.shareMeshes(false);
      rest();
      settle(to);
      // What grows THERE is news, once: a visitor who had gone quiet is asked on a shorter stop again.
      if (ignored > MARK.ignoredAfter) ignored = MARK.ignoredAfter;
      sownX = sownZ = Number.NaN;
      resting = 0;
      if (!greeted.has(to) && marks.on(to).length > 0) say(MARK.arrive, () => arrivalText(to));
    }),
    ctx.events.on('zone:enter', retight),
    ctx.events.on('zone:leave', retight),
    ctx.events.on('rover:teleport', placed),
    ctx.events.on('rover:respawn', placed),
    // Carried round its world, or by a lift: the spot ahead is another, and the rest begins again where it now stands.
    ctx.events.on('rover:shift', () => {
      resting = 0;
      withdraw(false);
    }),
    onPlants((world, made) => {
      if (world !== here) return;
      // Its plants were made again, or are gone: what stood among the old ones went with them.
      rest();
      plants = made;
      tight = false;
      retight();
      if (made !== null) wake();
    }),
    marks.onChange(follow),
  ];

  settle(here);
  if (ctx.state.started) greet();

  /* ---------------------------------------------------------------- debug */

  const debug: MarkDebug = {
    get state() {
      return {
        enabled: true,
        world: here,
        offer: offer ? { species: offer.species.id, x: offer.x, z: offer.z, card: offer.card } : null,
        why: mode === 'offer' ? null : why,
        rest: resting,
        due: due(),
        ignored,
        undo: undo ? { species: undo.seed.species, x: undo.x, z: undo.z, left: undo.left } : null,
        rider: mode,
        standing: standing.length,
        collars: collars.count,
        collarRoot: collars.root,
        tight,
        storage: marks.storage,
        told: marks.told,
        clock: shift / DAY_MS,
      };
    },
    list(world = here) {
      const t = now();
      return (world === 'all' ? marks.all : marks.on(world)).map((mark) => {
        const s = standing.find((candidate) => candidate.mark === mark);
        const days = markDays(mark.planted, t);
        const center = WORLDS[mark.world].center;
        return {
          id: mark.id,
          world: mark.world,
          species: mark.species,
          x: center[0] + mark.east,
          z: center[1] + mark.south,
          days,
          share: markShare(mark.full, days),
          height: markHeight(mark.full, days),
          laid: s ? s.plant.height : 0,
          stage: markStage(days),
          standing: s !== undefined,
          asleep: mark.asleep,
          firm: s ? s.plant.firm : false,
          tender: s ? s.plant.tender : days < MARK.tender,
          broken: s ? s.plant.broken : false,
        };
      });
    },
    soil(x, z) {
      try {
        return plants?.rootAt(x, z)?.id ?? null;
      } catch {
        return null;
      }
    },
    find(x, z, radius = 60, species) {
      for (let r = 0; r <= radius; r += FIND_STEP) {
        const count = r === 0 ? 1 : Math.max(6, Math.round((2 * Math.PI * r) / FIND_STEP));
        for (let n = 0; n < count; n++) {
          const angle = (n / count) * Math.PI * 2;
          const px = x + Math.sin(angle) * r;
          const pz = z - Math.cos(angle) * r;
          if (survey(px, pz, false) !== null || rooted === null) continue;
          if (species === undefined || rooted.id === species) return { x: px, z: pz, species: rooted.id };
        }
      }
      return null;
    },
    plant(at) {
      const state = blocked();
      if (state !== null) return state;
      let x: number;
      let z: number;
      if (at) {
        x = at.x;
        z = at.z;
      } else {
        const where = misplaced();
        if (where !== null) return where;
        x = rover.position.x - Math.sin(rover.heading) * MARK.ahead;
        z = rover.position.z - Math.cos(rover.heading) * MARK.ahead;
      }
      const soil = survey(x, z, at === undefined);
      if (soil !== null || rooted === null) return soil ?? 'no-soil';
      withdraw(false);
      return sow(rooted, x, z);
    },
    dig(id) {
      const gone = id === 'all' ? [...marks.all] : isWorldId(id) ? [...marks.on(id)] : marks.all.filter((mark) => mark.id === id);
      for (const mark of gone) {
        const s = standing.find((candidate) => candidate.mark === mark);
        if (s) takeDown(s);
        asleep.delete(mark.id);
        mine = true;
        marks.remove(mark.id);
        mine = false;
      }
      pending = pending.filter((mark) => !gone.includes(mark));
      return gone.length;
    },
    age(id, days) {
      const t = now();
      for (const mark of id === 'all' ? [...marks.all] : marks.all.filter((candidate) => candidate.id === id)) {
        mine = true;
        marks.amend(mark.id, { planted: Math.floor(t / 1000 - days * 86_400) });
        mine = false;
      }
      look();
    },
    clock(days) {
      shift = days === null ? 0 : days * DAY_MS;
      look();
    },
    welcome(daysAway) {
      const t = now();
      const since = daysAway === undefined ? (marks.seen === null ? null : marks.seen * 1000) : t - daysAway * DAY_MS;
      if (since === null || t - since < MARK.away * 3_600_000) return null;
      const text = welcomeText(since);
      if (text !== null) notice(text);
      return text;
    },
    audit() {
      const out: string[] = [];
      for (const id of WORLD_IDS) {
        const built = plantsOf(id);
        if (built === null) continue;
        for (const species of built.species) {
          if (species.where && !Object.prototype.hasOwnProperty.call(MARK_NAMES, species.id)) out.push(`no singular for "${species.id}" on ${id}`);
        }
      }
      for (const mark of marks.all) if (mark.asleep) out.push(`asleep: ${mark.id} (${asleep.get(mark.id) ?? 'not said'})`);
      return out;
    },
    clear() {
      rest();
      asleep.clear();
      mine = true;
      const count = marks.clear();
      mine = false;
      return count;
    },
  };

  return {
    debug,
    update(dt) {
      // What is saved for this world and does not stand yet: one a frame (a fence tile and a lay at most).
      if (pending.length > 0 && plants !== null) {
        const mark = pending.shift();
        if (mark !== undefined && marks.on(here).includes(mark) && !standing.some((s) => s.mark === mark)) standOne(mark, false);
      }

      // The rise of what was just planted, put back or mended; the first press's four seconds.
      for (let i = 0; i < standing.length; i++) {
        const s = standing[i];
        if (s.confirm > 0) s.confirm -= dt;
        if (s.rising === 0) continue;
        s.riseIn -= dt;
        if (s.riseIn > 0) continue;
        s.riseIn += RISE_EVERY;
        s.rising--;
        s.plant.resize(s.size * (MARK.rise.from + (1 - MARK.rise.from) * (1 - s.rising / (MARK.rise.steps - 1))));
        if (s.rising === 0) {
          s.item.radius = MARK.reach + s.plant.trunk;
          s.item.position.y = s.plant.y;
        }
      }

      // What was dug up waits a minute to be put back, or until the rover has plainly left.
      if (undo !== null) {
        undo.left -= dt;
        if (undo.left <= 0 || away(undo.x, undo.z) > MARK.undoFar) endUndo();
      }

      lookIn -= dt;
      if (lookIn <= 0) {
        lookIn = MARK.look;
        look();
      }

      // What is owed in words, once the visitor has had free time: never two together.
      if (lines.length > 0 && calm()) {
        lineClock += dt;
        if (lineClock >= lines[0].after) {
          const line = lines.shift();
          lineClock = 0;
          const text = line ? line.text() : null;
          if (text !== null) notice(text);
        }
      }

      // The rings: not on a tight view, never from a ship or the air.
      const hide = tight || ctx.flight?.busy === true;
      if (hide !== hidden) {
        hidden = hide;
        collars.level(!hide);
      }
      collars.breathe(dt);

      // The offer. While the rover moves: one speed, and out.
      placedFor += dt;
      if (rover.velocity.lengthSq() > MARK.still * MARK.still) {
        if (mode === 'offer') withdraw(true);
        resting = 0;
        why = 'moving';
        return;
      }
      // A rest begins: the spot is asked as soon as the rest is long enough.
      if (resting === 0) askIn = 0;
      resting += dt;
      const held = blocked() ?? misplaced();
      if (held !== null) {
        // (Went for a pause, a run or another card: not a no.)
        withdraw(false);
        why = held;
        return;
      }
      if (mode === 'offer') {
        if (Math.hypot(rover.position.x - stoodX, rover.position.z - stoodZ) > MARK.drift) {
          // It crept away from where it stood when the offer was made: that is driving off, and the rest begins again.
          withdraw(true);
          resting = 0;
          why = 'moving';
          return;
        }
        askIn -= dt;
        if (askIn > 0 || offer === null) return;
        askIn = MARK.look;
        const soil = survey(offer.x, offer.z, true);
        if (soil !== null) {
          withdraw(false);
          why = soil;
        }
        return;
      }
      if (resting < due()) {
        why = 'resting';
        return;
      }
      if (placedFor < MARK.placed) {
        why = 'placed';
        return;
      }
      if (away(sownX, sownZ) < MARK.again) {
        why = 'again';
        return;
      }
      askIn -= dt;
      if (askIn > 0) return;
      askIn = MARK.look;
      const x = rover.position.x - Math.sin(rover.heading) * MARK.ahead;
      const z = rover.position.z - Math.cos(rover.heading) * MARK.ahead;
      const soil = survey(x, z, true);
      if (soil !== null || rooted === null) {
        why = soil ?? 'no-soil';
        return;
      }
      // The offer stands: the prompt and the card first, then the rider is brought in at the spot.
      const name = markName(rooted.id);
      const words = WORLDS[here].words;
      const y = terrain.heightAt(x, z);
      const card = marks.told < MARK.explain;
      rider.prompt = `Plant ${withArticle(name)} here`;
      if (card) {
        // (Explained first: that write is what finds a store that refuses, and the card must not promise what the planting's notice will deny.)
        marks.tell();
        seedCard.title = `Plant ${withArticle(name)}`;
        seedCard.body =
          marks.storage === 'ok'
            ? `This ground would grow ${withArticle(name)}. Plant one and this browser keeps it: it shoots up in its first minutes, then grows while you are away, full grown in ${GROWN_IN}.`
            : `This ground would grow ${withArticle(name)}. Plant one: it shoots up in its first minutes. This browser is not keeping what is planted: it will last for this visit only.`;
        seedCard.facts = [{ label: `Seeds for ${words.inSentence}`, value: `${marks.left(here)} of ${MARK.perWorld}` }];
        seedCard.accent = words.accent;
        rider.card = seedCard;
      } else {
        rider.card = undefined;
      }
      rider.radius = MARK.ahead + MARK.slack;
      rider.position.set(x, y, z);
      offer = { species: rooted, x, y, z, card };
      stoodX = rover.position.x;
      stoodZ = rover.position.z;
      mode = 'offer';
      why = null;
      collars.place(SEED, x, y, z, terrain.normalAt(x, z, normal), MARK.collar.seed, white, true);
    },
    dispose() {
      for (const stop of off) stop();
      plants?.shareMeshes(false);
      rest();
      ctx.interactions.remove(rider.id);
      collars.dispose();
    },
  };
}

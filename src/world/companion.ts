/**
 * LEMNI, the companion: a small creature of the outpost's own that travels with the rover on
 * every world. One system, installed at boot after the rover, the camera and the audio. It
 * belongs to no world, so it hangs at the scene root as the rover does. What it looks like is
 * in companion/creature.ts (two draw calls in the kit's own materials, no program of its own).
 *
 * WHAT IT DOES
 *  - It follows beside the rover and a little behind, on a spring, bobbing. As the rover
 *    gathers speed it tucks in behind and streams after it. When the rover has stood still
 *    for a moment it drifts round to the front, looks at it, blinks, and now and then flies a
 *    small figure-eight (a lemniscate: hence its name).
 *  - When the rover hops, it turns a flip.
 *  - It has no body: it touches nothing and nothing touches it. It keeps above the ground
 *    under it and above every liquid, lava included (`ctx.water.bodyAt`). Over a void (off a
 *    deck, in a ring's gap) there is no ground to keep above, and it simply stays by the rover.
 *  - It never flies across the map: a recall, a reset, a teleport, a quick trip and a landing
 *    on another world make it pop in beside the rover.
 *  - A rover that drives over the horizon of a world that ends in its own curve is carried
 *    round to the far side (src/contract/edge.ts), and it is carried with it: on 'rover:shift'
 *    its place, the point it is drawn to and every joint of its tail move by the same vector
 *    in the same step, so it is beside the rover in the next picture exactly as it was in the
 *    last. That is no teleport and it is not lost: nothing pops. Out past the radius it only
 *    keeps the rover company: it goes off to show the visitor nothing, since everything there
 *    is to show has sunk below the horizon.
 *  - It is out of the picture during a cinematic, behind a quick trip's curtain, while the
 *    rover is stowed, and while a scripted view has the camera (a balcony's): in none of those
 *    is the rover's side where the visitor is looking. It pops in again when the chase view is
 *    back. It also stays out while the rover is on or in a ship and for the whole of a trip
 *    between worlds (a cabin has no room for it, and in open space there is no ground to keep
 *    above): its hello on the new world waits for the trip's end ('flight:trip').
 *  - It notices things. While an interactable is in focus it darts over to hover above it and
 *    its tail takes the card's accent (or the colour of the place). When the visitor has done
 *    nothing for 20 s it flies to the nearest thing within 60 m that they have not been at
 *    in this visit (an interactable, or the spawn of a place) and circles over it until they
 *    move, or for half a minute. (Not from beside a weightless rover: it stays with it.)
 *  - It has a tiny voice: two or three plucked notes (the audio's own `tone`, so in tune
 *    with the world) and a heart or a spark over its head, on a landing, a medal, a stamp, a
 *    seed planted (one put back is one more too: it cheers that as well).
 *
 * REDUCED MOTION: it only follows. No flip, no figure-eights, no circling, no dart, no bob,
 * no pop. The colour of its tail still answers what is in focus.
 *
 * THE VISITOR'S SWITCH is in the pause menu ("Companion"). The interface asks with
 * 'companion:show'; this system keeps the choice (and that the two have met) in localStorage
 * under the game's own prefix, and answers with 'companion:change'. `?companion=0` sends it
 * home for one visit without touching what is kept.
 *
 * COST: per frame two height lookups, two water lookups, one spring and about 240 vertices
 * rewritten; two draw calls and 380 triangles on every tier, which is why no tier thins it
 * out. Nothing is allocated in `update`. The search for something to show an idle visitor
 * runs at most twice a second, and only while they are idle.
 */
import * as THREE from 'three';
import { NO_GROUND, zoneById } from '../config';
import { edge } from '../core/edge';
import { marks } from '../core/marks';
import { passport } from '../core/passport';
import type { CameraSystem, GameContext, InputSystem, Interactable, RoverSystem, System, TerrainSystem, WaterSystem } from '../types';
import { createCreature, popCurve, TAIL_COLOR, type EmoteKind } from './companion/creature';

/**
 * What it is called: after the figure-eights it flies when it has nothing to do. An invented
 * name, shown once, in a notice on the first visit.
 */
export const COMPANION_NAME = 'Lemni';

/** The visitor's choice and that they have met, in the scheme every other module keeps its own in. */
const STORE_KEY = 'zemanister.companion.v1';

const TAU = Math.PI * 2;
/** Below this there is no ground: `heightAt` answered NO_GROUND. */
const VOID_BELOW = NO_GROUND + 1;
/** Height of the rover's centre above what its wheels stand on (vehicle/tuning.ts: `rideHeight`). */
const RIDE = 0.86;

/**
 * Where it flies, in the rover's own axes from the chassis centre, metres: beside it at a
 * crawl, tucked in behind it at speed, and in front of it when it has stopped.
 */
const BESIDE = { right: 1.55, ahead: -0.9, up: 0.75 } as const;
const BEHIND = { right: 0.7, ahead: -2.3, up: 1.05 } as const;
const BEFORE = { right: 1.25, ahead: 2.9, up: 0.6 } as const;
/** Forward speeds between which it goes from beside to behind, m/s (the rover tops out at 14, 22 on boost). */
const TUCK_FROM = 5;
const TUCK_FULL = 12;
/** Its middle keeps this far above ground and liquid where it means to be, and never less than `CLEAR`. Metres. */
const HOVER = 0.75;
const CLEAR = 0.5;
/** How high over a pad in focus, and over what it circles to show the visitor. */
const ATTEND_HEIGHT = 2.4;
const GUIDE_HEIGHT = 2.2;

/**
 * The spring that carries it: how stiff (rad/s), how damped (1 is no overshoot), how fast the
 * point it is drawn to may travel (m/s), per thing it is doing. Following is loose and a
 * little bouncy; a dart is quick and firm; drifting round to the front is slow.
 */
const SPRING = {
  follow: { omega: 6.5, zeta: 0.62, cruise: 60 },
  idle: { omega: 3.2, zeta: 0.9, cruise: 3.5 },
  attend: { omega: 9, zeta: 0.78, cruise: 18 },
  guide: { omega: 4.5, zeta: 0.85, cruise: 9 },
} as const;
/** Share of the rover's velocity it takes as its own while following: the rest is the lag that is seen. */
const CARRY = 0.8;
/** Further than this from the rover it is lost (something moved the rover without saying so): it pops in. Metres. */
const LOST = 110;

/** The rover is standing still below this speed, m/s; after this long it goes round to the front. */
const STILL_SPEED = 0.6;
const REST_DELAY = 1.4;
/** Further than this from its place in front of a standing rover, it flies there instead of drifting. Metres. */
const RETURN_FROM = 6;
/** Seconds without the visitor doing anything before it goes to show them something. */
const GUIDE_AFTER = 20;
/** How far it looks for something, how far the rover may be from it before it gives up, metres. */
const GUIDE_RANGE = 60;
const GUIDE_LEASH = 80;
/** It circles for this long, then comes back and starts counting again. */
const GUIDE_SECONDS = 30;
/** The search, and the check that what it circles is still there: this often, seconds. Four times as seldom after a search that found nothing. */
const SCAN_EVERY = 0.5;
const ORBIT_RADIUS = 1.7;
const ORBIT_RATE = 0.9;
/** It starts round the circle once it is this near the line of it, metres. */
const ORBIT_NEAR = 1.3;

const FLIP_SECONDS = 0.7;
const FLIP_RISE = 0.5;
const POP_SECONDS = 0.38;
/** The figure-eight: how long, how wide to either side, how tall. */
const LOOP_SECONDS = 2.6;
const LOOP_WIDE = 0.5;
const LOOP_TALL = 0.22;
const BLINK_SECONDS = 0.16;
/**
 * Seconds after the start before it is introduced, the first time only: after the opening
 * sweep, and after the notice of the home world's stamp has been read.
 */
const HELLO_AFTER = 7;

/**
 * Its voice, as degrees of the outpost's scale (13 is A4, 5 to the octave): a greeting, a
 * cheer, a stamp, and the one note with which it sets off to show something.
 */
const HELLO: readonly number[] = [22, 25];
const CHEER: readonly number[] = [22, 24, 27];
const STAMP: readonly number[] = [25, 23, 26];
const LOOK: readonly number[] = [24];
/** Two chirps are never closer together than this, milliseconds. */
const CHIRP_GAP = 1200;
/**
 * A cheer waits this long before it sounds, seconds: what it cheers has a sound of its own
 * (the fanfare of a medal, the chime of a stamp, the figure of a landing), and it answers
 * that instead of talking over it.
 */
const CHIRP_AFTER = 0.45;

export type CompanionMode = 'hidden' | 'follow' | 'stream' | 'idle' | 'attend' | 'guide';

/** What `window.__zemanister.state().companion` shows. */
export interface CompanionState {
  /** It is drawn. */
  visible: boolean;
  mode: CompanionMode;
  /** Where its body is, scene coordinates, to the centimetre. */
  position: [number, number, number];
  /** The visitor's switch. */
  shown: boolean;
  /** What it hovers over or circles: an interactable's id, or 'zone:<id>'. */
  target: string | null;
  /** The colour its tail is turning to. */
  glow: string;
  emote: EmoteKind | null;
  flips: number;
  chirps: number;
}

export interface Companion extends System {
  /** The visitor's switch: it travels with the rover, or stays home. Kept between visits. */
  readonly shown: boolean;
  setShown(shown: boolean): void;
  describe(): CompanionState;
  /** Tests and demos. */
  readonly debug: {
    /** Count the visitor as idle for this long already (20 sends it off to show them something). */
    idle(seconds: number): void;
    emote(kind: EmoteKind): void;
  };
}

interface Stored {
  shown: boolean;
  met: boolean;
}

function load(): Stored {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        const { shown, met } = parsed as Partial<Stored>;
        return { shown: shown !== false, met: met === true };
      }
    }
  } catch {
    // Private mode or a damaged entry: it comes along, and introduces itself again.
  }
  return { shown: true, met: false };
}

function save(stored: Stored): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(stored));
  } catch {
    // It lasts for this visit only.
  }
}

/** Wrap an angle to [-PI, PI]. */
const wrapPi = (angle: number): number => angle - TAU * Math.round(angle / TAU);
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
/** 0 below `from`, 1 above `to`, smooth between. */
function smooth(value: number, from: number, to: number): number {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}
/** Share of the way to go in `dt` seconds at `rate` per second: the same at every frame rate. */
const toward = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const round = (n: number): number => Math.round(n * 100) / 100;

export function createCompanion(ctx: GameContext): Companion {
  const { events } = ctx;
  // Installed before this module; but a factory that failed leaves its slot empty.
  const rover = ctx.rover as RoverSystem | undefined;
  const terrain = ctx.terrain as TerrainSystem | undefined;
  const water = ctx.water as WaterSystem | undefined;
  if (!rover || !terrain || !water) {
    // Nobody to follow, or no ground to keep above: it stays home, and the switch is not offered.
    return {
      shown: false,
      setShown() {},
      describe: () => ({ visible: false, mode: 'hidden', position: [0, 0, 0], shown: false, target: null, glow: TAIL_COLOR, emote: null, flips: 0, chirps: 0 }),
      debug: { idle() {}, emote() {} },
    };
  }

  const still = ctx.reducedMotion;
  const stored = load();
  let enabled = stored.shown && ctx.params.get('companion') !== '0';

  const creature = createCreature();
  creature.root.visible = false;
  ctx.scene.add(creature.root);

  /* ---------------------------------------------------------------- state */
  /** Where it is, how it moves, the point it is drawn to (which travels to `want`), and where the body is drawn. */
  const pos = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const want = new THREE.Vector3();
  const drawn = new THREE.Vector3();
  let visible = false;
  let mode: CompanionMode = 'hidden';
  /** The rover was put somewhere else: it pops in beside it on the next frame. */
  let jumped = false;
  /** The tail is to be laid out afresh behind the body. */
  let laid = true;
  let yaw = 0;
  let pitch = 0;
  let roll = 0;
  /** The figure-eight's own offsets, across and up, eased so that one cut short does not jump. */
  let swayX = 0;
  let swayY = 0;
  /** 0 … 1 through the pop, the flip and the figure-eight; 1: none under way. */
  let pop = 1;
  let flip = 1;
  let loop = 1;
  let loopIn = 5;
  let blink = 0;
  let blinkIn = 2;
  let wag = 0;
  /** Seconds the rover has stood still, and seconds the visitor has done nothing. */
  let rest = 0;
  let idle = 0;
  /** Seconds until the visitor is told its name; negative: they have been. */
  let hello = stored.met ? -1 : HELLO_AFTER;

  /** What it is showing the visitor: its id, the interactable or the place it is, where that is, and its turn round it. */
  let guideId: string | null = null;
  let guideItem: Interactable | null = null;
  let guidePlace: string | null = null;
  const guideAt = new THREE.Vector3();
  let guideFor = 0;
  let orbit = 0;
  let scanIn = 0;
  /** What it last set off to show: it says so once for each. */
  let guideSaid: string | null = null;
  /** What the visitor has been at in this visit: interactables by id, places by id. */
  const visited = new Set<string>();
  const seen = new Set<string>();
  if (ctx.state.zone) seen.add(ctx.state.zone);
  let attending: string | null = null;

  /** The tail's colour: as it is, where it is going, and its own; and the accent that was last asked for. */
  const home = new THREE.Color(TAIL_COLOR);
  const tint = home.clone();
  const tintGoal = home.clone();
  let accent: string | null = null;
  /** The colour it is turning to, as it was written: what the debug state reports. */
  let glowing: string = TAIL_COLOR;
  let shine = 1.25;
  /** A moment's extra brightness with an emote, 1 … 0. */
  let kick = 0;

  /** Stamps in the passport as last counted: one more is a stamp just earned. */
  let stamps = passport.count;
  /** Things planted as last counted: one more is a planting. */
  let planted = marks.total;
  /** A cheer that came while it was out of the picture: given when it is back. */
  let owedKind: EmoteKind | null = null;
  let owedNotes: readonly number[] = HELLO;
  let chirpedAt = -Infinity;
  let flips = 0;
  let chirps = 0;

  /** A small generator of its own, so that when it blinks and loops costs nothing and repeats on no beat. */
  let seed = 0x2f6e2b1;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  /* ---------------------------------------------------------------- helpers */

  /** The top of whatever lies under (x, z): the ground, or the surface of a liquid over it. NO_GROUND over a void. */
  const floorAt = (x: number, z: number): number => {
    let floor = terrain.heightAt(x, z);
    const body = water.bodyAt(x, z);
    if (body !== null && body.level > floor) floor = body.level;
    return floor;
  };

  /** `want`: its place by the rover, `tuck` 0 beside it … 1 behind it. */
  const followPoint = (tuck: number): void => {
    const at = rover.position;
    const heading = rover.heading;
    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);
    const right = BESIDE.right + (BEHIND.right - BESIDE.right) * tuck;
    const ahead = BESIDE.ahead + (BEHIND.ahead - BESIDE.ahead) * tuck;
    const up = BESIDE.up + (BEHIND.up - BESIDE.up) * tuck;
    want.set(at.x + rx * right + fx * ahead, at.y + up, at.z + rz * right + fz * ahead);
  };

  /** Keep `want` clear of the ground and of any liquid under it. */
  const liftWant = (): void => {
    const under = floorAt(want.x, want.z);
    if (under > VOID_BELOW && want.y < under + HOVER) want.y = under + HOVER;
  };

  const dropGuide = (): void => {
    guideId = null;
    guideItem = null;
    guidePlace = null;
    guideFor = 0;
  };

  /** Is it in the picture? See the header for each of these. */
  const canShow = (): boolean =>
    enabled &&
    !ctx.state.cinematic &&
    !ctx.state.transit &&
    !rover.stowed &&
    !ctx.worlds.travelling &&
    ctx.flight?.aboard == null &&
    ctx.worlds.shown === ctx.worlds.current.id &&
    (ctx.cameraRig as CameraSystem | undefined)?.scripted !== true;

  const hide = (): void => {
    visible = false;
    mode = 'hidden';
    attending = null;
    creature.root.visible = false;
    dropGuide();
  };

  /** Pop in beside the rover, at rest relative to it. */
  const arrive = (): void => {
    followPoint(0);
    liftWant();
    pos.copy(want);
    goal.copy(want);
    vel.copy(rover.velocity);
    yaw = rover.heading;
    pitch = 0;
    roll = 0;
    swayX = 0;
    swayY = 0;
    pop = still ? 1 : 0;
    flip = 1;
    loop = 1;
    loopIn = 4 + 4 * random();
    jumped = false;
    laid = true;
    dropGuide();
    scanIn = 0;
    visible = true;
    creature.root.visible = true;
  };

  const chirp = (notes: readonly number[], after = 0): void => {
    const audio = ctx.audio;
    if (!audio || !ctx.state.started) return;
    const now = performance.now();
    if (now - chirpedAt < CHIRP_GAP) return;
    chirpedAt = now;
    // The audio refuses notes while muted or paused: it is silent then, with no word from here.
    for (let i = 0; i < notes.length; i++) audio.tone(notes[i], { voice: 'pluck', duration: 0.16, volume: 0.32, delay: after + i * 0.085 });
    chirps++;
  };

  /** A heart or a spark with its chirp: now if it is in the picture, when it is back if not. */
  const cheer = (kind: EmoteKind, notes: readonly number[]): void => {
    if (!enabled || !ctx.state.started) return;
    if (!visible || pop < 1) {
      // A heart that is owed is not traded down for a spark.
      if (owedKind !== 'heart') {
        owedKind = kind;
        owedNotes = notes;
      }
      return;
    }
    creature.emote(kind);
    chirp(notes, notes === LOOK ? 0 : CHIRP_AFTER);
    kick = 1;
  };

  /**
   * The nearest thing within reach that the visitor has not been at: an interactable they
   * have not had in focus, or a place of this world they have not entered. One pass over each
   * list, no allocation (but for the id of a place, when one is picked).
   */
  const pickGuide = (): boolean => {
    const at = rover.position;
    let best = GUIDE_RANGE * GUIDE_RANGE;
    let item: Interactable | null = null;
    let place = -1;
    const items = ctx.interactions.all;
    for (let i = 0; i < items.length; i++) {
      const candidate = items[i];
      // A prompt that rides with the rover is nowhere to go; one the rover stands in needs no showing.
      if (candidate.yields === true || visited.has(candidate.id)) continue;
      const dx = candidate.position.x - at.x;
      const dz = candidate.position.z - at.z;
      const distance = dx * dx + dz * dz;
      if (distance >= best || distance < candidate.radius * candidate.radius) continue;
      best = distance;
      item = candidate;
    }
    const zones = ctx.worlds.current.zones;
    for (let i = 0; i < zones.length; i++) {
      const zone = zones[i];
      if (zone.id === ctx.state.zone || seen.has(zone.id)) continue;
      const dx = zone.spawn.x - at.x;
      const dz = zone.spawn.z - at.z;
      const distance = dx * dx + dz * dz;
      if (distance >= best) continue;
      best = distance;
      item = null;
      place = i;
    }
    if (item !== null) {
      guideItem = item;
      guidePlace = null;
      guideId = item.id;
      guideAt.set(item.position.x, 0, item.position.z);
    } else if (place >= 0) {
      guideItem = null;
      guidePlace = zones[place].id;
      guideId = `zone:${guidePlace}`;
      guideAt.set(zones[place].spawn.x, 0, zones[place].spawn.z);
    } else {
      return false;
    }
    const under = floorAt(guideAt.x, guideAt.z);
    guideAt.y = under > VOID_BELOW ? under : at.y - RIDE;
    guideFor = 0;
    return true;
  };

  /** What it circles is still worth circling: in reach of the rover, still there, still not visited. */
  const guideStands = (): boolean => {
    const at = rover.position;
    const dx = guideAt.x - at.x;
    const dz = guideAt.z - at.z;
    if (dx * dx + dz * dz > GUIDE_LEASH * GUIDE_LEASH) return false;
    if (guideItem !== null) return !visited.has(guideItem.id) && ctx.interactions.all.indexOf(guideItem) >= 0;
    return guidePlace !== null && !seen.has(guidePlace);
  };

  const setAccent = (next: string | null): void => {
    if (next === accent) return;
    accent = next;
    // Colours are '#rrggbb' throughout; anything else leaves the tail its own.
    if (next !== null && /^#[0-9a-f]{6}$/i.test(next)) {
      tintGoal.set(next);
      glowing = next;
    } else {
      tintGoal.copy(home);
      glowing = TAIL_COLOR;
    }
  };

  const setShown = (next: boolean): void => {
    if (next === enabled) return;
    enabled = next;
    stored.shown = next;
    save(stored);
    // The switch is thrown in the pause menu, where no frame is stepped: gone at once, back with the next frame.
    if (!next) hide();
    events.emit('companion:change', { shown: enabled });
  };

  /* ----------------------------------------------------------------- events */

  const moved = (): void => {
    jumped = true;
  };
  const stirred = (): void => {
    idle = 0;
  };
  /**
   * The rover was carried round its world (src/contract/edge.ts). Everything that is kept in
   * scene coordinates goes with it, here and now: where it is, the point it is drawn to, where
   * its body was last drawn and its tail. Its speed, its turn, a flip or a figure-eight under
   * way are left as they are, and `jumped` is not set: this is not an arrival. What it was
   * showing the visitor is a place on the side they have left: that is dropped, not moved.
   */
  const carried = ({ dx, dz }: { dx: number; dz: number }): void => {
    pos.x += dx;
    pos.z += dz;
    goal.x += dx;
    goal.z += dz;
    drawn.x += dx;
    drawn.z += dz;
    creature.shift(dx, dz);
    if (guideId !== null) {
      dropGuide();
      scanIn = 0;
    }
  };
  const off = [
    events.on('companion:show', ({ shown }) => setShown(shown)),
    events.on('rover:teleport', moved),
    events.on('rover:respawn', moved),
    events.on('rover:shift', carried),
    events.on('world:change', ({ carried }) => {
      jumped = true;
      // Carried there in a ship, or flown there: its hello waits for the trip's end.
      if (!carried) cheer('spark', HELLO);
    }),
    events.on('flight:trip', ({ active, arrived }) => {
      if (!active && arrived) cheer('spark', HELLO);
    }),
    // A first landing: it is as pleased as the visitor.
    events.on('world:unlock', () => cheer('heart', CHEER)),
    events.on('activity:finish', ({ medal }) => {
      if (medal !== null) cheer('heart', CHEER);
    }),
    // A stamp in the passport (core/passport.ts announces none on the bus: it is asked directly).
    passport.onChange(() => {
      const held = passport.count;
      if (held > stamps) cheer('spark', STAMP);
      stamps = held;
    }),
    // A seed planted (core/marks.ts announces none on the bus: it is asked directly, as the passport is).
    marks.onChange(() => {
      const now = marks.total;
      if (now > planted) cheer('heart', CHEER);
      planted = now;
    }),
    events.on('rover:hop', () => {
      if (!visible || still || flip < 1 || mode === 'attend' || mode === 'guide') return;
      flip = 0;
      flips++;
    }),
    events.on('interact:focus', ({ item }) => {
      if (item.yields !== true) visited.add(item.id);
      idle = 0;
    }),
    events.on('zone:enter', ({ id }) => {
      seen.add(id);
    }),
    events.on('action:hop', stirred),
    events.on('action:interact', stirred),
    events.on('action:ping', stirred),
    events.on('action:reset', stirred),
  ];
  // The switch in the pause menu shows what this says: once now, and after every change.
  events.emit('companion:change', { shown: enabled });

  return {
    get shown() {
      return enabled;
    },
    setShown,
    describe() {
      return {
        visible,
        mode,
        position: [round(drawn.x), round(drawn.y), round(drawn.z)],
        shown: enabled,
        target: mode === 'attend' ? attending : mode === 'guide' ? guideId : null,
        glow: glowing,
        emote: creature.emoting,
        flips,
        chirps,
      };
    },
    debug: {
      idle(seconds) {
        idle = Math.max(0, seconds);
        scanIn = 0;
      },
      emote(kind) {
        if (visible) cheer(kind, kind === 'heart' ? CHEER : HELLO);
      },
    },

    update(dt, elapsed) {
      if (!canShow()) {
        if (visible) hide();
        return;
      }
      const at = rover.position;
      if (!visible || jumped || pos.distanceToSquared(at) > LOST * LOST) arrive();

      const heading = rover.heading;
      const fx = -Math.sin(heading);
      const fz = -Math.cos(heading);
      const rx = Math.cos(heading);
      const rz = -Math.sin(heading);
      const started = ctx.state.started;
      const running = ctx.activities.current !== null;

      /* What the rover and the visitor are doing. */
      const moving = Math.abs(rover.speed) > STILL_SPEED || rover.velocity.lengthSq() > STILL_SPEED * STILL_SPEED;
      rest = moving ? 0 : rest + dt;
      const controls = (ctx.input as InputSystem | undefined)?.state;
      const hands = controls !== undefined && (Math.abs(controls.throttle) > 0.05 || Math.abs(controls.steer) > 0.05 || controls.brake || controls.boost);
      // Past the radius of a world that ends in its own curve the visitor is never counted as
      // idle: the nearest thing to show them lies under the horizon, and it would fly off
      // over the edge to circle it. One it was already showing is dropped below, as for any
      // visitor who stirs.
      const beyond = edge.active && edge.past > 0;
      // Nor while the rover is weightless (inside the black hole's tesseract): the search goes
      // by the plan, and from in there the nearest thing not yet seen is a lookout up on the
      // disc, through a wall.
      const adrift = rover.weightless === true;
      idle = moving || hands || running || !started || beyond || adrift ? 0 : idle + dt;

      /* What has its attention, and where that puts it. */
      const focused = ctx.interactions.focused;
      const item = focused !== null && focused.yields !== true ? focused : null;
      const tuck = still ? 0 : smooth(rover.speed, TUCK_FROM, TUCK_FULL);
      let spring: { readonly omega: number; readonly zeta: number; readonly cruise: number } = SPRING.follow;
      let carry = 0;
      if (item !== null && !still) {
        mode = 'attend';
        attending = item.id;
        if (guideId !== null) dropGuide();
        // Over the pad, clear of a rover that stands on it (and of whatever the pad itself stands on).
        want.set(item.position.x, Math.max(floorAt(item.position.x, item.position.z), at.y - RIDE) + ATTEND_HEIGHT, item.position.z);
        spring = SPRING.attend;
      } else {
        attending = null;
        if (!still && idle >= GUIDE_AFTER) {
          scanIn -= dt;
          if (guideId !== null) {
            guideFor += dt;
            if (guideFor > GUIDE_SECONDS) {
              // Long enough: back to the rover, and the count starts again.
              dropGuide();
              idle = 0;
            } else if (scanIn <= 0) {
              scanIn = SCAN_EVERY;
              if (!guideStands()) dropGuide();
            }
          } else if (scanIn <= 0) {
            scanIn = pickGuide() ? SCAN_EVERY : SCAN_EVERY * 4;
            if (guideId !== null) {
              orbit = Math.atan2(pos.z - guideAt.z, pos.x - guideAt.x);
              if (guideId !== guideSaid) {
                guideSaid = guideId;
                cheer('spark', LOOK);
              }
            }
          }
        } else if (guideId !== null) {
          dropGuide();
          scanIn = 0;
        }

        if (guideId !== null) {
          mode = 'guide';
          // Straight to the nearest point of the circle, then round it.
          const out = Math.hypot(pos.x - guideAt.x, pos.z - guideAt.z);
          if (Math.abs(out - ORBIT_RADIUS) < ORBIT_NEAR) orbit += ORBIT_RATE * dt;
          else if (out > 1e-3) orbit = Math.atan2(pos.z - guideAt.z, pos.x - guideAt.x);
          want.set(guideAt.x + Math.cos(orbit) * ORBIT_RADIUS, guideAt.y + GUIDE_HEIGHT, guideAt.z + Math.sin(orbit) * ORBIT_RADIUS);
          spring = SPRING.guide;
        } else if (!still && rest > REST_DELAY && !running) {
          mode = 'idle';
          want.set(at.x + fx * BEFORE.ahead + rx * BEFORE.right, at.y + BEFORE.up, at.z + fz * BEFORE.ahead + rz * BEFORE.right);
          // From beside the rover it drifts round; from further off (it was showing something) it flies back first.
          spring = pos.distanceToSquared(want) > RETURN_FROM * RETURN_FROM ? SPRING.guide : SPRING.idle;
        } else {
          mode = tuck > 0.6 ? 'stream' : 'follow';
          followPoint(tuck);
          carry = CARRY;
        }
      }
      liftWant();

      /* The point it is drawn to travels to where it wants to be; the spring carries it after. */
      const gx = want.x - goal.x;
      const gy = want.y - goal.y;
      const gz = want.z - goal.z;
      const gap = Math.hypot(gx, gy, gz);
      const reach = spring.cruise * dt;
      if (gap <= reach) {
        goal.copy(want);
      } else {
        // Not there yet: it flies under its own power, with nothing of the rover's speed.
        const share = reach / gap;
        goal.set(goal.x + gx * share, goal.y + gy * share, goal.z + gz * share);
        carry = 0;
      }
      const stiff = spring.omega * spring.omega;
      const damp = 2 * spring.zeta * spring.omega;
      const fvx = rover.velocity.x * carry;
      const fvy = rover.velocity.y * carry;
      const fvz = rover.velocity.z * carry;
      // In steps no longer than a ninetieth of a second: a long frame must not throw it.
      const steps = Math.max(1, Math.ceil(dt * 90));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        vel.x += (stiff * (goal.x - pos.x) - damp * (vel.x - fvx)) * h;
        vel.y += (stiff * (goal.y - pos.y) - damp * (vel.y - fvy)) * h;
        vel.z += (stiff * (goal.z - pos.z) - damp * (vel.z - fvz)) * h;
        pos.x += vel.x * h;
        pos.y += vel.y * h;
        pos.z += vel.z * h;
      }
      // Whatever the spring did, never into the ground, the water or the lava.
      const under = floorAt(pos.x, pos.z);
      const low = under > VOID_BELOW ? under + CLEAR : -Infinity;
      if (pos.y < low) {
        pos.y = low;
        if (vel.y < 0) vel.y = 0;
      }

      /* Which way it faces: where it is heading, or at the rover when it has nowhere to go. */
      const run = Math.hypot(vel.x, vel.z);
      let face = yaw;
      if (mode === 'idle' || mode === 'attend') {
        const tx = at.x - pos.x;
        const tz = at.z - pos.z;
        if (tx * tx + tz * tz > 0.36) face = Math.atan2(-tx, -tz);
      } else if (run > 1.2) {
        face = Math.atan2(-vel.x, -vel.z);
      } else if (mode !== 'guide') {
        face = heading;
      }
      const turn = wrapPi(face - yaw);
      const turned = turn * toward(7, dt);
      yaw = wrapPi(yaw + turned);
      const looking = mode === 'idle' || mode === 'attend';
      // It leans into a turn, and noses up or down with its climb; down a little at what it looks at.
      roll += (clamp(dt > 1e-5 ? (turned / dt) * 0.16 : 0, -0.55, 0.55) - roll) * toward(8, dt);
      pitch += (clamp(vel.y * 0.07, -0.45, 0.45) - (looking ? 0.12 : 0) - pitch) * toward(8, dt);

      /* What is laid over where the spring has it: the bob, the figure-eight, the flip, the pop. */
      let lift = 0;
      let across = 0;
      let over = 0;
      if (!still) lift = (Math.sin(elapsed * 2.2) * 0.055 + Math.sin(elapsed * 3.4 + 1) * 0.02) * (1 - 0.6 * tuck);
      if (mode === 'idle') {
        if (loop < 1) {
          loop = Math.min(1, loop + dt / LOOP_SECONDS);
          // Eased, so that it starts and ends at rest in the middle of the eight.
          const angle = TAU * loop * loop * (3 - 2 * loop);
          across = Math.sin(angle) * LOOP_WIDE;
          over = Math.sin(angle * 2) * LOOP_TALL;
        } else {
          loopIn -= dt;
          // Only once it has come to rest in front of the rover.
          if (loopIn <= 0 && gap <= reach && run < 0.4) {
            loop = 0;
            loopIn = 6 + 5 * random();
          }
        }
      } else {
        loop = 1;
      }
      const ease = toward(10, dt);
      const before = swayX;
      swayX += (across - swayX) * ease;
      swayY += (over - swayY) * ease;
      // It banks with the eight as well.
      if (dt > 1e-5) roll += clamp(((swayX - before) / dt) * 0.3, -0.5, 0.5) * toward(8, dt);
      let tumble = 0;
      if (flip < 1) {
        flip = Math.min(1, flip + dt / FLIP_SECONDS);
        tumble = TAU * flip * flip * (3 - 2 * flip);
        lift += Math.sin(Math.PI * flip) * FLIP_RISE;
      }
      if (pop < 1) pop = Math.min(1, pop + dt / POP_SECONDS);
      const size = Math.max(0.001, popCurve(pop));
      drawn.set(pos.x + rx * swayX, Math.max(pos.y + lift + swayY, low), pos.z + rz * swayX);
      creature.place(drawn.x, drawn.y, drawn.z, yaw, pitch + tumble, roll, size, tuck);

      /* Fins and eyes. */
      blinkIn -= dt;
      if (blinkIn <= 0) {
        blink = BLINK_SECONDS;
        blinkIn = 2.4 + 3.2 * random();
      }
      let shut = 0;
      if (blink > 0) {
        blink -= dt;
        shut = Math.sin((Math.PI * Math.max(0, blink)) / BLINK_SECONDS);
      }
      // Wide, slow strokes while it hovers; small quick ones laid back at speed.
      const flap = still ? 0 : Math.sin(elapsed * (5.2 + 3 * tuck)) * (0.3 - 0.2 * tuck);
      // Its eyes go first where it is turning; down at what it looks at, else with its climb.
      creature.face(flap, tuck, shut, clamp(-turn * 1.4, -1, 1), looking ? -0.7 : clamp(vel.y * 0.3, -1, 1));

      /* The tail: it wags while it hovers, harder at something it has found. */
      if (laid) {
        creature.settle();
        laid = false;
      } else {
        const keen = mode === 'attend' || mode === 'guide';
        wag = (wag + dt * (keen ? 6.4 : 2.6)) % TAU;
        creature.trail(dt, still ? 0 : Math.sin(wag) * (keen ? 0.42 : 0.3) * (1 - tuck));
      }

      /* Its light: the accent of what is in focus, brighter for it; a slow pulse over what it shows. */
      let level = 1.25 + 0.2 * tuck;
      if (item !== null) {
        setAccent(item.card?.accent ?? (ctx.state.zone ? zoneById(ctx.state.zone).color : null));
        level = 1.8;
      } else {
        setAccent(null);
        if (mode === 'guide') level = 1.45 + 0.3 * Math.sin(elapsed * 4.5);
      }
      tint.lerp(tintGoal, toward(7, dt));
      shine += (level - shine) * toward(6, dt);
      if (kick > 0) kick = Math.max(0, kick - dt * 1.3);
      creature.light(tint, shine + kick * 0.5);

      /* Its voice. */
      if (owedKind !== null && pop >= 1) {
        const kind = owedKind;
        owedKind = null;
        cheer(kind, owedNotes);
      }
      if (hello > 0 && started) {
        hello -= dt;
        if (hello <= 0) {
          hello = -1;
          stored.met = true;
          save(stored);
          events.emit('ui:notice', { text: `${COMPANION_NAME} is tagging along. The pause menu can send it home.` });
          cheer('spark', HELLO);
        }
      }
      creature.stepEmote(dt, ctx.camera.quaternion, still);
    },

    dispose() {
      for (const stop of off) stop();
      creature.dispose();
    },
  };
}

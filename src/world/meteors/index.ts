/**
 * METEOR SHOWERS: every few minutes of free driving outside the places of a world that has
 * them, the sky falls, shakes the ground, throws the rover and leaves craters it can drive into.
 * One kit for every such world; each pack installs it with its own table
 * (src/worlds/<id>/showers.ts) and what it knows of its own ground.
 *
 * WHAT IS SEEN, from the first streak to the last dust (the Moon's times; a shower's clock runs
 * with the physics and stops with a pause):
 *   0 s      streaks begin to cross the sky ahead of the camera, all going one way, quicker and
 *            quicker; a bass note under two plucked ones; the readout comes up
 *   6 s on   small rocks: a thin streak down the shower's heading, a flash, a puff, a patter
 *   9 s      the first big one is MARKED, 14 m from where the rover will be when it lands: a
 *            ring of light on the ground and a column over it, with a ping from that spot;
 *            0.6 s later its streak appears; 2.2 s after the mark it lands
 *   landing  loose things round it are thrown, the crater is dug (the terrain's own ground:
 *            `TerrainWorldApi.dig`), the meteorite is left in it and up to three stones are
 *            thrown out; the sky flashes, a fan of dust goes up, a ring of dust runs out along
 *            the ground at 60 m/s, and as that ring reaches the rover the rover is thrown and
 *            the camera shakes (./force.ts; the law is ./plan.ts)
 *   then     two or three big ones in all, small ones between; 6 s after the last the streaks
 *            have thinned to nothing: three falling notes and "The shower has passed."
 *
 * PLAYED, NOT SHOWN. Nothing here holds the rover, takes the view, locks a control or covers
 * the HUD, and nothing is bound to any control: it is played by driving. Away from a ring for
 * a lurch, towards it for more. A rover that turns into a lit ring is thrown, nothing more.
 *
 * WHEN (meteors.md 2.7). A wait runs down in FREE time only: the rover on this world, not
 * stowed, held, weightless or afloat; no cinematic, quick trip, photo, scripted view or run;
 * nothing a ship or the rover's own flight has (`ctx.flight.busy`); no card in focus (an offer
 * that rides with the rover is no card: `yields`); 20 s since the rover was last placed;
 * inside the world's radius; wheels not off the ground for more than 3 s. A shower begins when
 * the wait is out AND the time has been free for 8 s AND the rover is 5 m outside every
 * place's disc AND the pool holds one big site; with none for a minute of free time it begins
 * anyway, as small rocks and flashes beyond the horizon. If the time stops being free while
 * one is on it SUBSIDES: nothing more is marked, what is marked lands, six seconds later it is
 * over, without a word. A change of world, a flight, a curtain, a cinematic, the rover placed
 * or carried or stowed: it is SETTLED at once, everything put away.
 * `?meteors=0`: none. `?meteors=now`: every wait and the patience are 5 s. `?craters=0`: the
 * showers dig nothing and leave no stones.
 *
 * WHERE: ./sites.ts. Never within 12 m of a rover that stands or holds its line, never on the
 * line it is driving, never within 20 m of a place, never under anything that stands or grows
 * (the pebbles on a bowl's ground go down with it).
 *
 * THE RULES IT KEEPS.
 *  - The Moon's pack is built BEFORE the rover, the rig and the audio (main.ts). Nothing in
 *    `createMeteorShower`, or in what it constructs, reads `ctx.rover`, `ctx.cameraRig` or
 *    `ctx.audio`: they are read in `fixedUpdate` and `update` only, the rover behind a guard.
 *  - In the landing's fixed step, in this order: the blast's loose bodies, `terrain.dig` (the
 *    pebbles on its ground noted before it and laid on the new ground after it), the stones.
 *    (`dig` puts back to sleep what was asleep when it was called.)
 *  - A dig that is refused, or two that take over 8 ms, switch digging off for the visit
 *    (`why: 'dig'`): the showers go on without. At most `def.dig` craters a visit; after that
 *    the big rocks fall beyond the horizon.
 *  - Every way out goes through `settle`: the batch cleared, the blasts dropped, the readout
 *    taken away, the search's serial bumped so a stale one does nothing. Nothing is ever held,
 *    stowed or made weightless here. The push is world-tagged and removed in `dispose`.
 *  - Nothing is allocated per frame or per step; every string of the readout is from a table.
 *  - `fixedUpdate` and `update` cannot throw: a fault settles the shower, is logged once and
 *    is recorded among the game's failures.
 *
 * WHAT IT COSTS. One draw call while a shower is on (./look.ts), none otherwise; no collider;
 * at rest a dozen flags and one subtraction a step. A dig is the terrain's (a few milliseconds,
 * three times a shower). The stones are instances of a mesh the world draws already. What a
 * landing sends over is the world's own to draw, as when the rover rams it: the fallen part of
 * a lamp post is a mesh of its own (and its shadow) until it is put back, so a landing sends
 * over two pieces at the most (BLAST.toppled): twelve draw calls a shower beside a road, where
 * the Moon's busiest view has thirty to spare.
 *
 * DEBUG: `window.__zemanister.systems['moon:meteors'].debug`, `['mercury:meteors'].debug`
 * (see `MeteorDebug`): the phase, the wait and why it is not running, the rocks in hand, what
 * the last landing did, the pool of sites and what every spot tried failed by (`sites.failed`),
 * `kick` (the law), `test` and `find` (the rules), `start`, `strike`, `quiet`, `settle`,
 * `forget`.
 *
 * Reckoned, not driven: nobody has seen a shower, been thrown by one or driven into its crater.
 */
import { WORLDS } from '../../config';
import { FRESH, freshReach, freshShape, type FreshCrater, type ShowerDef } from '../../contract/meteors';
import type { AudioSystem, GameContext, GameEvents, RoverSystem, System } from '../../types';
import { TUNING } from '../../vehicle/tuning';
import type { Fence } from '../life/fence';
import type { PlantLayers } from '../life/plants';
import type { Furniture } from '../scatter/furniture';
import { terrainStats } from '../terrain';
import { clearFresh, freshStatus, tellFresh } from '../terrain/fresh';
import { createRandom, type Random } from '../terrain/noise';
import { createMeteorForce } from './force';
import { createMeteorLook } from './look';
import { AIM, BLAST, COUNTS, LANDED, METEORS, METRES, OF, PASSED, ROCKS_MOST, SECONDS, STAYED, WORDS, createRock, fallFrom, fallSpeed, fallTime, kick, markTime, schedule, share, type Rock } from './plan';
import { createSites, type SiteStats } from './sites';
import { createStones, type StoneSlots } from './stones';

export { slotsNamed } from './stones';
export type { StoneSlots } from './stones';

/** What a world's pack hands its showers. */
export interface MeteorDeps {
  /** The world's one fence: where its life may stand is where a crater may not be dug under it. */
  readonly fence: Fence;
  readonly plants: PlantLayers | null;
  /** Names of the instanced meshes of small things with no collider (pebbles): what lies on a bowl's ground goes down with it. */
  readonly clutter: readonly string[];
  /** What breaks when rammed on the open ground: a big landing sends over the nearest two of what stands within 16 m. */
  readonly furniture: readonly Furniture[];
  /** The pack's own say on where a crater of `reach` may lie, and where a stone may be thrown to. */
  where?(x: number, z: number, reach: number): boolean;
  /** The spare instances of the world's own loose-stone mesh: asked at the first landing that digs. Left out: a landing leaves no stones. */
  stones?(): StoneSlots | null;
}

export type MeteorPhase = 'idle' | 'warning' | 'falling' | 'passing';

export interface MeteorDebug {
  readonly phase: MeteorPhase;
  /** Seconds of free time left before the next shower; the shower's clock while one is on. */
  readonly wait: number;
  readonly clock: number;
  /** Is the wait running, and if not, the first reason: 'run', 'focus', 'place', 'placed', 'held', 'stowed', 'afloat', 'air', 'edge', 'flight', 'transit', 'cinematic', 'scripted', 'photo', 'ground' (no site to be had), 'dig' (digging switched itself off), 'off'. */
  readonly free: boolean;
  readonly why: string;
  /** This visit: showers begun, rocks landed, craters dug; and the ground's own list. */
  readonly showers: number;
  readonly landed: number;
  readonly dug: number;
  readonly fresh: readonly FreshCrater[];
  readonly storage: 'ok' | 'full' | 'blocked' | 'off';
  /** Where the rover will be when a rock marked now lands, if it holds its line. */
  readonly ahead: { readonly x: number; readonly z: number };
  /** The rocks of the shower in hand, or of the last one that ended by itself: live objects. None once a shower is put away at once (a placement, a flight): what was marked then will not land. `aimed`: metres from `ahead` when it was marked. `plane`: what its ring stands on (the height at its centre and the two slopes). */
  readonly rocks: readonly Readonly<Rock>[];
  /** The last landing: where, what it dug, how far the rover was and whether the camera had the spot in frame, the acceleration the rover was given at its height (m/s², outward and upward), the shake asked for, what was thrown and knocked over, the stones left, the pebbles that went down with the ground, what the dig cost, how many sleepers it noted. */
  readonly last: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly big: boolean;
    readonly dug: boolean;
    readonly radius: number;
    readonly depth: number;
    readonly distance: number;
    readonly seen: boolean;
    readonly out: number;
    readonly up: number;
    readonly shake: number;
    readonly bodies: number;
    readonly broken: number;
    readonly stones: number;
    readonly pebbles: number;
    readonly digMs: number;
    readonly tiles: number;
    readonly hushed: number;
  };
  /** The pool: sites in hand, spots tried and passed by the last search, its milliseconds, the pebble meshes found, the plants in the snapshot, and `failed`: every spot tried in this visit by the first rule that failed it ('passed': none did). */
  readonly sites: Readonly<SiteStats>;
  /** The stones lying about, and the slots there are (0 until the first landing that digs). */
  readonly stones: { readonly live: number; readonly capacity: number };
  /** The batch: quads alive, its capacity, whether it is drawn. */
  readonly look: { readonly alive: number; readonly capacity: number; readonly drawn: boolean };
  /** The law, for a check to hold the rover's motion against: the acceleration at a distance (m/s², outward, and upward as the greater of the blast's and the tremor's) and how long the blast lasts (s). */
  kick(distance: number, big: boolean): { out: number; up: number; seconds: number };
  /** Why a crater of `radius` may not land at (x, z): '' if it may, else the first rule that fails. */
  test(x: number, z: number, radius?: number): string;
  /** The nearest site to (x, z) that passes, within `search` metres; null if none. */
  find(x: number, z: number, search?: number): { x: number; z: number } | null;
  /** Begin a shower now, whatever the wait says. Still refused when not free (returns false; see `why`). `seed` fixes its rolls. */
  start(opts?: { seed?: number }): boolean;
  /** Mark and drop one rock at (x, z) now. The rules of where a rock may land hold, and the time must be free, unless `force`; the 12 m from the rover and from `ahead` and the lane's 10 m are never forced. A small one digs nothing. `radius`: the world's smallest by default, the one `test` and `find` judge. */
  strike(x: number, z: number, opts?: { big?: boolean; radius?: number; force?: boolean }): boolean;
  /** Hold the wait. */
  quiet(on: boolean): void;
  /** End what is on, at once. */
  settle(): void;
  /** Forget the kept craters of EVERY world, as a clear of the records does (the grounds in hand keep theirs until they are next built). */
  forget(): void;
}

export type MeteorShower = System & { readonly debug: MeteorDebug };

const ALERT_LOW = { voice: 'bass', duration: 1.6 } as const;
const ALERT_ONE = { voice: 'pluck' } as const;
const ALERT_TWO = { voice: 'pluck', delay: 0.14 } as const;
const CLEAR_ONE = { voice: 'chime', volume: 0.5 } as const;
const CLEAR_TWO = { voice: 'chime', volume: 0.5, delay: 0.25 } as const;
const CLEAR_THREE = { voice: 'chime', volume: 0.5, delay: 0.5 } as const;
/** A rock beyond the horizon: low and late. */
const FAR_THUMP = { volume: 0.5, rate: 0.6 } as const;
/** The far thumps that can be waiting at once. */
const THUMPS = 4;
/** The sky is lit by a landing for this long, seconds. */
const FLASH = 0.3;

/** To the centimetre: what is dug is exactly what is kept (terrain/fresh.ts keeps centimetres). */
const cm = (value: number): number => Math.round(value * 100) / 100;

export function createMeteorShower(ctx: GameContext, def: Readonly<ShowerDef>, deps: MeteorDeps): MeteorShower {
  const world = WORLDS[def.world];
  const ground = ctx.terrain.of(def.world);
  const [cx, cz] = world.center;
  const calm = ctx.reducedMotion;
  const mode = ctx.params.get('meteors');
  const off = mode === '0';
  const now = mode === 'now';
  /** `?craters=0`: the showers dig nothing and leave no stones. */
  const noCraters = ctx.params.get('craters') === '0';
  const boost = world.feel.boostSpeed ?? TUNING.drive.boostSpeed;
  const T = markTime(calm);
  const fall = fallTime(calm);
  const fallen = fallSpeed(calm) * fall;
  const patience = now ? METEORS.now : METEORS.patience;
  const label = `${def.world}:meteors:sites`;
  const readoutId = `${def.world}:meteors`;

  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const audioOf = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const notice = (text: string): void => ctx.events.emit('ui:notice', { text });
  const pickWait = (range: readonly [number, number]): number => (now ? METEORS.now : range[0] + Math.random() * (range[1] - range[0]));

  /* ------------------------------------------------------------ the parts */

  const look = createMeteorLook(ctx, def);
  const sites = createSites(ctx, def, { fence: deps.fence, plants: deps.plants, clutter: deps.clutter, where: deps.where });
  const stones = createStones(ctx, { fence: deps.fence, where: deps.where, slots: deps.stones });

  /* ------------------------------------------------------------ the state */

  let phase: MeteorPhase = 'idle';
  /** Seconds of free time to the next shower; the shower's own clock. */
  let wait = pickWait(def.first);
  let clock = 0;
  /** Seconds the time has been free without a break; since the rover was last placed; the wheels have been off the ground; the wait has been out with no ground for a big rock. */
  let freeFor = 0;
  let sincePlaced = 0;
  let airFor = 0;
  let noGround = 0;
  /** Why a shower that is due has not begun: 'place', 'ground' or ''. */
  let held = '';
  let quiet = false;
  /** Digging has switched itself off for the visit. */
  let digOff = false;
  let slowDigs = 0;
  let showers = 0;
  let landed = 0;
  let dugVisit = 0;
  let faulted = false;

  /** The shower in hand. */
  const rocks: Rock[] = Array.from({ length: ROCKS_MOST }, createRock);
  /** The same rocks, as many as the shower has: what the debug shows. */
  const shown: Rock[] = [];
  let count = 0;
  let roll: Random = Math.random;
  /** The bearing its rocks travel towards, radians. */
  let heading = 0;
  let bigTotal = 0;
  let bigSeen = 0;
  /** Big rocks of this shower that found ground and were marked (`bigSeen` also counts those that fell beyond the horizon: it is what the readout shows). */
  let bigMarked = 0;
  let dugShower = 0;
  let subsiding = false;
  /** One rock put down by hand (`debug.strike`): no alert, no closing word, and the wait is as it was. */
  let byHand = false;
  let endAt = Infinity;
  let toldNear = false;
  let streakIn = 0;
  const thumps = new Float32Array(THUMPS);
  let thumpCount = 0;

  /** The search for ground: one job at a time, known by its number. */
  let serial = 0;
  let searching = false;
  let searchIn = 0;
  /** The big rock whose own search (just before its mark) has been started: its place among the rocks. */
  let searchedFor = -1;

  const last = { x: 0, y: 0, z: 0, big: false, dug: false, radius: 0, depth: 0, distance: 0, seen: false, stones: 0, pebbles: 0, digMs: 0, tiles: 0, hushed: 0 };
  const crater: FreshCrater = { x: 0, z: 0, radius: 0, depth: 0, rim: 0 };
  const from = { x: 0, y: 0, z: 0 };
  const pingAt = { x: 0, y: 0, z: 0 };
  const ping = { at: pingAt, rate: 1.3, volume: 0.7 };
  const strikeAt = { x: 0, y: 0, z: 0 };
  const strike = { volume: 1, at: strikeAt };

  /* ----------------------------------------------------------- the readout */

  const first = { label: '', value: '' };
  const second = { label: '', value: '' };
  const one = [first];
  const two = [first, second];
  const readout: GameEvents['ui:readout'] & { note: string; say: string } = { id: readoutId, title: WORDS.title, cells: one, note: '', say: WORDS.say };
  /** What takes the readout away at once. */
  const none: GameEvents['ui:readout'] = { id: readoutId, title: WORDS.title, cells: [] };
  let readoutUp = false;
  const unshow = (): void => {
    if (!readoutUp) return;
    readoutUp = false;
    ctx.events.emit('ui:readout', none);
  };

  /* -------------------------------------------------------------- the force */

  const force = createMeteorForce(ctx, def, {
    furniture: deps.furniture,
    reached(distance, big, direct) {
      if (!big) return;
      // So that a visitor who cannot see it knows why the rover moved: once a shower, never over a run.
      if (!direct && !toldNear && distance <= METEORS.told && ctx.activities.current === null) {
        toldNear = true;
        notice(LANDED[Math.round(distance)]);
      }
      // A phone buzzes, as its buttons do: only after a gesture, never with reduced motion.
      if (!calm && distance <= METEORS.buzz && ctx.input?.lastDevice === 'touch' && typeof navigator.vibrate === 'function' && navigator.userActivation?.hasBeenActive) {
        navigator.vibrate(METEORS.buzzMs);
      }
    },
  });

  /* ------------------------------------------------------------ what holds */

  /** Why this is not free time; '' when it is. (Only asked while the rover is on this world.) */
  const why = (rover: RoverSystem): string => {
    if (off || quiet) return 'off';
    if (rover.stowed) return 'stowed';
    // Aboard a ship, on its lift or ramp, choosing, in a trip, or flying itself.
    if (ctx.flight?.busy || ctx.worlds.travelling) return 'flight';
    if (ctx.state.transit) return 'transit';
    if (ctx.state.cinematic) return 'cinematic';
    if (ctx.state.photo) return 'photo';
    if (ctx.cameraRig?.scripted) return 'scripted';
    if (ctx.activities.current !== null) return 'run';
    // An offer that rides with the rover is not a card being read.
    const focused = ctx.interactions.focused;
    if (!(focused === null || focused.yields === true)) return 'focus';
    if (rover.held) return 'held';
    if (rover.weightless || rover.swimming) return 'afloat';
    if (!ctx.state.started || sincePlaced < METEORS.settle) return 'placed';
    // Out over the edge, on its way round, nothing is marked.
    if (!(Math.hypot(rover.position.x - cx, rover.position.z - cz) <= world.radius)) return 'edge';
    // A rover that has left the ground for good is somebody else's.
    if (airFor > METEORS.air) return 'air';
    return '';
  };

  /* ------------------------------------------------------ beginning, ending */

  /** Put a shower away at once: nothing drawn, pushed, shown or searched for. The wait is drawn afresh. */
  const settle = (): void => {
    // (A search in flight does nothing more, shower or not.)
    serial++;
    searching = false;
    if (phase === 'idle') return;
    phase = 'idle';
    subsiding = false;
    thumpCount = 0;
    // Its rocks are no shower's any more: one that was marked will not land, and the debug must not show it as marked.
    count = 0;
    shown.length = 0;
    look.clear();
    force.clear();
    unshow();
    if (!byHand) wait = pickWait(def.every);
    byHand = false;
    freeFor = 0;
    noGround = 0;
    held = '';
  };

  /** The time is no longer free (a run's countdown, a card, a scripted view): nothing more is marked, what is marked lands, and it is over without a word. */
  const subside = (): void => {
    subsiding = true;
    let until = clock;
    for (let i = 0; i < count; i++) {
      const rock = rocks[i];
      if (rock.state === 'due') rock.state = 'far';
      else if (rock.state === 'marked' || rock.state === 'falling') until = Math.max(until, rock.lands);
    }
    phase = 'passing';
    endAt = until + METEORS.subside;
    unshow();
  };

  /** A shower begins: the streaks, the alert, the rocks laid out. */
  const begin = (seed?: number): void => {
    roll = createRandom(seed ?? Math.floor(Math.random() * 0xffffffff));
    count = schedule(def, roll, rocks);
    shown.length = 0;
    bigTotal = 0;
    for (let i = 0; i < count; i++) {
      shown.push(rocks[i]);
      if (rocks[i].big) bigTotal++;
    }
    heading = roll() * Math.PI * 2;
    phase = 'warning';
    clock = 0;
    bigSeen = 0;
    bigMarked = 0;
    dugShower = 0;
    subsiding = false;
    byHand = false;
    endAt = Infinity;
    toldNear = false;
    streakIn = 0;
    thumpCount = 0;
    searchedFor = -1;
    noGround = 0;
    held = '';
    showers++;
    const audio = audioOf();
    audio?.tone(8, ALERT_LOW);
    audio?.tone(16, ALERT_ONE);
    audio?.tone(13, ALERT_TWO);
  };

  /** The shower is over by itself. */
  const end = (): void => {
    const said = !subsiding && !byHand && ctx.activities.current === null;
    const dug = dugShower;
    phase = 'idle';
    subsiding = false;
    unshow();
    if (!byHand) wait = pickWait(def.every);
    byHand = false;
    freeFor = 0;
    if (!said) return;
    // Once a browser, with the first crater that was really kept, the closing line says so too: in the SAME notice (a second would replace the first unread).
    const stays = dug > 0 && !noCraters && tellFresh();
    notice((stays ? STAYED : PASSED)[Math.min(dug, PASSED.length - 1)]);
    const audio = audioOf();
    audio?.tone(17, CLEAR_ONE);
    audio?.tone(15, CLEAR_TWO);
    audio?.tone(13, CLEAR_THREE);
  };

  /* --------------------------------------------------------------- the search */

  /** Start a search round (ax, az), in the background's own time. A search in flight is given up for it. */
  const startSearch = (ax: number, az: number): void => {
    const mine = ++serial;
    searching = true;
    searchIn = AIM.every;
    void ctx.stream.run(sites.search(() => serial === mine, ax, az, Math.random), { world: def.world, label }).then(() => {
      if (serial === mine) searching = false;
    });
  };

  /** While a shower is armed or on: a search every AIM.every seconds round where the rover will be, and one just before each big rock is marked. */
  const lookForGround = (rover: RoverSystem, dt: number): void => {
    searchIn -= dt;
    if (phase !== 'idle') {
      for (let i = searchedFor + 1; i < count; i++) {
        const rock = rocks[i];
        if (!rock.big || rock.state !== 'due') continue;
        const before = rock.lands - T - clock;
        if (before > AIM.before) break;
        // Round the `ahead` of that mark: where the rover will be when a rock marked then lands.
        searchedFor = i;
        const run = Math.hypot(rover.velocity.x, rover.velocity.z) * Math.max(0, before);
        startSearch(sites.line.aheadX + sites.line.dirX * run, sites.line.aheadZ + sites.line.dirZ * run);
        return;
      }
    }
    if (searching || searchIn > 0) return;
    startSearch(sites.line.aheadX, sites.line.aheadZ);
  };

  /* ---------------------------------------------------------------- the rocks */

  /** A rock that found no ground, or that the ground has had enough of: a flash beyond the horizon, and a low thump after it. */
  const goFar = (rock: Rock): void => {
    rock.state = 'far';
    bigSeen++;
    look.far(heading);
    if (thumpCount < THUMPS) thumps[thumpCount++] = clock + METEORS.farAfter;
  };

  /** Its streak appears: down the shower's heading, to land when its time comes. */
  const launch = (rock: Rock): void => {
    const lo = (METEORS.elevation[0] * Math.PI) / 180;
    const hi = (METEORS.elevation[1] * Math.PI) / 180;
    fallFrom(rock.x, rock.y, rock.z, heading, lo + roll() * (hi - lo), fallen, from);
    const seconds = Math.max(0.05, rock.lands - clock);
    look.streak(from.x, from.y, from.z, (rock.x - from.x) / seconds, (rock.y - from.y) / seconds, (rock.z - from.z) / seconds, seconds, rock.big);
    rock.state = 'falling';
  };

  /** A big rock is marked where it will land: the ring, the column, the ping. */
  const mark = (rock: Rock): void => {
    const shape = freshShape(rock.radius, roll(), roll());
    rock.x = cm(rock.x);
    rock.z = cm(rock.z);
    rock.radius = cm(rock.radius);
    rock.depth = cm(shape.depth);
    rock.rim = cm(shape.rim);
    rock.lands = clock + T;
    rock.state = 'marked';
    bigSeen++;
    bigMarked++;
    // The plane the ring is laid on, lifted clear of every sample of the ground it closes over.
    const slope = Math.hypot(rock.plane.sx, 1, rock.plane.sz);
    look.mark(rock.x, rock.plane.y + rock.lift, rock.z, -rock.plane.sx / slope, 1 / slope, -rock.plane.sz / slope, rock.radius, T);
    pingAt.x = rock.x;
    pingAt.y = rock.plane.y;
    pingAt.z = rock.z;
    audioOf()?.play('ping', ping);
  };

  /** May the ground be dug now? Not once it has had its share for the visit (`def.dig`), by whoever's hand. */
  const digging = (): boolean => !noCraters && !digOff && ground.dig !== undefined && dugVisit < def.dig;

  /** A rock lands. In this order: what lies loose is thrown, the crater is dug, the stones are left; then the picture, the sky and the sound. */
  const land = (rock: Rock, rover: RoverSystem): void => {
    const big = rock.big;
    const p = rover.position;
    const distance = Math.hypot(p.x - rock.x, p.z - rock.z);
    const direct = big && distance < rock.radius + BLAST.direct.lip;
    const y = ctx.terrain.heightAt(rock.x, rock.z);
    force.blast(rock.x, y, rock.z, big, direct, rover);

    let dug = false;
    let ms = 0;
    let laid = 0;
    if (big && digging() && ground.dig) {
      crater.x = rock.x;
      crater.z = rock.z;
      crater.radius = rock.radius;
      crater.depth = rock.depth;
      crater.rim = rock.rim;
      // The pebbles on the ground it changes: where they lie now, and after it down (or up) with that ground.
      sites.notePebbles(rock.x, rock.z, freshReach(rock.radius));
      const began = performance.now();
      dug = ground.dig(crater);
      ms = performance.now() - began;
      if (dug) laid = sites.layPebbles();
      if (!dug) {
        // Refused, or the new shape could not be made: the showers go on without craters.
        digOff = true;
        console.warn(`[zemanister] ${def.world}: a meteor's crater could not be dug: the showers of this visit leave none`);
      } else {
        dugVisit++;
        dugShower++;
        if (ms > METEORS.digSlow && ++slowDigs >= 2) digOff = true;
      }
    }
    const left = dug ? stones.leave(rock.x, rock.z, rock.radius, rover, roll) : 0;

    look.burst(rock.x, y, rock.z, big, rock.radius, ctx.terrain.heightAt(rock.x, rock.z));
    ctx.sky?.flash((big ? BLAST.big.flash : BLAST.small.flash) * share(distance, big), FLASH);
    strikeAt.x = rock.x;
    strikeAt.y = y;
    strikeAt.z = rock.z;
    strike.volume = big ? 1 : 0.45;
    audioOf()?.play('strike', strike);

    rock.state = 'landed';
    landed++;
    last.x = rock.x;
    last.y = y;
    last.z = rock.z;
    last.big = big;
    last.dug = dug;
    last.radius = rock.radius;
    last.depth = dug ? rock.depth : 0;
    last.distance = distance;
    last.seen = sites.seen(rock.x, rock.z, ctx.camera);
    last.stones = left;
    last.pebbles = laid;
    last.digMs = ms;
    last.tiles = 0;
    last.hushed = 0;
    if (dug) {
      // What the terrain says of its own part (an array made once a dig, not a frame).
      const stats = terrainStats().find((entry) => entry.world === def.world);
      last.tiles = stats?.digTiles ?? 0;
      last.hushed = stats?.hushed ?? 0;
    }
    if (direct && ctx.activities.current === null) notice(WORDS.direct);
  };

  /** One fixed step of a shower that is on. */
  const advance = (rover: RoverSystem, dt: number): void => {
    clock += dt;
    // Streaks across the sky, quickening through the warning; none once it gives way or passes.
    if (!subsiding && !byHand && phase !== 'passing') {
      streakIn -= dt;
      if (streakIn <= 0) {
        look.sky(ctx.camera, heading);
        streakIn = calm ? METEORS.streaks.calm : METEORS.streaks.from + (METEORS.streaks.to - METEORS.streaks.from) * Math.min(1, clock / METEORS.warn);
      }
    }
    if (!subsiding && !byHand) lookForGround(rover, dt);
    for (let i = thumpCount - 1; i >= 0; i--) {
      if (clock < thumps[i]) continue;
      audioOf()?.play('strike', FAR_THUMP);
      thumps[i] = thumps[--thumpCount];
    }

    let open = 0;
    for (let i = 0; i < count; i++) {
      const rock = rocks[i];
      if (rock.state === 'due' && clock >= rock.lands - (rock.big ? T : fall)) {
        // The first big rock to find ground is the shower's first: aimed AIM.first from `ahead`, whichever of them it is (the one before may have fallen beyond the horizon).
        const firstBig = rock.big && bigMarked === 0;
        if (firstBig) rock.target = AIM.first;
        if (!rock.big) {
          // A small one: any spot that will do, or none at all.
          if (sites.pick(rock, false, rover, ctx.camera, roll)) {
            rock.lands = clock + fall;
            launch(rock);
          } else rock.state = 'far';
        } else if (dugVisit >= def.dig && !noCraters && !digOff) {
          // The ground has had its share for this visit: the show goes on beyond the horizon, the ground is left alone.
          goFar(rock);
        } else if (sites.pick(rock, firstBig, rover, ctx.camera, roll)) {
          mark(rock);
        } else {
          // No ground for it: it waits, and every rock after it waits with it (the gaps are kept).
          rock.waited += dt;
          for (let j = i; j < count; j++) rocks[j].lands += dt;
          if (rock.waited >= METEORS.wait) goFar(rock);
        }
      }
      if (rock.state === 'marked' && clock >= rock.lands - fall) launch(rock);
      if (rock.state === 'falling' && clock >= rock.lands) land(rock, rover);
      if (rock.state !== 'landed' && rock.state !== 'far') open++;
    }

    if (phase === 'warning' && (open === 0 || clock >= rocks[0].lands)) phase = 'falling';
    if (phase === 'falling' && open === 0) {
      phase = 'passing';
      endAt = clock + METEORS.tail;
    }
    if (phase === 'passing' && open === 0 && clock >= endAt) end();
  };

  /** One fixed step with no shower on: the wait, the arming, and whether one begins. */
  const idle = (rover: RoverSystem, reason: string, dt: number): void => {
    freeFor = reason === '' ? freeFor + dt : 0;
    held = '';
    if (reason !== '') return;
    if (wait > 0) wait = Math.max(0, wait - dt);
    // Armed: the search for ground goes on round where the rover is heading.
    if (wait > METEORS.arm) return;
    sites.track(rover, dt, T, boost);
    // (No ground is looked for from inside a place: no shower begins there, however long the rover is parked.)
    const inPlace = sites.placeGap(rover.position.x, rover.position.z) < METEORS.placeGap;
    if (!inPlace) lookForGround(rover, dt);
    if (wait > 0) return;
    if (inPlace) {
      held = 'place';
      return;
    }
    if (freeFor < METEORS.calm) return;
    if (sites.stats.big > 0) {
      begin();
      return;
    }
    // No ground for a big rock round here: after a minute of it the sky falls anyway.
    held = 'ground';
    noGround += dt;
    if (noGround >= patience) begin();
  };

  const step = (rover: RoverSystem, dt: number): void => {
    force.step(dt, rover);
    sincePlaced += dt;
    airFor = rover.grounded ? 0 : airFor + dt;
    const reason = why(rover);
    if (phase === 'idle') {
      idle(rover, reason, dt);
      return;
    }
    // The rover is somebody else's, or put away: the shower is not for them.
    if (reason === 'stowed' || reason === 'flight' || reason === 'transit' || reason === 'cinematic') {
      settle();
      return;
    }
    // (A rock put down by hand was asked for whatever the time was.)
    if (reason !== '' && !subsiding && !byHand) subside();
    sites.track(rover, dt, T, boost);
    advance(rover, dt);
  };

  /** Something threw in the loop: the shower is put away, and it is said once. */
  const fault = (where: string, err: unknown): void => {
    try {
      settle();
    } catch {
      phase = 'idle';
    }
    if (faulted) return;
    faulted = true;
    console.error(`[zemanister] ${def.world}: the meteors failed in ${where}`, err);
    (window as unknown as { __zemanister?: { failures?: string[] } }).__zemanister?.failures?.push(`${def.world}:meteors: ${err instanceof Error ? err.message : String(err)}`);
  };

  /** The rover was put somewhere, or carried round its world: whatever is on is put away, and where it has been means nothing. */
  const placed = (): void => {
    if (ctx.worlds.current.id !== def.world) return;
    settle();
    sites.reset();
    airFor = 0;
  };

  const offs = [
    ctx.events.on('world:change', ({ from: left, to }) => {
      if (left === def.world) settle();
      if (to !== def.world) return;
      // A new arrival: the first wait, from the top.
      wait = pickWait(def.first);
      sincePlaced = 0;
      freeFor = 0;
      noGround = 0;
      airFor = 0;
      sites.reset();
    }),
    ctx.events.on('rover:teleport', () => {
      placed();
      if (ctx.worlds.current.id === def.world) sincePlaced = 0;
    }),
    ctx.events.on('rover:respawn', () => {
      placed();
      if (ctx.worlds.current.id === def.world) sincePlaced = 0;
    }),
    // Carried round its world, or by a ship: not a placement, but what was only marked is dropped.
    ctx.events.on('rover:shift', placed),
  ];

  /** The nearest ring of light that is lit, for the readout: metres from the rover, and whether the rover is too close to it. */
  let ringNear = Infinity;
  let ringClose = false;
  const rings = (rover: RoverSystem): void => {
    ringNear = Infinity;
    ringClose = false;
    for (let i = 0; i < count; i++) {
      const rock = rocks[i];
      if (!rock.big || (rock.state !== 'marked' && rock.state !== 'falling')) continue;
      const d = Math.hypot(rover.position.x - rock.x, rover.position.z - rock.z);
      if (d < ringNear) ringNear = d;
      if (d < rock.radius + 6) ringClose = true;
    }
  };

  /** Feed the readout for the phase in hand. */
  const show = (rover: RoverSystem): void => {
    if (phase === 'warning') {
      first.label = WORDS.first;
      first.value = SECONDS[Math.min(SECONDS.length - 1, Math.max(1, Math.ceil(rocks[0].lands - clock)))];
      readout.cells = one;
      readout.note = WORDS.noteWarning;
    } else if (phase === 'falling') {
      rings(rover);
      const of = Math.min(OF.length - 1, bigTotal);
      first.label = WORDS.bigOnes;
      first.value = OF[of][Math.min(of, bigSeen)];
      second.label = WORDS.nearest;
      second.value = ringNear === Infinity ? WORDS.none : METRES[Math.min(METRES.length - 1, Math.round(ringNear))];
      readout.cells = two;
      readout.note = ringClose ? WORDS.noteClose : WORDS.noteFalling;
    } else {
      first.label = WORDS.craters;
      first.value = COUNTS[Math.min(COUNTS.length - 1, dugShower)];
      readout.cells = one;
      readout.note = WORDS.notePassing;
    }
    readoutUp = true;
    ctx.events.emit('ui:readout', readout);
  };

  /** Run a search to its end at once: for a check, which does not wait for the background. */
  const searchNow = (rover: RoverSystem): void => {
    sites.aim(rover, T, boost);
    const mine = ++serial;
    const job = sites.search(() => serial === mine, sites.line.aheadX, sites.line.aheadZ, Math.random);
    while (!job.next().done);
    // A search that was in flight is given up for this one and will not clear the flag itself.
    searching = false;
    searchIn = AIM.every;
  };

  const aheadNow = {
    get x() {
      const rover = roverOf();
      if (rover) sites.aim(rover, T, boost);
      return sites.line.aheadX;
    },
    get z() {
      return sites.line.aheadZ;
    },
  };
  const lastNow: MeteorDebug['last'] = {
    get x() {
      return last.x;
    },
    get y() {
      return last.y;
    },
    get z() {
      return last.z;
    },
    get big() {
      return last.big;
    },
    get dug() {
      return last.dug;
    },
    get radius() {
      return last.radius;
    },
    get depth() {
      return last.depth;
    },
    get distance() {
      return last.distance;
    },
    get seen() {
      return last.seen;
    },
    get out() {
      return force.felt.out;
    },
    get up() {
      return force.felt.up;
    },
    get shake() {
      return force.felt.shake;
    },
    get bodies() {
      return force.felt.bodies;
    },
    get broken() {
      return force.felt.broken;
    },
    get stones() {
      return last.stones;
    },
    get pebbles() {
      return last.pebbles;
    },
    get digMs() {
      return last.digMs;
    },
    get tiles() {
      return last.tiles;
    },
    get hushed() {
      return last.hushed;
    },
  };

  return {
    fixedUpdate(dt) {
      const rover = roverOf();
      if (!rover) return;
      try {
        step(rover, dt);
      } catch (err) {
        fault('fixedUpdate', err);
      }
    },

    update(dt) {
      try {
        look.update(dt);
        stones.update();
        if (phase === 'idle') return;
        const rover = roverOf();
        // Nothing over a run, nor for a rover somebody else has; a shower that gives way says nothing.
        if (!rover || subsiding || rover.stowed || ctx.state.cinematic || ctx.activities.current !== null || ctx.flight?.busy === true) {
          unshow();
          return;
        }
        show(rover);
      } catch (err) {
        fault('update', err);
      }
    },

    dispose() {
      settle();
      unshow();
      for (const stop of offs) stop();
      force.dispose();
      stones.dispose();
      look.dispose();
    },

    debug: {
      get phase() {
        return phase;
      },
      get wait() {
        return wait;
      },
      get clock() {
        return phase === 'idle' ? 0 : clock;
      },
      get free() {
        const rover = roverOf();
        return rover !== undefined && ctx.worlds.current.id === def.world && why(rover) === '';
      },
      get why() {
        const rover = roverOf();
        if (!rover || ctx.worlds.current.id !== def.world) return 'off';
        return why(rover) || held || (digOff ? 'dig' : '');
      },
      get showers() {
        return showers;
      },
      get landed() {
        return landed;
      },
      get dug() {
        return dugVisit;
      },
      get fresh() {
        return ground.fresh;
      },
      get storage() {
        return noCraters ? 'off' : freshStatus(def.world);
      },
      ahead: aheadNow,
      rocks: shown,
      last: lastNow,
      sites: sites.stats,
      stones: {
        get live() {
          return stones.live;
        },
        get capacity() {
          return stones.capacity;
        },
      },
      look: {
        get alive() {
          return look.alive;
        },
        get capacity() {
          return look.capacity;
        },
        get drawn() {
          return look.drawn;
        },
      },
      kick: (distance, big) => kick(distance, big, calm, { out: 0, up: 0, seconds: 0 }),
      test(x, z, radius = def.radius[0]) {
        const rover = roverOf();
        if (!rover) return 'off';
        sites.aim(rover, T, boost);
        return sites.test(x, z, radius, rover);
      },
      find(x, z, search = 40) {
        return sites.find(x, z, search, def.radius[0]);
      },
      start(opts) {
        const rover = roverOf();
        if (!rover || ctx.worlds.current.id !== def.world || phase !== 'idle') return false;
        if (why(rover) !== '') return false;
        if (sites.placeGap(rover.position.x, rover.position.z) < METEORS.placeGap) {
          held = 'place';
          return false;
        }
        // The ground round where the rover is heading, looked for at once.
        if (sites.stats.big === 0) searchNow(rover);
        else sites.aim(rover, T, boost);
        begin(opts?.seed);
        return true;
      },
      strike(x, z, opts) {
        const rover = roverOf();
        if (!rover || ctx.worlds.current.id !== def.world || rover.stowed) return false;
        const forced = opts?.force === true;
        const big = opts?.big !== false;
        const radius = Math.min(FRESH.radius[1], Math.max(FRESH.radius[0], opts?.radius ?? def.radius[0]));
        if (!forced && why(rover) !== '') return false;
        sites.aim(rover, T, boost);
        // Never forced: not on the rover, not where it will be, not on the line it is driving.
        if (sites.near(x, z, rover) !== '') return false;
        if (!forced && big && sites.test(x, z, radius, rover) !== '') return false;
        if (phase === 'idle') {
          // One rock by hand: no warning, no closing word, and the wait is as it was.
          count = 0;
          shown.length = 0;
          bigTotal = 0;
          bigSeen = 0;
          bigMarked = 0;
          dugShower = 0;
          clock = 0;
          subsiding = false;
          byHand = true;
          endAt = Infinity;
          toldNear = false;
          thumpCount = 0;
          roll = Math.random;
          heading = Math.random() * Math.PI * 2;
          phase = 'falling';
        }
        if (count >= ROCKS_MOST) return false;
        const rock = rocks[count++];
        shown.push(rock);
        rock.big = big;
        rock.radius = big ? radius : 0;
        rock.target = 0;
        rock.waited = 0;
        rock.depth = 0;
        rock.rim = 0;
        if (big) {
          bigTotal++;
          sites.lay(rock, x, z);
          mark(rock);
        } else {
          rock.x = x;
          rock.z = z;
          rock.y = ctx.terrain.heightAt(x, z);
          rock.aimed = Math.hypot(x - sites.line.aheadX, z - sites.line.aheadZ);
          rock.lands = clock + fall;
          launch(rock);
        }
        return true;
      },
      quiet(on) {
        quiet = on === true;
      },
      settle() {
        settle();
      },
      forget() {
        clearFresh();
      },
    },
  };
}

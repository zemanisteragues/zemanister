/**
 * HOLD AN ORBIT ('blackhole.orbit'): a minute round the hole, scored on how many orbits of it
 * were made. The second dare of this world, on the Safe Line east of the pier's head.
 *
 *   the pad      102 m out on bearing 165, 30 m to the right of whoever stands at the pier's
 *                head. "Start the orbit" puts the rover on the mark just inside the line, nose
 *                along it the way the disc turns, with a full boost tank, and counts down.
 *                From then to the run's end the pad is out of play and not drawn.
 *   the minute   from GO the rover rides light on its wheels (ORBIT TRIM, below) and going
 *                round is what holds it out of the hole. One lit blue ring on the disc is the
 *                nearest circle the present speed can hold: it tightens as the rover speeds
 *                up and comes out past it as it slows. The run panel shows the orbits made,
 *                the time left, and under them the radius and the speed to go round at there.
 *   the score    the angle the rover has gone round the hole since GO, in orbits, to a
 *                hundredth. Either way round: the sense is fixed by the first 0.2 rad, and
 *                after that only the furthest reached in that sense counts (driving back and
 *                forth earns nothing). Its rate is speed over radius, and a nearer circle also
 *                wants more speed: nearer scores more twice over, and every second held scores.
 *   the ends     the clock (60 s), the Safe Line crossed outward (0.6 m beyond it, as a dive),
 *                the lip. Each KEEPS what was made: a fall after forty seconds held is forty
 *                seconds held, and then the fall plays as hole.ts plays it. Under a tenth of
 *                an orbit is no result: "No orbit made", "Left the orbit", "Crossed the
 *                horizon". Also ended, with nothing kept: the reset key or a recall, a
 *                placement by somebody else and a rover gone weightless ("Left the orbit"),
 *                going aboard a ship or lifting off (the flight ends the run itself; the net
 *                here says "Went aboard"), a quick trip, another world, another run.
 *   again        for 45 s after a run "Orbit again" rides with the rover (not in a fall, in
 *                the tesseract, afloat or with a flight on; a rover gone weightless loses it
 *                for good: the wormhole's throat is seven seconds' drive from where a run can
 *                end). After a fall that took a run it is offered once the rover is back.
 *
 * WHY THE TRIM. On this world's own tyres nothing has to be balanced: they hold 15 m/s²
 * sideways and a circle round the hole never asks for more than 12.4, so a rover can circle
 * at any speed anywhere on the disc by steering alone, and a balance that was only a number on
 * the HUD would be a force that is not felt. So for the length of a run, and only then:
 *  1. SLICK TYRES. `rover.setGrip(0.3)` on every fixed step: the tyres hold 4.5 m/s² sideways
 *     (0.3 x slip 1.5 x gravity 10). A tyre has ONE budget for driving and for holding
 *     sideways: with the engine idling (flat out, or on boost at its top) the hold is whole;
 *     while the engine pulls hard it is less for a moment (a boost pressed on a held circle
 *     twitches the nose wide); and in a slide the engine gets next to none of it.
 *  2. NO LEVER. The two pulls act 0.2 m ahead of the centre of mass, which turns the nose
 *     inward: it was put there to make the pull felt on tyres that cancel it. On slick tyres
 *     the pull is felt whole, as a slide, and the lever would turn the nose harder than the
 *     tyres can answer inside about 43 m. So on its wheels the chassis is given the opposite
 *     of that torque, from the pushes as the rover itself last summed them (`rover.push`) and
 *     `TIDE.lever`: no number of theirs is copied.
 *  3. THE BOOST PUSHES THE ROVER ITSELF, 6 m/s² along its nose while the boost burns, fading
 *     out over the last 3.2 m/s under the boost's top speed: an impulse on the chassis, not a
 *     `RoverPush` (the whip hangs towards the sum of the pushes, and would hang forward while
 *     the rover speeds up). On slick tyres the wheels cannot deliver the boost in a slide, and
 *     without this the flame would burn and nothing would come of it. With it, "point the
 *     nose out and boost" is the way out of a slide, and the pad's card says so.
 * The pull itself is hole.ts's and tide.ts's, untouched; src/vehicle is not edited. Outside a
 * run the grip is 1, the lever whole and the boost the engine's alone: the dive's measured
 * numbers stand.
 *
 * THE HOLD LAW (orbit/law.ts; the ring, the line and the slip are one law). A rover going
 * round at radius r and speed v holds while pull(r) - v² / r is at most 4.5:
 *   radius        the least speed that holds
 *   69.9 m out    none: the tyres hold a rover at any speed
 *   65 m          6.8 m/s  (25 km/h)
 *   60 m          9.8      (36)
 *   55 m          12.3     (45)
 *   51.5 m        14.0     (50)   as near as flat out holds
 *   45 m          16.9     (61)   boost from 50 m in
 *   40 m          19.2     (70)
 *   34.4 m        22.0     (79)   the boost's top speed: the lip itself
 * What it does not cover is shown as it is: a rover that has STOPPED is kept by its parking
 * hold wherever the pull is 8 m/s² or less (outside 52.4 m) although the ring lies outside it,
 * so SLIPPING IN is said, and the ring pulses, only while the rover is inside its limit AND
 * its radius is falling: both go where a rover that slipped or drove in comes to a stand
 * (`ORBIT.slip.still`). The brake is no way to a stand ON A CIRCLE: it spends the tyres' one
 * budget, and under the speed the table names the slide gathers, while the parking hold takes
 * only a rover that coasts under 0.5 m/s. Driven: braked from 14 m/s on a circle at 64 m, the
 * rover slid in and was the hole's 8.2 s later. A rover comes to a stand inside the ring nose
 * to the hole, braking along its nose, where the brake has the budget to itself (reckoned, not
 * driven: check 5c of scripts/orbit.mjs drives it, and that nothing then says it slips).
 *
 * FROM A REPLICA, NOT DRIVEN IN THE GAME: every number of the run (orbit/plan.ts), the table
 * above and the medals (places.ts) come from the physics library run alone with the rover's
 * own wheel numbers. `grip`, `bite` and `jet` are the orchestrator's to set from driven runs
 * (scripts/orbit.mjs) before the owner drives; `debug.tune` tries values without a rebuild.
 *
 * NO CUT-SCENE. The count is the activity service's own, with the rover held on its mark; from
 * GO every control is live, the HUD is up and the view is the visitor's. One hint only: the
 * chase view rests 27 degrees over the rover for the run (written on every frame of it, and
 * given back once, and only if it is still this system's: the rig keeps one rest), and one
 * shake when a slide begins. The run panel is the one panel: no readout is fed.
 *
 * THE EAR. Within 12 m of its limit the two tuning tones sound quietly and beat at half a
 * hertz for every metre of margin: they are still on the ring and rough inside it.
 *
 * REDUCED MOTION. The physics and the score are everyone's. No rest hint, no shake, and the
 * ring does not pulse while the rover slips in: it is steady at its full width and strength.
 *
 * EVERY WAY OUT LEAVES NOTHING BEHIND (`settle`). The grip is set in one place (a step of a
 * run) and put back from the handlers of this run's finish and cancel, which every ending goes
 * through, by the net in `fixedUpdate` and in `dispose`: over half a second after a run that
 * ended with the rover driving on the disc, at once otherwise, and never on a rover that is on
 * another world (it has reset its grip itself). The boost's push is given only on a step of a
 * run. The pad is out of play (unlisted, and so not drawn) from the count to the run's end,
 * because its prompt reaches 1.6 m into the course: it is taken out in `start` and put back by
 * `settle`, and by the net of a fault. Nothing in `update` or `fixedUpdate` is let throw, and
 * no object or string is made in a run but the one line said at its end.
 *
 * Without the activity in the world's data this builds nothing and says so once. Without the
 * disc there is no ring (the run plays on the panel and the tones); without the hole the run
 * ends at the lip all the same and the world's own recall fetches the rover.
 *
 * DEBUG: `__zemanister.systems['blackhole:orbit'].debug` (there once the place is built:
 * `await __zemanister.ctx.worlds.site('blackhole:orbit').ensure()`): `start()`, `tune()`,
 * `phase`, `again`, `run` (live), `law`, `need(r)`, `limit(v)`, `ring`, `spots`, `ends`,
 * `rest`, `clock`, `words`.
 */
import * as THREE from 'three';
import { tunerHz, tunerTone } from '../../../audio/shared';
import { WORLDS } from '../../../config';
import { formatResult } from '../../../core/activities';
import type { ActivityDef, AudioSystem, CameraSystem, CardData, GameContext, Interactable, RoverSystem, System, WorldHost } from '../../../types';
import { TUNING } from '../../../vehicle/tuning';
import { createPropSet } from '../../../world/props';
import { FEEL } from '../feel';
import type { DiscSystem } from './disc';
import type { Hole } from './hole';
import { ACCENT, CENTER, CX, CZ, DISC, SAFE_LINE, WORLD, outsideRate, pullAt } from './layout';
import { makeLaw, statusOf } from './orbit/law';
import { AGAIN_ID, MARK, ORBIT, ORBITS, ORBIT_ID, PAD, SYSTEM_ID, WORDS, endedLine } from './orbit/plan';
import { TIDE, tideAt } from './tide';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const MASS = TUNING.mass;
/** The rover's top speed and its top speed on boost on this world, m/s: read as the rover reads them. */
const TOP = FEEL.topSpeed ?? TUNING.drive.topSpeed;
const BOOST_TOP = FEEL.boostSpeed ?? TUNING.drive.boostSpeed;
/**
 * The lip: a rover whose middle is inside this is the hole's. hole.ts begins its fall there
 * itself, from the rover's drawn place, and a run ends on the step that fall has begun
 * (`step`): this radius ends a run only where there is no hole system.
 */
const LIP = DISC.inner - 0.4;
/** Where the chase view rests in a run: one object, written to the rig on every frame of it. */
const REST = { pitch: ORBIT.rest * DEG } as const;
/** The station's tone of the ear's guide, Hz. */
const CARRIER_HZ = tunerHz(ORBIT.beat.tone);
/** How a run that was closed here ended, for `debug.ends.last` (a cancel shows its reason instead). */
const ENDED = { time: 'time up', line: 'over the line', hole: 'the hole took it' } as const;

/** The whole pull at a radius, m/s² towards the centre: the hole's own law and the tide's floor, as the two pushes give them. */
const pull = (radius: number): number => pullAt(radius) + tideAt(radius);
const clamp = (value: number, min: number, max: number): number => (value < min ? min : value > max ? max : value);

/** The place: the whole course and the pad beside it. Built in the background. */
export const ORBIT_SITE = { center: CENTER, radius: SAFE_LINE + 14 } as const;

export type OrbitPhase = 'idle' | 'countdown' | 'orbit';

/** The run as `debug.run` shows it: one object, written in place; the last run's numbers stand after it ends. */
interface OrbitRun {
  /** Seconds since GO, and seconds left. */
  time: number;
  left: number;
  /** Metres from the axis; degrees clockwise from north. */
  radius: number;
  bearing: number;
  /** m/s round the hole; m/s outward (negative: inward). */
  speed: number;
  radial: number;
  /** m/s across the rover's own nose (negative: towards the hole). */
  slide: number;
  /** need(radius); limit(speed); radius - limit. */
  need: number;
  limit: number;
  margin: number;
  /** Radians gone round since GO, not wrapped (positive: the way the disc turns, anticlockwise seen from above); the sense the run is counted in (0: not fixed yet); the score. */
  turned: number;
  sense: -1 | 0 | 1;
  orbits: number;
  slipping: boolean;
  slips: number;
  /** The boost burns; m/s² the run is pushing along the nose now. */
  boosting: boolean;
  jet: number;
  /** The run by the rover's own clock and by the station's, seconds. */
  inHere: number;
  outside: number;
}

export interface OrbitDebug {
  /** Start a run as the pad does. False: refused (a fall, a flight, a curtain, afloat, a countdown of its own). */
  start(): boolean;
  /**
   * CHECKS ONLY: try another grip, bite or push (the table and the status lines are made
   * again). Call it between runs: a run that is on would change tyres under the rover. `law`
   * shows what is in force; a reload puts the constants back.
   */
  tune(values: { grip?: number; bite?: number; jet?: number }): void;
  readonly phase: OrbitPhase;
  /** "Orbit again" is listed. */
  readonly again: boolean;
  readonly run: Readonly<OrbitRun>;
  /** The trim and the law in force: `gripNow` is what the rover was last told (1 outside a run). */
  readonly law: { readonly grip: number; readonly hold: number; readonly bite: number; readonly trim: number; readonly jet: number; readonly seconds: number; readonly gripNow: number };
  need(radius: number): number;
  limit(speed: number): number;
  /** What the disc was last given (`half`: the half width as drawn), and whether there is a disc to draw it. */
  readonly ring: { readonly radius: number; readonly half: number; readonly strength: number; readonly near: number; readonly drawn: boolean };
  /** To teleport to: the pad [x, z] and the mark [x, z, heading]. */
  readonly spots: { readonly pad: readonly [number, number]; readonly mark: readonly [number, number, number] };
  /** How the runs ended: counts (a run the hole took is counted there and as finished or cancelled), and the last one in words. */
  readonly ends: { finished: number; cancelled: number; taken: number; last: string };
  /** The rest pitch it has asked of the camera, radians; null when none. */
  readonly rest: number | null;
  /** Where the time left is shown: on the run panel (the data has `limit`), or nowhere but in the splits and the ticks. */
  readonly clock: 'panel' | 'none';
  readonly words: { readonly longest: number };
}

export interface Orbit extends System {
  readonly debug: OrbitDebug;
}

const SPOTS = { pad: [PAD.x, PAD.z], mark: [MARK.x, MARK.z, MARK.heading] } as const;

/** Said once: the orbit was built before its activity was in the world's data. */
let warned = false;

/** An orbit that builds nothing and does nothing: what stands in where the activity is not in the data. */
function inert(): Orbit {
  return {
    debug: {
      start: () => false,
      tune: () => undefined,
      phase: 'idle',
      again: false,
      run: { time: 0, left: 0, radius: 0, bearing: 0, speed: 0, radial: 0, slide: 0, need: 0, limit: 0, margin: 0, turned: 0, sense: 0, orbits: 0, slipping: false, slips: 0, boosting: false, jet: 0, inHere: 0, outside: 0 },
      law: { grip: ORBIT.grip, hold: 0, bite: ORBIT.bite, trim: ORBIT.trim, jet: ORBIT.jet, seconds: ORBIT.seconds, gripNow: 1 },
      need: () => 0,
      limit: () => 0,
      ring: { radius: 0, half: 0, strength: 0, near: 0, drawn: false },
      spots: SPOTS,
      ends: { finished: 0, cancelled: 0, taken: 0, last: '' },
      rest: null,
      clock: 'none',
      words: { longest: 0 },
    },
  };
}

/** `breath`: the slice point between pieces of the build (a site's own). */
export async function createOrbit(ctx: GameContext, hole: Hole | null, disc: DiscSystem | null, breath: () => Promise<void> = () => Promise.resolve()): Promise<Orbit> {
  // The definition is the world's data: looked up, not declared.
  const found = ctx.activities.defs.find((candidate) => candidate.id === ORBIT_ID);
  if (!found) {
    if (!warned) console.warn(`[zemanister] the orbit is not wired: the black hole's data has no activity "${ORBIT_ID}", so nothing of it is built`);
    warned = true;
    return inert();
  }
  const def: ActivityDef = found;
  const still = ctx.reducedMotion;
  const zone = WORLDS[WORLD].zones[0];
  const gravity = Math.abs(WORLDS[WORLD].gravity);
  /** The run's length: the data's, which is what the run panel counts down from. */
  const seconds = def.limit !== undefined && def.limit > 0 ? def.limit : ORBIT.seconds;
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const rigOf = (): CameraSystem | undefined => ctx.cameraRig as CameraSystem | undefined;
  const audioOf = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;

  /* ------------------------------------------------------------- the law */
  /** The three numbers a check may try (`debug.tune`); the constants until then. */
  const tuned: { grip: number; bite: number; jet: number } = { grip: ORBIT.grip, bite: ORBIT.bite, jet: ORBIT.jet };
  const holdOf = (): number => tuned.grip * FEEL.slip * gravity * tuned.bite;
  let law = makeLaw(pull, holdOf());
  let lines = statusOf(law, TOP, BOOST_TOP);
  await breath();

  /* --------------------------------------------------------------- state */
  let phase: OrbitPhase = 'idle';
  /** This system holds the rover (the count). */
  let holding = false;
  /** This system is placing the rover: the 'rover:teleport' that follows is its own. */
  let moving = false;
  /** The last 'rover:boost' said active. Cleared at every start and every end. */
  let boosting = false;
  /** How the run that is being closed in this step ends: on the disc with the rover still driving, or at the lip. 'none': somebody else ended it. */
  let ending: 'none' | 'disc' | 'hole' = 'none';
  let endedAs = '';
  /** What the rover was last told of its grip, and the seconds left of its way back to 1 after a run (0: none). */
  let gripNow = 1;
  let easing = 0;
  /** The rest has been asked of the view in this run. */
  let rested = false;
  /** The notice about the ring has been said this visit. */
  let told = false;
  /** The hole took a run: "Orbit again" waits until the rover is back on the station. */
  let taken = false;
  /** A step or a frame threw: said once. */
  let faulted = false;
  /** The angle round the hole as `measure` last found it (it grows clockwise seen from above) and as the last step of a run left it, radians; the furthest reached in the run's sense; whole orbits already announced. */
  let theta = 0;
  let angle = 0;
  let made = 0;
  let wholeSaid = 0;
  /** The time said so far: the two splits, and the last second ticked. */
  let saidThirty = false;
  let saidTen = false;
  let ticked = 0;
  /** The status line the panel was last given: its metre (-1: none of ours) and whether it was the slipping one. */
  let statusAt = -1;
  let statusSlid = false;
  /** The ring as drawn: how much of it shows, its radius, how near the rover is to it, and the clock of its pulse. */
  let show = 0;
  let ringAt = law.limit(0);
  let near = 0;
  let pulse = 0;

  const run: OrbitRun = { time: 0, left: seconds, radius: 0, bearing: 0, speed: 0, radial: 0, slide: 0, need: 0, limit: ringAt, margin: 0, turned: 0, sense: 0, orbits: 0, slipping: false, slips: 0, boosting: false, jet: 0, inHere: 0, outside: 0 };
  const ends = { finished: 0, cancelled: 0, taken: 0, last: '' };

  /** The rover's body as the last step left it, and its nose along the ground; scratch for the two impulses. */
  const at = { x: 0, y: 0, z: 0 };
  const vel = { x: 0, y: 0, z: 0 };
  const turn = { x: 0, y: 0, z: 0, w: 1 };
  const nose = { x: 0, y: 0, z: -1 };
  const shove = { x: 0, y: 0, z: 0 };
  const twist = { x: 0, y: 0, z: 0 };
  /** The two tones' options, written to instead of made anew. */
  const carrier = { tone: ORBIT.beat.tone };
  const dial: { tone: number } = { tone: ORBIT.beat.tone };
  /** The disc's own vector for the ring (see `DiscSystem.orbit`); null: no disc, no ring. */
  const ring = disc ? disc.orbit : null;

  /**
   * Read the rover's body, as the physics has it on this step (the rover's own step, which
   * follows, reads the same pose: the trim below cancels the very torque it then gives).
   */
  const measure = (rover: RoverSystem): void => {
    rover.body.translation(at);
    rover.body.linvel(vel);
    rover.body.rotation(turn);
    // A body that is no number is the physics' own trouble: the last numbers stand.
    if (!Number.isFinite(at.x + at.z + vel.x + vel.y + vel.z + turn.x + turn.y + turn.z + turn.w)) return;
    const dx = at.x - CX;
    const dz = at.z - CZ;
    const r = Math.max(1, Math.hypot(dx, dz));
    const ux = dx / r;
    const uz = dz / r;
    // The nose (the body's -Z) and the right side (+X), in the scene.
    nose.x = -2 * (turn.x * turn.z + turn.w * turn.y);
    nose.y = -2 * (turn.y * turn.z - turn.w * turn.x);
    nose.z = -(1 - 2 * (turn.x * turn.x + turn.y * turn.y));
    const rx = 1 - 2 * (turn.y * turn.y + turn.z * turn.z);
    const ry = 2 * (turn.x * turn.y + turn.w * turn.z);
    const rz = 2 * (turn.x * turn.z - turn.w * turn.y);
    run.radius = r;
    run.bearing = (Math.atan2(dx, -dz) / DEG + 360) % 360;
    run.speed = Math.abs(ux * vel.z - uz * vel.x);
    run.radial = vel.x * ux + vel.z * uz;
    // Across the nose: counted below zero while that way is towards the hole.
    const across = vel.x * rx + vel.y * ry + vel.z * rz;
    run.slide = rx * ux + rz * uz <= 0 ? -across : across;
    run.need = law.need(r);
    run.limit = law.limit(run.speed);
    run.margin = r - run.limit;
    theta = Math.atan2(dz, dx);
  };

  /* ---------------------------------------------------------------- card */
  const facts = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(ORBIT_ID);
    const medals = def.medals;
    return [
      { label: WORDS.best, value: record.best === null ? WORDS.unset : formatResult(def, record.best) },
      ...(medals ? [{ label: 'Gold', value: formatResult(def, medals[0]) }, { label: 'Silver', value: formatResult(def, medals[1]) }, { label: 'Bronze', value: formatResult(def, medals[2]) }] : []),
    ];
  };
  const card: CardData = { kicker: zone.name, title: def.title, body: WORDS.card, facts: facts(), tags: [...WORDS.tags], accent: ACCENT };

  /* ------------------------------------------------------- small switches */
  const hold = (on: boolean): void => {
    const rover = roverOf();
    if (!rover) return;
    if (on) {
      rover.setHeld(true);
      holding = true;
    } else if (holding) {
      rover.setHeld(false);
      holding = false;
    }
  };

  /** The tyres are the world's own again, at once. Not on a rover that is on another world: it has reset its grip itself. */
  const bite = (): void => {
    easing = 0;
    if (gripNow === 1) return;
    gripNow = 1;
    if (ctx.worlds.current.id === WORLD) roverOf()?.setGrip(1);
  };

  /** Give the view's rest back, once, and only what was asked from here: the rig keeps one rest, and a hint somebody else has set since stands. */
  const unrest = (): void => {
    if (!rested) return;
    rested = false;
    const rig = rigOf();
    if (!rig) return;
    const held = rig.rest;
    if (held.pitch === REST.pitch && held.fov === 0 && held.lift === 0) rig.setRest(null);
  };

  /**
   * Put a run away: the hold, the trim, the boost's flag, the hint to the view, and the pad
   * back in play. `onDisc`: it ended with the rover still driving on the disc, so the tyres
   * bite again over half a second (`fixedUpdate` eases them); otherwise at once. The rover is
   * not moved, and the ring fades by itself (`update`).
   */
  const settle = (onDisc: boolean): void => {
    if (phase === 'idle') return;
    const was = phase;
    phase = 'idle';
    hold(false);
    boosting = false;
    run.boosting = false;
    run.jet = 0;
    run.slipping = false;
    statusAt = -1;
    unrest();
    if (was === 'orbit' && onDisc && gripNow !== 1 && ctx.worlds.current.id === WORLD) easing = ORBIT.ease;
    else bite();
    pad.setListed(true);
  };

  /* --------------------------------------------------------------- again */
  // An offer without a pad that rides with the rover (`yields`: wherever the rover is at
  // something else, that has the key), so it is there wherever a run ended.
  const againItem: Interactable = { id: AGAIN_ID, position: new THREE.Vector3(), radius: ORBIT.again.radius, prompt: WORDS.again, yields: true, onActivate: () => void start() };
  let againLeft = 0;
  let againListed = false;
  const list = (on: boolean): void => {
    if (on === againListed) return;
    againListed = on;
    if (on) ctx.interactions.add(againItem);
    else ctx.interactions.remove(AGAIN_ID);
  };
  const again = {
    offer(): void {
      if (ctx.worlds.current.id !== WORLD) return;
      againLeft = ORBIT.again.seconds;
    },
    withdraw(): void {
      againLeft = 0;
      list(false);
    },
    update(dt: number, rover: RoverSystem): void {
      if (againLeft <= 0) return;
      againLeft -= dt;
      // Not in a fall (from the lip on the rover is the hole's), nor where a fall took it (the
      // tesseract), nor afloat (the throat, the dock adrift), nor with a flight on: the offer
      // is for the disc.
      if (againLeft <= 0 || rover.stowed || rover.weightless || ctx.state.cinematic || ctx.flight?.busy || hole?.falling || hole?.away) {
        list(false);
        return;
      }
      againItem.position.copy(rover.position);
      list(true);
    },
  };

  /* ------------------------------------------------------------ the start */
  function start(): boolean {
    const rover = roverOf();
    // (Not afloat: the throat, the dock adrift, a rover that flies itself. The pad cannot be reached so, and the offer is not listed.)
    if (!rover || rover.stowed || rover.weightless || ctx.worlds.current.id !== WORLD) return false;
    const current = ctx.activities.current;
    // (Not twice in one count; nor from where a fall has the rover, behind anybody's curtain, or with a flight on.)
    if (current !== null && current.def.id === ORBIT_ID && current.phase === 'countdown') return false;
    if (hole?.falling || hole?.away || ctx.state.cinematic || ctx.state.transit || ctx.flight?.busy) return false;
    // Cancels whatever was running, an orbit of ours included: `settle` has tidied up by the time this returns.
    ctx.activities.start(ORBIT_ID);
    again.withdraw();
    // On the mark the tyres are the world's own: a run before this one may still have been easing them back.
    bite();
    moving = true;
    try {
      rover.teleport(MARK.x, MARK.z, MARK.heading);
    } finally {
      moving = false;
    }
    rover.refillBoost();
    hold(true);
    phase = 'countdown';
    // The pad goes with the placement onto the mark (not as a pop at GO), and stays out for the run.
    pad.setListed(false);
    boosting = false;
    run.time = 0;
    run.left = seconds;
    run.turned = run.orbits = run.inHere = run.outside = run.jet = 0;
    run.sense = 0;
    run.slips = 0;
    run.slipping = run.boosting = false;
    made = 0;
    ctx.activities.setStatus(WORDS.ready);
    return true;
  }

  /* -------------------------------------------------------------- the pad */
  await breath();
  const props = createPropSet(ctx, 'blackhole-orbit');
  // Its prompt reaches 1.6 m into the course (to 99 m, where a run goes on out to 100.6 m): it
  // is out of play from the count to the run's end (`start`, `settle`), so that its card does
  // not come up under the clock and a press there does not throw the run away.
  const pad = props.beacon(
    { id: SYSTEM_ID, position: new THREE.Vector3(PAD.x, 0, PAD.z), radius: ORBIT.pad.reach, prompt: WORDS.prompt, card, onActivate: () => void start() },
    { color: ACCENT, radius: ORBIT.pad.ring, focusGlow: 0.5 },
  );

  /* ------------------------------------------------------------- the run */
  /** One of the run's three own ends: what was made is kept, or, under a tenth of an orbit, the run is cancelled with `reason`. */
  const close = (reason: string, how: 'disc' | 'hole', as: string): void => {
    ending = how;
    endedAs = as;
    if (made >= ORBIT.least * TAU) ctx.activities.finish(run.orbits);
    else ctx.activities.cancel(reason);
    ending = 'none';
  };

  /** One fixed step with something of a run out. */
  const step = (dt: number, rover: RoverSystem): void => {
    const current = ctx.activities.current;
    if (current === null || current.def.id !== ORBIT_ID) {
      // Ended without telling us (should not happen: the events below cover it).
      settle(false);
      return;
    }
    // Somebody else has put the rover away, or has it for a flight (the flight ends a run itself the step the rover goes aboard: this is the net under that).
    if (rover.stowed || ctx.flight?.busy) {
      ctx.activities.cancel(WORDS.aboard);
      return;
    }
    if (phase !== 'orbit' || current.phase !== 'running') return;
    measure(rover);
    run.time = current.time;
    run.left = Math.max(0, seconds - current.time);
    run.inHere += dt;
    run.outside += dt * outsideRate(run.radius);

    // The angle, by the short way round from the last step; counted the way the disc turns.
    let gone = theta - angle;
    if (gone > Math.PI) gone -= TAU;
    else if (gone < -Math.PI) gone += TAU;
    angle = theta;
    run.turned -= gone;
    if (run.sense === 0 && Math.abs(run.turned) >= ORBIT.latch) run.sense = run.turned > 0 ? 1 : -1;
    const reached = run.sense === 0 ? Math.abs(run.turned) : run.sense * run.turned;
    if (reached > made) made = reached;
    const score = Math.round((made / TAU) * 100) / 100;
    if (score !== run.orbits) {
      run.orbits = score;
      ctx.activities.setScore(score);
    }

    // The three ends. The hole's own step begins the fall from the rover's DRAWN place, which is
    // written once a frame and so trails the body read here: with a hole the run ends on the
    // step its fall has begun (this one, or one of the next frame's), so that the finish and the
    // cancel find `hole.falling` true and keep the offer for the rover's return. The radius is
    // the test only where there is no hole system.
    if (hole ? hole.falling : run.radius < LIP) {
      close(WORDS.horizon, 'hole', ENDED.hole);
      return;
    }
    if (run.radius > SAFE_LINE + ORBIT.out) {
      close(WORDS.left, 'disc', ENDED.line);
      return;
    }
    if (current.time >= seconds) {
      close(WORDS.none, 'disc', ENDED.time);
      return;
    }

    // ORBIT TRIM. The slick tyres: said on every step of a run, and nowhere else.
    gripNow = tuned.grip;
    rover.setGrip(tuned.grip);
    // The lever of the pulls, taken out while the rover stands on its wheels: the opposite of the torque the rover's step is about to give (`rover.push` is the sum it made on its last step).
    if (rover.grounded) {
      const pushed = rover.push;
      twist.y = -ORBIT.trim * MASS * TIDE.lever * (nose.z * pushed.x - nose.x * pushed.z) * dt;
      if (twist.y !== 0 && Number.isFinite(twist.y)) rover.body.applyTorqueImpulse(twist, true);
    }
    // The boost pushes the rover itself, along its nose, fading out under the boost's top speed.
    run.boosting = boosting;
    run.jet = 0;
    if (boosting && tuned.jet > 0 && !rover.held && !rover.weightless) {
      const along = vel.x * nose.x + vel.y * nose.y + vel.z * nose.z;
      const push = tuned.jet * clamp((BOOST_TOP - along) / TUNING.drive.fade, 0, 1);
      if (push > 0) {
        const kick = push * MASS * dt;
        shove.x = nose.x * kick;
        shove.y = nose.y * kick;
        shove.z = nose.z * kick;
        rover.body.applyImpulse(shove, true);
        run.jet = push;
      }
    }

    // Slipping in: inside the limit AND the radius falling. It is over outside the limit again,
    // with the radius rising, and where the rover stands: one that slipped or drove in and has
    // come to rest is kept by its parking hold, and nothing says it slips.
    if (run.slipping) {
      const stands = run.speed < ORBIT.slip.still && run.radial > -ORBIT.slip.still;
      if (run.margin > ORBIT.slip.inside || run.radial > ORBIT.slip.falling || stands) run.slipping = false;
    } else if (run.margin < -ORBIT.slip.inside && run.radial < -ORBIT.slip.falling) {
      run.slipping = true;
      run.slips++;
      pulse = 0;
      if (!still) rigOf()?.shake(ORBIT.slip.shake);
    }

    // The line under the score: one per metre, from the tables made once.
    const metre = clamp(Math.round(run.radius), lines.from, lines.from + lines.steady.length - 1) - lines.from;
    if (metre !== statusAt || run.slipping !== statusSlid) {
      statusAt = metre;
      statusSlid = run.slipping;
      ctx.activities.setStatus((run.slipping ? lines.slipping : lines.steady)[metre]);
    }

    // Each whole orbit is a split; so is the time, twice; and the last seconds tick.
    const whole = Math.min(ORBITS.length - 1, Math.floor(made / TAU + 1e-9));
    if (whole > wholeSaid) {
      wholeSaid = whole;
      ctx.activities.split(ORBITS[whole]);
    }
    if (!saidThirty && run.left <= ORBIT.said.thirty) {
      saidThirty = true;
      if (seconds > ORBIT.said.thirty) ctx.activities.split(WORDS.thirty);
    }
    if (!saidTen && run.left <= ORBIT.said.ten) {
      saidTen = true;
      if (seconds > ORBIT.said.ten) ctx.activities.split(WORDS.ten);
    }
    const last = Math.ceil(run.left);
    if (last >= 1 && last <= ORBIT.said.ticks && last !== ticked) {
      ticked = last;
      audioOf()?.play('countdown');
    }
  };

  /** Something here threw: said once, and everything is put away (slick tyres must not be left on). */
  const fault = (err: unknown): void => {
    if (!faulted) console.error('[zemanister] the orbit failed and has put everything away', err);
    faulted = true;
    try {
      const current = ctx.activities.current;
      if (current !== null && current.def.id === ORBIT_ID) ctx.activities.cancel(WORDS.failed);
      else settle(false);
    } catch {
      phase = 'idle';
    }
    try {
      hold(false);
      bite();
      // (The fallback above ends the run without `settle`.)
      pad.setListed(true);
    } catch {
      holding = false;
      gripNow = 1;
    }
    easing = 0;
    boosting = false;
  };

  /* -------------------------------------------------------------- events */
  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ORBIT_ID) return;
      if (phase !== 'countdown') {
        // Started by somebody else, with no rover on the mark: nothing here would ever end it.
        ctx.activities.cancel(WORDS.elsewhere);
        return;
      }
      hold(false);
      phase = 'orbit';
      boosting = false;
      const rover = roverOf();
      if (rover) measure(rover);
      angle = theta;
      made = 0;
      wholeSaid = 0;
      saidThirty = saidTen = false;
      ticked = 0;
      statusAt = -1;
      // The ring comes up where a rover at rest holds, and tightens as it gets under way.
      ringAt = law.limit(0);
      pulse = 0;
      if (!told) {
        told = true;
        ctx.events.emit('ui:notice', { text: WORDS.ring });
      }
    }),
    ctx.events.on('activity:finish', (result) => {
      if (result.id !== ORBIT_ID) return;
      const how = ending;
      settle(how === 'disc');
      ends.finished++;
      ends.last = endedAs;
      card.facts = facts();
      if (how === 'hole') {
        // The hole has the rover: the fall says its own, and the offer waits for the station.
        ends.taken++;
        taken = hole?.falling === true;
        if (!taken) again.offer();
        return;
      }
      ctx.events.emit('ui:notice', { text: endedLine(run.inHere, run.outside) });
      again.offer();
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ORBIT_ID) return;
      const how = ending;
      settle(how === 'disc');
      ends.cancelled++;
      ends.last = reason;
      // Replaced by a fresh start: that one is on its way.
      if (restart) return;
      if (how === 'hole') ends.taken++;
      // Taken by the hole: offered once the rover is back. Gone aboard, or to another world: not offered.
      if (hole?.falling) taken = true;
      else if (!ctx.flight?.busy) again.offer();
    }),
    ctx.events.on('activity:records', () => {
      card.facts = facts();
    }),
    // Another run of this world has begun (the dive, the dock): the offer to orbit again goes.
    ctx.events.on('activity:countdown', ({ id }) => {
      if (id !== ORBIT_ID) again.withdraw();
    }),
    ctx.events.on('rover:boost', ({ active }) => {
      boosting = active;
    }),
    // The reset key or a recall: that run is over.
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (phase !== 'idle') ctx.activities.cancel(cause === 'reset' ? WORDS.reset : WORDS.recalled);
    }),
    // Placed by somebody else in the middle of it.
    ctx.events.on('rover:teleport', () => {
      if (!moving && phase !== 'idle') ctx.activities.cancel(WORDS.left);
    }),
    // Afloat (the wormhole's throat is seven seconds' drive from where a run can end; a dock cast off; a rover that flies itself): the run is over, and the offer goes and does not come back.
    ctx.events.on('rover:weightless', ({ active }) => {
      if (!active) return;
      if (phase !== 'idle') ctx.activities.cancel(WORDS.left);
      again.withdraw();
    }),
    ctx.events.on('world:change', () => {
      // (The service has ended the run. The rover has reset its grip itself: it is not touched.)
      easing = 0;
      gripNow = 1;
      taken = false;
      again.withdraw();
      // This world's `update` stands still from here until the rover is back: the ring is put out now, not on its return.
      show = 0;
      if (ring) ring.z = 0;
    }),
    ctx.events.on('rover:travel', () => again.withdraw()),
  ];
  const offReturn = hole?.onReturn(() => {
    // Only a run the hole took is offered again; a rover that simply drove in is left in peace.
    if (taken) again.offer();
    taken = false;
  });

  /* --------------------------------------------------------------- debug */
  const lawView = {
    get grip(): number {
      return tuned.grip;
    },
    get hold(): number {
      return law.hold;
    },
    get bite(): number {
      return tuned.bite;
    },
    trim: ORBIT.trim,
    get jet(): number {
      return tuned.jet;
    },
    seconds,
    get gripNow(): number {
      return gripNow;
    },
  };
  const ringView = {
    get radius(): number {
      return ringAt;
    },
    get half(): number {
      return ORBIT.ring.half * (1 + near);
    },
    get strength(): number {
      return ring ? ring.z : 0;
    },
    get near(): number {
      return near;
    },
    drawn: ring !== null,
  };
  const wordsView = {
    get longest(): number {
      return lines.longest;
    },
  };

  return {
    fixedUpdate(dt) {
      if (phase === 'idle') {
        // After a run that ended on the disc the tyres bite again over half a second.
        if (easing <= 0) return;
        easing -= dt;
        const rover = roverOf();
        if (easing <= 0 || !rover) {
          bite();
          return;
        }
        gripNow = 1 - (1 - tuned.grip) * (easing / ORBIT.ease);
        rover.setGrip(gripNow);
        return;
      }
      const rover = roverOf();
      if (!rover) return;
      try {
        step(dt, rover);
      } catch (err) {
        fault(err);
      }
    },

    update(dt, elapsed) {
      try {
        props.update(dt, elapsed);
        const rover = roverOf();
        if (!rover) return;
        again.update(dt, rover);
        const on = phase === 'orbit';

        // The ring: where the present speed holds, eased so that the speed's small noise does not shake it.
        show = on ? Math.min(1, show + ORBIT.ring.fade * dt) : Math.max(0, show - ORBIT.ring.fade * dt);
        let strength = show;
        if (on) {
          ringAt += (run.limit - ringAt) * (1 - Math.exp(-ORBIT.ring.ease * dt));
          // Its width says how near the rover is to it: twice as wide on it or inside.
          near = clamp(1 - (run.radius - ringAt) / ORBIT.ring.close, 0, 1);
          if (run.slipping) {
            if (still) {
              near = 1;
            } else {
              pulse += dt;
              strength *= ORBIT.ring.low + (1 - ORBIT.ring.low) * (0.5 + 0.5 * Math.cos(TAU * ORBIT.ring.pulse * pulse));
            }
          }
        }
        if (ring && (strength > 0 || ring.z !== 0)) ring.set(ringAt, ORBIT.ring.half, strength, near);
        if (!on) return;

        // The ear's guide: the two tones beat slower as the rover comes onto the ring.
        const audio = audioOf();
        const off = Math.abs(run.margin);
        if (audio && off < ORBIT.beat.from) {
          dial.tone = tunerTone(CARRIER_HZ + Math.min(ORBIT.beat.most, ORBIT.beat.gain * off));
          audio.loop('carrier', ORBIT.beat.level, carrier);
          audio.loop('dial', ORBIT.beat.level, dial);
        }
        // The view's rest: written on every frame of a run (the flight's port view shares the one hint, and a placement clears it).
        if (!still) {
          const rig = rigOf();
          if (rig) {
            rig.setRest(REST);
            rested = true;
          }
        }
      } catch (err) {
        fault(err);
      }
    },

    dispose() {
      if (phase !== 'idle') {
        const current = ctx.activities.current;
        if (current !== null && current.def.id === ORBIT_ID) ctx.activities.cancel(WORDS.closed);
        settle(false);
      }
      hold(false);
      bite();
      unrest();
      again.withdraw();
      offReturn?.();
      for (const off of offs) off();
      if (ring) ring.z = 0;
      props.dispose();
    },

    debug: {
      start,
      tune(values) {
        if (!values) return;
        const { grip, bite: share, jet } = values;
        if (typeof grip === 'number' && Number.isFinite(grip)) tuned.grip = clamp(grip, TUNING.grip.scaleMin, TUNING.grip.scaleMax);
        if (typeof share === 'number' && Number.isFinite(share)) tuned.bite = clamp(share, 0.1, 3);
        if (typeof jet === 'number' && Number.isFinite(jet)) tuned.jet = clamp(jet, 0, 20);
        law = makeLaw(pull, holdOf());
        lines = statusOf(law, TOP, BOOST_TOP);
        statusAt = -1;
      },
      get phase(): OrbitPhase {
        return phase;
      },
      get again(): boolean {
        return againListed;
      },
      run,
      law: lawView,
      need: (radius) => law.need(radius),
      limit: (speed) => law.limit(speed),
      ring: ringView,
      spots: SPOTS,
      ends,
      get rest(): number | null {
        return rested ? REST.pitch : null;
      },
      clock: def.limit !== undefined && def.limit > 0 ? 'panel' : 'none',
      words: wordsView,
    },
  };
}

/** Build the orbit: one install inside its own site, in three slices (the law's table, the pad, the rest). */
export async function buildOrbit(site: WorldHost, hole: Hole | null, disc: DiscSystem | null): Promise<void> {
  await site.install(SYSTEM_ID, WORDS.label, (ctx) => createOrbit(ctx, hole, disc, () => site.breath()));
}

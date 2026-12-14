/**
 * MATCH THE SPIN ('blackhole.dock'): a module spins off the station's south-west rim, and
 * the rover has to spin with it before it can sit on it.
 *
 *   the pad      on the deck by the rim, a short mast beside it. "Cast off" puts the rover
 *                on the mark, afloat beyond the rim with its nose to the module, and counts
 *                down. It is refused during a fall, in the tesseract, behind a curtain, with
 *                a flight on, and while a rover is being reeled in.
 *   the module   a plate with a bar across it and a rail either side of the bar, turning a
 *                turn in three and a half seconds; which way changes with every run. At GO
 *                the bar lies square across the rover's nose.
 *   the run      float out over the module, spin the rover up until the module stands still
 *                under it, line the nose up with the bar, and sink onto the collar between
 *                the rails. HERE TURNING IS A TORQUE (`WeightlessSpec.spin`): the steering
 *                changes the rate of turn, the rate is kept when the stick is let go, and the
 *                brake takes it off. With the rates within 0.2 rad/s, the nose within 12
 *                degrees of the bar, the rover's middle within 0.35 m of the axis and its
 *                tyres on the plate, for a third of a second, the clamps close and the clock
 *                stops. The score is the seconds from GO.
 *   a bad touch  tyres down to the rails' height over the cradle with the rate or the nose
 *                out: the rover is thrown back up (for that moment sink has no say, so the
 *                throw is felt with the key still held), it is given half of what its spin
 *                was short of the module's, the rails flash, and the clock runs on.
 *   docked       the clamps are a servo: they hold the rover to its seat and its nose to
 *                the bar, and it rides the module round. Rise held for 0.4 s casts it loose:
 *                adrift, "Dock again" rides with the rover (until another run of this world
 *                counts down), or it flies home.
 *
 * THE PULL IS FELT, AND THE STILL IS WHERE IT IS NOT. Out here the hole pulls 2.4 m/s², and
 * a rover that hesitates on the mark is carried off by it. Round the module is the Still, a
 * ring of light 7 m out from the axis with motes hanging in it: inside it this system's own
 * push takes back nine tenths of whatever else pushes the rover. What else pushes is READ,
 * never assumed: `rover.push` is zeroed and summed afresh inside the rover's step, so read
 * from this system's own `sample` it would be a half-made sum. It is copied in `fixedUpdate`
 * instead (a world's systems step before the rover, so there it is the last step's whole
 * sum), less what this system itself gave on that step; `sample` reads the copy alone.
 * In the cone over the collar the same push guides the rover to the axis, the float is
 * finer, and the view rests high over the rover, looking down on the cradle.
 *
 * THE FLOAT NEVER ENDS OVER THE VOID. A run that ends with the rover still afloat (out of
 * time, out of the bay, cancelled), and a rover adrift that leaves the bay, is REELED IN: the
 * push becomes a tow, stronger than the pull and than the little thrust the float then has.
 * It takes a rover that is under the station's deck or under the module out from under it,
 * lifts it higher than anything that stands in the bay or on the deck's rim, and only then
 * draws it across to `HOME` on the deck; THE LINE is drawn from the pad's mast to the rover;
 * near home the rover is let down, and the float ends with its tyres half a metre over the deck.
 * A rover adrift that flies in over the deck by itself is let down where it came in, and
 * nothing is said. A reel is told in a notice (the run is over by then, and its panel's line
 * with it): once a visit, the first time a rover is fetched from outside the bay, "Out of the
 * bay: the dock's line brings you back."; otherwise "Reeling you in". The world's recall is
 * only the net far outside (80 m from the axis, 25 m down, or a reel that has not ended in
 * 20 s); `debug.recalls` counts its catches, and should stay 0.
 *
 * THIS SYSTEM OWNS THE BOUNDS while it has the rover afloat (types.ts `setWeightless`), so
 * nothing in `fixedUpdate` or `update` is let throw: a system that throws three times is
 * left out, which here would leave a rover adrift with no net. What throws is logged once
 * and everything is put away.
 *
 * EVERY WAY OUT PUTS IT ALL AWAY (`putAway`: the run, the hold, the float, the hint to the
 * view, the line, the riding offer). The reset key and a recall ("Rover reset", "Rover
 * recalled"); a quick trip, a fall, any other placement by somebody else ("Left the dock");
 * a rocket boarded ("Boarded the rocket"); another world; the world unloaded. One placement
 * is not a way out: a test's teleport that lands INSIDE the bay finds the rover set afloat
 * again where it is, and the run goes on (so that `debug.spots` can be teleported to).
 *
 * NO CUT-SCENE. The count is the activity service's own, with the rover held on its mark;
 * from GO every control is live, the HUD is up and the view is the visitor's. What the run
 * has to say goes to the run panel (no readout: the head of the screen holds one panel),
 * from tables of whole lines made once, each under 24 characters.
 *
 * READING IT. The pip (three studs on the plate's rim, under the rover's nose) runs round at
 * the difference of the two rates and stands still when they match. The rails' caps are the
 * world's accent while the rates are apart, warm white once they match and cool when all is
 * lined up. The two tuning tones beat at 0.35 Hz when matched and 10 Hz faster for every
 * rad/s apart. A good dock is a latch, a hatch and three rising notes.
 *
 * REDUCED MOTION. The module turns a turn in 35 s, which is inside the tolerance of a rover
 * that does not spin at all: wait for the bar to come round, and sink. Its drum hangs true
 * (no wobble), the motes hang still as they always do, a bad touch throws the rover less
 * far and shakes nothing.
 *
 * WHERE AND HOW LARGE is dock/plan.ts; what is built, dock/module.ts. The medals are the
 * world's data. Without the activity in that data (before it is wired) this builds nothing
 * and says so once.
 *
 * DEBUG: `__zemanister.systems['blackhole:dock'].debug`: `start({ sense })`, `phase`, `module`
 * (`angle` is where the bar points, radians, not wrapped: it grows by `rate` a second),
 * `error` and `ok` (how far the rover is off, and what of it is within tolerance), `cone`,
 * `knocks` (this run's), `tide` (the foreign push as copied, and the share of it the Still
 * takes back where the rover is), `reel`, `float` (which of the dock's floats is on; null:
 * none), `lean` (metres the picture leans the collar's highest point: 0), `counts`, `spots`
 * (to teleport to), `match()` (gives the rover the module's rate and lines its nose up, where
 * it floats), `release()` (the clamps let go), `recalls`.
 */
import * as THREE from 'three';
import { degreeToHz, tunerTone } from '../../../audio/shared';
import { WORLDS } from '../../../config';
import { leanAt } from '../../../contract/lean';
import { formatResult } from '../../../core/activities';
import { lean as picture } from '../../../core/lean';
import type { ActivityDef, AudioSystem, CameraSystem, CardData, GameContext, GameEvents, Interactable, RoverSystem, System, Vec3Like, WorldHost } from '../../../types';
import { TUNING } from '../../../vehicle/tuning';
import { createPropSet, type PropSet } from '../../../world/props';
import { buildModule, buildSurround, type DockModule, type DockSurround } from './dock/module';
import {
  AXIS,
  CLAMP,
  CONE,
  DECK,
  DOCK_ID,
  DOCK_SITE,
  FLOATS,
  HOLEWARD,
  HOME,
  KNOCK,
  LIMIT,
  MARK,
  MATCH,
  MODULE,
  MODULE_TOP,
  NET,
  PAD,
  PLATE_Y,
  REEL,
  SPIN,
  STILL,
  SYSTEM_ID,
  TONES,
  inCone,
  outOfBay,
  stillShare,
  wrapHalf,
  wrapPi,
  type DockFloat,
} from './dock/plan';
import type { Hole } from './hole';
import { ACCENT, STATION, WORLD } from './layout';

export { DOCK_SITE };

const TAU = Math.PI * 2;
const DEG = 180 / Math.PI;
const UP = new THREE.Vector3(0, 1, 0);
const RIDE = TUNING.rideHeight;
const MASS = TUNING.mass;
/** The rover's inertia about the vertical: what a change of its yaw rate costs. */
const INERTIA = TUNING.inertia.y;
/** Where the rover's middle is when it sits on the collar: its tyres a hair over the plate, as a weightless rover settles (vehicle/tuning.ts). */
const SEAT = PLATE_Y + RIDE + TUNING.weightless.clear;
/** Where the bar points at GO: square across the nose of a rover on the mark. */
const SQUARE = MARK.heading + Math.PI / 2;
/** The offer that rides with a rover adrift, and how near something has to be to take the interact key from it. */
const AGAIN_ID = 'blackhole:dock-again';
const AGAIN_RADIUS = 4.5;
/** A good dock: the hatch follows the latch by this, and the three notes (scale degrees) by these. Seconds. */
const HATCH = 0.25;
const NOTES: readonly (readonly [number, { voice: 'pad'; volume: number; duration: number; delay: number }])[] = [
  [5, { voice: 'pad', volume: 0.3, duration: 2.2, delay: 0.3 }],
  [9, { voice: 'pad', volume: 0.3, duration: 2.2, delay: 0.52 }],
  [12, { voice: 'pad', volume: 0.32, duration: 2.6, delay: 0.74 }],
];
/** A status is written to the run panel no more often than this while only its figure changes, seconds. */
const STATUS_EVERY = 0.1;

/* What the run panel says: whole lines, made once, each under 24 characters. */
const OUT = 'Float out to the module';
const CENTRE = 'Lined up · centre it';
const SINK = 'Lined up · sink to dock';
const KNOCKED = 'Knocked off · re-match';
/** The largest difference of the two rates there can be, whole degrees a second: the module's rate and the fastest a rover may be spun. */
const FASTEST = Math.ceil((SPIN.rate + FLOATS.open.turn) * DEG);
/** (The three-figure rates to the right would be the one line of 24 characters: they go without "more".) */
const spinLine = (side: string, n: number): string => (`Spin ${side} · ${n}°/s more`.length < 24 ? `Spin ${side} · ${n}°/s more` : `Spin ${side} · ${n}°/s`);
const SPIN_LEFT: readonly string[] = Array.from({ length: FASTEST + 1 }, (_line, n) => spinLine('left', n));
const SPIN_RIGHT: readonly string[] = Array.from({ length: FASTEST + 1 }, (_line, n) => spinLine('right', n));
const NUDGE_LEFT: readonly string[] = Array.from({ length: 91 }, (_line, n) => `Nudge left · ${n}°`);
const NUDGE_RIGHT: readonly string[] = Array.from({ length: 91 }, (_line, n) => `Nudge right · ${n}°`);
/** With reduced motion the bar comes round by itself. */
const WAIT: readonly string[] = Array.from({ length: 91 }, (_line, n) => `Wait for the bar · ${n}°`);

/* What is said in a notice: at the first cast-off of a visit, at every docking, and when a rover is reeled in (the long line once a visit). */
const SAID = {
  spin: 'Turning spins you up here, and the spin stays. Brake stops it.',
  docked: 'Docked. Hold rise to cast off.',
  reel: "Out of the bay: the dock's line brings you back.",
  reeling: 'Reeling you in',
} as const;

export type DockPhase = 'idle' | 'countdown' | 'run' | 'docked' | 'adrift' | 'reel';

/** Somewhere to put the rover with `__zemanister.teleport`: `surfaceY` is the height of its tyres. */
interface Spot {
  x: number;
  z: number;
  heading: number;
  surfaceY: number;
}

/** The pad on the deck; the mark a run starts from; over the collar, in the Still and the cone; where the line sets a rover down. */
const SPOTS: { readonly pad: Spot; readonly mark: Spot; readonly hover: Spot; readonly home: Spot } = {
  pad: { x: PAD.x, z: PAD.z, heading: Math.atan2(-(AXIS.x - PAD.x), -(AXIS.z - PAD.z)), surfaceY: 0 },
  mark: { x: MARK.x, z: MARK.z, heading: MARK.heading, surfaceY: MARK.tyres },
  hover: { x: AXIS.x, z: AXIS.z, heading: MARK.heading, surfaceY: PLATE_Y + 3 },
  home: { x: HOME.x, z: HOME.z, heading: Math.atan2(-(AXIS.x - HOME.x), -(AXIS.z - HOME.z)), surfaceY: 0 },
};

export interface DockSystem extends System {
  readonly debug: {
    /** Cast off now, as the pad does; `sense` says which way the module turns (+1: to the left, as headings grow) instead of the other way from last time. False if it was refused. */
    start(opts?: { sense?: 1 | -1 }): boolean;
    readonly phase: DockPhase;
    /** The module: its axis and the collar's top, where its bar points (radians, not wrapped), its rate (rad/s, signed) and which way that is. */
    readonly module: { readonly x: number; readonly y: number; readonly z: number; readonly angle: number; readonly rate: number; readonly sense: 1 | -1 };
    /** How far the rover is off: its yaw rate less the module's (rad/s), its nose from the bar (radians, -pi/2 … pi/2), its middle from the axis and its tyres over the plate (metres). */
    readonly error: { readonly rate: number; readonly phase: number; readonly offset: number; readonly height: number };
    /** Which of the three are within tolerance (plan.ts `MATCH`). */
    readonly ok: { readonly rate: boolean; readonly phase: boolean; readonly place: boolean };
    /** A run is on and the rover is in the cone over the collar: guided, on the fine float, the view resting over it. */
    readonly cone: boolean;
    /** Failed touches of the run that is on, or of the last one. */
    readonly knocks: number;
    /** What pushes the rover besides the dock, as copied on the last fixed step (m/s², scene axes), and the share of it the Still takes back where the rover is. */
    readonly tide: { readonly x: number; readonly z: number; readonly share: number };
    /** The reel: whether one is on, metres still to go along the ground, and how long it has lasted. */
    readonly reel: { readonly on: boolean; readonly distance: number; readonly seconds: number };
    /** The float the dock has the rover on (plan.ts `FLOATS`); null: none. */
    readonly float: DockFloat | null;
    /** Metres the picture leans the highest point of the collar, on the side nearest the hole: 0, or the module is sheared as it turns. */
    readonly lean: number;
    /** What is drawn as things stand (the pad and the line included), and what is solid. */
    readonly counts: { drawCalls: number; triangles: number; colliders: number };
    readonly spots: typeof SPOTS;
    /** Give the rover the module's rate and line its nose up with the bar, where it floats. False unless a run is on. */
    match(): boolean;
    /** The clamps let go, as rise held does. False unless docked. */
    release(): boolean;
    /** Times the far net caught a rover the line should have had. */
    readonly recalls: number;
  };
}

/** Said once: the dock was built before its activity was in the world's data. */
let warned = false;

/** A dock that builds nothing and does nothing: what stands in before the activity is wired. */
function inert(): DockSystem {
  return {
    debug: {
      start: () => false,
      phase: 'idle',
      module: { x: AXIS.x, y: PLATE_Y, z: AXIS.z, angle: 0, rate: 0, sense: 1 },
      error: { rate: 0, phase: 0, offset: 0, height: 0 },
      ok: { rate: false, phase: false, place: false },
      cone: false,
      knocks: 0,
      tide: { x: 0, z: 0, share: 0 },
      reel: { on: false, distance: 0, seconds: 0 },
      float: null,
      lean: 0,
      counts: { drawCalls: 0, triangles: 0, colliders: 0 },
      spots: SPOTS,
      match: () => false,
      release: () => false,
      recalls: 0,
    },
  };
}

/** Build what is drawn and solid, a slice at a time; whatever was made is taken back if a slice throws. */
async function construct(ctx: GameContext, def: ActivityDef, breath: () => Promise<void>): Promise<{ props: PropSet; collar: DockModule; around: DockSurround }> {
  // First: it tells the kit which detail to build at.
  const props = createPropSet(ctx, 'blackhole-dock');
  let collar: DockModule | null = null;
  let around: DockSurround | null = null;
  try {
    collar = buildModule(ctx, ctx.reducedMotion);
    await breath();
    around = buildSurround(ctx, { title: def.title, motes: ctx.quality.settings.detail >= 0.6 });
    await breath();
    return { props, collar, around };
  } catch (err) {
    around?.dispose();
    collar?.dispose();
    props.dispose();
    throw err;
  }
}

/** `breath`: the slice point between pieces of the build (a site's own). */
export async function createDock(ctx: GameContext, hole: Hole | null, breath: () => Promise<void> = () => Promise.resolve()): Promise<DockSystem> {
  // The definition is the world's data: looked up, not declared.
  const def = WORLDS[WORLD].activities.find((activity) => activity.id === DOCK_ID);
  if (!def) {
    if (!warned) console.warn(`[zemanister] the dock is not wired: the black hole's data has no activity "${DOCK_ID}", so nothing of it is built`);
    warned = true;
    return inert();
  }
  const still = ctx.reducedMotion;
  const zone = WORLDS[WORLD].zones[0];
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const rigOf = (): CameraSystem | undefined => ctx.cameraRig as CameraSystem | undefined;
  const audioOf = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  /** How fast the module turns, rad/s. */
  const pace = still ? SPIN.calm : SPIN.rate;

  const { props, collar, around } = await construct(ctx, def, breath);
  // The last slice: from here on everything is made in one go, so that nothing can be used half made.
  await breath();

  /* ---------------------------------------------------------------- state */
  let phase: DockPhase = 'idle';
  /** Which way the module turns, its rate, and where its bar points: where the body stands now, radians, not wrapped. */
  let sense: 1 | -1 = 1;
  let rate = sense * pace;
  let angle = 0;
  /** The float this system has the rover on; null: it has no rover afloat. */
  let float: DockFloat | null = null;
  /** This system holds the rover (the count). */
  let holding = false;
  /** This system is placing the rover: the 'rover:teleport' that follows is its own. */
  let moving = false;
  /** This system is starting a run: the cancel of the run before is its own doing. */
  let starting = false;
  /** In a run, in the cone; and the view has been asked to rest over the collar. */
  let coned = false;
  let rested = false;
  /** A failed touch may be dealt: none since the last one until the rover has been up again. */
  let armed = true;
  /** Seconds the rover has been matched on the plate; seconds rise has been held on the collar, and whether it was let go first. */
  let closing = 0;
  let rise = 0;
  let riseArmed = false;
  let knocks = 0;
  let recalls = 0;
  /** Seconds left of the rails' flash, of "Knocked off" on the panel, of the thrown float, and until the hatch is heard. */
  let flash = 0;
  let knocked = 0;
  let loft = 0;
  let hatchIn = 0;
  /** The line the run panel was last given, the table it came from (null: none, it stands alone), and how long ago that was. */
  let said: string | null = null;
  let saidFrom: readonly string[] | null = null;
  let saidAge = 0;
  /** What has been said this visit. */
  const told = { spin: false, reel: false };
  /** The reel: where it sets the rover down, whether it is letting it down, how long it has lasted and stood, metres to go, and the notice it is still to be announced by (null: none, or said). */
  const reel: { x: number; z: number; down: boolean; seconds: number; stall: number; distance: number; notice: string | null } = { x: HOME.x, z: HOME.z, down: false, seconds: 0, stall: 0, distance: 0, notice: null };
  /** A step or a frame threw: said once. */
  let faulted = false;

  /** What pushes the rover besides this system, as of the last fixed step; what this system gave on it; and whether it was asked at all. */
  const foreign = { x: 0, y: 0, z: 0 };
  const own = { x: 0, y: 0, z: 0 };
  let sampled = false;

  /** The rover's body as the last step left it: where, how it is turned, how fast it moves and turns; and its heading. */
  const at = { x: 0, y: 0, z: 0 };
  const turned = { x: 0, y: 0, z: 0, w: 1 };
  const vel = { x: 0, y: 0, z: 0 };
  const spin = { x: 0, y: 0, z: 0 };
  let nose = 0;
  const error = { rate: 0, phase: 0, offset: 0, height: 0 };
  const ok = { rate: false, phase: false, place: false };
  /** Scratch: an impulse, a pose given by hand, the lean of one point. */
  const impulse = { x: 0, y: 0, z: 0 };
  const pose = new THREE.Quaternion();
  const leaned = { x: 0, z: 0 };
  /** A failed touch, as the audio hears it: metal struck, at the collar. */
  const thump = { kind: 'rover', other: 'metal', force: 2600, position: new THREE.Vector3(AXIS.x, PLATE_Y, AXIS.z) } satisfies GameEvents['physics:impact'];
  /** The two tones' options, written to instead of made anew: both sound from the collar. */
  const collarAt = { x: AXIS.x, y: PLATE_Y, z: AXIS.z };
  const carrierHz = degreeToHz(TONES.degree);
  const carrier = { tone: tunerTone(carrierHz), at: collarAt };
  const dial = { tone: tunerTone(carrierHz + TONES.rest), at: collarAt };
  /** Where the view rests in the cone and on the collar. */
  const REST = { pitch: CONE.pitch } as const;

  /** Read the rover's body, and how far it is off the module as that stands (`angle`). */
  const measure = (rover: RoverSystem): void => {
    rover.body.translation(at);
    rover.body.rotation(turned);
    rover.body.linvel(vel);
    rover.body.angvel(spin);
    // The heading of a body that may not be level: where its -Z points along the ground.
    nose = Math.atan2(2 * (turned.x * turned.z + turned.w * turned.y), 1 - 2 * (turned.x * turned.x + turned.y * turned.y));
    error.rate = spin.y - rate;
    error.phase = wrapHalf(nose - angle);
    error.offset = Math.hypot(at.x - AXIS.x, at.z - AXIS.z);
    error.height = at.y - RIDE - PLATE_Y;
    ok.rate = Math.abs(error.rate) <= MATCH.rate;
    ok.phase = Math.abs(error.phase) <= MATCH.phase;
    ok.place = error.offset <= MATCH.place;
  };

  /* --------------------------------------------------------------- cards */
  const facts = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(DOCK_ID);
    const medals = def.medals;
    return [
      { label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) },
      ...(medals ? [{ label: 'Gold', value: formatResult(def, medals[0]) }, { label: 'Silver', value: formatResult(def, medals[1]) }, { label: 'Bronze', value: formatResult(def, medals[2]) }] : []),
    ];
  };
  const card: CardData = {
    kicker: zone.name,
    title: def.title,
    body: still
      ? 'A module turns slowly off the rim. Float out over it, wait until its bar lies along your nose, and sink onto the collar between the rails. Inside the ring of light the pull of the hole is all but gone. The clock runs from GO until the clamps close.'
      : 'A module spins off the rim, a turn every three and a half seconds. Float out over it and spin up until it stands still under you: out here turning is a push that stays, and the brake takes it off. Line up with its bar and sink onto the collar between the rails. Inside the ring of light the pull of the hole is all but gone. The clock runs from GO until the clamps close.',
    facts: facts(),
    tags: ['Timed', 'Docking'],
    accent: ACCENT,
  };

  /* ------------------------------------------------------- small switches */
  const running = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === DOCK_ID;
  };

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

  /** Put the rover on one of the dock's floats (plan.ts `FLOATS`). Said to the rover only when it changes. */
  const setFloat = (next: DockFloat): void => {
    if (next === float) return;
    float = next;
    roverOf()?.setWeightless(FLOATS[next]);
  };

  /** Ask the view to rest over the collar, or let it go. Said when it changes, not every step. */
  const rest = (on: boolean): void => {
    if (on === rested) return;
    rested = on;
    rigOf()?.setRest(on ? REST : null);
  };

  /** Give the run panel a line (null: it has none of ours any more). `table`: the table the line is of, if its figure alone will change. */
  const say = (line: string | null, table: readonly string[] | null = null): void => {
    said = line;
    saidFrom = table;
    saidAge = 0;
    if (line !== null) ctx.activities.setStatus(line);
  };

  /* --------------------------------------------------------------- again */
  // An offer without a pad that rides with a rover adrift (`yields`: wherever the rover is at
  // something else, that has the key).
  const again: Interactable = { id: AGAIN_ID, position: new THREE.Vector3(), radius: AGAIN_RADIUS, prompt: 'Dock again', yields: true, onActivate: () => void castOff() };
  let againListed = false;
  const listAgain = (on: boolean): void => {
    if (on === againListed) return;
    againListed = on;
    if (on) ctx.interactions.add(again);
    else ctx.interactions.remove(AGAIN_ID);
  };

  /* ------------------------------------------------------------- the ends */
  /**
   * Put everything of a run away: the run itself (`reason`, if one of ours is on), the hold,
   * the hint to the view, the riding offer, the line, the lights. The rover is not moved.
   * `release`: it is left where it is (somebody else has it, or the world is going), so the
   * weight this system took from it is given back; otherwise whoever placed it has done that.
   */
  const putAway = (reason: string, release: boolean): void => {
    if (phase === 'idle') return;
    // First: the cancel below then finds nothing of ours left to answer.
    phase = 'idle';
    if (running()) ctx.activities.cancel(reason);
    hold(false);
    coned = false;
    rest(false);
    listAgain(false);
    collar.lamp('out');
    collar.pip(-1);
    around.reel(null);
    closing = rise = flash = knocked = loft = hatchIn = 0;
    say(null);
    if (release && float !== null) roverOf()?.setWeightless(null);
    float = null;
  };

  /**
   * The line takes the rover. `inPlace`: it flew in over the deck by itself, and is let down
   * where it came in (no nearer the rim than `DECK.keep`); otherwise it is towed to `HOME`.
   */
  const beginReel = (inPlace: boolean): void => {
    const rover = roverOf();
    if (!rover) {
      putAway('', false);
      return;
    }
    rover.body.translation(at);
    phase = 'reel';
    hold(false);
    coned = false;
    rest(false);
    listAgain(false);
    collar.lamp('out');
    closing = rise = loft = 0;
    say(null);
    reel.seconds = reel.stall = 0;
    // What it is announced by: nothing for a rover that flew home and is only let down; the
    // long line the first time a rover is fetched from outside the bay; the short one otherwise.
    reel.notice = inPlace ? null : !told.reel && outOfBay(Math.hypot(at.x - AXIS.x, at.z - AXIS.z), at.y) ? SAID.reel : SAID.reeling;
    reel.down = inPlace;
    if (inPlace) {
      const dx = at.x - STATION.x;
      const dz = at.z - STATION.z;
      const out = Math.hypot(dx, dz);
      const inward = out > DECK.keep ? DECK.keep / out : 1;
      reel.x = STATION.x + dx * inward;
      reel.z = STATION.z + dz * inward;
    } else {
      reel.x = HOME.x;
      reel.z = HOME.z;
    }
    reel.distance = Math.hypot(reel.x - at.x, reel.z - at.z);
    setFloat('reel');
  };

  /** The reel is over: the rover's weight is back, half a metre over the deck, and it comes down on its wheels. */
  const land = (rover: RoverSystem): void => {
    phase = 'idle';
    rover.setWeightless(null);
    float = null;
    around.reel(null);
  };

  /** The clamps let go: adrift over the collar, free to go again or to fly home. */
  const castLoose = (): void => {
    phase = 'adrift';
    rise = 0;
    setFloat('open');
    rest(false);
    collar.lamp('out');
    listAgain(true);
  };

  /* ------------------------------------------------------------ cast off */
  function castOff(forced?: 1 | -1): boolean {
    const rover = roverOf();
    if (!rover || rover.stowed || ctx.worlds.current.id !== WORLD) return false;
    const run = ctx.activities.current;
    // (Not twice in one count; nor from where a fall has the rover, behind anybody's curtain, with a flight on, or off the line.)
    if (run !== null && run.def.id === DOCK_ID && run.phase === 'countdown') return false;
    if (phase === 'reel' || hole?.falling || hole?.away || ctx.state.cinematic || ctx.state.transit || ctx.flight?.busy) return false;
    // Cancels whatever was running, a docking of ours included: that cancel is not answered.
    starting = true;
    try {
      ctx.activities.start(DOCK_ID);
    } finally {
      starting = false;
    }
    listAgain(false);
    coned = false;
    rest(false);
    collar.lamp('out');
    armed = true;
    closing = rise = flash = knocked = loft = hatchIn = 0;
    knocks = 0;
    // The other way from last time, and turned so that at GO the bar lies square across the
    // rover's nose. (The body is put there at once: the view is cut by the move below.)
    sense = forced ?? (sense === 1 ? -1 : 1);
    rate = sense * pace;
    angle = SQUARE - rate * (ctx.activities.current?.countdown ?? 0);
    collar.setAngle(angle);
    // Afloat on the mark. The float is set after the move, which would end it; both are this
    // system's own, and `moved` does not answer them.
    moving = true;
    try {
      rover.teleport(MARK.x, MARK.z, MARK.heading, MARK.tyres);
      float = null;
      setFloat('open');
    } finally {
      moving = false;
    }
    hold(true);
    phase = 'countdown';
    say(OUT);
    if (!told.spin) {
      told.spin = true;
      ctx.events.emit('ui:notice', { text: SAID.spin });
    }
    return true;
  }

  /* ------------------------------------------------------------- the pad */
  props.beacon(
    { id: SYSTEM_ID, position: new THREE.Vector3(PAD.x, 0, PAD.z), radius: 3, prompt: 'Cast off', card, onActivate: () => void castOff() },
    // No floating marker: the mast beside it is what shows from afar.
    { color: ACCENT, radius: 1.9, focusGlow: 0.5, marker: false },
  );

  /* ------------------------------------------------------------ the push */
  /** The tow of a reel, m/s², written to `out`: see plan.ts `REEL`. */
  const tow = (p: Readonly<Vec3Like>, v: Readonly<Vec3Like>, out: Vec3Like): void => {
    const tyres = p.y - RIDE;
    const dx = reel.x - p.x;
    const dz = reel.z - p.z;
    // The way out from the station's middle, and from the module's axis.
    const ox = p.x - STATION.x;
    const oz = p.z - STATION.z;
    const o = Math.hypot(ox, oz) || 1;
    const ax = p.x - AXIS.x;
    const az = p.z - AXIS.z;
    const rho = Math.hypot(ax, az);
    let wantX: number;
    let wantY: number;
    let wantZ: number;
    if (tyres < 0 && ctx.terrain.surfaceAt(p.x - (ox / o) * REEL.reach, p.z - (oz / o) * REEL.reach) !== 'void') {
      // Under the station's deck, or less than a hull's reach outboard of its rim: out first, level, until the whole hull is clear of the rim. (Lifted sooner, its top would be held against the deck from below.)
      wantX = (ox / o) * REEL.clear;
      wantY = 0;
      wantZ = (oz / o) * REEL.clear;
    } else if (p.y < PLATE_Y && rho < MODULE.boom.reach + REEL.reach) {
      // Under the module, or in the sweep of what hangs off it: out first likewise, straight away from the axis. (Dead under the axis there is no such way: away from the hole.)
      const onAxis = rho < 1e-3;
      wantX = (onAxis ? -HOLEWARD.x : ax / rho) * REEL.clear;
      wantY = 0;
      wantZ = (onAxis ? -HOLEWARD.z : az / rho) * REEL.clear;
    } else {
      const far = Math.hypot(dx, dz);
      // The height it is carried at (its tyres over the deck's level): over everything that stands in the bay while home is far, coming down as home comes near; the deck once it is let down.
      const carry = reel.down ? 0 : REEL.over + Math.min(REEL.glide, Math.max(0, far - REEL.near) * REEL.slope);
      const dy = RIDE + carry - p.y;
      // Up before across: drawn in full only within `under` of that height and not at all twice as far under it, so that it is over every pole before it moves. (The height has its own ask. As a share of the whole way to a point over home, a rover far out would climb only as it came.)
      const across = reel.down ? 1 : Math.min(1, Math.max(0, 2 - dy / REEL.under));
      const run = far > 1e-3 ? (Math.min(REEL.speed, REEL.gain * far) / far) * across : 0;
      wantX = dx * run;
      wantY = Math.max(-REEL.speed, Math.min(REEL.speed, REEL.gain * dy));
      wantZ = dz * run;
    }
    // What the float's own thrusters would take of that speed is given too (they hold a rover
    // to what the stick asks: hands off, to rest), and the whole of what pulls it otherwise
    // is taken away: whatever the hole does out here, the line wins.
    const drag = FLOATS.reel.response;
    out.x = REEL.response * (wantX - v.x) + drag * wantX - foreign.x;
    out.y = REEL.response * (wantY - v.y) + drag * wantY - foreign.y;
    out.z = REEL.response * (wantZ - v.z) + drag * wantZ - foreign.z;
    const most = Math.hypot(out.x, out.y, out.z);
    if (most > REEL.most) {
      const cut = REEL.most / most;
      out.x *= cut;
      out.y *= cut;
      out.z *= cut;
    }
  };

  const push = roverOf()?.addPush({
    world: WORLD,
    sample(p, v, out) {
      sampled = true;
      if (phase === 'reel') {
        tow(p, v, out);
      } else {
        const dx = AXIS.x - p.x;
        const dz = AXIS.z - p.z;
        const rho = Math.hypot(dx, dz);
        let x = 0;
        let y = 0;
        let z = 0;
        if (phase === 'run' && inCone(p.y - RIDE - PLATE_Y, rho)) {
          // The cone's guide: to the axis, damped across.
          x = CONE.pull * dx - CONE.damp * v.x;
          z = CONE.pull * dz - CONE.damp * v.z;
          const most = Math.hypot(x, z);
          if (most > CONE.most) {
            x *= CONE.most / most;
            z *= CONE.most / most;
          }
        } else if (phase === 'docked') {
          // The clamps: to its seat on the collar.
          x = CLAMP.pull * dx - CLAMP.damp * v.x;
          y = CLAMP.pull * (SEAT - p.y) - CLAMP.damp * v.y;
          z = CLAMP.pull * dz - CLAMP.damp * v.z;
          const most = Math.hypot(x, y, z);
          if (most > CLAMP.most) {
            const cut = CLAMP.most / most;
            x *= cut;
            y *= cut;
            z *= cut;
          }
        }
        // The Still: most of what else pushes is taken back, whoever is in it.
        const share = stillShare(rho);
        out.x = x - share * foreign.x;
        out.y = y - share * foreign.y;
        out.z = z - share * foreign.z;
      }
      own.x = out.x;
      own.y = out.y;
      own.z = out.z;
    },
  });

  /* --------------------------------------------------------------- a run */
  /** A failed touch. */
  const knock = (rover: RoverSystem): void => {
    impulse.x = impulse.z = 0;
    impulse.y = ((still ? KNOCK.calmUp : KNOCK.up) - vel.y) * MASS;
    rover.body.applyImpulse(impulse, true);
    impulse.y = KNOCK.share * (rate - spin.y) * INERTIA;
    rover.body.applyTorqueImpulse(impulse, true);
    knocks++;
    armed = false;
    closing = 0;
    // Thrown, with sink held or not: before the rover's own step, which would have the throw back at once.
    loft = KNOCK.loft;
    setFloat('thrown');
    flash = KNOCK.flash;
    knocked = KNOCK.say;
    collar.lamp('flash');
    say(KNOCKED);
    audioOf()?.play('miss');
    // Staged by hand, as the event allows: the hull never met the plate.
    thump.position.set(at.x, PLATE_Y, at.z);
    ctx.events.emit('physics:impact', thump);
    rigOf()?.shake(0.3);
  };

  /** The clamps close: the run is finished, and the rover rides the module. */
  const dock = (): void => {
    if (ctx.activities.finish() === null) return;
    phase = 'docked';
    closing = loft = 0;
    coned = false;
    setFloat('docked');
    rest(true);
    collar.lamp('go');
    // Rise still down from the way in does not cast off: it counts once it has been let go.
    rise = 0;
    riseArmed = !ctx.input.state.hop;
    const audio = audioOf();
    if (audio) {
      audio.play('latch');
      for (const [degree, note] of NOTES) audio.tone(degree, note);
    }
    hatchIn = HATCH;
    ctx.events.emit('ui:notice', { text: SAID.docked });
  };

  /** Tell the run panel what is still to do. A line of the table last read from, whose figure alone has changed, is written ten times a second at the most. */
  const tell = (dt: number): void => {
    let table: readonly string[] | null = null;
    let line: string;
    if (knocked > 0) {
      line = KNOCKED;
    } else if (!ok.rate) {
      // The rover turns less to the left than the module does: spin left. And the other way about.
      table = error.rate < 0 ? SPIN_LEFT : SPIN_RIGHT;
      line = table[Math.min(FASTEST, Math.round(Math.abs(error.rate) * DEG))];
    } else if (!ok.phase) {
      // The nose is to the left of the bar: nudge right. (With reduced motion the bar comes round by itself.)
      table = still ? WAIT : error.phase > 0 ? NUDGE_RIGHT : NUDGE_LEFT;
      line = table[Math.min(90, Math.round(Math.abs(error.phase) * DEG))];
    } else {
      line = ok.place ? SINK : CENTRE;
    }
    saidAge += dt;
    if (line === said || (table !== null && table === saidFrom && saidAge < STATUS_EVERY)) return;
    say(line, table);
  };

  /** One fixed step with something of a run out: the rover has been measured. */
  const step = (dt: number, rover: RoverSystem): void => {
    // Somebody else has put the rover away, or has it for a flight: it is theirs.
    if (rover.stowed || ctx.flight?.busy) {
      putAway('Boarded the rocket', true);
      return;
    }
    const run = ctx.activities.current;
    const ours = run !== null && run.def.id === DOCK_ID ? run : null;
    if ((phase === 'countdown' || phase === 'run') && ours === null) {
      // Ended without telling us (should not happen: the events below cover it).
      beginReel(false);
      return;
    }
    if (phase === 'countdown') return;
    // The net far outside. (The recall is heard below as any other: everything is put away.)
    if (error.offset > NET.radius || at.y < NET.under) {
      recalls++;
      rover.respawn();
      return;
    }
    // Out here without the float (nothing should end it and leave the rover): afloat again.
    if (!rover.weightless && float !== null) rover.setWeightless(FLOATS[float]);
    if (flash > 0) flash -= dt;
    if (knocked > 0) knocked -= dt;

    if (phase === 'run') {
      if (ours === null || ours.phase !== 'running') return;
      if (ours.time > LIMIT) {
        // (The cancel is heard below: the line takes the rover.)
        ctx.activities.cancel('Out of time');
        return;
      }
      if (outOfBay(error.offset, at.y)) {
        ctx.activities.cancel('Left the dock');
        return;
      }
      coned = inCone(error.height, error.offset);
      rest(coned);
      // The bay goes on under the module, and there the tyres' height over the plate is below
      // zero: the cradle is touched, and the clamps close, from over the collar alone. (The
      // floor is the drum's top: a hull lying on the plate has its tyres 0.36 m under the
      // plate's top, and one that is under the drum 4.26 m.)
      const over = error.height > -(MODULE.thick + MODULE.neck);
      if (!armed) {
        if (error.height > KNOCK.rearm) armed = true;
      } else if (over && error.height <= KNOCK.height && error.offset <= KNOCK.cradle && !(ok.rate && ok.phase)) {
        knock(rover);
        return;
      }
      // Thrown, until it is up again (or the throw is spent); else fine in the cone, open outside it.
      if (loft > 0) loft = armed ? 0 : loft - dt;
      setFloat(loft > 0 ? 'thrown' : coned ? 'fine' : 'open');
      closing = over && error.height <= MATCH.height && ok.rate && ok.phase && ok.place ? closing + dt : 0;
      if (closing >= MATCH.hold) {
        dock();
        return;
      }
      collar.lamp(flash > 0 ? 'flash' : !ok.rate ? 'out' : ok.phase && ok.place ? 'go' : 'matched');
      tell(dt);
      return;
    }

    if (phase === 'docked') {
      // The clamps' turn: the yaw rate brought to the module's, and the nose to the bar.
      impulse.x = impulse.z = 0;
      impulse.y = (rate - CLAMP.turn * error.phase - spin.y) * Math.min(1, CLAMP.grip * dt) * INERTIA;
      rover.body.applyTorqueImpulse(impulse, true);
      if (!ctx.input.state.hop) {
        riseArmed = true;
        rise = 0;
      } else if (riseArmed) {
        rise += dt;
      }
      // Rise held; or something has had it off the collar all the same.
      if (rise >= CLAMP.rise || error.offset > KNOCK.cradle || error.height > KNOCK.rearm) castLoose();
      return;
    }

    if (phase === 'adrift') {
      if (outOfBay(error.offset, at.y)) {
        beginReel(false);
        return;
      }
      // Flown in over the deck by itself: let down there.
      const dx = at.x - STATION.x;
      const dz = at.z - STATION.z;
      if (at.y - RIDE > 0 && dx * dx + dz * dz < DECK.land * DECK.land) beginReel(true);
      return;
    }

    // On the line.
    reel.seconds += dt;
    if (reel.seconds > REEL.patience) {
      recalls++;
      rover.respawn();
      return;
    }
    reel.distance = Math.hypot(reel.x - at.x, reel.z - at.z);
    if (!reel.down) {
      if (reel.distance <= REEL.near) reel.down = true;
      return;
    }
    // Let down: the float ends just over the deck, or on whatever the rover has come to stand on instead.
    reel.stall = Math.abs(vel.y) < REEL.slow ? reel.stall + dt : 0;
    if (at.y - RIDE <= REEL.land || reel.stall >= REEL.stall) land(rover);
  };

  /** Something here threw: said once, and everything is put away (a rover adrift must not be left with no net). */
  const fault = (err: unknown): void => {
    if (!faulted) console.error('[zemanister] the dock failed and has put everything away', err);
    faulted = true;
    try {
      putAway('The dock failed', true);
    } catch {
      phase = 'idle';
      float = null;
    }
  };

  /* -------------------------------------------------------------- events */
  /**
   * The rover was placed by somebody else, which has ended its float. Still in the bay (a
   * test's teleport from one spot of it to another): afloat again where it is, and whatever
   * was on goes on. Out of it: everything is put away behind it.
   */
  const moved = (reason: string): void => {
    if (moving || phase === 'idle') return;
    const rover = roverOf();
    if (rover && ctx.worlds.current.id === WORLD) {
      rover.body.translation(at);
      if (!outOfBay(Math.hypot(at.x - AXIS.x, at.z - AXIS.z), at.y)) {
        // (Off the collar, the clamps have let go.)
        if (phase === 'docked') castLoose();
        const mine: DockFloat = float ?? 'open';
        float = null;
        setFloat(mine);
        // The rig lets go of a rest whenever the rover is placed: it is asked again on the next step.
        rested = false;
        return;
      }
    }
    putAway(reason, false);
  };

  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== DOCK_ID) return;
      if (phase !== 'countdown') {
        // Started by somebody else, with no rover cast off: nothing here would ever end it.
        ctx.activities.cancel('Cast off from the pad');
        return;
      }
      hold(false);
      phase = 'run';
      say(null);
    }),
    ctx.events.on('activity:finish', (result) => {
      if (result.id === DOCK_ID) card.facts = facts();
    }),
    ctx.events.on('activity:cancel', ({ id }) => {
      // (A cancel of this system's own making, or one with nothing of a run out, is dealt with where it was made.)
      if (id !== DOCK_ID || starting || (phase !== 'countdown' && phase !== 'run')) return;
      // Left for another world: the rover stands there already, and its float went with the move.
      if (ctx.worlds.current.id !== WORLD) {
        putAway('', false);
        return;
      }
      // The run is over and the rover is still afloat out here: the line brings it back.
      beginReel(false);
    }),
    ctx.events.on('activity:records', () => {
      card.facts = facts();
    }),
    ctx.events.on('rover:teleport', () => moved('Left the dock')),
    // The reset key, or a recall: the rover stands on the station already.
    ctx.events.on('rover:respawn', ({ cause }) => moved(cause === 'reset' ? 'Rover reset' : 'Rover recalled')),
    ctx.events.on('world:change', ({ from }) => {
      if (from === WORLD) putAway('Left the dock', false);
    }),
    // Boarding the rocket ends it there, before the flight's pictures.
    ctx.events.on('flight:phase', ({ phase: flight, from }) => {
      if (flight === 'board' && from === WORLD) putAway('Boarded the rocket', true);
    }),
    // Another run of this world has begun (the dive, the orbit): the offer to dock again goes.
    ctx.events.on('activity:countdown', ({ id }) => {
      if (id !== DOCK_ID) listAgain(false);
    }),
  ];

  /* --------------------------------------------------------------- debug */
  const counted = { drawCalls: 0, triangles: 0 };
  /** Count what is drawn under `object` as things stand. */
  const tally = (object: THREE.Object3D): void => {
    if (!object.visible) return;
    const drawn = object as THREE.Mesh;
    if (drawn.isMesh || (object as THREE.Sprite).isSprite) {
      const geometry = drawn.geometry;
      const corners = geometry.index ? geometry.index.count : (geometry.getAttribute('position')?.count ?? 0);
      const copies = (object as THREE.InstancedMesh).isInstancedMesh ? (object as THREE.InstancedMesh).count : 1;
      counted.drawCalls++;
      counted.triangles += (corners / 3) * copies;
    }
    for (const child of object.children) tally(child);
  };
  /** The measures as they stand this instant (a check may ask between two steps). */
  const look = (): void => {
    const rover = roverOf();
    if (rover) measure(rover);
  };
  const moduleView = {
    x: AXIS.x,
    y: PLATE_Y,
    z: AXIS.z,
    get angle(): number {
      return angle;
    },
    get rate(): number {
      return rate;
    },
    get sense(): 1 | -1 {
      return sense;
    },
  };
  const tideView = {
    get x(): number {
      return foreign.x;
    },
    get z(): number {
      return foreign.z;
    },
    get share(): number {
      look();
      return stillShare(error.offset);
    },
  };
  const reelView = {
    get on(): boolean {
      return phase === 'reel';
    },
    get distance(): number {
      return phase === 'reel' ? reel.distance : 0;
    },
    get seconds(): number {
      return phase === 'reel' ? reel.seconds : 0;
    },
  };

  return {
    fixedUpdate(dt) {
      const rover = roverOf();
      if (rover) {
        // What else pushes the rover: the last step's whole sum, less what this system gave on
        // it (nothing, if the rover was held, put away or carried, and never asked).
        if (!sampled) own.x = own.y = own.z = 0;
        sampled = false;
        foreign.x = rover.push.x - own.x;
        foreign.y = rover.push.y - own.y;
        foreign.z = rover.push.z - own.z;
        measure(rover);
        if (phase !== 'idle') {
          try {
            step(dt, rover);
          } catch (err) {
            fault(err);
          }
        }
      }
      // The module turns: by the run's own clock while one counts down or runs (so the bar is
      // square at GO to the step, and where the clock says ever after), by itself otherwise.
      const run = ctx.activities.current;
      if (run !== null && run.def.id === DOCK_ID && phase === 'countdown') angle = SQUARE - rate * run.countdown;
      else if (run !== null && run.def.id === DOCK_ID && phase === 'run') angle = SQUARE + rate * run.time;
      else angle += rate * dt;
      collar.turnTo(angle);
    },

    update(dt, elapsed) {
      try {
        props.update(dt, elapsed);
        if (hatchIn > 0) {
          hatchIn -= dt;
          if (hatchIn <= 0) audioOf()?.play('hatch');
        }
        const rover = roverOf();
        if (!rover) return;
        // The pip: the stud under the rover's nose, while there is a rate to read.
        collar.pip(phase === 'run' || phase === 'docked' ? (((Math.round((wrapPi(rover.heading - angle) / TAU) * MODULE.studs) % MODULE.studs) + MODULE.studs) % MODULE.studs) : -1);
        // The line, from the mast to the rover.
        around.reel(phase === 'reel' && !rover.stowed ? rover.position : null);
        if (againListed) again.position.copy(rover.position);
        if (phase === 'reel' && reel.notice !== null && reel.seconds >= REEL.say) {
          // Once it has lasted (a reel that a quick trip cuts short is never announced).
          ctx.events.emit('ui:notice', { text: reel.notice });
          if (reel.notice === SAID.reel) told.reel = true;
          reel.notice = null;
        }
        // The two tones, from the collar: they beat slower as the rates come together.
        const run = ctx.activities.current;
        const audio = audioOf();
        if (audio && phase === 'run' && run !== null && run.phase === 'running') {
          dial.tone = tunerTone(carrierHz + Math.min(TONES.most, TONES.rest + TONES.gain * Math.abs(error.rate)));
          const level = TONES.far + (TONES.near - TONES.far) * (stillShare(error.offset) / STILL.share);
          audio.loop('carrier', level, carrier);
          audio.loop('dial', level, dial);
        }
      } catch (err) {
        fault(err);
      }
    },

    dispose() {
      putAway('The dock closed', true);
      for (const off of offs) off();
      push?.remove();
      props.dispose();
      around.dispose();
      collar.dispose();
    },

    debug: {
      start: (opts) => castOff(opts?.sense === 1 || opts?.sense === -1 ? opts.sense : undefined),
      get phase(): DockPhase {
        return phase;
      },
      module: moduleView,
      get error() {
        look();
        return error;
      },
      get ok() {
        look();
        return ok;
      },
      get cone(): boolean {
        return coned;
      },
      get knocks(): number {
        return knocks;
      },
      tide: tideView,
      reel: reelView,
      get float(): DockFloat | null {
        return float;
      },
      get lean(): number {
        // The rails' tops, at the plate's rim on the side of the hole: nothing of the module stands higher or nearer.
        leanAt(picture, AXIS.x + HOLEWARD.x * MODULE.plate, MODULE_TOP, AXIS.z + HOLEWARD.z * MODULE.plate, leaned);
        return Math.hypot(leaned.x, leaned.z);
      },
      get counts() {
        counted.drawCalls = counted.triangles = 0;
        tally(collar.object);
        tally(around.object);
        tally(props.group);
        return { drawCalls: counted.drawCalls, triangles: Math.round(counted.triangles), colliders: collar.colliders + around.colliders };
      },
      spots: SPOTS,
      match(): boolean {
        const rover = roverOf();
        if (!rover || phase !== 'run' || !rover.weightless) return false;
        measure(rover);
        // The nose along the bar (the end of it that is nearer), and the module's own rate (the scratch vector carries it).
        rover.body.setRotation(pose.setFromAxisAngle(UP, nose - error.phase), true);
        impulse.x = impulse.z = 0;
        impulse.y = rate;
        rover.body.setAngvel(impulse, true);
        return true;
      },
      release(): boolean {
        if (phase !== 'docked') return false;
        castLoose();
        return true;
      },
      get recalls(): number {
        return recalls;
      },
    },
  };
}

/** Build the dock: one install inside its own site, in three slices. */
export async function buildDock(site: WorldHost, hole: Hole | null): Promise<void> {
  await site.install(SYSTEM_ID, 'Mooring the module', (ctx) => createDock(ctx, hole, () => site.breath()));
}

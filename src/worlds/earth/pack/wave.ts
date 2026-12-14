/**
 * THE BIG WAVE on Earth's south beach, installed with the world.
 *
 * A horn sounds; eight seconds later a wall of water six metres tall rises far out to the
 * south and rolls in at 11 m/s. Inside 150 m it slows and breaks, keeps its height to the head
 * of the beach, runs out up the sand at 109 m, and drains back. Outrun it up the beach, paddle
 * out and ride its face, or be caught: lifted well over the rover's own height, swept up the
 * beach and set down by the palms. (Its numbers and its shape are wave/form.ts; what it does
 * to the rover and to what lies loose is wave/force.ts; how it is drawn is wave/look.ts.)
 *
 * PLAYED, NOT SHOWN. Nothing here holds the rover, takes the view, locks a control or covers
 * the HUD, and nobody is respawned or penalised: the wave is water, and the water is real.
 *   - The sea is LIFTED by it (`ctx.water.lift`): the rover floats on the lifted surface, the
 *     buoys and whatever is loose ride it, spray is thrown at it and the camera keeps its lens
 *     over it. `levelAt` stays the still level; the sea's own sheet is not redrawn.
 *   - It pushes (force.ts): down its face, along with the bore, back out with the wash, and up.
 *   - It is drawn where it is felt (look.ts).
 * The sea does not draw back before it comes: that would need the one shader every world's
 * water shares.
 *
 * WHEN ONE COMES. A wait runs down in FREE time only, counted with the physics: the rover on
 * Earth, not stowed and not held, no cinematic, flight, quick trip or scripted view, no run,
 * and no card in focus but the horn's own (an offer that rides with the rover, `yields`, is no
 * card being read: the seed's offer stands wherever a rover rests on the meadow, and the wait
 * would stand still with it). On arrival the wait is 150 to 240 s; the first
 * time in a visit that the rover reaches the sand it is cut to 20 to 30 s. When it has run
 * out a wave starts by itself, once the time has been free for 8 s without a break and the
 * rover was last placed 20 s ago or more. After every wave: 150 to 240 s again. `?wave=0`
 * (`debug.still`): none comes by itself; the horn still calls one.
 *
 * THE HORN POST (the beach builds it, port.ts; `shore.horn` is set here) calls one in at
 * once, with the usual warning. During a run it is refused ("Not during a run."); while a
 * wave is on its way: "The wave is already on its way." Within 16 m of the post, while the
 * sea is calm, the readout shows how long the wait still is.
 *
 * WHAT IT LEAVES ALONE. A run that begins more than 10 s before landfall: the wave subsides
 * over 3 s, without a word. Later than that it lands, but says nothing: no readout, no line,
 * no record. Another world, a flight, a quick trip's curtain, a cinematic, the world
 * unloaded: it is SETTLED at once (the lift cleared, the mesh hidden, the readout gone, the
 * Holiday-makers released, the ride void), and the wait starts over. A reset or a trip within
 * Earth: the ride is void, the wave carries on.
 *
 * THE RIDE. Riding is being in the lifted water (half the hull or more), where it stands a
 * twentieth of its height or more, between 4 m behind the crest and 10 m ahead of it, going
 * shoreward at 55% of the crest's speed or more, inside the ring of buoys. A ride begins at
 * sea: a rover the bore lifts off the sand is carried, not riding. Metres over the ground
 * while riding are counted; a gap of more than a second closes a ride; the wave's score is its
 * longest. A ride of 5 m or more is reported to 'earth.wave' (metres, medals 75 / 50 / 25:
 * reasoned, not measured). One line when the wave is over: "Rode the wave 64 m." (and what
 * it earned), "The wave took you up the beach." (carried 5 m or more and left on the sand),
 * "The wave rolled over you." (any other rover it had), or "Outran the wave." (only for a
 * rover that was in its reach after the horn and never got wet). Nothing for whoever watched.
 *
 * EVERYONE CAN PLAY IT. The horn is the ordinary interact control, on keyboard, touch and
 * pad; riding is driving. With reduced motion the wall is 3.5 m and comes at 7 m/s, the
 * spray is thinner and nothing shakes. The readout carries a line for a screen reader: at the
 * horn ("A big wave is coming from the south. It lands in about forty seconds. …"), when a
 * ride starts, and by the post how long the wait is.
 *
 * RULES IT KEEPS. Nothing is allocated per frame or per step; every string of the readout
 * comes from a table (a line is put together once, when a wave is over). Listeners answer
 * only for this world. `dispose` settles the wave and takes back the push, the lift, the mesh
 * and the listeners.
 *
 * DEBUG: `__zemanister.systems['earth:wave'].debug` (see `WaveDebug`): the wave as it
 * stands, what it did to the rover, how it ended; `start()`, `horn()`, `callIn()`,
 * `settle()`; `marks`, the spots a script puts the rover on. `missing`: there was no sea to
 * roll in on, and the system does nothing.
 *
 * Reckoned, not driven: nobody has seen this wave, been caught by it or ridden it.
 */
import { CONFIG } from '../../../config';
import type { AudioSystem, GameContext, GameEvents, Medal, RoverSystem, System, WaterLift } from '../../../types';
import { BUOY_RING, CX, CZ, HORN, fromCentre } from './layout';
import { createWaveForce, type WaveFurniture } from './wave/force';
import { WAVE, acrossOf, alongOf, brokenAt, crestLanding, crestSpeed, landsIn, pointAt, riseAt, waveHeight, type WaveSea, type WaveState } from './wave/form';
import { createWaveLook } from './wave/look';

const WORLD = 'earth';
/** The body of water it lifts (the pack pours it: ../pack.ts). */
const SEA = 'earth:sea';
/** The record a ride is kept under (the world's data: ../places.ts). */
const ACTIVITY = 'earth.wave';
const STEP = CONFIG.physics.fixedDt;

/**
 * What the beach and the wave share (the pack makes one and hands it to both; neither calls
 * the other). The beach fills `furniture` and sets `shelter`; the wave sets `horn`. Each takes
 * back what it put in when it is disposed.
 */
export interface WaveShore {
  /** The deck chairs and parasols, each with the handle that sends it over. */
  furniture: WaveFurniture[];
  /** Send the Holiday-makers up the sand to their refuge (true), or back to their day. */
  shelter?(on: boolean): void;
  /** Call a wave in now: what the horn's pad does. */
  horn?(): void;
}

export type WavePhase = 'calm' | 'warning' | 'rolling' | 'breaking' | 'wash';
/** Why the wait is not running down, or (`placed`) why a wave that is due has not started. '' when nothing holds it. */
export type WaveHeld = '' | 'arrived' | 'activity' | 'card' | 'flight' | 'stowed' | 'held' | 'placed';
/** Where the rover is, to the wave: out of its reach, on the sand in its reach, or in the water in its reach. */
export type WaveWhere = 'clear' | 'beach' | 'water';

/** How a wave ended. `line` is what was said, '' when nothing was. */
export interface WaveResult {
  kind: 'rode' | 'caught' | 'outran' | 'watched' | 'subsided' | 'settled';
  /** Metres of the longest ride, rounded; 0 without one. */
  metres: number;
  medal: Medal | null;
  improved: boolean;
  line: string;
}

/** What a test may ask of a wave it starts. */
export interface WaveStart {
  /** Seconds from now to landfall (the crest stopping at the end of its run). Under a whole run's length there is no warning: the wall stands up where it would then be. Default: the warning and a whole run, about 41 s. */
  lands?: number;
  /** Metres and m/s instead of the table's. */
  height?: number;
  speed?: number;
  /** Start it whatever is going on: a wave that is on is settled first, and a run, a held rover or a view that is not the visitor's do not stop it. */
  force?: boolean;
}

/** A spot a script puts the rover on: [x, z, heading]. */
export type WaveMark = readonly [number, number, number];

export interface WaveDebug {
  readonly phase: WavePhase;
  /** Seconds since the horn, and seconds to landfall; both 0 when calm. */
  readonly t: number;
  readonly lands: number;
  /** The crest: metres out, its speed now (m/s; 0 before it runs and once it has stopped), the metres it stands over the still sea now, and how far it has broken (0 … 1). */
  readonly crest: number;
  readonly speed: number;
  readonly height: number;
  readonly broken: number;
  /** Seconds of free time to the next wave. */
  readonly next: number;
  /** The rover has reached the sand on this visit. */
  readonly sand: boolean;
  readonly held: WaveHeld;
  /** No wave comes by itself (`?wave=0`). Settable. */
  still: boolean;
  /** Metres the wave lifts the sea by at (x, z) right now: what `ctx.water.liftAt` answers there. */
  heightAt(x: number, z: number): number;
  /** The rover and this wave: where it is; how far it is in the lifted water (0 … 1); whether the wave has had it; whether it rides; the longest ride so far and the record (metres); how far the wave has carried it shoreward and lifted it (metres), and the fastest it went shoreward in it (m/s); the acceleration the wave last gave it (m/s²). */
  readonly rover: {
    readonly where: WaveWhere;
    readonly wet: number;
    readonly caught: boolean;
    readonly riding: boolean;
    readonly ride: number;
    readonly best: number;
    readonly carried: number;
    readonly rose: number;
    readonly fastest: number;
    readonly push: number;
  };
  /** How the last wave ended; null before the first and while one is on. */
  readonly result: WaveResult | null;
  /** Waves begun, waves settled before their end, and why the last of those was. */
  readonly waves: number;
  readonly settles: number;
  readonly lastSettle: string;
  /** Loose bodies shoved on the last look, and pieces of furniture this wave has sent over. */
  readonly swept: number;
  readonly flattened: number;
  readonly look: { readonly visible: boolean; readonly triangles: number; readonly drawnCrest: number };
  /** `beach`: on the sand among the deck chairs, 130 m out, nose up the beach. `sand`: where the walk meets the sand, 121 m out. `lineup`: afloat 176 m out, nose to the shore. `dry`: up the walk, out of its reach. `flank`: east of its width. `horn`: on the horn's pad. */
  readonly marks: Readonly<Record<'beach' | 'sand' | 'lineup' | 'dry' | 'flank' | 'horn', WaveMark>>;
  /** Start a wave now. False if one is on, or something has the rover or the view (unless `force`). */
  start(opts?: WaveStart): boolean;
  /** What the horn's pad does. */
  horn(): 'called' | 'run' | 'already';
  /** Have the next wave due after `seconds` of free time. */
  callIn(seconds: number): void;
  /** Settle the wave that is on, as leaving the world does. */
  settle(): void;
  /** The sea was not there when the wave was built: it does nothing. */
  readonly missing: boolean;
}

/** When a wave may start, and what makes one give way (see the header). */
const WHEN = {
  /** The rover has reached the sand: this far south of the centre, within the wave's width. */
  sand: 118,
  /** No wave starts by itself until the time has been free for this long, nor within this long of the rover having been placed, seconds. */
  free: 8,
  placed: 20,
  /** A run that begins more than this long before landfall makes the wave subside, over this long, seconds. */
  spare: 10,
  subside: 3,
  /** The wall takes at least this long to stand up, seconds: so that one a test starts close in does not appear whole. */
  grow: 1.5,
  /** The horn sounds a second time this long after the first, seconds. */
  again: 3,
  /** The readout shows the wait within this far of the horn's post, metres. */
  post: 16,
} as const;

/**
 * What counts as riding, and as a ride worth keeping (see the header). `sigma` is a twentieth,
 * not a fifth: a rover that is nearly as fast as the wave by itself (a boost, or the slower
 * wall of reduced motion) is taken up low on the face, 6 to 7 m ahead of the crest, where the
 * water stands a tenth to a fifth of the wave. Reckoned, not driven.
 */
const RIDE = { wet: 0.5, sigma: 0.05, behind: 4, ahead: 10, pace: 0.55, gap: 1, least: 5 } as const;
/** A rover the wave carried this far shoreward and left on the sand was taken up the beach; less, or left afloat, and it was rolled over. Metres. */
const TAKEN = 5;
/** Ground this far under the still sea is water to the rover, metres. */
const AWASH = 0.3;
/** The one shake, when the bore reaches the rover: its strength there, and how far from the stopped front it is still felt, metres. */
const JOLT = { strength: 0.5, reach: 40 } as const;
/** The roar: heard out to `far` metres from the crest (a little further, in fact: the 1.15), sounding from `ahead` metres towards it. */
const ROAR = { far: 260, brim: 1.15, curve: 1.5, ahead: 6, low: 0.15 } as const;
/**
 * Where the three splashes are thrown as it breaks: metres either side of the middle line, and
 * at the foot of the face, on the still sea. A ring keeps the height it was thrown at, and the
 * wall moves on: thrown on the face it was left hanging over the back. Reckoned, not driven.
 */
const BREAK = { across: [-36, 0, 36], ahead: WAVE.face } as const;

const RANK: Readonly<Record<Medal, number>> = { bronze: 1, silver: 2, gold: 3 };

/* The readout: every string it can show, made once. */
const READOUT_ID = 'earth:wave';
const TITLE = 'Big wave';
/** "0:00" … "5:00". */
const CLOCK: readonly string[] = Array.from({ length: 301 }, (_unused, seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
/** "0 m" … "200 m": no ride is longer than the sea inside the buoys is wide. */
const METRES: readonly string[] = Array.from({ length: 201 }, (_unused, metres) => `${metres} m`);
const NOTES: Readonly<Record<WaveWhere | 'riding' | 'horn', string>> = {
  clear: 'Watch from here, or paddle out and ride it',
  beach: 'Drive up past the palms',
  water: 'Head for the sand, or turn to the shore and ride it',
  riding: 'Paddle, and steer along the face',
  horn: 'Sound the horn to call one now',
};
/** What a screen reader hears at the horn, by how many tens of seconds the wave is out. */
const SAY_HORN: readonly string[] = ['a few', 'about ten', 'about twenty', 'about thirty', 'about forty', 'about fifty', 'about sixty'].map(
  (count) => `A big wave is coming from the south. It lands in ${count} seconds. Get off the beach, or paddle out and ride it.`,
);
const SAY_RIDING = 'Riding the wave.';
/** And by the post, by how many minutes the wait still is. */
const SAY_NEXT: readonly string[] = ['less than a minute', 'about a minute', 'about two minutes', 'about three minutes', 'about four minutes'].map(
  (wait) => `The next big wave is ${wait} away. Sound the horn to call one now.`,
);
const SAY_STILL = 'No big wave is due. Sound the horn to call one now.';
const NO_RIDE = 'No ride yet';
const SOON = 'Soon';
const ON_CALL = 'When called';

const LINES = {
  took: 'The wave took you up the beach.',
  rolled: 'The wave rolled over you.',
  outran: 'Outran the wave.',
  run: 'Not during a run.',
  already: 'The wave is already on its way.',
} as const;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
/** A number between the two of a [least, most] pair. */
const pick = (range: readonly [number, number]): number => range[0] + Math.random() * (range[1] - range[0]);

/** The horn's post (the beach stands it there: port.ts). */
const POST: readonly [number, number] = [CX + HORN.east, CZ + HORN.south];
const mark = (east: number, south: number, heading: number): WaveMark => [CX + east, CZ + south, heading];
/** The spots a script puts the rover on (see `WaveDebug.marks`). Headings: 0 faces north, up the beach; pi faces the sea. */
const MARKS: WaveDebug['marks'] = {
  beach: mark(0, 130, 0),
  sand: mark(0, 121, Math.PI),
  lineup: mark(0, 176, 0),
  dry: mark(0, 102, Math.PI),
  flank: mark(86, 92, Math.PI),
  horn: mark(HORN.east, HORN.south - HORN.pad, Math.PI),
};

/** The wave of a world whose sea is not there: nothing moves, and its debug says why. */
function noWave(): System & { debug: WaveDebug } {
  return {
    debug: {
      phase: 'calm',
      t: 0,
      lands: 0,
      crest: 0,
      speed: 0,
      height: 0,
      broken: 0,
      next: 0,
      sand: false,
      held: '',
      still: true,
      heightAt: () => 0,
      rover: { where: 'clear', wet: 0, caught: false, riding: false, ride: 0, best: 0, carried: 0, rose: 0, fastest: 0, push: 0 },
      result: null,
      waves: 0,
      settles: 0,
      lastSettle: '',
      swept: 0,
      flattened: 0,
      look: { visible: false, triangles: 0, drawnCrest: 0 },
      marks: MARKS,
      start: () => false,
      horn: () => 'already',
      callIn: () => {},
      settle: () => {},
      missing: true,
    },
  };
}

export function createWave(ctx: GameContext, shore: WaveShore): System & { debug: WaveDebug } {
  const body = ctx.water?.bodies.find((item) => item.id === SEA);
  if (!body) {
    console.warn(`[zemanister] earth: the big wave has no sea to roll in on ("${SEA}" is not there): none will come`);
    return noWave();
  }
  const level = body.level;
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  /** The record a ride is kept under. Not in the world's data: a ride is told, and not kept. */
  const kept = ctx.activities.defs.some((def) => def.id === ACTIVITY);
  if (!kept) console.warn(`[zemanister] earth: there is no activity "${ACTIVITY}" in the world's data: a ride on the big wave is told, not kept`);
  const bestRide = (): number => (kept ? (ctx.activities.record(ACTIVITY).best ?? 0) : 0);

  /* ------------------------------------------------------------- the wave */

  /** The table's sea for this visitor, and the sea of the wave that is on (a test may ask for another). */
  const base: Readonly<WaveSea> = ctx.reducedMotion ? WAVE.calm : WAVE.normal;
  const sea: WaveSea = { ...base };
  const state: WaveState = { crest: sea.riseFrom, amp: 0, speed: 0, broken: 0, washing: false, left: 1 };
  const lift: WaterLift = { heightAt: (x, z) => waveHeight(state, x, z) };
  const look = createWaveLook(ctx, body);
  const force = createWaveForce(ctx, state, sea, level);

  let phase: WavePhase = 'calm';
  /** Seconds since the horn; how long the warning is; when (on that clock) the crest stops. */
  let t = 0;
  let lead = 0;
  let landAt = 0;
  /** Seconds the water has been running back. */
  let washed = 0;
  /** A run began with time to spare: the wave is going down. What is left of it, 1 … 0. */
  let subsiding = false;
  let fade = 1;
  /** The horn has sounded its second time. */
  let again = false;
  /** The one shake has been given. */
  let jolted = false;

  /* ------------------------------------------------------------- the wait */

  /** Seconds of free time to the next wave. */
  let wait = pick(WAVE.every);
  let sand = false;
  /** Seconds the time has been free without a break, and seconds since the rover was last placed. */
  let freeFor = 0;
  let sincePlaced = 0;
  let held: WaveHeld = '';
  let still = ctx.params.get('wave') === '0';
  /** A run was on at the last step. */
  let running = false;

  /* -------------------------------------------------------------- the ride */

  let where: WaveWhere = 'clear';
  /** The rover has been in the wave's reach since the horn; the wave has had it. */
  let reached = false;
  let caught = false;
  let riding = false;
  /** Metres of the ride that is on (0 once it is closed), of the longest of this wave, and seconds since the rover last rode. */
  let rideNow = 0;
  let rideBest = 0;
  let rideGap = Infinity;
  /** Where the wave first had the rover (metres out, and its height), and what it has done with it since. */
  let caughtAlong = 0;
  let caughtY = 0;
  let carried = 0;
  let rose = 0;
  let fastest = 0;
  /** The record, as last read (reading it makes an object: not every frame). */
  let best = bestRide();
  let result: WaveResult | null = null;
  let waves = 0;
  let settles = 0;
  let lastSettle = '';

  /* ----------------------------------------------------------- the readout */

  const first = { label: '', value: '' };
  const second = { label: '', value: '' };
  const readout: GameEvents['ui:readout'] & { note: string; say: string } = { id: READOUT_ID, title: TITLE, cells: [first, second], note: '', say: '' };
  /** What takes the readout away at once. */
  const none: GameEvents['ui:readout'] = { id: READOUT_ID, title: TITLE, cells: [] };
  /** The readout is up. */
  let shown = false;
  /** What a screen reader hears of the wave that is on. */
  let said = '';
  const notice = (text: string): void => ctx.events.emit('ui:notice', { text });
  const metres = (value: number): string => METRES[Math.min(METRES.length - 1, Math.max(0, Math.round(value)))];
  const clock = (seconds: number): string => CLOCK[Math.min(CLOCK.length - 1, Math.max(0, Math.ceil(seconds)))];
  const unshow = (): void => {
    if (!shown) return;
    shown = false;
    ctx.events.emit('ui:readout', none);
  };

  /* -------------------------------------------------------------- the sound */

  const spot = { x: 0, z: 0 };
  /** The roar's options, written to every frame instead of made anew. */
  const roar = { tone: 0, at: { x: 0, y: 0, z: 0 } };
  const HORN_LOW = { voice: 'bass', duration: 2.4 } as const;
  const HORN_UNDER = { voice: 'pad' } as const;
  const soundHorn = (): void => {
    const audio = ctx.audio as AudioSystem | undefined;
    audio?.tone(5, HORN_LOW);
    audio?.tone(0, HORN_UNDER);
  };

  /** One shake, the first time the bore reaches the rover: all of it for a rover it has, less with every metre from where it stops. */
  const jolt = (nearness: number): void => {
    if (jolted) return;
    jolted = true;
    if (nearness > 0) ctx.cameraRig?.shake(JOLT.strength * nearness);
  };

  /* ------------------------------------------------------------ what holds */

  /** Why this is not free time; '' when it is. (Only asked while the rover is on Earth.) */
  const why = (rover: RoverSystem): WaveHeld => {
    if (rover.stowed) return 'stowed';
    if (ctx.flight?.busy || ctx.worlds.travelling || ctx.state.transit || ctx.state.cinematic) return 'flight';
    // The view from the bay after a landing, or any other that is not the visitor's own.
    if (ctx.cameraRig?.scripted) return 'arrived';
    if (rover.held) return 'held';
    if (ctx.activities.current !== null) return 'activity';
    // A card being read holds the wait; a riding offer (the seed's, a "Try again") is not one.
    const focused = ctx.interactions.focused;
    if (focused !== null && focused.id !== HORN.id && focused.yields !== true) return 'card';
    return '';
  };

  /** Where the rover is, to the wave. */
  const whereIs = (rover: RoverSystem): WaveWhere => {
    const { x, z } = rover.position;
    if (Math.abs(acrossOf(x, z)) >= WAVE.half || alongOf(x, z) <= 0 || fromCentre(x, z) <= WAVE.runup) return 'clear';
    return rover.swimming || ctx.terrain.heightAt(x, z) < level - AWASH ? 'water' : 'beach';
  };

  /** Nothing of the last ride counts any more: a new wave, or a rover that was put somewhere else. */
  const voidRide = (): void => {
    reached = caught = riding = false;
    rideNow = rideBest = 0;
    rideGap = Infinity;
    carried = rose = fastest = 0;
  };

  /* ------------------------------------------------------ beginning, ending */

  /** The sea is calm again: nothing lifted, drawn, shown or held up the sand, and the wait starts over. */
  const calmDown = (): void => {
    phase = 'calm';
    state.amp = 0;
    state.speed = 0;
    state.washing = false;
    state.left = 1;
    subsiding = false;
    riding = false;
    ctx.water.lift(SEA, null);
    look.hide();
    shore.shelter?.(false);
    unshow();
    wait = pick(WAVE.every);
    freeFor = 0;
  };

  /** Put the wave away at once (see the header): the rover is somebody else's, or gone. Nothing is said and nothing is kept. */
  const settle = (reason: string): void => {
    if (phase === 'calm') return;
    result = { kind: 'settled', metres: 0, medal: null, improved: false, line: '' };
    settles++;
    lastSettle = reason;
    voidRide();
    calmDown();
  };

  /** The horn sounds: a wave is on its way. */
  const begin = (opts?: WaveStart): void => {
    sea.height = opts?.height ?? base.height;
    sea.speed = opts?.speed ?? base.speed;
    sea.slow = Math.min(base.slow, sea.speed);
    // The usual warning and a whole run; or, for a test, as long a warning as the time it asks for leaves, or the crest where it would be by then.
    lead = WAVE.lead;
    let crest = sea.riseFrom;
    if (opts?.lands !== undefined) {
      const run = landsIn(sea, sea.riseFrom, STEP);
      lead = Math.max(0, opts.lands - run);
      if (opts.lands < run) crest = crestLanding(sea, Math.max(0, opts.lands), STEP);
    }
    t = 0;
    landAt = lead + landsIn(sea, crest, STEP);
    washed = 0;
    fade = 1;
    subsiding = again = jolted = false;
    state.crest = crest;
    state.amp = 0;
    state.speed = 0;
    state.broken = brokenAt(crest);
    state.washing = false;
    state.left = 1;
    phase = 'warning';
    voidRide();
    result = null;
    best = bestRide();
    running = ctx.activities.current !== null;
    said = SAY_HORN[Math.min(SAY_HORN.length - 1, Math.round(landAt / 10))];
    waves++;
    force.reset();
    look.begin(crest);
    ctx.water.lift(SEA, lift);
    shore.shelter?.(true);
    soundHorn();
  };

  /** Keep a ride of `ridden` metres and say what it earned. */
  const keepRide = (ridden: number): WaveResult => {
    let line = `Rode the wave ${ridden} m.`;
    if (!kept) return { kind: 'rode', metres: ridden, medal: null, improved: false, line };
    const before = ctx.activities.record(ACTIVITY).medal;
    const outcome = ctx.activities.report(ACTIVITY, ridden);
    best = bestRide();
    const medal = outcome.medal;
    const earned = medal !== null && (before === null || RANK[medal] > RANK[before]);
    const audio = ctx.audio as AudioSystem | undefined;
    if (outcome.improved) {
      line += earned ? ` A new best, and a ${medal} medal.` : ' A new best.';
      // A short rising figure, in tune with the island.
      audio?.tone(13, { voice: 'pluck' });
      audio?.tone(15, { voice: 'pluck', delay: 0.12 });
      audio?.tone(18, { voice: 'pluck', delay: 0.24 });
    }
    if (earned) audio?.play('score');
    return { kind: 'rode', metres: ridden, medal, improved: outcome.improved, line };
  };

  /** The wave is over by itself: what became of the rover is said, once, and a ride is kept. `subsided`: it gave way to a run, and says nothing. */
  const end = (subsided: boolean): void => {
    // A run that began too late for it to give way: it landed, and is silent about it.
    const silent = subsided || ctx.activities.current !== null;
    const ridden = Math.round(rideBest);
    let outcome: WaveResult;
    if (subsided) outcome = { kind: 'subsided', metres: 0, medal: null, improved: false, line: '' };
    else if (rideBest >= RIDE.least) outcome = silent ? { kind: 'rode', metres: ridden, medal: null, improved: false, line: '' } : keepRide(ridden);
    else if (caught) outcome = { kind: 'caught', metres: 0, medal: null, improved: false, line: silent ? '' : carried >= TAKEN && where !== 'water' ? LINES.took : LINES.rolled };
    else if (reached) outcome = { kind: 'outran', metres: 0, medal: null, improved: false, line: silent ? '' : LINES.outran };
    else outcome = { kind: 'watched', metres: 0, medal: null, improved: false, line: '' };
    result = outcome;
    calmDown();
    if (outcome.line) notice(outcome.line);
  };

  /** What the horn's pad does (and `debug.horn`): a wave now, whatever the wait says and however lately the rover was placed. Not during a run, and not twice. */
  const horn = (): 'called' | 'run' | 'already' => {
    if (ctx.activities.current !== null) {
      notice(LINES.run);
      return 'run';
    }
    if (phase !== 'calm') {
      notice(LINES.already);
      return 'already';
    }
    // (The pad cannot be used from another world; a test that tries gets no wave there.)
    if (ctx.worlds.current.id !== WORLD) return 'already';
    begin();
    return 'called';
  };
  shore.horn = horn;

  /* ------------------------------------------------------------ the stepping */

  /** One fixed step of a wave that is on: the horn's second call, the crest, the break, the wash, and how tall it stands. */
  const advance = (dt: number): void => {
    t += dt;
    if (!again && t >= WHEN.again) {
      again = true;
      soundHorn();
    }
    if (phase === 'warning') {
      if (t < lead) return;
      phase = 'rolling';
    }
    if (phase === 'wash') {
      washed += dt;
      state.left = Math.max(0, 1 - washed / WAVE.wash);
    } else {
      state.speed = crestSpeed(sea, state.crest);
      state.crest = Math.max(WAVE.runup, state.crest - state.speed * dt);
      state.broken = brokenAt(state.crest);
      if (phase === 'rolling' && state.crest <= WAVE.shoal) {
        phase = 'breaking';
        // It breaks: three bursts of spray along the front, with their sound.
        for (let i = 0; i < BREAK.across.length; i++) {
          pointAt(state.crest - BREAK.ahead, BREAK.across[i], spot);
          ctx.water.splash(spot.x, spot.z, 1);
        }
      }
      if (state.crest <= WAVE.runup) {
        phase = 'wash';
        state.washing = true;
        state.speed = 0;
        washed = 0;
      }
    }
    if (subsiding) fade = Math.max(0, fade - dt / WHEN.subside);
    state.amp = sea.height * riseAt(sea, state.crest) * Math.min(1, (t - lead) / WHEN.grow) * state.left * fade;
  };

  /** One fixed step of what the wave and the rover have to do with each other: where it is, whether the wave has it, and the ride. */
  const follow = (rover: RoverSystem, dt: number): void => {
    where = whereIs(rover);
    if (where !== 'clear') reached = true;
    force.feel(rover);
    const felt = force.felt;
    const p = rover.position;
    const wet = !rover.stowed && felt.wet > 0;
    if (wet) {
      if (!caught) {
        caught = true;
        caughtAlong = alongOf(p.x, p.z);
        caughtY = p.y;
        jolt(1);
      }
      carried = Math.max(carried, caughtAlong - alongOf(p.x, p.z));
      rose = Math.max(rose, p.y - caughtY);
      fastest = Math.max(fastest, felt.towards);
    }
    // The bore has stopped short of a rover it never had: felt all the same, the less the further off.
    if (phase === 'wash' && !jolted) {
      const short = Math.hypot(WAVE.runup - alongOf(p.x, p.z), Math.max(0, Math.abs(acrossOf(p.x, p.z)) - WAVE.half));
      jolt(clamp01(1 - short / JOLT.reach));
    }
    const on =
      wet &&
      (phase === 'rolling' || phase === 'breaking') &&
      felt.wet >= RIDE.wet &&
      felt.sigma >= RIDE.sigma &&
      felt.ahead >= -RIDE.behind &&
      felt.ahead <= RIDE.ahead &&
      felt.towards >= RIDE.pace * state.speed &&
      fromCentre(p.x, p.z) < BUOY_RING &&
      // A ride begins over the sea bed; one that is on, or was a second ago, goes on up the sand.
      // (Not `where`: a rover the bore has floated off the sand is swimming, and so in the 'water'.)
      // Asked last: the ground is only looked up for a rover that meets all the rest.
      (rideGap <= RIDE.gap || ctx.terrain.heightAt(p.x, p.z) < level - AWASH);
    if (on) {
      if (!riding) {
        riding = true;
        // A gap of more than a second closed the last ride: this is a new one.
        if (rideGap > RIDE.gap) rideNow = 0;
        said = SAY_RIDING;
      }
      rideGap = 0;
      rideNow += Math.hypot(rover.velocity.x, rover.velocity.z) * dt;
      if (rideNow > rideBest) rideBest = rideNow;
    } else {
      riding = false;
      rideGap += dt;
      if (rideGap > RIDE.gap) rideNow = 0;
    }
  };

  /** The rover was put somewhere (a reset, a recall, a trip, a test): the ride is void, the wave carries on, and none starts by itself for a while. */
  const placed = (): void => {
    if (ctx.worlds.current.id !== WORLD) return;
    sincePlaced = 0;
    voidRide();
  };

  const offs = [
    ctx.events.on('world:change', ({ from, to }) => {
      if (from === WORLD) settle('world');
      if (to !== WORLD) return;
      // A new visit: the wait from the top, and the sand not reached yet.
      wait = pick(WAVE.every);
      sand = false;
      freeFor = 0;
    }),
    ctx.events.on('rover:teleport', placed),
    ctx.events.on('rover:respawn', placed),
    ctx.events.on('cine:begin', () => settle('cinematic')),
    // A quick trip's curtain is about to fall: the game is paused behind it, so this is heard here and not in a step.
    ctx.events.on('ui:transit', ({ active }) => {
      if (active) settle('transit');
    }),
    ctx.events.on('flight:phase', () => settle('flight')),
    // The records were cleared: so was the best ride.
    ctx.events.on('activity:records', () => {
      best = bestRide();
    }),
  ];

  return {
    fixedUpdate(dt) {
      const rover = roverOf();
      if (!rover) return;
      sincePlaced += dt;
      const reason = why(rover);
      const p = rover.position;
      if (!sand && !rover.stowed && alongOf(p.x, p.z) > WHEN.sand && Math.abs(acrossOf(p.x, p.z)) < WAVE.half) {
        // The first time on the sand this visit. Whoever drives down to see the wave sees it within
        // half a minute; whoever came down while one was rolling has just seen it.
        sand = true;
        const soon = pick(WAVE.first);
        if (phase === 'calm' && wait > soon) wait = soon;
      }

      if (phase === 'calm') {
        freeFor = reason === '' ? freeFor + dt : 0;
        if (reason === '' && !still) wait = Math.max(0, wait - dt);
        const due = !still && wait <= 0 && reason === '';
        held = reason !== '' ? reason : due && sincePlaced < WHEN.placed ? 'placed' : '';
        if (due && freeFor >= WHEN.free && sincePlaced >= WHEN.placed) begin();
        return;
      }

      held = '';
      // The rover is somebody else's (a flight, a curtain, a cinematic) or put away: the wave is not for them.
      if (reason === 'stowed' || reason === 'flight') {
        settle(reason);
        return;
      }
      // A run has begun. With time to spare the wave gives way; too late for that, it lands and says nothing.
      const run = ctx.activities.current !== null;
      if (run && !running && landAt - t > WHEN.spare) subsiding = true;
      running = run;
      // Called off before the wall had risen: there is nothing to go down.
      if (subsiding && phase === 'warning') {
        end(true);
        return;
      }

      advance(dt);
      if (phase === 'warning') {
        where = whereIs(rover);
        if (where !== 'clear') reached = true;
        return;
      }
      follow(rover, dt);
      force.step(rover, shore.furniture, dt);
      if (fade <= 0) end(true);
      else if (phase === 'wash' && state.left <= 0) end(false);
    },

    update(dt) {
      const rover = roverOf();
      if (!rover) return;
      // (A rover the flight has reads the flight's own readout: aboard a ship on the pad, in a trip, flying itself past the post.)
      const hidden = rover.stowed || ctx.state.cinematic || ctx.activities.current !== null || ctx.flight?.busy === true;

      if (phase === 'calm') {
        // By the horn's post: how long the wait still is.
        const p = rover.position;
        if (hidden || Math.hypot(p.x - POST[0], p.z - POST[1]) > WHEN.post) {
          unshow();
          return;
        }
        first.label = 'Next wave';
        first.value = still ? ON_CALL : wait < 10 ? SOON : clock(wait);
        second.label = 'Best';
        second.value = best > 0 ? metres(best) : NO_RIDE;
        readout.note = NOTES.horn;
        readout.say = still ? SAY_STILL : SAY_NEXT[Math.min(SAY_NEXT.length - 1, Math.round(wait / 60))];
        shown = true;
        ctx.events.emit('ui:readout', readout);
        return;
      }

      look.update(dt, state);
      if (state.amp > 0) {
        // The roar: louder the nearer the crest and the taller the wall, brighter as it breaks, from the crest's side of the rover.
        const p = rover.position;
        pointAt(state.crest, Math.min(WAVE.half, Math.max(-WAVE.half, acrossOf(p.x, p.z))), spot);
        const dx = spot.x - p.x;
        const dz = spot.z - p.z;
        const far = Math.hypot(dx, dz);
        const reach = far > ROAR.ahead ? ROAR.ahead / far : 0;
        roar.tone = ROAR.low + (1 - ROAR.low) * state.broken;
        roar.at.x = p.x + dx * reach;
        roar.at.y = p.y;
        roar.at.z = p.z + dz * reach;
        (ctx.audio as AudioSystem | undefined)?.loop('roller', clamp01(ROAR.brim - far / ROAR.far) ** ROAR.curve * (state.amp / sea.height), roar);
      }

      // The readout: the ride while there is one, else how long it has to go and from where; nothing once it has landed, and nothing over a run.
      if (hidden || (rideNow <= 0 && phase === 'wash')) {
        unshow();
        return;
      }
      if (rideNow > 0) {
        first.label = 'Ride';
        first.value = metres(rideNow);
        second.label = 'Best';
        second.value = metres(Math.max(best, rideBest));
        readout.note = NOTES.riding;
      } else {
        first.label = 'Lands in';
        first.value = clock(landAt - t);
        second.label = 'From';
        second.value = 'South';
        readout.note = NOTES[where];
      }
      readout.say = said;
      shown = true;
      ctx.events.emit('ui:readout', readout);
    },

    dispose() {
      settle('dispose');
      unshow();
      for (const off of offs) off();
      if (shore.horn === horn) shore.horn = undefined;
      force.dispose();
      look.dispose();
      ctx.water?.lift(SEA, null);
    },

    debug: {
      get phase() {
        return phase;
      },
      get t() {
        return phase === 'calm' ? 0 : t;
      },
      get lands() {
        return phase === 'calm' ? 0 : Math.max(0, landAt - t);
      },
      get crest() {
        return state.crest;
      },
      get speed() {
        return state.speed;
      },
      get height() {
        return state.amp;
      },
      get broken() {
        return state.broken;
      },
      get next() {
        return wait;
      },
      get sand() {
        return sand;
      },
      get held() {
        return held;
      },
      get still() {
        return still;
      },
      set still(on: boolean) {
        still = on === true;
      },
      heightAt: (x, z) => waveHeight(state, x, z),
      rover: {
        get where() {
          return where;
        },
        get wet() {
          return phase === 'calm' ? 0 : force.felt.wet;
        },
        get caught() {
          return caught;
        },
        get riding() {
          return riding;
        },
        get ride() {
          return rideBest;
        },
        get best() {
          return best;
        },
        get carried() {
          return carried;
        },
        get rose() {
          return rose;
        },
        get fastest() {
          return fastest;
        },
        get push() {
          return force.pushed;
        },
      },
      get result() {
        return result;
      },
      get waves() {
        return waves;
      },
      get settles() {
        return settles;
      },
      get lastSettle() {
        return lastSettle;
      },
      get swept() {
        return force.swept;
      },
      get flattened() {
        return force.flattened;
      },
      look: {
        get visible() {
          return look.visible;
        },
        get triangles() {
          return look.triangles;
        },
        get drawnCrest() {
          return look.drawnCrest;
        },
      },
      marks: MARKS,
      start(opts) {
        const rover = roverOf();
        if (!rover || ctx.worlds.current.id !== WORLD) return false;
        if (opts?.force) settle('restart');
        else {
          const reason = why(rover);
          // A card in focus holds the wait; it does not stop a test.
          if (phase !== 'calm' || (reason !== '' && reason !== 'card')) return false;
        }
        begin(opts);
        return true;
      },
      horn,
      callIn(seconds) {
        wait = Math.max(0, seconds);
      },
      settle() {
        settle('debug');
      },
      missing: false,
    },
  };
}

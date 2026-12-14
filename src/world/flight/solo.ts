/**
 * The rover flies itself between the worlds: from the launch plate beside a pad (solo/plate.ts)
 * up off its world, across open space and down onto another, with nothing hidden and nothing
 * cut. It is the third way between the worlds beside a ship and the map, and it does not wait
 * for the lander: the plate is lit from the first minute.
 *
 * WHAT IT IS. The weightless rover (`RoverApi.setWeightless`: thrust ahead and astern, turn,
 * Rise, Sink) with numbers that go by where it is, and two pushes. The body really climbs,
 * crosses the scene and comes down; no world's ground is drawn above its swap height, every
 * world is a globe in the sky (world/space, through `SoloHost.space`). Every number is in
 * solo/plan.ts (SOLO), which also says how the numbers meet the rover and where they fall
 * short of the rule.
 *
 * THE LEGS (`debug.leg`; no 'flight:phase' is sent: those are a ship's).
 *   pad       begun. The rover floats where it stands, 5 cm up; nothing else moves, the
 *             destination's load has begun and the readout says how to lift off. Let go again
 *             and sunk back onto its tyres, Sink pressed, or 4 m off the plate: called off
 *             without a word (nothing was announced). A Rise or a Sink that is still down
 *             from before the answer (a pad's A is also what answers the chooser) moves the
 *             rover at once and counts for nothing here until it has been let go.
 *   climb     3 m up: it is a trip. `Space.open`, 'flight:trip', a run in progress ends
 *             ('Boarded the rocket', which the interface shows as "Lifted off"). Rise takes it
 *             up at `6 + 0.27 x height` m/s and the world takes a share of that back at every
 *             height, so letting go always costs. A funnel brings it over the world's middle
 *             for the swap; where the pad lies between the plate and the middle (everywhere
 *             but on the Moon) it draws early only from above the ship that stands there.
 *             Over a ring (contract/ring.ts) the funnel has one arm more, THE BAND: see below.
 *             Let go, it falls back, settles and the trip is over where it began.
 *   space     above the swap height: the ground has given way to the globe. A floor at 340 m,
 *             a ceiling at 560, the box. Thrust is 40 m/s at once and builds to 140 while it
 *             is held. The destination is marked ('ui:mark') and pulls the nose round; a world
 *             passed tugs, and Sink held over it for 1.5 s makes it the destination.
 *   approach  within 500 m of the destination's axis: the speed falls with the range. Over the
 *             middle the floor opens once the destination can be stood on and every place on
 *             it is built (`SoloHost.reach`); until then the destination's pull sets the rover
 *             on the floor inside its mouth, and it holds there above the globe with every
 *             control live. After 45 s of that, or when the load fails, the destination
 *             becomes the world it left, and the note says so.
 *   descent   under the destination's swap height: `ctx.worlds.enter(to, { carried: true })`
 *             (no cut, the float kept), the ship that belongs there is stood on its pad, the
 *             ground takes over from the globe. The world's pull draws it down; within 16 m of
 *             the ground under it its sink is brought to 6 m/s; below 60 m (140 m over
 *             Saturn, whose globe stands in its middle) it waits on a floor until the ground
 *             under it is built; over a void it is led to the port's spawn and the note says
 *             to thrust there (on a world of decks the last 3.5 m to a rim count as void: it
 *             is set down clear of the kerbs, not on them); over a sea the float ends at the
 *             water and it swims.
 *   down      settled on its tyres, or lain still where the ground is too steep for them:
 *             held 0.4 s, weight back, 'land', dust, the stamp.
 *
 * HOW IT ACTS ON THE ROVER. Nothing is done to the input. On every fixed step (the flight's
 * runs before the rover's) the float is given its numbers for where the rover is, and two
 * pushes with no `world` (added on first use, removed in `dispose`) carry the rest: one with no
 * lever (the world's pull, the 6 m/s cap, the floors and walls, the funnel, a latch) and one
 * on a lever of 1.2 m (the destination's pull, a passed world's tug, the lead over a void),
 * which swings the nose so that one held key finishes the trip. Both are reckoned once a step,
 * from the body's own place and speed as the rover hands them to a push. Where a push cannot
 * hold what the float's own thrust is worth, the float's number is taken off instead: its
 * speed outside the funnel and outside the box, its sink under a floor that is shut and above
 * one that waits for the ground (the input is read for that, never written). The rover is
 * sheltered on every step: no world's own wind or pull reaches it.
 *
 * THE BAND. A ring's land goes up both ways along it and over the rover's head, and the
 * picture draws the ring away WESTWARD as the rover climbs (world/space/handover.ts,
 * `ringAway`): the rover leaves and comes in through the ring's open east face. For that to be
 * true of every flight it must stay over the strip: so from RING.draught metres up the rover
 * is free only within RING.band metres of the strip's middle line, AS THE WORLD STANDS (not as
 * it is drawn), by the funnel's own means: outside it the funnel's pull draws it back
 * (SOLO.funnel.pull a metre, SOLO.funnel.most at the most) and its own thrust is gone within
 * SPACE.funnel.soft metres. "Outside" is measured against where the float will have stopped
 * drifting across (its speed away from the line over its response, further out), as the
 * funnel's wall is for the rise: measured from where the rover is, one with thrust held
 * across was carried up to 16 m past the band before the pull had it back. So a fast rover
 * is eased off INSIDE the band: at 40 m/s across it is free to 5 m from the line and comes
 * to the band's edge at some 7 m/s (from some 270 m up, where the float answers more slowly,
 * it is eased from the line itself). Below the draught the ring's walls hold it (RING.wall
 * is over the draught). The radial funnel goes on holding it along the ring. A push alone
 * could not: the float answers a held thrust at 64 m/s² and a push of 30 leaves 21 m/s of it.
 * Reckoned, not driven: with thrust held across the strip the rover comes to rest 4.7 m
 * outside the band (where what is left of its thrust is what the pull takes back), 34.7 m
 * from the line, and one that sets out across from inside the band is nowhere further from
 * it. One that comes up to the draught further out (thrust held across from the plate; at
 * the most pressed on a wall, 40 m out) is drawn in over its first few metres above it.
 * And from RING.rise metres up, where the ring begins to draw away, what the wheels laid is
 * wiped: tracks hang in the scene, not on that land, and would be left in the air.
 *
 * THE VIEW is the chase view, and the visitor's throughout. One hint is given to it
 * (`CameraApi.setRest`, which a drag overrides): from 25 m up, through the swap and as far as
 * the floor, it rests above and behind and looks down past the rover at what is under it; in
 * level flight in open space it is the rig's own, with the destination ahead in it.
 *
 * WHO ENDS IT. Its own touch-down or call-off. Anything that places the rover (the reset key,
 * a recall, a quick trip from the map, a test's teleport) and a change of world that is not its
 * own: everything is put away where the rover then is (`Space.close`, the world it is on shown
 * again). A rover put away by somebody else. `abort` (the flight's): the same, and a rover left
 * with nothing under it is stood on the world it is on, as the reset key would. A rover found
 * under y -20 or 160 m outside the box is set on the nearest port's spawn (the net: the first
 * thing in every fixed step; the box's sides hold a rover that flies into them, so it is for
 * one that something else threw). A quick trip behind its curtain holds the flight; it goes
 * on if the trip fails.
 *
 * RULES. No cut-scene: the HUD is up, the view and every control are the visitor's, nothing is
 * skipped (the way to hurry is to hold thrust). No word here is about the owner, and none says
 * the plate waits for the lander. Nothing is allocated per frame or per fixed step (the float's
 * numbers, the readout, the mark and the trip's event are objects written in place; a line
 * that carries a number is made when the number changes). Nothing in `update` or `fixedUpdate`
 * throws: what could is caught and the flight ends where the rover is. Built inside the
 * flight's install, before the rover, the rig, the audio and `ctx.flight` exist: none is read
 * in the factory's body. With reduced motion: 70 m/s in open space and no building up; the
 * glow at the swap and the globes are world/space's to calm.
 *
 * DEBUG: `window.__zemanister.systems.flight.debug.solo` (`SoloDebug` below): `active`, `leg`,
 * `from`, `to`, `over`, `altitude`, `speed`, `cap`, `pull`, `share`, `funnel { free, over, band }`,
 * `homing`, `tug`, `reaim`, `latch`, `waiting`, `diving`, `reach`, `ready`, `idle`,
 * `mark { x, y, inside }`, `drawn`, `plate { x, z, shown, lit }`, `start(to)`, `end()`.
 */
import * as THREE from 'three';
import { NO_GROUND, WORLDS, WORLD_LIST, isWorldId, zoneById } from '../../config';
import { EDGE, roverDrop, worldDrop } from '../../contract/edge';
import { RING, ROLL, ringLength, ringMap } from '../../contract/ring';
import { FIELD, SPACE, swapHeight } from '../../contract/space';
import { passport } from '../../core/passport';
import { BEND } from '../../render/bend';
import type {
  AudioSystem,
  CameraSystem,
  FlightSystem,
  GameContext,
  GameEvents,
  InputDevice,
  RoverPush,
  RoverSystem,
  Solo,
  SoloHost,
  Vec3Like,
  WorldDef,
  WorldId,
} from '../../types';
import {
  HOVER,
  RIDE,
  SOLO,
  alongAt,
  clamp01,
  funnelFree,
  gripAt,
  kilometresSaid,
  metresText,
  middleText,
  percentText,
  pullShare,
  rangeText,
  releaseAt,
  responseAt,
  riseAt,
  smooth,
  speedText,
} from './solo/plan';
import { makePlate } from './solo/plate';

export type SoloLeg = 'pad' | 'climb' | 'space' | 'approach' | 'descent' | 'down';

export interface SoloDebug {
  readonly active: boolean;
  readonly leg: SoloLeg;
  /** The world it lifted off from, and the world it is bound for (the world it left, once it has turned back). */
  readonly from: WorldId;
  readonly to: WorldId;
  /** The world it is over, if any: the one whose column it is in, the destination over its middle, or a world passed. */
  readonly over: WorldId | null;
  /** Scene y of the rover's centre, metres, and its speed, m/s: the body's own, as of the last fixed step. */
  readonly altitude: number;
  readonly speed: number;
  /** The speed along the nose the float has now, m/s. */
  readonly cap: number;
  /** What the world that has hold of it pulls it down by now, m/s², and that world's share of the thrust (0 with none). */
  readonly pull: number;
  readonly share: number;
  /** The funnel it is in: its free radius at this height, and metres the rover is outside it (0 inside, and with no funnel). `band`: over a ring, metres the rover is, or will have drifted, outside the band along the strip's middle line: its distance from that line, and how far its speed away from it still carries the float, less RING.band (0 where that is inside the band, under the draught, and over any other world; at rest with thrust held across, 4.7 at the most). */
  readonly funnel: { readonly free: number; readonly over: number; readonly band: number };
  /** No control has been touched for so long that the destination pulls four times as hard. */
  readonly homing: boolean;
  /** What a world passed tugs it by now, m/s². */
  readonly tug: number;
  /** Seconds Sink has been held over a world passed. */
  readonly reaim: number;
  readonly latch: 'rise' | 'sink' | null;
  /** 'load': it holds above a destination that is not ready. 'ground': it waits on the floor for the ground under it. */
  readonly waiting: 'load' | 'ground' | null;
  /** Open space: the floor has let it through over its destination's middle, and it is on its way down to that world's swap height. (Under a floor that is shut a held Sink presses it some metres into the spring: that is not this.) */
  readonly diving: boolean;
  /** How far the destination's build has got, 0 … 1, and whether it can be come down on. */
  readonly reach: number;
  readonly ready: boolean;
  /** Seconds since a control was last touched. */
  readonly idle: number;
  /** The destination in the picture, as 'ui:mark' last had it. */
  readonly mark: { readonly x: number; readonly y: number; readonly inside: boolean };
  /** Metres the bend draws the rover below where it is, from the live uniform, as `dropAt` (contract/edge.ts) reckons it, and, on a ring, how far the roll draws it from where it is (`ringMap`, contract/ring.ts): 0 for the whole of a flight. (Over a ring that is 0 inside the roll's level column, where the plate's line keeps it; 22 to 30 m along the ring from the pad's z the column is up to a metre narrower than the rover's distance from its centre, and the roll draws the rover some centimetres off. Reckoned, not driven.) */
  readonly drawn: number;
  readonly plate: { readonly x: number; readonly z: number; readonly shown: boolean; readonly lit: boolean };
  /** Begin a flight to `to` from where the rover stands, as the plate's answer does (`ctx.flight.launch` with way 'rover'). False where it did not begin. */
  start(to: WorldId): boolean;
  /** End it where the rover is, now (`Solo.abort`). */
  end(): void;
}

/* ------------------------------------------------------------------ the words */

const READOUT_ID = 'flight:solo';
/** What a run in progress is ended with at wheels up: the string eleven activities compare (the interface shows "Lifted off" for it). */
const CANCEL = 'Boarded the rocket';
/** The controls by their names on whatever the visitor last touched. */
const RISE: Readonly<Record<InputDevice, string>> = { keyboard: 'Space', gamepad: 'A', touch: 'Rise' };
const LIFT_OFF: Readonly<Record<InputDevice, string>> = {
  keyboard: `Hold ${RISE.keyboard} to lift off`,
  gamepad: `Hold ${RISE.gamepad} to lift off`,
  touch: `Hold ${RISE.touch} to lift off`,
};
const RISE_HELD = 'Rise held · press to let go';
const SINK_HELD = 'Sink held · press to let go';
const BUILDING = 'Ground building';
/** Held up over a void (nothing will ever be built there): the note, and what a screen reader hears once. */
const OVER_VOID = 'No ground here · thrust to the port';
const OVER_VOID_SAID = 'No ground here. Thrust to the port.';
const LIFTED = 'Lifted off';
const READY = 'Ready';
const LABEL = { height: 'Height', range: 'Range', closing: 'Closing', sinking: 'Sinking' } as const;
/** Which side of the picture the destination is on, in `Words.sides`. */
const SIDE = { left: 0, right: 1, behindLeft: 2, behindRight: 3, above: 4, below: 5 } as const;

/** The lines about one world, made the first time a flight has to do with it. */
interface Words {
  /** The readout's title: 'To Mars'. */
  readonly title: string;
  /** The mark's label, and the load's cell: 'Mars'. */
  readonly short: string;
  readonly passing: string;
  readonly over: string;
  readonly overSaid: string;
  readonly nowFor: string;
  readonly turned: string;
  readonly down: string;
  /** 'Open space. Mars ahead, ' and then the range as it is said. */
  readonly ahead: string;
  /** By SIDE. */
  readonly sides: readonly string[];
  /** Said on the plate, by device. */
  readonly bound: Readonly<Record<InputDevice, string>>;
}

function makeWords(id: WorldId): Words {
  const world: WorldDef = WORLDS[id];
  const { short, inSentence, where } = world.words;
  const name = world.name;
  const title = `To ${inSentence}`;
  return {
    title,
    short,
    passing: `Passing over ${inSentence} · hold Sink to land here`,
    over: `Over ${inSentence} · hold Sink to land`,
    overSaid: `Over ${inSentence}. Sink to land`,
    nowFor: `Now for ${inSentence}`,
    turned: `Turned back to ${inSentence}`,
    down: `Down ${where}`,
    ahead: `Open space. ${name} ahead, `,
    sides: [`${name} is to the left`, `${name} is to the right`, `${name} is behind, to the left`, `${name} is behind, to the right`, `${name} is above`, `${name} is below`],
    bound: { keyboard: `${title}. ${LIFT_OFF.keyboard}`, gamepad: `${title}. ${LIFT_OFF.gamepad}`, touch: `${title}. ${LIFT_OFF.touch}` },
  };
}

const DEG = Math.PI / 180;
const LAND_SOUND = { volume: 0.7 } as const;
const REST = { pitch: SOLO.view.pitch } as const;

export function createSolo(ctx: GameContext, host: SoloHost): Solo & { readonly debug: SoloDebug } {
  const events = ctx.events;
  const still = ctx.reducedMotion;
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const rigOf = (): CameraSystem | undefined => ctx.cameraRig as CameraSystem | undefined;
  const audioOf = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const flightOf = (): FlightSystem | undefined => ctx.flight as FlightSystem | undefined;

  const lines: Partial<Record<WorldId, Words>> = {};
  const wordsOf = (id: WorldId): Words => (lines[id] ??= makeWords(id));

  /* ------------------------------------------------------------------ the flight */
  let active = false;
  let leg: SoloLeg = 'pad';
  /** One more for every flight begun or put away, and for every destination asked for: an answer for an older one is dropped. */
  let flightNo = 0;
  let loadNo = 0;
  /** It has been 3 m up: the trip was announced, and space is open. */
  let committed = false;
  /** Where it lifted off; what the visitor chose (what 'flight:trip' names); where it is bound (that, or the world it turned back to). */
  let from: WorldId = ctx.worlds.current.id;
  let aim: WorldId = from;
  let to: WorldId = from;
  /** The world the rover is on (the one left, until another is entered), and the destination: each with its swap height, its share of the thrust, and what goes with it. */
  let home: WorldDef = ctx.worlds.current;
  let homeSwap = swapHeight(home.radius);
  let homeShare = pullShare(home.gravity);
  let portX = 0;
  let portZ = 0;
  /** Its pad lies between its plate and its axis (every world but the Moon): the way to the middle runs through the ship that stands there. */
  let padInside = false;
  /** It is a world of decks: what stands along a deck's rim (kerbs, rails, planters) is no place to be set down on, so the last SOLO.ground.rim metres to a rim count as void. */
  let decked = false;
  /** The floor that waits for the ground there, and the height it is watched from: SOLO.ground's, or over the top of a planet that stands in its middle. */
  let floorAt: number = SOLO.ground.floor;
  let watchAt: number = SOLO.ground.watch;
  let dest: WorldDef = home;
  let destSwap = homeSwap;
  let destShare = homeShare;
  let destMouth = SPACE.funnel.narrow * home.radius;
  let said: Words = wordsOf(home.id);
  /** The destination can be come down on, and how far its build has got (`SoloHost.reach`). */
  let ready = false;
  let share = 0;
  /** Its load failed; it turned back, and when; the visitor chose another on the way, and when (the flight's clock). */
  let failed = false;
  let turned = false;
  let turnedAt = 0;
  let reaimed = false;
  let reaimedAt = 0;
  /** Rise has been held; it has been above SOLO.ground.high over the world under it; it has reached open space; it has left the radius of the world it climbed off; over a ring, its tracks have been wiped where the land begins to draw away. */
  let lifted = false;
  let high = false;
  let spaced = false;
  let leftHome = false;
  let wiped = false;
  /** Open space: the floor is open under it; it is under the floor over its destination, on the way down. */
  let open = false;
  let diving = false;
  /** This system has set the rover afloat, holds it, has asked the rig for its resting view; it is making the change of world itself; a push of its own threw. */
  let floated = false;
  let holding = false;
  let rested = false;
  let entering = false;
  let broken = false;
  /** Seconds: the flight's own clock; with no control touched; since Rise was held; it has lain still on what is under it; Sink held over a world passed; held above a destination that is not ready; left of the hold at touch-down. */
  let clock = 0;
  let idle = 0;
  let sinceRise = 0;
  let lain = 0;
  let reaim = 0;
  let waited = 0;
  let downLeft = 0;
  /** How far the speed of open space has built, 0 … 1. */
  let build = 0;
  /** The latch, and the press it waits a second one of; the controls as the last frame had them; Rise was down as the flight began and has not been let go since, and Sink was (either moves the rover and counts for nothing until it has been let go). */
  let latch: 'rise' | 'sink' | null = null;
  let pressed: 'rise' | 'sink' | null = null;
  let pressedAt = 0;
  let wasHop = false;
  let wasBoost = false;
  let wasBrake = false;
  let carriedRise = false;
  let carriedSink = false;
  /** A world it is passing over in open space. */
  let passing: WorldDef | null = null;

  /* ----------------------------------------------- the body, as of its last step */
  let px = 0;
  let py = 0;
  let pz = 0;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  /** Where it stood when the flight began. */
  let startX = 0;
  let startY = 0;
  let startZ = 0;
  /** Metres from the axis of the world it is on, and of its destination. */
  let dHome = 0;
  let dDest = 0;
  /** Fixed steps of the flight, and the step the pushes were last reckoned for. */
  let tick = 0;
  let thought = -1;
  /** What is under it: metres from its centre down to it (Infinity: nothing within reach), it is in water, the ground there is built, there is none. */
  let clear = Infinity;
  let wet = false;
  let solid = true;
  let hollow = false;
  /** It waits on the floor for the ground under it; there is no ground under it yet, whether or not it has come down to that floor. */
  let groundWait = false;
  let noGround = false;
  /** The world that has hold of it, for the pull: its share, its swap height, and whether it is being left. */
  let grip: WorldDef | null = null;
  let gripShare = 0;
  let gripSwap = 1;
  let leaving = false;
  /** The two pushes of this step, and what went into them. */
  let pushX = 0;
  let pushY = 0;
  let pushZ = 0;
  let leadX = 0;
  let leadZ = 0;
  let pullNow = 0;
  let tugNow = 0;
  let funnelOver = 0;
  let funnelHold = 0;
  let funnelFreeNow = 0;
  /** Over a ring: metres it is, or will have drifted, outside the band along the strip's middle line. */
  let funnelBand = 0;

  /** The float's numbers, written in place and handed to the rover on every fixed step. */
  const spec = { speed: alongAt(0), reverse: alongAt(0) * SOLO.low.astern, climb: riseAt(0), turn: SOLO.low.turn as number, response: SOLO.low.response as number };
  /** Scratch of `debug.drawn`: where the roll of a ring draws the rover. */
  const rolled = { y: 0, z: 0 };
  const ray =new ctx.rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const SOLIDS = ctx.rapier.QueryFilterFlags.EXCLUDE_SENSORS;

  /* ------------------------------------------------------------ what is shown */
  const first: { label: string; value: string } = { label: LABEL.height, value: metresText(0) };
  const second: { label: string; value: string } = { label: '', value: '' };
  const readout: GameEvents['ui:readout'] & { note: string; say: string } = { id: READOUT_ID, title: '', cells: [first, second], note: '', say: '' };
  const none: GameEvents['ui:readout'] = { id: READOUT_ID, title: '', cells: [] };
  const mark: GameEvents['ui:mark'] = { label: '', fine: '', x: 0, y: 0, inside: false };
  const trip: GameEvents['flight:trip'] = { way: 'rover', from, to, active: false, arrived: false };
  /** The worlds whose globes always hang: the one it is on and the one it is bound for. */
  const keep: WorldId[] = [];
  /** Which side the destination is on (SIDE; -1: it is in the picture), seconds it has been out of it, and what was last said of it and when. */
  let side = -1;
  let outFor = 0;
  let saidSide = -1;
  let saidAt = 0;
  let saidOver = false;
  /** That there is no ground under it has been said, for the void it is over. */
  let saidVoid = false;
  let saidDevice: InputDevice = 'keyboard';
  /** The load's line, made when its number moves. */
  let loadText = '';
  let loadPercent = -1;
  let loadWorld: WorldId | null = null;
  let loadAgain = false;
  const hung = { bearing: 0, elevation: 0, radius: 0 };
  const dir = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const dustAt = new THREE.Vector3();
  const dust = { color: '', strength: 0.35, radius: 1.3 };

  const say = (text: string): void => {
    readout.say = text;
    saidAt = clock;
  };

  const attempt = (what: string, act: () => void): void => {
    try {
      act();
    } catch (err) {
      console.error(`[zemanister] the rover's own flight: ${what} failed`, err);
    }
  };

  /* ------------------------------------------------------------------- the plate */
  /** The plate can be used now: nothing has the rover, it stands on its wheels, no run is on. */
  const usable = (): boolean => {
    if (active || !ctx.state.started) return false;
    const rover = roverOf();
    return rover !== undefined && !rover.stowed && !rover.held && !rover.weightless && ctx.activities.current === null && host.canOffer();
  };
  const plate = makePlate(ctx, () => {
    if (usable()) host.ask();
  });

  /* ---------------------------------------------------------------- the two worlds */
  const setHome = (world: WorldDef): void => {
    home = world;
    homeSwap = swapHeight(world.radius);
    homeShare = pullShare(world.gravity);
    const spawn = zoneById(world.port).spawn;
    portX = spawn.x;
    portZ = spawn.z;
    const pad = world.pad;
    const east = pad.x - world.center[0];
    padInside = Math.hypot(east, pad.z - world.center[1]) < Math.hypot(east, pad.z + SPACE.plate.z - world.center[1]);
    decked = world.surface === 'platforms';
    // A planet in its middle is solid and stands under the whole mouth: the floor that waits for the ground is over its top.
    const top = world.map?.body?.kind === 'planet' ? world.map.body.radius : 0;
    floorAt = top > 0 ? top + SOLO.ground.over : SOLO.ground.floor;
    watchAt = top > 0 ? floorAt + SOLO.ground.brake : SOLO.ground.watch;
  };

  const setKeep = (): void => {
    keep.length = 0;
    keep.push(home.id);
    if (to !== home.id) keep.push(to);
  };

  const setDest = (id: WorldId): void => {
    to = id;
    dest = WORLDS[id];
    destSwap = swapHeight(dest.radius);
    destShare = pullShare(dest.gravity);
    destMouth = SPACE.funnel.narrow * dest.radius;
    said = wordsOf(id);
    readout.title = said.title;
    mark.label = said.short;
    ready = false;
    share = 0;
    waited = 0;
    open = diving = false;
    saidOver = false;
    saidSide = -1;
    setKeep();
  };

  /* -------------------------------------------------------------- the ways out */
  /**
   * Put the flight away: nothing of it is shown, said, held or pushed any more. The rover is
   * not moved. `release`: it is left where it is, so the float this system set is given back;
   * otherwise whoever placed the rover has done that.
   */
  const putAway = (release: boolean): void => {
    const rover = roverOf();
    const was = committed;
    active = false;
    committed = false;
    flightNo++;
    leg = 'pad';
    latch = pressed = null;
    open = diving = groundWait = noGround = broken = false;
    passing = null;
    grip = null;
    reaim = lain = 0;
    pushX = pushY = pushZ = leadX = leadZ = pullNow = tugNow = funnelOver = funnelHold = funnelBand = 0;
    if (rover) {
      if (release && floated) attempt('giving the weight back', () => rover.setWeightless(null));
      if (holding) attempt('letting go of the rover', () => rover.setHeld(false));
    }
    floated = holding = false;
    if (rested) {
      rested = false;
      attempt("giving the view's rest back", () => rigOf()?.setRest(null));
    }
    if (was) {
      attempt('closing space', () => host.space.close());
      attempt('showing the world', () => ctx.worlds.show(ctx.worlds.current.id));
    }
    attempt('taking the readout away', () => events.emit('ui:readout', none));
    if (was) {
      // (What the visitor chose, as it stands: a world chosen on the way is the trip's.)
      trip.to = aim;
      trip.active = false;
      trip.arrived = ctx.worlds.current.id === aim && aim !== from;
      attempt("saying the trip's end", () => events.emit('flight:trip', trip));
    }
  };

  /** End it where the rover is, now. A rover left with nothing under it is stood on the world it is on. */
  const abort = (): void => {
    if (!active) return;
    const rover = roverOf();
    const aloft = committed && !(clear <= SOLO.soft.below);
    putAway(true);
    if (aloft && rover && !rover.stowed) attempt('standing the rover on its world', () => rover.respawn());
  };

  /** The destination becomes the world the rover is on: its load failed, or never came. */
  const turnBack = (): void => {
    waited = 0;
    if (turned && to === home.id) return;
    loadNo++;
    setDest(home.id);
    turned = true;
    turnedAt = clock;
    reaimed = false;
    say(said.turned);
  };

  /** A world passed becomes the destination: its load starts, and the first one's is left to finish. */
  const retarget = (id: WorldId): void => {
    aim = id;
    setDest(id);
    turned = false;
    reaimed = true;
    reaimedAt = clock;
    reaim = 0;
    passing = null;
    const flight = flightNo;
    const mine = ++loadNo;
    void ctx.worlds.load(id).then((ok) => {
      if (flightNo === flight && loadNo === mine && !ok) failed = true;
    });
    say(said.nowFor);
  };

  /* ------------------------------------------------------------------ the legs */
  /** 3 m up: it is a trip. */
  const commit = (): void => {
    committed = true;
    leg = 'climb';
    // (Also for a Rise held straight through from before the answer, which has counted for nothing so far: from here the world's pull has it.)
    lifted = true;
    host.space.open();
    // (`ctx.flight.way` has said 'rover' since the flight began: the run's panel reads "Lifted off".)
    if (ctx.activities.current) ctx.activities.cancel(CANCEL);
    trip.from = from;
    trip.to = aim;
    trip.active = true;
    trip.arrived = false;
    events.emit('flight:trip', trip);
    say(LIFTED);
  };

  /** Over the swap height: the ground has given way to the globe. */
  const toSpace = (rover: RoverSystem): void => {
    leg = 'space';
    leftHome = false;
    passing = null;
    reaim = 0;
    // A latched Rise has done what it was for.
    if (latch === 'rise') latch = null;
    if (!spaced) {
      spaced = true;
      // Its tracks and dust hang in the scene, not under the world that has just left the picture.
      rover.clearTracks();
    }
    say(said.ahead + kilometresSaid(dDest));
  };

  /** Under the destination's swap height: the rover is on that world now, carried, and its ship stands there. */
  const arrive = (): void => {
    if (to !== ctx.worlds.current.id) {
      entering = true;
      try {
        ctx.worlds.enter(to, { carried: true });
      } finally {
        entering = false;
      }
      if (ctx.worlds.current.id !== to) {
        // Refused (the world is not there after all): the floor is back, and it turns back.
        diving = false;
        failed = true;
        return;
      }
      host.settle(to);
      setHome(ctx.worlds.current);
    }
    leg = 'descent';
    diving = false;
    high = true;
    leftHome = false;
    passing = null;
    reaim = 0;
    setKeep();
  };

  /** Settled on its tyres after a trip: held for a moment before its weight is back. */
  const touch = (rover: RoverSystem): void => {
    leg = 'down';
    downLeft = SOLO.land.hold;
    latch = pressed = null;
    rover.setHeld(true);
    holding = true;
    say(wordsOf(home.id).down);
  };

  /** Its weight is back: the trip is over, and the stamp lands wherever on its destination it came down. */
  const finish = (rover: RoverSystem, dry: boolean): void => {
    const on = ctx.worlds.current.id;
    rover.setWeightless(null);
    floated = false;
    if (holding) {
      rover.setHeld(false);
      holding = false;
    }
    if (dry) {
      audioOf()?.play('land', LAND_SOUND);
      const ground = ctx.terrain.heightAt(px, pz);
      if (ground > NO_GROUND + 1 && ctx.terrain.surfaceAt(px, pz) !== 'deck' && Math.abs(py - RIDE - ground) < 0.7) {
        dustAt.set(px, ground, pz);
        dust.color = WORLDS[on].dust;
        host.effects.burst(dustAt, dust);
      }
    }
    // (Not for the world it lifted off from: a flight that comes back down where it began is no arrival.)
    const landed = on === to && on !== from;
    putAway(false);
    if (landed) passport.grant(on);
  };

  /* ---------------------------------------------- the pushes, reckoned once a step */
  /** It rests on what is under it: within a hand of the height it rides at, and still; or its hull has lain still on it for a second (a slope, a rock, a deck's edge: the one ray under its middle reads more than that there). */
  const settled = (): boolean => (clear <= RIDE + SOLO.land.settled && Math.abs(vy) < SOLO.land.calm) || lain >= SOLO.land.lain;

  /** On a world of decks: the ground ends within SOLO.ground.rim metres of (x, z), looked for on eight sides (lookups in the decks' own shapes: nothing is made). */
  const atRim = (x: number, z: number): boolean => {
    const terrain = ctx.terrain;
    const r = SOLO.ground.rim;
    const k = r * Math.SQRT1_2;
    return (
      terrain.surfaceAt(x + r, z) === 'void' ||
      terrain.surfaceAt(x - r, z) === 'void' ||
      terrain.surfaceAt(x, z + r) === 'void' ||
      terrain.surfaceAt(x, z - r) === 'void' ||
      terrain.surfaceAt(x + k, z + k) === 'void' ||
      terrain.surfaceAt(x + k, z - k) === 'void' ||
      terrain.surfaceAt(x - k, z + k) === 'void' ||
      terrain.surfaceAt(x - k, z - k) === 'void'
    );
  };

  const reckon = (rover: RoverSystem): void => {
    const input = ctx.input.state;
    const column = leg === 'pad' || leg === 'climb' || leg === 'descent';
    const y = py;
    const response = spec.response;
    const most = SOLO.wall.most;
    const spring = SOLO.wall.spring;

    // What is under it: one ray straight down, and the sea where there is one.
    clear = Infinity;
    wet = false;
    solid = true;
    hollow = false;
    if (column) {
      // (At every height: what stands highest over a world's ground, Saturn's globe, is no ground and is found by nothing else.)
      ray.origin.x = px;
      ray.origin.y = py;
      ray.origin.z = pz;
      const hit = ctx.physics.world.castRay(ray, SOLO.ray.reach, true, SOLIDS, undefined, undefined, rover.body);
      if (hit) clear = hit.timeOfImpact;
      const level = ctx.water.levelAt(px, pz);
      if (level > -Infinity && level > ctx.terrain.heightAt(px, pz)) {
        if (y - level < clear) clear = y - level;
        wet = lifted && y - RIDE <= level + SOLO.land.wet;
      }
      if (high && y < watchAt) {
        // (On a world of decks the last metres to a rim are no ground either: a rover led in over a void comes to rest a metre and a half past where the ground begins, which is where the kerbs and the planters stand.)
        hollow = ctx.terrain.surfaceAt(px, pz) === 'void' || (decked && atRim(px, pz));
        solid = !hollow && ctx.stream.solid(px, pz);
      }
    }
    // There is no ground under it yet (`fly` eases a held Sink off above the floor by this) ...
    noGround = column && high && !solid;
    // ... and the floor that waits for it. While it holds, nothing of the flight's own pushes down. A rover that holds Rise, or has latched it, is climbing and waits for nothing: no floor lifts it, and nothing leads it back to the port.
    const climbing = input.hop || latch === 'rise';
    groundWait = noGround && !climbing && y < floorAt + SOLO.ground.slack;

    let up = 0;
    let hx = 0;
    let hz = 0;

    // The world that has hold of it takes its share of the thrust back.
    if (grip !== null && lifted && !groundWait) {
      let sink = gripShare * (column || diving ? riseAt(y) : SOLO.space.rise) * gripAt(y);
      if (sink < SOLO.land.sink) sink = SOLO.land.sink;
      // Inside the mouth of a destination that is not ready: it is set on the floor, not pressed into its spring.
      if (!column && !open && !diving) sink *= clamp01((y - SPACE.floor) / SOLO.home.settle);
      if (leaving) sink *= releaseAt(y, gripSwap);
      pullNow = response * sink * clamp01((clear - RIDE) / SOLO.land.ease);
      up -= pullNow;
    }
    // Near what is under it, never fast; and over the last metre and a half no faster than the float itself would settle.
    if (clear < SOLO.soft.below) {
      const allowed = Math.min(SOLO.soft.sink, SOLO.soft.rate * Math.max(0, clear - RIDE - HOVER));
      if (vy < -allowed) up += SOLO.soft.gain * (-allowed - vy);
    }
    if (groundWait && y < floorAt) up += Math.min(SOLO.most, spring * (floorAt - y));
    if (!column) {
      // Open space: its floor (open over a destination that is ready), its ceiling, its sides.
      if (!open && !diving && y < SPACE.floor) up += Math.min(most, spring * (SPACE.floor - y));
      if (y > SPACE.ceiling) up -= Math.min(most, spring * (y - SPACE.ceiling));
      const box = SPACE.box;
      if (px < box[0]) hx += Math.min(most, spring * (box[0] - px));
      else if (px > box[1]) hx -= Math.min(most, spring * (px - box[1]));
      if (pz < box[2]) hz += Math.min(most, spring * (box[2] - pz));
      else if (pz > box[3]) hz -= Math.min(most, spring * (pz - box[3]));
    }
    // A latch: what the held control would ask, as a push. The float is told nothing.
    if (latch === 'rise' && !input.hop) up += response * spec.climb;
    else if (latch === 'sink' && !input.boost && !groundWait) up -= response * spec.climb;

    // The funnel of the world it is over.
    const funnel = column ? home : diving ? dest : null;
    funnelOver = 0;
    funnelHold = 0;
    funnelFreeNow = 0;
    funnelBand = 0;
    if (funnel !== null) {
      const swap = column ? homeSwap : destSwap;
      const dx = funnel.center[0] - px;
      const dz = funnel.center[1] - pz;
      const d = Math.hypot(dx, dz);
      funnelFreeNow = funnelFree(funnel.radius, swap, y);
      const over = d - funnelFreeNow;
      if (over > 0) funnelOver = over;
      const rise = Math.max(0, vy);
      // Its rise is held back by where the wall will be when the float has stopped rising (it comes to what is asked at `response` a second) ...
      const ahead = d - funnelFree(funnel.radius, swap, y + rise / response);
      if (ahead > 0) funnelHold = ahead;
      // ... and it is drawn in long before the wall is there: against where the funnel will be `lead` seconds on at this rate of climb. Not below the top of the ship that stands on a pad between the plate and the axis: there only the wall as it stands draws.
      const led = column && padInside && y <= SOLO.funnel.clear ? -Infinity : d - funnelFree(funnel.radius, swap, y + SOLO.funnel.lead * rise);
      const want = Math.max(over, led);
      if (want > 0 && d > 1e-3) {
        const a = Math.min(SOLO.funnel.most, SOLO.funnel.pull * want);
        hx += (dx / d) * a;
        hz += (dz / d) * a;
      }
      // The band (see the header): over a ring, from the draught up, the same pull towards the strip's middle line, as the world stands. Its wall does not move with the height; what is led is the rover's own drift across it: the wall is measured against where the float will have stopped drifting away from the line (its speed that way over `response`, further out), as the funnel's is for the rise, so a fast rover is eased off inside the band and is not carried past it.
      if (ringLength(funnel) > 0 && y >= RING.draught) {
        const drift = -Math.sign(dx) * vx;
        const out = Math.abs(dx) + (drift > 0 ? drift / response : 0) - RING.band;
        if (out > 0) {
          funnelBand = out;
          hx += Math.sign(dx) * Math.min(SOLO.funnel.most, SOLO.funnel.pull * out);
        }
      }
    }

    // The funnel and the walls first; what is left of the flight's share is the rest's.
    let across = Math.hypot(hx, hz);
    if (across > most) {
      hx *= most / across;
      hz *= most / across;
      across = most;
    }
    const room = Math.sqrt(SOLO.most * SOLO.most - across * across);
    pushX = hx;
    pushY = up > room ? room : up < -room ? -room : up;
    pushZ = hz;

    // On the lever: the destination, a world passed, the port over a void.
    if (!column) {
      const dx = dest.center[0] - px;
      const dz = dest.center[1] - pz;
      const d = Math.hypot(dx, dz);
      if (d > 1e-3) {
        const a = (idle >= SOLO.home.idle ? SOLO.home.strong : SOLO.home.pull) * Math.min(1, d / destMouth);
        leadX += (dx / d) * a;
        leadZ += (dz / d) * a;
      }
      if (passing !== null) {
        const tx = passing.center[0] - px;
        const tz = passing.center[1] - pz;
        const t = Math.hypot(tx, tz);
        if (t > 1e-3) {
          tugNow = (SOLO.tug.giants.includes(passing.id) ? SOLO.tug.giant : SOLO.tug.pull) * Math.min(1, t / SOLO.tug.ease);
          leadX += (tx / t) * tugNow;
          leadZ += (tz / t) * tugNow;
        }
      }
      // They turn the nose and bend the way; along the way it is going they never add to the speed its thrust has given.
      const way = Math.hypot(vx, vz);
      if (way > 1) {
        const along = (leadX * vx + leadZ * vz) / way;
        if (along > 0) {
          const off = along * clamp01((way - SOLO.home.spare * spec.speed) / ((1 - SOLO.home.spare) * spec.speed));
          leadX -= (vx / way) * off;
          leadZ -= (vz / way) * off;
        }
      }
    } else if (high && hollow && !climbing) {
      const dx = portX - px;
      const dz = portZ - pz;
      const d = Math.hypot(dx, dz);
      if (d > 1e-3) {
        const a = SOLO.ground.lead * Math.min(1, d / SOLO.ground.ease);
        leadX += (dx / d) * a;
        leadZ += (dz / d) * a;
      }
    }
  };

  /** The body as the rover hands it to a push, and both pushes for this step. Whichever push is sampled first does it. */
  const think = (p: Readonly<Vec3Like>, v: Readonly<Vec3Like>): void => {
    if (thought === tick) return;
    thought = tick;
    px = p.x;
    py = p.y;
    pz = p.z;
    vx = v.x;
    vy = v.y;
    vz = v.z;
    pushX = pushY = pushZ = leadX = leadZ = pullNow = tugNow = 0;
    const rover = roverOf();
    if (!rover || leg === 'down') return;
    try {
      reckon(rover);
    } catch (err) {
      // (A push that throws is taken off the rover for good: caught here, and the flight is ended on its next step.)
      if (!broken) console.error("[zemanister] the rover's own flight could not reckon its pushes", err);
      broken = true;
      pushX = pushY = pushZ = leadX = leadZ = 0;
    }
  };

  const pull: RoverPush = {
    sample(p, v, out) {
      if (!active) return;
      think(p, v);
      out.x = pushX;
      out.y = pushY;
      out.z = pushZ;
    },
  };
  const lead: RoverPush = {
    lever: SOLO.home.lever,
    sample(p, v, out) {
      if (!active) return;
      think(p, v);
      out.x = leadX;
      out.z = leadZ;
    },
  };
  let pushes: { remove(): void }[] | null = null;

  /* ---------------------------------------------------------------- a fixed step */
  /** A rover that has left the scene's box, or fallen under everything: onto the nearest port's spawn, which ends the flight. */
  const net = (rover: RoverSystem): void => {
    if (!committed) return;
    const p = rover.position;
    const box = SPACE.box;
    const out = SOLO.net.outside;
    if (p.y >= SOLO.net.below && p.x >= box[0] - out && p.x <= box[1] + out && p.z >= box[2] - out && p.z <= box[3] + out) return;
    let nearest: WorldDef = ctx.worlds.current;
    let least = Infinity;
    for (const world of WORLD_LIST) {
      if (!ctx.worlds.loaded(world.id)) continue;
      const d = Math.hypot(p.x - world.center[0], p.z - world.center[1]);
      if (d < least) {
        least = d;
        nearest = world;
      }
    }
    const spawn = zoneById(nearest.port).spawn;
    // (A placement: the listener below puts the flight away.)
    rover.teleport(spawn.x, spawn.z, spawn.heading);
    if (active) putAway(true);
  };

  /** Who has hold of the rover, and the float's numbers for where it is. */
  const fly = (rover: RoverSystem): void => {
    const column = leg === 'pad' || leg === 'climb' || leg === 'descent';
    // (Read, never written: the float's numbers go by what is held, as the lever does.)
    const input = ctx.input.state;
    // The lever is the visitor's to overrule: off as far as the steering is held, and no longer for the strong pull.
    lead.lever = SOLO.home.lever * (1 - Math.min(1, Math.abs(input.steer))) * (idle >= SOLO.home.idle ? SOLO.home.pull / SOLO.home.strong : 1);
    if (column) {
      grip = home;
      gripShare = homeShare;
      gripSwap = homeSwap;
      leaving = leg !== 'descent';
      if (py > SOLO.ground.high) high = true;
    } else if (open || diving || dDest <= destMouth) {
      // (Over its middle the destination has it whether or not it is ready: one that is not sets the rover on the floor to wait, see `reckon`.)
      grip = dest;
      gripShare = destShare;
      gripSwap = destSwap;
      leaving = false;
    } else grip = null;

    spec.response = responseAt(py, diving ? destSwap : homeSwap);
    if (column || diving) {
      // Outside the funnel (over a ring: or outside its band, or drifting out of it) its own thrust is gone within a few metres; and its rise is held back before it gets there.
      const along = alongAt(py) * Math.max(0, 1 - Math.max(funnelOver, funnelBand) / SPACE.funnel.soft);
      spec.speed = along;
      spec.reverse = along * SOLO.low.astern;
      spec.climb = riseAt(py) * (1 - clamp01((funnelHold - SOLO.funnel.hold[0]) / (SOLO.funnel.hold[1] - SOLO.funnel.hold[0])));
      // A held Sink is the float's own, and worth more than any push can take off: over ground that is not there yet it is eased off from where the floor is watched, and gone at the floor. Rise is untouched.
      if (noGround && input.boost && !input.hop) spec.climb *= clamp01((py - floorAt) / (watchAt - floorAt));
      spec.turn = SOLO.low.turn;
    } else {
      let speed = still ? SOLO.space.calm : SOLO.space.speed + (SOLO.space.hurry - SOLO.space.speed) * build;
      if (dDest < SOLO.approach.within) speed = Math.min(speed, Math.max(SOLO.approach.least, SOLO.approach.share * dDest));
      // Outside the box its own thrust is gone within a few metres, as outside the funnel: the sides' springs alone cannot hold a rover that thrusts at 140 m/s.
      const box = SPACE.box;
      const out = Math.max(box[0] - px, px - box[1], box[2] - pz, pz - box[3], 0);
      speed *= Math.max(0, 1 - out / SPACE.funnel.soft);
      spec.speed = speed;
      spec.reverse = Math.min(SOLO.space.astern, speed);
      // Under a floor that is shut a held or latched Sink is eased off, and gone a few metres under it: lower down the floor's spring is worth less than that Sink, which would take the rover to the ground with no world shown. Rise is untouched.
      const down = (input.boost && !input.hop) || latch === 'sink';
      spec.climb = SOLO.space.rise * (down && !open && !diving ? clamp01(1 - (SPACE.floor - py) / SOLO.wall.ease) : 1);
      spec.turn = SOLO.space.turn;
    }
    rover.setWeightless(spec);
    floated = true;
  };

  /** Open space: the floor over the destination, the way down, a world passed, the wait. */
  const cross = (dt: number, sink: boolean): void => {
    open = (ready || turned) && dDest <= destMouth;
    if (py >= SPACE.floor) diving = false;
    else if (open && py < SPACE.floor - SOLO.dive) diving = true;
    if (diving && py < destSwap) {
      arrive();
      return;
    }
    leg = dDest < SOLO.approach.within ? 'approach' : 'space';
    if (dHome > home.radius) leftHome = true;
    // A world passed: any but the destination, and the one just left only once it has been left behind.
    const under = ctx.worlds.at(px, pz);
    passing = under.id !== to && (under !== home || leftHome) && Math.hypot(px - under.center[0], pz - under.center[1]) <= under.radius ? under : null;
    if (passing !== null && sink) {
      reaim += dt;
      if (reaim >= SOLO.tug.reaim) retarget(passing.id);
    } else reaim = 0;
    // Held above a destination that is not ready: so long, and no longer.
    if (!open && dDest <= destMouth) {
      waited += dt;
      if (waited >= SOLO.patience) turnBack();
    }
  };

  const step = (dt: number): void => {
    const rover = roverOf();
    if (!rover) return;
    tick++;
    if (broken) {
      abort();
      return;
    }
    // Somebody else has put the rover away: it is theirs.
    if (rover.stowed) {
      putAway(true);
      return;
    }
    // No world's own wind or pull reaches a rover that flies itself: said on every step, forgotten by the rover as it samples its pushes.
    rover.setSheltered(true);
    if (leg === 'down') {
      downLeft -= dt;
      if (downLeft <= 0) finish(rover, true);
      return;
    }
    const input = ctx.input.state;
    // (A Rise that is still down from before the answer moves the rover, as the float reads the key itself, and counts for nothing here until it has been let go: it is the press that answered the chooser.)
    const rising = (input.hop && !carriedRise) || latch === 'rise';
    if (rising) lifted = true;
    sinceRise = rising ? 0 : sinceRise + dt;
    // Let go and lying still on something that is close under it: a second of that is a touch-down (see `settled`). Not on the floor that waits, and not with nothing under it (a world that is being left lets go near its swap height, and an untouched rover hangs still there).
    lain = !rising && lifted && !groundWait && clear < RIDE + SOLO.land.near && Math.hypot(vx, vy, vz) < SOLO.land.still ? lain + dt : 0;
    const sink = input.boost && !carriedSink;
    idle = input.throttle !== 0 || input.steer !== 0 || input.hop || input.boost || input.brake ? 0 : idle + dt;
    if (!still) build = clamp01(build + (input.throttle > 0.5 ? dt / SOLO.space.build : -dt / SOLO.space.coast));

    if (failed) {
      if (committed) {
        failed = false;
        turnBack();
      } else if (!lifted && !input.hop) {
        // Still on the plate: there is nothing to turn back from (the interface has said why the load failed).
        putAway(true);
        return;
      }
      // (Already rising, be it by a Rise held from before the answer: it is not dropped. It turns back the moment it is a trip.)
    }
    dHome = Math.hypot(px - home.center[0], pz - home.center[1]);
    dDest = Math.hypot(px - dest.center[0], pz - dest.center[1]);

    if (leg === 'pad') {
      if (py - startY >= SOLO.pad.commit) commit();
      else if ((settled() && (sink || (lifted && sinceRise > SOLO.latch))) || Math.hypot(px - startX, pz - startZ) > SOLO.pad.leash) {
        // Let go again, sunk back, or driven off the plate: called off without a word.
        putAway(true);
        return;
      }
    }
    if (leg === 'climb' || leg === 'descent') {
      if (py >= homeSwap) toSpace(rover);
      else if (wet) {
        // The float ends at the water: it swims from here.
        finish(rover, false);
        return;
      } else if (!rising && settled()) {
        touch(rover);
        return;
      }
    } else if (leg === 'space' || leg === 'approach') cross(dt, sink);
    // Over a ring the land draws away westward in the picture from RING.rise metres up (world/space/handover.ts). What the wheels laid hangs in the scene, not on that land: it is wiped before it would be left in the air.
    if (!wiped && committed && py >= RING.rise && ringLength(home) > 0) {
      wiped = true;
      rover.clearTracks();
    }
    fly(rover);
  };

  /* -------------------------------------------------------------------- a frame */
  const press = (which: 'rise' | 'sink'): void => {
    // Any press ends a latch.
    if (latch !== null) {
      latch = pressed = null;
      return;
    }
    if (leg === 'down') return;
    if (pressed === which && clock - pressedAt <= SOLO.latch) {
      latch = which;
      pressed = null;
    } else {
      pressed = which;
      pressedAt = clock;
    }
  };

  const presses = (): void => {
    const input = ctx.input.state;
    if (input.hop && !wasHop) press('rise');
    if (input.boost && !wasBoost) press('sink');
    if (input.brake && !wasBrake) latch = pressed = null;
    wasHop = input.hop;
    wasBoost = input.boost;
    wasBrake = input.brake;
    if (!input.hop) carriedRise = false;
    if (!input.boost) carriedSink = false;
  };

  /** The globes round it: the world it is on and its destination always, the one it is nearer at its hand-over size over its middle. */
  const stage = (): void => {
    if (leg === 'space' || leg === 'approach') {
      const near = dDest <= dHome ? dest : home;
      host.space.field(keep, near.id, 1 - smooth((Math.min(dDest, dHome) - SPACE.funnel.narrow * near.radius) / SOLO.swell));
    } else host.space.field(keep, home.id, 1);
  };

  /** Where the destination is in the picture: 'ui:mark', and the side it is on when it is out of it. */
  const point = (dt: number): void => {
    if (leg !== 'space' && leg !== 'approach') {
      side = -1;
      outFor = 0;
      mark.inside = false;
      return;
    }
    const camera = ctx.camera;
    if (host.space.where(to, hung)) {
      const bearing = hung.bearing * DEG;
      const elevation = hung.elevation * DEG;
      const level = Math.cos(elevation);
      dir.set(Math.sin(bearing) * level, Math.sin(elevation), -Math.cos(bearing) * level);
    } else {
      // No globe of it hangs yet: where its staged globe's middle is.
      const staged = FIELD[to];
      dir.set(dest.center[0] - camera.position.x, staged.top - staged.radius - camera.position.y, dest.center[1] - camera.position.z).normalize();
    }
    dir.applyQuaternion(turn.copy(camera.quaternion).invert());
    const half = Math.tan((camera.fov * DEG) / 2);
    let x = 0;
    let y = -1;
    let inside = false;
    let wide = false;
    if (dir.z < -1e-4) {
      x = dir.x / (-dir.z * half * camera.aspect);
      y = dir.y / (-dir.z * half);
      inside = Math.abs(x) <= 1 && Math.abs(y) <= 1;
      wide = Math.abs(x) > 1;
    }
    if (inside) {
      side = -1;
      outFor = 0;
    } else {
      // Out of the picture: the way to it from the middle, as the screen has it (right, up), one long. In equal measure, NOT on the picture's -1 … 1 axes, which its shape stretches: that is how the HUD reads it (ui/hud.ts `setMark`), so its arrow points as the screen has it on a wide picture and on a tall one.
      const off = Math.hypot(dir.x, dir.y);
      x = off > 1e-4 ? dir.x / off : 0;
      y = off > 1e-4 ? dir.y / off : -1;
      side = dir.z >= 0 ? (dir.x < 0 ? SIDE.behindLeft : SIDE.behindRight) : wide ? (dir.x < 0 ? SIDE.left : SIDE.right) : dir.y > 0 ? SIDE.above : SIDE.below;
      outFor += dt;
    }
    mark.x = x;
    mark.y = y;
    mark.inside = inside;
    mark.fine = rangeText(dDest);
    events.emit('ui:mark', mark);
  };

  /** The load's line: 'Mars 64%', or 'Now for Saturn · 12%' for a destination chosen on the way. */
  const loadNote = (): string => {
    const percent = Math.round(share * 100);
    if (percent !== loadPercent || to !== loadWorld || reaimed !== loadAgain) {
      loadPercent = percent;
      loadWorld = to;
      loadAgain = reaimed;
      loadText = reaimed ? `${said.nowFor} · ${percentText(share)}` : `${said.short} ${percentText(share)}`;
    }
    return loadText;
  };

  const note = (): string => {
    // Held up on the floor that waits: for ground that is being built, or over a void, where none will be and the way on is to the port.
    if (groundWait) return hollow ? OVER_VOID : BUILDING;
    // It has just turned back: nobody else says so (a failed load has the interface's notice, a destination that never came has none), and the title has changed under the visitor.
    if (turned && clock - turnedAt < SOLO.tug.told) return said.turned;
    if (latch !== null) return latch === 'rise' ? RISE_HELD : SINK_HELD;
    if (leg === 'pad') return LIFT_OFF[ctx.input.lastDevice];
    if (leg === 'climb') {
      const togo = dHome - SPACE.funnel.narrow * home.radius;
      if (py >= SPACE.funnel.from * homeSwap && togo > 5) return middleText(togo);
      return ready ? '' : loadNote();
    }
    if (leg === 'descent' || leg === 'down') return '';
    // A destination just chosen on the way has the line for a moment, whatever else there is to say.
    if (reaimed && clock - reaimedAt < SOLO.tug.told) return loadNote();
    if (passing !== null) return wordsOf(passing.id).passing;
    if (dDest <= destMouth) return open ? said.over : loadNote();
    if (side >= 0) return said.sides[side];
    return ready ? '' : loadNote();
  };

  /** Feed the readout, and say what a screen reader should hear of where the flight is. */
  const tell = (): void => {
    if (leg === 'space' || leg === 'approach') {
      first.label = LABEL.range;
      first.value = rangeText(dDest);
      second.label = LABEL.closing;
      // How fast the range falls: the speed towards the destination's axis.
      second.value = speedText(dDest > 1e-3 ? Math.max(0, (vx * (dest.center[0] - px) + vz * (dest.center[1] - pz)) / dDest) : 0);
      if (open && !saidOver) {
        saidOver = true;
        say(said.overSaid);
      } else if (side >= 0 && side !== saidSide && outFor >= 2 && clock - saidAt >= SOLO.sayEvery) {
        saidSide = side;
        say(said.sides[side]);
      }
    } else {
      first.label = LABEL.height;
      first.value = metresText(Math.max(0, py));
      if (leg === 'descent' || leg === 'down') {
        second.label = LABEL.sinking;
        second.value = speedText(Math.max(0, -vy));
      } else {
        second.label = said.short;
        second.value = ready ? READY : percentText(share);
      }
      if (leg === 'pad' && ctx.input.lastDevice !== saidDevice) {
        saidDevice = ctx.input.lastDevice;
        say(said.bound[saidDevice]);
      }
      // Held up over a void: said once for each void it comes to wait over (the note says it for as long as it waits).
      if (groundWait && hollow) {
        if (!saidVoid) {
          saidVoid = true;
          say(OVER_VOID_SAID);
        }
      } else if (!hollow) saidVoid = false;
    }
    readout.note = note();
    events.emit('ui:readout', readout);
  };

  const frame = (dt: number): void => {
    clock += dt;
    presses();
    const far = host.reach(to);
    ready = far.ready;
    share = far.share;
    if (committed) {
      const column = leg === 'climb' || leg === 'descent' || leg === 'down';
      host.space.above(column ? home.id : null, leg === 'descent' || leg === 'down' ? 'down' : 'up');
      stage();
    }
    // From 25 m up, and through the swap to the floor: the view rests above and behind, looking down past the rover at what is under it. Level in open space it is the rig's own. A drag wins.
    const above = leg !== 'pad' && leg !== 'down' && py > (rested ? SOLO.view.back : SOLO.view.from) && py < SPACE.floor - SOLO.view.under[rested ? 1 : 0];
    if (above !== rested) {
      rested = above;
      rigOf()?.setRest(above ? REST : null);
    }
    point(dt);
    tell();
  };

  /* ------------------------------------------------------------------ listeners */
  const offs = [
    // Placed by somebody (the reset key, a recall, a quick trip, a test): the flight is over where the rover now stands.
    events.on('rover:respawn', () => {
      if (active) putAway(false);
    }),
    events.on('rover:teleport', () => {
      if (active) putAway(false);
    }),
    events.on('world:change', ({ carried }) => {
      if (active && !entering && carried !== true) putAway(false);
    }),
    // A quick trip that arrived placed the rover, which ended the flight; should one have arrived without, it ends here. One that failed leaves the flight to go on.
    events.on('ui:transit', (transit) => {
      if (active && !transit.active && transit.arrived) putAway(true);
    }),
  ];

  const debug: SoloDebug = {
    get active() {
      return active;
    },
    get leg() {
      return leg;
    },
    get from() {
      return from;
    },
    get to() {
      return to;
    },
    get over() {
      if (!active) return null;
      if (leg === 'pad' || leg === 'climb' || leg === 'descent' || leg === 'down') return home.id;
      if (passing !== null) return passing.id;
      return dDest <= dest.radius ? to : null;
    },
    get altitude() {
      return py;
    },
    get speed() {
      return Math.hypot(vx, vy, vz);
    },
    get cap() {
      return spec.speed;
    },
    get pull() {
      return pullNow;
    },
    get share() {
      return active && grip !== null ? gripShare : 0;
    },
    funnel: {
      get free() {
        return funnelFreeNow;
      },
      get over() {
        return funnelOver;
      },
      get band() {
        return funnelBand;
      },
    },
    get homing() {
      return active && (leg === 'space' || leg === 'approach') && idle >= SOLO.home.idle;
    },
    get tug() {
      return tugNow;
    },
    get reaim() {
      return reaim;
    },
    get latch() {
      return latch;
    },
    get waiting() {
      if (!active) return null;
      if (groundWait) return 'ground';
      return (leg === 'space' || leg === 'approach') && !open && dDest <= destMouth ? 'load' : null;
    },
    get diving() {
      return active && diving;
    },
    get reach() {
      return share;
    },
    get ready() {
      return ready;
    },
    get idle() {
      return idle;
    },
    mark: {
      get x() {
        return mark.x;
      },
      get y() {
        return mark.y;
      },
      get inside() {
        return mark.inside;
      },
    },
    get drawn() {
      const rover = roverOf();
      if (!rover) return 0;
      const x = rover.position.x;
      const z = rover.position.z;
      const weight = BEND[2];
      const fall = BEND[7];
      let drop = 0;
      if (fall > 0 && weight < 1) {
        const past = Math.hypot(x - BEND[4], z - BEND[5]) - BEND[6];
        if (past > 0) drop = (1 - weight) * worldDrop(past, fall);
      }
      if (weight > 0) {
        const off = Math.hypot(x - BEND[0], z - BEND[1]);
        drop += weight * roverDrop(off) + BEND[3] * Math.max(0, off - EDGE.hinge);
      }
      // On a ring the roll is the bend's too (its slot 5, which the terms above do not read; a ring has no fall, so they are 0 there): how far it draws the rover from where it is, 0 inside the level column.
      if (ROLL.active) {
        const y = rover.position.y;
        ringMap(y, z, rolled);
        drop += Math.hypot(rolled.y - y, rolled.z - z);
      }
      return drop;
    },
    plate: plate.debug,
    start(target) {
      const flight = flightOf();
      if (active || !flight || !isWorldId(target)) return false;
      flight.launch(target, { way: 'rover' });
      return active && aim === target;
    },
    end: abort,
  };

  return {
    get active() {
      return active;
    },

    /**
     * Held for its destination ALONE (`FlightApi.waiting`): above a destination that cannot be
     * stood on yet, or on the floor that waits for ground that is still building. NOT over a
     * void, where the floor holds it as well (`debug.waiting` says 'ground' there too): nothing
     * is being built under it, the way on is the visitor's to thrust, and a clock that stood
     * for it would stand for as long as the visitor liked.
     */
    get waiting() {
      if (!active) return false;
      if (groundWait) return !hollow;
      return (leg === 'space' || leg === 'approach') && !open && dDest <= destMouth;
    },

    begin(origin, target, loading) {
      const rover = roverOf();
      if (active || !rover || !isWorldId(target) || target === origin || origin !== ctx.worlds.current.id) return false;
      if (!ctx.state.started || ctx.state.cinematic || ctx.state.transit) return false;
      // Not a rover that somebody else has, holds or floats, nor one in the air or afloat, in a run, or on a ship.
      if (rover.stowed || rover.held || rover.weightless || !rover.grounded) return false;
      if (ctx.activities.current !== null || flightOf()?.aboard != null) return false;

      active = true;
      committed = false;
      leg = 'pad';
      const flight = ++flightNo;
      const mine = ++loadNo;
      from = origin;
      aim = target;
      setHome(ctx.worlds.current);
      // The world about to be looked down on: every place of it that still waits is asked for now, as a ship's trip asks (a world reached by the map or a link has built little but its port). The answer is not kept: `frame` reads the destination's every frame.
      attempt('asking for the places of the world it leaves', () => host.reach(origin));
      setDest(target);
      failed = turned = reaimed = lifted = high = spaced = leftHome = wiped = floated = holding = rested = broken = false;
      clock = idle = sinceRise = lain = reaim = reaimedAt = turnedAt = waited = downLeft = build = 0;
      latch = pressed = null;
      passing = null;
      grip = null;
      const input = ctx.input.state;
      wasHop = carriedRise = input.hop;
      wasBoost = carriedSink = input.boost;
      wasBrake = input.brake;
      px = startX = rover.position.x;
      py = startY = rover.position.y;
      pz = startZ = rover.position.z;
      vx = vy = vz = 0;
      dHome = Math.hypot(px - home.center[0], pz - home.center[1]);
      dDest = Math.hypot(px - dest.center[0], pz - dest.center[1]);
      clear = Infinity;
      wet = hollow = groundWait = noGround = saidVoid = false;
      solid = true;
      funnelOver = funnelHold = funnelFreeNow = funnelBand = pullNow = tugNow = 0;
      side = saidSide = -1;
      outFor = 0;
      loadPercent = -1;
      mark.inside = false;
      // Its pushes: on the rover from the first flight on, and silent between flights.
      pushes ??= [rover.addPush(pull), rover.addPush(lead)];
      // Weightless where it stands: the float's own floor rule lifts it 5 cm.
      fly(rover);
      saidDevice = ctx.input.lastDevice;
      say(said.bound[saidDevice]);
      void loading.then((ok) => {
        if (flightNo === flight && loadNo === mine && !ok) failed = true;
      });
      return true;
    },

    abort,

    fixedUpdate(dt) {
      if (!active) return;
      const rover = roverOf();
      if (!rover) return;
      try {
        net(rover);
      } catch (err) {
        console.error("[zemanister] the rover's own flight: the net failed", err);
      }
      if (!active) return;
      try {
        step(dt);
      } catch (err) {
        // Never a rover left adrift: the flight ends where it is.
        console.error("[zemanister] the rover's own flight fell over and was ended", err);
        abort();
      }
    },

    update(dt, elapsed) {
      plate.update(usable(), elapsed);
      // (A quick trip is behind its curtain: the flight waits, and goes on if the trip fails.)
      if (!active || ctx.state.transit) return;
      try {
        frame(dt);
      } catch (err) {
        console.error("[zemanister] the rover's own flight fell over and was ended", err);
        abort();
      }
    },

    dispose() {
      if (active) putAway(true);
      for (const off of offs) off();
      if (pushes) for (const one of pushes) one.remove();
      pushes = null;
      plate.dispose();
    },

    debug,
  };
}

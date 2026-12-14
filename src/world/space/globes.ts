/**
 * The worlds as globes in the sky of a trip: one body of the sky per world (`ctx.sky.addBody`),
 * made the first time a trip needs it and given back when the trip closes, and the one rule by
 * which each of them gets from where it hangs to where it is wanted.
 *
 * WHO WANTS A GLOBE WHERE. Four voices, and in every frame exactly one of them has each globe:
 *   the hand-over  (handover.ts, through `over`): the world under a ship or under a rover that
 *                  flies itself is a real sphere under that world's ground, and its globe is
 *                  drawn where the camera sees that sphere, exactly, every frame: so its limb
 *                  comes out round the ground's rim as the eye nears the swap height, and is
 *                  where the rim was when the ground goes.
 *   that world's sky: every world a ground sky lists (`WORLDS[id].sky.bodies`) hangs, as a globe,
 *                  exactly where and as large as that sky draws it for as long as the look
 *                  blends, so that the sky's own body fades out and the globe fades in on the
 *                  same spot, one body to the eye. On the way up it is held there until the
 *                  blend is whole and only then goes where the trip wants it; on the way down
 *                  every globe that sky lists goes to that sky's place above the blend, and every
 *                  other one shrinks away.
 *   `hang`         a trip by ship stages one: a bearing, an elevation, a size.
 *   `field`        round a rover that flies itself every world is a sphere at its true place,
 *                  as large and as high as contract/space.ts `FIELD` has it.
 * A globe nobody has a place for keeps its place for 1.5 s of open space and then shrinks away
 * where it hangs.
 *
 * SIZES, AND THE TWO WORLDS THAT ARE THEIR OWN PICTURE. A world's sphere under its ground is,
 * for ten of them, the one contract/space.ts fits (`globeRadius`: tangent under the ground's
 * middle, its limb on the ground's rim seen from the swap height). Saturn's ground and the
 * black hole's are not a body's surface: they lie ROUND a body (`WorldDef.map.body`), and
 * that world's body from space is the world itself to scale: the rings of the one are its
 * three bands, the disc of the other its floor of light. So at their hand-over the globe is
 * that body, where it stands and as large as it is (110 m, 30 m), its rings or disc opened by
 * how high the eye stands over them and squared to the scene (THE SAME FACE): it lies behind
 * the real thing at every height, from whichever side the eye came, and when
 * the ground goes the picture does not change. (A sphere 2.06 radii large would hang a
 * planet four times too big there, and a black shadow across half the sky.) For the same two
 * a size means the size of the whole picture, rings or disc included: what `hang` is given,
 * what `where` and the debug say, and what `FIELD` stages them at (a hole whose shadow were
 * 150 m would lay its disc over the Moon). The sky's own `set` takes the body's radius: the
 * one division is here (`Shape.reach`).
 *
 * A RING IS ITS OWN PICTURE TOO, AND STANDS WHERE IT IS DRAWN. The Wheel (contract/ring.ts) has
 * no sphere under its ground: its ground IS the body, a band of land rolled round an axis that
 * runs east-west, RING.radius over the roll's centre (the rover's z, or the pad's through a
 * ship's trip: `ringCentre`, and core/ring.ts's ROLL while the ring is on show). A craft leaves
 * it by `ringAway` (handover.ts): the ring sinks RING.rise at the most and then draws away
 * westward. So at its hand-over the globe is that ring: its middle on the axis, where the
 * hand-over says the ring is drawn, RING.radius large, and opened 90 degrees less the
 * elevation it is seen at. The sky's body of a ring (world/sky/bodies/wheel.ts) is a mesh to
 * scale that stands, left to itself, by where it hangs and by that opening alone: its axis
 * level, in the upright plane through the line of sight. Seen from due east, which is where a
 * craft leaves a ring and comes to it, that is the ring as it stands in the scene,
 * perspective included. But the eye is off due east at a hand-over by as much as the lens
 * stands off the craft's own east-west line (half a degree from a ship's bridge, under 2
 * behind a rover, some 15 from the helm's outside view at rest, up to 36 with that view
 * zoomed right out), and left to itself the body's axis would be that much off the ring's:
 * its rim up to 9 degrees off the ring's, and the ring seen to turn to the eye in the frame
 * of the swap. So under its own hand-over the body is TOLD which way the ring's axis runs
 * (`SkyBody.axis`, RING_AXIS: east-west) and stands as the ring does from any side
 * (`tellAxis`): outright while the ring itself is on show, eased to it where the body shows
 * (a landing takes a ring over from wherever the trip had it). Once anybody else has the
 * globe the bearing told is eased to the one back to the eye, which is how the body stands
 * left to itself, and is then taken away: never outright where the body is drawn, for a
 * ship's trip stages the ring from the frame after the swap and the body would turn by the
 * eye's whole offset in that frame. Reckoned, not driven. Its size is given as every body's
 * is, the arc sine of radius
 * over distance: that is what that mesh is scaled by. From inside the sphere
 * that holds its floor circle (the eye within RING.radius of the ring's middle, which is
 * where a craft starts and stays until the ring has drawn well away) the sky's mesh cannot
 * be the ring's picture: its size stops at WIDEST, the ring as from RING.radius off, a
 * smaller ring in the real one's open mouth. And from outside that sphere it has nothing to
 * add to a ring that is in the picture itself. The
 * ring itself is on show wherever its ground shows, so for as long as it does the globe is
 * not drawn at all (`masked`). It keeps its place and its size meanwhile, which is what
 * `where` answers a trip that stages it from there, and it comes in at the swap, under the
 * glow, in the frame the ground goes; on the way down it goes out in the frame the ground
 * comes back. The body has no face to roll: it is never squared to the scene (`level`) nor
 * rolled to a sky's own body (`settle`).
 * In the field (a rover in open space) the same ring stands RING.out x (swap height less
 * RING.rise) metres west of its world's place, which is where the climb left it and where a
 * descent finds it, and eases from there to what `FIELD` stages; from any side it is opened
 * as from the east, a ring seen whole. That holds wherever its place is not kept, staged by
 * a trip, swinging or leaving, as well as in the field: it is opened 90 degrees less the
 * elevation it hangs at, exactly (`ringOpen`): not by its own data, not by what a trip
 * gives, and not eased. The sky's body is tipped towards the level on whichever side of the
 * horizon it hangs, so with any other opening it would turn over in one frame as it crossed
 * the horizon (a ship's trip takes the world ahead from over the level to under it). Only on
 * a spot of a sky that lists it is it opened as that sky's own body is. One thing more is the
 * ring's alone: on the way DOWN it is the hand-over's from the landing's first frame, staged
 * or not. A trip brings the world it comes down on to straight below, as large as the sphere
 * under its ground (flight/stage.ts), which is neither where nor how large a ring is handed
 * over; left to that, it would sweep a quarter of the sky across the real ring as the ground
 * came back.
 *
 * HOW IT GETS THERE. By a swing of at most SPACE.swing degrees a frame, eased (it closes on
 * its place at 4 a second and never slower than 2 degrees a second), its size easing with it.
 * A globe that follows a given place (a real sphere, a spot in a sky) is, once it is on it,
 * kept on it exactly (a sphere's moves a fraction of a degree a frame as the camera does; if
 * the view cuts, the sphere is where the new view sees it, at once: that is the camera's
 * move, not the globe's). A staged globe always eases, so a size the trip sets in steps (a
 * destination that grows with its load) swells and never pops. A new globe comes in where
 * it is wanted, growing from nothing; one that leaves shrinks to nothing where it hangs.
 * REDUCED MOTION: nothing sweeps. A globe whose place is more than one swing
 * away goes out where it is (it shrinks to nothing) and comes in where it goes, never both; a
 * place that moves less than that a frame is followed. (The sky's bodies have no opacity of
 * their own to fade by: `SkyBody` offers a place, a size and `visible`. So "fades" is a
 * shrinking away and a growing in, as it is for every globe that comes or goes.)
 *
 * THE SAME FACE. The sky stands a body upright when it first places it and then carries that
 * face along by the shortest turn; a body of a world's own sky stands upright at its place,
 * rolled as its data says. So a globe that swings to such a place is rolled, as it goes, by
 * what is left between the face it has and the face the sky's own body shows there: where the
 * two cross-fade, rings, bands and continents lie the same way. `upright` is the sky's rule
 * (world/sky/bodies.ts, `place`), kept the same by hand. The two worlds whose rings or disc
 * lie level in the scene need more while they are a real sphere (under their own hand-over, in
 * the field): the shortest turn keeps a face square to the scene only along a meridian (a
 * rover that comes over the middle from the east and leaves south has it a quarter turn
 * off), a body first placed steeply stands by north, and a giant's data tilts its pole
 * against the picture's up (Saturn's by 26.7 degrees). So such a globe is rolled until the
 * pole of its plane is the scene's up (`level`): exactly while it is on its sphere, with the
 * swing while it is on its way to it. What that costs: a ringed world left behind is staged
 * with its rings level, not tilted as its data has them. (A ring's body is no face: see A
 * RING above.)
 *
 * RULES. Nothing is shown before its program is linked: rock is compiled at boot; for a giant,
 * the hole or a ring `ctx.sky.prepare(world)` is awaited (it resolves at once for a world whose sky
 * is prepared, as every loaded world's is). Drawn far to near (`object.renderOrder`). The
 * satellite train's ring is fed for the Earth and Mars while the look is wholly space
 * (`ctx.sky.train.ring`). From the first frame of a landing the hand-over has every globe
 * but one: `hang` and `field` make none then, and what they say of one that is there waits.
 * The one is the world come down on while a ship's trip stages it: it stays where the trip
 * hangs it until its ground shows, so the trip's approach of it is not cut short. No world is
 * to be drawn at two places, and one case falls short of that: on the way down a globe that
 * is not on its spot in the sky when the looks begin to blend shrinks away where it hangs
 * while the sky's own body comes in on the spot (one that was never placed is given back at
 * once). The swing to a spot can take a second and a half, so whoever lands begins the
 * landing (`Space.sink`, `Space.above` with 'down') as long before the blend as it can. On
 * the way up nothing is taken away: a globe that had left its spot (a rover that climbs past
 * the blend and falls back) swings back to it, and the field finds it there. Nothing
 * is allocated per frame: a globe is an object made once, the scratch vectors are the
 * module's. Made inside the flight's install: it reads `ctx.sky` and `ctx.camera` only, and
 * for a ring's place `ctx.worlds`, `ctx.rover` and `ctx.flight`, none before a frame is drawn. The
 * swing's most is the plan's; its easing, the rates of the sizes, the 1.5 s and the squaring
 * of a level plane are reckoned, not driven. The ring's place, size and opening are reckoned,
 * not driven, and nobody has seen them beside the sky's own body of a ring.
 *
 * DEBUG: `describe()`, as `window.__zemanister.systems.flight.debug.space.globes`: every globe
 * with its bearing, elevation and radius in degrees, whether it shows, `at` ('sky' where a
 * ground sky drew it, 'staged' where a trip hung it, 'true' where a real sphere is seen),
 * `step`, the degrees it moved in the last frame, `open`, the degrees its rings, its disc
 * or its band are opened to the eye (null: it has none), and `axis`, the bearing a ring's
 * body is told its axis runs along (null: none is told). A new list at every call.
 */
import * as THREE from 'three';
import { WORLDS, WORLD_IDS } from '../../config';
import { RING, ROLL, ringAway, ringCentre, ringLength } from '../../contract/ring';
import { FIELD, SPACE, globeRadius, swapHeight } from '../../contract/space';
import type { GameContext, SkyBody, SkyBodyDef, SpaceDebug, WorldId } from '../../types';
import { SKY_ORDER } from '../sky/shared';

type Family = SkyBodyDef['family'];
/** The two families the sky draws as a real mesh (world/sky/bodies.ts): a lump turns by itself, a ring stands by where it hangs and how far it is opened. Neither has a face to roll. */
const meshed = (family: Family): boolean => family === 'lump' || family === 'wheel';

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
/** The largest angular radius the sky draws a body at, degrees (world/sky/bodies.ts). */
const WIDEST = 89;
/** Under this a globe is not drawn, a new one starts from it and one that leaves is given back, degrees. */
const GONE = 0.05;
/** The most a globe turns in one frame, radians. */
const SWING = SPACE.swing * RAD;
/** A swing covers this share of what is left a second, and never less than CREEP a second, so that it ends. */
const SWING_RATE = 4;
const CREEP = 2 * RAD;
/** A size eases to where it is wanted at this rate, 1/s; a globe that leaves shrinks at LEAVE_RATE; rings and a disc open at OPEN_RATE, and the bearing a ring's axis is told eases at it. */
const SIZE_RATE = 3;
const LEAVE_RATE = 4;
const OPEN_RATE = 3;
/** The compass bearing a ring's own axis runs along, degrees: east-west (contract/ring.ts: the strip runs north-south and is rolled round it). And a bearing told is on the one it goes to within AXIS_ON degrees. */
const RING_AXIS = 90;
const AXIS_ON = 0.1;
/** Reduced motion: a globe that changes place goes out at this rate, 1/s, and is moved once it is this small, degrees. */
const CALM_RATE = 6;
const CALM_GONE = 0.3;
/** Seconds of open space a globe nobody has a place for keeps its place. */
const GRACE = 1.5;
/** A globe this near its place is on it, radians. */
const ON = 0.05 * RAD;
/** A globe further than this from its place in the sky while the looks blend is not on it: on the way down it shrinks away where it hangs and the sky's own body comes in without it; on the way up it swings back. Radians. */
const MISSED = 0.5 * RAD;
/** The worlds the satellite train rings from space. */
const TRAINED: readonly WorldId[] = ['earth', 'mars'];

/**
 * What a world is as a sphere in the scene, metres: `far`, as `FIELD` stages it in open space
 * (its radius, and the height of its middle), and `near`, as it is at its own hand-over.
 * `reach`: how far its whole picture reaches, in radii of its body (1: the body is all of it).
 * `plane`: its rings or its disc lie level in the scene, and open to the eye by how high the
 * eye stands over them. `ring`: it is a ring (contract/ring.ts): `near` is the ring itself
 * with its middle on its axis, at its hand-over it stands `west` metres west of its world's
 * place (0 for every other world) and round the roll's centre (`rollAt`), and it is opened 90
 * degrees less the elevation it is seen at.
 */
interface Shape {
  readonly far: number;
  readonly farY: number;
  readonly near: number;
  readonly nearY: number;
  readonly reach: number;
  readonly plane: boolean;
  readonly ring: boolean;
  readonly west: number;
}

function shapeOf(id: WorldId): Shape {
  const world = WORLDS[id];
  const stage = FIELD[id];
  const body = world.sky.space;
  // A ring: the band of land itself, RING.radius large round an axis that high over its floor, and as far west as a climb to the swap height leaves it (`ringAway`; see A RING in the header).
  if (ringLength(world) > 0) {
    const left = { down: 0, west: 0 };
    ringAway(swapHeight(world.radius), left);
    return { far: stage.radius, farY: stage.top - stage.radius, near: RING.radius, nearY: RING.radius, reach: 1, plane: false, ring: true, west: left.west };
  }
  const middle = world.map?.body;
  const reach = body.family === 'hole' ? body.outer : body.family === 'gas' && body.rings && body.rings.drawn !== false ? body.rings.outer : 1;
  // A world whose ground lies ROUND a body (the rings round Saturn's globe, the disc round the
  // hole): its body from space is that very world to scale, rings and disc included. So at
  // the hand-over it is the body in the middle, where it stands and as large as it is, and
  // its size anywhere is the size of its whole picture (see SIZES in the header).
  if (middle && reach > 1) return { far: stage.radius / reach, farY: stage.top - stage.radius, near: middle.radius, nearY: 0, reach, plane: true, ring: false, west: 0 };
  // Any other world: the sphere that hangs under its ground, tangent at its middle.
  const near = globeRadius(world.radius);
  return { far: stage.radius, farY: stage.top - stage.radius, near, nearY: -near, reach: 1, plane: false, ring: false, west: 0 };
}

const SHAPES = Object.fromEntries(WORLD_IDS.map((id) => [id, shapeOf(id)])) as Readonly<Record<WorldId, Shape>>;

/** Who has a globe this frame. */
const UNDER = 0;
const SKY = 1;
const STAGED = 2;
const TRUE = 3;
const LEAVE = 4;
const LOOSE = 5;

interface Globe {
  readonly id: WorldId;
  readonly body: SkyBody;
  readonly family: Family;
  /** Degrees its rings, its disc or (a ring) its band are opened by its own data; NaN: it has none. */
  readonly ownOpen: number;
  /** How far its whole picture reaches, in radii of its body (`Shape.reach`). `radius` below is the body's. */
  readonly reach: number;
  /** Degrees its own data tilts its pole against the picture's up (a giant's `axis`); 0: none. */
  readonly pole: number;
  /** Its program is linked: it may show. */
  ready: boolean;
  /** Not placed yet: it comes in where it is first wanted. */
  fresh: boolean;
  /** Where it hangs (a unit vector), its angular radius in degrees, and its opening. */
  readonly at: THREE.Vector3;
  radius: number;
  open: number;
  /** A ring: the bearing of its axis the sky was last told, degrees (`SkyBody.axis`, `tellAxis`); NaN: none, its body stands by where it hangs. */
  axis: number;
  /** What the sky was last told, so that nothing is told twice. */
  readonly told: THREE.Vector3;
  toldRadius: number;
  toldOpen: number;
  toldShown: boolean;
  toldOrder: number;
  /** `hang`: a trip has staged it. */
  hung: boolean;
  readonly hungAt: THREE.Vector3;
  hungRadius: number;
  hungOpen: number;
  /** `field`: it is one of the spheres round a flying rover, eased `fieldK` of the way to its hand-over globe. */
  fielded: boolean;
  fieldK: number;
  /** Scratch of `field`. */
  kept: boolean;
  /** The sky of the world handed over lists it: where, how large, and rolled by how much (radians). */
  listed: boolean;
  readonly skyAt: THREE.Vector3;
  skyRadius: number;
  skyRoll: number;
  /** Who had it last frame, and what the debug calls that. */
  rule: number;
  stand: 'sky' | 'staged' | 'true';
  /** It is on the place it follows, and its size is on the size it follows: both are kept there exactly. */
  locked: boolean;
  grown: boolean;
  /** It is to shrink away where it hangs. */
  leaving: boolean;
  /** A ring whose own ground shows: it keeps its place and its size and is not drawn (see A RING in the header). */
  masked: boolean;
  /** Seconds nobody has had a place for it. */
  loose: number;
  /** Degrees it moved in the last frame. */
  step: number;
  /** Metres to the sphere it shows, for the draw order; a globe that shows none counts as far. */
  distance: number;
}

export interface Globes {
  /**
   * The hand-over's word, once for every frame it is at work: the world under the ship or the
   * rover (null: open space), the way, how far the look has gone to space (0 … 1), whether the
   * ground shows, how far that world's own sphere is eased to its hand-over globe (0 … 1), and
   * where that world is drawn off its own place, metres (a ship's sunk world; a ring drawn
   * away west under a rover; zero for a rover over any other world).
   */
  over(world: WorldId | null, way: 'up' | 'down', blend: number, ground: boolean, k: number, x: number, y: number, z: number): void;
  /** Space.hang. */
  hang(world: WorldId, bearing: number, elevation: number, radius: number, open?: number): void;
  /** Space.where. */
  where(world: WorldId, out: { bearing: number; elevation: number; radius: number }): boolean;
  /** Space.field. */
  field(keep: readonly WorldId[], over?: WorldId | null, k?: number): void;
  /** Space.drop: give one back now, or all of them. */
  drop(world?: WorldId): void;
  update(dt: number): void;
  describe(): SpaceDebug['globes'];
}

/** The unit vector for a compass bearing (degrees clockwise from north, which is -Z) and an elevation, into `out`. */
function direction(bearing: number, elevation: number, out: THREE.Vector3): THREE.Vector3 {
  const flat = Math.cos(elevation * RAD);
  return out.set(Math.sin(bearing * RAD) * flat, Math.sin(elevation * RAD), -Math.cos(bearing * RAD) * flat);
}

function angleBetween(a: Readonly<THREE.Vector3>, b: Readonly<THREE.Vector3>): number {
  return Math.acos(Math.min(1, Math.max(-1, a.dot(b))));
}

/**
 * How far a ring's band is opened to the eye where it hangs at `at` (a unit vector), degrees:
 * 90 less the elevation, which is a level axis seen from there. The sky's body of a ring
 * stands by its opening, tipped towards the level on whichever side of the horizon it hangs
 * (world/sky/bodies/wheel.ts): opened by this its axis is level at every elevation, and by
 * anything else it turns over in one frame as it crosses the horizon.
 */
function ringOpen(at: Readonly<THREE.Vector3>): number {
  return 90 - Math.abs(Math.asin(Math.min(1, Math.max(-1, at.y)))) * DEG;
}

export function makeGlobes(ctx: GameContext): Globes {
  const globes: Globe[] = [];
  /** The train is ringing one of them. */
  let ringing = false;

  /** What the hand-over last said. `live`: since the last update. */
  const handed = { live: false, world: null as WorldId | null, way: 'up' as 'up' | 'down', blend: 0, ground: false, k: 0, x: 0, y: 0, z: 0 };
  /** The world and the way whose sky the globes were last listed against. */
  let begun: WorldId | null = null;
  let begunWay: 'up' | 'down' = 'up';

  const goal = new THREE.Vector3();
  /** Scratch of `sphere`: the opening that goes with `goal`. */
  let tilt = NaN;
  const was = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const reference = new THREE.Vector3();
  const back = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const want = new THREE.Quaternion();
  const carry = new THREE.Quaternion();
  const roll = new THREE.Quaternion();
  const xNow = new THREE.Vector3();
  const xWant = new THREE.Vector3();
  const zNow = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  const UP = new THREE.Vector3(0, 1, 0);
  /** Scratch of `rollAt`. */
  const rolled = { centre: 0, flat: 0 };
  /** `field`: the nearest of the worlds it is not told to keep, nearest first. */
  const nearId: (WorldId | null)[] = new Array<WorldId | null>(SPACE.field).fill(null);
  const nearDistance = new Float64Array(SPACE.field);

  const find = (id: WorldId): Globe | null => {
    for (let i = 0; i < globes.length; i++) if (globes[i].id === id) return globes[i];
    return null;
  };

  const ensure = (id: WorldId): Globe => {
    const found = find(id);
    if (found) return found;
    const def = WORLDS[id].sky.space;
    const body = ctx.sky.addBody(id);
    // Not before it has a place and its program is linked.
    body.visible = false;
    const ownOpen = def.family === 'hole' || def.family === 'wheel' ? def.open : def.family === 'gas' && def.rings ? def.rings.open : NaN;
    const globe: Globe = {
      id,
      body,
      family: def.family,
      ownOpen,
      reach: SHAPES[id].reach,
      pole: def.family === 'gas' ? (def.axis ?? 0) : 0,
      // Rock is compiled at boot (and a lump with it); a giant's, the hole's or a ring's program is linked by the time its sky is prepared: every family but those two waits for `ctx.sky.prepare` below.
      ready: def.family === 'rock' || def.family === 'lump',
      fresh: true,
      at: new THREE.Vector3(),
      radius: 0,
      open: ownOpen,
      axis: NaN,
      told: new THREE.Vector3(),
      toldRadius: 0,
      toldOpen: ownOpen,
      toldShown: false,
      toldOrder: SKY_ORDER.world,
      hung: false,
      hungAt: new THREE.Vector3(),
      hungRadius: 0,
      hungOpen: NaN,
      fielded: false,
      fieldK: 0,
      kept: false,
      listed: false,
      skyAt: new THREE.Vector3(),
      skyRadius: 0,
      skyRoll: 0,
      rule: LOOSE,
      stand: 'staged',
      locked: false,
      grown: false,
      leaving: false,
      masked: false,
      loose: 0,
      step: 0,
      distance: Infinity,
    };
    globes.push(globe);
    if (!globe.ready) {
      void ctx.sky.prepare(id).then(() => {
        globe.ready = true;
      });
    }
    return globe;
  };

  const remove = (index: number): void => {
    globes[index].body.dispose();
    for (let i = index; i < globes.length - 1; i++) globes[i] = globes[i + 1];
    globes.length--;
  };

  /** Tell the sky where a globe hangs and whether it shows, if either changed. */
  const tell = (g: Globe): void => {
    if (g.radius !== g.toldRadius || !g.at.equals(g.told)) {
      g.body.set(g.at, Math.max(g.radius, GONE));
      g.told.copy(g.at);
      g.toldRadius = g.radius;
    }
    const shown = g.radius > GONE && g.ready && !g.masked;
    if (shown !== g.toldShown) {
      g.body.visible = shown;
      g.toldShown = shown;
    }
  };

  /** Tell the sky how far a globe's rings or disc are opened, if that changed. */
  const tellOpen = (g: Globe): void => {
    if (Math.abs(g.open - g.toldOpen) <= 0.02) return;
    g.body.open = g.open;
    g.toldOpen = g.open;
  };

  /**
   * Tell the sky which way a ring's axis runs, if that changed (see A RING in the header).
   * Under its own hand-over (`rule` UNDER) the body is the ring's picture and its axis is the
   * ring's, RING_AXIS. Under any other rule the body stands by where it hangs, its axis level
   * along the bearing back to the eye: a bearing that was told goes to that one and is then
   * taken away, and where none was told there is nothing to do. Wherever the body is drawn it
   * is turned there, at OPEN_RATE and by the shortest way (an axis is a line: the same a half
   * turn on), never put there: not with a swing either, whose last frame would put it. Where
   * it is not drawn (the ring itself on show, a globe not yet grown in) it is put there
   * outright. Call it after `tell`: `toldShown` is this frame's.
   */
  const tellAxis = (g: Globe, rule: number, dt: number): void => {
    const told = g.axis === g.axis;
    if (rule !== UNDER && !told) return;
    let bearing = rule === UNDER ? RING_AXIS : NaN;
    if (g.toldShown) {
      const home = Math.atan2(-g.at.x, g.at.z) * DEG;
      const from = told ? g.axis : home;
      let left = (rule === UNDER ? RING_AXIS : home) - from;
      left -= 180 * Math.round(left / 180);
      if (Math.abs(left) > AXIS_ON) bearing = from + left * (1 - Math.exp(-OPEN_RATE * dt));
    }
    if (bearing === g.axis) return;
    g.axis = bearing;
    g.body.axis = bearing;
  };

  /** The face a body of a sky shows at `at`, rolled by `by`: upright, as the sky stands a body it first places (see THE SAME FACE). */
  const upright = (at: Readonly<THREE.Vector3>, by: number, out: THREE.Quaternion): THREE.Quaternion => {
    if (Math.abs(at.y) > 0.8) reference.set(0, 0, -1);
    else reference.set(0, 1, 0);
    back.copy(at).negate();
    right.crossVectors(at, reference).normalize();
    up.crossVectors(back, right);
    out.setFromRotationMatrix(basis.makeBasis(right, up, back));
    if (by !== 0) out.multiply(roll.setFromAxisAngle(Z, by));
    return out;
  };

  /**
   * Roll a globe by `share` of what is left between the face it shows and the face in `want`
   * (1: all of it). Both look back at the camera along the same line, so what is left between
   * them is a roll about it.
   */
  const rollTo = (g: Globe, share: number): void => {
    const face = g.body.object.quaternion;
    xNow.set(1, 0, 0).applyQuaternion(face);
    xWant.set(1, 0, 0).applyQuaternion(want);
    zNow.set(0, 0, 1).applyQuaternion(face);
    const turn = Math.atan2(axis.crossVectors(xNow, xWant).dot(zNow), xNow.dot(xWant)) * share;
    if (Math.abs(turn) < 1e-4) return;
    g.body.object.rotateZ(turn);
    // The sun is kept in the body's own axes, which have just turned.
    g.body.set(g.at, Math.max(g.radius, GONE));
  };

  /**
   * Roll a globe that is on its way to its place in a sky by `share` of what is left between
   * the face it shows and the face the sky's own body shows there (1: all of it).
   */
  const settle = (g: Globe, share: number): void => {
    // A lump is a mesh that turns by itself, a ring one that stands by where it hangs: neither has a face to match.
    if (meshed(g.family)) return;
    upright(g.skyAt, g.skyRoll, want).premultiply(carry.setFromUnitVectors(g.skyAt, g.at));
    rollTo(g, share);
  };

  /**
   * Square a globe whose rings or disc lie level in the scene to the scene, by `share` of what
   * is left (1: all of it): the face that stands by the scene's up where the globe hangs,
   * rolled back by the tilt its own data gives its pole, so that with its plane opened by the
   * eye's height (`sphere`) the pole of that plane is the scene's up. Call it after `tell`:
   * the sky has the globe where `at` says. (See THE SAME FACE.)
   */
  const level = (g: Globe, share: number): void => {
    right.crossVectors(g.at, UP);
    // Straight above or below, its plane is a circle however it is rolled: the face is kept.
    if (right.lengthSq() < 1e-8) return;
    right.normalize();
    back.copy(g.at).negate();
    up.crossVectors(back, right);
    want.setFromRotationMatrix(basis.makeBasis(right, up, back));
    if (g.pole !== 0) want.multiply(roll.setFromAxisAngle(Z, -g.pole * RAD));
    rollTo(g, share);
  };

  /** Put a globe that nobody can see on its place in the sky of the world handed over, as that sky stands its own body there. */
  const stand = (g: Globe): void => {
    g.at.copy(g.skyAt);
    g.radius = g.skyRadius;
    g.locked = true;
    g.grown = true;
    tell(g);
    settle(g, 1);
  };

  /**
   * Scene z of the axis a ring is rolled round. While the ring is on show it is where
   * core/ring.ts has it (ROLL, written once a frame: the picture itself). With no ring in the
   * picture it is that system's own rule, for where the ring was last drawn and will next be:
   * the pad's z through a ship's trip and while no rover stands over the ring, else what
   * `ringCentre` makes of the rover's. A trip's slide along the ring is not in it: the land
   * slides through the roll, the axis stays over the craft.
   */
  const rollAt = (id: WorldId): number => {
    if (ROLL.active) return ROLL.centre;
    const pad = WORLDS[id].pad.z;
    const rover = ctx.rover;
    if (!rover || ctx.flight?.phase != null) return pad;
    const p = rover.position;
    if (ctx.worlds.at(p.x, p.z).id !== id) return pad;
    ringCentre(p.z, pad, rolled);
    return rolled.centre;
  };

  /**
   * Where the camera sees a world's sphere, into `goal`, and its body's angular radius in
   * degrees: the sphere `FIELD` stages, eased `k` of the way to what the world is at its own
   * hand-over, with the world drawn (x, y, z) off its own place. `tilt` is then how far its
   * rings or its disc are opened to the eye, where they lie level in the scene, or a ring's
   * band, by the elevation it is seen at (NaN: they do not, or it has none). `west`: a ring's
   * hand-over picture stands that many metres west of the place given (in the field,
   * `Shape.west`; under a hand-over the place given has it already: 0).
   */
  const sphere = (g: Globe, k: number, x: number, y: number, z: number, west: number): number => {
    const shape = SHAPES[g.id];
    const center = WORLDS[g.id].center;
    const radius = shape.far + (shape.near - shape.far) * k;
    const eye = ctx.camera.position;
    goal.set(center[0] + x - eye.x, y + shape.farY + (shape.nearY - shape.farY) * k - eye.y, center[1] + z - eye.z);
    if (shape.ring) {
      // A ring at its hand-over is the ring as it is drawn: as far west as it has drawn away, and round the roll's centre, not over its world's middle.
      goal.x -= west * k;
      goal.z += (rollAt(g.id) - center[1] - z) * k;
    }
    const distance = goal.length();
    g.distance = distance;
    tilt = NaN;
    if (!(distance > 1e-3)) {
      goal.set(0, -1, 0);
      return WIDEST;
    }
    if (shape.plane) tilt = Math.asin(Math.min(1, Math.abs(goal.y) / distance)) * DEG;
    // A ring's band stands upright: face-on from level with its axis, less by the elevation it is seen at (the sky's body of a ring stands itself by that: see A RING in the header).
    else if (shape.ring) tilt = 90 - Math.asin(Math.min(1, Math.abs(goal.y) / distance)) * DEG;
    goal.divideScalar(distance);
    return distance > radius ? Math.min(WIDEST, Math.asin(radius / distance) * DEG) : WIDEST;
  };

  /** List the globes against the sky of the world that is handed over from here on. */
  const begin = (world: WorldId, way: 'up' | 'down', blend: number): void => {
    for (let i = 0; i < globes.length; i++) globes[i].listed = false;
    // Its own sphere, from the first frame: a giant's program has the whole climb to link in.
    ensure(world);
    const bodies = WORLDS[world].sky.bodies;
    if (!bodies) return;
    for (let i = 0; i < bodies.length; i++) {
      const fixture = bodies[i];
      // A moon of its own is the sky's alone: it fades with the look.
      if (typeof fixture.body !== 'string' || fixture.body === world) continue;
      const g = ensure(fixture.body);
      g.listed = true;
      g.leaving = false;
      direction(fixture.bearing, fixture.elevation, g.skyAt);
      g.skyRadius = fixture.radius;
      g.skyRoll = (fixture.roll ?? 0) * RAD;
      // Under a world's own look no globe shows: one that hangs elsewhere is put on its spot unseen.
      if (way === 'up' && !g.fresh && blend <= 0) stand(g);
    }
  };

  /** A world is being come down on: the hand-over has every globe (its own sphere, the worlds its sky lists), and the rest are leaving. */
  const landing = (): boolean => begun !== null && begunWay === 'down';

  /** Turn `at` towards `goal` by `turn` radians (less than what lies between them). */
  const turnTowards = (at: THREE.Vector3, turn: number): void => {
    axis.crossVectors(at, goal);
    // Dead opposite: any way round is the shortest.
    if (axis.lengthSq() < 1e-12) axis.crossVectors(at, Math.abs(at.y) > 0.8 ? reference.set(1, 0, 0) : reference.set(0, 1, 0));
    at.applyAxisAngle(axis.normalize(), turn).normalize();
  };

  return {
    over(world, way, blend, ground, k, x, y, z) {
      if (world === null) begun = null;
      else if (world !== begun || way !== begunWay) {
        begun = world;
        begunWay = way;
        begin(world, way, blend);
      }
      handed.live = true;
      handed.world = world;
      handed.way = way;
      handed.blend = blend;
      handed.ground = ground;
      handed.k = k;
      handed.x = x;
      handed.y = y;
      handed.z = z;
    },

    hang(world, bearing, elevation, radius, open) {
      if (!(radius > 0)) {
        const g = find(world);
        if (!g) return;
        g.hung = false;
        g.leaving = true;
        return;
      }
      if (!Number.isFinite(bearing + elevation)) return;
      // A landing has every globe: none is made for it here, and a goal is kept for one that is there (the world come down on goes by it until its ground shows; for any other it waits).
      const g = landing() ? find(world) : ensure(world);
      if (!g) return;
      direction(bearing, elevation, g.hungAt);
      g.hungRadius = Math.min(radius / g.reach, WIDEST);
      g.hungOpen = open === undefined ? NaN : open;
      g.hung = true;
      g.leaving = false;
    },

    where(world, out) {
      const g = find(world);
      if (!g || g.fresh) return false;
      out.bearing = Math.atan2(g.at.x, -g.at.z) * DEG;
      out.elevation = Math.asin(Math.min(1, Math.max(-1, g.at.y))) * DEG;
      out.radius = g.radius * g.reach;
      return true;
    },

    field(keep, over = null, k = 0) {
      const eye = ctx.camera.position;
      let found = 0;
      for (let w = 0; w < WORLD_IDS.length; w++) {
        const id = WORLD_IDS[w];
        if (keep.includes(id)) continue;
        const center = WORLDS[id].center;
        const distance = Math.hypot(center[0] - eye.x, SHAPES[id].farY - eye.y, center[1] - eye.z);
        // Into its place among the nearest, the furthest falling off the end.
        let slot = found;
        while (slot > 0 && nearDistance[slot - 1] > distance) slot--;
        if (slot >= SPACE.field) continue;
        if (found < SPACE.field) found++;
        for (let i = found - 1; i > slot; i--) {
          nearId[i] = nearId[i - 1];
          nearDistance[i] = nearDistance[i - 1];
        }
        nearId[slot] = id;
        nearDistance[slot] = distance;
      }
      for (let i = 0; i < globes.length; i++) globes[i].kept = false;
      const ease = Number.isFinite(k) ? Math.min(1, Math.max(0, k)) : 0;
      // A landing has every globe: the field names none anew then (one it had sent away would be made and given back every frame).
      const down = landing();
      for (let i = 0; i < keep.length + found; i++) {
        const id = i < keep.length ? keep[i] : nearId[i - keep.length];
        if (id === null) continue;
        const g = down ? find(id) : ensure(id);
        if (!g) continue;
        g.kept = true;
        g.fielded = true;
        g.fieldK = id === over ? ease : 0;
        g.leaving = false;
      }
      // One that has fallen out of the field shrinks away where it hangs.
      for (let i = 0; i < globes.length; i++) {
        const g = globes[i];
        if (!g.fielded || g.kept) continue;
        g.fielded = false;
        if (!g.hung) g.leaving = true;
      }
    },

    drop(world) {
      for (let i = globes.length - 1; i >= 0; i--) if (world === undefined || globes[i].id === world) remove(i);
      if (world === undefined) {
        // All of them: the next hand-over lists its sky afresh, and nothing of the last one is remembered.
        begun = null;
        handed.live = false;
        handed.world = null;
        handed.blend = 0;
        handed.ground = false;
      }
      if (globes.length > 0 || !ringing) return;
      ringing = false;
      ctx.sky.train.ring(null);
    },

    update(dt) {
      const calm = ctx.reducedMotion;
      const h = handed;
      const handing = h.live && h.world !== null;
      const swing = 1 - Math.exp(-SWING_RATE * dt);
      const size = 1 - Math.exp(-SIZE_RATE * dt);

      for (let i = globes.length - 1; i >= 0; i--) {
        const g = globes[i];
        was.copy(g.at);

        /* Who has it, and where they want it. */
        let rule = LOOSE;
        let radius = g.radius;
        let open = g.ownOpen;
        /** Put on its place outright: no swing. (Its size eases on if it was still growing.) */
        let exact = false;
        g.masked = false;
        if (handing && g.id === h.world && (h.ground || !g.hung || (h.way === 'down' && SHAPES[g.id].ring))) {
          // Its own sphere. (Made with the hand-over it is on it from the first frame and kept on
          // it. One a ship's trip stages is the trip's for as long as no ground shows, going up
          // and coming down: it is taken over from the staging when the ground comes, eases onto
          // its sphere, and what is left of that is behind the ground. Not a ring that is come
          // down on: nothing of it is behind its ground, and where a trip stages it is not where
          // it is handed over, so the hand-over has it from the landing's first frame and it is
          // on its place long before the ground comes: see A RING in the header.)
          rule = UNDER;
          radius = sphere(g, Math.max(h.k, g.fielded ? g.fieldK : 0), h.x, h.y, h.z, 0);
          // A ring whose ground shows is not drawn: the ring itself is on show, and from inside the sphere that holds the floor circle no size of the sky's body is its picture (outside it the body has nothing to add). It keeps its place and its size, for `where` and for the frame the ground goes, when it comes in under the glow, stood by the ring's own axis (`tellAxis`).
          g.masked = SHAPES[g.id].ring && h.ground;
          if (tilt === tilt) open = tilt;
        } else if (handing && g.listed && (h.way === 'down' || h.blend < 1)) {
          rule = SKY;
          goal.copy(g.skyAt);
          radius = g.skyRadius;
          g.distance = Infinity;
          if (h.blend < 1) {
            // The looks are blending: it is kept on its spot, where the sky's own body comes or
            // goes. (Under a world's own look nothing of it shows yet, and it is simply put
            // there; a new one on the way up is made there, below.)
            const off = !g.fresh && angleBetween(g.at, goal) > MISSED;
            if (h.way === 'down' && g.fresh) {
              // Never placed, and the sky's own body is coming in already: given back.
              remove(i);
              continue;
            }
            if (h.way === 'down' && off) {
              // Late to its spot: the sky's own body comes in without it, and it shrinks away where it hangs.
              g.listed = false;
              g.leaving = true;
              rule = LEAVE;
            } else {
              // On the way up one that is off its spot under a blend had left it (a rover that
              // climbed past the blend and fell back): it is not put there, it swings back.
              exact = !g.fresh && (!off || h.blend <= 0);
            }
          }
        } else if (g.leaving || (handing && h.way === 'down' && g.id !== h.world)) {
          // (A landing sends away whatever its sky does not list, but never the world come down on: staged, that one is the trip's until its ground shows.)
          rule = LEAVE;
        } else if (g.hung) {
          rule = STAGED;
          goal.copy(g.hungAt);
          radius = g.hungRadius;
          if (!Number.isNaN(g.hungOpen)) open = g.hungOpen;
          g.distance = Infinity;
        } else if (g.fielded) {
          rule = TRUE;
          radius = sphere(g, g.fieldK, 0, 0, 0, SHAPES[g.id].west);
          if (tilt === tilt) open = tilt;
        }
        /** It follows a place that is given, not staged: once on it, it is kept on it. */
        const follows = rule === UNDER || rule === SKY || rule === TRUE;
        /** It is a real sphere whose rings or disc lie level in the scene: its face is squared to the scene. */
        const square = (rule === UNDER || rule === TRUE) && SHAPES[g.id].plane;

        /* A new one comes in where it is first wanted. */
        if (g.fresh) {
          // Never placed, and nobody has a place for it (a sky listed it after the look had gone to space): given back.
          if (rule === LEAVE || rule === LOOSE) {
            remove(i);
            continue;
          }
          // Whole at once where it must fit what is already drawn (the ground's rim, the sky's own body); grown in where it would be seen to appear.
          const whole = rule === UNDER ? h.ground || h.blend <= 0 : rule === SKY && h.way === 'up';
          g.fresh = false;
          g.at.copy(goal);
          g.radius = whole ? radius : GONE;
          g.locked = follows;
          g.grown = whole;
          g.rule = rule;
          g.stand = rule === SKY ? 'sky' : rule === STAGED ? 'staged' : 'true';
          g.step = 0;
          tell(g);
          if (rule === SKY && g.skyRoll !== 0 && !meshed(g.family)) {
            g.body.object.rotateZ(g.skyRoll);
            g.body.set(g.at, Math.max(g.radius, GONE));
          }
          if (square) level(g, 1);
          // Opened as it is wanted from the first: it does not come in and then tip. (A ring a trip stages is opened by where it hangs, as below.)
          if (!Number.isNaN(g.open)) {
            g.open = rule === STAGED && SHAPES[g.id].ring ? ringOpen(g.at) : open;
            tellOpen(g);
          }
          // A ring under its own hand-over stands by the ring's axis from the first: a new body has nothing to turn from.
          if (SHAPES[g.id].ring && rule === UNDER) {
            g.axis = RING_AXIS;
            g.body.axis = RING_AXIS;
          }
          continue;
        }

        if (rule !== g.rule) {
          // Between its own sphere under a hand-over and the same sphere in the field nothing changes; anywhere else it finds its place and its size again.
          const same = (rule === UNDER || rule === TRUE) && (g.rule === UNDER || g.rule === TRUE);
          if (!same) {
            g.locked = false;
            g.grown = false;
          }
          g.rule = rule;
        }
        if (rule !== LOOSE) g.loose = 0;

        /** Of what was left of a swing, the share made in this frame. */
        let share = 0;
        if (rule === LOOSE) {
          g.locked = false;
          // It keeps its place while a ground still shows; in open space its time runs.
          if (!(handing && h.ground)) {
            g.loose += dt;
            if (g.loose > GRACE) g.leaving = true;
          }
        } else if (rule === LEAVE) {
          g.locked = false;
          g.radius -= g.radius * (1 - Math.exp(-LEAVE_RATE * dt));
          if (g.radius < GONE) {
            remove(i);
            continue;
          }
        } else {
          const left = angleBetween(g.at, goal);
          /** Its place is more than one frame's swing away: a real swing, and its size goes with it. */
          const sweeping = left > SWING;
          /** Reduced motion: it is going out where it hangs. */
          let going = false;
          if (exact) {
            g.at.copy(goal);
            g.locked = true;
          } else if (left <= ON || (follows && g.locked)) {
            // On its place, and kept on it. (A place that it was on and that is suddenly far off
            // has not swung away: the view cut, and a sphere is where it is.)
            g.at.copy(goal);
            g.locked = follows;
          } else if (calm && sweeping) {
            // A change of place without a sweep: out where it is, then in where it goes.
            going = true;
            g.radius -= g.radius * (1 - Math.exp(-CALM_RATE * dt));
            if (g.radius < CALM_GONE) {
              g.at.copy(goal);
              g.radius = GONE;
              g.grown = false;
              g.locked = follows;
              share = 1;
            }
          } else if (calm) {
            // Less than one swing off: followed.
            g.at.copy(goal);
            g.locked = follows;
          } else {
            const turn = Math.min(SWING, left * swing + CREEP * dt);
            if (left <= turn) {
              g.at.copy(goal);
              g.locked = follows;
              share = 1;
            } else {
              turnTowards(g.at, turn);
              g.locked = false;
              share = turn / left;
            }
          }
          if (!going) {
            // The size it follows, exactly, once it is on it; else towards the size wanted, with the swing where one is under way.
            if (follows && g.locked && g.grown) g.radius = radius;
            else {
              g.radius += (radius - g.radius) * (sweeping ? Math.max(size, share) : size);
              if (Math.abs(radius - g.radius) < 0.01 * radius + 0.01) {
                g.radius = radius;
                g.grown = follows;
              }
            }
          }
          g.stand = rule === SKY ? 'sky' : rule === STAGED ? 'staged' : 'true';
        }

        g.step = angleBetween(was, g.at) * DEG;
        tell(g);
        // On its way to a place in a sky, or just put there: the face that sky's own body shows.
        if (rule === SKY && share > 0) settle(g, share);
        // A level plane: square to the scene while it is on its sphere, and getting there with the swing.
        else if (square) level(g, g.locked ? 1 : share);

        if (!Number.isNaN(g.open)) {
          // Kept exactly where its place is kept: where it cross-fades with the sky's own body its
          // rings lie as that body's do, and a plane that lies level in the scene is opened by
          // where the eye stands. Eased anywhere else (a trip's staging, a swing under way): but a
          // ring is never eased, nor opened by its own data or a trip's. Off a place that is kept
          // it is opened by where it hangs, exactly, which on its own sphere is what `sphere`
          // gives: an opening that lagged would turn its body over in one frame as it crossed the
          // horizon (`ringOpen`). Leaving, it keeps the opening of where it hangs.
          const kept = rule === SKY ? exact : (rule === UNDER || rule === TRUE) && g.locked;
          g.open = kept ? open : SHAPES[g.id].ring ? ringOpen(g.at) : g.open + (open - g.open) * (1 - Math.exp(-OPEN_RATE * dt));
          tellOpen(g);
        }
        // Which way a ring's axis runs: the ring's own under its hand-over, back to the eye (and then none told) anywhere else.
        if (SHAPES[g.id].ring) tellAxis(g, rule, dt);
      }
      handed.live = false;

      /* Far to near: a sphere that is seen by how far it is, behind it whatever hangs at no distance, the largest in front. */
      for (let i = 1; i < globes.length; i++) {
        const g = globes[i];
        const far = Number.isFinite(g.distance) ? g.distance : 1e9 - g.radius;
        let slot = i;
        while (slot > 0) {
          const other = globes[slot - 1];
          if ((Number.isFinite(other.distance) ? other.distance : 1e9 - other.radius) >= far) break;
          globes[slot] = other;
          slot--;
        }
        globes[slot] = g;
      }
      let ring: Globe | null = null;
      for (let i = 0; i < globes.length; i++) {
        const g = globes[i];
        const order = SKY_ORDER.world + i;
        if (order !== g.toldOrder) {
          g.body.object.renderOrder = order;
          g.toldOrder = order;
        }
        if (g.toldShown && TRAINED.includes(g.id) && (!ring || g.radius > ring.radius)) ring = g;
      }

      /* The train rings the Earth or Mars once the look is wholly space (under a sky a globe does not show). */
      if (ring && h.blend >= 1) {
        ringing = true;
        ctx.sky.train.ring(ring.at, ring.radius);
      } else if (ringing) {
        ringing = false;
        ctx.sky.train.ring(null);
      }
    },

    describe() {
      return globes.map((g) => ({
        id: g.id,
        bearing: Math.atan2(g.at.x, -g.at.z) * DEG,
        elevation: Math.asin(Math.min(1, Math.max(-1, g.at.y))) * DEG,
        radius: g.radius * g.reach,
        shown: g.toldShown && handed.blend > 0,
        at: g.stand,
        step: g.step,
        open: Number.isNaN(g.open) ? null : g.open,
        axis: Number.isNaN(g.axis) ? null : g.axis,
      }));
    },
  };
}

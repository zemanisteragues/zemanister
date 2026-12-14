/**
 * The plan of the wormhole: the numbers of its pull, of the passage it plays and of what
 * stands by a mouth, and the arithmetic every piece of it agrees on. WHERE a mouth hangs, how
 * hard it pulls and where its throat is staged is not here: that is the table both worlds'
 * data read (src/contract/wormhole.ts). This file is what the shared module makes of one row
 * of that table.
 *
 * THE PASSAGE IS PLAYED, NOT WATCHED. From the lip to the far deck the rover is the visitor's
 * own: every control live, the view theirs to turn, the HUD up, no bars and nothing to skip.
 * It cannot get anywhere in the throat (the hold is stronger than its thrusters); to the eye
 * it travels because everything else goes past. The way to hurry is to hold sink or thrust
 * ahead: the passage's clock then runs up to `PASS.pace` times as fast.
 *
 * THE BEATS, in seconds of the passage's own clock, from the moment the rover hangs in the
 * throat (`PASS`):
 *   entry     0 … 2.0   the world left behind shrinks astern from 75 to 5 degrees, the flow of
 *                       starlight comes up, ahead a point
 *   cruise    2.0 … 7.0, and for as long after as the far world takes to build: the far end
 *                       grows from 0.6 to 6 degrees, no further than the load has got
 *   exit      2.2 s     begun when the far world is built, the cruise has had its five seconds
 *                       and the ground round the far `out` point is warm: the far end opens
 *                       round the rover, the far body grows to the size it has from there, and
 *                       from 1.0 s a deck in the far lip's paint rises from 6 m under the
 *                       wheels to them; a white flash over the last 0.14 s; the hand-over
 *   turn      2.0 s     instead of the exit, if the far world could not be built or 45 s have
 *                       passed: the far end closes, a flash, and the rover stands at this
 *                       end's own `out`
 * So 9.2 s with the far side built, and about 4.4 s hurried (the pace eases up to 2.2
 * at 3 /s). Reckoned, not driven.
 *
 * REDUCED MOTION (`STILLS`): three stills of 1.7 s, each faded up out of the dark and back
 * into it over 0.5 s: the tube with its stars standing still; the far end at 8 degrees (held
 * until the far ground is warm); the arrival as the exit beat ends. Nothing flows, bends,
 * shakes, floods or flashes, the curtains cut, and the clock does not hurry: 5.1 s at least.
 *
 * RULES. Pure numbers and pure functions: nothing here is called every frame but `pullAt` and
 * the small helpers, which allocate nothing. `layoutOf` returns new objects: it is for
 * building. Every number is the build plan's or reckoned from it: none has been driven.
 *
 * DEBUG: none of its own (`__zemanister.systems['saturn:wormhole'].debug` and
 * `['blackhole:wormhole'].debug` are the two ends').
 */
import { worldById } from '../../config';
import { WORMHOLE, wormholeOut, type WormholeEnd, type WormholeEndId } from '../../contract/wormhole';
import type { WeightlessSpec, WorldDef } from '../../types';
import { TUNING } from '../../vehicle/tuning';

export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;
/** Height of the rover's centre over its wheel bottoms. */
export const RIDE = TUNING.rideHeight;

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
/** Smoothstep on 0 … 1. */
export const smooth = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Which of [high, medium, low] a detail level picks. */
export const tierOf = (detail: number): 0 | 1 | 2 => (detail >= 0.9 ? 0 : detail >= 0.6 ? 1 : 2);

/* ------------------------------------------------------------------ the pull */

/**
 * The pull's three terms (their strengths are the end's own: `WormholeEnd.pull`). Each is
 * whole inside `from` metres of the mouth's middle, measured on the level, and nothing `over`
 * metres further out; so nothing at all pulls beyond `reach`. The push itself: felt whole on
 * the wheels, a lever that turns the nose in, it steers a coasting rover and the whip hangs to
 * the mouth (`RoverPush`).
 *
 * `tyres`: PAST THE AMBER LINE THERE IS NO STOPPING, WHICHEVER WAY THE ROVER FACES. The line
 * is where the pull passes what a parking brake holds, and a rover parked nose to the glass
 * rolls in from there. One parked ACROSS the pull stands on its tyres' sideways grip instead
 * (`WorldFeel.slip` x gravity: 7.2 m/s² on Saturn, 15 at the black hole), which the pull does
 * not pass until well onto the lip (5.1 at Saturn's line and 7.2 only at r 224.5; at the black
 * hole 10.2 at the line less the hole's own 2.5, and 17.5 only at r 191.3): driven on Saturn,
 * a rover across the bearing at r 224 read 7.08 m/s² and crept 0.34 m in four seconds. So for
 * as long as the mouth pulls, a rover nearer its middle than the amber line is has its tyres
 * left this share of their grip (`RoverApi.setGrip`; the least the rover allows is 0.2): they
 * hold 1.8 and 3.75 m/s² sideways, and it slides in as the grains do. Reckoned, not driven,
 * for a rover across the bearing: from the line itself taken in 1.9 s on Saturn and 1.5 s at
 * the black hole, from r 224 on Saturn in 1.4 s (nose to the glass it was 1.6 s, driven, and
 * is no slower for it: the brakes bite on the same tyres). It also takes the bite off the
 * engine and the steering there, which is the card's own word: no stopping.
 */
export const PULL = {
  far: { from: 25, over: 21 },
  grip: { from: 15, over: 8 },
  core: { from: 11, over: 5 },
  reach: 46,
  grounded: 1,
  lever: 0.2,
  steer: 1,
  whip: 0.16,
  tyres: 0.25,
} as const;

/** The pull of `end` towards its mouth's middle, m/s², `d` metres from it on the level. */
export function pullAt(end: WormholeEnd, d: number): number {
  if (d >= PULL.reach) return 0;
  const p = end.pull;
  return (
    p.far * (1 - smooth((d - PULL.far.from) / PULL.far.over)) +
    p.grip * (1 - smooth((d - PULL.grip.from) / PULL.grip.over)) +
    p.core * (1 - smooth((d - PULL.core.from) / PULL.core.over))
  );
}

/* ----------------------------------------------------------------- the mouth */

export const MOUTH = {
  /** The ball's segments round and from pole to pole, by detail: high, medium, low. */
  segments: [
    [48, 24],
    [40, 20],
    [32, 16],
  ],
  /** Layers of hashed stars inside the glass and in the throat, by detail. */
  stars: [3, 2, 1],
  /** From the middle of the ball's disc (0) to its limb (1): inside this the far sky, at it the seam, outside it this world's own sky squeezed round the glass. */
  seam: 0.88,
  /** Inside the seam the line of sight is turned away from itself by this many degrees times rho: 132 degrees of far sky lie between the middle of the disc and the seam. */
  turn: 150,
  /** How large the far body hangs in that sky, degrees: a hole's shadow, a giant's globe. */
  body: { hole: 6, gas: 9 },
  /** The rover is "by the mouth" within this of its middle, metres on the level: the far side's code is asked for, the grains stream and the small things at the lip are drawn. Past `again` a mouth that could not reach its far side forgets it, and asks at the next approach. */
  near: 70,
  again: 80,
  /** How fast the glass opens and shuts, and the grains come and go: per second. */
  ease: 2,
  /** A shut mouth turns solid only once the rover's middle is more than this outside the glass, metres on the level: well over what its hull reaches from its middle, so the ball never closes on it. */
  clear: 3,
} as const;

/* --------------------------------------------------------------- the passage */

/** Where a passage is. 'mouth': taken, still inside the glass. 'flood': the glass and the curtain go to light. 'throat': hanging in the throat. 'dark': it could not be shown, and a quick trip does the rest. */
export type Phase = 'idle' | 'mouth' | 'flood' | 'throat' | 'dark';
/** What plays in the throat. */
export type Beat = 'entry' | 'cruise' | 'exit' | 'turn';

export const PASS = {
  /** In the glass: the light floods this long after the rover was taken, or once it is this far inside the glass, whichever is first. */
  mouth: { seconds: 0.6, inside: 4 },
  /**
   * The way in: the seam's light fills the ball over `fill` seconds while the curtain goes
   * white over `down` (and `slack` more, to be sure of it); behind it the rover is put into the
   * throat, and `frames` frames later, the view having cut to it, the white lifts over `up`
   * onto the throat's own glare, which falls over `glare`. Seconds of the wall clock, as the
   * interface fades.
   */
  flood: { fill: 0.3, down: 0.16, slack: 0.05, frames: 2, up: 0.35, glare: 0.6 },
  /** The beats (see the header), seconds of the passage's clock. */
  entry: 2,
  cruise: 5,
  exit: 2.2,
  turn: 2,
  /** In the exit: from when the far deck rises, how far under the wheels it starts, and how far over the far deck the rover is set down (it is seen to settle onto its wheels). */
  deckFrom: 1,
  deckDrop: 6,
  set: 0.3,
  /** The last curtain: how white (just short of what the interface takes for a curtain fully drawn, so "Approaching" never shows), over how long before the hand-over, and how long it takes to lift once the rover stands where it arrives. */
  opacity: 0.96,
  flash: 0.14,
  lift: 0.45,
  /** A curtain of this module that is up when the game is paused is let go over this long: a white picture behind the pause menu helps nobody. */
  lull: 0.2,
  /** Seconds a passage waits for its far world before it turns back (`debug.patience` sets it for a test). */
  patience: 45,
  /** The stream keeps a warmed point for 3 s: older than this at the hand-over, seconds of the wall clock, it is warmed again behind the white. */
  stale: 2.5,
  /** How many times as fast the clock runs at full hurry, and how quickly it comes to the pace asked for, 1/s. */
  pace: 2.2,
  paceEase: 3,
  /** The starlight streams astern at this, m/s; the flow comes up over this long. */
  flow: 90,
  flowUp: 1.2,
  /** The tube: its radius is the end's own `throat.reach`; its middle is bent aside by `bend` x s² metres, s metres along it, and the bend turns at `bendTurn` rad/s. */
  bend: 0.0006,
  bendTurn: 0.35,
  /** Degrees: the world left behind, from and to (its rings or its disc included); the far end, from and to; and how wide the far end has opened when the exit ends (past 180: all round). */
  astern: [75, 5],
  ahead: [0.6, 6],
  around: 205,
  /** How fast the far end follows the size asked of it, 1/s: a load that leaps is not seen to. */
  aheadEase: 4,
  /** The far body in the far end's window, as a share of the window's radius: a hole's shadow, a giant's globe. */
  body: { hole: 0.12, gas: 0.36 },
  /** Where the chase view rests in the throat: a little over the rover, looking down the tube. */
  rest: 9 * DEG,
  /** The most shake asked for, at full hurry (the rig's trauma drains in `shakeDrain` seconds). */
  shake: 0.2,
  shakeDrain: 0.75,
  /** A game frame is held to this many seconds (src/core/game.ts); one that hit it is measured by the wall clock here, up to `longest`, so that a long frame is a dropped frame and not a slower passage. */
  frame: 0.1,
  longest: 1,
  /** Dark (the program did not link): how long a quick trip is given to take the rover before it is stood at this end's `out` after all. */
  dark: 1,
} as const;

/** Reduced motion: three stills, each this long and faded over `fade`; the far end's size in the second, degrees. */
export const STILLS = { each: 1.7, fade: 0.5, ahead: 8 } as const;

/** How the rover floats in the throat: less than its own, for against `HOLD` these are how far it gets. */
export const FLOAT: WeightlessSpec = { speed: 6, reverse: 4, climb: 3, turn: 1.4, response: 1.6 };
/**
 * The throat's hold on the rover, m/s² for every metre it is off the hang point, growing with
 * the cube of the distance from `firm` metres, at most `most`. The thrusters ask for a speed
 * and come to it at `FLOAT.response`, so a thrust of 6 m/s is beaten where the hold is 9.6:
 * 3.7 m out. Reckoned, not driven.
 */
export const HOLD = { pull: 1.2, firm: 3.5, most: 30 } as const;

/* -------------------------------------------------------------- at the mouth */

/** The grains: slivers by detail (high, medium, low), the window they are kept in, and how they go. */
export const GRAINS = {
  counts: [90, 60, 36],
  /** Radius of the window round the mouth's middle, metres on the level, and the width of its rim, over which a sliver comes up from nothing. */
  window: 26,
  rim: 4,
  /** Straight for the glass at `slow + perPull x pull` m/s. */
  slow: 2,
  perPull: 0.5,
  /** Height over the deck: from, and the spread above that. Half the width of a sliver: from, and the spread. */
  low: 0.05,
  spread: 0.4,
  size: 0.035,
  sizeSpread: 0.04,
  /** Inside this of the middle a sliver leaves the deck for the ball's own height; over the last `thin` metres before the glass it thins to nothing. */
  rise: 15,
  thin: 1.2,
  /** Seconds a new sliver takes to show, and places tried for one in a frame. */
  born: 0.5,
  tries: 3,
  /** With reduced motion: this share of them, at this share of the speed. */
  calmShare: 0.25,
  calmPace: 0.2,
} as const;

/** What stands by a mouth (kit only), in metres along the bearing (r) and across it. */
export const DRESS = {
  /** The amber of the line and its lights. */
  amber: '#ffb23e',
  /** The lip as it is drawn: this far over the deck, with a kerb this wide in the colour the map draws it in. */
  lift: 0.02,
  kerb: 0.35,
  /** The amber bar across the deck on the amber line: half its length, and its width. */
  bar: { half: 4.6, width: 0.3 },
  /** Four edge lights, 0.9 m long: two where the lip leaves the deck's edge (`foot` metres short of the lip's middle, `inset` inside its rim), two on the ends of the amber bar. */
  light: { length: 0.9, foot: 1, inset: 0.4, amberAt: 4.15 },
  /** The signpost: on the amber line, this far to the side away from the port. */
  post: 5.5,
  /** The pad: this far to the port's side and this far inside the amber line, so that a rover parked on it holds; its ring's radius and its prompt's reach. */
  pad: { aside: 4, inside: 3, radius: 1.6, reach: 2.6 },
  /** Bare ground: a disc of this radius round the point `inside` metres short of the lip's middle. */
  keep: { inside: 3, radius: 13 },
  /** `debug.play` puts the rover this far short of the glass, nose in. */
  play: 3,
} as const;

/**
 * What differs between the two ends and is no number of the table: the grains' two tints (ice
 * white and pale gold on Saturn; at the black hole the warm and the pale tint of the dust the
 * hole draws in, src/worlds/blackhole/pack/drift.ts: copied, not imported, for those files are
 * that pack's to change), and the one line said on the first arrival at the port after this
 * was built (null: none).
 */
export const LOOK: Readonly<Record<WormholeEndId, { grains: readonly [string, string]; found: string | null }>> = {
  saturn: { grains: ['#ffffff', '#ffe2b0'], found: 'New here: a wormhole, south-east along the outer band.' },
  blackhole: { grains: ['#ffe2b0', '#8fe9ff'], found: null },
};
/** That line is said this long after the port is entered, and remembered under this key (`{"told":true}`). */
export const FOUND = { after: 4, key: 'zemanister.wormhole.v1' } as const;

/* ---------------------------------------------------------------- the layout */

export interface Spot {
  x: number;
  z: number;
  heading: number;
}

/** Where everything of one end stands, in scene coordinates. */
export interface Layout {
  end: WormholeEnd;
  /** The end whose mouth a rover that goes in here comes out of; null if the table names none. */
  farEnd: WormholeEnd | null;
  world: WorldDef;
  there: WorldDef;
  /** Unit vectors on the ground plane: along the bearing, outward; and across it, clockwise. */
  along: [number, number];
  across: [number, number];
  /** The point `r` metres from the centre on the bearing and `aside` metres across it. */
  at(r: number, aside?: number): [number, number];
  mouth: { x: number; y: number; z: number; radius: number };
  /** Where a rover comes out of this mouth; where one that goes in comes out. */
  out: Spot;
  far: Spot;
  /** The throat's hang point. */
  hang: Spot & { y: number };
  /** The lip's middle. */
  lip: [number, number];
  /** Which side of the bearing the port lies on: 1 the `across` side, -1 the other. */
  portSide: 1 | -1;
  pad: [number, number];
  post: [number, number];
  /** Where `debug.play` puts the rover: on the lip, short of the glass, nose in. */
  play: Spot;
  /** Heading of travel along the bearing, outward. */
  inward: number;
}

/** The end a rover that goes into `end` comes out of. */
function farOf(end: WormholeEnd): WormholeEnd | null {
  for (const other of Object.values(WORMHOLE.ends)) if (other.world === end.to) return other;
  return null;
}

export function layoutOf(id: WormholeEndId): Layout {
  const end = WORMHOLE.ends[id];
  const world = worldById(end.world);
  const there = worldById(end.to);
  const farEnd = farOf(end);
  const a = end.bearing * DEG;
  const along: [number, number] = [Math.sin(a), -Math.cos(a)];
  const across: [number, number] = [Math.cos(a), Math.sin(a)];
  const at = (r: number, aside = 0): [number, number] => [world.center[0] + along[0] * r + across[0] * aside, world.center[1] + along[1] * r + across[1] * aside];
  const [mx, mz] = at(end.mouth.r);
  const port = world.zones.find((zone) => zone.id === world.port) ?? world.zones[0];
  const [ax, az] = at(end.amber);
  const portSide: 1 | -1 = port && (port.center[0] - ax) * across[0] + (port.center[1] - az) * across[1] < 0 ? -1 : 1;
  /** Where the glass stands at the height of a rover's middle on the deck, metres short of the mouth's middle. */
  const glass = Math.sqrt(Math.max(0, end.mouth.radius ** 2 - (end.mouth.y - RIDE) ** 2));
  const [px, pz] = at(end.mouth.r - glass - DRESS.play);
  const out = wormholeOut(world.center, end);
  return {
    end,
    farEnd,
    world,
    there,
    along,
    across,
    at,
    mouth: { x: mx, y: end.mouth.y, z: mz, radius: end.mouth.radius },
    out,
    far: farEnd ? wormholeOut(there.center, farEnd) : out,
    hang: { x: world.center[0] + end.throat.dx, y: end.throat.y, z: world.center[1] + end.throat.dz, heading: end.throat.heading },
    lip: at(end.lip.r),
    portSide,
    pad: at(end.amber - DRESS.pad.inside, portSide * DRESS.pad.aside),
    post: at(end.amber, -portSide * DRESS.post),
    play: { x: px, z: pz, heading: -a },
    inward: -a,
  };
}

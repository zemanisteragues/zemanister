/**
 * Open space between the worlds, as numbers and as the one interface of what stages it: the
 * height at which a world's ground gives way to its globe, where the two ships dock, the band
 * a rover that flies itself is kept in, how large each world hangs, which worlds pass on a
 * way, and where a world that is sunk under a ship stands in the picture.
 *
 * WHY. A ship never moves while it climbs or lands (the physics cannot show a rover a moving
 * floor): the WORLD leaves in the picture. So the trips (world/flight), the rover's own flight
 * (world/flight/solo), what stages the sky and sinks the world (world/space), the bend's
 * centre (core/edge.ts), the far-cull, a ship's camera subject, the shaders that know a place
 * of their world and the checks on the worlds' data (worlds/check.ts) must agree on the same
 * heights, sizes and offset: one table and one vector, read by all of them.
 *
 * RULES. A leaf module: type imports only. `SUNK` is written by world/space alone (`sink`, and
 * `above` over a ring) and is zero outside a ship's climb or landing and a rover's own flight
 * over a ring; everyone else reads it. During a trip only `sink` and
 * `above` choose the world on show. `passers` returns a new array: it is for laying out a
 * trip, not for a frame. Every staged globe's top is under the band a rover flies in. No
 * maker, vehicle or network is named here. The numbers are reckoned, not driven.
 *
 * DEBUG: none of its own. `SpaceDebug` is what world/space shows, under the flight's
 * (`window.__zemanister.systems.flight.debug.space`).
 */
import type { Vec3Like } from '../types';
import type { WorldId } from './ids';

export const SPACE = {
  /** Height over a world's ground at which the ground leaves the picture: `share` × its radius, between `min` and `max`. */
  swap: { share: 1.27, min: 200, max: 330 },
  /** The look goes from the world's own to space between these shares of that height. */
  blend: [0.2, 0.8],
  /** A ship's world is slid until its middle is under the ship between `from` metres up and `to` of the swap height. */
  centre: { from: 50, to: 0.8 },
  /**
   * A rover that flies itself, below the swap height: it is kept within `wide` of the world's
   * radius of the axis up to `from` of that height, narrowing to `narrow` at `to`; `soft`:
   * metres outside that at which its own thrust is gone.
   */
  funnel: { wide: 0.9, narrow: 0.25, from: 0.3, to: 0.9, soft: 6 },
  /** Open space for a rover that flies itself: no lower than `floor`, no higher than `ceiling`, inside `box` (x from, x to, z from, z to). */
  floor: 340, ceiling: 560, box: [-1320, 3320, -1320, 1320],
  /** Where the two ships dock: the lander's base, scene y over the home pad. */
  orbit: 400,
  /** Docked, a rover outside: free within `free` metres of the gangway's middle, set back on it at `far`. */
  tether: { free: 40, far: 80 },
  /** Worlds that pass on the way: within `miss` m of the line between the two centres, between `from` and `to` of the way, the nearest `most`. */
  pass: { miss: 620, from: 0.08, to: 0.92, most: 3 },
  /** Globes hung round a flying rover beside the two that always are. */
  field: 4,
  /** A globe never moves further than this in one frame, degrees. */
  swing: 3,
  /** What the stream plants is drawn whole up to the first height and not at all from the second, metres. */
  thin: [60, 110],
  /** The white glow as ground and globe change places (0: none; with reduced motion a dip to `dip` dark). */
  veil: 0.3, dip: 0.25,
  /** The launch plate of a rover that flies itself: metres south of a pad's centre, and its radius. */
  plate: { z: 16.6, radius: 1.6 },
} as const;

/**
 * How large each world is staged in open space and how high its top stands, metres: by kind
 * (giants, rocky worlds, dwarfs, the Wheel among the dwarfs), not by how much ground a rover can
 * drive on. Every top is under SPACE.floor less 40. The ships' fly-pasts take their sizes from
 * the same radii.
 */
export const FIELD: Readonly<Record<WorldId, { radius: number; top: number }>> = {
  jupiter: { radius: 300, top: 300 }, saturn: { radius: 260, top: 290 }, uranus: { radius: 200, top: 270 }, neptune: { radius: 195, top: 280 },
  earth: { radius: 165, top: 295 }, venus: { radius: 155, top: 260 }, blackhole: { radius: 150, top: 280 }, mars: { radius: 130, top: 290 },
  mercury: { radius: 105, top: 250 }, moon: { radius: 100, top: 285 }, pluto: { radius: 70, top: 240 }, wheel: { radius: 60, top: 240 }, ceres: { radius: 55, top: 230 },
};

/**
 * Where the world on show is DRAWN off its own place, metres (x, y, z): a ship's climb or
 * landing sinks and slides it, and a ring is drawn away westward under a rover that flies
 * itself (`ringAway` of contract/ring.ts). Zero at every other time. WRITTEN by world/space
 * (`sink`, `above`) alone. READ by core/edge.ts (the bend's centre), by core/farcull.ts (the eye's height over
 * the sunk ground), by a ship's `CameraSubject.offset` and the pad guide's rings
 * (world/flight/helm.ts), by the launch plate (world/flight/solo/plate.ts: it lies at the
 * scene root and goes down with its world), by world/sky.ts (the stars' bend round the black
 * hole, where no globe of it hangs), and as the uniform `zemanisterSunk` by every shader that
 * compares the camera's or a fragment's world position with a place of its world: it
 * subtracts this first.
 */
export const SUNK = new Float32Array(3);
export const SUNK_UNIFORM: { value: Float32Array } = { value: SUNK };

export function swapHeight(radius: number): number {
  return Math.min(SPACE.swap.max, Math.max(SPACE.swap.min, SPACE.swap.share * radius));
}
/** Radius of the globe that hangs under a world's disc, tangent at its centre, whose limb meets the disc's rim seen from the swap height over the centre. */
export function globeRadius(radius: number): number {
  const h = swapHeight(radius);
  return (radius * h) / (Math.hypot(radius, h) - radius);
}
export interface Passer {
  id: WorldId;
  /** 0 … 1 of the way. */
  along: number;
  /** Metres off the line. */
  miss: number;
  /** +1 right of the way, -1 left. */
  side: 1 | -1;
}
/**
 * In the order they are passed. `all`: every other world (the long way round), not the nearest
 * `most`. Pure: `centers` is CENTERS of src/worlds/layout.ts.
 *
 * A world is placed by the foot of its centre on the line through the two centres. Two that
 * stand abreast are given nearest the line first. One dead on the line counts as right of it.
 * With `all`, a world that stands behind the start or beyond the end keeps its place in the
 * order and reads `along` 0 or 1.
 */
export function passers(from: WorldId, to: WorldId, centers: Readonly<Record<WorldId, readonly [number, number]>>, all?: boolean): Passer[] {
  const [fromX, fromZ] = centers[from];
  const wayX = centers[to][0] - fromX;
  const wayZ = centers[to][1] - fromZ;
  const length = Math.hypot(wayX, wayZ);
  if (!(length > 0)) return [];
  const found: { passer: Passer; place: number }[] = [];
  for (const id of Object.keys(centers) as WorldId[]) {
    if (id === from || id === to) continue;
    const x = centers[id][0] - fromX;
    const z = centers[id][1] - fromZ;
    const place = (x * wayX + z * wayZ) / (length * length);
    // Right of the way, seen from above (north is -Z, east +X): the way turned a quarter clockwise is (-wayZ, wayX).
    const off = (z * wayX - x * wayZ) / length;
    const miss = Math.abs(off);
    if (!all && (miss > SPACE.pass.miss || place < SPACE.pass.from || place > SPACE.pass.to)) continue;
    found.push({ passer: { id, along: Math.min(1, Math.max(0, place)), miss, side: off < 0 ? -1 : 1 }, place });
  }
  if (!all && found.length > SPACE.pass.most) {
    found.sort((a, b) => a.passer.miss - b.passer.miss || a.place - b.place);
    found.length = SPACE.pass.most;
  }
  found.sort((a, b) => a.place - b.place || a.passer.miss - b.passer.miss);
  return found.map((entry) => entry.passer);
}

export interface SpaceDebug {
  readonly on: boolean;
  readonly world: WorldId | null; readonly altitude: number; readonly ground: boolean; readonly blend: number; readonly veil: number;
  /** `at`: 'sky' while it stands where a ground sky drew it, 'staged' where a trip hung it, 'true' at its place round a flying rover. `step`: degrees it moved this frame. `open`: degrees its rings, disc or band are opened to the eye (null: it has none). `axis`: the compass bearing a ring's body is told its axis runs along (`SkyBody.axis`; null: none is told, it stands by where it hangs). */
  readonly globes: readonly { id: WorldId; bearing: number; elevation: number; radius: number; shown: boolean; at: 'sky' | 'staged' | 'true'; step: number; open: number | null; axis: number | null }[];
  readonly convoy: number | null;
  /** World groups that are not at their own place right now: 0 outside a ship's climb or landing or a rover's flight over a ring. */
  readonly moved: number;
  /** SUNK as it stands, and the share of the dressing drawn. */
  readonly sunk: Readonly<Vec3Like>; readonly share: number;
}
export interface Space {
  /** Take the sky for a trip: sets `ctx.worlds.travelling`. */
  open(): void;
  /**
   * Give everything back, by any way out; never throws: globes disposed, every world's group
   * at its own place, SUNK zero, the dressing whole, glow lifted, convoy and train ring away,
   * `travelling` false. It does NOT choose the world on show: it leaves `ctx.worlds.shown` as
   * it finds it.
   */
  close(): void;
  readonly on: boolean;
  /**
   * A SHIP over `world`: the ship stays and the world leaves in the picture. Call every frame.
   * It moves the world's group down by `altitude`, slides it until the world's middle is under
   * the ship (SPACE.centre) and aside by (offX, offZ), and writes SUNK; blends the look;
   * thins the dressing; takes over the sky's bodies on the spot ('up') or swings every globe
   * to where that world's sky wants it ('down': from the first call of a landing it has every
   * globe but that world's own, which stays where the caller hangs it until its ground shows;
   * begin it as long before the blend as can be, a swing to a sky's spot takes up to a second
   * and a half); hangs the world's globe; and it alone chooses the world on show:
   * `ctx.worlds.show(world)` below the swap height, `show(null)` at and above it (the group
   * put back at its own place). `altitude` may go on growing. True while the ground shows.
   */
  sink(world: WorldId, altitude: number, way: 'up' | 'down', offX?: number, offZ?: number): boolean;
  /**
   * A ROVER that flies itself, over `world` at its true place: nothing is moved but a ring,
   * which is drawn away westward by the rover's height (`ringAway`, SUNK with it); the same
   * hand-over from the camera's true height, and the same choice of the world on show. Null:
   * open space (`show(null)`). Call every frame of the flight. True while the ground shows.
   */
  above(world: WorldId | null, way: 'up' | 'down'): boolean;
  /** The picture's sideways acceleration under `sink`, m/s² (x, z): what a rover aboard should feel a share of. One object, reused. */
  readonly surge: Readonly<{ x: number; z: number }>;
  /**
   * One globe, staged: bearing clockwise from north, elevation, angular radius, degrees;
   * `open` for rings and the hole. It goes there by SPACE.swing a frame at most. A radius of 0
   * or less shrinks it away. Not shown before its sky is prepared.
   */
  hang(world: WorldId, bearing: number, elevation: number, radius: number, open?: number): void;
  /** Where `world`'s globe hangs now; false if it has none. */
  where(world: WorldId, out: { bearing: number; elevation: number; radius: number }): boolean;
  /**
   * Every world's globe at its true place round the camera, staged by FIELD: `keep` always,
   * of the rest the nearest SPACE.field, drawn far to near. `over` is eased to its hand-over
   * globe (`globeRadius`, its top at the ground) by `k` 0 … 1.
   */
  field(keep: readonly WorldId[], over?: WorldId | null, k?: number): void;
  /** Take one globe away, or all. */
  drop(world?: WorldId): void;
  /** The near train past a ship: `run` 0 … 1 of its pass; null hides it. Drawn only while no world is on show. */
  convoy(run: number | null): void;
  update(dt: number): void;
  readonly debug: SpaceDebug;
}

/**
 * THE STAIR OF ROCKS, as it is drawn: everything of 'ceres.hop' that can be seen, installed
 * with the world ('ceres:hop-rocks') so that it stands in the sky from the first frame and
 * every program it draws with is compiled in Ceres's load. What the stair DOES (its colliders,
 * its pulls, the climb) is built later, in the background, by field.ts and hop.ts, which only
 * move and light what is made here.
 *
 *   the rocks     one merged mesh of rough stone: twelve flat-crowned rocks (plan.ts), each
 *                 a 42-point solid whose upper half is pressed flat into the crown (ten of its
 *                 points are the lip, exactly on the crown's circle) and whose lower half
 *                 tapers to a point. Finer facets cut into the flanks below the lip on the
 *                 two upper tiers. Rocks 0 and 1 run into the ground instead. Crowns in the
 *                 pale salt of Ceres's flats, flanks in Ceres's rock. With them: rock 0's ramp,
 *                 the Lookout's painted lane (the way down) and its cairn. They cast and
 *                 receive shadows; nothing else here casts.
 *   lip lights    a band hanging from each crown's lip, facing outward: seen from beside and
 *                 below, where the climber is (a ring lying on the crown is seen edge-on from
 *                 the rock below). Dim until that rock has been stood on, bright after; the
 *                 one that is beckoned pulses.
 *   the marker    one halo, moved from rock to rock: over the next rock up.
 *   moonlets      pebbles circling under each floating rock's overhang: the picture of "this
 *                 rock has a gravity of its own". None on the low tier.
 *   strays        the belt around: cratered rocks hung over the north-east of the disc.
 *   the beacon    a lamp and a halo on the Lookout's cairn: dim until lit, and lit from the
 *                 first frame once it has been (what was kept is read here, at build: store.ts).
 *   the mark      one quad, two pictures: a pale ring where a rover in the air will come
 *                 down, a soft dark disc under a rover on a crown where there is no shadow map
 *                 (its own blob lies on the terrain far below).
 *   puffs         twelve small additive discs, one draw call, drawn only while one is alive:
 *                 the rover's thrust, the salt of a hop and of a catch, the brake of the drop.
 *
 * WHY THE HULLS ARE HERE. The colliders are made from the SAME points as the drawn rocks
 * (`hulls`): the wheels stand on exactly what is seen, and the cairn stops a rover. field.ts
 * turns them into colliders when the place is built.
 *
 * RULES KEPT. One group, 'ceres-hop', under Ceres's own, `userData.selfCulled`, every mesh
 * `frustumCulled = false`: nothing of it is judged by where it stands instead of where it is
 * drawn. Its stone, belt and mark materials are compiled in Ceres's load. Nothing is allocated
 * per frame. Moonlets and strays move on the GPU with a single clock, held still under reduced
 * motion and on the low tier. `dispose` removes the group and its own geometries, materials and
 * textures, never a kit material or the kit's pebble. The plan checks itself here, at build,
 * against the ground as it is (`verifyPlan`): each thing found untrue is logged and recorded
 * once among the game's failures.
 *
 * DEBUG: `window.__zemanister.systems['ceres:hop-rocks'].debug` (there with the world):
 * `counts` (draw calls, triangles and instances as now shown), `crowns()` (where each stands
 * and whether its lip is lit), `strays()` (how many, and where), `moonlets()` (where each is
 * now), `moving` (they turn), `mark` and `marker` (shown, and where), `puffs` (alive now),
 * `casts` (the rocks are in the shadow pass), `plan` (BASE, the ground under rocks 0 to 3
 * against it, the ramp's slope, what `verifyPlan` found), `seen(i)` (rock i from the camera as
 * it stands: the near half of its lip band and the marker over it, in frame and in CSS pixels;
 * a point counts only if a ray from the lens reaches it).
 */
import * as THREE from 'three';
import { WORLDS } from '../../../../config';
import { glow, holo } from '../../../../world/materials';
import { makeHalo, pebbleGeometry, rockTones } from '../../../../world/props';
import { rockMaterial } from '../../../../world/rockSurface';
import { createNoise2D } from '../../../../world/terrain/noise';
import type { GameContext, System } from '../../../../types';
import { EXHIBIT_SPOTS } from '../../places';
import { LIGHT, SALT } from '../layout';
import { asteroidGeometry, beltBatch, beltMaterial, strayLod } from './asteroids';
import { CAIRN, FOOT, LANE, LOOKOUT, ROCKS, strayField, verifyPlan } from './plan';
import { readHop } from './store';

const WORLD = 'ceres';
const TAU = Math.PI * 2;
/** Half the angle one side of a crown's ten-sided lip spans: its straight edges stand `cos` of this of the radius from the axis. */
const HALF_SIDE = Math.PI / 10;
/** The lip band: how far it hangs below the plane, and how far outside the lip it stands (as a share of the crown's radius) so that it never lies in a flank. */
const BAND = { tall: 0.35, out: 1.012 } as const;
/** How brightly a band glows (a gain on the kit's glow): not yet stood on, stood on, and the two ends of the beckoning pulse (its middle under reduced motion). */
const GLOW = { dim: 0.2, bright: 1, pulse: [0.7, 1.5], rate: 2.4 } as const;
/** Moonlets a floating rock, by tier; their size; how far out and how far under the plane they circle; their periods. Metres and seconds. */
const MOONLETS = { high: 6, medium: 4, low: 0, size: [0.22, 0.36], out: [0.65, 0.9], under: [2, 3], period: [14, 26], clear: 0.6 } as const;
/** Strays by tier, and how fast they turn in place, rad/s. */
const STRAYS = { high: 48, medium: 32, low: 20, turn: [0.02, 0.07] } as const;
/** The marker's size, and how far over a crown, the cairn or the lane's end it stands. */
export const MARKER = { size: 1.4, over: 1.5 } as const;
/** The mark: the ring's size; the disc's (the rover's own blob: 2.7 x 3.6 m at 0.5); how far over what it lies on. */
const MARK = { ring: 3.2, disc: [2.7, 3.6], dark: 0.5, pale: 0.85, lift: 0.04 } as const;
/** The puffs: how many there are; and for each kind its life (s), its size at birth and at death (m) and how fast it slows (1/s). */
const PUFFS = 12;
const PUFF = {
  thrust: { life: 0.14, from: 0.22, to: 0.5, slow: 2, tint: LIGHT },
  salt: { life: 0.5, from: 0.3, to: 0.9, slow: 3, tint: SALT },
  brake: { life: 0.22, from: 0.3, to: 0.7, slow: 2, tint: LIGHT },
} as const;
export type PuffKind = keyof typeof PUFF;
export type MarkCell = 'ring' | 'disc';

/** The points one collider is made from, about `at` (scene coordinates). `rock`: the rock it belongs to. */
export interface HopHull {
  readonly name: string;
  readonly rock: number;
  readonly at: { readonly x: number; readonly y: number; readonly z: number };
  readonly points: Float32Array;
}

export interface HopRocks extends System {
  /** BASE: the scene height of the ground under rock 0. Every crown's plane is `base + top`. */
  readonly base: number;
  /** The crowns: middle (scene x and z), plane (scene y) and radius. */
  readonly crowns: { readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array; readonly radius: Float64Array };
  /** What the colliders are made from: the twelve rocks in order, then rock 0's ramp, then the cairn. */
  readonly hulls: readonly HopHull[];
  /** The strays as drawn: middles (scene) and sizes. */
  readonly strays: { readonly count: number; readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array; readonly radius: Float64Array };
  /** Where a rover is stood at the ramp's foot, facing up it; where the marker stands over the cairn and over the lane's end. */
  readonly spots: {
    readonly foot: { readonly x: number; readonly z: number; readonly heading: number };
    readonly cairn: { readonly x: number; readonly y: number; readonly z: number };
    readonly laneEnd: { readonly x: number; readonly y: number; readonly z: number };
  };
  /** What the build found of the ground, and what `verifyPlan` made of it. */
  readonly plan: { readonly base: number; readonly ground: readonly number[]; readonly tongue: { readonly slope: number }; readonly failures: readonly string[] };
  /** Rock `i`'s lip: dim (false) or bright. */
  light(i: number, on: boolean): void;
  /** The rock whose lip pulses, or -1 for none. */
  beckon(i: number): void;
  marker(x: number, y: number, z: number): void;
  hideMarker(): void;
  /** `heading`: which way the disc's long side lies (the rover's). */
  mark(cell: MarkCell, x: number, y: number, z: number, heading?: number): void;
  hideMark(): void;
  beacon(lit: boolean): void;
  /** One puff at a point, sent off at (dx, dy, dz) m/s. The oldest goes where all twelve are in the air. */
  puff(kind: PuffKind, x: number, y: number, z: number, dx: number, dy: number, dz: number): void;
  /** Every puff in the air is gone at once (the rover is somebody else's now). */
  clearPuffs(): void;
  readonly debug: {
    readonly counts: { drawCalls: number; triangles: number; instances: number };
    crowns(): { i: number; x: number; y: number; z: number; radius: number; lit: boolean }[];
    strays(): { count: number; at: { x: number; y: number; z: number; radius: number }[] };
    moonlets(): { rock: number; x: number; y: number; z: number }[];
    readonly moving: boolean;
    readonly mark: { visible: boolean; cell: MarkCell; x: number; y: number; z: number };
    readonly marker: { visible: boolean; x: number; y: number; z: number };
    readonly puffs: number;
    readonly casts: boolean;
    readonly plan: HopRocks['plan'];
    seen(i: number): { band: { inFrame: boolean; pixels: number }; marker: { inFrame: boolean; pixels: number } };
  };
}

type P3 = readonly [number, number, number];

/** A fixed 0 … 1 from a number: the same rocks on every visit. */
function hash(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * A 20-faced solid with a point at each pole and, split once, the 42-point solid the rocks are
 * pressed from: unit points and faces wound outward. Split, ten of its points lie on the
 * equator, 36 degrees apart from 18 degrees round (+X is the middle of a side).
 */
function solid(split: boolean): { points: P3[]; faces: (readonly [number, number, number])[] } {
  const points: [number, number, number][] = [[0, 1, 0]];
  const y = 1 / Math.sqrt(5);
  const r = 2 / Math.sqrt(5);
  for (let k = 0; k < 5; k++) points.push([r * Math.cos((k * TAU) / 5), y, r * Math.sin((k * TAU) / 5)]);
  for (let k = 0; k < 5; k++) points.push([r * Math.cos(((k + 0.5) * TAU) / 5), -y, r * Math.sin(((k + 0.5) * TAU) / 5)]);
  points.push([0, -1, 0]);
  let faces: [number, number, number][] = [];
  for (let k = 0; k < 5; k++) {
    const a = 1 + k;
    const b = 1 + ((k + 1) % 5);
    const c = 6 + k;
    const d = 6 + ((k + 1) % 5);
    faces.push([0, a, b], [a, c, b], [b, c, d], [11, d, c]);
  }
  if (split) {
    const mids = new Map<number, number>();
    const mid = (i: number, j: number): number => {
      const key = Math.min(i, j) * 64 + Math.max(i, j);
      let at = mids.get(key);
      if (at === undefined) {
        const [ax, ay, az] = points[i];
        const [bx, by, bz] = points[j];
        const length = Math.hypot(ax + bx, ay + by, az + bz);
        at = points.push([(ax + bx) / length, (ay + by) / length, (az + bz) / length]) - 1;
        mids.set(key, at);
      }
      return at;
    };
    const finer: [number, number, number][] = [];
    for (const [a, b, c] of faces) {
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      finer.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = finer;
  }
  // Wound outward, whichever way they were written.
  for (const face of faces) {
    const [a, b, c] = [points[face[0]], points[face[1]], points[face[2]]];
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1]) + nz * (a[2] + b[2] + c[2]) < 0) [face[1], face[2]] = [face[2], face[1]];
  }
  return { points, faces };
}

/** Triangles with a colour each, gathered into one geometry with the kit's attributes (position, normal, colour). */
class Soup {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];

  /** A flat face through `points` (a fan from the first), turned so that it faces the way (ox, oy, oz) points. */
  face(points: readonly P3[], color: THREE.Color, ox: number, oy: number, oz: number): void {
    for (let i = 1; i + 1 < points.length; i++) {
      const a = points[0];
      let b = points[i];
      let c = points[i + 1];
      const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
      const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (nx * ox + ny * oy + nz * oz < 0) [b, c] = [c, b];
      this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let k = 0; k < 3; k++) this.col.push(color.r, color.g, color.b);
    }
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    // Not indexed: every face has its own normal, which is the kit's faceted look.
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** How far the face through a, b and c looks up, -1 … 1, taken as facing the way (ox, oy, oz) points. */
function lookUp(a: P3, b: P3, c: P3, ox: number, oy: number, oz: number): number {
  const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const length = Math.hypot(nx, ny, nz);
  if (length < 1e-9) return 0;
  return (nx * ox + ny * oy + nz * oz < 0 ? -ny : ny) / length;
}

/** Among the game's failures, once: as the stream records a layer that threw. */
function record(line: string): void {
  const name = `ceres:hop: ${line}`;
  console.error(`[zemanister] ${name}`);
  const list = (window as unknown as { __zemanister?: { failures?: string[] } }).__zemanister?.failures;
  if (list && !list.includes(name)) list.push(name);
}

export function createHopRocks(ctx: GameContext): HopRocks {
  const tier = ctx.quality.settings.tier;
  const still = ctx.reducedMotion;
  /** Moonlets and strays turn: not for a visitor who asked for less motion, and not on the low tier. */
  const moving = !still && tier !== 'low';
  const terrain = ctx.terrain;
  const count = ROCKS.length;

  const group = new THREE.Group();
  group.name = 'ceres-hop';
  // High over the plain and seen from everywhere on it: neither culling has anything to gain.
  group.userData.selfCulled = true;
  ctx.scene.add(group);

  /* ----------------------------------------------------------- the ground */
  const base = terrain.heightAt(ROCKS[0].x, ROCKS[0].z);
  const crowns = { x: new Float64Array(count), y: new Float64Array(count), z: new Float64Array(count), radius: new Float64Array(count) };
  ROCKS.forEach((rock, i) => {
    crowns.x[i] = rock.x;
    crowns.y[i] = base + rock.top;
    crowns.z[i] = rock.z;
    crowns.radius[i] = rock.crown;
  });

  /* ------------------------------------------------------------ the rocks */
  const tones = rockTones(WORLD);
  const rockBase = new THREE.Color(tones?.base ?? '#8e939e');
  const rockDark = new THREE.Color(tones?.dark ?? '#5a5f6b');
  const salt = new THREE.Color(SALT);
  const paint = new THREE.Color();
  /** A flank's colour by how far its face looks up (-1 … 1): the kit's rock recipe, darker underneath. */
  const flank = (up: number, seed: number): THREE.Color => paint.copy(rockBase).lerp(rockDark, THREE.MathUtils.clamp(0.32 - up * 0.55, 0, 0.8)).multiplyScalar(0.94 + 0.12 * hash(seed));
  const crownPaint = (seed: number): THREE.Color => paint.copy(salt).multiplyScalar(0.96 + 0.04 * hash(seed));

  const soup = new Soup();
  const hulls: HopHull[] = [];
  const fine = solid(true);
  const fracture = createNoise2D(1589);
  const cuts = { high: 2, medium: 1, low: 0 }[tier];
  /** Each rock is turned about its axis: rock 0 so that the middle of a side faces down its ramp, the Lookout so that one faces down the lane (a straight edge to roll off), the others as they fall. */
  const yaw = ROCKS.map((_rock, i) => (i === 0 ? Math.atan2(-FOOT.z, FOOT.x) : i === LOOKOUT ? Math.atan2(-LANE.z, LANE.x) : hash(i * 7.3) * 2 * HALF_SIDE));

  ROCKS.forEach((rock, i) => {
    const plane = crowns.y[i];
    const cos = Math.cos(yaw[i]);
    const sin = Math.sin(yaw[i]);
    // A rock that stands runs `depth` metres into the ground under it; one that floats comes to a point `depth` under its plane.
    const drop = rock.stands ? plane - (Math.min(base, terrain.heightAt(rock.x, rock.z)) - rock.depth) : rock.depth;
    const shaped: P3[] = fine.points.map(([ux, uy, uz], n) => {
      const around = Math.hypot(ux, uz);
      const jitter = hash(i * 57.3 + n * 1.7);
      let out: number;
      let down = 0;
      if (uy > 0.01) {
        // The upper half, pressed flat: inside the lip, on the plane.
        out = around * (1 - 0.08 * jitter);
      } else if (uy > -0.01) {
        // The lip: exactly on the crown's circle, where the band hangs and the gaps are measured from.
        out = 1;
      } else if (rock.stands) {
        down = Math.min(1, -uy / 0.85);
        out = uy > -0.9 ? (1 - 0.12 * down) * (1 - 0.04 * jitter) : 0;
      } else {
        // The taper: `s` metres under the plane nothing is further out than crown x (1 - s / depth).
        down = -uy;
        out = Math.min(around, 1 + uy) * (1 - 0.14 * jitter);
      }
      const lx = around > 1e-6 ? (ux / around) * out * rock.crown : 0;
      const lz = around > 1e-6 ? (uz / around) * out * rock.crown : 0;
      return [rock.x + lx * cos + lz * sin, plane - down * drop, rock.z - lx * sin + lz * cos];
    });
    // Split each flank edge at the same point from either side. Leave the original hull
    // vertices and the whole crown untouched. Cuts recede into the hull by at most 9 cm.
    const cleft = (a: P3, b: P3, depth: number): P3 => {
      const x = (a[0] + b[0]) / 2 - rock.x;
      const z = (a[2] + b[2]) / 2 - rock.z;
      const y = (a[1] + b[1]) / 2;
      const grain = fracture(x * 1.7 + y, z * 1.2 - y);
      const erosion = Math.max(0, 0.4 + 0.6 * grain) * 0.06 * depth;
      const gain = 1 - Math.min(erosion, plane - y) / Math.max(0.5, Math.hypot(x, z));
      return [rock.x + x * gain, y, rock.z + z * gain];
    };
    const facet = (a: P3, b: P3, c: P3, level: number, seed: number, mx: number, my: number, mz: number): void => {
      if (!level) {
        soup.face([a, b, c], flank(lookUp(a, b, c, mx, my, mz), seed), mx, my, mz);
        return;
      }
      const depth = 1 / (cuts - level + 1);
      const ab = cleft(a, b, depth);
      const bc = cleft(b, c, depth);
      const ca = cleft(c, a, depth);
      facet(a, ab, ca, level - 1, seed * 4, mx, my, mz);
      facet(b, bc, ab, level - 1, seed * 4 + 1, mx, my, mz);
      facet(c, ca, bc, level - 1, seed * 4 + 2, mx, my, mz);
      facet(ab, bc, ca, level - 1, seed * 4 + 3, mx, my, mz);
    };
    fine.faces.forEach(([a, b, c], n) => {
      const flat = shaped[a][1] === plane && shaped[b][1] === plane && shaped[c][1] === plane;
      const mx = (shaped[a][0] + shaped[b][0] + shaped[c][0]) / 3 - rock.x;
      const my = (shaped[a][1] + shaped[b][1] + shaped[c][1]) / 3 - (plane - drop * 0.4);
      const mz = (shaped[a][2] + shaped[b][2] + shaped[c][2]) / 3 - rock.z;
      if (flat) soup.face([shaped[a], shaped[b], shaped[c]], crownPaint(i * 31 + n), 0, 1, 0);
      else facet(shaped[a], shaped[b], shaped[c], cuts, i * 31 + n, mx, my, mz);
    });
    const points = new Float32Array(shaped.length * 3);
    shaped.forEach(([x, y, z], n) => {
      points[n * 3] = x - rock.x;
      points[n * 3 + 1] = y - plane;
      points[n * 3 + 2] = z - rock.z;
    });
    hulls.push({ name: `rock-${i}`, rock: i, at: { x: rock.x, y: plane, z: rock.z }, points });
  });

  /* ------------------------------------------------- rock 0's ramp (tongue) */
  const T = FOOT.tongue;
  // Across the ramp.
  const sideX = FOOT.z;
  const sideZ = -FOOT.x;
  const head = ROCKS[0].crown * Math.cos(HALF_SIDE);
  const footOut = ROCKS[0].crown + T.length;
  const rampTop = crowns.y[0] - T.under;
  const footGround = (terrain.heightAt(FOOT.footX - sideX * T.half, FOOT.footZ - sideZ * T.half) + terrain.heightAt(FOOT.footX, FOOT.footZ) + terrain.heightAt(FOOT.footX + sideX * T.half, FOOT.footZ + sideZ * T.half)) / 3;
  const slope = (rampTop - footGround) / (footOut - head);
  // Carried on under the ground along its own line, so that no wheel meets a step where the ground is not level across it.
  const toeOut = footOut + (slope > 0.05 ? T.sunk / slope : 1.5);
  const toeY = footGround - T.sunk;
  const rampPoint = (out: number, y: number, side: number): P3 => [ROCKS[0].x + FOOT.x * out + sideX * T.half * side, y, ROCKS[0].z + FOOT.z * out + sideZ * T.half * side];
  const deep = base - ROCKS[0].depth;
  const ramp = {
    leadL: rampPoint(head - T.lead, rampTop, -1),
    leadR: rampPoint(head - T.lead, rampTop, 1),
    lipL: rampPoint(head, rampTop, -1),
    lipR: rampPoint(head, rampTop, 1),
    toeL: rampPoint(toeOut, toeY, -1),
    toeR: rampPoint(toeOut, toeY, 1),
    underToeL: rampPoint(toeOut, toeY - 0.3, -1),
    underToeR: rampPoint(toeOut, toeY - 0.3, 1),
    underLeadL: rampPoint(head - T.lead, deep, -1),
    underLeadR: rampPoint(head - T.lead, deep, 1),
  };
  soup.face([ramp.leadL, ramp.leadR, ramp.lipR, ramp.lipL], crownPaint(901), 0, 1, 0);
  soup.face([ramp.lipL, ramp.lipR, ramp.toeR, ramp.toeL], paint.copy(salt).multiplyScalar(0.93), 0, 1, 0);
  soup.face([ramp.leadL, ramp.lipL, ramp.toeL, ramp.underToeL, ramp.underLeadL], flank(0, 902), -sideX, 0, -sideZ);
  soup.face([ramp.leadR, ramp.lipR, ramp.toeR, ramp.underToeR, ramp.underLeadR], flank(0, 903), sideX, 0, sideZ);
  const rampPoints = new Float32Array(Object.values(ramp).length * 3);
  Object.values(ramp).forEach(([x, y, z], n) => {
    rampPoints[n * 3] = x - ROCKS[0].x;
    rampPoints[n * 3 + 1] = y - crowns.y[0];
    rampPoints[n * 3 + 2] = z - ROCKS[0].z;
  });
  hulls.push({ name: 'ramp', rock: 0, at: { x: ROCKS[0].x, y: crowns.y[0], z: ROCKS[0].z }, points: rampPoints });

  /* ------------------------------------------- the Lookout: lane and cairn */
  const lookout = ROCKS[LOOKOUT];
  const top = crowns.y[LOOKOUT];
  // The lane ends on the lip's straight edge, which the Lookout was turned to put there.
  const laneOut = lookout.crown * Math.cos(HALF_SIDE);
  const laneAt = (out: number, side: number): P3 => [lookout.x + LANE.x * out + LANE.z * LANE.half * side, top + 0.03, lookout.z + LANE.z * out - LANE.x * LANE.half * side];
  soup.face([laneAt(0, -1), laneAt(0, 1), laneAt(laneOut - 0.02, 1), laneAt(laneOut - 0.02, -1)], paint.set(LIGHT).multiplyScalar(0.8), 0, 1, 0);

  // Three stones, each a 12-point lump, the largest lowest.
  const coarse = solid(false);
  const cairnPoints: number[] = [];
  const stones: readonly (readonly [radius: number, half: number, y: number, dx: number, dz: number])[] = [
    [CAIRN.across / 2, 0.3, 0.2, 0, 0],
    [0.55, 0.24, 0.6, 0.08, -0.05],
    [0.34, 0.19, 0.9, -0.04, 0.06],
  ];
  stones.forEach(([radius, half, y, dx, dz], s) => {
    const shaped: P3[] = coarse.points.map(([ux, uy, uz], n) => {
      const gain = 0.86 + 0.14 * hash(s * 19.1 + n * 3.3);
      return [CAIRN.x + dx + ux * radius * gain, top + y + Math.max(uy * half * gain, -half * 0.7), CAIRN.z + dz + uz * radius * gain];
    });
    coarse.faces.forEach(([a, b, c], n) => {
      const mx = (shaped[a][0] + shaped[b][0] + shaped[c][0]) / 3 - (CAIRN.x + dx);
      const my = (shaped[a][1] + shaped[b][1] + shaped[c][1]) / 3 - (top + y);
      const mz = (shaped[a][2] + shaped[b][2] + shaped[c][2]) / 3 - (CAIRN.z + dz);
      const up = lookUp(shaped[a], shaped[b], shaped[c], mx, my, mz);
      const color = flank(up, 950 + s * 20 + n);
      // Salt lies on what looks up.
      if (up > 0.5) color.lerp(salt, (up - 0.5) * 1.2);
      soup.face([shaped[a], shaped[b], shaped[c]], color, mx, my, mz);
    });
    for (const [x, py, z] of shaped) cairnPoints.push(x - CAIRN.x, py - top, z - CAIRN.z);
  });
  hulls.push({ name: 'cairn', rock: LOOKOUT, at: { x: CAIRN.x, y: top, z: CAIRN.z }, points: new Float32Array(cairnPoints) });

  const rocksGeometry = soup.build();
  const rocksMesh = new THREE.Mesh(rocksGeometry, rockMaterial());
  rocksMesh.name = 'ceres-hop-rocks';
  rocksMesh.castShadow = true;
  rocksMesh.receiveShadow = true;
  rocksMesh.frustumCulled = false;
  group.add(rocksMesh);

  /* ------------------------------------------------------------ lip lights */
  const bandSoup = new Soup();
  const white = new THREE.Color(1, 1, 1);
  for (let m = 0; m < 10; m++) {
    const a0 = HALF_SIDE + m * 2 * HALF_SIDE;
    const a1 = a0 + 2 * HALF_SIDE;
    const at = (angle: number, y: number): P3 => [Math.cos(angle) * BAND.out, y, Math.sin(angle) * BAND.out];
    bandSoup.face([at(a0, 0), at(a1, 0), at(a1, -BAND.tall), at(a0, -BAND.tall)], white, Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2));
  }
  const bandGeometry = bandSoup.build();
  const bands = new THREE.InstancedMesh(bandGeometry, glow(LIGHT), count);
  bands.name = 'ceres-hop-lips';
  bands.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  const lit = new Uint8Array(count);
  let beckoned = -1;
  const paintBand = (i: number, level: number): void => {
    bands.setColorAt(i, tint.setScalar(level));
    if (bands.instanceColor) bands.instanceColor.needsUpdate = true;
  };
  for (let i = 0; i < count; i++) {
    bands.setMatrixAt(i, matrix.compose(position.set(crowns.x[i], crowns.y[i], crowns.z[i]), quaternion.setFromAxisAngle(axis, yaw[i]), scale.set(ROCKS[i].crown, 1, ROCKS[i].crown)));
    paintBand(i, GLOW.dim);
  }
  bands.instanceMatrix.needsUpdate = true;
  group.add(bands);

  /* -------------------------------------------------------------- moonlets */
  const clock = { value: 0 };
  const belt = beltMaterial(clock);
  const perRock = MOONLETS[tier];
  const floating = ROCKS.map((_rock, i) => i).filter((i) => !ROCKS[i].stands);
  const moonCount = perRock * floating.length;
  const moon = {
    rock: new Uint8Array(moonCount),
    out: new Float32Array(moonCount),
    under: new Float32Array(moonCount),
    rate: new Float32Array(moonCount),
    phase: new Float32Array(moonCount),
  };
  let moonlets: THREE.InstancedMesh | null = null;
  if (moonCount > 0) {
    const batch = beltBatch(pebbleGeometry(3, tones).clone(), belt, moonCount);
    moonlets = batch.mesh;
    moonlets.name = 'ceres-hop-moonlets';
    floating.forEach((i, f) => {
      const rock = ROCKS[i];
      for (let k = 0; k < perRock; k++) {
        const n = f * perRock + k;
        const seed = i * 13.7 + k * 5.1;
        const size = MOONLETS.size[0] + (MOONLETS.size[1] - MOONLETS.size[0]) * hash(seed + 0.3);
        const under = MOONLETS.under[0] + (MOONLETS.under[1] - MOONLETS.under[0]) * hash(seed + 0.5);
        // Clear of the taper at that depth by more than its own size.
        const least = Math.max(MOONLETS.out[0], 1 - under / rock.depth + (MOONLETS.clear + size) / rock.crown);
        moon.rock[n] = i;
        moon.under[n] = under;
        moon.out[n] = rock.crown * Math.min(MOONLETS.out[1], least + (MOONLETS.out[1] - least) * hash(seed + 0.7));
        moon.rate[n] = (TAU / (MOONLETS.period[0] + (MOONLETS.period[1] - MOONLETS.period[0]) * hash(seed + 0.9))) * (k % 2 === 0 ? 1 : -1);
        moon.phase[n] = (k / perRock) * TAU + hash(seed + 1.1);
        const spin = hash(seed + 1.3) * TAU + 2 * moon.phase[n];
        position.set(crowns.x[i], crowns.y[i] - moon.under[n], crowns.z[i]);
        batch.mesh.setMatrixAt(n, matrix.compose(position, quaternion.setFromAxisAngle(axis, spin), scale.setScalar(size)));
        batch.mesh.setColorAt(n, tint.setScalar(0.91 + 0.25 * hash(seed + 1.7)));
        batch.tumble.setXYZW(n, 0, 1, 0, 2 * moon.rate[n]);
        // Undo the instance's size and initial yaw on the orbit offset alone.
        batch.orbit.setXY(n, moon.out[n] / size, moon.phase[n] + spin);
      }
    });
    moonlets.instanceMatrix.needsUpdate = true;
    group.add(moonlets);
  }

  /* ---------------------------------------------------------------- strays */
  const exhibits = Object.values(EXHIBIT_SPOTS);
  const hung = strayField(STRAYS[tier], exhibits);
  const strays = { count: hung.length, x: new Float64Array(hung.length), y: new Float64Array(hung.length), z: new Float64Array(hung.length), radius: new Float64Array(hung.length) };
  const lumpGeometry = asteroidGeometry(tier, rockBase, rockDark);
  const { mesh: strayMesh, tumble } = beltBatch(lumpGeometry, belt, hung.length);
  strayMesh.name = 'ceres-hop-strays';
  hung.forEach((stray, n) => {
    strays.x[n] = stray.x;
    strays.y[n] = base + stray.y;
    strays.z[n] = stray.z;
    strays.radius[n] = stray.radius;
    const lean = hash(n * 3.1 + 5) * TAU;
    const tilt = 0.3 + 0.9 * hash(n * 4.7 + 9);
    axis.set(Math.sin(tilt) * Math.cos(lean), Math.cos(tilt), Math.sin(tilt) * Math.sin(lean));
    const rate = (STRAYS.turn[0] + (STRAYS.turn[1] - STRAYS.turn[0]) * hash(n * 6.3 + 2)) * (n % 2 === 0 ? 1 : -1);
    tumble.setXYZW(n, axis.x, axis.y, axis.z, rate);
    position.set(strays.x[n], strays.y[n], strays.z[n]);
    strayMesh.setMatrixAt(n, matrix.compose(position, quaternion.setFromAxisAngle(axis, n * 1.9), scale.setScalar(stray.radius)));
    strayMesh.setColorAt(n, tint.setScalar(0.83 + 0.38 * hash(n * 3.9 + 8)));
  });
  strayMesh.instanceMatrix.needsUpdate = true;
  const lod = strayLod(strayMesh, tier, rockBase, rockDark);
  group.add(strayMesh);

  /* ------------------------------------------------- the beacon and marker */
  const cairnTop = { x: CAIRN.x, y: top + CAIRN.height, z: CAIRN.z };
  // Lit on an earlier visit, it burns from the first frame: hop.ts says the same again when the place is built, seconds after the curtain.
  const burning = readHop().lit;
  const lampGeometry = new THREE.SphereGeometry(0.17, 10, 8);
  const lampDim = glow(LIGHT, 0.45);
  const lampLit = glow(LIGHT, 2.6);
  const lamp = new THREE.Mesh(lampGeometry, burning ? lampLit : lampDim);
  lamp.name = 'ceres-hop-beacon';
  lamp.position.set(cairnTop.x, cairnTop.y + 0.2, cairnTop.z);
  lamp.frustumCulled = false;
  // Lit, a star over the north rim from the Commons and the exhibits.
  const flare = makeHalo(LIGHT, 5, 0.6);
  flare.name = 'ceres-hop-beacon-halo';
  flare.position.copy(lamp.position);
  flare.frustumCulled = false;
  flare.visible = burning;
  const markerSprite = makeHalo(LIGHT, MARKER.size, 0.85);
  markerSprite.name = 'ceres-hop-marker';
  markerSprite.frustumCulled = false;
  markerSprite.visible = false;
  group.add(lamp, flare, markerSprite);

  /* --------------------------------------------------------------- the mark */
  // Two pictures side by side, white on nothing: the left a ring with a dot in it, the right a soft disc.
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    g.strokeStyle = '#ffffff';
    g.fillStyle = '#ffffff';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(32, 32, 26, 0, TAU);
    g.stroke();
    g.beginPath();
    g.arc(32, 32, 4, 0, TAU);
    g.fill();
    const soft = g.createRadialGradient(96, 32, 0, 96, 32, 31);
    soft.addColorStop(0, 'rgba(255,255,255,1)');
    soft.addColorStop(0.55, 'rgba(255,255,255,0.8)');
    soft.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = soft;
    g.fillRect(64, 0, 64, 64);
  }
  const markTexture = new THREE.CanvasTexture(canvas);
  markTexture.repeat.set(0.5, 1);
  // No smaller copies: a far mark would be drawn from one in which the two pictures have run together.
  markTexture.generateMipmaps = false;
  markTexture.minFilter = THREE.LinearFilter;
  const markMaterial = new THREE.MeshBasicMaterial({ map: markTexture, transparent: true, depthWrite: false, toneMapped: false });
  markMaterial.polygonOffset = true;
  markMaterial.polygonOffsetFactor = -2;
  markMaterial.polygonOffsetUnits = -4;
  const markGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const markMesh = new THREE.Mesh(markGeometry, markMaterial);
  markMesh.name = 'ceres-hop-mark';
  markMesh.frustumCulled = false;
  markMesh.visible = false;
  let markCell: MarkCell = 'ring';
  const ringTint = new THREE.Color(LIGHT).lerp(white, 0.5);
  group.add(markMesh);

  /* ----------------------------------------------------------------- puffs */
  // A disc that is bright in the middle and nothing at its rim: additive, so the rim needs no texture.
  const puffGeometry = new THREE.CircleGeometry(0.5, 10);
  const puffAt = puffGeometry.getAttribute('position');
  const puffFade = new Float32Array(puffAt.count * 3);
  for (let i = 0; i < puffAt.count; i++) puffFade.fill(Math.hypot(puffAt.getX(i), puffAt.getY(i)) < 0.01 ? 1 : 0, i * 3, i * 3 + 3);
  puffGeometry.setAttribute('color', new THREE.BufferAttribute(puffFade, 3));
  puffGeometry.deleteAttribute('uv');
  const puffMaterial = holo('#ffffff', 0.7).clone();
  puffMaterial.vertexColors = true;
  const puffMesh = new THREE.InstancedMesh(puffGeometry, puffMaterial, PUFFS);
  puffMesh.name = 'ceres-hop-puffs';
  puffMesh.frustumCulled = false;
  puffMesh.renderOrder = 2;
  puffMesh.visible = false;
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  const puff = {
    kind: new Array<PuffKind>(PUFFS).fill('salt'),
    x: new Float32Array(PUFFS),
    y: new Float32Array(PUFFS),
    z: new Float32Array(PUFFS),
    dx: new Float32Array(PUFFS),
    dy: new Float32Array(PUFFS),
    dz: new Float32Array(PUFFS),
    age: new Float32Array(PUFFS).fill(-1),
  };
  const puffTint: Record<PuffKind, THREE.Color> = { thrust: new THREE.Color(PUFF.thrust.tint), salt: new THREE.Color(PUFF.salt.tint), brake: new THREE.Color(PUFF.brake.tint) };
  for (let n = 0; n < PUFFS; n++) {
    puffMesh.setMatrixAt(n, none);
    puffMesh.setColorAt(n, white);
  }
  let alive = 0;
  group.add(puffMesh);

  /* --------------------------------------------------------- the plan, judged */
  const ground = [0, 1, 2, 3].map((i) => terrain.heightAt(ROCKS[i].x, ROCKS[i].z));
  const failures = verifyPlan(exhibits, { at: ground, slope, craters: terrain.has(WORLD) ? terrain.of(WORLD).craters : [], gravity: Math.abs(WORLDS[WORLD].gravity) });
  if (hung.length < STRAYS[tier]) failures.push(`only ${hung.length} of ${STRAYS[tier]} strays found room`);
  for (const line of failures) record(line);
  const plan = { base, ground: ground.map((height) => height - base), tongue: { slope }, failures };

  /* --------------------------------------------------------------- what moves */
  const markerAt = { visible: false, x: 0, y: 0, z: 0 };
  const markAt = { visible: false, cell: 'ring' as MarkCell, x: 0, y: 0, z: 0 };
  const counts = { drawCalls: 0, triangles: 0, instances: 0 };
  const corner = new THREE.Vector3();
  const lens = new THREE.Vector3();

  const system: HopRocks = {
    base,
    crowns,
    hulls,
    strays,
    spots: {
      // A length short of the ramp's foot, on the ground, nose up the ramp.
      foot: { x: FOOT.footX + FOOT.x * 2, z: FOOT.footZ + FOOT.z * 2, heading: Math.atan2(FOOT.x, FOOT.z) },
      cairn: { x: cairnTop.x, y: cairnTop.y + MARKER.over, z: cairnTop.z },
      laneEnd: { x: lookout.x + LANE.x * laneOut, y: top + MARKER.over, z: lookout.z + LANE.z * laneOut },
    },
    plan,

    light(i, on) {
      if (i < 0 || i >= count) return;
      lit[i] = on ? 1 : 0;
      if (i !== beckoned) paintBand(i, on ? GLOW.bright : GLOW.dim);
    },
    beckon(i) {
      const next = i >= 0 && i < count ? i : -1;
      if (next === beckoned) return;
      if (beckoned >= 0) paintBand(beckoned, lit[beckoned] ? GLOW.bright : GLOW.dim);
      beckoned = next;
    },
    marker(x, y, z) {
      markerSprite.position.set(x, y, z);
      markerSprite.visible = markerAt.visible = true;
      markerAt.x = x;
      markerAt.y = y;
      markerAt.z = z;
    },
    hideMarker() {
      markerSprite.visible = markerAt.visible = false;
    },
    mark(cell, x, y, z, heading = 0) {
      if (cell !== markCell || !markMesh.visible) {
        markCell = cell;
        // The picture and the colour are switched; the program is the one.
        markTexture.offset.x = cell === 'ring' ? 0 : 0.5;
        markMaterial.color.copy(cell === 'ring' ? ringTint : tint.setScalar(0));
        markMaterial.opacity = cell === 'ring' ? MARK.pale : MARK.dark;
        if (cell === 'ring') markMesh.scale.set(MARK.ring, 1, MARK.ring);
        else markMesh.scale.set(MARK.disc[0], 1, MARK.disc[1]);
      }
      markMesh.position.set(x, y + MARK.lift, z);
      markMesh.rotation.y = cell === 'disc' ? heading : 0;
      markMesh.visible = markAt.visible = true;
      markAt.cell = cell;
      markAt.x = x;
      markAt.y = y + MARK.lift;
      markAt.z = z;
    },
    hideMark() {
      markMesh.visible = markAt.visible = false;
    },
    beacon(on) {
      lamp.material = on ? lampLit : lampDim;
      flare.visible = on;
    },
    puff(kind, x, y, z, dx, dy, dz) {
      // A free one; where there is none, the oldest.
      let n = 0;
      let oldest = -Infinity;
      for (let i = 0; i < PUFFS; i++) {
        if (puff.age[i] < 0) {
          n = i;
          break;
        }
        const spent = puff.age[i] / PUFF[puff.kind[i]].life;
        if (spent > oldest) {
          oldest = spent;
          n = i;
        }
      }
      puff.kind[n] = kind;
      puff.x[n] = x;
      puff.y[n] = y;
      puff.z[n] = z;
      puff.dx[n] = dx;
      puff.dy[n] = dy;
      puff.dz[n] = dz;
      puff.age[n] = 0;
      // (Counted again, exactly, on the next frame.)
      alive++;
    },
    clearPuffs() {
      if (alive === 0) return;
      for (let n = 0; n < PUFFS; n++) {
        puff.age[n] = -1;
        puffMesh.setMatrixAt(n, none);
      }
      puffMesh.instanceMatrix.needsUpdate = true;
      puffMesh.visible = false;
      alive = 0;
    },

    update(dt, elapsed) {
      if (moving) clock.value += dt;
      lod.update(ctx.camera);
      if (beckoned >= 0) paintBand(beckoned, still ? (GLOW.pulse[0] + GLOW.pulse[1]) / 2 : GLOW.pulse[0] + (GLOW.pulse[1] - GLOW.pulse[0]) * (0.5 + 0.5 * Math.sin(elapsed * GLOW.rate)));

      // The puffs: each drifts, slows, swells and fades; turned to the lens.
      let flying = 0;
      if (alive > 0) {
        for (let n = 0; n < PUFFS; n++) {
          if (puff.age[n] < 0) continue;
          const kind = PUFF[puff.kind[n]];
          puff.age[n] += dt;
          const spent = puff.age[n] / kind.life;
          if (spent >= 1) {
            puff.age[n] = -1;
            puffMesh.setMatrixAt(n, none);
            continue;
          }
          const keep = Math.exp(-kind.slow * dt);
          puff.dx[n] *= keep;
          puff.dy[n] *= keep;
          puff.dz[n] *= keep;
          puff.x[n] += puff.dx[n] * dt;
          puff.y[n] += puff.dy[n] * dt;
          puff.z[n] += puff.dz[n] * dt;
          puffMesh.setMatrixAt(n, matrix.compose(position.set(puff.x[n], puff.y[n], puff.z[n]), ctx.camera.quaternion, scale.setScalar(kind.from + (kind.to - kind.from) * spent)));
          puffMesh.setColorAt(n, tint.copy(puffTint[puff.kind[n]]).multiplyScalar(1 - spent));
          flying++;
        }
        puffMesh.instanceMatrix.needsUpdate = true;
        if (puffMesh.instanceColor) puffMesh.instanceColor.needsUpdate = true;
      }
      alive = flying;
      puffMesh.visible = flying > 0;
    },

    dispose() {
      group.removeFromParent();
      rocksGeometry.dispose();
      rocksMesh.material.dispose();
      bandGeometry.dispose();
      bands.dispose();
      moonlets?.geometry.dispose();
      moonlets?.dispose();
      lod.dispose();
      strayMesh.dispose();
      belt.dispose();
      lampGeometry.dispose();
      markGeometry.dispose();
      markMaterial.dispose();
      markTexture.dispose();
      puffGeometry.dispose();
      puffMaterial.dispose();
      puffMesh.dispose();
    },

    debug: {
      get counts() {
        counts.drawCalls = counts.triangles = counts.instances = 0;
        for (const child of group.children) {
          if (!child.visible) continue;
          if (child instanceof THREE.Sprite) {
            counts.drawCalls++;
            counts.triangles += 2;
            continue;
          }
          if (!(child instanceof THREE.Mesh)) continue;
          const geometry = child.geometry as THREE.BufferGeometry;
          const each = (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3;
          const copies = child instanceof THREE.InstancedMesh ? child.count : 1;
          if (copies === 0) continue;
          counts.drawCalls += child.castShadow && ctx.quality.settings.shadows ? 2 : 1;
          counts.triangles += each * copies;
          if (child instanceof THREE.InstancedMesh) counts.instances += copies;
        }
        return counts;
      },
      crowns: () => ROCKS.map((rock, i) => ({ i, x: crowns.x[i], y: crowns.y[i], z: crowns.z[i], radius: rock.crown, lit: lit[i] === 1 })),
      strays: () => ({ count: strays.count, at: Array.from({ length: strays.count }, (_unused, n) => ({ x: strays.x[n], y: strays.y[n], z: strays.z[n], radius: strays.radius[n] })) }),
      moonlets: () =>
        Array.from({ length: moonCount }, (_unused, n) => {
          const i = moon.rock[n];
          const angle = moon.phase[n] + moon.rate[n] * clock.value;
          return { rock: i, x: crowns.x[i] + Math.cos(angle) * moon.out[n], y: crowns.y[i] - moon.under[n], z: crowns.z[i] + Math.sin(angle) * moon.out[n] };
        }),
      moving,
      mark: markAt,
      marker: markerAt,
      get puffs() {
        return alive;
      },
      get casts() {
        return rocksMesh.castShadow && ctx.quality.settings.shadows;
      },
      plan,
      seen(i) {
        const result = { band: { inFrame: false, pixels: 0 }, marker: { inFrame: false, pixels: 0 } };
        if (i < 0 || i >= count) return result;
        const camera = ctx.camera;
        camera.updateMatrixWorld();
        camera.getWorldPosition(lens);
        const width = ctx.renderer.domElement.clientWidth;
        const height = ctx.renderer.domElement.clientHeight;
        /** A scene point on the page (CSS pixels), or null where it is behind the lens, out of the picture or hidden by something solid. */
        const shown = (x: number, y: number, z: number): { x: number; y: number } | null => {
          const way = corner.set(x, y, z).sub(lens);
          const far = way.length();
          if (far < 0.5) return null;
          const hit = ctx.physics.castRay(lens, way.multiplyScalar(1 / far), far, ctx.rover?.body);
          if (hit && hit.distance < far - 0.5) return null;
          corner.set(x, y, z).project(camera);
          if (corner.z < -1 || corner.z > 1 || Math.abs(corner.x) > 1 || Math.abs(corner.y) > 1) return null;
          return { x: (corner.x * 0.5 + 0.5) * width, y: (0.5 - corner.y * 0.5) * height };
        };
        const radius = ROCKS[i].crown * BAND.out;
        const cos = Math.cos(yaw[i]);
        const sin = Math.sin(yaw[i]);
        const lip = (angle: number, y: number): { x: number; y: number } | null => {
          const lx = Math.cos(angle) * radius;
          const lz = Math.sin(angle) * radius;
          return shown(crowns.x[i] + lx * cos + lz * sin, crowns.y[i] + y, crowns.z[i] - lx * sin + lz * cos);
        };
        let sides = 0;
        for (let m = 0; m < 10; m++) {
          const a0 = HALF_SIDE + m * 2 * HALF_SIDE;
          const middle = a0 + HALF_SIDE;
          // The near half: the sides that face the lens.
          const nx = Math.cos(middle) * cos + Math.sin(middle) * sin;
          const nz = -Math.cos(middle) * sin + Math.sin(middle) * cos;
          if (nx * (lens.x - crowns.x[i]) + nz * (lens.z - crowns.z[i]) <= 0) continue;
          const a = lip(a0, 0);
          const b = lip(a0 + 2 * HALF_SIDE, 0);
          const c = lip(a0 + 2 * HALF_SIDE, -BAND.tall);
          const d = lip(a0, -BAND.tall);
          if (!a || !b || !c || !d) continue;
          sides++;
          result.band.pixels += Math.abs((a.x * b.y - b.x * a.y + b.x * c.y - c.x * b.y + c.x * d.y - d.x * c.y + d.x * a.y - a.x * d.y) / 2);
        }
        result.band.inFrame = sides > 0;
        const over = shown(crowns.x[i], crowns.y[i] + MARKER.over, crowns.z[i]);
        if (over) {
          const far = lens.distanceTo(corner.set(crowns.x[i], crowns.y[i] + MARKER.over, crowns.z[i]));
          const across = (MARKER.size / (2 * far * Math.tan((camera.fov * Math.PI) / 360))) * height;
          result.marker.inFrame = true;
          result.marker.pixels = (Math.PI / 4) * across * across;
        }
        return result;
      },
    },
  };
  return system;
}

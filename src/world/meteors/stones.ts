/**
 * The stones a meteor leaves (see ./index.ts for what a shower is): the meteorite, one dark
 * stone lying in the bowl it dug, and up to three paler ones thrown out over the lip. Loose
 * bodies of three to eight kilograms, the size of the worlds' own loose stones and a size
 * larger, for the rover to knock about.
 *
 * WHY THEY ARE NOT A MESH OF THEIR OWN. A rock fell from the sky: there has to be a rock. But
 * the Moon has no draw call to give one for good. Both worlds already draw loose stones the
 * rover knocks away, in ONE instanced mesh each (the scatter's `scatter-loose-rocks`; the rock
 * field's pool `<world>:rocks:loose`), and each keeps spare instances past its own for these
 * (scatter/rocks.ts, dress/rocks.ts `spare`). A stone here is a body with no picture of its
 * own and one of those instances: no draw call, on either world.
 *
 * THE RULES IT KEEPS.
 *  - Nothing is made before the first landing that digs: the slots are asked for then
 *    (`deps.slots`), never in the factory. Where there are none (no spare instances, or
 *    FRESH.stones is 0) a landing leaves no stones and everything else is whole.
 *  - FRESH.stones slots a landing. When they run out, the oldest landing's stones are taken
 *    back: their bodies removed, their instances hidden.
 *  - A stone is thrown only towards ground that is clear: `fence.clear(x, z, 3)` and the
 *    pack's own say, 7 m out on its bearing. None is aimed at a road, a berth or a place. One
 *    that is knocked onto a road lies there like any loose stone of that world.
 *  - None is kept between visits: a kept crater is a crater.
 *  - `update` writes an instance only where its stone has moved (a last-pose cache, as the
 *    scatter's loose stones are drawn); `dispose` removes every body and hides every slot.
 *
 * DEBUG: through ./index.ts (`debug.stones`: how many lie about and how many slots there are;
 * `debug.last.stones`).
 *
 * Reckoned, not driven: the sizes, the throw and the masses.
 */
import * as THREE from 'three';
import { FRESH } from '../../contract/meteors';
import type { DynamicHandle, GameContext, RoverSystem } from '../../types';
import { HULL_HALF_LENGTH, HULL_HALF_WIDTH } from '../../vehicle/tuning';
import type { Fence } from '../life/fence';
import type { Random } from '../terrain/noise';

/** How far the rover's hull reaches from its middle, metres: to a corner of the belt round its wheels. */
const HULL_REACH = Math.hypot(HULL_HALF_LENGTH, HULL_HALF_WIDTH);

/** Spare instances of a mesh that draws loose stones: what a meteor's stones are drawn in. */
export interface StoneSlots {
  /** The stone's shape: for a hull. */
  readonly geometry: THREE.BufferGeometry;
  readonly count: number;
  /** Place instance `i`. */
  set(i: number, matrix: THREE.Matrix4, color?: THREE.Color): void;
  /** Take instance `i` out of the picture. */
  hide(i: number): void;
}

/**
 * The spare instances of an instanced mesh named `name` under `root`: from its `count` as it
 * stands at the call to the end of its buffer. Null if there is no such mesh or it has none to
 * spare. `set` raises the mesh's `count` to cover the slot; an instance that was never set, or
 * was hidden, has no size. (The whole buffer is marked for upload, as its owner marks it: a
 * range of ours would keep the owner's own writes from being sent.)
 */
export function slotsNamed(root: THREE.Object3D, name: string): StoneSlots | null {
  const mesh = root.getObjectByName(name);
  if (!(mesh instanceof THREE.InstancedMesh)) return null;
  const first = mesh.count;
  const count = mesh.instanceMatrix.count - first;
  if (count <= 0) return null;
  // The engine fills a new mesh with identity matrices: an instance covered by `count` before it was set would be drawn at the world's middle.
  mesh.instanceMatrix.array.fill(0, first * 16);
  mesh.instanceMatrix.needsUpdate = true;
  return {
    geometry: mesh.geometry,
    count,
    set(i, matrix, color) {
      if (i < 0 || i >= count) return;
      mesh.setMatrixAt(first + i, matrix);
      mesh.instanceMatrix.needsUpdate = true;
      if (color) {
        mesh.setColorAt(first + i, color);
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      if (mesh.count < first + i + 1) mesh.count = first + i + 1;
    },
    hide(i) {
      if (i < 0 || i >= count) return;
      mesh.instanceMatrix.array.fill(0, (first + i) * 16, (first + i + 1) * 16);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * What the stones are: how wide (the shape's own width times this: from, to), how tall
 * (metres), how they are thrown.
 *
 * THEY ARE THE SIZE OF THE WORLDS' OWN LOOSE STONES, because a stone is knocked about by the
 * rover's HULL: its wheels are rays, its belly clears the ground by 0.36 m and the belt round
 * its wheels by 0.5 m (vehicle/tuning.ts, `hull`; props.ts, ROCK_CARRIES: "a rock lower than
 * half a metre passes under the rover"). The worlds' own loose stones are the same shape at
 * 0.3 to 0.4 of its width, about a metre long, and 0.8 to 1.05 m tall for that
 * (scatter/rocks.ts and dress/rocks.ts, LOOSE_WIDTH and LOOSE_HEIGHT). What a landing throws
 * out is one of those, paler; the meteorite is a size larger. (They were first 0.45 to 0.7 m
 * long and 0.29 to 0.46 m tall, the meteorite, and 0.25 to 0.4 m by 0.2 to 0.32 m: the rover
 * drove over every one of them and none moved. Reckoned outside the game, on the engine alone
 * with a rover of this hull on four sprung ray wheels at 4, 8 and 14 m/s: of the largest of
 * those thrown, 2 runs in 18 moved it; of these, 18 in 18, and the rover lost under 0.8 m/s
 * to the meteorite.)
 */
const STONE = {
  /** The meteorite: dark, lying where it fell: 1.2 to 1.43 m long, 1 to 1.2 m tall. */
  meteorite: { width: [0.42, 0.5], tall: [1, 1.2], tint: 0.42 },
  /** What it throws out: paler, the worlds' own size: 0.86 to 1.14 m long, 0.8 to 1.05 m tall. */
  thrown: { width: [0.3, 0.4], tall: [0.8, 1.05], tint: [1.08, 1.2], most: 3 },
  /** Thrown at this speed (from, to), this steeply, from just outside the lip (in radii). */
  speed: [3.5, 5],
  loft: 0.7,
  lip: 1.05,
  /** A stone is thrown only towards ground that is clear this far out on its bearing, by this much of the fence. */
  aim: 7,
  room: 3,
  /**
   * With the rover this near the bowl's middle the meteorite does not lie in the middle: beyond
   * it from a rover that stands, this share of the radius aside; beside the line of one that is
   * faster than `underWay` m/s. Never nearer the rover's hull than `gap`.
   */
  roverNear: 2.5,
  aside: 0.5,
  underWay: 1,
  gap: 0.15,
  /** Kilograms: as the worlds' own loose stones reckon theirs (36 x width² x height, the width as above), held to what a rover knocks away: 3 to 6 for what is thrown, 6.4 to 8 for the meteorite. */
  density: 36,
  mass: [3, 8],
  friction: 0.85,
  restitution: 0.08,
  linearDamping: 0.25,
  angularDamping: 0.6,
} as const;

export interface StoneDeps {
  readonly fence: Fence;
  /** The pack's own say on where solid things may lie. */
  where?(x: number, z: number, reach: number): boolean;
  /** The spare instances of this world's loose-stone mesh: asked at the first landing that digs. */
  slots?(): StoneSlots | null;
}

export interface MeteorStones {
  /**
   * A big rock has dug a bowl of `radius` at (x, z): leave the meteorite in it and throw the
   * others out. Call it AFTER the dig (it stands them on the ground as it now is). Returns how
   * many stones were left.
   */
  leave(x: number, z: number, radius: number, rover: RoverSystem, roll: Random): number;
  /** Once a frame: each stone that moved is drawn where it is. */
  update(): void;
  /** Stones lying about, and the slots there are (0 until the first landing that digs). */
  readonly live: number;
  readonly capacity: number;
  dispose(): void;
}

interface Stone {
  handle: DynamicHandle | null;
  /** The scale it is drawn at: across the ground, and upward. */
  wide: number;
  tall: number;
}

export function createStones(ctx: GameContext, deps: StoneDeps): MeteorStones {
  /** Asked once, at the first landing that digs. */
  let asked = false;
  let slots: StoneSlots | null = null;
  let stones: Stone[] = [];
  /** The shape's distinct corners (a hull), how far they reach from its axis and how high. */
  let corners = new Float32Array(0);
  let reach = 1;
  let top = 1;
  /** Landings there is room for, and the next one's place in the ring. */
  let landings = 0;
  let next = 0;
  let live = 0;
  /** Last pose written for each stone: x, y, z and the quaternion. */
  let last = new Float64Array(0);

  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();
  const speed = { x: 0, y: 0, z: 0 };
  const spin = { x: 0, y: 0, z: 0 };
  const between = (range: readonly [number, number], roll: Random): number => range[0] + roll() * (range[1] - range[0]);

  const prepare = (): void => {
    asked = true;
    if (FRESH.stones <= 0) return;
    slots = deps.slots?.() ?? null;
    if (!slots) return;
    landings = Math.floor(slots.count / FRESH.stones);
    if (landings === 0) {
      slots = null;
      return;
    }
    stones = Array.from({ length: landings * FRESH.stones }, () => ({ handle: null, wide: 1, tall: 1 }));
    last = new Float64Array(stones.length * 7).fill(Number.NaN);
    // The distinct corners of the stone's own shape.
    const position = slots.geometry.getAttribute('position');
    const seen = new Map<string, number[]>();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      seen.set(`${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`, [x, y, z]);
    }
    corners = new Float32Array([...seen.values()].flat());
    reach = 0;
    top = 0;
    for (let i = 0; i < corners.length; i += 3) {
      reach = Math.max(reach, Math.hypot(corners[i], corners[i + 2]));
      top = Math.max(top, corners[i + 1]);
    }
    if (!(reach > 0) || !(top > 0)) slots = null;
  };

  /** Take one stone back: its body removed, its instance hidden. */
  const takeBack = (index: number): void => {
    const stone = stones[index];
    if (!stone.handle) return;
    ctx.physics.remove(stone.handle);
    stone.handle.object.removeFromParent();
    stone.handle = null;
    slots?.hide(index);
    last.fill(Number.NaN, index * 7, index * 7 + 7);
    live--;
  };

  /** Stand one stone at (x, y, z), turned by `heading`: the shape at `wide` of its own width and `height` metres tall, as a body with a hull, and its instance. */
  const stand = (index: number, x: number, y: number, z: number, wide: number, height: number, shade: number, heading: number): DynamicHandle | null => {
    if (!slots) return null;
    const tall = height / top;
    const hull = ctx.rapier.ColliderDesc.convexHull(Float32Array.from(corners, (v, k) => v * (k % 3 === 1 ? tall : wide)));
    if (!hull) return null;
    // A body with only a collider: its picture is an instance of the world's own loose-stone mesh.
    const rock = new THREE.Group();
    rock.name = 'meteor-stone';
    rock.position.set(x, y, z);
    rock.rotation.y = heading;
    const handle = ctx.physics.addDynamic(rock, hull, {
      mass: Math.min(STONE.mass[1], Math.max(STONE.mass[0], STONE.density * wide * wide * height)),
      friction: STONE.friction,
      restitution: STONE.restitution,
      linearDamping: STONE.linearDamping,
      angularDamping: STONE.angularDamping,
      impact: 'rock',
      startAsleep: false,
    });
    const stone = stones[index];
    stone.handle = handle;
    stone.wide = wide;
    stone.tall = tall;
    slots.set(index, matrix.compose(handle.object.position, handle.object.quaternion, scale.set(wide, tall, wide)), tint.setScalar(shade));
    live++;
    return handle;
  };

  return {
    leave(x, z, radius, rover, roll) {
      if (!asked) prepare();
      if (!slots) return 0;
      const terrain = ctx.terrain;
      // This landing's slots: the next in the ring. What lay in them is the oldest landing's.
      const base = next * FRESH.stones;
      next = (next + 1) % landings;
      for (let i = 0; i < FRESH.stones; i++) takeBack(base + i);

      // The meteorite, on the bowl's floor; aside if the rover is in the middle of it, far enough to be made clear of its hull.
      const girth = between(STONE.meteorite.width, roll);
      let mx = x;
      let mz = z;
      const dx = x - rover.position.x;
      const dz = z - rover.position.z;
      const d = Math.hypot(dx, dz);
      if (d < STONE.roverNear) {
        const half = reach * girth;
        const going = Math.hypot(rover.velocity.x, rover.velocity.z);
        if (going > STONE.underWay) {
          // Under way: beside its line, on the side the middle lies on. The blow throws it on along that line, or out from the middle: either way off the stone.
          const px = -rover.velocity.z / going;
          const pz = rover.velocity.x / going;
          const off = (dx * px + dz * pz >= 0 ? 1 : -1) * (HULL_HALF_WIDTH + half + STONE.gap);
          mx = rover.position.x + px * off;
          mz = rover.position.z + pz * off;
        } else {
          // Standing: beyond the middle from it (the blow pushes it out the other way).
          const aside = Math.max(radius * STONE.aside, HULL_REACH + half + STONE.gap - d);
          mx += d > 0.05 ? (dx / d) * aside : aside;
          mz += d > 0.05 ? (dz / d) * aside : 0;
        }
      }
      let left = 0;
      if (stand(base, mx, terrain.heightAt(mx, mz) + 0.05, mz, girth, between(STONE.meteorite.tall, roll), STONE.meteorite.tint, roll() * Math.PI * 2)) left++;

      // Up to three more, thrown out over the lip towards ground that is clear.
      for (let i = 1; i <= STONE.thrown.most && i < FRESH.stones; i++) {
        const bearing = roll() * Math.PI * 2;
        const ux = Math.sin(bearing);
        const uz = Math.cos(bearing);
        const wide = between(STONE.thrown.width, roll);
        const height = between(STONE.thrown.tall, roll);
        const pace = between(STONE.speed, roll);
        const shade = between(STONE.thrown.tint, roll);
        const tx = x + ux * STONE.aim;
        const tz = z + uz * STONE.aim;
        if (!deps.fence.clear(tx, tz, STONE.room) || (deps.where !== undefined && !deps.where(tx, tz, 1))) continue;
        const sx = x + ux * radius * STONE.lip;
        const sz = z + uz * radius * STONE.lip;
        const handle = stand(base + i, sx, terrain.heightAt(sx, sz) + 0.3, sz, wide, height, shade, bearing);
        if (!handle) continue;
        speed.x = ux * pace * Math.sqrt(1 - STONE.loft * STONE.loft);
        speed.y = pace * STONE.loft;
        speed.z = uz * pace * Math.sqrt(1 - STONE.loft * STONE.loft);
        handle.body.setLinvel(speed, true);
        spin.x = uz * 4;
        spin.y = 0;
        spin.z = -ux * 4;
        handle.body.setAngvel(spin, true);
        left++;
      }
      return left;
    },

    update() {
      if (!slots || live === 0) return;
      for (let i = 0; i < stones.length; i++) {
        const stone = stones[i];
        if (!stone.handle) continue;
        const p = stone.handle.object.position;
        const q = stone.handle.object.quaternion;
        const o = i * 7;
        if (last[o] === p.x && last[o + 1] === p.y && last[o + 2] === p.z && last[o + 3] === q.x && last[o + 4] === q.y && last[o + 5] === q.z && last[o + 6] === q.w) continue;
        last[o] = p.x;
        last[o + 1] = p.y;
        last[o + 2] = p.z;
        last[o + 3] = q.x;
        last[o + 4] = q.y;
        last[o + 5] = q.z;
        last[o + 6] = q.w;
        slots.set(i, matrix.compose(p, q, scale.set(stone.wide, stone.tall, stone.wide)));
      }
    },

    get live() {
      return live;
    },
    get capacity() {
      return slots ? stones.length : 0;
    },

    dispose() {
      for (let i = 0; i < stones.length; i++) takeBack(i);
      stones = [];
      slots = null;
    },
  };
}

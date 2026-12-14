/**
 * The rings of light of what the visitor planted (src/world/mark.ts): an open band lying on the
 * ground round each planted thing, in its world's accent, and the same band in white where a
 * seed would go in or a dug-up plant can be put back. It is the one thing that feature draws
 * by itself: the ring is what says "this one is yours" among the wild ones.
 *
 * WHAT IT IS. ONE instanced mesh for all of them: a double-walled open band (MARK.collar:
 * 20 segments, 80 triangles, 14 cm high), one instance a slot, MARK.perWorld slots for planted
 * things and one more for the white ring, a colour each. Its material is the kit's
 * `glow('#ffffff', 1)` drawn instanced with a colour each: the very way of drawing that
 * `parkKit` (world/dress/swatch.ts) parks under every world that dresses with the kit, so its
 * program is compiled with each world's load, against that world's own fog and output. The
 * Moon parks none: for its first 8 frames the mesh draws one band at a thousandth of its size
 * under the rover, behind the loading card, so that its program and buffers are on the GPU
 * before the visit starts (no measured view is taken then).
 *
 * RULES IT KEEPS
 *  - It hangs under the root of the world on show (`under`), where the plants' own group hangs,
 *    not at the scene root: a ship's trip sinks and slides a world's group, and a ring at the
 *    scene root would hang where the land was. Its instances are in scene coordinates.
 *  - A band never comes or goes in one frame: it rises out of the ground and sinks into it over
 *    MARK.collar.sink seconds (its height is scaled: the material is opaque and cannot be
 *    faded), and the mesh is hidden when none is left. Reduced motion: at once, and the white
 *    ring does not breathe. At a pause too it is at once (mark.ts steps a whole sink there: a
 *    paused game steps nothing, and no ring of an offer may be in a photo or under a dialog).
 *  - `level(false)` sinks all of them and hides the mesh (a tight view, a rover aboard a ship
 *    or in flight: mark.ts says when); the slots keep what they were given and rise again.
 *  - One draw call while any band shows, none otherwise; never a shadow; the far-cull leaves it
 *    alone (`selfCulled`) and three does not cull it (its bands lie all round the rover).
 *  - No allocation per frame: a slot's place, tilt and radius are kept in arrays, and a matrix
 *    is written only for a band that is moving (rising, sinking, breathing).
 *
 * DEBUG: `count` (bands wanted and shown), `root` (the world it hangs under) and `mesh` are
 * read by `window.__zemanister.systems.mark.debug.state` (`collars`, `collarRoot`) and by
 * scripts/mark.mjs.
 */
import * as THREE from 'three';
import { MARK } from '../../contract/mark';
import type { GameContext, Vec3Like, WorldId } from '../../types';
import { glow } from '../materials';

export interface Collars {
  readonly mesh: THREE.InstancedMesh;
  /** Bands that are wanted and not hidden by `level(false)`: what is drawn, or about to be. */
  readonly count: number;
  /** The world whose root the mesh hangs under. */
  readonly root: WorldId | null;
  /**
   * Slot `i` (0 … MARK.perWorld) is a band on the ground at (x, y, z), square to `normal`,
   * `radius` metres in radius, from now on: it rises if it was not there. `breathes`: its
   * radius swells and shrinks (the white ring). Called again for a slot that shows, it moves it.
   */
  place(i: number, x: number, y: number, z: number, normal: Vec3Like, radius: number, color: THREE.Color, breathes?: boolean): void;
  /** Slot `i` is given up: its band sinks and is gone. */
  drop(i: number): void;
  /** All of them: false sinks every band and hides the mesh, true lets those that are wanted rise again. */
  level(on: boolean): void;
  /** Hang the mesh under this world's root. */
  under(world: WorldId): void;
  /**
   * Once a frame: the rising, the sinking and the breath. And once at a pause, with a whole
   * MARK.collar.sink for `dt` (a paused game steps nothing and is still drawn): every band is
   * then where it was going, and the mesh is hidden if none is left.
   */
  breathe(dt: number): void;
  dispose(): void;
}

/** Frames the mesh draws one tiny band under the rover from its making: the program and the buffers go to the GPU behind the loading card. */
const WARM_FRAMES = 8;
const WARM_SCALE = 0.001;
/** The inner wall's radius as a share of the outer one's. */
const INNER = 0.96;
/** The band's foot is this far over the ground it was given, metres: clear of the terrain's facets. */
const LIFT = 0.02;

/** The band round the y axis, radius 1, MARK.collar.high tall: an outer wall that faces out and an inner one that faces in. */
function bandGeometry(): THREE.BufferGeometry {
  const segments = MARK.collar.segments;
  const high = MARK.collar.high;
  const positions = new Float32Array((segments + 1) * 4 * 3);
  const indices: number[] = [];
  for (let s = 0; s <= segments; s++) {
    const a = (s / segments) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const o = s * 12;
    // Outer foot, outer top, inner foot, inner top.
    positions.set([cos, 0, sin, cos, high, sin, cos * INNER, 0, sin * INNER, cos * INNER, high, sin * INNER], o);
    if (s === segments) break;
    const a0 = s * 4;
    const b0 = a0 + 4;
    // Seen from outside the next column stands to the left: counter-clockwise from there.
    indices.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
    // And the inner wall the other way round, to be seen from the middle.
    indices.push(a0 + 2, b0 + 2, a0 + 3, b0 + 2, b0 + 3, a0 + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

export function createCollars(ctx: GameContext): Collars {
  const slots = MARK.perWorld + 1;
  const geometry = bandGeometry();
  const mesh = new THREE.InstancedMesh(geometry, glow('#ffffff', 1), slots);
  mesh.name = 'mark:collars';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.InstancedBufferAttribute(new Float32Array(slots * 3).fill(1), 3);
  mesh.instanceColor = colors;
  // Its bands lie all round the rover: there is no box worth testing, and nothing for the far-cull to judge it by.
  mesh.frustumCulled = false;
  mesh.userData.selfCulled = true;
  mesh.matrixAutoUpdate = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  // A slot: where its band lies, the ground's normal there, its radius; whether it is wanted, how far it has risen (0 … 1), whether it breathes.
  const at = new Float32Array(slots * 3);
  const up = new Float32Array(slots * 3);
  const wide = new Float32Array(slots);
  const wanted = new Uint8Array(slots);
  const risen = new Float32Array(slots);
  const breathing = new Uint8Array(slots);
  let shown = true;
  let phase = 0;
  let warm = WARM_FRAMES;
  let root: WorldId | null = null;
  const matrices = mesh.instanceMatrix.array;

  /** Slot `i`'s matrix: the band square to its normal, `radius` wide and `rise` (0 … 1) of its height. */
  const write = (i: number, radius: number, rise: number): void => {
    const o = i * 3;
    const ux = up[o];
    const uy = up[o + 1];
    const uz = up[o + 2];
    // A level axis square to the normal (the band is round: which one does not show), and the third.
    let tx = uy;
    let ty = -ux;
    let tz = 0;
    let length = Math.hypot(tx, ty);
    if (length < 1e-4) {
      tx = 1;
      ty = 0;
      length = 1;
    }
    tx /= length;
    ty /= length;
    const bx = ty * uz - tz * uy;
    const by = tz * ux - tx * uz;
    const bz = tx * uy - ty * ux;
    const m = i * 16;
    matrices[m] = tx * radius;
    matrices[m + 1] = ty * radius;
    matrices[m + 2] = tz * radius;
    matrices[m + 3] = 0;
    matrices[m + 4] = ux * rise;
    matrices[m + 5] = uy * rise;
    matrices[m + 6] = uz * rise;
    matrices[m + 7] = 0;
    matrices[m + 8] = bx * radius;
    matrices[m + 9] = by * radius;
    matrices[m + 10] = bz * radius;
    matrices[m + 11] = 0;
    matrices[m + 12] = at[o] + ux * LIFT;
    matrices[m + 13] = at[o + 1] + uy * LIFT;
    matrices[m + 14] = at[o + 2] + uz * LIFT;
    matrices[m + 15] = 1;
    mesh.instanceMatrix.needsUpdate = true;
  };
  const radiusOf = (i: number): number => wide[i] * (breathing[i] && !ctx.reducedMotion ? 1 + MARK.collar.breath * Math.sin(phase) : 1);

  // Nothing shows yet: every band at no size. Then the one that warms the program, under the rover.
  for (let i = 0; i < slots; i++) {
    up[i * 3 + 1] = 1;
    write(i, 0, 0);
  }
  const rover = ctx.rover;
  if (rover) {
    at[0] = rover.position.x;
    at[1] = rover.position.y - 1;
    at[2] = rover.position.z;
    write(0, WARM_SCALE, WARM_SCALE);
  }
  mesh.visible = true;

  return {
    mesh,
    get count() {
      if (!shown) return 0;
      let count = 0;
      for (let i = 0; i < slots; i++) count += wanted[i];
      return count;
    },
    get root() {
      return root;
    },
    place(i, x, y, z, normal, radius, color, breathes = false) {
      if (i < 0 || i >= slots) return;
      const o = i * 3;
      at[o] = x;
      at[o + 1] = y;
      at[o + 2] = z;
      const length = Math.hypot(normal.x, normal.y, normal.z);
      // No normal to speak of (no ground was found): level.
      up[o] = length > 1e-4 ? normal.x / length : 0;
      up[o + 1] = length > 1e-4 ? normal.y / length : 1;
      up[o + 2] = length > 1e-4 ? normal.z / length : 0;
      wide[i] = radius;
      wanted[i] = 1;
      breathing[i] = breathes ? 1 : 0;
      // (It is placed again at every look: the colour is sent only when it is another.)
      if (colors.getX(i) !== Math.fround(color.r) || colors.getY(i) !== Math.fround(color.g) || colors.getZ(i) !== Math.fround(color.b)) {
        colors.setXYZ(i, color.r, color.g, color.b);
        colors.needsUpdate = true;
      }
      // As far up as it has come: the next `breathe` takes it on from there.
      write(i, radiusOf(i), risen[i]);
    },
    drop(i) {
      if (i < 0 || i >= slots) return;
      wanted[i] = 0;
    },
    level(on) {
      shown = on;
    },
    under(world) {
      if (root === world) return;
      root = world;
      ctx.worlds.root(world).add(mesh);
    },
    breathe(dt) {
      const step = ctx.reducedMotion ? 1 : dt / MARK.collar.sink;
      phase += dt * MARK.collar.hertz * Math.PI * 2;
      if (phase > Math.PI * 2) phase -= Math.PI * 2;
      let live = 0;
      for (let i = 0; i < slots; i++) {
        const goal = wanted[i] && shown ? 1 : 0;
        const from = risen[i];
        if (from < goal) risen[i] = Math.min(1, from + step);
        else if (from > goal) risen[i] = Math.max(0, from - step);
        if (risen[i] > 0) live++;
        // A band is written while it moves: rising, sinking, or breathing where it stands.
        if (risen[i] !== from || (risen[i] > 0 && breathing[i] === 1 && !ctx.reducedMotion)) write(i, radiusOf(i), risen[i]);
      }
      if (warm > 0 && --warm === 0 && risen[0] === 0) write(0, 0, 0);
      mesh.visible = live > 0 || warm > 0;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      mesh.dispose();
    },
  };
}

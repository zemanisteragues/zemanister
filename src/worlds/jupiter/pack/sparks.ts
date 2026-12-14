/**
 * What a charge node looks like: a glowing disc three metres across on the plating, and over
 * it a column of light that is as tall as the node has time left, so its life can be read
 * from across the deck. Grounded, it goes out in a widening ring and a spray of sparks.
 *
 * Three instanced meshes for every node, ring and spark there is, drawn with the kit's own
 * glow and additive light (programs the world has already compiled). Nothing here allocates
 * once it is built.
 */
import * as THREE from 'three';
import type { GameContext } from '../../../types';
import { glow, holo } from '../../../world/materials';
import { Sculpt } from '../../../world/props';
import { TONE } from './layout';

const TAU = Math.PI * 2;
/** Radius of a node's disc, metres. */
export const NODE_RADIUS = 1.5;
/** Height of a fresh node's column, metres. */
const COLUMN = 5.2;
/** Seconds a node takes to come up, and a ring to go out. */
const POP = 0.16;
const RING = 0.42;
const RINGS = 6;
const SHARDS = 42;
const SHARDS_EACH = 7;

export interface NodeView {
  /**
   * Show node `slot` at (x, z): `left` is the share of its life it still has, `age` the
   * seconds since it came up.
   */
  show(slot: number, x: number, z: number, left: number, age: number): void;
  hide(slot: number): void;
  /** A node was grounded here: the ring, the sparks. `count` is how many went in this landing. */
  burst(x: number, z: number, count: number): void;
  /** A node ran out here: a dim ring, nothing more. */
  fizzle(x: number, z: number): void;
  hideAll(): void;
  update(dt: number): void;
  dispose(): void;
}

export function createNodeView(ctx: GameContext, parent: THREE.Object3D, slots: number): NodeView {
  const still = ctx.reducedMotion;
  const sparks = !still && ctx.quality.settings.detail >= 0.6;

  // The disc: a rim, six bars and a hub, flat on the deck.
  const disc = new Sculpt();
  disc.sector(1.3, NODE_RADIUS, 0, TAU, '#ffffff', 0);
  disc.sector(0, 0.4, 0, TAU, '#ffffff', 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    disc.sector(0.62, 1.12, a - 0.17, a + 0.17, '#ffffff', 0);
  }
  const discGeometry = disc.build();
  // The column: an open tube that fades out towards its top.
  const column = new Sculpt();
  column.cyl(1.34, 1.34, 1, 12, '#ffffff', { p: [0, 0.5, 0] }, true);
  column.fade((_x, y) => (1 - y) * (1 - y));
  const columnGeometry = column.build();
  const shardGeometry = new Sculpt().box(0.07, 0.34, 0.07, '#ffffff').build();

  // Pulled towards the eye: a disc five centimetres over the plating would flicker against it from afar.
  const discMaterial = glow('#ffffff', 1).clone();
  discMaterial.polygonOffset = true;
  discMaterial.polygonOffsetFactor = -4;
  discMaterial.polygonOffsetUnits = -8;
  const columnMaterial = holo('#ffffff', 0.34).clone();
  columnMaterial.vertexColors = true;

  const discs = new THREE.InstancedMesh(discGeometry, discMaterial, slots + RINGS);
  discs.name = 'jupiter-charge-nodes';
  const columns = new THREE.InstancedMesh(columnGeometry, columnMaterial, slots);
  columns.name = 'jupiter-charge-columns';
  const shards = new THREE.InstancedMesh(shardGeometry, discMaterial, SHARDS);
  shards.name = 'jupiter-sparks';
  // They come up anywhere on the floor: bounds worked out once would be wrong the next second.
  discs.frustumCulled = columns.frustumCulled = shards.frustumCulled = false;
  parent.add(discs, columns, shards);

  const matrix = new THREE.Matrix4();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const color = new THREE.Color();
  const cool = new THREE.Color(TONE.spark);
  const hot = new THREE.Color(TONE.sparkHot);
  const late = new THREE.Color(TONE.lamp);
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const axis = new THREE.Vector3();

  for (let i = 0; i < slots + RINGS; i++) {
    discs.setMatrixAt(i, zero);
    discs.setColorAt(i, cool);
  }
  for (let i = 0; i < slots; i++) {
    columns.setMatrixAt(i, zero);
    columns.setColorAt(i, cool);
  }
  for (let i = 0; i < SHARDS; i++) {
    shards.setMatrixAt(i, zero);
    shards.setColorAt(i, hot);
  }

  /** Rings: x, z, seconds left, strength. Sparks: position, velocity, seconds left. */
  const rings = new Float32Array(RINGS * 4);
  const flying = new Float32Array(SHARDS * 7);
  let nextRing = 0;
  let nextShard = 0;
  let seed = 7;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const ring = (x: number, z: number, strength: number): void => {
    const o = nextRing * 4;
    nextRing = (nextRing + 1) % RINGS;
    rings[o] = x;
    rings[o + 1] = z;
    rings[o + 2] = RING;
    rings[o + 3] = strength;
  };

  const touch = (): void => {
    discs.instanceMatrix.needsUpdate = true;
    columns.instanceMatrix.needsUpdate = true;
    if (discs.instanceColor) discs.instanceColor.needsUpdate = true;
    if (columns.instanceColor) columns.instanceColor.needsUpdate = true;
  };

  return {
    show(slot, x, z, left, age) {
      const up = still ? 1 : Math.min(1, age / POP);
      // The last fifth of its life it flickers towards the lamp colour: about to go.
      const ending = left < 0.25 ? 1 - left / 0.25 : 0;
      const beat = still ? 1 : 0.86 + 0.14 * Math.sin(age * (7 + 14 * ending));
      matrix.makeScale(up, 1, up).setPosition(x, 0.05, z);
      discs.setMatrixAt(slot, matrix);
      discs.setColorAt(slot, color.copy(cool).lerp(late, ending).multiplyScalar(1.5 * beat));
      matrix.makeScale(up, Math.max(0.25, COLUMN * left), up).setPosition(x, 0.05, z);
      columns.setMatrixAt(slot, matrix);
      columns.setColorAt(slot, color.copy(cool).lerp(late, ending));
      touch();
    },
    hide(slot) {
      discs.setMatrixAt(slot, zero);
      columns.setMatrixAt(slot, zero);
      touch();
    },
    burst(x, z, count) {
      ring(x, z, count > 1 ? 1.6 : 1.1);
      if (!sparks) return;
      for (let n = 0; n < SHARDS_EACH; n++) {
        const o = nextShard * 7;
        nextShard = (nextShard + 1) % SHARDS;
        const a = random() * TAU;
        const out = 2.5 + 4 * random();
        flying[o] = x + Math.cos(a) * 0.6;
        flying[o + 1] = 0.3;
        flying[o + 2] = z + Math.sin(a) * 0.6;
        flying[o + 3] = Math.cos(a) * out;
        // Thrown hard, and brought down hard: it weighs something here too.
        flying[o + 4] = 7 + 5 * random();
        flying[o + 5] = Math.sin(a) * out;
        flying[o + 6] = 0.55;
      }
    },
    fizzle(x, z) {
      ring(x, z, 0.35);
    },
    hideAll() {
      for (let i = 0; i < slots; i++) {
        discs.setMatrixAt(i, zero);
        columns.setMatrixAt(i, zero);
      }
      touch();
    },
    update(dt) {
      let any = false;
      for (let i = 0; i < RINGS; i++) {
        const o = i * 4;
        if (rings[o + 2] <= 0) continue;
        any = true;
        rings[o + 2] -= dt;
        const t = 1 - Math.max(0, rings[o + 2]) / RING;
        if (rings[o + 2] <= 0) {
          discs.setMatrixAt(slots + i, zero);
          continue;
        }
        const wide = still ? 1.15 : 1 + 0.9 * t;
        matrix.makeScale(wide, 1, wide).setPosition(rings[o], 0.07, rings[o + 1]);
        discs.setMatrixAt(slots + i, matrix);
        discs.setColorAt(slots + i, color.copy(hot).multiplyScalar(2.2 * rings[o + 3] * (1 - t) * (1 - t)));
      }
      if (any) {
        discs.instanceMatrix.needsUpdate = true;
        if (discs.instanceColor) discs.instanceColor.needsUpdate = true;
      }
      if (!sparks) return;
      let moved = false;
      for (let i = 0; i < SHARDS; i++) {
        const o = i * 7;
        if (flying[o + 6] <= 0) continue;
        moved = true;
        flying[o + 6] -= dt;
        flying[o + 4] -= 30 * dt;
        flying[o] += flying[o + 3] * dt;
        flying[o + 1] += flying[o + 4] * dt;
        flying[o + 2] += flying[o + 5] * dt;
        if (flying[o + 6] <= 0 || flying[o + 1] < 0) {
          flying[o + 6] = 0;
          shards.setMatrixAt(i, zero);
          continue;
        }
        // Drawn along the way it flies.
        axis.set(flying[o + 3], flying[o + 4], flying[o + 5]).normalize();
        quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, axis);
        const size = 0.6 + 1.4 * (flying[o + 6] / 0.55);
        matrix.compose(position.set(flying[o], flying[o + 1], flying[o + 2]), quaternion, scale.set(size, size, size));
        shards.setMatrixAt(i, matrix);
      }
      if (moved) shards.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      discs.removeFromParent();
      columns.removeFromParent();
      shards.removeFromParent();
      discs.dispose();
      columns.dispose();
      shards.dispose();
      discGeometry.dispose();
      columnGeometry.dispose();
      shardGeometry.dispose();
      discMaterial.dispose();
      columnMaterial.dispose();
    },
  };
}

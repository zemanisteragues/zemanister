/**
 * Loose things for the rover to knock about: broken-off crystal shards and the survey team's
 * marker pennants.
 *
 * Every one is a real body made with the kit's `spawnProp` (asleep until touched, with an
 * impact sound), but each kind is drawn together: the bodies drive invisible anchors and
 * instanced meshes copy the anchors' transforms whenever one of them has moved.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow, mat } from '../../materials';
import { spawnProp, type BodySpec, type ColliderSpec, type PropMeta } from '../../props';
import type { DynamicHandle, GameContext } from '../../../types';
import { MeshBuilder } from './build';

export interface LooseSet {
  object: THREE.Group;
  update(): void;
  reset(): void;
  dispose(): void;
}

interface LooseKind {
  name: string;
  /** Instanced meshes sharing one transform per item; all get `count` instances. */
  meshes: THREE.InstancedMesh[];
  colliders: ColliderSpec[];
  body: BodySpec;
  /** Places anchor `i` (position, rotation, scale) before its body is made. */
  pose(anchor: THREE.Object3D, i: number): void;
  count: number;
  dispose(): void;
}

const _m = new THREE.Matrix4();
const _c = new THREE.Color();

function createLooseSet(ctx: GameContext, kind: LooseKind): LooseSet {
  const object = new THREE.Group();
  object.name = kind.name;
  for (const mesh of kind.meshes) {
    // The instances wander wherever they are pushed; a bounding sphere would go stale.
    mesh.frustumCulled = false;
    object.add(mesh);
  }
  const anchors: THREE.Object3D[] = [];
  const handles: DynamicHandle[] = [];
  const seen = new Float32Array(kind.count * 7).fill(Number.NaN);
  for (let i = 0; i < kind.count; i++) {
    const anchor = new THREE.Object3D();
    anchor.userData.prop = { kind: kind.name, colliders: kind.colliders, body: kind.body, owned: [] } satisfies PropMeta;
    kind.pose(anchor, i);
    ctx.scene.add(anchor);
    handles.push(spawnProp(ctx, anchor));
    anchors.push(anchor);
  }

  const sync = (): void => {
    let moved = false;
    for (let i = 0; i < anchors.length; i++) {
      const p = anchors[i].position;
      const q = anchors[i].quaternion;
      const k = i * 7;
      if (seen[k] === p.x && seen[k + 1] === p.y && seen[k + 2] === p.z && seen[k + 3] === q.x && seen[k + 4] === q.y && seen[k + 5] === q.z && seen[k + 6] === q.w) continue;
      seen[k] = p.x;
      seen[k + 1] = p.y;
      seen[k + 2] = p.z;
      seen[k + 3] = q.x;
      seen[k + 4] = q.y;
      seen[k + 5] = q.z;
      seen[k + 6] = q.w;
      _m.compose(p, q, anchors[i].scale);
      for (let m = 0; m < kind.meshes.length; m++) kind.meshes[m].setMatrixAt(i, _m);
      moved = true;
    }
    if (moved) for (let m = 0; m < kind.meshes.length; m++) kind.meshes[m].instanceMatrix.needsUpdate = true;
  };
  sync();

  return {
    object,
    update: sync,
    reset() {
      for (const handle of handles) handle.reset();
    },
    dispose() {
      for (const handle of handles) {
        ctx.physics.remove(handle);
        handle.object.removeFromParent();
      }
      handles.length = anchors.length = 0;
      for (const mesh of kind.meshes) mesh.dispose();
      kind.dispose();
      object.removeFromParent();
    },
  };
}

/* ------------------------------------------------------------------ shards */

export interface ShardSpot {
  x: number;
  z: number;
  color: string;
  /** 1 is about 0.8 m long. */
  size: number;
  /** Lying on a face, or standing on its broken end (it topples at a touch). */
  pose: 'lying' | 'standing';
  yaw: number;
}

const SHARD_RADIUS = 0.17;
const SHARD_LENGTH = 0.8;

function lathe(profile: readonly (readonly [number, number])[]): THREE.BufferGeometry {
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 6);
  // Faces, not edges, towards ±Z: a shard on its side rests on a face.
  geometry.rotateY(Math.PI / 6);
  return geometry;
}

/** Broken-off crystal shards: a lit skin and a glowing heart, tinted per shard. They ring like glass. */
export function createLooseShards(ctx: GameContext, spots: readonly ShardSpot[]): LooseSet {
  const r = SHARD_RADIUS;
  const h = SHARD_LENGTH;
  const skinGeometry = lathe([[0.0005, 0], [r * 0.8, 0], [r, h * 0.45], [r * 0.68, h * 0.78], [0.0005, h]]);
  const heartGeometry = lathe([[0.0005, h * 0.08], [r * 0.4, h * 0.12], [r * 0.5, h * 0.45], [r * 0.3, h * 0.68], [0.0005, h * 0.84]]);
  const skin = new THREE.InstancedMesh(skinGeometry, mat('#ffffff', { transparent: true, opacity: 0.72, roughness: 0.25 }), spots.length);
  const heart = new THREE.InstancedMesh(heartGeometry, glow('#ffffff', 1), spots.length);
  skin.castShadow = true;
  spots.forEach((spot, i) => {
    skin.setColorAt(i, _c.set(spot.color));
    heart.setColorAt(i, _c.set(spot.color).multiplyScalar(1.7));
  });

  // Convex hull of the skin: both rings and the two ends.
  const hull: number[] = [0, 0, 0, 0, h, 0];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i / 6) * Math.PI * 2;
    hull.push(Math.sin(a) * r * 0.8, 0, Math.cos(a) * r * 0.8, Math.sin(a) * r, h * 0.45, Math.cos(a) * r, Math.sin(a) * r * 0.68, h * 0.78, Math.cos(a) * r * 0.68);
  }
  const apothem = r * Math.cos(Math.PI / 6);

  return createLooseSet(ctx, {
    name: 'loose-shards',
    meshes: [heart, skin],
    colliders: [{ shape: 'hull', points: hull, friction: 0.6 }],
    body: { mass: 3, friction: 0.6, restitution: 0.35, linearDamping: 0.18, angularDamping: 0.7, impact: 'metal' },
    count: spots.length,
    pose(anchor, i) {
      const spot = spots[i];
      const ground = ctx.terrain.heightAt(spot.x, spot.z);
      anchor.scale.setScalar(spot.size);
      if (spot.pose === 'lying') {
        anchor.position.set(spot.x, ground + apothem * spot.size + 0.015, spot.z);
        anchor.rotation.set(Math.PI / 2, spot.yaw, 0, 'YXZ');
      } else {
        anchor.position.set(spot.x, ground + 0.015, spot.z);
        anchor.rotation.set(0, spot.yaw, 0);
      }
    },
    dispose() {
      skinGeometry.dispose();
      heartGeometry.dispose();
    },
  });
}

/* ---------------------------------------------------------------- pennants */

export interface PennantSpot {
  x: number;
  z: number;
  color: string;
  yaw: number;
  /** Height of the stake in metres. */
  height: number;
}

/**
 * Survey pennants: a thin stake with a little triangular flag, the kind a field team leaves
 * next to everything it has measured. Loose, because a stake too thin to notice should never
 * be what stops a rover: they are simply knocked flat.
 */
export function createPennants(ctx: GameContext, spots: readonly PennantSpot[]): LooseSet {
  // Built 1 m tall and scaled per pennant. The instance colour tints the whole mesh, so only
  // the cloth is white; the stake and its foot are dark and stay dark under any tint.
  const builder = new MeshBuilder();
  builder.cyl(0.02, 0.026, 1, 5, PALETTE.trim, { p: [0, 0.5, 0] });
  builder.cyl(0.07, 0.085, 0.045, 6, PALETTE.trim, { p: [0, 0.0225, 0] });
  builder.fan(
    [
      [0, 0.97, 0],
      [0, 0.73, 0],
      [0.42, 0.85, 0],
    ],
    '#ffffff',
    { twoSided: true },
  );
  const geometry = builder.build();
  const material = mat('#ffffff').clone();
  material.vertexColors = true;
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  mesh.castShadow = true;
  spots.forEach((spot, i) => mesh.setColorAt(i, _c.set(spot.color)));

  return createLooseSet(ctx, {
    name: 'survey-pennants',
    meshes: [mesh],
    colliders: [
      { shape: 'cylinder', halfHeight: 0.5, radius: 0.03, at: [0, 0.5, 0] },
      { shape: 'cylinder', halfHeight: 0.0225, radius: 0.085, at: [0, 0.0225, 0] },
    ],
    body: { mass: 1.2, friction: 0.7, restitution: 0.2, linearDamping: 0.2, angularDamping: 0.8, impact: 'soft' },
    count: spots.length,
    pose(anchor, i) {
      const spot = spots[i];
      anchor.position.set(spot.x, ctx.terrain.heightAt(spot.x, spot.z) + 0.015, spot.z);
      anchor.rotation.set(0, spot.yaw, 0);
      anchor.scale.setScalar(spot.height);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  });
}

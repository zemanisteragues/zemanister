/**
 * Small pieces the Crystal Field is assembled from. Each one writes into the zone's shared
 * layers (see `Layers`), so none of them costs a draw call of its own.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../../config';
import { kitLod, makeRock, propMeta, type ColliderSpec } from '../../props';
import { MeshBuilder, crystalCoreGeometry, crystalGeometry, type CrystalShape, type V3 } from './build';

/** The merged layers of the zone. All are built in zone space (origin at the zone centre). */
export interface Layers {
  /** Lit, vertex-coloured, casts and receives shadows: rocks, housings, stands. */
  painted: MeshBuilder;
  /** Unlit HDR colour: leader lines, lamps, lenses. Blooms. */
  lines: MeshBuilder;
  /** Additive, vertex colour fades to black: pools of light on the ground, projector beams. */
  fx: MeshBuilder;
  /**
   * Never seen: a copy of every crystal that only casts the shadows. One mesh throws them all,
   * instead of every formation's skin costing its own draw in the shadow pass.
   */
  shade: MeshBuilder;
}

/** Where a crystal is written: its skin, its glowing heart and (optionally) the shadow layer. */
export interface CrystalLayers {
  shell: MeshBuilder;
  core: MeshBuilder;
  shade?: MeshBuilder;
}

const _q = new THREE.Quaternion();
const _qa = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _e = new THREE.Euler();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/**
 * Orientation of a crystal: spun about its own axis, then tipped `side` radians towards -X
 * and `forward` radians towards +Z.
 */
export function leanQuaternion(side: number, forward: number, twist: number): THREE.Quaternion {
  return new THREE.Quaternion()
    .setFromAxisAngle(X, forward)
    .multiply(_qa.setFromAxisAngle(Z, side))
    .multiply(_q.setFromAxisAngle(Y, twist));
}

export interface CrystalPlacement extends CrystalShape {
  /** Foot of the crystal in the frame of the builders. */
  at: V3;
  q: THREE.Quaternion;
}

/** Add one crystal and, if asked, report where its tip ends up. */
export function addCrystal(target: CrystalLayers, crystal: CrystalPlacement, tip?: THREE.Vector3): void {
  const xf = { p: crystal.at, q: crystal.q };
  if (target.shade) target.shade.add(crystalGeometry(crystal), '#ffffff', xf);
  target.shell.add(crystalGeometry(crystal), '#ffffff', xf);
  target.core.add(crystalCoreGeometry(crystal), '#ffffff', xf);
  if (tip) {
    const shift = crystal.tip ?? [0, 0];
    tip.set(shift[0] * crystal.radius, crystal.height, shift[1] * crystal.radius).applyQuaternion(crystal.q);
    tip.set(tip.x + crystal.at[0], tip.y + crystal.at[1], tip.z + crystal.at[2]);
  }
}

/** A leaning cylinder that wraps a crystal: what the rover bumps into. */
export function crystalCollider(crystal: CrystalPlacement, grow = 0.03): ColliderSpec {
  const half = crystal.height * 0.45;
  _v.set(0, half, 0).applyQuaternion(crystal.q);
  _e.setFromQuaternion(crystal.q, 'XYZ');
  return {
    shape: 'cylinder',
    halfHeight: half,
    radius: crystal.radius * 0.9 + grow,
    at: [crystal.at[0] + _v.x, crystal.at[1] + _v.y, crystal.at[2] + _v.z],
    rot: [_e.x, _e.y, _e.z],
  };
}

/** Below full detail, a stone of this radius or less that nothing can bump into is drawn with a quarter of its facets, metres. */
const PEBBLE = 0.45;

/**
 * A kit rock with a quarter of its facets: the same rock, by the corners it began with. The
 * kit makes a rock of twenty faces, cuts each into four and moves every corner in or out; the
 * twenty faces between the corners that were there before the cut are this stone, each in the
 * mean colour of its four. The kit's geometry is non-indexed, twelve corners a face, the
 * face's own three at 2, 6 and 10 (the order three cuts a face in). Null for a geometry that
 * is not laid out so: the caller then draws the rock whole.
 */
function quarterRock(full: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const position = full.getAttribute('position');
  const color = full.getAttribute('color');
  if (full.getIndex() || !color || position.count !== 240) return null;
  const positions = new Float32Array(180);
  const normals = new Float32Array(180);
  const colors = new Float32Array(180);
  for (let face = 0; face < 20; face++) {
    const from = face * 12;
    let r = 0;
    let g = 0;
    let b = 0;
    // Each small face is one colour: its first corner says which.
    for (let k = 0; k < 12; k += 3) {
      r += color.getX(from + k) / 4;
      g += color.getY(from + k) / 4;
      b += color.getZ(from + k) / 4;
    }
    _a.fromBufferAttribute(position, from + 2);
    _b.fromBufferAttribute(position, from + 6);
    _c.fromBufferAttribute(position, from + 10);
    _v.subVectors(_b, _a).cross(_n.subVectors(_c, _a)).normalize();
    const corners = [_a, _b, _c];
    for (let k = 0; k < 3; k++) {
      const o = (face * 3 + k) * 3;
      positions[o] = corners[k].x;
      positions[o + 1] = corners[k].y;
      positions[o + 2] = corners[k].z;
      normals[o] = _v.x;
      normals[o + 1] = _v.y;
      normals[o + 2] = _v.z;
      colors[o] = r;
      colors[o + 1] = g;
      colors[o + 2] = b;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * One of the kit's rocks, merged into the painted layer. With `colliders` it also gets the
 * kit's collider for a rock of that size standing still, moved to where the rock stands.
 *
 * A pebble (no collider, `PEBBLE` or smaller) is written with a quarter of its facets on the
 * tiers below full detail: at that size the difference is a few pixels from the nearest the
 * rover gets, and at eighty triangles apiece, drawn again in the shadow pass, the 47 of them
 * were more than a third of the field's painted layer at medium detail (3,760 of 10,275; now
 * 940 of 7,455). A rock that is solid is always the kit's whole rock: its collider is that
 * rock's hull. Reckoned, not driven.
 */
export function addRock(painted: MeshBuilder, colliders: ColliderSpec[] | null, seed: number, at: V3, yaw: number, scale: number): void {
  const rock = makeRock({ size: scale, seed });
  const mesh = rock.children[0] as THREE.Mesh;
  const pebble = colliders === null && scale <= PEBBLE && kitLod() < 2 ? quarterRock(mesh.geometry) : null;
  // A pebble's geometry was made here and is consumed. The kit shares the whole rock's between all rocks of a shape: copy from it, never consume it.
  if (pebble) painted.add(pebble, null, { p: at, r: [0, yaw, 0], s: scale });
  else painted.add(mesh.geometry, null, { p: at, r: [0, yaw, 0], s: scale }, 1, true);
  const meta = propMeta(rock);
  const hull = (meta?.fixed ?? meta?.colliders)?.[0];
  if (colliders && hull && hull.shape === 'hull') {
    const points = new Float32Array(hull.points.length);
    for (let i = 0; i < points.length; i += 3) {
      _v.set(hull.points[i], hull.points[i + 1], hull.points[i + 2]).applyAxisAngle(Y, yaw);
      points[i] = _v.x + at[0];
      points[i + 1] = _v.y + at[1];
      points[i + 2] = _v.z + at[2];
    }
    colliders.push({ shape: 'hull', points });
  }
}

/** Soft pool of coloured light on the ground (additive layer), brightest in the middle. */
export function addPool(fx: MeshBuilder, at: V3, radius: number, color: string, strength: number, stretch = 1): void {
  const steps = 18;
  // Two rings approximate a quadratic falloff, so the pool has no visible rim.
  const mid = 0.42;
  const dim = (1 - mid) ** 2;
  const point = (a: number, k: number): V3 => [at[0] + Math.sin(a) * radius * stretch * k, at[1], at[2] + Math.cos(a) * radius * k];
  for (let i = 0; i < steps; i++) {
    const a0 = (i / steps) * Math.PI * 2;
    const a1 = ((i + 1) / steps) * Math.PI * 2;
    fx.fan([[at[0], at[1], at[2]], point(a0, mid), point(a1, mid)], color, { gain: strength, shade: [1, dim, dim] });
    fx.fan([point(a0, mid), point(a0, 1), point(a1, 1), point(a1, mid)], color, { gain: strength, shade: [dim, 0, 0, dim] });
  }
}

/** A dark crust the crystals grew out of: an irregular patch a hair above the regolith. */
export function addCrust(painted: MeshBuilder, at: V3, radiusX: number, radiusZ: number, rand: () => number, color: string = PALETTE.groundDark): void {
  const corners = 11;
  const rim: V3[] = [];
  for (let i = 0; i < corners; i++) {
    const a = (i / corners) * Math.PI * 2 + (rand() - 0.5) * 0.3;
    const k = 0.82 + rand() * 0.3;
    rim.push([at[0] + Math.sin(a) * radiusX * k, at[1], at[2] + Math.cos(a) * radiusZ * k]);
  }
  painted.fan([[at[0], at[1], at[2]], ...rim, rim[0]], color);
}

/**
 * A scanner tripod in numbers. Heights are above its foot. The collider that stands for it is
 * an upright cylinder; rammed, everything above `stump` (the battery pack and the foot pads
 * stay) falls as one body, inside a box `reach` either way and `top` high.
 */
export const TRIPOD = { halfHeight: 0.8, radius: 0.42, splay: 0.62, hub: 1.18, head: 1.42, stump: 0.235, top: 2.2, reach: 0.72 } as const;

/** Bearing of leg `i` of a tripod that looks along `yaw`. */
const legBearing = (yaw: number, i: number): number => yaw + Math.PI / 3 + (i * Math.PI * 2) / 3;

/**
 * Scanner tripod: three splayed legs, an instrument head with a lens that looks along `yaw`
 * (heading convention: 0 faces -Z) tilted up by `pitch`, and a battery pack at its feet.
 * Returns the lens position so a beam can start there. It has no collider of its own: whoever
 * stands it makes one from `TRIPOD`.
 */
export function addTripod(layers: Layers, at: V3, yaw: number, pitch: number, lens: THREE.Vector3): void {
  const { painted, lines } = layers;
  const [x, y, z] = at;
  const hub: V3 = [x, y + TRIPOD.hub, z];
  for (let i = 0; i < 3; i++) {
    const a = legBearing(yaw, i);
    const foot: V3 = [x - Math.sin(a) * TRIPOD.splay, y, z - Math.cos(a) * TRIPOD.splay];
    painted.beam(foot, hub, 0.05, PALETTE.trimLight);
    painted.box(0.14, 0.04, 0.14, PALETTE.trim, { p: [foot[0], y + 0.02, foot[2]], r: [0, a, 0] });
  }
  painted.cyl(0.09, 0.11, 0.12, 6, PALETTE.trim, { p: [x, y + 1.2, z] });
  const q = new THREE.Quaternion().setFromEuler(_e.set(pitch, yaw, 0, 'YXZ'));
  const part = (px: number, py: number, pz: number): V3 => {
    _v.set(px, py, pz).applyQuaternion(q);
    return [x + _v.x, y + TRIPOD.head + _v.y, z + _v.z];
  };
  painted.box(0.34, 0.28, 0.5, PALETTE.hull, { p: part(0, 0, 0), q });
  painted.box(0.36, 0.08, 0.2, PALETTE.accent, { p: part(0, 0.02, 0.08), q });
  painted.box(0.22, 0.22, 0.1, PALETTE.trim, { p: part(0, 0, -0.29), q });
  painted.box(0.1, 0.06, 0.3, PALETTE.trim, { p: part(0, 0.17, 0.02), q });
  painted.cyl(0.008, 0.012, 0.42, 4, PALETTE.trim, { p: part(0.12, 0.34, 0.18), q });
  lines.box(0.14, 0.14, 0.04, PALETTE.accent2, { p: part(0, 0, -0.345), q }, 1.7);
  lines.box(0.05, 0.05, 0.02, PALETTE.accent, { p: part(-0.1, 0.06, 0.255), q }, 1.6);
  // Battery pack, wrapped in foil, with its cable up to the head.
  const side = yaw + Math.PI / 2;
  const bx = x - Math.sin(side) * 0.1;
  const bz = z - Math.cos(side) * 0.1;
  painted.box(0.3, 0.2, 0.22, PALETTE.foil, { p: [bx, y + 0.1, bz], r: [0, yaw, 0] });
  painted.box(0.32, 0.03, 0.24, PALETTE.trim, { p: [bx, y + 0.215, bz], r: [0, yaw, 0] });
  painted.beam([bx, y + 0.22, bz], [x, y + 1.14, z], 0.022, PALETTE.trim);
  _v.set(0, 0, -0.37).applyQuaternion(q);
  lens.set(x + _v.x, y + TRIPOD.head + _v.y, z + _v.z);
}

/**
 * The shapes of a tripod as it falls: its three legs and its head, so that it lies on the
 * ground the way a knocked-over tripod does, on two legs and its head. It must not be able to
 * stand, or one knocked gently is pushed along upright in front of the rover: the legs' shapes
 * stop where the tripod is cut from its feet (`stump`), and a spike down the middle reaches
 * the ground in their place. On that alone it always goes over, and lying down the spike is
 * clear of the ground. In the tripod's own space with the world's axes, heights measured from
 * `middle` metres above its foot.
 */
export function tripodShapes(R: typeof RAPIER, yaw: number, pitch: number, middle: number): RAPIER.ColliderDesc[] {
  const shapes: RAPIER.ColliderDesc[] = [];
  const length = Math.hypot(TRIPOD.splay, TRIPOD.hub);
  // The part of each leg above the cut, as a share of the leg; and how far up the leg its middle is.
  const kept = 1 - TRIPOD.stump / TRIPOD.hub;
  const at = 1 - kept / 2;
  for (let i = 0; i < 3; i++) {
    const a = legBearing(yaw, i);
    // From the foot up to the hub.
    _v.set(Math.sin(a) * TRIPOD.splay, TRIPOD.hub, Math.cos(a) * TRIPOD.splay).normalize();
    _q.setFromUnitVectors(Y, _v);
    shapes.push(
      R.ColliderDesc.cuboid(0.03, (length * kept) / 2, 0.03)
        .setTranslation(-Math.sin(a) * TRIPOD.splay * (1 - at), TRIPOD.hub * at - middle, -Math.cos(a) * TRIPOD.splay * (1 - at))
        .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }),
    );
  }
  shapes.push(R.ColliderDesc.cuboid(0.03, TRIPOD.hub / 2 - 0.01, 0.03).setTranslation(0, TRIPOD.hub / 2 + 0.01 - middle, 0));
  _q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ'));
  shapes.push(R.ColliderDesc.cuboid(0.17, 0.14, 0.27).setTranslation(0, TRIPOD.head - middle, 0).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }));
  return shapes;
}

/** A thin beam of scanner light between two points: two crossed additive blades. */
export function addScanBeam(fx: MeshBuilder, from: THREE.Vector3, to: THREE.Vector3, color: string, width = 0.09): void {
  const dir = _v.subVectors(to, from).normalize();
  const side = new THREE.Vector3().crossVectors(dir, Y).normalize().multiplyScalar(width / 2);
  const up = new THREE.Vector3().crossVectors(side, dir).normalize().multiplyScalar(width / 2);
  for (const off of [side, up]) {
    fx.fan(
      [
        [from.x - off.x, from.y - off.y, from.z - off.z],
        [from.x + off.x, from.y + off.y, from.z + off.z],
        [to.x + off.x, to.y + off.y, to.z + off.z],
        [to.x - off.x, to.y - off.y, to.z - off.z],
      ],
      color,
      { gain: 0.8, shade: [1, 1, 0.5, 0.5] },
    );
  }
}

/** Road stud like the ones along the tracks: a dark case with a small lamp, flat enough to drive over. */
export function addStud(layers: Layers, at: V3, yaw: number, color: string): void {
  layers.painted.box(0.34, 0.06, 0.2, PALETTE.trim, { p: [at[0], at[1] + 0.03, at[2]], r: [0, yaw, 0] });
  layers.lines.box(0.2, 0.03, 0.09, color, { p: [at[0], at[1] + 0.07, at[2]], r: [0, yaw, 0] }, 1.7);
}

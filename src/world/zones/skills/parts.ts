/**
 * Small pieces the Crystal Field is assembled from. Each one writes into the zone's shared
 * layers (see `Layers`), so none of them costs a draw call of its own.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { makeRock, propMeta, type ColliderSpec } from '../../props';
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

/**
 * One of the kit's rocks, merged into the painted layer. With `colliders` it also gets the
 * kit's collider for a rock of that size standing still, moved to where the rock stands.
 */
export function addRock(painted: MeshBuilder, colliders: ColliderSpec[] | null, seed: number, at: V3, yaw: number, scale: number): void {
  const rock = makeRock({ size: scale, seed });
  const mesh = rock.children[0] as THREE.Mesh;
  // The kit shares this geometry between all rocks of a shape: copy from it, never consume it.
  painted.add(mesh.geometry, null, { p: at, r: [0, yaw, 0], s: scale }, 1, true);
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
 * Scanner tripod: three splayed legs, an instrument head with a lens that looks along `yaw`
 * (heading convention: 0 faces -Z) tilted up by `pitch`, and a battery pack at its feet.
 * Returns the lens position so a beam can start there.
 */
export function addTripod(layers: Layers, colliders: ColliderSpec[], at: V3, yaw: number, pitch: number, lens: THREE.Vector3): void {
  const { painted, lines } = layers;
  const [x, y, z] = at;
  const hub: V3 = [x, y + 1.18, z];
  for (let i = 0; i < 3; i++) {
    const a = yaw + Math.PI / 3 + (i * Math.PI * 2) / 3;
    const foot: V3 = [x - Math.sin(a) * 0.62, y, z - Math.cos(a) * 0.62];
    painted.beam(foot, hub, 0.05, PALETTE.trimLight);
    painted.box(0.14, 0.04, 0.14, PALETTE.trim, { p: [foot[0], y + 0.02, foot[2]], r: [0, a, 0] });
  }
  painted.cyl(0.09, 0.11, 0.12, 6, PALETTE.trim, { p: [x, y + 1.2, z] });
  const q = new THREE.Quaternion().setFromEuler(_e.set(pitch, yaw, 0, 'YXZ'));
  const part = (px: number, py: number, pz: number): V3 => {
    _v.set(px, py, pz).applyQuaternion(q);
    return [x + _v.x, y + 1.42 + _v.y, z + _v.z];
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
  lens.set(x + _v.x, y + 1.42 + _v.y, z + _v.z);
  colliders.push({ shape: 'cylinder', halfHeight: 0.8, radius: 0.42, at: [x, y + 0.8, z] });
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

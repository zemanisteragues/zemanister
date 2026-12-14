/**
 * One people on one world, drawn: every individual's body in one instanced mesh, every limb in
 * a second, the ornaments that swing in a third, and what glows in a fourth that borrows the
 * matrices of the body (or of the ornament). So a people costs two to four draw calls however
 * many of them there are, plus one in the shadow pass (only the bodies cast).
 *
 * The meshes use the kit's own paint and glow materials, instanced and without instance
 * colour: the variants every world already has compiled. A herd is created with its world, so
 * that whatever a world still has to compile is compiled while it loads.
 *
 * `write` turns a pose (where it stands, which way it faces, how far into its stride it is,
 * what it is doing) into the matrices of one individual: the gait lives here.
 */
import * as THREE from 'three';
import { glow } from '../../materials';
import { paintMaterial } from '../../props';
import type { BuiltSpecies } from './parts';

/** What one individual looks like this frame. The band fills one in and hands it to `Herd.write`; nothing is kept. */
export interface Pose {
  /** Where its feet are: on the ground at (x, z), `y` the ground's height. */
  x: number;
  y: number;
  z: number;
  /** Which way its face points (heading convention of types.ts). */
  heading: number;
  /** Its own size, a factor on the people's. */
  scale: number;
  /** Seconds, for what moves while it stands, and its own offset into every cycle. */
  time: number;
  phase: number;
  /** How far into its stride it is, in strides (the fraction is what counts). */
  stride: number;
  /** 0 standing … 1 strolling; above 1 it hurries. */
  pace: number;
  /** A roller's turn about its own axle, radians. */
  spin: number;
  /** What it is doing where it stands (`ACT`), and how far into the attitude it has settled, 0 … 1. */
  act: number;
  settle: number;
  /** Greeting the rover, 0 … 1. */
  wave: number;
  /** Shrinking from it, 0 … 1. */
  duck: number;
  /** Gone below: 0 above ground … 1 wholly inside its burrow. */
  sink: number;
  /** Metres lifted clear of the ground (a startled jump). */
  rise: number;
}

/** What an individual does at a spot. The attitudes are the herd's; who does what when is the band's. */
export const ACT = { none: 0, tend: 1, mend: 2, rest: 3, gaze: 4, chat: 5 } as const;

export function blankPose(): Pose {
  return { x: 0, y: 0, z: 0, heading: 0, scale: 1, time: 0, phase: 0, stride: 0, pace: 0, spin: 0, act: 0, settle: 0, wave: 0, duck: 0, sink: 0, rise: 0 };
}

export interface Herd {
  readonly species: BuiltSpecies;
  readonly capacity: number;
  /** Individuals alive in it. */
  readonly count: number;
  /** The instanced meshes, for counting draw calls. */
  readonly meshes: readonly THREE.InstancedMesh[];
  /**
   * A slot for one more individual, or -1 when the herd is full. `home` is the disc it will
   * stay inside (centre, ground height, radius): the herd's bounds are kept from those.
   */
  take(homeX: number, homeY: number, homeZ: number, range: number): number;
  give(slot: number): void;
  write(slot: number, pose: Pose): void;
  /** Send what `write` changed to the GPU. Once a frame, after the last write; free when nothing was written. */
  flush(): void;
  dispose(): void;
}

const TAU = Math.PI * 2;

/** How far a kite on its line swings to either side of where it stands, metres; a slitherer, as a share of its height. */
const DRIFT_SWAY = 0.28;
const SLITHER_SWAY = 0.1;

/** How far its gait carries the drawn body to the side of where it stands, metres: what keeps clear of it allows for that. */
export function gaitSway(species: BuiltSpecies): number {
  const kind = species.def.gait.kind;
  return kind === 'drift' ? DRIFT_SWAY : kind === 'slither' ? species.h * SLITHER_SWAY : 0;
}

const _body = new THREE.Matrix4();
const _local = new THREE.Matrix4();
const _turn = new THREE.Matrix4();
const _world = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function rotation(axis: 0 | 1 | 2, angle: number): THREE.Matrix4 {
  if (axis === 0) return _turn.makeRotationX(angle);
  if (axis === 1) return _turn.makeRotationY(angle);
  return _turn.makeRotationZ(angle);
}

export function createHerd(parent: THREE.Object3D, species: BuiltSpecies, capacity: number, reducedMotion: boolean, shadow = true): Herd {
  const def = species.def;
  const limbs = species.mounts.length;
  const name = `beings:${def.id}`;
  const paint = paintMaterial();
  const meshes: THREE.InstancedMesh[] = [];

  const make = (geometry: THREE.BufferGeometry, material: THREE.Material, size: number, part: string, cast: boolean): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, size));
    mesh.name = `${name}:${part}`;
    mesh.count = 0;
    mesh.castShadow = cast;
    mesh.receiveShadow = material === paint;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.visible = false;
    parent.add(mesh);
    meshes.push(mesh);
    return mesh;
  };

  const body = make(species.body, paint, capacity, 'body', shadow);
  const limb = species.limb ? make(species.limb, paint, capacity * limbs, 'limb', false) : null;
  const ornament = species.ornament ? make(species.ornament, paint, capacity, 'ornament', false) : null;
  let lit: THREE.InstancedMesh | null = null;
  if (species.glow) {
    lit = make(species.glow, glow(species.colors.glow, 1.6), capacity, 'glow', false);
    // The glowing parts ride the body or the ornament: one set of matrices for both.
    lit.instanceMatrix = species.glowOn === 'ornament' && ornament ? ornament.instanceMatrix : body.instanceMatrix;
  }

  // Everything of the herd stays inside one sphere, kept from the homes of its members.
  const sphere = new THREE.Sphere(new THREE.Vector3(), 0);
  for (const mesh of meshes) mesh.boundingSphere = sphere;
  const homes = new Float32Array(capacity * 4);
  const used = new Uint8Array(capacity);
  let count = 0;
  let high = 0;
  let dirty = false;

  /** Per mount: the body's own x axis, seen from the limb's resting frame (what it streams back about). */
  const trailAxes = species.mounts.map((mount) => {
    const inverse = new THREE.Matrix4().extractRotation(mount.rest).invert();
    return new THREE.Vector3(1, 0, 0).applyMatrix4(inverse).normalize();
  });

  const bodyArray = body.instanceMatrix.array as Float32Array;
  const limbArray = limb ? (limb.instanceMatrix.array as Float32Array) : null;
  const ornamentArray = ornament ? (ornament.instanceMatrix.array as Float32Array) : null;

  function hide(slot: number): void {
    ZERO.toArray(bodyArray, slot * 16);
    if (limbArray) for (let i = 0; i < limbs; i++) ZERO.toArray(limbArray, (slot * limbs + i) * 16);
    if (ornamentArray) ZERO.toArray(ornamentArray, slot * 16);
    dirty = true;
  }

  function rebound(): void {
    let n = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < capacity; i++) {
      if (!used[i]) continue;
      cx += homes[i * 4];
      cy += homes[i * 4 + 1];
      cz += homes[i * 4 + 2];
      n++;
    }
    if (n === 0) {
      sphere.radius = 0;
    } else {
      sphere.center.set(cx / n, cy / n, cz / n);
      let radius = 0;
      for (let i = 0; i < capacity; i++) {
        if (!used[i]) continue;
        const reach = Math.hypot(homes[i * 4] - sphere.center.x, homes[i * 4 + 1] - sphere.center.y, homes[i * 4 + 2] - sphere.center.z) + homes[i * 4 + 3];
        if (reach > radius) radius = reach;
      }
      // Room for the tallest of them, a jump and a swinging lantern.
      sphere.radius = radius + species.top + 3;
    }
    high = 0;
    for (let i = capacity - 1; i >= 0; i--) {
      if (used[i]) {
        high = i + 1;
        break;
      }
    }
    body.count = high;
    if (limb) limb.count = high * limbs;
    if (ornament) ornament.count = high;
    if (lit) lit.count = high;
    for (const mesh of meshes) mesh.visible = n > 0;
  }

  const gait = def.gait.kind;
  const h = species.h;
  const hopHeight = def.gait.hop ?? h * 0.45;
  const calm = reducedMotion ? 0.35 : 1;
  /** What stands taller than the depth a body sinks to (a lamp on a stalk), with a little to spare: it goes below too. */
  const crownOver = Math.max(0, species.top - species.lift - h * 1.25 + 0.12);

  function write(slot: number, pose: Pose): void {
    const scale = pose.scale;
    const t = pose.time;
    const phase = pose.phase;
    const pace = pose.pace;
    const walk = pace > 1 ? 1 : pace;
    const cycle = pose.stride * TAU;
    const settle = pose.settle;
    const act = pose.act;

    let lift = species.lift;
    let up = 0;
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    let side = 0;
    let stretch = 1 + Math.sin(t * 1.7 + phase) * 0.018;
    let legsFold = 0;
    let flap = 1;

    if (gait === 'waddle') {
      roll = Math.sin(cycle) * 0.13 * walk;
      up = Math.abs(Math.sin(cycle)) * 0.035 * h * walk;
    } else if (gait === 'hop') {
      const u = pose.stride - Math.floor(pose.stride);
      const air = 4 * u * (1 - u);
      const landing = Math.max(0, 1 - 5 * Math.min(u, 1 - u));
      up = hopHeight * air * walk;
      stretch *= 1 + (0.1 * air - 0.2 * landing) * walk * calm;
      pitch = (0.5 - u) * 0.3 * walk;
      legsFold = -0.7 * air * walk;
    } else if (gait === 'glide') {
      up = Math.sin(t * 1.3 + phase) * 0.07 * h * calm;
      pitch = 0.2 * Math.min(1.5, pace);
    } else if (gait === 'roll') {
      // Handled below: the body turns about its middle, not about its underside.
    } else if (gait === 'slither') {
      yaw = Math.sin(cycle) * 0.32 * walk;
      side = Math.cos(cycle) * SLITHER_SWAY * h * walk;
    } else {
      // drift: a kite on its line.
      up = Math.sin(t * 0.9 + phase) * 0.16 * h * calm;
      side = Math.sin(t * 0.6 + phase) * DRIFT_SWAY * calm;
      roll = Math.cos(t * 0.6 + phase) * 0.16 * calm;
      pitch = -0.16 + 0.22 * Math.min(1.5, pace);
    }

    // What it is doing where it stands.
    if (settle > 0) {
      if (act === 1) {
        pitch += 0.34 * settle;
        up += Math.sin(t * 2.2 + phase) * 0.03 * h * settle;
      } else if (act === 2) {
        pitch += (0.2 + 0.13 * Math.sin(t * 9 + phase) * calm) * settle;
      } else if (act === 3) {
        lift *= 1 - 0.62 * settle;
        legsFold += 1.15 * settle;
        stretch *= 1 - 0.05 * settle;
      } else if (act === 4) {
        pitch -= 0.34 * settle;
      } else if (act === 5) {
        up += Math.abs(Math.sin(t * 4.6 + phase)) * 0.035 * h * settle * calm;
        roll += Math.sin(t * 2.4 + phase) * 0.07 * settle;
      }
    }

    // The rover: a greeting, or a flinch.
    const wave = pose.wave;
    if (wave > 0) {
      roll += Math.sin(t * 9.5 + phase) * 0.16 * wave * calm;
      up += Math.abs(Math.sin(t * 9.5 + phase)) * 0.05 * h * wave * calm;
      flap += 1.6 * wave;
    }
    const duck = pose.duck;
    let wide = 1;
    if (duck > 0) {
      lift *= 1 - 0.7 * duck;
      stretch *= 1 - 0.38 * duck;
      wide += 0.14 * duck;
      legsFold += 0.9 * duck;
    }
    const sink = pose.sink;
    let below = 0;
    if (sink > 0) {
      below = (lift + h * 1.25) * sink;
      // Wholly inside is all of it: its crown follows over the second half of the way down,
      // so one that only looks out of its burrow stands as high as it did.
      if (sink > 0.5) below += crownOver * (sink - 0.5) * 2;
    }

    const heading = pose.heading + yaw;
    const sy = scale * stretch;
    // Squashed flat it spreads, stretched tall it thins: the same amount of being either way.
    const sxz = (scale * wide) / Math.sqrt(Math.min(1.4, Math.max(0.6, stretch)));
    let px = pose.x;
    let pz = pose.z;
    if (side !== 0) {
      // To its own right: (cos h, 0, -sin h).
      px += Math.cos(pose.heading) * side;
      pz -= Math.sin(pose.heading) * side;
    }
    const py = pose.y + (lift + up) * scale + pose.rise - below * scale;

    // `pitch` leans it forward: the crown goes towards -z of its own space, a turn about x the negative way.
    if (gait === 'roll') {
      _q.setFromEuler(_e.set(-pose.spin - pitch, heading, roll));
      const centre = h * 0.5 * sy;
      _v.set(0, centre, 0).applyQuaternion(_q);
      _p.set(px - _v.x, py + centre - _v.y, pz - _v.z);
    } else {
      _q.setFromEuler(_e.set(-pitch, heading, roll));
      _p.set(px, py, pz);
    }
    _body.compose(_p, _q, _s.set(sxz, sy, sxz));
    _body.toArray(bodyArray, slot * 16);

    if (limbArray) {
      // A hopper keeps its legs together; everyone else's swing with the stride.
      const swing = gait === 'hop' ? 0 : Math.min(1.3, pace);
      const trailing = Math.min(1.4, pace);
      for (let i = 0; i < limbs; i++) {
        const mount = species.mounts[i];
        let angle: number;
        if (species.walks) {
          // Things it walks on: they swing with the stride, stand still when it does, and fold when it sits or flies.
          angle = Math.sin(cycle + mount.phase * TAU) * mount.amp * swing + (mount.axis === 0 ? legsFold : 0);
        } else {
          // Things that hang or fly: they keep moving while it stands.
          angle = Math.sin(t * 1.6 * flap + phase + mount.phase * TAU) * mount.amp * (0.55 + 0.45 * walk) * (flap > 1 ? 1 + 0.5 * wave : 1) * calm;
        }
        _local.copy(mount.rest);
        if (mount.trail !== 0 && trailing > 0.02) _local.multiply(_turn.makeRotationAxis(trailAxes[i], -mount.trail * trailing));
        _local.multiply(rotation(mount.axis, angle));
        _world.multiplyMatrices(_body, _local).toArray(limbArray, (slot * limbs + i) * 16);
      }
    }

    if (ornamentArray && species.ornamentRest) {
      const sway = species.sway * calm;
      // A hanging thing streams back towards +z of the body: a turn about x the negative way.
      const fore = (Math.sin(t * 2.1 + phase) * 0.1 + Math.sin(cycle * 2) * 0.14 * walk + Math.sin(t * 11 + phase) * 0.3 * wave) * sway - species.ornamentTrail * Math.min(1.3, pace);
      const across = Math.cos(t * 1.7 + phase) * 0.09 * sway;
      _local.copy(species.ornamentRest).multiply(_turn.makeRotationX(fore)).multiply(_turn.makeRotationZ(across));
      _world.multiplyMatrices(_body, _local).toArray(ornamentArray, slot * 16);
    }
    dirty = true;
  }

  return {
    species,
    capacity,
    get count() {
      return count;
    },
    meshes,
    take(homeX, homeY, homeZ, range) {
      for (let i = 0; i < capacity; i++) {
        if (used[i]) continue;
        used[i] = 1;
        homes[i * 4] = homeX;
        homes[i * 4 + 1] = homeY;
        homes[i * 4 + 2] = homeZ;
        homes[i * 4 + 3] = range;
        count++;
        hide(i);
        rebound();
        return i;
      }
      return -1;
    },
    give(slot) {
      if (slot < 0 || slot >= capacity || !used[slot]) return;
      used[slot] = 0;
      count--;
      hide(slot);
      rebound();
    },
    write,
    flush() {
      if (!dirty) return;
      dirty = false;
      body.instanceMatrix.needsUpdate = true;
      if (limb) limb.instanceMatrix.needsUpdate = true;
      if (ornament) ornament.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.removeFromParent();
        // Geometry is the species'; the materials are the kit's shared ones.
        mesh.dispose();
      }
      meshes.length = 0;
    },
  };
}

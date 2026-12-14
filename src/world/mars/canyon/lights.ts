/**
 * Everything that glows along the canyon run. The canyon lies in shadow under a low sun and no
 * lamp here is a real light: the line is read from self-lit studs along the track, lanterns
 * hung from the walls with a pool of warm light under each, the checkpoints, and the two boost
 * refills.
 *
 *   GateLights   the checkpoints: a strip on the ground between two beams, and a sheet of light
 *                in whichever is next (three draw calls for all of them)
 *   BoostPads    the refills (one draw call)
 *   Pools        the light under the lanterns (one draw call)
 *   studs, lantern, taper   static parts, sculpted into the site's merged meshes
 */
import * as THREE from 'three';
import { HoloMaterial, holo } from '../../materials';
import { GATES, headingOf, lineAt, poseAt, type Line, type Pose } from './course';
import { TINT, tilted, type Site } from './site';

const _pose: Pose = { x: 0, z: 0, tx: 0, tz: 1 };
const _next: Pose = { x: 0, z: 0, tx: 0, tz: 1 };

/* ------------------------------------------------------------------- gates */

export type GateState = 'idle' | 'next' | 'passed' | 'ahead';

export const GATE_LINES: readonly Line[] = GATES.map((gate) => lineAt(gate.s));

const ROD_HEIGHT = 3.1;
/** Radius of a beam at the ground and at its tip, and how much of what is behind it shows through. */
const ROD_FOOT = 0.07;
const ROD_TIP = 0.025;
const ROD_OPACITY = 0.55;
const STATE_TINT: Record<GateState, { color: string; level: number }> = {
  idle: { color: TINT.zone, level: 0.6 },
  next: { color: TINT.zone, level: 2.3 },
  passed: { color: TINT.boost, level: 0.75 },
  ahead: { color: TINT.hull, level: 0.42 },
};

/**
 * The checkpoints. They have no colliders, so the beams are thin, tapered and see-through: a
 * rover that passes wide drives through one, and it must not look like a post.
 */
export class GateLights {
  private readonly rods: THREE.InstancedMesh;
  private readonly strips: THREE.InstancedMesh;
  private readonly curtain: THREE.Mesh;
  private readonly curtainMaterial: THREE.MeshBasicMaterial;
  // The strips lie on the ground: pulled towards the camera so they never fight it.
  private readonly material = new THREE.MeshBasicMaterial({ toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  private readonly rodMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: ROD_OPACITY, depthWrite: false });
  private readonly states: GateState[] = [];
  private readonly ground: number[] = [];
  private readonly color = new THREE.Color();
  private target = -1;
  private urgent = false;
  /** The sheet of light has been drawn once: its shader exists, and it may be hidden while idle. */
  private warm = false;

  constructor(
    site: Site,
    parent: THREE.Object3D,
    private readonly still: boolean,
  ) {
    const count = GATES.length;
    const rod = new THREE.CylinderGeometry(ROD_TIP, ROD_FOOT, ROD_HEIGHT, 6, 1, true);
    rod.translate(0, ROD_HEIGHT / 2, 0);
    // One metre across: each instance is stretched to its own gate.
    const strip = new THREE.BoxGeometry(1, 0.02, 0.4);
    this.rods = new THREE.InstancedMesh(rod, this.rodMaterial, count * 2);
    this.strips = new THREE.InstancedMesh(strip, this.material, count);
    this.rods.name = 'canyon-gate-rods';
    this.strips.name = 'canyon-gate-strips';
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const size = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Quaternion();
    for (let i = 0; i < count; i++) {
      const gate = GATES[i];
      poseAt(gate.s, 0, _pose);
      const heading = headingOf(_pose.tx, _pose.tz);
      const y = site.y(_pose.x, _pose.z);
      this.ground.push(y);
      // The strip lies on the slope of the ramps as well as on the level floor.
      const q = tilted(heading, Math.atan(site.slope(gate.s)));
      this.strips.setMatrixAt(i, m.compose(p.set(_pose.x, y + 0.07, _pose.z), q, size.set(2 * gate.half - 0.5, 1, 1)));
      for (const side of [-1, 1]) {
        poseAt(gate.s, side * gate.half, _pose);
        this.rods.setMatrixAt(i * 2 + (side === 1 ? 1 : 0), m.compose(p.set(_pose.x, site.y(_pose.x, _pose.z) - 0.05, _pose.z), up, size.set(1, 1, 1)));
      }
      this.states.push('idle');
    }
    this.rods.instanceMatrix.needsUpdate = true;
    this.strips.instanceMatrix.needsUpdate = true;
    // The instances are spread along the whole course; one sphere round all of them.
    this.rods.computeBoundingSphere();
    this.strips.computeBoundingSphere();
    parent.add(this.rods, this.strips);

    // One sheet of light that stands in whichever gate is next.
    const sheet = new THREE.PlaneGeometry(1, ROD_HEIGHT);
    sheet.translate(0, ROD_HEIGHT / 2, 0);
    this.curtainMaterial = holo(TINT.zone, 0.16).clone();
    this.curtain = new THREE.Mesh(sheet, this.curtainMaterial);
    this.curtain.name = 'canyon-gate-curtain';
    // Drawn once, unseen, wherever the camera looks: a sheet that first appeared at the start
    // of a run would compile its shader there and then. After that it is hidden while idle.
    this.curtainMaterial.opacity = 0;
    this.curtain.frustumCulled = false;
    this.curtain.onAfterRender = () => {
      this.warm = true;
      this.curtain.frustumCulled = true;
      if (this.target < 0) this.curtain.visible = false;
      this.curtain.onAfterRender = () => {};
    };
    parent.add(this.curtain);

    for (let i = 0; i < count; i++) this.paint(i);
    this.flush();
  }

  private paint(index: number): void {
    const { color, level } = STATE_TINT[this.states[index]];
    this.color.set(color).multiplyScalar(level);
    this.strips.setColorAt(index, this.color);
    this.rods.setColorAt(index * 2, this.color);
    this.rods.setColorAt(index * 2 + 1, this.color);
  }

  private flush(): void {
    if (this.strips.instanceColor) this.strips.instanceColor.needsUpdate = true;
    if (this.rods.instanceColor) this.rods.instanceColor.needsUpdate = true;
  }

  /** Free play: every gate at rest. */
  rest(): void {
    this.show(-1, false);
  }

  /**
   * A run is on and gate `next` is the one to pass (`GATES.length` once all are done). With
   * `urgent` the gate was missed: its sheet of light turns tall and bright so it can be found.
   */
  show(next: number, urgent: boolean): void {
    let changed = false;
    for (let i = 0; i < this.states.length; i++) {
      const state: GateState = next < 0 ? 'idle' : i < next ? 'passed' : i === next ? 'next' : 'ahead';
      if (state === this.states[i]) continue;
      this.states[i] = state;
      this.paint(i);
      changed = true;
    }
    if (changed) this.flush();
    const target = next >= 0 && next < GATES.length ? next : -1;
    if (target !== this.target || urgent !== this.urgent) {
      this.target = target;
      this.urgent = urgent;
      this.curtain.visible = target >= 0 || !this.warm;
      if (target < 0) this.curtainMaterial.opacity = 0;
      if (target >= 0) {
        const line = GATE_LINES[target];
        this.curtain.position.set(line.x, this.ground[target], line.z);
        this.curtain.rotation.y = headingOf(line.tx, line.tz);
        this.curtain.scale.set(2 * GATES[target].half, urgent ? 3 : 1, 1);
      }
    }
  }

  update(elapsed: number): void {
    if (!this.curtain.visible || this.target < 0) return;
    const base = this.urgent ? 0.34 : 0.17;
    this.curtainMaterial.opacity = this.still ? base : base * (0.75 + 0.25 * Math.sin(elapsed * (this.urgent ? 5 : 3)));
  }

  dispose(): void {
    this.rods.removeFromParent();
    this.strips.removeFromParent();
    this.curtain.removeFromParent();
    this.rods.geometry.dispose();
    this.strips.geometry.dispose();
    this.curtain.geometry.dispose();
    this.rods.dispose();
    this.strips.dispose();
    this.material.dispose();
    this.rodMaterial.dispose();
    this.curtainMaterial.dispose();
  }
}

/* -------------------------------------------------------------- boost pads */

export const PAD = { across: 3.4, along: 3.6 } as const;
/** Seconds a refill rests after it was used. */
const PAD_REST = 4;

export interface PadSpot {
  s: number;
  side: number;
}

/** The boost refills: chevrons on the floor that fill the reserve of a rover driving over them. */
export class BoostPads {
  private readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material = new THREE.MeshBasicMaterial({ toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  private readonly lines: Line[] = [];
  private readonly heights: number[] = [];
  private readonly rest: number[] = [];
  private readonly tint = new THREE.Color(TINT.boost);
  private readonly color = new THREE.Color();

  constructor(
    site: Site,
    parent: THREE.Object3D,
    spots: readonly PadSpot[],
    private readonly still: boolean,
  ) {
    // Three chevrons pointing along -Z, the direction of travel once turned to the heading.
    const half = PAD.across / 2 - 0.25;
    const thick = 0.5;
    const position: number[] = [];
    const quad = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): void => {
      position.push(ax, 0, az, bx, 0, bz, cx, 0, cz, ax, 0, az, cx, 0, cz, dx, 0, dz);
    };
    for (let i = 0; i < 3; i++) {
      const z0 = 1.35 - i * 1.0;
      quad(-half, z0, 0, z0 - 0.9, 0, z0 - 0.9 - thick, -half, z0 - thick);
      quad(half, z0, half, z0 - thick, 0, z0 - 0.9 - thick, 0, z0 - 0.9);
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    this.geometry.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, spots.length);
    this.mesh.name = 'canyon-boost-pads';
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const normal = new THREE.Vector3();
    const lean = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    spots.forEach((spot, i) => {
      poseAt(spot.s, spot.side, _pose);
      const y = site.y(_pose.x, _pose.z);
      // Laid on the ground as it lies there: level on the canyon floor, tipped a little on the plain.
      site.ctx.terrain.normalAt(_pose.x, _pose.z, normal);
      lean.setFromUnitVectors(up, normal).multiply(tilted(headingOf(_pose.tx, _pose.tz), 0));
      this.mesh.setMatrixAt(i, m.compose(p.set(_pose.x, y + 0.09, _pose.z), lean, one));
      this.lines.push({ x: _pose.x, z: _pose.z, tx: _pose.tx, tz: _pose.tz });
      this.heights.push(y);
      this.rest.push(0);
      this.mesh.setColorAt(i, this.color.copy(this.tint).multiplyScalar(1.5));
      // A marker above it, to be seen over the rocks.
      const glow = site.glow(spot.s);
      glow.push({ p: [_pose.x, y, _pose.z], r: [0, headingOf(_pose.tx, _pose.tz), 0] });
      for (const end of [-1, 1]) {
        glow.box(0.09, 0.09, PAD.along, TINT.boost, { p: [end * (PAD.across / 2 + 0.05), 0.05, 0] });
      }
      glow.pop();
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
    parent.add(this.mesh);
  }

  /**
   * True on the step a rover at (x, y, z) takes a refill. `y` is the height of its chassis.
   */
  step(dt: number, x: number, y: number, z: number): boolean {
    let taken = false;
    for (let i = 0; i < this.lines.length; i++) {
      if (this.rest[i] > 0) {
        this.rest[i] -= dt;
        continue;
      }
      const line = this.lines[i];
      const a = (x - line.x) * line.tx + (z - line.z) * line.tz;
      const c = -(x - line.x) * line.tz + (z - line.z) * line.tx;
      if (y - this.heights[i] < 2.6 && Math.abs(a) < PAD.along / 2 + 0.8 && Math.abs(c) < PAD.across / 2 + 0.5) {
        this.rest[i] = PAD_REST;
        taken = true;
      }
    }
    return taken;
  }

  update(elapsed: number): void {
    const pulse = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(elapsed * 3.2);
    for (let i = 0; i < this.rest.length; i++) {
      this.mesh.setColorAt(i, this.color.copy(this.tint).multiplyScalar(this.rest[i] > 0 ? 0.3 : 1.25 + 0.55 * pulse));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/* ------------------------------------------------------------------- pools */

/** Warm light on the ground under the lanterns: additive discs, all in one mesh. */
export class Pools {
  private readonly position: number[] = [];
  private readonly colors: number[] = [];
  private mesh: THREE.Mesh | null = null;
  private material: THREE.Material | null = null;
  private readonly normal = new THREE.Vector3();
  private readonly u = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  constructor(private readonly site: Site) {}

  /** A disc of light of `radius` lying on the ground at (x, z). */
  add(x: number, z: number, radius: number, color: string, level: number): void {
    const terrain = this.site.ctx.terrain;
    const n = terrain.normalAt(x, z, this.normal);
    const y = terrain.heightAt(x, z);
    this.u.set(1, 0, 0).addScaledVector(n, -n.x).normalize();
    this.v.crossVectors(n, this.u);
    this.tint.set(color).multiplyScalar(level);
    const steps = 14;
    const cx = x + n.x * 0.07;
    const cy = y + n.y * 0.07;
    const cz = z + n.z * 0.07;
    for (let i = 0; i < steps; i++) {
      const a0 = (i / steps) * Math.PI * 2;
      const a1 = ((i + 1) / steps) * Math.PI * 2;
      this.position.push(cx, cy, cz);
      this.colors.push(this.tint.r, this.tint.g, this.tint.b);
      for (const a of [a1, a0]) {
        const ca = Math.cos(a) * radius;
        const sa = Math.sin(a) * radius;
        this.position.push(cx + this.u.x * ca + this.v.x * sa, cy + this.u.y * ca + this.v.y * sa, cz + this.u.z * ca + this.v.z * sa);
        this.colors.push(0, 0, 0);
      }
    }
  }

  build(parent: THREE.Object3D): void {
    if (this.mesh || this.position.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();
    const material = new HoloMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'canyon-light-pools';
    parent.add(mesh);
    this.mesh = mesh;
    this.material = material;
    this.position.length = 0;
    this.colors.length = 0;
  }

  dispose(): void {
    this.mesh?.removeFromParent();
    this.mesh?.geometry.dispose();
    this.material?.dispose();
    this.mesh = null;
  }
}

/* ------------------------------------------------------------ static parts */

/**
 * Studs along both edges of the track from `from` to `to`: low, self-lit, without colliders
 * (the rover drives over them). They are what the line is read from in the canyon's shadow.
 */
export function studs(site: Site, from: number, to: number, pitch: number, offset: number, color: string): void {
  for (let s = from; s <= to; s += pitch) {
    const tip = Math.atan(site.slope(s));
    for (const side of [-1, 1]) {
      poseAt(s, side * offset, _pose);
      const y = site.y(_pose.x, _pose.z);
      site.glow(s).box(0.16, 0.06, 0.7, color, { p: [_pose.x, y + 0.03, _pose.z], q: tilted(headingOf(_pose.tx, _pose.tz), tip) });
    }
  }
}

/**
 * A row of studs on the floor running in from a wall to the edge of something in the way: the
 * taper that closes a lane, as at roadworks. From `side0` at `s0` to `side1` at `s1`.
 */
export function taper(site: Site, s0: number, side0: number, s1: number, side1: number, color: string): void {
  const count = Math.max(2, Math.round(Math.hypot(s1 - s0, side1 - side0) / 1.5));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const s = s0 + (s1 - s0) * t;
    poseAt(s, side0 + (side1 - side0) * t, _pose);
    poseAt(s + (s1 - s0) / count, side0 + (side1 - side0) * (t + 1 / count), _next);
    const y = site.y(_pose.x, _pose.z);
    // Each stud points along the row.
    const heading = headingOf(_next.x - _pose.x, _next.z - _pose.z);
    site.glow(s).box(0.2, 0.07, 0.62, color, { p: [_pose.x, y + 0.035, _pose.z], r: [0, heading, 0] });
  }
}

/**
 * A lantern hung from a bracket in the canyon wall on one side (`sign` ±1) at `s`, with the
 * pool of light under it. It hangs above the wall's foot, out of the rover's reach.
 */
export function lantern(site: Site, pools: Pools | null, s: number, sign: number, color: string): void {
  const floor = site.floor(s);
  const HANG = 3.75;
  // Where the wall face is at the height of the bracket.
  const face = site.wall(s, sign, HANG + 0.9);
  const foot = site.wall(s, sign, 0.5);
  const out = Math.max(foot - 0.4, face - 2.3);
  poseAt(s, 0, _pose);
  const heading = headingOf(_pose.tx, _pose.tz);
  const paint = site.paint(s);
  const glow = site.glow(s);
  // In the frame of the course: +X is the driver's right.
  paint.push({ p: [_pose.x, floor, _pose.z], r: [0, heading, 0] });
  glow.push({ p: [_pose.x, floor, _pose.z], r: [0, heading, 0] });
  const top = HANG + 0.95;
  paint.beam([sign * (face + 0.5), top - 0.1, 0], [sign * out, top + 0.12, 0], 0.11, 0.11, TINT.trim);
  paint.beam([sign * (face + 0.4), top - 1.15, 0], [sign * (out + 0.75), top + 0.02, 0], 0.07, 0.07, TINT.trim);
  paint.box(0.3, 0.3, 0.3, TINT.trimLight, { p: [sign * (face + 0.05), top - 0.5, 0] });
  paint.box(0.03, 0.42, 0.03, TINT.trim, { p: [sign * out, top - 0.13, 0] });
  paint.cyl(0.25, 0.25, 0.06, 6, TINT.trim, { p: [sign * out, HANG + 0.59, 0] });
  paint.cyl(0.05, 0.2, 0.12, 6, TINT.hull, { p: [sign * out, HANG + 0.67, 0] });
  paint.cyl(0.14, 0.14, 0.05, 6, TINT.trim, { p: [sign * out, HANG + 0.045, 0] });
  glow.cyl(0.2, 0.15, 0.5, 6, color, { p: [sign * out, HANG + 0.32, 0] });
  paint.pop();
  glow.pop();
  if (pools) {
    poseAt(s, sign * Math.min(out, foot - 1.4), _pose);
    pools.add(_pose.x, _pose.z, 2.9, color, 0.11);
  }
}

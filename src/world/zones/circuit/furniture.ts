/**
 * The circuit's own structures: the start gantry, the timing tower, the grandstand, the wall
 * round the outside of the lap, chevron boards and the markers inside the tight loops.
 *
 * Everything lit goes into one painted mesh and everything glowing into one more, so the whole
 * set costs two draw calls. Colliders are queued next to the visuals and created by `build`.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../../config';
import { Sculpt, painted } from '../../props';
import type { GameContext } from '../../../types';
import { WALL_SIDE } from './arrivals';
import { TRACK_HALF, poseAt, type TrackPose } from './layout';

const HULL = PALETTE.hull;
const SHADE = PALETTE.hullShade;
const TRIM = PALETTE.trim;
const TRIM_LIGHT = PALETTE.trimLight;
const PINK = PALETTE.race;

/** Brightness of the glowing parts: enough for the pink to cross the bloom threshold. */
const GLOW = 1.5;

const WALL_PIECE = 3;

export const GANTRY = { clearance: 5.2, postX: TRACK_HALF + 1.3, lightY: 4.75, lightSpacing: 0.95, lights: 5 } as const;
/** The tower tops out low enough to be seen whole, beside the arch, from the spawn point. */
export const TOWER = { height: 12.3, boardY: 4.6, boardWidth: 4.2, boardHeight: 2.4, boardZ: 1.5 } as const;

interface BoxCollider {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  rotation: number;
}

interface DrumCollider {
  x: number;
  y: number;
  z: number;
  halfHeight: number;
  radius: number;
}

/** Sizes of a chevron board row: the pitch of its boards, how tall it stands, and the top of the feet that stay when it is knocked flat. */
export const CHEVRONS = { pitch: 1.7, height: 1.9, foot: 0.12, depth: 0.2 } as const;

/**
 * One row of chevron boards as it stands, for the zone to make breakable: its middle on the
 * ground, the heading its front faces, half its width over the end posts' feet, and (once
 * built) the collider that stands for it. Its drawing is part of `structures`.
 */
export interface ChevronRow {
  x: number;
  z: number;
  heading: number;
  halfWidth: number;
  /** Where each post stands along the row, metres from its middle. */
  posts: readonly number[];
  collider: RAPIER.Collider | null;
}

const _pose: TrackPose = { x: 0, z: 0, tx: 0, tz: 1, k: 0 };
const _next: TrackPose = { x: 0, z: 0, tx: 0, tz: 1, k: 0 };

export class Furniture {
  private readonly solid = new Sculpt();
  private readonly lamps = new Sculpt();
  private readonly boxes: BoxCollider[] = [];
  private readonly drums: DrumCollider[] = [];
  private readonly colliders: RAPIER.Collider[] = [];
  private readonly meshes: THREE.Mesh[] = [];
  private lampMaterial: THREE.Material | null = null;
  /** The rows of chevron boards, and for each the place of its box in `boxes` until `build` has made it. */
  private readonly rows: { row: ChevronRow; box: number }[] = [];

  /** The merged mesh of everything painted, once built. */
  get structures(): THREE.Mesh | null {
    return this.meshes[0] ?? null;
  }

  /** The chevron board rows, with their colliders once `build` has run. */
  get chevrons(): readonly ChevronRow[] {
    return this.rows.map((entry) => entry.row);
  }

  /** A box collider given in the local frame of something standing at (x, z) and turned by `heading`. */
  private boxAt(x: number, z: number, heading: number, lx: number, ly: number, lz: number, hx: number, hy: number, hz: number): void {
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    this.boxes.push({ x: x + lx * cos + lz * sin, y: ly, z: z - lx * sin + lz * cos, hx, hy, hz, rotation: heading });
  }

  /**
   * A low wall along the outside (driver's left) of the lap from `from` to `to`. Where `arrows`
   * says so the pieces carry a tall panel with a chevron pointing the way round the bend.
   */
  wall(from: number, to: number, arrows: (s: number) => boolean): void {
    const pieces = Math.max(1, Math.round((to - from) / WALL_PIECE));
    const step = (to - from) / pieces;
    for (let i = 0; i < pieces; i++) {
      const s0 = from + i * step;
      poseAt(s0, WALL_SIDE, _pose);
      poseAt(s0 + step, WALL_SIDE, _next);
      const x = (_pose.x + _next.x) / 2;
      const z = (_pose.z + _next.z) / 2;
      const dx = _next.x - _pose.x;
      const dz = _next.z - _pose.z;
      const length = Math.hypot(dx, dz);
      // Local X runs along the wall, in the direction of travel.
      const yaw = Math.atan2(-dz, dx);
      const s = this.solid;
      s.push({ p: [x, 0, z], r: [0, yaw, 0] });
      s.box(length + 0.04, 0.22, 0.74, TRIM, { p: [0, 0.11, 0] });
      s.box(length - 0.1, 0.56, 0.56, i % 2 === 0 ? PINK : HULL, { p: [0, 0.5, 0] });
      s.box(length + 0.04, 0.07, 0.62, TRIM, { p: [0, 0.815, 0] });
      const tall = arrows(s0 + step / 2);
      if (tall) {
        // The panel faces the track (local +Z is the driver's right of a wall on their left).
        s.box(length - 0.3, 1.05, 0.14, i % 2 === 0 ? HULL : PINK, { p: [0, 1.4, 0] });
        const tint = i % 2 === 0 ? PINK : HULL;
        const reach = Math.min(0.62, length / 2 - 0.4);
        s.beam([-reach, 1.78, 0.085], [reach, 1.4, 0.085], 0.24, 0.05, tint);
        s.beam([-reach, 1.02, 0.085], [reach, 1.4, 0.085], 0.24, 0.05, tint);
        for (const end of [-1, 1]) s.box(0.12, 0.2, 0.12, TRIM, { p: [end * (length / 2 - 0.35), 0.93, 0] });
      }
      s.pop();
      this.boxes.push({ x, y: tall ? 0.97 : 0.43, z, hx: length / 2 + 0.02, hy: tall ? 0.97 : 0.43, hz: 0.33, rotation: yaw });
    }
  }

  /** A lit post where the wall stops at `s` metres round the lap: one side of an opening in it. */
  wallPost(s: number): void {
    poseAt(s, WALL_SIDE, _pose);
    const { x, z } = _pose;
    // Square to the wall it ends.
    const yaw = Math.atan2(-_pose.tz, _pose.tx);
    const b = this.solid;
    b.push({ p: [x, 0, z], r: [0, yaw, 0] });
    b.box(0.86, 0.22, 0.86, TRIM, { p: [0, 0.11, 0] });
    b.box(0.6, 1.76, 0.6, HULL, { p: [0, 1.1, 0] });
    b.box(0.66, 0.34, 0.66, PINK, { p: [0, 1.5, 0] });
    b.box(0.7, 0.1, 0.7, TRIM, { p: [0, 2.03, 0] });
    b.pop();
    this.lamps.box(0.4, 0.2, 0.4, PINK, { p: [x, 2.18, z], r: [0, yaw, 0] });
    this.boxes.push({ x, y: 1.04, z, hx: 0.34, hy: 1.04, hz: 0.34, rotation: yaw });
  }

  /**
   * A row of chevron boards standing at (x, z), their fronts facing `heading`. Seen from the
   * front the arrows point to the viewer's right (`right`) or left; the backs show the same
   * direction on the ground, so the row reads correctly from either side.
   */
  chevronRow(x: number, z: number, heading: number, count: number, right: boolean): void {
    const s = this.solid;
    const pitch = CHEVRONS.pitch;
    const width = count * pitch;
    const tip = right ? -1 : 1;
    const posts: number[] = [];
    s.push({ p: [x, 0, z], r: [0, heading, 0] });
    for (let i = 0; i < count; i++) {
      const cx = -width / 2 + (i + 0.5) * pitch;
      s.box(1.56, 1.2, 0.12, i % 2 === 0 ? PINK : HULL, { p: [cx, 1.15, 0] });
      const tint = i % 2 === 0 ? HULL : PINK;
      for (const face of [-1, 1]) {
        s.beam([cx - tip * 0.42, 1.6, face * 0.075], [cx + tip * 0.42, 1.15, face * 0.075], 0.27, 0.04, tint);
        s.beam([cx - tip * 0.42, 0.7, face * 0.075], [cx + tip * 0.42, 1.15, face * 0.075], 0.27, 0.04, tint);
      }
    }
    for (let i = 0; i <= count; i++) {
      const px = -width / 2 + i * pitch;
      posts.push(px);
      s.box(0.16, CHEVRONS.height, 0.16, TRIM, { p: [px, CHEVRONS.height / 2, 0] });
      s.box(0.5, CHEVRONS.foot, 0.5, TRIM, { p: [px, CHEVRONS.foot / 2, 0] });
    }
    s.box(width + 0.16, 0.08, CHEVRONS.depth, TRIM, { p: [0, 1.82, 0] });
    s.pop();
    this.rows.push({ row: { x, z, heading, halfWidth: width / 2 + 0.25, posts, collider: null }, box: this.boxes.length });
    this.boxAt(x, z, heading, 0, CHEVRONS.height / 2, 0, width / 2 + 0.1, CHEVRONS.height / 2, 0.22);
  }

  /** A fat striped marker for the middle of a tight loop: something to steer round, not through. */
  bollard(x: number, z: number): void {
    const s = this.solid;
    s.push({ p: [x, 0, z] });
    s.cyl(1.25, 1.4, 0.36, 10, TRIM, { p: [0, 0.18, 0] });
    for (let i = 0; i < 4; i++) s.cyl(0.98, 0.98, 0.52, 10, i % 2 === 0 ? PINK : HULL, { p: [0, 0.62 + i * 0.52, 0] });
    s.cyl(1.08, 1.08, 0.1, 10, TRIM, { p: [0, 2.49, 0] });
    s.cyl(0.3, 0.6, 0.3, 8, TRIM_LIGHT, { p: [0, 2.69, 0] });
    this.lamps.cyl(0.24, 0.24, 0.22, 8, PINK, { p: [x, 2.95, z] });
    s.pop();
    this.drums.push({ x, y: 1.27, z, halfHeight: 1.27, radius: 1.3 });
  }

  /**
   * The start and finish gantry across the track at a pose, its front facing the grid. The five
   * start lights change colour, so the zone adds them itself (GANTRY says where they go).
   */
  gantry(pose: TrackPose): void {
    const heading = Math.atan2(pose.tx, pose.tz);
    const s = this.solid;
    const l = this.lamps;
    const { clearance, postX } = GANTRY;
    const top = clearance + 1.5;
    s.push({ p: [pose.x, 0, pose.z], r: [0, heading, 0] });
    l.push({ p: [pose.x, 0, pose.z], r: [0, heading, 0] });
    for (const side of [-1, 1]) {
      const x = side * postX;
      s.box(1.5, 0.45, 1.5, TRIM, { p: [x, 0.225, 0] });
      s.box(0.95, top - 0.45, 0.95, HULL, { p: [x, 0.45 + (top - 0.45) / 2, 0] });
      s.box(1.03, 0.4, 1.03, PINK, { p: [x, 1.5, 0] });
      s.box(1.03, 0.1, 1.03, TRIM, { p: [x, 1.76, 0] });
      s.box(1.2, 0.24, 1.2, TRIM, { p: [x, top + 0.12, 0] });
      for (const face of [-1, 1]) l.box(0.12, clearance - 2.9, 0.05, PINK, { p: [x, 2.1 + (clearance - 2.9) / 2, face * 0.5] });
      l.box(0.3, 0.14, 0.3, PINK, { p: [x, top + 0.31, 0] });
    }
    // Header: a dark face between two hull rails, the same family as the kit's gateway.
    s.box(postX * 2 - 0.9, 1.5, 0.8, HULL, { p: [0, clearance + 0.75, 0] });
    for (const face of [-1, 1]) s.box(postX * 2 - 1.5, 1.08, 0.08, TRIM, { p: [0, clearance + 0.75, face * 0.41] });
    s.box(postX * 2 - 0.9, 0.16, 0.92, TRIM, { p: [0, clearance + 0.08, 0] });
    s.box(postX * 2 - 0.9, 0.16, 0.92, TRIM, { p: [0, top - 0.08, 0] });
    for (const face of [-1, 1]) l.box(postX * 2 - 1.4, 0.07, 0.08, PINK, { p: [0, clearance - 0.035, face * 0.3] });
    // The light panel hangs under the header, facing the grid.
    const span = (GANTRY.lights - 1) * GANTRY.lightSpacing;
    s.box(span + 1.3, 0.86, 0.3, TRIM, { p: [0, GANTRY.lightY, 0] });
    s.box(span + 1.5, 0.08, 0.38, HULL, { p: [0, GANTRY.lightY + 0.47, 0] });
    for (const side of [-1, 1]) s.box(0.1, 0.5, 0.1, TRIM_LIGHT, { p: [side * (span / 2 + 0.3), clearance - 0.1, 0] });
    s.pop();
    l.pop();
    for (const side of [-1, 1]) this.boxAt(pose.x, pose.z, heading, side * postX, top / 2, 0, 0.75, top / 2, 0.75);
    this.boxAt(pose.x, pose.z, heading, 0, clearance + 0.75, 0, postX, 0.75, 0.46);
  }

  /** The timing tower: the landmark. Its two screens are separate meshes (see TOWER for where they go). */
  tower(x: number, z: number): void {
    const s = this.solid;
    const l = this.lamps;
    const foot = 0.8;
    const neck = TOWER.height - 5.1;
    // Half-width of the square shaft at height y, and the radius of the 4-sided prism that gives it.
    const half = (y: number): number => 1.25 - (0.45 * (y - foot)) / (neck - foot);
    const rad = (y: number): number => half(y) * Math.SQRT2;
    s.push({ p: [x, 0, z] });
    l.push({ p: [x, 0, z] });
    s.box(3.8, 0.5, 3.8, TRIM, { p: [0, 0.25, 0] });
    s.box(3.1, 0.3, 3.1, HULL, { p: [0, 0.65, 0] });
    s.cyl(rad(neck), rad(foot), neck - foot, 4, HULL, { p: [0, (neck + foot) / 2, 0] });
    for (const y of [1.5, neck - 0.7]) s.cyl(rad(y + 0.25) + 0.07, rad(y - 0.25) + 0.07, 0.5, 4, PINK, { p: [0, y, 0] });
    for (const y of [1.84, neck - 1.04]) s.cyl(rad(y) + 0.09, rad(y) + 0.09, 0.1, 4, TRIM, { p: [0, y, 0] });
    // Light strips up the two faces that carry no screen.
    for (const side of [-1, 1]) {
      l.beam([side * (half(2.3) + 0.03), 2.3, 0], [side * (half(neck - 1.4) + 0.03), neck - 1.4, 0], 0.06, 0.2, PINK);
    }
    // Cabin on a flared collar.
    s.push({ p: [0, neck, 0] });
    l.push({ p: [0, neck, 0] });
    s.cyl(3.0, rad(neck - 0.2), 0.7, 4, SHADE, { p: [0, 0.15, 0] });
    s.box(4.3, 2.3, 4.3, PINK, { p: [0, 1.65, 0] });
    s.box(4.42, 0.2, 4.42, TRIM, { p: [0, 0.6, 0] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.box(0.5, 2.3, 0.5, HULL, { p: [sx * 1.96, 1.65, sz * 1.96] });
    l.box(3.5, 0.84, 4.36, PALETTE.glass, { p: [0, 1.8, 0] });
    l.box(4.36, 0.84, 3.5, PALETTE.glass, { p: [0, 1.8, 0] });
    s.box(4.9, 0.24, 4.9, TRIM, { p: [0, 2.92, 0] });
    s.box(3.6, 0.2, 3.6, HULL, { p: [0, 3.14, 0] });
    s.cyl(0.07, 0.1, 1.6, 6, TRIM, { p: [0, 4.04, 0] });
    s.cyl(0.02, 0.03, 1.3, 4, TRIM, { p: [1.2, 3.85, 1.2] });
    s.cyl(0.02, 0.03, 0.9, 4, TRIM, { p: [-1.2, 3.65, -1.2] });
    l.ball(0.3, 8, 5, PINK, { p: [0, 4.8, 0] });
    s.pop();
    l.pop();
    // Frames of the two screens, north and south.
    for (const face of [-1, 1]) {
      const fz = face * (TOWER.boardZ - 0.11);
      s.box(TOWER.boardWidth + 0.44, TOWER.boardHeight + 0.44, 0.2, HULL, { p: [0, TOWER.boardY, fz] });
      s.box(TOWER.boardWidth + 0.14, TOWER.boardHeight + 0.14, 0.04, TRIM, { p: [0, TOWER.boardY, fz + face * 0.105] });
      for (const sx of [-1, 1]) s.box(0.3, 0.3, TOWER.boardZ - 0.9, TRIM, { p: [sx * 0.6, TOWER.boardY, face * (TOWER.boardZ + 0.7) * 0.5] });
      l.box(TOWER.boardWidth + 0.3, 0.06, 0.04, PINK, { p: [0, TOWER.boardY + TOWER.boardHeight / 2 + 0.14, fz + face * 0.11] });
      l.box(TOWER.boardWidth + 0.3, 0.06, 0.04, PINK, { p: [0, TOWER.boardY - TOWER.boardHeight / 2 - 0.14, fz + face * 0.11] });
    }
    s.pop();
    l.pop();
    this.boxes.push({ x, y: 0.25, z, hx: 1.9, hy: 0.25, hz: 1.9, rotation: 0 });
    this.boxes.push({ x, y: neck / 2, z, hx: 1.3, hy: neck / 2, hz: 1.3, rotation: 0 });
    this.boxes.push({ x, y: TOWER.boardY, z, hx: TOWER.boardWidth / 2 + 0.22, hy: TOWER.boardHeight / 2 + 0.22, hz: TOWER.boardZ, rotation: 0 });
    this.boxes.push({ x, y: neck + 1.65, z, hx: 2.3, hy: 1.4, hz: 2.3, rotation: 0 });
  }

  /** A small roofed grandstand at (x, z), its seats facing `heading`. 12 m long, four rows. */
  grandstand(x: number, z: number, heading: number, crowd: number): void {
    const s = this.solid;
    const length = 12;
    const rows = 4;
    const tones = [PALETTE.accent, PALETTE.accent2, PALETTE.accent3, PALETTE.accent4, PALETTE.turf, PALETTE.water, HULL];
    s.push({ p: [x, 0, z], r: [0, heading, 0] });
    for (let i = 0; i < rows; i++) {
      const top = 0.5 + i * 0.55;
      const zc = -1.8 + i * 1.2;
      s.box(length, top, 1.2, i % 2 === 0 ? SHADE : HULL, { p: [0, top / 2, zc] });
      s.box(length - 0.5, 0.26, 0.5, i % 2 === 0 ? PINK : HULL, { p: [0, top + 0.13, zc + 0.3] });
    }
    // Spectators: a body and a head each, in a fixed scatter.
    let seed = 7;
    const random = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let n = 0; n < crowd; n++) {
      const row = Math.floor(random() * rows);
      const px = (Math.floor(random() * 22) - 10.5) * 0.52;
      const top = 0.5 + row * 0.55 + 0.26;
      const zc = -1.8 + row * 1.2 + 0.26;
      const tint = tones[Math.floor(random() * tones.length)];
      s.box(0.4, 0.5, 0.3, tint, { p: [px, top + 0.25, zc] });
      s.box(0.24, 0.24, 0.24, HULL, { p: [px, top + 0.64, zc] });
    }
    const back = 2.52;
    s.box(length + 0.3, 3.9, 0.24, HULL, { p: [0, 1.95, back] });
    s.box(length + 0.3, 0.5, 0.3, PINK, { p: [0, 3.3, back] });
    for (const side of [-1, 1]) {
      s.box(0.24, 2.2, 4.9, HULL, { p: [side * (length / 2 + 0.03), 1.1, 0.1] });
      s.box(0.2, 4.25, 0.2, TRIM, { p: [side * (length / 2 - 0.2), 2.13, -2.2] });
    }
    // Roof, tipped up towards the track.
    s.box(length + 0.9, 0.18, 5.6, TRIM, { p: [0, 4.2, -0.1], r: [0.08, 0, 0] });
    s.box(length + 0.9, 0.34, 0.16, PINK, { p: [0, 4.36, -2.86] });
    s.pop();
    // A strip of light under the roof's front edge.
    this.lamps.push({ p: [x, 0, z], r: [0, heading, 0] });
    this.lamps.box(length - 1, 0.07, 0.1, PINK, { p: [0, 4.14, -2.8] });
    this.lamps.pop();
    this.boxAt(x, z, heading, 0, 2, 0.1, length / 2 + 0.2, 2, 2.6);
  }

  /** Create the two meshes and every collider. Call once. */
  build(ctx: GameContext, parent: THREE.Object3D): void {
    const body = painted(this.solid.build());
    body.name = 'circuit-furniture';
    parent.add(body);
    this.meshes.push(body);

    this.lamps.fade(() => GLOW);
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const lamps = new THREE.Mesh(this.lamps.build(), material);
    lamps.name = 'circuit-lamps';
    parent.add(lamps);
    this.meshes.push(lamps);
    this.lampMaterial = material;

    const first = this.colliders.length;
    for (const box of this.boxes) {
      this.colliders.push(ctx.physics.addStaticBox({ x: box.x, y: box.y, z: box.z }, { x: box.hx, y: box.hy, z: box.hz }, box.rotation));
    }
    for (const entry of this.rows) entry.row.collider = this.colliders[first + entry.box] ?? null;
    for (const drum of this.drums) {
      this.colliders.push(ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(drum.halfHeight, drum.radius), { position: { x: drum.x, y: drum.y, z: drum.z } }));
    }
    this.boxes.length = 0;
    this.drums.length = 0;
  }

  dispose(ctx: GameContext): void {
    for (const collider of this.colliders) ctx.physics.removeStatic(collider);
    this.colliders.length = 0;
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.meshes.length = 0;
    this.rows.length = 0;
    this.lampMaterial?.dispose();
    this.lampMaterial = null;
  }
}

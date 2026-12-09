/**
 * What the canyon's builders share: the merged meshes they sculpt into, the colliders they
 * leave behind, and the ground under the course.
 *
 * The place is 400 m long, so its static parts are merged in three stretches (trailhead and
 * east ramp, canyon floor and west ramp, open ground and finish): each is one lit mesh and one
 * glowing mesh, and only the stretch in view is drawn.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../../config';
import { Sculpt, StaticBatch, paintMaterial, type PropLike } from '../../props';
import type { GameContext } from '../../../types';
import { poseAt, type Pose } from './course';
import type { BoxSpec, HullSpec } from './rocks';

/** Colours of the place. */
export const TINT = {
  /** Gates, gantries, the zone's own colour. */
  zone: PALETTE.danger,
  /** Lanterns and road studs. */
  lamp: PALETTE.accent3,
  /** Boost refills. */
  boost: PALETTE.accent2,
  hull: PALETTE.hull,
  shade: PALETTE.hullShade,
  trim: PALETTE.trim,
  trimLight: PALETTE.trimLight,
} as const;

/** Brightness of everything sculpted into the glowing meshes: enough for each hue to bloom. */
const GLOW = 1.8;

/** Where one stretch ends and the next begins, metres along the course. */
const STRETCH = [64, 264] as const;
const NAMES = ['canyon-trailhead', 'canyon-floor', 'canyon-plain'] as const;

const _pose: Pose = { x: 0, z: 0, tx: 0, tz: 1 };

/** Yaw to `heading`, then tip the nose up by `pitch`. */
export function tilted(heading: number, pitch: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, heading, 0, 'YXZ'));
}

export class Site {
  readonly glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private readonly batches: StaticBatch[];
  private readonly colliders: RAPIER.Collider[] = [];
  private built = false;

  constructor(
    readonly ctx: GameContext,
    readonly group: THREE.Group,
  ) {
    this.batches = NAMES.map((name) => new StaticBatch(group, name));
  }

  private stretch(s: number): number {
    return s < STRETCH[0] ? 0 : s < STRETCH[1] ? 1 : 2;
  }

  /** Lit, vertex-coloured, shadow-casting parts of the stretch that holds `s` (world space). */
  paint(s: number): Sculpt {
    return this.batches[this.stretch(s)].sculpt(paintMaterial());
  }

  /** Self-lit parts of that stretch. Colours are raised to GLOW when the meshes are built. */
  glow(s: number): Sculpt {
    return this.batches[this.stretch(s)].sculpt(this.glowMaterial, false);
  }

  /** Merge a kit prop that was placed (and has its colliders) into the stretch that holds `s`. */
  bake(s: number, prop: PropLike): void {
    this.batches[this.stretch(s)].bake(prop);
  }

  /** Ground height. */
  y(x: number, z: number): number {
    return this.ctx.terrain.heightAt(x, z);
  }

  /** Ground height on the course, `side` metres right of the line. */
  floor(s: number, side = 0): number {
    poseAt(s, side, _pose);
    return this.ctx.terrain.heightAt(_pose.x, _pose.z);
  }

  /** Rise per metre of travel along the line at `s`. */
  slope(s: number): number {
    return (this.floor(s + 1) - this.floor(s - 1)) / 2;
  }

  /**
   * Distance from the line, on one side (`sign` ±1), at which the ground first stands `rise`
   * above the line's own height: the foot of the canyon wall for a small rise, the wall face
   * higher up. `limit` if it never does.
   */
  wall(s: number, sign: number, rise: number, limit = 24): number {
    const base = this.floor(s);
    for (let d = 3; d <= limit; d += 0.25) {
      if (this.floor(s, sign * d) >= base + rise) return d;
    }
    return limit;
  }

  hull(spec: HullSpec, friction = 0.8): void {
    const desc = this.ctx.rapier.ColliderDesc.convexHull(spec.points);
    if (!desc) return;
    this.colliders.push(this.ctx.physics.addStatic(desc, { position: { x: spec.at[0], y: spec.at[1], z: spec.at[2] }, friction }));
  }

  box(spec: BoxSpec): void {
    const desc = this.ctx.rapier.ColliderDesc.cuboid(spec.half[0], spec.half[1], spec.half[2]);
    this.colliders.push(this.ctx.physics.addStatic(desc, { position: { x: spec.at[0], y: spec.at[1], z: spec.at[2] }, rotation: spec.rotation }));
  }

  /** An upright box turned to `heading`. */
  post(x: number, y: number, z: number, hx: number, hy: number, hz: number, heading = 0): void {
    this.colliders.push(this.ctx.physics.addStaticBox({ x, y, z }, { x: hx, y: hy, z: hz }, heading));
  }

  /** Create the merged meshes. Call once, when everything is in. */
  build(): void {
    if (this.built) return;
    this.built = true;
    for (const batch of this.batches) {
      batch.sculpt(this.glowMaterial, false).fade(() => GLOW);
      batch.build();
    }
  }

  dispose(): void {
    for (const collider of this.colliders) this.ctx.physics.removeStatic(collider);
    this.colliders.length = 0;
    for (const batch of this.batches) batch.dispose();
    this.glowMaterial.dispose();
  }
}

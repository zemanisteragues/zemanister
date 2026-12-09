/**
 * What every part of the stadium is built with: merged geometry per material (the whole static
 * place is a handful of draw calls) and static colliders placed in the stadium frame.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../../config';
import type { GameContext } from '../../../types';
import { glow } from '../../materials';
import { Sculpt, paintMaterial } from '../../props';
import { YAW, makeRoot, worldX, worldZ } from './frame';

export interface SolidOptions {
  /** Turn about the vertical axis, as a local heading. */
  yaw?: number;
  /** Then tip about the turned X axis, then roll about the turned Z axis. */
  pitch?: number;
  roll?: number;
  friction?: number;
  restitution?: number;
  /** A net: whatever hits it keeps none of its bounce. */
  net?: boolean;
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export class Builder {
  readonly root: THREE.Group;
  /** Lit paint that casts shadows: structures. */
  readonly body = new Sculpt();
  /** Lit paint that only receives them: thin and low things. */
  readonly trim = new Sculpt();
  /** The turf and what is painted on it. Both lie flat; the lines sit a hair above the grass. */
  readonly turf = new Sculpt();
  readonly lines = new Sculpt();
  /** Self-lit parts in the zone colour that never change. */
  readonly lamps = new Sculpt();
  readonly detail: number;
  readonly rich: boolean;

  private readonly colliders: RAPIER.Collider[] = [];
  private readonly owned: { dispose(): void }[] = [];

  constructor(
    readonly ctx: GameContext,
    name: string,
  ) {
    this.root = makeRoot(name);
    this.detail = ctx.quality.settings.detail;
    this.rich = this.detail >= 0.6;
    ctx.scene.add(this.root);
  }

  /** Box collider centred at (x, y, z) in the stadium frame. */
  solid(x: number, y: number, z: number, hx: number, hy: number, hz: number, o: SolidOptions = {}): RAPIER.Collider {
    const R = this.ctx.rapier;
    const desc = R.ColliderDesc.cuboid(hx, hy, hz);
    if (o.net) desc.setRestitutionCombineRule(R.CoefficientCombineRule.Min);
    _q.setFromEuler(_e.set(o.pitch ?? 0, YAW + (o.yaw ?? 0), o.roll ?? 0, 'YXZ'));
    const collider = this.ctx.physics.addStatic(desc, {
      position: { x: worldX(x, z), y, z: worldZ(x, z) },
      rotation: _q,
      friction: o.friction ?? 0.8,
      restitution: o.net ? 0 : o.restitution,
    });
    this.colliders.push(collider);
    return collider;
  }

  /** Upright cylinder collider standing on the ground at (x, z). */
  post(x: number, z: number, height: number, radius: number): void {
    const desc = this.ctx.rapier.ColliderDesc.cylinder(height / 2, radius);
    this.colliders.push(this.ctx.physics.addStatic(desc, { position: { x: worldX(x, z), y: height / 2, z: worldZ(x, z) }, friction: 0.6 }));
  }

  /** Convex collider through points given in the stadium frame as [x, y, z, x, y, z, …]. */
  hull(points: readonly number[], o: SolidOptions = {}): void {
    const R = this.ctx.rapier;
    const world = new Float32Array(points.length);
    for (let i = 0; i < points.length; i += 3) {
      world[i] = worldX(points[i], points[i + 2]);
      world[i + 1] = points[i + 1];
      world[i + 2] = worldZ(points[i], points[i + 2]);
    }
    const desc = R.ColliderDesc.convexHull(world);
    if (!desc) return;
    if (o.net) desc.setRestitutionCombineRule(R.CoefficientCombineRule.Min);
    this.colliders.push(this.ctx.physics.addStatic(desc, { friction: o.friction ?? 0.8, restitution: o.net ? 0 : o.restitution }));
  }

  /** Something to release with the place. */
  own<T extends { dispose(): void }>(item: T): T {
    this.owned.push(item);
    return item;
  }

  /** Create the merged meshes. Call once, when every part has been added. */
  finish(): void {
    const paint = paintMaterial();
    const add = (sculpt: Sculpt, material: THREE.Material, cast: boolean, name: string): void => {
      const geometry = this.own(sculpt.build());
      if (!geometry.getIndex()?.count) return;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      this.root.add(mesh);
    };
    add(this.body, paint, true, 'stadium-structures');
    add(this.trim, paint, false, 'stadium-trim');
    // Flat on the level disc: pulled towards the camera so the grass never fights the ground,
    // while the tyre tracks (drawn with a stronger pull) still show on it. The lines get the
    // same pull, so they stay above the grass and below anything standing on it.
    const flat = (factor: number, units: number): THREE.Material => {
      const material = this.own(paint.clone());
      material.polygonOffset = true;
      material.polygonOffsetFactor = factor;
      material.polygonOffsetUnits = units;
      return material;
    };
    const grass = flat(-1, -1);
    add(this.turf, grass, false, 'stadium-turf');
    add(this.lines, grass, false, 'stadium-lines');
    const lamps = this.own(this.lamps.build());
    if (lamps.getIndex()?.count) {
      const mesh = new THREE.Mesh(lamps, glow(PALETTE.turf, 1.9));
      mesh.name = 'stadium-lamps';
      this.root.add(mesh);
    }
  }

  dispose(): void {
    for (const collider of this.colliders) this.ctx.physics.removeStatic(collider);
    this.colliders.length = 0;
    for (const item of this.owned) item.dispose();
    this.owned.length = 0;
    this.root.removeFromParent();
  }
}

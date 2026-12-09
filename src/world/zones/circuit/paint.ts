/**
 * Flat paint on the level ground of the disc: the track surface, its lines and kerbs, the grid,
 * arrows. Everything goes into ONE vertex-coloured mesh that faces straight up, so the whole
 * circuit floor is a single draw call that only receives shadows.
 */
import * as THREE from 'three';
import { paintMaterial } from '../../props';
import { poseAt, stations, type TrackPose } from './layout';

/** Height of the track surface above the ground: clear of z-fighting, too low to see as a step. */
export const SURFACE_Y = 0.03;
/** Markings painted on top of the surface. */
export const MARK_Y = 0.055;

const _c = new THREE.Color();
const _a: TrackPose = { x: 0, z: 0, tx: 0, tz: 1, k: 0 };
const _b: TrackPose = { x: 0, z: 0, tx: 0, tz: 1, k: 0 };

export class GroundPaint {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private geometry: THREE.BufferGeometry | null = null;
  private material: THREE.Material | null = null;
  private mesh: THREE.Mesh | null = null;

  /** One quad at height `y`; corners near-left, near-right, far-right, far-left (counter-clockwise from above). */
  quad(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number, y: number, color: string): void {
    this.pos.push(ax, y, az, bx, y, bz, cx, y, cz, ax, y, az, cx, y, cz, dx, y, dz);
    _c.set(color);
    for (let i = 0; i < 6; i++) this.col.push(_c.r, _c.g, _c.b);
  }

  /** A quad given by its corners in order round it, either way round: it is turned to face up. */
  patch(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number, y: number, color: string): void {
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) >= 0) this.quad(ax, az, bx, bz, cx, cz, dx, dz, y, color);
    else this.quad(dx, dz, cx, cz, bx, bz, ax, az, y, color);
  }

  /**
   * A band along the track from `from` to `to` metres round the lap, between `left` and `right`
   * metres to the driver's right of the centre-line. `color` may depend on the piece.
   */
  ribbon(from: number, to: number, left: number, right: number, y: number, color: string | ((index: number) => string), straight = 6, arc = 1.4): void {
    const cuts = stations(from, to, straight, arc);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const tint = typeof color === 'string' ? color : color(i);
      poseAt(cuts[i], 0, _a);
      poseAt(cuts[i + 1], 0, _b);
      this.quad(
        _a.x - _a.tz * left, _a.z + _a.tx * left,
        _a.x - _a.tz * right, _a.z + _a.tx * right,
        _b.x - _b.tz * right, _b.z + _b.tx * right,
        _b.x - _b.tz * left, _b.z + _b.tx * left,
        y, tint,
      );
    }
  }

  /** A rectangle `across` × `along` metres centred on a track pose, shifted `side` metres to the right. */
  rect(pose: TrackPose, side: number, across: number, along: number, y: number, color: string): void {
    const cx = pose.x - pose.tz * side;
    const cz = pose.z + pose.tx * side;
    const rx = (-pose.tz * across) / 2;
    const rz = (pose.tx * across) / 2;
    const fx = (pose.tx * along) / 2;
    const fz = (pose.tz * along) / 2;
    this.quad(cx - rx - fx, cz - rz - fz, cx + rx - fx, cz + rz - fz, cx + rx + fx, cz + rz + fz, cx - rx + fx, cz - rz + fz, y, color);
  }

  /** An arrowhead pointing along the pose's direction of travel, `size` metres from wing to tip. */
  chevron(pose: TrackPose, side: number, size: number, y: number, color: string): void {
    const cx = pose.x - pose.tz * side;
    const cz = pose.z + pose.tx * side;
    const at = (across: number, along: number): [number, number] => [cx - pose.tz * across + pose.tx * along, cz + pose.tx * across + pose.tz * along];
    const thick = size * 0.42;
    const [ax, az] = at(-size, -size * 0.5);
    const [bx, bz] = at(0, size * 0.5 - thick);
    const [tx, tz] = at(0, size * 0.5);
    const [dx, dz] = at(-size, -size * 0.5 + thick);
    this.quad(ax, az, bx, bz, tx, tz, dx, dz, y, color);
    const [ex, ez] = at(size, -size * 0.5);
    const [fx, fz] = at(size, -size * 0.5 + thick);
    this.quad(ex, ez, fx, fz, tx, tz, bx, bz, y, color);
  }

  build(parent: THREE.Object3D): void {
    if (this.mesh || this.pos.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    const count = this.pos.length / 3;
    const normals = new Float32Array(this.pos.length);
    for (let i = 0; i < count; i++) normals[i * 3 + 1] = 1;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geometry.computeBoundingSphere();
    // The paint lies on the level ground: the offset keeps it from z-fighting far from the camera.
    const material = paintMaterial().clone();
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    material.polygonOffsetUnits = -2;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'circuit-paint';
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.geometry = geometry;
    this.material = material;
    this.mesh = mesh;
    this.pos.length = 0;
    this.col.length = 0;
  }

  get triangles(): number {
    return this.geometry ? this.geometry.getAttribute('position').count / 3 : this.pos.length / 9;
  }

  dispose(): void {
    this.mesh?.removeFromParent();
    this.geometry?.dispose();
    this.material?.dispose();
    this.mesh = null;
  }
}

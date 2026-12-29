/**
 * Conservative terrain occlusion on a heightfield. Look along the nearer of the
 * two horizontal axes. A ray above the ground at a near grid line and below it
 * at a second grid line must cross the opaque surface between them. Test the
 * whole box enclosing a candidate sphere, never just the centre of a draw.
 *
 * world/terrain/tiles.ts cuts independent four-cell blocks. On a block boundary
 * the surface is piecewise linear along that grid line, with skipped vertices
 * within 4 mm of the drawn edge. Sample every vertex on the line. Leave 10 cm
 * clearance for merging and arithmetic, and stay well inside the unbent field.
 * A minimum hierarchy over 64 intervals bounds an entire footprint in at most
 * seven steps. One near maximum is deliberately stricter than necessary.
 */
import * as THREE from 'three';
import { BEND } from '../render/bend';
import type { GameContext } from '../types';

const WIDTH = 64;
const MARGIN = 0.1;
const NEAR_HALF = 8;
// Bound the precise matrix checks even when a whole site is under the horizon.
const MAX_CHECKS = 32;

export class Ridge {
  private readonly tree = new Float32Array(WIDTH * 2);
  private alongX = false;
  private sign = 1;
  private depth = 0;
  private base = 0;
  private scale = 0;
  private nearSlope = 0;
  private peakSlope = 0;
  private centerX = 0;
  private centerZ = 0;
  private radius = 0;
  private checked = 0;

  /** New profiles every frame include the current terrain, even immediately after a dig. */
  prepare(ctx: GameContext): boolean {
    const { camera, worlds, state } = ctx;
    const world = worlds.current;
    if (world.surface !== 'field' || !world.landforms.length || world.id !== worlds.shown ||
      worlds.travelling || state.photo || state.inspecting || state.cinematic || state.transit ||
      ctx.flight?.busy || ctx.expedition?.active || ctx.scene.overrideMaterial || BEND[2] || BEND[11]) return false;
    // The first profile is at least a metre from the eye. The whole near plane
    // must lie closer, even on a very wide screen.
    const p = camera.projectionMatrix.elements;
    if (camera.view?.enabled || camera.filmOffset || camera.near ** 2 * (1 + 1 / p[0] ** 2 + 1 / p[5] ** 2) >= 1) return false;
    const ground = ctx.terrain.of(world.id);
    if (!ground.object?.visible || !camera.layers.test(ground.object.layers)) return false;
    const eye = camera.position;
    const q = camera.quaternion;
    const fx = -2 * (q.x * q.z + q.w * q.y);
    const fz = 2 * (q.x * q.x + q.y * q.y) - 1;
    const x = this.alongX = Math.abs(fx) > Math.abs(fz);
    const sign = this.sign = Math.sign(x ? fx : fz);
    const cell = world.size / world.cells;
    const block = cell * 4;
    const ax = eye.x - world.center[0], az = eye.z - world.center[1];
    this.centerX = -ax;
    this.centerZ = -az;
    this.radius = Math.min(world.radius, world.rimEnd) - 2 * block;
    const along = x ? ax : az;
    const side = x ? az : ax;
    const near = sign * Math.ceil((sign * along + 1) / block) * block;
    const mid = Math.round(side / cell) * cell;
    const limit = this.radius * this.radius;
    if (!sign || ax * ax + az * az >= limit || near * near + (Math.abs(mid) + NEAR_HALF * cell) ** 2 >= limit) return false;
    let high = -Infinity;
    for (let i = -NEAR_HALF; i <= NEAR_HALF; i++) {
      const offset = mid + i * cell;
      high = Math.max(high, ground.heightAt(world.center[0] + (x ? near : offset), world.center[1] + (x ? offset : near)));
    }
    if (high + MARGIN >= eye.y) return false;
    this.nearSlope = (high + MARGIN - eye.y) / Math.abs(near - along);
    // A far footprint must project inside the sampled near span, including
    // half a cell for the offset of the eye from the middle grid vertex.
    const far = near + sign * 4 * block;
    if (far * far >= limit) return false;
    const distance = this.depth = Math.abs(far - along);
    if (WIDTH / 2 * Math.abs(near - along) / distance + 0.5 > NEAR_HALF) return false;
    this.scale = distance / cell;
    this.base = WIDTH / 2 + (side - mid) / cell;
    let peak = -Infinity;
    let previous = -Infinity;
    for (let i = 0; i <= WIDTH; i++) {
      const offset = mid + (i - WIDTH / 2) * cell;
      const height = far * far + offset * offset < limit
        ? ground.heightAt(world.center[0] + (x ? far : offset), world.center[1] + (x ? offset : far)) : -Infinity;
      const slope = (height - eye.y - MARGIN) / distance;
      peak = Math.max(peak, slope);
      if (i) this.tree[WIDTH + i - 1] = Math.min(previous, slope);
      previous = slope;
    }
    if (peak <= 0) return false; // Open plain, no ridge above the eye.
    this.peakSlope = peak;
    for (let i = WIDTH - 1; i; i--) this.tree[i] = Math.min(this.tree[i * 2], this.tree[i * 2 + 1]);
    this.checked = 0;
    return true;
  }

  private behind(dx: number, dy: number, dz: number, r: number): boolean {
    const depth = this.sign * (this.alongX ? dx : dz);
    const front = depth - r, back = depth + r;
    if (front <= this.depth) return false;
    const top = (dy + r) / (dy < -r ? back : front);
    if (top >= this.peakSlope || (dy - r) / (dy > r ? back : front) <= this.nearSlope) return false;
    const side = this.alongX ? dz : dx;
    let start = Math.floor(this.base + this.scale * (side - r) / (side > r ? back : front));
    let end = Math.ceil(this.base + this.scale * (side + r) / (side < -r ? back : front));
    if (start < 0 || end > WIDTH || start >= end) return false;
    for (start += WIDTH, end += WIDTH; start < end; start >>= 1, end >>= 1) {
      if ((start & 1) && this.tree[start++] <= top) return false;
      if ((end & 1) && this.tree[--end] <= top) return false;
    }
    return true;
  }

  hidden(ctx: GameContext, mesh: THREE.Object3D, dx: number, dy: number, dz: number, radius: number): boolean {
    if (this.checked >= MAX_CHECKS || !this.behind(dx, dy, dz, radius) || !mesh.visible ||
        (mesh.castShadow && ctx.quality.settings.shadows) || !(mesh instanceof THREE.Mesh) ||
        mesh instanceof THREE.InstancedMesh || mesh instanceof THREE.SkinnedMesh || mesh instanceof THREE.BatchedMesh ||
        mesh.geometry instanceof THREE.InstancedBufferGeometry || mesh.morphTargetInfluences ||
        mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
    const material = mesh.material;
    if (!(material instanceof THREE.MeshBasicMaterial || material instanceof THREE.MeshStandardMaterial) ||
        !material.depthTest || material.depthFunc !== THREE.LessEqualDepth || material.polygonOffset ||
        material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ||
        ('displacementMap' in material && material.displacementMap)) return false;
    const sphere = mesh.geometry.boundingSphere;
    const attr = mesh.geometry.attributes.position;
    if (!sphere || !attr || attr.usage !== THREE.StaticDrawUsage || attr.version) return false;
    // The distance cull's matrix can be one frame old. Recheck the actual pose,
    // with row lengths bounding each axis even under a nonuniform parent scale.
    this.checked++;
    mesh.updateWorldMatrix(true, false);
    const e = mesh.matrixWorld.elements;
    const c = sphere.center;
    const eye = ctx.camera.position;
    dx = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12] - eye.x;
    dy = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13] - eye.y;
    dz = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14] - eye.z;
    const r = sphere.radius * Math.sqrt(Math.max(
      e[0] ** 2 + e[4] ** 2 + e[8] ** 2, e[1] ** 2 + e[5] ** 2 + e[9] ** 2, e[2] ** 2 + e[6] ** 2 + e[10] ** 2,
    )) + MARGIN;
    return (Math.abs(dx - this.centerX) + r) ** 2 + (Math.abs(dz - this.centerZ) + r) ** 2 < this.radius ** 2 && this.behind(dx, dy, dz, r);
  }
}

/**
 * What a place needs to make its own things breakable, and the sparks of a break.
 *
 * The service that decides when a prop gives way is `ctx.breakables` (core/breakables); it
 * asks the prop's owner for the pieces that fall. Kit props placed through a PropSet answer
 * by themselves (see `BreakSpec` in props.ts). For everything else there are two answers here:
 *
 *   breakLive(ctx, object, { kind, colliders })      an object with meshes of its own: it is lifted
 *                                                    out of the scene, falls as one body and is
 *                                                    put back where it hung
 *   carveBreakable(ctx, { kind, meshes, region, colliders })
 *                                                    part of a merged mesh: the triangles inside
 *                                                    a box are copied into a twin that falls,
 *                                                    and hidden in the merged mesh meanwhile
 *
 * Both return the service's handle; call `remove()` on it when the place is disposed.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../config';
import { BEND_PARS, BEND_UNIFORM } from '../render/bend';
import type { BreakableHandle, BreakHit, BreakKind, BreakPiece, GameContext, ImpactKind, Vec3Like } from '../types';

/* ================================================================== sparks */

/** Particles in the pool: enough for three breaks at once at full detail. */
const POOL = 240;
/** How hard the sparks fall, as a multiple of the world's gravity: they are small and hot, not floaty. */
const SPARK_GRAVITY = 1.3;

const VERTEX = /* glsl */ `
uniform float uScale;
attribute vec3 aColor;
attribute float aSize;
varying vec3 vColor;
${BEND_PARS}
void main() {
	vColor = aColor;
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	// Drawn where the world's bend draws the prop they fly from; their size is that of where they are.
	gl_Position = projectionMatrix * zemanisterBent( mv );
	gl_PointSize = aSize * uScale / max( 0.2, - mv.z );
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vColor;
void main() {
	vec2 d = gl_PointCoord * 2.0 - 1.0;
	float r2 = dot( d, d );
	if ( r2 > 1.0 ) discard;
	// A hot core with a soft edge: it reads as a spark with the bloom off as well.
	float core = 1.0 - r2;
	gl_FragColor = vec4( vColor * ( 0.3 + 0.7 * core * core ), 1.0 );
	#include <colorspace_fragment>
}
`;

export interface BreakFx {
  /**
   * Sparks where a prop was struck, thrown on along `velocity` (m/s). `lamp` is where its
   * lantern was, if it carried one: glass and a few last sparks fall from there.
   */
  burst(point: Vec3Like, velocity: Vec3Like, kind: BreakKind, lamp?: Vec3Like | null): void;
  update(dt: number): void;
  dispose(): void;
}

const _size = new THREE.Vector2();
const _hot = new THREE.Color();
const _cool = new THREE.Color();

/** One pooled point cloud for every break: a single draw call, and none at all while nothing is breaking. */
export function createBreakFx(ctx: GameContext): BreakFx {
  const position = new THREE.BufferAttribute(new Float32Array(POOL * 3), 3);
  const color = new THREE.BufferAttribute(new Float32Array(POOL * 3), 3);
  const size = new THREE.BufferAttribute(new Float32Array(POOL), 1);
  position.setUsage(THREE.DynamicDrawUsage);
  color.setUsage(THREE.DynamicDrawUsage);
  size.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('aColor', color);
  geometry.setAttribute('aSize', size);

  const material = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 900 }, zemanisterBend: BEND_UNIFORM },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'break-sparks';
  // The particles are in world space and go anywhere: nothing to cull by.
  points.frustumCulled = false;
  ctx.scene.add(points);

  const p = position.array as Float32Array;
  const c = color.array as Float32Array;
  const s = size.array as Float32Array;
  const velocity = new Float32Array(POOL * 3);
  const tint = new Float32Array(POOL * 3);
  /** Seconds left, and the whole life it was given. */
  const life = new Float32Array(POOL);
  const span = new Float32Array(POOL);
  const size0 = new Float32Array(POOL);
  const floor = new Float32Array(POOL);
  const gravity = new Float32Array(POOL);
  /** Twinkle rate of a glass glint, rad/s; 0 for a spark. */
  const twinkle = new Float32Array(POOL);
  let next = 0;
  let alive = 0;
  /** Frames drawn so far: the cloud is drawn empty for the first few, so its program is compiled before play. */
  let warm = 0;

  const spawn = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    seconds: number,
    metres: number,
    tone: THREE.Color,
    ground: number,
    fall: number,
    flicker: number,
  ): void => {
    const i = next;
    next = (next + 1) % POOL;
    p[i * 3] = x;
    p[i * 3 + 1] = y;
    p[i * 3 + 2] = z;
    velocity[i * 3] = vx;
    velocity[i * 3 + 1] = vy;
    velocity[i * 3 + 2] = vz;
    tint[i * 3] = tone.r;
    tint[i * 3 + 1] = tone.g;
    tint[i * 3 + 2] = tone.b;
    life[i] = span[i] = seconds;
    size0[i] = metres;
    floor[i] = ground;
    gravity[i] = fall;
    twinkle[i] = flicker;
  };

  const amount = (): number => (0.4 + 0.6 * ctx.quality.settings.detail) * (ctx.reducedMotion ? 0.35 : 1);

  return {
    burst(point, hit, kind, lamp) {
      const speed = Math.hypot(hit.x, hit.y, hit.z);
      const share = amount() * (0.55 + 0.45 * Math.min(1, speed / 14));
      const calm = ctx.reducedMotion ? 0.5 : 1;
      const fall = Math.abs(ctx.physics.gravityAt(point.x, point.z)) * SPARK_GRAVITY;
      // With no bloom to carry them the sparks are drawn larger.
      const grain = ctx.quality.settings.bloom ? 1 : 1.45;
      // Where the sparks skip: the ground, or the deck the prop stood on (it was struck about bumper height above that).
      const ground = Math.max(ctx.terrain ? ctx.terrain.heightAt(point.x, point.z) + 0.03 : -Infinity, point.y - 0.9);
      ctx.renderer.getDrawingBufferSize(_size);
      material.uniforms.uScale.value = _size.y / (2 * Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov) / 2));

      // A cone is rubber: a few pale chips, no fire.
      const metal = kind !== 'cone';
      const count = Math.round((metal ? 34 : 8) * share);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const out = (metal ? 1.5 + Math.random() * 4.5 : 0.6 + Math.random() * 1.6) * calm;
        const along = (0.25 + Math.random() * 0.7) * calm;
        if (metal) _hot.set(Math.random() < 0.35 ? '#ffffff' : Math.random() < 0.6 ? PALETTE.accent3 : PALETTE.accent).multiplyScalar(2.4);
        else _hot.set(Math.random() < 0.5 ? PALETTE.hull : PALETTE.accent).multiplyScalar(1.1);
        spawn(
          point.x + (Math.random() - 0.5) * 0.2,
          point.y + (Math.random() - 0.5) * 0.3,
          point.z + (Math.random() - 0.5) * 0.2,
          hit.x * along + Math.cos(a) * out,
          Math.max(0, hit.y) * along + (0.6 + Math.random() * 3.6) * calm,
          hit.z * along + Math.sin(a) * out,
          (metal ? 0.35 : 0.5) + Math.random() * 0.55,
          (metal ? 0.08 + Math.random() * 0.09 : 0.08 + Math.random() * 0.05) * grain,
          _hot,
          ground,
          fall,
          0,
        );
      }

      if (!lamp) return;
      // The lantern: its glass comes down glinting, with the last of its current.
      const shards = Math.round(22 * share);
      _cool.set(PALETTE.glass).multiplyScalar(2.2);
      for (let i = 0; i < shards; i++) {
        const a = Math.random() * Math.PI * 2;
        const out = (0.5 + Math.random() * 2.6) * calm;
        const glass = i % 3 !== 0;
        if (!glass) _hot.set(Math.random() < 0.5 ? '#ffffff' : PALETTE.accent3).multiplyScalar(2.6);
        spawn(
          lamp.x + (Math.random() - 0.5) * 0.3,
          lamp.y + (Math.random() - 0.5) * 0.25,
          lamp.z + (Math.random() - 0.5) * 0.3,
          hit.x * 0.3 * calm + Math.cos(a) * out,
          (Math.random() * 2.4 - 0.4) * calm,
          hit.z * 0.3 * calm + Math.sin(a) * out,
          0.6 + Math.random() * 0.7,
          (glass ? 0.07 + Math.random() * 0.05 : 0.08 + Math.random() * 0.07) * grain,
          glass ? _cool : _hot,
          ground,
          fall * (glass ? 0.55 : 1),
          glass && !ctx.reducedMotion ? 18 + Math.random() * 16 : 0,
        );
      }
    },
    update(dt) {
      if (warm < 8) warm++;
      let live = 0;
      for (let i = 0; i < POOL; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) {
          s[i] = 0;
          continue;
        }
        live++;
        const o = i * 3;
        velocity[o + 1] -= gravity[i] * dt;
        // Thin air: a little drag is enough to round the arcs off.
        const drag = 1 - 0.9 * dt;
        velocity[o] *= drag;
        velocity[o + 2] *= drag;
        p[o] += velocity[o] * dt;
        p[o + 1] += velocity[o + 1] * dt;
        p[o + 2] += velocity[o + 2] * dt;
        if (p[o + 1] < floor[i] && velocity[o + 1] < 0) {
          // One skip off the ground, most of the speed gone.
          p[o + 1] = floor[i];
          velocity[o + 1] *= -0.35;
          velocity[o] *= 0.5;
          velocity[o + 2] *= 0.5;
        }
        const left = life[i] / span[i];
        const blink = twinkle[i] > 0 ? 0.55 + 0.45 * Math.sin(life[i] * twinkle[i]) : 1;
        const level = left * (2 - left) * blink;
        c[o] = tint[o] * level;
        c[o + 1] = tint[o + 1] * level;
        c[o + 2] = tint[o + 2] * level;
        s[i] = size0[i] * (0.45 + 0.55 * left);
      }
      if (live > 0 || alive > 0) {
        position.needsUpdate = true;
        color.needsUpdate = true;
        size.needsUpdate = true;
      }
      alive = live;
      points.visible = live > 0 || warm < 8;
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/* ======================================================== defaults by kind */

/** Mass (kg) of what falls when nobody says otherwise. */
export const BREAK_MASS: Readonly<Record<BreakKind, number>> = { post: 14, sign: 16, cone: 2.5, rail: 15, panel: 60, mast: 60 };

const _wp = new THREE.Vector3();
const _wq = new THREE.Quaternion();
const _ws = new THREE.Vector3();
const _box = new THREE.Box3();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m3 = new THREE.Matrix3();

/* ============================================================ live objects */

export interface LiveBreakOptions {
  kind: BreakKind;
  /** The static colliders that stand for it while it is whole. */
  colliders: readonly RAPIER.Collider[];
  /**
   * Shapes of the falling body, in the object's own space at the size it stands (its world
   * scale applied). Called on every break; make new ones each time. Default: one box around
   * everything the object draws.
   */
  shapes?(): RAPIER.ColliderDesc[];
  /**
   * Height of the falling body's middle above the object's origin, metres at the size it
   * stands. Default: half the height of what it draws.
   */
  middle?: number;
  /** Default by kind (a post 14 kg). */
  mass?: number;
  /** What it sounds like when it lands. Default 'metal'. */
  impact?: ImpactKind;
  /** See BreakableDef: break speed, the share of its speed the rover keeps, and whether it carries a lamp. */
  speed?: number;
  carry?: number;
  lit?: boolean;
  /** The part the rover can strike, about the object's origin. Default: measured from what it draws. */
  radius?: number;
  height?: number;
  base?: number;
  /**
   * Called as it gives way, still standing: go dark, stop moving, swap to the broken look.
   * Whatever it returns (a stump, in the object's own space) stays where the object stood
   * until the prop is put back.
   */
  onBreak?(object: THREE.Object3D, hit: BreakHit): THREE.Object3D | void;
  /** Called once it hangs where it was again. Undo `onBreak`. */
  onRestore?(object: THREE.Object3D): void;
}

export interface LivePieces {
  shatter(hit: BreakHit): BreakPiece[];
  restore(): void;
}

/** Height range of everything `object` draws, in metres above its origin (it must stand upright). */
function drawnHeights(object: THREE.Object3D): { bottom: number; top: number; radius: number } {
  object.updateWorldMatrix(true, true);
  _box.setFromObject(object);
  object.getWorldPosition(_wp);
  if (_box.isEmpty()) return { bottom: 0, top: 1, radius: 0.5 };
  const radius = Math.max(_box.max.x - _wp.x, _wp.x - _box.min.x, _box.max.z - _wp.z, _wp.z - _box.min.z);
  return { bottom: _box.min.y - _wp.y, top: _box.max.y - _wp.y, radius };
}

/**
 * The two halves of a break for an object with meshes of its own, without registering it:
 * `shatter` lifts the object out of its parent into a holder whose origin is the object's
 * middle (a body with its origin at its foot can end up under the ground when it lies down)
 * and hands that over as the one piece; `restore` hangs it back where it was.
 */
export function livePieces(ctx: GameContext, object: THREE.Object3D, opts: LiveBreakOptions): LivePieces {
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  let parent: THREE.Object3D | null = null;
  let stays: THREE.Object3D | null = null;
  let down = false;

  return {
    shatter(hit) {
      if (down) return [];
      down = true;
      parent = object.parent;
      position.copy(object.position);
      quaternion.copy(object.quaternion);
      scale.copy(object.scale);
      object.updateWorldMatrix(true, false);
      object.matrixWorld.decompose(_wp, _wq, _ws);

      const left = opts.onBreak?.(object, hit);
      if (left) {
        stays = left;
        left.position.copy(position);
        left.quaternion.copy(quaternion);
        left.scale.copy(scale);
        (parent ?? ctx.scene).add(left);
      }

      let middle = opts.middle;
      let descs = opts.shapes?.();
      if (middle === undefined || !descs || descs.length === 0) {
        const drawn = drawnHeights(object);
        middle ??= (drawn.bottom + drawn.top) / 2;
        if (!descs || descs.length === 0) {
          const half = Math.max(0.05, (drawn.top - drawn.bottom) / 2);
          const across = Math.max(0.05, drawn.radius * 0.7);
          descs = [ctx.rapier.ColliderDesc.cuboid(across, half, across).setTranslation(0, (drawn.bottom + drawn.top) / 2, 0)];
        }
      }
      // Decompose again: measuring what it draws used the scratch vectors.
      object.matrixWorld.decompose(_wp, _wq, _ws);
      for (const desc of descs) desc.setTranslation(desc.translation.x, desc.translation.y - middle, desc.translation.z);

      const holder = new THREE.Group();
      holder.name = `${object.name || opts.kind}-falling`;
      holder.position.copy(_v.set(0, middle, 0).applyQuaternion(_wq).add(_wp));
      holder.quaternion.copy(_wq);
      holder.add(object);
      object.position.set(0, -middle, 0);
      object.quaternion.identity();
      object.scale.copy(_ws);
      return [{ object: holder, colliders: descs, mass: opts.mass ?? BREAK_MASS[opts.kind], impact: opts.impact ?? 'metal' }];
    },
    restore() {
      if (!down) return;
      down = false;
      (parent ?? ctx.scene).add(object);
      object.position.copy(position);
      object.quaternion.copy(quaternion);
      object.scale.copy(scale);
      if (stays) {
        stays.removeFromParent();
        stays = null;
      }
      opts.onRestore?.(object);
    },
  };
}

/**
 * Make an object with meshes of its own breakable: something a place built and added to the
 * scene, standing upright where it belongs, with `colliders` the static colliders made for it.
 * When the rover rams it the whole object falls as one body (pass `shapes` for a collision
 * shape tighter than its bounding box) and it is hung back where it was, out of sight, later.
 *
 *   const handle = breakLive(ctx, sign, { kind: 'sign', colliders: [post] });
 *   …
 *   handle.remove();   // from the place's dispose, before it removes the colliders
 */
export function breakLive(ctx: GameContext, object: THREE.Object3D, opts: LiveBreakOptions): BreakableHandle {
  const pieces = livePieces(ctx, object, opts);
  let radius = opts.radius;
  let height = opts.height;
  let base = opts.base;
  if (radius === undefined || height === undefined) {
    const drawn = drawnHeights(object);
    radius ??= drawn.radius;
    height ??= drawn.top;
    base ??= Math.max(0, drawn.bottom);
  }
  object.getWorldPosition(_wp);
  return ctx.breakables.add({
    kind: opts.kind,
    position: { x: _wp.x, y: _wp.y, z: _wp.z },
    radius,
    height,
    base,
    colliders: opts.colliders,
    speed: opts.speed,
    carry: opts.carry,
    lit: opts.lit,
    shatter: pieces.shatter,
    restore: pieces.restore,
  });
}

/* ============================================================ merged meshes */

/** An upright box in scene coordinates: its centre on the ground plane, half sizes, turn about +Y, bottom and top. */
export interface CarveRegion {
  x: number;
  z: number;
  /** Half its size across (along its own X) and along (its own Z), before `heading` turns it. */
  halfX: number;
  halfZ: number;
  /** Heading convention of types.ts. Default 0. */
  heading?: number;
  /** Heights of its bottom and top, scene coordinates (a zone disc is at 0). */
  y0: number;
  y1: number;
}

export interface CarveDef {
  kind: BreakKind;
  /** The merged meshes the item is part of. They must keep their geometry for as long as this is registered. */
  meshes: readonly THREE.Mesh[];
  /**
   * A box that holds the item and nothing else: every triangle of `meshes` with all three
   * corners inside falls, so keep it clear of the floor the item stands on and of its neighbours.
   */
  region: CarveRegion;
  /** The static colliders that stand for it while it is whole. */
  colliders: readonly RAPIER.Collider[];
  /** Triangles wholly at or below this height (scene coordinates) stay behind as a stump. Default: none. */
  stumpTop?: number;
  /**
   * Shapes of the falling body, in the twin's space: origin at the middle of the part that
   * falls, axes those of the region. Called on every break. Default: convex hulls that follow
   * what was lifted, a few along its height.
   */
  shapes?(): RAPIER.ColliderDesc[];
  mass?: number;
  impact?: ImpactKind;
  speed?: number;
  carry?: number;
  /** It carries a lamp: its self-lit parts fall dark. */
  lit?: boolean;
  /** The part the rover can strike. Defaults: the region. */
  radius?: number;
  height?: number;
  base?: number;
  /**
   * Seconds for which what falls does not touch the rover's hull (its wheels still feel it):
   * the rover drives through it. For something too wide to be thrown clear, like a row of
   * boards: at speed the rover is on top of it while it is still coming down, and would be
   * tipped up by it. Default 0: struck and solid from the start.
   */
  hullFree?: number;
  /** Called as it gives way and once it is back: for what the merged meshes do not hold (a halo, a pool of light). */
  onBreak?(twin: THREE.Object3D): void;
  onRestore?(): void;
}

interface Lifted {
  mesh: THREE.Mesh;
  /** Offsets into the index (or, without one, into the vertices) of the first corner of every lifted triangle. */
  offsets: Uint32Array;
  /** What stood there: three indices per triangle, or nine coordinates without an index. */
  saved: Uint32Array | Float32Array;
  /** The stretch of the buffer that changes, for a partial upload. */
  from: number;
  count: number;
}

const dimmed = new WeakMap<THREE.Material, THREE.Material>();

/** A self-lit material gone dark: the same material with a tenth of its light, made once. */
function dimOf(material: THREE.Material): THREE.Material {
  if (!(material instanceof THREE.MeshBasicMaterial) || material.map) return material;
  let dark = dimmed.get(material);
  if (!dark) {
    const copy = material.clone();
    copy.color.multiplyScalar(0.08);
    dark = copy;
    dimmed.set(material, dark);
  }
  return dark;
}

/**
 * Make part of a merged mesh breakable: an item a place sculpted into its static batches
 * together with everything else. On the first break the triangles inside `region` are copied
 * into a twin (same materials, so no new draw state); while the item is broken they are
 * collapsed in the merged meshes and the twin lies on the ground; putting it back writes them
 * in again. Nothing is copied or scanned before that first break.
 *
 *   carveBreakable(ctx, { kind: 'post', meshes: [structures, lights], lit: true,
 *     region: { x, z, halfX: 0.5, halfZ: 0.5, y0: 0.02, y1: 4.8 }, stumpTop: 0.36, colliders: [post] });
 */
export function carveBreakable(ctx: GameContext, def: CarveDef): BreakableHandle {
  const region = def.region;
  const heading = region.heading ?? 0;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const cut = Math.max(region.y0, def.stumpTop ?? region.y0);
  const middle = (cut + region.y1) / 2;
  const turn = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, heading);

  let lifted: Lifted[] | null = null;
  let twin: THREE.Group | null = null;
  /** Corners of everything lifted, in the twin's space: the default collision shape is built from these. */
  let cloud: Float32Array | null = null;
  const geometries: THREE.BufferGeometry[] = [];

  /** Scene coordinates to the region's own: x across, y above its middle, z along. */
  const toRegion = (v: THREE.Vector3): THREE.Vector3 => {
    const dx = v.x - region.x;
    const dz = v.z - region.z;
    return v.set(dx * cos - dz * sin, v.y - middle, dx * sin + dz * cos);
  };

  const lift = (): void => {
    lifted = [];
    twin = new THREE.Group();
    twin.name = `${def.kind}-carved`;
    const corners: number[] = [];
    for (const mesh of def.meshes) {
      const geometry = mesh.geometry;
      const at = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!at) continue;
      const index = geometry.getIndex();
      mesh.updateWorldMatrix(true, false);
      // 1 inside the region, 2 inside and low enough to belong to the stump.
      const where = new Uint8Array(at.count);
      for (let i = 0; i < at.count; i++) {
        _v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
        const y = _v.y;
        if (y < region.y0 || y > region.y1) continue;
        toRegion(_v);
        if (Math.abs(_v.x) > region.halfX || Math.abs(_v.z) > region.halfZ) continue;
        where[i] = y <= cut + 1e-4 ? 2 : 1;
      }
      const total = index ? index.count : at.count;
      const offsets: number[] = [];
      for (let o = 0; o + 2 < total; o += 3) {
        const a = where[index ? index.getX(o) : o];
        const b = where[index ? index.getX(o + 1) : o + 1];
        const c = where[index ? index.getX(o + 2) : o + 2];
        if (a === 0 || b === 0 || c === 0) continue;
        if (a === 2 && b === 2 && c === 2) continue;
        // Already collapsed by a neighbour's carve: not ours to take.
        if (index && index.getX(o) === index.getX(o + 1) && index.getX(o) === index.getX(o + 2)) continue;
        offsets.push(o);
      }
      if (offsets.length === 0) continue;

      // The twin's own copy of those triangles, in its own space.
      const normal = geometry.getAttribute('normal');
      const tone = geometry.getAttribute('color');
      const uv = geometry.getAttribute('uv');
      const count = offsets.length * 3;
      const positions = new Float32Array(count * 3);
      const normals = normal ? new Float32Array(count * 3) : null;
      const tones = tone ? new Float32Array(count * tone.itemSize) : null;
      const uvs = uv ? new Float32Array(count * 2) : null;
      _m3.getNormalMatrix(mesh.matrixWorld);
      let n = 0;
      for (const o of offsets) {
        for (let k = 0; k < 3; k++, n++) {
          const i = index ? index.getX(o + k) : o + k;
          toRegion(_v.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld));
          positions.set([_v.x, _v.y, _v.z], n * 3);
          corners.push(_v.x, _v.y, _v.z);
          if (normal && normals) {
            _n.fromBufferAttribute(normal, i).applyMatrix3(_m3).normalize();
            normals.set([_n.x * cos - _n.z * sin, _n.y, _n.x * sin + _n.z * cos], n * 3);
          }
          if (tone && tones) for (let j = 0; j < tone.itemSize; j++) tones[n * tone.itemSize + j] = tone.getComponent(i, j);
          if (uv && uvs) uvs.set([uv.getX(i), uv.getY(i)], n * 2);
        }
      }
      const copy = new THREE.BufferGeometry();
      copy.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      if (normals) copy.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      if (tone && tones) copy.setAttribute('color', new THREE.BufferAttribute(tones, tone.itemSize));
      if (uvs) copy.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      copy.computeBoundingSphere();
      geometries.push(copy);
      const source = mesh.material as THREE.Material | THREE.Material[];
      const material = Array.isArray(source) ? source[0] : source;
      const part = new THREE.Mesh(copy, def.lit ? dimOf(material) : material);
      part.castShadow = mesh.castShadow;
      part.receiveShadow = mesh.receiveShadow;
      twin.add(part);

      const first = offsets[0];
      const last = offsets[offsets.length - 1];
      let saved: Uint32Array | Float32Array;
      if (index) {
        saved = new Uint32Array(count);
        offsets.forEach((o, t) => {
          for (let k = 0; k < 3; k++) saved[t * 3 + k] = index.getX(o + k);
        });
      } else {
        saved = new Float32Array(count * 3);
        offsets.forEach((o, t) => {
          for (let k = 0; k < 3; k++) saved.set([at.getX(o + k), at.getY(o + k), at.getZ(o + k)], (t * 3 + k) * 3);
        });
      }
      lifted.push({ mesh, offsets: Uint32Array.from(offsets), saved, from: first, count: last - first + 3 });
    }
    cloud = Float32Array.from(corners);
  };

  /** Collapse (or write back) the lifted triangles in the merged meshes. */
  const show = (whole: boolean): void => {
    for (const part of lifted ?? []) {
      const geometry = part.mesh.geometry;
      const index = geometry.getIndex();
      const at = geometry.getAttribute('position') as THREE.BufferAttribute;
      const buffer = index ?? at;
      part.offsets.forEach((o, t) => {
        for (let k = 0; k < 3; k++) {
          // Collapsed: all three corners on the first one, a triangle with no area.
          const from = whole ? t * 3 + k : t * 3;
          if (index) index.setX(o + k, part.saved[from]);
          else at.setXYZ(o + k, part.saved[from * 3], part.saved[from * 3 + 1], part.saved[from * 3 + 2]);
        }
      });
      buffer.addUpdateRange(part.from * buffer.itemSize, part.count * buffer.itemSize);
      buffer.needsUpdate = true;
    }
  };

  /** Convex hulls that follow what was lifted: one per stretch of its height, so a lamp's head does not prop its pole off the ground. */
  const hulls = (): RAPIER.ColliderDesc[] => {
    const out: RAPIER.ColliderDesc[] = [];
    const points = cloud ?? new Float32Array(0);
    const half = (region.y1 - cut) / 2;
    const bands = Math.min(4, Math.max(1, Math.round((half * 2) / 1.3)));
    for (let b = 0; b < bands; b++) {
      const lo = -half + (b / bands) * half * 2 - 0.02;
      const hi = -half + ((b + 1) / bands) * half * 2 + 0.02;
      const band: number[] = [];
      let bottom = Infinity;
      let top = -Infinity;
      for (let i = 0; i < points.length; i += 3) {
        const y = points[i + 1];
        if (y < lo || y > hi) continue;
        band.push(points[i], y, points[i + 2]);
        bottom = Math.min(bottom, y);
        top = Math.max(top, y);
      }
      // Corners all at one height make a flat polygon: a hull with no volume throws the body away.
      const hull =
        band.length >= 12 && top - bottom > 0.02 ? ctx.rapier.ColliderDesc.convexHull(Float32Array.from(band)) : null;
      if (hull) out.push(hull);
    }
    if (out.length === 0) out.push(ctx.rapier.ColliderDesc.cuboid(Math.max(0.05, region.halfX * 0.6), Math.max(0.05, half), Math.max(0.05, region.halfZ * 0.6)));
    return out;
  };

  const handle = ctx.breakables.add({
    kind: def.kind,
    position: { x: region.x, y: region.y0, z: region.z },
    radius: def.radius ?? Math.max(region.halfX, region.halfZ),
    height: def.height ?? region.y1 - region.y0,
    base: def.base,
    colliders: def.colliders,
    speed: def.speed,
    carry: def.carry,
    lit: def.lit,
    shatter() {
      if (!lifted) lift();
      if (!twin || !lifted || lifted.length === 0) return [];
      show(false);
      twin.position.set(region.x, middle, region.z);
      twin.quaternion.copy(turn);
      def.onBreak?.(twin);
      return [{ object: twin, colliders: def.shapes?.() ?? hulls(), mass: def.mass ?? BREAK_MASS[def.kind], impact: def.impact ?? 'metal', hullFree: def.hullFree }];
    },
    restore() {
      show(true);
      def.onRestore?.();
    },
  });

  return {
    get broken() {
      return handle.broken;
    },
    break: (hit) => handle.break(hit),
    restore: () => handle.restore(),
    remove() {
      handle.remove();
      for (const geometry of geometries) geometry.dispose();
      geometries.length = 0;
      twin = null;
      lifted = null;
    },
  };
}

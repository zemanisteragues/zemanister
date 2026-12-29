import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG, worldAt, type WorldDef } from '../config';
import { EDGE, edgeFall } from '../contract/edge';
import { RING, ringLength } from '../contract/ring';
import type { EventBus } from './events';
import type {
  DynamicHandle,
  DynamicOptions,
  GameEvents,
  ImpactKind,
  PhysicsApi,
  RayHit,
  StaticOptions,
  Vec3Like,
  WorldId,
} from '../types';

interface Tracked extends DynamicHandle {
  prevP: THREE.Vector3;
  prevQ: THREE.Quaternion;
  currP: THREE.Vector3;
  currQ: THREE.Quaternion;
  homeP: THREE.Vector3;
  homeQ: THREE.Quaternion;
  /** Body is asleep and its final transform was recorded. */
  settled: boolean;
  /** Object transform still has to be written once more. */
  dirty: boolean;
  /**
   * Created asleep and not yet through its first step. Rapier wakes a body when its contact
   * pairs are first created, which would let a whole zone's worth of resting props fall awake
   * (and topple the tall thin ones standing on a slope) on the frame they are added.
   */
  nap: boolean;
  /** Made by `addDynamic`: fetched home if it ends up under the ground or off the map (see `strayed`). */
  loose: boolean;
  /** Created asleep, so it is at rest on its spawn pose and can be put back there asleep. */
  restsAtHome: boolean;
  /** The world it was created on: "off the map" is measured from that world's centre. */
  world: WorldDef;
  /** Below this height it has fallen off its world and is put back: that world's `fallY - 20`. */
  floor: number;
  /** Further than this from that world's centre a loose body is off the map (see `strayLimit`). */
  edge: number;
}

interface ImpactWatch {
  kind: ImpactKind;
  last: number;
}

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _vert = new THREE.Vector3();

/** How far below its world's `fallY` (where the rover is recalled) a body falls before it is put back, metres. */
const FALL_MARGIN = 20;
/** Minimum seconds between two impact events from the same collider. */
const IMPACT_COOLDOWN = 0.09;
/**
 * The ground is a surface, not a solid: a prop rammed hard enough can be pushed through it and
 * would lie buried. A loose body whose origin is this far under the ground is sent home.
 */
const SUNK_DEPTH = 0.75;
/**
 * Thin things (a tyre, a weight plate) are buried long before that. A loose body that has come
 * to rest with its origin this far under is fetched as well; a moving one is left alone, so a
 * prop squeezed into the ground for a step or two of a hard hit is not snatched away.
 */
const SUNK_AT_REST = 0.15;
const REST_SPEED = 0.6;
/** Settled bodies re-read each step, in turn: a few hundred loose props come round in about a second. */
const AUDIT_PER_STEP = 4;
const STILL = { x: 0, y: 0, z: 0 } as const;
/**
 * A loose body this far past its world's recall radius has been carried off the map (the rover
 * itself is recalled that much sooner, so whatever it was pushing ends up alone out there) and
 * is sent home.
 */
const STRAY_MARGIN = 12;

/**
 * How far from its world's centre a loose body may be before it is sent home. A world that
 * ends in its own curve has no recall radius to measure from: its rover drives on and is
 * carried round (src/contract/edge.ts), and whatever it pushed out there would be left in
 * plain view on bare ground, on one side of the carry and not on the other. There a loose body
 * goes home `EDGE.loose` past the radius, while the far ground is still sinking out of sight.
 * On a ring (src/contract/ring.ts) the rover is carried one length where the strip ends, and
 * what lies across an end is the other end: a loose body goes home as far out as the rover is
 * carried from, half the length and RING.hold (nothing loose is put near an end).
 */
function strayLimit(world: WorldDef): number {
  return ringLength(world) > 0 ? ringLength(world) / 2 + RING.hold : edgeFall(world) !== null ? world.radius + EDGE.loose : world.recallRadius + STRAY_MARGIN;
}

export class Physics implements PhysicsApi {
  readonly world: RAPIER.World;

  private readonly queue: RAPIER.EventQueue;
  private readonly tracked: Tracked[] = [];
  private readonly impacts = new Map<number, ImpactWatch>();
  private time = 0;
  private debugLines: THREE.LineSegments | null = null;
  /** Ground height, once there is a terrain (see `setGround`). */
  private ground: ((x: number, z: number) => number) | null = null;
  /** Where a loose body's object hangs, once there are worlds (see `setRoots`). */
  private roots: ((world: WorldId, object: THREE.Object3D) => THREE.Object3D) | null = null;
  /** Some tracked body has `nap` set and is dealt with after the next step. */
  private naps = false;
  private auditAt = 0;
  private touched = false;
  private touchedBy: RAPIER.RigidBody | null = null;
  private readonly noteAwake = (other: RAPIER.Collider): void => {
    const parent = other.parent();
    if (parent && parent !== this.touchedBy && parent.isDynamic() && !parent.isSleeping()) this.touched = true;
  };

  private constructor(
    private readonly scene: THREE.Scene,
    private readonly events: EventBus<GameEvents>,
    readonly rapier: typeof RAPIER,
  ) {
    this.world = new rapier.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
    this.world.timestep = CONFIG.physics.fixedDt;
    this.queue = new rapier.EventQueue(true);
  }

  static async create(scene: THREE.Scene, events: EventBus<GameEvents>, engine: typeof RAPIER): Promise<Physics> {
    await engine.init();
    return new Physics(scene, events, engine);
  }

  /** Tell the physics where the ground is, so loose props pushed under it can be fetched back. */
  setGround(heightAt: ((x: number, z: number) => number) | null): void {
    this.ground = heightAt;
  }

  /**
   * Tell the physics where each world's things hang: a loose body's object is parented under
   * the group of the world it stands on, so it is drawn only while that world is. The answer
   * may be a group inside that one, as long as it does not move (a place still being built,
   * which shows what it holds only when it is whole).
   */
  setRoots(rootOf: ((world: WorldId, object: THREE.Object3D) => THREE.Object3D) | null): void {
    this.roots = rootOf;
  }

  /* ------------------------------------------------------------- statics */

  addStatic(desc: RAPIER.ColliderDesc, opts: StaticOptions = {}): RAPIER.Collider {
    if (opts.position) desc.setTranslation(opts.position.x, opts.position.y, opts.position.z);
    if (opts.rotation) desc.setRotation(opts.rotation);
    if (opts.friction !== undefined) desc.setFriction(opts.friction);
    if (opts.restitution !== undefined) desc.setRestitution(opts.restitution);
    return this.world.createCollider(desc);
  }

  addStaticBox(center: Vec3Like, halfExtents: Vec3Like, rotationY = 0): RAPIER.Collider {
    const desc = this.rapier.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z);
    desc.setTranslation(center.x, center.y, center.z);
    if (rotationY !== 0) {
      _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rotationY);
      desc.setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });
    }
    return this.world.createCollider(desc);
  }

  addStaticTrimesh(mesh: THREE.Mesh): RAPIER.Collider {
    mesh.updateWorldMatrix(true, false);
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const vertices = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      _vert.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      vertices[i * 3] = _vert.x;
      vertices[i * 3 + 1] = _vert.y;
      vertices[i * 3 + 2] = _vert.z;
    }
    const index = geometry.getIndex();
    let indices: Uint32Array;
    if (index) {
      indices = new Uint32Array(index.count);
      for (let i = 0; i < index.count; i++) indices[i] = index.getX(i);
    } else {
      indices = new Uint32Array(position.count);
      for (let i = 0; i < position.count; i++) indices[i] = i;
    }
    return this.world.createCollider(this.rapier.ColliderDesc.trimesh(vertices, indices));
  }

  /* ------------------------------------------------------------ dynamics */

  addDynamic(
    object: THREE.Object3D,
    colliders: RAPIER.ColliderDesc | RAPIER.ColliderDesc[],
    opts: DynamicOptions = {},
  ): DynamicHandle {
    // The body lives in world space, so the object must too: under the group of the world it
    // stands on (an identity transform), never at the scene's root, where it would be drawn
    // whichever world is shown.
    object.updateWorldMatrix(true, false);
    _pos.setFromMatrixPosition(object.matrixWorld);
    (this.roots ? this.roots(worldAt(_pos.x, _pos.z).id, object) : this.scene).attach(object);
    object.updateWorldMatrix(true, false);
    object.matrixWorld.decompose(_pos, _quat, _scale);

    const bodyDesc = this.rapier.RigidBodyDesc.dynamic()
      .setTranslation(_pos.x, _pos.y, _pos.z)
      .setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w })
      .setLinearDamping(opts.linearDamping ?? 0.05)
      .setAngularDamping(opts.angularDamping ?? 0.2)
      .setCcdEnabled(opts.ccd ?? false)
      .setCanSleep(true);
    const body = this.world.createRigidBody(bodyDesc);
    // The world's own gravity vector is the moon's; a body made on another world is scaled to that world's.
    const gravity = worldAt(_pos.x, _pos.z).gravity;
    if (gravity !== CONFIG.physics.gravity) body.setGravityScale(gravity / CONFIG.physics.gravity, false);
    // Read by the water (world/water/floaters.ts), which visits bodies, not handles.
    if (opts.buoyant === false) body.userData = { buoyant: false };

    const descs = Array.isArray(colliders) ? colliders : [colliders];
    const massEach = (opts.mass ?? 10) / Math.max(1, descs.length);
    for (const desc of descs) {
      desc.setMass(massEach);
      desc.setFriction(opts.friction ?? 0.7);
      desc.setRestitution(opts.restitution ?? 0.15);
      const collider = this.world.createCollider(desc, body);
      if (opts.impact) this.watchImpacts(collider, opts.impact);
    }

    const asleep = opts.startAsleep ?? true;
    if (asleep) body.sleep();
    const handle = this.track(body, object) as Tracked;
    handle.nap = asleep;
    if (asleep) this.naps = true;
    handle.loose = true;
    handle.restsAtHome = asleep;
    return handle;
  }

  track(body: RAPIER.RigidBody, object: THREE.Object3D): DynamicHandle {
    const t = body.translation();
    const r = body.rotation();
    const p = new THREE.Vector3(t.x, t.y, t.z);
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const home = worldAt(p.x, p.z);

    const tracked: Tracked = {
      body,
      object,
      prevP: p.clone(),
      prevQ: q.clone(),
      currP: p.clone(),
      currQ: q.clone(),
      homeP: p.clone(),
      homeQ: q.clone(),
      settled: false,
      dirty: true,
      nap: false,
      loose: false,
      restsAtHome: false,
      world: home,
      floor: home.fallY - FALL_MARGIN,
      edge: strayLimit(home),
      reset: (opts) => {
        const wake = !opts?.asleep;
        body.setTranslation(tracked.homeP, wake);
        body.setRotation(tracked.homeQ, wake);
        body.setLinvel({ x: 0, y: 0, z: 0 }, wake);
        body.setAngvel({ x: 0, y: 0, z: 0 }, wake);
        if (!wake) {
          // Rapier may still wake a moved body at the next step; `nap` puts it straight back.
          body.sleep();
          tracked.nap = true;
          this.naps = true;
        }
        tracked.snap();
      },
      snap: () => {
        const bt = body.translation();
        const br = body.rotation();
        tracked.currP.set(bt.x, bt.y, bt.z);
        tracked.currQ.set(br.x, br.y, br.z, br.w);
        tracked.prevP.copy(tracked.currP);
        tracked.prevQ.copy(tracked.currQ);
        tracked.settled = false;
        tracked.dirty = true;
      },
      shift: (dx, dz, dy = 0) => {
        // Both ends of the interpolation move, so the pose drawn between them is the pose that
        // would have been drawn, moved: `snap` would drop the part of a step not yet shown.
        // In height too, for a body that is carried up or down (a lift's platform under the
        // rover, a ship put somewhere else with the rover inside); round a world the carry is level.
        tracked.prevP.x += dx;
        tracked.prevP.y += dy;
        tracked.prevP.z += dz;
        tracked.currP.x += dx;
        tracked.currP.y += dy;
        tracked.currP.z += dz;
        tracked.dirty = true;
      },
    };
    object.position.copy(p);
    object.quaternion.copy(q);
    this.tracked.push(tracked);
    return tracked;
  }

  removeStatic(collider: RAPIER.Collider): void {
    this.impacts.delete(collider.handle);
    this.world.removeCollider(collider, false);
  }

  remove(handle: DynamicHandle): void {
    const i = this.tracked.indexOf(handle as Tracked);
    if (i >= 0) this.tracked.splice(i, 1);
    for (let c = handle.body.numColliders() - 1; c >= 0; c--) {
      this.impacts.delete(handle.body.collider(c).handle);
    }
    this.world.removeRigidBody(handle.body);
  }

  /* -------------------------------------------------------------- queries */

  gravityAt(x: number, z: number): number {
    return worldAt(x, z).gravity;
  }

  watchImpacts(collider: RAPIER.Collider, kind: ImpactKind, threshold?: number): void {
    // Six times its own weight where it stands: a heavier world must not report resting contacts.
    const at = collider.translation();
    const limit = threshold ?? Math.max(40, collider.mass() * Math.abs(worldAt(at.x, at.z).gravity) * 6);
    collider.setActiveEvents(this.rapier.ActiveEvents.CONTACT_FORCE_EVENTS);
    collider.setContactForceEventThreshold(limit);
    this.impacts.set(collider.handle, { kind, last: -1 });
  }

  castRay(origin: Vec3Like, direction: Vec3Like, maxDistance: number, excludeBody?: RAPIER.RigidBody): RayHit | null {
    const ray = new this.rapier.Ray(origin, direction);
    // Solid things only: a trigger volume is not something to stand on or stop at.
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      this.rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      undefined,
      excludeBody,
    );
    if (!hit) return null;
    return {
      distance: hit.timeOfImpact,
      point: new THREE.Vector3(
        origin.x + direction.x * hit.timeOfImpact,
        origin.y + direction.y * hit.timeOfImpact,
        origin.z + direction.z * hit.timeOfImpact,
      ),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      collider: hit.collider,
    };
  }

  /* ----------------------------------------------------------------- loop */

  /** Advance the simulation by one fixed step. */
  step(dt: number): void {
    this.time += dt;
    for (const t of this.tracked) {
      if (t.settled) continue;
      t.prevP.copy(t.currP);
      t.prevQ.copy(t.currQ);
    }

    this.world.step(this.queue);

    if (this.naps) {
      // First step of bodies that were created (or sent home) asleep: put them straight back
      // (see Tracked.nap). All of them first, so that a stack does not keep itself awake; then
      // any that something genuinely awake is leaning on is woken properly (see `leanedOn`).
      this.naps = false;
      for (const t of this.tracked) if (t.nap && !t.body.isSleeping()) t.body.sleep();
      for (const t of this.tracked) {
        if (!t.nap) continue;
        t.nap = false;
        if (this.leanedOn(t.body)) this.stopAwake(t.body);
      }
    }

    // A body flagged asleep is trusted to lie still and is skipped below. Look at a few each
    // step all the same: one that has moved is not asleep in any useful sense.
    for (let n = Math.min(AUDIT_PER_STEP, this.tracked.length); n > 0; n--) {
      this.auditAt = (this.auditAt + 1) % this.tracked.length;
      const t = this.tracked[this.auditAt];
      if (!t.settled || !t.loose || !t.body.isSleeping()) continue;
      const at = t.body.translation();
      if (Math.abs(at.x - t.currP.x) + Math.abs(at.y - t.currP.y) + Math.abs(at.z - t.currP.z) > 0.02) {
        t.body.wakeUp();
        t.settled = false;
      }
    }

    for (const t of this.tracked) {
      const body = t.body;
      let sleeping = body.isSleeping();
      if (sleeping && t.settled) continue;
      if (sleeping && t.loose && this.leanedOn(body)) {
        // Newly asleep with something awake against it: a place forced it (the engine never
        // does this by itself). Only stopped, then; the engine lets it sleep in its own time.
        this.stopAwake(body);
        sleeping = false;
      }
      const bt = body.translation();
      if (bt.y < t.floor) {
        t.reset();
        continue;
      }
      if (t.loose && this.strayed(t, bt)) {
        // Asleep where that is how it was made: woken, a tall prop could topple on its own spot.
        t.reset(t.restsAtHome ? { asleep: true } : undefined);
        continue;
      }
      const br = body.rotation();
      t.currP.set(bt.x, bt.y, bt.z);
      t.currQ.set(br.x, br.y, br.z, br.w);
      t.dirty = true;
      if (sleeping) {
        t.prevP.copy(t.currP);
        t.prevQ.copy(t.currQ);
        t.settled = true;
      } else {
        t.settled = false;
      }
    }

    this.queue.drainContactForceEvents((event) => {
      const h1 = event.collider1();
      const h2 = event.collider2();
      const w1 = this.impacts.get(h1);
      const w2 = this.impacts.get(h2);
      const watch = w1 ?? w2;
      if (!watch) return;
      // Each watched collider keeps its own cooldown: a hull that reports all the time (the
      // rover pushing a sled) must not swallow the hit of another watched body it touches.
      const fresh1 = w1 !== undefined && this.time - w1.last >= IMPACT_COOLDOWN;
      const fresh2 = w2 !== undefined && this.time - w2.last >= IMPACT_COOLDOWN;
      if (!fresh1 && !fresh2) return;
      if (w1) w1.last = this.time;
      if (w2) w2.last = this.time;
      const collider = this.world.getCollider(w1 ? h1 : h2);
      if (!collider) return;
      const at = collider.translation();
      const otherKind = w1 ? w2?.kind : undefined;
      this.events.emit('physics:impact', {
        kind: watch.kind,
        other: otherKind ?? 'ground',
        force: event.maxForceMagnitude(),
        position: new THREE.Vector3(at.x, at.y, at.z),
        collider,
        otherCollider: this.world.getCollider(w1 ? h2 : h1) ?? undefined,
      });
    });
  }

  /**
   * Is a dynamic body that is awake touching this one, or about to? A body forced asleep in
   * that state is still carried along by its awake neighbours but has lost its contact with
   * the ground: it sinks through the terrain while flagged asleep, and nothing looks at it again.
   */
  private leanedOn(body: RAPIER.RigidBody): boolean {
    this.touched = false;
    this.touchedBy = body;
    for (let c = body.numColliders() - 1; c >= 0 && !this.touched; c--) this.world.contactPairsWith(body.collider(c), this.noteAwake);
    this.touchedBy = null;
    return this.touched;
  }

  /** Awake and standing still: the safe stand-in for `sleep()` on a body that is leaned on. */
  private stopAwake(body: RAPIER.RigidBody): void {
    body.setLinvel(STILL, true);
    body.setAngvel(STILL, true);
  }

  /** A loose body that is somewhere it cannot be played with any more: off the map, or under the ground. */
  private strayed(t: Tracked, at: Vec3Like): boolean {
    const dx = at.x - t.world.center[0];
    const dz = at.z - t.world.center[1];
    if (dx * dx + dz * dz > t.edge * t.edge) return true;
    const ground = this.ground;
    if (!ground) return false;
    const depth = ground(at.x, at.z) - at.y;
    if (depth <= SUNK_AT_REST) return false;
    // A body put to sleep keeps the velocity it had: asleep is at rest, whatever that says.
    if (depth <= SUNK_DEPTH && !t.body.isSleeping()) {
      const v = t.body.linvel();
      if (v.x * v.x + v.y * v.y + v.z * v.z > REST_SPEED * REST_SPEED) return false;
    }
    // A body whose spawn pose is itself under the ground (its shape stands well above its
    // origin) is where its place put it; sending it "home" would only repeat every step.
    return t.homeP.y >= ground(t.homeP.x, t.homeP.z) - SUNK_AT_REST;
  }

  /** Copy (interpolated) body transforms to their objects. `alpha` is the fraction of a step not yet simulated. */
  sync(alpha: number): void {
    for (const t of this.tracked) {
      if (!t.dirty) continue;
      if (t.settled) {
        t.object.position.copy(t.currP);
        t.object.quaternion.copy(t.currQ);
        t.dirty = false;
      } else {
        t.object.position.lerpVectors(t.prevP, t.currP, alpha);
        t.object.quaternion.slerpQuaternions(t.prevQ, t.currQ, alpha);
      }
    }
    if (this.debugLines) this.updateDebug();
  }

  /** Draw every collider as wireframe (`?physdebug=1`). */
  enableDebugDraw(): void {
    if (this.debugLines) return;
    const material = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, toneMapped: false });
    this.debugLines = new THREE.LineSegments(new THREE.BufferGeometry(), material);
    this.debugLines.frustumCulled = false;
    this.debugLines.renderOrder = 999;
    this.scene.add(this.debugLines);
  }

  private updateDebug(): void {
    if (!this.debugLines) return;
    const { vertices, colors } = this.world.debugRender();
    const geometry = this.debugLines.geometry;
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  }
}

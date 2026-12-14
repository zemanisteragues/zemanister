/**
 * What lies loose aboard a ship: a crate, a ball, a toolbox. Real bodies the rover can nudge,
 * pressed onto the deck by whatever the ship says its weight is, and adrift when that is nothing.
 *
 *   const loose = makeLoose(ctx, rooms, [{ kind: 'crate', x: -1.8, y: 1.1, z: -1.2 }]);
 *   loose.setWeight(16.5);        // every fixed step of a trip: gravity plus the burn; 0 sets them adrift
 *   loose.fixedUpdate(dt);        // before the physics steps
 *   loose.shift(dx, dy, dz);      // the ship was put somewhere else: they go with it
 *   loose.update();               // every frame
 *
 * WHY. A burn that is only a number on the readout is not felt. A crate that sits hard on the
 * deck as the ship climbs, lifts off it and turns slowly when the engines cut, and comes down
 * again when they light, says what the rover's own springs say, from across the room. Both
 * ships use this: the Moon lander has one crate, the Mars ship two crates, a ball and a toolbox.
 *
 * HOW. Each thing is a dynamic body with a gravity scale of 0 (the physics world's own pull is
 * the Moon's, and a ship is somewhere else most of the time) and one of the kit's meshes.
 * `fixedUpdate` gives each one that is awake an impulse of weight × mass × dt downwards; a
 * thing that has come to rest sleeps and costs nothing. At weight 0 there is no impulse and a
 * damping of 0.4 a second on speed and spin, and at the change to 0 each is cast off with a
 * slow seeded spin and a breath of lift, so that it leaves the deck and hangs there turning.
 * A thing's `x, y, z` is its MARK, where its base stands, in `parent`'s own space; `home` puts
 * each back on its mark at rest. The meshes hang under `parent` (they show and hide with it)
 * in a group that undoes `parent`'s place in the scene, so that the physics, which writes
 * scene coordinates, can move them as it moves everything else (interpolated between steps).
 *
 * RULES. Nothing is allocated after it is made. `castShadow` is off on every thing. A thing
 * that leaves the ship (`within`, if the ship gives one) goes back to its mark: it must not be
 * carried to another world lying on the ground outside. Disabled, the bodies are out of the
 * simulation, asleep and hidden. `LOOSE = false` leaves every thing out of both ships: the
 * fallback if they misbehave in a check. Reckoned, not driven.
 *
 * DEBUG: `count` and `resting`, shown as `ShipDebug.loose`
 * (`window.__zemanister.systems.flight.debug.ships.<ship>.loose`): `resting` is how many are
 * pressed onto a deck and lying still, 0 whenever the weight is 0.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { KIT_COLORS as C, Sculpt, asProp, makeBall, makeCrate, painted, propMeta, type ColliderSpec } from '../props';
import type { DynamicHandle, GameContext } from '../../types';

/** false: no ship has anything loose aboard. */
const LOOSE = true;

/** What an adrift thing loses of its speed and of its spin, per second. */
const DRIFT_DAMPING = 0.4;
/** Slower than this, a thing that is pressed onto a deck counts as resting on it, m/s. */
const REST_SPEED = 0.05;
/** Cast off: the most it turns (rad/s) and drifts sideways (m/s), and the least and the most it lifts (m/s). At 0.4 a second of damping it rises some 30 to 45 cm and hangs. */
const CAST_OFF = { spin: 0.25, drift: 0.04, lift: [0.12, 0.18] } as const;

export type LooseKind = 'crate' | 'ball' | 'toolbox';

/** One loose thing: what it is, and its mark (where its base stands) in the parent's own space. */
export interface LooseThing {
  kind: LooseKind;
  x: number;
  y: number;
  z: number;
}

export interface LooseOptions {
  /** Is this point of the parent's own space still aboard? A thing found where it is not goes back to its mark. Default: everywhere is. */
  within?(x: number, y: number, z: number): boolean;
}

export interface Loose {
  /** What presses them onto the decks, m/s²: 0 sets them adrift. */
  setWeight(g: number): void;
  /** The ship was moved by this vector: every body goes with it, and the drawn pose with the body. */
  shift(dx: number, dy: number, dz: number): void;
  /** Each back on its mark, at rest. */
  home(): void;
  /** Off: the bodies are out of the simulation, asleep and hidden. */
  setEnabled(on: boolean): void;
  /** The weight, and the things that have left the ship: before the physics steps. */
  fixedUpdate(dt: number): void;
  /** Every frame: keeps the meshes where the bodies are, whatever the parent has done. */
  update(): void;
  readonly count: number;
  /** How many are pressed onto a deck and lying still. */
  readonly resting: number;
  dispose(): void;
}

interface Thing {
  handle: DynamicHandle;
  object: THREE.Object3D;
  /** In the parent's space. */
  mark: THREE.Vector3;
  mass: number;
  /** The damping it has while it has weight. */
  linear: number;
  angular: number;
  /** What it is cast off with. */
  spin: THREE.Vector3;
  drift: THREE.Vector3;
}

const _point = new THREE.Vector3();
const _vector = { x: 0, y: 0, z: 0 };
const STILL = { x: 0, y: 0, z: 0 } as const;
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 } as const;

/** A toolbox, 0.6 m long: the one loose thing the kit has no builder for. */
function makeToolbox(): THREE.Group {
  const s = new Sculpt();
  s.box(0.6, 0.24, 0.3, C.orange, { p: [0, 0.12, 0] });
  s.box(0.62, 0.05, 0.32, C.trim, { p: [0, 0.265, 0] });
  for (const side of [-1, 1]) {
    s.box(0.04, 0.1, 0.04, C.trimLight, { p: [side * 0.16, 0.34, 0] });
    s.box(0.06, 0.08, 0.02, C.yellow, { p: [side * 0.2, 0.2, 0.155] });
  }
  s.box(0.36, 0.04, 0.04, C.trimLight, { p: [0, 0.39, 0] });
  const geometry = s.build();
  const group = new THREE.Group();
  group.add(painted(geometry));
  group.name = 'toolbox';
  return asProp(group, 'toolbox', [{ shape: 'box', half: [0.3, 0.145, 0.15], at: [0, 0.145, 0] }], {
    body: { mass: 4, friction: 0.7, restitution: 0.1, impact: 'crate' },
    owned: [geometry],
  });
}

function build(kind: LooseKind): THREE.Group {
  // The kit's small crate (0.7 m, 5 kg): the lander's cabin has no room beside its lane for a larger one.
  return kind === 'crate' ? makeCrate({ size: 'small' }) : kind === 'ball' ? makeBall() : makeToolbox();
}

/** One of a prop's shapes, in its body's own space. */
function shapeOf(R: typeof RAPIER, spec: ColliderSpec): RAPIER.ColliderDesc | null {
  const desc =
    spec.shape === 'box'
      ? R.ColliderDesc.cuboid(spec.half[0], spec.half[1], spec.half[2])
      : spec.shape === 'ball'
        ? R.ColliderDesc.ball(spec.radius)
        : spec.shape === 'cylinder'
          ? R.ColliderDesc.cylinder(spec.halfHeight, spec.radius)
          : R.ColliderDesc.convexHull(new Float32Array(spec.points));
  if (desc && spec.at) desc.setTranslation(spec.at[0], spec.at[1], spec.at[2]);
  return desc;
}

/** A number in 0 … 1 that depends on `n` alone. */
function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Lay `things` loose under `parent` (a ship's group, or its rooms'), each on its mark. Nothing
 * of the rover, the camera or the audio is touched: it may be called while a ship is built.
 */
export function makeLoose(ctx: GameContext, parent: THREE.Object3D, things: readonly LooseThing[], opts: LooseOptions = {}): Loose {
  const R = ctx.rapier;
  const world = ctx.physics.world;
  const within = opts.within;

  // The meshes are moved in scene coordinates: this group stands at the scene's origin whatever its parent does.
  const holder = new THREE.Group();
  holder.name = 'loose';
  holder.matrixAutoUpdate = false;
  parent.add(holder);
  const anchor = (): void => {
    parent.updateWorldMatrix(true, false);
    holder.matrix.copy(parent.matrixWorld).invert();
    holder.matrixWorldNeedsUpdate = true;
  };
  anchor();

  const list: Thing[] = (LOOSE ? things : []).map((thing, n) => {
    const object = build(thing.kind);
    object.traverse((node) => {
      node.castShadow = false;
    });
    holder.add(object);
    const meta = propMeta(object);
    const spec = meta?.body;
    const mass = spec?.mass ?? 5;
    const linear = spec?.linearDamping ?? 0.05;
    const angular = spec?.angularDamping ?? 0.2;
    const mark = new THREE.Vector3(thing.x, thing.y, thing.z);
    _point.copy(mark).applyMatrix4(parent.matrixWorld);
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic().setTranslation(_point.x, _point.y, _point.z).setGravityScale(0).setLinearDamping(linear).setAngularDamping(angular).setCanSleep(true),
    );
    // For whoever visits every body there is (the black hole's pull on loose things): this one belongs to a ship.
    body.userData = { aboard: true };
    const shapes = meta?.colliders ?? [];
    for (const shape of shapes) {
      const desc = shapeOf(R, shape);
      if (!desc) continue;
      world.createCollider(
        desc
          .setMass(mass / shapes.length)
          .setFriction(spec?.friction ?? 0.7)
          .setRestitution(spec?.restitution ?? 0.15),
        body,
      );
    }
    return {
      handle: ctx.physics.track(body, object),
      object,
      mark,
      mass,
      linear,
      angular,
      spin: new THREE.Vector3(seeded(n * 3 + 1) - 0.5, seeded(n * 3 + 2) - 0.5, seeded(n * 3 + 3) - 0.5).multiplyScalar(2 * CAST_OFF.spin),
      drift: new THREE.Vector3(
        (seeded(n * 5 + 7) - 0.5) * 2 * CAST_OFF.drift,
        CAST_OFF.lift[0] + seeded(n * 5 + 8) * (CAST_OFF.lift[1] - CAST_OFF.lift[0]),
        (seeded(n * 5 + 9) - 0.5) * 2 * CAST_OFF.drift,
      ),
    };
  });

  let weight = 0;
  let enabled = true;

  /** One thing back on its mark, at rest, wherever the parent now is. */
  const place = (thing: Thing): void => {
    const body = thing.handle.body;
    _point.copy(thing.mark).applyMatrix4(parent.matrixWorld);
    body.setTranslation(_point, true);
    body.setRotation(UPRIGHT, true);
    body.setLinvel(STILL, true);
    body.setAngvel(STILL, true);
    thing.handle.snap();
  };

  return {
    setWeight(g) {
      const next = Number.isFinite(g) ? Math.max(0, g) : 0;
      if (next === weight) return;
      const adrift = next === 0;
      const changed = adrift !== (weight === 0);
      weight = next;
      if (!changed) return;
      for (const thing of list) {
        const body = thing.handle.body;
        body.setLinearDamping(adrift ? DRIFT_DAMPING : thing.linear);
        body.setAngularDamping(adrift ? DRIFT_DAMPING : thing.angular);
        if (!enabled) continue;
        if (adrift) {
          // Cast off: it leaves the deck turning slowly, and hangs.
          body.setLinvel(thing.drift, true);
          body.setAngvel(thing.spin, true);
        } else {
          // Weight is back: whatever hangs in the air has to fall.
          body.wakeUp();
        }
      }
    },
    shift(dx, dy, dz) {
      if (!Number.isFinite(dx + dy + dz)) return;
      for (const thing of list) {
        const body = thing.handle.body;
        body.translation(_vector);
        _vector.x += dx;
        _vector.y += dy;
        _vector.z += dz;
        body.setTranslation(_vector, true);
        // Both ends of the drawn pose go with the body: nothing smears across the move.
        thing.handle.shift(dx, dz, dy);
      }
      anchor();
    },
    home() {
      anchor();
      for (const thing of list) place(thing);
    },
    setEnabled(on) {
      if (on === enabled) return;
      enabled = on;
      for (const thing of list) {
        const body = thing.handle.body;
        if (!on) body.sleep();
        body.setEnabled(on);
        if (on) body.wakeUp();
        thing.object.visible = on;
      }
    },
    fixedUpdate(dt) {
      if (!enabled) return;
      for (const thing of list) {
        const body = thing.handle.body;
        if (body.isSleeping()) continue;
        if (within) {
          // Where it is, in the ship's own space (the holder's matrix is the way back from the scene's).
          body.translation(_vector);
          _point.set(_vector.x, _vector.y, _vector.z).applyMatrix4(holder.matrix);
          if (!within(_point.x, _point.y, _point.z)) {
            place(thing);
            continue;
          }
        }
        if (weight > 0) {
          _vector.x = 0;
          _vector.y = -weight * thing.mass * dt;
          _vector.z = 0;
          body.applyImpulse(_vector, false);
        }
      }
    },
    update() {
      anchor();
    },
    get count() {
      return list.length;
    },
    get resting() {
      if (!enabled || weight <= 0) return 0;
      let resting = 0;
      for (const thing of list) {
        const body = thing.handle.body;
        if (body.isSleeping()) {
          resting++;
          continue;
        }
        body.linvel(_vector);
        if (_vector.x * _vector.x + _vector.y * _vector.y + _vector.z * _vector.z < REST_SPEED * REST_SPEED) resting++;
      }
      return resting;
    },
    dispose() {
      for (const thing of list) {
        ctx.physics.remove(thing.handle);
        thing.object.removeFromParent();
        // The toolbox's geometry is its own; the kit's crate and ball share theirs with every other.
        for (const item of propMeta(thing.object)?.owned ?? []) item.dispose();
      }
      list.length = 0;
      holder.removeFromParent();
    },
  };
}

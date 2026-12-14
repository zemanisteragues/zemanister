/**
 * The match ball: an oversized football with the classic dark-pentagon pattern, light and lively
 * enough to float in low gravity. The rover dribbles it by pushing; a hit at speed is turned into
 * a proper strike with some lift, so shots fly.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import type { DynamicHandle, GameContext, RoverSystem } from '../../../types';
import { Sculpt, paintMaterial } from '../../props';
import { BALL_RADIUS, insideBoards, localX, localZ, turnX, turnZ, unturnX, unturnZ, worldX, worldZ } from './frame';

type P3 = readonly [number, number, number];

/**
 * A truncated icosahedron puffed out to a sphere: twelve dark pentagons, twenty white hexagons.
 * `pentagon` is how far along each edge the pentagons reach (1/3 is the regular solid; a little
 * more makes the dark patches read from across the pitch).
 */
export function footballGeometry(radius: number, pentagon = 0.37): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const position = ico.getAttribute('position');
  const corners: THREE.Vector3[] = [];
  const faces: [number, number, number][] = [];
  const indexOf = (v: THREE.Vector3): number => {
    let i = corners.findIndex((c) => c.distanceToSquared(v) < 1e-6);
    if (i < 0) i = corners.push(v.clone()) - 1;
    return i;
  };
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    faces.push([indexOf(v.fromBufferAttribute(position, i)), indexOf(v.fromBufferAttribute(position, i + 1)), indexOf(v.fromBufferAttribute(position, i + 2))]);
  }
  ico.dispose();

  const onSphere = (p: THREE.Vector3): P3 => {
    const n = p.clone().normalize().multiplyScalar(radius);
    return [n.x, n.y, n.z];
  };
  const cut = (a: number, b: number): P3 => onSphere(corners[a].clone().lerp(corners[b], pentagon));

  const s = new Sculpt();
  const fan = (centre: P3, ring: P3[], color: string): void => {
    for (let i = 0; i < ring.length; i++) s.tri(centre, ring[i], ring[(i + 1) % ring.length], color);
  };
  for (const [a, b, c] of faces) {
    const centre = onSphere(corners[a].clone().add(corners[b]).add(corners[c]));
    fan(centre, [cut(a, b), cut(b, a), cut(b, c), cut(c, b), cut(c, a), cut(a, c)], PALETTE.hull);
  }
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  corners.forEach((corner, a) => {
    const neighbours = new Set<number>();
    for (const face of faces) if (face.includes(a)) for (const other of face) if (other !== a) neighbours.add(other);
    // Order the neighbours counter-clockwise seen from outside.
    t1.set(0.3, 1, 0.2).cross(corner).normalize();
    t2.crossVectors(corner, t1).normalize();
    const ring = [...neighbours]
      .map((n) => ({ n, angle: Math.atan2(corners[n].dot(t2), corners[n].dot(t1)) }))
      .sort((p, q) => p.angle - q.angle)
      .map(({ n }) => cut(a, n));
    fan(onSphere(corner), ring, PALETTE.trim);
  });
  return s.build();
}

/** Below this closing speed the rover just pushes the ball (dribbling); above it, it strikes. */
const STRIKE_FROM = 3.2;
const STRIKE_COOLDOWN = 0.4;
/** How much of a strike's direction comes from where the ball was hit rather than where the rover was going. */
const CONTACT_SHARE = 0.15;
/** Seconds of the rover's turning that are added to the direction of a strike, and the most that adds, radians. */
const SWING = 0.26;
const SWING_MAX = 0.3;
/** Half the rover's footprint: what the ball runs into. */
const ROVER_HALF_WIDTH = 0.95;
const ROVER_HALF_LENGTH = 1.32;
/** Slower than this (m/s) for REST_SECONDS and the ball is put to sleep: a sphere never quite stops by itself. */
const REST_SPEED = 0.18;
/** Share of its speed the ball keeps when a light gate turns it back. */
const GATE_BOUNCE = 0.5;
/** Fastest the ball may travel, and fastest it may climb, m/s. */
const MAX_SPEED = 30;
const MAX_RISE = 8;
const REST_SECONDS = 1.2;
/**
 * Squeezed between the rover and the boards, or turned back into the rover by a light gate, the
 * ball used to squirt up and over the rover. While it is within PINNED_REACH of the rover and
 * PINNED_MARGIN of the boards it may only hop: no faster up than PINNED_RISE, and not at all
 * once it is PINNED_HOP off the ground. The lift of a strike is its own and is left alone.
 */
const PINNED_REACH = 3.1;
const PINNED_MARGIN = 2.5;
const PINNED_RISE = 1.6;
const PINNED_HOP = 0.4;
/** A strike more than this far off the line to the goal (as a slope) is a wild one: the aim is left alone. */
const AIM_CONE = 1;

/**
 * Help for a penalty taker. A strike heading for the goal line at stadium x = `x` that would
 * cross it more than `straight` metres from the middle of the goal was steered: it is sent to
 * cross between `near` and `far` metres from the middle instead, on the side it was going. So a
 * steered shot is a shot into the corner, never a tame one at the keeper nor one past the post.
 */
export interface AimTarget {
  x: number;
  straight: number;
  near: number;
  far: number;
}

export interface Football {
  readonly handle: DynamicHandle;
  /** Centre of the ball in the stadium frame, as of the last rendered frame. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Velocity in the stadium frame, m/s. */
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly speed: number;
  /** Seconds since the rover last struck it; large when it never did. */
  readonly sinceStrike: number;
  /** Put the ball at rest on the ground at a point of the stadium frame. */
  place(x: number, z: number): void;
  /** Take the pace off the ball: what a net does. `keep` is the share of speed left after a second. */
  drag(keep: number, dt: number): void;
  /** Turn the ball back off a plane whose outward normal, in the stadium frame, is (outX, outZ). */
  bounce(outX: number, outZ: number): void;
  /** Help strikes towards a goal (see AimTarget); null for none. */
  aimAt(target: AimTarget | null): void;
  /** Turn hard rover contact into a strike. Call once per fixed step. */
  fixedUpdate(dt: number, rover: RoverSystem): void;
  /** Refresh the position and velocity read-outs. Call once per rendered frame. */
  update(dt: number): void;
  dispose(): void;
}

export function makeFootball(ctx: GameContext, x: number, z: number): Football {
  const geometry = footballGeometry(BALL_RADIUS);
  const mesh = new THREE.Mesh(geometry, paintMaterial());
  mesh.name = 'stadium-ball';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(worldX(x, z), BALL_RADIUS + 0.02, worldZ(x, z));
  ctx.scene.add(mesh);
  const handle = ctx.physics.addDynamic(mesh, ctx.rapier.ColliderDesc.ball(BALL_RADIUS), {
    mass: 4,
    friction: 0.55,
    restitution: 0.62,
    linearDamping: 0.22,
    angularDamping: 0.7,
    ccd: true,
    impact: 'ball',
  });
  const body = handle.body;

  const last = new THREE.Vector3().copy(mesh.position);
  const velocity = new THREE.Vector3();
  const vec = { x: 0, y: 0, z: 0 };
  const impactAt = new THREE.Vector3();
  let fresh = true;
  let cooldown = 0;
  let sinceStrike = 999;
  let rest = 0;
  let lastHeading = 0;
  /** How fast the rover is turning, rad/s, smoothed. */
  let yawRate = 0;
  let target: AimTarget | null = null;
  /** Upward speed the last strike gave the ball, m/s. */
  let lift = 0;

  const ball: Football = {
    handle,
    get x() {
      return localX(mesh.position.x, mesh.position.z);
    },
    get y() {
      return mesh.position.y;
    },
    get z() {
      return localZ(mesh.position.x, mesh.position.z);
    },
    get vx() {
      return turnX(velocity.x, velocity.z);
    },
    get vy() {
      return velocity.y;
    },
    get vz() {
      return turnZ(velocity.x, velocity.z);
    },
    get speed() {
      return velocity.length();
    },
    get sinceStrike() {
      return sinceStrike;
    },

    place(px, pz) {
      vec.x = worldX(px, pz);
      vec.y = BALL_RADIUS + 0.02;
      vec.z = worldZ(px, pz);
      body.setTranslation(vec, false);
      // The mesh only follows the body at the next frame; whoever reads the ball before then must see it here.
      mesh.position.set(vec.x, vec.y, vec.z);
      last.copy(mesh.position);
      vec.x = vec.y = vec.z = 0;
      body.setLinvel(vec, false);
      body.setAngvel(vec, false);
      body.sleep();
      handle.snap();
      velocity.set(0, 0, 0);
      fresh = true;
      sinceStrike = 999;
      rest = 0;
    },

    drag(keep, dt) {
      if (body.isSleeping()) return;
      const k = Math.pow(keep, dt);
      const v = body.linvel();
      vec.x = v.x * k;
      vec.y = v.y;
      vec.z = v.z * k;
      body.setLinvel(vec, true);
    },

    bounce(outX, outZ) {
      const v = body.linvel();
      const out = turnX(v.x, v.z) * outX + turnZ(v.x, v.z) * outZ;
      if (out <= 0) return;
      const k = (1 + GATE_BOUNCE) * out;
      vec.x = v.x - k * unturnX(outX, outZ);
      vec.y = v.y;
      vec.z = v.z - k * unturnZ(outX, outZ);
      body.setLinvel(vec, true);
    },

    aimAt(to) {
      target = to;
    },

    fixedUpdate(dt, rover) {
      cooldown -= dt;
      sinceStrike += dt;
      const turned = rover.heading - lastHeading;
      lastHeading = rover.heading;
      const rate = THREE.MathUtils.clamp(Math.atan2(Math.sin(turned), Math.cos(turned)) / dt, -2.5, 2.5);
      yawRate += (rate - yawRate) * 0.3;
      const p = mesh.position;
      const r = rover.position;
      const dx = p.x - r.x;
      const dz = p.z - r.z;
      const flat = Math.hypot(dx, dz);
      if (flat < PINNED_REACH && !body.isSleeping() && !insideBoards(localX(p.x, p.z), localZ(p.x, p.z), PINNED_MARGIN)) {
        const rise = Math.max(sinceStrike < 0.3 ? lift : 0, p.y < BALL_RADIUS + PINNED_HOP ? PINNED_RISE : 0);
        const v = body.linvel();
        if (v.y > rise) {
          vec.x = v.x;
          vec.y = rise;
          vec.z = v.z;
          body.setLinvel(vec, true);
        }
      }
      if (cooldown > 0 || flat > 4 || flat < 1e-3 || Math.abs(p.y - r.y) > 1.7) return;
      const nx = dx / flat;
      const nz = dz / flat;
      const rv = rover.velocity;
      const into = rv.x * nx + rv.z * nz;
      const closing = into - (velocity.x * nx + velocity.z * nz);
      if (into < STRIKE_FROM || closing < STRIKE_FROM) return;
      // Gap between the ball and the rover's footprint, with a step's worth of approach in hand.
      const sin = Math.sin(rover.heading);
      const cos = Math.cos(rover.heading);
      const ahead = -dx * sin - dz * cos;
      const across = dx * cos - dz * sin;
      const gap = Math.hypot(Math.max(0, Math.abs(across) - ROVER_HALF_WIDTH), Math.max(0, Math.abs(ahead) - ROVER_HALF_LENGTH)) - BALL_RADIUS;
      // Struck on the step in which the two would meet: any earlier and the ball visibly leaves before it is hit.
      if (gap > 0.04 + closing * dt) return;

      // The ball goes where the rover is going, a little towards where it was hit, and up. A
      // rover that is turning as it connects swings its nose through the ball and sends it
      // further round that way: steering into the strike is how a shot is placed.
      const pace = Math.hypot(rv.x, rv.z);
      const bx = (rv.x / pace) * (1 - CONTACT_SHARE) + nx * CONTACT_SHARE;
      const bz = (rv.z / pace) * (1 - CONTACT_SHARE) + nz * CONTACT_SHARE;
      const aim = Math.atan2(-bx, -bz) + THREE.MathUtils.clamp(yawRate * SWING, -SWING_MAX, SWING_MAX);
      let ax = -Math.sin(aim);
      let az = -Math.cos(aim);
      if (target) {
        const lx = turnX(ax, az);
        const lz = turnZ(ax, az);
        const fromZ = localZ(p.x, p.z);
        const run = target.x - localX(p.x, p.z);
        if (run * lx > 0 && Math.abs(lz) < AIM_CONE * Math.abs(lx)) {
          const cross = fromZ + (lz / lx) * run;
          if (Math.abs(cross) > target.straight) {
            const across = Math.sign(cross) * THREE.MathUtils.clamp(Math.abs(cross), target.near, target.far) - fromZ;
            const length = Math.hypot(run, across);
            ax = unturnX(run / length, across / length);
            az = unturnZ(run / length, across / length);
          }
        }
      }
      const out = Math.min(27, closing * 1.3 + 2.5);
      lift = Math.min(6, 1 + 0.2 * closing);
      vec.x = ax * out;
      vec.y = lift;
      vec.z = az * out;
      body.setLinvel(vec, true);
      const spin = (out / BALL_RADIUS) * 0.5;
      vec.x = az * spin;
      vec.y = 0;
      vec.z = -ax * spin;
      body.setAngvel(vec, true);
      cooldown = STRIKE_COOLDOWN;
      sinceStrike = 0;
      // The ball is away before the two ever touch, so the thump is announced by hand.
      ctx.events.emit('physics:impact', { kind: 'ball', other: 'rover', force: closing * 70, position: impactAt.copy(p) });
    },

    update(dt) {
      const p = mesh.position;
      if (fresh || dt <= 0) {
        velocity.set(0, 0, 0);
        fresh = false;
      } else {
        velocity.subVectors(p, last).divideScalar(dt);
      }
      last.copy(p);
      // Pinned between the rover and a wall the ball squirts out like a pip: cap that.
      if (velocity.y > MAX_RISE || velocity.lengthSq() > MAX_SPEED * MAX_SPEED) {
        // The read-out is thrown by anything that moves the ball by hand: ask the body itself.
        const v = body.linvel();
        const pace = Math.hypot(v.x, v.y, v.z);
        if (v.y > MAX_RISE || pace > MAX_SPEED) {
          const k = Math.min(1, MAX_SPEED / pace);
          vec.x = v.x * k;
          vec.y = Math.min(MAX_RISE, v.y * k);
          vec.z = v.z * k;
          body.setLinvel(vec, true);
        }
        velocity.set(v.x, v.y, v.z);
      }
      if (body.isSleeping()) {
        rest = 0;
        return;
      }
      rest = velocity.lengthSq() < REST_SPEED * REST_SPEED && p.y < BALL_RADIUS + 0.2 ? rest + dt : 0;
      if (rest > REST_SECONDS) {
        rest = 0;
        body.sleep();
      }
    },

    dispose() {
      ctx.physics.remove(handle);
      mesh.removeFromParent();
      geometry.dispose();
    },
  };
  return ball;
}

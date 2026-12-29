/**
 * A pilot has a separate kinematic body. Rapier sweeps its capsule or sphere
 * against the same geometry as the rover and slides along obstacles. The
 * collider is a sensor so it cannot push a dynamic prop or lift the parked
 * rover. Keep the entire excursion inside the streamer's solid radius.
 */
import * as THREE from 'three';
import { STREAM } from '../../contract/stream';
import type { GameContext } from '../../types';
import type { createPilotModel, PilotKind } from './models';

export const REACH = STREAM.touch - 5;
const DOWN = new THREE.Vector3(0, -1, 0);
const IDENTITY = new THREE.Quaternion();
const BOOTS = 0.89;

export function deploy(ctx: GameContext, kind: PilotKind, model: ReturnType<typeof createPilotModel>) {
  const { rover, physics, rapier } = ctx;
  const { world } = physics;
  const suit = kind === 'suit';
  const offset = suit ? BOOTS : 0;
  const position = model.group.position;
  const centre = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const flags = rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  const shape = suit ? rapier.ColliderDesc.capsule(BOOTS - 0.32, 0.32) : rapier.ColliderDesc.ball(0.38);
  const heading = rover.heading;
  const start = rover.position;

  // A free patch by a door, or the opposite door when parked against a wall.
  // The scout can deploy above the rover, including over open water.
  let clear = false;
  for (const side of suit ? [1.94, -1.94, 2.75, -2.75] : [0, 1.94, -1.94]) {
    centre.set(start.x + Math.cos(heading) * side, start.y + 1.76, start.z - Math.sin(heading) * side);
    if (suit) {
      const floor = physics.castRay(centre, DOWN, 4.5, rover.body);
      if (!floor || floor.normal.y < 0.6 || floor.point.y > start.y + 0.35) continue;
      if ((ctx.water?.bodyAt(centre.x, centre.z)?.level ?? -Infinity) > floor.point.y + 0.2) continue;
      centre.y = floor.point.y + offset + 0.09;
    }
    if (world.intersectionWithShape(centre, IDENTITY, shape.shape, flags)) continue;
    if (side) {
      delta.subVectors(centre, start);
      const length = delta.length();
      if (physics.castRay(start, delta.normalize(), length, rover.body)) continue;
    }
    clear = true;
    break;
  }
  if (!clear) return null;

  const body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(centre.x, centre.y, centre.z));
  const collider = world.createCollider(shape.setSensor(true), body);
  const controller = world.createCharacterController(0.026);
  if (suit) {
    controller.enableAutostep(0.29, 0.17, false);
    controller.enableSnapToGround(0.17);
    controller.setMaxSlopeClimbAngle(0.92);
    controller.setMinSlopeSlideAngle(0.98);
  }
  position.copy(centre);
  position.y -= offset;
  model.group.rotation.set(0, heading, 0);
  model.animate(0, 0, 0, ctx.reducedMotion);
  const subject = {
    position: position.clone(), heading, body,
    distance: suit ? 4.45 : 4.1, drop: suit ? 0.11 : 0.07,
  };
  if (suit) subject.position.y += 1.14;
  let grounded = false;
  let speed = 0;
  let lift = 0;

  return {
    kind, subject, position,
    get speed() { return speed; },
    get range() { return Math.hypot(position.x - start.x, position.z - start.z); },
    shift(dx: number, dy: number, dz: number) {
      delta.set(dx, dy, dz);
      position.add(delta);
      subject.position.add(delta);
      centre.add(delta);
      body.setTranslation(centre, true);
      body.setNextKinematicTranslation(centre);
    },
    step(dt: number) {
      const input = ctx.input.state;
      const pace = input.throttle * (suit ? input.boost ? 6.7 : 3.55 : input.boost ? 14 : 8);
      subject.heading += input.steer * dt * (suit ? 2.42 : 2.1);
      const response = 1 - Math.exp(-dt * (suit ? grounded ? 10 : 4 : 5));
      velocity.x += (-Math.sin(subject.heading) * pace - velocity.x) * response;
      velocity.z += (-Math.cos(subject.heading) * pace - velocity.z) * response;
      const up = input.hop && !input.brake;
      if (suit && !up) {
        // A suit has gravity even when its jets cut out above a deck gap.
        velocity.y = Math.max(-13, velocity.y + (ctx.worlds.current.gravity - (input.brake ? 13 : 0)) * dt);
      } else {
        const rise = up ? (suit ? 4.2 : 6) : input.brake ? -6 : 0;
        velocity.y += (rise - velocity.y) * (1 - Math.exp(-7 * dt));
      }
      const ceiling = start.y + (suit ? 11 : 28);
      if (velocity.y > 0) velocity.y = Math.min(velocity.y, Math.max(0, ceiling - position.y) * 4);
      delta.copy(velocity).multiplyScalar(dt);
      const x = position.x + delta.x;
      const z = position.z + delta.z;
      const distance = Math.hypot(x - start.x, z - start.z);
      if (distance > REACH) {
        const excess = (distance - REACH) / distance;
        delta.x -= (x - start.x) * excess;
        delta.z -= (z - start.z) * excess;
      }
      // The sealed suit floats chest deep. The jets keep clear of molten lakes.
      const liquid = ctx.water?.bodyAt(position.x + delta.x, position.z + delta.z);
      const waterline = liquid ? liquid.level + (suit && liquid.swimmable !== false ? -0.8 : 0.48) : -Infinity;
      if (position.y + delta.y < waterline) {
        delta.y = Math.min(waterline - position.y, 5 * dt);
        velocity.y = 0;
      }
      controller.computeColliderMovement(collider, delta, flags);
      controller.computedMovement(delta);
      grounded = controller.computedGrounded();
      if ((grounded && velocity.y < 0) || (velocity.y > 0 && delta.y < 0.001)) velocity.y = 0;
      position.add(delta);
      centre.copy(position);
      centre.y += offset;
      body.setNextKinematicTranslation(centre);
      subject.position.copy(position);
      if (suit) subject.position.y += 1.14;
      model.group.rotation.y = subject.heading;
      const metres = Math.hypot(delta.x, delta.z);
      speed = metres / dt;
      lift += ((up || (suit && !grounded) ? 1 : 0) - lift) * (1 - Math.exp(-9 * dt));
      return metres;
    },
    draw(dt: number) {
      model.animate(dt, speed, lift, ctx.reducedMotion);
    },
    dispose() {
      model.group.removeFromParent();
      world.removeCharacterController(controller);
      world.removeRigidBody(body);
    },
  };
}

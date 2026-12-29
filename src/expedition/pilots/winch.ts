/**
 * Fire along the nose. On open ground the magnetic head seats on a driven pin.
 * Only fixed colliders can take the load. An acceleration at the rover's nose
 * draws it in, with a speed limit on the reel and slack once it has arrived.
 */
import * as THREE from 'three';
import type { GameContext, RoverPush, Vec3Like } from '../../types';

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, -1);

export function createWinch(ctx: GameContext) {
  const { rover, rapier, physics } = ctx;
  const start = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  const ray = new rapier.Ray(start, direction);
  const flags = rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  const cast = (distance: number) => physics.world.castRay(ray, distance, true, flags, undefined, undefined, rover.body);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 2.4, 3.6) }));
  const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.24), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.36, 0.21) }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.037, 5, 24), pin.material);
  const root = new THREE.Group();
  root.name = 'Magnetic winch';
  root.add(cable, pin, ring);
  let seconds = 0;
  let maxPull = 0;
  let reelSpeed = 0;
  let push: ReturnType<typeof rover.addPush> | null = null;

  function socket(): THREE.Vector3 {
    return start.set(0, 0.36, -1.18).applyQuaternion(rover.quaternion).add(rover.position);
  }

  function latch(): boolean {
    const x = -Math.sin(rover.heading);
    const z = -Math.cos(rover.heading);
    socket();
    direction.set(x, 0, z);
    const wall = cast(32);
    if (wall) anchor.copy(start).addScaledVector(direction, wall.timeOfImpact);
    else {
      direction.set(0, -1, 0);
      // Move the pin inwards when there is a gap in a deck.
      let found = false;
      for (let reach = 32; reach >= 8; reach -= 6) {
        start.set(rover.position.x + x * reach, rover.position.y + 8, rover.position.z + z * reach);
        const hit = cast(20);
        if (!hit) continue;
        anchor.copy(start).addScaledVector(direction, hit.timeOfImpact);
        found = true;
        break;
      }
      if (!found) return false;
      socket();
      direction.subVectors(anchor, start).normalize();
      const nearer = cast(anchor.distanceTo(start));
      if (nearer) anchor.copy(start).addScaledVector(direction, nearer.timeOfImpact);
    }
    ring.quaternion.setFromUnitVectors(FORWARD, direction);
    return Math.hypot(anchor.x - start.x, anchor.z - start.z) > 4;
  }

  function draw(): void {
    socket();
    direction.subVectors(anchor, start);
    cable.scale.y = direction.length();
    cable.position.copy(start).lerp(anchor, 0.5);
    cable.quaternion.setFromUnitVectors(UP, direction.normalize());
    ring.position.copy(anchor).addScaledVector(direction, -0.13);
    ring.scale.setScalar(ctx.reducedMotion ? 1 : 1 + 0.14 * Math.sin(seconds * 10));
    pin.position.copy(anchor);
  }

  function release(): void {
    push?.remove();
    push = null;
    root.removeFromParent();
  }

  const load: RoverPush = {
    steer: 0.7, lever: 0.4, whip: 0.016,
    sample(position, velocity, out: Vec3Like) {
      const x = anchor.x - position.x;
      const y = anchor.y - position.y;
      const z = anchor.z - position.z;
      const length = Math.hypot(x, y, z);
      if (length < 3.8 || ctx.input.state.brake) return;
      const closing = (velocity.x * x + velocity.y * y + velocity.z * z) / length;
      // Pull on the cable only while it is taut. The reel cannot shove.
      const tension = Math.min(maxPull, Math.max(0, (reelSpeed - closing) * 3.5)) / length;
      out.x = x * tension;
      out.y = y * tension;
      out.z = z * tension;
    },
  };

  return {
    anchor,
    get active() { return push !== null; },
    fire(reinforced: boolean) {
      if (!latch()) return false;
      seconds = 2.5;
      maxPull = reinforced ? 33 : 24;
      reelSpeed = reinforced ? 24 : 18;
      push = rover.addPush(load);
      ctx.scene.add(root);
      draw();
      return true;
    },
    release,
    step(dt: number) {
      seconds -= dt;
      if (seconds <= 0 || ctx.input.state.brake || anchor.distanceToSquared(rover.position) < 4 * 4) release();
    },
    draw,
    dispose() {
      release();
      cable.geometry.dispose();
      cable.material.dispose();
      pin.geometry.dispose();
      pin.material.dispose();
      ring.geometry.dispose();
    },
  };
}

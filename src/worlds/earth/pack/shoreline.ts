/**
 * What belongs to the whole island and is seen or felt from everywhere on it:
 *
 *  - SAND. On the beach the tyres dig in: a drag on the rover's speed while its wheels are on
 *    sand (about nine metres a second flat out where the grass gives fourteen), and a little
 *    less grip.
 *  - THE CURRENT. The sea may be swum in out to the ring of buoys. Past it a current takes the
 *    rover and carries it back to the beach it left ("Washed ashore"); it lets go in the
 *    shallows. Should the rover ever get past the world's radius all the same, it is set down
 *    on the beach at once.
 *  - THE BUOYS on that ring, riding the swell.
 *  - THE LIGHT ON THE MOON: one small lamp blinking on the day moon, where the outpost is.
 *  - THE WIND, a little stronger on the hill and out at sea.
 *
 * Everything here draws with the kit's paint and glow: no program of its own.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import type { AudioSystem, FieldWorldDef, GameContext, RimDef, RoverSystem, System } from '../../../types';
import { Sculpt, lit, paintMaterial } from '../../../world/props';
import { skyDirection, SUN_DIRECTION } from '../../../world/sky/shared';
import { BUOY_RING, CX, CZ, fromCentre } from './layout';
import { RED, WHITE, YELLOW } from './things';

const WORLD = 'earth';
/** The drag of sand on the rover, 1/s: its speed settles where the engine's push equals this times the speed. */
const SAND_DRAG = 0.95;
const SAND_GRIP = 0.85;
/** The current: how fast it carries the rover in, m/s, and how firmly it holds it to that, 1/s. */
const CURRENT = { speed: 11, hold: 1.8 } as const;
/** How far in front of the camera the Moon's light is hung, metres: nearer than the haze, further than anything it could stand before. */
const MOON_LIGHT_DISTANCE = 120;

export interface ShorelineDebug {
  /** The current has the rover. */
  readonly washing: boolean;
  readonly buoys: number;
}

export function createShoreline(ctx: GameContext): System {
  const world = WORLDS.earth as FieldWorldDef;
  const rim = world.rim as Extract<RimDef, { kind: 'shore' }>;
  const level = rim.level;
  const detail = ctx.quality.settings.detail;
  const root = new THREE.Group();
  root.name = 'earth-shoreline';
  // Buoys far out at sea and a light in the sky: neither is the far-cull's to hide.
  root.userData.selfCulled = true;
  ctx.scene.add(root);

  /* ---------------------------------------------------------------- buoys */

  const count = detail >= 0.9 ? 24 : detail >= 0.6 ? 16 : 12;
  const s = new Sculpt();
  s.cyl(0.5, 0.62, 0.5, 8, RED, { p: [0, 0.1, 0] });
  s.cyl(0.52, 0.52, 0.16, 8, WHITE, { p: [0, 0.2, 0] });
  s.cyl(0.14, 0.42, 0.7, 6, RED, { p: [0, 0.7, 0] });
  s.box(0.05, 1.0, 0.05, '#3a3632', { p: [0, 1.5, 0] });
  s.box(0.46, 0.3, 0.03, YELLOW, { p: [0.25, 1.82, 0] });
  const buoyShape = s.build();
  const buoys = new THREE.InstancedMesh(buoyShape, paintMaterial(), count);
  buoys.name = 'earth-buoys';
  buoys.castShadow = false;
  buoys.receiveShadow = false;
  buoys.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const buoyAt = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const angle = ((i + 0.5) / count) * Math.PI * 2;
    buoyAt[i * 2] = CX + Math.sin(angle) * BUOY_RING;
    buoyAt[i * 2 + 1] = CZ - Math.cos(angle) * BUOY_RING;
  }
  buoys.boundingSphere = new THREE.Sphere(new THREE.Vector3(CX, level, CZ), BUOY_RING + 3);
  root.add(buoys);

  const _matrix = new THREE.Matrix4();
  const _position = new THREE.Vector3();
  const _quaternion = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _scale = new THREE.Vector3(1, 1, 1);
  const calm = ctx.reducedMotion ? 0.3 : 1;
  const rideBuoys = (elapsed: number): void => {
    for (let i = 0; i < count; i++) {
      const x = buoyAt[i * 2];
      const z = buoyAt[i * 2 + 1];
      const swell = ctx.water.swellAt(x, z);
      _position.set(x, level + swell - 0.05, z);
      _euler.set(Math.sin(elapsed * 0.9 + i * 1.7) * 0.14 * calm, i * 0.8, Math.cos(elapsed * 0.7 + i * 2.3) * 0.12 * calm);
      buoys.setMatrixAt(i, _matrix.compose(_position, _quaternion.setFromEuler(_euler), _scale));
    }
    buoys.instanceMatrix.needsUpdate = true;
  };
  rideBuoys(0);

  /* ----------------------------------------------------- the Moon's light */

  // Where the Moon hangs in this sky, and a point on its lit half (the half towards the sun).
  const moon = world.sky.bodies?.find((fixture) => fixture.body === 'moon');
  let light: THREE.Mesh | null = null;
  let lightShape: THREE.BufferGeometry | null = null;
  const lightAim = new THREE.Vector3();
  if (moon) {
    const centre = skyDirection(moon.bearing, moon.elevation);
    const sunward = new THREE.Vector3().copy(SUN_DIRECTION).addScaledVector(centre, -centre.dot(SUN_DIRECTION)).normalize();
    const across = new THREE.Vector3().crossVectors(centre, sunward);
    const reach = Math.tan(THREE.MathUtils.degToRad(moon.radius));
    lightAim.copy(centre).addScaledVector(sunward, reach * 0.34).addScaledVector(across, reach * 0.3).normalize();
    const size = MOON_LIGHT_DISTANCE * Math.tan(THREE.MathUtils.degToRad(moon.radius)) * 0.1;
    const d = new Sculpt();
    d.cyl(size, size, 0.01, 6, '#ffffff', { r: [Math.PI / 2, 0, 0] });
    lightShape = d.build();
    light = lit(lightShape, '#ff8a3c', 2.4);
    light.name = 'earth-moon-light';
    light.frustumCulled = false;
    root.add(light);
  }

  /* -------------------------------------------------- sand and the current */

  let washing = false;
  /** Seconds the rover has been past the world's radius: the current failed to hold it. */
  let beyond = 0;

  const sand = ctx.rover.addPush({
    world: WORLD,
    sample(p, v, out) {
      const rover = ctx.rover;
      if (!rover.grounded || rover.swimming) return;
      if (ctx.terrain.surfaceAt(p.x, p.z) !== 'sand') return;
      out.x = -SAND_DRAG * v.x;
      out.z = -SAND_DRAG * v.z;
    },
  });
  const current = ctx.rover.addPush({
    world: WORLD,
    sample(p, v, out) {
      if (!washing) return;
      const dx = CX - p.x;
      const dz = CZ - p.z;
      const far = Math.hypot(dx, dz) || 1;
      out.x = CURRENT.hold * ((dx / far) * CURRENT.speed - v.x);
      out.z = CURRENT.hold * ((dz / far) * CURRENT.speed - v.z);
    },
  });

  /** The nearest dry sand on the line from the centre through (x, z): where a rover set ashore is put. */
  const beachOn = (x: number, z: number, out: { x: number; z: number }): void => {
    const far = fromCentre(x, z) || 1;
    const nx = (x - CX) / far;
    const nz = (z - CZ) / far;
    let r = rim.coast + rim.wander + 4;
    while (r > 60 && ctx.terrain.heightAt(CX + nx * r, CZ + nz * r) < level + 0.3) r -= 1;
    out.x = CX + nx * r;
    out.z = CZ + nz * r;
  };
  const _shore = { x: 0, z: 0 };
  /** The wind loop's options, reused every frame. */
  const breeze = { tone: 0 };
  const notice = { text: 'Washed ashore' };

  const system: System & { debug: ShorelineDebug } = {
    debug: {
      get washing() {
        return washing;
      },
      buoys: count,
    },

    fixedUpdate(dt) {
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover || rover.stowed || ctx.state.cinematic || ctx.flight?.busy) {
        washing = false;
        beyond = 0;
        return;
      }
      const p = rover.position;
      rover.setGrip(!rover.swimming && rover.grounded && ctx.terrain.surfaceAt(p.x, p.z) === 'sand' ? SAND_GRIP : 1);

      const far = fromCentre(p.x, p.z);
      if (!washing && far > BUOY_RING && p.y < level + 2) washing = true;
      if (washing) {
        // It lets go where the wheels find the bed again, or (a rover thrown clear of it) well inside the buoys.
        const bed = ctx.terrain.heightAt(p.x, p.z);
        if (bed > level - 0.75 || far < rim.coast - rim.wander) {
          washing = false;
          ctx.events.emit('ui:notice', notice);
        }
      }
      // Past the radius for more than a moment: the current did not hold it (a leap, a shove). Set it ashore.
      beyond = far > world.radius ? beyond + dt : 0;
      if (beyond > 1.2) {
        beyond = 0;
        washing = false;
        beachOn(p.x, p.z, _shore);
        rover.teleport(_shore.x, _shore.z, Math.atan2(_shore.x - CX, _shore.z - CZ));
        ctx.events.emit('ui:notice', notice);
      }
    },

    update(_dt, elapsed) {
      rideBuoys(elapsed);
      if (light) {
        light.position.copy(ctx.camera.position).addScaledVector(lightAim, MOON_LIGHT_DISTANCE);
        light.quaternion.copy(ctx.camera.quaternion);
        // Two short flashes, then dark: an outpost's beacon. With reduced motion it only breathes.
        const beat = elapsed % 2.6;
        light.visible = ctx.reducedMotion ? true : beat < 0.14 || (beat > 0.3 && beat < 0.44);
        if (ctx.reducedMotion) light.scale.setScalar(0.75 + 0.25 * Math.sin(elapsed * 1.1));
      }
      // The breeze: more of it up on the hill and out on the water.
      const rover = ctx.rover as RoverSystem | undefined;
      const audio = ctx.audio as AudioSystem | undefined;
      if (rover && audio) {
        const p = rover.position;
        const height = Math.min(1, Math.max(0, p.y / 9));
        const sea = Math.min(1, Math.max(0, (fromCentre(p.x, p.z) - 118) / 40));
        const gust = 0.08 + 0.3 * height + 0.25 * sea;
        breeze.tone = 0.3 + 0.4 * height;
        audio.loop('wind', gust, breeze);
      }
    },

    dispose() {
      sand.remove();
      current.remove();
      root.removeFromParent();
      buoys.dispose();
      buoyShape.dispose();
      lightShape?.dispose();
    },
  };
  return system;
}

/**
 * The rocket that carries the rover between the worlds, as a model with moving parts: nothing
 * here decides when anything happens. The flight flies it, the launch complex stacks it.
 *
 *   const rocket = makeRocket(ctx);
 *   scene.add(rocket.object);                       // origin: centre of the pad on the ground, ramp towards +Z
 *   rocket.setStages(3); rocket.setRamp(1); rocket.setDoor(1);
 *   rocket.setThrust(0.8, 0);                        // then move rocket.object as you like, every frame
 *   rocket.update(dt, elapsed);
 *
 * `makeSection(id)` is one loose section (origin at the centre of its base) for the crane: the
 * same shared geometry and materials as the stack, so setting it down is seamless.
 */
import * as THREE from 'three';
import { ROCKET, type RocketStageId } from '../../config';
import { glow, HaloMaterial } from '../materials';
import { KIT_COLORS as C, paintMaterial, painted } from '../props';
import type { GameContext, Vec3Like } from '../../types';
import { NOSE_BEACON_Y, sectionGeometry } from './model';
import { makePlume } from './plume';
import {
  APOTHEM,
  BAY,
  LEG_FOOT_RING,
  POD_ANGLES,
  RAMP_FOOT_Z,
  RAMP_SLOPE,
  STACK_HEIGHT,
  STAGE_BASE,
  around,
  clamp01,
  configureRocket,
  haloTexture,
  lampPaint,
  rocketReducedMotion,
  smooth,
  stageIndex,
} from './shared';

/* ----------------------------------------------------------------- anchors */

/**
 * Named points in the rocket's own space (metres; origin at the pad centre on the ground, the
 * ramp towards +Z). `Rocket.anchor` gives any of them in scene coordinates.
 */
export const ROCKET_ANCHORS = {
  /** Where the lowered ramp meets the ground. */
  rampFoot: { x: 0, y: 0, z: RAMP_FOOT_Z },
  /** On the ramp's line, a rover's length out from its foot: where the rover waits to board, facing -Z. */
  approach: { x: 0, y: 0, z: RAMP_FOOT_Z + 3.4 },
  /** The lip of the bay at the top of the ramp. */
  threshold: { x: 0, y: BAY.floor, z: BAY.portal.front },
  /** Middle of the bay floor, where the rover rides: `y` is the height its wheels stand at. */
  bay: { x: 0, y: BAY.floor, z: 0.1 },
  /** Centre of the plane the exhaust leaves from. */
  nozzles: { x: 0, y: BAY.nozzle.y, z: 0 },
  /** Half way up the whole stack: what a camera should keep in the middle of the frame. */
  middle: { x: 0, y: STACK_HEIGHT / 2, z: 0 },
  /** The cabin's hatch, on the -X side: where the tower's arm reaches. */
  hatch: { x: -APOTHEM, y: STAGE_BASE[2] + 1.05, z: 0 },
  /** The beacon on the tip of the whole stack. */
  top: { x: 0, y: STACK_HEIGHT, z: 0 },
} as const satisfies Record<string, Vec3Like>;

export type RocketAnchor = keyof typeof ROCKET_ANCHORS;

/** The four nozzle centres, in the rocket's space. */
export const ROCKET_ENGINES: readonly Vec3Like[] = POD_ANGLES.map((angle) => {
  const [x, y, z] = around(angle, BAY.pod.ring, BAY.nozzle.y);
  return { x, y, z };
});

/** How far from the axis the feet of the standing legs are: nothing else of the rocket reaches further. */
export const ROCKET_FOOT_RING = LEG_FOOT_RING;

export interface RocketShot {
  /** Camera position and what it looks at, both in the rocket's space. */
  position: Vec3Like;
  target: Vec3Like;
  /** Vertical field of view, degrees, where the game's own is too narrow. */
  fov?: number;
  /** True for a view that should stay where it was when the rocket left; false for one that rides along. */
  grounded: boolean;
}

/**
 * Views that frame the rocket well, as starting points for a director. Transform them with the
 * rocket's world matrix when used (grounded ones once, the others every frame).
 */
export const ROCKET_SHOTS = {
  /** Three-quarter view of the open bay with the rover at the foot of the ramp. */
  boarding: { position: { x: 9.5, y: 3.4, z: 15.5 }, target: { x: 0, y: 2.3, z: 4.2 }, grounded: true },
  /** Low and close, looking up the whole stack. */
  hero: { position: { x: -15, y: 1.7, z: 23 }, target: { x: 0, y: 14.5, z: 0 }, fov: 50, grounded: true },
  /** Beside the pad at engine height, for the ignition. */
  ignition: { position: { x: 17, y: 1.5, z: 21 }, target: { x: 0, y: 6, z: 0 }, fov: 50, grounded: true },
  /** Well back, the whole lift-off in frame: keep the target on the `middle` anchor as it climbs. */
  wide: { position: { x: 40, y: 3.5, z: 68 }, target: { x: 0, y: 15.5, z: 0 }, grounded: true },
  /** Rides with the rocket, looking down its flank at the engines and the ground falling away. */
  ride: { position: { x: 9, y: 24, z: 12 }, target: { x: 0, y: 2, z: 0 }, fov: 55, grounded: false },
  /** Rides below and behind the engines, looking up into the fire. */
  chase: { position: { x: 13, y: -9, z: 17 }, target: { x: 0, y: 9, z: 0 }, fov: 50, grounded: false },
} as const satisfies Record<string, RocketShot>;

/* ---------------------------------------------------------------- sections */

export interface RocketSection {
  readonly id: RocketStageId;
  /** Origin at the centre of its base. */
  readonly object: THREE.Group;
  readonly height: number;
  /** The bay's moving parts, 0 … 1 (see `Rocket`); the other sections ignore them. */
  setRamp(t: number): void;
  setDoor(t: number): void;
  setLegs(t: number): void;
  /** The blinking lights (the nose's beacon); steady lamps always burn. */
  setLights(on: boolean): void;
  /** Blinks the lights. A loose section in a crane needs it only if its beacon should flash. */
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

const _matrix = new THREE.Matrix4();
const _turn = new THREE.Matrix4();
const _slide = new THREE.Matrix4();

/** Whatever the far-culling would do to a part this size, the rocket is a landmark: all of it always shows. */
function landmark<T extends THREE.Object3D>(object: T): T {
  object.userData.selfCulled = true;
  return object;
}

/**
 * One section of the rocket by itself, standing on the centre of its base: for the launch
 * complex's crane to carry and set down. Pass `ctx` once (or build the rocket first) so that
 * it takes its detail level from the game.
 */
export function makeSection(id: RocketStageId, ctx?: GameContext): RocketSection {
  if (ctx) configureRocket(ctx);
  const geo = sectionGeometry(id);
  const height = ROCKET.stages[stageIndex(id)].height;
  const object = landmark(new THREE.Group());
  object.name = `rocket-${id}`;
  const lamps = new THREE.Mesh(geo.lamps, lampPaint());
  // The bay's walls and ceiling are lamps: they must keep the sun off its floor.
  lamps.castShadow = id === 'bay';
  object.add(painted(geo.body), lamps);

  let setRamp = (_t: number): void => {};
  let setDoor = (_t: number): void => {};
  let setLegs = (_t: number): void => {};
  let setLights = (_on: boolean): void => {};
  let update = (_dt: number, _elapsed: number): void => {};
  const owned: { dispose(): void }[] = [];

  if (id === 'bay' && geo.ramp && geo.rampLamps && geo.door && geo.legSleeve && geo.legRod) {
    const ramp = new THREE.Group();
    ramp.position.set(0, BAY.floor, BAY.portal.front);
    ramp.add(painted(geo.ramp), new THREE.Mesh(geo.rampLamps, lampPaint()));
    const door = painted(geo.door);
    door.position.set(0, BAY.floor, BAY.door.z);
    const sleeves = new THREE.InstancedMesh(geo.legSleeve, paintMaterial(), POD_ANGLES.length);
    const rods = new THREE.InstancedMesh(geo.legRod, paintMaterial(), POD_ANGLES.length);
    for (const legs of [sleeves, rods]) {
      legs.castShadow = true;
      legs.receiveShadow = true;
    }
    object.add(ramp, door, sleeves, rods);
    owned.push(sleeves, rods);

    setRamp = (t) => {
      ramp.rotation.x = smooth(t) * (Math.PI / 2 + RAMP_SLOPE);
    };
    setDoor = (t) => {
      door.position.y = BAY.floor + smooth(t) * BAY.door.travel;
    };
    setLegs = (t) => {
      const { hingeRing, hingeY, stow, deploy, reach } = BAY.leg;
      const swing = stow + (deploy - stow) * smooth(t);
      // The rod only comes out once the leg has begun to swing clear of its pod.
      _slide.makeTranslation(0, -reach * smooth((t - 0.25) / 0.75), 0);
      _turn.makeRotationX(-swing);
      for (let i = 0; i < POD_ANGLES.length; i++) {
        const angle = POD_ANGLES[i];
        _matrix.makeRotationY(angle).setPosition(Math.sin(angle) * hingeRing, hingeY, Math.cos(angle) * hingeRing).multiply(_turn);
        sleeves.setMatrixAt(i, _matrix);
        rods.setMatrixAt(i, _matrix.multiply(_slide));
      }
      sleeves.instanceMatrix.needsUpdate = true;
      rods.instanceMatrix.needsUpdate = true;
      sleeves.computeBoundingSphere();
      rods.computeBoundingSphere();
    };
    setRamp(0);
    setDoor(0);
    setLegs(1);
  }

  if (id === 'nose' && geo.strobe) {
    const tint = new THREE.Color(C.danger);
    const material = glow(C.danger, 1).clone();
    const flare = new HaloMaterial({
      map: haloTexture(),
      color: C.danger,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const strobe = new THREE.Mesh(geo.strobe, material);
    const halo = new THREE.Sprite(flare);
    halo.position.y = NOSE_BEACON_Y;
    object.add(strobe, halo);
    owned.push(material, flare);

    const gentle = rocketReducedMotion();
    let lit = true;
    const setLevel = (level: number): void => {
      material.color.copy(tint).multiplyScalar(0.35 + level * 2.5);
      flare.opacity = 0.12 + level * 0.7;
      halo.scale.setScalar(1.4 + level * 3.2);
    };
    setLevel(0.4);
    setLights = (on) => {
      lit = on;
      strobe.visible = on;
      halo.visible = on;
    };
    update = (_dt, elapsed) => {
      if (!lit) return;
      if (gentle) {
        setLevel(0.45 + 0.25 * Math.sin(elapsed * 0.9));
        return;
      }
      // A double flash, then dark.
      const t = (elapsed % 2.4) / 2.4;
      setLevel(t < 0.06 || (t > 0.13 && t < 0.19) ? 1 : 0);
    };
  }

  return {
    id,
    object,
    height,
    setRamp: (t) => setRamp(clamp01(t)),
    setDoor: (t) => setDoor(clamp01(t)),
    setLegs: (t) => setLegs(clamp01(t)),
    setLights: (on) => setLights(on),
    update: (dt, elapsed) => update(dt, elapsed),
    dispose() {
      object.removeFromParent();
      for (const item of owned) item.dispose();
      owned.length = 0;
    },
  };
}

/* ------------------------------------------------------------------ rocket */

export interface Rocket {
  /**
   * The whole rocket. Origin at the centre of the pad on the ground, +Y up, ramp towards +Z.
   * Add it to the scene and move it freely, every frame if you like: nothing in it is baked
   * or kept in scene coordinates.
   */
  readonly object: THREE.Group;
  /** How many sections show, lowest first: 0 (nothing) … 3. */
  readonly stages: number;
  setStages(count: number): void;
  /** Top of the stack as it shows, metres above the origin. */
  readonly height: number;
  /** The boarding ramp: 0 raised (it is the outer hatch), 1 down on the ground. */
  readonly ramp: number;
  setRamp(t: number): void;
  /** The shutter at the back of the portal: 0 shut, 1 open. */
  readonly door: number;
  setDoor(t: number): void;
  /** The landing legs: 0 folded against the pods, 1 standing. */
  readonly legs: number;
  setLegs(t: number): void;
  /**
   * The engines. `level` 0 … 1 is the throttle (0 puts the fire out); `vacuum` 0 … 1 opens
   * the flames into the wide, faint bells they make with no air around them.
   */
  readonly thrust: number;
  readonly vacuum: number;
  setThrust(level: number, vacuum?: number): void;
  /** The blinking beacon on and off (steady lamps always burn). */
  setLights(on: boolean): void;
  /**
   * Height (scene y) of the ground the exhaust strikes: the flames spread on it and the glow
   * lies on it. Default 0, where every place's disc is; a rocket on a raised pad passes its top.
   */
  setGround(y: number): void;
  /** One of `ROCKET_ANCHORS` in scene coordinates, written to and returned as `target`. */
  anchor(name: RocketAnchor, target: THREE.Vector3): THREE.Vector3;
  /** Any point given in the rocket's space, in scene coordinates (in place). */
  toWorld(point: THREE.Vector3): THREE.Vector3;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export function makeRocket(ctx: GameContext): Rocket {
  configureRocket(ctx);
  const object = landmark(new THREE.Group());
  object.name = 'rocket';

  const sections = ROCKET.stages.map((stage, i) => {
    const section = makeSection(stage.id);
    section.object.position.y = STAGE_BASE[i];
    object.add(section.object);
    return section;
  });
  const bay = sections[0];
  const plume = makePlume();
  object.add(plume.mesh);

  let stages = sections.length;
  let ramp = 0;
  let door = 0;
  let legs = 1;
  let thrust = 0;
  let vacuum = 0;
  let ground = 0;

  return {
    object,
    get stages() {
      return stages;
    },
    setStages(count) {
      stages = Math.min(sections.length, Math.max(0, Math.round(count)));
      sections.forEach((section, i) => {
        section.object.visible = i < stages;
      });
    },
    get height() {
      return stages === 0 ? 0 : STAGE_BASE[stages - 1] + sections[stages - 1].height;
    },
    get ramp() {
      return ramp;
    },
    setRamp(t) {
      ramp = clamp01(t);
      bay.setRamp(ramp);
    },
    get door() {
      return door;
    },
    setDoor(t) {
      door = clamp01(t);
      bay.setDoor(door);
    },
    get legs() {
      return legs;
    },
    setLegs(t) {
      const next = clamp01(t);
      if (next === legs) return;
      legs = next;
      bay.setLegs(legs);
    },
    get thrust() {
      return thrust;
    },
    get vacuum() {
      return vacuum;
    },
    setThrust(level, vac = vacuum) {
      thrust = clamp01(level);
      vacuum = clamp01(vac);
    },
    setLights(on) {
      for (const section of sections) section.setLights(on);
    },
    setGround(y) {
      ground = y;
    },
    anchor(name, target) {
      const point = ROCKET_ANCHORS[name];
      object.updateWorldMatrix(true, false);
      return target.set(point.x, point.y, point.z).applyMatrix4(object.matrixWorld);
    },
    toWorld(point) {
      object.updateWorldMatrix(true, false);
      return point.applyMatrix4(object.matrixWorld);
    },
    update(dt, elapsed) {
      for (let i = 0; i < stages; i++) sections[i].update(dt, elapsed);
      // Whoever flies the rocket has usually just moved it: read where it is now.
      object.updateWorldMatrix(true, false);
      const m = object.matrixWorld.elements;
      // No bay, no engines: nothing burns.
      plume.set(stages > 0 ? thrust : 0, vacuum);
      plume.update(elapsed, m[13] + BAY.nozzle.y * m[5] - ground);
    },
    dispose() {
      plume.dispose();
      for (const section of sections) section.dispose();
      object.removeFromParent();
    },
  };
}

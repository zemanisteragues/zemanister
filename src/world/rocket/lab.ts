/**
 * Review aid: `?rocketlab=1` stands the rocket and its launch tower on the moon pad so the
 * model, its sections and its effects can be looked at without the launch complex or a flight.
 * (`?rocketlab=mars` stands them on the Mars pad instead: drive or teleport there to look.)
 *
 * Everything is driven from the console (or the screenshot script) through the system itself:
 *
 *   const lab = window.__outpost.systems.rocketlab;
 *   lab.stages(2); lab.ramp(1); lab.door(1); lab.legs(0.5); lab.arm(1);
 *   lab.lift(120); lab.thrust(0.6, 1);      // hold it in the air and burn
 *   lab.liftoff();                           // scripted hop to 300 m and back, with all the effects
 *   lab.view('hero');                        // frame it; lab.view(null) hands the camera back
 *   lab.show('rocket', false);               // for draw-call comparisons
 */
import * as THREE from 'three';
import { ROCKET, WORLDS } from '../../config';
import { createPropSet, makeLandingPad } from '../props';
import type { GameContext, System, WorldId } from '../../types';
import { makeRocketColliders, type RocketColliders } from './colliders';
import { disposeSectionGeometry } from './model';
import { createPadEffects, type PadEffects } from './pad-effects';
import { ROCKET_SHOTS, makeRocket, makeSection, type Rocket, type RocketSection } from './rocket';
import { R, disposeHaloTexture, disposeLampPaint, smooth } from './shared';
import { TOWER, makeLaunchTower, type LaunchTower } from './tower';

/** The kit's landing pad is this thick: the lab's rocket stands on top of it. */
const PAD_HEIGHT = 0.14;

/** The scripted hop, seconds: spool up, climb, hang, come down, shut down. */
const IGNITE = 2.4;
const CLIMB = 11;
const HANG = 1.4;
const DESCEND = 12;
const SHUTDOWN = 1.2;

export interface RocketLab extends System {
  readonly rocket: Rocket;
  readonly tower: LaunchTower;
  readonly colliders: RocketColliders;
  readonly effects: PadEffects;
  /** Loose copies: a tank section lying on its side and a nose standing by the pad. */
  readonly sections: readonly RocketSection[];
  stages(count: number): void;
  ramp(t: number): void;
  door(t: number): void;
  legs(t: number): void;
  thrust(level: number, vacuum?: number): void;
  arm(t: number): void;
  lights(on: boolean): void;
  /** Hold the rocket `altitude` metres above its pad (0 stands it back down). */
  lift(altitude: number): void;
  /** A wave of pad smoke by hand, in a world's dust colour (default: the world the lab stands on). */
  burst(world?: WorldId, strength?: number): void;
  /** The scripted hop: ignition, up to `height` (default 300 m), back down onto the pad. */
  liftoff(opts?: { height?: number; world?: WorldId }): void;
  /** Stop the hop and stand the rocket back on its pad. */
  abort(): void;
  readonly flying: boolean;
  readonly altitude: number;
  /** Look through one of `ROCKET_SHOTS` (it follows the rocket); null hands the camera back. */
  view(name: keyof typeof ROCKET_SHOTS | null): void;
  /** Show or hide what the lab stood up. */
  show(what: 'rocket' | 'tower' | 'sections' | 'pad' | 'all', on: boolean): void;
  /** Everything as numbers, for the test script. */
  report(): Record<string, unknown>;
}

export function createRocketLab(ctx: GameContext): RocketLab {
  const home: WorldId = ctx.params.get('rocketlab') === 'mars' ? 'mars' : 'moon';
  const pad = ROCKET.pads[home];
  const ground = ctx.terrain ? ctx.terrain.heightAt(pad.x, pad.z) : 0;
  const base = new THREE.Vector3(pad.x, ground + PAD_HEIGHT, pad.z);

  const props = createPropSet(ctx, 'rocketlab');
  const padProp = props.place(makeLandingPad({ radius: ROCKET.padRadius, label: 'Pad 01' }), { x: pad.x, z: pad.z });
  const tower = props.place(makeLaunchTower(ctx), { x: pad.x - TOWER.standoff, z: pad.z, heading: -Math.PI / 2 });

  const rocket = makeRocket(ctx);
  rocket.object.position.copy(base);
  rocket.setGround(base.y);
  ctx.scene.add(rocket.object);
  const colliders = makeRocketColliders(ctx);
  colliders.attach(base);
  colliders.sync(rocket);
  const effects = createPadEffects(ctx);

  const lying = makeSection('tanks');
  lying.object.position.set(pad.x + 29, ground + R + 0.05, pad.z + 13);
  lying.object.rotation.z = Math.PI / 2;
  const standing = makeSection('nose');
  standing.object.position.set(pad.x + 21, ground, pad.z - 3);
  const sections = [lying, standing];
  for (const section of sections) ctx.scene.add(section.object);

  let altitude = 0;
  let flying = false;
  let clock = 0;
  let peak = 300;
  let dust: string = WORLDS[home].dust;
  let landed = true;
  const nozzle = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const groundPoint = new THREE.Vector3(base.x, base.y, base.z);
  // Rewritten every frame of the hop, so that streaming smoke allocates nothing.
  const rolling = { color: dust, strength: 0 };
  const trailing = { strength: 0, velocity, ground: base.y };

  let shot: keyof typeof ROCKET_SHOTS | null = null;
  const view = { position: new THREE.Vector3(), target: new THREE.Vector3() };

  const place = (height: number): void => {
    altitude = Math.max(0, height);
    rocket.object.position.set(base.x, base.y + altitude, base.z);
    colliders.setEnabled(altitude < 0.02);
  };

  /** Ease in, ease out: both ends of the climb are slow, as a rocket's are. */
  const glide = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u));

  const fly = (dt: number): void => {
    const before = altitude;
    clock += dt;
    let t = clock;
    let level = 0;
    if (t < IGNITE) {
      level = smooth(t / IGNITE);
      place(0);
    } else if ((t -= IGNITE) < CLIMB) {
      place(peak * glide(t / CLIMB));
      level = 1 - 0.3 * smooth(t / CLIMB);
      landed = false;
    } else if ((t -= CLIMB) < HANG) {
      place(peak);
      level = 0.45;
    } else if ((t -= HANG) < DESCEND) {
      const u = t / DESCEND;
      place(peak * (1 - glide(u)));
      // Falls on a whisper of thrust, then burns hard to stop.
      level = u < 0.45 ? 0.25 : 0.25 + 0.75 * smooth((u - 0.45) / 0.4);
    } else if ((t -= DESCEND) < SHUTDOWN) {
      place(0);
      level = 1 - smooth(t / SHUTDOWN);
      if (!landed) {
        landed = true;
        effects.burst(groundPoint, { color: dust, strength: 1 });
      }
    } else {
      place(0);
      flying = false;
    }
    rocket.setThrust(level, smooth((altitude - 110) / 170));
    // The legs fold away once clear of the pad and are down again well before it comes back.
    rocket.setLegs(1 - smooth((altitude - 18) / 50));

    velocity.set(0, dt > 0 ? (altitude - before) / dt : 0, 0);
    const near = 1 - smooth(altitude / 45);
    rolling.color = dust;
    rolling.strength = level * near;
    trailing.strength = level;
    if (near > 0.01) effects.stream(groundPoint, dt, rolling);
    if (altitude > 4) effects.trail(rocket.anchor('nozzles', nozzle), dt, trailing);
  };

  const lab: RocketLab = {
    rocket,
    tower,
    colliders,
    effects,
    sections,
    stages: (count) => rocket.setStages(count),
    ramp: (t) => rocket.setRamp(t),
    door: (t) => rocket.setDoor(t),
    legs: (t) => rocket.setLegs(t),
    thrust: (level, vacuum) => rocket.setThrust(level, vacuum),
    arm: (t) => tower.setArm(t),
    lights: (on) => rocket.setLights(on),
    lift(height) {
      flying = false;
      place(height);
    },
    burst(world = home, strength = 1) {
      effects.burst(groundPoint, { color: WORLDS[world].dust, strength });
    },
    liftoff(opts = {}) {
      peak = Math.max(20, opts.height ?? 300);
      dust = WORLDS[opts.world ?? home].dust;
      clock = 0;
      flying = true;
      landed = true;
      rocket.setStages(ROCKET.stages.length);
      rocket.setRamp(0);
      rocket.setDoor(0);
      tower.setArm(0);
      effects.burst(groundPoint, { color: dust, strength: 0.8 });
    },
    abort() {
      flying = false;
      rocket.setThrust(0, 0);
      rocket.setLegs(1);
      place(0);
    },
    get flying() {
      return flying;
    },
    get altitude() {
      return altitude;
    },
    view(name) {
      shot = name;
      if (!name) ctx.cameraRig?.setFreeView(null);
    },
    show(what, on) {
      if (what === 'rocket' || what === 'all') rocket.object.visible = on;
      if (what === 'tower' || what === 'all') tower.object.visible = on;
      if (what === 'pad' || what === 'all') padProp.visible = on;
      if (what === 'sections' || what === 'all') for (const section of sections) section.object.visible = on;
    },
    report() {
      return {
        stages: rocket.stages,
        height: rocket.height,
        ramp: rocket.ramp,
        door: rocket.door,
        legs: rocket.legs,
        thrust: Math.round(rocket.thrust * 100) / 100,
        vacuum: Math.round(rocket.vacuum * 100) / 100,
        arm: tower.arm,
        altitude: Math.round(altitude * 10) / 10,
        flying,
        clock: Math.round(clock * 10) / 10,
        puffs: effects.alive,
        solids: colliders.active,
        enabled: colliders.enabled,
      };
    },
    update(dt, elapsed) {
      if (flying) fly(dt);
      colliders.sync(rocket);
      rocket.update(dt, elapsed);
      for (const section of sections) section.update(dt, elapsed);
      props.update(dt, elapsed);
      effects.update(dt);
      if (shot && ctx.cameraRig) {
        const { position, target, grounded } = ROCKET_SHOTS[shot];
        rocket.toWorld(view.position.set(position.x, position.y, position.z));
        rocket.toWorld(view.target.set(target.x, target.y, target.z));
        // A camera on the ground stays there and only turns its head after the rocket.
        if (grounded) view.position.y -= altitude;
        ctx.cameraRig.setFreeView(view);
      }
    },
    dispose() {
      if (shot) ctx.cameraRig?.setFreeView(null);
      effects.dispose();
      colliders.dispose();
      rocket.dispose();
      for (const section of sections) section.dispose();
      props.dispose();
      disposeSectionGeometry();
      disposeLampPaint();
      disposeHaloTexture();
    },
  };
  return lab;
}

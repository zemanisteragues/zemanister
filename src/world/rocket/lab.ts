/**
 * Review aid: `?rocketlab=1` stands a Moon lander and its launch tower on the moon pad so the
 * model, its sections and its effects can be looked at without the launch complex or a flight.
 * (`?rocketlab=<world id>` stands them on that world's pad instead, if the world is built when
 * the lab is: the boot loads Mars for `?rocketlab=mars`. Drive or teleport there to look.)
 *
 * WHY. The lander is a ship with a dozen moving parts and nothing in it decides when they
 * move: the flight does. This is every one of them by hand, with no trip, no load and no
 * other world involved, so that a fault in the model is not taken for one in the flight.
 *
 * RULES. It is the lab's OWN lander, beside whatever the flight has on that pad (with
 * `?rocket=0`, nothing): it moves it only by `moveTo`, as a ship is moved, and its hop is the
 * one place a lander really climbs (a review of the flames and the smoke, not a trip: do not
 * ride it). Nothing is allocated per frame of the hop.
 *
 * DEBUG. Everything is driven from the console (or the screenshot script) through the system itself:
 *
 *   const lab = window.__zemanister.systems.rocketlab;
 *   lab.stages(2); lab.ramp(1); lab.door(1); lab.legs(0.5); lab.arm(1);   // door: the mating shutter
 *   lab.lift(120); lab.thrust(0.6, 1); lab.lean(0.1, 0);   // hold it in the air, burn, tip the fire
 *   lab.weight(0);                           // set the loose crate adrift; lab.weight(null) gives the pad's gravity back
 *   lab.liftoff();                           // scripted hop to 300 m and back, with all the effects
 *   lab.view('hero');                        // frame it; lab.view(null) hands the camera back
 *   lab.show('rocket', false);               // for draw-call comparisons
 *   lab.report();                            // everything as numbers; lab.debug is the lander's ShipDebug
 */
import * as THREE from 'three';
import { HOME_WORLD, ROCKET, WORLDS, isWorldId } from '../../config';
import { createPropSet, makeLandingPad } from '../props';
import type { GameContext, Lander, ShipDebug, System, WorldId } from '../../types';
import { createPadEffects, type PadEffects } from './pad-effects';
import { ROCKET_SHOTS, makeLander, makeSection, type RocketSection } from './rocket';
import { R, smooth } from './shared';
import { TOWER, makeLaunchTower, type LaunchTower } from './tower';

/** The kit's landing pad is this thick: the lab's lander stands on top of it. */
const PAD_HEIGHT = 0.14;

/** The scripted hop, seconds: spool up, climb, hang, come down, shut down. */
const IGNITE = 2.4;
const CLIMB = 11;
const HANG = 1.4;
const DESCEND = 12;
const SHUTDOWN = 1.2;

export interface RocketLab extends System {
  readonly lander: Lander;
  readonly tower: LaunchTower;
  readonly effects: PadEffects;
  /** Loose copies: a tank section lying on its side and a top standing by the pad. */
  readonly sections: readonly RocketSection[];
  stages(count: number): void;
  ramp(t: number): void;
  /** The mating shutter. */
  door(t: number): void;
  legs(t: number): void;
  thrust(level: number, vacuum?: number): void;
  /** Tip the flames: radians about the lander's x and z. */
  lean(x: number, z: number): void;
  /** What presses the loose crate down, m/s² (0 sets it adrift); null: what things weigh on this pad. */
  weight(g: number | null): void;
  arm(t: number): void;
  lights(on: boolean): void;
  /** Hold the lander `altitude` metres above its pad (0 stands it back down). */
  lift(altitude: number): void;
  /** A wave of pad smoke by hand, in a world's dust colour (default: the world the lab stands on). */
  burst(world?: WorldId, strength?: number): void;
  /** The scripted hop: ignition, up to `height` (default 300 m), back down onto the pad. */
  liftoff(opts?: { height?: number; world?: WorldId }): void;
  /** Stop the hop and stand the lander back on its pad. */
  abort(): void;
  readonly flying: boolean;
  readonly altitude: number;
  /** Look through one of `ROCKET_SHOTS` (it follows the lander); null hands the camera back. */
  view(name: keyof typeof ROCKET_SHOTS | null): void;
  /** Show or hide what the lab stood up. */
  show(what: 'rocket' | 'tower' | 'sections' | 'pad' | 'all', on: boolean): void;
  /** Everything as numbers, for the test script. */
  report(): Record<string, unknown>;
  /** The lab's lander's own debug object. */
  readonly debug: ShipDebug;
}

export function createRocketLab(ctx: GameContext): RocketLab {
  const asked = ctx.params.get('rocketlab');
  const home: WorldId = isWorldId(asked) && ctx.worlds.loaded(asked) ? asked : HOME_WORLD;
  const pad = ROCKET.pads[home];
  const ground = ctx.terrain ? ctx.terrain.heightAt(pad.x, pad.z) : 0;
  const base = new THREE.Vector3(pad.x, ground + PAD_HEIGHT, pad.z);

  const props = createPropSet(ctx, 'rocketlab');
  const padProp = props.place(makeLandingPad({ radius: ROCKET.padRadius, label: 'Pad 01' }), { x: pad.x, z: pad.z });
  const tower = props.place(makeLaunchTower(ctx), { x: pad.x - TOWER.standoff, z: pad.z, heading: -Math.PI / 2 });

  const lander = makeLander(ctx);
  lander.moveTo(base.x, base.y, base.z);
  lander.setGround(base.y);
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
  /** The throttle and the vacuum as last set: the lander keeps them to itself. */
  let level = 0;
  let vacuum = 0;
  /** The crate's weight is the lab's to say (a trip's rule), not the pad's. */
  let byHand = false;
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
    lander.moveTo(base.x, base.y + altitude, base.z);
    lander.setSolid(altitude < 0.02);
  };
  const burn = (to: number, vac: number): void => {
    level = Math.min(1, Math.max(0, to));
    vacuum = Math.min(1, Math.max(0, vac));
    lander.setThrust(level, vacuum);
  };

  /** Ease in, ease out: both ends of the climb are slow, as a ship's are. */
  const glide = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u));

  const fly = (dt: number): void => {
    const before = altitude;
    clock += dt;
    let t = clock;
    let throttle = 0;
    if (t < IGNITE) {
      throttle = smooth(t / IGNITE);
      place(0);
    } else if ((t -= IGNITE) < CLIMB) {
      place(peak * glide(t / CLIMB));
      throttle = 1 - 0.3 * smooth(t / CLIMB);
      landed = false;
    } else if ((t -= CLIMB) < HANG) {
      place(peak);
      throttle = 0.45;
    } else if ((t -= HANG) < DESCEND) {
      const u = t / DESCEND;
      place(peak * (1 - glide(u)));
      // Falls on a whisper of thrust, then burns hard to stop.
      throttle = u < 0.45 ? 0.25 : 0.25 + 0.75 * smooth((u - 0.45) / 0.4);
    } else if ((t -= DESCEND) < SHUTDOWN) {
      place(0);
      throttle = 1 - smooth(t / SHUTDOWN);
      if (!landed) {
        landed = true;
        effects.burst(groundPoint, { color: dust, strength: 1 });
      }
    } else {
      place(0);
      flying = false;
    }
    burn(throttle, smooth((altitude - 110) / 170));
    // The legs' rods draw up once clear of the pad and are down again well before it comes back.
    lander.set('legs', 1 - smooth((altitude - 18) / 50));

    velocity.set(0, dt > 0 ? (altitude - before) / dt : 0, 0);
    const near = 1 - smooth(altitude / 45);
    rolling.color = dust;
    rolling.strength = throttle * near;
    trailing.strength = throttle;
    if (near > 0.01) effects.stream(groundPoint, dt, rolling);
    if (altitude > 4) effects.trail(lander.anchor('nozzles', nozzle), dt, trailing);
  };

  const lab: RocketLab = {
    lander,
    tower,
    effects,
    sections,
    stages: (count) => lander.setStages(count),
    ramp: (t) => lander.set('ramp', t),
    door: (t) => lander.set('mate', t),
    legs: (t) => lander.set('legs', t),
    thrust: (to, vac = vacuum) => burn(to, vac),
    lean: (x, z) => lander.setLean(x, z),
    weight(g) {
      byHand = g !== null;
      lander.setParked(!byHand);
      if (g !== null) lander.setWeight(g);
    },
    arm: (t) => tower.setArm(t),
    lights: (on) => lander.setLights(on),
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
      lander.setStages(ROCKET.stages.length);
      lander.set('ramp', 0);
      lander.set('mate', 0);
      tower.setArm(0);
      effects.burst(groundPoint, { color: dust, strength: 0.8 });
    },
    abort() {
      flying = false;
      burn(0, 0);
      lander.set('legs', 1);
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
      if (what === 'rocket' || what === 'all') lander.setShown(on, on);
      if (what === 'tower' || what === 'all') tower.object.visible = on;
      if (what === 'pad' || what === 'all') padProp.visible = on;
      if (what === 'sections' || what === 'all') for (const section of sections) section.object.visible = on;
    },
    report() {
      const { counts, loose, parts, solid } = lander.debug;
      return {
        stages: lander.stages,
        ramp: parts.ramp,
        door: parts.mate,
        legs: parts.legs,
        thrust: Math.round(level * 100) / 100,
        vacuum: Math.round(vacuum * 100) / 100,
        arm: tower.arm,
        altitude: Math.round(altitude * 10) / 10,
        flying,
        clock: Math.round(clock * 10) / 10,
        puffs: effects.alive,
        solids: counts.solids,
        enabled: solid,
        calls: counts.calls,
        casters: counts.casters,
        triangles: counts.triangles,
        loose: loose.count,
        resting: loose.resting,
        byHand,
      };
    },
    get debug() {
      return lander.debug;
    },
    fixedUpdate(dt) {
      lander.fixedUpdate(dt);
    },
    update(dt, elapsed) {
      if (flying) fly(dt);
      lander.update(dt, elapsed);
      for (const section of sections) section.update(dt, elapsed);
      props.update(dt, elapsed);
      effects.update(dt);
      if (shot && ctx.cameraRig) {
        const { position, target, grounded } = ROCKET_SHOTS[shot];
        view.position.set(position.x, position.y, position.z).add(lander.position);
        view.target.set(target.x, target.y, target.z).add(lander.position);
        // A camera on the ground stays there and only turns its head after the lander.
        if (grounded) view.position.y -= altitude;
        ctx.cameraRig.setFreeView(view);
      }
    },
    dispose() {
      if (shot) ctx.cameraRig?.setFreeView(null);
      effects.dispose();
      for (const section of sections) section.dispose();
      props.dispose();
      // Last: with it go the module's shared geometry and materials, which the sections and the tower drew with.
      lander.dispose();
    },
  };
  return lab;
}

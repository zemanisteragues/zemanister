/**
 * The bugs of one place, alive: where each one is, how it behaves while it is at large, and
 * what files it. Built when the rover comes near and asleep while it is far (the place is a
 * site of the moon's pack); within an awake place, a bug further than `ASLEEP` from the rover
 * does nothing at all.
 *
 * FILING. A bug is an interactable without a pad (a pad would give its hiding place away): the
 * interact key files it from beside it, and so does driving into it, which is the rover's hull
 * box over the bug's spot, at the bug's own height (a rover flying over one has not caught it).
 * Filed, it stays where it is as its own report: the card beside it is the bug report from then
 * on, and the key only makes it hop.
 *
 * RUNNING. A bug has no body in the physics: it is moved here, on the ground the terrain
 * answers for.
 *  - In a FIELD it runs straight away from the rover, steering round whatever the scatter has
 *    stood there and along the edge of its field, which it never leaves. After `RUN_FOR`
 *    seconds on the run, or with nowhere left to go, it hangs for `HANG_FOR` seconds, as a
 *    program does: that is the moment to take it. Left alone it walks home.
 *  - In a LOOP it goes round one way only. Chased, it sprints, faster than a rover holds the
 *    curve; but it cannot turn back, so a rover that waits in its way, or comes the other way
 *    round, stops it a few metres short, where it stays until the rover moves off.
 */
import * as THREE from 'three';
import type { AudioSystem, GameContext, Interactable, System } from '../../../types';
import { createPropSet } from '../../props';
import { groundQuaternion } from '../../scatter/shared';
import { makeBugBoard, type BoardSource } from './board';
import { reportCard, wildCard } from './bugs';
import { Critter, type CritterKit } from './critter';
import type { Manner, Placed, SitePlan } from './plan';

/** What a place needs of the hunt. */
export interface HuntSource extends BoardSource {
  readonly kit: CritterKit;
  /** Grows with every change to what is filed: a place that slept compares it on waking. */
  readonly version: number;
  /** File a bug: false when it was filed already. `at` is where it sounds from. */
  file(placed: Placed, at: { x: number; y: number; z: number }): boolean;
  /** Metres from (x, z) to the nearest thing the scatter stood on the open ground. */
  free(x: number, z: number): number;
  /** Where a bug is right now, for tests: null when its place is taken down. */
  watch(id: string, live: { x: number; z: number } | null): void;
}

const FILE = 'File this bug';
const POKE = 'Poke it';
const TAU = Math.PI * 2;
/** A bug further than this from the rover does nothing, metres. */
const ASLEEP = 80;
/** Driven into: how far outside the rover's hull box the bug's spot may be, and how far above or below its centre. */
const TOUCH_MARGIN = 0.5;
const TOUCH_HEIGHT = 1.9;

/** A field runner: it bolts when the rover is this near, and walks home once it is this far. Metres. */
const ALERT = 12;
const CALM = 24;
/** Its speeds, m/s (a rover does 14, 22 boosted), and the room it keeps from rocks, lamps and signs. */
const RUN = 9;
const WALK = 2.6;
const ROOM = 0.6;
const RUN_FOR = 2.4;
const HANG_FOR = 1.3;
/** The turns it tries when the way it wants is shut, radians: either side of it, the last side it took first. */
const TURNS = [0.6, 1.2, 1.9, 2.6] as const;

/** A loop runner: its speeds, m/s. At a sprint a rover cannot hold a curve of 12 m. */
const CRUISE = 4.2;
const SPRINT = 12.5;
/** It sprints with the rover this near behind it, and stops this far short of a rover in its way that is within `NEAR_TRACK` of its line. Metres. */
const CHASE = 13;
const STOP_AHEAD = 7.5;
const NEAR_TRACK = 5;

type Mode = 'rest' | 'run' | 'hang' | 'home';

interface Live {
  readonly placed: Placed;
  readonly critter: Critter;
  readonly item: Interactable;
  filed: boolean;
  /** Where it is now: its foot on the ground (or on the roof). */
  x: number;
  y: number;
  z: number;
  heading: number;
  /** A field runner's state, the seconds it counts, and the side it last turned to. */
  mode: Mode;
  timer: number;
  turn: number;
  /** A loop runner's place on its circle and its speed. */
  angle: number;
  speed: number;
}

export function createBugSite(ctx: GameContext, hunt: HuntSource, plan: SitePlan): System {
  const terrain = ctx.terrain;
  const still = ctx.reducedMotion;
  const group = new THREE.Group();
  group.name = plan.id;
  ctx.scene.add(group);

  /** Stand a bug where its numbers say it is. */
  const settle = (bug: Live): void => {
    const object = bug.critter.object;
    bug.y = terrain.heightAt(bug.x, bug.z) + bug.placed.lift;
    object.position.set(bug.x, bug.y, bug.z);
    // One that sits on open ground lies on the slope; a runner, and one on a roof, stands upright.
    if (bug.placed.manner.kind === 'still' && bug.placed.lift === 0) groundQuaternion(terrain, bug.x, bug.z, bug.heading, object.quaternion);
    else object.rotation.set(0, bug.heading, 0);
    bug.item.position.set(bug.x, bug.y, bug.z);
  };

  /** Where it starts from when it is at large, and where it rests once filed. */
  const home = (bug: Live, filed: boolean): void => {
    const manner: Manner = bug.placed.manner;
    bug.mode = 'rest';
    bug.timer = 0;
    bug.speed = 0;
    bug.heading = bug.placed.heading;
    if (manner.kind === 'loop' && !filed) {
      bug.angle = manner.start;
      bug.x = manner.cx + Math.cos(manner.start) * manner.radius;
      bug.z = manner.cz + Math.sin(manner.start) * manner.radius;
    } else {
      bug.x = bug.placed.x;
      bug.z = bug.placed.z;
    }
    settle(bug);
  };

  /** Show a bug as at large or as filed. `caught`: this moment, by the rover, where it stands. */
  const show = (bug: Live, filed: boolean, caught: boolean): void => {
    bug.filed = filed;
    bug.critter.setFiled(filed, caught);
    bug.critter.setMoving(false);
    bug.critter.setHung(false);
    bug.item.prompt = filed ? POKE : FILE;
    bug.item.card = filed ? reportCard(bug.placed.def, bug.placed.index) : wildCard(!bug.placed.touch);
    if (!caught) home(bug, filed);
    // The card on screen is the old one: show it again, as it reads now.
    if (ctx.interactions.focused === bug.item) ctx.events.emit('interact:focus', { item: bug.item });
  };

  const take = (bug: Live): void => {
    if (bug.filed || !hunt.file(bug.placed, bug)) return;
    show(bug, true, true);
  };

  const bugs: Live[] = plan.bugs.map((placed) => {
    const critter = new Critter(hunt.kit, 977 + placed.index * 131, still);
    group.add(critter.object);
    const bug: Live = {
      placed,
      critter,
      filed: false,
      x: placed.x,
      y: 0,
      z: placed.z,
      heading: placed.heading,
      mode: 'rest',
      timer: 0,
      turn: 1,
      angle: 0,
      speed: 0,
      item: {
        id: `bughunt-${placed.def.id}`,
        position: new THREE.Vector3(),
        radius: placed.reach,
        prompt: FILE,
        onActivate: () => {
          if (!bug.filed) {
            take(bug);
            return;
          }
          bug.critter.poke();
          (ctx.audio as AudioSystem | undefined)?.tone(16 + (placed.index % 5), { voice: 'pluck', volume: 0.5 });
        },
      },
    };
    show(bug, hunt.caught(placed.def.id), false);
    ctx.interactions.add(bug.item);
    hunt.watch(placed.def.id, bug);
    return bug;
  });

  const props = plan.board ? createPropSet(ctx, `${plan.id}:board`) : null;
  const board = plan.board && props ? makeBugBoard(ctx, props, hunt, plan.board) : null;
  let seen = hunt.version;

  /**
   * Move a field runner `distance` metres the way (ux, uz), or the nearest way to it that is
   * open: inside its field and clear of what stands on it. False: it is cornered.
   */
  const step = (bug: Live, field: Extract<Manner, { kind: 'field' }>, ux: number, uz: number, distance: number): boolean => {
    for (let k = 0; k <= TURNS.length * 2; k++) {
      const angle = k === 0 ? 0 : TURNS[(k - 1) >> 1] * (k % 2 === 1 ? bug.turn : -bug.turn);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const vx = ux * cos - uz * sin;
      const vz = ux * sin + uz * cos;
      const x = bug.x + vx * distance;
      const z = bug.z + vz * distance;
      const ox = x - field.cx;
      const oz = z - field.cz;
      if (ox * ox + oz * oz > field.radius * field.radius || hunt.free(x, z) < ROOM) continue;
      bug.x = x;
      bug.z = z;
      bug.heading = Math.atan2(-vx, -vz);
      // It keeps going round an obstacle the way it started.
      if (k > 0) bug.turn = angle > 0 ? 1 : -1;
      return true;
    }
    return false;
  };

  /** `dx`, `dz`, `d`: from the rover to the bug. */
  const runField = (bug: Live, field: Extract<Manner, { kind: 'field' }>, dx: number, dz: number, d: number, dt: number): void => {
    if (bug.mode === 'rest') {
      if (d < ALERT) {
        bug.mode = 'run';
        bug.timer = 0;
      }
    } else if (bug.mode === 'run') {
      bug.timer += dt;
      // Straight away from the rover; from right under it, the way it happens to face.
      const ux = d > 0.01 ? dx / d : -Math.sin(bug.heading);
      const uz = d > 0.01 ? dz / d : -Math.cos(bug.heading);
      if (!step(bug, field, ux, uz, RUN * dt) || bug.timer > RUN_FOR) {
        bug.mode = 'hang';
        bug.timer = HANG_FOR;
      } else if (d > CALM) {
        bug.mode = 'home';
      }
    } else if (bug.mode === 'hang') {
      bug.timer -= dt;
      if (bug.timer <= 0) {
        bug.mode = d < ALERT ? 'run' : 'home';
        bug.timer = 0;
      }
    } else if (d < ALERT) {
      bug.mode = 'run';
      bug.timer = 0;
    } else {
      const hx = bug.placed.x - bug.x;
      const hz = bug.placed.z - bug.z;
      const far = Math.hypot(hx, hz);
      if (far < 0.4 || !step(bug, field, hx / far, hz / far, Math.min(far, WALK * dt))) bug.mode = 'rest';
    }
    const moving = bug.mode === 'run' || bug.mode === 'home';
    bug.critter.setMoving(moving);
    bug.critter.setHung(bug.mode === 'hang');
    if (moving) settle(bug);
  };

  /** `rx`, `rz`: where the rover is. `d`: how far it is from the bug. */
  const runLoop = (bug: Live, loop: Extract<Manner, { kind: 'loop' }>, rx: number, rz: number, d: number, dt: number): void => {
    const ox = rx - loop.cx;
    const oz = rz - loop.cz;
    // How far round the rover is in front of it, along the way it runs (negative: behind it).
    let turn = Math.atan2(oz, ox) - bug.angle;
    turn -= Math.round(turn / TAU) * TAU;
    const ahead = turn * loop.radius;
    const blocked = ahead > 0 && ahead < STOP_AHEAD && Math.abs(Math.hypot(ox, oz) - loop.radius) < NEAR_TRACK;
    const want = blocked ? 0 : ahead <= 0 && d < CHASE ? SPRINT : CRUISE;
    // It brakes harder than it gathers speed: it must stop short of what is in its way.
    bug.speed += (want - bug.speed) * Math.min(1, dt * (want < bug.speed ? 9 : 4));
    bug.angle = (bug.angle + (bug.speed / loop.radius) * dt) % TAU;
    const cos = Math.cos(bug.angle);
    const sin = Math.sin(bug.angle);
    bug.x = loop.cx + cos * loop.radius;
    bug.z = loop.cz + sin * loop.radius;
    // Along (-sin, cos): the way round that the angle grows.
    bug.heading = Math.atan2(sin, -cos);
    bug.critter.setMoving(bug.speed > 0.4);
    bug.critter.setHung(blocked);
    settle(bug);
  };

  return {
    update(dt, elapsed) {
      if (seen !== hunt.version) {
        // Filed elsewhere, or let loose again with the records: catch up.
        seen = hunt.version;
        for (const bug of bugs) {
          const filed = hunt.caught(bug.placed.def.id);
          if (filed !== bug.filed) show(bug, filed, false);
        }
        board?.refresh();
      }
      props?.update(dt, elapsed);
      board?.update(dt);

      const rover = ctx.rover as GameContext['rover'] | undefined;
      if (!rover) return;
      // Nothing is chased or filed before the visit has begun, during a cinematic, or with the rover put away.
      const playing = ctx.state.started && !ctx.state.cinematic && !rover.stowed;
      const p = rover.position;
      for (let i = 0; i < bugs.length; i++) {
        const bug = bugs[i];
        const dx = bug.x - p.x;
        const dz = bug.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > ASLEEP) continue;
        if (!bug.filed && playing) {
          const manner = bug.placed.manner;
          if (manner.kind === 'field') runField(bug, manner, dx, dz, d, dt);
          else if (manner.kind === 'loop') runLoop(bug, manner, p.x, p.z, d, dt);
          // Driven into: the bug's spot lies in the hull's box, a little enlarged, at the hull's height.
          if (bug.placed.touch && Math.abs(bug.y - p.y) < TOUCH_HEIGHT) {
            const f = rover.forward;
            const box = rover.footprint;
            const tx = bug.x - p.x;
            const tz = bug.z - p.z;
            if (Math.abs(tx * f.x + tz * f.z) < box.halfLength + TOUCH_MARGIN && Math.abs(tz * f.x - tx * f.z) < box.halfWidth + TOUCH_MARGIN) take(bug);
          }
        }
        bug.critter.update(dt, elapsed);
      }
    },

    dispose() {
      for (const bug of bugs) {
        ctx.interactions.remove(bug.item.id);
        hunt.watch(bug.placed.def.id, null);
      }
      bugs.length = 0;
      board?.dispose();
      props?.dispose();
      group.removeFromParent();
    },
  };
}

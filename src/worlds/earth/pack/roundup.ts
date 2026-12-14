/**
 * THE ROUND-UP ('earth.roundup', a time, roaming), on the meadow north of the port.
 *
 * The road from the port ends under an arch at the meadow's gate; the pad beyond it starts a
 * run. The rover is put on its mark and held for the countdown while the six sheep are stood
 * back on their grazing ground. Then: drive them through the gate of the stone pen on the
 * meadow's west side. The clock stops when the last one is in.
 *
 * The sheep are the flock of flock.ts: come slowly from behind and they walk ahead of the
 * rover in a bunch; come fast and they bolt, each its own way. So the quick run is a patient
 * one. A run ends by the last sheep going in, by the reset key, by a recall from the sea, by
 * two and a half minutes without a sheep penned, or by leaving (the map, the rocket), and
 * wherever it ends the next one is a key press away.
 *
 * WHAT DIFFERS FROM THE BRIEF. "They turn along the shore": they turn along the edge of the
 * pasture instead, 50 m from the meadow's middle, which is kept free of trees and rocks. The
 * shore lies behind the woods, where a bolted flock could be neither seen nor fetched.
 *
 * THE MARKS are in the world's data (places.ts). They were taken with a scripted driver that
 * rounds the flock at a distance, comes up behind it on the far side from the gate and
 * follows it in, fetching whichever sheep strays furthest first. Driven gently (pushing at
 * about 4 m/s from 4 to 7 m behind) nobody bolts and all six go in together: 35.0 to 37.6 s
 * in ten runs of ten, a keyboard's full-or-nothing controls included. Driven harder, one
 * bolts and is fetched: 37.5, 54.3 and 61.5 s. Too hard, four bolt, and the script had five
 * of the six in when it was stopped at 132 s. Driven straight at the flock at 11 m/s, it
 * scatters to the edge of the pasture and none is penned.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { formatResult } from '../../../core/activities';
import type { AudioSystem, CardData, GameContext, Interactable, RoverSystem, SfxName, System, Vec3Like } from '../../../types';
import { Sculpt, createPropSet, lit, makeGateway, painted } from '../../../world/props';
import type { Beings } from '../../../world/life';
import { createFlock, type Chaser, type Flock } from './flock';
import { ARCH, GATE_POSTS, PASTURE, PEN, PEN_WALLS, START, fromMeadow } from './layout';
import { SHEEP } from './people';
import { STONE, WARM, WOOD, WOOD_DARK, layStones, type Shapes } from './things';

const ACTIVITY = 'earth.roundup';
const WORLD = 'earth';
const COUNT = 6;
/** Seconds without a sheep going in before the run is stopped; the status line counts the last of them down. */
const IDLE_LIMIT = 150;
const WARN_FROM = 15;
/** How long "again" is offered where a run ended, how near its prompt rides, and how far beyond the pasture it is kept. */
const AGAIN = { seconds: 25, radius: 4.5, beyond: 15 } as const;
/** Seconds after a run before the pen is let out: long enough to see them all in. */
const LET_OUT = { finished: 14, stopped: 4 } as const;
/** Half the width between the arch's pylons, for the flock to walk round. */
const ARCH_HALF = 4.65;

type Mode = 'idle' | 'countdown' | 'run';

export interface RoundupDebug {
  readonly mode: Mode;
  readonly flock: Flock;
  readonly pen: typeof PEN;
  readonly walls: typeof PEN_WALLS;
  readonly start: typeof START;
  readonly medals: readonly [number, number, number] | undefined;
  /** Seconds the offer to go again still stands. */
  readonly again: number;
  begin(): void;
}

/** The stone of the pen (its walls, the gate's posts, the trough) and the lamps on the posts, in scene coordinates. */
function penStone(ctx: GameContext): THREE.BufferGeometry {
  const s = new Sculpt();
  PEN_WALLS.forEach((wall, i) => {
    const wx = wall.bx - wall.ax;
    const wz = wall.bz - wall.az;
    const ground = ctx.terrain.heightAt((wall.ax + wall.bx) / 2, (wall.az + wall.bz) / 2);
    s.push({ p: [wall.ax, ground, wall.az], r: [0, Math.atan2(-wz, wx), 0] });
    layStones(s, 0, Math.hypot(wx, wz), -0.15, PEN.height + 0.15, PEN.thick, 40 + i * 9);
    s.pop();
  });
  // The gate's posts: tall enough to steer for from across the meadow.
  for (const [x, z] of GATE_POSTS) {
    const ground = ctx.terrain.heightAt(x, z);
    s.box(1.0, 0.5, 1.0, STONE[1], { p: [x, ground + 0.25, z] });
    s.box(0.8, 1.9, 0.8, STONE[0], { p: [x, ground + 1.45, z] });
    s.box(1.0, 0.16, 1.0, STONE[2], { p: [x, ground + 2.48, z] });
    s.box(0.1, 0.5, 0.1, WOOD_DARK, { p: [x, ground + 2.8, z] });
    s.cyl(0.02, 0.32, 0.2, 4, WOOD_DARK, { p: [x, ground + 3.5, z] });
  }
  // A trough against the back wall.
  const tx = PEN.x - PEN.radius + 1.3;
  const ground = ctx.terrain.heightAt(tx, PEN.z);
  s.box(0.7, 0.36, 2.6, WOOD, { p: [tx, ground + 0.3, PEN.z - 1.2] });
  s.box(0.5, 0.06, 2.4, '#5aa7c8', { p: [tx, ground + 0.47, PEN.z - 1.2] });
  for (const dz of [-2.2, -0.2]) s.box(0.74, 0.3, 0.12, WOOD_DARK, { p: [tx, ground + 0.15, PEN.z + dz] });
  return s.build();
}

function penLamps(ctx: GameContext): THREE.BufferGeometry {
  const l = new Sculpt();
  for (const [x, z] of GATE_POSTS) l.box(0.36, 0.36, 0.36, '#ffffff', { p: [x, ctx.terrain.heightAt(x, z) + 3.2, z] });
  return l.build();
}

/** Build the pen's geometry ahead of its place (the ground it stands on exists once the world is loading). */
export function shapePen(ctx: GameContext, shapes: Shapes): void {
  shapes.get('pen-stone', () => penStone(ctx));
  shapes.get('pen-lamps', () => penLamps(ctx));
}

/** The pen: one painted mesh, one lit one, and a box for every wall and post. */
export function createPen(ctx: GameContext, shapes: Shapes): System {
  const colliders: ReturnType<GameContext['physics']['addStaticBox']>[] = [];
  for (const wall of PEN_WALLS) {
    const wx = wall.bx - wall.ax;
    const wz = wall.bz - wall.az;
    const mx = (wall.ax + wall.bx) / 2;
    const mz = (wall.az + wall.bz) / 2;
    const ground = ctx.terrain.heightAt(mx, mz);
    colliders.push(ctx.physics.addStaticBox({ x: mx, y: ground + PEN.height / 2, z: mz }, { x: Math.hypot(wx, wz) / 2, y: PEN.height / 2, z: PEN.thick / 2 }, Math.atan2(-wz, wx)));
  }
  for (const [x, z] of GATE_POSTS) colliders.push(ctx.physics.addStaticBox({ x, y: ctx.terrain.heightAt(x, z) + 1.3, z }, { x: 0.5, y: 1.3, z: 0.5 }));
  const walls = painted(shapes.get('pen-stone', () => penStone(ctx)));
  walls.name = 'roundup-pen';
  const lights = lit(shapes.get('pen-lamps', () => penLamps(ctx)), WARM, 1.5);
  lights.name = 'roundup-pen-lamps';
  ctx.scene.add(walls, lights);
  return {
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      walls.removeFromParent();
      lights.removeFromParent();
    },
  };
}

export function createRoundup(ctx: GameContext, beings: Beings | null): System {
  const zone = WORLDS.earth.zones[0];
  const color = zone.color;
  const props = createPropSet(ctx, 'earth-roundup');
  props.place(makeGateway({ label: 'ROUND-UP', sublabel: 'Bring them in gently', color, span: 8, height: 5 }), { x: ARCH.x, z: ARCH.z });

  // No herd (the beings failed to build): the place stands, with no flock and no run.
  const flock = beings ? createFlock(ctx, beings.herd(SHEEP), { x: ARCH.x, z: ARCH.z, half: ARCH_HALF }) : null;

  const play = (name: SfxName, opts?: { volume?: number; rate?: number; at?: Vec3Like }): void => {
    // The audio system is installed after the worlds' places, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };

  /* ------------------------------------------------------------ the record */

  const def = ctx.activities.defs.find((candidate) => candidate.id === ACTIVITY);
  const marks = def?.medals ? (def.medals.map((mark) => formatResult(def, mark)) as [string, string, string]) : null;
  const factsFor = (): { label: string; value: string }[] => {
    if (!def) return [];
    const record = ctx.activities.record(ACTIVITY);
    const facts = [{ label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (marks) facts.push({ label: 'Gold', value: marks[0] }, { label: 'Silver', value: marks[1] }, { label: 'Bronze', value: marks[2] });
    return facts;
  };
  const card: CardData = {
    kicker: `${zone.name} · Round-up`,
    title: def?.title ?? 'Round-up',
    body: `${COUNT} sheep graze on the meadow. Drive them through the gate of the stone pen to the west. Come up slowly from behind and they walk ahead of you; come fast and they bolt. The clock stops when the last one is in.`,
    facts: factsFor(),
    tags: ['Timed', `${COUNT} sheep`, 'Go gently'],
    accent: color,
  };

  /* --------------------------------------------------------------- the run */

  let mode: Mode = 'idle';
  let holding = false;
  let counted = 0;
  /** Seconds since a sheep last went in (or since the start). */
  let idle = 0;
  let warned = -1;
  /** Seconds until the pen is let out after a run; 0: nothing to let out. */
  let letOut = 0;
  let boosting = false;
  let resetPressed = false;
  let respawned = false;

  const statusAt = Array.from({ length: COUNT + 1 }, (_, k) => `Sheep in the pen ${k} / ${COUNT}`);
  const splitAt = Array.from({ length: COUNT }, (_, k) => `Sheep ${k + 1} of ${COUNT}`);
  const STATUS_READY = `${COUNT} sheep, one gate. Slowly does it`;
  const rateAt = Array.from({ length: COUNT }, (_, k) => 0.6 * 2 ** (k / 5));
  const _at = { x: PEN.x, y: 1, z: PEN.z };

  const hold = (on: boolean): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover) return;
    if (on) {
      rover.setHeld(true);
      holding = true;
    } else if (holding) {
      rover.setHeld(false);
      holding = false;
    }
  };

  const endRun = (finished: boolean): void => {
    if (mode === 'idle') return;
    mode = 'idle';
    hold(false);
    pad.setListed(true);
    letOut = finished ? LET_OUT.finished : LET_OUT.stopped;
  };

  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === ACTIVITY && run.phase === 'countdown';
  };

  // "Again", a key press away from wherever a run ended: a prompt that rides with the rover for a while.
  // Riding with the rover it is always the nearest prompt, so it gives way the moment the rover
  // is at anything else that can be used (the reset key returns the rover to the port, beside
  // the chapter's boards and the rocket), and it goes when the rover has left meadow and port.
  const again: Interactable = { id: 'earth-roundup-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Round up again', yields: true, onActivate: () => startRun() };
  let againFor = 0;
  const elsewhere = (x: number, z: number): boolean => {
    if (fromMeadow(x, z) > PASTURE + AGAIN.beyond && Math.hypot(x - zone.center[0], z - zone.center[1]) > zone.radius) return true;
    const items = ctx.interactions.all;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item === again) continue;
      const dx = item.position.x - x;
      const dz = item.position.z - z;
      if (dx * dx + dz * dz <= item.radius * item.radius) return true;
    }
    return false;
  };
  const dropAgain = (): void => {
    if (againFor <= 0) return;
    againFor = 0;
    ctx.interactions.remove(again.id);
  };
  const offerAgain = (prompt: string): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || ctx.worlds.current.id !== WORLD) return;
    again.prompt = prompt;
    again.position.copy(rover.position);
    if (againFor <= 0) ctx.interactions.add(again);
    againFor = AGAIN.seconds;
  };
  const followAgain = (dt: number): void => {
    if (againFor <= 0) return;
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || againFor <= dt || elsewhere(rover.position.x, rover.position.z)) {
      dropAgain();
      return;
    }
    againFor -= dt;
    again.position.copy(rover.position);
  };

  function startRun(): void {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || !flock || !def || counting()) return;
    dropAgain();
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(ACTIVITY);
    rover.teleport(START.x, START.z, START.heading);
    rover.refillBoost();
    hold(true);
    flock.reset();
    letOut = 0;
    mode = 'countdown';
    counted = 0;
    idle = 0;
    warned = -1;
    pad.setListed(false);
    ctx.activities.setStatus(STATUS_READY);
  }

  const pad = props.beacon(
    {
      id: 'earth-roundup-start',
      position: new THREE.Vector3(START.x, ctx.terrain.heightAt(START.x, START.z), START.z),
      radius: 3.4,
      prompt: 'Start the Round-up',
      card,
      onActivate: startRun,
    },
    { color, radius: 1.8, focusGlow: 0.5 },
  );

  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY) return;
      hold(false);
      if (mode === 'countdown') mode = 'run';
      idle = 0;
      ctx.activities.setStatus(statusAt[0]);
    }),
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== ACTIVITY) return;
      endRun(true);
      card.facts = factsFor();
      offerAgain('Round up again');
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ACTIVITY) return;
      endRun(false);
      card.facts = factsFor();
      // Not for a rover that has left: by the map, by the rocket, for another world.
      // (Named in full: after the reset key the offer stands at the port, away from the meadow.)
      if (!restart && reason !== 'Fast travel' && reason !== 'Left for another world' && reason !== 'Boarded the rocket') offerAgain('Try the Round-up again');
    }),
    ctx.events.on('activity:records', () => {
      card.facts = factsFor();
    }),
    ctx.events.on('rover:boost', ({ active }) => {
      boosting = active;
    }),
    // Back at the port by the reset key, or fetched out of the sea: that run is over. The key
    // and the respawn it causes arrive in the same step, in either order, so the run is ended
    // on the next step, when both are known.
    ctx.events.on('action:reset', () => {
      resetPressed = true;
    }),
    ctx.events.on('rover:respawn', () => {
      if (ctx.worlds.current.id === WORLD) respawned = true;
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', dropAgain),
  ];

  const chaser: Chaser = { present: false, x: 0, z: 0, vx: 0, vz: 0, heading: 0, boosting: false, halfWidth: 0.93, halfLength: 1.3 };

  const debug: RoundupDebug = {
    get mode() {
      return mode;
    },
    get flock() {
      return flock as Flock;
    },
    pen: PEN,
    walls: PEN_WALLS,
    start: START,
    medals: def?.medals,
    get again() {
      return againFor;
    },
    begin: startRun,
  };

  const system: System & { debug: RoundupDebug } = {
    debug,

    fixedUpdate(dt) {
      if (respawned && mode !== 'idle') ctx.activities.cancel(resetPressed ? 'Rover reset' : 'Rover recalled from the sea');
      respawned = false;
      resetPressed = false;
      if (!flock) return;
      const rover = ctx.rover as RoverSystem | undefined;
      chaser.present = !!rover && !rover.stowed;
      if (rover && chaser.present) {
        chaser.x = rover.position.x;
        chaser.z = rover.position.z;
        chaser.vx = rover.velocity.x;
        chaser.vz = rover.velocity.z;
        chaser.heading = rover.heading;
        chaser.boosting = boosting;
        chaser.halfWidth = rover.footprint.halfWidth;
        chaser.halfLength = rover.footprint.halfLength;
      }
      const run = ctx.activities.current;
      const ours = run !== null && run.def.id === ACTIVITY;
      // The flock stands still for the countdown, so every run starts from the same picture.
      if (!(ours && run.phase === 'countdown')) flock.step(dt, chaser, mode === 'run');

      if (mode === 'idle') {
        if (letOut > 0) {
          letOut -= dt;
          if (letOut <= 0) flock.release();
        }
        return;
      }
      if (!ours) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun(false);
        return;
      }
      if (run.phase !== 'running') return;
      if (mode === 'countdown') {
        mode = 'run';
        hold(false);
      }

      while (counted < flock.penned) {
        play('collect', { rate: rateAt[counted], volume: 0.7, at: _at });
        counted++;
        idle = 0;
        warned = -1;
        if (counted < COUNT) {
          ctx.activities.setStatus(statusAt[counted]);
          ctx.activities.split(splitAt[counted - 1]);
        }
      }
      if (counted >= COUNT) {
        ctx.activities.setStatus(statusAt[COUNT]);
        ctx.activities.finish();
        return;
      }

      idle += dt;
      if (idle > IDLE_LIMIT) {
        ctx.activities.cancel(`No sheep penned for ${IDLE_LIMIT} seconds`);
        return;
      }
      const seconds = Math.ceil(IDLE_LIMIT - idle);
      if (seconds <= WARN_FROM && seconds !== warned) {
        warned = seconds;
        ctx.activities.setStatus(`Sheep in the pen ${counted} / ${COUNT}. ${seconds} s to pen the next`);
      }
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      flock?.draw(elapsed);
      followAgain(dt);
    },

    dispose() {
      if (mode !== 'idle') ctx.activities.cancel('The meadow closed');
      hold(false);
      dropAgain();
      for (const off of offs) off();
      flock?.dispose();
      props.dispose();
    },
  };
  return system;
}

/**
 * The rocket and its flights.
 *
 * One rocket. On the moon it shows as many sections as the launch complex has stacked
 * (`stack()`); the count is kept between visits. Once the third stands it opens: lights on,
 * ramp down, shutter up. The visitor drives up the ramp into the bay, where a prompt offers
 * the launch; the flight itself is the director's (director.ts).
 *
 * The rocket is always on the world the rover is on. A flight carries both across; a quick
 * trip from the map takes the rover alone, so a built rocket follows it to the other pad at
 * once ('rocket:pad'), ready to fly back. An unbuilt one stays on the moon.
 *
 * Installed for no world: it flies between them, so its model and its smoke hang in the scene
 * itself and it is updated wherever the rover is.
 */
import * as THREE from 'three';
import { PALETTE, ROCKET, WORLDS, zoneById } from '../../config';
import type { CardData, FlightSystem, GameContext, Interactable, WorldId } from '../../types';
import {
  BAY,
  RAMP_FOOT_Z,
  ROCKET_ANCHORS,
  ROCKET_FOOT_RING,
  createPadEffects,
  disposeHaloTexture,
  disposeLampPaint,
  disposeSectionGeometry,
  makeRocket,
  makeRocketColliders,
} from '../rocket';
import { createDirector, type FlightHost } from './director';
import { clampStages, readMemory, writeMemory } from './store';

/** After the last section is seated: a beat, then the rocket opens over this long. */
const OPEN_BEAT = 1.2;
const OPEN_SECONDS = 1.8;
/** A rover that keeps the ramp from coming down is asked to move after this long. */
const BLOCKED_NOTICE = 1.6;

/**
 * The launch prompt: a small trigger deep in the bay, so it only shows once the rover is far
 * enough in for the shutter to come down behind it. (The bay holds the rover's centre between
 * z -1.29 and about +1.1 in the rocket's space.)
 */
const BOARD_ID = 'flight:board';
const BOARD_Z = -0.2;
const BOARD_RADIUS = 1.15;

/** What the swinging ramp sweeps, with room for the rover's own length: x either side, z from … to. */
const SWEEP_HALF = 3.4;
const SWEEP_NEAR = 2.2;
const SWEEP_FAR = RAMP_FOOT_Z + 2.2;

const other = (world: WorldId): WorldId => (world === 'moon' ? 'mars' : 'moon');

function boardingCard(from: WorldId, to: WorldId): CardData {
  const port = (world: WorldId): string => `${zoneById(WORLDS[world].port).name}, ${WORLDS[world].name}`;
  return {
    kicker: 'Rocket',
    title: `Launch for ${WORLDS[to].name === 'The Moon' ? 'the Moon' : WORLDS[to].name}`,
    body: 'The rover is aboard. The flight takes about half a minute, and you can skip it.',
    facts: [
      { label: 'From', value: port(from) },
      { label: 'To', value: port(to) },
    ],
    accent: PALETTE.accent,
  };
}

export function createFlight(ctx: GameContext): FlightSystem {
  const total = ROCKET.stages.length;
  const events = ctx.events;
  const memory = readMemory();

  const rocket = makeRocket(ctx);
  ctx.scene.add(rocket.object);
  const colliders = makeRocketColliders(ctx);
  const effects = createPadEffects(ctx);

  let at: WorldId = 'moon';
  /** The world 'rocket:pad' last named (the moon, where it starts, needs no saying). */
  let said: WorldId = 'moon';
  let stages = -1;
  /** How far the ramp is down and the shutter up, 0 … 1, and whether they should be. */
  let open = 0;
  let wantOpen = false;
  let openDelay = 0;
  /** Tell the visitor when it has opened (after the last section, not at the start of a visit). */
  let announce = false;
  let blockedFor = 0;
  let toldBlocked = false;
  /** The launch prompt is in the bay. */
  let offered = false;
  /** Look, next frame, whether the rover stands where the rocket has just come to stand. */
  let padCheck = false;
  /** Somebody else moved the rover to another world in the middle of a flight. */
  let interrupted = false;

  const hatchPoint = new THREE.Vector3();

  const cards: Record<WorldId, CardData> = { moon: boardingCard('moon', 'mars'), mars: boardingCard('mars', 'moon') };
  const boardItem: Interactable = {
    id: BOARD_ID,
    position: new THREE.Vector3(),
    radius: BOARD_RADIUS,
    prompt: '',
    onActivate: () => api.launch(),
  };

  const setOpen = (value: number): void => {
    open = Math.min(1, Math.max(0, value));
    rocket.setRamp(open);
    // The shutter is up a little before the ramp is down.
    rocket.setDoor(Math.min(1, open * 1.2));
  };

  /** The rocket at rest on a world's pad: upright, engines out, legs down, solid. */
  const standOn = (world: WorldId): void => {
    at = world;
    const pad = ROCKET.pads[world];
    rocket.object.position.set(pad.x, 0, pad.z);
    rocket.object.quaternion.identity();
    rocket.setGround(0);
    rocket.setThrust(0, 0);
    rocket.setLegs(1);
    colliders.attach({ x: pad.x, y: 0, z: pad.z });
    colliders.setEnabled(true);
  };

  const sayPad = (): void => {
    if (said === at) return;
    said = at;
    events.emit('rocket:pad', { world: at });
  };

  const offerBoarding = (on: boolean): void => {
    const want = on && stages >= total && open >= 1 && !director.active;
    if (want === offered) return;
    offered = want;
    if (!want) {
      ctx.interactions.remove(BOARD_ID);
      return;
    }
    const pad = ROCKET.pads[at];
    boardItem.position.set(pad.x, BAY.floor, pad.z + BOARD_Z);
    boardItem.card = cards[at];
    boardItem.prompt = cards[at].title;
    ctx.interactions.add(boardItem);
  };

  /** The rover's place relative to the pad the rocket stands on; false if it is not on that world. */
  const roverAt = (out: { x: number; z: number; y: number }): boolean => {
    const rover = ctx.rover;
    if (!rover || rover.stowed || ctx.worlds.current.id !== at) return false;
    const pad = ROCKET.pads[at];
    out.x = rover.position.x - pad.x;
    out.z = rover.position.z - pad.z;
    out.y = rover.position.y;
    return true;
  };
  const where = { x: 0, z: 0, y: 0 };

  const rampClear = (): boolean => !roverAt(where) || !(Math.abs(where.x) < SWEEP_HALF && where.z > SWEEP_NEAR && where.z < SWEEP_FAR);

  /** The rover stands on the bay's floor, straight enough and deep enough for the shutter to close. */
  const inBay = (): boolean =>
    roverAt(where) && Math.abs(where.x) < 0.75 && where.z > -1.5 && where.z < 1 && where.y > BAY.floor + 0.5 && where.y < BAY.ceiling;

  /**
   * The rocket has just come to stand where the rover might be (a quick trip that ends on the
   * pad, a first section set down beside a parked rover): if the two overlap, the rover is
   * moved to the foot of the ramp.
   */
  const clearPad = (): void => {
    if (!roverAt(where) || stages < 1) return;
    const distance = Math.hypot(where.x, where.z);
    // The hull and the pods; further out only the four legs on the diagonals are in the way.
    let overlaps = distance < ROCKET.radius + 1.6;
    if (!overlaps && distance < ROCKET_FOOT_RING + 1.8) {
      const bearing = Math.abs(Math.atan2(where.x, where.z)) % (Math.PI / 2);
      overlaps = Math.abs(bearing - Math.PI / 4) < 0.35;
    }
    // (Standing in the open bay is not overlapping: that is where it boards.)
    if (!overlaps || (open >= 1 && inBay())) return;
    const pad = ROCKET.pads[at];
    ctx.rover.teleport(pad.x, pad.z + ROCKET_ANCHORS.approach.z, 0);
  };

  const setCount = (count: number, first: boolean): void => {
    const next = clampStages(count);
    if (next === stages || director.active) return;
    const before = stages;
    stages = next;
    memory.stages = next;
    rocket.setStages(next);
    if (next >= total) {
      wantOpen = true;
      if (first) {
        // A visit that starts with the rocket built finds it open.
        setOpen(1);
        rocket.setLights(true);
      } else {
        openDelay = OPEN_BEAT;
        announce = true;
        blockedFor = 0;
        toldBlocked = false;
      }
    } else {
      wantOpen = false;
      announce = false;
      offerBoarding(false);
      setOpen(0);
      rocket.setLights(false);
      // Only a whole rocket is ever away from the moon.
      if (at !== 'moon') {
        standOn('moon');
        sayPad();
      }
    }
    colliders.sync(rocket);
    if (first) return;
    if (before <= 0 && next > 0) padCheck = true;
    writeMemory(memory);
    events.emit('rocket:stage', { count: next });
  };

  const host: FlightHost = {
    rocket,
    colliders,
    effects,
    settle(world) {
      offerBoarding(false);
      standOn(world);
      wantOpen = stages >= total;
      openDelay = 0;
      announce = false;
      setOpen(wantOpen ? 1 : 0);
      rocket.setLights(wantOpen);
      colliders.sync(rocket);
    },
    arrived(world, flown) {
      at = world;
      sayPad();
      if (flown && !memory.flown.has(world)) {
        memory.flown.add(world);
        writeMemory(memory);
      }
    },
  };
  const director = createDirector(ctx, host);

  standOn('moon');
  // ?rocket=2 stands that many sections for a test, whatever was kept from the last visit.
  const asked = ctx.params.get('rocket');
  setCount(asked !== null && asked !== '' && Number.isFinite(Number(asked)) ? Number(asked) : memory.stages, true);

  const unsubscribe = [
    events.on('world:change', ({ to }) => {
      // The flight's own change of world.
      if (director.carrying) return;
      if (director.active) {
        // Somebody else moved the rover during a flight: end it where the rover now is.
        interrupted = true;
        return;
      }
      if (ctx.worlds.travelling) return;
      // A quick trip: the rocket is there when the rover arrives.
      if (stages >= total && at !== to) {
        host.settle(to);
        sayPad();
        padCheck = true;
      }
    }),
  ];

  /** The rocket on its pad between flights: opening when it should, offering the launch. */
  const stand = (dt: number): void => {
    if (padCheck) {
      padCheck = false;
      clearPad();
    }
    if (wantOpen && open < 1) {
      if (openDelay > 0) {
        openDelay -= dt;
        return;
      }
      // The ramp is not solid while it swings: it waits for the rover to be out of its way.
      if (!rampClear()) {
        blockedFor += dt;
        if (!toldBlocked && blockedFor > BLOCKED_NOTICE) {
          toldBlocked = true;
          events.emit('ui:notice', { text: 'Rocket ready. Move clear of the ramp so it can come down.' });
        }
        return;
      }
      if (open === 0) {
        rocket.setLights(true);
        ctx.audio?.play('hatch', { at: rocket.anchor('threshold', hatchPoint) });
      }
      setOpen(open + dt / OPEN_SECONDS);
      if (open >= 1 && announce) {
        announce = false;
        events.emit('ui:notice', { text: 'Rocket ready. Drive up the ramp to board.' });
      }
    }
    if (wantOpen && open >= 1 && !offered) offerBoarding(true);
  };

  const api: FlightSystem = {
    get at() {
      return at;
    },
    get stages() {
      return stages;
    },
    get built() {
      return stages >= total;
    },
    get busy() {
      return director.active;
    },
    stack: () => setCount(stages + 1, false),
    setStages: (count) => setCount(count, false),

    launch(opts) {
      const rover = ctx.rover;
      if (director.active || stages < total || !rover || !ctx.state.started) return;
      // The rocket stands where the rover is, open: make sure of both before boarding.
      const here = ctx.worlds.current.id;
      if (at !== here || open < 1) {
        host.settle(here);
        sayPad();
      }
      // Called from somewhere else than the bay (a test, another system): the rover is put aboard.
      if (!inBay()) {
        const pad = ROCKET.pads[at];
        rover.teleport(pad.x, pad.z + ROCKET_ANCHORS.bay.z, 0, BAY.floor);
      }
      if (ctx.activities.current) ctx.activities.cancel('Boarded the rocket');
      offerBoarding(false);
      const to = other(at);
      director.begin(at, to, { skip: opts?.skip === true, brief: memory.flown.has(to) });
    },

    update(dt, elapsed) {
      if (interrupted) {
        interrupted = false;
        director.abort();
      }
      if (director.active) {
        try {
          director.update(dt);
        } catch (err) {
          // Never a black screen, never a lost rover: the flight ends where the rover is.
          console.error('[outpost] the flight fell over and was ended', err);
          director.abort();
        }
      } else {
        stand(dt);
      }
      colliders.sync(rocket);
      rocket.update(dt, elapsed);
      effects.update(dt);
    },

    dispose() {
      for (const off of unsubscribe) off();
      director.dispose();
      offered = false;
      ctx.interactions.remove(BOARD_ID);
      effects.dispose();
      colliders.dispose();
      rocket.object.removeFromParent();
      rocket.dispose();
      // The rocket's shared caches (also used by the launch complex's loose sections and its
      // tower, which three simply uploads again should they outlive this).
      disposeSectionGeometry();
      disposeLampPaint();
      disposeHaloTexture();
    },
  };
  return api;
}

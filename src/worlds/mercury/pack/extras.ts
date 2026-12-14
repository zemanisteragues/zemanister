/**
 * What is worth driving to on Mercury besides the run: the cold trap, the mirror field, and
 * the way to the caravan.
 *
 *   the cold trap     a crater north-north-east of the Gnomon whose floor never sees the sun:
 *                     blue ice (the ground paints it), shards of it standing in the middle,
 *                     a pad with a short card. The ice is ice: the tyres lose most of their
 *                     grip on it.
 *   the mirror field  rows of small mirrors on posts east of the station, on the day side,
 *                     every one turned to the sun. They are only glass: each breaks by itself.
 *   the caravan way   a fingerpost on the Rim Run where the caravan is nearest, and a file of
 *                     cold studs leading in to it (and the same to the cold trap).
 *
 * Each is a site of its own, built in the background with the kit's programs only.
 */
import * as THREE from 'three';
import type { AudioSystem, GameContext, RoverSystem, System } from '../../../types';
import { glow } from '../../../world/materials';
import { Sculpt, asProp, breakable, createPropSet, headingTo, lit, makeSignpost, painted, type Placement } from '../../../world/props';
import { LIFE } from '../life';
import { AMBER, COLD, COLD_TRAP, CX, CZ, MIRROR_FIELD, RIM_RUN_RADIUS, SIGN, START_PAD, atClock, clockOf } from './layout';

const ICE = '#a9d6ff';
const ICE_DEEP = '#5f9fe0';
const IRON = '#3c3833';
const MIRROR = '#eef3f9';
const MIRROR_EDGE = '#aab6c4';
const TAU = Math.PI * 2;

/** The inner verge of the Rim Run: where a fingerpost stands, clear of the driving line. */
const VERGE = RIM_RUN_RADIUS - 6.4;

/** Where a way leaves the Rim Run for something inside it: the nearest point of the verge. */
function vergeToward(target: readonly [number, number]): [number, number] {
  return atClock(clockOf(target[0], target[1]), VERGE);
}

/** A way in from the Rim Run: from the verge towards a place, ending `stop` metres short of its middle. */
function wayTo(target: readonly [number, number], stop: number): { from: [number, number]; to: readonly [number, number]; end: [number, number]; length: number } {
  const from = vergeToward(target);
  const whole = Math.hypot(target[0] - from[0], target[1] - from[1]);
  const length = Math.max(0, whole - stop);
  const k = whole > 0 ? length / whole : 0;
  return { from, to: target, end: [from[0] + (target[0] - from[0]) * k, from[1] + (target[1] - from[1]) * k], length };
}

/** The ways in from the Rim Run: the dressing keeps their ground bare (from `from` to `end`), and each site lays its own. */
export const WAYS = {
  caravan: LIFE.settlement ? wayTo(LIFE.settlement.center, LIFE.settlement.radius + 1.5) : null,
  coldTrap: wayTo(COLD_TRAP.center, COLD_TRAP.floorRadius + 1),
} as const;

/** Deterministic 0 … 1 from an integer. */
function chance(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** A file of small cold studs on the ground along a way: one instanced mesh, nothing solid. */
function makeTrail(ctx: GameContext, way: { from: readonly [number, number]; end: readonly [number, number]; length: number }): THREE.InstancedMesh {
  const count = Math.max(1, Math.floor(way.length / 3.6));
  const geometry = new THREE.CylinderGeometry(0.16, 0.2, 0.05, 6);
  const mesh = new THREE.InstancedMesh(geometry, glow(COLD, 1.3), count);
  mesh.name = 'mercury-trail';
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const t = (i + 0.6) / count;
    const x = way.from[0] + (way.end[0] - way.from[0]) * t;
    const z = way.from[1] + (way.end[1] - way.from[1]) * t;
    mesh.setMatrixAt(i, matrix.makeTranslation(x, ctx.terrain.heightAt(x, z) + 0.04, z));
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** A fingerpost at the head of a way: where it leads, and the way back to the station. */
function makeWaypost(at: readonly [number, number], text: string, to: readonly [number, number]): THREE.Group {
  return makeSignpost({
    boards: [
      { text, direction: headingTo(at[0], at[1], to[0], to[1]), color: SIGN.cold },
      { text: 'Dawnline Station', direction: headingTo(at[0], at[1], START_PAD.x, START_PAD.z), color: SIGN.plain },
    ],
  });
}

/* ------------------------------------------------------------ the cold trap */

/** Shards of blue ice standing out of the floor: a cluster, seeded so it is the same on every visit. */
function makeIceShards(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  for (let i = 0; i < 9; i++) {
    const a = chance(i) * TAU;
    const r = i === 0 ? 0 : 0.5 + chance(i + 20) * 1.5;
    const h = i === 0 ? 2.6 : 0.7 + chance(i + 40) * 1.5;
    const w = 0.22 + h * 0.13;
    const lean: [number, number, number] = [(chance(i + 60) - 0.5) * 0.6, a, (chance(i + 80) - 0.5) * 0.6];
    s.cyl(0.03, w, h, 5, i % 3 === 0 ? ICE_DEEP : ICE, { p: [Math.sin(a) * r, h / 2 - 0.05, Math.cos(a) * r], r: lean });
    if (i % 2 === 0) l.cyl(0.02, w * 0.4, h * 0.7, 4, '#ffffff', { p: [Math.sin(a) * r, h * 0.36, Math.cos(a) * r], r: lean });
  }
  // Slabs lying about the foot of them.
  for (let i = 0; i < 6; i++) {
    const a = chance(i + 100) * TAU;
    const r = 2.2 + chance(i + 120) * 1.4;
    s.box(0.7 + chance(i + 140) * 0.6, 0.12, 0.5, ICE, { p: [Math.sin(a) * r, 0.05, Math.cos(a) * r], r: [0, a, 0.08] });
  }
  const body = s.build();
  const core = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(core, COLD, 1.25));
  return asProp(group, 'ice-shards', [{ shape: 'cylinder', halfHeight: 0.9, radius: 1.5, at: [0, 0.9, 0] }], { owned: [body, core] });
}

export function createColdTrap(ctx: GameContext): System {
  const props = createPropSet(ctx, 'mercury-cold-trap');
  const [x, z] = COLD_TRAP.center;
  props.place(makeIceShards(), { x, z });
  const trail = makeTrail(ctx, WAYS.coldTrap);
  props.group.add(trail);
  props.place(makeWaypost(WAYS.coldTrap.from, 'Cold trap', COLD_TRAP.center), { x: WAYS.coldTrap.from[0], z: WAYS.coldTrap.from[1] });

  // The card: on the floor, on the side the trail comes down.
  const toward = Math.hypot(WAYS.coldTrap.from[0] - x, WAYS.coldTrap.from[1] - z);
  const padX = x + ((WAYS.coldTrap.from[0] - x) / toward) * (COLD_TRAP.floorRadius - 2.6);
  const padZ = z + ((WAYS.coldTrap.from[1] - z) / toward) * (COLD_TRAP.floorRadius - 2.6);
  props.beacon(
    {
      id: 'mercury-cold-trap',
      position: new THREE.Vector3(padX, ctx.terrain.heightAt(padX, padZ), padZ),
      radius: 3,
      prompt: 'Sound the ice',
      card: {
        kicker: 'Mercury · the cold trap',
        title: 'Ice that never sees the sun',
        body: 'The floor of this crater lies in shadow the whole year round. Whatever water ever reached this world froze here and stayed: blue ice, a short drive from ground hot enough to melt lead. Mind the wheels: it is as slippery as it looks.',
        tags: ['Blue ice', 'Slippery'],
        accent: COLD,
      },
      // Three notes falling, as a knock on thick ice sounds.
      onActivate: () => {
        const audio = ctx.audio as AudioSystem | undefined;
        audio?.tone(23, { voice: 'chime', volume: 0.7 });
        audio?.tone(20, { voice: 'chime', volume: 0.6, delay: 0.22 });
        audio?.tone(16, { voice: 'chime', volume: 0.5, delay: 0.5 });
      },
    },
    { color: COLD, radius: 1.5, marker: true },
  );

  const slick = (COLD_TRAP.floorRadius + 1.5) ** 2;
  return {
    fixedUpdate() {
      // The ice is ice. Said every step while this place is awake: the grip is back to the
      // world's own the moment the rover is off the floor, and after any teleport.
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover) return;
      const p = rover.position;
      rover.setGrip((p.x - x) ** 2 + (p.z - z) ** 2 < slick ? 0.4 : 1);
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      // The grip is not put back here: the rover may be on another world by now, whose pack
      // sets its own, and the rover returns to a world's own grip whenever it changes world.
      trail.removeFromParent();
      trail.geometry.dispose();
      trail.dispose();
      props.dispose();
    },
  };
}

/* --------------------------------------------------------- the mirror field */

/** The sun stands on this bearing and at this height on every world. */
const SUN = { bearing: 115, elevation: 31 } as const;

/**
 * One mirror on its post, its face (towards -Z) tilted up at the sun. The field is reached
 * from the station, which lies behind the mirrors: so the back of each is worth looking at
 * too, a braced frame with a lit hinge.
 */
function makeMirror(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  // Turned about its long edge by the sun's height: a face that stood upright now looks up at it.
  const tilt = (SUN.elevation * Math.PI) / 180;
  s.cyl(0.26, 0.34, 0.14, 6, IRON, { p: [0, 0.07, 0] });
  s.cyl(0.06, 0.08, 1.3, 6, MIRROR_EDGE, { p: [0, 0.75, 0] });
  s.push({ p: [0, 1.45, 0], r: [tilt, 0, 0] });
  s.box(1.5, 1.1, 0.05, MIRROR, { p: [0, 0, -0.03] });
  // The back: a frame, two braces and the hinge.
  s.box(1.56, 1.16, 0.04, MIRROR_EDGE, { p: [0, 0, 0.015] });
  s.beam([-0.7, -0.5, 0.05], [0.7, 0.5, 0.05], 0.06, 0.04, IRON);
  s.beam([-0.7, 0.5, 0.05], [0.7, -0.5, 0.05], 0.06, 0.04, IRON);
  s.box(1.56, 0.07, 0.1, AMBER, { p: [0, -0.56, 0] });
  s.box(0.16, 0.3, 0.18, IRON, { p: [0, -0.1, 0.12] });
  l.push({ p: [0, 1.45, 0], r: [tilt, 0, 0] });
  // Where the sun stands in it, and the lamp on the hinge behind.
  l.box(0.5, 0.36, 0.02, '#ffffff', { p: [0.2, 0.14, -0.065] });
  l.box(0.5, 0.05, 0.03, '#ffffff', { p: [0, -0.48, 0.07] });
  s.pop();
  l.pop();
  const body = s.build();
  const glint = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glint, '#fff1d6', 1.5));
  const prop = asProp(group, 'sun-mirror', [{ shape: 'cylinder', halfHeight: 0.95, radius: 0.3, at: [0, 0.95, 0] }], { owned: [body, glint] });
  return breakable(prop, { kind: 'panel', mass: 9, lit: true });
}

export function createMirrorField(ctx: GameContext): System {
  const props = createPropSet(ctx, 'mercury-mirrors');
  const detail = ctx.quality.settings.detail;
  const [cx, cz] = MIRROR_FIELD.center;
  const facing = (-SUN.bearing * Math.PI) / 180;
  // Rows across the sun's bearing, staggered, so that no mirror stands in another's light.
  const alongX = Math.cos(facing);
  const alongZ = -Math.sin(facing);
  const backX = Math.sin(facing);
  const backZ = Math.cos(facing);
  const spots: Placement[] = [];
  const rows = detail >= 0.9 ? 4 : 3;
  const perRow = detail >= 0.6 ? 5 : 4;
  for (let row = 0; row < rows; row++) {
    const count = perRow - (row % 2);
    for (let i = 0; i < count; i++) {
      const across = (i - (count - 1) / 2) * 3.6;
      const back = (row - (rows - 1) / 2) * 4.2;
      const x = cx + alongX * across + backX * back;
      const z = cz + alongZ * across + backZ * back;
      if (Math.hypot(x - cx, z - cz) > MIRROR_FIELD.radius - 1.5) continue;
      spots.push({ x, z, heading: facing });
    }
  }
  props.row(makeMirror, spots);

  // The card: at the edge of the field nearest the station.
  const toStation = Math.atan2(CX - cx, CZ + 96 - cz);
  const padX = cx + Math.sin(toStation) * (MIRROR_FIELD.radius - 1.2);
  const padZ = cz + Math.cos(toStation) * (MIRROR_FIELD.radius - 1.2);
  props.beacon(
    {
      id: 'mercury-mirror-field',
      position: new THREE.Vector3(padX, ctx.terrain.heightAt(padX, padZ), padZ),
      radius: 3,
      prompt: 'Catch the light',
      card: {
        kicker: 'Mercury · the day side',
        title: 'The mirror field',
        body: 'The Sunchasers stand their mirrors here on the day side, every one turned to the sun, and throw its light back into the sky: the less of it the ground keeps, the longer the night lasts. They are only glass: drive through them and they break. The Sunchasers set them up again while nobody is looking.',
        tags: ['Day side', 'Breakable'],
        accent: AMBER,
      },
      // The sun, caught: three rising notes.
      onActivate: () => {
        const audio = ctx.audio as AudioSystem | undefined;
        audio?.tone(16, { voice: 'chime', volume: 0.6 });
        audio?.tone(18, { voice: 'chime', volume: 0.6, delay: 0.18 });
        audio?.tone(21, { voice: 'chime', volume: 0.7, delay: 0.36 });
      },
    },
    { color: AMBER, radius: 1.5, marker: true },
  );

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      props.dispose();
    },
  };
}

/* ---------------------------------------------------------- the caravan way */

export function createCaravanWay(ctx: GameContext): System {
  const way = WAYS.caravan;
  const props = createPropSet(ctx, 'mercury-caravan-way');
  let trail: THREE.InstancedMesh | null = null;
  if (way) {
    trail = makeTrail(ctx, way);
    props.group.add(trail);
    props.place(makeWaypost(way.from, 'Sunchaser caravan', way.to), { x: way.from[0], z: way.from[1] });
  }
  return {
    dispose() {
      if (trail) {
        trail.removeFromParent();
        trail.geometry.dispose();
        trail.dispose();
      }
      props.dispose();
    },
  };
}

/**
 * The Gnomon: the thirty-metre mast on the central massif that makes the whole world a
 * sundial, the twelve stones round the dial at its foot, and the rays that curl in to the
 * dial from the Rim Run, each with its mouth marked on the ground.
 *
 * It belongs to the world, not to a place: it is seen from the pad, from the whole Rim Run
 * and from the caravan, from the first frame. A rover with speed runs most of the way up the
 * massif, so the mast stands on a solid plinth sunk into the summit, and a rover that comes
 * to rest up there is slid back down to the dial (`SLIDE`).
 */
import * as THREE from 'three';
import type { GameContext, RoverPush, RoverSystem, System } from '../../../types';
import { glow } from '../../../world/materials';
import { Sculpt, asProp, breakable, createPropSet, lit, painted } from '../../../world/props';
import { AMBER, CX, CZ, MASSIF_LIT, MOUTH, RAY_LENGTH, RAY_STARTS, TAU, mouthLines, rayAt, stoneAt } from './layout';

const STONE = '#4a443d';
const STONE_LIGHT = '#7d7468';
const METAL = '#c9d2dc';
const METAL_DARK = '#59636e';

/** Height of the mast above its plinth. */
const MAST = 30;
/** The plinth: a drum this wide, standing this far out of the summit and sunk as far again and more. */
const PLINTH = { radius: 3.4, above: 1.6, below: 5 } as const;

function makeGnomon(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  // The plinth: a stepped drum of cut rock.
  s.cyl(PLINTH.radius, PLINTH.radius * 1.12, PLINTH.above + PLINTH.below, 8, STONE, { p: [0, (PLINTH.above - PLINTH.below) / 2, 0] });
  s.cyl(PLINTH.radius * 0.72, PLINTH.radius * 0.86, 0.7, 8, STONE_LIGHT, { p: [0, PLINTH.above + 0.35, 0] });
  const foot = PLINTH.above + 0.7;
  // The mast: a four-sided needle of pale metal in three lengths, each a little slimmer.
  const lengths = [
    { from: 0, to: 0.42, bottom: 1.25, top: 0.92 },
    { from: 0.42, to: 0.76, bottom: 0.86, top: 0.58 },
    { from: 0.76, to: 1, bottom: 0.52, top: 0.16 },
  ];
  for (const part of lengths) {
    const y0 = foot + MAST * part.from;
    const y1 = foot + MAST * part.to;
    s.cyl(part.top, part.bottom, y1 - y0, 4, METAL, { p: [0, (y0 + y1) / 2, 0], r: [0, Math.PI / 4, 0] });
    s.cyl(part.bottom * 1.18, part.bottom * 1.18, 0.34, 4, METAL_DARK, { p: [0, y0 + 0.17, 0], r: [0, Math.PI / 4, 0] });
  }
  // What shows of it in the dark: a lit seam up each face of the lowest length, and the point.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const reach = 0.82;
    l.box(0.12, MAST * 0.36, 0.05, '#ffffff', { p: [Math.sin(a) * reach, foot + MAST * 0.21, Math.cos(a) * reach], r: [0, a, 0] });
  }
  l.cyl(0.02, 0.3, 1.5, 4, '#ffffff', { p: [0, foot + MAST + 0.75, 0], r: [0, Math.PI / 4, 0] });
  l.cyl(0.42, 0.42, 0.14, 4, '#ffffff', { p: [0, foot + MAST * 0.76 + 0.5, 0], r: [0, Math.PI / 4, 0] });

  const body = s.build();
  const light = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(light, AMBER, 1.7));
  return asProp(
    group,
    'gnomon',
    [
      { shape: 'cylinder', halfHeight: (PLINTH.above + PLINTH.below) / 2 + 0.35, radius: PLINTH.radius, at: [0, (PLINTH.above - PLINTH.below) / 2 + 0.35, 0] },
      { shape: 'cylinder', halfHeight: MAST / 2, radius: 0.9, at: [0, foot + MAST / 2, 0] },
    ],
    { owned: [body, light] },
  );
}

/**
 * A stone of the dial: a low standing stone with a lit cap. The dial is lapped flat out at the
 * end of a dawn run, and a rover that runs wide meets one: it goes over, and the rover goes on.
 */
function makeDialStone(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(0.34, 0.5, 1.3, 5, STONE, { p: [0, 0.65, 0] });
  s.cyl(0.4, 0.36, 0.12, 5, STONE_LIGHT, { p: [0, 1.36, 0] });
  l.cyl(0.2, 0.26, 0.1, 5, '#ffffff', { p: [0, 1.47, 0] });
  const body = s.build();
  const cap = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(cap, AMBER, 1.5));
  const stone = asProp(group, 'dial-stone', [{ shape: 'cylinder', halfHeight: 0.7, radius: 0.46, at: [0, 0.7, 0] }], { owned: [body, cap] });
  return breakable(stone, { kind: 'post', mass: 40, impact: 'rock', lit: true });
}

/** Metres between the studs of a ray, and between those of its mouth. */
const STUD_PITCH = 6;
const MOUTH_PITCH = 3;

/**
 * The studs of every ray: flat lit discs on the ground, one instanced mesh, nothing solid.
 * Down each ray runs one line of them. At its mouth, where it has to be seen from a rover at
 * full speed on the Rim Run, they stand twice as close, and two lines of long studs funnel in
 * to it from the road's edge.
 */
function makeRays(ctx: GameContext): THREE.InstancedMesh {
  const spots: { x: number; z: number; turn: number; long: number }[] = [];
  for (const start of RAY_STARTS) {
    for (let along = MOUTH_PITCH / 2; along < RAY_LENGTH; along += along < MOUTH.depth ? MOUTH_PITCH : STUD_PITCH) {
      const [x, z] = rayAt(start, along);
      spots.push({ x, z, turn: 0, long: 1 });
    }
    for (const line of mouthLines(start)) {
      const dx = line.to[0] - line.from[0];
      const dz = line.to[1] - line.from[1];
      const length = Math.hypot(dx, dz);
      const count = Math.max(1, Math.floor(length / MOUTH_PITCH));
      // Short of the far end: the ray's own studs stand there.
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / (count + 1);
        spots.push({ x: line.from[0] + dx * t, z: line.from[1] + dz * t, turn: Math.atan2(dx, dz), long: 4.2 });
      }
    }
  }
  const geometry = new THREE.CylinderGeometry(0.2, 0.25, 0.05, 6);
  const mesh = new THREE.InstancedMesh(geometry, glow(AMBER, 1.3), spots.length);
  mesh.name = 'mercury-rays';
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const size = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  spots.forEach((spot, i) => {
    at.set(spot.x, ctx.terrain.heightAt(spot.x, spot.z) + 0.04, spot.z);
    turn.setFromAxisAngle(up, spot.turn);
    // A long stud lies along its line, like the dashes of a road.
    size.set(spot.long > 1 ? 1.3 : 1, 1, spot.long);
    mesh.setMatrixAt(i, matrix.compose(at, turn, size));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Nothing rests on the Gnomon's rock. A rover with speed runs most of the way up it (the rock
 * is no barrier), and of twelve that did, one came to rest wedged near the summit where
 * neither throttle nor reverse moved it. So a rover that has stood still on the rock for a
 * moment is slid back down to the dial: drawn outward through the rover's push, as a drag
 * towards a steady `speed`, until it is off the rock. From rest that is `gain` x `speed`
 * = 21 m/s²: it has to beat the tyres' sideways grip here (14.4), for a rover wedged side-on
 * to the slope was held by them against 14.
 */
const SLIDE = { inside: MASSIF_LIT - 5, release: MASSIF_LIT + 1, still: 1, after: 1.5, speed: 7, gain: 3 } as const;

export function createGnomon(ctx: GameContext): System {
  const props = createPropSet(ctx, 'mercury-gnomon');
  // Seen from right across the world: not the far-cull's to hide.
  props.group.userData.selfCulled = true;
  props.place(makeGnomon(), { x: CX, z: CZ });
  const stones = [];
  for (let i = 0; i < 12; i++) {
    const [x, z] = stoneAt(i);
    stones.push({ x, z });
  }
  props.row(makeDialStone, stones);
  const lines = makeRays(ctx);
  props.group.add(lines);

  /** Seconds the rover has stood still on the rock, and whether it is being slid off it. */
  let stillFor = 0;
  let sliding = false;
  const push: RoverPush = {
    world: 'mercury',
    sample(position, velocity, out) {
      if (!sliding) return;
      const dx = position.x - CX;
      const dz = position.z - CZ;
      const radius = Math.hypot(dx, dz);
      if (radius < 0.5 || radius >= SLIDE.release) return;
      // A drag towards a steady speed outward, not a shove: it sets the rover down gently on the dial.
      out.x = SLIDE.gain * ((dx / radius) * SLIDE.speed - velocity.x);
      out.z = SLIDE.gain * ((dz / radius) * SLIDE.speed - velocity.z);
    },
  };
  /** Added on the first step: the rover may be made after this world is built. */
  let slide: { remove(): void } | null = null;

  return {
    fixedUpdate(dt) {
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover) return;
      if (!slide) slide = rover.addPush(push);
      if (rover.stowed || rover.held) {
        stillFor = 0;
        sliding = false;
        return;
      }
      const radius = Math.hypot(rover.position.x - CX, rover.position.z - CZ);
      if (sliding) {
        if (radius >= SLIDE.release) {
          sliding = false;
          stillFor = 0;
        }
        return;
      }
      stillFor = radius < SLIDE.inside && Math.abs(rover.speed) < SLIDE.still ? stillFor + dt : 0;
      if (stillFor >= SLIDE.after) sliding = true;
    },
    dispose() {
      slide?.remove();
      lines.removeFromParent();
      lines.geometry.dispose();
      lines.dispose();
      props.dispose();
    },
  };
}

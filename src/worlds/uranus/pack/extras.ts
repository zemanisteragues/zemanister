/**
 * Two things worth a detour, neither on the way to anything.
 *
 * THE SPIN DIAL, out on the Rink east of the sheet: a painted circle with eight lamps round
 * it. Every half turn of the rover in or about the circle lights a lamp; four whole turns
 * light them all. The Rink is free for donuts outside a run, and this is where they are
 * counted. (On this ice a turn takes five or six seconds, and a donut wanders a few metres:
 * so half turns, and a wide margin round the paint.)
 *
 * THE FALLEN POLE, in the north-east dish: the world's north pole, a striped mast that lies
 * where it fell, pointing the way everything here points. It can be rung.
 */
import * as THREE from 'three';
import type { AudioSystem, GameContext, System } from '../../../types';
import { glow } from '../../../world/materials';
import { KIT_COLORS as C, Sculpt, asProp, createPropSet, lit, painted } from '../../../world/props';
import { DIAL, POLE } from './layout';
import { GroundPaint } from './paint';
import { createSideSigns } from './props';
import { ICE, MINT, MINT_BRIGHT, RING_TEAL, RUBBER, RUBBER_DARK, SIGNAL, TILT, TILT_X, TILT_Z, WORLD, type Breath } from './tones';

const TAU = Math.PI * 2;

/* ------------------------------------------------------------ the spin dial */

const LAMPS = 8;
/** Radians of turning that light one lamp, and how far outside the paint a turn still counts. */
const PER_LAMP = Math.PI;
const MARGIN = 5;
/** Seconds without turning (or outside) before the dial forgets, and seconds a full dial stays lit. */
const FORGET = 4;
const SHOW = 3.5;

export async function createDial(ctx: GameContext, breath: Breath): Promise<System> {
  const group = new THREE.Group();
  group.name = 'uranus-dial';
  ctx.scene.add(group);
  const heightAt = (x: number, z: number): number => ctx.terrain.heightAt(x, z);
  const paint = new GroundPaint(heightAt, 0.03);
  // The circle, in dashes, and a turning arrow in its middle.
  for (let i = 0; i < 16; i++) paint.ring(DIAL.x, DIAL.z, DIAL.radius - 0.35, DIAL.radius, RING_TEAL, 64, (i / 16) * TAU, ((i + 0.6) / 16) * TAU);
  paint.ring(DIAL.x, DIAL.z, 1.5, 1.9, SIGNAL, 32, 0.5, TAU - 0.5);
  paint.poly(
    [
      [DIAL.x + Math.sin(0.5) * 2.5, DIAL.z - Math.cos(0.5) * 2.5],
      [DIAL.x + Math.sin(0.5) * 0.9, DIAL.z - Math.cos(0.5) * 0.9],
      [DIAL.x + Math.sin(0.05) * 1.7, DIAL.z - Math.cos(0.05) * 1.7],
    ],
    SIGNAL,
  );
  const marks = paint.build();
  const marksMesh = painted(marks);
  marksMesh.castShadow = false;
  group.add(marksMesh);

  await breath('uranus:dial lamps');
  // Eight low lamps round the circle: one instanced mesh, a colour each.
  const dome = new THREE.SphereGeometry(0.34, 8, 4, 0, TAU, 0, Math.PI / 2);
  const lamps = new THREE.InstancedMesh(dome, glow('#ffffff', 1), LAMPS);
  lamps.name = 'uranus-dial-lamps';
  // Unlit they still read as lamps: any darker and they were grey stones on the ice.
  const dim = new THREE.Color(MINT).multiplyScalar(0.72);
  const lit1 = new THREE.Color(MINT_BRIGHT).multiplyScalar(1.7);
  const full = new THREE.Color(SIGNAL).multiplyScalar(1.9);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < LAMPS; i++) {
    const a = (i / LAMPS) * TAU;
    const x = DIAL.x + Math.sin(a) * (DIAL.radius + 0.9);
    const z = DIAL.z - Math.cos(a) * (DIAL.radius + 0.9);
    lamps.setMatrixAt(i, matrix.makeTranslation(x, heightAt(x, z), z));
    lamps.setColorAt(i, dim);
  }
  group.add(lamps);

  await breath('uranus:dial sign');
  const sign = createSideSigns(ctx, [{ x: DIAL.x + DIAL.radius + 3.4, z: DIAL.z + 2, heading: Math.PI / 2, card: { kicker: 'Free ice', title: 'Spin here' }, long: 2.6, short: 0.9, both: true }], 'uranus-dial-sign');
  group.add(sign.object);

  let turned = 0;
  let lastHeading = 0;
  let inside = false;
  let count = 0;
  let idle = 0;
  /** Seconds the full dial has still to show; 0 while counting. */
  let showing = 0;

  const paintLamps = (): void => {
    for (let i = 0; i < LAMPS; i++) lamps.setColorAt(i, showing > 0 ? full : i < count ? lit1 : dim);
    if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
  };
  const reset = (): void => {
    turned = 0;
    if (count !== 0 || showing > 0) {
      count = 0;
      showing = 0;
      paintLamps();
    }
  };

  return {
    fixedUpdate(dt) {
      const rover = ctx.rover;
      if (rover.stowed) return;
      if (showing > 0) {
        showing -= dt;
        if (showing <= 0) reset();
        return;
      }
      const p = rover.position;
      const here = Math.hypot(p.x - DIAL.x, p.z - DIAL.z) < DIAL.radius + MARGIN;
      const heading = rover.heading;
      let delta = heading - lastHeading;
      if (delta > Math.PI) delta -= TAU;
      else if (delta < -Math.PI) delta += TAU;
      lastHeading = heading;
      // A teleport is not a turn; neither is a turn made somewhere else.
      const turning = here && inside && Math.abs(delta) < 0.6 && Math.abs(delta) > 0.004;
      inside = here;
      if (turning) {
        turned += delta;
        idle = 0;
        const now = Math.min(LAMPS, Math.floor(Math.abs(turned) / PER_LAMP));
        if (now !== count) {
          count = now;
          const audio = ctx.audio as AudioSystem | undefined;
          if (count >= LAMPS) {
            showing = SHOW;
            audio?.play('score', { volume: 0.8 });
          } else {
            audio?.tone(11 + count, { voice: 'pluck', volume: 0.7 });
          }
          paintLamps();
        }
      } else if (turned !== 0) {
        idle += dt;
        if (idle > FORGET) reset();
      }
    },
    dispose() {
      sign.dispose();
      group.removeFromParent();
      marks.dispose();
      dome.dispose();
      lamps.dispose();
    },
  };
}

/* ----------------------------------------------------------- the fallen pole */

/** The pole as it lies: its foot at the origin, its tip towards the front (-Z), a little off the ground. */
function makeFallenPole(): THREE.Group {
  const L = 13;
  const rise = 0.13;
  const s = new Sculpt();
  const l = new Sculpt();
  // The pole, in bands, along a line that climbs a little towards the tip.
  s.push({ p: [0, 1.0, 3.5], r: [-Math.PI / 2 + rise, 0, 0] });
  const bands = 9;
  for (let i = 0; i < bands; i++) {
    const y = (i + 0.5) * (L / bands);
    s.cyl(0.3, 0.3, L / bands, 8, i % 2 === 0 ? SIGNAL : C.hull, { p: [0, y, 0] });
  }
  s.cyl(0.34, 0.34, 0.16, 8, RUBBER, { p: [0, L + 0.08, 0] });
  s.ball(0.62, 8, 5, C.foil, { p: [0, L + 0.7, 0] });
  // The plate it was bolted down by, torn off with it.
  s.cyl(0.9, 0.9, 0.14, 8, RUBBER_DARK, { p: [0, -0.07, 0] });
  s.pop();
  l.push({ p: [0, 1.0, 3.5], r: [-Math.PI / 2 + rise, 0, 0] });
  l.torus(0.66, 0.05, 4, 10, '#ffffff', { p: [0, L + 0.7, 0], r: [Math.PI / 2, 0, 0] });
  l.pop();
  // Two trestles it has been propped on since.
  for (const z of [1.2, -5.4]) {
    const y = 1.0 + Math.sin(rise) * (3.5 - z) - 0.32;
    for (const side of [-1, 1]) {
      s.beam([side * 1.1, 0, z - 0.25], [-side * 0.45, y + 0.5, z - 0.25], 0.16, 0.16, RUBBER);
      s.beam([side * 1.1, 0, z + 0.25], [-side * 0.45, y + 0.5, z + 0.25], 0.16, 0.16, RUBBER);
    }
    s.box(1.5, 0.12, 0.7, RUBBER_DARK, { p: [0, 0.06, z] });
  }
  // Where it stood: the stump, and the ice it broke out of.
  s.cyl(0.26, 0.34, 0.9, 8, SIGNAL, { p: [0, 0.45, 5.6] });
  s.cyl(0.1, 0.3, 0.28, 5, RUBBER_DARK, { p: [0.06, 1.0, 5.6], r: [0.2, 0, 0.3] });
  s.cyl(1.1, 1.3, 0.22, 9, ICE.shade, { p: [0, 0.11, 5.6] });
  s.box(0.8, 0.4, 0.6, ICE.light, { p: [1.3, 0.2, 6.1], r: [0.2, 0.6, 0.1] });
  s.box(0.6, 0.3, 0.5, ICE.pale, { p: [-1.2, 0.15, 5.2], r: [0, -0.4, 0.2] });
  const body = s.build();
  const ring = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(ring, MINT, 1.7));
  const midZ = 3.5 - (Math.cos(rise) * L) / 2;
  const midY = 1.0 + (Math.sin(rise) * L) / 2;
  return asProp(
    group,
    'fallen-pole',
    [
      { shape: 'box', half: [0.32, 0.32, L / 2 + 0.6], at: [0, midY, midZ], rot: [rise, 0, 0] },
      { shape: 'box', half: [1.15, 0.5, 0.4], at: [0, 0.5, 1.2] },
      { shape: 'box', half: [1.15, 0.8, 0.4], at: [0, 0.8, -5.4] },
      { shape: 'cylinder', halfHeight: 0.5, radius: 0.4, at: [0, 0.5, 5.6] },
    ],
    { owned: [body, ring] },
  );
}

export async function createPole(ctx: GameContext, breath: Breath): Promise<System> {
  const props = createPropSet(ctx, 'uranus-pole');
  // It lies along the tilt, its middle over the dish's floor.
  const pole = makeFallenPole();
  await breath('uranus:pole stand');
  props.place(pole, { x: POLE.x - TILT_X * 1.5, z: POLE.z - TILT_Z * 1.5, heading: TILT });
  await breath('uranus:pole pad');
  const padX = POLE.x + TILT_Z * 4.6;
  const padZ = POLE.z - TILT_X * 4.6;
  props.beacon(
    {
      id: 'uranus-pole',
      position: new THREE.Vector3(padX, ctx.terrain.heightAt(padX, padZ), padZ),
      radius: 3.6,
      prompt: 'Ring the pole',
      card: {
        kicker: 'Uranus · the north pole',
        title: 'It fell over',
        body: 'This world spins lying on its side: its axis is tipped 98 degrees. So each pole points at the sun in its turn, for forty-two years of daylight and then forty-two of night.',
        tags: ['98 degrees', '84-year orbit'],
        accent: MINT,
      },
      onActivate: () => {
        if (ctx.worlds.current.id !== WORLD) return;
        const audio = ctx.audio as AudioSystem | undefined;
        audio?.tone(6, { voice: 'chime', volume: 0.8 });
        audio?.tone(9, { voice: 'chime', volume: 0.6, delay: 0.18 });
        audio?.tone(1, { voice: 'bass', volume: 0.7 });
      },
    },
    { color: MINT, radius: 1.5, focusGlow: 0.5 },
  );
  await breath('uranus:pole sign');
  const sign = createSideSigns(ctx, [{ x: POLE.x + TILT_Z * 7.6 + TILT_X * 2, z: POLE.z - TILT_X * 7.6 + TILT_Z * 2, heading: Math.atan2(TILT_Z, -TILT_X), card: { kicker: 'Mind the', title: 'North Pole' }, long: 2.8, short: 1, light: true, both: true }], 'uranus-pole-sign');
  props.group.add(sign.object);
  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      sign.dispose();
      props.dispose();
    },
  };
}

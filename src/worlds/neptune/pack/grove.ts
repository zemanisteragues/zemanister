/**
 * THE STREAMER GROVE: the deck west of the yard, past the end of the wall, where enough of
 * the gale is left to fly the streamer trees. The trees, the wind grass and the blocks of ice
 * come from the plant kit and the dressing; this site adds what stands among them:
 *
 *  - the wind harp: a frame of seven lit strings square to the wind. Driving through it
 *    plucks the strings the rover passes under, low to high from west to east;
 *  - a bench that looks out over the edge;
 *  - two Kitefolk who keep the place.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { glow } from '../../../world/materials';
import type { Band } from '../../../world/life/beings/band';
import type { Beings } from '../../../world/life/beings/beings';
import { Sculpt, createPropSet, lit, painted } from '../../../world/props';
import type { AudioSystem, GameContext, RoverSystem, System } from '../../../types';
import { GROVE } from '../course';
import { KITE, makeBench } from './folk';
import { TONE } from './tones';

/** The harp: where it stands (its strings run east to west), and the bench. */
export const HARP = { x: GROVE.x - 7, z: GROVE.z - 5, half: 2.3, height: 3.5 } as const;
const BENCH = { x: GROVE.x + 2, z: GROVE.z + 15.5 } as const;

/** Ground the grove's own things take: the rocks and the plants keep off it. */
export const GROVE_CLAIMS: readonly { center: readonly [number, number]; radius: number }[] = [
  // The harp and the way through it, upwind and downwind.
  { center: [HARP.x, HARP.z], radius: 3.4 },
  { center: [HARP.x, HARP.z - 5], radius: 2.6 },
  { center: [HARP.x, HARP.z + 5], radius: 2.6 },
  { center: [BENCH.x, BENCH.z], radius: 1.8 },
];

/** Scale degrees of the seven strings, west to east. */
const NOTES = [12, 14, 15, 17, 19, 20, 22] as const;
const STRINGS = NOTES.length;
const REST = new THREE.Color('#5f8cff').multiplyScalar(0.9);
const STRUCK = new THREE.Color('#ffffff').multiplyScalar(1.9);

export function createGrove(ctx: GameContext, beings: Beings | null): System {
  const props = createPropSet(ctx, 'neptune-grove');
  const colliders: RAPIER.Collider[] = [];

  /* ------------------------------------------------------------- the harp */
  const s = new Sculpt();
  const l = new Sculpt();
  s.push({ p: [HARP.x, 0, HARP.z] });
  s.box(HARP.half * 2 + 0.9, 0.16, 0.5, TONE.navy, { p: [0, 0.11, 0] });
  // Two posts that lean apart, the eastern one shorter: the strings grow longer to the west.
  const top = (x: number): number => HARP.height - 0.5 * ((x + HARP.half) / (HARP.half * 2));
  for (const side of [-1, 1]) {
    const x = side * HARP.half;
    s.beam([x, 0.1, 0], [x + side * 0.35, top(x) + 0.5, 0], 0.26, 0.3, TONE.ice);
    s.box(0.46, 0.3, 0.5, TONE.blue, { p: [x + side * 0.12, 1.2, 0] });
    l.box(0.2, 0.2, 0.2, TONE.white, { p: [x + side * 0.38, top(x) + 0.72, 0] });
  }
  s.beam([-HARP.half - 0.5, top(-HARP.half) + 0.34, 0], [HARP.half + 0.5, top(HARP.half) + 0.34, 0], 0.22, 0.3, TONE.navy);
  s.pop();
  const body = s.build();
  const lamps = l.build();
  props.group.add(painted(body), lit(lamps, TONE.signal, 1.6));
  for (const side of [-1, 1]) {
    colliders.push(
      ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(HARP.height / 2, 0.24), { position: { x: HARP.x + side * (HARP.half + 0.15), y: HARP.height / 2 + 0.05, z: HARP.z } }),
    );
  }

  // The strings: lit bars, each its own colour so that a struck one can flare.
  const stringGeometry = new THREE.BoxGeometry(1, 1, 1);
  const strings = new THREE.InstancedMesh(stringGeometry, glow('#ffffff', 1), STRINGS);
  strings.name = 'neptune-harp-strings';
  const stringX: number[] = [];
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < STRINGS; i++) {
    const x = -HARP.half + 0.45 + (i * (HARP.half * 2 - 0.9)) / (STRINGS - 1);
    const h = top(x);
    matrix.makeScale(0.045, h, 0.045);
    matrix.setPosition(HARP.x + x, 0.2 + h / 2, HARP.z);
    strings.setMatrixAt(i, matrix);
    strings.setColorAt(i, REST);
    stringX.push(HARP.x + x);
  }
  strings.computeBoundingSphere();
  props.group.add(strings);

  props.place(makeBench(), { x: BENCH.x, z: BENCH.z, heading: Math.PI });

  /* --------------------------------------------------------- the keepers */
  let band: Band | null = null;
  if (beings) {
    try {
      band = beings.band({
        members: [{ species: KITE, count: 2 }],
        center: [GROVE.x - 2, GROVE.z + 2],
        radius: 15,
        spots: [
          { x: HARP.x + 4.5, z: HARP.z + 3.5, kind: 'tend', faceAt: [HARP.x, HARP.z] },
          { x: BENCH.x - 2.2, z: BENCH.z - 0.5, kind: 'rest', faceAt: [BENCH.x - 2.2, BENCH.z + 8] },
          { x: GROVE.x + 6, z: GROVE.z - 4, kind: 'gaze', faceAt: [GROVE.x + 6, GROVE.z - 30] },
          { x: GROVE.x - 2, z: GROVE.z + 8, kind: 'idle' },
          { x: GROVE.x - 12, z: GROVE.z + 6, kind: 'gaze', faceAt: [GROVE.x - 40, GROVE.z + 6] },
        ],
        seed: 5227,
      });
    } catch (err) {
      console.error('[zemanister] neptune: the keepers of the grove could not be mustered', err);
    }
  }

  /* ------------------------------------------------------------ plucking */
  /** How brightly each string still rings, 0 … 1, and whether the rover has struck it on this pass. */
  const ring = new Float32Array(STRINGS);
  const struck = new Uint8Array(STRINGS);
  const tint = new THREE.Color();
  let ringing = false;
  let plucked = 0;

  return {
    fixedUpdate() {
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover || rover.stowed) return;
      const p = rover.position;
      const inside = Math.abs(p.z - HARP.z) < 1.3 && Math.abs(p.x - HARP.x) < HARP.half;
      if (!inside) {
        if (Math.abs(p.z - HARP.z) > 2.2 || Math.abs(p.x - HARP.x) > HARP.half + 1) {
          struck.fill(0);
          plucked = 0;
        }
        return;
      }
      const reach = rover.footprint.halfWidth + 0.1;
      for (let i = 0; i < STRINGS; i++) {
        if (struck[i] === 1 || Math.abs(stringX[i] - p.x) > reach) continue;
        struck[i] = 1;
        ring[i] = 1;
        ringing = true;
        // A strum: each string a little after the one before.
        (ctx.audio as AudioSystem | undefined)?.tone(NOTES[i], { voice: 'pluck', volume: 0.7, delay: plucked * 0.07 });
        plucked++;
      }
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      band?.update(dt, elapsed);
      if (!ringing) return;
      ringing = false;
      for (let i = 0; i < STRINGS; i++) {
        if (ring[i] <= 0) continue;
        ring[i] = Math.max(0, ring[i] - dt * 1.2);
        strings.setColorAt(i, tint.copy(REST).lerp(STRUCK, ring[i]));
        if (ring[i] > 0) ringing = true;
      }
      if (strings.instanceColor) strings.instanceColor.needsUpdate = true;
    },

    dispose() {
      band?.dispose();
      band = null;
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      strings.removeFromParent();
      strings.dispose();
      stringGeometry.dispose();
      body.dispose();
      lamps.dispose();
      props.dispose();
    },
  };
}

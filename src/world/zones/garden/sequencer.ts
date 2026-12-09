/**
 * The loop ring round the spire: four rows of eight plates. Driving onto a plate switches it
 * on or off. A beam of light sweeps round the ring at a steady tempo and plays every lit plate
 * it passes, so a few plates make a groove that keeps going while the visitor explores. Each
 * row is one voice (bass on the inside, then pad, pluck and chime) and every plate has its own
 * note of the scale, so any pattern is in tune. Silent until a plate is lit.
 *
 * The ring lies across the straight lines in from two of the roads, so it only answers a rover
 * that means it: one that slows down on the ring or stays on it. A rover crossing at speed
 * switches nothing.
 *
 * Timing: the beat is counted on the garden's note clock and every step is handed to the audio
 * system a moment before it falls, with the time still to go as its delay, so the notes land
 * on the audio clock's grid instead of on whichever frame came next.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { KIT_COLORS as C, Sculpt } from '../../props';
import type { Xf } from '../../props';
import type { RoverApi } from '../../../types';
import { beamMaterial } from './field';
import { CX, CZ, LOOP, SPIRE, VIOLET, ZONE } from './layout';
import { HAND_OVER } from './notes';
import type { Garden, Instrument, Voice } from './shared';

export interface Sequencer extends Instrument {
  /** Hold the loop silent (during a challenge) without losing the pattern. */
  setMuted(muted: boolean): void;
  clear(): void;
  /** Number of lit plates. */
  readonly lit: number;
  /** Step the beam is on, 0 … 7. */
  readonly step: number;
  /** The plates answer the rover (it has slowed down on the ring, or stayed). */
  readonly awake: boolean;
  /** World position of a plate, for tests. */
  spot(row: number, step: number): { x: number; z: number };
}

interface Row {
  voice: Voice;
  color: string;
  /** Note of each step. */
  notes: readonly number[];
  volume: number;
  duration: number;
}

const ROWS: readonly Row[] = [
  { voice: 'bass', color: PALETTE.race, notes: [5, 5, 8, 5, 7, 7, 8, 6], volume: 0.55, duration: 0.5 },
  { voice: 'pad', color: VIOLET, notes: [10, 10, 12, 12, 13, 13, 11, 11], volume: 0.4, duration: 1.3 },
  { voice: 'pluck', color: PALETTE.water, notes: [15, 17, 18, 17, 15, 18, 19, 17], volume: 0.45, duration: 0.5 },
  { voice: 'chime', color: PALETTE.accent2, notes: [20, 22, 23, 25, 23, 22, 20, 18], volume: 0.36, duration: 0.9 },
];

const TAU = Math.PI * 2;
const STEP_ANGLE = TAU / LOOP.steps;
const OFF = 0.24;
/** Unlit plates lift a little while the ring is awake: the sign that it is listening. */
const OFF_AWAKE = 0.4;
const ON = 1.25;
const HIT = 2.2;
/** Beyond this distance from the garden's centre the loop cannot be heard at all. */
const EARSHOT = ZONE.radius + 30;
/**
 * The ring wakes for a rover slower than this, or one that has been on it this long. Straight
 * across at full speed takes at most 1.3 s; with the boost, less.
 */
const WAKE_SPEED = 8;
const WAKE_TIME = 1.6;
/** Seconds before a step falls that its notes go to the audio system. Short, so a cleared or muted loop stops at once. */
const LOOK_AHEAD = HAND_OVER - 0.01;

export function buildSequencer(g: Garden, notice: (text: string) => void): Sequencer {
  const { steps, radii, halfDepth } = LOOP;
  const rows = radii.length;
  const pitch = radii[1] - radii[0];
  const xf: Xf = { p: [SPIRE.x, g.y, SPIRE.z] };
  /** Half the angle a plate of a row covers. */
  const halfAngle = (radius: number): number => STEP_ANGLE / 2 - LOOP.gap / 2 / radius;

  const cells: number[] = [];
  const on = new Uint8Array(rows * steps);
  let lit = 0;

  const casing = g.statics.flat;
  casing.push(xf);
  for (let row = 0; row < rows; row++) {
    const radius = radii[row];
    const half = halfAngle(radius);
    for (let step = 0; step < steps; step++) {
      const mid = step * STEP_ANGLE;
      casing.sector(radius - halfDepth - 0.09, radius + halfDepth + 0.09, mid - half - 0.09 / radius, mid + half + 0.09 / radius, C.trim, 0.03);
      const plate = new Sculpt().push(xf).sector(radius - halfDepth, radius + halfDepth, mid - half, mid + half, ROWS[row].color, 0.06);
      cells.push(g.glow.add(plate.build(), OFF, 4.5));
    }
  }
  // The clear plate, off to one side.
  const clearAt = LOOP.clear;
  casing.pop().push({ p: [clearAt.x, g.y, clearAt.z] });
  casing.sector(0, 1.72, 0, TAU, C.trim, 0.03);
  casing.pop();
  const clearCell = g.glow.add(
    new Sculpt()
      .push({ p: [clearAt.x, g.y, clearAt.z] })
      .sector(1.34, 1.56, 0, TAU, PALETTE.danger, 0.06)
      .box(1.7, 0.02, 0.26, PALETTE.danger, { p: [0, 0.065, 0], r: [0, Math.PI / 4, 0] })
      .box(1.7, 0.02, 0.26, PALETTE.danger, { p: [0, 0.065, 0], r: [0, -Math.PI / 4, 0] })
      .build(),
    0.9,
    4,
  );

  // One lamp per step round the foot of the spire: the one the beam is on glows.
  const lamps: number[] = [];
  for (let step = 0; step < steps; step++) {
    const mid = step * STEP_ANGLE;
    lamps.push(g.glow.add(new Sculpt().push(xf).sector(2.3, 2.62, mid - 0.2, mid + 0.2, VIOLET, 0.06).build(), 0.4, 6));
  }
  casing.push(xf).sector(2.2, 2.72, 0, TAU, C.trim, 0.03).pop();

  // The beam: a thin wedge of light on the ground with a fin standing on it, pointing along +X.
  const reach = radii[rows - 1] + halfDepth + 0.3;
  const beamSculpt = new Sculpt();
  const spread = 0.03;
  beamSculpt.quad(
    [2.75, 0.1, 2.75 * spread],
    [reach, 0.1, reach * spread],
    [reach, 0.1, -reach * spread],
    [2.75, 0.1, -2.75 * spread],
    VIOLET,
  );
  beamSculpt.quad([2.75, 0.1, 0], [reach, 0.1, 0], [reach, 1.3, 0], [2.75, 1.3, 0], VIOLET);
  beamSculpt.fade((_x, y) => (y > 0.11 ? 0 : 1));
  const beamGeometry = beamSculpt.build();
  const beamLight = beamMaterial();
  const beam = new THREE.Mesh(beamGeometry, beamLight);
  beam.name = 'garden-loop-beam';
  beam.position.set(SPIRE.x, g.y, SPIRE.z);
  // Reduced motion: no sweeping beam; the step lamps and the plates show the beat.
  beam.visible = !g.still;
  g.group.add(beam);

  /** Number of the last step whose notes were handed to the audio system. */
  let handed = 0;
  let step = 0;
  let muted = false;
  let current = -1;
  let onClear = false;
  let hinted = false;
  let awake = false;
  /** Seconds the rover has been on the ring. */
  let dwell = 0;
  const edge = radii[rows - 1] + halfDepth + 0.6;

  const cellAt = (x: number, z: number, margin: number): number => {
    const dx = x - SPIRE.x;
    const dz = z - SPIRE.z;
    const radius = Math.hypot(dx, dz);
    const row = Math.round((radius - radii[0]) / pitch);
    if (row < 0 || row >= rows || Math.abs(radius - radii[row]) > halfDepth + margin) return -1;
    // Same convention as Sculpt.sector: angle 0 is +X, a quarter turn is -Z.
    const turn = (Math.atan2(-dz, dx) + TAU) % TAU;
    const nearest = Math.round(turn / STEP_ANGLE);
    if (Math.abs(turn - nearest * STEP_ANGLE) * radius > halfAngle(radii[row]) * radius + margin) return -1;
    return row * steps + (nearest % steps);
  };

  const set = (cell: number, value: boolean): void => {
    if ((on[cell] === 1) === value) return;
    on[cell] = value ? 1 : 0;
    lit += value ? 1 : -1;
    g.glow.setRest(cells[cell], value ? ON : awake ? OFF_AWAKE : OFF);
  };

  const clear = (): void => {
    for (let cell = 0; cell < on.length; cell++) set(cell, false);
  };

  const wake = (value: boolean): void => {
    if (awake === value) return;
    awake = value;
    for (let cell = 0; cell < on.length; cell++) if (!on[cell]) g.glow.setRest(cells[cell], value ? OFF_AWAKE : OFF);
  };

  /** How much of the loop reaches the rover: 1 in the garden, 0 out of earshot. */
  const hearing = (): number => {
    const rover = g.ctx.rover as RoverApi | undefined;
    if (!rover) return 0;
    return THREE.MathUtils.clamp((EARSHOT - Math.hypot(rover.position.x - CX, rover.position.z - CZ)) / 24, 0, 1);
  };

  /** Hand the notes of step number `count` to the audio system, to sound `delay` seconds from now. */
  const sound = (count: number, delay: number): void => {
    if (lit === 0 || muted) return;
    const heard = hearing();
    if (heard <= 0) return;
    const at = count % steps;
    for (let row = 0; row < rows; row++) {
      if (!on[row * steps + at]) continue;
      const voice = ROWS[row];
      g.note(voice.notes[at], voice.voice, { volume: voice.volume * heard, duration: voice.duration, delay });
    }
  };

  return {
    setMuted(value) {
      muted = value;
    },
    clear,
    get lit() {
      return lit;
    },
    get step() {
      return step;
    },
    get awake() {
      return awake;
    },
    spot(row, at) {
      const a = at * STEP_ANGLE;
      return { x: SPIRE.x + Math.cos(a) * radii[row], z: SPIRE.z - Math.sin(a) * radii[row] };
    },
    fixedUpdate(dt, rover) {
      const p = rover.position;
      const low = p.y - g.y <= 1.6;

      if ((p.x - SPIRE.x) ** 2 + (p.z - SPIRE.z) ** 2 < edge * edge) {
        dwell += dt;
        if (dwell >= WAKE_TIME || Math.abs(rover.speed) < WAKE_SPEED) wake(true);
      } else {
        dwell = 0;
        wake(false);
      }

      // Plates toggle when the rover rolls onto them, and not again until it has left. A ring
      // that is asleep still follows the rover, so waking up does not switch the plate under it.
      if (low && (current < 0 || cellAt(p.x, p.z, 0.3) !== current)) {
        const next = cellAt(p.x, p.z, 0);
        if (awake && next >= 0 && next !== current) {
          const row = Math.floor(next / steps);
          set(next, !on[next]);
          if (on[next]) {
            g.glow.flash(cells[next], HIT);
            g.note(ROWS[row].notes[next % steps], ROWS[row].voice, { volume: ROWS[row].volume, duration: ROWS[row].duration });
            if (!hinted) {
              hinted = true;
              notice('Loop on: lit plates play round and round');
            }
          }
        }
        current = next;
      }

      const reach2 = (p.x - clearAt.x) ** 2 + (p.z - clearAt.z) ** 2;
      if (!onClear && low && reach2 < 1.7 * 1.7) {
        onClear = true;
        g.glow.flash(clearCell, 2.4);
        if (lit > 0) {
          clear();
          g.note(8, 'pluck', { volume: 0.6 });
          g.note(5, 'pluck', { volume: 0.6, delay: 0.12 });
          notice('Loop cleared');
        }
      } else if (onClear && reach2 > 2.2 * 2.2) {
        onClear = false;
      }
    },
    update() {
      // The beat goes on whether or not anyone is near; only its sound depends on the distance.
      const clock = g.now();
      const count = Math.floor(clock / LOOP.stepTime);
      // A step that a long frame jumped over before it could be handed on sounds now, late.
      if (handed < count) {
        handed = count;
        sound(count, 0);
      }
      const ahead = (count + 1) * LOOP.stepTime - clock;
      if (handed === count && ahead <= LOOK_AHEAD) {
        handed = count + 1;
        sound(count + 1, ahead);
      }

      const now = count % steps;
      if (now !== step) {
        step = now;
        if (hearing() > 0) {
          g.glow.flash(lamps[step], 2);
          if (lit > 0 && !muted) {
            for (let row = 0; row < rows; row++) if (on[row * steps + step]) g.glow.flash(cells[row * steps + step], HIT);
          }
        }
      }

      if (g.still) return;
      beam.rotation.y = (clock / LOOP.stepTime) * STEP_ANGLE;
      // Dim while there is nothing to play.
      const target = lit > 0 && !muted ? 0.6 : 0.22;
      beamLight.opacity += (target - beamLight.opacity) * 0.1;
    },
    dispose() {
      beam.removeFromParent();
      beamGeometry.dispose();
      beamLight.dispose();
    },
  };
}

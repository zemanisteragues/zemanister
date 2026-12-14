/**
 * The avenue: a line of tone pads set in the ground from the entrance to the gong. Rolling onto
 * a pad lights it and plucks its note; the pitch rises along the line, so driving the avenue
 * plays a run.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { KIT_COLORS as C, Sculpt } from '../../props';
import type { Xf } from '../../props';
import { AVENUE, TONE_PADS, VIOLET } from './layout';
import type { Garden, Instrument } from './shared';

export interface TonePads extends Instrument {
  /** Play the whole run by itself, one pad after the other. Returns how long it takes, seconds. */
  demo(): number;
  /** Drop what is left of a demo run: its pads no longer light up. */
  hush(): void;
  /** World positions of the pads, for tests. */
  readonly spots: readonly { x: number; z: number }[];
}

/** A flat rectangle facing up, `w` across and `d` along, in the sculpt's current frame. */
export function flatRect(sculpt: Sculpt, w: number, d: number, y: number, color: string, cx = 0, cz = 0): void {
  sculpt.quad([cx - w / 2, y, cz + d / 2], [cx + w / 2, y, cz + d / 2], [cx + w / 2, y, cz - d / 2], [cx - w / 2, y, cz - d / 2], color);
}

const FACE_REST = 0.3;
const RIM_REST = 1.15;
const PAD_VOLUME = 0.7;
const DEMO_VOLUME = 0.65;
/** Seconds between two pads in the demo run. */
const DEMO_STEP = 0.12;
/** The demo's first note waits this long too, so the whole run is laid out on one clock. */
const DEMO_LEAD = 0.1;
/**
 * Two roads come in across the avenue. A rover faster than this that is moving more across the
 * avenue than along it is on its way through, and the pad under it stays quiet.
 */
const CROSSING_SPEED = 7;

export function buildTonePads(g: Garden): TonePads {
  const { count, spacing, across, along, firstDegree } = TONE_PADS;
  const from = new THREE.Color(VIOLET);
  const to = new THREE.Color(PALETTE.accent2);
  const tint = new THREE.Color();

  const faces: number[] = [];
  const rims: number[] = [];
  const spots: { x: number; z: number }[] = [];
  for (let i = 0; i < count; i++) {
    const spot = AVENUE.point(i * spacing);
    spots.push(spot);
    const xf: Xf = { p: [spot.x, g.y, spot.z], r: [0, AVENUE.heading, 0] };
    const color = `#${tint.copy(from).lerp(to, i / (count - 1)).getHexString()}`;

    g.statics.flat.push(xf).box(across + 0.36, 0.05, along + 0.36, C.trim, { p: [0, 0.025, 0] }).pop();

    const rim = new Sculpt().push(xf);
    const edge = 0.12;
    for (const side of [-1, 1]) {
      flatRect(rim, across, edge, 0.06, color, 0, side * (along - edge) * 0.5);
      flatRect(rim, edge, along - 2 * edge, 0.06, color, side * (across - edge) * 0.5, 0);
    }
    rims.push(g.glow.add(rim.build(), RIM_REST, 4));

    const face = new Sculpt().push(xf);
    flatRect(face, across - 0.52, along - 0.52, 0.06, color);
    faces.push(g.glow.add(face.build(), FACE_REST, 3.2));
  }

  const light = (i: number): void => {
    g.glow.flash(faces[i], 1.8);
    g.glow.flash(rims[i], 2.3);
  };

  /** Pad the rover is on, or -1. */
  let current = -1;
  const demoIn = new Float32Array(count).fill(-1);

  return {
    spots,
    demo() {
      for (let i = 0; i < count; i++) {
        demoIn[i] = DEMO_LEAD + i * DEMO_STEP;
        g.note(firstDegree + i, 'pluck', { volume: DEMO_VOLUME, delay: DEMO_LEAD + i * DEMO_STEP });
      }
      return DEMO_LEAD + count * DEMO_STEP;
    },
    hush() {
      demoIn.fill(-1);
    },
    fixedUpdate(_dt, rover) {
      const p = rover.position;
      const s = AVENUE.along(p.x, p.z);
      const side = Math.abs(AVENUE.across(p.x, p.z));
      // A rover that hops over a pad does not play it.
      const low = p.y - g.y < 1.6;
      if (current >= 0 && low && side < across / 2 + 0.8 && Math.abs(s - current * spacing) < along / 2 + 0.35) return;
      const nearest = Math.round(s / spacing);
      const on = low && nearest >= 0 && nearest < count && side < across / 2 + 0.5 && Math.abs(s - nearest * spacing) < along / 2 + 0.05;
      const next = on ? nearest : -1;
      if (next === current) return;
      current = next;
      if (next < 0) return;
      const v = rover.velocity;
      const down = Math.abs(v.x * AVENUE.ux + v.z * AVENUE.uz);
      const over = Math.abs(v.x * -AVENUE.uz + v.z * AVENUE.ux);
      if (over > down && down * down + over * over > CROSSING_SPEED * CROSSING_SPEED) return;
      light(next);
      g.note(firstDegree + next, 'pluck', { volume: PAD_VOLUME });
    },
    update(dt) {
      for (let i = 0; i < count; i++) {
        if (demoIn[i] < 0) continue;
        demoIn[i] -= dt;
        if (demoIn[i] <= 0) {
          demoIn[i] = -1;
          light(i);
        }
      }
    },
  };
}

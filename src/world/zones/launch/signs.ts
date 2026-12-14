/**
 * The lights that tell a visitor what to do without a word: the three plates (a ring that
 * fills as the crane works, a numeral, an arrow at the section, a lock), the chevrons that
 * lead from the spawn to the plate that is next and from plate to plate, the lander painted in
 * front of the spawn with one cell per section, the studs round the pad, and the ring of the
 * information point. All of them are runs of vertices in the yard's one lamp mesh (signals.ts).
 *
 * Nothing here decides anything: launch.ts sets the state, `update` paints what changed and
 * whatever pulses. And nothing here is lit on the disc of the launch plate, which lies on the
 * ramp lane and is the flight's own light (layout.ts: LAUNCH_PLATE): the chevrons up to the
 * ramp run between that plate and the box the rover waits in.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { BERTHS, BOARD_BOX, BOARD_Z, INFO, LAUNCH_PLATE, PAD, PLATE_RADIUS, SPAWN, type Berth } from './layout';
import type { Signals } from './signals';
import { LIT_Y } from './yard';

export type PlateState = 'off' | 'locked' | 'next' | 'wait' | 'active' | 'done';
/** What the pad as a whole is doing: being built, ready to fly, or empty (the lander is up with the ship). */
export type YardMode = 'build' | 'ready' | 'away';

const TAU = Math.PI * 2;
const SEGMENTS = 24;

const ORANGE = new THREE.Color(PALETTE.accent);
const TEAL = new THREE.Color(PALETTE.accent2);
const AMBER = new THREE.Color(PALETTE.accent3);
const RED = new THREE.Color(PALETTE.danger);
const DIM = new THREE.Color(PALETTE.trimLight);
const WHITE = new THREE.Color('#ffffff');
const BLACK = new THREE.Color('#000000');
const _mix = new THREE.Color();

type XZ = readonly [number, number];

interface Plate {
  ring: number[];
  digit: number;
  arrow: number;
  lock: number;
  state: PlateState;
  /** Segments of the ring that are lit as "done". */
  lit: number;
  painted: PlateState | null;
  paintedLit: number;
}

interface Chain {
  lights: number[];
}

export interface Signs {
  setPlate(index: number, state: PlateState, progress: number): void;
  /** `next`: the section to stack next (3: none). */
  setYard(mode: YardMode, next: number): void;
  setInfo(focused: boolean): void;
  /** A flash of the pad's studs and the board's border: a section has been seated. */
  flash(): void;
  /** Draw attention to the plate that is next: its ring and the chevrons run bright for a few seconds. */
  nudge(): void;
  update(dt: number, elapsed: number): void;
  /** Handles the yard sculpts into (see `YardLights`). */
  readonly studs: number;
  readonly board: number;
  readonly cells: number[];
}

/** Seven-segment numerals: which of a, b, c, d, e, f, g are lit. */
const DIGITS: readonly (readonly number[])[] = [
  [1, 2],
  [0, 1, 6, 4, 3],
  [0, 1, 6, 2, 3],
];

function chevron(signals: Signals, light: number, x: number, z: number, heading: number, size: number): void {
  // forward(heading) = (-sin, -cos); right = (cos, -sin).
  const fx = -Math.sin(heading);
  const fz = -Math.cos(heading);
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);
  const at = (u: number, v: number): XZ => [x + (u * rx + v * fx) * size, z + (u * rz + v * fz) * size];
  for (const side of [-1, 1]) {
    signals.flat(light, [at(0, 0.55), at(side * 0.78, -0.3), at(side * 0.78, -0.74), at(0, 0.11)], LIT_Y);
  }
}

/** Points every `pitch` metres along a polyline, with the heading of travel at each. */
function along(points: readonly XZ[], pitch: number, first: number): { x: number; z: number; heading: number }[] {
  const out: { x: number; z: number; heading: number }[] = [];
  let carried = first;
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const length = Math.hypot(bx - ax, bz - az);
    const heading = Math.atan2(-(bx - ax), -(bz - az));
    let d = carried;
    for (; d <= length; d += pitch) out.push({ x: ax + ((bx - ax) * d) / length, z: az + ((bz - az) * d) / length, heading });
    carried = d - length;
  }
  return out;
}

/** A quadratic curve as a polyline. */
function curve(a: XZ, b: XZ, c: XZ, steps: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const k0 = (1 - t) * (1 - t);
    const k1 = 2 * t * (1 - t);
    const k2 = t * t;
    out.push([k0 * a[0] + k1 * b[0] + k2 * c[0], k0 * a[1] + k1 * b[1] + k2 * c[1]]);
  }
  return out;
}

function buildPlate(signals: Signals, b: Berth): Plate {
  const { x, z } = b.plate;
  const heading = Math.atan2(-(b.x - x), -(b.z - z));
  const fx = -Math.sin(heading);
  const fz = -Math.cos(heading);
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);
  const at = (u: number, v: number): XZ => [x + u * rx + v * fx, z + u * rz + v * fz];
  const rect = (light: number, u: number, v: number, w: number, h: number): void => {
    signals.flat(light, [at(u - w / 2, v - h / 2), at(u + w / 2, v - h / 2), at(u + w / 2, v + h / 2), at(u - w / 2, v + h / 2)], LIT_Y);
  };

  // The ring fills clockwise, as the visitor sees it, from the side they arrive on.
  const ring: number[] = [];
  // Angle (ring convention: 0 is +X, a quarter turn is -Z) of the point behind an arriving rover.
  const behind = Math.atan2(fz, -fx);
  for (let i = 0; i < SEGMENTS; i++) {
    const light = signals.light();
    const a0 = behind - (i + 0.92) * (TAU / SEGMENTS);
    const a1 = behind - (i + 0.08) * (TAU / SEGMENTS);
    signals.arc(light, x, LIT_Y, z, PLATE_RADIUS - 0.44, PLATE_RADIUS - 0.14, a0, a1, 2);
    ring.push(light);
  }

  // The numeral, upright for someone driving at the section.
  const digit = signals.light();
  const w = 0.82;
  const h = 1.36;
  const t = 0.2;
  const cv = -0.42;
  const segments: readonly (readonly [number, number, number, number])[] = [
    [0, h / 2, w + t, t],
    [w / 2, h / 4, t, h / 2 + t],
    [w / 2, -h / 4, t, h / 2 + t],
    [0, -h / 2, w + t, t],
    [-w / 2, -h / 4, t, h / 2 + t],
    [-w / 2, h / 4, t, h / 2 + t],
    [0, 0, w + t, t],
  ];
  for (const n of DIGITS[b.index]) {
    const [u, v, sw, sh] = segments[n];
    rect(digit, u, cv + v, sw, sh);
  }

  // An arrowhead at the section the plate belongs to.
  const arrow = signals.light();
  chevron(signals, arrow, x + fx * 1.1, z + fz * 1.1, heading, 0.72);

  // A padlock beside the numeral while the plate's turn has not come.
  const lock = signals.light();
  rect(lock, 1.0, cv - 0.32, 0.5, 0.4);
  rect(lock, 0.84, cv + 0.02, 0.1, 0.32);
  rect(lock, 1.16, cv + 0.02, 0.1, 0.32);
  rect(lock, 1.0, cv + 0.2, 0.42, 0.1);

  return { ring, digit, arrow, lock, state: 'off', lit: 0, painted: null, paintedLit: -1 };
}

/** `gentle`: reduced motion, so nothing pulses or runs. */
export function makeSigns(signals: Signals, gentle: boolean): Signs {
  const studs = signals.light();
  const board = signals.light();
  const cells = BERTHS.map(() => signals.light());
  const plates = BERTHS.map((b) => buildPlate(signals, b));

  // The chevrons: spawn to plate 1, plate to plate, and up the lane to the ramp.
  const chain = (points: readonly XZ[], pitch: number, first: number, size: number): Chain => {
    const lights: number[] = [];
    for (const spot of along(points, pitch, first)) {
      const light = signals.light();
      chevron(signals, light, spot.x, spot.z, spot.heading, size);
      lights.push(light);
    }
    return { lights };
  };
  const p = BERTHS.map((b) => b.plate);
  const chains: Chain[] = [
    chain(curve([SPAWN.x + 2.7, SPAWN.z - 4.3], [SPAWN.x + 4.6, SPAWN.z - 11.8], [p[0].x - 2.9, p[0].z + 1.5], 14), 2.3, 0.6, 0.9),
    chain([[p[0].x + 2.2, p[0].z - 1.7], [p[1].x - 0.8, p[1].z + 2.9]], 1.9, 0.4, 0.8),
    chain([[p[1].x - 2.1, p[1].z - 1.2], [PAD.x + 19.5, PAD.z + 4.5], [PAD.x + 17.9, PAD.z + 0.4], [p[2].x + 0.5, p[2].z + 2.8]], 2.2, 0.5, 0.8),
  ];
  // Up to the ramp: two chevrons in the 2.65 m between the launch plate's rim and the waiting
  // box, clear of both (the first ends a quarter metre north of the plate, the second 8 cm
  // short of the box's line). Reckoned, not driven.
  const ramp = chain(
    [
      [PAD.x, LAUNCH_PLATE.z - LAUNCH_PLATE.radius - 0.25],
      [PAD.x, BOARD_Z + BOARD_BOX.halfLength + 0.55],
    ],
    1.2,
    0.6,
    0.8,
  );

  // The information point: a ring and an "i" under the arriving rover.
  const info = signals.light();
  signals.arc(info, INFO.x, LIT_Y, INFO.z, 1.42, 1.62, 0, TAU, 28);
  signals.flat(info, [[INFO.x - 0.13, INFO.z + 0.62], [INFO.x + 0.13, INFO.z + 0.62], [INFO.x + 0.13, INFO.z - 0.24], [INFO.x - 0.13, INFO.z - 0.24]], LIT_Y);
  signals.arc(info, INFO.x, LIT_Y, INFO.z - 0.62, 0, 0.17, 0, TAU, 8);

  let mode: YardMode = 'build';
  let next = 0;
  let stale = true;
  let focused = false;
  let flash = 0;
  let nudge = 0;

  const paintPlate = (plate: Plate, elapsed: number, boost: number): void => {
    const { state } = plate;
    const moving = state === 'next' || state === 'active' || state === 'wait';
    if (!moving && plate.painted === state) return;
    const fresh = plate.painted !== state;
    plate.painted = state;
    if (state === 'active') {
      if (fresh || plate.paintedLit !== plate.lit) {
        plate.paintedLit = plate.lit;
        for (let i = 0; i < SEGMENTS; i++) {
          if (i < plate.lit) signals.paint(plate.ring[i], TEAL, 2.3);
          else signals.paint(plate.ring[i], ORANGE, 0.7);
        }
      }
      signals.paint(plate.digit, TEAL, 2.1);
      signals.paint(plate.arrow, TEAL, 1.5 + 0.8 * Math.sin(elapsed * 6));
      if (fresh) signals.paint(plate.lock, BLACK, 1);
      return;
    }
    plate.paintedLit = -1;
    let tint = DIM;
    let ringGain = 0.4;
    let digitGain = 0.55;
    let arrowGain = 0.3;
    let lockGain = 0;
    if (state === 'locked') {
      ringGain = 0.62;
      digitGain = 0.85;
      lockGain = 1.4;
    } else if (state === 'next') {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.2);
      tint = ORANGE;
      ringGain = 0.95 + (1.2 + boost) * pulse;
      digitGain = 1.3 + 0.9 * pulse;
      arrowGain = 0.9 + 1.4 * (0.5 + 0.5 * Math.sin(elapsed * 3.2 - 1.1));
    } else if (state === 'wait') {
      tint = AMBER;
      ringGain = 1.1 + 0.3 * Math.sin(elapsed * 2);
      digitGain = 1.4;
      arrowGain = 0.8;
    } else if (state === 'done') {
      tint = TEAL;
      ringGain = 0.8;
      digitGain = 0.8;
      arrowGain = 0.25;
    }
    for (let i = 0; i < SEGMENTS; i++) signals.paint(plate.ring[i], tint, ringGain);
    signals.paint(plate.digit, tint, digitGain);
    signals.paint(plate.arrow, tint, arrowGain);
    signals.paint(plate.lock, lockGain > 0 ? RED : BLACK, lockGain > 0 ? lockGain : 1);
  };

  const march = (lights: readonly number[], tint: THREE.Color, elapsed: number, boost: number): void => {
    for (let i = 0; i < lights.length; i++) {
      const wave = gentle ? 0.6 : Math.max(0, Math.sin(elapsed * 4.2 - i * 0.95));
      signals.paint(lights[i], tint, 0.7 + (1.5 + boost) * wave * wave);
    }
  };
  const still = (lights: readonly number[], tint: THREE.Color, gain: number): void => {
    for (let i = 0; i < lights.length; i++) signals.paint(lights[i], tint, gain);
  };

  return {
    studs,
    board,
    cells,
    setPlate(index, state, progress) {
      const plate = plates[index];
      plate.state = state;
      plate.lit = state === 'active' ? Math.min(SEGMENTS, Math.floor(progress * SEGMENTS + 0.001)) : 0;
    },
    setYard(nextMode, nextIndex) {
      if (nextMode !== mode || nextIndex !== next) stale = true;
      mode = nextMode;
      next = nextIndex;
    },
    setInfo(on) {
      if (on !== focused) stale = true;
      focused = on;
    },
    flash() {
      flash = 1;
    },
    nudge() {
      nudge = 4;
    },
    update(dt, elapsed) {
      // Lights that hold still are painted once, when the state they show has changed.
      const repaint = stale;
      stale = false;
      const boost = nudge > 0 ? 1.2 : 0;
      nudge = Math.max(0, nudge - dt);
      for (let i = 0; i < plates.length; i++) paintPlate(plates[i], gentle ? 0.5 : elapsed, boost);

      // The way to the plate that is next, and on from there; then the way up the ramp.
      const building = mode === 'build' && next < BERTHS.length;
      for (let i = 0; i < chains.length; i++) {
        if (building && i <= next) march(chains[i].lights, ORANGE, elapsed, boost);
        else if (repaint) still(chains[i].lights, mode === 'ready' ? TEAL : DIM, mode === 'ready' ? 0.5 : 0.42);
      }
      if (mode === 'ready') march(ramp.lights, TEAL, elapsed, 0.3);
      else if (repaint) still(ramp.lights, DIM, 0.42);

      // The painted lander: what stands is lit, what is next beats.
      const beat = gentle ? 0.6 : 0.5 + 0.5 * Math.sin(elapsed * 3.2);
      for (let i = 0; i < cells.length; i++) {
        if (mode === 'away') {
          if (repaint) signals.paint(cells[i], DIM, 0.5);
        } else if (mode === 'ready') {
          signals.paint(cells[i], TEAL, 1.5 + 0.6 * (gentle ? 0.5 : 0.5 + 0.5 * Math.sin(elapsed * 1.6 - i * 0.8)));
        } else if (i < next) {
          if (repaint) signals.paint(cells[i], TEAL, 1.9);
        } else if (i === next) {
          signals.paint(cells[i], ORANGE, 0.9 + 1.3 * beat);
        } else if (repaint) {
          signals.paint(cells[i], DIM, 0.6);
        }
      }

      // Studs and the board's border: the state of the pad, with a white flash laid over it.
      if (flash > 0 || repaint || mode === 'ready') {
        const tint = mode === 'build' ? AMBER : mode === 'ready' ? TEAL : DIM;
        const gain = mode === 'build' ? 1.15 : mode === 'ready' ? 1.5 + (gentle ? 0.2 : 0.4 * Math.sin(elapsed * 1.6)) : 0.5;
        const k = flash * flash * (gentle ? 0.4 : 1);
        _mix.copy(tint).multiplyScalar(gain).lerp(WHITE, k);
        signals.paint(studs, _mix, 1 + 2.4 * k);
        _mix.copy(mode === 'build' ? ORANGE : tint).multiplyScalar(mode === 'away' ? 0.8 : 1.8).lerp(WHITE, k);
        signals.paint(board, _mix, 1 + 1.6 * k);
        if (flash > 0) {
          flash = Math.max(0, flash - dt / 0.9);
          // One more pass once it has died away, to leave the plain colour behind.
          if (flash === 0) stale = true;
        }
      }

      if (repaint) signals.paint(info, TEAL, focused ? 2.3 : 0.95);
    },
  };
}

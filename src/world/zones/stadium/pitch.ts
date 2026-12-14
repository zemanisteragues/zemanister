/**
 * The pitch: mown turf, white markings and the low boards round it.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { holo } from '../../materials';
import { Sculpt } from '../../props';
import { ROAD_PATHS } from '../../roads';
import type { Builder } from './build';
import { BOARD, GAPS, GATE_TOP, PITCH, localX, localZ } from './frame';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/** Two greens for the mowing stripes and a deeper one for the run-off outside the lines. */
const GRASS = ['#3fae69', '#36a05e'] as const;
const RUNOFF = '#2c8a52';
const LINE = '#f4f7f1';

/** Opacity of the light gates at rest. */
const GATE_GLOW = 0.16;

const TURF_Y = 0.014;
const LINE_Y = 0.03;

/** Flat rectangle facing up. */
function rect(s: Sculpt, x0: number, x1: number, z0: number, z1: number, y: number, color: string): void {
  s.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], color);
}

function turf(b: Builder): void {
  const { halfLength: L, halfWidth: W, boardX, boardZ } = PITCH;
  const stripes = 10;
  const pitch = (2 * L) / stripes;
  for (let i = 0; i < stripes; i++) rect(b.turf, -L + i * pitch, -L + (i + 1) * pitch, -W, W, TURF_Y, GRASS[i % 2]);
  // Run-off between the lines and the boards.
  rect(b.turf, -boardX, boardX, W, boardZ, TURF_Y, RUNOFF);
  rect(b.turf, -boardX, boardX, -boardZ, -W, TURF_Y, RUNOFF);
  rect(b.turf, -boardX, -L, -W, W, TURF_Y, RUNOFF);
  rect(b.turf, L, boardX, -W, W, TURF_Y, RUNOFF);
}

function markings(b: Builder): void {
  const s = b.lines;
  const { halfLength: L, halfWidth: W, line, circle, boxDepth, boxHalf, areaDepth, areaHalf, spot, arc } = PITCH;
  const h = line / 2;
  const along = (x0: number, x1: number, z: number): void => rect(s, x0, x1, z - h, z + h, LINE_Y, LINE);
  const across = (x: number, z0: number, z1: number): void => rect(s, x - h, x + h, z0, z1, LINE_Y, LINE);
  /** Arc of a circle round (x, z). Angles as in Sculpt.sector: 0 is +X, 90° is -Z. */
  const ring = (x: number, z: number, radius: number, from: number, to: number, width: number = line): void => {
    s.push({ p: [x, 0, z] });
    s.sector(Math.max(0, radius - width / 2), radius + width / 2, from, to, LINE, LINE_Y);
    s.pop();
  };

  along(-L - h, L + h, -W);
  along(-L - h, L + h, W);
  across(-L, -W, W);
  across(L, -W, W);
  across(0, -W, W);
  ring(0, 0, circle, 0, TAU);
  ring(0, 0, 0.22, 0, TAU, 0.44);

  for (const side of [-1, 1]) {
    const goalLine = side * L;
    const boxEdge = side * (L - boxDepth);
    const areaEdge = side * (L - areaDepth);
    across(boxEdge, -boxHalf, boxHalf);
    across(areaEdge, -areaHalf, areaHalf);
    for (const z of [-1, 1]) {
      along(Math.min(goalLine, boxEdge), Math.max(goalLine, boxEdge), z * boxHalf);
      along(Math.min(goalLine, areaEdge), Math.max(goalLine, areaEdge), z * areaHalf);
    }
    const spotX = side * (L - spot);
    ring(spotX, 0, 0.22, 0, TAU, 0.44);
    // The part of the circle round the spot that lies outside the box.
    const reach = Math.acos((boxDepth - spot) / arc);
    const mid = side === -1 ? 0 : Math.PI;
    ring(spotX, 0, arc, mid - reach, mid + reach);
    // Corner arcs.
    ring(goalLine, W, 1, side === -1 ? 0 : 90 * DEG, side === -1 ? 90 * DEG : 180 * DEG);
    ring(goalLine, -W, 1, side === -1 ? 270 * DEG : 180 * DEG, side === -1 ? 360 * DEG : 270 * DEG);
  }
}

const PANELS = [PALETTE.hull, PALETTE.turf, PALETTE.hull, PALETTE.trimLight, PALETTE.hull, PALETTE.accent, PALETTE.hull, PALETTE.accent2] as const;
let panelIndex = 0;

/**
 * A straight run of boards from (x0, z0) to (x1, z1), along X or along Z. `inward` is +1 or -1:
 * the side of the run (on the other axis) that faces the pitch and carries the light strip.
 */
function boardRun(b: Builder, x0: number, z0: number, x1: number, z1: number, inward: number): void {
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const length = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const { height: H, thick: T } = BOARD;
  const size = (l: number, t: number): [number, number] => (alongX ? [l, t] : [t, l]);
  const box = (s: Sculpt, l: number, hgt: number, t: number, color: string, y: number, at: number, off = 0): void => {
    const [w, d] = size(l, t);
    s.box(w, hgt, d, color, { p: alongX ? [cx + at, y, cz + off] : [cx + off, y, cz + at] });
  };
  box(b.trim, length, 0.14, T + 0.12, PALETTE.trim, 0.07, 0);
  box(b.body, length, 0.1, T + 0.08, PALETTE.trim, H - 0.05, 0);
  const count = Math.max(1, Math.round(length / 2.5));
  const each = length / count;
  for (let i = 0; i < count; i++) {
    box(b.body, each - 0.06, H - 0.24, T, PANELS[panelIndex++ % PANELS.length], 0.14 + (H - 0.24) / 2, -length / 2 + (i + 0.5) * each);
  }
  box(b.lamps, length - 0.3, 0.05, 0.05, '#ffffff', H - 0.14, 0, inward * (T / 2 + 0.01));
  b.solid(cx, H / 2, cz, alongX ? length / 2 : T / 2, H / 2, alongX ? T / 2 : length / 2, { restitution: 0.3 });
}

/**
 * How far inside its opening a gate post stands from the board that ends there. A rover that
 * snaps a post carries on, so the post must not have anything solid behind it: this is a little
 * more than half the rover's width, so one that takes the post square on clears the board end
 * (and the dugout or the goal behind that).
 */
const POST_INSET = 1;

/**
 * Builds the boards and returns where the gate posts stand, in the stadium frame: one just
 * inside each edge of each opening. The posts themselves are props of their own
 * (stadium/gatepost.ts), stood there by the zone, because a rover can knock them over.
 */
function boards(b: Builder, goalHalf: number): [number, number][] {
  const { boardX: X, boardZ: Z } = PITCH;
  const [e0, e1] = GAPS.entrance;
  const [g0, g1] = GAPS.end;
  const posts: [number, number][] = [];
  panelIndex = 0;
  // Far touchline, in one piece; near touchline, open in the middle.
  boardRun(b, -X, -Z, X, -Z, 1);
  boardRun(b, -X, Z, e0, Z, -1);
  boardRun(b, e1, Z, X, Z, -1);
  posts.push([e0 + POST_INSET, Z], [e1 - POST_INSET, Z]);
  for (const side of [-1, 1]) {
    const x = side * X;
    // Goal lines: from the far corner to the goal, a stub beside it, the opening, the corner.
    boardRun(b, x, -Z, x, -goalHalf, -side);
    boardRun(b, x, goalHalf, x, g0, -side);
    boardRun(b, x, g1, x, Z, -side);
    posts.push([x, g0 + POST_INSET], [x, g1 - POST_INSET]);
  }
  return posts;
}

/**
 * Chevrons painted on the regolith from where a ring road meets the disc (its first or its last
 * point, as config.ts has it) to the opening in the boards beside the goal: they carry the
 * road's centre-line on into the opening.
 */
function approach(b: Builder, road: string, end: 'first' | 'last', toX: number, toZ: number): void {
  const points = ROAD_PATHS.find((path) => path.id === road)?.points;
  if (!points || points.length === 0) return;
  const [wx, wz] = points[end === 'first' ? 0 : points.length - 1];
  const fromX = localX(wx, wz);
  const fromZ = localZ(wx, wz);
  const length = Math.hypot(toX - fromX, toZ - fromZ);
  const fx = (toX - fromX) / length;
  const fz = (toZ - fromZ) / length;
  const size = 1.1;
  const thick = 0.5;
  for (let d = 2; d < length - 1; d += 3.2) {
    const at = (side: number, along: number): [number, number, number] => [fromX + fx * (d + along) - fz * side, LINE_Y, fromZ + fz * (d + along) + fx * side];
    // Two arms meeting at the tip; `face` winds them to look up whichever way the arrow points.
    face(b.lines, at(size, 0), at(0, size), at(0, size - thick), at(size, -thick));
    face(b.lines, at(-size, 0), at(-size, -thick), at(0, size - thick), at(0, size));
  }
}

/** Flat quad in the zone colour, turned to face up. */
function face(s: Sculpt, a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]): void {
  const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  if (up >= 0) s.quad(a, b, c, d, PALETTE.turf);
  else s.quad(d, c, b, a, PALETTE.turf);
}

export interface LightGates {
  /** Light them up for a moment: the ball has just been turned back. */
  flash(): void;
  update(dt: number): void;
}

/**
 * A sheet of light across each opening in the boards. The rover drives straight through; the
 * ball is turned back by it (the place does that by hand, see stadium.ts), so the openings do
 * not leak the ball.
 */
export function buildLightGates(b: Builder): LightGates {
  const { boardX: X, boardZ: Z } = PITCH;
  const sheet = new Sculpt();
  const span = (x0: number, z0: number, x1: number, z1: number): void => {
    sheet.quad([x0, 0.05, z0], [x1, 0.05, z1], [x1, GATE_TOP, z1], [x0, GATE_TOP, z0], '#ffffff');
    // A lit threshold on the ground, flat enough to drive over.
    const alongX = z0 === z1;
    b.lamps.box(alongX ? Math.abs(x1 - x0) - 0.6 : 0.14, 0.03, alongX ? 0.14 : Math.abs(z1 - z0) - 0.6, '#ffffff', { p: [(x0 + x1) / 2, 0.045, (z0 + z1) / 2] });
  };
  span(GAPS.entrance[0], Z, GAPS.entrance[1], Z);
  for (const side of [-1, 1]) span(side * X, GAPS.end[0], side * X, GAPS.end[1]);
  // Brightest along the top edge, fading towards the ground.
  sheet.fade((_x, y) => 0.25 + 0.75 * (y / GATE_TOP) ** 2);
  const material = b.own(holo(PALETTE.turf, GATE_GLOW).clone());
  material.vertexColors = true;
  const mesh = new THREE.Mesh(b.own(sheet.build()), material);
  mesh.name = 'stadium-light-gates';
  b.root.add(mesh);
  let level = 0;
  return {
    flash() {
      level = 1;
    },
    update(dt) {
      if (level === 0 && material.opacity === GATE_GLOW) return;
      level = Math.max(0, level - dt / 0.7);
      material.opacity = GATE_GLOW + 0.45 * level;
    },
  };
}

/**
 * @param goalHalf Where the boards on a goal line stop either side of the goal, metres from its middle.
 * @returns Where the gate posts belong, [x, z] in the stadium frame (see `boards`).
 */
export function buildPitch(b: Builder, goalHalf: number): [number, number][] {
  turf(b);
  markings(b);
  const posts = boards(b, goalHalf);
  const gap = (GAPS.end[0] + GAPS.end[1]) / 2;
  // From where each ring road ends: ring-north on the west side, ring-east on the east.
  approach(b, 'ring-north', 'last', -(PITCH.boardX + 1), gap);
  approach(b, 'ring-east', 'first', PITCH.boardX + 1, gap);
  return posts;
}

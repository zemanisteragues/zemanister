/**
 * The Slipway: the landmark in the middle of Hangar Row. A ship stands half-built on its launch
 * mount (the nose cone is still an open frame with a few panels on, the next one hanging from
 * the crane) beside a lattice service tower striped and lit in the zone's teal. About 18.5 m to
 * the beacon, so it shows from the landing pad.
 *
 * Around it floats the index: a slow ticker ring of light naming every project in the row.
 *
 * Local frame: the ship stands on the origin, the front (-Z) faces the zone entrance and the
 * tower stands behind it (+Z), so from the entrance the ship is in front of its scaffolding.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import type { Project } from '../../../content';
import { holo } from '../../materials';
import { makeTextMaterial } from '../../text';
import { C } from './tones';
import { Sculpt, TAU, drum } from './sculpt';
import type { Stage, V3 } from './sculpt';
import { alpha, bayNumber, canvasTexture } from './panels';

export const SLIPWAY = {
  /** Radius of the ticker ring; nothing of the slipway reaches further out. */
  ring: 5.7,
  /** Radius of the dark apron painted on the ground around it. */
  apron: 7.6,
  /** Top of the tower's mast, where the beacon sits. */
  beacon: 18.4,
  /** Local position of the tower's axis along Z. */
  tower: 3.75,
  /**
   * The welder drone works on the open side of the nose cone: height of its beat, distance it
   * keeps from the ship's axis, how far its torch reaches in, and the middle and half-width of
   * the arc it covers (local angle about +Y from +Z; the open ribs face the entrance and east).
   */
  welder: { y: 11.5, radius: 2, reach: 0.82, arc: 1.22 * Math.PI, sweep: 0.3 * Math.PI },
} as const;

/**
 * Lower edge and height of each index band. Two bands sit lower and are slimmer than one, so
 * that from the entrance the upper one still stays below the screens of the far bays.
 */
function ringLevels(rings: number): { base: number; band: number }[] {
  if (rings <= 0) return [];
  return rings > 1
    ? [
        { base: 2.5, band: 1.02 },
        { base: 3.7, band: 1.02 },
      ]
    : [{ base: 3.35, band: 1.15 }];
}

const TOWER_Z = SLIPWAY.tower;
const TOWER_HALF = 0.9;
const TOWER_TOP = 16.2;

function buildShip(stage: Stage, detail: number): void {
  const { paint: s, glow: g, solids } = stage;
  const teal = C.teal;
  const sides = detail >= 0.9 ? 12 : 10;

  // Launch mount.
  s.cyl(3.3, 3.6, 0.5, 8, C.trim, { p: [0, 0.25, 0] });
  s.cyl(3.15, 3.15, 0.12, 8, C.shade, { p: [0, 0.56, 0] });
  s.cyl(1.25, 1.25, 0.14, 8, C.floor, { p: [0, 0.58, 0] });
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * TAU;
    s.box(1.0, 0.14, 0.34, i % 2 === 0 ? teal : C.hull, { p: [Math.sin(a) * 3.0, 0.6, Math.cos(a) * 3.0], r: [0, a, 0] });
  }
  drum(stage, [0, 0.31, 0], 0.31, 3.55);
  g.gain = 1.7;
  g.cyl(3.47, 3.62, 0.08, 8, teal, { p: [0, 0.2, 0] }, true);

  // Engines and thrust structure.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.3;
    s.cyl(0.26, 0.5, 0.75, 8, C.trim, { p: [Math.sin(a) * 0.62, 1.05, Math.cos(a) * 0.62] });
  }
  s.cyl(1.36, 1.15, 0.5, sides, C.trim, { p: [0, 1.65, 0] });

  // Hull: two stages, a band in the zone colour, lit rings and portholes.
  const R = 1.36;
  s.cyl(R, R, 4.6, sides, C.hull, { p: [0, 4.2, 0] });
  s.cyl(R + 0.05, R + 0.05, 0.24, sides, C.trim, { p: [0, 6.62, 0] });
  s.cyl(R, R, 3.2, sides, C.hull, { p: [0, 8.34, 0] });
  s.cyl(R + 0.03, R + 0.03, 0.8, sides, teal, { p: [0, 9.0, 0] });
  s.cyl(R + 0.03, R + 0.03, 0.5, sides, C.shade, { p: [0, 2.6, 0] });
  s.cyl(R + 0.05, R + 0.05, 0.22, sides, C.trim, { p: [0, 10.02, 0] });
  g.gain = 1.8;
  g.cyl(R + 0.06, R + 0.06, 0.07, sides, teal, { p: [0, 9.46, 0] }, true);
  g.cyl(R + 0.06, R + 0.06, 0.07, sides, teal, { p: [0, 8.54, 0] }, true);
  const apothem = R * Math.cos(Math.PI / sides);
  g.gain = 1.3;
  for (const turn of [-1, 0, 1]) {
    const a = Math.PI + (turn * TAU) / sides;
    const q: V3 = [0, a, 0];
    s.box(0.56, 0.56, 0.06, C.trim, { p: [Math.sin(a) * (apothem + 0.01), 7.7, Math.cos(a) * (apothem + 0.01)], r: q });
    g.box(0.36, 0.36, 0.06, C.glass, { p: [Math.sin(a) * (apothem + 0.03), 7.7, Math.cos(a) * (apothem + 0.03)], r: q });
  }
  // Hatch facing the entrance.
  s.box(0.7, 1.1, 0.07, C.trim, { p: [0, 4.6, -(apothem + 0.01)] });
  s.box(0.5, 0.9, 0.07, teal, { p: [0, 4.6, -(apothem + 0.03)] });

  // Nose cone: ribs and hoops, with only some of the skin on yet.
  const ribs = sides;
  const y0 = 10.13;
  const y1 = 12.0;
  const y2 = 13.75;
  const r0 = R - 0.04;
  const r1 = 0.96;
  const r2 = 0.12;
  // Skin panels are still missing on the sunlit side that faces the entrance (ribs count from the back).
  const lower = new Set(sides === 12 ? [0, 1, 2, 3, 4, 5, 10, 11] : [0, 1, 2, 3, 4, 9]);
  const upper = new Set(sides === 12 ? [0, 1, 2, 11] : [0, 1, 9]);
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * TAU;
    const b = ((i + 1) / ribs) * TAU;
    const at = (r: number, y: number, angle: number): V3 => [Math.sin(angle) * r, y, Math.cos(angle) * r];
    s.beam(at(r0, y0, a), at(r1, y1, a), 0.09, 0.09, C.trimLight);
    s.beam(at(r1, y1, a), at(r2, y2, a), 0.08, 0.08, C.trimLight);
    s.beam(at(r1, y1, a), at(r1, y1, b), 0.07, 0.07, C.trimLight);
    // Each panel gets an inside face too: the far ones show through the open ribs.
    if (lower.has(i)) {
      s.quad(at(r0, y0, a), at(r0, y0, b), at(r1, y1, b), at(r1, y1, a), C.hull);
      s.quad(at(r0, y0, b), at(r0, y0, a), at(r1, y1, a), at(r1, y1, b), C.shade);
    }
    if (upper.has(i)) {
      s.quad(at(r1, y1, a), at(r1, y1, b), at(r2, y2, b), at(r2, y2, a), C.hull);
      s.quad(at(r1, y1, b), at(r1, y1, a), at(r2, y2, a), at(r2, y2, b), C.shade);
    }
  }
  s.cyl(0.14, 0.14, 0.24, 6, C.trim, { p: [0, y2 + 0.06, 0] });
  // The payload shows through the open ribs.
  s.cyl(0.4, 0.62, 1.7, 6, C.foil, { p: [0, y0 + 0.85, 0] });
  s.cyl(0.14, 0.4, 0.9, 6, C.trim, { p: [0, y0 + 2.15, 0] });

  // Fins on the diagonals, their hold-down struts tucked underneath.
  const fin: [number, number][] = [[R - 0.1, 1.5], [3.0, 0.95], [3.0, 2.1], [R - 0.1, 5.2]];
  for (let i = 0; i < 4; i++) {
    const turn = Math.PI / 4 + (i * TAU) / 4;
    s.push({ r: [0, turn, 0] });
    s.prism(fin, 0.18, C.trim);
    s.beam([3.03, 0.95, 0], [3.03, 2.1, 0], 0.12, 0.24, teal);
    s.beam([3.0, 2.14, 0], [R - 0.06, 5.24, 0], 0.1, 0.24, teal);
    s.beam([2.1, 0.62, 0], [1.3, 1.5, 0], 0.26, 0.26, C.trimLight);
    const hull: number[] = [];
    for (const [x, y] of [[R - 0.1, 0.62], [3.0, 0.62], [3.0, 2.1], [R - 0.1, 5.2]]) for (const z of [-0.14, 0.14]) hull.push(x, y, z);
    solids.push({ kind: 'hull', points: s.points(hull) });
    s.pop();
  }
  drum(stage, [0, 7.1, 0], 6.5, R + 0.08);
}

function buildScaffold(stage: Stage): void {
  const { paint: s, solids } = stage;
  // To the right of the ship as seen from the entrance (local -X, the sunlit east side). One deck
  // only: anything taller here would stand in front of the far bays' screens for a new arrival.
  const xa = -1.85;
  const xb = -3.0;
  const deck = 3.45;
  const top = deck + 1;
  for (const z of [-0.95, 0.95]) {
    for (const x of [xa, xb]) s.box(0.1, top - 0.6, 0.1, C.trimLight, { p: [x, 0.6 + (top - 0.6) / 2, z] });
    s.beam([xb, 0.7, z], [xa, deck - 0.05, z], 0.06, 0.06, C.trimLight);
  }
  s.box(1.4, 0.09, 2.1, C.shade, { p: [(xa + xb) / 2, deck, 0] });
  s.box(0.07, 0.07, 2.1, C.orange, { p: [xb - 0.06, top - 0.05, 0] });
  for (const z of [-1, 1]) s.box(1.3, 0.07, 0.07, C.orange, { p: [(xa + xb) / 2, top - 0.05, z] });
  // Ladder up the outside, a tool chest on the deck and a hose to the hull.
  for (const z of [-0.2, 0.2]) s.box(0.05, deck - 0.6, 0.05, C.trim, { p: [xb - 0.12, 0.6 + (deck - 0.6) / 2, z] });
  for (let y = 0.95; y < deck; y += 0.42) s.box(0.05, 0.05, 0.4, C.trim, { p: [xb - 0.12, y, 0] });
  s.box(0.5, 0.42, 0.6, C.orange, { p: [xa - 0.45, deck + 0.26, 0.55] });
  s.beam([xa - 0.3, deck + 0.4, 0.3], [-1.42, deck + 0.75, -0.2], 0.07, 0.07, C.trim);
  solids.push({ kind: 'hull', points: s.corners(1.6, top - 0.6, 2.2, { p: [(xa + xb) / 2 - 0.05, 0.6 + (top - 0.6) / 2, 0] }) });
}

function buildTower(stage: Stage, detail: number): void {
  const { paint: s, glow: g, solids } = stage;
  const teal = C.teal;
  const z = TOWER_Z;
  const b = TOWER_HALF;
  s.box(2.7, 0.5, 2.7, C.trim, { p: [0, 0.25, z] });
  solids.push({ kind: 'hull', points: s.corners(2.7, 0.5, 2.7, { p: [0, 0.25, z] }) });
  const bays = 7;
  const bay = (TOWER_TOP - 0.5) / bays;
  const corners: readonly (readonly [number, number])[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let i = 0; i < bays; i++) {
    const ya = 0.5 + i * bay;
    const yb = ya + bay;
    const tint = i % 2 === 0 ? C.hull : teal;
    for (let c = 0; c < 4; c++) {
      const [cx, cz] = corners[c];
      const [nx, nz] = corners[(c + 1) % 4];
      s.box(0.17, bay, 0.17, tint, { p: [cx * b, (ya + yb) / 2, z + cz * b] });
      s.beam([cx * b, yb, z + cz * b], [nx * b, yb, z + nz * b], 0.08, 0.08, C.trimLight);
      if (i % 2 === 0 || detail >= 0.9) s.beam([cx * b, ya, z + cz * b], [nx * b, yb, z + nz * b], 0.055, 0.055, C.trimLight);
      if (i % 2 === 1 && detail >= 0.6) s.beam([nx * b, ya, z + nz * b], [cx * b, yb, z + cz * b], 0.055, 0.055, C.trimLight);
    }
  }
  solids.push({ kind: 'hull', points: s.corners(2 * b + 0.2, TOWER_TOP, 2 * b + 0.2, { p: [0, TOWER_TOP / 2, z] }) });
  // Lines of light up all four corners: this is what carries the zone colour across the map.
  g.gain = 1.9;
  for (const [cx, cz] of corners) g.box(0.09, TOWER_TOP - 1.2, 0.09, teal, { p: [cx * (b + 0.14), 0.9 + (TOWER_TOP - 1.2) / 2, z + cz * (b + 0.14)] });

  // Service arms across to the hull.
  for (const y of [4.5, 7.7, 10.3]) {
    s.box(1.1, 0.12, 1.6, C.shade, { p: [0, y, z - b - 0.75] });
    for (const side of [-1, 1]) {
      s.box(0.05, 0.05, 1.6, C.orange, { p: [side * 0.52, y + 0.9, z - b - 0.75] });
      s.box(0.05, 0.9, 0.05, C.trimLight, { p: [side * 0.52, y + 0.45, z - b - 1.5] });
    }
    s.beam([0.3, y - 0.1, z - b - 0.2], [0.5, y - 1.2, 1.35], 0.09, 0.09, C.orange);
    solids.push({ kind: 'hull', points: s.corners(1.1, 0.2, 1.6, { p: [0, y, z - b - 0.75] }) });
  }

  // Crane on top: slewing ring, mast, jib over the nose with a counterweight behind.
  const deck = TOWER_TOP;
  s.box(2.6, 0.2, 2.6, C.trim, { p: [0, deck + 0.1, z] });
  s.cyl(0.6, 0.72, 0.5, 8, C.hull, { p: [0, deck + 0.45, z] });
  s.box(0.4, 1.9, 0.4, teal, { p: [0, deck + 1.25, z] });
  const jib = deck + 0.95;
  s.box(0.34, 0.4, 8.6, C.hull, { p: [0, jib, z - 2.3] });
  s.box(0.38, 0.14, 8.6, C.trim, { p: [0, jib - 0.2, z - 2.3] });
  s.box(1.0, 0.8, 1.0, C.trim, { p: [0, jib - 0.2, z + 1.7] });
  s.beam([0, deck + 2.15, z], [0, jib + 0.2, z - 6.3], 0.05, 0.05, C.trimLight);
  s.beam([0, deck + 2.15, z], [0, jib + 0.2, z + 1.8], 0.05, 0.05, C.trimLight);
  s.cyl(0.02, 0.03, 0.9, 4, C.trim, { p: [0.14, deck + 2.6, z + 0.1] });
  // Trolley, cable and the next nose panel on its way down.
  const hz = -0.95;
  s.box(0.5, 0.26, 0.6, C.orange, { p: [0, jib - 0.36, hz] });
  s.beam([0, jib - 0.5, hz], [0, 15.1, hz], 0.03, 0.03, C.trim);
  s.box(0.24, 0.2, 0.24, C.trim, { p: [0, 15.02, hz] });
  s.beam([0, 14.95, hz], [-0.45, 14.4, hz - 0.25], 0.02, 0.02, C.trim);
  s.beam([0, 14.95, hz], [0.45, 14.4, hz - 0.25], 0.02, 0.02, C.trim);
  s.box(1.0, 1.5, 0.07, C.hull, { p: [0, 13.7, hz - 0.36], r: [0.24, 0.3, 0] });
  s.box(1.04, 0.12, 0.09, teal, { p: [0, 14.36, hz - 0.2], r: [0.24, 0.3, 0] });

  // Beacon.
  g.gain = 2.2;
  g.ball(0.2, 8, 5, teal, { p: [0, SLIPWAY.beacon, z] });
  s.cyl(0.13, 0.13, 0.1, 6, C.trim, { p: [0, SLIPWAY.beacon - 0.24, z] });
}

function buildRingFittings(stage: Stage, rings: number, detail: number): void {
  const { paint: s, glow: g, holo: h } = stage;
  const teal = C.teal;
  const R = SLIPWAY.ring;
  const levels = ringLevels(rings);
  // Four projectors on the diagonals throw the ring up (the ring itself is the ticker, below).
  // They are flush with the ground, so circling the ship never catches on one.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * TAU) / 4;
    const x = Math.sin(a) * R;
    const z = Math.cos(a) * R;
    s.cyl(0.5, 0.6, 0.08, 8, C.trim, { p: [x, 0.04, z] });
    s.cyl(0.4, 0.4, 0.03, 8, C.hull, { p: [x, 0.085, z] });
    g.gain = 1.9;
    g.cyl(0.28, 0.28, 0.03, 8, teal, { p: [x, 0.1, z] });
    if (detail >= 0.6 && levels.length > 0) {
      const from = h.mark();
      const foot = 0.12;
      const top = levels[0].base;
      const spread = 1.5;
      const tx = Math.cos(a);
      const tz = -Math.sin(a);
      h.quad(
        [x - tx * 0.22, foot, z - tz * 0.22],
        [x + tx * 0.22, foot, z + tz * 0.22],
        [x + tx * spread, top, z + tz * spread],
        [x - tx * spread, top, z - tz * spread],
        teal,
      );
      h.fade((_x, y) => 0.46 - 0.36 * ((y - foot) / (top - foot)), from);
    }
  }
  g.gain = 1;
}

/** Sculpt the whole landmark at the stage's current origin (see the file header for its frame). */
export function buildSlipway(stage: Stage, rings: number, detail: number): void {
  buildShip(stage, detail);
  buildScaffold(stage);
  buildTower(stage, detail);
  buildRingFittings(stage, rings, detail);
  stage.glow.gain = 1;
}

/**
 * The welder drone as one small mesh: origin at its centre, torch pointing along -Z.
 * It has no collider: it works well out of the rover's reach.
 */
export function buildWelder(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.box(0.56, 0.22, 0.56, C.hull);
  s.box(0.6, 0.08, 0.6, C.orange, { p: [0, 0.02, 0] });
  s.box(0.3, 0.12, 0.3, C.trim, { p: [0, 0.16, 0] });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * TAU) / 4;
    const x = Math.sin(a) * 0.52;
    const z = Math.cos(a) * 0.52;
    s.beam([Math.sin(a) * 0.2, 0.04, Math.cos(a) * 0.2], [x, 0.1, z], 0.07, 0.07, C.trimLight);
    s.cyl(0.26, 0.26, 0.03, 8, C.trim, { p: [x, 0.17, z] });
  }
  s.beam([0, -0.08, -0.2], [0, -0.22, -SLIPWAY.welder.reach + 0.1], 0.07, 0.07, C.trimLight);
  s.box(0.12, 0.12, 0.2, C.teal, { p: [0, -0.24, -SLIPWAY.welder.reach + 0.04] });
  return s.build();
}

/* ------------------------------------------------------------------ ticker */

const CELL_W = 512;
const CELL_H = 112;

function drawTickerCell(g: CanvasRenderingContext2D, project: Project | null, index: number): void {
  g.fillStyle = alpha(PALETTE.uiBg, 0.82);
  g.fillRect(0, 0, CELL_W, CELL_H);
  // Lit edges of the band.
  g.fillStyle = PALETTE.accent2;
  g.fillRect(0, 0, CELL_W, 4);
  g.fillRect(0, CELL_H - 4, CELL_W, 4);
  if (!project) return;
  const accent = project.accent || PALETTE.accent2;
  const number = bayNumber(index);
  const tracking = 'letterSpacing' in g;
  g.textBaseline = 'alphabetic';
  g.font = `700 50px ${FONTS.mono}`;
  if (tracking) g.letterSpacing = '0px';
  const numberWidth = g.measureText(number).width;
  g.fillStyle = accent;
  g.fillText(number, 26, 74);
  const x = 26 + numberWidth + 22;
  const room = CELL_W - x - 22;
  const title = project.title.toUpperCase();
  let px = 56;
  for (; px > 30; px -= 2) {
    g.font = `700 ${px}px ${FONTS.display}`;
    if (tracking) g.letterSpacing = `${(px * 0.04).toFixed(2)}px`;
    if (g.measureText(title).width <= room) break;
  }
  let text = title;
  while (text.length > 1 && g.measureText(text).width > room) text = `${text.slice(0, -2).trimEnd()}…`;
  g.fillStyle = PALETTE.uiInk;
  g.fillText(text, x, Math.round(56 + px * 0.35));
}

export interface Ticker {
  object: THREE.Group;
  /** How many bands the index needed (one up to six projects, two beyond). */
  readonly rings: number;
  /** `eye` is the camera position: from inside the ring its far side is hidden, not in the way. */
  update(dt: number, eye: THREE.Vector3): void;
  dispose(): void;
}

/** How many ticker bands a row of `count` projects needs. */
export function tickerRings(count: number): number {
  return count > 6 ? 2 : 1;
}

/**
 * The index ring(s): every project's bay number and title on a band of light that turns slowly
 * round the slipway. Reads from outside; only the near half carries text, so nothing appears
 * mirrored, and the far half is a plain veil of light.
 */
export function buildTicker(projects: readonly Project[], still: boolean, detail: number): Ticker {
  const rings = tickerRings(projects.length);
  const columns = 2;
  const cells = projects.length + 1;
  const rows = Math.ceil(cells / columns);
  const canvas = document.createElement('canvas');
  canvas.width = columns * CELL_W;
  canvas.height = rows * CELL_H;
  const g = canvas.getContext('2d');
  /** UV rectangle of cell `i`; the last cell is the blank band between entries. */
  const rect = (i: number): [number, number, number, number] => {
    const cx = i % columns;
    const cy = Math.floor(i / columns);
    // Inset by half a texel so neighbouring cells never show at a seam.
    return [(cx * CELL_W + 0.5) / canvas.width, ((cx + 1) * CELL_W - 0.5) / canvas.width, 1 - (cy * CELL_H + 0.5) / canvas.height, 1 - ((cy + 1) * CELL_H - 0.5) / canvas.height];
  };
  if (g) {
    for (let i = 0; i < cells; i++) {
      g.save();
      g.translate((i % columns) * CELL_W, Math.floor(i / columns) * CELL_H);
      drawTickerCell(g, i < projects.length ? projects[i] : null, i);
      g.restore();
    }
  }
  const texture = canvasTexture(canvas, true);
  const material = makeTextMaterial(texture, { transparent: true, intensity: 1.25, decal: false });

  const group = new THREE.Group();
  group.name = 'slipway-index';
  const geometries: THREE.BufferGeometry[] = [];
  const spinners: THREE.Mesh[] = [];
  const R = SLIPWAY.ring;
  const perRing = Math.ceil(projects.length / rings);
  const levels = ringLevels(rings);
  for (let ring = 0; ring < rings; ring++) {
    const { base, band } = levels[ring];
    const entries: number[] = [];
    for (let i = ring * perRing; i < Math.min(projects.length, (ring + 1) * perRing); i++) entries.push(i);
    if (entries.length === 0) continue;
    // Few entries are repeated round the ring so it never shows a long empty stretch.
    const repeats = Math.max(1, Math.floor(6 / entries.length));
    const slots = entries.length * repeats;
    const arc = TAU / slots;
    const textArc = Math.min(arc * 0.96, (band * (CELL_W / CELL_H)) / R);
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const y0 = 0;
    const y1 = band;
    const strip = (from: number, to: number, uv: [number, number, number, number], steps: number): void => {
      for (let k = 0; k < steps; k++) {
        const a = from + ((to - from) * k) / steps;
        const b = from + ((to - from) * (k + 1)) / steps;
        const ua = uv[0] + ((uv[1] - uv[0]) * k) / steps;
        const ub = uv[0] + ((uv[1] - uv[0]) * (k + 1)) / steps;
        const base = positions.length / 3;
        positions.push(Math.sin(a) * R, y0, Math.cos(a) * R, Math.sin(b) * R, y0, Math.cos(b) * R, Math.sin(b) * R, y1, Math.cos(b) * R, Math.sin(a) * R, y1, Math.cos(a) * R);
        uvs.push(ua, uv[3], ub, uv[3], ub, uv[2], ua, uv[2]);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    };
    const blank = rect(projects.length);
    for (let slot = 0; slot < slots; slot++) {
      const start = slot * arc;
      strip(start, start + textArc, rect(entries[slot % entries.length]), 8);
      if (arc - textArc > 1e-3) strip(start + textArc, start + arc, blank, Math.max(1, Math.ceil(((arc - textArc) / arc) * 8)));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = base;
    // Start with the first entry facing the entrance (local -Z).
    mesh.rotation.y = Math.PI - textArc / 2 + ring * 0.6;
    group.add(mesh);
    geometries.push(geometry);
    spinners.push(mesh);
  }

  // The far half of each band, seen from its inside: a faint veil between two lit edges.
  const veil = new Sculpt();
  const around = detail >= 0.9 ? 56 : detail >= 0.6 ? 40 : 28;
  for (const { base, band } of levels) {
    veil.gain = 0.1;
    veil.cyl(R, R, band, around, C.teal, { p: [0, base + band / 2, 0] }, true);
    veil.gain = 0.9;
    for (const y of [base + 0.02, base + band - 0.02]) veil.cyl(R, R, 0.04, around, C.teal, { p: [0, y, 0] }, true);
  }
  const veilGeometry = veil.build();
  const veilMaterial = holo('#ffffff', 1).clone();
  veilMaterial.vertexColors = true;
  veilMaterial.side = THREE.BackSide;
  const far = new THREE.Mesh(veilGeometry, veilMaterial);
  group.add(far);

  return {
    object: group,
    rings,
    update(dt, eye) {
      far.visible = Math.hypot(eye.x - group.position.x, eye.z - group.position.z) > R + 0.8;
      if (still) return;
      // Text drifts right to left for someone outside the ring, the way a ticker should.
      for (let i = 0; i < spinners.length; i++) spinners[i].rotation.y -= dt * (i === 0 ? 0.11 : 0.085);
    },
    dispose() {
      veilGeometry.dispose();
      veilMaterial.dispose();
      for (const geometry of geometries) geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

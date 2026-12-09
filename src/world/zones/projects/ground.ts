/**
 * What lies on the ground of Hangar Row: the apron under the slipway, the lit lanes that lead in
 * from each road, and the power cables from every dock to the ship. All of it is flat enough to
 * drive over and has no colliders.
 */
import { C } from './tones';
import { TAU } from './sculpt';
import type { Stage, V3 } from './sculpt';
import { DOCK } from './dock';
import { SLIPWAY } from './slipway';
import type { BaySlot, Lane, RowLayout } from './layout';

/** Height of painted markings above the ground: enough to never z-fight from across the map. */
const PAINT_Y = 0.03;

function buildApron(stage: Stage): void {
  const { decal: d } = stage;
  const R = SLIPWAY.apron;
  d.sector(0, R - 0.75, 0, TAU, C.floor, PAINT_Y, 40);
  d.sector(R - 0.75, R - 0.55, 0, TAU, C.hull, PAINT_Y, 40);
  const dashes = 36;
  for (let i = 0; i < dashes * 2; i++) {
    const from = (i / (dashes * 2)) * TAU;
    d.sector(R - 0.55, R, from, from + TAU / (dashes * 2), i % 2 === 0 ? C.teal : C.trim, PAINT_Y, 1);
  }
}

/** A flush light strip like the kit's, running along `(dx, dz)` from its centre. */
function lightDash(stage: Stage, x: number, z: number, dx: number, dz: number, y: number, color: string): void {
  const { paint: s, glow: g } = stage;
  const turn: V3 = [0, Math.atan2(dx, dz), 0];
  s.box(0.34, 0.07, 1.3, C.trim, { p: [x, y + 0.035, z], r: turn });
  g.gain = 1.7;
  g.box(0.15, 0.03, 1, color, { p: [x, y + 0.082, z], r: turn });
  g.gain = 1;
}

/** A painted chevron pointing along `(dx, dz)`. */
function chevron(stage: Stage, x: number, z: number, dx: number, dz: number, y: number, size: number, color: string): void {
  const { decal: d } = stage;
  // Right-hand normal of the travel direction on the ground plane.
  const rx = -dz;
  const rz = dx;
  const thick = size * 0.3;
  const at = (along: number, across: number): V3 => [x + dx * along + rx * across, y + PAINT_Y, z + dz * along + rz * across];
  d.quad(at(0, 0), at(-thick, 0), at(-size * 0.62 - thick, size), at(-size * 0.62, size), color);
  d.quad(at(0, 0), at(-size * 0.62, -size), at(-size * 0.62 - thick, -size), at(-thick, 0), color);
}

function buildLane(stage: Stage, lane: Lane, y: number, detail: number): void {
  const half = lane.main ? 4.7 : 4.3;
  const start = lane.main ? 7.5 : 2;
  const pitch = detail >= 0.6 ? 3 : 4.5;
  const rx = -lane.dz;
  const rz = lane.dx;
  for (let t = start; t <= lane.length; t += pitch) {
    for (const side of [-1, 1]) {
      lightDash(stage, lane.x + lane.dx * t + rx * half * side, lane.z + lane.dz * t + rz * half * side, lane.dx, lane.dz, y, C.teal);
    }
  }
  const chevrons = lane.main ? 3 : 2;
  const first = lane.main ? 11 : 4.5;
  for (let i = 0; i < chevrons; i++) {
    const t = first + i * (lane.main ? 5.5 : 4);
    chevron(stage, lane.x + lane.dx * t, lane.z + lane.dz * t, lane.dx, lane.dz, y, lane.main ? 1.5 : 1.2, C.hull);
  }
}

/** Power cable from a dock's corner post to the edge of the apron, with a coupling on the way. */
function buildCable(stage: Stage, slot: BaySlot, width: number, layout: RowLayout, y: number, index: number): void {
  const { paint: s } = stage;
  const cos = Math.cos(slot.heading);
  const sin = Math.sin(slot.heading);
  // The corner on the side of the plaza's middle, just outside the threshold bumper.
  const toShipX = layout.slipway.x - slot.x;
  const toShipZ = layout.slipway.z - slot.z;
  const side = toShipX * cos - toShipZ * sin >= 0 ? 1 : -1;
  const lx = side * (width / 2 - 0.2);
  const lz = DOCK.front - 0.25;
  const sx = slot.x + lx * cos + lz * sin;
  const sz = slot.z - lx * sin + lz * cos;
  const dx = layout.slipway.x - sx;
  const dz = layout.slipway.z - sz;
  const reach = Math.hypot(dx, dz) || 1;
  const ex = layout.slipway.x - (dx / reach) * (SLIPWAY.apron - 0.9);
  const ez = layout.slipway.z - (dz / reach) * (SLIPWAY.apron - 0.9);
  // A lazy S, so no two cables look ruled.
  const bend = (index % 2 === 0 ? 1 : -1) * Math.min(1.6, reach * 0.08);
  const nx = -dz / reach;
  const nz = dx / reach;
  const mid = (t: number, k: number): V3 => [sx + (ex - sx) * t + nx * bend * k, y + 0.07, sz + (ez - sz) * t + nz * bend * k];
  const path: V3[] = [[sx, y + 0.07, sz], mid(0.25, 1), mid(0.5, 0), mid(0.75, -1), [ex, y + 0.07, ez]];
  s.tube(path, 0.07, 5, C.trim);
  const joint = mid(0.5, 0);
  s.box(0.24, 0.24, 0.6, C.orange, { p: joint, r: [0, Math.atan2(dx, dz), 0] });
  // A floor socket where the cable meets the apron: low enough to drive over.
  s.box(0.6, 0.1, 0.6, C.trimLight, { p: [ex, y + 0.05, ez], r: [0, Math.atan2(dx, dz), 0] });
}

/** Sculpt everything on the ground, in world space, at ground height `y`. */
export function buildGround(stage: Stage, layout: RowLayout, y: number, detail: number): void {
  stage.decal.push({ p: [layout.slipway.x, y, layout.slipway.z] });
  buildApron(stage);
  stage.decal.pop();
  for (const lane of layout.lanes) buildLane(stage, lane, y, detail);
  if (detail >= 0.6) layout.slots.forEach((slot, i) => buildCable(stage, slot, layout.dockWidth, layout, y, i));
}

/**
 * Paint on the pad: the compass round the spawn point with one arrow per road, the dashed
 * lanes that run out to the road mouths in each destination's colour, the hazard ring that
 * outlines the whole disc, and the touchdown circle and blast marks under the lander.
 * All of it is flat (two centimetres of "paint"), so none of it needs a collider.
 */
import { PALETTE } from '../../../config';
import { LIMIT, PAD, SPAWN, onLane, type Lane } from './layout';
import { TAU, type Sculpt } from './sculpt';

const Y = 0.02;
/** Paint that crosses other paint sits a hair higher, so the two never z-fight. */
const Y_OVER = 0.026;

export const LANE = {
  /** Arrowhead: from / to, metres from the spawn. */
  arrowFrom: 5.9,
  arrowTo: 8.3,
  /** Centre of the word painted on the lane, and its length along the lane. */
  wordAt: 10.9,
  wordLength: 2.3,
  wordWidth: 3.4,
  dashFrom: 13.3,
  dash: 1.7,
  gap: 1.5,
} as const;

export function paintCompass(paint: Sculpt, lanes: readonly Lane[]): void {
  paint.push({ p: [SPAWN.x, 0, SPAWN.z] });
  paint.arc(5.22, 5.4, 0, TAU, PALETTE.hull, Y, 7.5);
  paint.arc(5.06, 5.13, 0, TAU, PALETTE.trim, Y, 7.5);
  // "You are here": a small ring and cross hairs under the parked rover.
  paint.arc(1.0, 1.14, 0, TAU, PALETTE.hull, Y, 15);
  for (let i = 0; i < 12; i++) {
    const bearing = (i * TAU) / 12;
    const major = i % 3 === 0;
    paint.stripe(0, 0, Math.sin(bearing), -Math.cos(bearing), major ? 4.4 : 4.62, major ? 0.9 : 0.42, major ? 0.16 : 0.1, PALETTE.trim, Y);
  }
  paint.pop();

  for (const lane of lanes) {
    // Chevron arrowhead: two arms meeting at the tip.
    const tip = LANE.arrowTo;
    const back = LANE.arrowFrom;
    const thick = 0.85;
    const half = 1.35;
    for (const side of [-1, 1]) {
      paint.flat(
        [onLane(lane, tip, 0), onLane(lane, back + 0.25, side * half), onLane(lane, back + 0.25 - thick, side * half), onLane(lane, tip - thick - 0.2, 0)],
        lane.zone.color,
        Y,
      );
    }
    for (let at = LANE.dashFrom; at + LANE.dash * 0.5 <= lane.reach; at += LANE.dash + LANE.gap) {
      const length = Math.min(LANE.dash, lane.reach - at);
      paint.stripe(SPAWN.x, SPAWN.z, lane.dir[0], lane.dir[1], at + length / 2, length, 0.42, lane.zone.color, Y_OVER);
    }
  }
}

/** Hazard dashes round the rim of the disc, left open where a lane runs out. */
export function paintRim(paint: Sculpt, lanes: readonly Lane[], color: string, detail: number): void {
  const [cx, cz] = PAD.center;
  const r0 = LIMIT - 0.95;
  const r1 = LIMIT - 0.45;
  const count = detail >= 0.9 ? 96 : detail >= 0.6 ? 72 : 48;
  const pitch = TAU / count;
  // Bearings (from the pad centre) at which each lane crosses the rim.
  const exits = lanes.map((lane) => {
    const [x, z] = onLane(lane, lane.reach);
    return Math.atan2(x - cx, -(z - cz));
  });
  const open = 4.7 / r0;
  paint.push({ p: [cx, 0, cz] });
  for (let i = 0; i < count; i++) {
    const mid = (i + 0.5) * pitch;
    if (exits.some((exit) => Math.abs(Math.atan2(Math.sin(mid - exit), Math.cos(mid - exit))) < open)) continue;
    paint.arc(r0, r1, mid - pitch * 0.3, mid + pitch * 0.3, i % 2 === 0 ? color : PALETTE.hull, Y, 4);
  }
  paint.pop();
}

/** Touchdown circle and the blast marks an engine leaves; centred on the lander. */
export function paintTouchdown(paint: Sculpt, x: number, z: number, color: string, detail: number): void {
  paint.push({ p: [x, 0, z] });
  paint.arc(4.3, 4.56, 0, TAU, PALETTE.hull, Y, 9);
  for (let i = 0; i < 8; i++) {
    const bearing = (i + 0.5) * (TAU / 8);
    paint.stripe(0, 0, Math.sin(bearing), -Math.cos(bearing), 4.02, 0.5, 0.5, color, Y);
  }
  // Scorch: a dark patch under the bell and streaks thrown outwards.
  paint.arc(0, 1.7, 0, TAU, PALETTE.crater, Y, 30);
  const streaks = detail >= 0.6 ? 11 : 6;
  for (let i = 0; i < streaks; i++) {
    const bearing = (i / streaks) * TAU + (i % 2) * 0.17;
    const reach = 2.9 + ((i * 7) % 5) * 0.24;
    const dx = Math.sin(bearing);
    const dz = -Math.cos(bearing);
    const w = 0.34;
    paint.flat(
      [
        [dx * 1.5 - dz * w, dz * 1.5 + dx * w],
        [dx * 1.5 + dz * w, dz * 1.5 - dx * w],
        [dx * reach, dz * reach],
      ],
      PALETTE.crater,
      Y,
    );
  }
  paint.pop();
}

/** Hazard band on the ground between the gate pylons (gate space: X across the road). */
export function paintThreshold(paint: Sculpt, halfWidth: number, color: string): void {
  const blocks = 18;
  const pitch = (halfWidth * 2) / blocks;
  for (let i = 0; i < blocks; i++) {
    const x = -halfWidth + (i + 0.5) * pitch;
    paint.flat(
      [
        [x - pitch / 2, -0.3],
        [x + pitch / 2, -0.3],
        [x + pitch / 2, 0.3],
        [x - pitch / 2, 0.3],
      ],
      i % 2 === 0 ? color : PALETTE.trim,
      Y_OVER + 0.006,
    );
  }
}

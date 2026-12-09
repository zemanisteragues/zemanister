/**
 * Everything painted on the ground of the circuit: the packed surface, white edge lines, pink
 * and white kerbs on the bends, the start line and grid, arrows, braking bars and the dark
 * plates under the boost pads.
 */
import { PALETTE } from '../../../config';
import { ARRIVALS, WALL_SIDE, type Arrival } from './arrivals';
import { AT, KERB_WIDTH, LAP_LENGTH, LINE_S, SPOT, TRACK_HALF, poseAt, stations, worldX, worldZ, type TrackPose } from './layout';
import { GroundPaint, MARK_Y, SURFACE_Y } from './paint';

const SURFACE = PALETTE.crater;
const LINE = PALETTE.hull;
const LINE_WIDTH = 0.22;
/** Length of one kerb block along the track. */
const KERB_BLOCK = 1.3;

/** Where the standing start puts the rover: this far short of the line, on the centre-line. */
export const GRID_S = LINE_S - 2.6;
/**
 * Distances round the lap of the two boost pads, and their size. The second lies in the last
 * metres of the south-east sweeper, so what it refills is there for the jump.
 */
export const BOOST_PADS = [AT.returnLeg + 5, AT.backStraight - 1.6] as const;
export const BOOST_PAD = { across: 6.4, along: 3.2 } as const;
/**
 * The jump: a full-width ramp at the head of the back straight, `length` metres up to `height`
 * and `back` metres down the far side. It stands this early so that a boosted flight still comes
 * down with room to brake for the sweeper: measured, 9 m of air at ordinary speed, and 15 to 18 m
 * with boost held from the pad (taking off at 18 to 20 m/s), which lands 15 m or more short of
 * the bend. The far slope is what a visitor lapping the wrong way meets, and it launches them
 * instead of stopping them.
 */
export const JUMP = { s: AT.backStraight + 2.5, length: 6, height: 0.8, back: 3.5 } as const;

const _p: TrackPose = { x: 0, z: 0, tx: 0, tz: 1, k: 0 };
const _q: TrackPose = { x: 0, z: 0, tx: 0, tz: 1, k: 0 };

export function paintTrack(paint: GroundPaint): void {
  // Surface and edge lines, as strips side by side so nothing overlaps.
  paint.ribbon(0, LAP_LENGTH, -TRACK_HALF + LINE_WIDTH, TRACK_HALF - LINE_WIDTH, SURFACE_Y, SURFACE);
  paint.ribbon(0, LAP_LENGTH, -TRACK_HALF, -TRACK_HALF + LINE_WIDTH, SURFACE_Y, LINE);
  paint.ribbon(0, LAP_LENGTH, TRACK_HALF - LINE_WIDTH, TRACK_HALF, SURFACE_Y, LINE);

  // Kerbs on both sides of every bend, a little before and after it.
  const cuts = stations(0, LAP_LENGTH, 4, 1.2);
  let from = -1;
  for (let i = 0; i <= cuts.length; i++) {
    const bend = i < cuts.length - 1 && poseAt((cuts[i] + cuts[i + 1]) / 2, 0, _p).k !== 0;
    if (bend && from < 0) from = cuts[i];
    if (!bend && from >= 0) {
      const to = cuts[Math.min(i, cuts.length - 1)];
      const blocks = Math.max(2, Math.round((to - from + 3) / KERB_BLOCK));
      const step = (to - from + 3) / blocks;
      for (let b = 0; b < blocks; b++) {
        const tint = b % 2 === 0 ? PALETTE.race : PALETTE.hull;
        const s0 = from - 1.5 + b * step;
        paint.ribbon(s0, s0 + step, -TRACK_HALF - KERB_WIDTH, -TRACK_HALF, SURFACE_Y, tint, step, 0.7);
        paint.ribbon(s0, s0 + step, TRACK_HALF, TRACK_HALF + KERB_WIDTH, SURFACE_Y, tint, step, 0.7);
      }
      from = -1;
    }
  }

  // Start and finish: two rows of checks across the track.
  const cell = 0.8;
  const columns = Math.round((2 * TRACK_HALF) / cell);
  const width = (2 * TRACK_HALF) / columns;
  for (let row = 0; row < 2; row++) {
    poseAt(LINE_S + (row - 0.5) * cell, 0, _p);
    for (let c = 0; c < columns; c++) {
      paint.rect(_p, -TRACK_HALF + (c + 0.5) * width, width, cell, MARK_Y, (row + c) % 2 === 0 ? PALETTE.hull : PALETTE.trim);
    }
  }

  // The grid: four staggered boxes, open at the back.
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? 0 : i === 1 ? 2.6 : -2.6;
    poseAt(GRID_S + 1.5 - i * 2.9, 0, _p);
    paint.rect(_p, side, 2.7, 0.22, MARK_Y, LINE);
    poseAt(GRID_S + 0.6 - i * 2.9, 0, _p);
    paint.rect(_p, side - 1.24, 0.22, 1.8, MARK_Y, LINE);
    paint.rect(_p, side + 1.24, 0.22, 1.8, MARK_Y, LINE);
  }

  // Arrows on the surface where a first-timer might wonder which way the lap runs.
  for (const s of [LINE_S + 6, AT.returnLeg + 16, AT.eastLeg + 3, AT.westLeg + 3]) {
    for (let i = 0; i < 3; i++) paint.chevron(poseAt(s + i * 2.1, 0, _p), 0, 1.25, MARK_Y, i === 2 ? PALETTE.race : LINE);
  }

  // Braking bars before the three tight loops: three, two, one.
  for (const entry of [AT.pitHairpin, AT.eastLoop, AT.westLoop]) {
    for (let n = 3; n >= 1; n--) {
      for (let bar = 0; bar < n; bar++) {
        poseAt(entry - n * 7 - bar * 0.9, 0, _p);
        for (const side of [-1, 1]) paint.rect(_p, side * (TRACK_HALF - 1.25), 1.5, 0.45, MARK_Y, PALETTE.race);
      }
    }
  }

  // Dark plates under the boost pads (the glowing chevrons are separate, they dim after use).
  for (const s of BOOST_PADS) {
    paint.rect(poseAt(s, 0, _p), 0, BOOST_PAD.across + 0.5, BOOST_PAD.along + 0.5, MARK_Y, PALETTE.trim);
  }

  // The landing zone after the jump: a bar every five metres past the top.
  const lip = JUMP.s + JUMP.length;
  for (let d = 5; d <= 20; d += 5) {
    paint.rect(poseAt(lip + d, 0, _p), 0, d % 10 === 0 ? 6 : 3.6, 0.3, MARK_Y, d % 10 === 0 ? PALETTE.race : LINE);
  }

  for (const arrival of ARRIVALS) paintArrival(paint, arrival);
  paintPaddockTrail(paint, SPOT.eastRoad.u, SPOT.eastRoad.v, -1);
  paintPaddockTrail(paint, SPOT.westRoad.u, SPOT.westRoad.v, 1);
  paintPitLane(paint);
}

/**
 * The way in from a ring road: an apron of track surface from the end of the road to the opening
 * in the wall, arrows down the middle of it, and on the track inside an arrow group that says
 * which way the lap runs.
 */
function paintArrival(paint: GroundPaint, arrival: Arrival): void {
  const { x, z, dx, dz, reach } = arrival;
  const half = 3;
  poseAt(arrival.from, WALL_SIDE, _p);
  const ax = _p.x;
  const az = _p.z;
  poseAt(arrival.to, WALL_SIDE, _p);
  const bx = _p.x;
  const bz = _p.z;
  // From the width of the road to the line between the two posts. The lap runs clockwise, so
  // seen from outside it the wall's opening begins on the right.
  paint.patch(x - dz * half, z + dx * half, x + dz * half, z - dx * half, bx, bz, ax, az, SURFACE_Y, SURFACE);
  // From that line to the edge of the kerb, in slices that follow the bend.
  const slices = Math.max(2, Math.ceil(arrival.to - arrival.from));
  const inner = -(TRACK_HALF + KERB_WIDTH);
  for (let i = 0; i < slices; i++) {
    const t0 = i / slices;
    const t1 = (i + 1) / slices;
    poseAt(arrival.from + (arrival.to - arrival.from) * t0, inner, _p);
    poseAt(arrival.from + (arrival.to - arrival.from) * t1, inner, _q);
    paint.patch(ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1, _q.x, _q.z, _p.x, _p.z, SURFACE_Y, SURFACE);
  }
  _q.tx = dx;
  _q.tz = dz;
  for (let d = 1.6; d < reach - 0.4; d += 3) {
    _q.x = x + dx * d;
    _q.z = z + dz * d;
    paint.chevron(_q, 0, 1.2, MARK_Y, PALETTE.race);
  }
  for (let i = -1; i <= 1; i++) paint.chevron(poseAt(arrival.s + i * 2.1, 0, _p), 0, 1.25, MARK_Y, i === 1 ? PALETTE.race : LINE);
}

/**
 * A trail of arrows from a ring road round the outside of the track to the paddock, for whoever
 * wants the standing start and not the track.
 */
function paintPaddockTrail(paint: GroundPaint, u: number, v: number, side: 1 | -1): void {
  // Along the rim, 5.5 m inside it, from the road towards the north.
  const radius = 53.5;
  const start = Math.atan2(v, u);
  const end = -Math.PI / 2 - side * 0.52;
  const count = 9;
  for (let i = 1; i <= count; i++) {
    const a = start + ((end - start) * i) / (count + 1);
    _q.x = worldX(Math.cos(a) * radius);
    _q.z = worldZ(Math.sin(a) * radius);
    // Tangent of the rim circle, pointing north round it.
    _q.tx = -Math.sin(a) * side;
    _q.tz = Math.cos(a) * side;
    paint.chevron(_q, 0, 1.1, SURFACE_Y, PALETTE.race);
  }
}

/**
 * The pit lane between the start straight and the return leg: a dashed centre line to its far
 * end, and arrows from the beacon across to the grid for whoever wants a flying lap.
 */
function paintPitLane(paint: GroundPaint): void {
  _q.tx = 0;
  _q.tz = 1;
  _q.x = worldX(SPOT.beacon.u);
  for (let v = SPOT.beacon.v + 7; v < SPOT.pitEnd.v - 8; v += 4.4) {
    _q.z = worldZ(v);
    paint.rect(_q, 0, 0.3, 2.2, SURFACE_Y, PALETTE.trimLight);
  }
  poseAt(GRID_S - 9, 0, _p);
  const fromX = worldX(SPOT.beacon.u - 2.6);
  const fromZ = worldZ(SPOT.beacon.v + 2.2);
  const reach = Math.hypot(_p.x - fromX, _p.z - fromZ);
  _q.tx = (_p.x - fromX) / reach;
  _q.tz = (_p.z - fromZ) / reach;
  for (let i = 0; i < 3; i++) {
    _q.x = fromX + _q.tx * i * 1.9;
    _q.z = fromZ + _q.tz * i * 1.9;
    paint.chevron(_q, 0, 0.95, SURFACE_Y, i === 2 ? PALETTE.race : PALETTE.trimLight);
  }
}

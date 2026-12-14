/**
 * The Grand Tour's ghost: the best run, recorded where it can be honestly shown and replayed
 * at the true time of the clock.
 *
 * WHAT IS RECORDED (`TourRecorder`, stepped in the tour's fixed step, timed by the tour's own
 * clock: sample n of a leg is taken in the first step after the clock passes `t0 + n / rate`,
 * so the samples keep the clock's time on a slow machine too).
 *  - A ROVER ON THE LANES. Ten times a second while the rover is free on a world (off the
 *    lift, out of the ship, not flying) within 70 m of that world's ring, for at most 20 s a
 *    world: one unbroken stretch, the one in which the stop is made. A stretch that ends or
 *    fills before its stop is dropped and begun again; nothing is added after it closes; a
 *    reset or a placement ends it.
 *  - A ROVER IN FLIGHT. Twice a second in scene coordinates while the visitor flies the rover
 *    itself: the climb, the crossing, the descent. A rover that flies itself is a real body at
 *    a real place the whole way, so the best run's rover beside it in open space is as honest
 *    as on the lane. A leg closes with the flight, at a reset, at a placement, or when the
 *    budget of 1,600 samples or of 40 legs is spent; what a slower run flies after that is
 *    raced by the splits alone.
 *  - NOT IN A SHIP. A run made by ship has no ghost between worlds: its rover stood inside a
 *    ship that never moved while the world left in the picture, and there is nothing honest to
 *    draw. Its lane ghost goes up to the lift and is gone.
 *
 * WHAT IS KEPT (`packGhost`, `unpackGhost`). Lane legs go through the ghost system's own codec
 * (core/ghosts/codec.ts) about the ring's centre, the leg's first clock as its value. Flight
 * legs cannot (a crossing is kilometres, and 560 m up): seven little-endian int16 a sample
 * through a DataView, the place in eighths of a metre about the scene's origin (an int16 then
 * reaches 4,096 m, the layout's own limit), the attitude × 32767, base64. Read back, a flight
 * leg is refused unless every attitude's length is 0.9 … 1.1 and its span is clear of the leg
 * before it; a lane leg, whatever the codec refuses. Nothing here throws.
 *
 * WHAT IS SEEN (`createTourGhost`). One translucent rover (`RoverApi.makeGhost`) and one light
 * (the kit's halo), both at the scene root. Whenever the clock is inside a kept leg's span the
 * ghost is at that leg's pose for the clock: WHERE THE BEST RUN WAS AT THIS MOMENT, with no
 * rule about routes. Lane legs are posed as the ghost system poses its runs; flight legs by a
 * curve through the four samples round the clock (a straight line between samples 70 m apart
 * would show a corner twice a second).
 *
 *   the best run, at this clock          the visitor                              drawn
 *   on the lane of world W               on W's ground within 160 m of its ring,  the ghost rover
 *                                        or flying within 400 m of it
 *   in a flight leg                      flying the rover, and no world is on     the ghost rover inside
 *                                        show or the sample lies in the cell of   200 m, its light from
 *                                        the world on show                        120 m out
 *   in a flight leg, the sample in the   on that world's ground within 160 m of   its light alone
 *   cell of the world on show            its ring
 *   anywhere                             in a ship's trip; for a flight sample,   nothing
 *                                        a ring on show (its picture of a climb
 *                                        is staged); the ghosts' switch off; a
 *                                        cinematic; the rover put away
 *
 * The rover's fades are the ghost system's (`GHOST`): a third of itself abreast of the rover
 * and whole from 5 m, nothing within 2.5 m of the lens, whole to 160 m and nothing from 200 m,
 * 0.3 s in and out. The light takes over where the mesh thins: it comes up between 120 and
 * 160 m and is scaled with range to stand 0.6 degrees across, out to the lens's far plane;
 * beyond that `range` still says where the best run is.
 *
 * RULES. No body: it touches nothing. Nothing is built until a tour is armed with a ghost
 * kept, and then both are drawn tiny beside the rover for eight frames so that their programs
 * are linked before the lane. Both cull themselves (`userData.selfCulled`) and are
 * `visible = false` whenever they are not showing. They are named 'tour-ghost' and
 * 'tour-ghost-light' (the ring is 'tour-dial'): scripts/tour.mjs counts what the tour draws by
 * finding the three by name. The halo's material is the kit's, shared:
 * it is sized and hidden, never tinted. The recorders are two arrays allocated at the first
 * start; nothing is allocated per frame or per step. REDUCED MOTION: 0.7 of its strength,
 * every fade 0.5 s, and the light does not twinkle. Reckoned, not driven.
 *
 * DEBUG (`window.__zemanister.systems.tour.debug.ghost`): `kept`, `legs`, `flights`, `chars`,
 * `built`, `visible`, `light`, `kind`, `world`, `clock`, `range`, `position`, `recording`.
 */
import * as THREE from 'three';
import { PALETTE, WORLD_IDS, worldAt } from '../../config';
import { GHOST } from '../../contract/ghost';
import { RING, ROLL } from '../../contract/ring';
import { TOUR, type StoredTourGhost } from '../../contract/tour';
import type { GameContext, RoverSystem, WorldId } from '../../types';
import { makeHalo } from '../../world/props';
import { STRIDE, decodeGhost, encodeGhost, type GhostRun } from '../ghosts/codec';
import { poseRun } from '../ghosts/replay';
import { ghostsShown } from '../ghosts/store';
import { tourMark } from './route';

const N = WORLD_IDS.length;
/** A lane leg: samples a second, and the most of them. */
const LANE_RATE = TOUR.ghost.rate;
const LANE_SAMPLES = TOUR.ghost.rate * TOUR.ghost.seconds;
const FLIGHT = TOUR.ghost.flight;
/** Seconds a leg's next sample may be overdue before the leg can no longer keep the clock's time (the clock was set forward): it ends there. */
const SLIP = { lane: 0.5, flight: 2 } as const;
/** Bytes a flight sample as it is stored: seven int16. */
const BYTES = STRIDE * 2;
const INT16 = 32767;
/** Bytes turned into text at a time: `String.fromCharCode` takes its bytes as arguments, and an engine allows only so many. */
const CHUNK = 8192;
/** Frames the ghost and its light are drawn, tiny, when they are built. */
const WARM_FRAMES = 8;
const WARM_SCALE = 0.001;
/** Under this much of itself the ghost is not drawn at all. */
const UNSEEN = 0.01;
/**
 * The light: how far across it stands (twice the tangent of 0.3 degrees: 0.6 degrees, 7 px at
 * 720p), the range it comes up over, the least it measures where it shows alone, its opacity
 * as the kit's halo, how much and how fast it twinkles, and the size under which it is not drawn.
 */
const LIGHT = { across: 2 * Math.tan((0.3 * Math.PI) / 180), from: 120, whole: 160, least: 1.7, opacity: 0.9, twinkle: 0.12, beat: 7, unseen: 0.02 } as const;
/** How high over the rover's origin the light sits, metres: about its mast. */
const LIGHT_UP = 1;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
/** 0 below `from`, 1 above `to`, smooth between. */
function smooth(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/** One world's lane leg: `run.value` is the clock at its first sample. */
export interface LaneLeg {
  world: WorldId;
  run: GhostRun;
}
/** One leg flown by the rover itself: the clock at its first sample, and `count` × [x, y, z, qx, qy, qz, qw] in scene coordinates, `TOUR.ghost.flight.rate` a second. */
export interface FlightLeg {
  t0: number;
  count: number;
  data: Float32Array;
}
/** The best run's ghost in memory. `time`: the best time it belongs to. */
export interface KeptGhost {
  time: number;
  lanes: LaneLeg[];
  flights: FlightLeg[];
}

/* --------------------------------------------------------------- recording */

/** A lane stretch: none, open, open with its stop made, closed and kept. */
const NONE = 0;
const OPEN = 1;
const STOPPED = 2;
const CLOSED = 3;

export class TourRecorder {
  private lanes: Float32Array | null = null;
  private flights: Float32Array | null = null;
  private readonly laneT0 = new Float64Array(N);
  private readonly laneCount = new Int16Array(N);
  private readonly laneState = new Uint8Array(N);
  /** The world's stop has been made: no new stretch is begun for it. */
  private readonly toured = new Uint8Array(N);
  /** The world whose stretch is open, or -1. */
  private open = -1;
  private readonly legT0 = new Float64Array(FLIGHT.legs);
  private readonly legStart = new Int32Array(FLIGHT.legs);
  private readonly legCount = new Int32Array(FLIGHT.legs);
  /** Flight legs closed and kept, samples used, and whether one is open (it is leg `legs`). */
  private legs = 0;
  private used = 0;
  private aloft = false;

  /** A tour's clock starts: the two arrays are made if they never were, and nothing is recorded yet. */
  begin(): void {
    this.lanes ??= new Float32Array(N * LANE_SAMPLES * STRIDE);
    this.flights ??= new Float32Array(FLIGHT.samples * STRIDE);
    this.drop();
  }

  /** Forget the run. */
  drop(): void {
    this.laneCount.fill(0);
    this.laneState.fill(NONE);
    this.toured.fill(0);
    this.open = -1;
    this.legs = 0;
    this.used = 0;
    this.aloft = false;
  }

  /** What is being recorded now, for the debug: a leg's kind, the world of a lane leg (its index in display order, -1 in flight) and its samples so far. */
  get recording(): { kind: 'lane' | 'flight'; world: number; samples: number } | null {
    if (this.aloft) return { kind: 'flight', world: -1, samples: this.legCount[this.legs] };
    if (this.open >= 0) return { kind: 'lane', world: this.open, samples: this.laneCount[this.open] };
    return null;
  }

  /** The open lane stretch ends: kept if its stop was made in it, dropped otherwise. */
  private endLane(): void {
    const lane = this.open;
    if (lane < 0) return;
    this.open = -1;
    if (this.laneState[lane] === STOPPED && this.laneCount[lane] >= 2) {
      this.laneState[lane] = CLOSED;
      return;
    }
    this.laneState[lane] = NONE;
    this.laneCount[lane] = 0;
  }

  /**
   * The stop of world `lane` (its index in display order) is made at `clock`. The stretch that
   * is open there is the one that is kept; where none is (the tour's first stop: the clock has
   * only now begun) one begins here, if the rover is `free` on its lane.
   */
  stopAt(lane: number, clock: number, free: boolean): void {
    this.toured[lane] = 1;
    if (this.open === lane) {
      this.laneState[lane] = STOPPED;
      return;
    }
    if (!free || !this.lanes || this.laneState[lane] === CLOSED) return;
    this.endLane();
    this.open = lane;
    this.laneState[lane] = STOPPED;
    this.laneT0[lane] = clock;
    this.laneCount[lane] = 0;
  }

  /** The rover lifted off to fly itself: a flight leg begins, while the budget lasts. */
  takeoff(clock: number): void {
    if (!this.flights) return;
    this.land();
    if (this.legs >= FLIGHT.legs || this.used >= FLIGHT.samples) return;
    this.legT0[this.legs] = clock;
    this.legStart[this.legs] = this.used;
    this.legCount[this.legs] = 0;
    this.aloft = true;
  }

  /** The flight is over: its leg closes (one of fewer than two samples is no leg). */
  land(): void {
    if (!this.aloft) return;
    this.aloft = false;
    if (this.legCount[this.legs] >= 2) this.legs++;
    else this.used = this.legStart[this.legs];
  }

  /** The rover was placed somewhere (a reset, a teleport): whatever is open ends there. */
  cut(): void {
    this.endLane();
    this.land();
  }

  /**
   * One fixed step of a running tour. `lane`: the world (its index in display order) on whose
   * lane the rover is free within reach of the ring, or -1. The rest is the body's pose as it
   * stands.
   */
  step(clock: number, lane: number, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number): void {
    const lanes = this.lanes;
    const flights = this.flights;
    if (!lanes || !flights) return;
    if (this.open >= 0 && this.open !== lane) this.endLane();
    if (lane >= 0 && this.laneState[lane] !== CLOSED) {
      if (this.open < 0 && this.toured[lane] === 0) {
        this.open = lane;
        this.laneState[lane] = OPEN;
        this.laneT0[lane] = clock;
        this.laneCount[lane] = 0;
      }
      if (this.open === lane) {
        const due = this.laneT0[lane] + this.laneCount[lane] / LANE_RATE;
        if (clock - due > SLIP.lane) {
          this.endLane();
        } else if (clock >= due) {
          if (this.laneCount[lane] >= LANE_SAMPLES) {
            if (this.laneState[lane] === STOPPED) {
              // Full, with its stop in it: kept as it is.
              this.laneState[lane] = CLOSED;
              this.open = -1;
            } else {
              // Full before its stop: dropped, and begun again from here.
              this.laneT0[lane] = clock;
              this.laneCount[lane] = 0;
            }
          }
          if (this.open === lane) {
            const k = (lane * LANE_SAMPLES + this.laneCount[lane]) * STRIDE;
            lanes[k] = x;
            lanes[k + 1] = y;
            lanes[k + 2] = z;
            lanes[k + 3] = qx;
            lanes[k + 4] = qy;
            lanes[k + 5] = qz;
            lanes[k + 6] = qw;
            this.laneCount[lane]++;
          }
        }
      }
    }
    if (!this.aloft) return;
    if (clock - (this.legT0[this.legs] + this.legCount[this.legs] / FLIGHT.rate) > SLIP.flight) {
      // The clock was set forward: this leg cannot keep its time. It closes, and the flight goes on in a new one.
      this.takeoff(clock);
      if (!this.aloft) return;
    }
    const leg = this.legs;
    if (clock < this.legT0[leg] + this.legCount[leg] / FLIGHT.rate) return;
    const k = this.used * STRIDE;
    flights[k] = x;
    flights[k + 1] = y;
    flights[k + 2] = z;
    flights[k + 3] = qx;
    flights[k + 4] = qy;
    flights[k + 5] = qz;
    flights[k + 6] = qw;
    this.used++;
    this.legCount[leg]++;
    if (this.used >= FLIGHT.samples) this.land();
  }

  /** A copy of what was recorded, as the ghost of a best run of `time` seconds. */
  toKept(time: number): KeptGhost {
    const ghost: KeptGhost = { time, lanes: [], flights: [] };
    const lanes = this.lanes;
    const flights = this.flights;
    if (!lanes || !flights) return ghost;
    for (let lane = 0; lane < N; lane++) {
      const count = this.laneCount[lane];
      const state = this.laneState[lane];
      // (The last world's stretch is still open as the tour finishes on its ring: it has its stop in it.)
      if (count < 2 || (state !== CLOSED && state !== STOPPED)) continue;
      const from = lane * LANE_SAMPLES * STRIDE;
      ghost.lanes.push({ world: WORLD_IDS[lane], run: { value: this.laneT0[lane], course: TOUR.epoch, rate: LANE_RATE, count, data: lanes.slice(from, from + count * STRIDE) } });
    }
    const legs = this.legs + (this.aloft && this.legCount[this.legs] >= 2 ? 1 : 0);
    for (let leg = 0; leg < legs; leg++) {
      const from = this.legStart[leg] * STRIDE;
      ghost.flights.push({ t0: this.legT0[leg], count: this.legCount[leg], data: flights.slice(from, from + this.legCount[leg] * STRIDE) });
    }
    return ghost;
  }
}

/* ---------------------------------------------------------------- packing */

/** A flight leg's samples as text: null if a place does not fit an int16 of eighths of a metre, or an attitude is none. */
function packFlight(leg: Readonly<FlightLeg>): string | null {
  const n = leg.count;
  if (!Number.isInteger(n) || n < 2 || n > FLIGHT.samples || leg.data.length < n * STRIDE) return null;
  const bytes = new Uint8Array(n * BYTES);
  const view = new DataView(bytes.buffer);
  const data = leg.data;
  for (let i = 0; i < n; i++) {
    const k = i * STRIDE;
    const o = i * BYTES;
    for (let j = 0; j < 3; j++) {
      const whole = Math.round(data[k + j] / FLIGHT.quantum);
      // Written this way round so that NaN fails it.
      if (!(Math.abs(whole) <= INT16)) return null;
      view.setInt16(o + j * 2, whole, true);
    }
    for (let j = 3; j < STRIDE; j++) {
      const q = data[k + j];
      if (!(Math.abs(q) <= 1.1)) return null;
      view.setInt16(o + j * 2, Math.round(Math.min(1, Math.max(-1, q)) * INT16), true);
    }
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  try {
    return btoa(binary);
  } catch {
    return null;
  }
}

/** What `packFlight` wrote for `n` samples, or null for anything else. */
function unpackFlight(n: number, text: string): Float32Array | null {
  try {
    const binary = atob(text);
    if (binary.length !== n * BYTES) return null;
    const bytes = new Uint8Array(n * BYTES);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    const view = new DataView(bytes.buffer);
    const data = new Float32Array(n * STRIDE);
    for (let i = 0; i < n; i++) {
      const k = i * STRIDE;
      const o = i * BYTES;
      for (let j = 0; j < 3; j++) data[k + j] = view.getInt16(o + j * 2, true) * FLIGHT.quantum;
      const qx = view.getInt16(o + 6, true) / INT16;
      const qy = view.getInt16(o + 8, true) / INT16;
      const qz = view.getInt16(o + 10, true) / INT16;
      const qw = view.getInt16(o + 12, true) / INT16;
      const length = Math.hypot(qx, qy, qz, qw);
      // No attitude at all (zeros, noise): not a rover's.
      if (!(length >= 0.9 && length <= 1.1)) return null;
      data[k + 3] = qx / length;
      data[k + 4] = qy / length;
      data[k + 5] = qz / length;
      data[k + 6] = qw / length;
    }
    return data;
  } catch {
    // Not base64.
    return null;
  }
}

/** The ghost as it is stored. A leg that does not fit its format is left out; the rest is kept. */
export function packGhost(ghost: Readonly<KeptGhost>): StoredTourGhost {
  const stored: StoredTourGhost = { v: 1, e: TOUR.epoch, t: ghost.time, legs: [], flights: [] };
  for (const lane of ghost.lanes) {
    const mark = tourMark(lane.world);
    const text = encodeGhost(lane.run, mark.x, mark.z);
    if (text !== null) stored.legs.push({ w: lane.world, d: text });
  }
  for (const flight of ghost.flights) {
    const text = packFlight(flight);
    if (text !== null) stored.flights.push({ t0: flight.t0, n: flight.count, d: text });
  }
  return stored;
}

/** A stored ghost (its envelope checked by ./store.ts) as it is replayed. A leg that is not sound is left out. */
export function unpackGhost(stored: Readonly<StoredTourGhost>): KeptGhost {
  const ghost: KeptGhost = { time: stored.t, lanes: [], flights: [] };
  for (const leg of stored.legs) {
    const mark = tourMark(leg.w);
    const run = decodeGhost(leg.d, TOUR.epoch, mark.x, mark.z);
    if (run && run.value >= 0 && (run.count - 1) / run.rate <= TOUR.ghost.seconds + 1) ghost.lanes.push({ world: leg.w, run });
  }
  let end = -1;
  for (const flight of stored.flights) {
    // Its span must be clear of the leg before it: two legs cannot both be where the best run was.
    if (flight.t0 <= end) continue;
    const data = unpackFlight(flight.n, flight.d);
    if (!data) continue;
    ghost.flights.push({ t0: flight.t0, count: flight.n, data });
    end = flight.t0 + (flight.n - 1) / FLIGHT.rate;
  }
  return ghost;
}

/**
 * DEBUG: a leg's samples made by hand. `points` are [x, z] (at `level`) or [x, y, z], one a
 * sample, nose along the way to the next. Null for fewer than two points, more than `most`,
 * or a number that is none.
 */
function samplesFrom(points: readonly (readonly number[])[], level: number, most: number): Float32Array | null {
  const count = points.length;
  if (count < 2 || count > most) return null;
  const data = new Float32Array(count * STRIDE);
  for (let i = 0; i < count; i++) {
    const point = points[i];
    const k = i * STRIDE;
    data[k] = point[0];
    data[k + 1] = point.length > 2 ? point[1] : level;
    data[k + 2] = point[point.length > 2 ? 2 : 1];
  }
  let heading = 0;
  for (let i = 0; i < count; i++) {
    // Nose along the way to the next point; where it stands still, as it last was.
    const k = i * STRIDE;
    const n = Math.min(count - 1, i + 1) * STRIDE;
    const dx = data[n] - data[k];
    const dz = data[n + 2] - data[k + 2];
    if (Math.hypot(dx, dz) > 1e-3) heading = Math.atan2(-dx, -dz);
    data[k + 4] = Math.sin(heading / 2);
    data[k + 6] = Math.cos(heading / 2);
  }
  for (let i = 0; i < data.length; i++) if (!Number.isFinite(data[i])) return null;
  return data;
}

/** DEBUG: a lane leg of `world` from `t0` on the clock, one point every tenth of a second. Null if it could not be stored. */
export function laneFrom(world: WorldId, t0: number, points: readonly (readonly number[])[], level: number): LaneLeg | null {
  const data = samplesFrom(points, level, LANE_SAMPLES);
  if (!data || !(t0 >= 0)) return null;
  const leg: LaneLeg = { world, run: { value: t0, course: TOUR.epoch, rate: LANE_RATE, count: points.length, data } };
  const mark = tourMark(world);
  return encodeGhost(leg.run, mark.x, mark.z) === null ? null : leg;
}

/** DEBUG: a flight leg from `t0` on the clock, one point every half second. Null if it could not be stored. */
export function flightFrom(t0: number, points: readonly (readonly number[])[], level: number): FlightLeg | null {
  const data = samplesFrom(points, level, FLIGHT.samples);
  if (!data || !(t0 >= 0)) return null;
  const leg: FlightLeg = { t0, count: points.length, data };
  return packFlight(leg) === null ? null : leg;
}

/* ----------------------------------------------------------------- replay */

/** One kept leg as the replay walks them: in clock order. */
interface Span {
  t0: number;
  t1: number;
  lane: LaneLeg | null;
  flight: FlightLeg | null;
}

export interface TourGhostView {
  built: boolean;
  /** The ghost rover is drawn. */
  visible: boolean;
  /** Its light is drawn. */
  light: boolean;
  /** The kind of the kept leg the clock is in, and (a lane leg) its world. */
  kind: 'lane' | 'flight' | null;
  world: WorldId | null;
  /** Where the best run was at the clock last posed. */
  position: [number, number, number];
  /** Metres from the visitor to the best run while both fly; -1 otherwise. */
  range: number;
}

export interface TourGhost {
  /** The ghost to replay (null: none). Its legs are put in clock order. */
  keep(ghost: Readonly<KeptGhost> | null): void;
  /** Make the ghost rover and its light, tiny beside the rover for a few frames. False where there is no rover to copy. */
  build(): boolean;
  /** One frame of the warming: true while it lasts. */
  warming(): boolean;
  /** One frame of a running tour: where the best run was at `clock`, and what of it is drawn. */
  pose(clock: number, dt: number, elapsed: number): void;
  /** Not drawn from this instant (but for the frames it warms in). */
  hide(): void;
  /** The tour is over: put away at once, the warming with it. */
  rest(): void;
  /** Metres from the visitor to the best run while both fly; -1 otherwise. */
  readonly range: number;
  view(): TourGhostView;
  readonly draws: { calls: number; triangles: number };
  dispose(): void;
}

export function createTourGhost(ctx: GameContext): TourGhost {
  const calm = ctx.reducedMotion;
  const fadeSeconds = calm ? GHOST.calmFade : GHOST.fade;
  const strength = calm ? GHOST.calmStrength : 1;

  let ghost: THREE.Object3D | null = null;
  let light: THREE.Sprite | null = null;
  /** How much of the rover shows, as its shader reads it. A stand-in until it is built. */
  let fade: { value: number } = { value: 1 };
  let warmLeft = 0;
  let triangles = 0;

  let spans: Span[] = [];
  let cursor = 0;
  let lastClock = 0;
  /** The leg the ghost is in, or was last in. */
  let active: Span | null = null;
  /** Coming and going, 0 … 1, and what it is that comes and goes. */
  let level = 0;
  let meshOn = false;
  let lightOn = false;
  /** The light shows without the rover (seen from the ground): it keeps a size worth seeing. */
  let alone = false;
  let range = -1;

  /** The four samples round the clock, and the pose between them. */
  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();

  /** A flight leg `seconds` in: the place on a curve through the four samples round it, the attitude between the two either side. */
  const poseFlight = (leg: Readonly<FlightLeg>, seconds: number): void => {
    const data = leg.data;
    const last = leg.count - 1;
    const f = Math.min(Math.max(seconds, 0) * FLIGHT.rate, last);
    const i = Math.min(last - 1, Math.floor(f));
    const t = Math.min(1, f - i);
    const a = Math.max(0, i - 1) * STRIDE;
    const b = i * STRIDE;
    const c = (i + 1) * STRIDE;
    const d = Math.min(last, i + 2) * STRIDE;
    const t2 = t * t;
    const t3 = t2 * t;
    // Catmull-Rom: through b at 0 and c at 1, leaving each along the line between its neighbours.
    const wa = -0.5 * t3 + t2 - 0.5 * t;
    const wb = 1.5 * t3 - 2.5 * t2 + 1;
    const wc = -1.5 * t3 + 2 * t2 + 0.5 * t;
    const wd = 0.5 * t3 - 0.5 * t2;
    at.set(
      data[a] * wa + data[b] * wb + data[c] * wc + data[d] * wd,
      data[a + 1] * wa + data[b + 1] * wb + data[c + 1] * wc + data[d + 1] * wd,
      data[a + 2] * wa + data[b + 2] * wb + data[c + 2] * wc + data[d + 2] * wd,
    );
    const sign = data[b + 3] * data[c + 3] + data[b + 4] * data[c + 4] + data[b + 5] * data[c + 5] + data[b + 6] * data[c + 6] < 0 ? -1 : 1;
    turn
      .set(
        data[b + 3] + (data[c + 3] * sign - data[b + 3]) * t,
        data[b + 4] + (data[c + 4] * sign - data[b + 4]) * t,
        data[b + 5] + (data[c + 5] * sign - data[b + 5]) * t,
        data[b + 6] + (data[c + 6] * sign - data[b + 6]) * t,
      )
      .normalize();
  };

  /** Not drawn from this instant. (While it warms it is left to: `warming` puts it away when its frames are over, and the system calls that for as long as a tour is on.) */
  const hide = (): void => {
    level = 0;
    meshOn = false;
    lightOn = false;
    range = -1;
    if (warmLeft > 0) return;
    if (ghost) ghost.visible = false;
    if (light) light.visible = false;
  };

  /** The warming is over, whether its frames have run or not: both are put away at their own size. */
  const cool = (): void => {
    warmLeft = 0;
    if (ghost) {
      ghost.visible = false;
      ghost.scale.setScalar(1);
    }
    if (light) light.visible = false;
  };

  return {
    keep(kept) {
      spans = [];
      cursor = 0;
      lastClock = 0;
      active = null;
      hide();
      if (!kept) return;
      for (const lane of kept.lanes) spans.push({ t0: lane.run.value, t1: lane.run.value + (lane.run.count - 1) / lane.run.rate, lane, flight: null });
      for (const flight of kept.flights) spans.push({ t0: flight.t0, t1: flight.t0 + (flight.count - 1) / FLIGHT.rate, lane: null, flight });
      spans.sort((a, b) => a.t0 - b.t0);
    },

    build() {
      if (ghost) return true;
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover) return false;
      const made = rover.makeGhost(PALETTE.accent2);
      // Named as the tour's own (every other ghost of the rover is a 'rover-ghost' too): scripts/tour.mjs counts what the tour draws by name.
      made.name = 'tour-ghost';
      // Its place is wherever the best run was: nothing may leave it out for being far from a place.
      made.userData.selfCulled = true;
      fade = (made.userData.fade as { value: number } | undefined) ?? fade;
      fade.value = 1;
      made.scale.setScalar(WARM_SCALE);
      made.position.copy(rover.position);
      made.visible = true;
      const shell = made.children[1] as THREE.Mesh | undefined;
      const geometry = shell?.geometry;
      triangles = geometry ? (geometry.index ? geometry.index.count : (geometry.getAttribute('position')?.count ?? 0)) / 3 : 0;
      const lamp = makeHalo(PALETTE.accent2, 1, LIGHT.opacity);
      lamp.name = 'tour-ghost-light';
      lamp.userData.selfCulled = true;
      lamp.scale.setScalar(WARM_SCALE);
      lamp.position.copy(rover.position);
      lamp.visible = true;
      warmLeft = WARM_FRAMES;
      ctx.scene.add(made, lamp);
      ghost = made;
      light = lamp;
      return true;
    },

    warming() {
      if (!ghost || !light || warmLeft === 0) return false;
      if (--warmLeft === 0) {
        cool();
        return false;
      }
      const rover = ctx.rover as RoverSystem | undefined;
      if (rover) {
        ghost.position.copy(rover.position);
        light.position.copy(rover.position);
      }
      return true;
    },

    pose(clock, dt, elapsed) {
      const rover = ctx.rover as RoverSystem | undefined;
      if (!ghost || !light || !rover || warmLeft > 0) return;
      // The legs are in clock order and the clock runs forward: no search a frame. (Set back, it starts over.)
      if (clock < lastClock) cursor = 0;
      lastClock = clock;
      while (cursor < spans.length && spans[cursor].t1 < clock) cursor++;
      const span = cursor < spans.length && spans[cursor].t0 <= clock ? spans[cursor] : null;
      const flight = ctx.flight;
      const flying = flight?.way === 'rover';
      const allowed = ghostsShown() && !ctx.state.cinematic && !rover.stowed && flight?.phase == null;

      let wantMesh = false;
      let wantLight = false;
      let whole = 1;
      range = -1;
      if (span && allowed) {
        if (span !== active) {
          // Another leg, somewhere else: it comes up from nothing where it now is.
          active = span;
          level = 0;
        }
        const shown = ctx.worlds.shown;
        if (span.lane) {
          whole = poseRun(span.lane.run, clock - span.t0, at, turn);
          const mark = tourMark(span.lane.world);
          const off = Math.hypot(rover.position.x - mark.x, rover.position.z - mark.z);
          // Over a ring a flying rover's picture slides once it is `RING.rise` up: nothing on the lane is drawn from there.
          wantMesh = shown === span.lane.world && (flying ? off <= TOUR.dial.sightAir && !(ROLL.active && rover.position.y > RING.rise) : off <= TOUR.dial.sight);
        } else if (span.flight) {
          poseFlight(span.flight, clock - span.t0);
          if (flying) range = at.distanceTo(rover.position);
          // (A ring's picture of a climb is staged: a flight sample has no honest place in it.)
          if (!ROLL.active) {
            const cell = worldAt(at.x, at.z).id;
            if (flying) {
              wantMesh = shown === null || cell === shown;
              wantLight = wantMesh;
              alone = false;
            } else if (shown !== null && cell === shown) {
              const mark = tourMark(shown);
              wantLight = Math.hypot(rover.position.x - mark.x, rover.position.z - mark.z) <= TOUR.dial.sight;
              alone = true;
            }
          }
        }
        ghost.position.copy(at);
        ghost.quaternion.copy(turn);
      }

      const by = dt / fadeSeconds;
      if (wantMesh || wantLight) {
        meshOn = wantMesh;
        lightOn = wantLight;
        level = Math.min(1, level + by);
      } else {
        level = Math.max(0, level - by);
        if (level <= 0) {
          meshOn = false;
          lightOn = false;
        }
      }

      const gap = ghost.position.distanceTo(rover.position);
      const eye = ghost.position.distanceTo(ctx.camera.position);
      const near = smooth(GHOST.same[0], GHOST.same[1], gap) * (GHOST.nearFloor + (1 - GHOST.nearFloor) * smooth(GHOST.nearFrom, GHOST.nearTo, gap));
      const lens = smooth(GHOST.lensFrom, GHOST.lensTo, eye);
      const far = 1 - smooth(GHOST.farFrom, GHOST.farTo, eye);
      const shows = near * lens * far * level * whole * strength;
      fade.value = shows;
      ghost.visible = meshOn && shows >= UNSEEN;

      let size = 0;
      if (lightOn && eye < ctx.camera.far) {
        const across = alone ? Math.max(LIGHT.least, eye * LIGHT.across) : eye * LIGHT.across * smooth(LIGHT.from, LIGHT.whole, eye);
        size = across * level * strength * (calm ? 1 : 1 + LIGHT.twinkle * Math.sin(elapsed * LIGHT.beat));
      }
      light.visible = size > LIGHT.unseen;
      if (light.visible) {
        light.position.set(ghost.position.x, ghost.position.y + LIGHT_UP, ghost.position.z);
        light.scale.setScalar(size);
      }
    },

    hide,
    rest() {
      cool();
      hide();
    },

    get range() {
      return range;
    },

    view() {
      const span = active && lastClock >= active.t0 && lastClock <= active.t1 ? active : null;
      return {
        built: ghost !== null,
        visible: ghost !== null && ghost.visible && warmLeft === 0,
        light: light !== null && light.visible && warmLeft === 0,
        kind: span ? (span.lane ? 'lane' : 'flight') : null,
        world: span?.lane?.world ?? null,
        position: ghost ? [ghost.position.x, ghost.position.y, ghost.position.z] : [0, 0, 0],
        range,
      };
    },

    get draws() {
      // The rover's two passes and the light; the rover's shape twice and the light's two triangles.
      return { calls: ghost ? 3 : 0, triangles: ghost ? triangles * 2 + 2 : 0 };
    },

    dispose() {
      cool();
      hide();
      const made = ghost;
      ghost = null;
      if (made) (made.userData.dispose as (() => void) | undefined)?.();
      // (The halo's material and texture are the kit's: only the sprite goes.)
      light?.removeFromParent();
      light = null;
    },
  };
}

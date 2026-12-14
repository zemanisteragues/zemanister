/**
 * The recorder: the rover's pose through one run, keyed to the run's own clock.
 *
 * WHAT. Fifteen times a second of the RUN'S CLOCK (`ActivityRun.time`), not of the wall's:
 * sample `i` is the pose at clock `i / 15`, interpolated between the two fixed steps that
 * straddle that moment. So a ghost replayed against the clock of a later run stands exactly
 * where the rover stood at that reading, whatever was done to the clock on the way:
 *  - HELD AT ITS START (`time` under one fixed step: a clock that waits for a line): sample 0
 *    is rewritten on every step, so the run begins where the rover is when the clock lets go.
 *  - SET FORWARD by more than 2.5 steps at once (Venus's 4 s penalty for the lava): the gap
 *    is filled with the pose AFTER the jump (the rover was put on an islet in that same step),
 *    so the ghost stands there for those seconds, as the visitor did in effect.
 *  - SET BACK (a bonus): the samples after the new reading are dropped; they did not happen.
 *  - PAST 300 s: the buffer is full, `overflow` is set and the run leaves no ghost.
 *
 * WHY THE CLOCK. The two ghosts that came first (the circuit's, the canyon's) count their own
 * seconds, which is right for them: nothing moves their clocks. Of the six activities this
 * one serves, one adds seconds for a fall and all may be given a bonus one day.
 *
 * RULES. One `Float32Array((15 × 300 + 1) × 7)` (126 kB), allocated at the first `begin`, not
 * when the game is built: a visitor who never starts a race pays nothing. `step` allocates
 * nothing and never throws. No three, no game: numbers in, numbers out.
 *
 * DEBUG: `window.__zemanister.systems.ghosts.debug.recording` is `{ id, samples, clock,
 * overflow }` while a run is being recorded.
 */
import { GHOST } from '../../contract/ghost';
import { STRIDE, type GhostRun } from './codec';

/** Samples of the longest run that can become a ghost: one at the start and fifteen a second after. */
const CAPACITY = GHOST.rate * GHOST.seconds + 1;
/** A clock that moves on by more than this many fixed steps at once was set forward, not run. */
const JUMP_STEPS = 2.5;
/** Seconds: a clock that is a rounding error short of a sample's moment has reached it. */
const EPSILON = 1e-6;

export class GhostRecorder {
  private data: Float32Array | null = null;
  /** The pose and the clock of the last step. */
  private readonly last = new Float32Array(STRIDE);
  private clock = 0;
  private count = 0;
  /** The run outgrew the buffer: it cannot become a ghost. */
  overflow = false;

  /** Samples taken so far. */
  get samples(): number {
    return this.count;
  }

  /** The run's clock at the last step, seconds. */
  get time(): number {
    return this.clock;
  }

  /** A run begins: nothing is recorded yet. */
  begin(): void {
    this.data ??= new Float32Array(CAPACITY * STRIDE);
    this.count = 0;
    this.clock = 0;
    this.overflow = false;
  }

  /** Forget the run. */
  drop(): void {
    this.count = 0;
    this.clock = 0;
    this.overflow = false;
  }

  /**
   * One fixed step of a running run: `clock` is the run's own, `dt` the fixed step, the rest
   * the body's pose as it stands at that reading.
   */
  step(clock: number, dt: number, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number): void {
    const data = this.data;
    if (!data) return;
    const last = this.last;
    if (clock < dt || this.count === 0) {
      // At its start, or held there: the run begins where the rover stands now.
      data[0] = x;
      data[1] = y;
      data[2] = z;
      data[3] = qx;
      data[4] = qy;
      data[5] = qz;
      data[6] = qw;
      this.count = 1;
      this.overflow = false;
      // (A run that is first seen with seconds on its clock is filled up to them below, with this pose.)
      this.clock = clock < dt ? clock : 0;
      for (let j = 0; j < STRIDE; j++) last[j] = data[j];
      if (clock < dt) return;
    }
    let count = this.count;
    const rate = GHOST.rate;
    if (clock < this.clock) {
      // Set back: what was recorded after this reading did not happen.
      count = Math.min(count, Math.floor(clock * rate + EPSILON) + 1);
      this.overflow = false;
    }
    const span = clock - this.clock;
    // Set forward: there is no way between the two poses, only the one after.
    const whole = span <= 0 || span > JUMP_STEPS * dt;
    while (count / rate <= clock + EPSILON) {
      if (count >= CAPACITY) {
        this.overflow = true;
        break;
      }
      const t = whole ? 1 : Math.min(1, Math.max(0, (count / rate - this.clock) / span));
      const k = count * STRIDE;
      data[k] = last[0] + (x - last[0]) * t;
      data[k + 1] = last[1] + (y - last[1]) * t;
      data[k + 2] = last[2] + (z - last[2]) * t;
      // The short way round, then back to unit length.
      const sign = last[3] * qx + last[4] * qy + last[5] * qz + last[6] * qw < 0 ? -1 : 1;
      const ax = last[3] + (qx * sign - last[3]) * t;
      const ay = last[4] + (qy * sign - last[4]) * t;
      const az = last[5] + (qz * sign - last[5]) * t;
      const aw = last[6] + (qw * sign - last[6]) * t;
      const length = Math.hypot(ax, ay, az, aw) || 1;
      data[k + 3] = ax / length;
      data[k + 4] = ay / length;
      data[k + 5] = az / length;
      data[k + 6] = aw / length;
      count++;
    }
    this.count = count;
    this.clock = clock;
    last[0] = x;
    last[1] = y;
    last[2] = z;
    last[3] = qx;
    last[4] = qy;
    last[5] = qz;
    last[6] = qw;
  }

  /** Metres from where the run began (sample 0) to a point; Infinity before anything is recorded. */
  startTo(x: number, y: number, z: number): number {
    const data = this.data;
    if (!data || this.count === 0) return Infinity;
    return Math.hypot(data[0] - x, data[1] - y, data[2] - z);
  }

  /**
   * A copy of the run just recorded as a ghost worth `value`, thinned to at most 1,200 samples
   * (every `ceil(count / 1200)`th: a run of five minutes is kept at 3.75 a second). Null if it
   * did not fit the buffer, or was over before a second sample.
   */
  toRun(value: number, course: number): GhostRun | null {
    const data = this.data;
    if (!data || this.overflow || this.count < 2) return null;
    const skip = Math.ceil(this.count / GHOST.stored);
    const count = Math.floor((this.count - 1) / skip) + 1;
    if (count < 2) return null;
    const out = new Float32Array(count * STRIDE);
    for (let i = 0; i < count; i++) {
      const from = i * skip * STRIDE;
      const to = i * STRIDE;
      for (let j = 0; j < STRIDE; j++) out[to + j] = data[from + j];
    }
    return { value, course, rate: GHOST.rate / skip, count, data: out };
  }
}

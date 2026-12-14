/**
 * What the canyon run remembers between visits, under its own key: the best run as a ghost
 * (the rover's position and attitude sampled a few times a second) with its checkpoint times,
 * and the checkpoint times of the latest run for the board.
 *
 * The times themselves (best, last, plays) are the activities service's; a stored ghost only
 * counts while it belongs to exactly the record the service holds.
 */
import * as THREE from 'three';
import { ZONE } from './course';

const STORAGE_KEY = 'zemanister.canyon.v1';
/** Samples per second while recording. */
const RATE = 15;
/** x, y, z, heading, pitch. */
const STRIDE = 5;
/** Five minutes: a run slower than that is cancelled anyway. */
const CAPACITY = RATE * 300;
/** At most this many samples are stored; a longer run is stored at a lower rate. */
const STORED = 900;
const STORED_CHARS = 160_000;
/** No sample of a real run lies further than this from the trailhead, or higher or lower. */
const REACH = 420;
const CEILING = 60;

const [CX, CZ] = ZONE.center;

export interface GhostRun {
  /** Run time in seconds. */
  time: number;
  /** Samples per second in `data`. */
  rate: number;
  count: number;
  /** `count` × [x, y, z, heading, pitch], world space. */
  data: Float32Array;
}

const _euler = new THREE.Euler();

export class RunRecorder {
  private readonly data = new Float32Array(CAPACITY * STRIDE);
  private count = 0;
  private clock = 0;
  /** The run outgrew the buffer: it cannot become a ghost. */
  overflow = false;

  begin(position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    this.count = 0;
    this.clock = 0;
    this.overflow = false;
    this.push(position, quaternion);
  }

  step(dt: number, position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    this.clock += dt;
    while (this.clock >= 1 / RATE) {
      this.clock -= 1 / RATE;
      this.push(position, quaternion);
    }
  }

  private push(position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    if (this.count >= CAPACITY) {
      this.overflow = true;
      return;
    }
    _euler.setFromQuaternion(quaternion, 'YXZ');
    const i = this.count++ * STRIDE;
    this.data[i] = position.x;
    this.data[i + 1] = position.y;
    this.data[i + 2] = position.z;
    this.data[i + 3] = _euler.y;
    this.data[i + 4] = _euler.x;
  }

  /** A copy of the run just recorded, or null if it did not fit. */
  toRun(time: number): GhostRun | null {
    if (this.overflow || this.count < 2) return null;
    return { time, rate: RATE, count: this.count, data: this.data.slice(0, this.count * STRIDE) };
  }
}

const _yaw = new THREE.Quaternion();
const _pitch = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);

/** Put `object` where the ghost was `time` seconds into its run. Returns false once the run is over. */
export function poseGhost(run: GhostRun, time: number, object: THREE.Object3D): boolean {
  const f = Math.max(0, time) * run.rate;
  if (f > run.count - 1 + run.rate * 0.4) return false;
  const i = Math.min(run.count - 2, Math.floor(f));
  const t = Math.min(1, f - i);
  const a = i * STRIDE;
  const b = a + STRIDE;
  const d = run.data;
  object.position.set(d[a] + (d[b] - d[a]) * t, d[a + 1] + (d[b + 1] - d[a + 1]) * t, d[a + 2] + (d[b + 2] - d[a + 2]) * t);
  const turn = d[b + 3] - d[a + 3];
  // The short way round, so a heading that wraps past ±π does not spin the ghost.
  _yaw.setFromAxisAngle(UP, d[a + 3] + Math.atan2(Math.sin(turn), Math.cos(turn)) * t);
  _pitch.setFromAxisAngle(RIGHT, d[a + 4] + (d[b + 4] - d[a + 4]) * t);
  object.quaternion.copy(_yaw).multiply(_pitch);
  return true;
}

/** What is kept between visits. */
export interface CanyonMemory {
  /** The best run's ghost, and the clock at each checkpoint of it. */
  ghost: GhostRun | null;
  bestSplits: number[];
  /** The clock at each checkpoint of the latest finished run. */
  lastSplits: number[];
}

interface Stored {
  v: 1;
  /** Best run: time, rate, checkpoint times, samples (cm east, up, south of the trailhead; mrad heading and pitch). */
  t?: number;
  r?: number;
  s?: number[];
  d?: number[];
  /** Latest run: checkpoint times. */
  l?: number[];
}

const round3 = (value: number): number => Math.round(value * 1000) / 1000;
const times = (list: unknown): number[] =>
  Array.isArray(list) ? list.filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0).slice(0, 16) : [];

export function saveMemory(memory: CanyonMemory): void {
  const stored: Stored = { v: 1, l: memory.lastSplits.map(round3) };
  const run = memory.ghost;
  if (run) {
    const skip = Math.max(1, Math.ceil(run.count / STORED));
    const d: number[] = [];
    for (let i = 0; i < run.count; i += skip) {
      const k = i * STRIDE;
      d.push(
        Math.round((run.data[k] - CX) * 100),
        Math.round(run.data[k + 1] * 100),
        Math.round((run.data[k + 2] - CZ) * 100),
        Math.round(run.data[k + 3] * 1000),
        Math.round(run.data[k + 4] * 1000),
      );
    }
    stored.t = round3(run.time);
    stored.r = run.rate / skip;
    stored.d = d;
  }
  if (memory.bestSplits.length > 0) stored.s = memory.bestSplits.map(round3);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Private browsing or a full disk: the ghost lasts for this visit only, and an older one
    // must not come back as the ghost of this record.
    clearMemory();
  }
}

/**
 * What was stored, as far as it belongs to the record of `record` seconds (null: no record).
 * Anything that was not written by `saveMemory` for exactly that record is ignored.
 */
export function loadMemory(record: number | null): CanyonMemory {
  const memory: CanyonMemory = { ghost: null, bestSplits: [], lastSplits: [] };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw || raw.length > STORED_CHARS) return memory;
    const parsed = JSON.parse(raw) as Partial<Stored> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return memory;
    if (record === null) return memory;
    memory.lastSplits = times(parsed.l);
    const { t, r, d } = parsed;
    if (typeof t !== 'number' || Math.abs(t - record) > 0.002) return memory;
    memory.bestSplits = times(parsed.s);
    if (typeof r !== 'number' || !(r > 0) || r > RATE || !Array.isArray(d)) return memory;
    const count = Math.floor(d.length / STRIDE);
    // The samples must span the run: a short list would freeze the ghost part of the way.
    if (count < 2 || count > CAPACITY || Math.abs((count - 1) / r - t) > 1.5) return memory;
    const data = new Float32Array(count * STRIDE);
    const values: readonly unknown[] = d;
    const at = (index: number, unit: number): number => {
      const value = values[index];
      return typeof value === 'number' ? value / unit : Number.NaN;
    };
    for (let i = 0; i < count; i++) {
      const k = i * STRIDE;
      const u = at(k, 100);
      const y = at(k + 1, 100);
      const w = at(k + 2, 100);
      const heading = at(k + 3, 1000);
      const pitch = at(k + 4, 1000);
      // Written this way round so that NaN fails every test.
      if (!(Math.abs(u) < REACH && Math.abs(w) < REACH && Math.abs(y) < CEILING && Math.abs(heading) < 100 && Math.abs(pitch) < 4)) return memory;
      data[k] = CX + u;
      data[k + 1] = y;
      data[k + 2] = CZ + w;
      data[k + 3] = heading;
      data[k + 4] = pitch;
    }
    memory.ghost = { time: t, rate: r, count, data };
    return memory;
  } catch {
    return memory;
  }
}

export function clearMemory(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* see saveMemory */
  }
}

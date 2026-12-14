/**
 * The ghost of the best lap: the rover's position and heading sampled a few times a second into
 * a buffer that is allocated once, kept compactly in localStorage, and played back beside the
 * visitor on later laps.
 */
import * as THREE from 'three';
import { CX, CZ } from './layout';

const STORAGE_KEY = 'zemanister.circuit.ghost.v1';
/** Samples per second while recording. */
const RATE = 15;
/** x, y, z, heading. */
const STRIDE = 4;
/** Two minutes: a lap slower than that leaves no ghost. */
const CAPACITY = RATE * 120;
/** At most this many samples are stored; a longer lap is stored at half the rate. */
const STORED = 900;
/** A stored lap is about 10 KB, 30 at the very most: anything much longer was not written here. */
const STORED_CHARS = 100_000;
/** No sample of a real lap lies further than this from the middle of the disc, or higher. */
const REACH = 90;
const CEILING = 40;

export interface GhostLap {
  /** Lap time in seconds. */
  time: number;
  /** Samples per second in `data`. */
  rate: number;
  count: number;
  /** `count` × [x, y, z, heading], world space. */
  data: Float32Array;
  /** Clock at each sector gate, for the split deltas. */
  splits: number[];
}

export class LapRecorder {
  private readonly data = new Float32Array(CAPACITY * STRIDE);
  private count = 0;
  private clock = 0;
  /** The lap outgrew the buffer: it cannot become a ghost. */
  overflow = false;

  begin(x: number, y: number, z: number, heading: number): void {
    this.count = 0;
    this.clock = 0;
    this.overflow = false;
    this.push(x, y, z, heading);
  }

  step(dt: number, x: number, y: number, z: number, heading: number): void {
    this.clock += dt;
    // One sample for every interval that went by: after a standstill `dt` covers many of them,
    // and the ghost has to wait there as long as the rover did.
    while (this.clock >= 1 / RATE) {
      this.clock -= 1 / RATE;
      this.push(x, y, z, heading);
    }
  }

  private push(x: number, y: number, z: number, heading: number): void {
    if (this.count >= CAPACITY) {
      this.overflow = true;
      return;
    }
    const i = this.count++ * STRIDE;
    this.data[i] = x;
    this.data[i + 1] = y;
    this.data[i + 2] = z;
    this.data[i + 3] = heading;
  }

  /** A copy of the lap just recorded, or null if it did not fit. */
  toLap(time: number, splits: readonly number[]): GhostLap | null {
    if (this.overflow || this.count < 2) return null;
    return { time, rate: RATE, count: this.count, data: this.data.slice(0, this.count * STRIDE), splits: [...splits] };
  }
}

interface Stored {
  v: 1;
  t: number;
  r: number;
  s: number[];
  /** Per sample: centimetres east and up and south of the middle of the disc, heading in milliradians. */
  d: number[];
}

export function saveGhost(lap: GhostLap): void {
  const skip = lap.count > STORED ? 2 : 1;
  const d: number[] = [];
  for (let i = 0; i < lap.count; i += skip) {
    const k = i * STRIDE;
    d.push(Math.round((lap.data[k] - CX) * 100), Math.round(lap.data[k + 1] * 100), Math.round((lap.data[k + 2] - CZ) * 100), Math.round(lap.data[k + 3] * 1000));
  }
  const stored: Stored = { v: 1, t: Math.round(lap.time * 1000) / 1000, r: lap.rate / skip, s: lap.splits.map((t) => Math.round(t * 1000) / 1000), d };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Private browsing or a full disk: the ghost lasts for this visit only, and the lap stored
    // before it must not come back as the ghost of this record.
    clearGhost();
  }
}

/**
 * The stored ghost of the record lap of `record` seconds, or null. Anything that is not a lap
 * written by `saveGhost` for exactly that record (corrupt, oversized, left over from an older
 * record) is ignored.
 */
export function loadGhost(record: number): GhostLap | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw || raw.length > STORED_CHARS) return null;
    const parsed = JSON.parse(raw) as Partial<Stored> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1 || !Array.isArray(parsed.d) || !Array.isArray(parsed.s)) return null;
    const { t, r, d, s } = parsed;
    if (typeof t !== 'number' || typeof r !== 'number' || !(t > 0) || !(r > 0) || r > RATE) return null;
    if (Math.abs(t - record) > 0.002) return null;
    const count = Math.floor(d.length / STRIDE);
    // The samples must span the lap: a short list would freeze the ghost part of the way round.
    if (count < 2 || count > CAPACITY || Math.abs((count - 1) / r - t) > 1) return null;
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
      const v = at(k + 2, 100);
      const heading = at(k + 3, 1000);
      // Written this way round so that NaN fails every test.
      if (!(Math.abs(u) < REACH && Math.abs(v) < REACH && Math.abs(y) < CEILING && Math.abs(heading) < 100)) return null;
      data[k] = CX + u;
      data[k + 1] = y;
      data[k + 2] = CZ + v;
      data[k + 3] = heading;
    }
    return { time: t, rate: r, count, data, splits: s.filter((value): value is number => typeof value === 'number' && Number.isFinite(value)) };
  } catch {
    return null;
  }
}

export function clearGhost(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* see saveGhost */
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** Put `object` where the ghost was `time` seconds into its lap. Returns false once the lap is over. */
export function poseGhost(lap: GhostLap, time: number, object: THREE.Object3D): boolean {
  const f = Math.max(0, time) * lap.rate;
  if (f > lap.count - 1 + lap.rate * 0.4) return false;
  const i = Math.min(lap.count - 2, Math.floor(f));
  const t = Math.min(1, f - i);
  const a = i * STRIDE;
  const b = a + STRIDE;
  const d = lap.data;
  object.position.set(d[a] + (d[b] - d[a]) * t, d[a + 1] + (d[b + 1] - d[a + 1]) * t, d[a + 2] + (d[b + 2] - d[a + 2]) * t);
  const turn = d[b + 3] - d[a + 3];
  // The short way round, so a heading that wraps past ±π does not spin the ghost.
  object.quaternion.setFromAxisAngle(UP, d[a + 3] + Math.atan2(Math.sin(turn), Math.cos(turn)) * t);
  return true;
}

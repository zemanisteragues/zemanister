/**
 * A kept run, in memory and as the text it is stored as.
 *
 * WHAT. In memory a ghost is a `GhostRun`: its result, the stamp of the course it was driven
 * on, and the rover's pose a few times a second (x, y, z and a quaternion, scene coordinates).
 * In the browser's storage it is one line of JSON (`StoredGhost`, src/contract/ghost.ts):
 * `{"v":1,"e":1,"c":1,"t":31.42,"n":450,"r":15,"d":"<base64>"}`, where `d` is seven
 * little-endian int16 a sample, written through a DataView: x, y and z in centimetres from the
 * centre of the activity's world (y from the level of its discs), then the quaternion × 32767.
 * At most 1,200 samples: 16,800 bytes, 22,400 characters of base64.
 *
 * WHY int16 and base64. A run of five minutes as a list of numbers was 160,000 characters in
 * the canyon's own store; six of them would be most of what a browser allows a site. A
 * centimetre is finer than anyone can see on a hologram, and no world reaches 327 m from its
 * centre (the widest is 255 m, and a run ends 15 m past the radius).
 *
 * RULES. Nothing here throws: `encodeGhost` answers null for a run that does not fit the
 * format (a point further than an int16 of centimetres from the centre, a count outside
 * 2 … 1200), and `decodeGhost` answers null for anything that `encodeGhost` did not write for
 * exactly this course and this tuning of the rover:
 *   over 30,000 characters; not JSON; `v` not 1; another `e` (GHOST.epoch) or `c` (the
 *   activity's `ghost.course`); `t` not finite; `n` not a whole number in 2 … 1200; `r` outside
 *   0 … 15; a run longer than 301 s (`(n − 1) / r`); `d` not exactly `4 × ceil(n × 14 / 3)`
 *   characters, or not base64; a quaternion whose length is outside 0.9 … 1.1.
 * It imports the contract and nothing else: no three, no game.
 *
 * DEBUG: none of its own. `window.__zemanister.systems.ghosts.debug.kept(id)` shows what was
 * decoded (samples, rate, seconds, course, characters), and `plant` writes through here.
 */
import { GHOST, type StoredGhost } from '../../contract/ghost';

/** Numbers a sample: x, y, z, then the quaternion x, y, z, w. */
export const STRIDE = 7;
/** Bytes a sample as it is stored: seven int16. */
const BYTES = STRIDE * 2;
/** The largest int16: a coordinate in centimetres, and a quaternion's 1. */
const INT16 = 32767;
/** Bytes turned into text at a time: `String.fromCharCode` takes its bytes as arguments, and an engine allows only so many. */
const CHUNK = 8192;

/** A run as it is replayed. */
export interface GhostRun {
  /** What the run earned, as its activity counts it: seconds, or a score. */
  value: number;
  /** The course stamp of the activity when it was driven (`ActivityDef.ghost.course`). */
  course: number;
  /** Samples a second. */
  rate: number;
  count: number;
  /** `count` × [x, y, z, qx, qy, qz, qw], scene coordinates. Sample `i` is the pose at clock `i / rate`. */
  data: Float32Array;
}

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * The run as the text that is stored, about the centre (cx, cz) of its world. Null if it does
 * not fit the format; never throws.
 */
export function encodeGhost(run: GhostRun, cx: number, cz: number): string | null {
  const n = run.count;
  if (!Number.isInteger(n) || n < 2 || n > GHOST.stored || !Number.isFinite(run.value)) return null;
  if (!(run.rate > 0 && run.rate <= GHOST.rate) || run.data.length < n * STRIDE) return null;
  const bytes = new Uint8Array(n * BYTES);
  const view = new DataView(bytes.buffer);
  const data = run.data;
  for (let i = 0; i < n; i++) {
    const k = i * STRIDE;
    const o = i * BYTES;
    const x = Math.round((data[k] - cx) / GHOST.quantum);
    const y = Math.round(data[k + 1] / GHOST.quantum);
    const z = Math.round((data[k + 2] - cz) / GHOST.quantum);
    // Written this way round so that NaN fails it.
    if (!(Math.abs(x) <= INT16 && Math.abs(y) <= INT16 && Math.abs(z) <= INT16)) return null;
    view.setInt16(o, x, true);
    view.setInt16(o + 2, y, true);
    view.setInt16(o + 4, z, true);
    for (let j = 3; j < STRIDE; j++) {
      const q = data[k + j];
      if (!(Math.abs(q) <= 1.1)) return null;
      view.setInt16(o + j * 2, Math.round(Math.min(1, Math.max(-1, q)) * INT16), true);
    }
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  let d: string;
  try {
    d = btoa(binary);
  } catch {
    return null;
  }
  const stored: StoredGhost = { v: 1, e: GHOST.epoch, c: run.course, t: round3(run.value), n, r: run.rate, d };
  return JSON.stringify(stored);
}

/**
 * What `encodeGhost` wrote for a run on course `course` of a world centred on (cx, cz). Null
 * for anything else (see RULES above); never throws.
 */
export function decodeGhost(raw: string, course: number, cx: number, cz: number): GhostRun | null {
  if (raw.length > GHOST.maxChars) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const { v, e, c, t, n, r, d } = parsed as Partial<Record<keyof StoredGhost, unknown>>;
    if (v !== 1 || e !== GHOST.epoch || c !== course) return null;
    if (typeof t !== 'number' || !Number.isFinite(t)) return null;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 2 || n > GHOST.stored) return null;
    if (typeof r !== 'number' || !(r > 0 && r <= GHOST.rate)) return null;
    if ((n - 1) / r > GHOST.seconds + 1) return null;
    if (typeof d !== 'string' || d.length !== 4 * Math.ceil((n * BYTES) / 3)) return null;
    const binary = atob(d);
    if (binary.length !== n * BYTES) return null;
    const bytes = new Uint8Array(n * BYTES);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    const view = new DataView(bytes.buffer);
    const data = new Float32Array(n * STRIDE);
    for (let i = 0; i < n; i++) {
      const k = i * STRIDE;
      const o = i * BYTES;
      data[k] = cx + view.getInt16(o, true) * GHOST.quantum;
      data[k + 1] = view.getInt16(o + 2, true) * GHOST.quantum;
      data[k + 2] = cz + view.getInt16(o + 4, true) * GHOST.quantum;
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
    return { value: t, course, rate: r, count: n, data };
  } catch {
    // Not JSON, or `d` not base64.
    return null;
  }
}

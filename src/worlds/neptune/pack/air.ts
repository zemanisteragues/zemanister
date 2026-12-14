/**
 * The air over Gale Pier, as numbers: how much of the gale reaches a point (the lee of the
 * wall, the calm wedge behind each fin, the Whistle's shield) and where the gust is.
 *
 * Pure functions of the course's measures and of one clock, with no objects made: the rover's
 * push samples them every physics step, the streaks and the lamps every frame.
 */
import { FIN, FINS, GALE, GATE, GROVE, GUST, HEAD, LEE, VILLAGE, WALL, WHISTLE } from '../course';

const smooth = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Metres over which a wedge's calm gives way to the gale at its sides. */
const WEDGE_EDGE = 1.4;

/**
 * How far inside a calm wedge (x, z) lies, 0 (out in the gale) … 1 (well inside): the wedge
 * starts `half` wide round `x0` at `z0` and narrows to a point at `tipX`, `length` metres
 * downwind.
 */
function inWedge(x: number, z: number, x0: number, z0: number, half: number, length: number, tipX = x0): number {
  const down = z - z0;
  if (down < -0.4 || down > length) return 0;
  const along = Math.max(0, down) / length;
  const inside = half * (1 - along) - Math.abs(x - (x0 + (tipX - x0) * along));
  if (inside <= 0) return 0;
  return Math.min(1, inside / WEDGE_EDGE);
}

/** Where the Whistle's shield stands (the chord between its two ends), and half its width. */
export const shieldZ = (): number => HEAD.z - WHISTLE.shield.radius * Math.cos((WHISTLE.shield.sweep * Math.PI) / 180);
export const shieldHalf = (): number => WHISTLE.shield.radius * Math.sin((WHISTLE.shield.sweep * Math.PI) / 180);

/** The fin whose calm wedge (x, z) lies in, or -1. */
export function wedgeAt(x: number, z: number): number {
  for (let i = 0; i < FINS.length; i++) {
    if (inWedge(x, z, FINS[i].x, FINS[i].z, FIN.half, FIN.wedge, FINS[i].tipX) > 0.5) return i;
  }
  return -1;
}

/** Share of the gale that reaches (x, z), `GALE.wedge` … 1. */
export function exposure(x: number, z: number): number {
  // South of the gate: the Lee's yard, the village deck and the grove.
  if (z > LEE.z - LEE.radius - 2) {
    if (Math.hypot(x - LEE.x, z - LEE.z) <= WALL.radius + 0.5) {
      // Calm behind the wall, but for the draught that comes in through the gate.
      if (Math.abs(x - GATE.x) < GATE.half) return GALE.lee + (1 - GALE.lee) * smooth(GATE.z + 9, GATE.z - 1, z);
      return GALE.lee;
    }
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.radius + 1) return GALE.lee;
    // The grove stands past the wall's end: enough wind left to fly its streamers.
    if (Math.hypot(x - GROVE.x, z - GROVE.z) < GROVE.radius + 1) return GALE.grove;
    // Windward of the wall the gale is whole; behind the yard it is not.
    return z < LEE.z ? 1 : GALE.lee;
  }
  let calm = 0;
  for (let i = 0; i < FINS.length; i++) {
    const fin = FINS[i];
    if (z < fin.z - 0.4 || z > fin.z + FIN.wedge) continue;
    calm = Math.max(calm, inWedge(x, z, fin.x, fin.z, FIN.half, FIN.wedge, fin.tipX));
  }
  // The foot of the Whistle, behind its shield: the shield's width at first, then a wedge.
  if (z < HEAD.z + WHISTLE.wedge) {
    const half = shieldHalf();
    if (z > HEAD.z + WHISTLE.calm) calm = Math.max(calm, inWedge(x, z, HEAD.x, HEAD.z + WHISTLE.calm, half, WHISTLE.wedge - WHISTLE.calm));
    else if (z > shieldZ() - 0.4) calm = Math.max(calm, Math.min(1, Math.max(0, half - Math.abs(x - HEAD.x)) / WEDGE_EDGE));
  }
  return 1 - (1 - GALE.wedge) * calm;
}

/** The gusts' clock: seconds into the cycle that began with the Whistle's last call. */
export interface GustClock {
  phase: number;
}

/** Seconds since the gust's front passed `z`; negative before it has. */
export function sinceFront(clock: GustClock, z: number): number {
  return clock.phase - GUST.warning - Math.max(0, z - GUST.from) / GUST.front;
}

/** Strength of the gust at `z` now, 0 … 1. */
export function gustAt(clock: GustClock, z: number): number {
  const t = sinceFront(clock, z);
  if (t <= 0 || t >= GUST.length) return 0;
  if (t < GUST.rise) return t / GUST.rise;
  if (t > GUST.length - GUST.fade) return (GUST.length - t) / GUST.fade;
  return 1;
}

/** Where the front is now (scene z), or null while none is on its way down the pier. */
export function frontZ(clock: GustClock): number | null {
  const t = clock.phase - GUST.warning;
  return t < 0 ? null : GUST.from + t * GUST.front;
}

/** Speed of the air at (x, z) now, m/s towards +Z. */
export function windAt(clock: GustClock, x: number, z: number): number {
  return exposure(x, z) * (GALE.speed + GALE.gust * gustAt(clock, z));
}

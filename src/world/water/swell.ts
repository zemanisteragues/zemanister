/**
 * The swell: a few slow, low waves crossing every body of water.
 *
 * One list of waves feeds both the surface shader (as generated GLSL) and `swellHeight`, so
 * whatever rides the water in JavaScript rises and falls with the surface that is drawn. A
 * body's look scales the height and slows or quickens the clock; the waves themselves are the
 * same everywhere.
 */

interface Wave {
  /** Unit direction of travel on the ground plane. */
  dx: number;
  dz: number;
  /** Radians per metre and per second. */
  k: number;
  omega: number;
  amp: number;
  phase: number;
}

const TAU = Math.PI * 2;

function wave(bearingDeg: number, length: number, period: number, amp: number, phase: number): Wave {
  const bearing = (bearingDeg * Math.PI) / 180;
  return { dx: Math.sin(bearing), dz: -Math.cos(bearing), k: TAU / length, omega: TAU / period, amp, phase };
}

/** Low gravity makes for long, lazy waves: a few centimetres high, seconds apart. */
const WAVES: readonly Wave[] = [
  wave(35, 11, 7, 0.055, 0),
  wave(-62, 6.3, 4.6, 0.034, 1.3),
  wave(170, 3.6, 3.1, 0.017, 4.1),
];

/** The most the swell can lift or drop the surface, metres, before a look scales it. */
export const SWELL_MAX = WAVES.reduce((sum, w) => sum + w.amp, 0);

/** Time the surface is drawn at; the water system advances it once a frame (never, with reduced motion). */
export const swellClock = { time: 0 };

/** Height of the unscaled swell above the still level at (x, z), at time `t`. */
export function swellHeight(x: number, z: number, t: number): number {
  let height = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const w = WAVES[i];
    height += w.amp * Math.sin((w.dx * x + w.dz * z) * w.k + w.omega * t + w.phase);
  }
  return height;
}

/** Height of the unscaled swell at (x, z), at the time on `swellClock`. */
export function swellAt(x: number, z: number): number {
  return swellHeight(x, z, swellClock.time);
}

// Keep phase aligned with physics even on worlds thousands of metres from the origin.
const f = (value: number): string => value.toFixed(9);
const vector = (w: Wave): string => `vec2(${f(w.dx * w.k)}, ${f(w.dz * w.k)})`;
const phase = (w: Wave): string => `dot(p, ${vector(w)}) + ${f(w.omega)} * t + ${f(w.phase)}`;

/** Height in the vertex stage and its analytic gradient for shading between distant grid points. */
export const SWELL_GLSL = /* glsl */ `
float zemanisterSwell(vec2 p, float t) {
  return ${WAVES.map((w) => `${f(w.amp)} * sin(${phase(w)})`).join('\n    + ')};
}
vec2 zemanisterSlope(vec2 p, float t) {
  return ${WAVES.map((w) => `${vector(w)} * ${f(w.amp)} * cos(${phase(w)})`).join('\n    + ')};
}
`;

/**
 * One bay of Hangar Row: an open dock in hull panels with the project's colour on its
 * threshold, stripes and lights, and a big screen carried above the roof where it can be read
 * over anything parked in front.
 *
 * Local frame as in the kit: origin on the ground at the middle of the dock floor, opening
 * towards -Z. Only the width varies with the number of projects; heights stay put, so the
 * canopy always clears the rover.
 */
import type * as THREE from 'three';
import { C } from './tones';
import { HALF_PI } from './sculpt';
import type { Stage } from './sculpt';

export interface DockOptions {
  /** Outer width, metres. */
  width: number;
  accent: string;
  screenWidth: number;
  screenHeight: number;
}

/** Shared dimensions (metres) other builders line up with. */
export const DOCK = {
  /** Threshold and back of the floor, along local Z. */
  front: -2.6,
  back: 2.4,
  /** Top of the walls, underside of the canopy. */
  wall: 4.4,
  /** Bottom edge of the screen. */
  screenBase: 5.25,
  /** Wall thickness. */
  skin: 0.4,
} as const;

/** The screen leans forward this much (radians) so it faces someone on the ground. */
const TILT = -0.1;

/**
 * Sculpt a dock at the stage's current origin. Returns where its screen surface goes: a matrix
 * whose XY plane is the screen (facing local -Z), centred on it.
 */
export function buildDock(stage: Stage, o: DockOptions): THREE.Matrix4 {
  const { paint: s, glow: g, solids } = stage;
  const t = DOCK.skin;
  const H = DOCK.wall;
  const hw = o.width / 2;
  const inner = o.width - 2 * t;
  const sw = o.screenWidth;
  const sh = o.screenHeight;

  // Floor and threshold.
  s.box(inner, 0.06, 5, C.floor, { p: [0, 0.03, -0.1] });
  const tiles = Math.max(4, Math.round(inner / 0.75));
  const tile = inner / tiles;
  for (let i = 0; i < tiles; i++) {
    s.box(tile, 0.07, 0.5, i % 2 === 0 ? o.accent : C.trim, { p: [-inner / 2 + (i + 0.5) * tile, 0.035, -2.35] });
  }

  // Back wall with its dressing.
  s.box(o.width, H, t, C.hull, { p: [0, H / 2, 2.2] });
  s.box(inner, 1, 0.06, C.shade, { p: [0, 0.5, 1.98] });
  s.box(inner - 0.5, 0.42, 0.06, o.accent, { p: [0, 3.25, 1.98] });
  s.box(inner - 0.5, 0.1, 0.06, C.trim, { p: [0, 2.94, 1.98] });
  s.box(o.width - 1.6, 0.5, 0.05, o.accent, { p: [0, 3.25, 2.42] });
  solids.push({ kind: 'hull', points: s.corners(o.width, H, t, { p: [0, H / 2, 2.2] }) });

  // Side walls: full height at the back, sloping down to a bumper at the threshold.
  const cheek: [number, number][] = [[-2.4, 0], [2.6, 0], [2.6, 1.5], [0.7, H], [-2.4, H]];
  for (const side of [-1, 1]) {
    const x = side * (hw - t / 2);
    s.prism(cheek, t, C.hull, { p: [x, 0, 0], r: [0, HALF_PI, 0] });
    s.beam([x, 1.52, -2.62], [x, H + 0.02, -0.7], t + 0.14, 0.16, C.trim);
    s.box(t + 0.05, 0.34, 5, o.accent, { p: [x, 1, -0.1] });
    s.box(t + 0.05, 0.08, 5, C.trim, { p: [x, 0.76, -0.1] });
    s.box(t + 0.2, 1.62, 0.3, C.trim, { p: [x, 0.81, -2.6] });
    s.box(t + 0.16, H + 0.1, 0.5, C.trim, { p: [x, (H + 0.1) / 2, 2.2] });
    g.gain = 1.7;
    g.box(0.24, 0.12, 0.24, o.accent, { p: [x, 1.69, -2.6] });
    const hull: number[] = [];
    for (const [zo, y] of cheek) for (const dx of [-t / 2, t / 2]) hull.push(x + dx, y, -zo);
    solids.push({ kind: 'hull', points: s.points(hull) });
  }

  // Canopy over the back of the dock, lit from underneath.
  s.box(o.width + 0.3, 0.3, 3.3, C.trim, { p: [0, H + 0.15, 0.95] });
  s.box(o.width + 0.34, 0.14, 0.14, C.hull, { p: [0, H + 0.2, -0.7] });
  solids.push({ kind: 'hull', points: s.corners(o.width + 0.3, 0.3, 3.3, { p: [0, H + 0.15, 0.95] }) });
  g.gain = 1.7;
  g.box(inner - 0.6, 0.08, 0.1, o.accent, { p: [0, H - 0.05, -0.62] });
  g.gain = 1.5;
  for (const side of [-1, 1]) g.box(0.16, 0.05, 1.6, C.yellow, { p: [side * inner * 0.27, H - 0.03, 0.95] });

  // Screen: two masts off the roof, a hull casing and a lit border in the bay's colour.
  const yc = DOCK.screenBase + sh / 2;
  const top = H + 0.3;
  for (const side of [-1, 1]) {
    const x = side * sw * 0.3;
    s.box(0.34, yc - top, 0.34, C.trim, { p: [x, (yc + top) / 2, 2.05] });
    s.beam([x, top, 0.2], [x, DOCK.screenBase + 0.2, 1.75], 0.13, 0.13, C.trimLight);
    s.box(0.6, 0.14, 0.6, C.hull, { p: [x, top + 0.07, 2.05] });
  }
  const frame = { p: [0, yc, 1.75], r: [TILT, 0, 0] } as const;
  s.push(frame);
  g.push(frame);
  s.box(sw + 0.5, sh + 0.5, 0.3, C.hull);
  s.box(sw + 0.16, sh + 0.16, 0.05, C.trim, { p: [0, 0, -0.165] });
  s.box(sw * 0.9, sh * 0.76, 0.08, C.shade, { p: [0, 0, 0.18] });
  for (const dy of [-1, 1]) s.box(sw + 0.3, 0.16, 0.1, C.trim, { p: [0, dy * sh * 0.28, 0.2] });
  g.gain = 1.7;
  g.box(sw + 0.26, 0.07, 0.04, o.accent, { p: [0, sh / 2 + 0.1, -0.19] });
  g.box(sw + 0.26, 0.07, 0.04, o.accent, { p: [0, -sh / 2 - 0.1, -0.19] });
  for (const side of [-1, 1]) g.box(0.07, sh + 0.26, 0.04, o.accent, { p: [side * (sw / 2 + 0.1), 0, -0.19] });
  // Down-lights on stalks over the top edge, like the kit billboard.
  const hoods = Math.max(2, Math.round(sw / 2.4));
  const edge = sh / 2 + 0.25;
  for (let i = 0; i < hoods; i++) {
    const x = -sw / 2 + ((i + 0.5) * sw) / hoods;
    s.beam([x, edge - 0.05, -0.02], [x, edge + 0.3, -0.52], 0.06, 0.06, C.trimLight);
    s.box(0.46, 0.08, 0.26, C.hull, { p: [x, edge + 0.32, -0.58] });
    g.gain = 1.8;
    g.box(0.36, 0.03, 0.17, C.yellow, { p: [x, edge + 0.265, -0.58] });
  }
  solids.push({ kind: 'hull', points: s.corners(sw + 0.5, sh + 0.5, 0.3) });
  const screen = s.matrix({ p: [0, 0, -0.2] });
  s.pop();
  g.pop();
  g.gain = 1;
  return screen;
}

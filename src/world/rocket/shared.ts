/**
 * What every part of the Moon lander's module agrees on: its measurements, its detail level
 * and the small helpers the models are sculpted with. (The folder and the ROCKET_ names are
 * kept: the launch complex, the ports and the checks are cut to them.)
 *
 * WHY. The model (model.ts), its moving parts (rocket.ts), what is solid of it (colliders.ts)
 * and its flames (plume.ts) must agree to the centimetre, and the Mars ship's builder borrows
 * the lamps, the flames and the loose things from here. The lander's own measures are LANDER
 * (src/worlds/rocket.ts); what LANDER does not hold and only this module needs is CABIN.
 *
 * Frames. The lander's origin is the centre of its pad on the ground, +Y up, and the boarding
 * ramp comes down towards +Z. A section's origin is the centre of its base. The hull is a
 * sixteen-sided prism with a flat facet facing +Z; facet `i` is centred `i * STEP` round from
 * +Z towards +X (0 south, 4 east, 8 north, 12 west). A bearing is an angle measured the same way.
 *
 * RULES. No maker and no vehicle is named in any string or identifier here. Every number of
 * CABIN is reckoned from LANDER and from the rover's size, not driven.
 *
 * DEBUG: none of its own (the lander's is its `ShipDebug`: rocket.ts).
 */
import * as THREE from 'three';
import { LANDER, ROCKET, type RocketStageId } from '../../config';
import { HoloMaterial } from '../materials';
import { Sculpt } from '../props';
import type { GameContext } from '../../types';

export type V3 = readonly [number, number, number];

export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;

export const SIDES = 16;
export const STEP = TAU / SIDES;
/** Radius of the hull at its corners, and at the middle of a facet. */
export const R: number = ROCKET.radius;
export const APOTHEM = R * Math.cos(Math.PI / SIDES);

/** Height of the base of each section above the pad, bottom first, and of the whole stack. */
export const STAGE_BASE: readonly number[] = ROCKET.stages.map((_, i) =>
  ROCKET.stages.slice(0, i).reduce((sum, stage) => sum + stage.height, 0),
);
export const STACK_HEIGHT = ROCKET.stages.reduce((sum, stage) => sum + stage.height, 0);

export function stageIndex(id: RocketStageId): number {
  return ROCKET.stages.findIndex((stage) => stage.id === id);
}

/** The legs stand on the diagonals, so each door has its side of the hull to itself. */
export const LEG_ANGLES: readonly number[] = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];

/** The cabin's inner wall: its radius at the corners, and at the middle of a facet. */
export const INNER: number = LANDER.inner;
export const INNER_APOTHEM = INNER * Math.cos(Math.PI / SIDES);

/**
 * Half the bearing the mating doorway takes of a sixteen-sided ring of corner radius `r`: where
 * the plane LANDER.mate.halfWidth off the centre line cuts that ring on its north side. (The
 * doorway is wider than the three facets left out for it, so the facets beside them are cut
 * short: by 11 cm of the outer skin, by 27 cm of the inner wall.)
 */
export function mateHalfAngle(r: number): number {
  const apothem = r * Math.cos(Math.PI / SIDES);
  const half = r * Math.sin(Math.PI / SIDES);
  // From due north round towards the east: the first facet the plane crosses.
  for (let i = SIDES / 2; i > SIDES / 4; i--) {
    const a = i * STEP;
    const u = (LANDER.mate.halfWidth - Math.sin(a) * apothem) / Math.cos(a);
    if (Math.abs(u) <= half) return Math.PI - (a + Math.atan(u / apothem));
  }
  return HALF_PI;
}

/**
 * Measurements of the bottom section that LANDER does not hold, in metres above the pad. The
 * models, the solids and the anchors are all built from these and from LANDER.
 */
export const CABIN = {
  /** Underside of the hull: the thrust plate the three bells hang from. */
  bottom: 0.8,
  /** Hull facets left out for the ramp's doorway (south) and for the mating hatch (north). */
  doorFacets: [15, 0, 1] as readonly number[],
  mateFacets: [7, 8, 9] as readonly number[],
  /**
   * The ramp's portal: flat-fronted at LANDER.portal, let into the +Z side of the hull from
   * `back`, `halfWidth` across with its cheeks, and as tall as the raised ramp, which is the
   * outer hatch and lies against its face (1.1 + 4 = 5.1 m up).
   */
  portal: { halfWidth: 1.95, back: 2.3, top: 5.12 },
  /**
   * The mating portal, the same on the -Z side. `shutter`: how far from the axis its shutter
   * stands, which is where the doorway's sides leave the hull's outer skin (2.5 m).
   * `travel`: how far the shutter slides up, the height of the doorway.
   */
  mate: {
    halfWidth: 2.1,
    back: 2.15,
    top: 4.5,
    shutter: LANDER.mate.halfWidth / Math.tan(mateHalfAngle(R)),
    travel: LANDER.mate.top - LANDER.floor,
  },
  /** The ramp's thickness, and the frame it keeps either side of its glass (a pane as wide as the ramp would cut it in two). */
  ramp: { thickness: 0.14, frame: 0.14 },
  /** What the mating shutter keeps of itself either side of its glass. */
  shutterFrame: 0.2,
  /** The three bells under the floor: the plane the exhaust leaves from, the ring their axes stand on, their radius there. */
  nozzle: { y: 0.3, ring: 1, radius: 0.5 },
  leg: {
    /** Where a leg leaves the hull: distance from the axis, and height. */
    ring: 3.2,
    y: 3.6,
    /** The share of the strut that is the fixed sleeve; the rod below slides `stroke` metres up into it. */
    sleeve: 0.72,
    stroke: 0.4,
    padHeight: 0.14,
  },
  /** The facets the four side windows are centred on. */
  windowFacets: [3, 5, 11, 13] as readonly number[],
  /** The consoles on the east and west walls: across, tall, deep. Slim enough for the chase view to take them for furniture (core/camera/occlusion.ts: 0.4 m). */
  console: { width: 0.76, height: 0.9, depth: 0.45 },
  /** Where the one loose crate lies on the cabin floor: by the west console, clear of the lane between the doors. */
  crate: { x: -1.82, z: -1.23 },
} as const;

/** Angle of the lowered ramp below level (16.0 degrees), and where its foot meets the ground (distance from the axis: 7.20 m, LANDER.ramp.foot). */
export const RAMP_SLOPE = Math.asin(LANDER.floor / LANDER.ramp.length);
export const RAMP_FOOT_Z = LANDER.portal + LANDER.ramp.length * Math.cos(RAMP_SLOPE);

/** How far the ramp has swung down from upright at `t` (0 raised, the outer hatch; 1 down on the ground), radians. The picture and the solid turn by the same. */
export function rampAngle(t: number): number {
  return smooth(t) * (HALF_PI + RAMP_SLOPE);
}

/** How far the mating shutter has slid up at `t` (0 shut, 1 open), metres. The picture and the solid rise by the same. */
export function shutterLift(t: number): number {
  return smooth(t) * CABIN.mate.travel;
}

/** A leg's strut from the hull down to its foot: its length (3.9 m) and its splay from straight down (27.5 degrees). */
export const LEG_LENGTH = Math.hypot(LANDER.feet - CABIN.leg.ring, CABIN.leg.y - CABIN.leg.padHeight);
export const LEG_SPLAY = Math.atan2(LANDER.feet - CABIN.leg.ring, CABIN.leg.y - CABIN.leg.padHeight);

/** The three bells, in the lander's own plan: what the flames and the model are both laid out from. */
export const LANDER_NOZZLES: readonly { x: number; z: number; radius: number }[] = [60, 180, 300].map((degrees) => {
  const a = (degrees * Math.PI) / 180;
  return { x: Math.sin(a) * CABIN.nozzle.ring, z: Math.cos(a) * CABIN.nozzle.ring, radius: CABIN.nozzle.radius };
});

const OUTER_HALF = R * Math.sin(Math.PI / SIDES);
/**
 * Half the bearing a side window takes of the hull. Its jambs are cut along rays from the
 * axis, LANDER.window.width apart measured round the outer skin: a window wider than a facet
 * (1.21 m) takes its own facet whole and a strip of each neighbour.
 */
export const WINDOW_HALF_ANGLE =
  LANDER.window.width / 2 <= OUTER_HALF
    ? Math.atan(LANDER.window.width / 2 / APOTHEM)
    : STEP - Math.atan(Math.max(0, 2 * OUTER_HALF - LANDER.window.width / 2) / APOTHEM);
/** A side window's flat pane, half way through the wall: its distance from the axis and half its width. */
export const WINDOW_PANE_DEPTH = (APOTHEM + INNER_APOTHEM) / 2;
export const WINDOW_PANE_HALF = WINDOW_PANE_DEPTH * Math.tan(WINDOW_HALF_ANGLE);
/** Half the width of the glass in the ramp and in the mating shutter: LANDER.pane's, less the frame each has to keep. */
export const RAMP_PANE_HALF = Math.min(LANDER.pane.halfWidth, LANDER.ramp.halfWidth - CABIN.ramp.frame);
export const SHUTTER_PANE_HALF = Math.min(LANDER.pane.halfWidth, LANDER.mate.halfWidth - CABIN.shutterFrame);

/** A point `r` out from the axis at angle `a` (from +Z towards +X) and height `y`. */
export function around(a: number, r: number, y: number): V3 {
  return [Math.sin(a) * r, y, Math.cos(a) * r];
}

/* ------------------------------------------------------------------ detail */

const KIT = {
  /** 0 low, 1 medium, 2 high: picks optional trim. The hull keeps its sixteen sides throughout. */
  lod: 2 as 0 | 1 | 2,
  reducedMotion:
    typeof window !== 'undefined' &&
    (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      new URLSearchParams(window.location.search).get('motion') === 'reduced'),
};

/** Take detail level and motion preference from the game. Every factory that is given `ctx` calls this. */
export function configureRocket(ctx: GameContext): void {
  const detail = ctx.quality.settings.detail;
  KIT.lod = detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0;
  KIT.reducedMotion = ctx.reducedMotion;
}

export function rocketLod(): 0 | 1 | 2 {
  return KIT.lod;
}

export function rocketReducedMotion(): boolean {
  return KIT.reducedMotion;
}

/* --------------------------------------------------------------- materials */

let lampMaterial: THREE.MeshBasicMaterial | null = null;

/**
 * The one material of every steady light on the lander, its tower and the Mars ship: unlit,
 * with the colour (HDR, so it blooms) carried per vertex, so lamps of several colours are one
 * draw call.
 */
export function lampPaint(): THREE.MeshBasicMaterial {
  if (!lampMaterial) lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  return lampMaterial;
}

export function disposeLampPaint(): void {
  lampMaterial?.dispose();
  lampMaterial = null;
}

let haloMap: THREE.CanvasTexture | null = null;

/** Soft round sprite texture for the halos of the blinking lights. */
export function haloTexture(): THREE.CanvasTexture {
  if (haloMap) return haloMap;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  haloMap = new THREE.CanvasTexture(canvas);
  return haloMap;
}

export function disposeHaloTexture(): void {
  haloMap?.dispose();
  haloMap = null;
}

let glassMaterial: HoloMaterial | null = null;

/**
 * The one material of every pane of glass: additive (the kit's hologram program), with the
 * tint carried per vertex, so a pane is faint across its middle and brighter along its frame.
 * A window is a hole: this is only the sheen on it.
 */
export function glassPaint(): HoloMaterial {
  if (!glassMaterial) {
    glassMaterial = new HoloMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Additive and unsorted, so both faces go in one draw call.
      forceSinglePass: true,
      toneMapped: false,
    });
  }
  return glassMaterial;
}

export function disposeGlassPaint(): void {
  glassMaterial?.dispose();
  glassMaterial = null;
}

/* ---------------------------------------------------------------- sculpting */

const WHITE = '#ffffff';
const _tint = new THREE.Color();

/**
 * Self-lit parts of several colours, merged into one geometry for `lampPaint`. `of` hands out
 * the sculpt of one colour and brightness; whatever colour a part is added with is ignored.
 */
export class Lamps {
  private readonly groups = new Map<string, { sculpt: Sculpt; color: string; gain: number }>();

  /** Above 1 the colour is HDR and blooms; below, it is a surface that is simply never dark. */
  of(color: string, gain = 1.6): Sculpt {
    const key = `${color}|${gain}`;
    let group = this.groups.get(key);
    if (!group) {
      group = { sculpt: new Sculpt(), color, gain };
      this.groups.set(key, group);
    }
    return group.sculpt;
  }

  build(): THREE.BufferGeometry {
    const out = new Sculpt();
    for (const { sculpt, color, gain } of this.groups.values()) {
      if (sculpt.triangles === 0) continue;
      const geometry = sculpt.build();
      const colors = geometry.getAttribute('color');
      _tint.set(color).multiplyScalar(gain);
      for (let i = 0; i < colors.count; i++) colors.setXYZ(i, _tint.r, _tint.g, _tint.b);
      out.merge(geometry);
      geometry.dispose();
    }
    return out.build();
  }
}

/** The colour to add lamp parts with (it is replaced when the lamps are built). */
export const LAMP = WHITE;

/** Warm white of the work lights in the cabin and on the tower. */
export const WORK_LIGHT = '#fff1dc';

/** A band of the hull's skin between two heights: open, sixteen-sided, optionally tapering. */
export function band(s: Sculpt, y0: number, y1: number, color: string, r = R, rTop = r): void {
  s.cyl(rTop, r, y1 - y0, SIDES, color, { p: [0, (y0 + y1) / 2, 0] }, true);
}

/**
 * The hull's skin facet by facet, for the stretches that are not a whole ring: `skip` leaves
 * facets out, `inside` turns the faces inwards, and `color` may choose per facet (null leaves
 * that facet out as well). (A wall with windows and doorways in it: `wall`, model.ts.)
 */
export function shell(
  s: Sculpt,
  r: number,
  y0: number,
  y1: number,
  color: string | ((facet: number) => string | null),
  skip: readonly number[] = [],
  inside = false,
): void {
  for (let i = 0; i < SIDES; i++) {
    if (skip.includes(i)) continue;
    const tint = typeof color === 'string' ? color : color(i);
    if (tint === null) continue;
    const a0 = (i - 0.5) * STEP;
    const a1 = (i + 0.5) * STEP;
    const p00 = around(a0, r, y0);
    const p10 = around(a1, r, y0);
    const p11 = around(a1, r, y1);
    const p01 = around(a0, r, y1);
    if (inside) s.quad(p10, p00, p01, p11, tint);
    else s.quad(p00, p10, p11, p01, tint);
  }
}

/** A sixteen-sided disc across the hull at height `y`, facing up or down, its corners on the hull's. */
export function cap(s: Sculpt, r: number, y: number, color: string, up: boolean): void {
  if (up) s.add(new THREE.CircleGeometry(r, SIDES, STEP / 2 - HALF_PI), color, { p: [0, y, 0], r: [-HALF_PI, 0, 0] });
  else s.add(new THREE.CircleGeometry(r, SIDES, HALF_PI - STEP / 2), color, { p: [0, y, 0], r: [HALF_PI, 0, 0] });
}

/** A flat panel lying against hull facet `i` at height `y`: `w` across, `h` tall, standing `d` proud. */
export function plate(s: Sculpt, i: number, y: number, w: number, h: number, d: number, color: string, r = APOTHEM): void {
  const a = i * STEP;
  s.box(w, h, d, color, { p: around(a, r + d / 2 - 0.01, y), r: [0, a, 0] });
}

export function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

export function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

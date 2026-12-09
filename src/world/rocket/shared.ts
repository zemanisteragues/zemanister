/**
 * What every part of the rocket module agrees on: its measurements, its detail level and the
 * two small helpers the models are sculpted with.
 *
 * Frames. The rocket's origin is the centre of its pad on the ground, +Y up, and the boarding
 * ramp comes down towards +Z. A section's origin is the centre of its base. The hull is a
 * sixteen-sided prism with a flat facet facing +Z; facet `i` is centred `i * STEP` round from
 * +Z towards +X.
 */
import * as THREE from 'three';
import { ROCKET, type RocketStageId } from '../../config';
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

/** The engine pods stand on the diagonals, so the ramp has the front to itself. */
export const POD_ANGLES: readonly number[] = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];

const LEG_DEPLOY = 0.56;
const LEG_HINGE_Y = 3.9;
const LEG_PAD_HEIGHT = 0.16;

/**
 * Measurements of the bottom section, in metres above the pad. The models, the colliders and
 * the anchors are all built from these.
 */
export const BAY = {
  /** Underside of the hull. */
  bottom: 0.42,
  /** The cargo bay's floor: what the rover stands on inside. */
  floor: 0.7,
  ceiling: 3.65,
  /** The doorway: a flat-fronted portal let into the +Z side of the hull, with the shutter at its inner end. */
  door: { halfWidth: 1.6, top: 3.4, z: 2.5, travel: 2.74 },
  portal: { halfWidth: 1.95, top: 3.8, back: 2.3, front: 3.35 },
  /** Hull facets left out for the portal. */
  doorFacets: [15, 0, 1] as readonly number[],
  /** The ramp is hinged on the portal's lip and is the outer hatch when raised. */
  ramp: { length: 2.9, halfWidth: 1.6, thickness: 0.14 },
  /** Engine pods: distance of their axes from the rocket's, their radius and their extent. */
  pod: { ring: 4.0, radius: 0.95, bottom: 1.2, top: 5.4, tip: 6.85 },
  /** The plane the exhaust leaves from, and the radius of a nozzle there. */
  nozzle: { y: 0.75, radius: 0.78 },
  leg: {
    /** The hinge on the outside of each pod. */
    hingeRing: 5.0,
    hingeY: LEG_HINGE_Y,
    /** Length of the fixed sleeve; the rod slides out of it. */
    sleeve: 2.7,
    /** Swing from straight down, folded and standing. */
    stow: 0.05,
    deploy: LEG_DEPLOY,
    /** How far the rod comes out when the leg stands: the foot pad then rests on the pad. */
    reach: (LEG_HINGE_Y - LEG_PAD_HEIGHT / 2) / Math.cos(LEG_DEPLOY) - 2.7,
    padRadius: 0.62,
    padHeight: LEG_PAD_HEIGHT,
  },
} as const;

/** Angle of the lowered ramp below level, and where its foot meets the ground (distance from the axis). */
export const RAMP_SLOPE = Math.asin(BAY.floor / BAY.ramp.length);
export const RAMP_FOOT_Z = BAY.portal.front + BAY.ramp.length * Math.cos(RAMP_SLOPE);
/** Distance of a standing leg's foot from the axis. */
export const LEG_FOOT_RING = BAY.leg.hingeRing + (BAY.leg.sleeve + BAY.leg.reach) * Math.sin(BAY.leg.deploy);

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
 * The one material of every steady light on the rocket and its tower: unlit, with the colour
 * (HDR, so it blooms) carried per vertex, so lamps of several colours are one draw call.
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

/** Warm white of the work lights in the bay and on the tower. */
export const WORK_LIGHT = '#fff1dc';

/** A band of the hull's skin between two heights: open, sixteen-sided, optionally tapering. */
export function band(s: Sculpt, y0: number, y1: number, color: string, r = R, rTop = r): void {
  s.cyl(rTop, r, y1 - y0, SIDES, color, { p: [0, (y0 + y1) / 2, 0] }, true);
}

/**
 * The hull's skin facet by facet, for the stretches that are not a whole ring: `skip` leaves
 * facets out (the doorway), `inside` turns the faces inwards (the walls of the bay), and
 * `color` may choose per facet (null leaves that facet out as well).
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

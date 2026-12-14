/**
 * What the rover wears, as data: the paint each world's stamp earns, the fittings that come
 * with a count of stamps (a pennant, bright lamps, a ring of lights, one per world), what the visitor
 * may choose, and what `RoverApi.wear` is handed.
 *
 * WHY. The rover's rig (src/vehicle), the system that holds the choice against the passport
 * (src/core/outfit.ts), the panel in the passport dialog and src/worlds/check.ts must agree on
 * these names and numbers before any of them exists; types.ts re-exports the types.
 *
 * RULES. A leaf module: one type import. A paint stands off its own world (see `LIVERIES`).
 * No word about the owner: a paint is named by its world. The pennant is a streamer of the
 * worlds' colours, never a flag of a country or a person. The numbers are reckoned, not driven.
 *
 * DEBUG: none of its own. The system that reads it has one
 * (`window.__zemanister.systems.outfit.debug`).
 */
import type { WorldId } from './ids';

/** What a vertex colour of the rover's model stands for (vehicle/mesh.ts tags every vertex; vehicle/outfit.ts repaints by tag). */
export const PAINT = { fixed: 0, hull: 1, shade: 2, accent: 3 } as const;
export type PaintRole = (typeof PAINT)[keyof typeof PAINT];
/** Left on a rover geometry as `geometry.userData.paint`: one role and one gain per vertex. */
export interface PaintTags { roles: Uint8Array; gains: Float32Array }

/** One paint: three '#rrggbb'. */
export interface Livery { hull: string; shade: string; accent: string }
/** The rover as it leaves the outpost: PALETTE.hull, hullShade and accent, as literals (a contract leaf imports nothing; src/worlds/check.ts fails if they drift). */
export const STOCK: Livery = { hull: '#f1eef9', shade: '#cfcae3', accent: '#ff7a3d' };
/**
 * The paint each world's stamp earns. A new world does not compile without one.
 * A PAINT STANDS OFF ITS OWN WORLD (src/worlds/check.ts holds every row to it): the hull has a
 * luminance contrast of 2 to 1 or more against that world's ground, groundDark and groundLight,
 * or is 0.45 or more apart from each as a colour; neither hull nor accent is one of the three.
 * The ground's own tone may be the shade. (The newest stamp repaints the rover on arrival: a
 * hull in the ground's colour would be a reward nobody can see.)
 */
export const LIVERIES: Readonly<Record<WorldId, Livery>> = {
  mercury: { hull: '#ffe2b4', shade: '#6b645c', accent: '#ff8a2a' }, // sunlit gold over its own grey
  venus: { hull: '#e6c878', shade: '#54433f', accent: '#ff6a1c' }, // sulphur over dark crust, lava
  earth: { hull: '#5fb0ff', shade: '#f2f6fa', accent: '#6aa554' }, // sky, cloud, grass (not the sea's own blue: it swims)
  moon: STOCK,
  wheel: { hull: '#e9ecef', shade: '#5c7f6b', accent: '#ffd27a' }, // pale hull plate over the meadow's green, the sunline's gold
  mars: { hull: '#f6e6d2', shade: '#b4674a', accent: '#35e0cf' }, // pale sand over rust, the base's teal
  ceres: { hull: '#eaf6ff', shade: '#565862', accent: '#4fa8ff' }, // ice over slate
  jupiter: { hull: '#f6ead0', shade: '#c08a54', accent: '#c2452a' }, // cream, a tan band, the red spot
  saturn: { hull: '#4a3418', shade: '#c9a25a', accent: '#fff6e0' }, // dark bronze on bright ice, gold
  uranus: { hull: '#0f5c66', shade: '#74aeb8', accent: '#7fe6dc' }, // deep teal on pale ice
  neptune: { hull: '#ffffff', shade: '#2f5fd0', accent: '#6f9cff' }, // white cap over deep blue
  pluto: { hull: '#ffd6a8', shade: '#8a5f52', accent: '#7fa6c8' }, // its port's pale gold over its own brown, ice blue
  blackhole: { hull: '#fff2dc', shade: '#6a3fa0', accent: '#ff9a3d' }, // the disc's warm white, its violet, its orange
};

export type Fitting = 'pennant' | 'lamps' | 'lights';
/** What the visitor wants (kept under zemanister.outfit.v1), never what is earned. `told`: the hint 'Change it in the passport' has been said. */
export interface OutfitChoice { paint: 'newest' | WorldId; pennant: boolean; lamps: boolean; lights: boolean; told: boolean }
/** What the rover wears: the choice held against the passport. */
export interface OutfitWorn { paint: WorldId; pennant: boolean; lamps: boolean; lights: boolean }

/** What `RoverApi.wear` is handed. */
export interface RoverOutfit {
  livery: Livery;
  /** Band colours, hoist first, each '#rrggbb': from one band to one per world; null: no pennant. */
  pennant: readonly string[] | null;
  lamps: boolean;
  /** One '#rrggbb' per light, one light per world; null: none. */
  lights: readonly string[] | null;
}
/** `RoverApi.outfit`: what is worn and how it is drawn right now. */
export interface RoverOutfitState {
  livery: Livery;
  /** 0 to 1; 1 at rest. */
  blend: number;
  /** Bands flown; 0: none. */
  bands: number;
  /** Where the pennant points, chassis axes, unit (+z astern, -y down). */
  fly: { x: number; y: number; z: number };
  lamps: boolean;
  /** 0, or one per world. */
  lights: number;
  /** The ring's turn, radians. */
  turn: number;
  /** Vertices rewritten on the last frame. */
  wrote: number;
}

export const OUTFIT = {
  pennantAt: 3, lampsAt: 6, lightsAt: 13, blend: 0.6,
  pennant: { spans: 13, span: 0.06, half: 0.13, tip: 0.025, gain: 0.9, hang: 2.2, aft: 0.8, pushAir: 0.6, follow: 9, calmFollow: 3, ripple: [0.012, 0.05], rippleSpeed: 10 },
  lamps: { bar: [0.92, 0.05, 0.03], strip: [0.014, 0.036, 0.5], gain: 2.4, tail: 1.6 },
  lights: { count: 13, radius: 0.26, size: 0.035, height: 0.47, gain: 2.2, spin: 0.42 },
} as const;

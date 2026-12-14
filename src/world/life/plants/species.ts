/**
 * A species of plant, as data plus a shape: what a world's builder writes, a few lines each.
 *
 *   const EMBER: PlantSpecies = {
 *     id: 'ember-tree',
 *     shape: coral({ height: 5, stem: { radius: 0.3, color: '#17131a' }, branch: { levels: 2, per: 3, spread: 0.7 },
 *                    tips: { kind: 'bulb', size: 0.28, color: '#ff8a3c', glow: 1.7 } }),
 *     size: [0.8, 1.3],
 *     where: { density: 0.5, clumps: { size: 60, cover: 0.5 } },
 *     touch: 'solid',
 *   };
 *
 * Everything else has a default that suits the shape's size.
 */
import type { SurfaceKind } from '../../../types';
import type { PlantShape } from './archetypes';

/**
 * What a plant does when the rover drives into it.
 *  - 'solid': a trunk. It has a collider while the rover is near, and the rover bumps it.
 *  - 'snap': it breaks with a small burst and stays broken for the visit.
 *  - 'bend': it gives way as the rover passes and springs back.
 */
export type PlantTouch = 'solid' | 'snap' | 'bend';

/** One plant stood by hand. */
export interface PlantSpot {
  x: number;
  z: number;
  /** Radians; default: by the species' `face`. */
  heading?: number;
  /** Default: the middle of the species' `size`. */
  size?: number;
  /**
   * Height of its root. Default: the ground there (and no plant where there is none). With `y`
   * it may hang over nothing: it is then built with the nearest cell that holds ground, which
   * must lie within two cells (96 m) of it.
   */
  y?: number;
}

/** Where a species grows, and how thickly. Every rule given must hold. */
export interface PlantWhere {
  /**
   * Plants per 100 square metres of the ground it may grow on: about 1 for trees, 4 to 9 for
   * small plants. No more than 44 (a lattice of 1.5 m) is ever grown.
   */
  density: number;
  /** In patches `size` metres across that cover `cover` (0 … 1) of the ground. Absent: everywhere. */
  clumps?: { size: number; cover: number };
  /** Metres it keeps from fenced ground (zone discs, roads, the pad, bare strips, edges, water). Default: its own radius plus one. */
  margin?: number;
  /** Only within [from, to] metres of water or lava; at most 12. */
  nearWater?: readonly [number, number];
  /** Only on ground this steep: [from, to] as rise over run. */
  slope?: readonly [number, number];
  /** Only within [from, to] metres of the edge of a road; at most 16. */
  alongRoads?: readonly [number, number];
  /**
   * Only on these landforms (a field world: by `LandformDef.id`) or decks (a world of decks: a
   * shape's id). With `edge` [inside, outside]: only in the band that reaches that many metres
   * in from their edge and that many out.
   */
  within?: readonly string[];
  edge?: readonly [number, number];
  /** Not on these landforms or decks (the plain an activity is played on). */
  outside?: readonly string[];
  /** Only on ground of these kinds ('sand': a beach). */
  surfaces?: readonly SurfaceKind[];
  /** Only between these distances from the world's centre, metres. */
  ring?: readonly [number, number];
  /** Only in craters: [from, to] in crater radii from a crater's centre (1 is its lip). */
  craters?: readonly [number, number];
  /** Any other rule. It must be a pure function of the point: the same answer every time. */
  only?(x: number, z: number): boolean;
}

export interface PlantSpecies {
  /** Unique among the species of one world. */
  id: string;
  /** Its name in the world's data (`WorldLifeDef.plants`), for the lab and the debug overlay. */
  name?: string;
  /** What it looks like: one of the kit's archetypes, or several combined. */
  shape: PlantShape;
  /** Each plant is the shape scaled by a number in this range. */
  size: readonly [number, number];
  /** How far a plant's height may differ from its width, 0 … 0.5. Default 0.12. */
  squash?: number;
  /** Colours a plant may be tinted with (they multiply the shape's own). Default: none. */
  tints?: readonly string[];
  /** Brightness differs from plant to plant by up to this share. Default 0.1. */
  vary?: number;

  /** Where it grows by itself. */
  where?: PlantWhere;
  /**
   * And, or instead: exactly here. For a row of planters along a pier or kelp rising past a
   * deck's edge. Spots are the pack's word: they are not fenced.
   */
  spots?: readonly PlantSpot[];

  touch: PlantTouch;
  /** 'snap': the speed, m/s, at which it breaks; slower, it only bends. Default 2.5. */
  snapSpeed?: number;
  /** How it gives way: it leans away, lifts its head, or folds shut. Default 'lean'. */
  give?: 'lean' | 'lift' | 'fold';
  /** How fast it comes back, per second: 6 is grass, 1 a slow frost puff. Default 5. */
  spring?: number;
  /** Seconds it stays as the rover left it before it comes back. Default 0 (lean), 1.6 (lift), 2.5 (fold). */
  hold?: number;

  /**
   * Which way its front (-Z of the shape) points: any way, downwind, at the world's centre,
   * away from it, or a fixed heading in radians. Default 'any'.
   */
  face?: 'any' | 'wind' | 'center' | 'away' | number;
  /** Radians of scatter round `face`. Default 0.2. */
  faceJitter?: number;
  /**
   * It leans: towards the world's centre or downwind, by `near` radians where it stands
   * `from` metres from the centre, `far` radians at `to` metres, and in between.
   */
  lean?: { toward: 'center' | 'wind'; near: number; far: number; from?: number; to?: number };
  /** 0 stands plumb, 1 stands square to the slope under it. Default 0 for trees, 0.5 for small plants. */
  follow?: number;

  /** Its motion in the wind; the defaults come from the shape. */
  sway?: {
    /** Metres the tips move. */
    amount?: number;
    /** Radians a second. */
    speed?: number;
    /** Share of the amount that is a steady lean downwind, 0 … 1. */
    bias?: number;
    /** How the motion divides: along the wind, across it, up and down. Default [1, 0.35, 0.1]. */
    mix?: readonly [number, number, number];
  };
  /** Its skin: rough paint by default; low roughness and some metalness read as ice and glass. `glow` scales its self-lit parts. */
  finish?: { roughness?: number; metalness?: number; glow?: number };
  /**
   * How finely it is drawn when near: 'full' for a tree (up to a couple of hundred triangles),
   * 'light' for a small plant (a few dozen). Default: 'full' from 1.6 m tall.
   */
  detail?: 'full' | 'light';
  /** Casts a shadow when near. Default: plants 1.5 m and taller. */
  shadow?: boolean;
  /** Also drawn in its simple form beyond the near distance. Default: plants 1 m and taller. */
  far?: boolean;
  /**
   * A plant's resting pose, 0 … 1, for the species that lift or fold: Mercury's blooms stand
   * shut where the light falls. Asked once per plant when its cell is built; pure.
   */
  pose?(x: number, z: number): number;
  /** Colour of what flies off when it snaps. Default: the shape's main colour. */
  burst?: string;
}

/** A species with every default filled in. */
export interface PlantKind {
  readonly species: PlantSpecies;
  readonly index: number;
  readonly salt: number;
  readonly shape: PlantShape;
  readonly touch: PlantTouch;
  readonly give: 'lean' | 'lift' | 'fold';
  readonly snapSpeed: number;
  readonly spring: number;
  readonly hold: number;
  readonly margin: number;
  readonly follow: number;
  readonly squash: number;
  readonly vary: number;
  readonly faceJitter: number;
  readonly shadow: boolean;
  readonly far: boolean;
  /** Largest size a plant of it takes. */
  readonly maxSize: number;
}

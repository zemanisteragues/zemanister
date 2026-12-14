/**
 * A people, as parameters: what one of them is made of, what it is coloured, how it moves and
 * how it takes the rover. The kit turns a `SpeciesDef` into a few instanced meshes (see
 * herd.ts) and gives every individual a life (see band.ts).
 *
 * Front is -Z, as for every prop of the kit. Lengths are metres unless they say "share".
 * Original designs only: nothing here may be made to resemble a character from a film, a
 * show or a game.
 */
import type { Sculpt } from '../../props';

/** The outline of the body, turned round its upright axis. */
export type BodyShape = 'blob' | 'capsule' | 'cone' | 'bell' | 'disc' | 'segmented';
/** What it stands, hangs or flies on. 'tether': one line down to a small anchor weight. */
export type LimbKind = 'none' | 'legs' | 'tentacles' | 'fins' | 'wings' | 'foot' | 'tether';
export type OrnamentKind = 'none' | 'antenna' | 'crest' | 'shell' | 'lantern' | 'scarf' | 'custom';
/**
 * How it gets about: 'waddle' rocks from foot to foot; 'hop' goes in arcs (as long as the
 * world's gravity makes them); 'glide' floats level a little above the ground; 'roll' turns
 * over like a wheel; 'slither' swings its nose from side to side, low; 'drift' hangs high
 * and sways like a kite.
 */
export type GaitKind = 'waddle' | 'hop' | 'glide' | 'roll' | 'slither' | 'drift';
/**
 * What it does when the rover comes near: 'wave' rocks and flaps at it, 'bob' bounces on the
 * spot, 'duck' shrinks down (into its burrow, if it stands at one), 'still' only turns to look.
 */
export type Reaction = 'wave' | 'bob' | 'duck' | 'still';

/** The colours of one people, resolved (every optional one filled in). */
export interface SpeciesColors {
  skin: string;
  belly: string;
  accent: string;
  limb: string;
  eye: string;
  pupil: string;
  glow: string;
}

/** What a custom part is sculpted with: the measures of the body and the people's colours. */
export interface PartKit {
  /** Height, width and depth of the body, metres. */
  readonly h: number;
  readonly w: number;
  readonly d: number;
  /** Half the body's width at a height (0 its underside … 1 its top), metres. */
  radiusAt(t: number): number;
  readonly c: SpeciesColors;
}

export interface SpeciesDef {
  /** Unique: '<world>:<name>' ('moon:burrower'). */
  id: string;
  /** What they are called, as in the world's `life.people.name`. */
  name: string;
  /** Height of the body, metres (limbs and ornament come on top). 0.6 … 2.4. */
  size: number;
  body: {
    shape: BodyShape;
    /** Width and depth as shares of the height. Default by shape; depth defaults to the width. */
    width?: number;
    depth?: number;
    /** 'segmented': how many (default 3), and `trail` true lays them out behind instead of stacking them. */
    segments?: number;
    trail?: boolean;
    /** A lighter patch on the front, as a share of the body's height. Default 0.5; 0 for none. */
    patch?: number;
  };
  colors: {
    skin: string;
    /** Ornament, markings, feet. */
    accent: string;
    /** Underside patch. Default: the skin, lighter. */
    belly?: string;
    /** Limbs. Default: the skin, darker. */
    limb?: string;
    eye?: string;
    pupil?: string;
    /** The one colour of everything of theirs that glows. Default: the accent. */
    glow?: string;
  };
  eyes: {
    /** 0 … 4. */
    count: number;
    /** Radius as a share of the body's height. Default 0.1. */
    size?: number;
    /** Length of the stalks, as a share of the height. Default 0: eyes sit on the body. */
    stalks?: number;
    /** How far up the body, 0 … 1. Default by shape. */
    height?: number;
    /** Half the angle between the outer eyes, radians. Default 0.42. */
    spread?: number;
    /** The pupils glow (seen from afar in the dark). Not together with a glowing ornament that sways. */
    glow?: boolean;
  };
  limbs: {
    kind: LimbKind;
    /** Legs 2, 4 or 6; tentacles 3 … 6; fins and wings 2. Default by kind. */
    count?: number;
    /** Metres. Default by kind, from the size. */
    length?: number;
    /** Thickness, metres. Default by kind. */
    width?: number;
    /** Legs: how far they stand out sideways, radians. Default 0.12. */
    splay?: number;
  };
  ornament: {
    kind: OrnamentKind;
    /** Metres: an antenna's height, a crest's, a shell's bulge, the lantern pole, the scarf's tail. Default from the size. */
    size?: number;
    /** It glows: the antenna's tip, the lantern. */
    glow?: boolean;
    /** How freely it swings, 0 (rigid: it is merged into the body) … 1. Default by kind. */
    sway?: number;
    /** How far it streams back when the being moves, radians at strolling speed. Default 0 (a scarf: 0.9). */
    trail?: number;
    /** 'custom': where it hangs on the body (metres, body space) and what it is. Sculpt it round its own origin. */
    mount?: readonly [number, number, number];
    build?(paint: Sculpt, glow: Sculpt, kit: PartKit): void;
  };
  gait: {
    kind: GaitKind;
    /** Strolling speed, m/s. Default by gait. */
    speed?: number;
    /** 'glide' and 'drift': metres above the ground. Default 0.35 and 1.6. */
    hover?: number;
    /** It walks sideways: its face stays square to its path. */
    sideways?: boolean;
    /** 'hop': height of a hop, metres. Default 0.45 of the size. */
    hop?: number;
  };
  manner?: {
    /** It notices the rover within this many metres. Default 22. */
    notice?: number;
    react?: Reaction;
  };
  /** More of the body than the parameters give: sculpted in body space (underside at y = 0), merged into it. */
  extra?(paint: Sculpt, glow: Sculpt, kit: PartKit): void;
}

/** Limits a def is clamped to, so a typo cannot produce a giant or a speck. */
export const SPECIES_LIMITS = { minSize: 0.5, maxSize: 2.6, maxLimbs: 8, maxEyes: 4 } as const;

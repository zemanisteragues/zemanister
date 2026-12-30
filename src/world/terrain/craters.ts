/**
 * The seeded crater list: where the bowls are, and the shape of one bowl.
 */
import { distanceToRoad, type RoadPath } from '../roads';
import { createRandom, smoothstep } from './noise';

export interface Crater {
  x: number;
  z: number;
  radius: number;
  /** Depth of the bowl below the surrounding ground. */
  depth: number;
  /** Height of the raised lip above the surrounding ground. */
  rim: number;
}

/** A crater changes the ground out to this many radii from its centre. */
export const CRATER_REACH = 2.1;

const ATTEMPTS = 80;
/** Radii of clear ground a crater keeps between its centre and anything it must not disturb. */
const CLEARANCE = 1.6;

/** What the bowls must keep clear of. Positions are the field's own (see field.ts). */
export interface CraterLayout {
  readonly discs: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  readonly roads: readonly RoadPath[];
  /** How far the flattening of discs and of roads reaches, so no crater bites into graded ground. */
  readonly discMargin: number;
  readonly roadMargin: number;
  /** Anything else that must stay whole: true if a bowl that needs `clear` metres may not be centred at (x, z). */
  readonly blocked?: (x: number, z: number, clear: number) => boolean;
}

export interface CraterField {
  /** The bowls are placed inside this radius of the field's centre. */
  readonly radius: number;
  /** How many are tried, and their radii. */
  readonly count: number;
  readonly minRadius: number;
  readonly maxRadius: number;
}

/**
 * Largest first, so the big bowls claim the open plains and the small ones fill in around
 * them. One seeded stream places them all, so the same seed, field and layout always give the
 * same list, and any change to the layout moves every bowl after the first one it touches.
 */
export function createCraters(seed: number, field: CraterField, layout: CraterLayout): Crater[] {
  const steps = placeCraters(seed, field, layout);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** `createCraters` in pieces: it yields after each bowl is placed, so the work can be spread over frames. */
export function* placeCraters(seed: number, field: CraterField, layout: CraterLayout): Generator<void, Crater[], void> {
  if (field.count === 0) return [];
  const random = createRandom(seed);
  const radii: number[] = [];
  for (let i = 0; i < field.count; i++) {
    // Skewed towards small: a couple of landmarks, a lot of pockmarks.
    radii.push(field.minRadius + (field.maxRadius - field.minRadius) * Math.pow(random(), 2.3));
  }
  radii.sort((a, b) => b - a);

  const craters: Crater[] = [];
  const inTheWay = checkLayout(layout);
  for (const radius of radii) {
    const clear = radius * CLEARANCE;
    const limit = field.radius - 5 - clear;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const distance = Math.sqrt(random()) * limit;
      const angle = random() * Math.PI * 2;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (inTheWay(x, z, clear) || crowded(x, z, clear, craters)) continue;
      const depth = radius * (0.27 - 0.007 * radius) * (0.85 + random() * 0.3);
      craters.push({ x, z, radius, depth, rim: depth * (0.24 + random() * 0.08) });
      break;
    }
    yield;
  }
  return craters;
}

/** The craters of a list that a layout leaves room for, in the same order. */
export function keepClear(craters: readonly Crater[], layout: CraterLayout): Crater[] {
  const inTheWay = checkLayout(layout);
  return craters.filter((crater) => !inTheWay(crater.x, crater.z, crater.radius * CLEARANCE));
}

/** Bound each sampled road once so only nearby candidates need to check every segment. */
function checkLayout(layout: CraterLayout): (x: number, z: number, clear: number) => boolean {
  const roads = layout.roads.map((road) => {
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const [x, z] of road.points) {
      x0 = Math.min(x0, x);
      z0 = Math.min(z0, z);
      x1 = Math.max(x1, x);
      z1 = Math.max(z1, z);
    }
    return { road, x0, z0, x1, z1, margin: road.width / 2 + layout.roadMargin };
  });
  return (x, z, clear) => {
    for (const disc of layout.discs) {
      if (Math.hypot(x - disc.x, z - disc.z) < disc.radius + layout.discMargin + clear) return true;
    }
    for (const box of roads) {
      const reach = box.margin + clear;
      if (x < box.x0 - reach || x > box.x1 + reach || z < box.z0 - reach || z > box.z1 + reach) continue;
      if (distanceToRoad(box.road, x, z) < reach) return true;
    }
    return layout.blocked ? layout.blocked(x, z, clear) : false;
  };
}

function crowded(x: number, z: number, clear: number, craters: readonly Crater[]): boolean {
  for (const other of craters) {
    if (Math.hypot(x - other.x, z - other.z) < clear + other.radius * CLEARANCE + 1) return true;
  }
  return false;
}

/**
 * Height offset of a crater at `t` = distance / radius: a parabolic bowl that meets a crisp
 * lip at t = 1, then an ejecta blanket thinning to nothing at CRATER_REACH.
 */
export function craterProfile(crater: Crater, t: number): number {
  if (t < 1) return -crater.depth + (crater.depth + crater.rim) * t * t;
  return crater.rim * Math.exp((1 - t) * 3.2) * (1 - smoothstep(1.5, CRATER_REACH, t));
}

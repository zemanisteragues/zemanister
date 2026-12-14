/**
 * The edges of Jupiter's decks, worked out from the world's data alone: where a kerb stands,
 * where the kerbs leave a gap, where a planter sits against them, where a rail runs along a
 * bridge. Pure (no engine, no three), because the plants read it when their species are
 * defined, long before the pack is built; the deck furniture reads the same lists, so moss
 * always grows in a planter and a planter always stands behind a kerb.
 *
 * Every deck is a disc. Its rim is cut into slots a kerb long, counted clockwise from north.
 * A slot is dropped where the floor goes on past the edge (a bridge, another deck).
 */
import { WORLDS } from '../../index';
import { onDeck } from '../../check';
import type { PlatformWorldDef } from '../../../contract/world';

/** Metres from one kerb to the next along the edge: a 3 m kerb and a hand's width. */
export const KERB_PITCH = 3.2;
/** A kerb's middle stands this far inside the edge. */
const KERB_INSET = 0.45;
/** Of every `GAP_EVERY` slots the last `GAP_SLOTS` are left open: the gaps in the kerbs. */
const GAP_EVERY = 8;
const GAP_SLOTS = 2;

export interface RimSlot {
  /** The deck it belongs to: a shape's id, or the port zone's. */
  deck: string;
  /** Its number round that deck, and the bearing of its middle, radians clockwise from north. */
  index: number;
  bearing: number;
  /** Unit vector pointing out over the edge. */
  outX: number;
  outZ: number;
  /** The point of the edge itself at its middle. */
  edgeX: number;
  edgeZ: number;
  /** Heading that turns a piece's front in over the deck. */
  heading: number;
  /** True for the slots the kerbs leave open. */
  gap: boolean;
}

export interface Disc {
  id: string;
  x: number;
  z: number;
  radius: number;
}

const world = (): PlatformWorldDef => WORLDS.jupiter as PlatformWorldDef;

/** Every deck that is a disc: the shapes, and the port's own disc. */
export function discs(): Disc[] {
  const def = world();
  const out: Disc[] = [];
  for (const zone of def.zones) out.push({ id: zone.id, x: zone.center[0], z: zone.center[1], radius: zone.radius });
  for (const shape of def.shapes) if (shape.kind === 'disc') out.push({ id: shape.id, x: shape.center[0], z: shape.center[1], radius: shape.radius });
  return out;
}

let slots: RimSlot[] | null = null;

/** Every slot of every deck's rim that has void beyond it. Worked out once. */
export function rimSlots(): readonly RimSlot[] {
  if (slots) return slots;
  const def = world();
  slots = [];
  for (const disc of discs()) {
    const count = Math.floor((2 * Math.PI * (disc.radius - KERB_INSET)) / KERB_PITCH);
    for (let index = 0; index < count; index++) {
      const bearing = ((index + 0.5) / count) * Math.PI * 2;
      const outX = Math.sin(bearing);
      const outZ = -Math.cos(bearing);
      const edgeX = disc.x + outX * disc.radius;
      const edgeZ = disc.z + outZ * disc.radius;
      // Open where the floor goes on past the edge, also a little to either side: a kerb's end
      // must not reach into a bridge's mouth.
      let free = true;
      for (const side of [-1.7, 0, 1.7]) {
        const x = edgeX + outX * 1.5 - outZ * side;
        const z = edgeZ + outZ * 1.5 + outX * side;
        if (onDeck(def, x, z)) free = false;
      }
      if (!free) continue;
      slots.push({ deck: disc.id, index, bearing, outX, outZ, edgeX, edgeZ, heading: Math.atan2(outX, outZ), gap: index % GAP_EVERY >= GAP_EVERY - GAP_SLOTS });
    }
  }
  return slots;
}

export interface Spot {
  x: number;
  z: number;
  heading: number;
}

/** The deck that is a balcony: it is railed all round, with no gap, and has no kerb. */
const RAILED = 'eye';

/** Where the kerbs stand: every slot that is not a gap. */
export function kerbSpots(): Spot[] {
  return rimSlots()
    .filter((slot) => !slot.gap && slot.deck !== RAILED)
    .map((slot) => ({ x: slot.edgeX - slot.outX * KERB_INSET, z: slot.edgeZ - slot.outZ * KERB_INSET, heading: slot.heading }));
}

/** The rail round the balcony's end: one in every slot. */
export function balconyRailSpots(): Spot[] {
  return rimSlots()
    .filter((slot) => slot.deck === RAILED)
    .map((slot) => ({ x: slot.edgeX - slot.outX * 0.3, z: slot.edgeZ - slot.outZ * 0.3, heading: slot.heading }));
}

/** Half the length and half the depth of a planter, and the height of the soil in it. */
export const PLANTER = { halfLength: 1.35, halfDepth: 0.5, soil: 0.4, inset: 1.32 } as const;

export interface PlanterSpot extends Spot {
  deck: string;
}

/**
 * Where the planters sit: against the inside of the third kerb of every run of six, and of
 * the fifth where the deck is large. None south of the pad (the port's lane and its view over
 * the edge stay open), none on the storm side of the Eye (that is what one drives there to see).
 */
export function planterSpots(): PlanterSpot[] {
  const def = world();
  const port = def.zones[0];
  const out: PlanterSpot[] = [];
  for (const slot of rimSlots()) {
    if (slot.gap) continue;
    const place = slot.index % GAP_EVERY;
    const large = slot.deck === 'main-deck' || slot.deck === port.id;
    if (!(place === 2 || (large && place === 4))) continue;
    const degrees = (slot.bearing * 180) / Math.PI;
    if (slot.deck === port.id && degrees > 140 && degrees < 220) continue;
    if (slot.deck === RAILED && (degrees < 80 || degrees > 280)) continue;
    out.push({ deck: slot.deck, x: slot.edgeX - slot.outX * PLANTER.inset, z: slot.edgeZ - slot.outZ * PLANTER.inset, heading: slot.heading });
  }
  return out;
}

export interface RailSpot extends Spot {
  road: string;
}

/**
 * Where the rails run along a bridge or the balcony: both sides, one every `pitch` metres,
 * between the points where the strip has left one deck and not yet reached the next.
 */
export function railSpots(pitch = 3.1): RailSpot[] {
  const def = world();
  const out: RailSpot[] = [];
  for (const road of def.roads) {
    const others: PlatformWorldDef = { ...def, roads: def.roads.filter((other) => other !== road) };
    const half = road.width / 2 - 0.3;
    for (let i = 0; i + 1 < road.points.length; i++) {
      const [ax, az] = road.points[i];
      const [bx, bz] = road.points[i + 1];
      const length = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / length;
      const uz = (bz - az) / length;
      const count = Math.floor(length / pitch);
      for (let n = 0; n < count; n++) {
        const along = ((n + 0.5) / count) * length;
        for (const side of [-1, 1]) {
          // The rail's own footprint, end to end, must hang over nothing but this strip.
          const x = ax + ux * along - uz * side * half;
          const z = az + uz * along + ux * side * half;
          let clear = true;
          for (const end of [-1.6, 0, 1.6]) if (onDeck(others, x + ux * end - uz * side * 0.9, z + uz * end + ux * side * 0.9)) clear = false;
          if (!clear) continue;
          // Its front looks in over the strip.
          out.push({ road: road.id, x, z, heading: Math.atan2(-uz * side, ux * side) });
        }
      }
    }
  }
  return out;
}

export interface Mouth extends Spot {
  road: string;
  /** Which end of the road it is at: the start of its points, or the end. */
  end: 'start' | 'end';
}

/**
 * A spot on each end of every bridge, `beyond` metres out over nothing from the deck it leaves
 * and facing along the bridge: where the name of what lies ahead is painted on the plating.
 */
export function roadMouths(beyond = 5.5): Mouth[] {
  const def = world();
  const out: Mouth[] = [];
  for (const road of def.roads) {
    const others: PlatformWorldDef = { ...def, roads: def.roads.filter((other) => other !== road) };
    for (const end of ['start', 'end'] as const) {
      const points = end === 'start' ? road.points : [...road.points].reverse();
      // Walk along the strip until it has left the deck it starts on.
      let left = -1;
      let walked = 0;
      for (let i = 0; i + 1 < points.length && left < 0; i++) {
        const [ax, az] = points[i];
        const [bx, bz] = points[i + 1];
        const length = Math.hypot(bx - ax, bz - az);
        for (let d = 0; d <= length; d += 0.5) {
          if (onDeck(others, ax + ((bx - ax) * d) / length, az + ((bz - az) * d) / length)) continue;
          left = walked + d;
          break;
        }
        walked += length;
      }
      if (left < 0) continue;
      // The same walk again, to the point `beyond` past that.
      let remaining = left + beyond;
      for (let i = 0; i + 1 < points.length; i++) {
        const [ax, az] = points[i];
        const [bx, bz] = points[i + 1];
        const length = Math.hypot(bx - ax, bz - az);
        if (remaining > length && i + 2 < points.length) {
          remaining -= length;
          continue;
        }
        const t = Math.min(1, remaining / length);
        out.push({ road: road.id, end, x: ax + (bx - ax) * t, z: az + (bz - az) * t, heading: Math.atan2(-(bx - ax), -(bz - az)) });
        break;
      }
    }
  }
  return out;
}

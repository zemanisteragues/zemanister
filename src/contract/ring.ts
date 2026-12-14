/**
 * The ring: a world that is a strip of land rolled up into a wheel and driven on from inside
 * (the Wheel), as numbers and as the arithmetic of its roll: how long, how wide and how far
 * round it is, where the rover is carried from one end to the other, what keeps clear of the
 * two ends, how the picture rolls the strip, and how a craft leaves it.
 *
 * WHY. The world as it STANDS is flat: a strip long along z (north is -z), with the ground,
 * the colliders and every lookup those of the strip. The PICTURE rolls it round an axis that
 * runs east-west, `radius` over the roll's centre (render/bend.ts, slot 5 of the bend's
 * uniform). `length` is exactly two pi `radius`, so a vertex and its image one length on are
 * drawn at the same point: the far side closes by arithmetic, and a rover carried by one
 * length changes nothing on screen. Whatever judges a thing by where it is drawn, or measures
 * near an end, must use the same arithmetic as the shader: the core system (src/core/ring.ts),
 * the rover's carry, the camera rig, the far-cull, the stream, the scatter, the plants, the
 * map, the trips between worlds and the checks on the worlds' data all read it from here.
 *
 * RULES. A leaf module: one type import. `ROLL` is WRITTEN by src/core/ring.ts, once a frame,
 * and whether there is a roll at all, its centre and its column by nobody else. The three
 * numbers that are SUNK's (`floor`, `slide`, `middle`) are written as well by the one module
 * that writes SUNK (world/space/handover.ts), where it places a rolled ring's group: its turn
 * is before the rig's and core/ring.ts's after, and the rig keeps the lens by them. Everyone else
 * reads it. The functions are pure but for reading `ROLL`, and allocate
 * nothing: a result of more than one number goes into an `out` the caller keeps. Off a ring
 * each answers what a flat world would (`ringNear` gives `z` back, `ringRiseAt` 0). `length`
 * is a whole number of EDGE.lattice steps (worlds/check.ts holds it, and the radius, the
 * margins and the spin against the world's data). The shader's level half-width is `flat`
 * here and `level` in GLSL, which keeps `flat` for itself. Reckoned, not driven.
 *
 * DEBUG: none of its own. The system that writes `ROLL` has one
 * (`window.__zemanister.systems.ring.debug`).
 */
import type { WorldId } from './ids';

export const RING = {
  world: 'wheel' as WorldId,
  /** EDGE.lattice; once round in steps and metres; length / 2 pi; wall to wall; solid ground and walls past each end (the lens trails 33 m: what is SEEN there is the other end). */
  lattice: 3.4375, steps: 220, length: 756.25, radius: 756.25 / (2 * Math.PI), width: 82.5, margin: 41.25,
  /** Carried this far past an end; found `slack` further out, it was put there. Within `clear` of an end nothing solid; within `stand` nothing the lens's probe avoids (groves, cabins, gates, lamp posts); within `herd` no band's home. */
  hold: 3, slack: 8, clear: 12, stand: 40, herd: 150,
  /** Nothing within `flat` metres of the roll's centre along the ring is rolled (whole from four times that). Within `pad[0]` metres of the pad's z the centre IS the pad's z and the column `craft`; both ease to the rover's z and `flat` by `pad[1]` (M3). */
  flat: 4, craft: 20, pad: [12, 40],
  /** The stream builds round the rover's image within this of an end. */
  mirror: 210,
  /** Radians a second; the floor moves north. */
  spin: 0.2,
  /** The lens is kept this far over the drawn floor and inside the bore. */
  lens: 1.5,
  /** The walls' colliders reach this high over the floor. */
  wall: 38,
  /** Leaving: a craft rises `rise` metres towards the axis, then the ring draws away westward `out` metres for each metre more (`ringAway`). */
  rise: 86, out: 1.5,
  /** A rover that flies itself is kept within `band` metres of the strip's middle line from `draught` metres over the floor (the funnel's arm in world/flight/solo.ts); below that the walls hold it. */
  band: 30, draught: 30,
} as const;

/**
 * The roll as it stands. WRITTEN by src/core/ring.ts, once a frame; `active` false and the rest at rest wherever no ring is on show.
 * `centre`: scene z. `floor`, `slide`: SUNK's y and z (a world sunk under a ship). `middle`: scene x of the strip's middle line as drawn (the world's centre x plus SUNK's x).
 * Those three are written too by world/space/handover.ts where it places a ring that is rolled: see the header's RULES.
 */
export const ROLL = { active: false, centre: 0, flat: 4, floor: 0, slide: 0, middle: 0 };

export function ringOf(world: { readonly id: WorldId }): typeof RING | null { return world.id === RING.world ? RING : null; }
export function ringLength(world: { readonly id: WorldId }): number { return world.id === RING.world ? RING.length : 0; }
export function ringImage(world: { readonly id: WorldId; readonly center: readonly [number, number] }, x: number, z: number, out: { x: number; z: number }): boolean {
  if (world.id !== RING.world) return false;
  out.x = x;
  out.z = z - Math.sign(z - world.center[1]) * RING.length;
  return true;
}
/** `z` moved by whole lengths to its image nearest `ref`, while a ring is in the picture; `z` itself otherwise. */
export function ringNear(z: number, ref: number): number { return ROLL.active ? z - RING.length * Math.round((z - ref) / RING.length) : z; }
/** The shader's weight: how much of the roll a point `along` metres from the centre takes, 0 … 1. */
export function ringShare(along: number, flat: number): number {
  const near = along - RING.length * Math.round(along / RING.length);
  const t = Math.min(1, Math.max(0, (Math.abs(near) - flat) / (3 * flat)));
  return t * t * (3 - 2 * t);
}
/** Where the picture draws the point (y, z) of the scene: the shader's arithmetic, from ROLL. */
export function ringMap(y: number, z: number, out: { y: number; z: number }): void {
  const R = RING.radius;
  const h = y - ROLL.floor;
  const s = z - ROLL.centre;
  const near = s - RING.length * Math.round(s / RING.length);
  const w = ringShare(s, ROLL.flat);
  const a = s / R;
  out.y = y + w * (R - h) * (1 - Math.cos(a));
  out.z = ROLL.centre + near + w * ((R - h) * Math.sin(a) - near);
}
/** Metres the drawn floor stands over the flat one `d` metres along the ring from the centre, as drawn. */
export function ringRise(d: number): number {
  const R = RING.radius;
  const reach = Math.min(Math.abs(d), 0.9 * R);
  return R - Math.sqrt(R * R - reach * reach);
}
/** The same at a place of the world as the terrain names it (x, z): 0 off a ring. For the rig's `ground`. */
export function ringRiseAt(_x: number, z: number): number {
  if (!ROLL.active) return 0;
  const along = z + ROLL.slide - ROLL.centre;
  const d = along - RING.length * Math.round(along / RING.length);
  return ringShare(d, ROLL.flat) * ringRise(d);
}
/** Where the roll's centre lies (the image nearest the rover) and how wide its level column is, for a rover at `roverZ` and a pad at `padZ` (z as the world stands, no slide): M3. Continuous in `roverZ`; the centre is never more than 16 m from the rover. */
export function ringCentre(roverZ: number, padZ: number, out: { centre: number; flat: number }): void {
  const off = roverZ - padZ - RING.length * Math.round((roverZ - padZ) / RING.length);
  const t = Math.min(1, Math.max(0, (Math.abs(off) - RING.pad[0]) / (RING.pad[1] - RING.pad[0])));
  const s = t * t * (3 - 2 * t);
  out.centre = roverZ - (1 - s) * off;
  out.flat = RING.craft + s * (RING.flat - RING.craft);
}
/** How a craft `altitude` metres up its climb stands to the ring in the picture: the ring `down` under it and `west` of it (M3). */
export function ringAway(altitude: number, out: { down: number; west: number }): void {
  out.down = Math.min(Math.max(0, altitude), RING.rise);
  out.west = RING.out * Math.max(0, altitude - RING.rise);
}

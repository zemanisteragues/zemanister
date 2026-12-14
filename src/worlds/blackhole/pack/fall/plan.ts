/**
 * The plan of the fall into the hole: when each of its beats plays, where it is staged, and in
 * what colours. (The sequence follows the descent of a certain film into its black hole, built
 * here from a description of it: nothing of the film's own is used.)
 *
 * THE FALL IS PLAYED, NOT WATCHED. The rover in it is the visitor's own, with every control
 * live, the view theirs to turn and the HUD up, from the lip to the place it arrives in. It
 * cannot get anywhere: the fall is stronger than its thrusters. To the eye it falls because
 * everything else goes past it.
 *
 * THE BEATS, in seconds of the fall's own clock (`BEATS`). The clock runs with the game's, and
 * up to `DIVE_RATE` times as fast while the visitor dives (sink held, or thrust ahead): there is
 * nothing to skip, and that is the way to hurry it.
 *   edge      0.0   real: the rover tips over the disc's inner edge and the hole's pull drags
 *                   it down the gap and into the black sphere. That takes as long as it takes
 *                   (a second, about); the clock waits short of the next beat meanwhile. Once
 *                   the rover is out of sight the interface's curtain is black for a moment,
 *                   and behind it the rover is put into the well (below)
 *   horizon   2.0   in the well. The view rests under the rover, looking up past it: the light
 *                   of the disc and the sky is wider than the picture (two arcs of it at the
 *                   sides), draws in to a ring overhead that narrows, wavers and shrinks to a
 *                   point at 4.2; then black, and the view comes back over the rover
 *   plunge    4.5   streaks and fine sparks rush up past the rover, thin at first, then a
 *                   storm; it is struck and knocked about, and three flashes of white go over
 *                   the picture
 *   quiet     9.5   the storm thins and stops; the rover hangs in the dark among a few motes.
 *                   The owner's one line comes up on the HUD here (hole.ts)
 *   lattice  11.0   the view tips down past the rover: lines of amber appear far below,
 *                   multiply and straighten (to 11.9), and the corridors across and the shafts
 *                   close them into a grid in three directions (from 11.9, whole by 12.5, still
 *                   some 50 m down) that comes up round the rover
 *   end      14.0   a flash of warm light (from 13.5), and the fall hands the rover on (hole.ts)
 *
 * REDUCED MOTION: the same well and the same control, calm (`STILLS`): the ring hangs still
 * overhead, a few motes drift, the lattice hangs still below, each faded up out of the dark
 * and back into it. Nothing rushes, shakes, strikes or flashes.
 *
 * THE WELL (`WELL`): where all of it but the first beat is played. A drum of black far out to
 * the east of the disc, with nothing in it but the rover and what the fall shows. It is where
 * it is for what nobody here can change:
 *  - the chase view keeps its lens above the terrain, and under the disc (out to 190 m from
 *    the hole) the terrain is the disc. East of the rim there is none: the lens may go under
 *    the rover, which the ring overhead needs. The lens stands at most 42 m from the rover and
 *    the rover strays a few metres from the axis; the wall is 18 m clear of the disc's rim;
 *  - the rover hangs at y = -20: above the height a rover is recalled at (-30, which means
 *    nothing to a weightless rover and everything the moment it should lose the float) and
 *    the floor the physics fetches a lost body back from (-40), and under the level of the
 *    decks, with whatever is close round it;
 *  - the lens stays under y = 70, over which the far-cull shows every small thing of the world;
 *  - all of it lies inside this world's own cell of the map (500 m either way from its
 *    middle), clear of the station to the south and of the tesseract and its dark to the north.
 * It is shown only while a rover is in it. From the decks its dark would be a hole in the
 * stars; from inside, the dark hides the decks.
 */
import type * as THREE from 'three';
import { holo } from '../../../../world/materials';
import { CX, CZ } from '../layout';

export const BEATS = { edge: 0, horizon: 2, plunge: 4.5, quiet: 9.5, lattice: 11, end: 14 } as const;
/** With reduced motion: when each of the three begins in the well, when the last has gone, and how long each takes to come up and to go. */
export const STILLS = { ring: 0, dark: 1.7, lattice: 3.4, end: 5.1, fade: 0.5 } as const;
/** Without a place to arrive in there is no lattice to show: the fall ends this long into where it would have been. */
export const NO_ARRIVAL = 0.6;
/** How many times as fast the fall's clock runs in a full dive. */
export const DIVE_RATE = 2.2;

export type Beat = 'edge' | 'horizon' | 'plunge' | 'quiet' | 'lattice';

/** Which beat is on at `t` seconds; `still`: with reduced motion (the ring is 'horizon', the motes 'quiet'). */
export function beatAt(t: number, still: boolean): Beat {
  if (still) return t < STILLS.dark ? 'horizon' : t < STILLS.lattice ? 'quiet' : 'lattice';
  return t < BEATS.horizon ? 'edge' : t < BEATS.plunge ? 'horizon' : t < BEATS.quiet ? 'plunge' : t < BEATS.lattice ? 'quiet' : 'lattice';
}

/** The well, in scene coordinates (see the header for why there). */
export const WELL = {
  /** Its axis, and the height the rover hangs at. */
  x: CX + 340,
  z: CZ,
  y: -20,
  /**
   * The dark: how far its wall is from the axis, its lid and its floor. The wall is further out
   * than the lens, the storm and the ring's widest arc reach, and cuts the lattice's long lines
   * off where they are no more than a thread; the lid is over the lattice's top as the rover
   * comes to stand in it; the floor is under its deepest when it first shows.
   */
  radius: 132,
  top: 92,
  floor: -300,
  /**
   * The rover is the well's while it is this near the axis and this near its height, metres.
   * Its thrusters take it a few metres at most (hole.ts): further off it was put there, and
   * the fall ends on the station.
   */
  reach: 24,
  span: 14,
} as const;

/**
 * The ring of light over the well, as the rover falls away from it: how far over the rover it
 * is when the view first looks up, how far once it has closed, and how fast it goes at first
 * (m/s, slowing to nothing). And for every metre it is over the rover it stands this far
 * ahead of it, the way the rover faced as it arrived: the resting view looks up past the
 * rover from behind and below, some 65 degrees up, and that is where it finds the ring in the
 * middle of the picture for the whole of the beat. (Straight overhead it would close against
 * the picture's top edge. In the dark nothing tells the one from the other.)
 */
export const RING = { near: 9.8, far: 68.5, speed: 42, ahead: 0.36 } as const;

/** White and pale gold on black: the storm, the ring, the motes. */
export const WHITE = '#ffffff';
export const PALE_GOLD = '#ffe2b0';
export const GOLD = '#ffd27a';
/**
 * The lattice: the amber of the tesseract's own strands (tesseract/strands.ts), so that what
 * is seen coming up is what the rover then stands in. Copied, not imported: those files are
 * the tesseract's to change.
 */
export const AMBER = '#ffb45a';
export const AMBER_PALE = '#ffd391';
export const EMBER = '#d9822f';

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
/** Smoothstep on 0 … 1. */
export const smooth = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Small deterministic generator (mulberry32): every fall is strewn alike. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The one material every piece of light here is drawn with: additive, a colour per vertex,
 * seen from both sides (the kit's `holo` with vertex colours, which the kit has parked on
 * every world as a mesh and as an instanced mesh with a colour each: nothing is compiled when
 * the fall first plays). A copy of the caller's own: its opacity is how bright the piece is.
 *
 * The parked program is the one that draws a piece only if the piece's geometry has what the
 * parked geometry has: three keys a program by whether there are normals at all. So every
 * geometry drawn with this carries normals, read by nothing (the kit's boxes and planes have
 * them; a geometry made by hand is given them: `upNormals`).
 */
export function lightMaterial(): THREE.MeshBasicMaterial {
  const material = holo('#ffffff', 1).clone();
  material.vertexColors = true;
  return material;
}

/**
 * Normals for a geometry of `corners` corners that was made by hand and needs none: every one
 * straight up, as the kit's merged parts have them where they were given none. They are there
 * for the program's sake alone (see `lightMaterial`; the same holds for the kit's `glow`).
 */
export function upNormals(corners: number): Float32Array {
  const normals = new Float32Array(corners * 3);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  return normals;
}

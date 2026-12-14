/**
 * The tesseract's lattice, put together: everything of the place that is not a window, a
 * card or a pad, as one thing to show, step and give back. tesseract.ts builds it the first
 * time a rover falls in, behind the fall, and hangs it under the group it shows only while a
 * rover is inside.
 *
 *   the dark      place.ts: one black box round it all
 *   the lane      shelves.ts: its own corridor's bookcases, built once and whole
 *   the strands   strands.ts and place.ts: the lane's strands, the skeleton of every other
 *                 corridor, the arrows that lead back, and the lane's glass: one mesh of light
 *   the stacks    stacks.ts: the bookcases of every other wall, stocked round the rover from
 *                 the patterns shelves.ts makes for grid.ts's table of walls
 *   the dust      dust.ts: motes in the corridors round the rover
 *
 * It is built in about two dozen slices with a breath between them, so that the fall it is
 * built behind does not stutter. Nothing here is solid: what is solid is place.ts `solids`,
 * and whoever puts a rover in makes those. With no rover inside, nobody calls `update` and
 * the caller's group is hidden: nothing of this is stepped or drawn.
 *
 * HOW MUCH OF IT IS REAL goes by the detail level, in three steps: how many of the lane's
 * books are instances before a bay gets the stand-in, how thick a book of the stacks is (so
 * how many there are to a wall), and how many motes of dust there are. stacks.ts has its own
 * three steps for how far out a wall is stocked and how large its pools are.
 */
import * as THREE from 'three';
import type { Vec3Like } from '../../../../types';
import { makeDust, type Dust } from './dust';
import { units } from './grid';
import { LightBuilder, laneGlass, lightMaterial, makeDark } from './place';
import { Cases, makeTemplates, type ShelfSpec, type Shelves } from './shelves';
import { makeStacks, type Stacks } from './stacks';
import { Loom } from './strands';

/** What the lattice is made of. The first six are fixed once it is built; `stock` is live. */
export interface LatticeCounts {
  /** The lane's own bookcases: shelves of a bay with something on them, real books, blocks of the stand-in. */
  readonly bays: number;
  readonly books: number;
  readonly blocks: number;
  /** Strands laid and the pieces they are made of: the lane's, the skeleton's and the arrowheads together. */
  readonly strands: number;
  readonly pieces: number;
  /** Motes of dust. */
  readonly dust: number;
  /**
   * What follows the rover: the half walls and end walls there are, the cages there are; how
   * many units stand stocked now with real books and with the stand-in; book instances and
   * frame quads in use, and the most there can be; units still waiting for their turn.
   */
  readonly stock: {
    readonly walls: number;
    readonly cages: number;
    readonly real: number;
    readonly coarse: number;
    readonly books: number;
    readonly quads: number;
    readonly bookSlots: number;
    readonly quadSlots: number;
    readonly waiting: number;
  };
}

export interface LatticeParts {
  /** Everything of the lattice that is drawn: the dark, the lane's cases, the strands and the glass, the stacks, the dust. The caller adds it to the group it shows and hides. */
  readonly object: THREE.Group;
  /** The additive material the strands are drawn with. The windows' frames share it; the lattice owns it. */
  readonly light: THREE.Material;
  /** Stock everything that is due round `at` (scene coordinates) at once, whatever it costs: on an arrival and after a teleport inside. */
  settle(at: Readonly<Vec3Like>): void;
  /** Once a frame while a rover is inside: restock round `at` (a few units a frame), re-tint, drift the dust. Allocates nothing. */
  update(dt: number, at: Readonly<Vec3Like>): void;
  readonly counts: LatticeCounts;
  dispose(): void;
}

/** The three steps of detail: 0 the least, 2 the most. */
const stepOf = (detail: number): 0 | 1 | 2 => (detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0);
/** The lane, by step: how much of it is real books (shelves.ts `ShelfSpec`). */
const LANE_SPEC: readonly ShelfSpec[] = [
  { floorBooks: false, cap: 2800, fat: 1.5, grain: 1.4 },
  { floorBooks: false, cap: 5800, fat: 1, grain: 2 },
  { floorBooks: true, cap: 9400, fat: 1, grain: 2.4 },
];
/** The stacks, by step: how thick their books are against the usual, and how many of them make one block of the stand-in. */
const STACK_SPEC: readonly { fat: number; merge: number }[] = [
  { fat: 2.5, merge: 2 },
  { fat: 1.5, merge: 3 },
  { fat: 1, merge: 3 },
];
/** Motes of dust, by step. */
const MOTES: readonly number[] = [90, 160, 240];

/**
 * Build the lattice, hidden, a slice at a time (`breath` between slices). `still`: reduced
 * motion, the dust hangs where it is. Throws if it cannot; what it had made is given back.
 */
export async function buildLattice(opts: { detail: number; still: boolean; breath(label: string): Promise<void> }): Promise<LatticeParts> {
  const { still, breath } = opts;
  const step = stepOf(opts.detail);
  const group = new THREE.Group();
  group.name = 'tesseract-lattice';
  // Shown and hidden as a whole by whoever holds it: not the far-cull's to judge.
  group.userData.selfCulled = true;
  /** What has been made so far, to be given back with the lattice or if the build throws. */
  const owned: { dispose(): void }[] = [];
  try {
    await breath('dark');
    const dark = makeDark();
    owned.push(dark);
    group.add(dark.mesh);

    // The lane's own bookcases, a few walls to a slice. The order is the order in which the
    // cap on real books is spent: the side walls and the present, the end walls, the floors.
    const cases = new Cases(LANE_SPEC[step]);
    for (let index = 0; index < Cases.stretches; index++) {
      await breath('walls');
      cases.walls(index);
    }
    await breath('ends');
    cases.ends();
    await breath('floor');
    cases.floor(false);
    await breath('floor');
    cases.floor(true);
    await breath('ceiling');
    cases.ceiling();
    await breath('cages');
    for (let index = 0; index < Cases.crossings; index++) cases.crossing(index);
    cases.plaque();
    await breath('books');
    const shelves: Shelves = cases.finish();
    owned.push(shelves);
    group.add(shelves.object);

    // The strands, a direction to a slice, with the arrows and the lane's glass: one mesh of light.
    const light = new LightBuilder();
    const loom = new Loom(light);
    await breath('strands lane');
    loom.lane();
    await breath('strands along');
    loom.skeleton('s');
    await breath('strands across');
    loom.skeleton('u');
    await breath('strands up');
    loom.skeleton('h');
    await breath('arrows');
    loom.arrows();
    laneGlass(light);
    await breath('light');
    const material = lightMaterial();
    owned.push(material);
    const geometry = light.build();
    owned.push(geometry);
    const strands = new THREE.Mesh(geometry, material);
    strands.name = 'tesseract-strands';
    group.add(strands);

    // The stacks: a pattern of every kind of wall, then the pools they are stood in. Empty
    // until a rover is put in and `settle` is called.
    await breath('patterns');
    const templates = makeTemplates(STACK_SPEC[step].fat, STACK_SPEC[step].merge);
    await breath('stacks');
    const stacks: Stacks = makeStacks(units(), templates, opts.detail);
    owned.push(stacks);
    group.add(stacks.object);

    await breath('dust');
    const dust: Dust = makeDust(MOTES[step]);
    owned.push(dust);
    group.add(dust.mesh);

    /** Seconds the dust has drifted. With reduced motion it does not drift, and this stays 0. */
    let clock = 0;
    const counts: LatticeCounts = {
      bays: shelves.count.bays,
      books: shelves.count.books,
      blocks: shelves.count.blocks,
      strands: loom.strands,
      pieces: loom.pieces,
      dust: dust.mesh.count,
      stock: stacks.counts,
    };

    return {
      object: group,
      light: material,
      settle(at) {
        stacks.settle(at);
        dust.place(clock, at);
      },
      update(dt, at) {
        stacks.update(dt, at);
        // The dust is a box round the rover: it is placed every frame so that it stays round
        // it. Still, it is the same motes in the same places, only other ones of them.
        if (!still) clock += dt;
        dust.place(clock, at);
      },
      counts,
      dispose() {
        group.removeFromParent();
        for (const item of owned) item.dispose();
        owned.length = 0;
      },
    };
  } catch (err) {
    for (const item of owned) item.dispose();
    throw err;
  }
}

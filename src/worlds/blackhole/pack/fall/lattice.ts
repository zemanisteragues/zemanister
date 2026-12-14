/**
 * The lattice as it is seen from above at the end of the fall: the tesseract before the rover
 * is in it. Corridors of threads of amber light in three directions, as the tesseract's own
 * run (tesseract/place.ts: one along the lane every 42 m across and every 36 m up, one across
 * and one shaft every 39 m along it, each 14 m wide and 12 m high). Here a corridor is only
 * its threads, eight of them: along its four edges, and between those up the walls of the
 * corridors that run with the lane, over the floor and the ceiling of those that cross it and
 * up the lane-side walls of the shafts. So none hangs in the lane's own space, where the
 * rover comes to stand.
 *
 * IT IS THE LATTICE AS AN IDEA, NOT THE PLACE'S EXTENT. Here: five rows, five levels and seven
 * crossings, on both sides of the lane, under it, and one crossing beyond the present. The
 * place itself has four rows going north, three levels going up and six crossings (place.ts
 * says why it ends where it does). The pitch, the section, the colours and the spot the rover
 * arrives on are the place's own. The extent is left as it was: the fall's framing and timing
 * were tuned to it, it shows for three seconds, and the flash covers the hand-over.
 *
 * Its frame: the origin is the spot on the lane's glass the rover arrives over (it hangs a
 * little above the glass there, afloat), +x runs down the lane (the way the rover will face
 * in it), +y is up. Whoever shows it puts the mesh under the rover, turns it about the upright
 * so that the lane runs the way the rover faces, and raises it (descent.ts).
 *
 * HOW IT COMES. `set(progress)`, 0 … 1; all of it is there at 0.7:
 *   first      the lane's own threads (whole at 0.2) and those of the corridors beside it,
 *              faint, and askew: each a little off the line it belongs on
 *   then       they straighten (by 0.42), and the corridors further out join them (to 0.6),
 *              each thread growing out of its own middle
 *   meanwhile  the corridors across (from 0.22) and the shafts (from 0.3), the nearest
 *              first: the lines become a grid that goes away in three directions, the nearest
 *              crossings whole at 0.5 and the last at 0.7. They come while the lines are still
 *              gathering, not after: whoever shows it has it far below the view until then,
 *              and it is as a grid that it has to be seen from above
 *
 * One instanced mesh of boxes drawn additively, a colour each (plan.ts `lightMaterial`). The
 * colours never change; while it is coming, `set` writes every thread's matrix (760 of them, no
 * allocation), and once it is whole and at rest, nothing.
 */
import * as THREE from 'three';
import { AMBER, AMBER_PALE, EMBER, clamp01, lightMaterial, rng, smooth } from './plan';

/** The corridors beside the lane and above and below it: metres across, metres up from the glass. */
const ACROSS: readonly number[] = [-84, -42, 0, 42, 84];
const LEVELS: readonly number[] = [-72, -36, 0, 36, 72];
/** The crossings, metres down the lane from where the rover stands (the tesseract's nodes, from its arrival spot). */
const NODES: readonly number[] = [-30.5, 8.5, 47.5, 86.5, 125.5, 164.5, 203.5];
/** Half a corridor's width (the lane's own), half the length of a crossing, a corridor's height. */
const HALF = 7;
const HALF_CROSSING = 6;
const HEIGHT = 12;
/** Where the threads end: along the lane, across it, and up and down. */
const REACH = { west: -48, east: 212, side: 105, down: -92, up: 98 } as const;
/** Up a wall: its foot, two shelves, its top. */
const SHELVES: readonly number[] = [0, HEIGHT / 3, (HEIGHT * 2) / 3, HEIGHT];
/** Through a crossing, along the lane: its two edges and two lines between them. */
const STEPS: readonly number[] = [-HALF_CROSSING, -HALF_CROSSING / 3, HALF_CROSSING / 3, HALF_CROSSING];

export interface Lattice {
  readonly mesh: THREE.InstancedMesh;
  readonly strands: number;
  /**
   * Draw it `progress` (0 … 1) of the way to whole, `gain` bright (0 … 1), its threads `swell`
   * times as thick as they are: far below the view a thread as fine as it is would be lost.
   */
  set(progress: number, gain: number, swell: number): void;
  dispose(): void;
}

export function makeLattice(): Lattice {
  const random = rng(120103);
  /** Per thread: its middle, its length and thickness, the axis it runs along (0 x, 1 y, 2 z), when it comes, how far askew it starts. */
  const middle: number[] = [];
  const size: number[] = [];
  const axis: number[] = [];
  const order: number[] = [];
  const skew: number[] = [];
  const tints: THREE.Color[] = [];
  const amber = new THREE.Color(AMBER);
  const pale = new THREE.Color(AMBER_PALE);
  const ember = new THREE.Color(EMBER);

  /** One thread. `away`: metres from the lane, which is what it fades, thickens and waits by; `own`: it is one of the lane's. */
  const thread = (run: 0 | 1 | 2, x: number, y: number, z: number, length: number, away: number, own: boolean): void => {
    middle.push(x, y, z);
    size.push(length, 0.075 + 0.0013 * away);
    axis.push(run);
    const far = clamp01(away / 150);
    if (run === 0) {
      order.push(own ? 0 : 0.03 + 0.47 * Math.pow(far, 0.8));
      skew.push((random() - 0.5) * 0.2, (random() - 0.5) * 0.09);
    } else {
      order.push((run === 2 ? 0.22 : 0.3) + 0.2 * far);
      skew.push(0, 0);
    }
    // Pale gold in the lane itself, amber beside it, ember far out; dimmer with every metre.
    const tint = own ? pale.clone() : amber.clone().lerp(ember, smooth(away / 110));
    tints.push(tint.multiplyScalar((own ? 1.5 : run === 0 ? 0.95 : 0.62) * Math.exp(-away / 78)));
  };

  // Along the lane.
  const alongMiddle = (REACH.west + REACH.east) / 2;
  const alongLength = REACH.east - REACH.west;
  for (const u of ACROSS) {
    for (const h of LEVELS) {
      const away = Math.hypot(u, h);
      for (const side of [-1, 1]) for (const shelf of SHELVES) thread(0, alongMiddle, h + shelf, u + side * HALF, alongLength, away, u === 0 && h === 0);
    }
  }
  // Across it, and the shafts, at every crossing. (How far down the lane a crossing lies counts for less: it is looked along.)
  for (const s of NODES) {
    for (const h of LEVELS) {
      const away = Math.hypot(h, s * 0.55);
      for (const step of STEPS) for (const y of [0, HEIGHT]) thread(2, s + step, h + y, 0, 2 * REACH.side, away, false);
    }
    for (const u of ACROSS) {
      const away = Math.hypot(u, s * 0.55);
      for (const step of STEPS) for (const side of [-1, 1]) thread(1, s + step, (REACH.down + REACH.up) / 2, u + side * HALF, REACH.up - REACH.down, away, false);
    }
  }

  const count = axis.length;
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3).fill(1), 3));
  geometry.deleteAttribute('uv');
  const material = lightMaterial();
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = 'fall-lattice';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // It reaches all round the view and is shown for three seconds: no bounds are worth keeping.
  mesh.frustumCulled = false;
  mesh.visible = false;
  const matrices = mesh.instanceMatrix.array as Float32Array;
  matrices.fill(0);
  for (let i = 0; i < count; i++) {
    matrices[i * 16 + 15] = 1;
    matrices[i * 16 + 12] = middle[i * 3];
    matrices[i * 16 + 13] = middle[i * 3 + 1];
    matrices[i * 16 + 14] = middle[i * 3 + 2];
    mesh.setColorAt(i, tints[i]);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  tints.length = 0;

  /** What was last written: a lattice that is whole and at rest is not written again. */
  let written = -1;
  let swollen = -1;

  return {
    mesh,
    strands: count,
    set(progress, gain, swell) {
      const shown = gain > 0.004 && progress > 0;
      mesh.visible = shown;
      if (!shown) return;
      material.opacity = clamp01(gain);
      const p = clamp01(progress);
      if (p === written && swell === swollen) return;
      written = p;
      swollen = swell;
      const askew = 1 - smooth(p / 0.42);
      for (let i = 0; i < count; i++) {
        const at = i * 16;
        // Each comes over a fifth of the whole, thickening and growing out of its middle.
        const there = smooth((p - order[i]) / 0.2);
        const thick = size[i * 2 + 1] * there * swell;
        const length = size[i * 2] * (0.2 + 0.8 * there);
        const run = axis[i];
        if (run === 0) {
          // Turned a little about the upright and tipped a little, until it has straightened.
          const yaw = skew[i * 2] * askew;
          const tip = skew[i * 2 + 1] * askew;
          const cy = Math.cos(yaw);
          const sy = Math.sin(yaw);
          const ct = Math.cos(tip);
          const st = Math.sin(tip);
          matrices[at] = cy * ct * length;
          matrices[at + 1] = st * length;
          matrices[at + 2] = -sy * ct * length;
          matrices[at + 4] = -cy * st * thick;
          matrices[at + 5] = ct * thick;
          matrices[at + 6] = sy * st * thick;
          matrices[at + 8] = sy * thick;
          matrices[at + 10] = cy * thick;
        } else {
          matrices[at] = thick;
          matrices[at + 5] = run === 1 ? length : thick;
          matrices[at + 10] = run === 2 ? length : thick;
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

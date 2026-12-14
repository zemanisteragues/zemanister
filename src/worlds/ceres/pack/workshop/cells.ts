/**
 * CELLS: the squares the land is built by, drawn on the land.
 *
 * Everything that fills free ground (plants, rocks, pebbles, whoever roams) is built by square
 * cell round the rover and released behind it (src/contract/stream.ts). Thrown, this lever
 * lays a ribbon just inside the edge of every cell of the world's grid that reaches inside
 * its radius, and colours each by what the stream itself answers for it, asked every frame:
 *
 *   dark     not built
 *   yellow   solid: what stops the rover is there, the rest is waiting  (`stream.solid`)
 *   teal     built                                                       (`stream.ready`)
 *   white    the one the rover is in
 *
 * The bench's table map shows the same squares and where the rover is. "Release and rebuild"
 * is the very release a change of world does (`stream.park`), on the world the rover stands
 * on: every cell goes dark and they come back round the rover inside the frame budget.
 *
 * WHAT A REBUILD BRINGS BACK, AND HOW FAST. The stream asks for a cell once it is within a
 * layer's `near` of the rover and keeps it until it is beyond `far`. A rebuild from a standstill
 * therefore brings back what is WANTED from where the rover stands, not what was being KEPT
 * from where it had been: fewer cells stand after it than before, and a cell is whole (teal)
 * again only inside the touch ring, where the exact layers reach. That is the stream's rule,
 * not a loss. And it is quick: the rocks' plans are remembered and the stream has its turn
 * before the systems do, so on Ceres the touch ring was whole again by the first frame after
 * the release (scripts/workshop.mjs, its first run: no frame showed fewer). Too quick to
 * watch, so it is COUNTED and TOLD: the frames the stream worked until it had nothing more
 * waiting, and the cells it then held (`stats.lastFrames`, `lastBuilt`; workshop.ts says
 * them). Asked in the turn of the press as well, so that the ribbons and the map show the
 * release in that frame wherever in the frame the press came. A count that a pause or a
 * hidden tab cut short is given up, not guessed.
 *
 * WHY THE RIBBONS END SHORT OF THE RADIUS. This lever goes with the rover anywhere on the
 * world's ground, and the carry round the world is invisible only because past the radius
 * there is nothing but bare level ground, the same on both sides (src/contract/edge.ts). A
 * ribbon out there would be seen to jump. So every ribbon is CUT where the ground begins to
 * come level (`radius + EDGE.blendFrom`): inside that everything is under the rover's brow
 * long before a carry, like the rest of the world.
 *
 * RULES IT KEEPS. Nothing is laid with the place: `lay` is called by the warm-up, a few cells
 * a step, or at the lever's first throw. One mesh in the workshop's self-lit material (the
 * kit's batch program: position, normal and three-part colour, front faces only), drawn only
 * while thrown. A cell's colours are rewritten only when its answer changed; the polling
 * allocates nothing. `dispose` gives the mesh back.
 *
 * `ribbon` is also what the bend's ruler is laid with (ruler.ts).
 */
import * as THREE from 'three';
import { WORLDS } from '../../../../config';
import { EDGE } from '../../../../contract/edge';
import { STREAM } from '../../../../contract/stream';
import type { GameContext } from '../../../../types';
import { KIT_COLORS as C } from '../../../../world/props';
import { hdrGain } from '../../../../world/scatter/shared';
import { RIBBON } from './plan';
import { REFUSED } from './words';

const WORLD = 'ceres';

/** A cell as the ribbons and the map show it. */
export type CellState = 0 | 1 | 2 | 3;
/** What each state is painted: not built, solid, built, the rover's. Lit ones are driven a little past white so they read on bright salt. */
export const CELL_COLORS: readonly THREE.Color[] = [
  new THREE.Color('#1b2130'),
  new THREE.Color(C.yellow).multiplyScalar(hdrGain(C.yellow, 1.2)),
  new THREE.Color(C.teal).multiplyScalar(hdrGain(C.teal, 1.2)),
  new THREE.Color('#ffffff').multiplyScalar(1.3),
];

/** Where a ribbon's vertices go: plain arrays, grown while it is laid. */
export interface RibbonArrays {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
}

export const ribbonArrays = (): RibbonArrays => ({ positions: [], normals: [], colors: [], indices: [] });

/**
 * Lay a ribbon on the ground along the straight run from (ax, az) to (bx, bz): a quad between
 * each two samples, `width` wide, `lift` over the ground at each of its corners, facing up,
 * white. `inside`: only where the middle line passes it; a run that crosses its boundary ends
 * on it. Returns the quads laid.
 */
export function ribbon(
  out: RibbonArrays,
  heightAt: (x: number, z: number) => number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  width: number,
  step: number,
  lift: number,
  inside?: (x: number, z: number) => boolean,
): number {
  const length = Math.hypot(bx - ax, bz - az);
  if (length < 1e-6) return 0;
  const dx = (bx - ax) / length;
  const dz = (bz - az) / length;
  // To the left of the run: with the corners in this order the quads face up.
  const sx = (-dz * width) / 2;
  const sz = (dx * width) / 2;
  const runs = Math.max(1, Math.ceil(length / step));
  let quads = 0;
  for (let i = 0; i < runs; i++) {
    let t0 = (i / runs) * length;
    let t1 = ((i + 1) / runs) * length;
    if (inside) {
      const in0 = inside(ax + dx * t0, az + dz * t0);
      const in1 = inside(ax + dx * t1, az + dz * t1);
      if (!in0 && !in1) continue;
      if (in0 !== in1) {
        // The crossing, by halving: the end that is outside is brought in to it.
        let near = in0 ? t0 : t1;
        let far = in0 ? t1 : t0;
        for (let k = 0; k < 12; k++) {
          const mid = (near + far) / 2;
          if (inside(ax + dx * mid, az + dz * mid)) near = mid;
          else far = mid;
        }
        if (in0) t1 = near;
        else t0 = near;
      }
    }
    const base = out.positions.length / 3;
    for (const t of [t0, t1]) {
      for (const side of [-1, 1]) {
        const x = ax + dx * t + sx * side;
        const z = az + dz * t + sz * side;
        out.positions.push(x, heightAt(x, z) + lift, z);
        out.normals.push(0, 1, 0);
        out.colors.push(1, 1, 1);
      }
    }
    out.indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    quads++;
  }
  return quads;
}

/** A mesh from ribbon arrays, in the given self-lit material. */
export function ribbonMesh(arrays: RibbonArrays, material: THREE.Material, name: string): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(arrays.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(arrays.normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(arrays.colors, 3));
  geometry.setIndex(arrays.indices);
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  // On the ground, over it by centimetres: after the ground, and never fighting it for depth far away.
  mesh.renderOrder = 2;
  return mesh;
}

export interface CellsStats {
  laid: boolean;
  /** Metres from the world's centre at which the ribbons end. */
  reach: number;
  total: number;
  built: number;
  solid: number;
  here: [number, number];
  rebuilds: number;
  lastReleased: number;
  /** The last rebuild: frames the stream worked until it had nothing more waiting (0 while it builds, and where the count was given up), and the cells it then held. */
  lastFrames: number;
  lastBuilt: number;
}

/** What the bench's table map is written through (benches.ts). */
export interface CellMap {
  /** Tiles across the map: twice the cells from the world's centre to its radius. */
  readonly side: number;
  tile(index: number, state: CellState): void;
  /** Where the rover is on the map, -1 … 1 on both axes (east and south positive); `on` false puts the dot away. */
  dot(east: number, south: number, on: boolean): void;
}

export interface Cells {
  /** Every ribbon is laid and the mesh made. */
  readonly laid: boolean;
  /** Cells laid so far, and cells there are. */
  readonly done: number;
  readonly total: number;
  /** A rebuild begun here is still building. */
  readonly rebuilding: boolean;
  /** Lay the next few cells' ribbons; the mesh is made with the last. True once all are laid. */
  lay(): boolean;
  show(on: boolean): void;
  /** Every frame: the clock of the rebuild and its count of frames; and, while shown, what the stream answers for every cell. */
  update(dt: number): void;
  /** Release every cell of the world and let it build again. '' if it did; otherwise why not, in words. */
  rebuild(): string;
  readonly stats: Readonly<CellsStats>;
  dispose(): void;
}

/** `parent`: the furniture's group. `material`: the workshop's self-lit material. `map`: the bench's table map. */
export function createCells(ctx: GameContext, parent: THREE.Object3D, material: THREE.Material, map: CellMap): Cells {
  const def = WORLDS[WORLD];
  const centerX = def.center[0];
  const centerZ = def.center[1];
  const size = STREAM.cell;
  const reach = def.radius + EDGE.blendFrom;
  const span = Math.ceil(def.radius / size);
  /** Every cell that reaches inside the radius: its indices, its middle, and where its vertices lie in the mesh. */
  const cells: { ix: number; iz: number; x: number; z: number; from: number; count: number; state: CellState; tile: number }[] = [];
  for (let iz = -span; iz < span; iz++) {
    for (let ix = -span; ix < span; ix++) {
      // As the stream counts it: the nearest point of the cell to the world's centre lies inside the radius.
      const nearX = Math.max(ix * size, 0, -(ix + 1) * size);
      const nearZ = Math.max(iz * size, 0, -(iz + 1) * size);
      if (Math.hypot(nearX, nearZ) >= def.radius) continue;
      const tile = iz + span >= 0 && ix + span >= 0 && ix + span < map.side && iz + span < map.side ? (iz + span) * map.side + (ix + span) : -1;
      cells.push({ ix, iz, x: centerX + (ix + 0.5) * size, z: centerZ + (iz + 0.5) * size, from: 0, count: 0, state: 0, tile });
    }
  }
  const stats: CellsStats = { laid: false, reach, total: cells.length, built: 0, solid: 0, here: [0, 0], rebuilds: 0, lastReleased: 0, lastFrames: 0, lastBuilt: 0 };
  const inside = (x: number, z: number): boolean => Math.hypot(x - centerX, z - centerZ) <= reach;

  let arrays: RibbonArrays | null = ribbonArrays();
  let done = 0;
  let mesh: THREE.Mesh | null = null;
  let colors: THREE.BufferAttribute | null = null;
  let shown = false;
  let clock = 0;
  let rebuiltAt = -Infinity;
  let rebuilding = false;
  /** The rebuild's frames are still being counted: how many the stream has worked so far, and when this was last asked, milliseconds. */
  let counting = false;
  let frames = 0;
  let askedAt = 0;
  let dotX = Infinity;
  let dotZ = Infinity;

  function paint(index: number, state: CellState): void {
    const cell = cells[index];
    cell.state = state;
    if (cell.tile >= 0) map.tile(cell.tile, state);
    if (!colors) return;
    const color = CELL_COLORS[state];
    for (let v = cell.from; v < cell.from + cell.count; v++) colors.setXYZ(v, color.r, color.g, color.b);
    colors.needsUpdate = true;
  }

  /** While shown: what the stream answers for every cell, now. */
  function poll(): void {
    const rover = ctx.rover;
    if (!shown || !mesh || !rover) return;
    const stream = ctx.stream;
    const p = rover.position;
    const hereX = Math.floor((p.x - centerX) / size);
    const hereZ = Math.floor((p.z - centerZ) / size);
    stats.here[0] = hereX;
    stats.here[1] = hereZ;
    let built = 0;
    let solid = 0;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const ready = stream.ready(cell.x, cell.z);
      const firm = ready || stream.solid(cell.x, cell.z);
      if (ready) built++;
      if (firm) solid++;
      const state: CellState = cell.ix === hereX && cell.iz === hereZ ? 3 : ready ? 2 : firm ? 1 : 0;
      if (state !== cell.state) paint(i, state);
    }
    stats.built = built;
    stats.solid = solid;
    // The rover's dot on the table map: moved when the rover has, by two metres or more.
    if (Math.abs(p.x - dotX) + Math.abs(p.z - dotZ) > 2) {
      dotX = p.x;
      dotZ = p.z;
      map.dot((p.x - centerX) / (span * size), (p.z - centerZ) / (span * size), true);
    }
  }

  return {
    get laid() {
      return stats.laid;
    },
    get done() {
      return done;
    },
    total: cells.length,
    get rebuilding() {
      return rebuilding;
    },
    lay() {
      if (stats.laid || !arrays) return true;
      const ground = ctx.terrain.has(WORLD) ? ctx.terrain.of(WORLD) : null;
      const heightAt = (x: number, z: number): number => (ground ? ground.heightAt(x, z) : 0);
      for (let n = 0; n < RIBBON.batch && done < cells.length; n++, done++) {
        const cell = cells[done];
        const x0 = centerX + cell.ix * size + RIBBON.inset;
        const z0 = centerZ + cell.iz * size + RIBBON.inset;
        const x1 = x0 + size - 2 * RIBBON.inset;
        const z1 = z0 + size - 2 * RIBBON.inset;
        cell.from = arrays.positions.length / 3;
        // Round the square, so that the ribbon lies inside its own cell on every side.
        ribbon(arrays, heightAt, x0, z0, x0, z1, RIBBON.width, RIBBON.step, RIBBON.lift, inside);
        ribbon(arrays, heightAt, x0, z1, x1, z1, RIBBON.width, RIBBON.step, RIBBON.lift, inside);
        ribbon(arrays, heightAt, x1, z1, x1, z0, RIBBON.width, RIBBON.step, RIBBON.lift, inside);
        ribbon(arrays, heightAt, x1, z0, x0, z0, RIBBON.width, RIBBON.step, RIBBON.lift, inside);
        cell.count = arrays.positions.length / 3 - cell.from;
      }
      if (done < cells.length) return false;
      mesh = ribbonMesh(arrays, material, 'ceres-workshop-cells');
      mesh.visible = shown;
      colors = mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      parent.add(mesh);
      arrays = null;
      stats.laid = true;
      for (let i = 0; i < cells.length; i++) paint(i, 0);
      return true;
    },
    show(on) {
      shown = on;
      if (mesh) mesh.visible = on;
      // Put away, the map goes dark with the ribbons.
      if (!on) {
        for (let i = 0; i < cells.length; i++) if (cells[i].state !== 0) paint(i, 0);
        dotX = dotZ = Infinity;
        map.dot(0, 0, false);
        stats.built = stats.solid = 0;
      }
    },
    update(dt) {
      clock += dt;
      if (rebuilding) {
        const now = ctx.stream.stats();
        if (counting) {
          // The updates stopped meanwhile (a pause, a hidden tab) and the stream built on uncounted: no count is given.
          const at = performance.now();
          if (at - askedAt > RIBBON.gap) counting = false;
          askedAt = at;
        }
        if (counting) {
          // A frame of the rebuild: the stream has looked the world over since the release (it holds cells again, or has some waiting).
          if (now.cells > 0 || now.waiting > 0) frames++;
          if (frames > 0 && now.waiting === 0) {
            counting = false;
            stats.lastFrames = frames;
            stats.lastBuilt = now.cells;
          }
        }
        if (clock - rebuiltAt > 0.3 && now.waiting === 0) rebuilding = counting = false;
      }
      poll();
    },
    rebuild() {
      const stream = ctx.stream;
      const now = stream.stats();
      if (ctx.activities.current !== null) return REFUSED.run;
      if (now.waiting > 0) return REFUSED.building;
      if (clock - rebuiltAt < RIBBON.cooldown) return REFUSED.rebuilt;
      stats.lastReleased = now.cells;
      stats.lastFrames = stats.lastBuilt = 0;
      stats.rebuilds++;
      rebuiltAt = clock;
      rebuilding = counting = true;
      frames = 0;
      askedAt = performance.now();
      stream.park(WORLD);
      // In the turn of the press: the ribbons and the map show the release in this frame, wherever in the frame it came.
      poll();
      return '';
    },
    stats,
    dispose() {
      if (mesh) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      mesh = null;
      colors = null;
      arrays = null;
      shown = false;
      rebuilding = counting = false;
    },
  };
}

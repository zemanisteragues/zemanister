/**
 * The tile cutter: turns a world's height grid into the geometries its visible ground is
 * drawn with (surface.ts), one a tile.
 *
 * The grid is cut into square tiles of 48 or 96 cells, so that the ground out of view can
 * be culled, and inside a tile every plane is drawn with as few triangles as it takes: most
 * of a grid's triangles lie in the same plane as their neighbours. How a tile is cut, and
 * what changes on a world that ends in its own curve, is told at `createTileCutter`.
 *
 * WHY IT STANDS APART FROM THE SURFACE. Cutting takes the grid's numbers and the heights and
 * nothing else: no paint, no texture, no material. A cutter is handed exactly those
 * (`TileGrid` and the height array, never the field: whoever holds a cutter holds none of
 * the field's paint arrays) and gives back bare geometries; surface.ts hangs the meshes on
 * them. The two passes are written for one tile each (`cutTile`, `emitTile`), and `all` runs
 * them over the whole grid.
 *
 * A GROUND THAT IS DUG (a meteor's crater: `TerrainWorldApi.dig`) keeps its cutter, and
 * `again` runs the same two passes over the one to four tiles a changed window of heights can
 * reach: nothing is cut by other code after the build than during it. A ground that is never
 * dug lets go of what that needs (`release`).
 *
 * The rules it keeps:
 *  - Only grid vertices are drawn, each at the field's own height, and a merged plane leaves
 *    no grid vertex further than FLAT_TOLERANCE from it: what is drawn is the surface the
 *    wheels touch, to within a few millimetres.
 *  - No vertex sits in the middle of a neighbour's edge. A triangle takes into its outline
 *    every vertex its neighbours use along its edges (`used`), in the next tile as in its
 *    own: so EVERY tile is cut before ANY is emitted.
 *  - The same heights give the same buffers, to the byte: tiles row by row, the blocks of a
 *    tile row by row, a vertex numbered where it is first used. Whoever changes the order of
 *    the work changes every tile's vertex and index buffers.
 *  - The scratch a tile is emitted into is the cutter's own, used for one tile after another:
 *    a geometry gets compact copies of its own. The leaf arrays of the whole grid are held
 *    only while `all` runs; `again` has a scratch of its own, for four tiles, made at the
 *    first dig.
 *  - A vertex's number in its tile is kept by its place IN THE TILE (49 × 49 or 97 × 97), not in the
 *    grid: the numbers come out as they always did, and the two tables are a tile's size.
 *  - Marks in `used` are only ever added. One left from a finer cut is a vertex on a plane:
 *    it changes no picture.
 *  - Like the field and the surface, `all` works in steps that yield: once before each tile it
 *    cuts and once before each it emits. `again` does not: it is called inside a fixed step.
 *
 * DEBUG: none of its own. What a dig cut again is in terrainStats() (../terrain.ts: digs,
 * digMs, digTiles) and in window.__zemanister.systems['moon:meteors'].debug.last.tiles
 * (['mercury:meteors'] likewise).
 */
import * as THREE from 'three';
import { worldDrop } from '../../contract/edge';

/** The largest triangle drawn has legs this many grid cells long: the biggest facet the field makes. */
const BLOCK = 4;
/**
 * Grid triangles count as one plane if merging them moves no vertex by more than this, metres.
 * Enough to take in the faint outer skirts of craters and road shoulders; far too little for
 * a wheel to be seen floating or sunk.
 */
const FLAT_TOLERANCE = 0.004;
/**
 * On a world that ends in its own curve nothing is merged from this many metres past its
 * radius on (negative: from 26 m INSIDE it). Past the radius the ground is level and would
 * merge into 7 m triangles, which the bend would draw as chords of the curve. And while the
 * rover is just outside the radius its dome bends the last stretch of the plain too, in view:
 * merged facets there would sag away from the things that stand on them. Single grid
 * triangles follow the bend to within centimetres wherever it can be seen. It costs
 * triangles (some 26,000 on the moon) and moves nothing.
 */
const FINE_FROM = -26;

/** What the leaf arrays are while no build runs: the cutter holds none. */
const NO_LEAVES = new Uint16Array(0);
const NO_SHAPES = new Uint8Array(0);

/** What a cutter needs of a field: never the field itself (its paint arrays must be free to go). */
export interface TileGrid {
  /** Vertices per side (cells + 1), grid cells per side (a multiple of 48), metres per cell and per side. */
  readonly verts: number;
  readonly cells: number;
  readonly cellSize: number;
  readonly size: number;
  /** Past `rimEnd` metres from the centre nothing is drawn. */
  readonly rimEnd: number;
  /** A world that ends in its own curve (TerrainField.edge): its radius and the fall of its rim; null on any other. */
  readonly edge: { readonly radius: number; readonly fall: number } | null;
}

export interface TileCutter {
  /** Tiles a side (cells / tileCells). A tile's number is tz × side + tx. */
  readonly side: number;
  /**
   * Every tile of the grid: pass 1 for ALL of them, then one geometry for each tile that draws
   * anything and null for the rest, by tile number. Every tile is cut once, and before any is
   * emitted (a triangle's outline reads its neighbours' marks). Yields once before each tile
   * it cuts and once before each it emits. The leaf arrays of the whole grid are held for the
   * length of the build and let go when it returns.
   */
  all(): Generator<void, (THREE.BufferGeometry | null)[], void>;
  /**
   * The heights inside the vertex window changed (inclusive, grid vertices): cut again EVERY
   * tile whose triangles or outlines can differ (those within BLOCK cells of the window, their
   * borders included: one, at most four for a crater's window), then emit them, and append
   * [tile, geometry] to `out` for each that draws anything. All of them are cut before the
   * first is emitted. Marks in `used` are only ever added: a mark left from a finer cut is a
   * vertex on a plane, which changes no picture. Nothing after `release`.
   */
  again(ix0: number, iz0: number, ix1: number, iz1: number, out: { tile: number; geometry: THREE.BufferGeometry }[]): void;
  /** Let go of what `again` needs (`used`): for a ground that will never be dug. */
  release(): void;
}

/**
 * The cutter of one height grid: it cuts the grid into tiles of merged triangles.
 *
 * Every 4 × 4 block of cells is two right triangles, split along the same diagonal as the
 * cells (and Rapier). A triangle whose grid vertices all lie in one plane is drawn whole;
 * otherwise it is cut into four of half the size, down to single grid triangles. A big
 * triangle next to smaller ones takes their corners into its outline, so no vertex ever
 * sits in the middle of a neighbour's edge (where rounding would open pinhole cracks).
 *
 * On a world that ends in its own curve no triangle that reaches past where the ground starts
 * to come level (FINE_FROM past the radius) is merged: out there the picture is bent vertex
 * by vertex, and level ground drawn in 7 m triangles would be drawn as chords of the
 * curve, sagging under the wheels and cutting corners along the horizon. Single grid
 * triangles, 1.7 m, follow it to within centimetres where it can be seen. The outline rule
 * above is what joins the fine ground to the merged plain without a crack: both sides of the
 * join use the same vertices, and a vertex is bent the same whoever draws it.
 *
 * A dense curved world also gets a second index range for distant tiles. Away
 * from the camera, two-cell triangles can follow the bend where the underlying
 * ground is flat. Keep all full-resolution border vertices on both ranges.
 *
 * `heights` are the field's own (row-major: index = iz * verts + ix), read and never written.
 */
export function createTileCutter(grid: TileGrid, heights: Float32Array): TileCutter {
  const { verts, cells, cellSize, size } = grid;
  const half = size / 2;
  // The 288-cell worlds show most of their ground from the landing place. Submit it
  // in nine tiles instead of 36, retaining the same four-cell blocks and grid heights.
  const tileCells = cells === 288 ? 96 : 48;
  const tilesPerSide = cells / tileCells;
  const endSq = grid.rimEnd * grid.rimEnd;
  /** The world ends in its own curve (TerrainField.edge): its radius and the fall of its rim; null on any other. */
  const curve = grid.edge;
  const fineSq = curve ? (curve.radius + FINE_FROM) ** 2 : Infinity;
  const withLod = curve !== null && cells >= 384;
  const tileSide = tileCells + 1;
  const tileVerts = tileSide * tileSide;
  const coarse = new Uint8Array(withLod ? tileVerts : 0);
  let far = false;
  let originX = 0;
  let originZ = 0;
  const mark = (x: number, z: number) => {
    if (far) coarse[(z - originZ) * tileSide + x - originX] = 1;
    else used[z * verts + x] = 1;
  };

  // Pass 1: the triangles ("leaves"), tile by tile, and every grid vertex one of them uses.
  // The leaf arrays are lent by whoever runs the passes: `all` lends the whole grid's,
  // `again` its scratch.
  let leafX = NO_LEAVES;
  let leafZ = NO_LEAVES;
  /** Leg length in cells, plus 8 for the upper-right triangle of its square. */
  let leafShape = NO_SHAPES;
  /** One mark per grid vertex a leaf uses. Kept after the build for `again`; let go by `release`. */
  let used = new Uint8Array(verts * verts);
  let released = false;
  let leaves = 0;

  const isFlat = (x: number, z: number, leg: number, upper: boolean): boolean => {
    if (upper) {
      const corner = (z + leg) * verts + x + leg;
      const h = heights[corner];
      const slopeX = (h - heights[corner - leg]) / leg;
      const slopeZ = (h - heights[corner - leg * verts]) / leg;
      for (let j = 0; j < leg; j++) {
        for (let i = 0; i + j <= leg; i++) {
          if (Math.abs(heights[corner - j * verts - i] - (h - slopeX * i - slopeZ * j)) > FLAT_TOLERANCE) return false;
        }
      }
      return true;
    }
    const corner = z * verts + x;
    const h = heights[corner];
    const slopeX = (heights[corner + leg] - h) / leg;
    const slopeZ = (heights[corner + leg * verts] - h) / leg;
    for (let j = 0; j < leg; j++) {
      for (let i = 0; i + j <= leg; i++) {
        if (Math.abs(heights[corner + j * verts + i] - (h + slopeX * i + slopeZ * j)) > FLAT_TOLERANCE) return false;
      }
    }
    return true;
  };

  const beyond = (ix: number, iz: number, radiusSq: number): boolean => {
    const x = ix * cellSize - half;
    const z = iz * cellSize - half;
    return x * x + z * z > radiusSq;
  };
  /**
   * Does the triangle reach past where a curve world's ground is drawn fine? The point of a
   * triangle furthest from the centre is one of its corners, so one that does not lies wholly inside.
   */
  const reachesEdge = (x: number, z: number, leg: number, upper: boolean): boolean =>
    beyond(x + leg, z, fineSq) || beyond(x, z + leg, fineSq) ||
    (upper ? beyond(x + leg, z + leg, fineSq) : beyond(x, z, fineSq));

  const visit = (x: number, z: number, leg: number, upper: boolean): void => {
    if (leg > 1 && ((curve !== null && (!far || leg > 2) && reachesEdge(x, z, leg, upper)) || !isFlat(x, z, leg, upper))) {
      const h = leg >> 1;
      if (upper) {
        visit(x + h, z + h, h, true);
        visit(x, z + h, h, true);
        visit(x + h, z, h, true);
        visit(x + h, z + h, h, false);
      } else {
        visit(x, z, h, false);
        visit(x + h, z, h, false);
        visit(x, z + h, h, false);
        visit(x, z, h, true);
      }
      return;
    }
    leafX[leaves] = x;
    leafZ[leaves] = z;
    leafShape[leaves++] = upper ? leg | 8 : leg;
    // Lower: the corner at (x, z) and the two ends of the diagonal. Upper: the far corner and the same two.
    mark(upper ? x + leg : x, upper ? z + leg : z);
    mark(x, z + leg);
    mark(x + leg, z);
  };

  /** Pass 1 for the tile at (tx, tz): its leaves are added to those in hand, their vertices marked in `used`. */
  const cutTile = (tx: number, tz: number): void => {
    for (let z = tz * tileCells; z < (tz + 1) * tileCells; z += BLOCK) {
      const nearZ = Math.min(Math.abs(z * cellSize - half), Math.abs((z + BLOCK) * cellSize - half));
      for (let x = tx * tileCells; x < (tx + 1) * tileCells; x += BLOCK) {
        const nearX = Math.min(Math.abs(x * cellSize - half), Math.abs((x + BLOCK) * cellSize - half));
        // Blocks wholly past the end of the range are black, level and never seen: leave them out.
        if (nearX * nearX + nearZ * nearZ > endSq) continue;
        visit(x, z, BLOCK, false);
        visit(x, z, BLOCK, true);
      }
    }
  };

  // Pass 2: one geometry per tile, with its own compact vertex list.
  const positions = new Float32Array(tileVerts * 3);
  const normals = new Int8Array(tileVerts * 3);
  const indices = new Uint16Array(tileCells * tileCells * (withLod ? 12 : 6));
  // A vertex's number in the tile in hand, and the tile it was given for (`tileStamp`), both
  // kept by the vertex's place in the tile. A tile's leaves use no vertex outside it.
  const localOf = new Uint16Array(tileVerts);
  const stamp = new Uint16Array(tileVerts);
  // Outline of the triangle in hand: its corners plus the used vertices along its edges.
  const outlineX = new Int32Array(BLOCK * 3);
  const outlineZ = new Int32Array(BLOCK * 3);
  const outlineVertex = new Uint16Array(BLOCK * 3);
  let vertexCount = 0;
  let indexCount = 0;
  let tileStamp = 0;
  let minY = 0;
  let maxY = 0;

  const vertexAt = (ix: number, iz: number): number => {
    const index = iz * verts + ix;
    const local = (iz - originZ) * tileSide + ix - originX;
    if (stamp[local] === tileStamp) return localOf[local];
    stamp[local] = tileStamp;
    localOf[local] = vertexCount;
    const height = heights[index];
    const x = ix * cellSize - half;
    const z = iz * cellSize - half;
    // The box a tile is culled on reaches down to where the world's own curve draws each
    // vertex (nothing inside the radius, nothing on a world with another edge): see below.
    const low = curve ? height - worldDrop(Math.hypot(x, z) - curve.radius, curve.fall) : height;
    if (low < minY) minY = low;
    if (height > maxY) maxY = height;
    // The smooth normals steer shadow bias and the direction of erosion between flat-lit facets.
    const left = ix > 0 ? -1 : 0;
    const right = ix < verts - 1 ? 1 : 0;
    const up = iz > 0 ? -verts : 0;
    const down = iz < verts - 1 ? verts : 0;
    const slopeX = (heights[index + right] - heights[index + left]) / ((right - left) * cellSize);
    const slopeZ = (heights[index + down] - heights[index + up]) / (((down - up) / verts) * cellSize);
    const scale = 127 / Math.sqrt(slopeX * slopeX + 1 + slopeZ * slopeZ);
    const o = vertexCount * 3;
    positions[o] = x;
    positions[o + 1] = height;
    positions[o + 2] = z;
    normals[o] = Math.round(-slopeX * scale);
    normals[o + 1] = Math.round(scale);
    normals[o + 2] = Math.round(-slopeZ * scale);
    return vertexCount++;
  };

  /** Twice the signed area of the outline corner a → b → c, on the grid. */
  const turn = (a: number, b: number, c: number): number =>
    (outlineX[b] - outlineX[a]) * (outlineZ[c] - outlineZ[b]) - (outlineZ[b] - outlineZ[a]) * (outlineX[c] - outlineX[b]);

  let count = 0;
  /** Adds one edge of a triangle to the outline: its first corner, then the used vertices along it. */
  const edge = (fromX: number, fromZ: number, stepX: number, stepZ: number, leg: number): void => {
    for (let k = 0; k < leg; k++) {
      const ix = fromX + stepX * k;
      const iz = fromZ + stepZ * k;
      if (k > 0) {
        const x = ix - originX;
        const z = iz - originZ;
        // Blocks past rimEnd can be absent inside a tile. Preserve the outer
        // silhouette there exactly as on an edge shared with another tile.
        const inside = far && x > 0 && z > 0 && x < tileCells && z < tileCells && !beyond(ix, iz, endSq);
        if (inside ? !coarse[z * tileSide + x] : !used[iz * verts + ix]) continue;
      }
      outlineX[count] = ix;
      outlineZ[count] = iz;
      outlineVertex[count++] = vertexAt(ix, iz);
    }
  };

  const emit = (x: number, z: number, leg: number, upper: boolean): void => {
    // A single cell has no intermediate grid vertices on any edge. Visit the
    // same three corners in the same order as the outline below.
    if (leg === 1) {
      if (upper) {
        indices[indexCount++] = vertexAt(x, z + 1);
        indices[indexCount++] = vertexAt(x + 1, z + 1);
      } else {
        indices[indexCount++] = vertexAt(x, z);
        indices[indexCount++] = vertexAt(x, z + 1);
      }
      indices[indexCount++] = vertexAt(x + 1, z);
      return;
    }
    count = 0;
    // Counter-clockwise seen from above, like the grid triangles (and so facing up).
    if (upper) {
      edge(x, z + leg, 1, 0, leg);
      edge(x + leg, z + leg, 0, -1, leg);
      edge(x + leg, z, -1, 1, leg);
    } else {
      edge(x, z, 0, 1, leg);
      edge(x, z + leg, 1, -1, leg);
      edge(x + leg, z, -1, 0, leg);
    }
    // Clip corners off the outline until a triangle is left. A corner may go only if it is a
    // real corner and the cut does not run along an edge that still has vertices on it; a
    // convex outline always has one.
    while (count > 3) {
      let corner = -1;
      for (let k = 0; k < count && corner < 0; k++) {
        const before = (k + count - 1) % count;
        const after = (k + 1) % count;
        if (turn(before, k, after) === 0) continue;
        corner = k;
        for (let other = 0; other < count; other++) {
          if (other !== before && other !== k && other !== after && turn(before, after, other) === 0) corner = -1;
        }
      }
      if (corner < 0) return;
      indices[indexCount++] = outlineVertex[(corner + count - 1) % count];
      indices[indexCount++] = outlineVertex[corner];
      indices[indexCount++] = outlineVertex[(corner + 1) % count];
      count--;
      for (let k = corner; k < count; k++) {
        outlineX[k] = outlineX[k + 1];
        outlineZ[k] = outlineZ[k + 1];
        outlineVertex[k] = outlineVertex[k + 1];
      }
    }
    indices[indexCount++] = outlineVertex[0];
    indices[indexCount++] = outlineVertex[1];
    indices[indexCount++] = outlineVertex[2];
  };

  /** Pass 2 for one tile: its leaves (those in hand from `from` up to `to`) as one geometry, with the box it is culled on. */
  const emitTile = (tile: number, from: number, to: number): THREE.BufferGeometry => {
    // The stamp is sixteen bits: when the count comes round, the marks of the tiles before are wiped.
    if (++tileStamp > 0xffff) {
      stamp.fill(0);
      tileStamp = 1;
    }
    originX = (tile % tilesPerSide) * tileCells;
    originZ = Math.floor(tile / tilesPerSide) * tileCells;
    vertexCount = 0;
    indexCount = 0;
    minY = Infinity;
    maxY = -Infinity;
    for (let leaf = from; leaf < to; leaf++) {
      emit(leafX[leaf], leafZ[leaf], leafShape[leaf] & 7, leafShape[leaf] >= 8);
    }

    const full = indexCount;
    if (withLod && (reachesEdge(originX, originZ, tileCells, false) || reachesEdge(originX, originZ, tileCells, true))) {
      // The full cut is already emitted. A coarser traversal can only merge
      // siblings, so its leaves fit in this tile's old slice. Keep the detailed
      // marks untouched for later tiles, recuts, and every shared border.
      far = true;
      coarse.fill(0);
      leaves = from;
      cutTile(originX / tileCells, originZ / tileCells);
      for (let leaf = from; leaf < leaves; leaf++) {
        emit(leafX[leaf], leafZ[leaf], leafShape[leaf] & 7, leafShape[leaf] >= 8);
      }
      if (indexCount - full >= full) indexCount = full;
      far = false;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions.slice(0, vertexCount * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals.slice(0, vertexCount * 3), 3, true));
    geometry.setIndex(new THREE.BufferAttribute(indices.slice(0, indexCount), 1));
    geometry.setDrawRange(0, full);
    if (indexCount > full) geometry.userData.fullCount = full;
    const x0 = (tile % tilesPerSide) * tileCells * cellSize - half;
    const z0 = Math.floor(tile / tilesPerSide) * tileCells * cellSize - half;
    const span = tileCells * cellSize;
    // The surface tests the tile against this box, as the tile stands. The bend
    // draws it lower, never higher, so on a curve world the box of a tile that reaches past
    // the radius runs down to the lowest the world's own curve draws any of its vertices
    // (`minY`, see `vertexAt`): a tile whose ground the curve has brought into view is then
    // not culled. On the rover's dome the surface keeps the sphere round the box.
    // It reaches well beyond the few metres the dome lowers the visible ground.
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(x0, minY, z0), new THREE.Vector3(x0 + span, maxY, z0 + span));
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
    return geometry;
  };

  // `again`: the leaves of the few tiles a changed window reaches. Made at the first dig, for
  // four tiles (what a crater's window reaches at the most), and larger only if a window ever
  // reaches more.
  let scratchX = NO_LEAVES;
  let scratchZ = NO_LEAVES;
  let scratchShape = NO_SHAPES;
  /** The tiles `again` has in hand, and where each one's leaves begin in the scratch (one entry more than there are tiles). */
  const againTiles: number[] = [];
  const againStart: number[] = [];

  return {
    side: tilesPerSide,
    *all(): Generator<void, (THREE.BufferGeometry | null)[], void> {
      const maxLeaves = cells * cells * 2;
      leafX = new Uint16Array(maxLeaves);
      leafZ = new Uint16Array(maxLeaves);
      leafShape = new Uint8Array(maxLeaves);
      const tileStart = new Int32Array(tilesPerSide * tilesPerSide + 1);
      leaves = 0;
      for (let tz = 0; tz < tilesPerSide; tz++) {
        for (let tx = 0; tx < tilesPerSide; tx++) {
          yield;
          tileStart[tz * tilesPerSide + tx] = leaves;
          cutTile(tx, tz);
        }
      }
      tileStart[tilesPerSide * tilesPerSide] = leaves;

      const geometries: (THREE.BufferGeometry | null)[] = [];
      for (let tile = 0; tile < tilesPerSide * tilesPerSide; tile++) {
        if (tileStart[tile + 1] === tileStart[tile]) {
          geometries.push(null);
          continue;
        }
        yield;
        geometries.push(emitTile(tile, tileStart[tile], tileStart[tile + 1]));
      }
      leafX = NO_LEAVES;
      leafZ = NO_LEAVES;
      leafShape = NO_SHAPES;
      return geometries;
    },
    again(ix0, iz0, ix1, iz1, out) {
      if (released) return;
      // A changed height can refine the block it lies in (BLOCK cells either way), and a finer
      // block can put a new vertex on the border it shares with the next tile, whose outlines
      // then differ: so every tile whose cells, borders included, come within BLOCK of the window.
      const tx0 = Math.max(0, Math.ceil((ix0 - BLOCK) / tileCells) - 1);
      const tx1 = Math.min(tilesPerSide - 1, Math.floor((ix1 + BLOCK) / tileCells));
      const tz0 = Math.max(0, Math.ceil((iz0 - BLOCK) / tileCells) - 1);
      const tz1 = Math.min(tilesPerSide - 1, Math.floor((iz1 + BLOCK) / tileCells));
      if (tx1 < tx0 || tz1 < tz0) return;
      const room = (tx1 - tx0 + 1) * (tz1 - tz0 + 1) * tileCells * tileCells * 2;
      if (scratchX.length < room) {
        const size = Math.max(room, 4 * tileCells * tileCells * 2);
        scratchX = new Uint16Array(size);
        scratchZ = new Uint16Array(size);
        scratchShape = new Uint8Array(size);
      }
      leafX = scratchX;
      leafZ = scratchZ;
      leafShape = scratchShape;
      leaves = 0;
      againTiles.length = 0;
      againStart.length = 0;
      // Every one of them is cut before the first is emitted, as in `all`.
      for (let tz = tz0; tz <= tz1; tz++) {
        for (let tx = tx0; tx <= tx1; tx++) {
          againTiles.push(tz * tilesPerSide + tx);
          againStart.push(leaves);
          cutTile(tx, tz);
        }
      }
      againStart.push(leaves);
      for (let i = 0; i < againTiles.length; i++) {
        // A tile that draws nothing (wholly past the end of the range) has no geometry, now as at the build.
        if (againStart[i + 1] === againStart[i]) continue;
        out.push({ tile: againTiles[i], geometry: emitTile(againTiles[i], againStart[i], againStart[i + 1]) });
      }
      leafX = NO_LEAVES;
      leafZ = NO_LEAVES;
      leafShape = NO_SHAPES;
    },
    release() {
      released = true;
      used = NO_SHAPES;
    },
  };
}

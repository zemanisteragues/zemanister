/**
 * The visible ground of one world: flat-shaded, coloured from the world's GroundPalette, drawn
 * as a grid of tiles.
 *
 * The moon's height grid has 295 000 triangles, but most of them lie in the same plane as their
 * neighbours: level discs, the chunky facets of the plain and of the rim. The tiles draw
 * each such plane with as few triangles as it takes, using only grid vertices, so what is
 * drawn is the surface the wheels touch to within a few millimetres (see FLAT_TOLERANCE).
 * Tiles outside the view are culled.
 *
 * Because triangles no longer follow the grid, colour cannot ride on the vertices. Regolith,
 * craters, mountains, sand and bare rock are painted into a texture with one texel per grid
 * vertex. Roads, zone discs, lake beds and the layers of a cliff are painted in the fragment
 * shader instead (roads from a small distance map, discs from their circles, beds from their
 * height against the water, layers from the height itself): a grid cell is 1.7 m wide, far
 * too coarse to carry a clean edge.
 */
import * as THREE from 'three';
import { PALETTE, WORLD_LIST } from '../../config';
import { TRACK_RANGE, latticeLookup, sampleLattice, type Grid, type TerrainField } from './field';
import { clamp01, createNoise2D, fbm, smoothstep } from './noise';
import type { SurfaceLook } from './spec';

export interface TerrainSurface {
  /**
   * The tiles, in one group named "terrain". Its vertices are the field's own, measured from
   * the field's centre: whoever adds it to the scene moves the group to the world's centre.
   */
  readonly object: THREE.Group;
  /** The two textures, so they can be sent to the GPU before the world is first shown. */
  readonly textures: readonly THREE.Texture[];
  dispose(): void;
}

/**
 * Every world's ground is drawn by one shader program, so the lists the shader loops over have
 * one length for all of them: the longest any world needs. Spare entries lie far off the map.
 */
const ZONE_SLOTS = Math.max(1, ...WORLD_LIST.map((world) => world.zones.length));
const BASIN_SLOTS = Math.max(1, ...WORLD_LIST.map((world) => world.basins.length));
const FAR_AWAY = 1e6;

/** Slope at which open ground starts to show as bare rock, and where it is all rock (see SurfaceLook.strata). */
const CLIFF_FROM = 0.62;
const CLIFF_FULL = 1.15;
/** The layers of that rock: bands per metre of height (radians), as the shader draws them. */
const STRATA_PITCH = 1.55;
/** Grid cells either side over which a vertex of the rim, or of a dune, is compared with its surroundings. */
const RELIEF_REACH = 4;
/**
 * The albedo patches are tens of metres across, so their noise is worked out on every
 * fourth grid vertex and filled in between: a sixteenth of the noise calls for the same look.
 */
const PATCH_STEP = 4;

/** The largest triangle drawn has legs this many grid cells long: the biggest facet the field makes. */
const BLOCK = 4;
/** Grid cells along the side of a tile (a multiple of BLOCK): tiles of 82.5 m, 8 × 8 of them on the moon. */
const TILE_CELLS = 48;
/**
 * Grid triangles count as one plane if merging them moves no vertex by more than this, metres.
 * Enough to take in the faint outer skirts of craters and road shoulders; far too little for
 * a wheel to be seen floating or sunk.
 */
const FLAT_TOLERANCE = 0.004;

export function buildSurface(field: TerrainField, look: SurfaceLook, maxAnisotropy: number): TerrainSurface {
  const paint = new THREE.DataTexture(paintGround(field, look), field.verts, field.verts, THREE.RGBAFormat, THREE.UnsignedByteType);
  paint.colorSpace = THREE.SRGBColorSpace;
  paint.magFilter = THREE.LinearFilter;
  // The far ground is seen at a grazing angle: without these the texels there would shimmer.
  paint.minFilter = THREE.LinearMipmapLinearFilter;
  paint.generateMipmaps = true;
  paint.anisotropy = Math.min(4, maxAnisotropy);
  paint.needsUpdate = true;

  const trackMap = new THREE.DataTexture(
    field.trackMap,
    field.trackResolution,
    field.trackResolution,
    THREE.RedFormat,
    THREE.UnsignedByteType,
  );
  trackMap.magFilter = THREE.LinearFilter;
  trackMap.minFilter = THREE.LinearFilter;
  trackMap.generateMipmaps = false;
  trackMap.unpackAlignment = 1;
  trackMap.needsUpdate = true;

  // Texel centres of the paint sit on the grid vertices, and the grid is centred on the group's origin.
  const material = createMaterial(paint, 1 / (field.cellSize * field.verts), trackMap, 1 / field.size, look);
  const geometries = buildTiles(field);
  const object = new THREE.Group();
  object.name = 'terrain';
  object.matrixAutoUpdate = false;
  for (const geometry of geometries) {
    const tile = new THREE.Mesh(geometry, material);
    tile.receiveShadow = true;
    // Open ground throws no shadow worth a pass. A canyon wall or a mesa does: without it the
    // canyon floor is lit as if the walls were not there. Only the tiles such a shape stands on cast.
    const box = geometry.boundingBox;
    if (box) {
      tile.castShadow = field.casters.some(
        (caster) => caster.x0 < box.max.x && caster.x1 > box.min.x && caster.z0 < box.max.z && caster.z1 > box.min.z,
      );
    }
    tile.matrixAutoUpdate = false;
    object.add(tile);
  }

  return {
    object,
    textures: [paint, trackMap],
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      material.dispose();
      paint.dispose();
      trackMap.dispose();
    },
  };
}

/**
 * Cuts the height grid into tiles of merged triangles.
 *
 * Every 4 × 4 block of cells is two right triangles, split along the same diagonal as the
 * cells (and Rapier). A triangle whose grid vertices all lie in one plane is drawn whole;
 * otherwise it is cut into four of half the size, down to single grid triangles. A big
 * triangle next to smaller ones takes their corners into its outline, so no vertex ever
 * sits in the middle of a neighbour's edge (where rounding would open pinhole cracks).
 */
function buildTiles(field: TerrainField): THREE.BufferGeometry[] {
  const { verts, cells, cellSize, heights, size } = field;
  const half = size / 2;
  const tilesPerSide = cells / TILE_CELLS;
  const endSq = field.rimEnd * field.rimEnd;

  // Pass 1: the triangles ("leaves"), tile by tile, and every grid vertex one of them uses.
  const maxLeaves = cells * cells * 2;
  const leafX = new Uint16Array(maxLeaves);
  const leafZ = new Uint16Array(maxLeaves);
  /** Leg length in cells, plus 8 for the upper-right triangle of its square. */
  const leafShape = new Uint8Array(maxLeaves);
  const tileStart = new Int32Array(tilesPerSide * tilesPerSide + 1);
  const used = new Uint8Array(verts * verts);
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

  const visit = (x: number, z: number, leg: number, upper: boolean): void => {
    if (leg > 1 && !isFlat(x, z, leg, upper)) {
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
    used[(upper ? z + leg : z) * verts + (upper ? x + leg : x)] = 1;
    used[(z + leg) * verts + x] = 1;
    used[z * verts + x + leg] = 1;
  };

  for (let tz = 0; tz < tilesPerSide; tz++) {
    for (let tx = 0; tx < tilesPerSide; tx++) {
      tileStart[tz * tilesPerSide + tx] = leaves;
      for (let z = tz * TILE_CELLS; z < (tz + 1) * TILE_CELLS; z += BLOCK) {
        const nearZ = Math.min(Math.abs(z * cellSize - half), Math.abs((z + BLOCK) * cellSize - half));
        for (let x = tx * TILE_CELLS; x < (tx + 1) * TILE_CELLS; x += BLOCK) {
          const nearX = Math.min(Math.abs(x * cellSize - half), Math.abs((x + BLOCK) * cellSize - half));
          // Blocks wholly past the end of the range are black, level and never seen: leave them out.
          if (nearX * nearX + nearZ * nearZ > endSq) continue;
          visit(x, z, BLOCK, false);
          visit(x, z, BLOCK, true);
        }
      }
    }
  }
  tileStart[tilesPerSide * tilesPerSide] = leaves;

  // Pass 2: one geometry per tile, with its own compact vertex list.
  const tileVerts = (TILE_CELLS + 1) * (TILE_CELLS + 1);
  const positions = new Float32Array(tileVerts * 3);
  const normals = new Int8Array(tileVerts * 3);
  const indices = new Uint16Array(TILE_CELLS * TILE_CELLS * 6);
  const localOf = new Uint16Array(verts * verts);
  const stamp = new Uint16Array(verts * verts);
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
    if (stamp[index] === tileStamp) return localOf[index];
    stamp[index] = tileStamp;
    localOf[index] = vertexCount;
    const height = heights[index];
    if (height < minY) minY = height;
    if (height > maxY) maxY = height;
    // Smooth normals: the lighting is flat-shaded from the faces, these only steer the shadow bias.
    const left = ix > 0 ? -1 : 0;
    const right = ix < verts - 1 ? 1 : 0;
    const up = iz > 0 ? -verts : 0;
    const down = iz < verts - 1 ? verts : 0;
    const slopeX = (heights[index + right] - heights[index + left]) / ((right - left) * cellSize);
    const slopeZ = (heights[index + down] - heights[index + up]) / (((down - up) / verts) * cellSize);
    const scale = 127 / Math.sqrt(slopeX * slopeX + 1 + slopeZ * slopeZ);
    const o = vertexCount * 3;
    positions[o] = ix * cellSize - half;
    positions[o + 1] = height;
    positions[o + 2] = iz * cellSize - half;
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
      if (k > 0 && used[iz * verts + ix] === 0) continue;
      outlineX[count] = ix;
      outlineZ[count] = iz;
      outlineVertex[count++] = vertexAt(ix, iz);
    }
  };

  const emit = (x: number, z: number, leg: number, upper: boolean): void => {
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

  const geometries: THREE.BufferGeometry[] = [];
  for (let tile = 0; tile < tilesPerSide * tilesPerSide; tile++) {
    if (tileStart[tile + 1] === tileStart[tile]) continue;
    tileStamp++;
    vertexCount = 0;
    indexCount = 0;
    minY = Infinity;
    maxY = -Infinity;
    for (let leaf = tileStart[tile]; leaf < tileStart[tile + 1]; leaf++) {
      emit(leafX[leaf], leafZ[leaf], leafShape[leaf] & 7, leafShape[leaf] >= 8);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions.slice(0, vertexCount * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals.slice(0, vertexCount * 3), 3, true));
    geometry.setIndex(new THREE.BufferAttribute(indices.slice(0, indexCount), 1));
    const x0 = (tile % tilesPerSide) * TILE_CELLS * cellSize - half;
    const z0 = Math.floor(tile / tilesPerSide) * TILE_CELLS * cellSize - half;
    const span = TILE_CELLS * cellSize;
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(x0, minY, z0), new THREE.Vector3(x0 + span, maxY, z0 + span));
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
    geometries.push(geometry);
  }
  return geometries;
}

/**
 * The colour of the ground at every grid vertex, as sRGB bytes (RGBA, row by row). The fourth
 * byte is not opacity: it says how much of the vertex is bare, layered rock, and the shader
 * draws the layers there (see SurfaceLook.strata).
 */
function paintGround(field: TerrainField, look: SurfaceLook): Uint8Array {
  const { verts, cellSize, heights, size } = field;
  const half = size / 2;
  const grid: Grid = { cells: field.cells, verts, size, half, cellSize };
  const pixels = new Uint8Array(verts * verts * 4);
  const palette = look.palette;

  const ground = new THREE.Color(palette.ground);
  const dark = new THREE.Color(palette.groundDark);
  const light = new THREE.Color(palette.groundLight);
  const crater = new THREE.Color(palette.crater);
  const rock = new THREE.Color(palette.rock);
  const rockDark = new THREE.Color(palette.rockDark);
  // The dark rock pulled towards the palette's peak tint: on the moon the sky's deep
  // blue-violet, "cooler towards the top".
  const peak = new THREE.Color(palette.rockDark).lerp(new THREE.Color(palette.peak), 0.55);
  // The sky below the horizon is this colour (dimmed, because unlike the sky the rock is lit).
  const beyond = new THREE.Color(palette.horizon).multiplyScalar(0.55);
  const sand = new THREE.Color(palette.sand ?? palette.groundLight);
  const bed = new THREE.Color(palette.bed ?? palette.groundLight);
  const cliffs = look.strata > 0;

  // Colours are worked out in linear light and stored sRGB-encoded, so eight bits are enough
  // for the dark rock too. The table is fine enough that no encoded step is skipped.
  const steps = 4096;
  const encode = new Uint8Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const c = i / steps;
    encode[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
  }
  const write = (o: number, r: number, g: number, b: number, layered: number): void => {
    pixels[o] = encode[(clamp01(r) * steps + 0.5) | 0];
    pixels[o + 1] = encode[(clamp01(g) * steps + 0.5) | 0];
    pixels[o + 2] = encode[(clamp01(b) * steps + 0.5) | 0];
    pixels[o + 3] = (clamp01(layered) * 255 + 0.5) | 0;
  };

  const patchNoise = createNoise2D(look.seed);
  const grainNoise = createNoise2D(look.seed + 1);
  const patchAt = latticeLookup(
    grid,
    sampleLattice(grid, PATCH_STEP, (x, z) => fbm(patchNoise, x / 46, z / 46, 2, 2.3, 0.5)),
    PATCH_STEP,
  );
  // Nothing is drawn past the end of the range, but filtering reads a little way beyond it.
  const paintedSq = (field.rimEnd + 2 * cellSize) ** 2;
  /** Mean height of the ground a few cells either side of a vertex: what it stands above or lies below. */
  const around = (ix: number, iz: number): number => {
    const x0 = Math.max(ix - RELIEF_REACH, 0);
    const x1 = Math.min(ix + RELIEF_REACH, verts - 1);
    const z0 = Math.max(iz - RELIEF_REACH, 0);
    const z1 = Math.min(iz + RELIEF_REACH, verts - 1);
    return (heights[iz * verts + x0] + heights[iz * verts + x1] + heights[z0 * verts + ix] + heights[z1 * verts + ix]) / 4;
  };

  for (let iz = 0; iz < verts; iz++) {
    const z = iz * cellSize - half;
    const up = iz > 0 ? -verts : 0;
    const down = iz < verts - 1 ? verts : 0;
    for (let ix = 0; ix < verts; ix++) {
      const x = ix * cellSize - half;
      const index = iz * verts + ix;
      if (x * x + z * z > paintedSq) {
        write(index * 4, beyond.r, beyond.g, beyond.b, 0);
        continue;
      }
      const height = heights[index];
      const left = ix > 0 ? -1 : 0;
      const right = ix < verts - 1 ? 1 : 0;
      const slopeX = (heights[index + right] - heights[index + left]) / ((right - left) * cellSize);
      const slopeZ = (heights[index + down] - heights[index + up]) / (((down - up) / verts) * cellSize);
      const slope = Math.hypot(slopeX, slopeZ);

      // Regolith: broad albedo patches, lighter on swells, darker in hollows and on slopes.
      const patch = patchAt(ix, iz);
      // The constant leans the whole plain a touch dark, so tracks and discs stand out on it.
      const tone = clamp(
        patch * 0.75 + clamp(height / 1.6, -1, 1) * 0.3 - smoothstep(0.1, 0.55, slope) * 0.5 - 0.16,
        -1,
        1,
      );
      const toward = tone > 0 ? light : dark;
      const amount = Math.abs(tone) * 0.8;
      let r = ground.r + (toward.r - ground.r) * amount;
      let g = ground.g + (toward.g - ground.g) * amount;
      let b = ground.b + (toward.b - ground.b) * amount;

      const floor = field.craterFloor[index];
      if (floor > 0) {
        const k = smoothstep(0, 0.75, floor) * 0.85;
        r += (crater.r - r) * k;
        g += (crater.g - g) * k;
        b += (crater.b - b) * k;
      }
      const lip = field.craterRim[index];
      if (lip > 0) {
        const k = lip * 0.7;
        r += (light.r - r) * k;
        g += (light.g - g) * k;
        b += (light.b - b) * k;
      }

      const mountain = field.mountain[index];

      // Dune sand, paler on the crests and darker in the troughs: under a sun that shines
      // along the crests the shading alone would not tell one dune from the next.
      const dune = field.sand ? field.sand[index] * (1 - mountain) : 0;
      if (dune > 0) {
        const k = dune * 0.88;
        const lit = 1 + 0.07 * tone + 0.16 * clamp((height - around(ix, iz)) / 0.7, -1, 1);
        r += (sand.r * lit - r) * k;
        g += (sand.g * lit - g) * k;
        b += (sand.b * lit - b) * k;
      }
      const silt = field.bed ? field.bed[index] : 0;
      if (silt > 0) {
        const k = silt * 0.8;
        r += (bed.r - r) * k;
        g += (bed.g - g) * k;
        b += (bed.b - b) * k;
      }

      // Bare rock wherever open ground stands too steep to hold dust: canyon walls, the cliffs
      // of a mesa. Not a crater's bowl, which is dust all the way down, nor the lee of a dune.
      let layered = 0;
      if (cliffs && floor === 0 && lip === 0) {
        const cliff = smoothstep(CLIFF_FROM, CLIFF_FULL, slope) * (1 - dune);
        if (cliff > 0) {
          const deep = smoothstep(1.2, 3, slope);
          const shade = 1 + 0.09 * grainNoise(x * 0.07, z * 0.07);
          r += ((rock.r + (rockDark.r - rock.r) * deep) * shade - r) * cliff;
          g += ((rock.g + (rockDark.g - rock.g) * deep) * shade - g) * cliff;
          b += ((rock.b + (rockDark.b - rock.b) * deep) * shade - b) * cliff;
          layered = cliff;
        }
      }

      if (mountain > 0) {
        const altitude = clamp01(height / look.peakHeight);
        const lower = smoothstep(0.02, 0.5, altitude);
        const upper = smoothstep(0.4, 1, altitude);
        let mr = rock.r + (rockDark.r - rock.r) * lower;
        let mg = rock.g + (rockDark.g - rock.g) * lower;
        let mb = rock.b + (rockDark.b - rock.b) * lower;
        mr += (peak.r - mr) * upper;
        mg += (peak.g - mg) * upper;
        mb += (peak.b - mb) * upper;
        // Strata: faint lighter bands so the faces read as layered rock, not one tone.
        const band = 1 + 0.1 * Math.sin(height * 0.55 + patch * 5);
        // Gullies darker, spurs lighter: keeps the relief readable on the side the sun
        // hits square-on, where every facet would otherwise be lit alike.
        // Plus slow blotches of lighter and darker stone.
        const shade =
          band * (1 - 0.3 * clamp((around(ix, iz) - height) / 6, -1, 1)) * (1 + 0.09 * grainNoise(x * 0.07, z * 0.07));
        r += (mr * shade - r) * mountain;
        g += (mg * shade - g) * mountain;
        b += (mb * shade - b) * mountain;
        // The faces of the rim are layered like any other cliff; its tops and its skirt are not.
        if (cliffs) layered = Math.max(layered, mountain * smoothstep(CLIFF_FROM, CLIFF_FULL, slope));
      }

      const distanceSq = x * x + z * z;
      if (distanceSq > field.rimFadeStart * field.rimFadeStart) {
        // The far side of the range dissolves into the sky instead of ending at an edge.
        const k = smoothstep(field.rimFadeStart, field.rimEnd - 5, Math.sqrt(distanceSq));
        r += (beyond.r - r) * k;
        g += (beyond.g - g) * k;
        b += (beyond.b - b) * k;
        layered *= 1 - k;
      }

      // A little grain so neighbouring facets never share exactly one tone.
      const grain = 1 + 0.045 * grainNoise(x * 0.83, z * 0.83);
      write(index * 4, r * grain, g * grain, b * grain, layered);
    }
  }
  return pixels;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * `paintScale` and `trackScale` turn ground metres into texture coordinates (both maps are
 * centred on the tiles' own origin). Plain numbers on purpose: the material lives as long as
 * the world and must not hold on to the field.
 *
 * Each world has its own material, and all of them compile to the same program: what differs
 * between worlds is in the textures and the uniforms, never in the shader text.
 */
function createMaterial(
  paint: THREE.DataTexture,
  paintScale: number,
  trackMap: THREE.DataTexture,
  trackScale: number,
  look: SurfaceLook,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    flatShading: true,
    roughness: 0.95,
    metalness: 0,
  });

  const palette = look.palette;
  const road = new THREE.Color(palette.road);
  const pad = new THREE.Color(palette.ground).lerp(road, 0.62);
  const zones: THREE.Vector3[] = [];
  for (let i = 0; i < ZONE_SLOTS; i++) {
    const zone = look.zones[i];
    zones.push(zone ? new THREE.Vector3(zone.x, zone.z, zone.radius) : new THREE.Vector3(FAR_AWAY, FAR_AWAY, 0));
  }
  // Lake beds: dry and pale above the water, damp and dark below it, darker with depth.
  const basins: THREE.Vector4[] = [];
  for (let i = 0; i < BASIN_SLOTS; i++) {
    const basin = look.basins[i];
    basins.push(basin ? new THREE.Vector4(basin.x, basin.z, basin.radius, basin.waterLevel) : new THREE.Vector4(FAR_AWAY, FAR_AWAY, 0, 0));
  }
  const shore = new THREE.Color(palette.road).lerp(new THREE.Color(PALETTE.hull), 0.3);
  const damp = new THREE.Color(palette.groundDark).lerp(new THREE.Color(palette.crater), 0.6);
  const deep = new THREE.Color(palette.crater).lerp(new THREE.Color(palette.peak), 0.5);
  // How strongly the layers of bare rock show, and how many there are to the metre.
  const strata = new THREE.Vector2(look.strata, STRATA_PITCH);

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPaint = { value: paint };
    shader.uniforms.uPaintScale = { value: paintScale };
    shader.uniforms.uTrackMap = { value: trackMap };
    shader.uniforms.uTrackColor = { value: road };
    shader.uniforms.uPadColor = { value: pad };
    shader.uniforms.uZones = { value: zones };
    shader.uniforms.uInvSize = { value: trackScale };
    shader.uniforms.uBasins = { value: basins };
    shader.uniforms.uShoreColor = { value: shore };
    shader.uniforms.uDampColor = { value: damp };
    shader.uniforms.uDeepColor = { value: deep };
    shader.uniforms.uStrata = { value: strata };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      // Metres from the centre of this world's field: the tiles' own space, whatever the
      // group they hang in is moved by.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uPaint;
        uniform float uPaintScale;
        uniform sampler2D uTrackMap;
        uniform vec3 uTrackColor;
        uniform vec3 uPadColor;
        uniform vec3 uZones[${ZONE_SLOTS}];
        uniform float uInvSize;
        uniform vec4 uBasins[${BASIN_SLOTS}];
        uniform vec3 uShoreColor;
        uniform vec3 uDampColor;
        uniform vec3 uDeepColor;
        uniform vec2 uStrata;
        varying vec3 vGround;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          vec2 groundXZ = vGround.xz;
          vec4 paint = texture2D(uPaint, groundXZ * uPaintScale + 0.5);
          vec3 regolith = diffuseColor.rgb * paint.rgb;

          // Bare rock lies in layers. They are drawn from the height itself, so they run
          // level and unbroken across every facet of a cliff, however coarse the ground is.
          float layer = sin(vGround.y * uStrata.y + 1.7 * sin(vGround.y * uStrata.y * 0.37 + 0.6));
          regolith *= 1.0 + uStrata.x * paint.a * (smoothstep(-0.35, 0.35, layer) - 0.6);

          // Signed distance to the nearest zone disc (negative inside).
          float padDistance = 1.0e4;
          for (int i = 0; i < ${ZONE_SLOTS}; i++) {
            padDistance = min(padDistance, distance(groundXZ, uZones[i].xy) - uZones[i].z);
          }

          // Distance to the nearest road centre-line in half-widths: 1.0 is the track edge.
          float across = texture2D(uTrackMap, groundXZ * uInvSize + 0.5).r * ${TRACK_RANGE.toFixed(1)};
          float trackAA = min(fwidth(across), 0.6);
          float track = 1.0 - smoothstep(0.92 - trackAA, 1.04 + trackAA, across);
          // Loose dust thrown to the sides: a soft darker shoulder that outlines the track.
          float shoulder = 1.0 - smoothstep(1.0, 1.7, across);
          // Two faint wheel ruts either side of the centre-line.
          float ruts = (1.0 - smoothstep(0.07, 0.2 + trackAA, abs(across - 0.52))) * track;

          vec3 ground = regolith * (1.0 - 0.14 * shoulder);
          vec3 packed = mix(uTrackColor, regolith, 0.1) * (1.0 - 0.1 * ruts);
          ground = mix(ground, packed, track);

          float padAA = fwidth(padDistance);
          float onPad = 1.0 - smoothstep(-0.25 - padAA, 0.25 + padAA, padDistance);
          // The same dusty shoulder around a disc, and a scraped band just inside its edge
          // where the grader turned.
          ground *= 1.0 - 0.14 * (1.0 - smoothstep(0.0, 2.2, padDistance)) * (1.0 - onPad);
          float scrape = (1.0 - smoothstep(0.25, 0.6 + padAA, abs(padDistance + 1.2))) * 0.11;
          ground = mix(ground, mix(uPadColor, regolith, 0.15) * (1.0 - scrape), onPad);

          for (int i = 0; i < ${BASIN_SLOTS}; i++) {
            float inBasin = 1.0 - smoothstep(-2.0, 0.0, distance(groundXZ, uBasins[i].xy) - uBasins[i].z);
            if (inBasin <= 0.0) continue;
            // Metres above the still water. The waterline is drawn from the height itself,
            // so it is level and sharp however coarse the ground is.
            float above = vGround.y - uBasins[i].w;
            float lineAA = fwidth(above);
            float wet = 1.0 - smoothstep(0.02 - lineAA, 0.1 + lineAA, above);
            // Palest where the water last reached, easing into the pad colour up the beach.
            vec3 beach = mix(mix(uShoreColor, regolith, 0.12), ground, smoothstep(0.1, max(0.3, -uBasins[i].w), above));
            vec3 bed = mix(uDampColor, uDeepColor, smoothstep(0.0, 2.4, -above));
            bed = mix(bed, regolith * 0.6, 0.2);
            ground = mix(ground, mix(beach, bed, wet), inBasin);
          }

          diffuseColor.rgb = ground;
        }`,
      );
  };
  material.customProgramCacheKey = () => 'outpost-terrain-tiles';
  return material;
}

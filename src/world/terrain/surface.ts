/**
 * The visible ground of one world: flat-shaded, coloured from the world's GroundPalette, drawn
 * as a grid of tiles.
 *
 * The moon's height grid has 295 000 triangles, but most of them lie in the same plane as their
 * neighbours: level discs, the chunky facets of the plain and of the rim. The tiles draw
 * each such plane with as few triangles as it takes, using only grid vertices, so what is
 * drawn is the surface the wheels touch to within a few millimetres. Tiles outside the view
 * are culled. The cutting is done in tiles.ts (`createTileCutter`; see FLAT_TOLERANCE there):
 * the cutter is handed the grid's numbers and the heights and gives back one geometry a tile.
 * What is done here is the rest: the paint, the material, and a mesh on each geometry.
 *
 * Because triangles no longer follow the grid, colour cannot ride on the vertices. Regolith,
 * craters, mountains, bare rock and the landforms' own colours (sand, ice, lava, grass, a
 * shade) are painted into a texture with one texel per grid vertex. Roads, zone discs, lake
 * beds, a sea's waterline, glowing ground and the layers of a cliff are painted in the
 * fragment shader instead (roads and glow from small maps, discs from their circles, beds
 * from their height against the water, layers from the height itself): a grid cell is 1.7 m
 * wide, far too coarse to carry a clean edge.
 *
 * A WORLD THAT ENDS IN ITS OWN CURVE (src/contract/edge.ts) stands level past its radius and
 * is drawn lower than it stands: every vertex is bent in the vertex shader (src/render/bend.ts).
 * Three things follow from that, and only past the radius (the first two are the cutter's,
 * in tiles.ts; the third is done here):
 *  - the ground is drawn at full grid resolution from where it starts to come level out to
 *    `rimEnd`, however flat it is: a curve is drawn by its vertices, and a merged plane of
 *    7 m would be drawn as a chord of it;
 *  - a tile's culling box holds the tile as the world's own curve draws it, as well as where
 *    it stands;
 *  - the fragment shader paints the far side: as the rover drives out past the radius, the
 *    ground out there turns to one plain colour with a faint mottle on the grid's own axes
 *    (see `createMaterial`).
 * Inside the radius, and on every other world, nothing of this applies.
 *
 * A GROUND THAT IS DUG (a meteor's crater: `TerrainWorldApi.dig`, contract/meteors.ts) keeps
 * its cutter and its paint's bytes, and `redraw` changes the picture where the heights
 * changed: the one to four tiles the bowl's window reaches are cut again by the code that cut
 * them, their geometries swapped, and the bowl is STAINED into the paint (`stainBowl`): its
 * floor towards the palette's crater colour, its lip and apron towards the pale ground, as
 * ratios of the world's own ground colour, so that a bowl on a shaded plain is dark on dark.
 * A bowl kept from an earlier visit is in the heights when the field is built and is stained
 * by the same code before the paint is first sent. A ground that is never dug keeps neither.
 *
 * Like the field, the surface is built in steps that yield (`buildSurfaceSteps`).
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { EDGE } from '../../contract/edge';
import { FRESH } from '../../contract/meteors';
import { BEND, BEND_SLOTS, BEND_UNIFORM } from '../../render/bend';
import { GROUND_FINISH, makeGrain } from './grain';
import type { Crater } from './craters';
import { TRACK_RANGE, bowlT, bowlWindow, building, finish, latticeLookup, sampleLattice, type BowlWindow, type Grid, type TerrainField } from './field';
import { clamp01, createNoise2D, fbm, smoothstep } from './noise';
import type { SurfaceLook } from './spec';
import { createTileCutter } from './tiles';

export interface TerrainSurface {
  /**
   * The tiles, in one group named "terrain". Its vertices are the field's own, measured from
   * the field's centre: whoever adds it to the scene moves the group to the world's centre.
   */
  readonly object: THREE.Group;
  /** The textures, uploaded before the world is first shown. */
  readonly textures: readonly THREE.Texture[];
  /**
   * The ground inside the vertex window was dug (`bowl`, the field's own space): cut its tiles
   * again, swap their geometries (the old ones are disposed), stain the paint and send it.
   * Returns how many tiles were cut. Only on a surface built `diggable`.
   */
  redraw?(ix0: number, iz0: number, ix1: number, iz1: number, bowl: Readonly<Crater>): number;
  dispose(): void;
}

/** Spare entries of the shader's disc and basin lists (see `terrainSlots` in spec.ts) lie far off the map. */
const FAR_AWAY = 1e6;
/**
 * Glowing ground is emissive paint, not a lamp. Where it glows fully the ground gives up this
 * share of its lit colour (GLOW_DIMS) and takes this share of the glow colour instead
 * (GLOW_STRENGTH), in the same tone-mapped material as everything else on it. The two add up
 * to about the knee of the tone curve at the brightest, below the default bloom range.
 */
const GLOW_STRENGTH = 0.55;
const GLOW_DIMS = 0.8;
/** The lines of a plain's polygon pattern: this wide (metres, about two texels), this much darker. */
const PATTERN_LINE = 2.4;
const PATTERN_DARK = 0.16;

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
/**
 * The plain is painted a touch darker than the palette's ground, so tracks and discs stand
 * out on it: a tone of this much below 0 where no patch, swell or slope says otherwise.
 */
const PLAIN_LEAN = 0.16;
/** How far a full tone (±1) takes the ground towards the palette's light or dark ground. */
const TONE_REACH = 0.8;

/** A number as GLSL wants a float written. */
const glsl = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/**
 * The paint is worked out in linear light and stored sRGB-encoded, so eight bits are enough
 * for the dark rock too. The table that encodes is fine enough that no encoded step is skipped.
 */
const ENCODE_STEPS = 4096;
let encodeTable: Uint8Array | null = null;
let decodeTable: Float32Array | null = null;

/** Linear light (0 … 1, in ENCODE_STEPS steps) to an sRGB byte. One table for every world. */
function srgbEncode(): Uint8Array {
  if (!encodeTable) {
    encodeTable = new Uint8Array(ENCODE_STEPS + 1);
    for (let i = 0; i <= ENCODE_STEPS; i++) {
      const c = i / ENCODE_STEPS;
      encodeTable[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
    }
  }
  return encodeTable;
}

/** An sRGB byte back to linear light: for paint that is changed after it was laid (`stainBowl`). */
function srgbDecode(): Float32Array {
  if (!decodeTable) {
    decodeTable = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const c = i / 255;
      decodeTable[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
  }
  return decodeTable;
}

/** What a fresh bowl multiplies the paint by, per channel, in linear light: full on its floor, full on its lip. */
interface BowlStain {
  readonly floor: readonly [number, number, number];
  readonly lip: readonly [number, number, number];
}

/**
 * Ratios of the world's own ground colour, not colours: the palette's crater colour and its
 * pale ground, each over its ground. A bowl on Mercury's night side is then dark on dark.
 */
function bowlStain(look: SurfaceLook): BowlStain {
  const ground = new THREE.Color(look.palette.ground);
  const crater = new THREE.Color(look.palette.crater);
  const light = new THREE.Color(look.palette.groundLight);
  const over = (a: number, b: number): number => (b > 1e-4 ? a / b : 1);
  return {
    floor: [over(crater.r, ground.r), over(crater.g, ground.g), over(crater.b, ground.b)],
    lip: [over(light.r, ground.r), over(light.g, ground.g), over(light.b, ground.b)],
  };
}

const stainSpan: BowlWindow = { ix0: 0, iz0: 0, ix1: 0, iz1: 0 };

/**
 * Colour one fresh bowl (the field's own space) into the paint's bytes: every texel of its
 * window, by how far out of the bowl its vertex lies (`bowlT`, as `digBowl` reckons it). The
 * floor is darkened as a seeded crater's is (`paintGround`), the lip and the apron paled a
 * little more than a seeded one's, out to the bowl's whole reach: new ground thrown over old.
 * The fourth byte (bare rock) is left as it is.
 */
function stainBowl(pixels: Uint8Array, grid: Grid, bowl: Readonly<Crater>, stain: BowlStain): void {
  const { verts, half, cellSize } = grid;
  const encode = srgbEncode();
  const decode = srgbDecode();
  bowlWindow(bowl, grid, stainSpan);
  for (let iz = stainSpan.iz0; iz <= stainSpan.iz1; iz++) {
    const dz = iz * cellSize - half - bowl.z;
    for (let ix = stainSpan.ix0; ix <= stainSpan.ix1; ix++) {
      const t = bowlT(bowl, ix * cellSize - half - bowl.x, dz);
      if (t >= FRESH.reach) continue;
      const k = t < 1 ? smoothstep(0, 0.75, 1 - t * t) * 0.85 : 0;
      const w = (t < 1 ? t * t * t * t : Math.max(1 - smoothstep(1, 1.9, t), 0.5 * (1 - smoothstep(1, FRESH.reach, t)))) * 0.8;
      const o = (iz * verts + ix) * 4;
      for (let c = 0; c < 3; c++) {
        const lit = decode[pixels[o + c]] * (1 + (stain.floor[c] - 1) * k) * (1 + (stain.lip[c] - 1) * w);
        pixels[o + c] = encode[(clamp01(lit) * ENCODE_STEPS + 0.5) | 0];
      }
    }
  }
}

export function buildSurface(field: TerrainField, look: SurfaceLook, maxAnisotropy: number): TerrainSurface {
  return finish(buildSurfaceSteps(field, look, maxAnisotropy));
}

// A sphere around a tile that drops away at the horizon can reach far back into
// view. The cutter's box already contains the whole tile, from the flat shadow
// pass down to its deepest curve. Only translation changes, even during flight.
const tileBox = new THREE.Box3();
const tileOffset = new THREE.Vector3();
function tileInView(this: THREE.Mesh, frustum: THREE.Frustum | THREE.FrustumArray): boolean {
  const box = this.geometry.boundingBox;
  // The rover's dome, the lean and the roll can move vertices outside that
  // box. Keep the existing sphere test and its view corrections in those cases.
  if (!box || BEND[2] || BEND[11] || BEND[21]) return frustum.intersectsObject(this);
  tileOffset.setFromMatrixPosition(this.matrixWorld);
  return frustum.intersectsBox(tileBox.copy(box).translate(tileOffset));
}

/**
 * `buildSurface` in pieces of about a millisecond or less: it yields between them. `diggable`:
 * the ground may be dug while the game runs (`craters.fresh` in its data), so the surface keeps
 * what `redraw` needs.
 */
export function* buildSurfaceSteps(field: TerrainField, look: SurfaceLook, maxAnisotropy: number, diggable = false): Generator<void, TerrainSurface, void> {
  building.stage = 'paint';
  // Plain numbers and the paint's own bytes: nothing that outlives the build may hold on to the field.
  const grid: Grid = { cells: field.cells, verts: field.verts, size: field.size, half: field.size / 2, cellSize: field.cellSize };
  const pixels = yield* paintGround(field, look);
  // The bowls kept from earlier visits are in the heights already (field.ts): coloured here, by the code that coloured them when they fell.
  const stain = diggable || field.fresh.length > 0 ? bowlStain(look) : null;
  if (stain) for (const bowl of field.fresh) stainBowl(pixels, grid, bowl, stain);
  const paint = new THREE.DataTexture(pixels, field.verts, field.verts, THREE.RGBAFormat, THREE.UnsignedByteType);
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

  // Glowing ground has a map of its own at the road map's resolution; a world without shares one black texel.
  let glowMap: THREE.DataTexture | null = null;
  if (field.glowMap && look.glow) {
    glowMap = new THREE.DataTexture(field.glowMap, field.trackResolution, field.trackResolution, THREE.RedFormat, THREE.UnsignedByteType);
    glowMap.magFilter = THREE.LinearFilter;
    glowMap.minFilter = THREE.LinearFilter;
    glowMap.generateMipmaps = false;
    glowMap.unpackAlignment = 1;
    glowMap.needsUpdate = true;
  }

  building.stage = 'ground relief';
  const grain = yield* makeGrain(look.seed, maxAnisotropy);
  yield;
  // Texel centres of the paint sit on the grid vertices, and the grid is centred on the group's origin.
  const material = createMaterial(
    paint,
    1 / (field.cellSize * field.verts),
    trackMap,
    1 / field.size,
    glowMap,
    grain,
    look,
    // A world with another kind of edge has no far side: its radius for that lies far off the map.
    field.edge ? field.edge.radius : FAR_AWAY,
  );
  yield;
  building.stage = 'tiles';
  // The cutter gets the grid's numbers and the heights, never the field itself (see TileGrid).
  const cutter = createTileCutter(
    { verts: field.verts, cells: field.cells, cellSize: field.cellSize, size: field.size, rimEnd: field.rimEnd, edge: field.edge },
    field.heights,
  );
  const cut = yield* cutter.all();
  // A ground that is never dug keeps nothing for cutting a tile again.
  if (!diggable) cutter.release();
  const object = new THREE.Group();
  object.name = 'terrain';
  object.matrixAutoUpdate = false;
  /** The meshes by tile number (tz × side + tx): null for a tile that draws nothing. */
  const tiles: (THREE.Mesh | null)[] = [];
  for (const geometry of cut) {
    // A tile that draws nothing (it lies wholly past the end of the range) has no geometry and gets no mesh.
    if (!geometry) {
      tiles.push(null);
      continue;
    }
    const tile = new THREE.Mesh(geometry, material);
    tile.intersectsFrustum = tileInView;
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
    tiles.push(tile);
  }

  /** What the last `redraw` cut: one list, emptied and filled at each dig. */
  const recut: { tile: number; geometry: THREE.BufferGeometry }[] = [];
  const redraw =
    diggable && stain
      ? (ix0: number, iz0: number, ix1: number, iz1: number, bowl: Readonly<Crater>): number => {
          recut.length = 0;
          cutter.again(ix0, iz0, ix1, iz1, recut);
          for (const { tile, geometry } of recut) {
            const mesh = tiles[tile];
            // A tile that drew nothing at the build is not made now: no bowl is dug that far out (FRESH.edge).
            if (!mesh) {
              geometry.dispose();
              continue;
            }
            mesh.geometry.dispose();
            mesh.geometry = geometry;
          }
          stainBowl(pixels, grid, bowl, stain);
          paint.needsUpdate = true;
          return recut.length;
        }
      : undefined;

  return {
    object,
    textures: glowMap ? [paint, trackMap, glowMap, grain] : [paint, trackMap, grain],
    redraw,
    dispose() {
      // Each tile's geometry as it stands: a dug ground has swapped some since the build.
      for (const tile of tiles) tile?.geometry.dispose();
      material.dispose();
      paint.dispose();
      trackMap.dispose();
      glowMap?.dispose();
      grain.dispose();
    },
  };
}

let dark: THREE.DataTexture | null = null;

/** One black texel, shared by every world where nothing glows. Never disposed: it is four bytes. */
function noGlow(): THREE.DataTexture {
  if (!dark) {
    dark = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
    dark.unpackAlignment = 1;
    dark.needsUpdate = true;
  }
  return dark;
}

/**
 * The colour of the ground at every grid vertex, as sRGB bytes (RGBA, row by row). The fourth
 * byte is not opacity: it says how much of the vertex is bare, layered rock, and the shader
 * draws the layers there (see SurfaceLook.strata).
 */
function* paintGround(field: TerrainField, look: SurfaceLook): Generator<void, Uint8Array, void> {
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
  // A sea bed runs out under the water instead, in its own colour.
  const beyond = new THREE.Color(look.sea ? (palette.bed ?? palette.horizon) : palette.horizon).multiplyScalar(0.55);
  const tints = field.tints.map((tint) => ({ ...tint, color: tintColor(look, tint.key) }));
  const shadeAt = field.shade;
  const cliffs = look.strata > 0;

  // Colours are worked out in linear light and stored sRGB-encoded (see ENCODE_STEPS).
  const steps = ENCODE_STEPS;
  const encode = srgbEncode();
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
    if ((iz & 3) === 3) yield;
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
        patch * 0.75 + clamp(height / 1.6, -1, 1) * 0.3 - smoothstep(0.1, 0.55, slope) * 0.5 - PLAIN_LEAN,
        -1,
        1,
      );
      const toward = tone > 0 ? light : dark;
      const amount = Math.abs(tone) * TONE_REACH;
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

      // The landforms' own colours, one over the other in the order they were declared.
      let dune = 0;
      for (const tint of tints) {
        const color = tint.color;
        if (tint.crestLit) {
          // Dune sand, paler on the crests and darker in the troughs: under a sun that shines
          // along the crests the shading alone would not tell one dune from the next.
          const sandy = tint.weights[index] * (1 - mountain);
          if (sandy > 0) {
            const k = sandy * tint.strength;
            const lit = 1 + 0.07 * tone + 0.16 * clamp((height - around(ix, iz)) / 0.7, -1, 1);
            r += (color.r * lit - r) * k;
            g += (color.g * lit - g) * k;
            b += (color.b * lit - b) * k;
            if (sandy > dune) dune = sandy;
          }
        } else {
          const weight = tint.weights[index];
          if (weight > 0) {
            const k = weight * tint.strength;
            // A plain of ice cracks into polygons: their edges are a little darker.
            const lit = tint.pattern > 0 ? 1 - PATTERN_DARK * polygonEdge(x, z, tint.pattern, look.seed) : 1;
            r += (color.r * lit - r) * k;
            g += (color.g * lit - g) * k;
            b += (color.b * lit - b) * k;
          }
        }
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
        // The far side of a range, or the ground far down a world's curve, dissolves into the
        // sky instead of ending at an edge.
        const k = smoothstep(field.rimFadeStart, field.rimEnd - 5, Math.sqrt(distanceSq));
        r += (beyond.r - r) * k;
        g += (beyond.g - g) * k;
        b += (beyond.b - b) * k;
        layered *= 1 - k;
      }

      // A little grain so neighbouring facets never share exactly one tone.
      let grain = 1 + 0.045 * grainNoise(x * 0.83, z * 0.83);
      // A shade is paint, not light: it darkens whatever colour the ground has there.
      if (shadeAt) grain *= 1 - shadeAt[index];
      write(index * 4, r * grain, g * grain, b * grain, layered);
    }
  }
  return pixels;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * The colour a tint is painted in: the world's own named colour, else the palette's colour of
 * that name ('sand' and 'bed' are palette colours), else the pale ground.
 */
function tintColor(look: SurfaceLook, key: string): THREE.Color {
  const named = look.tints[key] ?? (look.palette as unknown as Readonly<Record<string, string | undefined>>)[key];
  return new THREE.Color(named ?? look.palette.groundLight);
}

/**
 * 0 … 1: how close (x, z) lies to an edge between two cells of a field of irregular polygons
 * about `size` metres across (the cells round scattered points; an edge is where the two
 * nearest points are equally far).
 */
function polygonEdge(x: number, z: number, size: number, seed: number): number {
  const fx = x / size;
  const fz = z / size;
  const cx = Math.floor(fx);
  const cz = Math.floor(fz);
  let nearest = Infinity;
  let second = Infinity;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ix = cx + dx;
      const iz = cz + dz;
      let hash = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 2246822519)) | 0;
      hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
      const px = ix + 0.15 + 0.7 * (((hash ^ (hash >>> 16)) >>> 0) / 4294967296);
      hash = Math.imul(hash ^ (hash >>> 15), 2246822519);
      const pz = iz + 0.15 + 0.7 * (((hash ^ (hash >>> 13)) >>> 0) / 4294967296);
      const distance = Math.hypot(fx - px, fz - pz);
      if (distance < nearest) {
        second = nearest;
        nearest = distance;
      } else if (distance < second) second = distance;
    }
  }
  // Half the difference is about the distance to the edge, in cells.
  return 1 - smoothstep(0, PATTERN_LINE / 2, ((second - nearest) / 2) * size);
}

/**
 * `paintScale` and `trackScale` turn ground metres into texture coordinates (both maps are
 * centred on the tiles' own origin). Plain numbers on purpose: the material lives as long as
 * the world and must not hold on to the field.
 *
 * Each world has its own material, and all of them compile to the same program: what differs
 * between worlds is in the textures and the uniforms, never in the shader text.
 *
 * THE FAR SIDE (src/contract/edge.ts). `edgeRadius` is the radius of a world that ends in its
 * own curve (FAR_AWAY for any other). While the rover is inside it the ground is painted as
 * it always was, to the bit: the bend's weight is 0 and the shader skips all of this. As the
 * rover drives out and the weight rises, the ground past the radius is mixed towards one
 * plain colour, the plain's own with nothing on it, by `weight × edgeLevel`: the same blend,
 * over the same metres, by which the field brings the ground level. On that colour lies a
 * faint mottle: a chequer of lighter and darker patches that repeats every `EDGE.lattice`
 * metres (two cells) along either axis of the grid. It shows the ground moving under the
 * rover whichever way it drives, and the rover is carried round by a whole number of those
 * steps, so it is put down on the patch it was taken from and the ground is painted the same
 * before the carry and after, to the pixel. (Anything laid out round the
 * world's centre would not do: rings bend one way before the carry and the other way after.)
 * The mottle fades where it crowds on the screen, towards the horizon of the dome, so it
 * cannot shimmer there.
 */
function createMaterial(
  paint: THREE.DataTexture,
  paintScale: number,
  trackMap: THREE.DataTexture,
  trackScale: number,
  glowMap: THREE.DataTexture | null,
  grain: THREE.DataTexture,
  look: SurfaceLook,
  edgeRadius: number,
): THREE.MeshStandardMaterial {
  const zoneSlots = look.zoneSlots;
  const basinSlots = look.basinSlots;
  const apron = new THREE.Vector3(look.apron.x, look.apron.z, look.apron.radius);
  // One program for every world: a list longer than the shader's would simply not be drawn.
  if (look.zones.length > zoneSlots || look.basins.length > basinSlots) {
    throw new Error(`The terrain shader has ${zoneSlots} discs and ${basinSlots} basins; this world needs ${look.zones.length} and ${look.basins.length}`);
  }
  const material = new THREE.MeshStandardMaterial({
    flatShading: true,
    roughness: 0.95,
    metalness: 0,
  });

  const palette = look.palette;
  const road = new THREE.Color(palette.road);
  const pad = new THREE.Color(palette.ground).lerp(road, 0.62);
  const zones: THREE.Vector3[] = [];
  for (let i = 0; i < zoneSlots; i++) {
    const zone = look.zones[i];
    zones.push(zone ? new THREE.Vector3(zone.x, zone.z, zone.radius) : new THREE.Vector3(FAR_AWAY, FAR_AWAY, 0));
  }
  // Lake beds: dry and pale above the water, damp and dark below it, darker with depth.
  const basins: THREE.Vector4[] = [];
  for (let i = 0; i < basinSlots; i++) {
    const basin = look.basins[i];
    basins.push(basin ? new THREE.Vector4(basin.x, basin.z, basin.radius, basin.waterLevel) : new THREE.Vector4(FAR_AWAY, FAR_AWAY, 0, 0));
  }
  const shore = new THREE.Color(palette.road).lerp(new THREE.Color(PALETTE.hull), 0.3);
  const damp = new THREE.Color(palette.groundDark).lerp(new THREE.Color(palette.crater), 0.6);
  const deep = new THREE.Color(palette.crater).lerp(new THREE.Color(palette.peak), 0.5);
  if (look.sea) {
    // A sea shore is sand: pale where the water last reached, darker where it is wet, the bed's own colour in the deep.
    const sand = tintColor(look, 'sand');
    shore.copy(sand).lerp(new THREE.Color('#ffffff'), 0.25);
    damp.copy(sand).multiplyScalar(0.6);
    deep.copy(tintColor(look, 'bed'));
  }
  const glow = new THREE.Color(look.glow ?? '#000000').multiplyScalar(glowMap ? GLOW_STRENGTH : 0);
  // How strongly the layers of bare rock show, and how many there are to the metre.
  const strata = new THREE.Vector2(look.strata, STRATA_PITCH);
  const erosion = look.erosion;
  // The far side's one colour: the plain as `paintGround` paints it where it is level and no
  // patch lies on it (linear light, like the paint once sampled), so the plain runs into it
  // without a step in tone.
  const edgeColor = new THREE.Color(palette.ground).lerp(new THREE.Color(palette.groundDark), PLAIN_LEAN * TONE_REACH);

  material.onBeforeCompile = (shader) => {
    // The bend's uniform (src/render/bend.ts) is in three's `common` chunk, and in every
    // material's table, once the bend is installed. Should it ever not be (three's shaders
    // not shaped as expected: the world is then not bent), the far side is painted all the
    // same: the shader declares the uniform itself and reads the one array.
    const bent = bendInstalled();
    if (!bent) shader.uniforms.zemanisterBend = BEND_UNIFORM;
    shader.uniforms.uEdgeColor = { value: edgeColor };
    shader.uniforms.uEdgeRadius = { value: edgeRadius };
    shader.uniforms.uPaint = { value: paint };
    shader.uniforms.uGrain = { value: grain };
    shader.uniforms.uErosion = { value: erosion };
    shader.uniforms.uApron = { value: apron };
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
    shader.uniforms.uGlowMap = { value: glowMap ?? noGlow() };
    shader.uniforms.uGlow = { value: glow };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;\nvarying vec2 vDownhill;')
      // Metres from the centre of this world's field: the tiles' own space, whatever the
      // group they hang in is moved by.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;\nvDownhill = normal.xz;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uPaint;
        uniform sampler2D uGrain;
        uniform float uErosion;
        uniform vec3 uApron;
        uniform float uPaintScale;
        uniform sampler2D uTrackMap;
        uniform vec3 uTrackColor;
        uniform vec3 uPadColor;
        uniform vec3 uZones[${zoneSlots}];
        uniform float uInvSize;
        uniform vec4 uBasins[${basinSlots}];
        uniform vec3 uShoreColor;
        uniform vec3 uDampColor;
        uniform vec3 uDeepColor;
        uniform vec2 uStrata;
        uniform sampler2D uGlowMap;
        uniform vec3 uGlow;
        uniform vec3 uEdgeColor;
        uniform float uEdgeRadius;
        ${bent ? '' : `uniform vec4 zemanisterBend[ ${BEND_SLOTS} ];`}
        varying vec3 vGround;
        varying vec2 vDownhill;`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + GROUND_FINISH)
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += uGlow * terrainGlow;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // How much the ground glows here (a lava flow); read again where the emissive light is summed.
        float terrainGlow = 0.0;
        float exposedSlope = 0.0;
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
          for (int i = 0; i < ${zoneSlots}; i++) {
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
          exposedSlope = smoothstep(0.0, 2.0, padDistance) * smoothstep(1.02, 1.4, across);

          for (int i = 0; i < ${basinSlots}; i++) {
            // A negative radius turns the circle inside out: the sea round an island.
            float basinSide = uBasins[i].z < 0.0 ? -1.0 : 1.0;
            float inBasin = 1.0 - smoothstep(-2.0, 0.0, (distance(groundXZ, uBasins[i].xy) - abs(uBasins[i].z)) * basinSide);
            if (inBasin <= 0.0) continue;
            // Metres above the still water. The waterline is drawn from the height itself,
            // so it is level and sharp however coarse the ground is.
            float above = vGround.y - uBasins[i].w;
            float lineAA = fwidth(above);
            float wet = 1.0 - smoothstep(0.02 - lineAA, 0.1 + lineAA, above);
            exposedSlope *= 1.0 - inBasin * wet;
            // Palest where the water last reached, easing into the pad colour up the beach.
            vec3 beach = mix(mix(uShoreColor, regolith, 0.12), ground, smoothstep(0.1, max(0.3, -uBasins[i].w), above));
            vec3 bed = mix(uDampColor, uDeepColor, smoothstep(0.0, 2.4, -above));
            bed = mix(bed, regolith * 0.6, 0.2);
            ground = mix(ground, mix(beach, bed, wet), inBasin);
          }

          // The far side of a world that ends in its own curve (see createMaterial). The
          // weight is one number for the whole frame: with the rover on the plain this is
          // skipped, and the ground is what it was. Nothing in here branches on the place,
          // so the derivative below is sound.
          float bendWeight = zemanisterBend[ 0 ].z;
          if (bendWeight > 0.0) {
            // vGround is measured from the world's centre: the field's own space.
            float fromCentre = length(groundXZ);
            float farSide = bendWeight * smoothstep(uEdgeRadius + ${glsl(EDGE.blendFrom)}, uEdgeRadius + ${glsl(EDGE.level)}, fromCentre);
            // A chequer on the grid's own axes, the same every two cells (the grid's lines pass
            // through the centre, which the field's space is measured from).
            vec2 mottleAt = groundXZ * ${glsl((2 * Math.PI) / EDGE.lattice)};
            // Patches to the pixel: none of it is left where two would share one.
            vec2 crowd = fwidth(mottleAt) / 6.28318530718;
            float mottleShow = 1.0 - smoothstep(0.1, 0.4, max(crowd.x, crowd.y));
            float mottle = cos(mottleAt.x) * cos(mottleAt.y);
            ground = mix(ground, diffuseColor.rgb * uEdgeColor * (1.0 + ${glsl(EDGE.mottleDepth)} * mottleShow * mottle), farSide);
          }

          diffuseColor.rgb = ground;

          // Skipped whole on a world where nothing glows.
          if (uGlow.r + uGlow.g + uGlow.b > 0.0) {
            terrainGlow = texture2D(uGlowMap, groundXZ * uInvSize + 0.5).r;
            terrainGlow *= terrainGlow;
            diffuseColor.rgb *= 1.0 - ${GLOW_DIMS.toFixed(2)} * terrainGlow;
          }
        }`,
      );
  };
  // three keys a built-in material's program by this string, not by the patched source: the
  // counts written into the source are in the key, and so is whether the source declares the
  // bend's uniform itself, so a different text can never share a program.
  material.customProgramCacheKey = () => `zemanister-terrain-tiles:${zoneSlots}:${basinSlots}:${bendInstalled() ? 'bent' : 'unbent'}`;
  return material;
}

/** Has the bend put its uniform into three's `common` chunk (src/render/bend.ts)? The same answer for every world of a page. */
function bendInstalled(): boolean {
  return THREE.ShaderChunk.common.includes('zemanisterBend');
}

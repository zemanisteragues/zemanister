/**
 * The ground everything stands and drives on, on every world.
 *
 * A world's ground is raised from its WorldDef the first time it is asked for (`ensure`), in
 * slices of a few milliseconds with a breath between them (`ctx.stream.breath`), so a world
 * can be raised behind a flight or while the visitor drives without a hitch. Three kinds:
 *
 *  - 'field': one height grid (terrain/field.ts) that feeds three things which must agree to
 *    the centimetre: the drawn tiles, the Rapier heightfield, and the `heightAt` lookup the
 *    other modules use to place things. The heightfield and the lookup use the same vertices
 *    and the same triangle split; the tiles draw the same surface with fewer triangles
 *    (terrain/surface.ts). On a world that ends in its own curve all three are level past
 *    its radius, and it is the picture that curves: every vertex is drawn lower than it
 *    stands (src/contract/edge.ts). The lookups here answer for the ground as it stands;
 *    whatever puts something on the ground as it is DRAWN takes `dropAt` off the height.
 *  - 'platforms': decks declared as data (terrain/platforms.ts): exact shapes, no grid.
 *  - 'custom': whatever the world's pack hands to `provide`.
 *
 * The worlds share the scene and the physics world, each around its own centre (WORLDS in
 * config). A field is built around its own origin and then placed: the tile group and the
 * collider are moved to the world's centre, and the lookups subtract it.
 *
 * The lookups of the system itself answer for the world a point belongs to (`worldAt`), built
 * or not: over a world whose ground is not there they say NO_GROUND, +Y and 'void'.
 *
 * A FIELD WHOSE DATA SAYS `craters.fresh` CAN BE DUG while the game runs (`TerrainWorldApi.dig`:
 * a meteor's crater, contract/meteors.ts). The height grid, the heightfield, the tiles and the
 * paint change together inside that one call, in a fixed step:
 *  - the ONE collider stays and its SHAPE is set anew. Swapped for another, the wheels' rays
 *    would find no ground for a step; a shape that is set answers rays at once;
 *  - the engine wakes every body that touches a ground whose shape changes, and steps it. A
 *    prop that was made asleep where it stands has never settled: in that one step it drops and
 *    tips onto the ground under it, and left awake the tall ones topple. THE HUSH: what a dig
 *    finds asleep outside its bowl is HELD for the step of the dig (every axis locked: the
 *    engine wakes it and cannot move it) and, at the start of the next fixed step, given back
 *    the axes it had and put back to sleep (the system's `fixedUpdate`): it lies where it lay,
 *    to the last bit (it was first only put back to sleep if it was under 0.1 m/s and
 *    0.1 rad/s after that step, and one step of the Moon's gravity alone is 0.125 m/s: on the
 *    Moon 228 of 247 sleepers stayed awake after a dig, and 243 had moved);
 *  - if the shape cannot be made the heights are put back and nothing has changed.
 * The bowls a ground keeps between visits are the terrain's own store (terrain/fresh.ts): it is
 * written a quarter of a second after a dig (the system's `update`) and on 'pagehide', and
 * emptied with the records ('activity:records'), whichever world's pack is loaded.
 */
import { retainMap } from '../render/residency';
import { yieldDuringBoot } from '../core/boot';
import type RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import {
  HOME_WORLD,
  LATTICE,
  NO_GROUND,
  STREAM,
  worldAt,
  worldById,
  type FieldWorldDef,
  type PlatformWorldDef,
  type WorldDef,
} from '../config';
import { FRESH } from '../contract/meteors';
import type { Crater } from './terrain/craters';
import { GLOW_LAVA, NAMED_KINDS, TRACK_RANGE, buildFieldSteps, building as progress, digBowl, finish, type BowlWindow, type Grid, type TerrainField } from './terrain/field';
import { clearFresh, flushFresh, freshDue, noteFresh } from './terrain/fresh';
import { buildPlatformSteps } from './terrain/platforms';
import { worldSpec } from './terrain/spec';
import { buildSurfaceSteps, type TerrainSurface } from './terrain/surface';
import type { FreshCrater, GameContext, GroundProvider, RoverSystem, SurfaceKind, TerrainSystem, TerrainWorldApi, WorldId } from '../types';

/** The grounds raised when the game starts: the home world's alone. `ctx.worlds.load` raises every other on arrival. */
const BOOT_GROUNDS: readonly WorldId[] = [HOME_WORLD];

/**
 * How long a slice of a build may run before it takes a breath, milliseconds. A slice ends
 * after the step that crosses this, and no step is longer than about a millisecond and a half.
 *
 * Half the driving budget on purpose: a breath is given at once while the frame has budget
 * left, so slices run back to back, and the frame carries one slice more than fits. Slices
 * of 2.5 ms came to 5 to 7 ms a frame against a budget of 3 (measured); halves come to
 * about 3.5.
 */
const SLICE_MS = STREAM.budget / 2;

/** What raising one world's ground cost. */
export interface TerrainBuildStats {
  readonly world: WorldId;
  readonly kind: 'field' | 'platforms' | 'custom';
  /** Milliseconds of work, the waits between slices not counted. */
  ms: number;
  /** Milliseconds from the call to the ground being there, waits included (0 for a ground raised at boot in one go). */
  elapsed: number;
  /** How many slices the work was cut into, the longest of them, and what the build was doing when that one ended. */
  slices: number;
  longest: number;
  longestIn: string;
  /** The one step that cannot be cut: handing a collider to the physics (the longest single one). */
  solid: number;
  /** Sending the textures to the GPU, and waiting for the shader program(s). */
  upload: number;
  compile: number;
  /** What was drawn and made solid. */
  meshes: number;
  triangles: number;
  colliders: number;
  /**
   * A ground that is dug (`TerrainWorldApi.dig`): craters dug since it was built, the longest
   * one took (milliseconds: the new shape, the tiles, the paint), and of the last one the tiles
   * cut again and the sleeping bodies held through its step, to be put back.
   */
  digs: number;
  digMs: number;
  digTiles: number;
  hushed: number;
}

/**
 * Sleepers a dig may hold, and how still a held body must be to be put back (m/s and rad/s,
 * squared: held, nothing can have moved it, so only one that somebody set going by hand is over it).
 */
const HUSH_MOST = 2048;
const STILL_SQ = 0.1 * 0.1;
/**
 * A rover faster than `UNDER_WAY` m/s may meet a sleeper within the step of a dig, and one that
 * is held would be a wall to it for that step. So what sleeps within `HUSH_CLEAR` metres of
 * such a rover, and `HUSH_CLEAR_PER_SPEED` more for every metre a second (three steps of its
 * travel), is not held: the engine wakes it, and it settles by itself.
 */
const UNDER_WAY = 1;
const HUSH_CLEAR = 3.5;
const HUSH_CLEAR_PER_SPEED = 0.05;
/** Grounds whose last dig holds bodies that are due back to sleep at the next fixed step (see `dig`). */
const restless = new Set<{ rest(): void }>();

const built = new Map<WorldId, TerrainBuildStats>();

/** What raising each ground cost, for the worlds raised so far (the test harness and the debug overlay read it). */
export function terrainStats(): readonly TerrainBuildStats[] {
  return [...built.values()];
}

/** One world's ground, built and placed. */
interface Ground extends TerrainWorldApi {
  dispose(): void;
}

/** The three questions every ground answers, and the stand-in for a world that has none. */
interface Answers {
  heightAt(x: number, z: number): number;
  normalAt(x: number, z: number, target: THREE.Vector3): THREE.Vector3;
  surfaceAt(x: number, z: number): SurfaceKind;
}

/** The two index ranges share one vertex buffer and every tile boundary. The
 * terrain group translates its children without scaling or rotation. Use the
 * nearest point of each tile, with 12 m between the two switching distances. */
function terrainDetail(quality: GameContext['quality']): THREE.Mesh['onBeforeRender'] {
  return function (this: THREE.Mesh, _renderer, _scene, camera, geometry) {
    const full = geometry.userData.fullCount;
    if (!full) return;
    const box = geometry.boundingBox!;
    const view = camera.matrixWorld.elements;
    const model = this.matrixWorld.elements;
    const x = view[12] - model[12];
    const z = view[14] - model[14];
    const dx = Math.max(0, box.min.x - x, x - box.max.x);
    const dz = Math.max(0, box.min.z - z, z - box.max.z);
    const limit = geometry.drawRange.start ? 76 : 88;
    if (quality.settings.tier === 'low' && dx * dx + dz * dz > limit * limit) {
      geometry.setDrawRange(full, geometry.index!.count - full);
    } else {
      geometry.setDrawRange(0, full);
    }
  };
}

const newStats = (world: WorldDef): TerrainBuildStats => ({
  world: world.id,
  kind: world.surface,
  ms: 0,
  elapsed: 0,
  slices: 0,
  longest: 0,
  longestIn: '',
  solid: 0,
  upload: 0,
  compile: 0,
  meshes: 0,
  triangles: 0,
  colliders: 0,
  digs: 0,
  digMs: 0,
  digTiles: 0,
  hushed: 0,
});

interface PreparedField {
  spec: ReturnType<typeof worldSpec>;
  field: TerrainField;
  surface: TerrainSurface;
}

function* prepareField(world: FieldWorldDef, renderer: THREE.WebGLRenderer): Generator<void, PreparedField, void> {
  const spec = worldSpec(world);
  yield;
  const field = yield* buildFieldSteps(spec.field);
  const surface = yield* buildSurfaceSteps(field, spec.look, renderer.capabilities.getMaxAnisotropy(), world.craters.fresh !== undefined);
  return { spec, field, surface };
}

function slice<T>(job: Generator<void, T, void>, stats: TerrainBuildStats, budget: number): IteratorResult<void, T> {
  const from = performance.now();
  let step = job.next();
  while (!step.done && performance.now() - from < budget) step = job.next();
  const took = performance.now() - from;
  stats.ms += took;
  stats.slices++;
  if (took > stats.longest) {
    stats.longest = took;
    stats.longestIn = progress.stage;
  }
  return step;
}

/**
 * Generate the very same home grid and tiles while Rapier streams. No world, collider
 * or GPU upload until installation. The frame loop isn't running yet, so yield to the
 * browser directly between slices rather than waiting for the driving stream.
 */
export async function prepareHomeTerrain(renderer: THREE.WebGLRenderer) {
  const world = worldById(HOME_WORLD);
  if (world.surface !== 'field') return;
  const stats = newStats(world);
  const started = performance.now();
  const job = prepareField(world, renderer);
  for (;;) {
    const step = slice(job, stats, 12);
    if (step.done) return { prepared: step.value, stats, started };
    await yieldDuringBoot();
  }
}

function* raiseField(ctx: GameContext, world: FieldWorldDef, stats: TerrainBuildStats, prepared?: PreparedField): Generator<void, Ground, void> {
  const { spec, field, surface } = prepared ?? (yield* prepareField(world, ctx.renderer));
  let collider: RAPIER.Collider | null = null;
  let placed = false;
  let kept = false;
  const root = ctx.worlds.root(world.id);
  try {
    yield;

    const centerX = world.center[0];
    const centerZ = world.center[1];

    // Only these outlive the build; the lookups below must not hold on to `field` itself,
    // or its per-vertex paint arrays could never be collected.
    const { verts, cells, cellSize, heights, size, trackMap, trackResolution, kinds, glowMap } = field;
    const half = size / 2;
    const perMetre = cells / size;
    const craters = field.craters.map(({ x, z, radius }) => ({ x: x + centerX, z: z + centerZ, radius }));
    // The bowls kept from earlier visits, which the field has dug already; `dig` adds to it.
    const fresh: FreshCrater[] = field.fresh.map(({ x, z, radius, depth, rim }) => ({ x: x + centerX, z: z + centerZ, radius, depth, rim }));
    const zones = world.zones.map((zone) => ({ x: zone.center[0], z: zone.center[1], radiusSq: zone.radius * zone.radius }));
    const basins = world.basins.map((basin) => ({ x: basin.center[0], z: basin.center[1], radiusSq: basin.radius * basin.radius }));
    /** What the open ground is, where nothing says otherwise. */
    const open: SurfaceKind = world.openSurface ?? 'regolith';

    // Rapier wants the matrix column-major with rows along Z and columns along X: element
    // (row = iz, column = ix) lives at ix * rows + iz — the transpose of our row-major grid.
    const matrix = new Float32Array(verts * verts);
    for (let iz = 0; iz < verts; iz++) {
      for (let ix = 0; ix < verts; ix++) matrix[ix * verts + iz] = heights[iz * verts + ix];
    }
    yield;
    // Ground that is drawn but not solid would be worse than none: if this throws, the tiles go too.
    const before = performance.now();
    collider = ctx.physics.addStatic(
      ctx.rapier.ColliderDesc.heightfield(
        cells,
        cells,
        matrix,
        { x: size, y: 1, z: size },
        // Without this, bodies sliding over level ground catch on the seams between triangles.
        ctx.rapier.HeightFieldFlags.FIX_INTERNAL_EDGES,
      ),
      { position: { x: centerX, y: 0, z: centerZ }, friction: 0.9, restitution: 0 },
    );
    stats.solid = performance.now() - before;
    stats.colliders = 1;
    yield;

    // Shown only now that it is solid as well.
    surface.object.position.set(centerX, 0, centerZ);
    surface.object.updateMatrix();
    root.add(surface.object);
    placed = true;
    // A world that is not shown yet has never been drawn: without this its maps would be
    // sent to the GPU in the first frame after landing there.
    for (const texture of surface.textures) {
      retainMap(ctx, world.id, texture);
      const sent = performance.now();
      ctx.renderer.initTexture(texture);
      stats.upload += performance.now() - sent;
      yield;
    }
    stats.meshes = surface.object.children.length;
    const detail = terrainDetail(ctx.quality);
    for (const tile of surface.object.children) {
      const geometry = (tile as THREE.Mesh).geometry;
      if (geometry.userData.fullCount) tile.onBeforeRender = detail;
      if (geometry.index) stats.triangles += geometry.drawRange.count / 3;
    }

    /** Height of the grid surface; the same two triangles per cell as the mesh and the collider. */
    function heightAt(x: number, z: number): number {
      let fx = (x - centerX + half) * perMetre;
      let fz = (z - centerZ + half) * perMetre;
      // Written so NaN falls into the first branch too.
      if (!(fx > 0)) fx = 0;
      else if (fx > cells) fx = cells;
      if (!(fz > 0)) fz = 0;
      else if (fz > cells) fz = cells;
      let ix = fx | 0;
      let iz = fz | 0;
      if (ix >= cells) ix = cells - 1;
      if (iz >= cells) iz = cells - 1;
      fx -= ix;
      fz -= iz;
      const index = iz * verts + ix;
      const h10 = heights[index + 1];
      const h01 = heights[index + verts];
      // The cell's diagonal runs from (x0, z1) to (x1, z0); pick the triangle on our side of it.
      if (fx + fz <= 1) {
        const h00 = heights[index];
        return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
      }
      const h11 = heights[index + verts + 1];
      return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
    }

    // Half a cell either side: wide enough to be continuous across triangle seams (no
    // popping for things that align to the ground), narrow enough to follow every facet.
    const reach = cellSize * 0.5;

    function normalAt(x: number, z: number, target: THREE.Vector3): THREE.Vector3 {
      const slopeX = (heightAt(x + reach, z) - heightAt(x - reach, z)) / (2 * reach);
      const slopeZ = (heightAt(x, z + reach) - heightAt(x, z - reach)) / (2 * reach);
      return target.set(-slopeX, 1, -slopeZ).normalize();
    }

    const texelsPerMetre = trackResolution / size;
    const lastTexel = trackResolution - 1;
    /** Map value at exactly one half-width from a centre-line: the painted edge of the track. */
    const trackEdge = 255 / TRACK_RANGE;
    const lastVertex = verts - 1;

    /** The first that applies: a basin, a zone's disc, a road, ground a landform or a shore names, the open ground. */
    function surfaceAt(x: number, z: number): SurfaceKind {
      // A lake bed is loose ground, although it lies inside a zone disc.
      for (let i = 0; i < basins.length; i++) {
        const dx = x - basins[i].x;
        const dz = z - basins[i].z;
        if (dx * dx + dz * dz < basins[i].radiusSq) return open;
      }
      for (let i = 0; i < zones.length; i++) {
        const dx = x - zones[i].x;
        const dz = z - zones[i].z;
        if (dx * dx + dz * dz <= zones[i].radiusSq) return 'pad';
      }
      // Bilinear lookup, like the shader's, so "road" ends exactly where the paint does.
      const u = Math.min(Math.max((x - centerX + half) * texelsPerMetre - 0.5, 0), lastTexel);
      const v = Math.min(Math.max((z - centerZ + half) * texelsPerMetre - 0.5, 0), lastTexel);
      const col = Math.min(u | 0, lastTexel - 1);
      const row = Math.min(v | 0, lastTexel - 1);
      const fu = u - col;
      const fv = v - row;
      const index = row * trackResolution + col;
      const near = trackMap[index] + (trackMap[index + 1] - trackMap[index]) * fu;
      const far =
        trackMap[index + trackResolution] +
        (trackMap[index + trackResolution + 1] - trackMap[index + trackResolution]) * fu;
      if (near + (far - near) * fv <= trackEdge) return 'road';
      if (glowMap) {
        // The same lookup in the glow's own map: 'lava' ends where the glow does.
        const lit = glowMap[index] + (glowMap[index + 1] - glowMap[index]) * fu;
        const beyond = glowMap[index + trackResolution] + (glowMap[index + trackResolution + 1] - glowMap[index + trackResolution]) * fu;
        if (lit + (beyond - lit) * fv >= GLOW_LAVA) return 'lava';
      }
      if (kinds) {
        // The nearest grid vertex says what a plain or a beach is made of.
        let ix = ((x - centerX + half) * perMetre + 0.5) | 0;
        let iz = ((z - centerZ + half) * perMetre + 0.5) | 0;
        if (!(ix > 0)) ix = 0;
        else if (ix > lastVertex) ix = lastVertex;
        if (!(iz > 0)) iz = 0;
        else if (iz > lastVertex) iz = lastVertex;
        const named = kinds[iz * verts + ix];
        if (named !== 0) return NAMED_KINDS[named - 1];
      }
      return open;
    }

    const drawn = surface;
    const solid = collider;

    const grid: Grid = { cells, verts, size, half, cellSize };
    const span: BowlWindow = { ix0: 0, iz0: 0, ix1: 0, iz1: 0 };
    const bowl: Crater = { x: 0, z: 0, radius: 0, depth: 0, rim: 0 };
    /** The heights as Rapier wants them, kept from the first dig on. */
    let transposed: Float32Array | null = null;
    const redraw = drawn.redraw;
    const within = (v: number, range: readonly [number, number]): boolean => v >= range[0] && v <= range[1];

    // THE HUSH. Rapier wakes every body that touches a collider whose shape changes, and steps
    // it. A prop that was made asleep where it stands (core/physics.ts, `nap`) has never
    // settled: in that one step it drops and tips onto the ground under it (a step of gravity
    // alone is 0.125 m/s on the Moon), and left awake the tall ones topple. So what a dig finds
    // asleep outside its bowl is HELD for the step of the dig: every axis locked, by handle, with
    // the axes it had noted. The engine wakes it and cannot move it. At the next fixed step it
    // is given its axes back and put back to sleep: it lies where it lay, to the last bit
    // (measured on Rapier 0.21.0: 301 of 301 asleep again, none moved or turned at all, a body
    // with locks of its own given them back). What lies in the bowl is woken: the ground moves
    // under it. What sleeps within reach of a rover under way is left to the engine (HUSH_CLEAR).
    const hushed = new Float64Array(redraw ? HUSH_MOST : 0); // nothing is kept for a ground that is never dug
    /** The axes each held body moves along and turns about by itself, a bit each (x, y, z; then x, y, z): what it is given back. */
    const hushedAxes = new Uint8Array(redraw ? HUSH_MOST : 0);
    let hushing = 0;
    let wakeX = 0;
    let wakeZ = 0;
    let wakeSq = 0;
    /** Where a rover under way is, and how far round it nothing is held (squared; negative: there is none). */
    let clearX = 0;
    let clearZ = 0;
    let clearSq = -1;
    const hereSq = (world.radius + 40) ** 2;
    // A body's inverse mass along each axis and its inverse inertia about each: nothing along or about a locked one.
    const along = { x: 0, y: 0, z: 0 };
    const about = redraw ? new ctx.rapier.SdpMatrix3(new Float32Array(6)) : null;
    const note = (body: RAPIER.RigidBody): void => {
      if (!about || !body.isDynamic() || !body.isSleeping()) return;
      const at = body.translation();
      if ((at.x - wakeX) ** 2 + (at.z - wakeZ) ** 2 <= wakeSq) {
        body.wakeUp();
        return;
      }
      if (hushing >= HUSH_MOST || (at.x - centerX) ** 2 + (at.z - centerZ) ** 2 > hereSq) return;
      if ((at.x - clearX) ** 2 + (at.z - clearZ) ** 2 <= clearSq) return;
      body.effectiveInvMass(along);
      body.effectiveWorldInvInertia(about);
      hushedAxes[hushing] = (along.x > 0 ? 1 : 0) | (along.y > 0 ? 2 : 0) | (along.z > 0 ? 4 : 0) | (about.m11 > 0 ? 8 : 0) | (about.m22 > 0 ? 16 : 0) | (about.m33 > 0 ? 32 : 0);
      hushed[hushing++] = body.handle;
      // Held, and still asleep: nothing of this wakes it.
      body.lockTranslations(true, false);
      body.lockRotations(true, false);
    };
    const hush = {
      /** Every held body is given back the axes it had; what the engine woke goes back to sleep. Also for a dig that failed, and a ground that goes. */
      rest(): void {
        for (let i = 0; i < hushing; i++) {
          // Null for a body removed meanwhile.
          const body = ctx.physics.world.getRigidBody(hushed[i]);
          if (!body) continue;
          const axes = hushedAxes[i];
          body.setEnabledTranslations((axes & 1) !== 0, (axes & 2) !== 0, (axes & 4) !== 0, false);
          body.setEnabledRotations((axes & 8) !== 0, (axes & 16) !== 0, (axes & 32) !== 0, false);
          if (body.isSleeping()) continue;
          const v = body.linvel();
          const w = body.angvel();
          if (v.x * v.x + v.y * v.y + v.z * v.z < STILL_SQ && w.x * w.x + w.y * w.y + w.z * w.z < STILL_SQ) body.sleep();
        }
        hushing = 0;
      },
    };

    const dig = !redraw
      ? undefined
      : (crater: Readonly<FreshCrater>): boolean => {
          if (!within(crater.radius, FRESH.radius) || !within(crater.depth, FRESH.depth) || !within(crater.rim, FRESH.rim)) return false;
          // (Written so that a place that is no number is refused too.)
          if (!(Math.hypot(crater.x - centerX, crater.z - centerZ) <= world.radius - FRESH.edge)) return false;
          const started = performance.now();
          bowl.x = crater.x - centerX;
          bowl.z = crater.z - centerZ;
          bowl.radius = crater.radius;
          bowl.depth = crater.depth;
          bowl.rim = crater.rim;
          digBowl(heights, bowl, grid, 1, span);
          if (!transposed) {
            transposed = new Float32Array(verts * verts);
            for (let iz = 0; iz < verts; iz++) for (let ix = 0; ix < verts; ix++) transposed[ix * verts + iz] = heights[iz * verts + ix];
          } else {
            for (let iz = span.iz0; iz <= span.iz1; iz++) for (let ix = span.ix0; ix <= span.ix1; ix++) transposed[ix * verts + iz] = heights[iz * verts + ix];
          }
          // A second dig before the first one's sleepers were seen to: settle those first.
          if (hushing > 0) hush.rest();
          wakeX = crater.x;
          wakeZ = crater.z;
          wakeSq = (crater.radius * FRESH.reach * (1 + FRESH.wobble) + 1) ** 2;
          // (The home world's ground is raised before the rover is made: it is asked for here, when a dig is.)
          const rover = ctx.rover as RoverSystem | undefined;
          const pace = rover ? Math.hypot(rover.velocity.x, rover.velocity.z) : 0;
          clearSq = rover && pace > UNDER_WAY ? (HUSH_CLEAR + pace * HUSH_CLEAR_PER_SPEED) ** 2 : -1;
          clearX = rover ? rover.position.x : 0;
          clearZ = rover ? rover.position.z : 0;
          try {
            ctx.physics.world.bodies.forEach(note);
            // The ONE collider keeps its place, its friction and its handle; only its shape is new.
            // Rays answer for it at once (a swapped collider would leave the wheels a step without ground).
            solid.setShape(new ctx.rapier.Heightfield(cells, cells, transposed, { x: size, y: 1, z: size }, ctx.rapier.HeightFieldFlags.FIX_INTERNAL_EDGES));
          } catch (err) {
            // Ground that is drawn but not solid would be worse than none: the bowl is taken out again.
            digBowl(heights, bowl, grid, -1, span);
            transposed = null;
            // What was held is let go at once: nothing was stepped, so it sleeps on.
            hush.rest();
            console.error(`[zemanister] the ground of "${world.id}" could not be dug`, err);
            return false;
          }
          if (hushing > 0) restless.add(hush);
          const tiles = redraw(span.ix0, span.iz0, span.ix1, span.iz1, bowl);
          const left: FreshCrater = { x: crater.x, z: crater.z, radius: crater.radius, depth: crater.depth, rim: crater.rim };
          fresh.push(left);
          noteFresh(world.id, left);
          stats.digs++;
          stats.digTiles = tiles;
          stats.hushed = hushing;
          stats.digMs = Math.max(stats.digMs, performance.now() - started);
          return true;
        };

    kept = true;
    return {
      world: world.id,
      kind: 'field',
      center: { x: centerX, z: centerZ },
      size,
      radius: world.radius,
      heightAt,
      normalAt,
      surfaceAt,
      craters,
      landforms: spec.landforms,
      fresh,
      dig,
      object: surface.object,
      dispose() {
        // A ground that goes in the step of its dig must not leave what it holds locked for good.
        hush.rest();
        restless.delete(hush);
        root.remove(drawn.object);
        drawn.dispose();
        ctx.physics.removeStatic(solid);
      },
    };
  } finally {
    // A build that failed, or was given up between two slices (a release ends the generator
    // with `return`, which runs this and no `catch`), leaves nothing behind: not the tiles,
    // not their maps, not the collider.
    if (!kept) {
      if (placed) root.remove(surface.object);
      surface.dispose();
      if (collider) ctx.physics.removeStatic(collider);
    }
  }
}

function* raisePlatforms(ctx: GameContext, world: PlatformWorldDef, stats: TerrainBuildStats): Generator<void, Ground, void> {
  const decks = yield* buildPlatformSteps(ctx, world);
  const root = ctx.worlds.root(world.id);
  root.add(decks.object);
  stats.meshes = decks.decks;
  stats.triangles = decks.triangles;
  stats.colliders = decks.colliders;
  stats.solid = decks.solid;
  return {
    world: world.id,
    kind: 'platforms',
    center: { x: world.center[0], z: world.center[1] },
    size: world.recallRadius * 2,
    radius: world.radius,
    heightAt: decks.heightAt,
    normalAt: decks.normalAt,
    surfaceAt: decks.surfaceAt,
    craters: [],
    landforms: [],
    fresh: [],
    object: decks.object,
    dispose() {
      root.remove(decks.object);
      decks.dispose();
    },
  };
}

/** A pack's own ground, made total: whatever the provider answers, the terrain's answer is finite and consistent. */
function customGround(world: WorldDef, provider: GroundProvider): Ground {
  const heightAt = (x: number, z: number): number => {
    const height = provider.heightAt(x, z);
    return height > NO_GROUND && height < Infinity ? height : NO_GROUND;
  };
  return {
    world: world.id,
    kind: 'custom',
    center: { x: world.center[0], z: world.center[1] },
    size: world.recallRadius * 2,
    radius: world.radius,
    heightAt,
    normalAt(x, z, target) {
      if (provider.normalAt && heightAt(x, z) > NO_GROUND) return provider.normalAt(x, z, target);
      return target.set(0, 1, 0);
    },
    surfaceAt(x, z) {
      // 'void' exactly where there is no ground, whatever the provider says of the kind.
      if (!(heightAt(x, z) > NO_GROUND)) return 'void';
      const kind = provider.surfaceAt ? provider.surfaceAt(x, z) : 'deck';
      return kind === 'void' ? 'deck' : kind;
    },
    craters: [],
    landforms: [],
    fresh: [],
    object: null,
    dispose() {
      provider.dispose?.();
    },
  };
}

function raise(ctx: GameContext, world: WorldDef, stats: TerrainBuildStats): Generator<void, Ground, void> {
  if (world.surface === 'field') return raiseField(ctx, world, stats);
  if (world.surface === 'platforms') return raisePlatforms(ctx, world, stats);
  throw new Error(`The ground of "${world.id}" is its pack's own: it is handed over with terrain.provide`);
}

export function createTerrain(ctx: GameContext, boot?: Awaited<ReturnType<typeof prepareHomeTerrain>>): TerrainSystem {
  performance.mark('zemanister:terrain:start', { startTime: boot?.started ?? performance.now() });

  const grounds = new Map<WorldId, Ground>();
  /** Builds under way: the promise every caller shares, and the token a release takes away. */
  const pending = new Map<WorldId, Promise<TerrainWorldApi>>();
  const building = new Map<WorldId, object>();

  /** Stands for every world whose ground is not there. */
  const nowhere: Answers = {
    heightAt: () => NO_GROUND,
    normalAt: (_x, _z, target) => target.set(0, 1, 0),
    surfaceAt: () => 'void',
  };

  /** Build time, readable from DevTools and from the test harness. */
  const record = (stats: TerrainBuildStats, started: number): void => {
    built.set(stats.world, stats);
    performance.measure(`zemanister:terrain:${stats.world}`, { start: started, duration: stats.ms, detail: { ...stats } });
  };

  // Finish the prepared field and attach its collider in the usual order. The home world is where
  // the visit starts: without it there is no game, so its failure is the terrain's. Any other
  // that fails is left out, and its world answers 'void'.
  const atBoot: WorldId[] = [HOME_WORLD, ...BOOT_GROUNDS.filter((world) => world !== HOME_WORLD)];
  for (const id of atBoot) {
    const world = worldById(id);
    const stats = id === HOME_WORLD && boot ? boot.stats : newStats(world);
    const started = performance.now();
    try {
      if (id === HOME_WORLD && boot && world.surface === 'field') {
        grounds.set(id, finish(raiseField(ctx, world, stats, boot.prepared)));
        stats.elapsed = performance.now() - boot.started;
      } else {
        grounds.set(id, finish(raise(ctx, world, stats)));
      }
      const took = performance.now() - started;
      stats.ms += took;
      stats.slices++;
      stats.longest = Math.max(stats.longest, took);
      record(stats, id === HOME_WORLD && boot ? boot.started : started);
    } catch (err) {
      if (id === HOME_WORLD) throw err;
      console.error(`[zemanister] the ground of "${id}" failed to build`, err);
    }
  }
  const home = grounds.get(HOME_WORLD) as Ground;

  // The lookup. Every centre stands on the lattice, so a point less than half a lattice step
  // from a centre on both axes belongs to that world: the last answer is tried first on that
  // test, and the usual call (the same world as last time) costs two comparisons.
  const reach = LATTICE / 2;
  let last: Answers = home;
  let lastX = home.center.x;
  let lastZ = home.center.z;
  /** After a ground appears or goes: the next lookup asks again whose world it is. */
  const forget = (): void => {
    last = home;
    lastX = home.center.x;
    lastZ = home.center.z;
  };
  /** The ground of the world (x, z) belongs to. NaN and infinity land on the home world, as with `worldAt`. */
  function under(x: number, z: number): Answers {
    if (Math.abs(x - lastX) < reach && Math.abs(z - lastZ) < reach) return last;
    const world = worldAt(x, z);
    last = grounds.get(world.id) ?? nowhere;
    lastX = world.center[0];
    lastZ = world.center[1];
    return last;
  }

  /** Runs a build slice by slice, with a breath before each. Stops, leaving nothing behind, if its token is taken away. */
  async function drive(world: WorldId, token: object, job: Generator<void, Ground, void>, stats: TerrainBuildStats): Promise<Ground> {
    for (;;) {
      await ctx.stream.breath();
      if (building.get(world) !== token) {
        // Its `finally` gives back whatever was made so far.
        job.return(undefined as never);
        throw new Error(`The ground of "${world}" was released while it was being raised`);
      }
      const step = slice(job, stats, SLICE_MS);
      if (step.done) return step.value;
    }
  }

  async function build(world: WorldDef): Promise<TerrainWorldApi> {
    const id = world.id;
    const token = {};
    building.set(id, token);
    const stats = newStats(world);
    const started = performance.now();
    try {
      const ground = await drive(id, token, raise(ctx, world, stats), stats);
      // The program(s) the ground is drawn with, compiled now and against the scene it will be
      // drawn in, so the first frame that shows this world does not stop to do it.
      const from = performance.now();
      try {
        if (ground.object) await ctx.renderer.compileAsync(ground.object, ctx.camera, ctx.scene);
      } catch (err) {
        // Not worth failing a world over: the first frame compiles what this did not.
        console.warn(`[zemanister] the ground of "${id}" could not be compiled ahead of time`, err);
      }
      stats.compile = performance.now() - from;
      if (building.get(id) !== token) {
        ground.dispose();
        throw new Error(`The ground of "${id}" was released while it was being raised`);
      }
      grounds.set(id, ground);
      forget();
      stats.elapsed = performance.now() - started;
      record(stats, started);
      return ground;
    } finally {
      // Only while this build is still the one in hand: after a release the world may be
      // building again already, and that build's entries are not this one's to clear.
      if (building.get(id) === token) {
        building.delete(id);
        pending.delete(id);
      }
    }
  }

  // The store of kept craters is the terrain's (terrain/fresh.ts), so it is cleared and written
  // here, whichever world's pack is loaded: "Clear every result" empties it for every world.
  const offRecords = ctx.events.on('activity:records', clearFresh);
  const onHide = (): void => flushFresh();
  window.addEventListener('pagehide', onHide);

  performance.measure('zemanister:terrain', 'zemanister:terrain:start');

  return {
    size: home.size,
    radius: home.radius,
    craters: home.craters,
    has: (world) => grounds.has(world),
    of(world) {
      const ground = grounds.get(world);
      if (!ground) throw new Error(`The ground of "${world}" is not built: await terrain.ensure("${world}") first`);
      return ground;
    },
    ensure(id) {
      const ground = grounds.get(id);
      if (ground) return Promise.resolve(ground);
      const waiting = pending.get(id);
      if (waiting) return waiting;
      const world = worldById(id);
      if (world.surface === 'custom') {
        return Promise.reject(new Error(`The ground of "${id}" is its pack's own, and nothing was provided yet`));
      }
      const promise = build(world);
      // Shared only while it runs: a build that ended before it took its first breath is not kept.
      if (building.has(id)) pending.set(id, promise);
      return promise;
    },
    provide(id, provider) {
      const world = worldById(id);
      if (world.surface !== 'custom') throw new Error(`The ground of "${id}" is built from its data ('${world.surface}'): only a 'custom' world is provided`);
      if (grounds.has(id)) throw new Error(`The ground of "${id}" was provided already: release it first`);
      const ground = customGround(world, provider);
      grounds.set(id, ground);
      forget();
      built.set(id, newStats(world));
      return ground;
    },
    release(id) {
      if (id === HOME_WORLD) throw new Error('The ground of the home world cannot be released');
      // A build under way stops at its next slice and gives back what it had made. Its promise
      // is forgotten now, so an `ensure` that follows at once starts afresh instead of sharing
      // the rejection.
      building.delete(id);
      pending.delete(id);
      const ground = grounds.get(id);
      if (!ground) return;
      grounds.delete(id);
      forget();
      built.delete(id);
      ground.dispose();
    },
    heightAt: (x, z) => under(x, z).heightAt(x, z),
    normalAt: (x, z, target) => under(x, z).normalAt(x, z, target),
    surfaceAt: (x, z) => under(x, z).surfaceAt(x, z),
    /** Among the first systems of a fixed step, before any world's pack: what the last dig held is let go, and what the engine woke for nothing goes back to sleep. */
    fixedUpdate() {
      if (restless.size === 0) return;
      for (const ground of restless) ground.rest();
      restless.clear();
    },
    /** A quarter of a second after a dig, not in its frame: the kept craters are written. */
    update() {
      if (freshDue(performance.now())) flushFresh();
    },
    dispose() {
      offRecords();
      window.removeEventListener('pagehide', onHide);
      restless.clear();
      building.clear();
      pending.clear();
      for (const ground of grounds.values()) ground.dispose();
      grounds.clear();
      built.clear();
    },
  };
}

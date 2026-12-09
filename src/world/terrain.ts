/**
 * The ground everything stands and drives on, on every world.
 *
 * Each world has one height grid (see terrain/field.ts) that feeds three things which must
 * agree to the centimetre: the drawn tiles, the Rapier heightfield, and the `heightAt` lookup
 * the other modules use to place things. The heightfield and the lookup use the same vertices
 * and the same triangle split; the tiles draw the same surface with fewer triangles
 * (terrain/surface.ts).
 *
 * The worlds share the scene and the physics world, each around its own centre (WORLDS in
 * config). A field is built around its own origin and then placed: the tile group and the
 * collider are moved to the world's centre, and the lookups subtract it.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import { WORLDS, WORLD_LIST, type WorldDef } from '../config';
import { TRACK_RANGE, buildField } from './terrain/field';
import { worldSpec } from './terrain/spec';
import { buildSurface } from './terrain/surface';
import type { GameContext, SurfaceKind, TerrainSystem, TerrainWorldApi, WorldId } from '../types';

/** One world's ground, built and placed. */
interface Ground extends TerrainWorldApi {
  dispose(): void;
}

function buildGround(ctx: GameContext, world: WorldDef): Ground {
  const started = `outpost:terrain:${world.id}:start`;
  performance.mark(started);

  const spec = worldSpec(world);
  const field = buildField(spec.field);
  const surface = buildSurface(field, spec.look, ctx.renderer.capabilities.getMaxAnisotropy());

  const centerX = world.center[0];
  const centerZ = world.center[1];

  // Only these outlive the build; the lookups below must not hold on to `field` itself,
  // or its per-vertex paint arrays could never be collected.
  const { verts, cells, cellSize, heights, size, trackMap, trackResolution } = field;
  const half = size / 2;
  const perMetre = cells / size;
  const craters = field.craters.map(({ x, z, radius }) => ({ x: x + centerX, z: z + centerZ, radius }));
  const zones = world.zones.map((zone) => ({ x: zone.center[0], z: zone.center[1], radiusSq: zone.radius * zone.radius }));
  const basins = world.basins.map((basin) => ({ x: basin.center[0], z: basin.center[1], radiusSq: basin.radius * basin.radius }));

  // Rapier wants the matrix column-major with rows along Z and columns along X: element
  // (row = iz, column = ix) lives at ix * rows + iz — the transpose of our row-major grid.
  const matrix = new Float32Array(verts * verts);
  for (let iz = 0; iz < verts; iz++) {
    for (let ix = 0; ix < verts; ix++) matrix[ix * verts + iz] = heights[iz * verts + ix];
  }
  let collider: RAPIER.Collider;
  try {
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
  } catch (err) {
    // Ground that is drawn but not solid would be worse than none.
    surface.dispose();
    throw err;
  }

  // Shown only now that it is solid as well.
  surface.object.position.set(centerX, 0, centerZ);
  surface.object.updateMatrix();
  const root = ctx.worlds.root(world.id);
  root.add(surface.object);
  // A world that is not shown yet has never been drawn: without this its two maps would be
  // sent to the GPU in the first frame after landing there.
  for (const texture of surface.textures) ctx.renderer.initTexture(texture);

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

  function surfaceAt(x: number, z: number): SurfaceKind {
    // A lake bed is loose ground, although it lies inside a zone disc.
    for (let i = 0; i < basins.length; i++) {
      const dx = x - basins[i].x;
      const dz = z - basins[i].z;
      if (dx * dx + dz * dz < basins[i].radiusSq) return 'regolith';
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
    return near + (far - near) * fv <= trackEdge ? 'road' : 'regolith';
  }

  // Build time, readable from DevTools and from the test harness.
  performance.measure(`outpost:terrain:${world.id}`, started);

  return {
    world: world.id,
    center: { x: centerX, z: centerZ },
    size,
    radius: world.radius,
    heightAt,
    normalAt,
    surfaceAt,
    craters,
    landforms: spec.landforms,
    dispose() {
      root.remove(surface.object);
      surface.dispose();
      ctx.physics.removeStatic(collider);
    },
  };
}

export function createTerrain(ctx: GameContext): TerrainSystem {
  performance.mark('outpost:terrain:start');

  // The moon is where the visit starts: without it there is no game, so its failure is the
  // terrain's. Any other world that fails to build is left out, and the moon answers for it.
  const moon = buildGround(ctx, WORLDS.moon);
  const grounds: Ground[] = [moon];
  const byWorld = new Map<WorldId, Ground>([['moon', moon]]);
  for (const world of WORLD_LIST) {
    if (world.id === 'moon') continue;
    try {
      const ground = buildGround(ctx, world);
      grounds.push(ground);
      byWorld.set(world.id, ground);
    } catch (err) {
      console.error(`[outpost] the ground of "${world.id}" failed to build`, err);
    }
  }
  const count = grounds.length;

  /**
   * The world whose centre is nearest (x, z), as `worldAt` in config has it. The moon comes
   * first and only a strictly nearer world replaces it, so NaN and infinity land on the moon.
   */
  function under(x: number, z: number): Ground {
    let nearest = moon;
    let nearestSq = Infinity;
    for (let i = 0; i < count; i++) {
      const ground = grounds[i];
      const dx = x - ground.center.x;
      const dz = z - ground.center.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < nearestSq) {
        nearestSq = distanceSq;
        nearest = ground;
      }
    }
    return nearest;
  }

  performance.measure('outpost:terrain', 'outpost:terrain:start');

  return {
    size: moon.size,
    radius: moon.radius,
    craters: moon.craters,
    of: (world) => byWorld.get(world) ?? moon,
    heightAt: (x, z) => under(x, z).heightAt(x, z),
    normalAt: (x, z, target) => under(x, z).normalAt(x, z, target),
    surfaceAt: (x, z) => under(x, z).surfaceAt(x, z),
    dispose() {
      for (const ground of grounds) ground.dispose();
    },
  };
}

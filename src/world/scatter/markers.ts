/**
 * Rim markers for any world: a ring of tall, slim masts with a slow blink, each on the highest
 * free ground of its slice of the outer land. They say "the drivable ground ends about here",
 * and under a haze their lights are often all that shows of the far rim.
 *
 * A marker snaps above its foot when the rover rams it, like a lamp post (see BreakablesApi
 * and furniture.ts). The moon's and Mars's own markers are older than this file and stay as
 * they are; this is what `dressWorld` stands on every further world.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../config';
import type { GameContext } from '../../types';
import { snapPost, standDebris, type Furniture } from './furniture';
import type { Glints } from './glints';
import type { Sectors } from './sectors';
import { Bin, Mold, TAU, type Site } from './shared';

const MARKER_MASS = 16;
/** The outermost ground a marker may stand on, metres inside the edge of the drivable ground. */
const EDGE = 8;
/** Each slice is searched inwards in bands this deep; the outermost band with free ground wins. */
const BAND = 24;

export interface RimMarkerOptions {
  /** How many, evenly round the rim. Default: one for about every 110 m of rim, at least 6. */
  count?: number;
  /** Height of a mast, metres. Default 7. */
  height?: number;
  /** Colour of the lamp and its blink. Default the kit's danger red. */
  color?: string;
  /** Seconds per blink. Default 2.6. */
  period?: number;
  /** No two stand closer than this. Default: two thirds of their spacing round the rim. */
  apart?: number;
  /**
   * How far in from the edge a slice is searched for free ground, as a share of the radius.
   * Default 0.45: an island whose coast lies well inside its radius still gets its ring.
   */
  depth?: number;
}

export interface RimMarkers {
  /** They break when rammed. */
  readonly markers: readonly Furniture[];
  dispose(): void;
}

/**
 * `site` decides what is free: a marker keeps 12 m off every place and road, off crater lips,
 * claimed and bare ground, and stands only where `site.firm` says there is ground for it.
 */
export function createRimMarkers(ctx: GameContext, site: Site, sectors: Sectors, glints: Glints, opts: RimMarkerOptions = {}): RimMarkers {
  const bin = new Bin();
  const colliders: RAPIER.Collider[] = [];
  const terrain = ctx.terrain;
  const [cx, cz] = site.ground.center;
  const radius = site.ground.radius;
  const height = opts.height ?? 7;
  const color = opts.color ?? PALETTE.danger;
  const count = Math.max(0, Math.round(opts.count ?? Math.max(6, (TAU * radius) / 110)));
  const apart = opts.apart ?? ((TAU * radius) / Math.max(1, count)) * 0.66;
  const innermost = radius * (1 - (opts.depth ?? 0.45));
  const markers: Furniture[] = [];
  if (count === 0) return { markers, dispose: () => undefined };

  // One mast, foot at the origin, for all of them. Its lamp is only paint: the glint above it
  // does the blinking, so it can really go dark.
  const mast = bin.own(
    new Mold()
      .box(0.6, 0.26, 0.6, PALETTE.trim, { p: [0, 0.13, 0] })
      .box(0.36, 0.1, 0.36, PALETTE.hull, { p: [0, 0.31, 0] })
      .cyl(0.05, 0.1, height - 0.36, 6, PALETTE.hullShade, { p: [0, 0.36 + (height - 0.36) / 2, 0] })
      .cyl(0.11, 0.12, 0.34, 6, color, { p: [0, height * 0.3, 0] })
      .cyl(0.11, 0.12, 0.34, 6, PALETTE.hull, { p: [0, height * 0.55, 0] })
      .cyl(0.11, 0.12, 0.34, 6, color, { p: [0, height * 0.8, 0] })
      .box(0.9, 0.06, 0.06, PALETTE.trim, { p: [0, height - 0.5, 0] })
      .build(),
  );
  const lamp = bin.own(new THREE.OctahedronGeometry(0.2).translate(0, height + 0.2, 0));
  const snapped = bin.own(snapPost(mast, lamp));
  const fallenShapes = (): RAPIER.ColliderDesc[] => [
    ctx.rapier.ColliderDesc.cylinder((height - snapped.snap) / 2, 0.08).setTranslation(0, (height + snapped.snap) / 2 - snapped.origin, 0),
    // The crossbar keeps it from rolling away like a pipe.
    ctx.rapier.ColliderDesc.cuboid(0.45, 0.04, 0.04).setTranslation(0, height - 0.5 - snapped.origin, 0),
  ];

  const free = (x: number, z: number): boolean =>
    site.zoneGap(x, z) >= 12 &&
    site.roadGap(x, z) >= 12 &&
    site.craterT(x, z) >= 1.25 &&
    site.claimGap(x, z, 1) >= 5 &&
    site.clearGap(x, z) >= 1.2 &&
    site.firm(x, z, 1) &&
    !markers.some((other) => Math.hypot(x - other.x, z - other.z) < apart);

  for (let slice = 0; slice < count; slice++) {
    // The highest free ground of the outermost band of this slice that has any.
    let best: { x: number; z: number } | null = null;
    let bestHeight = -Infinity;
    for (let outer = radius - EDGE; outer > innermost && !best; outer -= BAND) {
      for (let a = 0; a < 1; a += 0.1) {
        const angle = ((slice + 0.1 + a * 0.8) / count) * TAU;
        for (let r = outer; r > outer - BAND && r > innermost; r -= 2) {
          const x = cx + Math.cos(angle) * r;
          const z = cz + Math.sin(angle) * r;
          if (!free(x, z)) continue;
          const ground = terrain.heightAt(x, z);
          if (ground > bestHeight) {
            bestHeight = ground;
            best = { x, z };
          }
        }
      }
    }
    if (!best) continue;
    const { x, z } = best;
    const y = bestHeight - 0.04;
    site.claim(x, z, 1.2);
    const xf = { p: [x, y, z] as const };
    sectors.solid(x, z).add(snapped.foot, null, xf, 1, true);
    const whole = sectors.piece(x, z, (solid) => {
      solid.add(snapped.upper, null, xf, 1, true);
      solid.add(lamp, color, xf, 1, true);
    });
    // The torn end is in the batch from the start, without area until the mast is broken.
    const stump = sectors.piece(x, z, (solid) => solid.add(snapped.stub, null, xf, 1, true));
    stump.setShown(false);
    const glint = glints.add(x, y + height + 0.2, z, 2.8, color, 0.9, { period: opts.period ?? 2.6, phase: (slice * 0.37) % 1, duty: 0.16, floor: 0.12 });
    const collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(height / 2, 0.24), { position: { x, y: y + height / 2, z } });
    colliders.push(collider);
    let glow = 0;
    const handle = ctx.breakables.add({
      kind: 'mast',
      position: { x, y: bestHeight, z },
      radius: 0.24,
      height,
      colliders: [collider],
      lit: true,
      shatter: () => {
        whole.setShown(false);
        stump.setShown(true);
        glow = glints.level(glint);
        glints.dim(glint, 0);
        return [{ object: standDebris(snapped.fallen, sectors.paint, x, y + snapped.origin, z, 0), colliders: fallenShapes(), mass: MARKER_MASS }];
      },
      restore: () => {
        whole.setShown(true);
        stump.setShown(false);
        glints.dim(glint, glow);
      },
    });
    markers.push({ kind: 'mast', x, y: bestHeight, z, handle });
  }

  return {
    markers,
    dispose() {
      // A broken one is put back first, while the batch it returns to still exists.
      for (const marker of markers) marker.handle.remove();
      markers.length = 0;
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      bin.dispose();
    },
  };
}

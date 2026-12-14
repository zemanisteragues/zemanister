/**
 * Rim markers: a ring of tall, slim masts with a slow red blink, each on the highest free
 * ground of its slice of the outer land. They say "the drivable ground ends about here", as
 * the moon's do, and in the haze of Mars their lights are often all that shows of the far rim.
 *
 * A marker snaps above its foot when the rover rams it, like a lamp post (see BreakablesApi
 * and scatter/furniture.ts).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE, WORLDS } from '../../../config';
import type { GameContext } from '../../../types';
import { snapPost, standDebris, type Furniture } from '../../scatter/furniture';
import type { Glints } from '../../scatter/glints';
import type { Sectors } from '../../scatter/sectors';
import { Bin, Mold, TAU, type Site } from '../../scatter/shared';

const MARKER_HEIGHT = 7;
/** One for every 36 degrees of rim: about as far apart as the moon's. */
const MARKERS = 10;
const MARKER_MASS = 16;
/** They stand between this far and this far inside the edge of the drivable ground. */
const BAND = [30, 8] as const;
/** No two stand closer than this. */
const APART = 70;

export interface RimMarkers {
  /** They break when rammed. */
  readonly markers: readonly Furniture[];
  dispose(): void;
}

/** `site` is the fenced site: a marker keeps 10 m off a place's ground and 12 m off every road. */
export function createRimMarkers(ctx: GameContext, site: Site, sectors: Sectors, glints: Glints): RimMarkers {
  const bin = new Bin();
  const colliders: RAPIER.Collider[] = [];
  const terrain = ctx.terrain;
  const world = WORLDS.mars;
  const [cx, cz] = world.center;
  const markers: Furniture[] = [];

  // One mast, foot at the origin, for all of them. Its lamp is only paint: the glint above it
  // does the blinking, so it can really go dark.
  const mast = bin.own(
    new Mold()
      .box(0.6, 0.26, 0.6, PALETTE.trim, { p: [0, 0.13, 0] })
      .box(0.36, 0.1, 0.36, PALETTE.hull, { p: [0, 0.31, 0] })
      .cyl(0.05, 0.1, MARKER_HEIGHT - 0.36, 6, PALETTE.hullShade, { p: [0, 0.36 + (MARKER_HEIGHT - 0.36) / 2, 0] })
      .cyl(0.11, 0.12, 0.34, 6, PALETTE.danger, { p: [0, MARKER_HEIGHT * 0.3, 0] })
      .cyl(0.11, 0.12, 0.34, 6, PALETTE.hull, { p: [0, MARKER_HEIGHT * 0.55, 0] })
      .cyl(0.11, 0.12, 0.34, 6, PALETTE.danger, { p: [0, MARKER_HEIGHT * 0.8, 0] })
      .box(0.9, 0.06, 0.06, PALETTE.trim, { p: [0, MARKER_HEIGHT - 0.5, 0] })
      .build(),
  );
  const lamp = bin.own(new THREE.OctahedronGeometry(0.2).translate(0, MARKER_HEIGHT + 0.2, 0));
  const snapped = bin.own(snapPost(mast, lamp));
  const fallenShapes = (): RAPIER.ColliderDesc[] => [
    ctx.rapier.ColliderDesc.cylinder((MARKER_HEIGHT - snapped.snap) / 2, 0.08).setTranslation(0, (MARKER_HEIGHT + snapped.snap) / 2 - snapped.origin, 0),
    // The crossbar keeps it from rolling away like a pipe.
    ctx.rapier.ColliderDesc.cuboid(0.45, 0.04, 0.04).setTranslation(0, MARKER_HEIGHT - 0.5 - snapped.origin, 0),
  ];

  for (let slice = 0; slice < MARKERS; slice++) {
    // The highest clear ground in this slice of the outer ring.
    let best: { x: number; z: number } | null = null;
    let bestHeight = -Infinity;
    for (let a = 0; a < 1; a += 0.1) {
      for (let r = world.radius - BAND[0]; r <= world.radius - BAND[1]; r += 2) {
        const angle = ((slice + 0.1 + a * 0.8) / MARKERS) * TAU;
        const x = cx + Math.cos(angle) * r;
        const z = cz + Math.sin(angle) * r;
        if (site.zoneGap(x, z) < 12 || site.roadGap(x, z) < 12 || site.craterT(x, z) < 1.25 || site.claimGap(x, z, 1) < 5 || site.clearGap(x, z) < 1.2) continue;
        // Two slices can both like the rise on the line between them: a ring, not pairs.
        if (markers.some((other) => Math.hypot(x - other.x, z - other.z) < APART)) continue;
        const height = terrain.heightAt(x, z);
        if (height > bestHeight) {
          bestHeight = height;
          best = { x, z };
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
      solid.add(lamp, PALETTE.danger, xf, 1, true);
    });
    // The torn end is in the batch from the start, without area until the mast is broken.
    const stump = sectors.piece(x, z, (solid) => solid.add(snapped.stub, null, xf, 1, true));
    stump.setShown(false);
    const glint = glints.add(x, y + MARKER_HEIGHT + 0.2, z, 2.8, PALETTE.danger, 0.9, { period: 2.6, phase: (slice * 0.37) % 1, duty: 0.16, floor: 0.12 });
    const collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(MARKER_HEIGHT / 2, 0.24), { position: { x, y: y + MARKER_HEIGHT / 2, z } });
    colliders.push(collider);
    let glow = 0;
    const handle = ctx.breakables.add({
      kind: 'mast',
      position: { x, y: bestHeight, z },
      radius: 0.24,
      height: MARKER_HEIGHT,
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

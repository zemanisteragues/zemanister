/**
 * Whose ground the life of Mars keeps off, beyond what the world's data says.
 *
 * Mars was dressed before there was a life kit: its rocks, signs, lamps, markers and finds are
 * the scatter's own (world/mars/dressing), and its three courses run far out of their zones'
 * discs. The life fence is told all of it before anything is planted or housed:
 *
 *   the scatter's claims    every boulder and pile, every sign, marker and find (`scatterClaims`);
 *   the dressing's fence    the canyon and its road, the mesa with its scree, runway and way
 *                           back, the landing strip, the dune sea (`createFence` of the
 *                           dressing: the ground that belongs to a place);
 *   lamps and loose stones  which the scatter does not claim, as small discs.
 *
 * The dust devils' patches are found by the weather, not written down: they are read from the
 * dressing and handed on, so that no trunk stands where a funnel wanders.
 */
import { STREAM, WORLDS } from '../../../config';
import type { GameContext, System, WorldHost } from '../../../types';
import { scatterClaims } from '../../../world/dress';
import { makeFence, type Fence, type FenceDisc } from '../../../world/life/fence';
import type { MarsDressing } from '../../../world/mars/dressing';
import { createFence as createCourseFence } from '../../../world/mars/dressing/fence';

/** Round a lamp post's foot and a loose standing stone, metres. */
const LAMP_KEEP = 1.1;
const STONE_KEEP = 0.9;
/** A funnel's skirt and the rover it drags reach this far beyond where its foot wanders. */
const PATCH_APRON = 8;

export interface MarsGround {
  /** The one fence of everything that lives on Mars. */
  readonly fence: Fence;
  /** Where each dust devil wanders, with an apron: ground that stays free of anything solid. */
  readonly patches: readonly FenceDisc[];
}

/** The courses' fence is asked on a lattice this fine, metres, a stream cell at a time. */
const COARSE = 4;

/**
 * A distance function read from a coarse lattice, worked out one stream cell at a time and
 * kept. The dressing's fence measures every point against every sample of the canyon road
 * (about a microsecond a call, six hundred calls for one cell of the life fence): too much to
 * pay inside the step that plants a cell. Its edges are margins of eight metres and more
 * round a place's own ground, so half a metre of error at an edge moves nothing that matters.
 */
function coarsely(gap: (x: number, z: number) => number, cx: number, cz: number): (x: number, z: number) => number {
  const span = STREAM.cell;
  const nodes = Math.round(span / COARSE) + 1;
  const tiles = new Map<number, Float32Array>();
  return (x, z) => {
    const tx = Math.floor((x - cx) / span);
    const tz = Math.floor((z - cz) / span);
    const key = (tx + 512) * 1024 + tz + 512;
    let tile = tiles.get(key);
    if (!tile) {
      tile = new Float32Array(nodes * nodes);
      for (let j = 0; j < nodes; j++) {
        for (let i = 0; i < nodes; i++) tile[j * nodes + i] = gap(cx + tx * span + i * COARSE, cz + tz * span + j * COARSE);
      }
      tiles.set(key, tile);
    }
    const u = (x - cx - tx * span) / COARSE;
    const v = (z - cz - tz * span) / COARSE;
    const i = Math.min(nodes - 2, u | 0);
    const j = Math.min(nodes - 2, v | 0);
    const at = j * nodes + i;
    const top = tile[at] + (tile[at + 1] - tile[at]) * (u - i);
    const bottom = tile[at + nodes] + (tile[at + nodes + 1] - tile[at + nodes]) * (u - i);
    return top + (bottom - top) * (v - j);
  };
}

/** The dressing as its composer made it, when Mars was built (it answers with an empty system when it was not). */
function censusOf(dressing: System | null): ReturnType<MarsDressing['census']> | null {
  const census = (dressing as Partial<MarsDressing> | null)?.census;
  return typeof census === 'function' ? census.call(dressing) : null;
}

/** Make it after the dressing is installed: the claims are read as they stand. */
export function marsGround(ctx: GameContext, dressing: System | null): MarsGround {
  const census = censusOf(dressing);
  const claims = scatterClaims('mars');
  const [cx, cz] = WORLDS.mars.center;
  const courses = coarsely(createCourseFence('mars').gap, cx, cz);
  const discs: FenceDisc[] = [];
  const patches: FenceDisc[] = [];
  if (census) {
    for (const lamp of census.lamps) discs.push({ center: [lamp.x, lamp.z], radius: LAMP_KEEP });
    for (const stone of census.loose) discs.push({ center: [stone.x, stone.z], radius: STONE_KEEP });
    for (const devil of census.devils) patches.push({ center: [devil.home.x, devil.home.z], radius: devil.reach + PATCH_APRON });
  }
  const fence = makeFence(ctx, 'mars', {
    discs,
    gap: (x, z) => Math.min(claims(x, z), courses(x, z)),
  });
  return { fence, patches };
}

/** Cells of the fence worked out between two breaths while Mars loads. */
const WARM_SLICE = 5;

/**
 * Work the fence out for the whole of Mars while the world loads, a few cells at a time. It
 * would otherwise be worked out cell by cell as the rover drives into new ground, inside the
 * very step that plants the cell. Call it once nothing more is to be added to the fence.
 */
export async function warmFence(host: WorldHost, fence: Fence): Promise<void> {
  const [cx, cz] = host.world.center;
  const span = STREAM.cell;
  const reach = Math.ceil(host.world.radius / span);
  let done = 0;
  for (let tz = -reach; tz < reach; tz++) {
    for (let tx = -reach; tx < reach; tx++) {
      // Only cells that hold some of the drivable disc.
      const nx = Math.max(tx * span, Math.min(0, (tx + 1) * span));
      const nz = Math.max(tz * span, Math.min(0, (tz + 1) * span));
      if (Math.hypot(nx, nz) > host.world.radius) continue;
      fence.clear(cx + (tx + 0.5) * span, cz + (tz + 0.5) * span);
      if (++done % WARM_SLICE === 0) await host.breath();
    }
  }
}

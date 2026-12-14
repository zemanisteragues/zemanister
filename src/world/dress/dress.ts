/**
 * Dressing a world: everything between its places, from its data.
 *
 *   await host.install('venus:dressing', 'Scattering cinders', (ctx) => dressWorld(ctx, 'venus', {
 *     roads: { lampColor: () => '#ffd08a', lampSpacing: 14 },
 *     rocks: { boulders: 8, rim: 0.7 },
 *   }));
 *
 * What it lays, and how each part is built:
 *
 *  - ROAD FURNITURE along the world's roads: lamp posts, edge studs, a sign where a road
 *    leaves a place and hanging signs where roads fork, each naming the place it leads to.
 *    The moon's own layers (world/scatter): sparse, seen from afar, so they are built whole
 *    with the world and drawn through sector batches that range-cull themselves. Lamps and
 *    roadside signs break when rammed.
 *  - RIM MARKERS: blinking masts round the edge of the drivable ground. They break too.
 *  - THE ROCK FIELD in the world's own tones: boulders, piles, pebbles and loose stones. Built
 *    by 48 m cell round the rover through `ctx.stream`, drawn from pooled instances, solid
 *    only in the touch ring (dress/rocks.ts). Its cost does not grow with the world.
 *
 * WHERE. Nothing is put on a zone's disc, a road, the pad's apron, a clear strip, the 20 m
 * round the port's spawn, the settlement, void, lava, liquid or steep ground: the rock field
 * asks the world's fence (world/life/fence.ts), the road furniture, which has to stand on the
 * verge of the very road the fence keeps bare, asks the ground and the same data directly.
 * `keep` adds ground of the pack's own (an activity's course, a yard).
 *
 * AND BACK: what the dressing put down is ground the plants and the beings must keep off.
 * `dressing.lifeFence()` is the world's fence with that built in: hand it to `createPlants`
 * and to the beings instead of a bare `makeFence`. Do not feed `dressing.gap` or
 * `scatterClaims(world)` to a fence of your own: asked from inside a fence's tile they work
 * out the rock cells round it then and there, in one step that nothing can cut (`lifeFence`
 * works the cells out first, and its `prepare` does all of it in pieces of a millisecond;
 * pass it `extra` for ground of your own).
 *
 * It adds no shader of its own and parks the kit's programs under the world's group, so that
 * places built later in the background compile nothing.
 */
import * as THREE from 'three';
import { ROCKET, STREAM, WORLDS, zoneById } from '../../config';
import type { GameContext, System, WorldId } from '../../types';
import { makeFence, sliced, type Fence, type FenceOptions } from '../life/fence';
import type { Furniture } from '../scatter/furniture';
import { createGlints, type Glints } from '../scatter/glints';
import { createRimMarkers, type RimMarkerOptions, type RimMarkers } from '../scatter/markers';
import { createSectors } from '../scatter/sectors';
import { ARRIVAL_BERTH, claimLookup, createSite, groundOf, registerClaims, scatterClaims, type Site } from '../scatter/shared';
import { createWayfinding, type Wayfinding, type WayfindingStyle } from '../scatter/wayfinding';
import { createRockField, type RockField, type RockFieldSpec, type RockStats } from './rocks';
import { parkKit } from './swatch';

export interface RoadDressing extends WayfindingStyle {
  /** Ids of the roads to dress. Default: every road of the world. (A road that is a course is its place's to dress.) */
  only?: readonly string[];
  /**
   * Stud trails to things of the pack's own off the roads (a find, a hut): a single file of
   * ground studs to each (x, z) from the nearest road or zone disc, the ground under it kept
   * free of rocks and plants. Ask for them here: the studs are handed to their batches before
   * `dressWorld` returns, and a trail added to `Dressing.wayfinding` afterwards is not drawn.
   * `color` defaults to the world's accent.
   */
  trails?: readonly { x: number; z: number; color?: string }[];
}

export interface DressSpec {
  /**
   * Lamps, studs and signs along the roads. `false` for none; `true` or an object for the
   * moon's furniture in this world's colours. Default: on for a world with a height field,
   * off for a world of decks (a deck has no verge: line it with deck pieces instead).
   */
  roads?: RoadDressing | boolean;
  /** Blinking masts round the rim. Default: on for a world with a height field. */
  markers?: RimMarkerOptions | boolean;
  /** The streamed rock field. Default: on for a world with a height field. */
  rocks?: RockFieldSpec | boolean;
  /** Ground of the pack's own that the dressing keeps off, besides what the world's data fences. */
  keep?: FenceOptions;
  /** Park the kit's programs under the world's group (see swatch.ts). Default true. */
  swatch?: boolean;
}

export interface DressCensus {
  lamps: { x: number; z: number }[];
  signs: { x: number; z: number; hanging: boolean }[];
  markers: { x: number; z: number }[];
  /** The boulders and piles of the cells worked out so far. */
  rocks: { x: number; z: number; size: number; pile: boolean }[];
}

export interface Dressing extends System {
  readonly world: WorldId;
  /** The fence the rock field asks: the world's data, `keep` and the arrival berth, without the dressing's own things. */
  readonly fence: Fence;
  /** Everything of the dressing that breaks when rammed: lamp posts ('post'), signs ('sign'), rim markers ('mast'). */
  readonly breakables: readonly Furniture[];
  /**
   * The road furniture: its tracks, forks and hanging signs, for a pack that wants to know
   * where the roads run. Null without roads. It is sealed: a stud trail is asked for in
   * `roads.trails`, `addTrail` here would claim the ground and draw nothing.
   */
  readonly wayfinding: Wayfinding | null;
  /** The scatter site the furniture was laid out on: `claim` ground for a find before the rocks are built. */
  readonly site: Site;
  readonly rocks: RockField | null;
  /**
   * Metres from (x, z) to the nearest thing the dressing put down or claimed (a lamp, a sign
   * and its sight line, a marker, a boulder, a pile), 0 or less on it, capped at 16. For
   * placing a thing by hand; never as the `gap` of a fence (see `lifeFence`).
   */
  gap(x: number, z: number): number;
  /**
   * The fence for this world's plants and beings: the world's data, `keep`, `extra`, and the
   * dressing's own things (not the arrival berth: add a disc for it in `extra` to keep the
   * ground behind the spawn bare of plants too). Make it after everything that claims ground
   * has been added.
   */
  lifeFence(extra?: FenceOptions): Fence;
  census(): DressCensus;
  stats(): RockStats | null;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** A broken lamp, sign or marker this close to the rover is not put back when a run starts, metres. */
const RESTORE_BERTH = 5.5;

/** Ground something of `radius` can stand on: under all of it, not molten, not under a liquid. */
function firmGround(ctx: GameContext): (x: number, z: number, radius: number) => boolean {
  const at = (x: number, z: number): boolean => {
    const kind = ctx.terrain.surfaceAt(x, z);
    if (kind === 'void' || kind === 'lava') return false;
    const body = ctx.water ? ctx.water.bodyAt(x, z) : null;
    return !(body && body.level > ctx.terrain.heightAt(x, z) + 0.02);
  };
  return (x, z, radius) => {
    if (!at(x, z)) return false;
    if (radius <= 0) return true;
    return at(x + radius, z) && at(x - radius, z) && at(x, z + radius) && at(x, z - radius);
  };
}

function segmentGap(ax: number, az: number, bx: number, bz: number, x: number, z: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / lengthSq)) : 0;
  return Math.hypot(x - (ax + abx * t), z - (az + abz * t));
}

/**
 * `fence`, with the rock field's cells round a point worked out before the fence is asked
 * about it. The fence asks the rock field where its rocks are while it works out a tile; the
 * cells it reads would otherwise be planned at that moment, nine of them and a tile of the
 * dressing's own fence for each, in the middle of this one's tile, where the work cannot be
 * cut into pieces. `prepare` does the same ahead of the first question, a piece at a time.
 */
function settled(fence: Fence, center: readonly [number, number], rocks: RockField): Fence {
  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  const ready = (x: number, z: number): void => {
    const tx = Math.floor((x - center[0]) / STREAM.cell);
    const tz = Math.floor((z - center[1]) / STREAM.cell);
    if (tx === lastX && tz === lastZ) return;
    lastX = tx;
    lastZ = tz;
    rocks.settle(x, z);
  };
  const clear: Fence['clear'] = (x, z, margin, settlement) => {
    ready(x, z);
    return fence.clear(x, z, margin, settlement);
  };
  /** The rock cells first, then the fence's own tile: what the first question about the cell does in one go. */
  function* inPieces(x: number, z: number): Generator<void, void, void> {
    yield* rocks.prepare(x, z);
    if (fence.prepare) yield* fence.prepare(x, z);
  }
  return {
    world: fence.world,
    clear,
    gap(x, z) {
      ready(x, z);
      return fence.gap(x, z);
    },
    roadGap(x, z) {
      ready(x, z);
      return fence.roadGap(x, z);
    },
    wetGap(x, z) {
      ready(x, z);
      return fence.wetGap(x, z);
    },
    slope(x, z) {
      ready(x, z);
      return fence.slope(x, z);
    },
    settlementGap: fence.settlementGap,
    // The fence's own search, asked through `clear` here so that every ring it tries is settled first.
    nearest(x, z, margin, search, settlement = false) {
      if (clear(x, z, margin, settlement)) return { x, z };
      for (let r = 2; r <= search; r += 2) {
        const count = Math.max(8, Math.round(Math.PI * r));
        for (let n = 0; n < count; n++) {
          const angle = (n / count) * Math.PI * 2;
          const px = x + Math.sin(angle) * r;
          const pz = z - Math.cos(angle) * r;
          if (clear(px, pz, margin, settlement)) return { x: px, z: pz };
        }
      }
      return null;
    },
    add: (more) => fence.add(more),
    refresh: () => fence.refresh(),
    prepare: (x, z) => sliced(inPieces(x, z)),
    get stats() {
      return fence.stats;
    },
  };
}

/**
 * Dress `world`. Call it from the world's pack, through `host.install`, after the pack's water
 * is poured and its settlement declared (the ground must be built: inside a pack it is). It
 * breathes between its parts, so it resolves a few frames later.
 */
export async function dressWorld(ctx: GameContext, world: WorldId, spec: DressSpec = {}): Promise<Dressing> {
  const def = WORLDS[world];
  const field = def.surface === 'field';
  const keep = spec.keep ?? {};
  const roads = spec.roads ?? field;
  const marks = spec.markers ?? field;
  const rocky = spec.rocks ?? field;

  const root = new THREE.Group();
  root.name = `${world}-dressing`;
  // The sector batches range-cull themselves; core/farcull must leave them alone.
  root.userData.selfCulled = true;
  ctx.scene.add(root);
  const swatch = spec.swatch === false ? null : parkKit(ctx);

  // The rocks keep the arrival berth too, as the furniture does (`groundOf` hands it to the
  // site): the zone's disc ends a few metres behind the spawn, where the camera comes down.
  const port = def.zones.find((zone) => zone.id === def.port);
  const berth = port ? [{ center: [port.spawn.x, port.spawn.z] as const, radius: ARRIVAL_BERTH }] : [];
  const fence = makeFence(ctx, def, { ...keep, discs: [...(keep.discs ?? []), ...berth] });
  const whole = groundOf(ctx, world);
  const settlement = def.life.settlement ?? null;
  /** Ground the furniture keeps off besides discs, roads and clear strips: the pad's apron, the settlement, `keep`. */
  const kept = (x: number, z: number): number => {
    let nearest = Math.hypot(x - def.pad.x, z - def.pad.z) - ROCKET.apron;
    if (settlement) nearest = Math.min(nearest, Math.hypot(x - settlement.center[0], z - settlement.center[1]) - settlement.radius);
    for (const disc of keep.discs ?? []) nearest = Math.min(nearest, Math.hypot(x - disc.center[0], z - disc.center[1]) - disc.radius);
    for (const strip of keep.strips ?? []) nearest = Math.min(nearest, segmentGap(strip.from[0], strip.from[1], strip.to[0], strip.to[1], x, z) - strip.halfWidth);
    if (keep.gap) nearest = Math.min(nearest, keep.gap(x, z));
    return nearest;
  };
  const base = createSite(ctx, whole, { firm: firmGround(ctx) });
  const only = typeof roads === 'object' ? roads.only : undefined;
  // Laid out on the roads the dressing dresses; road distances still answer for every road.
  const site: Site = {
    ...base,
    ground: only ? { ...whole, paths: whole.paths.filter((path) => only.includes(path.id)) } : whole,
    clearGap: (x, z) => Math.min(base.clearGap(x, z), kept(x, z)),
  };

  const sectors = createSectors(ctx.quality.settings.detail, whole);
  let glints: Glints | null = null;
  let wayfinding: Wayfinding | null = null;
  let rim: RimMarkers | null = null;
  if (roads !== false || marks !== false) {
    const spacing = (typeof roads === 'object' ? roads.lampSpacing : undefined) ?? 10.5;
    const length = roads === false ? 0 : site.ground.paths.reduce((sum, path) => sum + path.length, 0);
    glints = createGlints(Math.ceil(length / spacing) + 48, { still: ctx.reducedMotion, name: `${world}-glints` });
    root.add(glints.mesh);
  }
  await ctx.stream.breath(`${world}:dressing roads`);
  if (roads !== false && glints) {
    wayfinding = createWayfinding(ctx, site, sectors, glints, root, typeof roads === 'object' ? roads : {});
    if (typeof roads === 'object') for (const trail of roads.trails ?? []) wayfinding.addTrail(trail.x, trail.z, trail.color ?? def.words.accent);
    // The studs are handed over in a step of their own: with the layout, the lamps and the
    // signs before them they were one step of 8.7 ms on Mercury's Rim Run, where a step may
    // take 6 while the visitor drives (and a world is built while they fly to it). Where the
    // cut falls is reckoned, not driven.
    await ctx.stream.breath(`${world}:dressing studs`);
    wayfinding.seal();
  }
  await ctx.stream.breath(`${world}:dressing markers`);
  if (marks !== false && glints) rim = createRimMarkers(ctx, site, sectors, glints, typeof marks === 'object' ? marks : {});
  await ctx.stream.breath(`${world}:dressing batches`);
  sectors.build(root);
  glints?.seal();
  sectors.update(ctx.camera);

  await ctx.stream.breath(`${world}:dressing rocks`);
  // The rocks keep off what stands on claimed ground: lamps, signs and their sight lines,
  // markers, and whatever the pack claims on `site` before a cell is planned.
  const claimed = claimLookup(base.claims);
  const asked = typeof rocky === 'object' ? rocky : {};
  const own = asked.keepOff;
  const rocks = rocky === false ? null : createRockField(ctx, world, fence, { ...asked, keepOff: own ? (x, z) => Math.min(claimed(x, z), own(x, z)) : claimed });
  const unclaim = rocks ? registerClaims(world, rocks.gap) : null;
  const gap = scatterClaims(world);

  const breakables: Furniture[] = [...(wayfinding?.furniture ?? []), ...(rim?.markers ?? [])];
  const offs = [
    ctx.events.on('quality:change', ({ settings }) => sectors.applyDetail(settings.detail)),
    // The service puts back what lies broken on a place's disc when a run starts there. The
    // dressing stands outside every disc, so it puts its own back, for any run on this world.
    ctx.events.on('activity:start', ({ id }) => {
      const run = ctx.activities.defs.find((candidate) => candidate.id === id);
      if (!run || zoneById(run.zone).world !== world) return;
      const rover = ctx.rover?.position;
      for (const item of breakables) {
        if (!item.handle.broken) continue;
        // Not the one the rover stands on or beside: it would come back through the hull. The
        // service puts that one back later, when the rover has gone.
        if (rover && (item.x - rover.x) ** 2 + (item.z - rover.z) ** 2 < RESTORE_BERTH * RESTORE_BERTH) continue;
        item.handle.restore();
      }
    }),
  ];

  return {
    world,
    fence,
    breakables,
    wayfinding,
    site,
    rocks,
    gap,
    lifeFence(extra = {}) {
      const own = keep.gap;
      const more = extra.gap;
      const life = makeFence(ctx, def, {
        discs: [...(keep.discs ?? []), ...(extra.discs ?? [])],
        strips: [...(keep.strips ?? []), ...(extra.strips ?? [])],
        maxSlope: extra.maxSlope ?? keep.maxSlope,
        gap: (x, z) => {
          let nearest = gap(x, z);
          if (own) nearest = Math.min(nearest, own(x, z));
          if (more) nearest = Math.min(nearest, more(x, z));
          return nearest;
        },
      });
      return rocks ? settled(life, def.center, rocks) : life;
    },
    census() {
      const at = ({ x, z }: { x: number; z: number }): { x: number; z: number } => ({ x, z });
      return {
        lamps: (wayfinding?.furniture ?? []).filter((item) => item.kind === 'post').map(at),
        signs: [
          ...(wayfinding?.furniture ?? []).filter((item) => item.kind === 'sign').map((item) => ({ ...at(item), hanging: false })),
          ...(wayfinding?.hanging ?? []).map((mast) => ({ ...at(mast), hanging: true })),
        ],
        markers: (rim?.markers ?? []).map(at),
        rocks: rocks?.census() ?? [],
      };
    },
    stats: () => rocks?.stats() ?? null,
    update(_dt, elapsed) {
      rocks?.update();
      glints?.update(elapsed);
      sectors.update(ctx.camera);
    },
    dispose() {
      for (const off of offs) off();
      breakables.length = 0;
      // The rock field first: its layers hand back slots, colliders and bodies.
      rocks?.dispose();
      unclaim?.();
      rim?.dispose();
      wayfinding?.dispose();
      sectors.dispose();
      glints?.dispose();
      swatch?.dispose();
      root.removeFromParent();
    },
  };
}

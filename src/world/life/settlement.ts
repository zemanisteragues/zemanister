/**
 * A settlement: a handful of dwellings, some furniture, a few warm lamps and the beings who
 * live among them, declared as one site of its world (contract/stream.ts).
 *
 *   const village = declareSettlement(host, {
 *     beings: folk,                                   // from createBeings, may be null
 *     layout: { kind: 'ring', open: { bearing: 90, width: 70 } },
 *     dwellings: [{ make: () => makeKiln(), count: 6, radius: 2.2 }],
 *     furniture: [{ make: () => makeAnvil(), count: 2, radius: 0.7, spot: 'mend' }],
 *     lights: { color: '#ffcf7a' },
 *     people: [{ species: DRIFTER, count: 12 }],
 *     roam: { species: DRIFTER },
 *     skyline: [{ make: () => makeChimney(), radius: 1.2 }],
 *   });
 *   await host.install('venus:skyline', 'Raising the chimney', village.skyline);
 *
 * WHAT THE HELPER DOES. It lays the dwellings out (ring, row, cluster, terraces, along an
 * edge) on the settlement's disc, keeping to free ground; stands each on the terrain with its
 * colliders; merges everything that stands still into one mesh per material; adds the lamps
 * (self-lit paint, never a light; rammed, one snaps off its foot and falls dark, like a lamp
 * of the road's); works out where things are done (a spot at every door and
 * beside every piece of furniture, two for looking at the sky) and musters the beings. It
 * builds in slices (`host.breath()` after every dwelling) inside one `host.install`, so the
 * place belongs to its site and sleeps with it.
 *
 * WHAT SHOWS FROM AFAR. `skyline` is a factory for what must be there from the first frame (a
 * mast, a dome, a chimney): the pack installs it with the world, outside the site.
 *
 * THE GROUND. The settlement's disc is the world's `life.settlement`, which the fence already
 * keeps free of plants. A disc given by hand, and whatever of the skyline stands outside the
 * disc, is added to the fence here: declare the settlement before the plant layers. Nothing is
 * stood on fenced or steep ground: a dwelling whose place is taken moves in towards the yard,
 * and failing that is left out (`built.counts.skipped`, and a warning in the console).
 *
 * What already stands on the ground and is not in the fence is not seen (a rock field of the
 * pack's own; on a disc given by hand, also the boulders the scatter strews over the Moon and
 * Mars, which keeps them off the world's `life.settlement` only): pick ground without it, or
 * fence it first with `fence.add({ discs })`, as the pack does for its own claims.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS } from '../../config';
import type { GameContext, SiteHandle, System, WorldHost, WorldId } from '../../types';
import { carveBreakable } from '../breakage';
import { StaticBatch, createPropSet, paintMaterial, propMeta, type PropLike, type PropSet } from '../props';
import type { Furniture } from '../scatter/furniture';
import type { Beings, RoamOptions } from './beings/beings';
import type { Band, SpotDef, SpotKind } from './beings/band';
import type { SpeciesDef } from './beings/species';
import { makeFence, type Fence } from './fence';
import { createKeepOff, type KeepOff } from './keepoff';

/** How the dwellings stand. Bearings are degrees clockwise from north (-Z). */
export type SettlementLayout =
  /** Round a yard, doors inward. `at`: the ring's radius as a share of the settlement's (default 0.66). `open`: a gap left in the ring. */
  | { kind: 'ring'; at?: number; open?: { bearing: number; width: number } }
  /** In a line that runs along `bearing`, doors towards `facing` (default: a quarter turn to the right of it); a street with houses on both sides when one line cannot hold them. */
  | { kind: 'row'; bearing: number; facing?: number }
  /** Scattered, doors towards the middle. */
  | { kind: 'cluster' }
  /** In arcs one behind the other, all looking out towards `bearing` across the yard. */
  | { kind: 'terraces'; bearing: number; rows?: number }
  /** Along the rim of the disc on the `bearing` side (a deck's edge, the foot of a cliff), doors inward. `arc`: degrees of rim, default 150. */
  | { kind: 'edge'; bearing: number; arc?: number };

export interface DwellingSpec {
  /** One dwelling: a kit prop, or your own object made a prop with `asProp` (its colliders make it solid). Its door faces -Z. */
  make(index: number): PropLike;
  count: number;
  /** Radius of the round footprint it takes, metres. */
  radius: number;
  /** Metres from its centre to its doorstep. Default: the radius plus 0.9; never taken as less than the radius plus 0.35. */
  door?: number;
  /** What a being does on the doorstep: 'idle' (default), 'burrow' (a hole to pop in and out of), null for no spot. */
  spot?: SpotKind | null;
}

export interface FurnitureSpec {
  make(index: number): PropLike;
  count: number;
  radius: number;
  /** What a being does beside it. Default 'tend'; null: nothing. 'burrow' puts the being ON it (a hole in the ground). */
  spot?: SpotKind | null;
  /** In the yard (default), beside the dwellings, or out at the rim. */
  where?: 'yard' | 'doors' | 'rim';
  /** False: the rover drives over it (a hole, a mat). Default true. */
  solid?: boolean;
}

export interface SkylineSpec {
  /** What shows from afar: a kit prop or an `asProp` object. */
  make(): PropLike;
  /** Its round footprint. */
  radius: number;
  /** Metres east and south of the settlement's centre. Default: the middle of the yard. */
  offset?: readonly [number, number];
  heading?: number;
}

export interface SettlementSpec {
  /** The world's beings (`createBeings`). Null or absent: a settlement nobody is home in. */
  beings?: Beings | null;
  /** The world's fence. Default: the beings' own; failing that, one made here. */
  fence?: Fence;
  /** Site id. Default '<world>:settlement'. */
  id?: string;
  /** Label for the loading card and the overlay. Default: the people's name. */
  label?: string;
  /** Default: the world's `life.settlement`. Given by hand, the disc is added to the fence. */
  center?: readonly [number, number];
  radius?: number;
  /** Default: from the world's seed. */
  seed?: number;
  layout: SettlementLayout;
  dwellings: readonly DwellingSpec[];
  furniture?: readonly FurnitureSpec[];
  /** Short lamp posts with a self-lit head. `count` default 4, thinned at low detail. They break when rammed. */
  lights?: { color: string; count?: number; height?: number };
  /** Who lives here. Counts are thinned at low detail (to three quarters, to half). */
  people?: readonly { species: SpeciesDef | string; count: number }[];
  /** More spots, as offsets [east, south] from the centre. */
  spots?: readonly { offset: readonly [number, number]; kind: SpotKind; faceAt?: readonly [number, number] }[];
  /** They do not walk about: each keeps its spot (the Watchers). */
  rooted?: boolean;
  /** Everyone faces this point when idle. */
  faceAt?: readonly [number, number];
  /** The few who wander beyond: a cell layer, registered at once. `true` takes the first people with defaults. */
  roam?: RoamOptions | true;
  skyline?: readonly SkylineSpec[];
  /** Metres beyond the radius at which the place sleeps. Default SETTLEMENT_WAKE. */
  wake?: number;
}

/**
 * A settlement sleeps sooner than other places (STREAM.siteWake): its beings are specks at
 * this distance, the far-cull has long hidden them, and nothing else in it moves.
 */
export const SETTLEMENT_WAKE = 150;

/** What a built settlement is, to its site and to a test. */
export interface SettlementSystem extends System {
  readonly band: Band | null;
  readonly keepOff: KeepOff;
  readonly spots: readonly SpotDef[];
  /** What was stood up, and what found no free ground. */
  readonly counts: { dwellings: number; furniture: number; lamps: number; skipped: number; beings: number };
  /** Draw calls of everything that stands still. */
  readonly staticMeshes: number;
  /** Its lamps: each breaks when rammed (see BreakablesApi) and is put back by the service, like the road's. */
  readonly breakables: readonly Furniture[];
}

export interface Settlement {
  readonly id: string;
  readonly world: WorldId;
  readonly center: readonly [number, number];
  readonly radius: number;
  /** The declared site; null on a host that cannot declare sites (then call `build`). */
  readonly site: SiteHandle | null;
  /** What shows from afar, to install with the world: `await host.install(name, label, settlement.skyline)`. */
  skyline(ctx: GameContext): System;
  /** Build the place now, through any host (what the site's build does). Resolves with it, or null if it failed. */
  build(host: WorldHost): Promise<SettlementSystem | null>;
  /** The built place, once there is one. */
  readonly built: SettlementSystem | null;
}

interface Placed {
  x: number;
  z: number;
  heading: number;
  radius: number;
}

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const GOLDEN = 2.399963229728653;
/** Free ground kept between two footprints for a being to pass, metres. */
const WALKWAY = 1.1;
/** Nothing stands on ground steeper than this, rise over run. */
const MAX_SLOPE = 0.45;
/** A lamp's foot block, which stays when the lamp is knocked off it: its height, metres. */
const LAMP_FOOT = 0.12;
/** How far a lamp's hood reaches from its post, with room to spare: the column that is lifted out of the merged meshes when it falls. */
const LAMP_REACH = 0.3;
/** Kilograms of what falls: a rover goes through it without noticing. */
const LAMP_MASS = 6;

function mulberry(seed: number): () => number {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Heading that faces from (x, z) towards (tx, tz). */
function headingTo(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - x), -(tz - z));
}

/** Where each dwelling of a layout would like to stand, biggest footprints first. */
function layoutSlots(layout: SettlementLayout, radii: readonly number[], cx: number, cz: number, radius: number, random: () => number): Placed[] {
  const count = radii.length;
  const widest = Math.max(...radii, 0.5);
  const slots: Placed[] = [];
  const inward = (x: number, z: number, r: number): Placed => ({ x, z, heading: headingTo(x, z, cx, cz), radius: r });
  const onArc = (ring: number, from: number, span: number, n: number, first: number): void => {
    for (let i = 0; i < n; i++) {
      const bearing = from + (span * (i + 0.5)) / n;
      slots.push(inward(cx + Math.sin(bearing) * ring, cz - Math.cos(bearing) * ring, radii[first + i]));
    }
  };

  if (layout.kind === 'ring') {
    const ring = Math.min(radius * (layout.at ?? 0.66), radius - widest - 0.3);
    const gap = (layout.open?.width ?? 0) * RAD;
    onArc(ring, (layout.open?.bearing ?? 0) * RAD + gap / 2, TAU - gap, count, 0);
  } else if (layout.kind === 'edge') {
    const span = (layout.arc ?? 150) * RAD;
    onArc(radius - widest - 0.4, layout.bearing * RAD - span / 2, span, count, 0);
  } else if (layout.kind === 'terraces') {
    // Arcs at the back of the yard, the far side from where they look: fewest in the nearest.
    const rows = Math.max(1, Math.min(layout.rows ?? 2, 3, count));
    const back = layout.bearing * RAD + Math.PI;
    const weights = rows === 1 ? [1] : rows === 2 ? [0.4, 0.6] : [0.22, 0.33, 0.45];
    let first = 0;
    for (let row = 0; row < rows; row++) {
      const n = row === rows - 1 ? count - first : Math.max(1, Math.round(count * weights[row]));
      const ring = Math.min(radius - widest - 0.3, radius * (0.4 + (0.55 * row) / Math.max(1, rows - 1)));
      const span = (110 + 40 * row) * RAD;
      onArc(rows === 1 ? radius * 0.62 : ring, back - span / 2, span, Math.min(n, count - first), first);
      first += n;
      if (first >= count) break;
    }
  } else if (layout.kind === 'row') {
    const along = layout.bearing * RAD;
    const facing = (layout.facing ?? layout.bearing + 90) * RAD;
    const ax = Math.sin(along);
    const az = -Math.cos(along);
    const fx = Math.sin(facing);
    const fz = -Math.cos(facing);
    // Set back from the middle, so the street runs through the centre. When one side cannot
    // hold them all, the rest stand across the street and look back.
    const back = widest + 2.2;
    const pitch = 2 * widest + 0.7;
    const half = Math.sqrt(Math.max(0, (radius - widest) * (radius - widest) - back * back));
    const fit = Math.max(1, Math.floor((2 * half) / pitch) + 1);
    const sides = count > fit ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const side = sides === 2 ? i % 2 : 0;
      const place = sides === 2 ? Math.floor(i / 2) : i;
      const inRow = sides === 2 ? Math.ceil((count - side) / 2) : count;
      const s = (place - (inRow - 1) / 2) * pitch;
      const away = side === 0 ? -back : back;
      slots.push({
        x: cx + ax * s + fx * away,
        z: cz + az * s + fz * away,
        heading: side === 0 ? Math.atan2(-fx, -fz) : Math.atan2(fx, fz),
        radius: radii[i],
      });
    }
  } else {
    // cluster: darts, keeping a walkway between footprints and a yard in the middle.
    for (let i = 0; i < count; i++) {
      const r = radii[i];
      for (let tries = 0; tries < 60; tries++) {
        const a = random() * TAU;
        const d = r + 2 + Math.sqrt(random()) * Math.max(0.5, radius - 2 * r - 2.3);
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        if (slots.every((other) => Math.hypot(other.x - x, other.z - z) > other.radius + r + WALKWAY)) {
          const placed = inward(x, z, r);
          placed.heading += (random() - 0.5) * 0.5;
          slots.push(placed);
          break;
        }
      }
    }
  }
  return slots;
}

/**
 * The fence as a settlement on ground of its own choosing sees it. The disc it was given by
 * hand is fenced for everyone (plants, roamers), and the world's fence has no way to let its
 * owner through; so on that disc the place asks a second fence, of the world's data alone,
 * which does not hold the disc. Everywhere else it asks the world's.
 */
function ownGround(shared: Fence, bare: Fence, cx: number, cz: number, radius: number): Fence {
  return {
    world: shared.world,
    clear(x, z, margin = 0, settlement = false) {
      if (settlement && Math.hypot(x - cx, z - cz) - margin < radius) return bare.clear(x, z, margin, true);
      return shared.clear(x, z, margin, settlement);
    },
    gap: (x, z) => shared.gap(x, z),
    roadGap: (x, z) => shared.roadGap(x, z),
    wetGap: (x, z) => shared.wetGap(x, z),
    slope: (x, z) => shared.slope(x, z),
    settlementGap: (x, z) => Math.hypot(x - cx, z - cz) - radius,
    nearest: (x, z, margin, search, settlement) => shared.nearest(x, z, margin, search, settlement),
    add(extra) {
      shared.add(extra);
      bare.add(extra);
    },
    refresh() {
      shared.refresh();
      bare.refresh();
    },
    get stats() {
      return shared.stats;
    },
  };
}

/**
 * Declare a world's settlement as a site. Call it from `WorldPack.build`, before the plant
 * layers are registered. Never throws: a dwelling that cannot be built is logged and left out,
 * and one that finds no free ground is left out with a warning (`built.counts.skipped`).
 */
export function declareSettlement(host: WorldHost, spec: SettlementSpec): Settlement {
  const world = host.world;
  const data = WORLDS[world.id].life.settlement;
  // A world whose data names no ground, and a spec that gives none: nothing is built (and it says so).
  const grounded = spec.center !== undefined || data !== undefined;
  if (!grounded) console.error(`[zemanister] ${world.id} has no life.settlement and the spec gives no centre: its settlement is left out`);
  const center = spec.center ?? data?.center ?? world.center;
  const radius = spec.radius ?? data?.radius ?? 14;
  const [cx, cz] = center;
  const id = spec.id ?? `${world.id}:settlement`;
  const label = spec.label ?? `Waking the ${world.life.people.name}`;
  const seed = spec.seed ?? (world.seed ^ 0x51ed270b) >>> 0;
  const beings = spec.beings ?? null;
  const fence: Fence = spec.fence ?? beings?.fence ?? makeFence(host.ctx, world.id);
  const wake = spec.wake ?? SETTLEMENT_WAKE;

  // The ground: a disc of our own is fenced by hand, and so is skyline that stands outside it.
  const ownDisc = !data || data.center[0] !== cx || data.center[1] !== cz || data.radius !== radius;
  const skylineAt = (spec.skyline ?? []).map((item) => ({ item, x: cx + (item.offset?.[0] ?? 0), z: cz + (item.offset?.[1] ?? 0) }));
  /** What the place's own things ask: on a disc given by hand, a fence that lets its owner onto it. */
  let ground = fence;
  if (grounded) {
    const outside: { center: readonly [number, number]; radius: number }[] = [];
    for (const { item, x, z } of skylineAt) {
      if (Math.hypot(x - cx, z - cz) + item.radius > radius) outside.push({ center: [x, z] as const, radius: item.radius + 1 });
    }
    if (ownDisc) {
      const bare = makeFence(host.ctx, world.id, outside.length > 0 ? { discs: outside } : {});
      fence.add({ discs: [{ center, radius }, ...outside] });
      ground = ownGround(fence, bare, cx, cz, radius);
    } else if (outside.length > 0) {
      fence.add({ discs: outside });
    }
  }

  // The roaming few are dressing: their layer is registered with the world.
  if (grounded && beings && spec.roam && spec.people && spec.people.length > 0) {
    const roam: RoamOptions = spec.roam === true ? { species: spec.people[0].species } : spec.roam;
    try {
      beings.roam({ around: center, inner: radius + 16, ...roam });
    } catch (err) {
      console.error(`[zemanister] "${id}": the roamers could not be registered`, err);
    }
  }

  let built: SettlementSystem | null = null;

  async function construct(ctx: GameContext, siteHost: WorldHost): Promise<SettlementSystem> {
    const random = mulberry(seed);
    const detail = ctx.quality.settings.detail;
    const keepOff: KeepOff = createKeepOff(ground);
    const set: PropSet = createPropSet(ctx, id);
    const batch = new StaticBatch(set.group, id);
    const extra: { dispose(): void }[] = [];
    /** Colliders made here, not by a prop: the lamps, and the drum of a dwelling that brought none. */
    const ownColliders: ReturnType<GameContext['physics']['addStatic']>[] = [];
    const counts = { dwellings: 0, furniture: 0, lamps: 0, skipped: 0, beings: 0 };
    const spots: SpotDef[] = [];
    /** The lamps, as the breakables service knows them. */
    const lampBreaks: Furniture[] = [];
    let band: Band | null = null;
    let disposed = false;
    /** Dwellings and furniture that found no free ground. */
    let crowded = 0;

    const dispose = (): void => {
      if (disposed) return;
      disposed = true;
      band?.dispose();
      band = null;
      // A fallen lamp is put back first, while the merged meshes it returns to still exist.
      for (const lamp of lampBreaks) lamp.handle.remove();
      lampBreaks.length = 0;
      for (const collider of ownColliders) ctx.physics.removeStatic(collider);
      ownColliders.length = 0;
      batch.dispose();
      for (const item of extra) item.dispose();
      set.dispose();
    };

    try {
      const standable = (x: number, z: number, r: number): boolean =>
        Math.hypot(x - cx, z - cz) + r <= radius + 0.01 && keepOff.open(x, z, r * 0.8) && keepOff.fence.slope(x, z) <= MAX_SLOPE;

      /** Stand one prop, solid, and fold what is plain of it into the batch. */
      const stand = (prop: PropLike, at: Placed, solid = true): void => {
        set.place(prop, { x: at.x, z: at.z, heading: at.heading }, { breakable: false, collide: solid });
        const object = prop instanceof THREE.Object3D ? prop : prop.object;
        let collides = !solid;
        object.traverse((node) => {
          const meta = propMeta(node);
          if (meta && (meta.fixed ?? meta.colliders).length > 0) collides = true;
        });
        if (!collides) {
          // Something with no colliders of its own still stops the rover: a drum the size of its footprint.
          const box = new THREE.Box3().setFromObject(object);
          const half = Math.max(0.2, (box.max.y - box.min.y) / 2);
          ownColliders.push(
            ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(half, at.radius * 0.85), { position: { x: at.x, y: box.min.y + half, z: at.z } }),
          );
        }
        batch.bake(prop);
        keepOff.claim(at.x, at.z, at.radius);
      };

      // What shows from afar already stands (the pack installed it): walk round it.
      for (const { item, x, z } of skylineAt) keepOff.claim(x, z, item.radius);

      /* -------------------------------------------------------- dwellings */
      const order: { spec: DwellingSpec; index: number }[] = [];
      for (const dwelling of spec.dwellings) for (let i = 0; i < dwelling.count; i++) order.push({ spec: dwelling, index: i });
      order.sort((a, b) => b.spec.radius - a.spec.radius);
      const slots = layoutSlots(
        spec.layout,
        order.map((item) => item.spec.radius),
        cx,
        cz,
        radius,
        random,
      );
      const homes: { at: Placed; spec: DwellingSpec }[] = [];
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const item = order[i];
        // A slot on fenced or steep ground moves in towards the yard; failing that the dwelling is left out.
        let at: Placed | null = null;
        for (let pull = 0; pull <= 4 && !at; pull++) {
          const k = 1 - pull * 0.12;
          const x = cx + (slot.x - cx) * k;
          const z = cz + (slot.z - cz) * k;
          if (standable(x, z, slot.radius) && keepOff.claimGap(x, z) > slot.radius + WALKWAY * 0.5) at = { ...slot, x, z };
        }
        if (!at) {
          counts.skipped++;
          crowded++;
          continue;
        }
        try {
          stand(item.spec.make(item.index), at);
          homes.push({ at, spec: item.spec });
          counts.dwellings++;
        } catch (err) {
          console.error(`[zemanister] "${id}": a dwelling failed to build`, err);
          counts.skipped++;
        }
        await siteHost.breath();
        if (disposed) throw new Error('disposed while building');
      }

      /* --------------------------------------------------------- doorsteps */
      for (const home of homes) {
        const kind = home.spec.spot === undefined ? 'idle' : home.spec.spot;
        if (kind === null) continue;
        // Never nearer than clear of its own wall, or the doorstep would be no spot at all.
        const reach = Math.max(home.spec.door ?? home.at.radius + 0.9, home.at.radius + 0.35);
        const x = home.at.x - Math.sin(home.at.heading) * reach;
        const z = home.at.z - Math.cos(home.at.heading) * reach;
        if (keepOff.open(x, z, 0.3)) spots.push({ x, z, kind, faceAt: [x - Math.sin(home.at.heading) * 4, z - Math.cos(home.at.heading) * 4] });
      }

      /* --------------------------------------------------------- furniture */
      let turn = random() * TAU;
      for (const furniture of spec.furniture ?? []) {
        const where = furniture.where ?? 'yard';
        for (let i = 0; i < furniture.count; i++) {
          let at: Placed | null = null;
          for (let tries = 0; tries < 28 && !at; tries++) {
            turn += GOLDEN;
            let x: number;
            let z: number;
            if (where === 'doors' && homes.length > 0) {
              // Each dwelling in turn, one side of its door, then round again on the other side.
              const k = i + tries;
              const home = homes[k % homes.length].at;
              const side = (k + Math.floor(k / homes.length)) % 2 === 0 ? 1 : -1;
              const reach = home.radius + furniture.radius + 0.35;
              x = home.x + Math.cos(home.heading) * side * reach - Math.sin(home.heading) * home.radius * 0.5;
              z = home.z - Math.sin(home.heading) * side * reach - Math.cos(home.heading) * home.radius * 0.5;
            } else {
              const ring = where === 'rim' ? radius - furniture.radius - 0.5 - random() * 1.5 : radius * (0.14 + 0.3 * random());
              x = cx + Math.cos(turn) * ring;
              z = cz + Math.sin(turn) * ring;
            }
            // In the yard a walkway is kept all round; what stands by a door stands close to its wall.
            if (standable(x, z, furniture.radius) && keepOff.claimGap(x, z) > furniture.radius + (where === 'doors' ? 0.2 : WALKWAY)) {
              at = { x, z, heading: headingTo(x, z, cx, cz) + (random() - 0.5) * 0.8, radius: furniture.radius };
            }
          }
          if (!at) {
            counts.skipped++;
            crowded++;
            continue;
          }
          try {
            stand(furniture.make(i), at, furniture.solid !== false);
            counts.furniture++;
            const kind = furniture.spot === undefined ? 'tend' : furniture.spot;
            if (kind === 'burrow') {
              spots.push({ x: at.x, z: at.z, kind, faceAt: [cx, cz] });
            } else if (kind !== null) {
              // Beside it, on whichever side has room, facing it.
              for (let side = 0; side < 6; side++) {
                const a = headingTo(at.x, at.z, cx, cz) + (side * TAU) / 6;
                const x = at.x - Math.sin(a) * (at.radius + 0.75);
                const z = at.z - Math.cos(a) * (at.radius + 0.75);
                if (!keepOff.open(x, z, 0.35)) continue;
                spots.push({ x, z, kind, faceAt: [at.x, at.z] });
                break;
              }
            }
          } catch (err) {
            console.error(`[zemanister] "${id}": a piece of furniture failed to build`, err);
            counts.skipped++;
          }
          await siteHost.breath();
          if (disposed) throw new Error('disposed while building');
        }
      }

      /* ------------------------------------------------------------ lamps */
      const lampHeight = spec.lights?.height ?? 1.5;
      const lampPaint = paintMaterial();
      let lampGlow: THREE.Material | null = null;
      const lampsAt: { x: number; y: number; z: number; collider: RAPIER.Collider }[] = [];
      if (spec.lights) {
        const wanted = spec.lights.count ?? 4;
        const lamps = detail >= 0.9 ? wanted : detail >= 0.6 ? Math.ceil(wanted * 0.75) : Math.ceil(wanted * 0.5);
        const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
        extra.push(material);
        lampGlow = material;
        const posts = batch.sculpt(lampPaint);
        const heads = batch.sculpt(material, false);
        for (let i = 0, tries = 0; i < lamps && tries < lamps * 12; tries++) {
          turn += GOLDEN;
          const ring = radius * (0.34 + 0.5 * random());
          const x = cx + Math.cos(turn) * ring;
          const z = cz + Math.sin(turn) * ring;
          if (!standable(x, z, 0.3) || keepOff.claimGap(x, z) < 0.3 + WALKWAY * 0.6) continue;
          const y = ctx.terrain.heightAt(x, z);
          posts.box(0.24, LAMP_FOOT, 0.24, '#2a2742', { p: [x, y + LAMP_FOOT / 2, z] });
          posts.box(0.08, lampHeight, 0.08, '#4a4670', { p: [x, y + lampHeight / 2, z] });
          posts.cyl(0.26, 0.05, 0.1, 6, '#2a2742', { p: [x, y + lampHeight + 0.25, z] });
          heads.cyl(0.13, 0.1, 0.24, 6, spec.lights.color, { p: [x, y + lampHeight + 0.1, z] });
          const collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(lampHeight / 2, 0.09), { position: { x, y: y + lampHeight / 2, z } });
          ownColliders.push(collider);
          lampsAt.push({ x, y, z, collider });
          keepOff.claim(x, z, 0.3);
          counts.lamps++;
          i++;
        }
        // Brighter than white, so the heads take the bloom as the road's lamps do.
        heads.fade(() => 1.7);
      }

      /* ----------------------------------------------------------- spots */
      for (const custom of spec.spots ?? []) {
        const x = cx + custom.offset[0];
        const z = cz + custom.offset[1];
        if (keepOff.open(x, z, 0.3)) spots.push({ x, z, kind: custom.kind, faceAt: custom.faceAt });
      }
      // Two places in the yard to stand and look at the sky.
      for (let i = 0, tries = 0; i < 2 && tries < 24; tries++) {
        turn += GOLDEN;
        const ring = radius * (0.1 + 0.25 * random());
        const x = cx + Math.cos(turn) * ring;
        const z = cz + Math.sin(turn) * ring;
        if (!keepOff.open(x, z, 0.6) || spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 1.6)) continue;
        spots.push({ x, z, kind: 'gaze', faceAt: [x + Math.cos(turn) * 6, z + Math.sin(turn) * 6] });
        i++;
      }

      // Said out loud: a place that comes out emptier than it was asked for is easy to miss.
      if (crowded > 0) {
        console.warn(`[zemanister] "${id}": ${crowded} of its dwellings and furniture found no free ground and were left out (fewer, smaller, or more room)`);
      }

      batch.build();

      // Rammed, a lamp gives way as the road's lamps do. It is no object of its own: it is a
      // column of the two merged meshes it was sculpted into, lifted out of them the first
      // time it is struck (same materials, so nothing new is drawn or compiled) and written
      // back when the service returns it. While it stands it costs nothing.
      if (lampsAt.length > 0 && lampGlow) {
        const glowing = lampGlow;
        const merged = set.group.children.filter((node): node is THREE.Mesh => node instanceof THREE.Mesh && node.name === id);
        const meshes = merged.filter((mesh) => (mesh.material === lampPaint && mesh.castShadow) || mesh.material === glowing);
        // The dark twin of the lamps' own self-lit material is made by the first break: let go with the place.
        const dark = new Set<THREE.Material>();
        extra.push({
          dispose() {
            for (const material of dark) material.dispose();
            dark.clear();
          },
        });
        // The hood ends 0.3 m above the post. Heights from here on are above the lamp's foot on the ground.
        const top = lampHeight + 0.35;
        // The middle of what falls: the falling body's origin.
        const middle = (LAMP_FOOT + top) / 2;
        for (const lamp of lampsAt) {
          const handle = carveBreakable(ctx, {
            kind: 'post',
            lit: true,
            meshes,
            region: { x: lamp.x, z: lamp.z, halfX: LAMP_REACH, halfZ: LAMP_REACH, y0: lamp.y - 0.05, y1: lamp.y + top },
            stumpTop: lamp.y + LAMP_FOOT,
            colliders: [lamp.collider],
            radius: 0.14,
            height: top,
            mass: LAMP_MASS,
            // The post, and the head and hood it comes to rest on at its far end.
            shapes: () => [
              ctx.rapier.ColliderDesc.cylinder((lampHeight - LAMP_FOOT) / 2, 0.05).setTranslation(0, (LAMP_FOOT + lampHeight) / 2 - middle, 0),
              ctx.rapier.ColliderDesc.cylinder(0.16, 0.2).setTranslation(0, lampHeight + 0.14 - middle, 0),
            ],
            onBreak(twin) {
              twin.traverse((node) => {
                const material = (node as THREE.Mesh).material;
                if (material instanceof THREE.Material && material !== lampPaint && material !== glowing) dark.add(material);
              });
            },
          });
          lampBreaks.push({ kind: 'post', x: lamp.x, y: lamp.y, z: lamp.z, handle });
        }
      }
      await siteHost.breath();
      if (disposed) throw new Error('disposed while building');

      /* ----------------------------------------------------------- beings */
      if (beings && spec.people && spec.people.length > 0) {
        const share = detail >= 0.9 ? 1 : detail >= 0.6 ? 0.75 : 0.5;
        const members = spec.people.map((group) => ({ species: group.species, count: Math.max(1, Math.round(group.count * share)) }));
        // Mixed up, so the first to muster are not all the same kind of spot.
        const shuffled = spots.slice();
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        try {
          band = beings.band({
            members,
            keepOff,
            center,
            radius,
            spots: shuffled,
            seed: seed ^ 0x2f6b,
            wake,
            rooted: spec.rooted,
            faceAt: spec.faceAt,
          });
          counts.beings = band.stats.members;
        } catch (err) {
          // A people the world's beings were not given: the place stands, with nobody home.
          console.error(`[zemanister] "${id}": its people could not be mustered`, err);
        }
      }
    } catch (err) {
      dispose();
      throw err;
    }

    let staticMeshes = 0;
    set.group.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) staticMeshes++;
    });

    return {
      get band() {
        return band;
      },
      keepOff,
      spots,
      counts,
      staticMeshes,
      breakables: lampBreaks,
      update(dt, elapsed) {
        set.update(dt, elapsed);
        band?.update(dt, elapsed);
      },
      dispose,
    };
  }

  async function build(siteHost: WorldHost): Promise<SettlementSystem | null> {
    if (built || !grounded) return built;
    const system = await siteHost.install(id, label, (ctx) => construct(ctx, siteHost));
    built = system;
    return system;
  }

  let site: SiteHandle | null = null;
  if (grounded && typeof (host as Partial<WorldHost>).site === 'function') {
    site = host.site({ id, center, radius, label, wake }, async (siteHost) => {
      await build(siteHost);
    });
  }

  return {
    id,
    world: world.id,
    center,
    radius,
    site,
    get built() {
      return built;
    },
    build,
    skyline(ctx) {
      const set = createPropSet(ctx, `${id}:skyline`);
      for (const { item, x, z } of grounded ? skylineAt : []) {
        try {
          set.place(item.make(), { x, z, heading: item.heading ?? 0 }, { breakable: false });
        } catch (err) {
          console.error(`[zemanister] "${id}": its skyline failed to build`, err);
        }
      }
      return {
        update: (dt, elapsed) => set.update(dt, elapsed),
        dispose: () => set.dispose(),
      };
    },
  };
}

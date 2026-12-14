/**
 * Where the ten bugs hide, the line the bug board gives for each, and where the board stands.
 *
 * Seven sit still at the moon's portfolio places, each beside a landmark that place's own
 * layout code locates, so a bug moves with its landmark when the content changes the layout:
 *
 *   typo         on the landing pad, in plain sight beside the main lane (the one that teaches the hunt)
 *   float        on the roof edge of the last dock of Hangar Row: out of reach, filed from below
 *   cache        behind the monolith of the Crystal Field, under the back scanner's beam
 *   timezone     behind the mast of the Comms Array
 *   off-by-one   behind the scoreboard of Crater Park
 *   my-machine   under the lip of Crater Park's long ramp
 *   null         in a crater a road passes by (found among the terrain's craters)
 *
 * and three run:
 *
 *   loop         round and round the Observatory, on the orbit line the timeline rides
 *   race, await  each in a field of open ground beside a road (found, like the crater)
 *
 * WHAT IS GUARANTEED. The discs of the places are level, and every spot on one was checked
 * against that place's colliders by hand (the measures are with each spot below). The spots
 * on open ground are found against what the scatter has already put down (its claims, its
 * boulders), which is why the hunt is planned after the scatter is built; where no crater or
 * field passes the tests, that bug sits by a road instead, which always works.
 */
import { WORLDS, zoneById, type ZoneDef } from '../../../config';
import type { GameContext, ZoneId } from '../../../types';
import { headingTo } from '../../props';
import { distanceToRoad, roadPaths, type RoadPath } from '../../roads';
import { scatterClaims, settlementGap } from '../../scatter/shared';
import { DEG, HILL, ORBIT, polar } from '../about/layout';
import { PLINTH_HALF, planLayout } from '../contact/layout';
import { SPOTS } from '../landing/layout';
import { SPAWN_F, SPAWN_R, headingOf as parkHeading, makeLane, worldX, worldZ } from '../playground/frame';
import { DOCK } from '../projects/dock';
import { layoutRow } from '../projects/layout';
import { SLIPWAY } from '../projects/slipway';
import { createFieldFrame } from '../skills/layout';
import { bugById, type BugDef } from './bugs';

/** How a bug behaves while it is at large. */
export type Manner =
  | { readonly kind: 'still' }
  /** Round a circle, always the same way (angles as the Observatory counts them: radians clockwise from east). */
  | { readonly kind: 'loop'; readonly cx: number; readonly cz: number; readonly radius: number; readonly start: number }
  /** Away from the rover, inside a disc of open ground it never leaves. */
  | { readonly kind: 'field'; readonly cx: number; readonly cz: number; readonly radius: number };

export interface Placed {
  readonly def: BugDef;
  /** Its place in the board's list. */
  readonly index: number;
  /** Where it stands. A runner rests here once it is filed (and a field runner starts here). */
  readonly x: number;
  readonly z: number;
  /** Metres above the ground at (x, z) of what it stands on: a roof. 0 on the ground. */
  readonly lift: number;
  readonly heading: number;
  readonly manner: Manner;
  /** Driving into it files it. False for one the wheels cannot reach. */
  readonly touch: boolean;
  /** How near the rover has to be to file it with the interact key, metres. */
  readonly reach: number;
  /** What the board says of it while it is at large. */
  readonly hint: string;
  /** A spot within reach where a rover can be stood: for tests. */
  readonly park: { readonly x: number; readonly z: number };
}

export interface BoardSpot {
  readonly x: number;
  readonly z: number;
  /** It faces its pad. */
  readonly heading: number;
  readonly pad: { readonly x: number; readonly z: number };
}

/** The bugs of one place: built together, when the rover comes near, and asleep together. */
export interface SitePlan {
  /** Unique across worlds. */
  readonly id: string;
  /** For the debug overlay. */
  readonly label: string;
  readonly center: readonly [number, number];
  readonly radius: number;
  readonly bugs: readonly Placed[];
  readonly board?: BoardSpot;
}

export interface HuntPlan {
  readonly sites: readonly SitePlan[];
  /** Open ground the hunt keeps to itself: nothing is planted there. */
  readonly keep: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
}

const STILL: Manner = { kind: 'still' };
/** Reach of the interact key round a bug on the ground: about a rover's length. */
const REACH = 3.4;

/* What the places keep to themselves: their private constants, repeated here. Keep them in step. */
/** projects.ts: at most this many bays. */
const MAX_BAYS = 12;
/** projects/dock.ts: the canopy reaches 0.7 m in front of the middle of the dock and is 0.3 m thick. */
const CANOPY_FRONT = -0.7;
const CANOPY_THICK = 0.3;
/** contact.ts: at most this many stations (the mast stands where it stands whatever their number). */
const MAX_STATIONS = 8;
/** playground.ts: the stunt lanes fan out 18 degrees either side of straight on; the long ramp's lip is 26 m down the left one. */
const LANE_BEARING = (18 * Math.PI) / 180;
const LEAP_LIP = 26;
/** playground.ts: the scoreboard stands this far into the park (ARENA.to + 0.35 + 4.6); its back braces reach 1.75 m behind it. */
const SCOREBOARD_F = 34.95;

/** The bug board, in the park's own frame (metres into the park from its centre, metres to the right): left of the gate. */
const BOARD = { f: -29, r: -15.5, padF: -26.27, padR: -12.58 } as const;

/** Where the loop runner starts, and where it rests once filed: on the north-east of the orbit, between the deck and the bio pad. */
const LOOP_START_DEG = 300;

/** A field runner's ground: radius of the disc, metres. */
const FIELD = 11;
/** Roads to look beside for a field, best first, with the place each leads to (for the hint). */
const RACE_ROADS: readonly (readonly [string, ZoneId])[] = [
  ['landing-circuit', 'circuit'],
  ['landing-playground', 'playground'],
  ['ring-south-east', 'circuit'],
];
const AWAIT_ROADS: readonly (readonly [string, ZoneId])[] = [
  ['link-gym', 'gym'],
  ['link-garden', 'garden'],
  ['ring-west', 'gym'],
];
/** Where along a road a field is looked for (share of its length), best first. */
const ALONG = [0.6, 0.45, 0.75, 0.3] as const;

/** Point (lx, lz) of something standing at `frame` and facing its heading (front is -Z), in the world. */
function local(frame: { x: number; z: number; heading: number }, lx: number, lz: number): { x: number; z: number } {
  const cos = Math.cos(frame.heading);
  const sin = Math.sin(frame.heading);
  return { x: frame.x + lx * cos + lz * sin, z: frame.z - lx * sin + lz * cos };
}

/** Offsets on a grid of `step` metres within `reach`, nearest first. */
function spiral(reach: number, step: number): readonly (readonly [number, number])[] {
  const out: [number, number][] = [];
  for (let dz = -reach; dz <= reach; dz += step) {
    for (let dx = -reach; dx <= reach; dx += step) if (Math.hypot(dx, dz) <= reach) out.push([dx, dz]);
  }
  return out.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
}

export function planHunt(ctx: GameContext): HuntPlan {
  const terrain = ctx.terrain;
  const world = WORLDS.moon;
  const [wx, wz] = world.center;
  /** Metres to the nearest ground the scatter has claimed, or to its nearest boulder (capped at 16). */
  const claimed = scatterClaims('moon');
  const paths = roadPaths('moon');
  // Bounding boxes let most road tests end after four comparisons.
  const boxes = paths.map((path) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const [x, z] of path.points) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    return { path, x0, x1, z0, z1 };
  });

  /** Metres to the edge of the nearest zone disc; negative on one. */
  const zoneGap = (x: number, z: number): number => {
    let nearest = Infinity;
    for (const zone of world.zones) nearest = Math.min(nearest, Math.hypot(x - zone.center[0], z - zone.center[1]) - zone.radius);
    return nearest;
  };
  const nearestZone = (x: number, z: number): ZoneDef => {
    let best = world.zones[0];
    let bestGap = Infinity;
    for (const zone of world.zones) {
      const gap = Math.hypot(x - zone.center[0], z - zone.center[1]) - zone.radius;
      if (gap < bestGap) {
        bestGap = gap;
        best = zone;
      }
    }
    return best;
  };
  /** A road as a hint names it, after the place it leads to: "Dust Circuit road", "Gym road" (after "the"). */
  const roadName = (zone: ZoneDef): string => `${zone.name.replace(/^The /, '')} road`;
  /**
   * The place the road nearest (x, z) is the road TO: not the landing pad the spokes start
   * from; the place to play at the end of a link that forks off a spoke; between two of a
   * kind, the nearer end.
   */
  const roadToward = (x: number, z: number): ZoneDef => {
    let path: RoadPath | undefined;
    let nearest = Infinity;
    for (const candidate of paths) {
      const gap = distanceToRoad(candidate, x, z);
      if (gap < nearest) {
        nearest = gap;
        path = candidate;
      }
    }
    if (!path || path.points.length < 2) return nearestZone(x, z);
    const [ax, az] = path.points[0];
    const [bx, bz] = path.points[path.points.length - 1];
    const a = nearestZone(ax, az);
    const b = nearestZone(bx, bz);
    if (a.id === world.home) return b;
    if (b.id === world.home) return a;
    if ((a.kind === 'portfolio') !== (b.kind === 'portfolio')) return a.kind === 'portfolio' ? b : a;
    return Math.hypot(x - ax, z - az) <= Math.hypot(x - bx, z - bz) ? a : b;
  };
  /** Metres beyond the painted edge of the nearest road (negative on one), capped at `limit`. */
  const roadGap = (x: number, z: number, limit: number): number => {
    let nearest = limit;
    for (const box of boxes) {
      const reach = nearest + box.path.width / 2;
      if (x < box.x0 - reach || x > box.x1 + reach || z < box.z0 - reach || z > box.z1 + reach) continue;
      const gap = distanceToRoad(box.path, x, z) - box.path.width / 2;
      if (gap < nearest) nearest = gap;
    }
    return nearest;
  };
  /** A point `t` of the way along a road, with the unit vector to its right-hand side. */
  const onRoad = (id: string, t: number): { x: number; z: number; nx: number; nz: number; path: RoadPath } | null => {
    const index = world.roads.findIndex((road) => road.id === id);
    const path = index < 0 ? undefined : paths[index];
    if (!path || path.points.length < 2) return null;
    const points = path.points;
    const i = Math.min(points.length - 2, Math.max(0, Math.round(t * (points.length - 1))));
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const length = Math.hypot(bx - ax, bz - az) || 1;
    return { x: ax, z: az, nx: -(bz - az) / length, nz: (bx - ax) / length, path };
  };

  const sites: SitePlan[] = [];
  const keep: { x: number; z: number; radius: number }[] = [];
  /** Open ground already given to a bug: the next one stands clear of it. */
  const taken: { x: number; z: number; radius: number }[] = [];

  /** A bug that sits where it is put, on the ground, until it is filed. */
  const still = (id: string, x: number, z: number, heading: number, hint: string): Placed => {
    const { def, index } = bugById(id);
    return { def, index, x, z, lift: 0, heading, manner: STILL, touch: true, reach: REACH, hint, park: { x, z } };
  };
  const site = (key: string, label: string, center: readonly [number, number], radius: number, bugs: readonly Placed[], board?: BoardSpot): void => {
    sites.push({ id: `moon:bugs:${key}`, label, center, radius, bugs, board });
  };

  /* ------------------------------------------------------------ landing pad */
  {
    // In plain sight from the spawn, 17 degrees left of the way north: a rover's length west
    // of the main lane's studs, between the welcome pad and the tank farm. 4.7 m from the
    // nearer tank, 2.7 m from the fuel hose (which lies flat) and well off both lanes.
    const pad = zoneById('landing');
    const x = SPOTS.welcomePad.x - 1;
    const z = SPOTS.tankB.z + 2;
    site('landing', 'A bug on the pad', [x, z], 10, [
      still('typo', x, z, headingTo(x, z, pad.spawn.x, pad.spawn.z), `One never left the ${pad.name}. It is in plain sight.`),
    ]);
  }

  /* ------------------------------------------------------------- Hangar Row */
  {
    const zone = zoneById('projects');
    // The row as projects.ts lays it out (the `?bays=` preview included).
    const source = Math.min(MAX_BAYS, ctx.content.projects.length);
    const asked = Number.parseInt(ctx.params.get('bays') ?? '', 10);
    const count = source === 0 ? 0 : Number.isFinite(asked) ? Math.min(MAX_BAYS, Math.max(1, asked)) : source;
    const row = layoutRow(count);
    const slot = count > 0 ? row.slots[row.slots.length - 1] : undefined;
    if (slot) {
      // On the canopy of the last dock, its nose over the front edge, three quarters of the
      // way out to one side: clear of the struts that carry the screen. Nothing drives up
      // there, so it is filed from the threshold below, clear of the dock's own pad.
      const { def, index } = bugById('float');
      const across = (row.dockWidth / 2) * 0.74;
      const at = local(slot, across, CANOPY_FRONT + 0.6);
      const park = local(slot, across, DOCK.front - 2.2);
      site('hangar', 'A bug on a roof', [at.x, at.z], 10, [
        {
          def,
          index,
          x: at.x,
          z: at.z,
          lift: DOCK.wall + CANOPY_THICK,
          heading: slot.heading,
          manner: STILL,
          touch: false,
          // From the roof edge out to a rover standing clear of the dock's bumpers.
          reach: 5,
          hint: `One has floated up onto a roof at ${zone.name}. Stop under it.`,
          park,
        },
      ]);
    } else {
      // No docks without projects: behind the service tower of the slipway instead, 1.5 m
      // clear of its foot.
      const at = local(row.slipway, 0, SLIPWAY.tower + 2.85);
      site('hangar', 'A bug behind the ship', [at.x, at.z], 10, [
        still('float', at.x, at.z, row.slipway.heading + Math.PI, `One hides behind the half-built ship at ${zone.name}.`),
      ]);
    }
  }

  /* ---------------------------------------------------------- Crystal Field */
  {
    // Straight behind the monolith as the avenue runs: 4.5 m from its axis (its crown reaches
    // 2.5 m) and 3 m short of the back scanner, on the ring round it that the place keeps open.
    const zone = zoneById('skills');
    const frame = createFieldFrame(zone);
    const at = frame.at(6.5, 0);
    site('crystals', 'A bug among the crystals', [at.x, at.z], 10, [
      still('cache', at.x, at.z, headingTo(at.x, at.z, frame.monolith.x, frame.monolith.z) + Math.PI, `One hides behind the tallest crystal of the ${zone.name}.`),
    ]);
  }

  /* ------------------------------------------------------------ Observatory */
  {
    // On the orbit itself: a dashed line of light with flat pads on it and nothing to drive
    // into (the sign posts stand 2 m inside it, the lamps 0.8 m outside). Filed, it rests a
    // step inside the line, out of the way of whoever drives the timeline.
    const zone = zoneById('about');
    const { def, index } = bugById('loop');
    const [x, z] = polar(ORBIT - 1.3, LOOP_START_DEG);
    const [px, pz] = polar(ORBIT, LOOP_START_DEG);
    const start = LOOP_START_DEG * DEG;
    site('observatory', 'A bug in a loop', [HILL.x, HILL.z], ORBIT + 3, [
      {
        def,
        index,
        x,
        z,
        lift: 0,
        // Along the orbit, the way it runs.
        heading: Math.atan2(Math.sin(start), -Math.cos(start)),
        manner: { kind: 'loop', cx: HILL.x, cz: HILL.z, radius: ORBIT, start },
        touch: true,
        reach: 3.2,
        hint: `One is stuck in a loop round the ${zone.name}. Do not chase it: head it off.`,
        park: { x: px, z: pz },
      },
    ]);
  }

  /* ------------------------------------------------------------ Comms Array */
  {
    // Behind the mast as the visitor arrives: 2.5 m beyond its plinth, between the hut and the
    // solar array (9 m either way), 6 m inside the rim.
    const zone = zoneById('contact');
    const layout = planLayout(zone, Math.min(MAX_STATIONS, ctx.content.contact.length));
    const at = local({ x: zone.center[0], z: zone.center[1], heading: layout.heading }, layout.mast.x, layout.mast.z - PLINTH_HALF - 2.5);
    site('comms', 'A bug behind the mast', [at.x, at.z], 10, [
      still('timezone', at.x, at.z, layout.heading, `One listens in from behind the mast of the ${zone.name}.`),
    ]);
  }

  /* ------------------------------------------------------------ Crater Park */
  {
    const zone = zoneById('playground');
    // Behind the scoreboard, 1.6 m clear of its back braces and 1.7 m inside the rim.
    const scoreX = worldX(SCOREBOARD_F + 3.35, 0);
    const scoreZ = worldZ(SCOREBOARD_F + 3.35, 0);
    // Under the lip of the long ramp: 1.3 m behind its back wall, 2.3 m short of the first
    // canister. A rover that takes the leap flies over it; it is caught from the side.
    const leap = makeLane(SPAWN_F, SPAWN_R, -LANE_BEARING);
    const lipX = leap.x(LEAP_LIP + 1.3);
    const lipZ = leap.z(LEAP_LIP + 1.3);
    // The board: left of the gate as the visitor arrives, 9 m from the arch's pillar, 9.6 m
    // off the run-up of the leap, its pad 7 m from the reset pad (their rings do not meet).
    const boardX = worldX(BOARD.f, BOARD.r);
    const boardZ = worldZ(BOARD.f, BOARD.r);
    const padX = worldX(BOARD.padF, BOARD.padR);
    const padZ = worldZ(BOARD.padF, BOARD.padR);
    site(
      'park',
      'Bugs in the park',
      zone.center,
      zone.radius,
      [
        still('off-by-one', scoreX, scoreZ, parkHeading(Math.PI), `One keeps score from behind the scoreboard at ${zone.name}.`),
        still('my-machine', lipX, lipZ, leap.heading, `One sits under the lip of the long ramp at ${zone.name}, where every leap begins.`),
      ],
      { x: boardX, z: boardZ, heading: headingTo(boardX, boardZ, padX, padZ), pad: { x: padX, z: padZ } },
    );
  }

  /* ---------------------------------------------------------- by the roads */

  /** A spot on the verge of one of `roads`, clear of lamps and signs: the fall-back that always works. */
  const verge = (roads: readonly (readonly [string, ZoneId])[]): { x: number; z: number; to: ZoneId } => {
    for (const [id, to] of roads) {
      for (const t of ALONG) {
        for (const side of [1, -1]) {
          const p = onRoad(id, t);
          if (!p) continue;
          const out = p.path.width / 2 + 2.4;
          const x = p.x + p.nx * side * out;
          const z = p.z + p.nz * side * out;
          if (claimed(x, z) >= 2.2 && zoneGap(x, z) >= 4 && taken.every((spot) => Math.hypot(x - spot.x, z - spot.z) > spot.radius + 4)) return { x, z, to };
        }
      }
    }
    // The middle of the first road that exists: nothing ever stands there.
    for (const [id, to] of roads) {
      const p = onRoad(id, 0.5);
      if (p) return { x: p.x, z: p.z, to };
    }
    const home = zoneById(world.home);
    return { x: home.spawn.x, z: home.spawn.z - 6, to: home.id };
  };

  /* A crater a road passes by. */
  {
    let found: { x: number; z: number; radius: number } | null = null;
    let nearest = Infinity;
    for (const crater of terrain.craters) {
      if (crater.radius < 5 || crater.radius > 11) continue;
      if (Math.hypot(crater.x - wx, crater.z - wz) + crater.radius > world.radius - 10) continue;
      if (zoneGap(crater.x, crater.z) < crater.radius + 8 || settlementGap('moon', crater.x, crater.z) < crater.radius + 6) continue;
      // Its floor is nobody's: a find in it, a trail across it or a boulder on it rules it out.
      // (Rocks on its lip do not: the scatter leaves the side that faces the outpost open.)
      if (claimed(crater.x, crater.z) < 2.2) continue;
      // Within sight of a road, and not under one.
      const gap = roadGap(crater.x, crater.z, 60) - crater.radius;
      if (gap < 2 || gap > 30) continue;
      if (gap < nearest) {
        nearest = gap;
        found = crater;
      }
    }
    if (found) {
      taken.push({ x: found.x, z: found.z, radius: found.radius });
      keep.push({ x: found.x, z: found.z, radius: 2.5 });
      site('crater', 'A bug in a crater', [found.x, found.z], found.radius + 2, [
        still('null', found.x, found.z, headingTo(found.x, found.z, wx, wz), `One fell into a crater beside the ${roadName(roadToward(found.x, found.z))}.`),
      ]);
    } else {
      // Not on this map as it stands; a change to the roads or the craters could bring it about.
      if (ctx.debug) console.warn('[zemanister] bug hunt: no free crater by a road, so that bug sits on a verge');
      const spot = verge([['landing-skills', 'skills'], ['landing-about', 'about']]);
      taken.push({ x: spot.x, z: spot.z, radius: 3 });
      keep.push({ x: spot.x, z: spot.z, radius: 2.5 });
      site('crater', 'A bug by the road', [spot.x, spot.z], 10, [
        still('null', spot.x, spot.z, headingTo(spot.x, spot.z, wx, wz), `One sits on the verge of the ${roadName(zoneById(spot.to))}.`),
      ]);
    }
  }

  /* Two fields of open ground, each beside a road. */
  const offsets = spiral(20, 4);
  /** A disc of `FIELD` metres at (x, z) is ground a bug can run on: open, level, and mostly bare. */
  const fits = (x: number, z: number): boolean => {
    if (Math.hypot(x - wx, z - wz) + FIELD > world.radius - 8) return false;
    if (zoneGap(x, z) < FIELD + 4 || settlementGap('moon', x, z) < FIELD + 4) return false;
    // Wholly off every road, and in sight of one.
    const road = roadGap(x, z, FIELD + 26);
    if (road < FIELD + 2 || road > FIELD + 24) return false;
    if (taken.some((spot) => Math.hypot(x - spot.x, z - spot.z) < FIELD + spot.radius + 4)) return false;
    // Where it rests is bare ground.
    if (claimed(x, z) < 2.5) return false;
    let low = Infinity;
    let high = -Infinity;
    let inside = 0;
    let bare = 0;
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        const px = x + (i / 4) * FIELD;
        const pz = z + (j / 4) * FIELD;
        if (Math.hypot(px - x, pz - z) > FIELD) continue;
        const h = terrain.heightAt(px, pz);
        low = Math.min(low, h);
        high = Math.max(high, h);
        inside++;
        if (claimed(px, pz) >= 0.8) bare++;
      }
    }
    // Level enough to run on, and no rock garden: it steers round the odd boulder, not round a wall of them.
    return high - low <= 1.8 && bare >= inside * 0.75;
  };
  const field = (roads: readonly (readonly [string, ZoneId])[]): { x: number; z: number; to: ZoneId } | null => {
    for (const [id, to] of roads) {
      for (const t of ALONG) {
        for (const side of [1, -1]) {
          const p = onRoad(id, t);
          if (!p) continue;
          const out = p.path.width / 2 + FIELD + 6;
          for (const [dx, dz] of offsets) {
            const x = p.x + p.nx * side * out + dx;
            const z = p.z + p.nz * side * out + dz;
            if (fits(x, z)) return { x, z, to };
          }
        }
      }
    }
    return null;
  };
  const runner = (id: string, key: string, roads: readonly (readonly [string, ZoneId])[], hint: (road: string) => string, waiting: (road: string) => string): void => {
    const { def, index } = bugById(id);
    const found = field(roads);
    if (found) {
      taken.push({ x: found.x, z: found.z, radius: FIELD });
      // The whole field, and a little more: no trunk for it to run through.
      keep.push({ x: found.x, z: found.z, radius: FIELD + 1 });
      site(key, 'A bug on the run', [found.x, found.z], FIELD + 2, [
        {
          def,
          index,
          x: found.x,
          z: found.z,
          lift: 0,
          heading: headingTo(found.x, found.z, wx, wz),
          manner: { kind: 'field', cx: found.x, cz: found.z, radius: FIELD },
          touch: true,
          reach: 3.2,
          hint: hint(roadName(zoneById(found.to))),
          park: { x: found.x, z: found.z },
        },
      ]);
      return;
    }
    if (ctx.debug) console.warn(`[zemanister] bug hunt: no open field for "${id}", so it sits on a verge and does not run`);
    const spot = verge(roads);
    taken.push({ x: spot.x, z: spot.z, radius: 3 });
    keep.push({ x: spot.x, z: spot.z, radius: 2.5 });
    site(key, 'A bug by the road', [spot.x, spot.z], 10, [still(id, spot.x, spot.z, headingTo(spot.x, spot.z, wx, wz), waiting(roadName(zoneById(spot.to))))]);
  };
  runner(
    'race',
    'race',
    RACE_ROADS,
    (road) => `One paces the open ground beside the ${road}. It bolts when it hears wheels, then freezes.`,
    (road) => `One waits on the verge of the ${road}.`,
  );
  runner(
    'await',
    'await',
    AWAIT_ROADS,
    (road) => `One runs about beside the ${road}, and never waits for anyone. Cut it off.`,
    (road) => `One stands on the verge of the ${road}.`,
  );

  return { sites, keep };
}

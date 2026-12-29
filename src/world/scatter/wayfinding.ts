/**
 * Wayfinding: what lets a visitor follow the roads without opening the map.
 *
 *  - Every road wears the colour of the place it leads to: lamp posts on alternating sides,
 *    light studs along both edges. On a road between two outer places the lamps on your right
 *    are the colour of where you are going; a branch wears the colour of the place it serves.
 *  - Where a road leaves a place, a sign names the place at the other end, with the distance.
 *  - Where a road forks off another, three signs hang over the road, one for each way a driver
 *    can arrive, naming what lies each way with an arrow in its colour.
 *
 * Nothing stands in the mouth of a fork, where a turn through it runs wide, on the straight
 * line between the two ends of a short road, or closer to a fast road than a wide line goes.
 * Posts, frames and lights are merged into the sector batches; all the sign faces share one
 * mesh and one text atlas.
 *
 * Lamp posts and roadside signs break when the rover rams them (see BreakablesApi): each is a
 * piece of its sector batch that can be taken out and put back, and hands the service the part
 * that falls. The signs that hang over the road stay solid.
 *
 * The layout follows `site.ground`, whichever world that is; the colours of lamps and studs
 * and the spacing of the lamps are the caller's to choose (WayfindingStyle).
 */
import { retainMap } from '../../render/residency';
import * as THREE from 'three';
import { InkTexture } from '../../render/lettering';
import type RAPIER from '@dimforge/rapier3d-compat';
import { FONTS, PALETTE, ZONES, type ZoneDef } from '../../config';
import { holo } from '../materials';
import { headingTo, makeLampPost } from '../props';
import { ROAD_PATHS, type RoadPath } from '../roads';
import { makeTextMaterial } from '../text';
import type { GameContext } from '../../types';
import { DEAD_LAMP, snapPost, standDebris, type Furniture } from './furniture';
import type { Glints } from './glints';
import type { NearKind, Sectors } from './sectors';
import { Bin, IndexRun, Mold, ZONE_MARGIN, groundQuaternion, hdrGain, meshesOf, type Site } from './shared';

/** Lamp posts stand this far apart along a road, alternating sides. */
const LAMP_SPACING = 10.5;
const LAMP_HEIGHT = 4.6;
/** Kilograms: a rover six times as heavy goes through one without losing much. */
const LAMP_MASS = 22;
/** A sign's posts, and its plate by the square metre. */
const SIGN_MASS = 16;
const SIGN_MASS_PER_M2 = 3.5;
/** Radius of the pool of light under a lamp; it has to stay off the zone discs too. */
const LAMP_POOL = 2.8;
/** Metres from the painted edge to a lamp post: [inner roads, fast roads], and the extra on the outside of a bend. */
const LAMP_SETBACK = [2.2, 2.8] as const;
const LAMP_BEND_EXTRA = 1.3;
/** The first lamp stands this far out from a disc: clear of the gate and the name board the place has at its entrance. */
const LAMP_LEAD = 9;
const STUD_SPACING = 3.4;
const STUD_SETBACK = 0.4;
/** A sign for drivers setting out stands this far past the disc: beyond whatever gate and name board the place has there. */
const EXIT_LEAD = 20;
/**
 * Fork signs stand this far before the junction where the road is long enough. No lamp or rock
 * stands closer to a junction than FORK_CLEAR; a sign may come as close as SIGN_CLEAR where a
 * place is so near the junction that there is no other room for it.
 */
const FORK_LEAD = 24;
const FORK_CLEAR = 16;
const SIGN_CLEAR = 11;
/**
 * A turn taken flat out runs wide for about this far past a junction: onto the far side of
 * the road joined, or onto either side of the branch. No lamp stands there, and the sign for
 * drivers coming down a branch hangs beyond it.
 */
const RUN_WIDE = 34;
/** A road end this close to a disc arrives at that place; any other end forks off another road. */
const END_REACH = 4;
/** A branch longer than this gets a sign at both of its ends; a shorter one shares a single sign. */
const LONG_BRANCH = 80;
/** A rover's width and a bit, either side of the straight line between the ends of a short road. */
const CHORD_BERTH = 2.4;
/** Trail studs are a single file, further apart than the road's: a hint, not a second road. */
const TRAIL_SPACING = 3.6;

/** Sign plates in metres with the atlas cell drawn for each: one destination, or two. */
const PLATES = [
  { width: 3.9, height: 1.95, foot: 1.5, cell: [512, 256] as const },
  { width: 5.0, height: 3.2, foot: 1.2, cell: [512, 328] as const },
] as const;
/**
 * A fork sign hangs over the road from a single mast. Every bit of roadside near a junction is
 * somebody's line: the inside corners are cut, the far side is where a turn at full speed runs
 * wide. One slim mast is all that stands there.
 *
 * The plate hangs above the chase camera, which follows the rover down the middle of the road
 * at 5 to 7 m: any lower and the camera flies through the plate, which then fills the screen
 * and hides the rover. From 23 m back the whole plate is in view; nearer, it leaves by the top.
 */
const OVERHEAD = { width: 4.4, height: 2.816, clearance: 7.5, setback: 2.5 } as const;
/**
 * No plate hangs this close to the spot where a place sets its visitors down. The chase camera
 * sits 13 m behind a rover that has just arrived, and on a phone held upright its view reaches
 * high enough to take in a plate just ahead of it: the arrival would open on the back of a sign.
 */
const SPAWN_BERTH = 20;
/**
 * No lamp stands on a sign's own side of the road for this far before it: from the middle of
 * the road, the line of sight to a roadside plate runs along that verge.
 */
const SIGN_SIGHT = 18;

export interface Track {
  path: RoadPath;
  /** Arc length at each centre-line sample. */
  cum: Float32Array;
  length: number;
  /** The places at the first and at the last point; null where that end forks off another road. */
  ends: readonly [ZoneDef | null, ZoneDef | null];
  /** One colour, or two to alternate on a road between two outer places. */
  colors: readonly string[];
  /** A road driven flat out (a branch or a ring road): its furniture stands further back. */
  fast: boolean;
}

export interface Fork {
  x: number;
  z: number;
  /** The road forked from, and the arc length along it where the branch leaves. */
  host: Track;
  s: number;
  /** The branch, and whether it is its first point that sits on the host. */
  stem: Track;
  atStart: boolean;
}

interface Sample {
  x: number;
  z: number;
  /** Unit tangent, pointing from the first point towards the last. */
  tx: number;
  tz: number;
}

/** Roads with their end places and colours, and where they fork. The hub is the place most roads start from. */
export function buildTracks(zones: readonly ZoneDef[] = ZONES, paths: readonly RoadPath[] = ROAD_PATHS): { tracks: Track[]; hub: ZoneDef; forks: Fork[] } {
  const endZone = (point: readonly [number, number]): ZoneDef | null => {
    for (const zone of zones) {
      if (Math.hypot(point[0] - zone.center[0], point[1] - zone.center[1]) - zone.radius <= END_REACH) return zone;
    }
    return null;
  };
  const ends = paths.map((path) => [endZone(path.points[0]), endZone(path.points[path.points.length - 1])] as const);
  const degree = new Map<string, number>();
  for (const pair of ends) for (const zone of pair) if (zone) degree.set(zone.id, (degree.get(zone.id) ?? 0) + 1);
  let hub = zones[0];
  for (const zone of zones) if ((degree.get(zone.id) ?? 0) > (degree.get(hub.id) ?? 0)) hub = zone;

  const tracks = paths.map((path, i): Track => {
    const cum = new Float32Array(path.points.length);
    for (let p = 1; p < path.points.length; p++) {
      cum[p] = cum[p - 1] + Math.hypot(path.points[p][0] - path.points[p - 1][0], path.points[p][1] - path.points[p - 1][1]);
    }
    const [a, b] = ends[i];
    const length = cum[cum.length - 1];
    let colors: string[];
    if (a && b) colors = a === hub ? [b.color] : b === hub ? [a.color] : [a.color, b.color];
    else colors = [(a ?? b ?? hub).color];
    return { path, cum, length, ends: ends[i], colors, fast: !a || !b || (a !== hub && b !== hub && length > 100) };
  });

  const forks: Fork[] = [];
  tracks.forEach((stem) => {
    stem.ends.forEach((zone, k) => {
      if (zone) return;
      const point = stem.path.points[k === 0 ? 0 : stem.path.points.length - 1];
      let best: { host: Track; s: number; distance: number } | null = null;
      for (const host of tracks) {
        if (host === stem) continue;
        const near = nearestOn(host, point[0], point[1]);
        if (!best || near.distance < best.distance) best = { host, ...near };
      }
      if (best && best.distance < best.host.path.width) forks.push({ x: point[0], z: point[1], host: best.host, s: best.s, stem, atStart: k === 0 });
    });
  });
  return { tracks, hub, forks };
}

function nearestOn(track: Track, x: number, z: number): { s: number; distance: number } {
  const pts = track.path.points;
  let distance = Infinity;
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - x, pts[i][1] - z);
    if (d < distance) {
      distance = d;
      s = track.cum[i];
    }
  }
  return { s, distance };
}

export function sampleTrack(track: Track, s: number): Sample {
  const { cum, path } = track;
  const pts = path.points;
  const clamped = Math.min(track.length, Math.max(0, s));
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] < clamped) i++;
  const span = cum[i + 1] - cum[i];
  const t = span > 0 ? (clamped - cum[i]) / span : 0;
  // Tangent across the neighbouring samples, so it turns smoothly through the bends.
  const before = pts[Math.max(0, i - 1)];
  const after = pts[Math.min(pts.length - 1, i + 2)];
  const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
  return {
    x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
    z: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
    tx: (after[0] - before[0]) / length,
    tz: (after[1] - before[1]) / length,
  };
}

/** A point `side` metres to the right (negative: left) of the centre-line at `s`. */
function beside(track: Track, s: number, side: number): Sample {
  const at = sampleTrack(track, s);
  return { ...at, x: at.x - at.tz * side, z: at.z + at.tx * side };
}

/** One line of a sign: a place, how far it is by road, and which way to turn for it. */
interface Row {
  zone: ZoneDef;
  metres: number;
  /** Radians clockwise from straight ahead, as the reader sees it. */
  turn: number;
}

interface SignSpec {
  x: number;
  z: number;
  heading: number;
  rows: Row[];
  /** Set for a sign that hangs over the road: where its mast stands. */
  mast?: { x: number; z: number };
}

/** What a caller may choose about a world's road furniture. Everything defaults to the moon's. */
export interface WayfindingStyle {
  /** Colour of a lamp. `zoneColor` is the default: the colour of the place its side of the road leads to. */
  lampColor?(zoneColor: string, track: Track): string;
  /** Colour of an edge stud; same arguments. */
  studColor?(zoneColor: string, track: Track): string;
  /** Lamp posts stand this far apart along a road. Default 10.5 m. */
  lampSpacing?: number;
  /** Roads that get no lamp posts; their studs and signs stay. */
  unlit?(track: Track): boolean;
  /** Metres added to the distance on every exit sign: how far past the end of the open road the place itself begins. Default 0. */
  signReach?: number;
}

export interface Wayfinding {
  readonly tracks: readonly Track[];
  /** The zone most roads leave from (the landing pad). */
  readonly hub: ZoneDef;
  readonly forks: readonly Fork[];
  /**
   * A single file of ground studs leading to (x, z) from the nearest road or zone disc: a
   * breadcrumb trail to something off the roads. The ground under it is claimed, so it stays
   * drivable. Call before `seal`.
   */
  addTrail(x: number, z: number, color: string): void;
  /** Hand the studs (roads and trails) to the sector batches. Call once, after the last trail. */
  seal(): void;
  /** Every lamp post and roadside sign: they break when rammed. */
  readonly furniture: readonly Furniture[];
  /** Where the masts of the signs that hang over the road stand. Those stay solid. */
  readonly hanging: readonly { x: number; z: number }[];
  dispose(): void;
}

/**
 * Lays out and builds the furniture of every road of `site.ground`: its zones and road paths
 * decide what is a place, a fork and the hub, so the same code dresses any world.
 */
export function createWayfinding(
  ctx: GameContext,
  site: Site,
  sectors: Sectors,
  glints: Glints,
  parent: THREE.Object3D,
  style: WayfindingStyle = {},
): Wayfinding {
  const bin = new Bin();
  const colliders: RAPIER.Collider[] = [];
  const terrain = ctx.terrain;
  const { zones } = site.ground;
  const { tracks, hub, forks } = buildTracks(zones, site.ground.paths);

  const nearFork = (x: number, z: number, radius: number): boolean => forks.some((fork) => Math.hypot(x - fork.x, z - fork.z) < radius);

  /** Arc length from an end of the road to where its centre-line is `gap` metres outside the disc there. */
  const leave = (track: Track, fromStart: boolean, gap: number): number => {
    for (let d = 0; d < track.length * 0.5; d += 0.5) {
      const p = sampleTrack(track, fromStart ? d : track.length - d);
      if (site.zoneGap(p.x, p.z) >= gap) return d;
    }
    return track.length * 0.5;
  };
  /** Where each road is in the open: from the edge of the disc (or the fork) at its start to the one at its end. */
  const open = new Map(tracks.map((track) => [track, [leave(track, true, 0), track.length - leave(track, false, 0)] as const]));
  const openOf = (track: Track): readonly [number, number] => open.get(track) ?? [0, track.length];

  // Straight lines people drive instead of a short, gently curved road: from one end to the other.
  const chords = tracks
    .filter((track) => track.length < 130)
    .map((track) => ({ a: track.path.points[0], b: track.path.points[track.path.points.length - 1] }));
  const chordGap = (x: number, z: number): number => {
    let nearest = Infinity;
    for (const { a, b } of chords) {
      const abx = b[0] - a[0];
      const abz = b[1] - a[1];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * abx + (z - a[1]) * abz) / (abx * abx + abz * abz || 1)));
      nearest = Math.min(nearest, Math.hypot(x - a[0] - abx * t, z - a[1] - abz * t));
    }
    return nearest;
  };

  const lamps: { x: number; z: number; heading: number; color: string }[] = [];
  const studs: { x: number; z: number; heading: number; color: string; optional: boolean }[] = [];
  const signs: SignSpec[] = [];
  const furniture: Furniture[] = [];
  const hanging: { x: number; z: number }[] = [];

  /* ---------------------------------------------------------------- signs */

  /**
   * Stand a sign beside `track` as near to arc length `prefer` as there is free ground for its
   * whole plate between `lo` and `hi`, on `side` (1 right, -1 left of first-to-last travel),
   * turned to a reader travelling in direction `reader`.
   */
  const stand = (track: Track, prefer: number, lo: number, hi: number, reader: number, side: number, rows: Row[]): void => {
    if (rows.length === 0) return;
    const plate = PLATES[Math.min(rows.length, PLATES.length) - 1];
    const base = track.path.width / 2 + (track.fast ? 2.1 : 1.5) + plate.width / 2;
    const start = Math.min(hi, Math.max(lo, prefer));
    // Nearest to the preferred spot first; at each spot, as near the road as the ground allows.
    for (let n = 0; n < 240; n++) {
      const s = start + (n % 2 === 0 ? 1 : -1) * Math.ceil(n / 2) * 0.5;
      if (s < lo || s > hi) continue;
      for (const extra of [0, 2, 4]) {
        const at = beside(track, s, side * (base + extra));
        const eye = sampleTrack(track, s - reader * 16);
        const heading = headingTo(at.x, at.z, eye.x, eye.z);
        // The plate as it will really stand, turned to its reader: both ends and the middle.
        let clear = true;
        for (const reach of [-plate.width / 2 - 0.4, 0, plate.width / 2 + 0.4]) {
          const px = at.x + reach * Math.cos(heading);
          const pz = at.z - reach * Math.sin(heading);
          if (site.zoneGap(px, pz) < ZONE_MARGIN + 0.6 || site.roadGap(px, pz) < 1 || site.claimGap(px, pz, 0.6) < 0) clear = false;
          if (nearFork(px, pz, SIGN_CLEAR) || chordGap(px, pz) < CHORD_BERTH || site.clearGap(px, pz) < 0.6 || !site.firm(px, pz, 0.6)) clear = false;
        }
        if (!clear) continue;
        // The way straight on goes on top, then the turns from left to right.
        const order = (row: Row): number => (Math.abs(row.turn) < 0.3 ? row.turn - 10 : row.turn);
        rows.sort((p, q) => order(p) - order(q));
        signs.push({ x: at.x, z: at.z, heading, rows: rows.slice(0, PLATES.length) });
        site.claim(at.x, at.z, plate.width / 2 + 1);
        // Nothing may stand between the plate and the people it is turned to.
        const reach = Math.hypot(eye.x - at.x, eye.z - at.z) || 1;
        for (let d = 3; d <= 12; d += 3) site.claim(at.x + ((eye.x - at.x) / reach) * d, at.z + ((eye.z - at.z) / reach) * d, 1.6);
        // From further back the line of sight runs along the verge the lamps would stand on.
        const verge = track.path.width / 2 + LAMP_SETBACK[track.fast ? 1 : 0] + LAMP_BEND_EXTRA / 2;
        for (let d = 2; d <= SIGN_SIGHT; d += 2.5) {
          const post = beside(track, s - reader * d, side * verge);
          site.claim(post.x, post.z, 1.2);
        }
        return;
      }
    }
  };
  /**
   * Hang a two-way sign over `track` as near to arc length `prefer` as its mast finds free ground
   * between `lo` and `hi`. The mast stands on `side`; the plate faces a reader travelling in direction `reader`.
   */
  const hang = (track: Track, prefer: number, lo: number, hi: number, reader: number, side: number, rows: Row[]): void => {
    if (rows.length === 0) return;
    const start = Math.min(hi, Math.max(lo, prefer));
    for (let n = 0; n < 240; n++) {
      const s = start + (n % 2 === 0 ? 1 : -1) * Math.ceil(n / 2) * 0.5;
      if (s < lo || s > hi) continue;
      const mast = beside(track, s, side * (track.path.width / 2 + OVERHEAD.setback));
      if (site.zoneGap(mast.x, mast.z) < ZONE_MARGIN + 0.8 || site.roadGap(mast.x, mast.z) < 1.5 || site.claimGap(mast.x, mast.z, 0.8) < 0) continue;
      if (nearFork(mast.x, mast.z, SIGN_CLEAR) || chordGap(mast.x, mast.z) < CHORD_BERTH || site.clearGap(mast.x, mast.z) < 0.8 || !site.firm(mast.x, mast.z, 0.8)) continue;
      // The plate is in the air, but the air above a disc belongs to its place as well, and
      // so does the air over ground that is kept bare for rovers coming down.
      if ([-1, 1].some((end) => {
        const p = beside(track, s, end * (OVERHEAD.width / 2 + 0.4));
        return site.zoneGap(p.x, p.z) < ZONE_MARGIN + 0.4 || site.clearGap(p.x, p.z) < 0.4;
      })) continue;
      const at = sampleTrack(track, s);
      if (zones.some((zone) => Math.hypot(zone.spawn.x - at.x, zone.spawn.z - at.z) < SPAWN_BERTH)) continue;
      const order = (row: Row): number => (Math.abs(row.turn) < 0.3 ? row.turn - 10 : row.turn);
      rows.sort((p, q) => order(p) - order(q));
      signs.push({ x: at.x, z: at.z, heading: Math.atan2(reader * at.tx, reader * at.tz), rows: rows.slice(0, 2), mast: { x: mast.x, z: mast.z } });
      site.claim(mast.x, mast.z, 1.8);
      return;
    }
  };
  const round = (metres: number): number => Math.max(5, Math.round(metres / 5) * 5);
  /** How far round to the right (negative: left) the direction (dx, dz) lies for someone travelling along (tx, tz). */
  const turnTo = (tx: number, tz: number, dx: number, dz: number): number => Math.atan2(dx * -tz + dz * tx, dx * tx + dz * tz);

  for (const fork of forks) {
    const { host, stem, s: at } = fork;
    const hostOpen = openOf(host);
    const stemOpen = openOf(stem);
    const branch = fork.atStart ? stemOpen[1] : stem.length - stemOpen[0];
    const stemZone = stem.ends[fork.atStart ? 1 : 0];
    const along = sampleTrack(host, at);
    const leaving = sampleTrack(stem, fork.atStart ? 4 : stem.length - 4);
    const away = fork.atStart ? 1 : -1;
    const bx = leaving.tx * away;
    const bz = leaving.tz * away;
    const branchSide = Math.sign(turnTo(along.tx, along.tz, bx, bz)) || 1;

    // On the road forked from, for each direction of travel: straight on, or the turn. The mast
    // stands on the branch side, where a turn out of the branch at speed does not run wide.
    for (const dir of [1, -1]) {
      const s = at - dir * FORK_LEAD;
      const rows: Row[] = [];
      const ahead = host.ends[dir > 0 ? 1 : 0];
      const lo = dir > 0 ? hostOpen[0] + 2 : at + SIGN_CLEAR;
      const hi = dir > 0 ? at - SIGN_CLEAR : hostOpen[1] - 2;
      const near = Math.min(hi, Math.max(lo, s));
      if (ahead) rows.push({ zone: ahead, metres: round(dir > 0 ? hostOpen[1] - near : near - hostOpen[0]), turn: 0 });
      if (stemZone) rows.push({ zone: stemZone, metres: round(Math.abs(at - near) + branch), turn: turnTo(along.tx * dir, along.tz * dir, bx, bz) });
      hang(host, s, lo, hi, dir, branchSide, rows);
    }

    // On the branch, for drivers coming down it to the junction: what lies left and right.
    const lead = Math.min(RUN_WIDE + 2, branch - 9);
    const down = -away;
    {
      const s = fork.atStart ? lead : stem.length - lead;
      const here = sampleTrack(stem, s);
      const rows: Row[] = [];
      host.ends.forEach((zone, k) => {
        if (!zone) return;
        const toward = k === 0 ? -1 : 1;
        rows.push({
          zone,
          metres: round(lead + (k === 0 ? at - hostOpen[0] : hostOpen[1] - at)),
          turn: turnTo(here.tx * down, here.tz * down, along.tx * toward, along.tz * toward),
        });
      });
      // The mast stands on the side of the way back towards the hub: most drivers turn into the
      // branch from there, and the other side is where their turn runs wide.
      const homeward = rows.reduce((best, row) => (Math.hypot(row.zone.center[0] - hub.center[0], row.zone.center[1] - hub.center[1]) < Math.hypot(best.zone.center[0] - hub.center[0], best.zone.center[1] - hub.center[1]) ? row : best), rows[0]);
      const side = homeward && homeward.turn < 0 ? -down : down;
      if (fork.atStart) hang(stem, s, SIGN_CLEAR, stemOpen[1] - 8, down, side, rows);
      else hang(stem, s, stemOpen[0] + 8, stem.length - SIGN_CLEAR, down, side, rows);
    }
    // A long branch also says where it goes once you have turned into it.
    if (branch >= LONG_BRANCH && stemZone) {
      const s = fork.atStart ? FORK_LEAD + 22 : stem.length - FORK_LEAD - 22;
      stand(stem, s, s - 12, s + 12, away, away, [{ zone: stemZone, metres: round(branch - FORK_LEAD - 22), turn: 0 }]);
    }
  }

  const reach = style.signReach ?? 0;
  for (const track of tracks) {
    const [from, to] = openOf(track);
    // A road with a fork on it is signed by the fork: those name the way straight on as well.
    if (forks.some((fork) => fork.host === track)) continue;
    // For drivers setting out from each place, on their right.
    for (const fromStart of [true, false]) {
      if (!track.ends[fromStart ? 0 : 1]) continue;
      const dir = fromStart ? 1 : -1;
      const lead = Math.min(EXIT_LEAD, (to - from) * 0.36);
      const s = fromStart ? from + lead : to - lead;
      const lo = fromStart ? from + 8 : (from + to) / 2;
      const hi = fromStart ? (from + to) / 2 : to - 8;
      const other = track.ends[fromStart ? 1 : 0];
      if (other) {
        stand(track, s, lo, hi, dir, dir, [{ zone: other, metres: round(to - from - lead + reach), turn: 0 }]);
        continue;
      }
      // This road runs down to a fork: name both ways on from there. On a short branch the
      // sign at the junction already does that.
      const fork = forks.find((candidate) => candidate.stem === track);
      if (!fork || to - from < LONG_BRANCH) continue;
      const hostOpen = openOf(fork.host);
      const rows: Row[] = [];
      fork.host.ends.forEach((zone, k) => {
        if (zone) rows.push({ zone, metres: round(to - from - lead + reach + (k === 0 ? fork.s - hostOpen[0] : hostOpen[1] - fork.s)), turn: 0 });
      });
      // Nearest first: both lie straight on from here.
      rows.sort((a, b) => a.metres - b.metres);
      rows.forEach((row, k) => (row.turn = k * 1e-3));
      stand(track, s, lo, hi, dir, dir, rows);
    }
  }

  /* ------------------------------------------------------ lamps and studs */

  // For each fork, the unit normal of the road forked from that points to the side the branch leaves on.
  const mouths = forks.map((fork) => {
    const along = sampleTrack(fork.host, fork.s);
    const out = sampleTrack(fork.stem, fork.atStart ? 4 : fork.stem.length - 4);
    const side = Math.sign(turnTo(along.tx, along.tz, out.tx * (fork.atStart ? 1 : -1), out.tz * (fork.atStart ? 1 : -1))) || 1;
    return { fork, nx: -along.tz * side, nz: along.tx * side };
  });
  /** Where a turn through a fork at full speed runs wide: the far side of the road joined, and both sides of the branch. */
  const runsWide = (x: number, z: number): boolean =>
    mouths.some(({ fork, nx, nz }) => {
      if (Math.hypot(x - fork.x, z - fork.z) > RUN_WIDE) return false;
      return (x - fork.x) * nx + (z - fork.z) * nz < 0 || nearestOn(fork.stem, x, z).distance < 12;
    });
  const lampClear = (x: number, z: number): boolean =>
    site.zoneGap(x, z) >= ZONE_MARGIN + LAMP_POOL + 0.2 &&
    site.roadGap(x, z) >= 1.4 &&
    !nearFork(x, z, FORK_CLEAR) &&
    !runsWide(x, z) &&
    chordGap(x, z) >= CHORD_BERTH &&
    site.claimGap(x, z, 0.6) >= 0.3 &&
    site.clearGap(x, z) >= 0.6 &&
    site.firm(x, z, 0.5);

  for (const track of tracks) {
    const hw = track.path.width / 2;
    // Left of the direction of travel shows the first end's colour, right the last end's: on a
    // road between two outer places the lamps on your right are the colour of where you are going.
    const sideColor = (side: number): string => (side < 0 ? track.colors[0] : track.colors[track.colors.length - 1]);
    const lampColor = (side: number): string => style.lampColor?.(sideColor(side), track) ?? sideColor(side);
    const studColor = (side: number): string => style.studColor?.(sideColor(side), track) ?? sideColor(side);
    const setback = (s: number, side: number): number => {
      const a = sampleTrack(track, s - 8);
      const b = sampleTrack(track, s + 8);
      // Positive when the road bends right: its left side is then the outside, where a wide line runs.
      const bend = a.tx * b.tz - a.tz * b.tx;
      return LAMP_SETBACK[track.fast ? 1 : 0] + (side * bend < -0.12 ? LAMP_BEND_EXTRA : 0);
    };

    // Lamps from disc to disc, alternating sides. One that would stand in a driving line or on
    // claimed ground crosses the road instead, or is left out.
    const from = leave(track, true, LAMP_LEAD);
    const to = track.length - leave(track, false, LAMP_LEAD);
    if (to > from && !style.unlit?.(track)) {
      const count = Math.max(2, Math.round((to - from) / (style.lampSpacing ?? LAMP_SPACING)) + 1);
      for (let n = 0; n < count; n++) {
        const s = from + ((to - from) * n) / (count - 1);
        for (const side of n % 2 === 0 ? [-1, 1] : [1, -1]) {
          const at = beside(track, s, side * (hw + setback(s, side)));
          if (!lampClear(at.x, at.z)) continue;
          lamps.push({ x: at.x, z: at.z, heading: Math.atan2(-at.tx, -at.tz), color: lampColor(side) });
          site.claim(at.x, at.z, 1);
          break;
        }
      }
    }

    // Studs along both edges, in pairs across the road; every other pair is optional detail.
    const pairs = Math.max(2, Math.round(track.length / STUD_SPACING));
    // A loop's last pair would stand on its first.
    const last = track.path.closed ? pairs - 1 : pairs;
    for (let n = 0; n <= last; n++) {
      const s = (track.length * n) / pairs;
      for (const side of [-1, 1]) {
        const at = beside(track, s, side * (hw + STUD_SETBACK));
        // Not on a disc, not across the mouth of a road that joins this one, not off a deck.
        if (site.zoneGap(at.x, at.z) < ZONE_MARGIN + 0.6 || site.roadGap(at.x, at.z) < 0.2 || !site.firm(at.x, at.z, 0.3)) continue;
        studs.push({ x: at.x, z: at.z, heading: Math.atan2(-at.tx, -at.tz), color: studColor(side), optional: n % 2 === 1 });
      }
    }
  }

  // The mouth of every fork stays open for whatever is placed after the roads' own furniture.
  for (const fork of forks) site.claim(fork.x, fork.z, FORK_CLEAR);

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();

  /* ---------------------------------------------------------------- lamps */
  const template = makeLampPost({ height: LAMP_HEIGHT, pool: false });
  const [bodyPart, lanternPart] = meshesOf(template);
  // The pool of light under a lamp: a disc that fades to nothing at its rim, seen only from nearby.
  const poolGeometry = bin.own(new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2));
  {
    const at = poolGeometry.getAttribute('position');
    const fade = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) fade.fill((1 - Math.min(1, Math.hypot(at.getX(i), at.getZ(i)))) ** 1.4, i * 3, i * 3 + 3);
    poolGeometry.setAttribute('color', new THREE.BufferAttribute(fade, 3));
  }
  const poolMaterial = bin.own(holo('#ffffff', 0.3).clone());
  poolMaterial.vertexColors = true;
  // The pool lies on the ground: keep it from z-fighting with the terrain.
  poolMaterial.polygonOffset = true;
  poolMaterial.polygonOffsetFactor = -2;
  poolMaterial.polygonOffsetUnits = -2;
  const pools: NearKind = { name: 'scatter-lamp-pools', geometry: poolGeometry, material: poolMaterial, range: 150, share: (detail) => (detail >= 0.6 ? 1 : 0) };

  // Rammed, a post snaps above its foot: the stump stays, the rest falls with its lantern dark.
  const snapped = bin.own(snapPost(bodyPart.geometry, lanternPart.geometry));
  const poleTop = LAMP_HEIGHT - 0.5;
  const fallenShapes = (): RAPIER.ColliderDesc[] => [
    ctx.rapier.ColliderDesc.cylinder((poleTop - snapped.snap) / 2, 0.08).setTranslation(0, (poleTop + snapped.snap) / 2 - snapped.origin, 0),
    // The shade: what the fallen post comes to rest on at its far end.
    ctx.rapier.ColliderDesc.cylinder(0.13, 0.38).setTranslation(0, LAMP_HEIGHT - 0.1 - snapped.origin, 0),
  ];

  for (const lamp of lamps) {
    const ground = terrain.heightAt(lamp.x, lamp.z);
    const foot = ground - 0.03;
    const xf = { p: [lamp.x, foot, lamp.z] as const, r: [0, lamp.heading, 0] as const };
    sectors.solid(lamp.x, lamp.z).add(snapped.foot, null, xf, 1, true);
    const whole = sectors.piece(lamp.x, lamp.z, (solid, light) => {
      solid.add(snapped.upper, null, xf, 1, true);
      light.add(lanternPart.geometry, lamp.color, xf, hdrGain(lamp.color, 1.55), true);
    });
    // The torn end is in the batch from the start, without area until the post is broken.
    const stump = sectors.piece(lamp.x, lamp.z, (solid) => solid.add(snapped.stub, null, xf, 1, true));
    stump.setShown(false);
    groundQuaternion(terrain, lamp.x, lamp.z, 0, quaternion);
    matrix.compose(position.set(lamp.x, ground + 0.05, lamp.z), quaternion, scale.set(LAMP_POOL, 1, LAMP_POOL));
    const pool = sectors.near(pools, lamp.x, lamp.z, matrix, color.set(lamp.color));
    const glint = glints.add(lamp.x, ground + LAMP_HEIGHT - 0.29, lamp.z, 1.7, lamp.color, 0.42);
    const collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(LAMP_HEIGHT / 2, 0.2), { position: { x: lamp.x, y: ground + LAMP_HEIGHT / 2, z: lamp.z } });
    colliders.push(collider);
    let glow = 0;
    const handle = ctx.breakables.add({
      kind: 'post',
      position: { x: lamp.x, y: ground, z: lamp.z },
      radius: 0.2,
      height: LAMP_HEIGHT,
      colliders: [collider],
      lit: true,
      shatter: () => {
        whole.setShown(false);
        stump.setShown(true);
        pool.setShown(false);
        glow = glints.level(glint);
        glints.dim(glint, 0);
        return [{ object: standDebris(snapped.fallen, sectors.paint, lamp.x, foot + snapped.origin, lamp.z, lamp.heading), colliders: fallenShapes(), mass: LAMP_MASS }];
      },
      restore: () => {
        whole.setShown(true);
        stump.setShown(false);
        pool.setShown(true);
        glints.dim(glint, glow);
      },
    });
    furniture.push({ kind: 'post', x: lamp.x, y: ground, z: lamp.z, handle });
  }

  /* ---------------------------------------------------------------- studs */
  // Handed over in `seal`, once the trails are known.
  const trail: typeof studs = [];
  // Unlit, like its light: at this size nobody can tell, and the two then share one batch.
  const studCase = bin.own(
    new Mold()
      .box(0.26, 0.07, 0.9, PALETTE.trim, { p: [0, 0.035, 0] })
      .quad([-0.15, 0.092, -0.33], [-0.15, 0.092, -0.45], [0.15, 0.092, -0.45], [0.15, 0.092, -0.33], PALETTE.hullShade, 0.9)
      .quad([-0.15, 0.092, 0.45], [-0.15, 0.092, 0.33], [0.15, 0.092, 0.33], [0.15, 0.092, 0.45], PALETTE.hullShade, 0.9)
      .build(),
  );
  const studLight = bin.own(new Mold().quad([-0.06, 0.08, 0.3], [0.06, 0.08, 0.3], [0.06, 0.08, -0.3], [-0.06, 0.08, -0.3], '#ffffff').build());
  let sealed = false;

  const addTrail = (x: number, z: number, tint: string): void => {
    // Start from whatever is nearest: the shoulder of a road, or the edge of a zone disc.
    let sx = x;
    let sz = z;
    let nearest = Infinity;
    const offer = (px: number, pz: number): void => {
      const distance = Math.hypot(px - x, pz - z);
      if (distance < nearest && site.zoneGap(px, pz) >= ZONE_MARGIN + 0.8) {
        nearest = distance;
        sx = px;
        sz = pz;
      }
    };
    for (const track of tracks) {
      for (let d = 0; d <= track.length; d += 1) {
        const at = sampleTrack(track, d);
        offer(at.x, at.z);
      }
    }
    for (const zone of zones) {
      const distance = Math.hypot(x - zone.center[0], z - zone.center[1]) || 1;
      const reach = zone.radius + ZONE_MARGIN + 1;
      offer(zone.center[0] + ((x - zone.center[0]) / distance) * reach, zone.center[1] + ((z - zone.center[1]) / distance) * reach);
    }
    if (!Number.isFinite(nearest)) return;
    const ux = (x - sx) / (nearest || 1);
    const uz = (z - sz) / (nearest || 1);
    const heading = Math.atan2(-ux, -uz);
    // Stop short of the pad it leads to; skip anything that would land on a road or too near a disc.
    for (let d = 2.5; d < nearest - 4.5; d += TRAIL_SPACING) {
      const px = sx + ux * d;
      const pz = sz + uz * d;
      site.claim(px, pz, 2.2);
      if (site.zoneGap(px, pz) < ZONE_MARGIN + 0.6 || site.roadGap(px, pz) < 0.9 || !site.firm(px, pz, 0.3)) continue;
      trail.push({ x: px, z: pz, heading, color: tint, optional: false });
    }
  };

  const seal = (): void => {
    if (sealed) return;
    sealed = true;
    for (const stud of [...trail, ...studs]) {
      groundQuaternion(terrain, stud.x, stud.z, stud.heading, quaternion);
      const xf = { p: [stud.x, terrain.heightAt(stud.x, stud.z) - 0.005, stud.z] as const, q: quaternion };
      sectors
        .light(stud.x, stud.z, stud.optional)
        .add(studCase, null, xf, 1, true)
        .add(studLight, stud.color, xf, hdrGain(stud.color, 1.4), true);
    }
  };

  /* ---------------------------------------------------------------- signs */
  if (signs.length > 0) {
    // Three quarters size on the top tier and half below: still legible at driving distance,
    // and forty signs then fit a texture a phone can afford.
    const texel = ctx.quality.settings.detail >= 0.9 ? 0.75 : 0.5;
    const columnWidth = Math.floor(PLATES[0].cell[0] * texel);
    const limit = 2048;
    const slots: { u: number; v: number; w: number; h: number }[] = [];
    let column = 0;
    let cursor = 0;
    let tallest = 0;
    for (const sign of signs) {
      const h = Math.floor(PLATES[sign.rows.length - 1].cell[1] * texel);
      if (cursor + h > limit) {
        column++;
        cursor = 0;
      }
      slots.push({ u: column * columnWidth, v: cursor, w: columnWidth, h });
      cursor += h;
      tallest = Math.max(tallest, cursor);
    }
    // WebGL2 mipmaps support exact dimensions. Keep all the lettering and
    // drop empty power-of-two padding from both the canvas and its GPU copy.
    const canvas = document.createElement('canvas');
    canvas.width = (column + 1) * columnWidth;
    canvas.height = tallest;
    const g = canvas.getContext('2d');
    const texture = bin.own(new InkTexture(canvas));
    retainMap(ctx, site.ground.world, texture);
    const faceMaterial = bin.own(makeTextMaterial(texture, { transparent: false, decal: true }));

    const faces = new Mold();
    // Sign i is the triangles 2i and 2i + 1 of the face mesh; filled in once that is built.
    const faceRuns: IndexRun[] = [];
    signs.forEach((sign, i) => {
      const plate = PLATES[sign.rows.length - 1];
      const slot = slots[i];
      if (g) {
        g.save();
        g.translate(slot.u, slot.v);
        g.scale(slot.w / plate.cell[0], slot.h / plate.cell[1]);
        if (sign.rows.length === 1) drawSingle(g, plate.cell[0], plate.cell[1], sign.rows[0]);
        else drawDouble(g, plate.cell[0], plate.cell[1], sign.rows);
        g.restore();
      }

      const tint = sign.rows[0].zone.color;
      const other = sign.rows[sign.rows.length - 1].zone.color;
      const cos = Math.cos(sign.heading);
      const sin = Math.sin(sign.heading);
      const local = { p: [sign.x, 0, sign.z] as const, r: [0, sign.heading, 0] as const };
      const W = sign.mast ? OVERHEAD.width : plate.width;
      const H = sign.mast ? OVERHEAD.height : plate.height;

      /**
       * The plate from `bottom` up, in the sign's own space: frame, back and light bar. Without
       * `lights` the bar is painted dark into the frame: the plate of a sign that was knocked over.
       */
      const board = (frame: Mold, lights: Mold | null, bottom: number): void => {
        const top = bottom + H;
        const mid = (bottom + top) / 2;
        // A light surround to the face; from behind, a dark panel that does not glare at drivers going the other way.
        frame.box(W + 0.26, H + 0.26, 0.07, PALETTE.hull, { p: [0, mid, -0.035] });
        frame.box(W + 0.26, H + 0.26, 0.07, PALETTE.trim, { p: [0, mid, 0.035] });
        frame.box(W + 0.34, 0.1, 0.2, PALETTE.trim, { p: [0, top + 0.18, 0] });
        frame.box(W + 0.34, 0.1, 0.2, PALETTE.trim, { p: [0, bottom - 0.18, 0] });
        // Back: two ribs and a colour tab for each place named, so it reads as "a sign for the other way".
        for (const dy of [-0.5, 0.5]) frame.box(W + 0.1, 0.14, 0.06, PALETTE.hullShade, { p: [0, mid + dy, 0.09] });
        sign.rows.forEach((row, n) => {
          const lx = sign.rows.length === 1 ? 0 : n === 0 ? 0.7 : -0.7;
          frame.box(0.7, 0.7, 0.05, row.zone.color, { p: [lx, mid, 0.1], r: [0, 0, Math.PI / 4] });
        });
        // The light bar along the top: one colour, or half and half.
        const bar = lights ?? frame;
        const hue = (lamp: string): string => (lights ? lamp : DEAD_LAMP);
        const gain = (lamp: string): number => (lights ? hdrGain(lamp, 1.5) : 1);
        if (sign.rows.length === 1) bar.box(W + 0.2, 0.07, 0.12, hue(tint), { p: [0, top + 0.265, 0] }, gain(tint));
        else {
          bar.box(W / 2 + 0.1, 0.07, 0.12, hue(tint), { p: [W / 4 + 0.05, top + 0.265, 0] }, gain(tint));
          bar.box(W / 2 + 0.1, 0.07, 0.12, hue(other), { p: [-W / 4 - 0.05, top + 0.265, 0] }, gain(other));
        }
      };
      /** The printed face, a hair in front of the plate. */
      const face = (into: Mold, bottom: number): void => {
        const u0 = slot.u / canvas.width;
        const u1 = (slot.u + slot.w) / canvas.width;
        const v1 = 1 - slot.v / canvas.height;
        const v0 = 1 - (slot.v + slot.h) / canvas.height;
        into.quad([W / 2, bottom, -0.075], [-W / 2, bottom, -0.075], [-W / 2, bottom + H, -0.075], [W / 2, bottom + H, -0.075], '#ffffff', 1, [u0, v0, u1, v1]);
      };

      if (sign.mast) {
        // One mast beside the road, an arm across it, the plate hung from the arm. It stays solid:
        // a plate this size coming down across the road would be a wall, not a toy.
        const frame = sectors.solid(sign.x, sign.z).push(local);
        const lights = sectors.light(sign.x, sign.z).push(local);
        const lx = (sign.mast.x - sign.x) * cos - (sign.mast.z - sign.z) * sin;
        const foot = terrain.heightAt(sign.mast.x, sign.mast.z) - 0.04;
        const bottom = terrain.heightAt(sign.x, sign.z) + OVERHEAD.clearance;
        const head = bottom + H + 0.5;
        const far = -Math.sign(lx) * (W / 2 + 0.25);
        frame.box(0.7, 0.3, 0.7, PALETTE.trim, { p: [lx, foot + 0.15, 0] });
        frame.box(0.46, 0.12, 0.46, PALETTE.hull, { p: [lx, foot + 0.36, 0] });
        frame.box(0.26, head - foot - 0.4, 0.26, PALETTE.trimLight, { p: [lx, (head + foot + 0.4) / 2, 0] });
        frame.box(0.34, 0.2, 0.34, tint, { p: [lx, foot + 1.3, 0] });
        frame.box(0.34, 0.2, 0.34, other, { p: [lx, foot + 1.62, 0] });
        frame.box(Math.abs(far - lx) + 0.26, 0.2, 0.2, PALETTE.trimLight, { p: [(far + lx) / 2, head, 0] });
        frame.beam([lx, head - 1.9, 0], [lx - Math.sign(lx) * 1.9, head, 0], 0.12, 0.12, PALETTE.trimLight);
        for (const hx of [-W / 2 + 0.5, W / 2 - 0.5]) frame.box(0.1, 0.42, 0.1, PALETTE.trim, { p: [hx, head - 0.26, 0] });
        lights.add(new THREE.OctahedronGeometry(0.17), tint, { p: [lx, head + 0.36, 0] }, hdrGain(tint, 1.6));
        colliders.push(ctx.physics.addStaticBox({ x: sign.mast.x, y: (foot + head) / 2, z: sign.mast.z }, { x: 0.22, y: (head - foot) / 2, z: 0.22 }, sign.heading));
        board(frame, lights, bottom);
        frame.pop();
        lights.pop();
        faces.push(local);
        face(faces, bottom);
        faces.pop();
        hanging.push({ x: sign.mast.x, z: sign.mast.z });
        return;
      }

      // Each post stands on its own patch of ground; the plate hangs level from the higher one.
      const post = W / 2 - 0.59;
      const feet = [-post, post].map((lx) => terrain.heightAt(sign.x + lx * cos, sign.z - lx * sin));
      const bottom = Math.max(feet[0], feet[1]) + plate.foot;
      const head = bottom + H;
      const low = Math.min(feet[0], feet[1]);
      // The feet are not part of what breaks: knocked over, the sign leaves them standing.
      const footing = sectors.solid(sign.x, sign.z).push(local);
      [-post, post].forEach((lx, n) => {
        const foot = feet[n] - 0.04;
        footing.box(0.56, 0.24, 0.56, PALETTE.trim, { p: [lx, foot + 0.12, 0.16] });
        footing.box(0.34, 0.1, 0.34, PALETTE.hull, { p: [lx, foot + 0.29, 0.16] });
      });
      footing.pop();
      const posts = (frame: Mold): void => {
        [-post, post].forEach((lx, n) => {
          const foot = feet[n] - 0.04;
          frame.box(0.17, head - foot - 0.3, 0.17, PALETTE.trimLight, { p: [lx, (head + foot + 0.3) / 2, 0.16] });
          frame.box(0.23, 0.16, 0.23, n === 0 ? tint : other, { p: [lx, foot + 1.02, 0.16] });
        });
      };
      const whole = sectors.piece(sign.x, sign.z, (frame, lights) => {
        frame.push(local);
        lights.push(local);
        posts(frame);
        board(frame, lights, bottom);
        frame.pop();
        lights.pop();
      });
      faces.push(local);
      face(faces, bottom);
      faces.pop();
      // One box for posts and plate: the rover is too tall to pass underneath.
      const collider = ctx.physics.addStaticBox({ x: sign.x + 0.05 * sin, y: (low + head) / 2 + 0.1, z: sign.z + 0.05 * cos }, { x: W / 2 + 0.15, y: (head - low) / 2 + 0.1, z: 0.2 }, sign.heading);
      colliders.push(collider);

      // What falls is built when the sign is first knocked over: posts and plate as one part,
      // its origin at mid-height, and the printed face on a quad of its own.
      const origin = (low + head) / 2 + 0.3;
      let fallen: { frame: THREE.BufferGeometry; face: THREE.BufferGeometry } | null = null;
      const handle = ctx.breakables.add({
        kind: 'sign',
        position: { x: sign.x, y: low, z: sign.z },
        radius: W / 2 + 0.15,
        height: head - low + 0.2,
        colliders: [collider],
        shatter: () => {
          whole.setShown(false);
          faceRuns[i]?.setShown(false);
          if (!fallen) {
            const frame = new Mold().push({ p: [0, -origin, 0] });
            posts(frame);
            board(frame, null, bottom);
            const print = new Mold().push({ p: [0, -origin, 0] });
            face(print, bottom);
            fallen = { frame: bin.own(frame.build()), face: bin.own(print.build(true)) };
          }
          const object = standDebris(fallen.frame, sectors.paint, sign.x, origin, sign.z, sign.heading);
          object.add(new THREE.Mesh(fallen.face, faceMaterial));
          const box = ctx.rapier.ColliderDesc;
          return [
            {
              object,
              colliders: [
                box.cuboid(W / 2 + 0.13, H / 2 + 0.13, 0.05).setTranslation(0, bottom + H / 2 - origin, 0),
                ...[-post, post].map((lx, n) => box.cuboid(0.085, (bottom - feet[n] - 0.3) / 2, 0.085).setTranslation(lx, (bottom + feet[n] + 0.3) / 2 - origin, 0.16)),
              ],
              mass: SIGN_MASS + SIGN_MASS_PER_M2 * W * H,
            },
          ];
        },
        restore: () => {
          whole.setShown(true);
          faceRuns[i]?.setShown(true);
        },
      });
      furniture.push({ kind: 'sign', x: sign.x, y: low, z: sign.z, handle });
    });

    const faceGeometry = bin.own(faces.build(true));
    const faceIndex = faceGeometry.getIndex();
    if (faceIndex) for (let i = 0; i < signs.length; i++) faceRuns.push(new IndexRun(faceIndex, i * 6, 6));
    const faceMesh = new THREE.Mesh(faceGeometry, faceMaterial);
    faceMesh.name = 'scatter-sign-faces';
    parent.add(bin.hold(faceMesh));
  }

  return {
    tracks,
    hub,
    forks,
    addTrail,
    seal,
    furniture,
    hanging,
    dispose() {
      // A broken one is put back first, while the batches it returns to still exist.
      for (const item of furniture) item.handle.remove();
      furniture.length = 0;
      hanging.length = 0;
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      bin.dispose();
    },
  };
}

/* ----------------------------------------------------------- sign artwork */

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function setFont(g: CanvasRenderingContext2D, family: string, weight: number, px: number, tracking = 0): void {
  g.font = `${weight} ${px}px ${family}`;
  if ('letterSpacing' in g) g.letterSpacing = `${(tracking * px).toFixed(2)}px`;
  g.textBaseline = 'alphabetic';
}

/** Shorten with an ellipsis until `text` fits `width`. */
function fit(g: CanvasRenderingContext2D, text: string, width: number): string {
  if (g.measureText(text).width <= width) return text;
  let cut = text.length;
  while (cut > 1 && g.measureText(`${text.slice(0, cut).trimEnd()}…`).width > width) cut--;
  return `${text.slice(0, cut).trimEnd()}…`;
}

/** The dark plate with a wash of the destination's colour from one corner. */
function drawPlate(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tint: string): void {
  g.fillStyle = PALETTE.uiBg;
  g.fillRect(x, y, w, h);
  const wash = g.createRadialGradient(x + w, y, 0, x + w, y, w * 0.8);
  wash.addColorStop(0, `${tint}40`);
  wash.addColorStop(1, `${tint}00`);
  g.fillStyle = wash;
  g.fillRect(x, y, w, h);
}

/** A block in the destination's colour holding an arrow: up for straight on, turned by eighths for the rest. */
function drawArrow(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, row: Row): void {
  g.fillStyle = row.zone.color;
  roundRect(g, x, y, w, h, 16);
  g.fill();
  const k = Math.min(w / 100, h / 212);
  const step = Math.PI / 4;
  // Anything that is not dead ahead must not be drawn as "ahead".
  let turn = Math.round(row.turn / step) * step;
  if (turn === 0 && Math.abs(row.turn) > 0.2) turn = Math.sign(row.turn) * step;
  g.save();
  g.translate(x + w / 2, y + h / 2);
  g.rotate(turn);
  g.scale(k, k);
  g.fillStyle = PALETTE.uiBg;
  g.beginPath();
  g.moveTo(0, -62);
  g.lineTo(34, -14);
  g.lineTo(13, -14);
  g.lineTo(13, 62);
  g.lineTo(-13, 62);
  g.lineTo(-13, -14);
  g.lineTo(-34, -14);
  g.closePath();
  g.fill();
  g.restore();
}

/** One destination in a w × h box at the origin: arrow, what the place holds, its name as large as fits, the distance. */
function drawSingle(g: CanvasRenderingContext2D, w: number, h: number, row: Row): void {
  const { zone, metres } = row;
  drawPlate(g, 0, 0, w, h, zone.color);
  drawArrow(g, 22, 22, 100, h - 44, row);

  const x0 = 148;
  const room = w - x0 - 22;
  setFont(g, FONTS.mono, 700, 31, 0.12);
  g.fillStyle = zone.color;
  g.fillText(fit(g, zone.subtitle.toUpperCase(), room), x0, 66);

  // The name: one line as large as fits, or two smaller lines for a long one.
  g.fillStyle = PALETTE.uiInk;
  let px = 76;
  setFont(g, FONTS.display, 700, px, -0.01);
  while (px > 46 && g.measureText(zone.name).width > room) {
    px -= 2;
    setFont(g, FONTS.display, 700, px, -0.01);
  }
  const words = zone.name.split(/\s+/);
  if (g.measureText(zone.name).width <= room || words.length < 2) {
    g.fillText(fit(g, zone.name, room), x0, 148);
  } else {
    setFont(g, FONTS.display, 700, 44, -0.01);
    let first = words[0];
    let n = 1;
    while (n < words.length - 1 && g.measureText(`${first} ${words[n]}`).width <= room) first += ` ${words[n++]}`;
    g.fillText(fit(g, first, room), x0, 118);
    g.fillText(fit(g, words.slice(n).join(' '), room), x0, 164);
  }

  setFont(g, FONTS.mono, 600, 34, 0.06);
  g.fillStyle = PALETTE.uiMuted;
  g.fillText(`${metres} M`, x0, 220);
  // A short dashed track after the distance: "this much road".
  const from = x0 + g.measureText(`${metres} M`).width + 18;
  g.fillStyle = `${zone.color}cc`;
  for (let x = from; x + 22 <= w - 24; x += 34) g.fillRect(x, 205, 22, 6);
}

/** Two destinations stacked in a w × h box: each an arrow in its colour, the name, what it holds and how far. */
function drawDouble(g: CanvasRenderingContext2D, w: number, h: number, rows: readonly Row[]): void {
  const band = h / rows.length;
  rows.forEach((row, i) => {
    const y = i * band;
    drawPlate(g, 0, y, w, band, row.zone.color);
    drawArrow(g, 18, y + 16, 124, band - 32, row);
    const x0 = 164;
    const room = w - x0 - 18;
    g.fillStyle = PALETTE.uiInk;
    let px = 60;
    setFont(g, FONTS.display, 700, px, -0.01);
    while (px > 40 && g.measureText(row.zone.name).width > room) {
      px -= 2;
      setFont(g, FONTS.display, 700, px, -0.01);
    }
    g.fillText(fit(g, row.zone.name, room), x0, y + band * 0.5 + 6);
    setFont(g, FONTS.mono, 700, 29, 0.08);
    g.fillStyle = row.zone.color;
    const label = fit(g, row.zone.subtitle.toUpperCase(), room - 120);
    g.fillText(label, x0, y + band * 0.5 + 52);
    g.fillStyle = PALETTE.uiMuted;
    g.fillText(`· ${row.metres} M`, x0 + g.measureText(label).width + 12, y + band * 0.5 + 52);
  });
  // A hairline between the two, so they read as separate ways.
  g.fillStyle = `${PALETTE.uiMuted}66`;
  g.fillRect(18, band - 1.5, w - 36, 3);
}

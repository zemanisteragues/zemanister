/**
 * The fresh craters a ground keeps: the bowls meteors dug into it (`TerrainWorldApi.dig`), for
 * the length of the visit and, the newest of them, between visits.
 *
 * WHY. A crater is the ground, and what the visitor does to the ground is kept as everything
 * else the visitor does here is: in the browser. The terrain digs the kept bowls into a field
 * when it is next built (spec.ts reads them here, field.ts digs them last of all its layers),
 * so that every pebble, plant and lamp built afterwards stands on them like on any other ground.
 *
 * WHAT IS KEPT. One list a world for the session: what the store held for it the first time
 * its ground was asked for, and every bowl dug since (`noteFresh`). The newest `keep` of each
 * list (`craters.fresh.keep` in the world's ground data) are what a ground built again in the
 * same visit is dug from, and what is written: ONE key for every world,
 * `zemanister.craters.v1` = {"v":1,"t":1,"w":{"moon":{"s":20417,"e":1,"c":[[x,z,r,d,rim],…]}}},
 * in centimetres. `s` is the world's seed and `e` FRESH.epoch as they were when the bowls were
 * kept; `t` says the visitor has been told once that craters stay.
 *
 * THE RULES IT KEEPS.
 *  - A kept bowl is DROPPED, never mended, if the world's seed or FRESH.epoch is not the one
 *    it was kept under, if it is not a sane bowl (FRESH.radius, depth, rim), or if today's data
 *    puts a place's disc, a road, a bare strip, the settlement's disc or the edge within the
 *    margins the showers pick their sites by (FRESH.discs and edge from its centre; its reach
 *    and FRESH.berth from a road, a strip and the settlement). Judged from the world's DATA
 *    alone: nothing is built when the store is read.
 *  - A world whose ground says `keep: 0` reads and writes nothing: its craters last for as
 *    long as its ground stands.
 *  - Written a quarter of a second after a dig, not in its frame (`freshDue`, asked by the
 *    terrain system's `update`), and on 'pagehide' only if a dig is still unwritten. What the
 *    store holds for a world that was never asked for in this visit is written back as it was.
 *  - A CLEAR IS A FLOOR (`clearFresh`: "Clear every result", `debug.forget()`): the key is
 *    removed, every list emptied, for every world, loaded or not. Bowls in a ground at that
 *    moment are never written again; only bowls dug after it are. `freshKept` says whether
 *    there is anything for a clear to forget.
 *  - Storage full or forbidden: nothing throws, the craters last for the visit, and
 *    `freshStatus` says which.
 *  - Nothing here allocates per frame: `freshDue` is one comparison.
 *
 * DEBUG: none of its own. A world's showers show `storage` (`freshStatus`) and `fresh` (the
 * ground's live list) on `window.__zemanister.systems['moon:meteors'].debug` and
 * `['mercury:meteors'].debug`, whose `forget()` is `clearFresh`.
 */
import { WORLDS } from '../../config';
import { FRESH, freshReach, type FreshCrater } from '../../contract/meteors';
import type { WorldId } from '../../types';
import { distanceToRoad, roadPaths } from '../roads';

/** The most bowls a world's entry is read for, whatever it holds. */
const MOST = 24;
/** A dig is written this long after it, milliseconds: not in the frame of the flash. */
const WRITE_AFTER = 250;

/** One world's entry in the store: the seed and the epoch its bowls were kept under, and the bowls, in centimetres. */
interface StoredWorld {
  s: number;
  e: number;
  c: number[][];
}

/** What the store held when it was first read, by world, as it was written: an entry is judged when its world is first asked for. */
let stored: Partial<Record<string, StoredWorld>> | null = null;
/** The session's lists: every world asked for so far, oldest bowl first. */
const lists = new Map<WorldId, FreshCrater[]>();
/** The visitor has been told once, in this browser, that craters stay. */
let told = false;
/** A write went through with a bowl in it: there is something to be told about. */
let written = false;
/** When the bowls dug since the last write are due to be written (`performance.now()`); 0: none are. */
let due = 0;
let status: 'ok' | 'full' | 'blocked' = 'ok';

/** How many fresh bowls a world's ground keeps: a whole number from 0 to 24; 0 for a ground that is not dug. */
function keepOf(world: WorldId): number {
  const def = WORLDS[world];
  const keep = def.surface === 'field' && def.craters.fresh ? def.craters.fresh.keep : 0;
  return Number.isFinite(keep) ? Math.min(MOST, Math.max(0, Math.floor(keep))) : 0;
}

/** Read the key, once. Whatever goes wrong, the store is empty. */
function load(): Partial<Record<string, StoredWorld>> {
  if (stored) return stored;
  stored = {};
  try {
    const raw = window.localStorage.getItem(FRESH.key);
    const data = raw ? (JSON.parse(raw) as { v?: unknown; t?: unknown; w?: unknown } | null) : null;
    if (data && data.v === 1) {
      told = data.t === 1;
      if (data.w && typeof data.w === 'object') stored = data.w as Partial<Record<string, StoredWorld>>;
    }
  } catch {
    // Storage forbidden, or a damaged entry: the ground is as it was laid out.
    status = 'blocked';
  }
  return stored;
}

const inside = (value: number, range: readonly [number, number]): boolean => value >= range[0] && value <= range[1];

/** May a bowl of `radius` kept earlier still lie at (x, z), by today's data of its world? The margins are those the showers pick their sites by. */
function allowed(world: WorldId, x: number, z: number, radius: number): boolean {
  const def = WORLDS[world];
  // The ground it changes ends this far short of what the data fences.
  const fence = freshReach(radius) + FRESH.berth;
  if (!(Math.hypot(x - def.center[0], z - def.center[1]) <= def.radius - FRESH.edge)) return false;
  for (const zone of def.zones) {
    if (Math.hypot(x - zone.center[0], z - zone.center[1]) - zone.radius < FRESH.discs) return false;
  }
  for (const road of roadPaths(world)) {
    if (distanceToRoad(road, x, z) - road.width / 2 < fence) return false;
  }
  for (const strip of def.clear) {
    const ax = strip.from[0];
    const az = strip.from[1];
    const bx = strip.to[0] - ax;
    const bz = strip.to[1] - az;
    const lengthSq = bx * bx + bz * bz;
    const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / lengthSq)) : 0;
    if (Math.hypot(x - ax - bx * t, z - az - bz * t) - strip.halfWidth < fence) return false;
  }
  const camp = def.life.settlement;
  return !camp || Math.hypot(x - camp.center[0], z - camp.center[1]) - camp.radius >= fence;
}

/** The bowls of one world's entry that still stand (see the header's first rule), oldest first. */
function judged(world: WorldId, entry: StoredWorld | undefined): FreshCrater[] {
  const kept: FreshCrater[] = [];
  if (!entry || entry.s !== WORLDS[world].seed || entry.e !== FRESH.epoch || !Array.isArray(entry.c)) return kept;
  for (const row of entry.c.slice(-MOST)) {
    if (!Array.isArray(row) || row.length !== 5 || !row.every((value) => typeof value === 'number' && Number.isFinite(value))) continue;
    const bowl: FreshCrater = { x: row[0] / 100, z: row[1] / 100, radius: row[2] / 100, depth: row[3] / 100, rim: row[4] / 100 };
    if (!inside(bowl.radius, FRESH.radius) || !inside(bowl.depth, FRESH.depth) || !inside(bowl.rim, FRESH.rim)) continue;
    if (allowed(world, bowl.x, bowl.z, bowl.radius)) kept.push(bowl);
  }
  return kept;
}

/** The session's list of a world that keeps bowls: made, from what the store holds for it, the first time it is asked for. */
function listOf(world: WorldId): FreshCrater[] {
  let list = lists.get(world);
  if (!list) {
    let held: FreshCrater[] = [];
    try {
      held = judged(world, load()[world]);
    } catch {
      // An entry of no shape at all: none of it is kept.
    }
    list = held;
    lists.set(world, list);
  }
  return list;
}

/**
 * The fresh craters a world's ground is to be dug with when it is built: the newest `keep` of
 * the session's list, oldest first, scene coordinates. Copies. Never throws; `[]` in a fresh
 * browser, on a ground that keeps none, and after a clear.
 */
export function readFresh(world: WorldId): FreshCrater[] {
  const keep = keepOf(world);
  if (keep <= 0) return [];
  return listOf(world)
    .slice(-keep)
    .map((bowl) => ({ ...bowl }));
}

/** A bowl was dug into `world`'s ground: it goes on the session's list, and a write is due. Nothing for a ground that keeps none. */
export function noteFresh(world: WorldId, crater: Readonly<FreshCrater>): void {
  const keep = keepOf(world);
  if (keep <= 0) return;
  const list = listOf(world);
  list.push({ x: crater.x, z: crater.z, radius: crater.radius, depth: crater.depth, rim: crater.rim });
  // Only the newest `keep` are ever dug again or written.
  if (list.length > keep) list.splice(0, list.length - keep);
  if (due === 0) due = performance.now() + WRITE_AFTER;
}

/** Is a write due by `now` (`performance.now()`)? One comparison: asked every frame. */
export function freshDue(now: number): boolean {
  return due !== 0 && now >= due;
}

/** Write every world's newest bowls, if a dig (or the telling) is still unwritten. Never throws. */
export function flushFresh(): void {
  if (due === 0) return;
  due = 0;
  const held = load();
  let any = false;
  for (const [world, list] of lists) {
    const keep = keepOf(world);
    if (keep <= 0 || list.length === 0) {
      delete held[world];
      continue;
    }
    held[world] = {
      s: WORLDS[world].seed,
      e: FRESH.epoch,
      c: list.slice(-keep).map((bowl) => [Math.round(bowl.x * 100), Math.round(bowl.z * 100), Math.round(bowl.radius * 100), Math.round(bowl.depth * 100), Math.round(bowl.rim * 100)]),
    };
    any = true;
  }
  try {
    window.localStorage.setItem(FRESH.key, JSON.stringify({ v: 1, t: told ? 1 : 0, w: held }));
    status = 'ok';
    if (any) written = true;
  } catch (err) {
    // The craters last for the visit: the session's lists are what a ground built again is dug from.
    status = err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED') ? 'full' : 'blocked';
  }
}

/**
 * Forget the kept craters of EVERY world: every list emptied, the key removed, nothing due.
 * A floor: a bowl that is in a ground now is never written again (see the header).
 */
export function clearFresh(): void {
  load();
  stored = {};
  for (const list of lists.values()) list.length = 0;
  due = 0;
  written = false;
  try {
    window.localStorage.removeItem(FRESH.key);
  } catch {
    // Nothing was kept there either.
  }
}

/** How the store stands: 'off' for a world whose ground keeps none; 'full' or 'blocked' after a write or a read that failed. */
export function freshStatus(world?: WorldId): 'ok' | 'full' | 'blocked' | 'off' {
  if (world !== undefined && keepOf(world) <= 0) return 'off';
  return status;
}

/** Is any crater kept, in this visit's lists or in the store: is there something for "Clear records" to clear? Asked when the Records dialog is drawn, never per frame. */
export function freshKept(): boolean {
  for (const list of lists.values()) if (list.length > 0) return true;
  return Object.keys(load()).length > 0;
}

/**
 * True ONCE a browser, and only once a bowl has really been written: the moment to say that
 * fresh craters stay. It is kept with the craters (a write is due).
 */
export function tellFresh(): boolean {
  if (told || !written) return false;
  told = true;
  if (due === 0) due = performance.now() + WRITE_AFTER;
  return true;
}

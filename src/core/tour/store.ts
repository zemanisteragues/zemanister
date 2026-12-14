/**
 * What the Grand Tour keeps in the browser: the best and the last finished tour, their count
 * and whether the visitor has been told the tour is open (`TOUR_KEYS.run`), and, apart from
 * the times, the best run's ghost (`TOUR_KEYS.ghost`).
 *
 * WHY APART. The times are under a kilobyte and must survive a browser with no room; the ghost
 * is up to 84,000 characters and may not fit. So the time is written first and by itself, and
 * a ghost that does not fit is tried again without its flight legs, then not at all: the time
 * is kept either way.
 *
 * WHAT IS READ IS CHECKED, and anything else is dropped, never thrown on:
 *  - the times: `v` 1; `told` and `runs` are kept whatever else is wrong; a best or a last is
 *    kept only where `e` is `TOUR.epoch` (a kept time of another epoch cannot be raced fairly)
 *    and it is a finite time over 0 with an order that is every world once and that many
 *    rising splits, 0 first and the time last;
 *  - the ghost: at most `TOUR.ghost.maxChars` characters; `v` 1, `e` the epoch, `t` EXACTLY the
 *    best time kept (a ghost that is not the best run's is removed, key and all); at most one
 *    lane leg a world; at most `TOUR.ghost.flight.legs` flight legs of 2 … `samples` samples
 *    each, `samples` in all, each text exactly `4 × ceil(n × 14 / 3)` characters. What the
 *    legs' own text holds is for whoever unpacks it (./ghost.ts).
 *
 * WHEN IT FAILS. Nothing here throws. A browser with no room: `tourStorage()` is 'full' and
 * the write answers false (the system says once that the best lasts for this visit only).
 * Storage forbidden (private modes, a blocked site): silently, 'blocked'.
 *
 * RULES. Every key begins with "zemanister.". Importing this module touches nothing: the keys
 * are read when somebody asks. No three, no game.
 *
 * DEBUG, through `window.__zemanister.systems.tour.debug`: `state().storage`, `counts.writes`,
 * `counts.failedWrites`, `ghost.chars`.
 */
import { WORLD_IDS, isWorldId } from '../../config';
import { TOUR, TOUR_KEYS, type StoredTour, type StoredTourGhost, type TourRun } from '../../contract/tour';
import type { WorldId } from '../../types';

/** 'ok': the last write went in (or none was tried). 'full': the browser had no room. 'blocked': storage is forbidden here. */
export type TourStorage = 'ok' | 'full' | 'blocked';

/** Bytes a flight sample is stored as (seven int16), for the length a leg's text must have. */
const SAMPLE_BYTES = 14;
/** Seconds two numbers that should be the same may differ by after a trip through JSON. */
const SAME = 1e-3;

let storage: TourStorage = 'ok';
let writes = 0;
let failedWrites = 0;
/** Characters under the ghost's key, as last read or written. */
let ghostChars = 0;

/** The browser's way of saying it has no room (by name, and by the two old codes). */
function isQuota(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014);
}

function put(key: string, text: string): boolean {
  try {
    window.localStorage.setItem(key, text);
    writes++;
    storage = 'ok';
    return true;
  } catch (err) {
    failedWrites++;
    storage = isQuota(err) ? 'full' : 'blocked';
    return false;
  }
}

function remove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Forbidden: there was nothing of ours to remove.
  }
}

/** A stored run, if it is one: a finite time over 0, every world once, that many rising splits from 0 to the time. */
function runOf(value: unknown): TourRun | null {
  if (!value || typeof value !== 'object') return null;
  const { time, at, order, splits } = value as Partial<Record<keyof TourRun, unknown>>;
  if (typeof time !== 'number' || !Number.isFinite(time) || time <= 0) return null;
  if (!Array.isArray(order) || !Array.isArray(splits) || order.length !== WORLD_IDS.length || splits.length !== order.length) return null;
  const seen = new Set<WorldId>();
  let before = 0;
  for (let stop = 0; stop < order.length; stop++) {
    const world: unknown = order[stop];
    const split: unknown = splits[stop];
    if (!isWorldId(world) || seen.has(world)) return null;
    seen.add(world);
    if (typeof split !== 'number' || !Number.isFinite(split) || split < before || (stop === 0 && split !== 0)) return null;
    before = split;
  }
  if (Math.abs(before - time) > SAME) return null;
  return { time, at: typeof at === 'number' && Number.isFinite(at) ? at : 0, order: order as WorldId[], splits: splits as number[] };
}

/** `run` as `runOf` would accept it, or null: for a run made by hand (the debug's `plant`). */
export function checkRun(run: TourRun): TourRun | null {
  return runOf(run);
}

/** What is kept of the times, read from storage now. Nothing kept, or nothing sound: no best, no last, no count, not told. */
export function readTour(): StoredTour {
  const out: StoredTour = { v: 1, e: TOUR.epoch, best: null, last: null, runs: 0, told: false };
  try {
    const raw = window.localStorage.getItem(TOUR_KEYS.run);
    if (raw === null) return out;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return out;
    const { v, e, best, last, runs, told } = parsed as Partial<Record<keyof StoredTour, unknown>>;
    if (v !== 1) return out;
    out.told = told === true;
    out.runs = typeof runs === 'number' && Number.isFinite(runs) ? Math.max(0, Math.floor(runs)) : 0;
    if (e !== TOUR.epoch) return out;
    out.best = runOf(best);
    out.last = runOf(last);
  } catch (err) {
    // A damaged entry: nothing kept, and the next change writes a sound one. Anything else: storage is forbidden.
    if (!(err instanceof SyntaxError)) storage = 'blocked';
  }
  return out;
}

/** Write the times. False where the browser would not take them (`tourStorage()` says why). */
export function writeTour(kept: Readonly<StoredTour>): boolean {
  return put(TOUR_KEYS.run, JSON.stringify(kept));
}

/** The stored ghost of the best run whose time is exactly `time`; null, and the key removed, for anything else that stands there. */
export function readTourGhost(time: number): StoredTourGhost | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(TOUR_KEYS.ghost);
  } catch {
    storage = 'blocked';
    return null;
  }
  if (raw === null) return null;
  ghostChars = raw.length;
  const ghost = ghostOf(raw, time);
  if (!ghost) {
    remove(TOUR_KEYS.ghost);
    ghostChars = 0;
  }
  return ghost;
}

function ghostOf(raw: string, time: number): StoredTourGhost | null {
  if (raw.length > TOUR.ghost.maxChars) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const { v, e, t, legs, flights } = parsed as Partial<Record<keyof StoredTourGhost, unknown>>;
    if (v !== 1 || e !== TOUR.epoch || t !== time || !Array.isArray(legs) || !Array.isArray(flights)) return null;
    const out: StoredTourGhost = { v: 1, e: TOUR.epoch, t: time, legs: [], flights: [] };
    const seen = new Set<WorldId>();
    for (const leg of legs as unknown[]) {
      if (!leg || typeof leg !== 'object') return null;
      const { w, d } = leg as { w?: unknown; d?: unknown };
      if (!isWorldId(w) || seen.has(w) || typeof d !== 'string') return null;
      seen.add(w);
      out.legs.push({ w, d });
    }
    const limits = TOUR.ghost.flight;
    if (flights.length > limits.legs) return null;
    let samples = 0;
    for (const flight of flights as unknown[]) {
      if (!flight || typeof flight !== 'object') return null;
      const { t0, n, d } = flight as { t0?: unknown; n?: unknown; d?: unknown };
      if (typeof t0 !== 'number' || !Number.isFinite(t0) || t0 < 0) return null;
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 2 || n > limits.samples) return null;
      if (typeof d !== 'string' || d.length !== 4 * Math.ceil((n * SAMPLE_BYTES) / 3)) return null;
      samples += n;
      out.flights.push({ t0, n, d });
    }
    return samples > limits.samples ? null : out;
  } catch {
    return null;
  }
}

/**
 * Keep the best run's ghost, or (null) none. What went in: 'whole', 'lanes' (it did not fit
 * with its flight legs, and was kept without them) or 'none' (the key is removed: an older
 * ghost must not come back as the ghost of this time).
 */
export function writeTourGhost(ghost: Readonly<StoredTourGhost> | null): 'whole' | 'lanes' | 'none' {
  const fits = (candidate: Readonly<StoredTourGhost>): boolean => {
    const text = JSON.stringify(candidate);
    if (text.length > TOUR.ghost.maxChars || !put(TOUR_KEYS.ghost, text)) return false;
    ghostChars = text.length;
    return true;
  };
  if (ghost) {
    if (fits(ghost)) return 'whole';
    if (ghost.flights.length > 0 && fits({ ...ghost, flights: [] })) return 'lanes';
  }
  remove(TOUR_KEYS.ghost);
  ghostChars = 0;
  return 'none';
}

/** The records were cleared: no best, no last, no count and no ghost; `told` is not a record and stays. */
export function clearTour(told: boolean): void {
  writeTour({ v: 1, e: TOUR.epoch, best: null, last: null, runs: 0, told });
  remove(TOUR_KEYS.ghost);
  ghostChars = 0;
}

export function tourStorage(): TourStorage {
  return storage;
}

/** Writes that went in and writes that were refused, since the page was opened; characters under the ghost's key. */
export function tourWrites(): { writes: number; failedWrites: number; ghostChars: number } {
  return { writes, failedWrites, ghostChars };
}

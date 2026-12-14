/**
 * What the stair of rocks keeps between visits: the highest rock the visitor has ever stood
 * on, whether they lit the beacon on the Lookout, and the time at each rock of their best
 * climb (what a later climb's splits are measured against).
 *
 * WHY HERE. The best time itself is the activities' record ('ceres.hop'); these three belong
 * to the place, kept the way every place keeps what is its own beside the records (the yard's
 * switches in ../store.ts): one small entry under the site's `zemanister.` prefix, read when
 * the stair is drawn with the world (rocks.ts: a beacon that was lit burns from the first
 * frame), read again when the place is built (hop.ts) and written when something changes.
 *
 * RULES KEPT. A damaged entry reads as empty, never half: every field is checked for what it
 * is. "Clear records" clears the splits with the record they belong to and leaves the highest
 * rock and the beacon (hop.ts calls `writeHop` with them cleared; splits it finds without a
 * record when the place is built were cleared while the stair was not there to hear it, on
 * another world or before the place stood, and go then). Storage that is blocked is no error:
 * the visit goes on and nothing is kept.
 *
 * No DEBUG of its own: hop.ts shows what is kept (`debug.top`, `debug.beacon`).
 */
import { LOOKOUT } from './plan';

const STORE_KEY = 'zemanister.ceres.hop.v1';
/** More splits than this are not ours: a damaged entry is not read into memory whole. */
const MOST = 32;

export interface HopKept {
  /** The highest rock ever stood on; -1 before the first. */
  top: number;
  /** The beacon on the Lookout has been lit. */
  lit: boolean;
  /** Seconds into the best climb at which each rock was first stood on, from rock 1; empty before the first finished climb. */
  splits: number[];
}

/** What was kept. Empty when nothing was. */
export function readHop(): HopKept {
  const kept: HopKept = { top: -1, lit: false, splits: [] };
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { top?: unknown; lit?: unknown; splits?: unknown } | null) : null;
    if (stored) {
      // A rock of the stair as it stands, the Lookout at the most: a number past it would name no rock, and nothing higher could ever be kept over it.
      if (typeof stored.top === 'number' && Number.isInteger(stored.top) && stored.top >= -1 && stored.top <= LOOKOUT) kept.top = stored.top;
      kept.lit = stored.lit === true;
      if (Array.isArray(stored.splits) && stored.splits.length <= MOST && stored.splits.every((time) => typeof time === 'number' && Number.isFinite(time) && time >= 0)) kept.splits = stored.splits.slice();
    }
  } catch {
    // Storage blocked or damaged: nothing was kept.
  }
  return kept;
}

export function writeHop(kept: Readonly<HopKept>): void {
  try {
    if (kept.top >= 0 || kept.lit || kept.splits.length > 0) window.localStorage.setItem(STORE_KEY, JSON.stringify({ top: kept.top, lit: kept.lit, splits: kept.splits }));
    else window.localStorage.removeItem(STORE_KEY);
  } catch {
    /* see readHop */
  }
}

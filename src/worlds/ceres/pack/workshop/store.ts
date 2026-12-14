/**
 * What the workshop keeps between visits: whether the visitor has been told where it is, and
 * which of its seven things (the six levers and the seed dial) they have tried.
 *
 * Kept the way every place keeps what is its own beside the records (../store.ts): one small
 * entry under the site's `zemanister.` prefix, read once when the place is built and written
 * whenever it changes. What was tried goes with the records when those are cleared; that the
 * visitor was told does not (the one notice is not said twice). No lever's position is kept:
 * every visit begins with everything normal.
 */
import { WORKSHOP, type LeverId } from '../../../../contract/workshop';

/** One of the things there are to try. */
export type Tried = LeverId | 'seed';

const KNOWN: readonly Tried[] = ['wire', 'shapes', 'meter', 'bend', 'cells', 'post', 'seed'];

export interface Kept {
  /** The one notice that names the place has been said. */
  told: boolean;
  tried: Set<Tried>;
}

/** What was kept. Nothing told and nothing tried where nothing was kept, or what was kept is not ours. */
export function readKept(): Kept {
  const kept: Kept = { told: false, tried: new Set() };
  try {
    const raw = window.localStorage.getItem(WORKSHOP.key);
    const stored = raw ? (JSON.parse(raw) as { told?: unknown; tried?: unknown } | null) : null;
    if (stored) {
      kept.told = stored.told === true;
      // Only the names there are: a damaged entry is not read into memory whole.
      if (Array.isArray(stored.tried)) for (const id of KNOWN) if (stored.tried.includes(id)) kept.tried.add(id);
    }
  } catch {
    // Storage blocked or damaged: a first visit.
  }
  return kept;
}

export function writeKept(kept: Readonly<Kept>): void {
  try {
    if (kept.told || kept.tried.size > 0) window.localStorage.setItem(WORKSHOP.key, JSON.stringify({ told: kept.told, tried: KNOWN.filter((id) => kept.tried.has(id)) }));
    else window.localStorage.removeItem(WORKSHOP.key);
  } catch {
    /* see readKept */
  }
}

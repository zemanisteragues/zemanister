/**
 * What the flight remembers between visits: how many sections of the Moon lander stand on the
 * home pad, which worlds a played ship's trip has landed on (the next trip there is the
 * shorter one), and the best landing flown from the helm on each world.
 *
 * WHY. The lander is stacked once and stays stacked; a first trip to a world is the long one
 * and a repeat is not; a landing flown well is worth keeping (it shows on the helm's card).
 *
 * RULES. One entry, 'zemanister.rocket.v1' (the key is kept: older saves are read as they
 * are). Stored as { stages, flown, sailed, landings }:
 *  - `stages`: 0 … ROCKET.stages.length.
 *  - `flown`: the worlds the DIRECTED flight of older visits landed on (a list, or a plain
 *    `true` from the oldest saves). It is written back exactly as it was read and never added
 *    to: a visitor who only watched that flight has not had the trip a repeat shortens.
 *  - `sailed`: world ids a played ship's trip has landed on. This is what picks the plan.
 *  - `landings`: per world, the best landing flown from the helm: metres off the pad's axis
 *    at 60 m, and metres a second at the ground. Not a record: nothing else reads it.
 * Ids and numbers this version does not know are dropped, not kept blind. Storage that is
 * blocked or damaged reads as an empty pad, and what cannot be written lasts for the visit.
 *
 * DEBUG: none of its own. What it holds shows through the flight's
 * (`window.__zemanister.systems.flight.debug`: `state.plan`, `report.best`).
 */
import { ROCKET, isWorldId } from '../../config';
import type { WorldId } from '../../types';

const STORE_KEY = 'zemanister.rocket.v1';

/** One landing flown from the helm: metres off the pad's axis at 60 m up, and metres a second at the ground. */
export interface Landing {
  off: number;
  speed: number;
}

export interface FlightMemory {
  stages: number;
  /** As stored by older visits (see the header): kept and written back, read by nothing. */
  flown: unknown;
  /** Worlds a played ship's trip has landed on. */
  sailed: Set<WorldId>;
  /** The best landing flown from the helm, by world. */
  landings: Partial<Record<WorldId, Landing>>;
}

export function clampStages(count: number): number {
  if (!Number.isFinite(count)) return 0;
  return Math.min(ROCKET.stages.length, Math.max(0, Math.round(count)));
}

/** `a` is the better landing: nearer the axis by more than a hand's width, or as near and softer. */
export function betterLanding(a: Landing, b: Landing | undefined): boolean {
  if (!b) return true;
  if (Math.abs(a.off - b.off) > 0.1) return a.off < b.off;
  return a.speed < b.speed;
}

export function readMemory(): FlightMemory {
  const memory: FlightMemory = { stages: 0, flown: undefined, sailed: new Set(), landings: {} };
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { stages?: unknown; flown?: unknown; sailed?: unknown; landings?: unknown } | null) : null;
    if (stored && typeof stored === 'object') {
      if (typeof stored.stages === 'number') memory.stages = clampStages(stored.stages);
      memory.flown = stored.flown;
      if (Array.isArray(stored.sailed)) {
        for (const id of stored.sailed) if (isWorldId(id)) memory.sailed.add(id);
      }
      if (stored.landings && typeof stored.landings === 'object') {
        for (const [id, kept] of Object.entries(stored.landings as Record<string, unknown>)) {
          if (!isWorldId(id) || !kept || typeof kept !== 'object') continue;
          const { off, speed } = kept as { off?: unknown; speed?: unknown };
          if (typeof off === 'number' && typeof speed === 'number' && Number.isFinite(off) && Number.isFinite(speed) && off >= 0 && speed >= 0) {
            memory.landings[id] = { off, speed };
          }
        }
      }
    }
  } catch {
    // Storage blocked or a damaged entry: start with an empty pad.
  }
  return memory;
}

export function writeMemory(memory: FlightMemory): void {
  try {
    window.localStorage.setItem(
      STORE_KEY,
      JSON.stringify({ stages: memory.stages, flown: memory.flown, sailed: [...memory.sailed], landings: memory.landings }),
    );
  } catch {
    // Nothing to do: the lander simply lasts for this visit.
  }
}

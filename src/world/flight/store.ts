/**
 * What the rocket remembers between visits: how many sections stand on the moon pad, and which
 * worlds the visitor has already flown to (a first flight is shown in full, a repeat is shorter).
 */
import { ROCKET, WORLDS } from '../../config';
import type { WorldId } from '../../types';

const STORE_KEY = 'outpost.rocket.v1';

export interface RocketMemory {
  stages: number;
  /** Worlds a flight has landed on. */
  flown: Set<WorldId>;
}

export function clampStages(count: number): number {
  if (!Number.isFinite(count)) return 0;
  return Math.min(ROCKET.stages.length, Math.max(0, Math.round(count)));
}

export function readMemory(): RocketMemory {
  const memory: RocketMemory = { stages: 0, flown: new Set() };
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { stages?: unknown; flown?: unknown }) : null;
    if (stored) {
      if (typeof stored.stages === 'number') memory.stages = clampStages(stored.stages);
      if (Array.isArray(stored.flown)) {
        for (const id of stored.flown) if (typeof id === 'string' && id in WORLDS) memory.flown.add(id as WorldId);
      }
    }
  } catch {
    // Storage blocked or a damaged entry: start with an empty pad.
  }
  return memory;
}

export function writeMemory(memory: RocketMemory): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ stages: memory.stages, flown: [...memory.flown] }));
  } catch {
    // Nothing to do: the rocket simply lasts for this visit.
  }
}

/**
 * The ghost of a best run, as data: what an activity says to have one kept, the numbers the
 * recorder and the replay agree on, and the shape and the keys a kept run is stored under.
 *
 * WHY. `ActivityDef.ghost` stands in a world's data (types.ts re-exports `GhostSpec`), and the
 * one game-level system that records and replays (src/core/ghosts.ts) reads the same numbers
 * and keys: one table, so the data and the system cannot disagree.
 *
 * RULES. A leaf module: it imports nothing. Every storage key begins with "zemanister.".
 * The numbers are reckoned, not driven.
 *
 * DEBUG: none of its own. The system that reads it has one
 * (`window.__zemanister.systems.ghosts.debug`).
 */

/** A whole number of at least 1. Whoever moves the start, a gate, a wall or the finish of the course, or retunes what it is driven with, adds one in the same change that re-measures the medals: every kept ghost of it is then dropped. */
export interface GhostSpec { course: number }

/**
 * The numbers of core/ghosts. `epoch`: add one when the rover is retuned for every world; every
 * kept ghost goes. By the rover the ghost thins to `nearFloor` of itself (abreast it is still
 * there) and is whole from `nearTo` metres; it is hidden only where it coincides with the rover
 * (`same`: nothing under the first, the floor from the second). By the lens it is gone inside
 * `lensFrom` and whole from `lensTo`.
 */
export const GHOST = {
  epoch: 1, rate: 15, seconds: 300, stored: 1200, quantum: 0.01, cut: 45,
  same: [0.4, 0.8], nearFloor: 0.33, nearFrom: 1.5, nearTo: 5, lensFrom: 2.5, lensTo: 6, farFrom: 160, farTo: 200,
  linger: 0.4, fade: 0.3, calmFade: 0.5, calmStrength: 0.7,
  startSlack: 15, passRange: 10, passSlack: 0.5, passGap: 1.5, maxChars: 30000,
} as const;

/** One kept run as it is stored: format, epoch, course, result, samples, samples a second, base64 of int16 × 7 a sample. */
export interface StoredGhost { v: 1; e: number; c: number; t: number; n: number; r: number; d: string }

/** `index`: the switch and what is kept (the one key read at boot). `run`: prefix of one entry per activity id. Under the tree's name: a key that began with "outpost." would be taken away by src/core/migrate.ts on the next load. */
export const GHOST_KEYS = { index: 'zemanister.ghosts.v1', run: 'zemanister.ghost.v1.' } as const;

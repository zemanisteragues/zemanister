/**
 * Guitar and vinyl share a sixteen-step overdub. Notes are MIDI pitches plus two
 * signed scratch strokes. Only visitor-entered events are kept, never sampled audio.
 * Timers run in the paused dialog and stop on close or when the tab goes away.
 */
import type { GameContext } from '../types';
import { registerTool } from './tools';

export const KEY = 'zemanister.loop.v1';
export const STEPS = 16;

export function createStudio(ctx: GameContext) {
  const notes = new Int8Array(STEPS);
  const debug = { notes, plays: 0, scratches: 0, playing: false, cursor: 0, tempo: 100 };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (
      Array.isArray(saved) &&
      saved.length === STEPS &&
      saved.every((n) => Number.isInteger(n) && ((n >= -2 && n <= 0) || (n >= 40 && n <= 67)))
    )
      notes.set(saved);
  } catch {
    /* Session only. */
  }
  const remove = registerTool(ctx, {
    id: 'music',
    title: 'Guitar & vinyl',
    kicker: 'Mars + Jupiter · Sound studio',
    description: 'Pluck strings, scratch a record and build a 16-step loop.',
    mount(body, options) {
      return options.load(import('./studioPanel'), ({ mountStudio }) => mountStudio(ctx, body, options, debug));
    },
  });
  return { debug, dispose: remove };
}

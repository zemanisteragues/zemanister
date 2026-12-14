/**
 * The ?debug readout: one line on what the background is building and what a frame costs.
 * Cells built and waiting, sites built and waiting, background milliseconds in the last frame,
 * draw calls and triangles of a whole frame (every pass of the post chain, not only its last).
 *
 * Only made with ?debug. The game resets the renderer's counters once a frame, before the
 * draw, so what is read here is the whole frame before this one.
 */
import type { GameContext, StreamStats } from '../types';
import { h } from './dom';

export interface DebugReadout {
  readonly el: HTMLElement;
  /** Once per rendered frame while the game runs. */
  tick(dt: number): void;
  dispose(): void;
}

const WRITE_INTERVAL = 0.25;

export function createDebugReadout(ctx: GameContext): DebugReadout {
  const el = h('p', { class: 'dbg', attrs: { 'aria-hidden': true } });
  const info = ctx.renderer.info;
  let clock = WRITE_INTERVAL;
  /** The costliest frame since the line was last written. */
  let calls = 0;
  let triangles = 0;
  let worstMs = 0;

  function stats(): StreamStats | null {
    const stream = ctx.stream;
    return stream && typeof stream.stats === 'function' ? stream.stats() : null;
  }

  return {
    el,
    tick(dt) {
      // What the frame before this one drew, all passes together.
      if (info.render.calls > calls) calls = info.render.calls;
      if (info.render.triangles > triangles) triangles = info.render.triangles;
      const now = stats();
      if (now && now.ms > worstMs) worstMs = now.ms;

      clock += dt;
      if (clock < WRITE_INTERVAL) return;
      clock = 0;
      const stream = now
        ? `cells ${now.cells} +${now.waiting} · sites ${now.sites} +${now.sitesWaiting} · bg ${worstMs.toFixed(1)} ms`
        : 'no stream';
      el.textContent = `${stream} · ${calls} calls · ${triangles >= 10000 ? `${Math.round(triangles / 1000)}k` : triangles} tris`;
      calls = 0;
      triangles = 0;
      worstMs = 0;
    },
    dispose() {
      el.remove();
    },
  };
}

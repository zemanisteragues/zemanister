/** Optional frame timing panel. The counters cover all passes of the preceding frame. */
import type { GameContext, StreamStats } from '../types';
import { h } from './dom';

export interface DebugReadout {
  readonly el: HTMLElement;
  /** Once per rendered frame while the game runs. */
  tick(dt: number): void;
  dispose(): void;
}

const WRITE_INTERVAL = 0.5;

export function createDebugReadout(ctx: GameContext): DebugReadout {
  const el = h('p', { class: 'dbg', attrs: { 'aria-hidden': true } });
  el.hidden = !ctx.performance.visible;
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
      if (!ctx.performance.visible) {
        if (!el.hidden) {
          el.hidden = true;
          clock = WRITE_INTERVAL;
          calls = triangles = worstMs = 0;
        }
        return;
      }
      if (el.hidden) el.hidden = false;
      // What the frame before this one drew, all passes together.
      if (info.render.calls > calls) calls = info.render.calls;
      if (info.render.triangles > triangles) triangles = info.render.triangles;
      const now = ctx.debug ? stats() : null;
      if (now && now.ms > worstMs) worstMs = now.ms;

      clock += dt;
      if (clock < WRITE_INTERVAL) return;
      clock = 0;
      const s = ctx.performance.read();
      const frames = s.samples
        ? `${s.fps.toFixed(0)} FPS · ${s.frameMs.toFixed(1)} ms · 1% low ${s.low1.toFixed(0)} FPS`
        : 'Measuring frame times…';
      const gpu = s.gpuMs === null ? '—' : `${s.gpuMs.toFixed(1)} ms`;
      const timing = `CPU ${s.cpuMs.toFixed(1)} ms · GPU ${gpu} · ${s.limiter}`;
      const draw = `${ctx.canvas.width}×${ctx.canvas.height} · ${calls} calls · ${Math.round(triangles / 1000)}k tris`;
      const stream = now
        ? `\ncells ${now.cells} +${now.waiting} · sites ${now.sites} +${now.sitesWaiting} · bg ${worstMs.toFixed(1)} ms`
        : '';
      el.textContent = `${frames}\n${timing}\n${draw}${stream}`;
      calls = 0;
      triangles = 0;
      worstMs = 0;
    },
    dispose() {
      el.remove();
    },
  };
}

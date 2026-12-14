/**
 * A small stand-in for `ctx.stream`'s cells, for the lab: it builds a set of layers by cell
 * round the rover, nearest first and inside a millisecond budget, and releases the cells that
 * fall behind, by the rules of contract/stream.ts. The plant kit was written against it while
 * the core's stream was being built; it stays as the lab's measuring instrument (it times
 * every step) and as the comparison case. A pack never uses it: a pack registers its layers
 * with `ctx.stream`.
 */
import { STREAM, WORLDS } from '../../../config';
import type { GameContext, StreamBuild, StreamCell, StreamChunk, StreamLayer, WorldId } from '../../../types';
import { hash3 } from './rand';

export interface CellDriverStats {
  /** Cells built now, over all layers, and cells in reach that are not built yet. */
  cells: number;
  waiting: number;
  /** Cells built and released since the start. */
  built: number;
  released: number;
  /** Milliseconds of the longest single build step, of the last frame's building, and of the mean build. */
  worstStep: number;
  lastFrame: number;
  meanStep: number;
  /** Frames in which the cell under the focus, or the one 30 m ahead of the rover, was not built. */
  outrun: number;
}

export interface CellDriver {
  add(layer: StreamLayer): () => void;
  /** Once a frame: release what fell behind, build what came into reach, for at most `budget` milliseconds. */
  update(budget?: number): void;
  /** Build everything in reach now, without a budget: what a curtain is for. */
  warm(): void;
  /** Share of every non-exact layer's distances in force: the quality tier's, unless `pin` set another. */
  readonly reach: number;
  /** Hold the reach at a share (the watchdog's part, for a test); null lets it follow the tier again. */
  pin(share: number | null): void;
  stats(): CellDriverStats;
  dispose(): void;
}

interface Entry {
  layer: StreamLayer;
  /** Built cells by key: the chunk, or null where the layer built nothing. */
  cells: Map<number, StreamChunk | null>;
}

const key = (ix: number, iz: number): number => (ix + 512) * 1024 + (iz + 512);

export function createCellDriver(ctx: GameContext, world: WorldId): CellDriver {
  const def = WORLDS[world];
  const [cx, cz] = def.center;
  const size = STREAM.cell;
  const entries: Entry[] = [];
  const stats: CellDriverStats = { cells: 0, waiting: 0, built: 0, released: 0, worstStep: 0, lastFrame: 0, meanStep: 0, outrun: 0 };
  let stepSum = 0;
  // Candidates of one frame: entry index, cell indices, distance. Reused.
  const want: { entry: number; ix: number; iz: number; distance: number }[] = [];
  let wanted = 0;

  const tier = (): number => {
    const detail = ctx.quality.settings.detail;
    return STREAM.reach[detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0];
  };

  /** Distance from (x, z) to the cell's square; 0 inside it. */
  const cellDistance = (ix: number, iz: number, x: number, z: number): number => {
    const x0 = cx + ix * size;
    const z0 = cz + iz * size;
    const dx = x < x0 ? x0 - x : x > x0 + size ? x - x0 - size : 0;
    const dz = z < z0 ? z0 - z : z > z0 + size ? z - z0 - size : 0;
    return Math.hypot(dx, dz);
  };

  /** A cell that reaches inside the world's radius and holds some ground. */
  const buildable = (ix: number, iz: number): boolean => {
    if (cellDistance(ix, iz, cx, cz) > def.radius) return false;
    const x0 = cx + ix * size;
    const z0 = cz + iz * size;
    for (let j = 0; j <= 2; j++) {
      for (let i = 0; i <= 2; i++) {
        if (ctx.terrain.surfaceAt(x0 + (i * size) / 2, z0 + (j * size) / 2) !== 'void') return true;
      }
    }
    return false;
  };

  const cellOf = (ix: number, iz: number): StreamCell => ({ world, ix, iz, x: cx + ix * size, z: cz + iz * size, size, seed: hash3(def.seed, ix, iz) });

  function finish(build: StreamBuild): StreamChunk | null {
    if (build === null || 'dispose' in build) return build;
    // A generator: the lab runs it to its end at once and times the whole of it.
    for (;;) {
      const step = build.next();
      if (step.done) return step.value;
    }
  }

  function buildCell(entry: Entry, ix: number, iz: number): void {
    const started = performance.now();
    let chunk: StreamChunk | null = null;
    try {
      chunk = finish(entry.layer.build(cellOf(ix, iz)));
    } catch (err) {
      console.error(`[zemanister] layer "${entry.layer.id}" failed to build a cell`, err);
    }
    entry.cells.set(key(ix, iz), chunk);
    const ms = performance.now() - started;
    stats.built++;
    stepSum += ms;
    stats.meanStep = stepSum / stats.built;
    if (ms > stats.worstStep) stats.worstStep = ms;
  }

  function focusOf(out: { x: number; z: number }): void {
    const rover = ctx.rover;
    if (rover && !rover.stowed) {
      out.x = rover.position.x + rover.velocity.x * STREAM.lead;
      out.z = rover.position.z + rover.velocity.z * STREAM.lead;
    } else {
      out.x = ctx.camera.position.x;
      out.z = ctx.camera.position.z;
    }
  }

  const focus = { x: 0, z: 0 };

  function sweep(budget: number): void {
    const started = performance.now();
    focusOf(focus);
    wanted = 0;
    let cells = 0;
    for (let e = 0; e < entries.length; e++) {
      const entry = entries[e];
      const share = entry.layer.exact ? 1 : driver.reach;
      const near = entry.layer.near * share;
      const far = Math.max(entry.layer.far * share, near + size);
      for (const [cell, chunk] of entry.cells) {
        const ix = Math.floor(cell / 1024) - 512;
        const iz = (cell % 1024) - 512;
        if (cellDistance(ix, iz, focus.x, focus.z) > far) {
          chunk?.dispose();
          entry.cells.delete(cell);
          stats.released++;
        }
      }
      const ix0 = Math.floor((focus.x - near - cx) / size);
      const ix1 = Math.floor((focus.x + near - cx) / size);
      const iz0 = Math.floor((focus.z - near - cz) / size);
      const iz1 = Math.floor((focus.z + near - cz) / size);
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          if (entry.cells.has(key(ix, iz))) continue;
          const distance = cellDistance(ix, iz, focus.x, focus.z);
          if (distance >= near || !buildable(ix, iz)) continue;
          const slot = want[wanted] ?? (want[wanted] = { entry: 0, ix: 0, iz: 0, distance: 0 });
          slot.entry = e;
          slot.ix = ix;
          slot.iz = iz;
          slot.distance = distance;
          wanted++;
        }
      }
      cells += entry.cells.size;
    }
    // Nearest first. The list is short and nearly sorted from one frame to the next.
    for (let i = 1; i < wanted; i++) {
      const item = want[i];
      let j = i - 1;
      while (j >= 0 && want[j].distance > item.distance) {
        want[j + 1] = want[j];
        j--;
      }
      want[j + 1] = item;
    }
    let done = 0;
    for (; done < wanted; done++) {
      if (done > 0 && performance.now() - started >= budget) break;
      buildCell(entries[want[done].entry], want[done].ix, want[done].iz);
    }
    stats.cells = cells + done;
    stats.waiting = wanted - done;
    stats.lastFrame = performance.now() - started;

    // The rover must never outrun the world: the cell under it and the one 30 m ahead.
    const rover = ctx.rover;
    if (rover && !rover.stowed && entries.length > 0) {
      const ahead = Math.hypot(rover.forward.x, rover.forward.z) || 1;
      const ax = rover.position.x + (rover.forward.x / ahead) * 30;
      const az = rover.position.z + (rover.forward.z / ahead) * 30;
      for (const entry of entries) {
        const here = key(Math.floor((rover.position.x - cx) / size), Math.floor((rover.position.z - cz) / size));
        const there = key(Math.floor((ax - cx) / size), Math.floor((az - cz) / size));
        const missing = (cell: number): boolean => !entry.cells.has(cell) && buildable(Math.floor(cell / 1024) - 512, (cell % 1024) - 512);
        if (missing(here) || missing(there)) {
          stats.outrun++;
          break;
        }
      }
    }
  }

  let pinned: number | null = null;

  const driver: CellDriver = {
    get reach() {
      return pinned ?? tier();
    },
    pin(share) {
      pinned = share;
    },
    add(layer) {
      const entry: Entry = { layer, cells: new Map() };
      entries.push(entry);
      return () => {
        const at = entries.indexOf(entry);
        if (at >= 0) entries.splice(at, 1);
        for (const chunk of entry.cells.values()) chunk?.dispose();
        entry.cells.clear();
      };
    },
    update(budget = STREAM.budget) {
      sweep(budget);
    },
    warm() {
      sweep(Infinity);
    },
    stats: () => ({ ...stats }),
    dispose() {
      for (const entry of entries) {
        for (const chunk of entry.cells.values()) chunk?.dispose();
        entry.cells.clear();
      }
      entries.length = 0;
    },
  };
  return driver;
}

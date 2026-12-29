/**
 * A rolling eight seconds of chassis poses, sampled at 12 Hz. Two overlapping
 * half-windows pick out fast runs, jumps and boosts. Copy only when a run beats
 * the previous highlight, crosses a placement boundary or the visitor opens the
 * archive. Nothing here records pixels or writes to storage.
 */
import type { GameContext } from '../../types';

export const HZ = 12;
export const STRIDE = 10; // x y z, quaternion, speed, boost, airborne
const FRAMES = 8 * HZ;
const SIZE = FRAMES * STRIDE;
const MIN = 6;

export class Take {
  poses = new Float32Array(SIZE);
  count = 0;
  score = 0;
  world = '';
  get duration() { return Math.max(0, this.count - 1) / HZ; }
}

export function createTakes(ctx: GameContext) {
  const latest = new Take();
  const best = new Take();
  // A mirrored ring keeps every contiguous window available for a single bulk copy.
  const ring = new Float32Array(2 * SIZE);
  const points = new Float32Array(FRAMES);
  let total = 0;
  let next = 0;
  let count = 0;
  let idle = 0;
  let time = 0;
  let boost = false;
  let world = '';
  let bonus = 0;
  let samples = 0;
  function copy(take: Take) {
    const start = (next + FRAMES - count) * STRIDE;
    for (let i = 0; i < count * STRIDE; i++) take.poses[i] = ring[start + i];
    take.count = count;
    take.score = total;
    take.world = world;
  }
  function snapshot() {
    if (count < MIN) return;
    copy(latest);
    if (total > best.score) copy(best);
  }
  function cut() {
    snapshot();
    total = next = count = idle = time = bonus = 0;
  }
  const off = [
    ctx.events.on('rover:boost', (e) => { boost = e.active; }),
    ctx.events.on('activity:finish', () => { bonus += 160; }),
    ctx.events.on('rover:land', (e) => { bonus += Math.min(80, Math.abs(e.speed) * 5); }),
    ctx.events.on('rover:teleport', cut),
    ctx.events.on('rover:respawn', cut),
    ctx.events.on('world:change', cut),
    ctx.events.on('rover:shift', (e) => {
      // Seam crossings move all previous samples into the new coordinate space.
      if (!count || e.by === 'carry') return;
      for (let i = 0; i < count; i++) {
        const p = i * STRIDE;
        ring[p + SIZE] = ring[p] += e.dx;
        ring[p + SIZE + 1] = ring[p + 1] += e.dy;
        ring[p + SIZE + 2] = ring[p + 2] += e.dz;
      }
    }),
  ];
  return {
    best, latest, snapshot,
    get samples() { return samples; },
    update(dt: number) {
      const r = ctx.rover;
      if (!ctx.state.started || ctx.state.paused || ctx.state.cinematic || ctx.flight?.busy || r.stowed || r.held) {
        if (count) cut();
        return;
      }
      time += dt;
      if (time < 1 / HZ) return;
      time %= 1 / HZ;
      const speed = r.velocity.length();
      if (speed < 0.45) {
        if (!count) return;
        if (++idle > HZ) { cut(); return; }
      } else idle = 0;
      if (!count) world = ctx.worlds.current.name;
      const airborne = !r.grounded && !r.swimming && !r.weightless;
      const i = next * STRIDE;
      r.position.toArray(ring, i);
      r.quaternion.toArray(ring, i + 3);
      ring[i + 7] = speed;
      ring[i + 8] = +boost;
      ring[i + 9] = +airborne;
      ring.copyWithin(i + SIZE, i, i + STRIDE);
      if (count === FRAMES) total -= points[next];
      points[next] = Math.min(speed, 50) + (boost ? 8 : 0) + (airborne ? 20 : 0) + bonus;
      bonus = 0;
      total += points[next];
      count = Math.min(count + 1, FRAMES);
      next = (next + 1) % FRAMES;
      samples++;
      if (count >= FRAMES / 2 && next % (FRAMES / 2) === 0 && total > best.score) copy(best);
    },
    dispose() { for (const remove of off) remove(); },
  };
}

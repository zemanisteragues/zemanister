/**
 * The gale: Neptune's weather, installed with the world.
 *
 * THE PUSH. One `RoverPush`: a drag towards the speed of the air where the rover is
 * (air.ts). Upwind the rover makes about 8 m/s, downwind 21, across the pier it crabs, and
 * in the air nothing holds it. Behind the wall, behind a fin and behind the Whistle's shield
 * the air is nearly still.
 *
 * THE GUSTS. Every `GUST.period` seconds, for ever: the Whistle calls, and a second and a
 * half later a front runs down the pier with the gust behind it. The clock is stepped with
 * the physics, so a dash started on the same phase meets the same gusts.
 *
 * WHAT SHOWS. White streaks: a few always, riding the steady gale down the pier and high over
 * the wall and the Lee, and a dense band of them behind a bright bar on the deck for each
 * gust. One instanced mesh in the kit's glow. With reduced motion only the gust's own band is
 * drawn, thinner; it, the bar and the fins' lamps still say where the gust is, because that
 * is the game.
 *
 * WHAT IS HEARD. The bed's own wind is the Lee's; out on the pier this adds to it, and a gust
 * adds more.
 */
import * as THREE from 'three';
import { glow } from '../../../world/materials';
import type { AudioSystem, GameContext, RoverSystem, System } from '../../../types';
import { GALE, GATE, GUST, HEAD, LEE, PIER, WALL } from '../course';
import { exposure, frontZ, gustAt, type GustClock } from './air';

export interface Gale extends System {
  /** The gusts' clock (read it; `callIn` sets it). */
  readonly clock: GustClock;
  /** Start the cycle over so that the Whistle next calls `seconds` from now. */
  callIn(seconds: number): void;
  /** Listen for the Whistle's call. Returns the removal. */
  onCall(listener: () => void): () => void;
  /** What the rover stands in right now: share of the gale, and of the gust, 0 … 1. */
  readonly felt: { exposure: number; gust: number };
  /** For tests: `still` true stops the gusts, with none on the pier. */
  readonly debug: { still: boolean };
}

/** Deterministic 0 … 1 from an integer. */
function hash(n: number): number {
  const s = Math.sin(n * 91.7 + 13.3) * 43758.5453;
  return s - Math.floor(s);
}

/** Speed the steady streaks are drawn at, m/s: faster than the air, so the eye reads them as wind. */
const DRIFT = 34;
/** How far past the pier's sides the streaks fly, and how high. */
const SPAN = PIER.width / 2 + 3;
const CEILING = 6.5;
/** A rover put back after a fall is spared the gusts until it is this far from where it was put, metres. */
const SPARED = 1.5;

export function createGale(ctx: GameContext): Gale {
  const clock: GustClock = { phase: GUST.period * 0.5 };
  const felt = { exposure: 0, gust: 0 };
  const debug = { still: false };
  const listeners: (() => void)[] = [];

  /**
   * Where a fallen rover was put back. Until it has driven off that spot the gusts pass it by:
   * put back at an open edge with its tail to the drop, it would go over again with every gust
   * for as long as it was left standing there. The steady gale its brakes can hold.
   */
  const spared = { on: false, x: 0, z: 0 };
  const offRespawn = ctx.events.on('rover:respawn', () => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || ctx.worlds.current.id !== 'neptune') return;
    spared.on = true;
    spared.x = rover.position.x;
    spared.z = rover.position.z;
  });

  const push = ctx.rover.addPush({
    world: 'neptune',
    grounded: GALE.grounded,
    lever: GALE.lever,
    sample(p, v, out) {
      const k = GALE.k * exposure(p.x, p.z);
      const dx = p.x - spared.x;
      const dz = p.z - spared.z;
      const gust = spared.on && dx * dx + dz * dz < SPARED * SPARED ? 0 : gustAt(clock, p.z);
      out.x = -k * v.x;
      out.z = k * (GALE.speed + GALE.gust * gust - v.z);
    },
  });

  /* ------------------------------------------------------------- streaks */
  const detail = ctx.quality.settings.detail;
  const calm = ctx.reducedMotion;
  // Three kinds in one mesh: the steady gale along the pier, the same gale passing over the
  // wall and high across the Lee (what the visitor sees first, from the ramp), and the band
  // behind a gust's front. The bar on the deck is the last instance.
  const steady = calm ? 0 : Math.max(6, Math.round(22 * detail));
  const over = calm ? 0 : Math.max(5, Math.round(16 * detail));
  const band = Math.max(14, Math.round((calm ? 34 : 64) * detail));
  const loose = steady + over;
  const count = loose + band + 1;
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.InstancedMesh(geometry, glow('#ffffff', 1), count);
  mesh.name = 'neptune-streaks';
  // The instances fly the length of the world: never culled as one, and not the far-cull's to hide.
  mesh.frustumCulled = false;
  mesh.userData.selfCulled = true;
  const from = GUST.from - 6;
  const to = GATE.z - 1;
  /** Over the Lee: from the wall's top out past the yard's far rim. */
  const overFrom = GATE.z - 8;
  const overTo = LEE.z + LEE.radius + 26;
  const lane = new Float32Array(count * 4);
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const high = i >= steady && i < loose;
    lane[i * 4] = (high ? LEE.x : PIER.from[0]) + (hash(i * 3 + 1) * 2 - 1) * (high ? LEE.radius + 4 : SPAN);
    lane[i * 4 + 1] = high ? WALL.height + 2.6 + hash(i * 3 + 2) * 9 : 0.5 + hash(i * 3 + 2) * hash(i * 3 + 7) * CEILING;
    // Loose streaks: where along its run each starts. The band: how far behind the front, crowded towards it.
    lane[i * 4 + 2] = i < loose ? hash(i * 3 + 3) : hash(i * 3 + 3) ** 2.2;
    lane[i * 4 + 3] = high ? 5 + hash(i * 3 + 4) * 6 : i < steady ? 2.5 + hash(i * 3 + 4) * 3 : 5 + hash(i * 3 + 4) * 7;
    mesh.setColorAt(i, tint.setScalar(high ? 0.62 : i < steady ? 0.5 : i === count - 1 ? 1.5 : 0.85 + 0.5 * hash(i * 3 + 5)));
  }
  const matrix = new THREE.Matrix4();
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, hide);
  ctx.scene.add(mesh);

  const place = (i: number, x: number, y: number, z: number, wide: number, tall: number, long: number): void => {
    matrix.makeScale(wide, tall, long);
    matrix.setPosition(x, y, z);
    mesh.setMatrixAt(i, matrix);
  };

  let bandShown = false;
  const draw = (elapsed: number): void => {
    const length = to - from;
    for (let i = 0; i < steady; i++) {
      const z = from + ((lane[i * 4 + 2] * length + elapsed * DRIFT) % length);
      place(i, lane[i * 4], lane[i * 4 + 1], z, 0.05, 0.05, lane[i * 4 + 3]);
    }
    const run = overTo - overFrom;
    for (let i = steady; i < loose; i++) {
      const z = overFrom + ((lane[i * 4 + 2] * run + elapsed * DRIFT) % run);
      place(i, lane[i * 4], lane[i * 4 + 1], z, 0.07, 0.07, lane[i * 4 + 3]);
    }
    const front = frontZ(clock);
    // The band reaches back as far as the gust lasts.
    const reach = GUST.front * GUST.length;
    if (front === null || front - reach > to) {
      if (bandShown) {
        for (let i = loose; i < count; i++) mesh.setMatrixAt(i, hide);
        bandShown = false;
      }
    } else {
      bandShown = true;
      for (let i = loose; i < count - 1; i++) {
        const z = front - lane[i * 4 + 2] * reach;
        if (z < from || z > to) mesh.setMatrixAt(i, hide);
        else place(i, lane[i * 4], lane[i * 4 + 1], z - lane[i * 4 + 3] / 2, 0.09, 0.09, lane[i * 4 + 3]);
      }
      // The front itself, on the deck: a bar as wide as the pier.
      if (front > HEAD.z - HEAD.radius && front < to) place(count - 1, PIER.from[0], 0.07, front, PIER.width, 0.05, 0.7);
      else mesh.setMatrixAt(count - 1, hide);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  /* --------------------------------------------------------------- sound */
  /** The wind loop's options, written every frame: nothing is made per frame. */
  const windTone = { tone: 0 };
  const call = (): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    const audio = ctx.audio as AudioSystem | undefined;
    // Not over a landing: the rover is still inside the rocket.
    if (rover && audio && !rover.stowed && !ctx.state.cinematic) {
      // The Whistle is heard on the pier; behind the wall only faintly.
      const far = Math.max(0, rover.position.z - GATE.z) / 40;
      const volume = 0.75 - 0.6 * Math.min(1, far);
      audio.play('whistle', { volume, rate: 0.42 });
    }
    for (let i = 0; i < listeners.length; i++) listeners[i]();
  };

  return {
    clock,
    felt,
    debug,
    callIn(seconds) {
      clock.phase = GUST.period - Math.max(0, seconds);
    },
    onCall(listener) {
      listeners.push(listener);
      return () => {
        const at = listeners.indexOf(listener);
        if (at >= 0) listeners.splice(at, 1);
      };
    },

    fixedUpdate(dt) {
      if (spared.on) {
        const rover = ctx.rover as RoverSystem | undefined;
        if (!rover || (rover.position.x - spared.x) ** 2 + (rover.position.z - spared.z) ** 2 >= SPARED * SPARED) spared.on = false;
      }
      if (debug.still) {
        clock.phase = 0;
        return;
      }
      clock.phase += dt;
      if (clock.phase >= GUST.period) {
        clock.phase -= GUST.period;
        call();
      }
    },

    update(_dt, elapsed) {
      draw(elapsed);
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover) return;
      const p = rover.position;
      felt.exposure = exposure(p.x, p.z);
      felt.gust = felt.exposure * gustAt(clock, p.z);
      const audio = ctx.audio as AudioSystem | undefined;
      if (audio && !rover.stowed) {
        windTone.tone = 0.3 * felt.exposure + 0.7 * felt.gust;
        audio.loop('wind', Math.min(1, 0.45 * felt.exposure + 0.55 * felt.gust), windTone);
      }
    },

    dispose() {
      push.remove();
      offRespawn();
      listeners.length = 0;
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
    },
  };
}

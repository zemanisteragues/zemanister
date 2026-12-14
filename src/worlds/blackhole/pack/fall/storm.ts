/**
 * What rushes past the rover in the plunge, and what is left of it in the quiet: one instanced
 * mesh of small double pyramids of light, drawn additively (plan.ts `lightMaterial`, each with
 * its own colour: white and pale gold). Bright at the head, dim at the tail, so one drawn out
 * tall is a streak. By their place in the mesh:
 *
 *   motes     a few points that hang round the rover and barely move: all there is in the quiet
 *   streaks   long and thin, far round the rover and fast
 *   fines     short and fine, nearer and slower: the streams of bright particles
 *   dust      pale and dim, close over the hull
 *   sparks    a pool for what a strike on the rover throws off (`strike`): scattered sideways,
 *             then taken by the wind
 *
 * Nothing falls: the rover hangs where it is and all of this streams upward past it, each
 * piece round and round its own stretch of the column. How much of it there is follows
 * `level`: every piece has a level of the storm at which it joins, so the storm thickens and
 * thins a streak at a time. `step` writes six numbers a piece into the one matrix buffer and
 * allocates nothing; with the storm at rest only the motes are drawn.
 */
import * as THREE from 'three';
import { GOLD, PALE_GOLD, WHITE, clamp01, lightMaterial, rng } from './plan';

const TAU = Math.PI * 2;
const MOTES = 44;
/** With no wind a piece is drawn this share of its length (nearly a point); in a wind of 1, all of it. */
const STILL_LENGTH = 0.18;
/** What takes a spark once it is off the hull, m/s² upward at a wind of 1, and how fast it loses its own way sideways. */
const SPARK_LIFT = 95;
const SPARK_DRAG = 3.2;
/** The golden angle: what a piece is turned by about the column's axis each time it has gone round its stretch. */
const TURN_COS = Math.cos(2.399963);
const TURN_SIN = Math.sin(2.399963);

interface Kind {
  count: number;
  /** Metres from the column's axis: nearest, and how much further the furthest is. */
  near: number;
  spread: number;
  /** The stretch each piece goes round, metres, centred on the rover's height. */
  span: number;
  speed: readonly [number, number];
  thick: readonly [number, number];
  /** How much thicker a piece is for every metre from the axis: a far streak as fine as a near one would only shimmer. */
  thicken: number;
  /** How long a piece is: the way it goes in this many seconds (so that, frame after frame, the fast ones still read as lines, not as dashes). */
  trail: readonly [number, number];
  /** The levels of the storm between which the pieces of this kind join. */
  joins: readonly [number, number];
  bright: readonly [number, number];
  /** Share of them that are white; the rest are gold. */
  white: number;
}

export interface Storm {
  readonly mesh: THREE.InstancedMesh;
  /** Pieces in all, for the report. */
  readonly pieces: number;
  /** Before a fall: everything where it starts, no spark alight. */
  reset(): void;
  /**
   * One frame. `level` 0 … 1: how much of the storm there is. `wind` 0 … 1: how fast it goes
   * by. `motes` 0 … 1: how much the motes show. `gain` 0 … 1: how bright all of it is. The
   * column stands on (x, y, z): the well's axis at the rover's height, not the rover, which
   * moves about in it. `dt` is the fall's own (it runs faster in a dive, and so does the
   * storm); `time`: seconds, for the motes' drift, which is slow whatever the wind.
   */
  step(dt: number, time: number, x: number, y: number, z: number, level: number, wind: number, motes: number, gain: number): void;
  /** Something struck the rover at this point: throw `count` sparks off it. */
  strike(x: number, y: number, z: number, count: number): void;
  dispose(): void;
}

/** `detail`: the quality's (0 … 1): fewer pieces on a weaker machine. */
export function makeStorm(detail: number): Storm {
  const random = rng(120089);
  const share = detail >= 0.9 ? 1 : detail >= 0.6 ? 0.65 : 0.4;
  const kinds: readonly Kind[] = [
    // Streaks.
    { count: Math.round(380 * share), near: 3.4, spread: 31, span: 150, speed: [85, 175], thick: [0.022, 0.05], thicken: 0.0022, trail: [0.045, 0.1], joins: [0.04, 0.92], bright: [1.1, 2.6], white: 0.7 },
    // Fines.
    { count: Math.round(1300 * share), near: 1.9, spread: 15, span: 60, speed: [34, 96], thick: [0.012, 0.028], thicken: 0.0012, trail: [0.014, 0.024], joins: [0.02, 0.9], bright: [0.8, 1.9], white: 0.55 },
    // Dust.
    { count: Math.round(520 * share), near: 1.25, spread: 2.5, span: 14, speed: [13, 34], thick: [0.01, 0.02], thicken: 0, trail: [0.014, 0.024], joins: [0.25, 0.95], bright: [0.28, 0.6], white: 0.15 },
  ];
  const streams = kinds.reduce((sum, kind) => sum + kind.count, 0);
  const sparks = Math.round(220 * share);
  const sparkFrom = MOTES + streams;
  const total = sparkFrom + sparks;

  /* ------------------------------------------------------------ geometry */
  // (An octahedron comes with corners of its own for every face: each can have its shade.)
  const geometry = new THREE.OctahedronGeometry(1, 0);
  {
    // The head (up, the way it goes) bright, the tail dim: a comet when it is drawn out.
    const position = geometry.getAttribute('position');
    const shade = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const lit = 0.16 + 0.84 * clamp01(0.5 + 0.9 * position.getY(i));
      shade[i * 3] = shade[i * 3 + 1] = shade[i * 3 + 2] = lit;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    geometry.deleteAttribute('uv');
  }
  const material = lightMaterial();
  const mesh = new THREE.InstancedMesh(geometry, material, total);
  mesh.name = 'fall-storm';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // It is all round the view whenever it is shown.
  mesh.frustumCulled = false;
  mesh.visible = false;
  const matrices = mesh.instanceMatrix.array as Float32Array;
  // Every piece starts as nothing, at the origin: only its scale and its place are ever written.
  matrices.fill(0);
  for (let i = 0; i < total; i++) matrices[i * 16 + 15] = 1;

  /* --------------------------------------------------------------- motes */
  const white = new THREE.Color(WHITE);
  const pale = new THREE.Color(PALE_GOLD);
  const gold = new THREE.Color(GOLD);
  const tint = new THREE.Color();
  const moteAt = new Float32Array(MOTES * 3);
  const moteSize = new Float32Array(MOTES);
  const motePhase = new Float32Array(MOTES);
  for (let i = 0; i < MOTES; i++) {
    // Round the rover, none nearer than three metres: a shell, flattened a little.
    const a = random() * TAU;
    const lift = (random() - 0.5) * 1.5;
    const away = 3.2 + 21 * Math.pow(random(), 1.4);
    const flat = Math.sqrt(Math.max(0, 1 - lift * lift * 0.4));
    moteAt[i * 3] = Math.cos(a) * away * flat;
    moteAt[i * 3 + 1] = lift * away * 0.5;
    moteAt[i * 3 + 2] = Math.sin(a) * away * flat;
    moteSize[i] = 0.03 + random() * 0.045 + away * 0.0016;
    motePhase[i] = random() * TAU;
    mesh.setColorAt(i, tint.copy(random() < 0.5 ? white : pale).multiplyScalar(1.5 + random() * 1.1));
  }

  /* ------------------------------------------------------------- streams */
  const offX = new Float32Array(streams);
  const offZ = new Float32Array(streams);
  const along = new Float32Array(streams);
  const start = new Float32Array(streams);
  const speed = new Float32Array(streams);
  const thick = new Float32Array(streams);
  const length = new Float32Array(streams);
  const joins = new Float32Array(streams);
  const span = new Float32Array(streams);
  {
    let n = 0;
    for (const kind of kinds) {
      for (let k = 0; k < kind.count; k++, n++) {
        const a = random() * TAU;
        const away = kind.near + kind.spread * Math.pow(random(), 0.8);
        offX[n] = Math.cos(a) * away;
        offZ[n] = Math.sin(a) * away;
        span[n] = kind.span;
        start[n] = random() * kind.span;
        speed[n] = kind.speed[0] + random() * (kind.speed[1] - kind.speed[0]);
        thick[n] = kind.thick[0] + random() * (kind.thick[1] - kind.thick[0]) + away * kind.thicken;
        length[n] = speed[n] * (kind.trail[0] + random() * (kind.trail[1] - kind.trail[0]));
        joins[n] = kind.joins[0] + random() * (kind.joins[1] - kind.joins[0]);
        const bright = kind.bright[0] + random() * (kind.bright[1] - kind.bright[0]);
        mesh.setColorAt(MOTES + n, tint.copy(random() < kind.white ? white : random() < 0.5 ? pale : gold).multiplyScalar(bright));
      }
    }
  }

  /* -------------------------------------------------------------- sparks */
  const sparkAt = new Float32Array(sparks * 3);
  const sparkWay = new Float32Array(sparks * 3);
  const sparkAge = new Float32Array(sparks);
  const sparkLife = new Float32Array(sparks);
  for (let i = 0; i < sparks; i++) mesh.setColorAt(sparkFrom + i, tint.copy(random() < 0.6 ? white : pale).multiplyScalar(2.2 + random() * 1.4));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  /** The next spark of the pool to hand out, and how many are alight. */
  let nextSpark = 0;
  let alight = 0;
  /** A generator of its own for what a strike throws: the strewing above stays the same whatever was struck. */
  const chance = rng(120097);

  const reset = (): void => {
    along.set(start);
    sparkLife.fill(0);
    sparkAge.fill(0);
    alight = 0;
    nextSpark = 0;
    for (let i = 0; i < total; i++) {
      const at = i * 16;
      matrices[at] = matrices[at + 5] = matrices[at + 10] = 0;
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = false;
  };

  return {
    mesh,
    pieces: total,
    reset,

    step(dt, time, x, y, z, level, wind, motes, gain) {
      const storm = level > 0.001;
      const shown = gain > 0.004 && (storm || motes > 0.004 || alight > 0);
      mesh.visible = shown;
      if (!shown) return;
      material.opacity = clamp01(gain);

      for (let i = 0; i < MOTES; i++) {
        const at = i * 16;
        // They breathe a little and climb very slowly: the rover is still sinking, barely.
        const size = moteSize[i] * motes * (0.78 + 0.22 * Math.sin(time * 1.7 + motePhase[i]));
        matrices[at] = matrices[at + 5] = matrices[at + 10] = size;
        matrices[at + 12] = x + moteAt[i * 3] + Math.sin(time * 0.23 + motePhase[i]) * 0.35;
        matrices[at + 13] = y + moteAt[i * 3 + 1] + Math.sin(time * 0.17 + motePhase[i] * 2) * 0.3 + time * 0.06;
        matrices[at + 14] = z + moteAt[i * 3 + 2] + Math.cos(time * 0.19 + motePhase[i]) * 0.35;
      }

      if (!storm && alight === 0) {
        // The quiet: the motes alone are drawn.
        mesh.count = MOTES;
        mesh.instanceMatrix.needsUpdate = true;
        return;
      }
      mesh.count = total;

      const drawn = STILL_LENGTH + (1 - STILL_LENGTH) * wind;
      for (let n = 0; n < streams; n++) {
        const at = (MOTES + n) * 16;
        // Each joins the storm at its own level, and is fully there a little above it.
        const there = clamp01((level - joins[n]) * 12);
        if (there <= 0) {
          matrices[at] = matrices[at + 5] = matrices[at + 10] = 0;
          continue;
        }
        const reach = span[n];
        let run = along[n] + speed[n] * wind * dt;
        if (run >= reach) {
          // (However long the frame was: a test may step half a second at once.)
          run -= reach * Math.floor(run / reach);
          // Round again, somewhere else: turned about the axis by the golden angle, so that no piece is seen to come by twice.
          const ox = offX[n];
          offX[n] = ox * TURN_COS - offZ[n] * TURN_SIN;
          offZ[n] = ox * TURN_SIN + offZ[n] * TURN_COS;
        }
        along[n] = run;
        // Out of nothing at the foot of its stretch and into nothing at the top: no piece is seen to start.
        const ends = Math.min(1, run / (reach * 0.12), (reach - run) / (reach * 0.12));
        const width = thick[n] * there * ends;
        matrices[at] = matrices[at + 10] = width;
        matrices[at + 5] = Math.max(width, length[n] * drawn * 0.5 * there);
        matrices[at + 12] = x + offX[n];
        matrices[at + 13] = y - reach / 2 + run;
        matrices[at + 14] = z + offZ[n];
      }

      alight = 0;
      const lift = SPARK_LIFT * wind;
      const drag = Math.exp(-SPARK_DRAG * dt);
      for (let i = 0; i < sparks; i++) {
        const at = (sparkFrom + i) * 16;
        const life = sparkLife[i];
        if (life <= 0) continue;
        const age = sparkAge[i] + dt;
        if (age >= life) {
          sparkLife[i] = 0;
          matrices[at] = matrices[at + 5] = matrices[at + 10] = 0;
          continue;
        }
        sparkAge[i] = age;
        alight++;
        const k = i * 3;
        sparkWay[k] *= drag;
        sparkWay[k + 2] *= drag;
        sparkWay[k + 1] += lift * dt;
        sparkAt[k] += sparkWay[k] * dt;
        sparkAt[k + 1] += sparkWay[k + 1] * dt;
        sparkAt[k + 2] += sparkWay[k + 2] * dt;
        const size = 0.034 * Math.sqrt(1 - age / life);
        matrices[at] = matrices[at + 10] = size;
        // A point while it scatters, a streak once the wind has it.
        matrices[at + 5] = size + Math.abs(sparkWay[k + 1]) * 0.012;
        matrices[at + 12] = sparkAt[k];
        matrices[at + 13] = sparkAt[k + 1];
        matrices[at + 14] = sparkAt[k + 2];
      }
      mesh.instanceMatrix.needsUpdate = true;
    },

    strike(x, y, z, count) {
      for (let n = 0; n < count && sparks > 0; n++) {
        const i = nextSpark;
        nextSpark = (nextSpark + 1) % sparks;
        const k = i * 3;
        const a = chance() * TAU;
        const out = 2.5 + chance() * 8;
        sparkAt[k] = x;
        sparkAt[k + 1] = y;
        sparkAt[k + 2] = z;
        sparkWay[k] = Math.cos(a) * out;
        // Struck from below, it is thrown down and aside before the wind takes it.
        sparkWay[k + 1] = -1 - chance() * 5;
        sparkWay[k + 2] = Math.sin(a) * out;
        sparkAge[i] = 0;
        sparkLife[i] = 0.22 + chance() * 0.4;
      }
      // (Counted again by the next step; until then: at least these.)
      alight = Math.max(alight, 1);
    },

    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

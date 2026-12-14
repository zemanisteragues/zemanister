/**
 * The geysers of the heart: eleven vents that blow and rest, and throw whatever drives onto
 * them. They are this world's weather: seen from the pad, heard across the plain, and at work
 * whether a run is on or not, so they are installed with the world and never sleep.
 *
 *   the vent      a dark throat in the ice with frost flung out round it, flat enough to
 *                 drive over, and a ring of light that tells how hard it is blowing
 *   the plume     a pale column that widens upwards, and lumps of frost riding up it. Its
 *                 height shows its strength: a sinking plume throws less far. It thins
 *                 round the camera, so that a rover inside one can still see where it goes
 *   the throw     inside a plume the rover is carried towards the speed of the gas (through
 *                 the rover's push, never its body), fast at the vent and still at the top.
 *                 It is thrown the way it faces, at the one pace that reaches the next vent
 *   the frost     a ring of it puffs up wherever the rover comes down
 *   the mark      a ring on the ground where a rover that is in the air will come down if
 *                 nothing catches it: what the driver steers onto the next plume
 *
 * WHEN THEY BLOW is data (vents.ts). `arm` sets every vent blowing for a run, `launch` starts
 * the run's own clock at the first throw, `release` gives them back to their idle cycle.
 *
 * Five draw calls for the whole field (the vents' paint, their rings, the columns, the frost,
 * the mark), all with the kit's programs.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { glow, holo } from '../../../world/materials';
import { Sculpt, paintMaterial } from '../../../world/props';
import type { GameContext, RoverPush, System } from '../../../types';
import { CYCLE, PLUME, VENTS } from '../vents';
import { FROST, ICE_DEEP, ICE_SHADE } from './tones';

const WORLD = 'pluto';
const TAU = Math.PI * 2;
/** Height of the rover's centre above the ground while it stands on its wheels. */
const RIDE = 0.87;
/** How hard this world pulls, m/s². */
const GRAVITY = Math.abs(WORLDS.pluto.gravity);
/** The drawn plume: its top at full strength, and its radius at the vent and at the top. */
const TOP = 24;
const WAIST = 1.2;
const CROWN = 4.4;
/** Frost lumps per plume at full detail, and the seconds one takes from the vent to the top. */
const LUMPS = 18;
const RISE_TIME = 2.4;
/** Lumps kept for the frost of landings, and how many one landing throws up. */
const SPARE = 30;
const BURST = 10;
const BURST_TIME = 1.3;
/** A plume weaker than this neither throws nor counts. */
const FAINT = 0.08;
/** Colours of the gas, the ring and the frost. */
const GAS = '#a8d4ff';
const RING = '#c8ecff';

export interface Geysers extends System {
  readonly count: number;
  /** A run begins: every vent rises and keeps blowing. */
  arm(): void;
  /** The first throw of the run: from now each vent rests when its data says. */
  launch(): void;
  /** No run: back to the idle cycle. */
  release(): void;
  /** The vent whose plume has hold of the rover, or -1. */
  readonly holding: number;
  /** How hard a vent blows, 0 … 1. */
  strength(index: number): number;
  /** Called (from the fixed step) each time a plume takes hold of the rover. Returns its removal. */
  onThrow(listener: (vent: number) => void): () => void;
  /** For tests: where the vents are and what they are doing. */
  readonly debug: { vents(): { id: string; x: number; z: number; strength: number }[]; mode(): string; clock(): number; forecast(index: number, seconds: number): number; quiet(on: boolean): void };
}

type Mode = 'idle' | 'armed' | 'run';

/** How hard a vent blows `t` seconds into its cycle: it sinks, lies quiet, rises, then blows. */
function cycle(t: number): number {
  const phase = ((t % CYCLE.period) + CYCLE.period) % CYCLE.period;
  if (phase < CYCLE.sink) return 1 - phase / CYCLE.sink;
  if (phase < CYCLE.sink + CYCLE.quiet) return 0;
  if (phase < CYCLE.sink + CYCLE.quiet + CYCLE.rise) return (phase - CYCLE.sink - CYCLE.quiet) / CYCLE.rise;
  return 1;
}

/** The marks of one vent on the ice, round the origin: the throat, its rim and the frost flung out of it. */
function sculptVent(paint: Sculpt, seed: number): void {
  paint.sector(0, 0.95, 0, TAU, '#1a2740', 0.03);
  paint.lathe([[0.9, 0.02], [1.15, 0.13], [1.5, 0.1], [2.1, 0.03]], 9, ICE_SHADE);
  paint.sector(2.0, 2.5, 0, TAU, FROST, 0.035);
  // Streaks thrown out along the cracks: longer on one side, never the same twice.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + seed * 1.7;
    const reach = 3.4 + 1.6 * Math.abs(Math.sin(seed * 3.1 + i * 2.3));
    const half = 0.1 + 0.05 * Math.abs(Math.sin(seed + i));
    paint.sector(2.4, reach, a - half, a + half, i % 3 === 0 ? ICE_DEEP : FROST, 0.032);
  }
}

export function createGeysers(ctx: GameContext): Geysers {
  const detail = ctx.quality.settings.detail;
  const still = ctx.reducedMotion;
  const count = VENTS.length;
  const lumps = Math.max(6, Math.round(LUMPS * (0.45 + 0.55 * detail)));
  const group = new THREE.Group();
  group.name = 'pluto-geysers';
  // Spread over the whole plain and always in play: neither culling has anything to gain.
  group.userData.selfCulled = true;
  ctx.scene.add(group);

  const ventX = new Float32Array(count);
  const ventY = new Float32Array(count);
  const ventZ = new Float32Array(count);
  const level = new Float32Array(count);
  const drawn = new Float32Array(count).fill(-1);
  VENTS.forEach((vent, i) => {
    ventX[i] = vent.at[0];
    ventZ[i] = vent.at[1];
    ventY[i] = ctx.terrain.heightAt(vent.at[0], vent.at[1]);
  });

  /* ---------------------------------------------------------------- vents */
  const marks = new Sculpt();
  for (let i = 0; i < count; i++) {
    marks.push({ p: [ventX[i], ventY[i], ventZ[i]] });
    sculptVent(marks, i + 1);
    marks.pop();
  }
  const marksGeometry = marks.build();
  // Flat on the ice: pulled towards the eye so that it never fights the ground from afar.
  const marksMaterial = paintMaterial().clone();
  marksMaterial.polygonOffset = true;
  marksMaterial.polygonOffsetFactor = -2;
  marksMaterial.polygonOffsetUnits = -4;
  const marksMesh = new THREE.Mesh(marksGeometry, marksMaterial);
  marksMesh.name = 'pluto-vents';
  marksMesh.receiveShadow = true;
  marksMesh.frustumCulled = false;

  const ringGeometry = new THREE.RingGeometry(0.95, 1.22, 9).rotateX(-Math.PI / 2);
  const rings = new THREE.InstancedMesh(ringGeometry, glow('#ffffff', 1), count);
  rings.name = 'pluto-vent-rings';
  rings.frustumCulled = false;

  /* --------------------------------------------------------------- plumes */
  // A faint veil and, inside it, a narrower and brighter core: one geometry, one draw call.
  const shell = (waist: number, crown: number, gain: number): THREE.BufferGeometry => {
    const geometry = new THREE.CylinderGeometry(crown, waist, 1, 10, 5, true).translate(0, 0.5, 0);
    const at = geometry.getAttribute('position');
    const fade = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      // Brightest low down, gone at the top: the plume has no lid.
      const y = at.getY(i);
      const v = gain * Math.pow(1 - y, 1.4) * (0.4 + 0.6 * Math.min(1, y * 5));
      fade[i * 3] = fade[i * 3 + 1] = fade[i * 3 + 2] = v;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(fade, 3));
    geometry.deleteAttribute('uv');
    return geometry;
  };
  const columnGeometry = new Sculpt().add(shell(WAIST, CROWN, 0.5), null).add(shell(WAIST * 0.45, CROWN * 0.42, 1), null).build();
  const columnMaterial = holo(GAS, 0.26).clone();
  columnMaterial.vertexColors = true;
  const columns = new THREE.InstancedMesh(columnGeometry, columnMaterial, count);
  columns.name = 'pluto-plumes';
  columns.frustumCulled = false;
  columns.renderOrder = 2;

  const lumpGeometry = new THREE.IcosahedronGeometry(1, 0);
  lumpGeometry.deleteAttribute('uv');
  lumpGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(lumpGeometry.getAttribute('position').count * 3).fill(1), 3));
  const total = count * lumps + SPARE;
  const frost = new THREE.InstancedMesh(lumpGeometry, paintMaterial(), total);
  frost.name = 'pluto-frost';
  frost.frustumCulled = false;
  // The mark where an airborne rover will come down: a bright ring inside a dark one, so that
  // it reads on the pale ice and on the dark highland alike. Flat on the ground, pulled
  // towards the eye like the vents' paint.
  const markGeometry = new Sculpt().sector(0, 0.28, 0, TAU, '#fff3d6').sector(1.25, 1.6, 0, TAU, '#fff3d6').sector(1.6, 2.0, 0, TAU, '#141a2c').build();
  const markMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  markMaterial.polygonOffset = true;
  markMaterial.polygonOffsetFactor = -2;
  markMaterial.polygonOffsetUnits = -4;
  const mark = new THREE.Mesh(markGeometry, markMaterial);
  mark.name = 'pluto-landing-mark';
  mark.frustumCulled = false;
  mark.visible = false;
  group.add(marksMesh, rings, columns, frost, mark);

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  const tint = new THREE.Color();
  const ringTint = new THREE.Color(RING);
  const white = new THREE.Color('#ffffff');
  const turn = new THREE.Quaternion();
  // Each lump's own turn, its place round the plume and its start up it: fixed, so nothing is random per frame.
  const lumpTurn: THREE.Quaternion[] = [];
  const lumpAngle = new Float32Array(total);
  const lumpStart = new Float32Array(total);
  const lumpReach = new Float32Array(total);
  const lumpSize = new Float32Array(total);
  /** A fixed 0 … 1 from an index: the same lumps on every visit. */
  const hash = (n: number): number => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < total; i++) {
    lumpTurn.push(new THREE.Quaternion().setFromEuler(new THREE.Euler(i * 1.3, i * 2.1, i * 0.7)));
    lumpAngle[i] = hash(i) * TAU;
    lumpStart[i] = hash(i + 0.5);
    lumpReach[i] = 0.25 + 0.75 * Math.sqrt(hash(i + 0.25));
    lumpSize[i] = 0.6 + 0.8 * hash(i + 0.75);
    frost.setMatrixAt(i, none);
    frost.setColorAt(i, white);
  }
  for (let i = 0; i < count; i++) {
    rings.setMatrixAt(i, matrix.makeTranslation(ventX[i], ventY[i] + 0.07, ventZ[i]));
    rings.setColorAt(i, tint.copy(ringTint).multiplyScalar(0.3));
    columns.setMatrixAt(i, none);
    columns.setColorAt(i, white);
  }

  /* -------------------------------------------------------------- the clock */
  let mode: Mode = 'idle';
  /** Seconds on this world, and seconds since the first throw of the run. */
  let idleClock = 0;
  let runClock = 0;
  /** What moves the lumps: it stands still for a visitor who asked for less motion. */
  let drift = 0;

  /** For tests of the ground alone: every vent lies quiet. */
  let quiet = false;
  const wanted = (index: number): number => {
    if (quiet) return 0;
    if (mode === 'armed') return 1;
    if (mode === 'run') {
      const since = runClock - VENTS[index].rest;
      return since < 0 ? 1 : cycle(since);
    }
    // Idle: the same cycle, the vents spread evenly round it (in an order that keeps neighbours apart).
    return cycle(idleClock + (((index * 4) % count) / count) * CYCLE.period);
  };
  // No vent starts in the middle of a rise.
  for (let i = 0; i < count; i++) level[i] = wanted(i);

  /* --------------------------------------------------------------- the push */
  let holding = -1;
  /** The vent that took hold on the last step, for the listeners; and the step it was last felt on. */
  let thrown = -1;
  let heldFor = 0;
  const listeners: ((vent: number) => void)[] = [];
  const push: RoverPush = {
    world: WORLD,
    sample(p, v, out) {
      let inside = -1;
      for (let i = 0; i < count; i++) {
        const dx = p.x - ventX[i];
        const dz = p.z - ventZ[i];
        const d2 = dx * dx + dz * dz;
        if (d2 > PLUME.radius * PLUME.radius) continue;
        const s = level[i];
        if (s < FAINT) continue;
        const h = p.y - RIDE - ventY[i];
        if (h > PLUME.height * s) continue;
        // The gas slows as it climbs and stops at the plume's top.
        const gas = PLUME.speed * (s - Math.max(0, h) / PLUME.height);
        const lift = PLUME.grip * (gas - v.y);
        if (lift > 0) out.y += lift;
        // The gas throws the rover the way it faces, at its own pace: the path is brought round
        // to the nose, a slow rover up to the speed that reaches the next vent and a fast one
        // down to it, so that every throw is the same whatever the run-up was.
        const f = ctx.rover.forward;
        const flat = Math.hypot(f.x, f.z);
        if (flat > 1e-3) {
          const pace = Math.hypot(v.x, v.z);
          const speed = Math.min(PLUME.carry, Math.max(pace, PLUME.carry * s)) / flat;
          out.x += PLUME.shove * s * (f.x * speed - v.x);
          out.z += PLUME.shove * s * (f.z * speed - v.z);
          if (pace > PLUME.carry) {
            const ease = (PLUME.slow * s * (pace - PLUME.carry)) / pace;
            out.x -= ease * v.x;
            out.z -= ease * v.z;
          }
        }
        inside = i;
        break;
      }
      if (inside >= 0) {
        if (holding !== inside) thrown = inside;
        holding = inside;
        heldFor = 0;
      }
    },
  };
  const pushHandle = ctx.rover.addPush(push);

  /* ---------------------------------------------------------------- frost */
  /** Landing bursts: where, how hard, and how far along each is (1 and over: done). */
  const bursts = Math.floor(SPARE / BURST);
  const burstAt = new Float32Array(bursts * 3);
  const burstSize = new Float32Array(bursts);
  const burstAge = new Float32Array(bursts).fill(1);
  let nextBurst = 0;
  const puff = (x: number, y: number, z: number, size: number): void => {
    burstAt[nextBurst * 3] = x;
    burstAt[nextBurst * 3 + 1] = y;
    burstAt[nextBurst * 3 + 2] = z;
    burstSize[nextBurst] = size;
    burstAge[nextBurst] = 0;
    nextBurst = (nextBurst + 1) % bursts;
  };

  const offs = [
    // Soft landings puff frost: gently for a hop, a wide ring after a throw.
    ctx.events.on('rover:land', ({ speed }) => {
      if (ctx.worlds.current.id !== WORLD || speed < 1.2) return;
      const p = ctx.rover.position;
      puff(p.x, ctx.terrain.heightAt(p.x, p.z), p.z, Math.min(1, 0.35 + speed / 14));
    }),
    // A rover carried round the world (src/contract/edge.ts) takes the frost it has just
    // thrown up with it: a ring still rolling out lies a second's drive behind it at most,
    // in the chase camera's view, and left where it was it would be gone from one frame to
    // the next. The ground is level and bare on both sides there, so it lies as it lay.
    ctx.events.on('rover:shift', ({ dx, dz }) => {
      if (ctx.worlds.current.id !== WORLD) return;
      for (let b = 0; b < bursts; b++) {
        if (burstAge[b] >= 1) continue;
        burstAt[b * 3] += dx;
        burstAt[b * 3 + 2] += dz;
      }
    }),
  ];

  const drawPlume = (index: number): void => {
    const s = level[index];
    const base = index * lumps;
    if (s <= 0.01) {
      if (drawn[index] === 0) return;
      drawn[index] = 0;
      columns.setMatrixAt(index, none);
      for (let k = 0; k < lumps; k++) frost.setMatrixAt(base + k, none);
      return;
    }
    drawn[index] = s;
    const top = TOP * s;
    scale.set(0.55 + 0.45 * s, top, 0.55 + 0.45 * s);
    position.set(ventX[index], ventY[index], ventZ[index]);
    columns.setMatrixAt(index, matrix.compose(position, turn.identity(), scale));
    // Seen from inside, the veil would wash the whole view out: it thins as the camera comes in.
    const eye = ctx.camera.position;
    const off = Math.hypot(eye.x - ventX[index], eye.z - ventZ[index]);
    columns.setColorAt(index, tint.copy(white).multiplyScalar(Math.min(1, Math.max(0.12, (off - 3) / 9))));
    for (let k = 0; k < lumps; k++) {
      const id = base + k;
      const u = (lumpStart[id] + drift / RISE_TIME) % 1;
      // Fast out of the vent, slowing to nothing at the top, spreading as it goes.
      const up = 1 - (1 - u) * (1 - u);
      const out = (0.3 + (CROWN - 0.9) * u * Math.sqrt(u) * (0.55 + 0.45 * s)) * lumpReach[id];
      const angle = lumpAngle[id] + drift * 0.3 * (lumpReach[id] - 0.6);
      const size = Math.sin(Math.PI * Math.min(1, u * 1.08)) * (0.22 + 0.42 * u) * (0.6 + 0.4 * s) * lumpSize[id];
      position.set(ventX[index] + Math.cos(angle) * out, ventY[index] + 0.3 + up * top, ventZ[index] + Math.sin(angle) * out);
      // A lump in front of the lens would fill the screen: those within a few metres of the eye are not drawn.
      const close = position.distanceToSquared(eye) < 36;
      scale.setScalar(close ? 0.001 : Math.max(0.001, size));
      frost.setMatrixAt(id, matrix.compose(position, lumpTurn[id], scale));
    }
  };

  const drawBursts = (dt: number): void => {
    for (let b = 0; b < bursts; b++) {
      const age = burstAge[b];
      const base = count * lumps + b * BURST;
      if (age >= 1) {
        if (age < 2) {
          burstAge[b] = 2;
          for (let k = 0; k < BURST; k++) frost.setMatrixAt(base + k, none);
        }
        continue;
      }
      const next = Math.min(1, age + dt / BURST_TIME);
      burstAge[b] = next;
      const size = burstSize[b];
      // A ring that rolls outwards, lifts a little and is gone. With less motion it only swells and fades.
      const reach = still ? 1.4 : 0.8 + 3.6 * size * (1 - (1 - next) * (1 - next));
      const lift = still ? 0.25 : 0.2 + 1.1 * size * Math.sin(Math.PI * next);
      const lump = (0.13 + 0.2 * size) * Math.sin(Math.PI * Math.min(1, next * 1.05));
      for (let k = 0; k < BURST; k++) {
        const id = base + k;
        const angle = (k / BURST) * TAU + lumpAngle[id];
        position.set(burstAt[b * 3] + Math.cos(angle) * reach, burstAt[b * 3 + 1] + lift, burstAt[b * 3 + 2] + Math.sin(angle) * reach);
        scale.setScalar(Math.max(0.001, lump));
        frost.setMatrixAt(id, matrix.compose(position, lumpTurn[id], scale));
      }
    }
  };

  const system: Geysers = {
    count,
    arm() {
      mode = 'armed';
    },
    launch() {
      if (mode === 'run') return;
      mode = 'run';
      runClock = 0;
    },
    release() {
      if (mode === 'idle') return;
      mode = 'idle';
    },
    get holding() {
      return holding;
    },
    strength: (index) => level[index] ?? 0,
    onThrow(listener) {
      listeners.push(listener);
      return () => {
        const at = listeners.indexOf(listener);
        if (at >= 0) listeners.splice(at, 1);
      };
    },

    fixedUpdate(dt) {
      // The push is sampled by the rover after this: a plume that had hold a step ago and is
      // not felt for a quarter of a second has let go.
      if (holding >= 0) {
        heldFor += dt;
        if (heldFor > 0.25) holding = -1;
      }
      if (thrown >= 0) {
        const vent = thrown;
        thrown = -1;
        // The rover's own hop, lower and longer: the nearest the kit has to a gust taking hold.
        ctx.audio?.play('hop', { rate: 0.6, volume: 0.9 });
        for (let i = 0; i < listeners.length; i++) listeners[i](vent);
      }
    },

    update(dt) {
      idleClock += dt;
      if (mode === 'run') runClock += dt;
      if (!still) drift += dt;
      let loudest = 0;
      const rover = ctx.rover.position;
      for (let i = 0; i < count; i++) {
        // Strength follows the cycle no faster than a plume rises or sinks, so a change of mode never snaps.
        const want = wanted(i);
        const s = level[i];
        level[i] = want > s ? Math.min(want, s + dt / CYCLE.rise) : Math.max(want, s - dt / CYCLE.sink);
        if (level[i] > 0.01 || drawn[i] !== 0) drawPlume(i);
        rings.setColorAt(i, tint.copy(ringTint).multiplyScalar(0.25 + 1.5 * level[i]));
        const near = 1 - Math.hypot(rover.x - ventX[i], rover.z - ventZ[i]) / 48;
        if (near > 0) loudest = Math.max(loudest, near * level[i]);
      }
      drawBursts(dt);
      // The mark: where the rover will come down if nothing catches it, worked out from where
      // it is and how it is moving. Only while it is well off the ground, and never for a
      // rover that is put away.
      const up = rover.y - RIDE - ctx.terrain.heightAt(rover.x, rover.z);
      mark.visible = up > 1.2 && !ctx.rover.stowed;
      if (mark.visible) {
        const v = ctx.rover.velocity;
        const fall = (v.y + Math.sqrt(v.y * v.y + 2 * GRAVITY * up)) / GRAVITY;
        const x = rover.x + v.x * fall;
        const z = rover.z + v.z * fall;
        mark.position.set(x, ctx.terrain.heightAt(x, z) + 0.05, z);
        // It tightens as the ground comes up.
        mark.scale.setScalar(0.8 + Math.min(1, up / 18) * 0.7);
      }
      columns.instanceMatrix.needsUpdate = true;
      if (columns.instanceColor) columns.instanceColor.needsUpdate = true;
      frost.instanceMatrix.needsUpdate = true;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      // The hiss of the nearest plume, through the bed's own wind.
      if (loudest > 0.02) ctx.audio?.loop('wind', Math.min(1, loudest * (holding >= 0 ? 1.4 : 0.9)), { tone: holding >= 0 ? 1 : 0.45 });
    },

    dispose() {
      pushHandle.remove();
      for (const off of offs) off();
      listeners.length = 0;
      group.removeFromParent();
      marksGeometry.dispose();
      marksMaterial.dispose();
      ringGeometry.dispose();
      rings.dispose();
      columnGeometry.dispose();
      columnMaterial.dispose();
      columns.dispose();
      lumpGeometry.dispose();
      frost.dispose();
      markGeometry.dispose();
      markMaterial.dispose();
    },

    debug: {
      vents: () => VENTS.map((vent, i) => ({ id: vent.id, x: ventX[i], z: ventZ[i], strength: level[i] })),
      mode: () => mode,
      clock: () => runClock,
      quiet: (on) => {
        quiet = on;
      },
      // What the cycle will want of a vent `seconds` from now (a run that has not thrown yet: as if it threw now).
      forecast: (index, seconds) => {
        if (mode === 'idle') return cycle(idleClock + seconds + (((index * 4) % count) / count) * CYCLE.period);
        const since = (mode === 'run' ? runClock : 0) + seconds - VENTS[index].rest;
        return since < 0 ? 1 : cycle(since);
      },
    },
  };
  return system;
}

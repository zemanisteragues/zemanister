/**
 * The landing pad and the lane its ramp opens onto.
 *
 * Paint only: a hazard rim, a touchdown cross, a mark for each landing leg, and the scorch the
 * engines have left. All of it lies within three centimetres of the ground and none of it has
 * a collider, because the rocket stands here and the rover drives over all of it.
 *
 * The lights are flush studs just outside the rim and down both edges of the lane (under five
 * centimetres proud, no collider either), drawn as one
 * instanced mesh whose brightness is carried per instance (no real lights). They say what the
 * rocket is doing: a slow breath while the pad waits, a chase while it comes down, steady
 * while it stands here, a flash as it leaves. The same mesh carries the two other blinking
 * lamps of the camp (the mast's beacon and the lamp on the postcard kiosk), so they cost nothing.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { KIT, PAD, SPAWN } from './layout';
import { TAU, type Sculpt, type V3 } from './sculpt';

/** Heights of paint above the ground: later layers lie a hair over earlier ones, never z-fighting. */
export const PAINT_Y = 0.014;
export const PAINT_OVER = 0.02;
export const PAINT_TOP = 0.026;

/** Half the width of the lane between its painted edges. */
export const LANE_HALF = 5;
/** The lane, as z offsets from the pad centre: from just off the pad to the spawn. */
const LANE_FROM = PAD.radius + 1.3;
const LANE_TO = SPAWN.z - PAD.z - 0.6;
/** Its painted edges stop short of the spawn, where the arrows to the roads take over. */
const LINES_TO = LANE_TO - 7.2;

/** Where the feet of the rocket's four legs come down: on the diagonals, this far from the axis. */
const FOOT_RING = 7.4;
/** The four engines, on the same diagonals. */
const ENGINE_RING = 4;

/** Deterministic 0 … 1 from an integer: the scorch must look the same on every visit. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function paintPad(paint: Sculpt, detail: number): void {
  const rich = detail >= 0.6;
  paint.push({ p: [PAD.x, 0, PAD.z] });

  // Rim: a white line, and hazard blocks inside it. The south is left open for the ramp.
  const gap = 0.36;
  paint.arc(PAD.radius - 0.42, PAD.radius - 0.12, Math.PI + gap, Math.PI * 3 - gap, KIT.white, PAINT_Y, 5);
  const blocks = detail >= 0.9 ? 56 : rich ? 40 : 28;
  const pitch = TAU / blocks;
  for (let i = 0; i < blocks; i++) {
    const mid = (i + 0.5) * pitch;
    if (Math.abs(Math.atan2(Math.sin(mid - Math.PI), Math.cos(mid - Math.PI))) < gap) continue;
    paint.arc(PAD.radius - 1.02, PAD.radius - 0.56, mid - pitch * 0.5, mid + pitch * 0.5, i % 2 === 0 ? KIT.amber : KIT.dark, PAINT_Y, 4);
  }

  // Touchdown cross: three arms and, to the south, the way out.
  paint.arc(5.5, 5.72, 0, TAU, KIT.white, PAINT_Y, 6);
  for (const bearing of [0, Math.PI / 2, -Math.PI / 2]) {
    paint.stripe(0, 0, Math.sin(bearing), -Math.cos(bearing), 5.3, 5.6, 0.8, KIT.white, PAINT_Y);
  }
  for (let i = 0; i < 3; i++) {
    // Chevrons pointing down the ramp's side of the pad.
    const z = 6.2 + i * 1.15;
    for (const side of [-1, 1]) {
      paint.flat(
        [
          [0, z + 0.9],
          [side * 1.5, z],
          [side * 1.5, z - 0.5],
          [0, z + 0.4],
        ],
        KIT.amber,
        PAINT_OVER,
      );
    }
  }

  // A ring for each foot.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    paint.push({ p: [Math.sin(a) * FOOT_RING, 0, -Math.cos(a) * FOOT_RING] });
    paint.arc(0.78, 0.98, 0, TAU, KIT.amber, PAINT_OVER, 30);
    paint.arc(0, 0.2, 0, TAU, KIT.white, PAINT_OVER, 60);
    paint.pop();
  }

  // Scorch: burnt over the paint, so it goes on last. A ragged patch under the stack, a
  // blast mark under each engine and streaks thrown outwards between the legs.
  const points = rich ? 22 : 14;
  for (let i = 0; i < points; i++) {
    const a0 = (i / points) * TAU;
    const a1 = ((i + 1) / points) * TAU;
    const r0 = 2.5 + hash(i) * 1.5;
    const r1 = 2.5 + hash((i + 1) % points) * 1.5;
    paint.tri([0, PAINT_TOP, 0], [Math.sin(a1) * r1, PAINT_TOP, -Math.cos(a1) * r1], [Math.sin(a0) * r0, PAINT_TOP, -Math.cos(a0) * r0], KIT.scorch);
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const dx = Math.sin(a);
    const dz = -Math.cos(a);
    paint.push({ p: [dx * ENGINE_RING, 0, dz * ENGINE_RING] });
    paint.arc(0, 1.25, 0, TAU, '#2e1a16', PAINT_TOP + 0.002, 40);
    paint.pop();
    // The plume of each engine runs out along its diagonal, past the foot.
    const reach = 8.6 + hash(i + 40) * 0.9;
    paint.flat(
      [
        [dx * 4.6 - dz * 0.75, dz * 4.6 + dx * 0.75],
        [dx * 4.6 + dz * 0.75, dz * 4.6 - dx * 0.75],
        [dx * reach, dz * reach],
      ],
      KIT.scorch,
      PAINT_TOP,
    );
  }
  const streaks = detail >= 0.9 ? 16 : rich ? 10 : 6;
  for (let i = 0; i < streaks; i++) {
    const a = (i / streaks) * TAU + 0.21 + hash(i + 9) * 0.2;
    const dx = Math.sin(a);
    const dz = -Math.cos(a);
    const from = 3.2;
    const reach = 5.2 + hash(i + 17) * 3.1;
    const w = 0.22 + hash(i + 3) * 0.2;
    paint.flat(
      [
        [dx * from - dz * w, dz * from + dx * w],
        [dx * from + dz * w, dz * from - dx * w],
        [dx * reach, dz * reach],
      ],
      KIT.scorch,
      PAINT_TOP,
    );
  }

  // The lane: two edge lines, and a hazard band where the ramp ends.
  for (const side of [-1, 1]) {
    paint.stripe(0, 0, 0, 1, (LANE_FROM + LINES_TO) / 2, LINES_TO - LANE_FROM, 0.16, KIT.white, PAINT_Y, side * LANE_HALF);
  }
  const bands = 16;
  const bandPitch = (LANE_HALF * 2) / bands;
  for (let i = 0; i < bands; i++) {
    const x = -LANE_HALF + (i + 0.5) * bandPitch;
    paint.flat(
      [
        [x - bandPitch / 2, LANE_FROM - 0.28],
        [x + bandPitch / 2, LANE_FROM - 0.28],
        [x + bandPitch / 2, LANE_FROM + 0.28],
        [x - bandPitch / 2, LANE_FROM + 0.28],
      ],
      i % 2 === 0 ? KIT.amber : KIT.dark,
      PAINT_OVER,
    );
  }
  paint.pop();
}

/* ------------------------------------------------------------------ lights */

export type PadMode = 'waiting' | 'inbound' | 'standing' | 'leaving';

export interface PadLights {
  readonly object: THREE.InstancedMesh;
  /** What the rocket is doing here (see the header). */
  setMode(mode: PadMode): void;
  readonly mode: PadMode;
  /** Run a crest down the lane for `seconds`: 'out' leads away from the ramp, 'home' towards it. */
  lead(way: 'out' | 'home', seconds: number): void;
  /** Flare every stud once. */
  salute(): void;
  /** A burst of quick flashes on the mast's beacon and the kiosk's lamp: something was sent. */
  transmit(): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export interface PadLightSpots {
  /** Top of the comms mast, and the lamp on the postcard kiosk (scene coordinates); null leaves one out. */
  mast: V3 | null;
  kiosk: V3 | null;
}

const _matrix = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _color = new THREE.Color();

/**
 * The studs. Their dark seats are painted into `paint` (flat, like the rest of the pad).
 * `reducedMotion` replaces every chase and flash with a steady level.
 */
export function makePadLights(paint: Sculpt, spots: PadLightSpots, detail: number, reducedMotion: boolean): PadLights {
  const rim = detail >= 0.9 ? 24 : detail >= 0.6 ? 18 : 12;
  const rows = detail >= 0.6 ? 6 : 3;
  const count = rim + rows * 2 + 2;
  const geometry = new THREE.CylinderGeometry(0.15, 0.19, 0.016, 6);
  // Pulled towards the camera a little further than the paint they sit on, which is itself
  // pulled: seen from low and far, their dark seats would otherwise be drawn over them.
  const material = new THREE.MeshBasicMaterial({ toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = 'base-pad-lights';

  let next = 0;
  const place = (x: number, y: number, z: number, across: number, up: number): number => {
    _matrix.compose(_position.set(x, y, z), _quaternion.identity(), _scale.set(across, up, across));
    mesh.setMatrixAt(next, _matrix);
    return next++;
  };
  const seat = (x: number, z: number, radius: number): void => {
    paint.push({ p: [x, 0, z] });
    paint.arc(0, radius, 0, TAU, KIT.dark, PAINT_TOP, 60);
    paint.pop();
  };

  for (let i = 0; i < rim; i++) {
    const a = ((i + 0.5) / rim) * TAU;
    const x = PAD.x + Math.sin(a) * (PAD.radius + 0.5);
    const z = PAD.z - Math.cos(a) * (PAD.radius + 0.5);
    seat(x, z, 0.42);
    place(x, PAINT_TOP + 0.009, z, 1.5, 1);
  }
  const laneFrom = PAD.z + LANE_FROM + 1.2;
  const laneTo = PAD.z + LANE_TO - 0.4;
  for (let row = 0; row < rows; row++) {
    const z = laneFrom + ((laneTo - laneFrom) * row) / Math.max(1, rows - 1);
    for (const side of [-1, 1]) {
      const x = PAD.x + side * (LANE_HALF + 0.42);
      seat(x, z, 0.34);
      place(x, PAINT_TOP + 0.009, z, 1.2, 1);
    }
  }
  const mastIndex = next;
  // The two lamps up on poles are the same stud, drawn taller.
  if (spots.mast) place(spots.mast[0], spots.mast[1], spots.mast[2], 1.5, 16);
  else place(PAD.x, -5, PAD.z, 0.001, 0.001);
  const kioskIndex = next;
  if (spots.kiosk) place(spots.kiosk[0], spots.kiosk[1], spots.kiosk[2], 0.5, 7);
  else place(PAD.x, -5, PAD.z, 0.001, 0.001);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();

  const amber = new THREE.Color(KIT.amber);
  const pale = new THREE.Color('#ffe6bd');
  const white = new THREE.Color('#ffffff');
  const red = new THREE.Color(PALETTE.danger);
  const teal = new THREE.Color(PALETTE.accent2);

  let mode: PadMode = 'waiting';
  let leadWay: 'out' | 'home' = 'out';
  let leadLeft = 0;
  let flare = 0;
  let sending = 0;

  const set = (index: number, tint: THREE.Color, level: number): void => {
    mesh.setColorAt(index, _color.copy(tint).multiplyScalar(level));
  };
  // Every instance needs a colour before the first frame, or the attribute would not exist.
  for (let i = 0; i < count; i++) set(i, amber, 0.6);

  return {
    object: mesh,
    get mode() {
      return mode;
    },
    setMode(nextMode) {
      mode = nextMode;
    },
    lead(way, seconds) {
      leadWay = way;
      leadLeft = seconds;
    },
    salute() {
      flare = 1;
    },
    transmit() {
      sending = 2.4;
    },
    update(dt, elapsed) {
      const still = reducedMotion;
      flare = Math.max(0, flare - dt * 1.4);
      leadLeft = Math.max(0, leadLeft - dt);
      sending = Math.max(0, sending - dt);
      const boost = flare * flare * 1.6;

      for (let i = 0; i < rim; i++) {
        let level: number;
        let tint = amber;
        if (mode === 'standing') {
          level = 1.25;
          tint = pale;
        } else if (mode === 'inbound') {
          // A bright crest runs round the rim, twice a second, over a strong base.
          const phase = (((elapsed * 1.9 - i / rim) % 1) + 1) % 1;
          level = still ? 1.7 : 0.55 + 2.3 * Math.max(0, 1 - phase * 3);
          tint = white;
        } else if (mode === 'leaving') {
          level = still ? 1.7 : Math.sin(elapsed * 9) > 0 ? 2.2 : 0.3;
          tint = white;
        } else {
          level = still ? 0.8 : 0.72 + 0.34 * Math.sin(elapsed * 1.3 - (i / rim) * TAU);
        }
        // Leading home, the crest that runs up the lane ends on the studs either side of the ramp.
        if (leadLeft > 0 && leadWay === 'home' && Math.abs(i + 0.5 - rim / 2) < 2) {
          const phase = (((elapsed * 1.25 - 1 - 1 / rows) % 1) + 1) % 1;
          level = Math.max(level, still ? 1.9 : 0.5 + 2.8 * Math.max(0, 1 - phase * 2.4) * Math.min(1, leadLeft));
          tint = white;
        }
        set(i, tint, level + boost);
      }

      for (let row = 0; row < rows; row++) {
        let level = mode === 'standing' ? 1 : 0.7;
        if (leadLeft > 0 && !still) {
          const along = leadWay === 'out' ? row / rows : 1 - row / rows;
          const phase = (((elapsed * 1.25 - along) % 1) + 1) % 1;
          level = 0.5 + 2.1 * Math.max(0, 1 - phase * 3.2) * Math.min(1, leadLeft);
        } else if (leadLeft > 0) {
          level = 1.5;
        }
        set(rim + row * 2, amber, level + boost);
        set(rim + row * 2 + 1, amber, level + boost);
      }

      // The mast: two short flashes every few seconds, like any tall thing; a flurry while sending.
      const beat = (elapsed % 2.6) / 2.6;
      let beacon = still ? 0.9 + 0.5 * Math.sin(elapsed * 1.2) : beat < 0.05 || (beat > 0.11 && beat < 0.16) ? 2.6 : 0.12;
      let lamp = 0.9;
      if (sending > 0) {
        const quick = still ? 1 : Math.sin(elapsed * 26) > 0 ? 1 : 0;
        beacon = 0.3 + 2.6 * quick;
        lamp = 0.4 + 2.4 * (1 - quick);
      }
      set(mastIndex, red, beacon);
      set(kioskIndex, teal, lamp);

      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

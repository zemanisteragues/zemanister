/**
 * What the hole draws in across the decks: slivers of dust and grit, streaming towards it.
 * They are the pull made visible on the floor itself, where nothing stands that could lean.
 *
 * The decks are far too wide to cover, so the slivers are kept in a window round whoever
 * looks (the rover, or the camera while the rover is put away): one that leaves the window,
 * or has gone over an edge, starts again somewhere in it that has deck under it. Each lies
 * just over the plating and goes straight for the hole's axis, the faster the nearer it is
 * (2.4 m/s at the pad, 5 at the Safe Line, 14 over the last two metres to the disc's inner
 * edge); on the disc it is also carried round with the bands of light, at a little under half
 * their pace. It is drawn stretched along its way, longer the faster it goes: three times as
 * long as it is wide at the pad (a quarter to half a metre), nine times at the edge (0.6 to
 * 1.4 m), where it still covers less ground in a thirtieth of a second (0.47 m) than it is
 * long, so that it reads as one streak and not as a row of dashes. Over the disc's inner
 * edge, or off the rim of any deck, there is nothing under it: it drops, thins out and is
 * gone.
 *
 * Three tints, because the floor here is its own light: warm and pale ones show on the dark
 * plating and on the violet rim of the disc, dark grit on the white-hot middle.
 *
 * One instanced mesh of the kit's glow with a colour each (a program the kit already has).
 * Stepped on the CPU, a few hundred slivers at most; `step` allocates nothing. Nothing about
 * them is solid. A jump of the window (a quick trip, a recall) needs no care: every sliver is
 * then outside it and starts again where the window now is. Nor does their pace: one that
 * leaves starts again at once (in that frame if one of its tries finds deck, in the next if
 * not), so the window is as full at 14 m/s as at 2; only the turnover grows (near the edge a
 * sliver lasts a second or two).
 */
import * as THREE from 'three';
import { mulberry } from '../../../world/life/plants/rand';
import { glow } from '../../../world/materials';
import { COOL, CX, CZ, DISC, LIGHT, PIER, STATION } from './layout';

const TAU = Math.PI * 2;
/** Radius of the window round the focus, metres, and the width of its rim, over which a sliver fades to nothing. */
const WINDOW = 46;
const RIM = 6;
/** Inward speed: `PACE / r` m/s at r metres from the axis, between these two (the slowest beyond 227 m, the fastest inside 35.7 m). */
const PACE = 500;
const SLOWEST = 2.2;
const FASTEST = 14;
/** On the disc they also go round with its bands (disc.ts turns them at 26 / sqrt(r) m/s), at this share of that. */
const ROUND = 0.45 * 26;
/** With nothing under it a sliver falls at this, m/s², and is gone this far down; it thins out on the way. */
const DROP = 12;
const SINK = -9;
/** Height over the plating: from, and the spread above that. */
const LOW = 0.05;
const SPREAD = 0.4;
/** Half the width of a sliver, metres: from, and the spread above that. */
const SIZE = 0.035;
const SIZE_SPREAD = 0.04;
/** Seconds a new sliver takes to show: none is seen to appear. */
const BORN = 0.6;
/** Places tried for a new sliver in one frame. Round a focus with little deck in reach most slivers wait. */
const TRIES = 3;
/** The dark grit: the rock of this world (ground.ts `rockDark`). */
const GRIT = '#140a22';

/** There is deck under (x, z): the disc, the station's platform or the pier. */
function onDecks(x: number, z: number): boolean {
  const r = Math.hypot(x - CX, z - CZ);
  if (r >= DISC.inner && r <= DISC.outer) return true;
  if (Math.hypot(x - STATION.x, z - STATION.z) <= STATION.radius) return true;
  return Math.abs(x - PIER.x) <= PIER.half && z >= PIER.to && z <= PIER.from;
}

export interface Drift {
  readonly mesh: THREE.InstancedMesh;
  /** Slivers in the mesh. */
  readonly count: number;
  /** How many of them the last `step` drew. */
  readonly live: number;
  /**
   * Move every sliver on by `dt` seconds and keep them round the focus (x, z), scene
   * coordinates. `show` scales them all, 0 … 1: for a fade in or out.
   */
  step(dt: number, x: number, z: number, show: number): void;
  dispose(): void;
}

export function makeDrift(count: number): Drift {
  // Seeded: the same dust on every visit. (Only a sliver that starts again draws from it.)
  const random = mulberry(120031);
  /** Per sliver: where it is (scene coordinates), how fast it falls, its size, and its age in seconds (under 0: it waits for a place). */
  const at = new Float32Array(count * 3);
  const drop = new Float32Array(count);
  const size = new Float32Array(count);
  const age = new Float32Array(count).fill(-1);

  const geometry = new THREE.OctahedronGeometry(1, 0);
  const mesh = new THREE.InstancedMesh(geometry, glow('#ffffff', 1), count);
  mesh.name = 'blackhole-drift';
  // They are wherever the rover is and move every frame: no culling test is worth making,
  // and the far-cull has nothing to decide.
  mesh.frustumCulled = false;
  mesh.userData.selfCulled = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Nothing of them until they are first stepped.
  const matrices = mesh.instanceMatrix.array as Float32Array;
  matrices.fill(0);

  // A little over white, so that the light ones glint; the grit is all but black.
  const tints = [new THREE.Color(LIGHT).multiplyScalar(1.5), new THREE.Color(COOL).multiplyScalar(1.2), new THREE.Color(GRIT)];
  for (let i = 0; i < count; i++) {
    size[i] = SIZE + SIZE_SPREAD * random();
    const kind = random();
    mesh.setColorAt(i, tints[kind < 0.55 ? 0 : kind < 0.8 ? 1 : 2]);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  let live = 0;

  const step = (dt: number, fx: number, fz: number, show: number): void => {
    live = 0;
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      const m = i * 16;
      let x = at[o];
      let y = at[o + 1];
      let z = at[o + 2];
      if (age[i] < 0 || (x - fx) * (x - fx) + (z - fz) * (z - fz) > WINDOW * WINDOW || y < SINK) {
        // It starts again: anywhere in the window that has deck under it.
        age[i] = -1;
        for (let n = 0; n < TRIES; n++) {
          const bearing = random() * TAU;
          const out = WINDOW * Math.sqrt(random());
          const nx = fx + Math.cos(bearing) * out;
          const nz = fz + Math.sin(bearing) * out;
          if (!onDecks(nx, nz)) continue;
          x = nx;
          y = LOW + SPREAD * random();
          z = nz;
          drop[i] = 0;
          age[i] = 0;
          break;
        }
        if (age[i] < 0) {
          // No place found this time: not drawn, and tried again on the next frame.
          matrices[m] = matrices[m + 2] = matrices[m + 5] = matrices[m + 8] = matrices[m + 10] = 0;
          continue;
        }
      }

      // Straight for the axis, the faster the nearer.
      const ox = x - CX;
      const oz = z - CZ;
      const r = Math.max(1, Math.hypot(ox, oz));
      const ux = ox / r;
      const uz = oz / r;
      const inward = Math.min(FASTEST, Math.max(SLOWEST, PACE / r));
      let vx = -ux * inward;
      let vz = -uz * inward;
      if (drop[i] > 0 || !onDecks(x, z)) {
        // Over an edge (the disc's inner one, or a deck's rim): it keeps its way and falls. One
        // that has begun to fall is not caught again by a deck it passes under.
        drop[i] += DROP * dt;
        y -= drop[i] * dt;
      } else if (r >= DISC.inner && r <= DISC.outer) {
        // On the disc: round with the bands as well, the way they turn.
        const round = ROUND / Math.sqrt(r);
        vx += uz * round;
        vz -= ux * round;
      }
      x += vx * dt;
      z += vz * dt;
      age[i] += dt;
      at[o] = x;
      at[o + 1] = y;
      at[o + 2] = z;

      const speed = Math.hypot(vx, vz);
      const rim = Math.min(1, Math.max(0, (WINDOW - Math.hypot(x - fx, z - fz)) / RIM));
      let k = size[i] * show * Math.min(1, age[i] / BORN) * rim;
      if (y < 0) k *= Math.max(0, 1 - y / SINK);
      if (k > 0) live++;

      // Turned about the vertical to lie along its way, and stretched along it.
      const cx = vx / speed;
      const cz = vz / speed;
      const long = k * (2 + 0.5 * speed);
      matrices[m] = cx * long;
      matrices[m + 2] = cz * long;
      matrices[m + 5] = k * 0.35;
      matrices[m + 8] = -cz * k;
      matrices[m + 10] = cx * k;
      matrices[m + 12] = x;
      matrices[m + 13] = y;
      matrices[m + 14] = z;
      matrices[m + 15] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    mesh,
    count,
    get live() {
      return live;
    },
    step,
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
    },
  };
}

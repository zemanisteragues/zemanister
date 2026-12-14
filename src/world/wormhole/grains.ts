/**
 * The pull of a mouth made visible: grains streaming off the deck into the glass, and the four
 * lights that mark the way in. (Modelled on what the black hole draws in across its decks,
 * src/worlds/blackhole/pack/drift.ts.)
 *
 * THE GRAINS. Slivers kept in a window round the mouth's middle. Each lies just over the deck
 * and goes straight for the glass, the faster the harder the mouth pulls where it is
 * (`slow + perPull x pull` m/s; on Saturn 3 m/s on the outer band, 7 on the lip and 16 at the
 * glass: reckoned, not driven), drawn stretched along its way. Near the glass it leaves the deck for the ball's own height,
 * thins, and is gone at the glass; then it starts again somewhere in the window that has deck
 * under it. A sliver that crosses the deck's edge beside the lip flies on over the void: it is
 * being taken, not falling.
 *
 * THE LIGHTS ride in the same mesh: four more slivers that stand still, flat on their seats
 * (the seats are painted with the lip, in src/world/wormhole.ts). So the grains and the lights
 * are one draw call, and the lights are lit exactly while the mouth pulls: with a mouth asleep,
 * the amber line is dark.
 *
 * RULES. One instanced mesh of the kit's `glow` with a colour each (a program the kit already
 * has). Stepped on the CPU, ninety slivers at most; `step` allocates nothing. Nothing about
 * them is solid. Whoever owns it hides the mesh, and does not step it, while the mouth sleeps
 * or the rover is far off. With reduced motion the owner asks for a quarter as many at a fifth
 * of the pace.
 *
 * DEBUG: `count` (slivers in the mesh, the lights not counted) and `live` (how many of them
 * the last `step` drew); the mesh is named 'wormhole-grains'.
 */
import * as THREE from 'three';
import { mulberry } from '../life/plants/rand';
import { glow } from '../materials';
import { GRAINS, TAU, clamp01 } from './plan';

/** One of the lights: where its seat stands, the way its bar lies (types.ts heading) and its colour. */
export interface GrainLamp {
  x: number;
  y: number;
  z: number;
  heading: number;
  color: string;
}

export interface GrainSpec {
  /** The mouth's middle and its radius, scene coordinates. */
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Slivers, and the share of their speed they go at (1; less with reduced motion). */
  count: number;
  pace: number;
  /** Their two tints. */
  tints: readonly [string, string];
  lamps: readonly GrainLamp[];
  /** The mouth's pull, m/s², `d` metres from its middle on the level. */
  pull(d: number): number;
  /** There is deck under (x, z). */
  deck(x: number, z: number): boolean;
  seed: number;
}

export interface Grains {
  readonly mesh: THREE.InstancedMesh;
  /** Slivers in the mesh (the lights are not counted). */
  readonly count: number;
  /** How many of them the last `step` drew. */
  readonly live: number;
  /** Move every sliver on by `dt` seconds. `show` scales them all, 0 … 1: for a fade in or out. */
  step(dt: number, show: number): void;
  dispose(): void;
}

/** A light's bar: half its width, half its thickness, half its length, metres (the kit's edge light has a bar 0.12 by 0.6). */
const LAMP = [0.075, 0.018, 0.33] as const;
/** How bright a light is, and a sliver, over its own colour. */
const LAMP_GAIN = 1.7;
const GRAIN_GAIN = 1.4;

export function makeGrains(spec: GrainSpec): Grains {
  const { count, pace, radius } = spec;
  const X = spec.x;
  const Y = spec.y;
  const Z = spec.z;
  // Seeded: the same grains on every visit. (Only a sliver that starts again draws from it.)
  const random = mulberry(spec.seed);
  /** Per sliver: where it is (scene coordinates), its size, and its age in seconds (under 0: it waits for a place). */
  const at = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const age = new Float32Array(count).fill(-1);

  const geometry = new THREE.OctahedronGeometry(1, 0);
  const mesh = new THREE.InstancedMesh(geometry, glow('#ffffff', 1), count + spec.lamps.length);
  mesh.name = 'wormhole-grains';
  // They move every frame within one small window: no culling test is worth making, and the
  // far-cull has nothing to decide (the owner hides the mesh when the rover is far off).
  mesh.frustumCulled = false;
  mesh.userData.selfCulled = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Nothing of them until they are first stepped.
  const matrices = mesh.instanceMatrix.array as Float32Array;
  matrices.fill(0);

  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    size[i] = GRAINS.size + GRAINS.sizeSpread * random();
    mesh.setColorAt(i, tint.set(spec.tints[random() < 0.6 ? 0 : 1]).multiplyScalar(GRAIN_GAIN));
  }
  // The lights: flat on their seats, their long way along the heading. Written once.
  spec.lamps.forEach((lamp, n) => {
    const i = count + n;
    const m = i * 16;
    const cos = Math.cos(lamp.heading);
    const sin = Math.sin(lamp.heading);
    matrices[m] = cos * LAMP[0];
    matrices[m + 2] = -sin * LAMP[0];
    matrices[m + 5] = LAMP[1];
    matrices[m + 8] = sin * LAMP[2];
    matrices[m + 10] = cos * LAMP[2];
    matrices[m + 12] = lamp.x;
    matrices[m + 13] = lamp.y;
    matrices[m + 14] = lamp.z;
    matrices[m + 15] = 1;
    mesh.setColorAt(i, tint.set(lamp.color).multiplyScalar(LAMP_GAIN));
  });
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.instanceMatrix.needsUpdate = true;

  let live = 0;

  const step = (dt: number, show: number): void => {
    live = 0;
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      const m = i * 16;
      let x = at[o];
      let y = at[o + 1];
      let z = at[o + 2];
      if (age[i] < 0) {
        // It starts again: anywhere in the window that is outside the glass and has deck under it.
        for (let n = 0; n < GRAINS.tries; n++) {
          const bearing = random() * TAU;
          const reach = GRAINS.window * Math.sqrt(random());
          const nx = X + Math.cos(bearing) * reach;
          const nz = Z + Math.sin(bearing) * reach;
          if (reach <= radius || !spec.deck(nx, nz)) continue;
          x = nx;
          y = GRAINS.low + GRAINS.spread * random();
          z = nz;
          age[i] = 0;
          break;
        }
        if (age[i] < 0) {
          // No place found this time: not drawn, and tried again on the next frame.
          matrices[m] = matrices[m + 2] = matrices[m + 5] = matrices[m + 8] = matrices[m + 10] = 0;
          continue;
        }
      }

      // Straight for the middle of the glass, the faster the harder it pulls here.
      const dx = X - x;
      const dz = Z - z;
      const d = Math.max(0.01, Math.hypot(dx, dz));
      const ux = dx / d;
      const uz = dz / d;
      const speed = (GRAINS.slow + GRAINS.perPull * spec.pull(d)) * pace;
      const way = speed * dt;
      x += ux * way;
      z += uz * way;
      // Near the glass it leaves the deck for the ball's own height: the steeper the nearer.
      if (d < GRAINS.rise && y < Y) y = Math.min(Y, y + way * 0.9 * clamp01((GRAINS.rise - d) / (GRAINS.rise - radius)));
      age[i] += dt;
      at[o] = x;
      at[o + 1] = y;
      at[o + 2] = z;

      // How far outside the glass it still is: at the glass it is gone.
      const outside = Math.hypot(X - x, Y - y, Z - z) - radius;
      if (outside <= 0) {
        age[i] = -1;
        matrices[m] = matrices[m + 2] = matrices[m + 5] = matrices[m + 8] = matrices[m + 10] = 0;
        continue;
      }
      const k = size[i] * show * Math.min(1, age[i] / GRAINS.born) * clamp01(outside / GRAINS.thin) * clamp01((GRAINS.window - d) / GRAINS.rim);
      if (k > 0) live++;

      // Turned about the vertical to lie along its way, and stretched along it.
      const long = k * (2 + 0.5 * speed);
      matrices[m] = ux * long;
      matrices[m + 2] = uz * long;
      matrices[m + 5] = k * 0.35;
      matrices[m + 8] = -uz * k;
      matrices[m + 10] = ux * k;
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

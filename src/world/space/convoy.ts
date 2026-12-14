/**
 * The near train: a file of flat satellites that passes a ship in open space, close enough to
 * be seen as things and not as points. (The train as points, over the ground of two worlds and
 * as a ring round their globes, is the sky's: world/sky/train.ts. Neither is ever named. What
 * the model is after may stand in a source comment and nowhere else: a string of flat-panel
 * satellites flying in single file soon after they are let go, each with one solar wing.)
 *
 * WHAT IS DRAWN. 24 slabs (12 on the low tier), each a flat body with one wing standing off
 * it, in single file from west to east on a line 400 m south of where the rover was when the
 * pass began and 6 m above it: level with the glass of whichever deck the rover is on. A
 * slab flares as it passes the one point due south of there (the sun's glint: a four-pointed
 * star that swells and goes), one after another. Two instanced draw calls, the slabs and the
 * flares; one with reduced motion, which has no flares. Nothing casts or takes a shadow.
 *
 * THE PASS. `set(run)` is given 0 … 1 by the trip, which has the clock: it is the share of
 * the leg in which the ship leaves the world or comes to it (world/flight: 6 s, 4.5 s on a
 * repeat trip, and less by as much as the helm hurries the trip, up to 2.2 times). Over one
 * pass the file flies 1155 m: its head begins 60 m short of the flare point and its tail
 * ends 60 m past it, so every slab flares once. So it passes at 192 m/s on a first trip, at
 * 257 on a repeat, and at up to 2.2 times that hurried (565 m/s at the most), and a slab is
 * within its flare's reach (16 m either side) for about 0.17 s at 192 m/s and 0.06 s at 565.
 * (Reckoned, not driven. The plan gives 45 m between slabs, 60 m/s and 8 s, has each of the
 * 24 flare as it passes one point, and puts the pass in a leg of 6 s: these do not agree.
 * The spacing and the 24 flares are kept; the time is the leg's and the speed follows.
 * `CONVOY.travel` is the one number to turn: a shorter way is a slower file of which fewer
 * flare, and 360 gives the plan's 60 m/s on a first trip, with seven flaring.) On the low
 * tier the 12 are spread over the same length, so the pass is the same. The file grows in
 * over the first 6% of the pass and out over the last 6%: it does not pop.
 *
 * WHERE. The line is fixed where the pass began and does not follow the rover about its
 * deck: a thing 400 m off must slide past the glass as the rover moves, or it reads as painted
 * on it. A ship that is carried with the rover inside (world/flight: once, in the first step
 * of a burn) takes the line with it: `shift`.
 *
 * RULES. Drawn only while no world is on show: the line runs hundreds of metres past the rim
 * of the world below, where a world's bend would shear it (contract/space.ts). Nothing is
 * built before a ship leaves or comes down on one of the two worlds the train flies by (a
 * pass follows: leaving, the climb is the time it has to link in) or a pass is asked for,
 * whichever is first; a trip that only has one of them in its sky builds nothing. It
 * is compiled (`compileAsDrawn`) before it first shows; `dispose` gives all of it back, and
 * the next trip that wants it builds it again (two small geometries; the programs are the
 * kit's and stay linked). Both materials are the kit's own, shared: none is made or disposed
 * here. Nothing is allocated per frame. It reads `ctx.rover` only when a pass begins, never
 * when it is made.
 *
 * DEBUG: `run`, as `window.__zemanister.systems.flight.debug.space.convoy` (the run, or
 * null).
 */
import * as THREE from 'three';
import { compileAsDrawn } from '../../render/prewarm';
import type { GameContext, QualityTier, WorldId } from '../../types';
import { glow } from '../materials';
import { KIT_COLORS as C, Sculpt, paintMaterial } from '../props';

const CONVOY = {
  /** Slabs in the file, by tier. */
  count: { low: 12, medium: 24, high: 24 } as Readonly<Record<QualityTier, number>>,
  /** Metres from the first slab to the last: 24 of them 45 m apart. */
  length: 23 * 45,
  /** Metres south of the rover's place at the start of a pass, and above it. */
  off: 400,
  rise: 6,
  /** Metres the file flies in one pass: its own length and `lead` at either end. */
  travel: 23 * 45 + 2 * 60,
  /** Metres short of the flare point the head begins. */
  lead: 60,
  /** The share of a pass over which the file grows in, and out again. */
  ends: 0.06,
  /** A slab flares within about this many metres of the point, and its star is this many metres from tip to tip at its most. */
  flare: { reach: 16, size: 18 },
} as const;

/** Height of the middle of a slab's wing over its body, metres (`slabGeometry`): where it glints. */
const WING = 4.8;
/** A ship's carry moves the rover by hundreds of metres; a lift's platform by centimetres a step. Only the first takes the line along. */
const CARRY = 20;
/** The worlds the train flies by: a ship that leaves one of them, or comes to it, will ask for a pass. */
const FLOWN: readonly WorldId[] = ['earth', 'mars'];

export interface Convoy {
  /** A ship is leaving this world's ground or coming down on it: if the train flies by it, build and compile the file now (leaving, that is the whole climb before the pass is asked for). */
  sight(world: WorldId): void;
  /** `run` 0 … 1 of its pass; null: none. The first number after none fixes the line where the rover is. */
  set(run: number | null): void;
  /** The rover was moved by this vector: a ship's carry takes the line with it. */
  shift(dx: number, dy: number, dz: number): void;
  /** Place the file for this frame, or hide it. */
  update(): void;
  readonly run: number | null;
  dispose(): void;
}

/** One satellite, in its own space: a flat body lying level, one wing standing off its back, a foil box under it. One vertex-coloured geometry. */
function slabGeometry(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.box(3.2, 0.24, 1.7, C.hull);
  s.box(2.9, 0.1, 1.4, C.shade, { p: [0, -0.17, 0] });
  s.box(0.5, 0.3, 0.5, C.foil, { p: [0.9, -0.3, 0.3] });
  // The wing: a mast, and one plate of cells that faces north and south, towards whoever looks from the ship.
  s.box(0.14, 0.9, 0.14, C.trimLight, { p: [0, 0.57, 0] });
  s.box(2.7, 7.6, 0.06, C.trim, { p: [0, WING, 0] });
  for (let row = 0; row < 4; row++) s.box(2.74, 0.05, 0.08, C.trimLight, { p: [0, 1.95 + row * 1.9, 0] });
  return s.build();
}

/** The glint: a four-pointed star one metre from tip to tip, flat in its own XY plane (it is turned to the camera every frame). */
function flareGeometry(): THREE.BufferGeometry {
  const waist = 0.035;
  const positions = [0, 0, 0];
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const reach = i % 2 === 0 ? 0.5 : waist;
    positions.push(Math.cos(angle) * reach, Math.sin(angle) * reach, 0);
  }
  const index: number[] = [];
  for (let i = 0; i < 8; i++) index.push(0, 1 + i, 1 + ((i + 1) % 8));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeConvoy(ctx: GameContext): Convoy {
  let group: THREE.Group | null = null;
  let slabs: THREE.InstancedMesh | null = null;
  let flares: THREE.InstancedMesh | null = null;
  let count = 0;
  /** Its programs are linked: it may show. */
  let compiled = false;
  /** Counts builds: a compile that ends after its build was given back says nothing. */
  let serial = 0;
  let run: number | null = null;
  /** Where the pass began: the rover's place then. */
  const anchor = new THREE.Vector3();

  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const level = new THREE.Quaternion();

  /** Build it and have its programs linked, if that is not done or under way. */
  const ready = (): void => {
    if (group) return;
    count = CONVOY.count[ctx.quality.settings.tier];
    group = new THREE.Group();
    group.name = 'space-convoy';
    // At the scene root, and its own to hide: not the far-cull's.
    group.userData.selfCulled = true;
    group.visible = false;
    slabs = new THREE.InstancedMesh(slabGeometry(), paintMaterial(), count);
    slabs.name = 'space-convoy-slabs';
    slabs.castShadow = false;
    slabs.receiveShadow = false;
    // Placed by its instances, far from where its geometry's own bounds say.
    slabs.frustumCulled = false;
    group.add(slabs);
    if (!ctx.reducedMotion) {
      flares = new THREE.InstancedMesh(flareGeometry(), glow('#ffffff', 2.4), count);
      flares.name = 'space-convoy-flares';
      flares.castShadow = false;
      flares.receiveShadow = false;
      flares.frustumCulled = false;
      group.add(flares);
    }
    ctx.scene.add(group);
    compiled = false;
    const build = ++serial;
    void compileAsDrawn(ctx, group).then(() => {
      if (build === serial) compiled = true;
    });
  };

  return {
    sight(world) {
      if (FLOWN.includes(world)) ready();
    },
    set(next) {
      if (next === null || !Number.isFinite(next)) {
        run = null;
        return;
      }
      if (run === null) {
        ready();
        const rover = ctx.rover as GameContext['rover'] | undefined;
        anchor.copy(rover ? rover.position : ctx.camera.position);
      }
      run = Math.min(1, Math.max(0, next));
    },
    shift(dx, dy, dz) {
      if (run === null || Math.hypot(dx, dy, dz) < CARRY) return;
      anchor.x += dx;
      anchor.y += dy;
      anchor.z += dz;
    },
    update() {
      const shown = run !== null && compiled && group !== null && ctx.worlds.shown === null;
      if (group) group.visible = shown;
      if (!shown || run === null || !slabs) return;
      const gap = CONVOY.length / (count - 1);
      const head = -CONVOY.lead + CONVOY.travel * run;
      const grown = THREE.MathUtils.smoothstep(run, 0, CONVOY.ends) * (1 - THREE.MathUtils.smoothstep(run, 1 - CONVOY.ends, 1));
      const y = anchor.y + CONVOY.rise;
      const z = anchor.z + CONVOY.off;
      for (let i = 0; i < count; i++) {
        // Metres east of the flare point, which lies due south of where the pass began.
        const along = head - i * gap;
        place.set(anchor.x + along, y, z);
        slabs.setMatrixAt(i, matrix.compose(place, level, size.setScalar(grown)));
        if (flares) {
          const near = along / CONVOY.flare.reach;
          const flare = Math.exp(-near * near) * grown * CONVOY.flare.size;
          // Off the middle of its wing, just this side of it, turned to the lens.
          place.y += WING * grown;
          place.z -= 1.2;
          flares.setMatrixAt(i, matrix.compose(place, ctx.camera.quaternion, size.setScalar(flare)));
        }
      }
      slabs.instanceMatrix.needsUpdate = true;
      if (flares) flares.instanceMatrix.needsUpdate = true;
    },
    get run() {
      return run;
    },
    dispose() {
      serial++;
      run = null;
      compiled = false;
      if (!group) return;
      group.removeFromParent();
      // The geometries are this module's; the two materials are the kit's, shared.
      slabs?.geometry.dispose();
      slabs?.dispose();
      flares?.geometry.dispose();
      flares?.dispose();
      group = null;
      slabs = null;
      flares = null;
    },
  };
}

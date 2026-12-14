/**
 * The stream's test layer (?streamlab=1), and the pattern for whoever writes a layer.
 * ?streamlab=8 plants eight times as many markers: about what thick planting costs.
 *
 * On the world the rover is on it scatters two things over the free ground:
 *
 *   markers   small cones, drawn only: one pooled instanced mesh, a visual layer
 *   posts     short solid posts: one pooled instanced mesh for the look (a visual layer that
 *             reaches as far as the markers) and a collider each, which exist only in the
 *             touch ring round the rover (an exact layer)
 *
 * THE PATTERN
 *  - Pools and materials are made once, when the layers are made, so their programs compile
 *    with the world. A cell only takes slots and gives them back.
 *  - What stands in a cell comes from `cellRandom(cell, id)` alone: built again, it is the same.
 *    The look and the colliders of the posts are two layers reading ONE list of spots.
 *  - A layer checks the ground itself (`open`): nothing on a road, a pad, a void, lava or water.
 *  - Detail thins the count, never the positions: the first n of the same list.
 *  - A build that is more than a few instances is a generator that yields between pieces. It
 *    takes its slots last, and gives them back in a `finally` block if it is not let finish:
 *    the stream closes the generator of a cell that fell behind half-built.
 */
import * as THREE from 'three';
import { PALETTE, ROCKET, STREAM } from '../../config';
import type { GameContext, StreamCell, StreamChunk, StreamLayer, WorldDef, WorldId } from '../../types';
import { mat } from '../../world/materials';
import { cellRandom } from './cells';
import { createInstancePool, type InstancePool } from './pool';

export interface StreamLab {
  /** What stands now. */
  readonly counts: { readonly markers: number; readonly posts: number; readonly colliders: number };
  /** A number per built cell and layer that changes if anything in the cell does: 'markers:3,-2' -> 1234. */
  fingerprints(): Record<string, number>;
  dispose(): void;
}

/** Markers tried per cell at full detail (times the number given to ?streamlab), and posts per cell. */
const MARKERS = 14;
const POSTS = 3;
/** A cell's markers are placed this many at a time, with a yield between. */
const PIECE = 48;
const POST_RADIUS = 0.22;
const POST_HEIGHT = 1.5;
const VISUAL_NEAR = 150;
const VISUAL_FAR = 200;

interface Planted {
  readonly world: WorldId;
  readonly markers: InstancePool;
  readonly posts: InstancePool;
  readonly remove: (() => void)[];
}

export function createStreamLab(ctx: GameContext): StreamLab {
  const markerGeometry = new THREE.ConeGeometry(0.24, 0.9, 5).translate(0, 0.45, 0);
  const postGeometry = new THREE.CylinderGeometry(POST_RADIUS, POST_RADIUS, POST_HEIGHT, 6).translate(0, POST_HEIGHT / 2, 0);
  const material = mat('#ffffff');
  const tones = [new THREE.Color(PALETTE.accent2), new THREE.Color(PALETTE.accent3)];
  const postTone = new THREE.Color(PALETTE.hull);
  const fingerprints = new Map<string, number>();
  const density = Math.min(40, Math.max(1, Number(ctx.params.get('streamlab')) || 1));
  let colliders = 0;
  let planted: Planted | null = null;

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  /** Free ground: where the shared scatter may put something. */
  const open = (world: WorldDef, x: number, z: number): boolean => {
    if (Math.hypot(x - world.center[0], z - world.center[1]) > world.radius - 2) return false;
    if (Math.hypot(x - world.pad.x, z - world.pad.z) < ROCKET.apron) return false;
    const surface = ctx.terrain.surfaceAt(x, z);
    if (surface === 'void' || surface === 'lava' || surface === 'road' || surface === 'pad') return false;
    return !(ctx.water && ctx.water.levelAt(x, z) > ctx.terrain.heightAt(x, z));
  };

  /** Up to `count` free spots in a cell as [x, z, turn, size, …], always the same ones. */
  const spots = (world: WorldDef, cell: StreamCell, salt: string, count: number): number[] => {
    const random = cellRandom(cell, salt);
    const found: number[] = [];
    for (let i = 0; i < count; i++) {
      const x = cell.x + random() * cell.size;
      const z = cell.z + random() * cell.size;
      const turn = random() * Math.PI * 2;
      const size = 0.7 + random() * 0.7;
      if (open(world, x, z)) found.push(x, z, turn, size);
    }
    return found;
  };

  const place = (x: number, z: number, turn: number, size: number): THREE.Matrix4 => {
    position.set(x, ctx.terrain.heightAt(x, z), z);
    quaternion.setFromAxisAngle(up, turn);
    scale.set(size, size, size);
    return matrix.compose(position, quaternion, scale);
  };

  const print = (list: number[]): number => {
    let h = list.length;
    for (let i = 0; i < list.length; i++) h = (Math.imul(h, 31) + Math.round(list[i] * 100)) | 0;
    return h;
  };

  const plant = (world: WorldDef): Planted => {
    const root = ctx.worlds.root(world.id);
    const markers = createInstancePool(markerGeometry, material, { capacity: 1024 * density, colors: true });
    const posts = createInstancePool(postGeometry, material, { capacity: 256, colors: true });
    markers.mesh.name = 'streamlab:markers';
    posts.mesh.name = 'streamlab:posts';
    markers.mesh.receiveShadow = posts.mesh.receiveShadow = true;
    root.add(markers.mesh, posts.mesh);

    const markerLayer: StreamLayer = {
      id: `lab:${world.id}:markers`,
      world: world.id,
      near: VISUAL_NEAR,
      far: VISUAL_FAR,
      *build(cell): Generator<void, StreamChunk | null, void> {
        // Thinned by detail: the first share of one fixed list.
        const wanted = Math.max(2, Math.round(MARKERS * density * ctx.quality.settings.detail));
        const found = spots(world, cell, 'lab:markers', wanted);
        if (found.length === 0) return null;
        yield;
        // The slots are taken only now: a cell given up before this point holds nothing.
        const tone = tones[(cell.ix + cell.iz) & 1];
        const run = markers.take(found.length / 4);
        let whole = false;
        try {
          for (let i = 0; i < run.count; i++) {
            run.set(i, place(found[i * 4], found[i * 4 + 1], found[i * 4 + 2], found[i * 4 + 3]), tone);
            if (i % PIECE === PIECE - 1) yield;
          }
          whole = true;
        } finally {
          // Given up between two pieces (the stream closed the generator): the slots go back.
          if (!whole) run.free();
        }
        const key = `markers:${cell.ix},${cell.iz}`;
        fingerprints.set(key, print(found));
        return {
          dispose() {
            run.free();
            fingerprints.delete(key);
          },
        };
      },
    };

    const postLayer: StreamLayer = {
      id: `lab:${world.id}:posts`,
      world: world.id,
      near: VISUAL_NEAR,
      far: VISUAL_FAR,
      build(cell) {
        const found = spots(world, cell, 'lab:posts', POSTS);
        if (found.length === 0) return null;
        const run = posts.take(found.length / 4);
        for (let i = 0; i < run.count; i++) run.set(i, place(found[i * 4], found[i * 4 + 1], found[i * 4 + 2], 1), postTone);
        const key = `posts:${cell.ix},${cell.iz}`;
        fingerprints.set(key, print(found));
        return {
          dispose() {
            run.free();
            fingerprints.delete(key);
          },
        };
      },
    };

    // The same spots as `postLayer`, made solid only where the rover can reach them.
    const solidLayer: StreamLayer = {
      id: `lab:${world.id}:posts-solid`,
      world: world.id,
      near: STREAM.touch,
      far: STREAM.touch + STREAM.cell,
      exact: true,
      build(cell) {
        const found = spots(world, cell, 'lab:posts', POSTS);
        if (found.length === 0) return null;
        const made: ReturnType<typeof ctx.physics.addStatic>[] = [];
        for (let i = 0; i < found.length; i += 4) {
          const x = found[i];
          const z = found[i + 1];
          const desc = ctx.rapier.ColliderDesc.cylinder(POST_HEIGHT / 2, POST_RADIUS);
          made.push(ctx.physics.addStatic(desc, { position: { x, y: ctx.terrain.heightAt(x, z) + POST_HEIGHT / 2, z } }));
        }
        colliders += made.length;
        const key = `solid:${cell.ix},${cell.iz}`;
        fingerprints.set(key, print(found));
        return {
          dispose() {
            for (const collider of made) ctx.physics.removeStatic(collider);
            colliders -= made.length;
            fingerprints.delete(key);
          },
        };
      },
    };

    // Exact first: the stream builds exact layers first anyway, this only keeps the list tidy.
    return { world: world.id, markers, posts, remove: [solidLayer, postLayer, markerLayer].map((layer) => ctx.stream.add(layer)) };
  };

  const uproot = (): void => {
    if (!planted) return;
    // Layers first (they hand their slots back), then the pools.
    for (const remove of planted.remove) remove();
    planted.markers.dispose();
    planted.posts.dispose();
    planted = null;
  };

  const replant = (): void => {
    uproot();
    planted = plant(ctx.worlds.current);
  };

  let detail = ctx.quality.settings.detail;
  const off = [
    ctx.events.on('world:change', replant),
    // Detail changes how many stand in a cell: plant again, through the budget.
    ctx.events.on('quality:change', () => {
      if (ctx.quality.settings.detail === detail) return;
      detail = ctx.quality.settings.detail;
      replant();
    }),
  ];
  replant();

  return {
    counts: {
      get markers() {
        return planted ? planted.markers.used : 0;
      },
      get posts() {
        return planted ? planted.posts.used : 0;
      },
      get colliders() {
        return colliders;
      },
    },
    fingerprints: () => Object.fromEntries(fingerprints),
    dispose() {
      for (const stop of off) stop();
      uproot();
      markerGeometry.dispose();
      postGeometry.dispose();
    },
  };
}

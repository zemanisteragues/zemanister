/**
 * What stands in the lava lake: fourteen slabs of crust that float, and three islets of rock
 * that do not.
 *
 * A SLAB is a plate of basalt riding the lava with its top 30 cm clear. It carries the rover,
 * for a while: a second after the wheels touch it it starts to go down, slowly at first; two
 * and a half seconds after the touch it is wholly under, and six seconds later it comes back
 * up. A ring of light at the waterline says where each one is and what it is doing: an ember
 * glow at rest, a quick hot flicker once it has been touched, a faint outline while it is under.
 * This holds whether a run is on or not: the lake is the same lake for everyone.
 *
 * An ISLET is the top of a column that stands on the lake's bed: it never moves, and it
 * carries a teal lamp, the one cold colour on the lake, so that it reads as safe from afar,
 * and two chevrons on its top that point at the next slab: the course doubles back there.
 *
 * Fourteen slabs are two instanced meshes (the plates, the rings) and fourteen bodies the
 * physics moves by position; the islets are one painted mesh and one lit mesh. All of it draws
 * with the kit's own programs.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../../config';
import type { GameContext } from '../../../types';
import { glow } from '../../../world/materials';
import { Sculpt, paintMaterial } from '../../../world/props';
import { ISLET_FREEBOARD, LAKE, SLAB_FREEBOARD, STONES, TONE, type Stone } from './layout';

/** Seconds after the first touch at which a slab starts down, and at which it is wholly under. */
export const SINK = { warn: 1, under: 2.5, back: 6, rise: 0.9 } as const;
/** How far a slab goes down, metres: its top ends this far under where it floated. */
const DEPTH = 1.4;
/** Thickness of a plate, and how far its edge is chamfered. */
const THICK = 1.0;
const CHAMFER = 0.12;
/** Corners of a plate's outline. */
const CORNERS = 7;
const RIDE = 0.87;

export type SlabPhase = 'rest' | 'touched' | 'sinking' | 'under' | 'rising';

export interface StoneField {
  readonly object: THREE.Group;
  /** Height of an islet's top, scene metres. */
  readonly isletTop: number;
  /** Index into STONES of the stone the rover's wheels are on, or -1. */
  readonly under: number;
  phase(index: number): SlabPhase;
  /** Height of a stone's top right now. */
  top(index: number): number;
  /** Bring every slab back to the surface at once (a run begins, or the rover was put back on an islet). */
  raise(): void;
  /** One fixed step: who is stood on, who sinks. */
  step(dt: number): void;
  /** One frame: the plates and their rings follow. */
  draw(dt: number, elapsed: number): void;
  dispose(): void;
}

/** The outline of a plate of radius 1: `CORNERS` points, none quite on the circle. Deterministic. */
function outline(): readonly (readonly [number, number])[] {
  const points: [number, number][] = [];
  for (let i = 0; i < CORNERS; i++) {
    const wobble = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
    const share = wobble - Math.floor(wobble);
    const angle = ((i + 0.3 * (share - 0.5)) / CORNERS) * Math.PI * 2;
    const reach = 0.93 + 0.12 * share;
    points.push([Math.sin(angle) * reach, Math.cos(angle) * reach]);
  }
  return points;
}

/** A plate of radius 1 with its top at y = 0: a top face, a chamfer and a skirt, vertex-coloured. */
function plateGeometry(shape: readonly (readonly [number, number])[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const top = new THREE.Color(TONE.basaltLight);
  const mid = new THREE.Color(TONE.basalt);
  const dark = new THREE.Color(TONE.basaltDark);
  const hot = new THREE.Color(TONE.lava).multiplyScalar(0.55);
  const push = (x: number, y: number, z: number, color: THREE.Color): void => {
    positions.push(x, y, z);
    colors.push(color.r, color.g, color.b);
  };
  const inner = 1 - CHAMFER;
  for (let i = 0; i < shape.length; i++) {
    const [ax, az] = shape[i];
    const [bx, bz] = shape[(i + 1) % shape.length];
    // The top: a fan, paler in the middle where the ash lies.
    push(0, 0, 0, top);
    push(ax * inner, 0, az * inner, mid);
    push(bx * inner, 0, bz * inner, mid);
    // The chamfer.
    push(ax * inner, 0, az * inner, mid);
    push(ax, -CHAMFER, az, dark);
    push(bx, -CHAMFER, bz, dark);
    push(ax * inner, 0, az * inner, mid);
    push(bx, -CHAMFER, bz, dark);
    push(bx * inner, 0, bz * inner, mid);
    // The skirt: dark rock that reddens towards the lava it stands in.
    push(ax, -CHAMFER, az, dark);
    push(ax * 0.9, -THICK, az * 0.9, hot);
    push(bx * 0.9, -THICK, bz * 0.9, hot);
    push(ax, -CHAMFER, az, dark);
    push(bx * 0.9, -THICK, bz * 0.9, hot);
    push(bx, -CHAMFER, bz, dark);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** The ring of light round a plate of radius 1, flat at y = 0. */
function ringGeometry(shape: readonly (readonly [number, number])[]): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 0; i < shape.length; i++) {
    const [ax, az] = shape[i];
    const [bx, bz] = shape[(i + 1) % shape.length];
    const k = 1.11;
    positions.push(ax, 0, az, ax * k, 0, az * k, bx * k, 0, bz * k, ax, 0, az, bx * k, 0, bz * k, bx, 0, bz);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.computeBoundingSphere();
  return geometry;
}

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
// A ring's colours, parsed once: `draw` runs every frame.
const RING_REST = new THREE.Color(TONE.lava);
const RING_TOUCHED = new THREE.Color(TONE.lavaHot);
const RING_SINKING = new THREE.Color('#fff0c0');
const _up = new THREE.Vector3(0, 1, 0);
const _next = { x: 0, y: 0, z: 0 };

/** Build the stones. `breath` is the site's slice point: awaited between the slabs and the islets. */
export async function createStoneField(ctx: GameContext, breath: () => Promise<void>): Promise<StoneField> {
  const R = ctx.rapier;
  const world = ctx.physics.world;
  const still = ctx.reducedMotion;
  const group = new THREE.Group();
  group.name = 'venus-lake-stones';
  ctx.scene.add(group);

  const level = LAKE.level;
  const restY = level + SLAB_FREEBOARD;
  const isletTop = level + ISLET_FREEBOARD;
  const slabs: Stone[] = [];
  /** For every stone: its number among the slabs, or -1 for an islet. */
  const slabOf = new Int8Array(STONES.length).fill(-1);
  STONES.forEach((stone, i) => {
    if (stone.islet) return;
    slabOf[i] = slabs.length;
    slabs.push(stone);
  });
  const count = slabs.length;
  const shape = outline();

  /* ---------------------------------------------------------------- slabs */
  const plate = plateGeometry(shape);
  const ring = ringGeometry(shape);
  const plates = new THREE.InstancedMesh(plate, paintMaterial(), count);
  plates.name = 'venus-slabs';
  plates.castShadow = true;
  plates.receiveShadow = true;
  // The plates move: their bounds are those of the whole lake.
  plates.frustumCulled = false;
  const rings = new THREE.InstancedMesh(ring, glow('#ffffff', 1), count);
  rings.name = 'venus-slab-rings';
  rings.frustumCulled = false;
  group.add(plates, rings);

  const phase = new Uint8Array(count);
  const clock = new Float32Array(count);
  const drop = new Float32Array(count);
  const bodies: RAPIER.RigidBody[] = [];
  const PHASES: readonly SlabPhase[] = ['rest', 'touched', 'sinking', 'under', 'rising'];

  const place = (i: number, bob: number): void => {
    const slab = slabs[i];
    _quaternion.setFromAxisAngle(_up, slab.turn);
    plates.setMatrixAt(i, _matrix.compose(_position.set(slab.x, restY - drop[i] + bob, slab.z), _quaternion, _scale.set(slab.radius, 1, slab.radius)));
    rings.setMatrixAt(i, _matrix.compose(_position.set(slab.x, level + 0.06 + bob, slab.z), _quaternion, _scale.set(slab.radius, 1, slab.radius)));
  };

  slabs.forEach((slab, i) => {
    const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(slab.x, restY, slab.z));
    // The hull of the plate as it is drawn: the rover's wheels find its edge where the eye does.
    const cos = Math.cos(slab.turn);
    const sin = Math.sin(slab.turn);
    const points: number[] = [];
    for (const [sx, sz] of shape) {
      const x = (sx * cos + sz * sin) * slab.radius;
      const z = (-sx * sin + sz * cos) * slab.radius;
      points.push(x * (1 - CHAMFER), 0, z * (1 - CHAMFER), x, -CHAMFER, z, x * 0.9, -THICK, z * 0.9);
    }
    const desc = R.ColliderDesc.convexHull(new Float32Array(points)) ?? R.ColliderDesc.cylinder(THICK / 2, slab.radius * 0.93).setTranslation(0, -THICK / 2, 0);
    world.createCollider(desc.setFriction(1), body);
    bodies.push(body);
    place(i, 0);
    rings.setColorAt(i, RING_REST);
  });
  plates.instanceMatrix.needsUpdate = true;
  rings.instanceMatrix.needsUpdate = true;
  if (rings.instanceColor) rings.instanceColor.needsUpdate = true;

  await breath();

  /* --------------------------------------------------------------- islets */
  const rock = new Sculpt();
  const lamps = new Sculpt();
  const colliders: RAPIER.Collider[] = [];
  const bedY = ctx.terrain.heightAt(STONES[0].x, STONES[0].z);
  STONES.forEach((stone, index) => {
    if (!stone.islet) return;
    const r = stone.radius;
    const bed = Math.min(bedY, ctx.terrain.heightAt(stone.x, stone.z)) - 0.2;
    rock.push({ p: [stone.x, 0, stone.z], r: [0, stone.turn, 0] });
    lamps.push({ p: [stone.x, 0, stone.z], r: [0, stone.turn, 0] });
    // A column that widens towards the bed, a rough shoulder at the waterline, a level top.
    rock.lathe([[r * 1.3, bed], [r * 1.12, level - 0.5], [r * 1.0, isletTop - 0.16], [r * 0.9, isletTop]], 9, TONE.basaltDark);
    rock.lathe([[r * 0.9, isletTop], [r * 0.52, isletTop + 0.02]], 9, TONE.basalt);
    rock.lathe([[r * 0.52, isletTop + 0.02], [0, isletTop + 0.03]], 9, TONE.basaltLight);
    // The lamp: a short post at the rim on the side away from the middle of the lake, outside
    // the hairpin the course makes here, with a cold light. (`stone.turn` turns it there.)
    const lx = -r * 0.84;
    rock.cyl(0.16, 0.24, 0.3, 6, TONE.basalt, { p: [lx, isletTop + 0.15, 0] });
    rock.cyl(0.05, 0.07, 1.9, 6, TONE.basaltLight, { p: [lx, isletTop + 1.25, 0] });
    lamps.cyl(0.2, 0.14, 0.34, 6, '#ffffff', { p: [lx, isletTop + 2.36, 0] });
    lamps.torus(r * 0.9, 0.05, 4, 9, '#ffffff', { p: [0, isletTop + 0.03, 0], r: [Math.PI / 2, 0, Math.PI / 9] });
    rock.pop();
    lamps.pop();
    // Two chevrons on the top that point the way on: the course doubles back at every islet.
    const next = STONES[index + 1];
    if (next) {
      lamps.push({ p: [stone.x, isletTop + 0.06, stone.z], r: [0, Math.atan2(-(next.x - stone.x), -(next.z - stone.z)), 0] });
      for (const at of [0.42, 0.62]) {
        const z = -r * at;
        lamps.tri([-0.9, 0, z], [0.9, 0, z], [0, 0, z - 0.75], '#ffffff');
      }
      lamps.pop();
    }
    colliders.push(
      ctx.physics.addStatic(R.ColliderDesc.cylinder((isletTop - bed) / 2, r * 0.92), { position: { x: stone.x, y: (isletTop + bed) / 2, z: stone.z } }),
      ctx.physics.addStatic(R.ColliderDesc.cylinder(1, 0.12), { position: { x: stone.x - Math.cos(stone.turn) * r * 0.84, y: isletTop + 1, z: stone.z + Math.sin(stone.turn) * r * 0.84 } }),
    );
  });
  await breath();
  const rockGeometry = rock.build();
  const lampGeometry = lamps.build();
  const rocks = new THREE.Mesh(rockGeometry, paintMaterial());
  rocks.name = 'venus-islets';
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  const lights = new THREE.Mesh(lampGeometry, glow(PALETTE.accent2, 1.5));
  lights.name = 'venus-islet-lamps';
  group.add(rocks, lights);

  /* ----------------------------------------------------------------- life */
  let under = -1;

  const setDrop = (i: number, value: number): void => {
    if (drop[i] === value) return;
    drop[i] = value;
    const slab = slabs[i];
    _next.x = slab.x;
    _next.y = restY - value;
    _next.z = slab.z;
    bodies[i].setNextKinematicTranslation(_next);
  };

  return {
    object: group,
    isletTop,
    get under() {
      return under;
    },
    phase: (index) => {
      const i = slabOf[index] ?? -1;
      return i < 0 ? 'rest' : PHASES[phase[i]];
    },
    top(index) {
      const i = slabOf[index] ?? -1;
      return i < 0 ? isletTop : restY - drop[i];
    },
    raise() {
      for (let i = 0; i < count; i++) {
        if (phase[i] === 0) continue;
        // Whatever it was doing, it comes up from where it is.
        clock[i] = phase[i] === 4 ? clock[i] : (1 - drop[i] / DEPTH) * SINK.rise;
        phase[i] = 4;
      }
    },
    step(dt) {
      const rover = ctx.rover;
      // Which stone the wheels are on: the rover's middle over it, its wheels at the height of its top.
      under = -1;
      if (rover && rover.grounded) {
        const p = rover.position;
        const feet = p.y - RIDE;
        for (let i = 0; i < STONES.length; i++) {
          const stone = STONES[i];
          const dx = p.x - stone.x;
          const dz = p.z - stone.z;
          const reach = stone.radius + 0.7;
          if (dx * dx + dz * dz > reach * reach) continue;
          const slab = slabOf[i];
          const top = slab < 0 ? isletTop : restY - drop[slab];
          if (Math.abs(feet - top) < 0.5) {
            under = i;
            if (slab >= 0 && phase[slab] === 0) {
              phase[slab] = 1;
              clock[slab] = 0;
            }
            break;
          }
        }
      }
      for (let i = 0; i < count; i++) {
        const state = phase[i];
        if (state === 0) continue;
        clock[i] += dt;
        if (state === 1) {
          if (clock[i] >= SINK.warn) {
            phase[i] = 2;
            clock[i] = 0;
          }
        } else if (state === 2) {
          // Slowly at first: there is still time to hop off a slab that has started down.
          const share = Math.min(1, clock[i] / (SINK.under - SINK.warn));
          setDrop(i, DEPTH * share * share * share);
          if (share >= 1) {
            phase[i] = 3;
            clock[i] = 0;
          }
        } else if (state === 3) {
          if (clock[i] >= SINK.back) {
            phase[i] = 4;
            clock[i] = 0;
          }
        } else {
          const share = Math.min(1, clock[i] / SINK.rise);
          setDrop(i, DEPTH * (1 - share) * (1 - share));
          if (share >= 1) {
            phase[i] = 0;
            clock[i] = 0;
          }
        }
      }
    },
    draw(_dt, elapsed) {
      const water = ctx.water;
      for (let i = 0; i < count; i++) {
        const slab = slabs[i];
        // They ride the swell as the lava is drawn (a few centimetres).
        const bob = still ? 0 : water.swellAt(slab.x, slab.z);
        place(i, bob);
        const state = phase[i];
        let level2 = 0.75;
        _color.copy(RING_REST);
        if (state === 1) {
          // Touched: the edge flares, faster as the second runs out.
          const beat = still ? 1 : 0.5 + 0.5 * Math.sin(elapsed * (16 + 14 * clock[i]));
          _color.copy(RING_TOUCHED);
          level2 = 1.3 + 1.2 * beat;
        } else if (state === 2) {
          _color.copy(RING_SINKING);
          level2 = 2.4;
        } else if (state === 3) {
          level2 = 0.3;
        } else if (state === 4) {
          level2 = 0.3 + 0.9 * Math.min(1, clock[i] / SINK.rise);
        }
        rings.setColorAt(i, _color.multiplyScalar(level2));
      }
      plates.instanceMatrix.needsUpdate = true;
      rings.instanceMatrix.needsUpdate = true;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    },
    dispose() {
      for (const body of bodies) world.removeRigidBody(body);
      bodies.length = 0;
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      group.removeFromParent();
      plates.dispose();
      rings.dispose();
      plate.dispose();
      ring.dispose();
      rockGeometry.dispose();
      lampGeometry.dispose();
    },
  };
}

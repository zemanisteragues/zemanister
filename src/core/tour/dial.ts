/**
 * The Grand Tour's ring of lights (in the code: the dial): what a tour's clock is started and
 * every world is toured on. One light for each world on a circle of `TOUR.dial.radius` round a
 * hub, flush with the ground at the end of a landing place's lane (`tourMark`, ./route.ts).
 *
 * WHAT IT SHOWS.
 *  - A WORLD LIGHT for every world, in display order clockwise from north, in that world's own
 *    colour: bright once toured, dim until then.
 *  - THE HUB, in the colour of the world it lies on. While that world is awaited and its ring
 *    is awake the hub stands as a COLUMN, 8 m tall, and it and this world's light breathe: a
 *    thing to aim at from the lift, from across the port and from the air. (A ring of flat
 *    discs is 46 px across from 100 m up and lost among the lane's own studs.) Asleep, toured
 *    or done, the hub lies flat: a rover put on the spawn never stands inside a column, and a
 *    ring that does not count looks it.
 *  - FILLER DOTS on an inner circle of 2.1 m: as many as there are worlds on medium, twice
 *    that on high, none on low. (On the lights' own circle they do not fit between the
 *    lights, each 0.91 m across.)
 *  - THE FINISH: the world lights rise 5 m and come down, one after another round the ring,
 *    3 s in all. A light within 3 m of the lens or of the rover stays flat: none flares in the
 *    lens.
 *
 * WHAT IT COSTS. One instanced mesh of the port's own stud (the same geometry, the same glow
 * with the same pull towards the camera), so one draw call and, at a standard port, no new
 * program; nothing is built until a tour is first armed. Instance colours are written only
 * when a level changes (the breath is stepped at 15 Hz), matrices only while the column or the
 * finish moves. `warm()` draws it tiny beside the rover for eight frames, so that its program
 * is linked at the arming and not on the lane.
 *
 * RULES. It is light on the ground: no collider, no shadow, nothing held or moved. It stands
 * at the scene root (`userData.selfCulled`, never frustum-culled: a sphere reckoned flat would
 * cull a column), so whoever owns it says when it is drawn (`show`): never while a ship's trip
 * has the world sunk under it. Nothing is allocated per frame. REDUCED MOTION: no breath (the
 * awaited light and the column are simply brighter), the column stands and lies at once, and
 * at the finish the lights brighten in turn and nothing rises. No count of worlds is written.
 * Its levels, sizes and paces are reckoned, not driven.
 *
 * DEBUG (`window.__zemanister.systems.tour.debug.state().dial`): `world`, `x`, `z`, `visible`,
 * `instances`, `column` (metres the hub stands), `changes` (times its colours were written),
 * `heights` (metres each world light stands, in display order); and `debug.draws.dial`.
 */
import * as THREE from 'three';
import { NO_GROUND, WORLD_IDS, worldById } from '../../config';
import { TOUR } from '../../contract/tour';
import type { GameContext, RoverSystem, WorldId } from '../../types';
import { glow } from '../../world/materials';
import { tourMark } from './route';

const N = WORLD_IDS.length;
/** The port's stud (world/dress/port.ts): top and base radius, height, sides. */
const STUD = { top: 0.15, base: 0.19, height: 0.016, sides: 6 } as const;
/** A world light is the stud this many times across: 0.91 m. */
const LIGHT_ACROSS = 2.4;
/** The hub: times across lying flat and standing, and metres it stands as a column. */
const HUB = { flat: 3, column: 2, tall: 8 } as const;
/** Metres a second the column rises and sinks at. */
const COLUMN_RATE = 30;
/** The filler dots: their circle, metres, and their level. */
const DOTS = { radius: 2.1, level: 0.4 } as const;
/** Light levels, read against the port's 0.6 to 2.6: toured, not toured, the breath's two ends and its beats a second, the steady level in its place under reduced motion, the hub lying flat. */
const LEVEL = { toured: 1.6, waiting: 0.22, low: 0.3, high: 2.2, beat: 2, calm: 1.4, hub: 0.72 } as const;
/** Times a second the breath is stepped. */
const BREATH_HZ = 15;
/** The finish: seconds in all, metres a light rises, seconds each takes, and how near the lens or the rover it stays flat. */
const FINISH = { seconds: 3, rise: 5, each: 1.2, clear: 3 } as const;
/** Frames it is drawn, tiny, beside the rover when a tour is armed. */
const WARM_FRAMES = 8;
const WARM_SCALE = 0.001;
const TAU = Math.PI * 2;

export interface DialView {
  world: WorldId | null;
  x: number;
  z: number;
  visible: boolean;
  instances: number;
  column: number;
  changes: number;
  heights: number[];
}

export interface Dial {
  /** Lay it on `world`'s landing lane, every light flat. */
  place(world: WorldId): void;
  /** Draw it tiny beside the rover for a few frames from now. */
  warm(): void;
  /** One frame of the warming: true while it lasts (nothing else is to be shown meanwhile). */
  warming(): boolean;
  /** Draw it, or not. (Asked to show while it warms, it goes on warming; asked to hide, the warming ends.) */
  show(visible: boolean): void;
  /**
   * The lights' levels. `toured`: one bit a world, in display order. `awaited`: this world is
   * still to tour and its ring awake. `finish`: seconds since a tour finished here, or below 0.
   */
  light(toured: number, awaited: boolean, finish: number, elapsed: number): void;
  /** The column and the finish: what stands, and how tall. */
  stand(awaited: boolean, finish: number, dt: number): void;
  view(): DialView;
  readonly draws: { calls: number; triangles: number };
  dispose(): void;
}

export function createDial(ctx: GameContext): Dial {
  const calm = ctx.reducedMotion;
  const geometry = new THREE.CylinderGeometry(STUD.top, STUD.base, STUD.height, STUD.sides);
  // The port's own: pulled towards the camera a little further than the paint it lies on.
  const material = glow('#ffffff', 1).clone();
  material.polygonOffset = true;
  material.polygonOffsetFactor = -5;
  material.polygonOffsetUnits = -10;
  const capacity = N + 1 + 2 * N;
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'tour-dial';
  mesh.userData.selfCulled = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.count = 0;
  ctx.scene.add(mesh);

  const HUB_AT = N;
  /** Where it lies (the hub's foot), and the lights' places round it. */
  const at = new THREE.Vector3();
  const lightX = new Float32Array(N);
  const lightZ = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const angle = (i / N) * TAU;
    lightX[i] = Math.sin(angle) * TOUR.dial.radius;
    lightZ[i] = -Math.cos(angle) * TOUR.dial.radius;
  }
  /** Each world's colour, and the level every instance was last written at. (Doubles: a level is compared with what was written, and 1.6 kept as a float is not 1.6.) */
  const tints = WORLD_IDS.map((id) => new THREE.Color(worldById(id).words.accent));
  const levels = new Float64Array(capacity).fill(Number.NaN);
  /** Metres each world light and the hub stand, as written. */
  const heights = new Float64Array(N + 1).fill(Number.NaN);
  const stagger = (FINISH.seconds - FINISH.each) / Math.max(1, N - 1);

  let world: WorldId | null = null;
  let here = 0;
  let column = 0;
  let warmLeft = 0;
  let changes = 0;

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const upright = new THREE.Quaternion();
  const color = new THREE.Color();

  /** Write one instance: where it lies, how far across, and how tall it stands (0: flat). */
  const set = (index: number, x: number, z: number, across: number, tall: number): void => {
    position.set(x, tall / 2, z);
    scale.set(across, Math.max(1, tall / STUD.height), across);
    mesh.setMatrixAt(index, matrix.compose(position, upright, scale));
  };

  /** Write one instance's colour if its level differs from what stands there. True when it was written. */
  const tint = (index: number, of: number, level: number): boolean => {
    if (levels[index] === level) return false;
    levels[index] = level;
    mesh.setColorAt(index, color.copy(tints[of]).multiplyScalar(level));
    return true;
  };

  return {
    place(next) {
      world = next;
      here = WORLD_IDS.indexOf(next);
      const mark = tourMark(next);
      const ground = ctx.terrain.heightAt(mark.x, mark.z);
      // A landing place's disc is level at 0 on every world; where the ground does not answer yet, that.
      at.set(mark.x, (ground > NO_GROUND + 1 ? ground : 0) + TOUR.dial.lift, mark.z);
      if (warmLeft === 0) mesh.position.copy(at);
      const detail = ctx.quality.settings.detail;
      const dots = detail >= 0.9 ? 2 * N : detail >= 0.6 ? N : 0;
      mesh.count = N + 1 + dots;
      for (let i = 0; i < N; i++) set(i, lightX[i], lightZ[i], LIGHT_ACROSS, 0);
      set(HUB_AT, 0, 0, HUB.flat, 0);
      for (let i = 0; i < dots; i++) {
        const angle = ((i + 0.5) / dots) * TAU;
        set(HUB_AT + 1 + i, Math.sin(angle) * DOTS.radius, -Math.cos(angle) * DOTS.radius, 1, 0);
      }
      mesh.instanceMatrix.needsUpdate = true;
      heights.fill(0);
      column = 0;
      // Every colour is written afresh, and now: the hub and the dots wear this world's, and an
      // instance with no colour before its first draw would have its program linked without one.
      levels.fill(Number.NaN);
      for (let i = 0; i < N; i++) tint(i, i, LEVEL.waiting);
      tint(HUB_AT, here, LEVEL.hub);
      for (let i = HUB_AT + 1; i < mesh.count; i++) tint(i, here, DOTS.level);
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },

    warm() {
      warmLeft = WARM_FRAMES;
      mesh.scale.setScalar(WARM_SCALE);
      mesh.visible = true;
    },

    warming() {
      if (warmLeft === 0) return false;
      if (--warmLeft === 0) {
        mesh.scale.setScalar(1);
        mesh.position.copy(at);
        mesh.visible = false;
        return false;
      }
      const rover = ctx.rover as RoverSystem | undefined;
      if (rover) mesh.position.copy(rover.position);
      return true;
    },

    show(visible) {
      if (warmLeft > 0) {
        if (visible) return;
        // Put away while it warms (the tour was called off within its first frames): the warming ends here.
        warmLeft = 0;
        mesh.scale.setScalar(1);
        mesh.position.copy(at);
      }
      mesh.visible = visible;
    },

    light(toured, awaited, finish, elapsed) {
      if (world === null) return;
      const tick = Math.floor(elapsed * BREATH_HZ);
      const breath = calm ? LEVEL.calm : LEVEL.low + (LEVEL.high - LEVEL.low) * (0.5 + 0.5 * Math.sin((tick / BREATH_HZ) * TAU * LEVEL.beat));
      let written = false;
      for (let i = 0; i < N; i++) {
        let level: number = LEVEL.waiting;
        if ((toured & (1 << i)) !== 0) {
          // Reduced motion: at the finish each light brightens in its turn instead of rising.
          const turn = finish - i * stagger;
          level = calm && finish >= 0 && turn > 0 && turn < FINISH.each ? LEVEL.high : LEVEL.toured;
        } else if (i === here && awaited) level = breath;
        if (tint(i, i, level)) written = true;
      }
      if (tint(HUB_AT, here, awaited ? breath : LEVEL.hub)) written = true;
      for (let i = HUB_AT + 1; i < mesh.count; i++) if (tint(i, here, DOTS.level)) written = true;
      if (!written) return;
      changes++;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },

    stand(awaited, finish, dt) {
      if (world === null) return;
      let written = false;
      const goal = awaited ? HUB.tall : 0;
      if (column !== goal) column = calm ? goal : column < goal ? Math.min(goal, column + COLUMN_RATE * dt) : Math.max(goal, column - COLUMN_RATE * dt);
      if (heights[HUB_AT] !== column) {
        heights[HUB_AT] = column;
        // Between flat and standing it is a column already: it narrows as it leaves the ground.
        set(HUB_AT, 0, 0, column > 0 ? HUB.column : HUB.flat, column);
        written = true;
      }
      const rising = finish >= 0 && finish < FINISH.seconds && !calm;
      const rover = ctx.rover as RoverSystem | undefined;
      const lens = ctx.camera.position;
      for (let i = 0; i < N; i++) {
        let tall = 0;
        if (rising) {
          const turn = (finish - i * stagger) / FINISH.each;
          if (turn > 0 && turn < 1) {
            const x = at.x + lightX[i];
            const z = at.z + lightZ[i];
            const nearLens = Math.hypot(lens.x - x, lens.y - at.y, lens.z - z) < FINISH.clear;
            const nearRover = rover !== undefined && Math.hypot(rover.position.x - x, rover.position.z - z) < FINISH.clear;
            if (!nearLens && !nearRover) tall = FINISH.rise * Math.sin(Math.PI * turn);
          }
        }
        if (heights[i] === tall) continue;
        heights[i] = tall;
        set(i, lightX[i], lightZ[i], LIGHT_ACROSS, tall);
        written = true;
      }
      if (written) mesh.instanceMatrix.needsUpdate = true;
    },

    view() {
      return {
        world,
        x: at.x,
        z: at.z,
        visible: mesh.visible && warmLeft === 0,
        instances: mesh.count,
        column,
        changes,
        heights: Array.from(heights.subarray(0, N)),
      };
    },

    get draws() {
      return { calls: 1, triangles: mesh.count * ((geometry.index?.count ?? 0) / 3) };
    },

    dispose() {
      ctx.scene.remove(mesh);
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

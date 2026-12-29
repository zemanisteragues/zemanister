/**
 * The rocks of Mars: rust-coloured, and laid out the other way round from the moon's. There
 * the rocks keep the roads company; here the plain is nearly bare and the rock gathers where
 * it would have fallen: under the rim wall and in the scree at the foot of the mesa.
 *
 *  - rock gardens: arcs of boulders on the lips of the craters a road passes, open towards the base.
 *  - piles and boulders with the kit's colliders, a rover's width apart, well back from every road.
 *  - several hundred pebbles with no collider, only drawn near the camera; paler, rounder ones
 *    lie in the dry river bed.
 *  - a few loose standing stones beside the dressed roads, for the rover to knock away.
 *
 * Each layer is one seeded stream. Ground that belongs to a place (the fence) is taken out
 * AFTER a stone has been drawn from its stream: the stone is counted and left out, so a place
 * that grows or moves never shifts the rest of the field.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { makeRock, type PropMeta, type PropSet } from '../../props';
import { rockMaterial } from '../../rockSurface';
import { createNoise2D } from '../../terrain/noise';
import type { DynamicHandle, GameContext } from '../../../types';
import { createRubble } from '../../scatter/rubble';
import { Bin, TAU, ZONE_MARGIN, createRandom, groundQuaternion, instanced, meshesOf, range, settlementGap, type Random, type Site } from '../../scatter/shared';
import { PILE_REACH, type Stones } from '../../scatter/stones';
import { sampleTrack, type Track } from '../../scatter/wayfinding';
import type { Fence } from './fence';

const SEED = 41727;
/** Clear ground kept between two obstacles (or an obstacle and a claim) so the rover always fits through. */
const PASSAGE = 5;
/** Tried at full detail, the ones that fall on a place's ground included (about a third do). */
const PILES = 12;
const BOULDER_GROUPS = 84;
/** Groups tried in the scree ring of each mesa: it starts this far beyond the cliff foot and is this deep. */
const SCREE = 30;
const SCREE_FROM = 12;
const GARDENS = 6;
const RUBBLE = 1500;
/** Metres from the painted edge of any road to the nearest boulder, and to the nearest pile. */
const ROAD_BERTH = 7;
const PILE_BERTH = 10;
/** Share of candidates kept on the open plain; under the rim and in the scree every one is. */
const PLAIN = 0.13;
/** The rock thickens over this many metres up to the rim wall, and thins over this many out from a mesa's fence. */
const RIM_BAND = 46;
const SCREE_BAND = 26;
const SMALL_MAX = 0.3;
/** Loose stones stand upright and narrow, so the rover's bumper knocks them away instead of riding over them. */
const LOOSE_HEIGHT = [0.8, 1.05] as const;
const LOOSE_WIDTH = [0.3, 0.4] as const;
const LOOSE_BERTH = 3.2;
/** A loose stone counts as in view within this many metres of the picture's edge: itself, and the shadow it throws. */
const LOOSE_REACH = 4;
/** They cast shadows while one is this near the camera: the sun's shadow box, as for the sector batches. */
const LOOSE_SHADOW = 115;
const BOULDER_MIN = 0.9;

/** Scratch for `update`: the camera's view, and one stone with its reach. */
const viewFrustum = new THREE.Frustum();
const viewMatrix = new THREE.Matrix4();
const viewSphere = new THREE.Sphere();

const GROUND = WORLDS.mars.ground;
const TONES = { base: GROUND.rock, dark: GROUND.rockDark, dust: GROUND.groundLight } as const;

/** A pebble: a 20-face solid carrying only its shading, so each instance's tint is its colour. */
function pebbleGeometry(seed: number): THREE.BufferGeometry {
  const random = createRandom(seed * 977 + 11);
  const source = new THREE.IcosahedronGeometry(1, 0);
  const position = source.getAttribute('position') as THREE.BufferAttribute;
  const sx = 0.85 + random() * 0.45;
  const sy = 0.5 + random() * 0.25;
  const sz = 0.85 + random() * 0.45;
  const phase = random() * 31;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    // Keyed on the corner itself, so the copies of a shared corner move together.
    const h = Math.sin(Math.round(point.x * 90) * 0.171 + Math.round(point.y * 90) * 0.613 + Math.round(point.z * 90) * 0.419 + phase) * 15731.743;
    point.multiplyScalar(0.82 + (h - Math.floor(h)) * 0.36);
    position.setXYZ(i, point.x * sx, Math.max(point.y * sy, -0.18) + 0.15, point.z * sz);
  }
  source.computeVertexNormals();
  const normal = source.getAttribute('normal');
  const colors = new Float32Array(position.count * 3);
  for (let face = 0; face < position.count; face += 3) {
    const up = normal.getY(face);
    // Dark underneath, dusted pale on top.
    const shade = (up > 0.5 ? 1 + (up - 0.5) * 0.5 : 1 - THREE.MathUtils.clamp(0.3 - up * 0.5, 0, 0.55)) * (0.94 + random() * 0.12);
    colors.fill(shade, face * 3, face * 3 + 9);
  }
  source.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  source.deleteAttribute('uv');
  source.computeBoundingSphere();
  return source;
}

interface Obstacle {
  x: number;
  z: number;
  radius: number;
}

interface Loose {
  handle: DynamicHandle;
  width: number;
  tall: number;
}

export interface MarsRocks {
  /** Pebbles laid, and loose stones standing. */
  readonly pebbles: number;
  readonly loose: readonly { x: number; z: number }[];
  /** Thin the rubble by distance and copy the loose stones that moved into their instances. */
  update(): void;
  dispose(): void;
}

/**
 * `site` is the fenced site (its claims are everybody's; its `clearGap` is what a stone must
 * be clear of to be built). `tracks` are the dressed roads.
 */
export function createMarsRocks(
  ctx: GameContext,
  site: Site,
  fence: Fence,
  stones: Stones,
  props: PropSet,
  tracks: readonly Track[],
  parent: THREE.Object3D,
): MarsRocks {
  const bin = new Bin();
  const paint = bin.own(rockMaterial());
  const terrain = ctx.terrain;
  const world = WORLDS.mars;
  const [cx, cz] = world.center;
  const limit = world.radius - 4;
  const craters = site.ground.craters;
  const hub = world.zones.find((zone) => zone.id === world.home) ?? world.zones[0];
  const patches = createNoise2D(SEED + 1);

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const tint = new THREE.Color();

  /** Metres to the edge of the nearest disc itself: the layout is made against the map, the fence comes after. */
  const discGap = (x: number, z: number): number => {
    let nearest = Infinity;
    for (const zone of world.zones) nearest = Math.min(nearest, Math.hypot(x - zone.center[0], z - zone.center[1]) - zone.radius);
    return nearest;
  };
  const mesas = world.landforms.flatMap((landform) => (landform.kind === 'mesa' ? [landform] : []));

  /** Inside the drivable ground, off the discs and off every road, with room to spare. */
  const open = (x: number, z: number, radius: number, roadGap: number): boolean =>
    Math.hypot(x - cx, z - cz) + radius <= limit && discGap(x, z) >= ZONE_MARGIN + radius && site.roadGap(x, z, roadGap + radius + 1) >= roadGap + radius;

  /** How much rock belongs at (x, z): little on the plain, all of it under the rim wall and in a mesa's scree. */
  const density = (x: number, z: number): number => {
    const rim = THREE.MathUtils.smoothstep(Math.hypot(x - cx, z - cz), limit - RIM_BAND, limit - 8);
    let scree = 0;
    for (const mesa of mesas) {
      const beyond = Math.hypot(x - mesa.center[0], z - mesa.center[1]) - (mesa.topRadius + mesa.cliffRun);
      scree = Math.max(scree, 1 - THREE.MathUtils.smoothstep(beyond, 12, 12 + SCREE_BAND));
    }
    // A little more beside the roads than out of sight of them.
    const company = 1 - Math.min(1, site.roadGap(x, z, 45) / 45);
    return Math.min(1, PLAIN + 0.12 * company + Math.max(rim, scree));
  };

  /** The side of a crater that faces the base stays open: that is the way in. */
  const facesBase = (crater: { x: number; z: number }, angle: number, spread: number): boolean => {
    const home = Math.atan2(hub.center[1] - crater.z, hub.center[0] - crater.x);
    const turn = Math.atan2(Math.sin(angle - home), Math.cos(angle - home));
    return Math.abs(turn) < spread;
  };

  const obstacles: Obstacle[] = [];
  const obstacleGap = (x: number, z: number, radius: number): number => {
    let nearest = site.claimGap(x, z, radius);
    for (const other of obstacles) nearest = Math.min(nearest, Math.hypot(x - other.x, z - other.z) - other.radius - radius);
    return nearest;
  };

  /* ---------------------------------------------------------- solid rocks */
  {
    const random = createRandom(SEED);
    // Gardens first, so what follows keeps a passage to them: the craters a driver will see.
    const gardens = craters
      .filter((crater) => {
        if (crater.radius < 4.5 || site.claimGap(crater.x, crater.z, crater.radius) < 2) return false;
        const gap = site.roadGap(crater.x, crater.z, 70) - crater.radius;
        return gap > ROAD_BERTH && gap < 45;
      })
      .slice(0, GARDENS);
    for (const crater of gardens) {
      const arcs = crater.radius > 9 ? 3 : 2;
      const start = random() * TAU;
      for (let k = 0; k < arcs; k++) {
        const centre = start + (k / arcs) * TAU + range(random, -0.25, 0.25);
        const span = range(random, 0.5, 0.85) * (TAU / arcs) * 0.62;
        const step = range(random, 2.4, 3.1) / crater.radius;
        for (let angle = centre - span / 2; angle <= centre + span / 2; angle += step * range(random, 0.8, 1.3)) {
          if (facesBase(crater, angle, 0.95)) continue;
          const out = crater.radius * range(random, 0.98, 1.16);
          const x = crater.x + Math.cos(angle) * out;
          const z = crater.z + Math.sin(angle) * out;
          // Tallest in the middle of each arc, so a garden has a shape and not just a row.
          const crest = 1 - Math.abs(angle - centre) / (span / 2 + 1e-3);
          const size = range(random, BOULDER_MIN, 1.1) + crest * 0.45;
          if (!open(x, z, size, ROAD_BERTH) || site.claimGap(x, z, size) < 3) continue;
          stones.boulder(x, z, size, Math.floor(random() * stones.shapes), random);
          obstacles.push({ x, z, radius: size * 1.1 });
        }
      }
    }

    // Piles: the landmarks of the outer ground, well apart and well off the roads.
    const pileSpots: Obstacle[] = [];
    for (let n = 0, tries = 0; n < PILES && tries < 6000; tries++) {
      const r = Math.sqrt(random()) * limit;
      const a = random() * TAU;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      const size = range(random, 0.85, 1.3);
      const reach = PILE_REACH * size;
      if (random() > density(x, z) + 0.1) continue;
      if (!open(x, z, reach, PILE_BERTH) || site.craterT(x, z) < 1.75 || fence.bedGap(x, z) < reach + 1) continue;
      if (obstacleGap(x, z, reach) < PASSAGE) continue;
      if (pileSpots.some((other) => Math.hypot(x - other.x, z - other.z) < 36)) continue;
      stones.pile(x, z, size, n, random);
      obstacles.push({ x, z, radius: reach });
      pileSpots.push({ x, z, radius: reach });
      n++;
    }

    // Scree: what has come off a mesa's cliffs lies in a ring round its foot, thinning outwards.
    for (const mesa of mesas) {
      const foot = mesa.topRadius + mesa.cliffRun;
      for (let n = 0, tries = 0; n < SCREE && tries < 4000; tries++) {
        const t = random() ** 1.6;
        const a = random() * TAU;
        const r = foot + SCREE_FROM + t * SCREE_BAND;
        const x = mesa.center[0] + Math.cos(a) * r;
        const z = mesa.center[1] + Math.sin(a) * r;
        const size = range(random, 0.9, 1.5) * (1.15 - 0.3 * t);
        const companions = random() < 0.6 ? 1 + Math.floor(random() * 2) : 0;
        const reach = size * (companions > 0 ? 2.2 : 1.2);
        if (!open(x, z, reach, ROAD_BERTH) || site.craterT(x, z) < 1.3) continue;
        if (obstacleGap(x, z, reach) < PASSAGE) continue;
        stones.boulder(x, z, size, n, random, range(random, 0.8, 1));
        const around = random() * TAU;
        for (let c = 0; c < companions; c++) {
          const small = Math.max(BOULDER_MIN * 0.8, size * range(random, 0.45, 0.7));
          const turn = around + c * range(random, 1.6, 2.6);
          const out = (size + small) * range(random, 0.78, 0.95);
          stones.boulder(x + Math.cos(turn) * out, z + Math.sin(turn) * out, small, n + c + 1, random);
        }
        obstacles.push({ x, z, radius: reach });
        n++;
      }
    }

    // Boulders: alone, or two or three leaning together.
    for (let n = 0, tries = 0; n < BOULDER_GROUPS && tries < 16000; tries++) {
      const r = Math.sqrt(random()) * limit;
      const a = random() * TAU;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      const size = range(random, 0.95, 1.85) * (random() < 0.2 ? 1.25 : 1);
      const companions = random() < 0.55 ? 1 + Math.floor(random() * 2) : 0;
      const reach = size * (companions > 0 ? 2.3 : 1.2);
      if (random() > density(x, z)) continue;
      // The dry bed stays a way through: nothing solid on its floor.
      if (!open(x, z, reach, ROAD_BERTH) || site.craterT(x, z) < 1.4 || fence.bedGap(x, z) < reach + 1) continue;
      if (obstacleGap(x, z, reach) < PASSAGE) continue;
      stones.boulder(x, z, size, n, random);
      const around = random() * TAU;
      for (let c = 0; c < companions; c++) {
        const small = Math.max(BOULDER_MIN, size * range(random, 0.45, 0.7));
        const turn = around + c * range(random, 1.6, 2.6);
        const out = (size + small) * range(random, 0.78, 0.95);
        stones.boulder(x + Math.cos(turn) * out, z + Math.sin(turn) * out, small, n + c + 1, random);
      }
      obstacles.push({ x, z, radius: reach });
      n++;
    }
  }

  /* --------------------------------------------------------------- rubble */
  interface Bit {
    x: number;
    z: number;
    size: number;
    /** Lies in the dry bed: paler and rounder. */
    bed: boolean;
  }
  const bits: Bit[] = [];
  let rubble: ReturnType<typeof createRubble>;
  {
    const random = createRandom(SEED + 2);
    // Counted with the bits, never built: the ones the fence took.
    let fenced = 0;
    const rubbleOk = (x: number, z: number, size: number): boolean => {
      if (!open(x, z, size * 1.5, 0.5)) return false;
      if (site.claimGap(x, z, size) < 0.3) return false;
      // Not buried inside a boulder (the gaps of a pile are fair game).
      for (const other of obstacles) if (Math.hypot(x - other.x, z - other.z) < Math.min(other.radius, 2.2) * 0.8 + size) return false;
      return true;
    };
    const sizeOf = (rand: Random): number => (rand() < 0.3 ? range(rand, 0.17, SMALL_MAX) : range(rand, 0.05, 0.16));
    const put = (x: number, z: number, size: number, bed = false): void => {
      if (bits.length + fenced >= RUBBLE || !rubbleOk(x, z, size)) return;
      // A pebble is stretched and tilted: it reaches further than its nominal size.
      if (site.clearGap(x, z) < size * 1.5) fenced++;
      else bits.push({ x, z, size, bed });
    };

    // Round the boulders and piles: what has crumbled off them.
    for (const obstacle of obstacles) {
      const count = Math.round(obstacle.radius * range(random, 3.2, 5));
      for (let i = 0; i < count; i++) {
        const a = random() * TAU;
        const d = obstacle.radius * range(random, 0.75, 1.15) + random() * random() * 5;
        put(obstacle.x + Math.cos(a) * d, obstacle.z + Math.sin(a) * d, sizeOf(random));
      }
    }
    // Crater aprons and floors.
    for (const crater of craters) {
      const count = Math.round(crater.radius * range(random, 1.6, 2.6));
      for (let i = 0; i < count; i++) {
        const a = random() * TAU;
        const t = random() < 0.25 ? range(random, 0.1, 0.7) : range(random, 0.95, 1.9);
        put(crater.x + Math.cos(a) * crater.radius * t, crater.z + Math.sin(a) * crater.radius * t, sizeOf(random));
      }
    }
    // The dry bed: stones the water rounded, wherever the ground really is the bed.
    for (const landform of world.landforms) {
      if (landform.kind !== 'channel') continue;
      const pts = landform.points;
      for (let leg = 0; leg < pts.length - 1; leg++) {
        const length = Math.hypot(pts[leg + 1][0] - pts[leg][0], pts[leg + 1][1] - pts[leg][1]);
        const count = Math.round(length * 2.4);
        for (let i = 0; i < count; i++) {
          const t = random();
          const off = range(random, -1, 1) * (landform.floorWidth / 2 + 8);
          const x = pts[leg][0] + (pts[leg + 1][0] - pts[leg][0]) * t + ((pts[leg + 1][1] - pts[leg][1]) / length) * off;
          const z = pts[leg][1] + (pts[leg + 1][1] - pts[leg][1]) * t - ((pts[leg + 1][0] - pts[leg][0]) / length) * off;
          const size = range(random, 0.1, 0.26);
          if (terrain.heightAt(x, z) < -landform.depth * 0.72) put(x, z, size, true);
        }
      }
    }
    // Road shoulders: swept off the track, never on it.
    for (const track of tracks) {
      const count = Math.round(track.length * 1.1);
      for (let i = 0; i < count; i++) {
        const at = sampleTrack(track, random() * track.length);
        const side = random() < 0.5 ? -1 : 1;
        const out = track.path.width / 2 + 0.7 + random() * random() * 11;
        put(at.x - at.tz * side * out, at.z + at.tx * side * out, sizeOf(random) * 0.9);
      }
    }
    // Stony patches fill the rest: thick under the rim and in the scree, thin on the plain.
    for (let tries = 0; bits.length + fenced < RUBBLE && tries < RUBBLE * 40; tries++) {
      const r = Math.sqrt(random()) * limit;
      const a = random() * TAU;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      const share = density(x, z);
      if (share < 0.5 && patches(x / 42, z / 42) + patches(x / 12, z / 12) * 0.4 < 0.2 && random() > 0.1) continue;
      if (random() > share + 0.12) continue;
      put(x, z, sizeOf(random));
    }
    // Shuffle once so thinning by the original rank at lower tiers remains even.
    for (let i = bits.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const swap = bits[i];
      bits[i] = bits[j];
      bits[j] = swap;
    }
    rubble = bin.own(createRubble('mars-rubble', pebbleGeometry(1), bits.length));
    parent.add(rubble.mesh);
    const rock = new THREE.Color(GROUND.rock);
    const dust = new THREE.Color(GROUND.groundLight);
    const bed = new THREE.Color(GROUND.bed ?? GROUND.groundLight);
    for (const bit of bits) {
      groundQuaternion(terrain, bit.x, bit.z, random() * TAU, quaternion, 0.8);
      tilt.setFromEuler(euler.set(range(random, -0.25, 0.25), 0, range(random, -0.25, 0.25)));
      quaternion.multiply(tilt);
      position.set(bit.x, terrain.heightAt(bit.x, bit.z) - bit.size * 0.07, bit.z);
      const squat = bit.bed ? range(random, 0.6, 0.85) : range(random, 0.8, 1.25);
      scale.set(bit.size * range(random, 0.85, 1.2), bit.size * squat, bit.size * range(random, 0.85, 1.2));
      // The smaller the stone, the more of it is dust.
      if (bit.bed) tint.copy(bed).multiplyScalar(range(random, 0.78, 1.02));
      else tint.copy(rock).lerp(dust, range(random, 0.1, 0.45)).multiplyScalar(range(random, 0.85, 1.12));
      rubble.add(matrix.compose(position, quaternion, scale), tint);
    }
  }

  /* ---------------------------------------------------------- loose rocks */
  const loose: Loose[] = [];
  const looseAt: { x: number; z: number }[] = [];
  const looseShape = meshesOf(makeRock({ seed: 5, tones: TONES }))[0].geometry;
  const corners = looseShape.userData.hull as Float32Array;
  let cornersTop = 0;
  for (let i = 1; i < corners.length; i += 3) cornersTop = Math.max(cornersTop, corners[i]);
  const tints: number[] = [];
  {
    const random = createRandom(SEED + 3);
    const looseCount = Math.round(8 + 12 * ctx.quality.settings.detail);
    const looseSpots: Obstacle[] = [];
    const outside = tracks.reduce((sum, track) => sum + track.length, 0);
    let leftOut = 0;
    for (let tries = 0; tracks.length > 0 && loose.length + leftOut < looseCount && tries < looseCount * 40; tries++) {
      // Pick a road in proportion to its length, then a spot beside it.
      let pick = random() * outside;
      let track = tracks[0];
      for (const candidate of tracks) {
        track = candidate;
        if (pick < candidate.length) break;
        pick -= candidate.length;
      }
      const at = sampleTrack(track, pick);
      const side = random() < 0.5 ? -1 : 1;
      const out = track.path.width / 2 + LOOSE_BERTH + random() * 6;
      const x = at.x - at.tz * side * out;
      const z = at.z + at.tx * side * out;
      const width = range(random, LOOSE_WIDTH[0], LOOSE_WIDTH[1]);
      const tall = range(random, LOOSE_HEIGHT[0], LOOSE_HEIGHT[1]) / cornersTop;
      if (discGap(x, z) < ZONE_MARGIN + 1.5 || site.roadGap(x, z) < LOOSE_BERTH - 0.6 || obstacleGap(x, z, width) < 1) continue;
      if (looseSpots.some((other) => Math.hypot(x - other.x, z - other.z) < 3)) continue;
      const heading = random() * TAU;
      const gain = range(random, 1.08, 1.2);
      looseSpots.push({ x, z, radius: width });
      if (site.clearGap(x, z) < width + 0.5 || settlementGap('mars', x, z) < width + 0.5) {
        leftOut++;
        continue;
      }
      // The body is a kit-style prop with only a collider; its picture is an instance.
      const rock = new THREE.Group();
      rock.name = 'rock';
      rock.userData.prop = {
        kind: 'rock',
        colliders: [{ shape: 'hull', points: Float32Array.from(corners, (v, i) => v * (i % 3 === 1 ? tall : width)) }],
        // Light for its size, but a rock: 16 to 36 kg, and drag enough that a stone hit at
        // full boost comes down within 20 m. At a sixth of this weight and a quarter of the
        // drag it was punted 50 m and 8 m high, onto the roads and into the base.
        body: { mass: 220 * width * width * tall * cornersTop, friction: 0.85, restitution: 0.08, angularDamping: 0.6, linearDamping: 1, impact: 'rock' },
        owned: [],
      } satisfies PropMeta;
      loose.push({ handle: props.spawn(rock, { x, z, heading }), width, tall });
      looseAt.push({ x, z });
      tints.push(gain);
    }
  }
  const looseMesh = instanced(looseShape, paint, loose.length, { cast: true, receive: true, name: 'mars-loose-rocks' });
  looseMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  loose.forEach(({ handle, width, tall }, i) => {
    looseMesh.setMatrixAt(i, matrix.compose(handle.object.position, handle.object.quaternion, scale.set(width, tall, width)));
    looseMesh.setColorAt(i, tint.setScalar(tints[i]));
  });
  // They can be knocked anywhere and lie along three roads, so one bounding sphere would go
  // stale and would hold half the world: `update` looks at each stone instead, and draws the
  // mesh only while one of them is in view.
  looseMesh.frustumCulled = false;
  parent.add(bin.hold(looseMesh));
  bin.own(looseMesh);

  // Last pose written for each loose rock: x, y, z and the quaternion.
  const last = new Float64Array(loose.length * 7).fill(Number.NaN);

  return {
    pebbles: bits.length,
    loose: looseAt,
    update() {
      const camera = ctx.camera;
      const eye = camera.position;
      rubble.update(eye, ctx.quality.settings.detail);
      viewFrustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      let seen = false;
      let shadowed = false;
      for (let i = 0; i < loose.length; i++) {
        const { handle, width, tall } = loose[i];
        const p = handle.object.position;
        const q = handle.object.quaternion;
        if (!seen) seen = viewFrustum.intersectsSphere(viewSphere.set(p, LOOSE_REACH));
        if (!shadowed) shadowed = eye.distanceToSquared(p) < LOOSE_SHADOW * LOOSE_SHADOW;
        const o = i * 7;
        if (last[o] === p.x && last[o + 1] === p.y && last[o + 2] === p.z && last[o + 3] === q.x && last[o + 4] === q.y && last[o + 5] === q.z && last[o + 6] === q.w) continue;
        last[o] = p.x;
        last[o + 1] = p.y;
        last[o + 2] = p.z;
        last[o + 3] = q.x;
        last[o + 4] = q.y;
        last[o + 5] = q.z;
        last[o + 6] = q.w;
        looseMesh.setMatrixAt(i, matrix.compose(p, q, scale.set(width, tall, width)));
        looseMesh.instanceMatrix.needsUpdate = true;
      }
      // One draw call for the picture and one for the shadow pass: neither when no stone can show.
      looseMesh.visible = seen;
      looseMesh.castShadow = shadowed;
    },
    dispose() {
      bin.dispose();
    },
  };
}

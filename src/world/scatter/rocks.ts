/**
 * The rocks of the open ground. They thin out away from the roads and the places, and gather
 * into a few composed moments instead of even noise:
 *
 *  - rock gardens: arcs of boulders on the lips of the craters a road passes by, always leaving
 *    the side that faces the outpost open as the way in.
 *  - boulder piles and single boulders: big enough to matter, so they cast shadows and carry
 *    the kit's own hull colliders. They keep a rover-wide passage between one another and
 *    stand well back from every road, further than a wide line goes.
 *  - a couple of thousand small rocks and pebbles with no collider, gathered where rubble would
 *    be: round the boulders, on crater aprons, along the road shoulders, in a few stony patches.
 *    Only the ones near the camera are drawn.
 *  - a few dozen loose standing stones near the roads, simulated (asleep until touched) for the
 *    rover to knock away.
 */
import * as THREE from 'three';
import { PALETTE, WORLDS } from '../../config';
import { FRESH } from '../../contract/meteors';
import { makeRock, type PropMeta, type PropSet } from '../props';
import { rockMaterial } from '../rockSurface';
import { createNoise2D } from '../terrain/noise';
import type { DynamicHandle, GameContext } from '../../types';
import { createRubble } from './rubble';
import { Bin, TAU, ZONE_MARGIN, circleGap, createRandom, groundQuaternion, instanced, meshesOf, range, settlementGap, type Random, type Site } from './shared';
import { PILE_REACH, type Stones } from './stones';
import { sampleTrack, type Fork, type Track } from './wayfinding';

const SEED = 90417;
/** Clear ground kept between two obstacles (or an obstacle and a claim) so the rover always fits through. */
const PASSAGE = 5;
/** Counts at full detail. */
const PILES = 14;
const BOULDER_GROUPS = 64;
const GARDENS = 14;
const RUBBLE = 2600;
/** Metres from the painted edge of any road to the nearest boulder, and to the nearest pile (a pile can beach the rover). */
const ROAD_BERTH = 7;
const PILE_BERTH = 10;
/** No boulder or loose stone this close to a fork: a turn taken flat out runs wide of the road there. */
const FORK_BERTH = 30;
/** Past this distance from every road and place the ground is nearly bare. */
const FALLOFF = 60;
/** Largest rock without a collider: low enough for a wheel to pass through without it looking wrong. */
const SMALL_MAX = 0.3;
/**
 * Loose rocks stand upright: a kit rock shape, narrowed and stretched to this height. The
 * rover's bumper line is half a metre up, and anything lower is ridden over and wedged under
 * the belly instead of being knocked away. Standing stones also look different from the squat
 * fixed boulders, so "the upright ones move" can be read at a glance.
 */
const LOOSE_HEIGHT = [0.8, 1.05] as const;
const LOOSE_WIDTH = [0.3, 0.4] as const;
/** Metres from the road edge to the nearest loose stone: [inner roads, fast roads]. */
const LOOSE_BERTH = [2.6, 5] as const;
const BOULDER_MIN = 0.9;
/**
 * Landings whose stones a ground that keeps no bowls between visits (`keep: 0`) still has slots
 * for: the Moon's digs in a visit (worlds/moon/showers.ts `dig`). When they run out the oldest
 * landing's stones are taken back (meteors/stones.ts).
 */
const SPARE_LANDINGS = 12;

/** A pebble: the kit's rock recipe on a 20-face solid, since nobody sees more on a thing this small. */
function pebbleGeometry(seed: number): THREE.BufferGeometry {
  const random = createRandom(seed * 131 + 7);
  const source = new THREE.IcosahedronGeometry(1, 0);
  const position = source.getAttribute('position') as THREE.BufferAttribute;
  const sx = 0.8 + random() * 0.5;
  const sy = 0.5 + random() * 0.3;
  const sz = 0.8 + random() * 0.5;
  const phase = random() * 40;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    // Hash the corner itself so the copies of a shared corner move together.
    const h = Math.sin(Math.round(point.x * 100) * 0.129 + Math.round(point.y * 100) * 0.782 + Math.round(point.z * 100) * 0.377 + phase) * 43758.5453;
    point.multiplyScalar(0.8 + (h - Math.floor(h)) * 0.4);
    position.setXYZ(i, point.x * sx, Math.max(point.y * sy, -0.2) + 0.16, point.z * sz);
  }
  source.computeVertexNormals();
  const normal = source.getAttribute('normal');
  const colors = new Float32Array(position.count * 3);
  const base = new THREE.Color(PALETTE.rock);
  const dark = new THREE.Color(PALETTE.rockDark);
  const dust = new THREE.Color(PALETTE.groundLight);
  const tint = new THREE.Color();
  for (let face = 0; face < position.count; face += 3) {
    const up = normal.getY(face);
    tint.copy(base).lerp(dark, THREE.MathUtils.clamp(0.32 - up * 0.55, 0, 0.8));
    if (up > 0.5) tint.lerp(dust, (up - 0.5) * 0.8);
    tint.multiplyScalar(0.94 + random() * 0.12);
    for (let k = 0; k < 3; k++) colors.set([tint.r, tint.g, tint.b], (face + k) * 3);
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

/** Most rock pairs are nowhere near each other. Keep the exact test inside the bounding square. */
function within(x: number, z: number, other: { x: number; z: number }, reach: number): boolean {
  const dx = x - other.x;
  if (Math.abs(dx) > reach) return false;
  const dz = z - other.z;
  return Math.abs(dz) <= reach && Math.hypot(dx, dz) < reach;
}

interface Loose {
  handle: DynamicHandle;
  width: number;
  tall: number;
}

/** The distinct corners of a geometry, as hull points. */
function cornersOf(geometry: THREE.BufferGeometry): Float32Array {
  const position = geometry.getAttribute('position');
  const seen = new Map<string, number[]>();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    seen.set(`${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`, [x, y, z]);
  }
  return new Float32Array([...seen.values()].flat());
}

export interface Rocks {
  /** Thin the rubble by distance and copy the loose rocks that moved into their instances. */
  update(): void;
  dispose(): void;
}

export function createRocks(
  ctx: GameContext,
  site: Site,
  stones: Stones,
  props: PropSet,
  tracks: readonly Track[],
  forks: readonly Fork[],
  parent: THREE.Object3D,
): Rocks {
  const bin = new Bin();
  const terrain = ctx.terrain;
  const random = createRandom(SEED);
  const patches = createNoise2D(SEED + 1);
  const limit = terrain.radius - 4;
  const paint = bin.own(rockMaterial());

  const obstacles: Obstacle[] = [];
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const tint = new THREE.Color();

  /** How far a point is from the edge of the map, the discs and the roads, at once. */
  const open = (x: number, z: number, radius: number, roadGap: number): boolean =>
    Math.hypot(x, z) + radius <= limit && site.zoneGap(x, z) >= ZONE_MARGIN + radius && site.roadGap(x, z, roadGap + radius + 1) >= roadGap + radius;

  /** 1 beside a road or a place, falling to a floor in the far outer land. */
  const company = (x: number, z: number): number => {
    const d = Math.min(site.roadGap(x, z, FALLOFF), Math.max(0, site.zoneGap(x, z)));
    return 1 - 0.82 * Math.min(1, d / FALLOFF);
  };

  /** The side of a crater that faces the outpost stays open: that is the way in. */
  const facesOutpost = (crater: { x: number; z: number }, angle: number, spread: number): boolean => {
    const home = Math.atan2(-crater.z, -crater.x);
    const turn = Math.atan2(Math.sin(angle - home), Math.cos(angle - home));
    return Math.abs(turn) < spread;
  };

  const obstacleGap = (x: number, z: number, radius: number): number => {
    let nearest = site.claimGap(x, z, radius, PASSAGE);
    for (const fork of forks) nearest = Math.min(nearest, Math.hypot(x - fork.x, z - fork.z) - (FORK_BERTH - PASSAGE) - radius);
    return circleGap(obstacles, x, z, radius, nearest);
  };

  /* ---------------------------------------------------------- solid rocks */

  // Rock gardens first, so the boulders placed afterwards keep a passage to them. The craters
  // chosen are the ones a driver will actually see: a lip within sight of a road, biggest first.
  const gardens = terrain.craters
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
        if (facesOutpost(crater, angle, 0.95)) continue;
        const out = crater.radius * range(random, 0.98, 1.16);
        const x = crater.x + Math.cos(angle) * out;
        const z = crater.z + Math.sin(angle) * out;
        // Tallest in the middle of each arc, so a garden has a shape and not just a row.
        const crest = 1 - Math.abs(angle - centre) / (span / 2 + 1e-3);
        const size = range(random, BOULDER_MIN, 1.1) + crest * 0.45;
        if (!open(x, z, size, ROAD_BERTH) || site.claimGap(x, z, size) < 3 || forks.some((fork) => within(x, z, fork, FORK_BERTH))) continue;
        stones.boulder(x, z, size, Math.floor(random() * stones.shapes), random);
        obstacles.push({ x, z, radius: size * 1.1 });
      }
    }
  }

  // Piles: the landmarks of the open ground, well apart and well off the roads.
  const pileSpots: Obstacle[] = [];
  for (let n = 0, tries = 0; n < PILES && tries < 6000; tries++) {
    const r = Math.sqrt(random()) * limit;
    const a = random() * TAU;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const size = range(random, 0.85, 1.35);
    const reach = PILE_REACH * size;
    if (random() > company(x, z) + 0.15) continue;
    if (!open(x, z, reach, PILE_BERTH) || site.craterT(x, z) < 1.75) continue;
    if (obstacleGap(x, z, reach) < PASSAGE) continue;
    if (pileSpots.some((other) => within(x, z, other, 42))) continue;
    stones.pile(x, z, size, n, random);
    obstacles.push({ x, z, radius: reach });
    pileSpots.push({ x, z, radius: reach });
    n++;
  }

  // Boulders: alone, or two or three leaning together.
  for (let n = 0, tries = 0; n < BOULDER_GROUPS && tries < 12000; tries++) {
    const r = Math.sqrt(random()) * limit;
    const a = random() * TAU;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const size = range(random, 0.95, 1.9) * (random() < 0.2 ? 1.25 : 1);
    const companions = random() < 0.55 ? 1 + Math.floor(random() * 2) : 0;
    const reach = size * (companions > 0 ? 2.3 : 1.2);
    if (random() > company(x, z)) continue;
    if (!open(x, z, reach, ROAD_BERTH) || site.craterT(x, z) < 1.4) continue;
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

  /* --------------------------------------------------------------- rubble */

  interface Bit {
    x: number;
    z: number;
    size: number;
  }
  const bits: Bit[] = [];
  /** Rubble may sit anywhere that is not a road, a disc, a claimed spot or the inside of a boulder. */
  const rubbleOk = (x: number, z: number, size: number): boolean => {
    // A pebble reaches a little further than its nominal size once it is stretched and tilted.
    if (!open(x, z, size * 1.5, 0.5)) return false;
    if (site.claimGap(x, z, size, 0.3) < 0.3) return false;
    // Not buried inside a boulder (the gaps of a pile are fair game).
    for (const other of obstacles) if (within(x, z, other, Math.min(other.radius, 2.2) * 0.8 + size)) return false;
    return true;
  };
  const sizeOf = (rand: Random): number => (rand() < 0.3 ? range(rand, 0.17, SMALL_MAX) : range(rand, 0.05, 0.16));
  const put = (x: number, z: number, size: number): void => {
    if (bits.length < RUBBLE && rubbleOk(x, z, size)) bits.push({ x, z, size });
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
  // Crater aprons and floors, more of it where someone will pass.
  for (const crater of terrain.craters) {
    const count = Math.round(crater.radius * range(random, 1.2, 2.2) * (0.4 + company(crater.x, crater.z)));
    for (let i = 0; i < count; i++) {
      const a = random() * TAU;
      const t = random() < 0.25 ? range(random, 0.1, 0.7) : range(random, 0.95, 1.9);
      put(crater.x + Math.cos(a) * crater.radius * t, crater.z + Math.sin(a) * crater.radius * t, sizeOf(random));
    }
  }
  // Road shoulders: swept off the track, never on it.
  for (const track of tracks) {
    const count = Math.round(track.length * (track.fast ? 0.7 : 1.3));
    for (let i = 0; i < count; i++) {
      const at = sampleTrack(track, random() * track.length);
      const side = random() < 0.5 ? -1 : 1;
      const out = track.path.width / 2 + 0.7 + random() * random() * 11;
      put(at.x - at.tz * side * out, at.z + at.tx * side * out, sizeOf(random) * 0.9);
    }
  }
  // Stony patches fill the rest, again thinning with distance from everything.
  for (let tries = 0; bits.length < RUBBLE && tries < RUBBLE * 40; tries++) {
    const r = Math.sqrt(random()) * limit;
    const a = random() * TAU;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (patches(x / 46, z / 46) + patches(x / 13, z / 13) * 0.4 < 0.18 && random() > 0.12) continue;
    if (random() > company(x, z) + 0.1) continue;
    put(x, z, sizeOf(random));
  }
  // Shuffle once so thinning by the original rank at lower tiers remains even.
  for (let i = bits.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const swap = bits[i];
    bits[i] = bits[j];
    bits[j] = swap;
  }
  const rubble = bin.own(createRubble('scatter-rubble', pebbleGeometry(1), bits.length));
  parent.add(rubble.mesh);
  for (const bit of bits) {
    groundQuaternion(terrain, bit.x, bit.z, random() * TAU, quaternion, 0.8);
    tilt.setFromEuler(euler.set(range(random, -0.25, 0.25), 0, range(random, -0.25, 0.25)));
    quaternion.multiply(tilt);
    position.set(bit.x, terrain.heightAt(bit.x, bit.z) - bit.size * 0.07, bit.z);
    scale.set(bit.size * range(random, 0.85, 1.2), bit.size * range(random, 0.8, 1.25), bit.size * range(random, 0.85, 1.2));
    rubble.add(matrix.compose(position, quaternion, scale), tint.setScalar(range(random, 0.86, 1.08)));
  }

  /* ---------------------------------------------------------- loose rocks */

  const loose: Loose[] = [];
  const looseShape = meshesOf(makeRock({ seed: 5 }))[0].geometry;
  const corners = cornersOf(looseShape);
  let cornersTop = 0;
  for (let i = 1; i < corners.length; i += 3) cornersTop = Math.max(cornersTop, corners[i]);
  const looseCount = Math.round(16 + 20 * ctx.quality.settings.detail);
  const looseSpots: Obstacle[] = [];
  const outside = tracks.reduce((sum, track) => sum + track.length, 0);
  const tints: number[] = [];
  // Stones that would stand on ground the site keeps bare, or on the settlement's: counted and
  // drawn from the stream like the rest, so the ones after them stay where they were, but
  // never made.
  let leftOut = 0;
  for (let tries = 0; loose.length + leftOut < looseCount && tries < looseCount * 40; tries++) {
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
    const out = track.path.width / 2 + LOOSE_BERTH[track.fast ? 1 : 0] + random() * 6;
    const x = at.x - at.tz * side * out;
    const z = at.z + at.tx * side * out;
    const width = range(random, LOOSE_WIDTH[0], LOOSE_WIDTH[1]);
    const tall = range(random, LOOSE_HEIGHT[0], LOOSE_HEIGHT[1]) / cornersTop;
    if (site.zoneGap(x, z) < ZONE_MARGIN + 1.5 || site.roadGap(x, z) < LOOSE_BERTH[0] || obstacleGap(x, z, width) < 1) continue;
    if (looseSpots.some((other) => within(x, z, other, 3))) continue;
    if (site.clearGap(x, z) < width || settlementGap(site.ground.world, x, z) < width) {
      random();
      random();
      looseSpots.push({ x, z, radius: width });
      leftOut++;
      continue;
    }
    // The body is a kit-style prop with only a collider; its picture is an instance.
    const rock = new THREE.Group();
    rock.name = 'rock';
    rock.userData.prop = {
      kind: 'rock',
      colliders: [{ shape: 'hull', points: Float32Array.from(corners, (v, i) => v * (i % 3 === 1 ? tall : width)) }],
      // Light for its size, and a little drag: a knocked stone should sail off, but not into the next zone.
      body: { mass: 36 * width * width * tall * cornersTop, friction: 0.85, restitution: 0.08, angularDamping: 0.6, linearDamping: 0.25, impact: 'rock' },
      owned: [],
    } satisfies PropMeta;
    loose.push({ handle: props.spawn(rock, { x, z, heading: random() * TAU }), width, tall });
    // A shade paler than the fixed boulders: dusty things that have not sat here long.
    tints.push(range(random, 1.1, 1.2));
    looseSpots.push({ x, z, radius: width });
  }
  // Spare instances past the standing stones, for the stones a meteor leaves (world/meteors/stones.ts):
  // drawn in this mesh's one call, and not drawn at all until one is used. FRESH.stones for each bowl
  // the ground keeps, or for a visit's landings where it keeps none between visits (`keep: 0`: the
  // ground is dug all the same). None on a ground that is not dug.
  const dug = WORLDS[site.ground.world];
  const fresh = dug.surface === 'field' ? dug.craters.fresh : undefined;
  const spare = fresh ? FRESH.stones * (fresh.keep > 0 ? fresh.keep : SPARE_LANDINGS) : 0;
  const looseMesh = instanced(looseShape, paint, loose.length + spare, { cast: true, receive: true, name: 'scatter-loose-rocks' });
  looseMesh.count = loose.length;
  looseMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  loose.forEach(({ handle, width, tall }, i) => {
    looseMesh.setMatrixAt(i, matrix.compose(handle.object.position, handle.object.quaternion, scale.set(width, tall, width)));
    looseMesh.setColorAt(i, tint.setScalar(tints[i]));
  });
  // They can be knocked anywhere, so one bounding sphere for culling would go stale.
  looseMesh.frustumCulled = false;
  parent.add(bin.hold(looseMesh));
  bin.own(looseMesh);

  // Last pose written for each loose rock: x, y, z and the quaternion.
  const last = new Float64Array(loose.length * 7).fill(Number.NaN);

  return {
    update() {
      rubble.update(ctx.camera.position, ctx.quality.settings.detail);
      for (let i = 0; i < loose.length; i++) {
        const { handle, width, tall } = loose[i];
        const p = handle.object.position;
        const q = handle.object.quaternion;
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
    },
    dispose() {
      bin.dispose();
    },
  };
}

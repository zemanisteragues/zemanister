/**
 * Ambient life: survey drones on slow patrol loops and blinking marker lights on the far rises.
 *
 * The first drone circles the landing pad across the middle of every road that leaves it, so
 * there is always something moving in view from the start. The second makes the round of the
 * discoveries: follow it and it leads to all of them. The third flies the outer ring from
 * place to place, a little faster, as company on the long roads. All stay outside the zone discs.
 *
 * The marker lights break when the rover rams them, like the lamp posts (see furniture.ts).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE, ZONES } from '../../config';
import { holo } from '../materials';
import { paintMaterial } from '../props';
import type { GameContext } from '../../types';
import { snapPost, standDebris, type Furniture } from './furniture';
import { createGlints, type Glints } from './glints';
import type { Sectors } from './sectors';
import { Bin, Mold, TAU, instanced, type Site } from './shared';
import { sampleTrack, type Wayfinding } from './wayfinding';

/** Height of a drone above the highest ground near it: clear of lamp posts, signs and flags. */
const ALTITUDE = 8.2;
/** Drones keep at least this far outside every zone disc (tall landmarks stand on the discs). */
const DISC_BERTH = 8;
/** Metres per second of each patrol: the hub round, the discovery round, the outer ring. */
const DRONE_SPEEDS = [4.6, 5.4, 7.5] as const;
const MARKER_HEIGHT = 7;
const MARKERS = 12;
const MARKER_MASS = 16;

interface Loop {
  /** x, y, z per sample, evenly spaced along the loop. */
  points: Float32Array;
  count: number;
  length: number;
}

/** A smooth closed loop through `stops`, kept off the zone discs and at a steady height over the ground. */
function buildLoop(site: Site, stops: readonly (readonly [number, number])[]): Loop | null {
  if (stops.length < 3) return null;
  const curve = new THREE.CatmullRomCurve3(
    stops.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
    'centripetal',
  );
  const rough = curve.getSpacedPoints(Math.max(24, Math.round(curve.getLength() / 2)));
  rough.pop();
  const n = rough.length;
  const pushOut = (): void => {
    for (const p of rough) {
      for (const zone of ZONES) {
        const dx = p.x - zone.center[0];
        const dz = p.z - zone.center[1];
        const distance = Math.hypot(dx, dz) || 1;
        const berth = zone.radius + DISC_BERTH;
        if (distance < berth) {
          p.x = zone.center[0] + (dx / distance) * berth;
          p.z = zone.center[1] + (dz / distance) * berth;
        }
      }
    }
  };
  // Pushing leaves corners where the path meets a disc; a few rounds of averaging ease them.
  const xs = new Float32Array(n);
  const zs = new Float32Array(n);
  for (let pass = 0; pass < 6; pass++) {
    pushOut();
    for (let i = 0; i < n; i++) {
      const a = rough[(i + n - 1) % n];
      const b = rough[(i + 1) % n];
      xs[i] = rough[i].x * 0.5 + (a.x + b.x) * 0.25;
      zs[i] = rough[i].z * 0.5 + (a.z + b.z) * 0.25;
    }
    for (let i = 0; i < n; i++) rough[i].set(xs[i], 0, zs[i]);
  }
  pushOut();
  // Height: over the highest ground nearby, then smoothed so the drone glides rather than hops.
  const ys = new Float32Array(n);
  for (let i = 0; i < n; i++) ys[i] = site.relief(rough[i].x, rough[i].z, 5).max + ALTITUDE;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = -5; k <= 5; k++) sum += ys[(i + k + n) % n];
    rough[i].y = sum / 11;
  }

  // Resample evenly along the finished shape.
  let length = 0;
  const cum = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) {
    length += rough[i].distanceTo(rough[(i + 1) % n]);
    cum[i + 1] = length;
  }
  const count = Math.max(16, Math.round(length / 1.5));
  const points = new Float32Array(count * 3);
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const s = (i / count) * length;
    while (seg < n - 1 && cum[seg + 1] < s) seg++;
    const t = (s - cum[seg]) / Math.max(1e-6, cum[seg + 1] - cum[seg]);
    const a = rough[seg];
    const b = rough[(seg + 1) % n];
    points[i * 3] = a.x + (b.x - a.x) * t;
    points[i * 3 + 1] = a.y + (b.y - a.y) * t;
    points[i * 3 + 2] = a.z + (b.z - a.z) * t;
  }
  return { points, count, length };
}

export interface Ambient {
  /** The marker lights: they break when rammed. */
  readonly markers: readonly Furniture[];
  /** One drone on the low tier, two on medium, all three on high. */
  applyDetail(detail: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export function createAmbient(
  ctx: GameContext,
  site: Site,
  sectors: Sectors,
  glints: Glints,
  wayfinding: Wayfinding,
  discoveries: readonly { x: number; z: number }[],
  parent: THREE.Object3D,
): Ambient {
  const bin = new Bin();
  const colliders: RAPIER.Collider[] = [];
  const terrain = ctx.terrain;
  const still = ctx.reducedMotion;
  const { tracks, hub } = wayfinding;
  const paint = paintMaterial();
  const lightMaterial = bin.own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));

  /* -------------------------------------------------------- marker lights */
  const markers: Furniture[] = [];
  {
    // One mast, foot at the origin, for all of them. Its lamp is only paint: the glint above
    // it does the blinking, so it can really go dark.
    const mast = bin.own(
      new Mold()
        .box(0.6, 0.26, 0.6, PALETTE.trim, { p: [0, 0.13, 0] })
        .box(0.36, 0.1, 0.36, PALETTE.hull, { p: [0, 0.31, 0] })
        .cyl(0.05, 0.1, MARKER_HEIGHT - 0.36, 6, PALETTE.trimLight, { p: [0, 0.36 + (MARKER_HEIGHT - 0.36) / 2, 0] })
        .cyl(0.11, 0.12, 0.3, 6, PALETTE.accent, { p: [0, MARKER_HEIGHT * 0.3, 0] })
        .cyl(0.11, 0.12, 0.3, 6, PALETTE.accent, { p: [0, MARKER_HEIGHT * 0.55, 0] })
        .cyl(0.11, 0.12, 0.3, 6, PALETTE.accent, { p: [0, MARKER_HEIGHT * 0.8, 0] })
        .box(0.9, 0.06, 0.06, PALETTE.trim, { p: [0, MARKER_HEIGHT - 0.5, 0] })
        .build(),
    );
    const lamp = bin.own(new THREE.OctahedronGeometry(0.2).translate(0, MARKER_HEIGHT + 0.2, 0));
    // Rammed, it snaps above its foot like a lamp post.
    const snapped = bin.own(snapPost(mast, lamp));
    const fallenShapes = (): RAPIER.ColliderDesc[] => [
      ctx.rapier.ColliderDesc.cylinder((MARKER_HEIGHT - snapped.snap) / 2, 0.08).setTranslation(0, (MARKER_HEIGHT + snapped.snap) / 2 - snapped.origin, 0),
      // The crossbar keeps it from rolling away like a pipe.
      ctx.rapier.ColliderDesc.cuboid(0.45, 0.04, 0.04).setTranslation(0, MARKER_HEIGHT - 0.5 - snapped.origin, 0),
    ];

    const limit = terrain.radius;
    for (let sector = 0; sector < MARKERS; sector++) {
      // The highest clear ground in this slice of the outer ring.
      let best: { x: number; z: number } | null = null;
      let bestHeight = -Infinity;
      for (let a = 0; a < 1; a += 0.1) {
        for (let r = limit - 34; r <= limit - 9; r += 3) {
          const angle = ((sector + 0.1 + a * 0.8) / MARKERS) * TAU;
          const x = Math.cos(angle) * r;
          const z = Math.sin(angle) * r;
          if (site.zoneGap(x, z) < 12 || site.roadGap(x, z) < 12 || site.craterT(x, z) < 1.25 || site.claimGap(x, z, 1) < 5 || site.clearGap(x, z) < 1.2) continue;
          const height = terrain.heightAt(x, z);
          if (height > bestHeight) {
            bestHeight = height;
            best = { x, z };
          }
        }
      }
      if (!best) continue;
      const { x, z } = best;
      const y = bestHeight - 0.04;
      site.claim(x, z, 1.2);
      const xf = { p: [x, y, z] as const };
      sectors.solid(x, z).add(snapped.foot, null, xf, 1, true);
      const whole = sectors.piece(x, z, (solid) => {
        solid.add(snapped.upper, null, xf, 1, true);
        solid.add(lamp, PALETTE.danger, xf, 1, true);
      });
      const stump = sectors.piece(x, z, (solid) => solid.add(snapped.stub, null, xf, 1, true));
      stump.setShown(false);
      const glint = glints.add(x, y + MARKER_HEIGHT + 0.2, z, 2.6, PALETTE.danger, 0.9, { period: 2.4, phase: (sector * 0.37) % 1, duty: 0.14, floor: 0.1 });
      const collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(MARKER_HEIGHT / 2, 0.24), { position: { x, y: y + MARKER_HEIGHT / 2, z } });
      colliders.push(collider);
      let glow = 0;
      const handle = ctx.breakables.add({
        kind: 'mast',
        position: { x, y: bestHeight, z },
        radius: 0.24,
        height: MARKER_HEIGHT,
        colliders: [collider],
        lit: true,
        shatter: () => {
          whole.setShown(false);
          stump.setShown(true);
          glow = glints.level(glint);
          glints.dim(glint, 0);
          return [{ object: standDebris(snapped.fallen, sectors.paint, x, y + snapped.origin, z, 0), colliders: fallenShapes(), mass: MARKER_MASS }];
        },
        restore: () => {
          whole.setShown(true);
          stump.setShown(false);
          glints.dim(glint, glow);
        },
      });
      markers.push({ kind: 'mast', x, y: bestHeight, z, handle });
    }
  }

  /* --------------------------------------------------------------- drones */
  const byAngle = (cx: number, cz: number) => (a: readonly [number, number], b: readonly [number, number]) =>
    Math.atan2(a[1] - cz, a[0] - cx) - Math.atan2(b[1] - cz, b[0] - cx);

  // Loop 1: across the middle of every road that leaves the hub, in order round it.
  const spokes = tracks
    .filter((track) => track.ends.includes(hub))
    .map((track): [number, number] => {
      const mid = sampleTrack(track, track.length / 2);
      return [mid.x, mid.z];
    })
    .sort(byAngle(hub.center[0], hub.center[1]));
  // Loop 2: the round of the discoveries, passing each on its outpost side.
  const tour = discoveries
    .map(({ x, z }): [number, number] => {
      const dx = x - hub.center[0];
      const dz = z - hub.center[1];
      const d = Math.hypot(dx, dz) || 1;
      return [x - (dx / d) * 10, z - (dz / d) * 10];
    })
    .sort(byAngle(hub.center[0], hub.center[1]));
  // Loop 3: the outer ring, across the middle of every road that does not touch the hub.
  const ring = tracks
    .filter((track) => track.fast && track.ends[0] && track.ends[1])
    .map((track): [number, number] => {
      const mid = sampleTrack(track, track.length / 2);
      return [mid.x, mid.z];
    })
    .sort(byAngle(hub.center[0], hub.center[1]));
  const routes: { loop: Loop; speed: number }[] = [];
  [spokes, tour, ring].forEach((stops, i) => {
    const loop = buildLoop(site, stops);
    if (loop) routes.push({ loop, speed: DRONE_SPEEDS[i] });
  });
  const loops = routes.map((route) => route.loop);

  const body = new Mold();
  const lights = new Mold();
  // Saucer hull.
  body.cyl(0.52, 0.8, 0.26, 8, PALETTE.hull, { p: [0, 0.05, 0] });
  body.cyl(0.26, 0.52, 0.16, 8, PALETTE.hullShade, { p: [0, 0.26, 0] });
  body.cyl(0.84, 0.84, 0.08, 8, PALETTE.trim, { p: [0, -0.1, 0] });
  body.cyl(0.8, 0.46, 0.16, 8, PALETTE.trim, { p: [0, -0.22, 0] });
  body.cyl(0.3, 0.3, 0.05, 8, PALETTE.accent, { p: [0, 0.36, 0] });
  // Sensor head at the front, fin and whip at the back.
  body.box(0.34, 0.18, 0.3, PALETTE.accent, { p: [0, 0.04, -0.8] });
  lights.box(0.22, 0.09, 0.04, PALETTE.glass, { p: [0, 0.04, -0.96] }, 1.3);
  body.box(0.05, 0.36, 0.44, PALETTE.trim, { p: [0, 0.4, 0.5], r: [0.35, 0, 0] });
  body.cyl(0.012, 0.025, 0.8, 4, PALETTE.trim, { p: [0.2, 0.72, 0.3] });
  // Outriggers with a thruster pod each.
  for (const side of [-1, 1]) {
    body.box(0.6, 0.07, 0.16, PALETTE.trimLight, { p: [side * 1.0, -0.04, 0] });
    body.cyl(0.2, 0.24, 0.3, 8, PALETTE.hull, { p: [side * 1.36, -0.04, 0] });
    body.cyl(0.25, 0.25, 0.07, 8, PALETTE.accent, { p: [side * 1.36, 0.1, 0] });
    lights.cyl(0.15, 0.15, 0.04, 8, PALETTE.accent2, { p: [side * 1.36, -0.21, 0] }, 1.8);
  }
  lights.cyl(0.34, 0.34, 0.04, 8, PALETTE.accent2, { p: [0, -0.32, 0] }, 1.8);
  // Scan beam: unit height, stretched to the ground each frame; brightest at the lens.
  const beam = new Mold();
  beam.add(new THREE.CylinderGeometry(0.2, 1.7, 1, 10, 1, true), '#ffffff', { p: [0, -0.5, 0] });
  beam.fade((_x, y) => 0.75 * (1 + y) ** 2 + 0.06);

  const capacity = loops.length;
  const beamMaterial = bin.own(holo(PALETTE.accent2, 0.17).clone());
  beamMaterial.vertexColors = true;
  const bodies = instanced(bin.own(body.build()), paint, capacity, { cast: true, name: 'scatter-drones' });
  const lamps = instanced(bin.own(lights.build()), lightMaterial, capacity, { name: 'scatter-drone-lights' });
  const beams = instanced(bin.own(beam.build()), beamMaterial, capacity, { name: 'scatter-drone-beams' });
  const roaming = createGlints(capacity * 2, { roaming: true, still, name: 'scatter-drone-glints' });
  for (const mesh of [bodies, lamps, beams]) {
    // They wander all over the map, so one bounding sphere for culling would always be stale.
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(bin.hold(mesh));
    bin.own(mesh);
  }
  parent.add(roaming.mesh);
  for (let i = 0; i < capacity; i++) {
    roaming.add(0, 0, 0, 1.5, PALETTE.accent2, 0.5);
    roaming.add(0, 0, 0, 1.3, PALETTE.accent, 0.9, { period: 1.3, phase: i * 0.5, duty: 0.2, floor: 0.05 });
  }
  roaming.seal();

  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const matrix = new THREE.Matrix4();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  /** Metres travelled round its loop, per drone. Staggered so the two are never side by side. */
  const travelled = new Float32Array(capacity);
  const headings = new Float32Array(capacity);
  for (let i = 0; i < capacity; i++) travelled[i] = loops[i].length * ((0.18 + 0.4 * i) % 1);
  let primed = false;

  const pose = (i: number, dt: number, elapsed: number): void => {
    const loop = loops[i];
    const u = ((travelled[i] / loop.length) % 1) * loop.count;
    const a = Math.floor(u) % loop.count;
    const b = (a + 1) % loop.count;
    const c = (a + 2) % loop.count;
    const t = u - Math.floor(u);
    const p = loop.points;
    const x = p[a * 3] + (p[b * 3] - p[a * 3]) * t;
    const y = p[a * 3 + 1] + (p[b * 3 + 1] - p[a * 3 + 1]) * t;
    const z = p[a * 3 + 2] + (p[b * 3 + 2] - p[a * 3 + 2]) * t;
    // Blend the directions of this segment and the next, so the nose swings round smoothly.
    const dx = (p[b * 3] - p[a * 3]) * (1 - t) + (p[c * 3] - p[b * 3]) * t;
    const dz = (p[b * 3 + 2] - p[a * 3 + 2]) * (1 - t) + (p[c * 3 + 2] - p[b * 3 + 2]) * t;
    const heading = Math.atan2(-dx, -dz);
    const turn = primed && dt > 0 ? Math.atan2(Math.sin(heading - headings[i]), Math.cos(heading - headings[i])) / dt : 0;
    headings[i] = heading;
    const bob = still ? 0 : Math.sin(elapsed * 1.3 + i * 2.1) * 0.22;
    // Lean into the turn and nod forward a little, as a thing does that flies by tilting.
    euler.set(still ? 0 : -0.1, heading, still ? 0 : THREE.MathUtils.clamp(turn * 1.4, -0.4, 0.4));
    position.set(x, y + bob, z);
    matrix.compose(position, quaternion.setFromEuler(euler), scale.set(1, 1, 1));
    bodies.setMatrixAt(i, matrix);
    lamps.setMatrixAt(i, matrix);
    // The beam hangs straight down whatever the hull is doing, and ends on the ground.
    const reach = Math.max(1, y + bob - 0.34 - terrain.heightAt(x, z));
    quaternion.identity();
    beams.setMatrixAt(i, matrix.compose(position.set(x, y + bob - 0.34, z), quaternion, scale.set(1, reach, 1)));
    roaming.move(i * 2, x, y + bob - 0.36, z);
    roaming.move(i * 2 + 1, x, y + bob + 0.62, z);
  };

  const applyDetail = (detail: number): void => {
    const active = Math.min(capacity, detail >= 0.9 ? 3 : detail >= 0.6 ? 2 : 1);
    for (const mesh of [bodies, lamps, beams]) mesh.count = active;
    roaming.mesh.count = active * 2;
  };
  applyDetail(ctx.quality.settings.detail);

  return {
    markers,
    applyDetail,
    update(dt, elapsed) {
      roaming.update(elapsed);
      // With reduced motion the drones hold station where they started: posed once, then left alone.
      if (still && primed) return;
      // Every drone is posed, drawn or not, so one that a higher tier switches on is where it should be.
      for (let i = 0; i < capacity; i++) {
        if (!still) travelled[i] = (travelled[i] + routes[i].speed * dt) % loops[i].length;
        pose(i, dt, elapsed);
      }
      primed = true;
      bodies.instanceMatrix.needsUpdate = true;
      lamps.instanceMatrix.needsUpdate = true;
      beams.instanceMatrix.needsUpdate = true;
      roaming.commit();
    },
    dispose() {
      // A broken one is put back first, while the batch it returns to still exists.
      for (const marker of markers) marker.handle.remove();
      markers.length = 0;
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      roaming.dispose();
      bin.dispose();
    },
  };
}

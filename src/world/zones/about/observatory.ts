/**
 * The landmark: an observatory on a walled mound. The mound, the drum and the stairs are
 * static; the violet dome with its slit and the telescope looking out of it turn together,
 * slowly, keeping the home planet in the eyepiece.
 */
import * as THREE from 'three';
import { C, DEG, DRUM, HALF_PI, HILL, MOUND, PLANET_ELEVATION, PLANET_HEADING, TAU, type Site } from './layout';
import { Sculpt, tint, type PlaceMaterials, type V3, type Xf } from './sculpt';

/** Height of the dome's turntable above the ground. */
const DOME_Y = MOUND.height + DRUM.height;
const DOME_RADIUS = 5.05;
/** Centre of the dome's sphere above the turntable. */
const DOME_LIFT = 0.4;
/** Half-width of the slit. */
const SLIT = 1.3;
/** The slit runs from the zenith down to this polar angle. */
const SLIT_LOW = 72 * DEG;
/** Telescope pivot above the turntable. */
const PIVOT_Y = 1.6;
/** The sweep across the planet's face: amplitude (rad) and angular rate (rad/s). */
const TRACK_SWING = 5 * DEG;
const TRACK_RATE = 0.13;

/** Local frame at `deg` round the mound: +X points outwards, +Z along the clockwise tangent. */
function radial(deg: number, y = 0, radius = 0): Xf {
  return { p: [Math.cos(deg * DEG) * radius, y, Math.sin(deg * DEG) * radius], r: [0, -deg * DEG, 0] };
}

export interface Observatory {
  /** Turns the dome and telescope; `elapsed` is the game clock in seconds. */
  update(elapsed: number): void;
  dispose(): void;
}

function buildMound(site: Site): void {
  const { batch, rich } = site;
  const s = batch.solid;
  const g = batch.glow;
  const around = rich ? 24 : 16;
  const { wall, wallHeight, top, height } = MOUND;

  s.push({ p: [HILL.x, site.y, HILL.z] });
  g.push({ p: [HILL.x, site.y, HILL.z] });

  // Retaining wall, the regolith it holds back, and the level top the drum stands on.
  s.cyl(wall, wall, wallHeight, around, C.hull, { p: [0, wallHeight / 2, 0] }, true);
  s.cyl(wall + 0.08, wall + 0.14, 0.26, around, C.trim, { p: [0, 0.13, 0] }, true);
  s.cyl(wall + 0.12, wall + 0.12, 0.16, around, C.trim, { p: [0, wallHeight, 0] });
  s.cyl(top, wall - 0.2, height - wallHeight - 0.08, around, C.ground, { p: [0, (height + wallHeight + 0.08) / 2, 0] }, true);
  s.sector(DRUM.radius - 0.1, top, 0, TAU, around, C.groundLight, height);

  // Pilasters break the wall into panels; each carries a small violet marker light.
  for (let deg = 15; deg < 360; deg += 30) {
    // The stairs and the hologram's projector own the stretch either side of the door.
    if (deg < 20 || deg > 320) continue;
    s.push(radial(deg, 0, wall));
    s.box(0.3, wallHeight + 0.1, 0.46, C.shade, { p: [0.02, (wallHeight + 0.1) / 2, 0] });
    if (rich) g.push(radial(deg, 0, wall)).box(0.06, 0.1, 0.2, tint(C.violet, 1.5), { p: [0.19, 0.7, 0] }).pop();
    s.pop();
  }

  s.pop();
  g.pop();

  batch.cylinder(HILL.x, site.y, HILL.z, wall + 0.1, wallHeight + 0.08);
  const slope: number[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    slope.push(HILL.x + Math.cos(a) * (wall - 0.1), site.y + wallHeight, HILL.z + Math.sin(a) * (wall - 0.1));
    slope.push(HILL.x + Math.cos(a) * top, site.y + height, HILL.z + Math.sin(a) * top);
  }
  batch.hull(slope);
}

function buildDrum(site: Site): void {
  const { batch } = site;
  const s = batch.solid;
  const g = batch.glow;
  const { radius, height, sides } = DRUM;
  const y0 = MOUND.height;
  const apothem = radius * Math.cos(Math.PI / sides);

  s.push({ p: [HILL.x, site.y, HILL.z] });
  g.push({ p: [HILL.x, site.y, HILL.z] });

  s.cyl(radius, radius, height, sides, C.hull, { p: [0, y0 + height / 2, 0] }, true);
  s.cyl(radius + 0.09, radius + 0.09, 0.42, sides, C.trim, { p: [0, y0 + 0.21, 0] }, true);
  s.cyl(radius + 0.06, radius + 0.06, 0.44, sides, C.violet, { p: [0, y0 + height - 0.72, 0] }, true);
  s.cyl(radius + 0.3, radius + 0.3, 0.26, sides, C.trim, { p: [0, y0 + height - 0.13, 0] });
  // The ring of light under the cornice is what picks the place out from across the outpost.
  g.cyl(radius + 0.12, radius + 0.12, 0.09, sides, tint(C.violet, 1.6), { p: [0, y0 + height - 0.36, 0] }, true);

  // Door, facing the road in.
  s.push(radial(0, y0));
  g.push(radial(0, y0));
  s.box(0.2, 2.35, 1.75, C.trim, { p: [apothem + 0.04, 1.175, 0] });
  s.box(0.12, 1.95, 1.2, C.violet, { p: [apothem + 0.13, 1, 0] });
  s.box(0.06, 0.3, 0.07, C.trim, { p: [apothem + 0.21, 1, 0.38] });
  g.cyl(0.24, 0.24, 0.05, 8, tint(C.glass, 1.25), { p: [apothem + 0.2, 1.42, 0], r: [0, 0, HALF_PI] });
  g.box(0.05, 0.09, 1, tint(C.glass, 1.25), { p: [apothem + 0.16, 2.14, 0] });
  s.pop();
  g.pop();

  // A lit window on every other facet.
  for (let deg = 45; deg < 360; deg += 45) {
    s.push(radial(deg, y0 + height * 0.5));
    g.push(radial(deg, y0 + height * 0.5));
    s.box(0.14, 1.5, 1.2, C.trim, { p: [apothem, 0, 0] });
    g.box(0.1, 1.22, 0.92, tint(C.glass, 1.25), { p: [apothem + 0.04, 0, 0] });
    s.pop();
    g.pop();
  }

  s.pop();
  g.pop();

  batch.cylinder(HILL.x, site.y + MOUND.wallHeight, HILL.z, radius + 0.1, MOUND.height + height - MOUND.wallHeight);
  const dome: number[] = [];
  for (const polar of [90, 60, 30]) {
    const r = DOME_RADIUS * Math.sin(polar * DEG);
    const y = site.y + DOME_Y + DOME_LIFT + DOME_RADIUS * Math.cos(polar * DEG);
    for (let i = 0; i < 10; i++) dome.push(HILL.x + Math.cos((i / 10) * TAU) * r, y, HILL.z + Math.sin((i / 10) * TAU) * r);
  }
  dome.push(HILL.x, site.y + DOME_Y + DOME_LIFT + DOME_RADIUS, HILL.z);
  batch.hull(dome);
}

/**
 * Stairs from the door down the east face of the mound to the bio pad: a porch that reaches
 * out over the slope, three steps down to the top of the wall and four more in front of it.
 * The treads are set so that each stays above the regolith it crosses.
 */
function buildStairs(site: Site): void {
  const { batch } = site;
  const s = batch.solid;
  const f = batch.flat;
  const y0 = MOUND.height;
  const width = 1.7;
  const porch = 7.4;
  /** [run, rise] of the flight on the slope and of the flight in front of the wall. */
  const flights: readonly (readonly [number, number, number])[] = [
    [3, 0.37, (y0 - 1.2) / 3],
    [4, 0.36, 0.24],
  ];

  s.push({ p: [HILL.x, site.y, HILL.z] });
  f.push({ p: [HILL.x, site.y, HILL.z] });
  s.box(porch - DRUM.radius + 0.1, 0.5, width + 0.3, C.trim, { p: [(porch + DRUM.radius - 0.1) / 2, y0 - 0.25, 0] });
  f.box(porch - DRUM.radius - 0.1, 0.05, width + 0.14, C.hull, { p: [(porch + DRUM.radius) / 2, y0 + 0.025, 0] });
  let x = porch;
  let top = y0;
  let wallTop = 0;
  for (const [count, run, rise] of flights) {
    for (let k = 0; k < count; k++) {
      top -= rise;
      s.box(run, top, width, C.trim, { p: [x + run / 2, top / 2, 0] });
      f.box(run - 0.05, 0.05, width - 0.1, C.hull, { p: [x + run / 2, top + 0.025, 0] });
      x += run;
    }
    if (wallTop === 0) wallTop = x;
  }
  const foot = x;
  for (const side of [-1, 1]) {
    const z = side * (width / 2 + 0.08);
    const rail: V3[] = [
      [DRUM.radius + 0.05, y0 + 0.95, z],
      [porch, y0 + 0.95, z],
      [foot - 0.18, top + 0.95, z],
    ];
    f.beam(rail[0], rail[1], 0.07, 0.07, C.trimLight);
    f.beam(rail[1], rail[2], 0.07, 0.07, C.trimLight);
    f.beam([porch, y0, z], rail[1], 0.07, 0.07, C.trimLight);
    f.beam([(porch + DRUM.radius) / 2, y0, z], [(porch + DRUM.radius) / 2, y0 + 0.95, z], 0.07, 0.07, C.trimLight);
    f.beam([wallTop, 1.2, z], [wallTop, 1.2 + 0.95 + 0.02, z], 0.07, 0.07, C.trimLight);
    f.beam([foot - 0.18, 0, z], rail[2], 0.07, 0.07, C.trimLight);
    s.box(0.2, 0.3, 0.2, C.trim, { p: [foot - 0.18, 0.15, z] });
  }
  s.pop();
  f.pop();

  // Only the flight in front of the wall is in anyone's way; the rest is inside the mound's collider.
  const half = (foot - wallTop) / 2;
  batch.box(HILL.x + wallTop + half / 2, site.y + 0.42, HILL.z, half / 2, 0.42, width / 2);
  batch.box(HILL.x + wallTop + half * 1.5, site.y + 0.18, HILL.z, half / 2, 0.18, width / 2);
}

/** The turning dome: collar, shell with its slit, shutter, and the telescope inside. */
function buildDome(site: Site, materials: PlaceMaterials): { group: THREE.Group; geometries: THREE.BufferGeometry[] } {
  const d = new Sculpt();
  const g = new Sculpt();
  const R = DOME_RADIUS;
  const around = site.full ? 20 : site.rich ? 16 : 12;
  const centre: V3 = [0, DOME_LIFT, 0];

  d.cyl(R + 0.11, R + 0.11, DOME_LIFT + 0.02, 24, C.hull, { p: [0, DOME_LIFT / 2, 0] }, true);
  d.cyl(R + 0.16, R + 0.16, 0.1, 24, C.trim, { p: [0, DOME_LIFT + 0.02, 0] }, true);

  // Shell. The slit has parallel edges, so every ring of panels starts and stops where the
  // slit crosses it instead of on a meridian; the rings near the zenith lose their front half.
  const rings: { polar: number; cut: boolean }[] = [
    { polar: 0, cut: true },
    { polar: 15 * DEG, cut: true },
    { polar: 30 * DEG, cut: true },
    { polar: 45 * DEG, cut: true },
    { polar: 59 * DEG, cut: true },
    { polar: SLIT_LOW, cut: true },
    { polar: SLIT_LOW, cut: false },
    { polar: HALF_PI, cut: false },
  ];
  const point = (ring: { polar: number; cut: boolean }, t: number, radius: number): V3 => {
    const rho = radius * Math.sin(ring.polar);
    const gap = ring.cut ? Math.asin(Math.min(1, SLIT / Math.max(rho, 1e-6))) : 0;
    const azimuth = gap + t * (TAU - 2 * gap);
    return [rho * Math.sin(azimuth), DOME_LIFT + radius * Math.cos(ring.polar), -rho * Math.cos(azimuth)];
  };
  const light = tint(C.violet);
  const dark = tint(C.violet, 0.82);
  const far = (p: V3): V3 => [p[0] * 2, DOME_LIFT + (p[1] - DOME_LIFT) * 2, p[2] * 2];
  for (let j = 0; j + 1 < rings.length; j++) {
    if (rings[j].polar === rings[j + 1].polar) continue;
    for (let i = 0; i < around; i++) {
      const a = point(rings[j], i / around, R);
      const b = point(rings[j], (i + 1) / around, R);
      const c = point(rings[j + 1], (i + 1) / around, R);
      const e = point(rings[j + 1], i / around, R);
      d.quad(a, b, c, e, (i + j) % 2 === 0 ? light : dark, far(c));
    }
  }
  // What shows through the slit: a dark lining and the observing floor.
  d.add(new THREE.SphereGeometry(R - 0.14, 12, 3, 0, TAU, 0, HALF_PI), C.trim, { p: centre }, true);
  d.sector(0, R - 0.1, 0, TAU, 16, C.trim, DOME_LIFT - 0.05);

  // Rails along both edges of the slit, each with a strip of light, and the sill between them.
  const step = 16 * DEG;
  for (let polar = -8 * DEG; polar < SLIT_LOW - 0.01; polar += step) {
    const mid = polar + step / 2;
    const tilt = HALF_PI - mid;
    for (const side of [-1, 1]) {
      d.box(0.26, (R + 0.05) * step + 0.06, 0.34, C.hull, {
        p: [side * (SLIT + 0.1), DOME_LIFT + (R + 0.05) * Math.cos(mid), -(R + 0.05) * Math.sin(mid)],
        r: [tilt, 0, 0],
      });
      g.box(0.08, (R + 0.05) * step, 0.06, tint(C.violet, 1.7), {
        p: [side * (SLIT + 0.1), DOME_LIFT + (R + 0.24) * Math.cos(mid), -(R + 0.24) * Math.sin(mid)],
        r: [tilt, 0, 0],
      });
    }
  }
  d.box(SLIT * 2 + 0.6, 0.4, 0.42, C.trim, {
    p: [0, DOME_LIFT + (R + 0.02) * Math.cos(SLIT_LOW + 0.03), -(R + 0.02) * Math.sin(SLIT_LOW + 0.03)],
    r: [HALF_PI - SLIT_LOW, 0, 0],
  });
  // The shutter, parked over the back of the dome.
  for (let polar = -44 * DEG; polar < -9 * DEG; polar += 12 * DEG) {
    const mid = polar + 6 * DEG;
    d.box(SLIT * 2 + 0.5, (R + 0.2) * 12 * DEG + 0.03, 0.14, C.hull, {
      p: [0, DOME_LIFT + (R + 0.2) * Math.cos(mid), -(R + 0.2) * Math.sin(mid)],
      r: [HALF_PI - mid, 0, 0],
    });
  }
  d.box(SLIT * 2 + 0.62, 0.3, 0.2, C.trim, {
    p: [0, DOME_LIFT + (R + 0.2) * Math.cos(-45 * DEG), -(R + 0.2) * Math.sin(-45 * DEG)],
    r: [HALF_PI + 45 * DEG, 0, 0],
  });

  // Telescope: pivots inside the dome and looks out through the slit at the planet's elevation.
  const lie: V3 = [HALF_PI, 0, 0];
  const tube = 0.95;
  const sides = site.rich ? 12 : 8;
  d.push({ p: [0, PIVOT_Y, 0], r: [PLANET_ELEVATION, 0, 0] });
  g.push({ p: [0, PIVOT_Y, 0], r: [PLANET_ELEVATION, 0, 0] });
  d.cyl(tube, tube, 8.7, sides, C.hull, { p: [0, 0, -2.85], r: lie }, true);
  d.cyl(tube + 0.08, tube + 0.08, 0.7, sides, C.trim, { p: [0, 0, 1.2], r: lie });
  d.cyl(tube + 0.06, tube + 0.06, 0.3, sides, C.trim, { p: [0, 0, -3.5], r: lie }, true);
  d.cyl(tube + 0.1, tube + 0.1, 0.36, sides, C.violet, { p: [0, 0, -5.12], r: lie }, true);
  d.cyl(tube + 0.15, tube + 0.15, 1.9, sides, C.shade, { p: [0, 0, -6.25], r: lie }, true);
  d.cyl(tube + 0.2, tube + 0.2, 0.14, sides, C.trim, { p: [0, 0, -7.2], r: lie });
  g.cyl(tube - 0.08, tube - 0.08, 0.04, sides, tint(C.glass, 1.05), { p: [0, 0, -7.29], r: lie });
  d.cyl(0.16, 0.16, 2.1, 6, C.trim, { p: [0, tube + 0.36, -5.3], r: lie });
  for (const dz of [-0.7, 0.7]) d.box(0.12, 0.36, 0.12, C.trimLight, { p: [0, tube + 0.18, -5.3 + dz] });
  d.pop();
  g.pop();

  const group = new THREE.Group();
  group.name = 'observatory-dome';
  const shell = new THREE.Mesh(d.build(), materials.paint);
  shell.castShadow = true;
  shell.receiveShadow = true;
  const lights = new THREE.Mesh(g.build(), materials.glow);
  group.add(shell, lights);
  return { group, geometries: [shell.geometry, lights.geometry] };
}

export function buildObservatory(site: Site, materials: PlaceMaterials): Observatory {
  buildMound(site);
  buildDrum(site);
  buildStairs(site);
  const dome = buildDome(site, materials);
  dome.group.position.set(HILL.x, site.y + DOME_Y, HILL.z);
  dome.group.rotation.y = PLANET_HEADING;
  site.batch.group.add(dome.group);

  const still = site.ctx.reducedMotion;
  return {
    update(elapsed) {
      if (still) return;
      dome.group.rotation.y = PLANET_HEADING + Math.sin(elapsed * TRACK_RATE) * TRACK_SWING;
    },
    dispose() {
      dome.group.removeFromParent();
      for (const geometry of dome.geometries) geometry.dispose();
    },
  };
}

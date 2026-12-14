/**
 * The Moon lander's three sections as geometry: a plain white drum two and a half times as
 * tall as it is wide, flat-topped, on four splayed legs in gold foil. (It is this site's own
 * model, shaped after the real crew Moon lander its plaque credits: rocket.ts. Nothing of
 * that maker's is drawn: no mark, no lettering, no livery.)
 *
 *   bay    the crew cabin at the very bottom, a drive-through: the ramp's doorway on the +Z
 *          side, the mating hatch on the -Z side, four side windows, three bells under the
 *          floor, the four legs
 *   tanks  the one large tank: a grey foot, two seams, a radiator on each flank, the hull number
 *   nose   the tank's dome and the flat top deck with its beacon
 *
 * (The ids are the launch complex's and the saved game's, and stay.) Each is sculpted in its
 * own space (origin at the centre of its base) into one painted geometry and one of lamps; the
 * bay's moving parts (ramp, mating shutter, the legs' rods) and the one pane every window is
 * glazed with are separate. The geometry is built once per detail level and shared by the
 * lander and by every loose copy of a section, so a copy set down on the stack cannot be told
 * from the stack.
 *
 * WHY THE WINDOWS ARE HOLES. The first launch every visitor makes is seen from where the rover
 * rides, so the cabin's wall is really open where its glass is: the four side windows
 * (LANDER.window) and a pane in each door (LANDER.pane: one in the ramp, which is the outer
 * hatch when raised, one in the mating shutter). `wall` cuts any ring of the hull for them,
 * facet by facet; the glass itself is one additive pane per opening (rocket.ts), and what is
 * solid behind each is colliders.ts's.
 *
 * RULES. No draw call beyond the lander's count (rocket.ts): the hull number is sculpted, not
 * printed. Every measure comes from LANDER and CABIN; what is written out here is trim.
 * Reckoned, not driven: nobody has yet seen any of it.
 *
 * DEBUG: none of its own. Triangles and draw calls are in the lander's `ShipDebug`
 * (`window.__zemanister.systems.flight.debug.ships.lander.counts`); `?rocketlab=1` stands a
 * loose tank and a loose top beside the pad.
 */
import * as THREE from 'three';
import { LANDER, PALETTE, ROCKET, type RocketStageId } from '../../config';
import { KIT_COLORS as C, Sculpt } from '../props';
import {
  APOTHEM,
  CABIN,
  HALF_PI,
  INNER,
  INNER_APOTHEM,
  LAMP,
  LANDER_NOZZLES,
  LEG_ANGLES,
  LEG_LENGTH,
  LEG_SPLAY,
  Lamps,
  R,
  RAMP_PANE_HALF,
  SHUTTER_PANE_HALF,
  SIDES,
  STEP,
  TAU,
  WINDOW_HALF_ANGLE,
  WORK_LIGHT,
  around,
  band,
  cap,
  mateHalfAngle,
  plate,
  rocketLod,
  shell,
  type V3,
} from './shared';

export interface SectionGeometry {
  body: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
  /** Bay only: the ramp, hanging from its hinge, and its lamps. */
  ramp?: THREE.BufferGeometry;
  rampLamps?: THREE.BufferGeometry;
  /** Bay only: the mating shutter, standing on its bottom edge. */
  door?: THREE.BufferGeometry;
  /** Bay only: one pane of glass, a unit square facing +Z; every window is this, scaled. */
  glass?: THREE.BufferGeometry;
  /** Bay only: one leg's sliding rod with its foot, hanging from where the leg leaves the hull. */
  legRod?: THREE.BufferGeometry;
}

const cache = new Map<string, SectionGeometry>();

/** The shared geometry of one section at the current detail level. */
export function sectionGeometry(id: RocketStageId): SectionGeometry {
  const key = `${id}@${rocketLod()}`;
  let found = cache.get(key);
  if (!found) {
    const rich = rocketLod() >= 1;
    found = id === 'bay' ? sculptBay(rich) : id === 'tanks' ? sculptTanks(rich) : sculptNose(rich);
    cache.set(key, found);
  }
  return found;
}

/** Release the shared geometry. Safe at any time: whatever still shows is uploaded again. */
export function disposeSectionGeometry(): void {
  for (const set of cache.values()) for (const geometry of Object.values(set)) geometry?.dispose();
  cache.clear();
}

const JOINT = R + 0.07;

/**
 * Where two sections meet, each carries half of the joint: a trim ring that ends exactly on
 * the seam, closed by a plate so that a section standing or hanging by itself is solid.
 */
function joint(s: Sculpt, y: number, below: boolean): void {
  if (below) band(s, y - 0.22, y, C.trim, JOINT);
  else band(s, y, y + 0.22, C.trim, JOINT);
  cap(s, JOINT, y, C.trim, below);
}

/** The collar and latches on the deck a section offers the next one: they vanish inside it once it is set down. */
function dockingDeck(s: Sculpt, y: number): void {
  s.cyl(2.2, 2.3, 0.1, SIDES, C.shade, { p: [0, y + 0.05, 0] });
  for (let i = 0; i < 8; i++) s.box(0.5, 0.12, 0.3, C.orange, { p: around(i * (TAU / 8), 2.72, y + 0.06), r: [0, i * (TAU / 8), 0] });
}

/* ---------------------------------------------------- a wall with gaps in it */

/** A gap in a wall of the cabin: the bearing of its middle, half the bearing it takes, and the heights it lies between. */
interface Gap {
  bearing: number;
  half: number;
  from: number;
  to: number;
}

/** Higher or lower than anything of the lander: a gap that runs from the bottom, or to the top. */
const FAR = 1e3;

/**
 * The gaps in a ring of corner radius `r` round the cabin: the ramp's doorway and the mating
 * doorway (as tall as `doorTop` and `mateTop`), then the four side windows. The doorway on the
 * +Z side is three whole facets; the mating doorway is cut by a plane, so how much of the ring
 * it takes depends on the ring; the windows' jambs lie along rays from the axis, the same for
 * every ring.
 */
function gaps(r: number, doorTop: number, mateTop: number): Gap[] {
  const sill = LANDER.floor + LANDER.window.sill;
  const head = LANDER.floor + LANDER.window.head;
  return [
    { bearing: 0, half: (CABIN.doorFacets.length / 2) * STEP, from: -FAR, to: doorTop },
    { bearing: Math.PI, half: mateHalfAngle(r), from: -FAR, to: mateTop },
    ...CABIN.windowFacets.map((facet) => ({ bearing: facet * STEP, half: WINDOW_HALF_ANGLE, from: sill, to: head })),
  ];
}

/** An angle brought into -π … π. */
function wrap(a: number): number {
  const x = a % TAU;
  return x > Math.PI ? x - TAU : x <= -Math.PI ? x + TAU : x;
}

/** The point `u` metres along facet `i` from its middle (towards the next facet), on a ring whose facets stand `apothem` from the axis. */
function onFacet(apothem: number, i: number, u: number, y: number): V3 {
  const a = i * STEP;
  return [Math.sin(a) * apothem + Math.cos(a) * u, y, Math.cos(a) * apothem - Math.sin(a) * u];
}

/** The point of a sixteen-sided ring of corner radius `r` on `bearing`. */
function onRing(r: number, bearing: number, y: number): V3 {
  const off = bearing - Math.round(bearing / STEP) * STEP;
  return around(bearing, (r * Math.cos(Math.PI / SIDES)) / Math.cos(off), y);
}

/**
 * A ring of the hull between two heights, facet by facet, with `open` left out of it: each
 * facet is laid in rows between the heights at which a gap begins or ends, and in every row
 * as the strips the gaps of that row leave of it. `inside` turns the faces inwards.
 */
function wall(s: Sculpt, r: number, y0: number, y1: number, color: string, inside: boolean, open: readonly Gap[]): void {
  const apothem = r * Math.cos(Math.PI / SIDES);
  const half = r * Math.sin(Math.PI / SIDES);
  const levels = [y0, y1];
  for (const gap of open) {
    if (gap.from > y0 && gap.from < y1) levels.push(gap.from);
    if (gap.to > y0 && gap.to < y1) levels.push(gap.to);
  }
  levels.sort((a, b) => a - b);
  const strip = (i: number, u0: number, u1: number, lo: number, hi: number): void => {
    const p00 = onFacet(apothem, i, u0, lo);
    const p10 = onFacet(apothem, i, u1, lo);
    const p11 = onFacet(apothem, i, u1, hi);
    const p01 = onFacet(apothem, i, u0, hi);
    if (inside) s.quad(p10, p00, p01, p11, color);
    else s.quad(p00, p10, p11, p01, color);
  };
  const gone: [number, number][] = [];
  for (let row = 0; row + 1 < levels.length; row++) {
    const lo = levels[row];
    const hi = levels[row + 1];
    if (hi - lo < 1e-4) continue;
    const mid = (lo + hi) / 2;
    for (let i = 0; i < SIDES; i++) {
      // What the gaps of this row take of the facet, as spans along it.
      gone.length = 0;
      for (const gap of open) {
        if (mid < gap.from || mid > gap.to) continue;
        const off = wrap(gap.bearing - i * STEP);
        const a0 = Math.max(-STEP / 2, off - gap.half);
        const a1 = Math.min(STEP / 2, off + gap.half);
        if (a1 - a0 > 1e-6) gone.push([apothem * Math.tan(a0), apothem * Math.tan(a1)]);
      }
      gone.sort((a, b) => a[0] - b[0]);
      let from = -half;
      for (const [g0, g1] of gone) {
        if (g0 - from > 1e-3) strip(i, from, g0, lo, hi);
        from = Math.max(from, g1);
      }
      if (half - from > 1e-3) strip(i, from, half, lo, hi);
    }
  }
}

/**
 * What lines a window through the thickness of the wall: two jambs along rays from the axis,
 * and a sill and a head that follow the facets the window crosses.
 */
function reveal(s: Sculpt, gap: Gap, color: string): void {
  const from = gap.bearing - gap.half;
  const to = gap.bearing + gap.half;
  s.quad(onRing(INNER, from, gap.from), onRing(INNER, from, gap.to), onRing(R, from, gap.to), onRing(R, from, gap.from), color);
  s.quad(onRing(INNER, to, gap.from), onRing(R, to, gap.from), onRing(R, to, gap.to), onRing(INNER, to, gap.to), color);
  const bearings = [from];
  for (let corner = (Math.floor(from / STEP + 0.5) + 0.5) * STEP; corner < to - 1e-6; corner += STEP) {
    if (corner > from + 1e-6) bearings.push(corner);
  }
  bearings.push(to);
  for (let k = 0; k + 1 < bearings.length; k++) {
    const a = bearings[k];
    const b = bearings[k + 1];
    // The sill faces up, the head down.
    s.quad(onRing(INNER, a, gap.from), onRing(R, a, gap.from), onRing(R, b, gap.from), onRing(INNER, b, gap.from), color);
    s.quad(onRing(INNER, a, gap.to), onRing(INNER, b, gap.to), onRing(R, b, gap.to), onRing(R, a, gap.to), color);
  }
}

/* --------------------------------------------------------------------- bay */

/** How bright a pane of glass is across its middle and along its frame (it is additive: this much of the glass colour is laid over what is behind it). */
const GLASS = { sheen: 0.05, rim: 0.3, frame: 0.06 } as const;

function sculptBay(rich: boolean): SectionGeometry {
  const s = new Sculpt();
  const l = new Lamps();
  const H = ROCKET.stages[0].height;
  const { floor, ceiling, door, mate, pane, portal: front } = LANDER;
  const { bottom, portal, leg } = CABIN;
  const hatch = CABIN.mate;

  // The hull's skin, open where the two portals and the four windows are.
  const outer = gaps(R, portal.top, hatch.top);
  wall(s, R, bottom, H, C.hull, false, outer);
  cap(s, R, bottom, C.trim, false);
  band(s, bottom, bottom + 0.24, C.trim, R + 0.07);
  band(s, 4.55, 4.67, C.trim, R + 0.05);
  joint(s, H, true);
  for (const gap of outer.slice(2)) reveal(s, gap, C.trim);

  // The deck the next section sits on: seen only while the stack is unfinished.
  dockingDeck(s, H);

  // Four foil spheres round the shoulder, over the legs.
  for (const a of LEG_ANGLES) s.ball(0.5, 10, 6, C.foil, { p: around(a, 3.5, 4.7) });

  // The ramp's portal: two cheeks, a lintel as tall as the raised ramp and a sill, flat-fronted.
  const depth = front - portal.back;
  const midZ = (front + portal.back) / 2;
  const cheek = portal.halfWidth - door.halfWidth;
  for (const side of [-1, 1]) {
    s.box(cheek, portal.top - bottom, depth, C.shade, { p: [side * (door.halfWidth + cheek / 2), (portal.top + bottom) / 2, midZ] });
    // Dark blocks down the face of each cheek, beside the doorway.
    for (let i = 0; i < 4; i++) {
      s.box(cheek + 0.02, 0.36, 0.04, C.trim, { p: [side * (door.halfWidth + cheek / 2), floor + 0.35 + i * 0.72, front + 0.005] });
    }
  }
  s.box(portal.halfWidth * 2, portal.top - door.top, depth, C.trim, { p: [0, (portal.top + door.top) / 2, midZ] });
  s.box(portal.halfWidth * 2, floor - bottom, depth, C.trim, { p: [0, (floor + bottom) / 2, midZ] });
  l.of(C.teal, 1.7).box(2.5, 0.1, 0.05, LAMP, { p: [0, door.top + 0.2, front + 0.02] });
  for (const side of [-1, 1]) l.of(C.yellow, 1.8).box(0.12, 0.12, 0.06, LAMP, { p: [side * 1.78, door.top + 0.25, front + 0.02] });

  // The mating portal: the same on the far side, and it is the collar the ship's gangway comes
  // up to. Its eight latches sit on its rim, behind its face.
  const hatchDepth = front - hatch.back;
  const hatchZ = -(front + hatch.back) / 2;
  const post = hatch.halfWidth - mate.halfWidth;
  for (const side of [-1, 1]) {
    s.box(post, hatch.top - bottom, hatchDepth, C.shade, { p: [side * (mate.halfWidth + post / 2), (hatch.top + bottom) / 2, hatchZ] });
    for (const y of [1.9, 3.1]) s.box(0.12, 0.5, 0.3, C.orange, { p: [side * (hatch.halfWidth + 0.06), y, -front + 0.2] });
    l.of(C.teal, 1.7).box(0.1, 1.6, 0.04, LAMP, { p: [side * (mate.halfWidth + post / 2), floor + 1.3, -front + 0.015] });
  }
  s.box(hatch.halfWidth * 2, hatch.top - mate.top, hatchDepth, C.trim, { p: [0, (hatch.top + mate.top) / 2, hatchZ] });
  s.box(hatch.halfWidth * 2, floor - bottom, hatchDepth, C.trim, { p: [0, (floor + bottom) / 2, hatchZ] });
  for (const x of [-1.2, 0, 1.2]) s.box(0.5, 0.12, 0.3, C.orange, { p: [x, hatch.top + 0.06, -front + 0.2] });
  s.box(0.5, 0.12, 0.3, C.orange, { p: [0, bottom - 0.06, -front + 0.2] });

  // Inside: a dark floor with guide lines, and walls and a ceiling that are never in the dark.
  cap(s, INNER, floor - 0.004, C.floor, true);
  wall(l.of(C.shade, 0.5), INNER, floor, ceiling, LAMP, true, gaps(INNER, FAR, FAR));
  cap(l.of(C.shade, 0.42), INNER, ceiling, LAMP, false);
  const trimmed = gaps(INNER - 0.02, FAR, FAR);
  wall(l.of(C.teal, 1.5), INNER - 0.02, ceiling - 0.5, ceiling - 0.38, LAMP, true, trimmed);
  wall(l.of(C.orange, 0.9), INNER - 0.02, floor + 0.02, floor + 0.3, LAMP, true, trimmed);
  // The backs of the two portals, which stand a little way into the cabin: lit as the walls are.
  const lit = l.of(C.shade, 0.5);
  const south = portal.back - 0.004;
  const north = -hatch.back + 0.004;
  for (const side of [-1, 1]) {
    // Each post beside a doorway: its face towards the cabin (drawn to face inwards on either side).
    const a = side * door.halfWidth;
    const b = side * portal.halfWidth;
    if (side > 0) lit.quad([b, floor, south], [a, floor, south], [a, door.top, south], [b, door.top, south], LAMP);
    else lit.quad([a, floor, south], [b, floor, south], [b, door.top, south], [a, door.top, south], LAMP);
    const c = side * mate.halfWidth;
    const d = side * hatch.halfWidth;
    if (side > 0) lit.quad([c, floor, north], [d, floor, north], [d, mate.top, north], [c, mate.top, north], LAMP);
    else lit.quad([d, floor, north], [c, floor, north], [c, mate.top, north], [d, mate.top, north], LAMP);
  }
  lit.quad([portal.halfWidth, door.top, south], [-portal.halfWidth, door.top, south], [-portal.halfWidth, ceiling, south], [portal.halfWidth, ceiling, south], LAMP);
  lit.quad([-hatch.halfWidth, mate.top, north], [hatch.halfWidth, mate.top, north], [hatch.halfWidth, ceiling, north], [-hatch.halfWidth, ceiling, north], LAMP);
  for (const z of [-1.1, 1.1]) l.of(WORK_LIGHT, 1.5).box(2.2, 0.05, 0.3, LAMP, { p: [0, ceiling - 0.03, z] });
  // The lane between the doors, and the ring of the helm pad in the middle of it.
  for (const side of [-1, 1]) l.of(C.yellow, 1.25).box(0.1, 0.02, 4.4, LAMP, { p: [side * 1.25, floor + 0.012, 0.05] });
  l.of(C.teal, 1.3)
    .push({ p: [LANDER.helm.x, 0, LANDER.helm.z] })
    .sector(LANDER.helm.radius - 0.12, LANDER.helm.radius, 0, TAU, LAMP, floor + 0.012)
    .pop();
  // A console against the east and the west wall, between each pair of windows.
  const desk = CABIN.console;
  for (const side of [-1, 1]) {
    const x = side * (INNER_APOTHEM - desk.depth / 2 - 0.01);
    s.box(desk.depth, desk.height, desk.width, C.shade, { p: [x, floor + desk.height / 2, 0] });
    s.box(desk.depth + 0.04, 0.06, desk.width + 0.04, C.trim, { p: [x, floor + desk.height + 0.03, 0] });
    l.of(C.teal, 1.2).box(desk.depth * 0.6, 0.02, desk.width * 0.7, LAMP, { p: [x, floor + desk.height + 0.07, 0] });
  }

  // Three bells under the floor: outside, then the throat seen from below.
  for (const nozzle of LANDER_NOZZLES) {
    const at: V3 = [nozzle.x, 0, nozzle.z];
    const y = CABIN.nozzle.y;
    const r = nozzle.radius;
    s.lathe([[r, y], [r * 0.78, y + 0.2], [r * 0.6, y + 0.38], [r * 0.54, bottom]], 10, C.trim, { p: at });
    s.lathe([[r * 0.48, bottom - 0.03], [r * 0.7, y + 0.2], [r - 0.04, y + 0.02]], 10, PALETTE.crater, { p: at });
  }

  // The four legs' fixed parts: a foil sleeve from the hull three quarters of the way to the
  // foot, its bracket, and two braces from under the floor to the sleeve's end.
  for (const a of LEG_ANGLES) {
    const top = around(a, leg.ring, leg.y);
    const knee = around(a, leg.ring + (LANDER.feet - leg.ring) * leg.sleeve, leg.y - (leg.y - leg.padHeight) * leg.sleeve);
    s.beam(top, knee, 0.36, 0.36, C.foil);
    s.box(0.6, 0.5, 0.4, C.trim, { p: around(a, leg.ring - 0.08, leg.y), r: [0, a, 0] });
    for (const side of [-1, 1]) s.beam(around(a + side * 0.21, R + 0.02, bottom + 0.15), knee, 0.14, 0.14, C.trimLight);
  }

  const body = s.build();
  const lamps = l.build();

  // The ramp, hanging from its hinge (the X axis): it runs up +Y when raised, deck towards -Z.
  // A frame round its glass: the hinge's rail, a stile down each side, and the foot beyond the pane.
  const { length, halfWidth } = LANDER.ramp;
  const { thickness } = CABIN.ramp;
  const ramp = new Sculpt();
  const rampLamps = new Lamps();
  ramp.box(halfWidth * 2, pane.from, thickness, C.hull, { p: [0, pane.from / 2, thickness / 2] });
  ramp.box(halfWidth * 2, length - pane.to, thickness, C.hull, { p: [0, (length + pane.to) / 2, thickness / 2] });
  ramp.cyl(0.09, 0.09, halfWidth * 2 + 0.2, 8, C.trim, { p: [0, 0, thickness / 2], r: [0, 0, HALF_PI] });
  ramp.box(halfWidth * 2 - 0.3, length - pane.to - 0.1, 0.02, C.trim, { p: [0, (length + pane.to) / 2, -0.008] });
  const cleats = rich ? 5 : 3;
  for (let i = 0; i < cleats; i++) {
    ramp.box(halfWidth * 2 - 0.6, 0.07, 0.03, C.trimLight, { p: [0, pane.to + 0.2 + (i * (length - pane.to - 0.4)) / (cleats - 1), -0.02] });
  }
  for (const side of [-1, 1]) {
    ramp.box(halfWidth - RAMP_PANE_HALF, pane.to - pane.from, thickness, C.hull, { p: [(side * (halfWidth + RAMP_PANE_HALF)) / 2, (pane.to + pane.from) / 2, thickness / 2] });
    ramp.box(0.12, length, 0.16, C.trim, { p: [side * (halfWidth - 0.06), length / 2, -0.06] });
    rampLamps.of(C.teal, 1.7).box(0.05, length - 0.3, 0.03, LAMP, { p: [side * (halfWidth - 0.06), length / 2, -0.15] });
    // The mark on the hatch, beyond its glass: a chevron pointing the way it opens.
    ramp.beam([side * 1.0, length - 0.35, thickness + 0.01], [0, length - 1.05, thickness + 0.01], 0.22, 0.04, C.trim);
  }

  // The mating shutter, standing on its bottom edge: a frame round its glass.
  const shutter = new Sculpt();
  const tall = hatch.travel;
  shutter.box(mate.halfWidth * 2, pane.from, 0.12, C.shade, { p: [0, pane.from / 2, 0] });
  shutter.box(mate.halfWidth * 2, tall - pane.to, 0.1, C.hull, { p: [0, (tall + pane.to) / 2, 0] });
  shutter.box(mate.halfWidth * 2, 0.06, 0.14, C.trim, { p: [0, pane.from - 0.03, 0] });
  for (const side of [-1, 1]) {
    shutter.box(mate.halfWidth - SHUTTER_PANE_HALF, pane.to - pane.from, 0.1, C.hull, { p: [(side * (mate.halfWidth + SHUTTER_PANE_HALF)) / 2, (pane.to + pane.from) / 2, 0] });
  }

  // One pane: a unit square facing +Z, faint across its middle and brighter along its frame.
  const glass = new Sculpt();
  const edge = 0.5;
  const core = edge - GLASS.frame;
  glass.quad([-core, -core, 0], [core, -core, 0], [core, core, 0], [-core, core, 0], C.glass);
  glass.quad([-edge, -edge, 0], [edge, -edge, 0], [core, -core, 0], [-core, -core, 0], C.glass);
  glass.quad([edge, -edge, 0], [edge, edge, 0], [core, core, 0], [core, -core, 0], C.glass);
  glass.quad([edge, edge, 0], [-edge, edge, 0], [-core, core, 0], [core, core, 0], C.glass);
  glass.quad([-edge, edge, 0], [-edge, -edge, 0], [-core, -core, 0], [-core, core, 0], C.glass);
  glass.fade((x, y) => (Math.max(Math.abs(x), Math.abs(y)) > edge - GLASS.frame / 2 ? GLASS.rim : GLASS.sheen));

  // One leg's rod and foot, hanging from where the leg leaves the hull: -Y runs down the strut,
  // +Z is outwards. It slides up into the sleeve; the foot is tipped so that it lies flat.
  const rod = new Sculpt();
  const hidden = LEG_LENGTH * leg.sleeve - leg.stroke - 0.2;
  rod.box(0.22, LEG_LENGTH - hidden, 0.22, C.trimLight, { p: [0, -(LEG_LENGTH + hidden) / 2, 0] });
  rod.push({ p: [0, -LEG_LENGTH, 0], r: [LEG_SPLAY, 0, 0] });
  rod.cyl(LANDER.footPad - 0.07, LANDER.footPad, leg.padHeight, 10, C.trim, { p: [0, -leg.padHeight / 2, 0] });
  rod.cyl(0.3, 0.3, 0.08, 8, C.shade, { p: [0, 0.04, 0] });
  rod.ball(0.17, 8, 5, C.trimLight, { p: [0, 0.1, 0] });
  rod.pop();

  return {
    body,
    lamps,
    ramp: ramp.build(),
    rampLamps: rampLamps.build(),
    door: shutter.build(),
    glass: glass.build(),
    legRod: rod.build(),
  };
}

/* ------------------------------------------------------------------- tanks */

/**
 * The hull number, Z-02, on the tank's south face: dark blocks a hair proud of the skin, on a
 * grid of 16 cm cells (0.8 m tall, 2.4 m across three facets, a glyph or two to a facet). It
 * is sculpted because a printed label is a draw call of its own, and the lander has none to
 * spare where it stands. Each bar: from (x, y) to (x, y) in cells, from a glyph's lower left.
 */
const MARK_CELL = 0.16;
const MARK: readonly { on: -1 | 0 | 1; bars: readonly (readonly [number, number, number, number])[] }[] = [
  { on: -1, bars: [[0, 4, 3, 5], [2, 3, 3, 4], [1, 2, 2, 3], [0, 1, 1, 2], [0, 0, 3, 1]] },
  { on: 0, bars: [[0, 2, 3, 3]] },
  { on: 0, bars: [[0, 4, 3, 5], [0, 0, 3, 1], [0, 1, 1, 4], [2, 1, 3, 4]] },
  { on: 1, bars: [[0, 4, 3, 5], [2, 3, 3, 4], [0, 2, 3, 3], [0, 1, 1, 2], [0, 0, 3, 1]] },
];

function hullNumber(s: Sculpt, base: number): void {
  const facetWidth = 2 * R * Math.sin(Math.PI / SIDES);
  MARK.forEach((glyph, n) => {
    // Four glyphs of three cells with a cell between them, centred on the south facet; `on`
    // says which facet a glyph lies on, and the gaps between glyphs fall on the hull's corners.
    const left = (n * 4 - 7.5) * MARK_CELL - glyph.on * facetWidth;
    const facet = (glyph.on + SIDES) % SIDES;
    for (const [x0, y0, x1, y1] of glyph.bars) {
      const u = left + ((x0 + x1) / 2) * MARK_CELL;
      const y = base + ((y0 + y1) / 2) * MARK_CELL;
      s.box((x1 - x0) * MARK_CELL, (y1 - y0) * MARK_CELL, 0.03, C.trim, { p: onFacet(APOTHEM + 0.005, facet, u, y), r: [0, facet * STEP, 0] });
    }
  });
}

function sculptTanks(rich: boolean): SectionGeometry {
  const s = new Sculpt();
  const l = new Lamps();
  const H = ROCKET.stages[1].height;

  band(s, 0, H, C.hull);
  joint(s, 0, false);
  joint(s, H, true);
  dockingDeck(s, H);

  // A grey foot and the tank's two seams.
  band(s, 0.22, 1.0, C.shade, R + 0.02);
  band(s, 2.3, 2.42, C.trim, R + 0.04);
  band(s, 4.7, 4.82, C.trim, R + 0.04);
  // Eight thin seams of the insulation, down every other corner of the hull.
  if (rich) for (let i = 0; i < SIDES; i += 2) plate(s, i + 0.5, 3.6, 0.06, 5.1, 0.03, C.shade, R);

  // A dark radiator on each flank.
  for (const i of [4, 12]) {
    plate(s, i, 3.55, 1.0, 4.4, 0.06, C.trim);
    if (rich) for (const y of [1.6, 3.55, 5.5]) plate(s, i, y, 1.08, 0.1, 0.1, C.trimLight);
  }

  // Running lights: tall teal bars on the quarters, short yellow ones under the dome.
  for (const i of [2, 6, 10, 14]) {
    plate(l.of(C.teal, 1.7), i, 3.55, 0.12, 2.0, 0.06, LAMP);
    plate(s, i, 3.55, 0.3, 2.3, 0.04, C.trim);
  }
  for (const i of [1, 15, 7, 9]) plate(l.of(C.yellow, 1.7), i, 6.4, 0.5, 0.08, 0.05, LAMP);

  hullNumber(s, 3.15);

  return { body: s.build(), lamps: l.build() };
}

/* -------------------------------------------------------------------- nose */

/** Height of the beacon lamp above the base of the top section. */
export const NOSE_BEACON_Y = ROCKET.stages[2].height - 0.16;

function sculptNose(rich: boolean): SectionGeometry {
  const s = new Sculpt();
  const l = new Lamps();

  // The tank's dome: a straight foot, two shoulders and a flat top deck 2.9 m up.
  band(s, 0, 0.5, C.hull);
  joint(s, 0, false);
  band(s, 0.42, 0.54, C.trim, R + 0.04);
  band(s, 0.5, 1.3, C.hull, R, 2.85);
  band(s, 1.3, 2.2, C.hull, 2.85, 2.3);
  band(s, 2.2, 2.8, C.shade, 2.3, 1.5);
  band(s, 2.8, 2.9, C.trim, 1.5);
  cap(s, 1.5, 2.9, C.trim, true);
  shell(l.of(C.teal, 1.6), 1.53, 2.8, 2.88, LAMP);

  // On the deck: an equipment drum, and the mast the beacon stands on.
  s.cyl(1.0, 1.0, 0.3, 12, C.shade, { p: [0, 3.05, 0] });
  s.cyl(0.04, 0.07, NOSE_BEACON_Y - 0.14 - 3.2, 6, C.trimLight, { p: [0, (NOSE_BEACON_Y - 0.14 + 3.2) / 2, 0] });
  // The beacon itself burns steadily; what flashes is its halo (rocket.ts).
  l.of(C.danger, 0.9).ball(0.16, 8, 5, LAMP, { p: [0, NOSE_BEACON_Y, 0] });

  // A service hatch facing the tower's arm on the -X side, its sill 1.05 m up (TOWER.armY): a
  // small dormer, since the dome leans away there.
  s.box(0.75, 1.2, 1.0, C.trim, { p: [-2.575, 1.65, 0] });
  s.box(0.04, 1.0, 0.8, C.shade, { p: [-2.96, 1.6, 0] });
  l.of(C.glass, 1.25).box(0.03, 0.3, 0.3, LAMP, { p: [-2.985, 1.85, 0] });
  l.of(C.teal, 1.7).box(0.03, 0.07, 0.7, LAMP, { p: [-2.985, 2.2, 0] });

  if (rich) {
    // A small dish on a boom at the back of the deck.
    const boom = around(Math.PI, 1.75, 3.35);
    s.beam(around(Math.PI, 1.2, 2.9), boom, 0.1, 0.1, C.trimLight);
    s.lathe([[0.001, 0], [0.3, 0.05], [0.6, 0.2]], 10, C.hull, { p: boom, r: [-0.9, 0, 0] });
    s.lathe([[0.001, 0.02], [0.3, 0.07], [0.6, 0.22]], 10, C.shade, { p: boom, r: [-0.9, 0, 0] }, true);
  }

  return { body: s.build(), lamps: l.build() };
}

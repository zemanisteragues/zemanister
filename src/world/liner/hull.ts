/**
 * The Mars ship from outside: a plain steel cylinder five and a half times as tall as it is
 * wide, with a smooth pointed nose and no shoulder; two small flaps high on the nose and two
 * large ones low on the tail; bright banded steel on the half that faces the lane and black on
 * the other, the edge between them running straight up through the flaps; four stub legs, six
 * engine bells (three small inside three large), a lift rail up the middle of the steel side
 * and a shield of glass in the nose.
 *
 * WHAT IT DRAWS, and what it costs in the main pass (the plan's fifteen, counted as
 * scripts/perf.mjs counts):
 *   the hull      1   skin, seams, welds, bells, engine deck, leg and flap fairings, portal,
 *                     rails, their buffer, the number's plate. THE ONE CASTER of the ship.
 *   lamps         1   fairing bars, lintel, rail strips, the beacon's lamp; and, switched by
 *                     draw range, the aft flaps' tip lamps (only while they stand) and the
 *                     window plugs (only while the rooms are not drawn)
 *   flaps         4   a mirror turns faces inside out, so left and right cannot be instanced
 *   legs          2   struts and feet, instanced
 *   outer lift    3   the platform, its lip (ramp, gate, or folded back), its lamps (with the
 *                     gangway's four hoops of light, switched by draw range)
 *   shutter       1
 *   beacon        1   the halo that flashes on the tip (its lamp is in the lamps)
 *   flames        1   only while they burn
 *   hull number   1   medium detail and up
 * Low detail: no seams, welds, worn tiles, hull number or beacon halo: thirteen.
 * WHILE IT STANDS on a pad, on the tiers below full detail (`MERGE_BELOW`, `setMerged`): the
 * four flaps and the legs as one mesh, five fewer. No flames burn then either: nine at medium
 * detail, seven at low. The hull stays a mesh of its own, the one caster, so the ship's shadow
 * is what it always was.
 *
 * WHY THE HOLES. A window is a hole in the skin, plugged by a lamp in glass colour while the
 * rooms are not drawn (the far model) and open while they are: a rover on the lift sees into
 * the ship, and one inside sees out. The rooms themselves are rooms.ts.
 *
 * RULES. Nothing here decides when anything happens: liner.ts poses it. The hull never leans
 * (a rover is in it): `lean` tips the flames. Every mesh but the hull has `castShadow` false.
 * Nothing is allocated after the build but by `dispose`. No lettering but the hull number, in
 * the site's own mono; no mark, no flag, no livery: steel and black and nothing else.
 *
 * DEBUG: none of its own; `…flight.debug.ships.liner` (liner.ts) reads `calls` and `triangles`.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { HaloMaterial } from '../materials';
import { KIT_COLORS as C, Sculpt, paintMaterial } from '../props';
import { LAMP, Lamps, haloTexture, lampPaint, makePlume, type Plume } from '../rocket';
import { makeLabel, type Label } from '../text';
import {
  APOTHEM,
  BUFFER,
  DOOR,
  ENGINE_DECK,
  ENGINES,
  FLAPS,
  HALF_PI,
  HULL_NUMBER,
  LEG_LENGTH,
  LEG_SPLAY,
  LEGS,
  LIFT,
  R,
  RAIL,
  RING,
  RINGS,
  SHIELD_TOP,
  SIDES,
  SKIRT,
  STATIONS,
  STEP,
  TIP,
  TIP_RADIUS,
  WINDOW_ROWS,
  around,
  facetQuad,
  facetWidth,
  hullRadius,
  inPortal,
  isSteel,
  linerLod,
  linerStill,
  ringAt,
  smooth,
  windowIn,
} from './shared';
import { SHEEN_MASK, STEEL, TILE, makeSteel, steelTone, tileTone, type Steel } from './steel';

export interface Hull {
  /** Everything outside. Hang it in the ship's group. */
  readonly group: THREE.Group;
  /** The build, in slices: call each once, in order. */
  readonly steps: readonly (() => void)[];
  readonly steel: Steel;
  /** The flaps' hinge angles, radians folded towards +Z from spread flat. */
  setFlaps(forward: number, aft: number): void;
  /** 0 stowed in their fairings … 1 standing. */
  setLegs(t: number): void;
  /**
   * The outer lift's platform: the height of its deck's top above the ship's base; how far it
   * is unfolded (0 upright over the door, 1 level); and its lip's angle about its hinge
   * (`LIP.ramp` down to the ground, `LIP.gate` standing on the deck, `LIP.stowed` folded back
   * onto it).
   */
  setPlatform(y: number, fold: number, lip: number): void;
  /** The cargo door's shutter: 0 shut … 1 rolled up. */
  setShutter(t: number): void;
  /** The window plugs of the far model (off while the rooms are drawn), and the aft flaps' tip lamps (on only while they stand). */
  setLamps(plugs: boolean, tips: boolean): void;
  /** The gangway's four hoops of light. */
  setHoops(on: boolean): void;
  /** The beacon's flashing halo (steady lamps always burn). */
  setLights(on: boolean): void;
  /** It stands on a pad, flaps at rest and legs down: where `merged` is on, the flaps and the legs are then one mesh. */
  setStanding(standing: boolean): void;
  /** The flaps and the legs of a standing ship as one mesh (see `MERGE_BELOW`): on or off. Built the first time it is wanted. */
  setMerged(on: boolean): void;
  readonly merged: boolean;
  setThrust(level: number, vacuum: number): void;
  setLean(x: number, z: number): void;
  /** `ground`: metres from the plane the exhaust leaves to the ground it strikes. */
  update(elapsed: number, ground: number): void;
  /** Draw calls of the main pass with everything on, and triangles, as built. */
  readonly calls: number;
  readonly triangles: number;
  dispose(): void;
}

/**
 * The plan's first remedy for a view over its budget with the ship on a pad, and those views
 * are over it on the two lower tiers (scripts/perf.mjs, the ports of Earth and Mars): while
 * the ship stands (flaps at rest, legs down), the four flaps and the legs are drawn as ONE
 * mesh, five draw calls fewer, vertex for vertex where they stood. On below this level of
 * detail (`linerLod`: 2 is full); at full detail off as planned, and there
 * `…flight.debug.ships.liner.setMerged(true)` switches it on for a measurement. Nothing of it
 * is built until a ship first stands with it on. The hull is left out of it: it is the one
 * mesh that casts, and flaps and legs welded to it would begin to throw shadows of their own.
 * Reckoned, not driven.
 */
const MERGE_BELOW = 2;

/** The lip's three poses, radians about its hinge on the platform's outer edge (0: flat, straight out). */
export const LIP = { ramp: LIFT.slope, gate: -HALF_PI, stowed: -Math.PI } as const;

/** Scuffed tiles, high detail only: [ring, facet]. */
const WORN: readonly (readonly [number, number])[] = [[2, 9], [5, 14], [7, 7], [9, 12], [12, 16], [14, 8], [17, 11]];
/** Each ring's one vertical weld runs up the first corner of this facet (both its neighbours steel, and clear of the portal). */
const WELDS: readonly number[] = [2, 21, 4, 0, 22, 3, 20, 1, 5, 23, 2, 21, 4, 22, 3, 20, 5, 3, 21, 4];
/** Ring lines that carry a heavier seam: the top of the skirt, the dome between the tanks, the cargo deck. */
const HEAVY: readonly number[] = [3, 10, 16];
/** The hull number's plate, between the rails. */
const NUMBER = { y: 6.5, width: 3, height: 1.5, back: 5.7, front: 6.06 } as const;

const _matrix = new THREE.Matrix4();
const _turn = new THREE.Matrix4();
const _slide = new THREE.Matrix4();

/** A 24-sided disc across the hull at height `y`, its corners on the hull's. */
function disc(s: Sculpt, r: number, y: number, color: string, up: boolean): void {
  if (up) s.add(new THREE.CircleGeometry(r, SIDES, STEP / 2 - HALF_PI), color, { p: [0, y, 0], r: [-HALF_PI, 0, 0] });
  else s.add(new THREE.CircleGeometry(r, SIDES, HALF_PI - STEP / 2), color, { p: [0, y, 0], r: [HALF_PI, 0, 0] });
}

/** Half of a drum about +Y, four flat faces: the half that faces +Z (`south`) or -Z. `top` may differ, for a point. */
function halfDrum(s: Sculpt, radius: number, top: number, height: number, south: boolean, color: string, y: number): void {
  s.add(new THREE.CylinderGeometry(top, radius, height, 4, 1, true, south ? -HALF_PI : HALF_PI, Math.PI), color, { p: [0, y, 0] });
}

function triangles(geometry: THREE.BufferGeometry): number {
  const index = geometry.getIndex();
  return (index ? index.count : geometry.getAttribute('position').count) / 3;
}

/** Steel first, then the rest, as one geometry: `steel` is how many of its vertices are steel. */
function join(steel: Sculpt, rest: Sculpt): { geometry: THREE.BufferGeometry; steel: number } {
  const a = steel.build();
  const b = rest.build();
  const geometry = new Sculpt().merge(a).merge(b).build();
  const count = a.getAttribute('position').count;
  a.dispose();
  b.dispose();
  return { geometry, steel: count };
}

/* -------------------------------------------------------------------- skin */

/** The skin and its seams, into `steel` (what the sheen is laid on) and `rest` (everything else of the hull). */
function sculptSkin(steel: Sculpt, rest: Sculpt): void {
  const lod = linerLod();
  const worn = (ring: number, facet: number): boolean => lod === 2 && WORN.some(([r, f]) => r === ring && f === facet);

  // The skin, band by band: whole facets, the frames round the windows, nothing where the portal stands.
  for (let k = 0; k + 1 < STATIONS.length; k++) {
    const y0 = STATIONS[k];
    const y1 = STATIONS[k + 1];
    const r0 = hullRadius(y0);
    const r1 = hullRadius(y1);
    const ring = ringAt((y0 + y1) / 2);
    for (let i = 0; i < SIDES; i++) {
      if (inPortal(i, y0, y1)) continue;
      const bright = isSteel(i) || y0 >= SHIELD_TOP - 1e-6;
      const into = bright ? steel : rest;
      const color = bright ? steelTone(ring) : worn(ring, i) ? TILE.worn : tileTone(ring);
      const row = windowIn(i, y0, y1);
      if (!row) {
        facetQuad(into, i, y0, y1, r0, r1, color);
        continue;
      }
      const f0 = row.frame / facetWidth(r0);
      const f1 = row.frame / facetWidth(r1);
      facetQuad(into, i, y0, y1, r0, r1, color, false, 0, f0, 0, f1);
      facetQuad(into, i, y0, y1, r0, r1, color, false, 1 - f0, 1, 1 - f1, 1);
    }
  }
  disc(steel, TIP_RADIUS, TIP, STEEL.c, true);

  if (lod >= 1) {
    // A seam at every ring line of the steel side (not across the crew deck's panes, not through the portal), and one weld up each ring.
    for (let k = 1; k <= RINGS; k++) {
      if (k === 19) continue;
      const y = SKIRT + k * RING;
      const half = HEAVY.includes(k) ? 0.07 : 0.03;
      for (let i = 0; i < SIDES; i++) {
        if (!isSteel(i) || inPortal(i, y - half, y + half)) continue;
        facetQuad(rest, i, y - half, y + half, R + 0.01, R + 0.01, STEEL.seam);
      }
    }
    for (let k = 0; k < RINGS; k++) {
      const a = (WELDS[k] - 0.5) * STEP;
      rest.box(0.05, RING - 0.1, 0.02, STEEL.seam, { p: around(a, R + 0.004, SKIRT + (k + 0.5) * RING), r: [0, a, 0] });
    }
  }
}

/** What stands on and under the skin: the engines, the fairings, the portal, the rails, the number's plate. */
function sculptFittings(steel: Sculpt, rest: Sculpt): void {
  const lod = linerLod();

  // Under the skirt: its dark inside, the plate that closes it, six bells with their exits on its lip.
  for (let i = 0; i < SIDES; i++) facetQuad(rest, i, SKIRT, ENGINE_DECK, R - 0.06, R - 0.06, C.trim, true);
  disc(rest, R - 0.06, ENGINE_DECK, C.trim, false);
  const sides = lod >= 1 ? 12 : 8;
  for (const engine of ENGINES) {
    const at = { p: [engine.x, 0, engine.z] as const };
    const top = SKIRT + engine.length;
    rest.lathe([[engine.radius, SKIRT], [engine.radius * 0.72, SKIRT + engine.length * 0.4], [engine.radius * 0.5, SKIRT + engine.length * 0.8], [engine.radius * 0.45, top]], sides, C.trim, at);
    // The throat, seen from below.
    rest.lathe([[engine.radius * 0.4, top - 0.05], [engine.radius * 0.66, SKIRT + engine.length * 0.4], [engine.radius - 0.05, SKIRT + 0.02]], sides, PALETTE.crater, at);
    if (top < ENGINE_DECK - 0.01) rest.cyl(engine.radius * 0.45, engine.radius * 0.45, ENGINE_DECK - top, 8, C.trim, { p: [engine.x, (ENGINE_DECK + top) / 2, engine.z] });
  }

  // The legs' fairings on the diagonals, tapered at the top, each with the bracket its strut hangs from.
  const fairing = LEGS.fairing;
  for (const a of LEGS.angles) {
    const turn = [0, a, 0] as const;
    const body = fairing.y1 - fairing.taper - fairing.y0;
    steel.box(fairing.width, body, fairing.proud, STEEL.b, { p: around(a, APOTHEM + fairing.proud / 2 - 0.05, fairing.y0 + body / 2), r: turn });
    steel.box(fairing.width * 0.62, fairing.taper, fairing.proud * 0.6, STEEL.b, { p: around(a, APOTHEM + fairing.proud * 0.3 - 0.05, fairing.y1 - fairing.taper / 2), r: turn });
    rest.box(0.7, 0.5, 0.3, C.trim, { p: around(a, LEGS.hinge.ring - 0.1, LEGS.hinge.y), r: turn });
  }

  // The flaps' hinge fairings, due east and west: steel on the half that faces the lane, tile on the other.
  const aft = FLAPS.aft.fairing;
  const forward = FLAPS.forward;
  const chord = Math.hypot(forward.base[0] - forward.top[0], forward.top[1] - forward.base[1]);
  const lean = Math.atan2(forward.base[0] - forward.top[0], forward.top[1] - forward.base[1]);
  for (const side of [-1, 1]) {
    for (const south of [true, false]) {
      const into = south ? steel : rest;
      const color = south ? STEEL.b : TILE.a;
      // Aft: a drum up the tail, pointed at the top.
      into.push({ p: [side * R, 0, 0] });
      const body = aft.y1 - aft.point - aft.y0;
      halfDrum(into, aft.radius, aft.radius, body, south, color, aft.y0 + body / 2);
      halfDrum(into, aft.radius, 0.05, aft.point, south, color, aft.y1 - aft.point / 2);
      into.pop();
      // Forward: along the hinge's chord, which leans in with the nose; pointed at both ends.
      into.push({ p: [side * (forward.base[0] + forward.top[0]) / 2, (forward.base[1] + forward.top[1]) / 2, 0], r: [0, 0, side * lean] });
      const point = forward.fairing.point;
      halfDrum(into, forward.fairing.radius, forward.fairing.radius, chord - 2 * point, south, color, 0);
      halfDrum(into, forward.fairing.radius, 0.05, point, south, color, (chord - point) / 2);
      halfDrum(into, 0.05, forward.fairing.radius, point, south, color, -(chord - point) / 2);
      into.pop();
    }
    rest.add(new THREE.CircleGeometry(aft.radius, 8), C.trim, { p: [side * R, aft.y0, 0], r: [HALF_PI, 0, 0] });
  }

  // The portal of the cargo door, flat-fronted on three facets: two cheeks, a lintel and a sill.
  // Its inner end stops 2 cm short of the bay's lining, and its sill 6 mm under the bay's floor,
  // so that neither lies in the same plane as what the rooms draw there.
  const portal = DOOR.portal;
  const back = DOOR.inner + 0.02;
  const depth = portal.front - back;
  const midZ = (portal.front + back) / 2;
  const cheek = portal.halfWidth - DOOR.halfWidth;
  for (const side of [-1, 1]) {
    rest.box(cheek, portal.top - portal.bottom, depth, STEEL.b, { p: [side * (DOOR.halfWidth + cheek / 2), (portal.top + portal.bottom) / 2, midZ] });
    for (let n = 0; n < 4; n++) rest.box(cheek + 0.02, 0.36, 0.04, C.trim, { p: [side * (DOOR.halfWidth + cheek / 2), DOOR.sill + 0.45 + n * 0.72, portal.front + 0.005] });
  }
  rest.box(portal.halfWidth * 2, portal.top - DOOR.top, depth, STEEL.seam, { p: [0, (portal.top + DOOR.top) / 2, midZ] });
  rest.box(portal.halfWidth * 2, DOOR.sill - 0.006 - portal.bottom, depth, C.trim, { p: [0, (DOOR.sill - 0.006 + portal.bottom) / 2, midZ] });

  // The rails, from just over the ground to the portal's top, and the buffer across their foot:
  // a rover on the grounded platform stops against it instead of rolling under the ship.
  for (const side of [-1, 1]) {
    rest.box(RAIL.width, RAIL.top - RAIL.bottom, RAIL.front - RAIL.back, STEEL.seam, { p: [side * RAIL.x, (RAIL.top + RAIL.bottom) / 2, (RAIL.front + RAIL.back) / 2] });
  }
  rest.box(BUFFER.halfWidth * 2, BUFFER.height, BUFFER.front - BUFFER.back, C.trim, { p: [0, BUFFER.height / 2, (BUFFER.front + BUFFER.back) / 2] });
  for (let n = 0; n < 6; n++) rest.box(0.38, BUFFER.height - 0.16, 0.03, C.yellow, { p: [-BUFFER.halfWidth + 0.4 + n * 0.76, BUFFER.height / 2, BUFFER.front + 0.012] });

  // The plate the hull number is set on.
  if (lod >= 1) steel.box(NUMBER.width, NUMBER.height, NUMBER.front - NUMBER.back, STEEL.c, { p: [0, NUMBER.y, (NUMBER.front + NUMBER.back) / 2] });
}

/* ------------------------------------------------------------------- lamps */

/** The hull's lamps as one geometry in three runs: the aft flaps' tip lamps, what always burns, the window plugs. */
function sculptLamps(): { geometry: THREE.BufferGeometry; tips: number; fixed: number; plugs: number } {
  const tips = new Lamps();
  const fixed = new Lamps();
  const plugs = new Lamps();

  // Faint teal on the tip of each aft flap, where it stands on a pad.
  const stand = (35 * Math.PI) / 180;
  for (const side of [-1, 1]) {
    tips.of(C.teal, 1.3).box(0.1, 1.6, 0.1, LAMP, { p: [side * (R + 6.06 * Math.cos(stand)), FLAPS.aft.y + 4, 6.06 * Math.sin(stand)] });
  }

  for (const a of LEGS.angles) {
    fixed.of(C.teal, 1.7).box(0.12, 2.3, 0.06, LAMP, { p: around(a, APOTHEM + LEGS.fairing.proud - 0.02, 5.2), r: [0, a, 0] });
  }
  fixed.of(C.teal, 1.7).box(2.9, 0.1, 0.05, LAMP, { p: [0, (DOOR.portal.top + DOOR.top) / 2, DOOR.portal.front + 0.02] });
  for (const side of [-1, 1]) {
    fixed.of(C.teal, 1.6).box(0.06, RAIL.top - RAIL.bottom - 1, 0.03, LAMP, { p: [side * RAIL.x, (RAIL.top + RAIL.bottom) / 2, RAIL.front + 0.012] });
  }
  // The beacon's lamp: it burns steadily, and its halo flashes round it.
  fixed.of(C.danger, 0.9).ball(0.16, 8, 5, LAMP, { p: [0, TIP + 0.1, 0] });

  for (const row of WINDOW_ROWS) {
    const r0 = hullRadius(row.y0);
    const r1 = hullRadius(row.y1);
    const f0 = row.frame / facetWidth(r0);
    const f1 = row.frame / facetWidth(r1);
    for (const i of row.facets) facetQuad(plugs.of(C.glass, 1.25), i, row.y0, row.y1, r0 - 0.03, r1 - 0.03, LAMP, false, f0, 1 - f0, f1, 1 - f1);
  }

  const a = tips.build();
  const b = fixed.build();
  const c = plugs.build();
  const geometry = new Sculpt().merge(a).merge(b).merge(c).build();
  const counts = { geometry, tips: a.getIndex()?.count ?? 0, fixed: b.getIndex()?.count ?? 0, plugs: c.getIndex()?.count ?? 0 };
  a.dispose();
  b.dispose();
  c.dispose();
  return counts;
}

/* ------------------------------------------------------------------- flaps */

/** One flap, hanging from its hinge line (+Y), spread flat towards `side` × X: tile on the face that looks north, steel on the other. */
function sculptFlap(corners: readonly (readonly [number, number])[], thickness: number, side: number): { geometry: THREE.BufferGeometry; steel: number } {
  const outline = side > 0 ? corners : corners.map(([u, v]) => [-u, v] as const).reverse();
  const steel = new Sculpt();
  const rest = new Sculpt();
  steel.prism(outline, thickness / 2, STEEL.b, { p: [0, 0, thickness / 4] });
  rest.prism(outline, thickness / 2, TILE.a, { p: [0, 0, -thickness / 4] });
  return join(steel, rest);
}

/* --------------------------------------------------------------- the build */

export function makeHull(): Hull {
  const lod = linerLod();
  const group = new THREE.Group();
  group.name = 'liner-outside';
  const steel = makeSteel();
  const owned: { dispose(): void }[] = [];
  let calls = 0;
  let tris = 0;

  /** The flaps and the legs in one, for a ship that stands (see `MERGE_BELOW`). */
  let whole: THREE.Mesh | null = null;
  let merge = lod < MERGE_BELOW;
  let standing = false;
  let lamps: THREE.Mesh | null = null;
  let lampRuns = { tips: 0, fixed: 0, plugs: 0 };
  let showPlugs = true;
  let showTips = true;
  const flaps: { mesh: THREE.Mesh; side: number; aft: boolean }[] = [];
  let struts: THREE.InstancedMesh | null = null;
  let feet: THREE.InstancedMesh | null = null;
  let platform: THREE.Group | null = null;
  let lip: THREE.Mesh | null = null;
  let liftLamps: THREE.Mesh | null = null;
  let hoopRun = { fixed: 0, hoops: 0 };
  let showHoops = false;
  let shutter: THREE.Mesh | null = null;
  let halo: THREE.Sprite | null = null;
  let flare: HaloMaterial | null = null;
  let lit = true;
  let flames: Plume | null = null;
  let label: Label | null = null;
  let thrust = 0;
  let vacuum = 0;

  /** A painted part of the ship: lit by the sun and shadowed by the hull, casting nothing itself. */
  const part = (geometry: THREE.BufferGeometry, name: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, paintMaterial());
    mesh.name = name;
    mesh.receiveShadow = true;
    owned.push(geometry);
    calls++;
    tris += triangles(geometry);
    return mesh;
  };

  const applyLamps = (): void => {
    if (!lamps) return;
    const from = showTips ? 0 : lampRuns.tips;
    lamps.geometry.setDrawRange(from, lampRuns.tips - from + lampRuns.fixed + (showPlugs ? lampRuns.plugs : 0));
  };

  /**
   * The flaps and the legs as they stand now, in one geometry, each vertex steel or not as it
   * was. Like each of them it is lit by the sun, shadowed by the hull and casts nothing.
   */
  const weld = (): THREE.Mesh | null => {
    if (!struts || !feet || flaps.length < 4) return null;
    const all = new Sculpt();
    const masks: ArrayLike<number>[] = [];
    const take = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): void => {
      all.merge(geometry, matrix);
      const mask = geometry.getAttribute(SHEEN_MASK);
      masks.push(mask ? mask.array : new Float32Array(geometry.getAttribute('position').count));
    };
    for (const flap of flaps) {
      const mount = flap.mesh.parent;
      if (!mount) continue;
      mount.updateMatrix();
      flap.mesh.updateMatrix();
      take(flap.mesh.geometry, _matrix.multiplyMatrices(mount.matrix, flap.mesh.matrix));
    }
    for (const legs of [struts, feet]) {
      for (let i = 0; i < LEGS.angles.length; i++) {
        legs.getMatrixAt(i, _matrix);
        take(legs.geometry, _matrix);
      }
    }
    const geometry = all.build();
    const mask = new Float32Array(geometry.getAttribute('position').count);
    let at = 0;
    for (const one of masks) {
      mask.set(one, at);
      at += one.length;
    }
    const mesh = new THREE.Mesh(geometry, paintMaterial());
    mesh.name = 'liner-standing';
    mesh.receiveShadow = true;
    mesh.visible = false;
    steel.dress(mesh, mask);
    owned.push(geometry);
    group.add(mesh);
    return mesh;
  };

  const applyStanding = (): void => {
    const one = merge && standing;
    if (one && !whole) whole = weld();
    const welded = one && whole !== null;
    if (whole) whole.visible = welded;
    for (const flap of flaps) flap.mesh.visible = !welded;
    if (struts) struts.visible = !welded;
    if (feet) feet.visible = !welded;
  };

  const setLegs = (t: number): void => {
    if (!struts || !feet) return;
    const s = smooth(t);
    const swing = LEG_SPLAY * s;
    // Stowed, the strut hangs straight down and is drawn up into its fairing.
    _slide.makeTranslation(0, LEGS.stow * (1 - s), 0);
    _turn.makeRotationX(-swing);
    for (let i = 0; i < LEGS.angles.length; i++) {
      const angle = LEGS.angles[i];
      _matrix.makeRotationY(angle).setPosition(Math.sin(angle) * LEGS.hinge.ring, LEGS.hinge.y, Math.cos(angle) * LEGS.hinge.ring).multiply(_turn).multiply(_slide);
      struts.setMatrixAt(i, _matrix);
      // The foot lies flat whatever the strut does: only its place is the strut's end.
      const out = LEGS.hinge.ring + Math.sin(swing) * (LEG_LENGTH - LEGS.stow * (1 - s));
      const y = LEGS.hinge.y - Math.cos(swing) * (LEG_LENGTH - LEGS.stow * (1 - s));
      feet.setMatrixAt(i, _matrix.makeTranslation(Math.sin(angle) * out, y, Math.cos(angle) * out));
    }
    struts.instanceMatrix.needsUpdate = true;
    feet.instanceMatrix.needsUpdate = true;
    struts.computeBoundingSphere();
    feet.computeBoundingSphere();
  };

  /** The hull's two halves, sculpted over two slices. */
  const skin = { steel: new Sculpt(), rest: new Sculpt() };

  const steps: (() => void)[] = [
    () => sculptSkin(skin.steel, skin.rest),
    // The hull: the one mesh that casts.
    () => {
      sculptFittings(skin.steel, skin.rest);
      const built = join(skin.steel, skin.rest);
      const mesh = part(built.geometry, 'liner-hull');
      mesh.castShadow = true;
      steel.dress(mesh, built.steel);
      group.add(mesh);
      if (steel.spare) group.add(steel.spare);
    },
    () => {
      const built = sculptLamps();
      lampRuns = { tips: built.tips, fixed: built.fixed, plugs: built.plugs };
      lamps = new THREE.Mesh(built.geometry, lampPaint());
      lamps.name = 'liner-lamps';
      owned.push(built.geometry);
      calls++;
      tris += triangles(built.geometry);
      group.add(lamps);
      applyLamps();
    },
    // The four flaps, each on a mount that carries its hinge line.
    () => {
      const forward = FLAPS.forward;
      const lean = Math.atan2(forward.base[0] - forward.top[0], forward.top[1] - forward.base[1]);
      for (const side of [-1, 1]) {
        for (const aft of [true, false]) {
          const built = aft ? sculptFlap(FLAPS.aft.corners, FLAPS.aft.thickness, side) : sculptFlap(forward.corners, forward.thickness, side);
          const mesh = part(built.geometry, aft ? 'liner-flap-aft' : 'liner-flap-forward');
          steel.dress(mesh, built.steel);
          const mount = new THREE.Group();
          if (aft) mount.position.set(side * R, FLAPS.aft.y, 0);
          else {
            mount.position.set(side * forward.base[0], forward.base[1], 0);
            mount.rotation.z = side * lean;
          }
          mount.add(mesh);
          group.add(mount);
          flaps.push({ mesh, side, aft });
        }
      }
    },
    // The legs: a strut hanging from its hinge, and a round foot.
    () => {
      const strut = new Sculpt();
      strut.cyl(0.19, 0.19, 0.66, 8, C.trim, { r: [0, 0, HALF_PI] });
      strut.box(0.36, LEG_LENGTH - 0.2, 0.32, STEEL.b, { p: [0, -(LEG_LENGTH - 0.2) / 2, 0] });
      strut.box(0.44, 0.24, 0.4, C.trim, { p: [0, -LEG_LENGTH + 0.3, 0] });
      const foot = new Sculpt();
      foot.cyl(LEGS.foot.radius - 0.08, LEGS.foot.radius, LEGS.foot.height, 12, STEEL.seam, {});
      foot.ball(0.24, 8, 5, C.trim, { p: [0, LEGS.foot.height / 2 + 0.06, 0] });
      const strutGeometry = strut.build();
      const footGeometry = foot.build();
      struts = new THREE.InstancedMesh(strutGeometry, paintMaterial(), LEGS.angles.length);
      feet = new THREE.InstancedMesh(footGeometry, paintMaterial(), LEGS.angles.length);
      struts.name = 'liner-legs';
      feet.name = 'liner-feet';
      for (const legs of [struts, feet]) {
        legs.receiveShadow = true;
        group.add(legs);
      }
      owned.push(strutGeometry, footGeometry, struts, feet);
      calls += 2;
      tris += (triangles(strutGeometry) + triangles(footGeometry)) * LEGS.angles.length;
      setLegs(1);
    },
    // The outer lift's platform, hanging from the hinge on its inner edge: its own space runs
    // from that edge (z 0) out to its lip, with the deck's top at y 0.
    () => {
      const { halfWidth, depth, thickness, kerb } = LIFT;
      const deck = new Sculpt();
      deck.box(halfWidth * 2, thickness - 0.03, depth, C.floor, { p: [0, -(thickness - 0.03) / 2, depth / 2] });
      // Its underside is the outer hatch when it is folded over the door: steel, with a mark.
      deck.box(halfWidth * 2, 0.03, depth, STEEL.b, { p: [0, -thickness + 0.015, depth / 2] });
      for (const side of [-1, 1]) {
        deck.box(kerb.width, kerb.height, depth, C.trim, { p: [side * (halfWidth - kerb.width / 2), kerb.height / 2, depth / 2] });
        deck.box(kerb.width, 0.04, depth, C.yellow, { p: [side * (halfWidth - kerb.width / 2), kerb.height + 0.02, depth / 2] });
        // The carriage that rides the rail.
        deck.box(0.34, 1.3, 0.36, STEEL.seam, { p: [side * (RAIL.x + 0.02), 0.45, 0.13] });
        deck.beam([side * 1.1, -thickness - 0.005, 2.6], [0, -thickness - 0.005, 1.5], 0.3, 0.02, STEEL.seam);
      }
      for (const z of [0.16, depth - 0.16]) deck.box(halfWidth * 2 - 0.5, 0.012, 0.14, C.yellow, { p: [0, 0.006, z] });
      platform = new THREE.Group();
      platform.name = 'liner-lift';
      platform.position.set(0, LIFT.ground, LIFT.from);
      platform.add(part(deck.build(), 'liner-lift-deck'));

      // The lip: a ramp to the ground, a gate standing on the deck, or folded back onto it.
      const plate = new Sculpt();
      plate.box(halfWidth * 2 - 0.3, 0.06, LIFT.lip, C.floor, { p: [0, -0.03, LIFT.lip / 2] });
      for (let n = 0; n < 5; n++) plate.box(0.5, 0.012, LIFT.lip - 0.2, n % 2 === 0 ? C.yellow : C.trim, { p: [-1.4 + n * 0.7, -0.066, LIFT.lip / 2] });
      lip = part(plate.build(), 'liner-lift-lip');
      lip.position.set(0, 0, depth);
      lip.rotation.x = LIP.ramp;
      platform.add(lip);

      // Its lamps, and after them the four hoops of light that mark the gangway while the ships are docked.
      const fixed = new Lamps();
      for (const side of [-1, 1]) {
        fixed.of(C.yellow, 1.7).box(0.14, 0.1, 0.14, LAMP, { p: [side * (RAIL.x + 0.02), 1.15, 0.13] });
        fixed.of(C.yellow, 1.7).box(0.1, 0.08, 0.1, LAMP, { p: [side * (halfWidth - kerb.width / 2), kerb.height + 0.08, depth - 0.1] });
      }
      const hoops = new Lamps();
      for (const z of [0.1, 1.3, 2.5, 3.7]) {
        for (const side of [-1, 1]) hoops.of(C.teal, 1.4).box(0.05, 3, 0.05, LAMP, { p: [side * (halfWidth - 0.06), 1.5, z] });
        hoops.of(C.teal, 1.4).box(halfWidth * 2 - 0.12, 0.05, 0.05, LAMP, { p: [0, 3, z] });
      }
      const a = fixed.build();
      const b = hoops.build();
      const geometry = new Sculpt().merge(a).merge(b).build();
      hoopRun = { fixed: a.getIndex()?.count ?? 0, hoops: b.getIndex()?.count ?? 0 };
      a.dispose();
      b.dispose();
      geometry.setDrawRange(0, hoopRun.fixed);
      liftLamps = new THREE.Mesh(geometry, lampPaint());
      liftLamps.name = 'liner-lift-lamps';
      owned.push(geometry);
      calls++;
      tris += triangles(geometry);
      platform.add(liftLamps);
      group.add(platform);
    },
    // The shutter (it rolls up into the lintel, so it hangs from its top), the beacon's halo, the flames, the number.
    () => {
      const slats = new Sculpt();
      const height = DOOR.top - DOOR.sill;
      const count = 7;
      for (let n = 0; n < count; n++) {
        const h = height / count;
        slats.box(DOOR.halfWidth * 2, h - 0.03, 0.1, n % 2 === 0 ? STEEL.a : STEEL.b, { p: [0, -(n + 0.5) * h, 0] });
      }
      slats.box(DOOR.halfWidth * 2, 0.2, 0.14, STEEL.seam, { p: [0, -height + 0.1, 0] });
      shutter = part(slats.build(), 'liner-shutter');
      shutter.position.set(0, DOOR.top, DOOR.z);
      group.add(shutter);

      if (lod >= 1) {
        flare = new HaloMaterial({ map: haloTexture(), color: C.danger, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        halo = new THREE.Sprite(flare);
        halo.name = 'liner-beacon';
        halo.position.set(0, TIP + 0.1, 0);
        halo.visible = lit;
        owned.push(flare);
        calls++;
        group.add(halo);
      }

      flames = makePlume(ENGINES);
      flames.mesh.name = 'liner-flames';
      flames.mesh.position.set(0, SKIRT, 0);
      calls++;
      tris += triangles(flames.mesh.geometry);
      group.add(flames.mesh);

      if (lod >= 1) {
        label = makeLabel(HULL_NUMBER, { font: 'mono', weight: 700, height: 1.2, color: C.trim });
        label.object.name = 'liner-number';
        // A label faces -Z: turned about, it faces the lane.
        label.object.rotation.y = Math.PI;
        label.object.position.set(0, NUMBER.y, NUMBER.front + 0.012);
        calls++;
        tris += 2;
        group.add(label.object);
      }
    },
  ];

  return {
    group,
    steps,
    steel,
    setFlaps(forward, aft) {
      for (const flap of flaps) flap.mesh.rotation.y = -flap.side * (flap.aft ? aft : forward);
    },
    setLegs,
    setPlatform(y, fold, lipAngle) {
      if (!platform || !lip) return;
      platform.position.y = y;
      platform.rotation.x = -(1 - fold) * HALF_PI;
      lip.rotation.x = lipAngle;
    },
    setShutter(t) {
      if (shutter) shutter.scale.y = 1 - 0.96 * smooth(t);
    },
    setLamps(plugs, tips) {
      if (plugs === showPlugs && tips === showTips) return;
      showPlugs = plugs;
      showTips = tips;
      applyLamps();
    },
    setHoops(on) {
      if (on === showHoops || !liftLamps) return;
      showHoops = on;
      liftLamps.geometry.setDrawRange(0, hoopRun.fixed + (on ? hoopRun.hoops : 0));
    },
    setLights(on) {
      lit = on;
      if (halo) halo.visible = on;
    },
    setStanding(next) {
      if (next === standing) return;
      standing = next;
      applyStanding();
    },
    setMerged(on) {
      if (on === merge) return;
      merge = on;
      applyStanding();
    },
    get merged() {
      return merge;
    },
    setThrust(level, vac) {
      thrust = level;
      vacuum = vac;
    },
    setLean(x, z) {
      flames?.lean(x, z);
    },
    update(elapsed, ground) {
      if (halo && flare && lit) {
        // A double flash, then dark; under reduced motion it breathes.
        const t = (elapsed % 2.4) / 2.4;
        const level = linerStill() ? 0.45 + 0.25 * Math.sin(elapsed * 0.9) : t < 0.06 || (t > 0.13 && t < 0.19) ? 1 : 0;
        flare.opacity = 0.12 + level * 0.7;
        halo.scale.setScalar(1.6 + level * 4.2);
      }
      if (flames) {
        flames.set(thrust, vacuum);
        flames.update(elapsed, ground);
      }
    },
    get calls() {
      return calls;
    },
    get triangles() {
      return tris;
    },
    dispose() {
      flames?.dispose();
      label?.dispose();
      steel.dispose();
      for (const item of owned) item.dispose();
      owned.length = 0;
      group.removeFromParent();
    },
  };
}

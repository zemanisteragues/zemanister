/**
 * The ground of a world of decks (PlatformShape in contract/ground.ts is the agreement): a
 * level disc per zone, a square-ended strip per road along its smoothed path, and the discs
 * and rings the world declares besides. No height grid: the decks are exact shapes.
 *
 * For each deck this makes three things from the same outline:
 *  - SOLID. Two triangle meshes. The top is an open sheet with Rapier's internal-edge fix: a
 *    body that crosses from one deck's sheet onto another's at the same height meets no edge
 *    at all, where two boxes or cylinders laid side by side stop a slow crate dead at the
 *    joint (measured). The hull (the walls and the underside) starts a hand's breadth under
 *    the top, so nothing riding on the sheet can touch a neighbour's wall, and a thing that
 *    comes at a deck from the side or from below still meets something solid.
 *  - LOOKED UP. `heightAt`, `normalAt` and `surfaceAt` are worked out from the shapes
 *    themselves (circles, and the strips' own quads), through a grid of small cells that says
 *    for most of them, in one read, "all deck" or "nothing here".
 *  - DRAWN. One plain flat-shaded slab per deck, named after it, in its colour, with a paler
 *    band along its edges and darker sides: a world to stand on before its art exists.
 *
 * The solid outline of a circle is a polygon that lies ON or just OUTSIDE the true circle
 * (by at most ARC_TOLERANCE), never inside: wherever the lookups say "deck", a wheel finds one.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { NO_GROUND, type PlatformWorldDef, type SurfaceKind } from '../../config';
import type { GameContext } from '../../types';
import { roadPaths } from '../roads';
import { building } from './field';

/** What `buildPlatformSteps` hands back: the lookups in scene coordinates, and what was put into the world. */
export interface PlatformGround {
  /** The group named 'terrain': one mesh per deck. */
  readonly object: THREE.Group;
  heightAt(x: number, z: number): number;
  normalAt(x: number, z: number, target: THREE.Vector3): THREE.Vector3;
  surfaceAt(x: number, z: number): SurfaceKind;
  /** How many decks, colliders and drawn triangles it came to, and the longest it took to make one collider (ms). */
  readonly decks: number;
  readonly colliders: number;
  readonly triangles: number;
  readonly solid: number;
  dispose(): void;
}

/** A circle's solid outline stands at most this far outside the true circle, metres. */
const ARC_TOLERANCE = 0.025;
/** No edge of the tessellation is longer than this: long thin triangles make poor colliders. */
const MAX_EDGE = 8;
/** Triangles of a round deck are about this deep, centre to rim. */
const RING_DEPTH = 9;
/** The paler band along a deck's edge, metres wide; left out on a deck too narrow for it. */
const TRIM = 0.6;
/** The hull starts this far under the top, so nothing that rides on the sheet can touch a wall. */
const HULL_GAP = 0.05;
/** Edge of a lookup cell, metres. */
const CELL = 4;
/** A strip's samples are merged while they stay this close to a straight line (and to a straight slope). */
const STRAIGHT = 0.01;
const FRICTION = 0.9;
/**
 * Round decks are turned by this odd angle, so none of their triangles' edges runs due north
 * or east through the centre: a ray cast straight down exactly on an edge can slip between two
 * triangles, and "exactly north of the centre" is where things get placed.
 */
const TURN = 0.0137;
/** Triangles per collider: about a millisecond's worth to hand to the physics. */
const PIECE = 1200;

const DISC = 0;
const RING = 1;
const QUAD = 2;

/** The kinds a lookup can answer, by the byte the grid stores for them. */
const KINDS: readonly SurfaceKind[] = ['void', 'regolith', 'road', 'pad', 'sand', 'ice', 'deck', 'lava'];
const MIXED = 255;

interface Deck {
  /** As the slab is named: a shape's id, 'zone:<id>', 'road:<id>'. */
  readonly name: string;
  readonly surface: SurfaceKind;
  readonly color: string;
  /** 2 for a zone's disc, 1 for a road's strip, 0 for a declared shape: what is drawn over what. */
  readonly rank: number;
  readonly mesh: MeshData;
}

/** A deck's triangles, in metres from the world's centre. */
interface MeshData {
  /** The open top sheet: positions (x, y, z) and triangles facing up. */
  readonly top: number[];
  readonly topIndex: number[];
  /** Which vertices of the top lie in the edge band. */
  readonly trim: boolean[];
  /** The outline, as closed loops of top vertices. A `hole` is the inner edge of a ring: the deck lies outside it. */
  readonly loops: { readonly vertices: number[]; readonly hole: boolean }[];
}

/** One piece the lookups test: a disc, a ring, or one quad of a strip. Scene coordinates. */
interface Part {
  readonly kind: number;
  readonly deck: number;
  /** DISC, RING: centre and squared radii (inner 0 for a disc). */
  readonly cx: number;
  readonly cz: number;
  readonly innerSq: number;
  readonly outerSq: number;
  /** QUAD: corners counter-clockwise seen from above, the centre-line it lies on and the heights at its two ends. */
  readonly corners: readonly number[];
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly ya: number;
  readonly yb: number;
  /** Bounds, for the grid. */
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

/** Segments round a circle of `radius` so that the polygon stays within ARC_TOLERANCE of it and no edge is too long. */
function segmentsFor(radius: number): number {
  if (!(radius > ARC_TOLERANCE)) return 8;
  const byArc = Math.PI / Math.acos(1 - ARC_TOLERANCE / radius);
  const byEdge = (2 * Math.PI * radius) / MAX_EDGE;
  return Math.max(8, Math.ceil(Math.max(byArc, byEdge)));
}

/**
 * A disc (inner 0) or a ring as concentric bands of triangles. The number of segments halves
 * towards the centre wherever the circle is small enough to allow it, so no triangle is a
 * sliver and the middle of a disc is not a fan of a hundred needles.
 */
function roundMesh(cx: number, cz: number, inner: number, outer: number, y: number): MeshData {
  // Radii from the rim inwards: the edge band, then even bands, then the inner edge band of a ring.
  const radii: number[] = [outer];
  const trimmed = outer - inner > TRIM * 4;
  const from = trimmed ? outer - TRIM : outer;
  const to = inner > 0 && trimmed ? inner + TRIM : inner;
  const bands = Math.max(1, Math.round((from - to) / RING_DEPTH));
  for (let b = trimmed ? 0 : 1; b <= bands; b++) radii.push(from - ((from - to) * b) / bands);
  if (inner > 0 && trimmed) radii.push(inner);
  const solid = inner <= 0;
  if (solid) radii.pop();

  // Segments per ring. An edge of the deck (and the ring of its band beside it) needs enough to
  // keep its circle; a ring inside the deck only needs its triangles to be a sane shape. Going
  // inwards the count may halve, never grow, so each band is a row of fans between two rings.
  const last = radii.length - 1;
  const needed = radii.map((radius, ring) => {
    if (ring === 0 || (trimmed && ring === 1)) return segmentsFor(outer);
    if (!solid && (ring === last || (trimmed && ring === last - 1))) return segmentsFor(inner);
    return Math.max(8, Math.ceil((2 * Math.PI * radius) / MAX_EDGE));
  });
  for (let ring = last - 1; ring >= 0; ring--) needed[ring] = Math.max(needed[ring], needed[ring + 1]);
  const halvings = Math.max(0, Math.floor(Math.log2(needed[0] / needed[last])));
  const rim = Math.ceil(needed[0] / (1 << halvings)) * (1 << halvings);
  const counts: number[] = [];
  for (let ring = 0; ring <= last; ring++) {
    let count = ring === 0 ? rim : counts[ring - 1];
    while (ring > 0 && count % 2 === 0 && count / 2 >= needed[ring]) count /= 2;
    counts.push(count);
  }

  const top: number[] = [];
  const topIndex: number[] = [];
  const trim: boolean[] = [];
  const starts: number[] = [];
  radii.forEach((radius, ring) => {
    starts.push(top.length / 3);
    const count = counts[ring];
    // The rim's corners stand out so that its edges touch the true circle; every other ring's corners lie on theirs.
    const reach = ring === 0 ? radius / Math.cos(Math.PI / count) : radius;
    for (let s = 0; s < count; s++) {
      const angle = (s / count) * Math.PI * 2 + TURN;
      top.push(cx + Math.cos(angle) * reach, y, cz + Math.sin(angle) * reach);
      trim.push(trimmed && (ring === 0 || (!solid && ring === radii.length - 1)));
    }
  });
  // With z towards the south, a triangle (a, b, c) faces up when it runs clockwise by angle.
  const face = (a: number, b: number, c: number): void => {
    topIndex.push(a, c, b);
  };
  for (let ring = 0; ring + 1 < radii.length; ring++) {
    const outerCount = counts[ring];
    const innerCount = counts[ring + 1];
    const step = outerCount / innerCount;
    const o = starts[ring];
    const n = starts[ring + 1];
    for (let s = 0; s < innerCount; s++) {
      const n0 = n + s;
      const n1 = n + ((s + 1) % innerCount);
      // The outer vertices between two inner ones: a fan from the first inner vertex, then one closing triangle.
      for (let k = 0; k < step; k++) face(n0, o + s * step + k, o + ((s * step + k + 1) % outerCount));
      face(n0, o + (((s + 1) * step) % outerCount), n1);
    }
  }
  if (solid) {
    const centre = top.length / 3;
    top.push(cx, y, cz);
    trim.push(false);
    for (let s = 0; s < counts[last]; s++) face(centre, starts[last] + s, starts[last] + ((s + 1) % counts[last]));
  }
  const ringLoop = (ring: number, hole: boolean): { vertices: number[]; hole: boolean } => {
    const vertices: number[] = [];
    for (let s = 0; s < counts[ring]; s++) vertices.push(starts[ring] + s);
    return { vertices, hole };
  };
  const loops = [ringLoop(0, false)];
  if (!solid) loops.push(ringLoop(radii.length - 1, true));
  return faceUp({ top, topIndex, trim, loops });
}

/** Turns over any triangle of a top sheet that faces down: the sheet is solid from above only. */
function faceUp(mesh: MeshData): MeshData {
  const { top, topIndex } = mesh;
  for (let t = 0; t < topIndex.length; t += 3) {
    const a = topIndex[t] * 3;
    const b = topIndex[t + 1] * 3;
    const c = topIndex[t + 2] * 3;
    // The y of (b - a) × (c - a).
    if ((top[b + 2] - top[a + 2]) * (top[c] - top[a]) - (top[b] - top[a]) * (top[c + 2] - top[a + 2]) < 0) {
      topIndex[t + 1] = c / 3;
      topIndex[t + 2] = b / 3;
    }
  }
  return mesh;
}

interface StripSection {
  x: number;
  z: number;
  y: number;
  /** Unit left normal of the centre-line here, and how much longer than half the width the mitre is. */
  nx: number;
  nz: number;
  mitre: number;
}

/** The cross-sections of a road's strip: its smoothed path with the straight stretches merged. */
function stripSections(points: readonly (readonly [number, number])[], heights: readonly number[], closed: boolean): StripSection[] {
  const kept: number[] = [0];
  const last = points.length - 1;
  for (let s = 0, e = 1; s < last; s = e, e = s + 1) {
    for (;;) {
      if (e >= last) break;
      const next = e + 1;
      const ax = points[s][0];
      const az = points[s][1];
      const abx = points[next][0] - ax;
      const abz = points[next][1] - az;
      const length = Math.hypot(abx, abz);
      if (length > MAX_EDGE) break;
      let straight = true;
      for (let p = s + 1; p < next && straight; p++) {
        const off = Math.abs((points[p][0] - ax) * abz - (points[p][1] - az) * abx);
        const along = length > 0 ? ((points[p][0] - ax) * abx + (points[p][1] - az) * abz) / (length * length) : 0;
        if (off > STRAIGHT * length || Math.abs(heights[p] - (heights[s] + (heights[next] - heights[s]) * along)) > STRAIGHT * 0.1) straight = false;
      }
      if (!straight) break;
      e = next;
    }
    kept.push(e);
  }
  const count = kept.length;
  const sections: StripSection[] = [];
  for (let k = 0; k < count; k++) {
    const [x, z] = points[kept[k]];
    // Direction of the stretch before and after this section; at an open end there is only one.
    const before = k > 0 ? kept[k - 1] : closed ? kept[count - 2] : kept[k];
    const after = k < count - 1 ? kept[k + 1] : closed ? kept[1] : kept[k];
    let inX = x - points[before][0];
    let inZ = z - points[before][1];
    let outX = points[after][0] - x;
    let outZ = points[after][1] - z;
    const inLength = Math.hypot(inX, inZ);
    const outLength = Math.hypot(outX, outZ);
    if (inLength > 0) {
      inX /= inLength;
      inZ /= inLength;
    } else {
      inX = outX / (outLength || 1);
      inZ = outZ / (outLength || 1);
    }
    if (outLength > 0) {
      outX /= outLength;
      outZ /= outLength;
    } else {
      outX = inX;
      outZ = inZ;
    }
    let dx = inX + outX;
    let dz = inZ + outZ;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    // Left of a heading is (dz, -dx): west when it faces north. The mitre keeps the strip's width through a bend.
    const cos = dx * outX + dz * outZ;
    sections.push({ x, z, y: heights[kept[k]], nx: dz, nz: -dx, mitre: 1 / Math.max(0.5, cos) });
  }
  return sections;
}

/** A strip as rows of quads between its cross-sections, with an edge band down both sides. */
function stripMesh(sections: readonly StripSection[], width: number, cx: number, cz: number, closed: boolean): MeshData {
  const half = width / 2;
  const trimmed = width > TRIM * 4;
  const offsets = trimmed ? [half, half - TRIM, -(half - TRIM), -half] : [half, -half];
  const across = offsets.length;
  const top: number[] = [];
  const topIndex: number[] = [];
  const trim: boolean[] = [];
  for (const section of sections) {
    for (let a = 0; a < across; a++) {
      const reach = offsets[a] * section.mitre;
      top.push(section.x + section.nx * reach - cx, section.y, section.z + section.nz * reach - cz);
      trim.push(trimmed && (a === 0 || a === across - 1));
    }
  }
  const rows = sections.length - 1;
  for (let row = 0; row < rows; row++) {
    for (let a = 0; a + 1 < across; a++) {
      const l0 = row * across + a;
      const r0 = l0 + 1;
      const l1 = l0 + across;
      const r1 = l1 + 1;
      // Left edge to the west of a northbound strip: (l0, r0, l1) runs counter-clockwise seen from above.
      topIndex.push(l0, r0, l1, r0, r1, l1);
    }
  }
  const left: number[] = [];
  const right: number[] = [];
  sections.forEach((_, row) => {
    left.push(row * across);
    right.push(row * across + across - 1);
  });
  if (closed) {
    // A loop's last section is its first again: two outlines, one each side. The one that
    // encloses less is the inner edge: the deck lies outside it.
    left.pop();
    right.pop();
    const enclosed = (vertices: readonly number[]): number => {
      let area = 0;
      for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i] * 3;
        const b = vertices[(i + 1) % vertices.length] * 3;
        area += top[a] * top[b + 2] - top[b] * top[a + 2];
      }
      return Math.abs(area);
    };
    const leftInner = enclosed(left) < enclosed(right);
    return faceUp({ top, topIndex, trim, loops: [{ vertices: left, hole: leftInner }, { vertices: right.reverse(), hole: !leftInner }] });
  }
  // One outline: up the left side, across the far end, back down the right side, across the near end.
  return faceUp({ top, topIndex, trim, loops: [{ vertices: [...left, ...right.reverse()], hole: false }] });
}

/**
 * The walls and the underside of a deck: `drop` under the top at its upper edge, `thickness`
 * under at its lower. `walls` is how many of the vertices belong to the walls (they come
 * first), and `normals` points each vertex outwards.
 */
function hullOf(mesh: MeshData, drop: number, thickness: number): { positions: Float32Array; normals: Float32Array; index: Uint32Array; walls: number } {
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const top = mesh.top;
  for (const loop of mesh.loops) {
    const count = loop.vertices.length;
    const base = positions.length / 3;
    // Seen from above with north up, a loop that runs counter-clockwise has its inside on the
    // left of travel: the deck, unless the loop is a hole. The wall faces the other way.
    let turn = 0;
    for (let i = 0; i < count; i++) {
      const a = loop.vertices[i] * 3;
      const b = loop.vertices[(i + 1) % count] * 3;
      turn += top[a] * top[b + 2] - top[b] * top[a + 2];
    }
    const outwardRight = turn < 0 !== loop.hole;
    for (let i = 0; i < count; i++) {
      const v = loop.vertices[i] * 3;
      const before = loop.vertices[(i + count - 1) % count] * 3;
      const after = loop.vertices[(i + 1) % count] * 3;
      // Right of travel is (-ez, ex); averaged over the two walls that meet here.
      const ex = top[after] - top[before];
      const ez = top[after + 2] - top[before + 2];
      const length = Math.hypot(ex, ez) || 1;
      const sign = outwardRight ? 1 : -1;
      positions.push(top[v], top[v + 1] - drop, top[v + 2], top[v], top[v + 1] - thickness, top[v + 2]);
      normals.push((-ez / length) * sign, 0, (ex / length) * sign, (-ez / length) * sign, 0, (ex / length) * sign);
    }
    for (let i = 0; i < count; i++) {
      const a0 = base + i * 2;
      const b0 = base + ((i + 1) % count) * 2;
      // (top a, bottom a, top b) faces the right of travel.
      if (outwardRight) index.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
      else index.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
    }
  }
  const walls = positions.length / 3;
  // The underside: the top's own triangles, lowered and turned over.
  for (let v = 0; v < top.length; v += 3) {
    positions.push(top[v], top[v + 1] - thickness, top[v + 2]);
    normals.push(0, -1, 0);
  }
  for (let t = 0; t < mesh.topIndex.length; t += 3) index.push(walls + mesh.topIndex[t], walls + mesh.topIndex[t + 2], walls + mesh.topIndex[t + 1]);
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), index: new Uint32Array(index), walls };
}

/** Triangles `start` … `end` of a mesh (index positions, three to a triangle) as a mesh of their own, with only the vertices they use. */
function pieceOf(positions: ArrayLike<number>, index: ArrayLike<number>, start: number, end: number): { positions: Float32Array; index: Uint32Array } {
  const renamed = new Map<number, number>();
  const kept: number[] = [];
  const faces = new Uint32Array(end - start);
  for (let i = start; i < end; i++) {
    const vertex = index[i];
    let name = renamed.get(vertex);
    if (name === undefined) {
      name = kept.length / 3;
      renamed.set(vertex, name);
      kept.push(positions[vertex * 3], positions[vertex * 3 + 1], positions[vertex * 3 + 2]);
    }
    faces[i - start] = name;
  }
  return { positions: new Float32Array(kept), index: faces };
}

/** The slab that is drawn: the top with its edge band, the sides and the underside, coloured by vertex. */
function slabGeometry(mesh: MeshData, thickness: number, color: THREE.Color): { geometry: THREE.BufferGeometry; triangles: number } {
  const edge = color.clone().lerp(new THREE.Color('#ffffff'), 0.22);
  const side = color.clone().multiplyScalar(0.5);
  const below = color.clone().multiplyScalar(0.28);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const top = mesh.top;

  // The top. A triangle of the edge band takes the band's colour whole, so the band has a clean inner line.
  for (let t = 0; t < mesh.topIndex.length; t += 3) {
    const a = mesh.topIndex[t];
    const b = mesh.topIndex[t + 1];
    const c = mesh.topIndex[t + 2];
    const banded = mesh.trim[a] || mesh.trim[b] || mesh.trim[c];
    const tone = banded ? edge : color;
    const base = positions.length / 3;
    for (const v of [a, b, c]) {
      positions.push(top[v * 3], top[v * 3 + 1], top[v * 3 + 2]);
      normals.push(0, 1, 0);
      colors.push(tone.r, tone.g, tone.b);
    }
    index.push(base, base + 1, base + 2);
  }
  const hull = hullOf(mesh, 0, thickness);
  const base = positions.length / 3;
  for (let v = 0; v < hull.positions.length / 3; v++) {
    positions.push(hull.positions[v * 3], hull.positions[v * 3 + 1], hull.positions[v * 3 + 2]);
    normals.push(hull.normals[v * 3], hull.normals[v * 3 + 1], hull.normals[v * 3 + 2]);
    const tone = v < hull.walls ? side : below;
    colors.push(tone.r, tone.g, tone.b);
  }
  for (let i = 0; i < hull.index.length; i++) index.push(base + hull.index[i]);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(positions.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(index), 1) : new THREE.BufferAttribute(new Uint16Array(index), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { geometry, triangles: index.length / 3 };
}

/** `buildPlatforms` in pieces of about a millisecond: it yields between them. */
export function* buildPlatformSteps(ctx: GameContext, world: PlatformWorldDef): Generator<void, PlatformGround, void> {
  building.stage = 'decks';
  const [centerX, centerZ] = world.center;
  const palette = world.ground;
  const padColor = `#${new THREE.Color(palette.ground).lerp(new THREE.Color(palette.road), 0.62).getHexString()}`;
  const decks: Deck[] = [];
  const parts: Part[] = [];
  const levels: number[] = [];

  const round = (deck: number, cx: number, cz: number, inner: number, outer: number): Part => ({
    kind: inner > 0 ? RING : DISC,
    deck,
    cx,
    cz,
    innerSq: inner * inner,
    outerSq: outer * outer,
    corners: [],
    ax: 0,
    az: 0,
    bx: 0,
    bz: 0,
    ya: 0,
    yb: 0,
    x0: cx - outer,
    z0: cz - outer,
    x1: cx + outer,
    z1: cz + outer,
  });

  // Zone discs first, then road strips, then the declared shapes: the order `surfaceAt` decides in.
  for (const zone of world.zones) {
    const [x, z] = zone.center;
    parts.push(round(decks.length, x, z, 0, zone.radius));
    levels.push(0);
    decks.push({ name: `zone:${zone.id}`, surface: 'pad', color: padColor, rank: 2, mesh: roundMesh(x - centerX, z - centerZ, 0, zone.radius, 0) });
  }
  yield;

  const paths = roadPaths(world.id);
  world.roads.forEach((road, r) => {
    const path = paths[r];
    const points = path.points;
    // Heights are given per control point and run straight between them, by distance along the path.
    const given = world.roadHeights?.[road.id];
    const heights = new Array<number>(points.length).fill(0);
    if (given && given.length > 0) {
      const controls = road.points.length + (path.closed ? 1 : 0);
      const at: number[] = [];
      let sample = 0;
      for (let c = 0; c < controls; c++) {
        at.push(sample);
        if (c + 1 < controls) {
          const a = road.points[c % road.points.length];
          const b = road.points[(c + 1) % road.points.length];
          sample += Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
        }
      }
      const run = new Array<number>(points.length).fill(0);
      for (let p = 1; p < points.length; p++) run[p] = run[p - 1] + Math.hypot(points[p][0] - points[p - 1][0], points[p][1] - points[p - 1][1]);
      const level = (c: number): number => given[Math.min(c % road.points.length, given.length - 1)] ?? 0;
      for (let c = 0; c + 1 < controls; c++) {
        const from = at[c];
        const to = Math.min(at[c + 1], points.length - 1);
        const span = run[to] - run[from];
        for (let p = from; p <= to; p++) heights[p] = level(c) + (level(c + 1) - level(c)) * (span > 0 ? (run[p] - run[from]) / span : 0);
      }
    }
    const sections = stripSections(points, heights, path.closed === true);
    const deck = decks.length;
    const half = road.width / 2;
    for (let k = 0; k + 1 < sections.length; k++) {
      const a = sections[k];
      const b = sections[k + 1];
      const corners = [
        a.x + a.nx * half * a.mitre,
        a.z + a.nz * half * a.mitre,
        a.x - a.nx * half * a.mitre,
        a.z - a.nz * half * a.mitre,
        b.x - b.nx * half * b.mitre,
        b.z - b.nz * half * b.mitre,
        b.x + b.nx * half * b.mitre,
        b.z + b.nz * half * b.mitre,
      ];
      parts.push({
        kind: QUAD,
        deck,
        cx: 0,
        cz: 0,
        innerSq: 0,
        outerSq: 0,
        corners,
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        ya: a.y,
        yb: b.y,
        x0: Math.min(corners[0], corners[2], corners[4], corners[6]),
        z0: Math.min(corners[1], corners[3], corners[5], corners[7]),
        x1: Math.max(corners[0], corners[2], corners[4], corners[6]),
        z1: Math.max(corners[1], corners[3], corners[5], corners[7]),
      });
    }
    levels.push(NaN);
    decks.push({ name: `road:${road.id}`, surface: 'road', color: palette.road, rank: 1, mesh: stripMesh(sections, road.width, centerX, centerZ, path.closed === true) });
  });
  yield;

  for (const shape of world.shapes) {
    const [x, z] = shape.center;
    const y = shape.y ?? 0;
    const inner = shape.kind === 'ring' ? shape.inner : 0;
    const outer = shape.kind === 'ring' ? shape.outer : shape.radius;
    parts.push(round(decks.length, x, z, inner, outer));
    levels.push(y);
    decks.push({ name: shape.id, surface: shape.surface ?? 'deck', color: shape.color ?? palette.ground, rank: 0, mesh: roundMesh(x - centerX, z - centerZ, inner, outer, y) });
    yield;
  }

  /* -------------------------------------------------------------- lookups */

  building.stage = 'lookups';
  // Flat copies of what the lookups read, so a query touches typed arrays only.
  const partCount = parts.length;
  const partKind = new Uint8Array(partCount);
  const partDeck = new Uint16Array(partCount);
  /** Per part: cx, cz, innerSq, outerSq for a round one; the eight corner coordinates for a quad. */
  const partShape = new Float64Array(partCount * 8);
  /** Per quad: the centre-line's start, its direction scaled by 1 / length², the height at its start and the rise to its end. */
  const partRun = new Float64Array(partCount * 6);
  /** Per part: its level, or NaN for a quad that slopes. */
  const partLevel = new Float64Array(partCount);
  parts.forEach((part, p) => {
    partKind[p] = part.kind;
    partDeck[p] = part.deck;
    if (part.kind === QUAD) {
      for (let c = 0; c < 8; c++) partShape[p * 8 + c] = part.corners[c];
      // Counter-clockwise seen from above (z to the south): turn a quad that came out the other way.
      let area = 0;
      for (let c = 0; c < 4; c++) {
        const n = (c + 1) % 4;
        area += part.corners[c * 2] * part.corners[n * 2 + 1] - part.corners[n * 2] * part.corners[c * 2 + 1];
      }
      if (area > 0) {
        for (let c = 0; c < 4; c++) {
          partShape[p * 8 + c * 2] = part.corners[(3 - c) * 2];
          partShape[p * 8 + c * 2 + 1] = part.corners[(3 - c) * 2 + 1];
        }
      }
      const dx = part.bx - part.ax;
      const dz = part.bz - part.az;
      const lengthSq = dx * dx + dz * dz || 1;
      partRun[p * 6] = part.ax;
      partRun[p * 6 + 1] = part.az;
      partRun[p * 6 + 2] = dx / lengthSq;
      partRun[p * 6 + 3] = dz / lengthSq;
      partRun[p * 6 + 4] = part.ya;
      partRun[p * 6 + 5] = part.yb - part.ya;
      partLevel[p] = part.ya === part.yb ? part.ya : NaN;
    } else {
      partShape[p * 8] = part.cx;
      partShape[p * 8 + 1] = part.cz;
      partShape[p * 8 + 2] = part.innerSq;
      partShape[p * 8 + 3] = part.outerSq;
      partLevel[p] = levels[part.deck];
    }
  });
  const deckKind = new Uint8Array(decks.map((deck) => Math.max(0, KINDS.indexOf(deck.surface))));

  const inside = (p: number, x: number, z: number): boolean => {
    const o = p * 8;
    if (partKind[p] === QUAD) {
      // On the inner side of all four edges (the edges themselves count as deck).
      for (let c = 0; c < 4; c++) {
        const n = ((c + 1) & 3) * 2;
        const ax = partShape[o + c * 2];
        const az = partShape[o + c * 2 + 1];
        if ((partShape[o + n] - ax) * (z - az) - (partShape[o + n + 1] - az) * (x - ax) > 1e-9) return false;
      }
      return true;
    }
    const dx = x - partShape[o];
    const dz = z - partShape[o + 1];
    const distanceSq = dx * dx + dz * dz;
    return distanceSq <= partShape[o + 3] && distanceSq >= partShape[o + 2];
  };
  const topOf = (p: number, x: number, z: number): number => {
    const level = partLevel[p];
    if (level === level) return level;
    const o = p * 6;
    const along = (x - partRun[o]) * partRun[o + 2] + (z - partRun[o + 1]) * partRun[o + 3];
    return partRun[o + 4] + partRun[o + 5] * (along < 0 ? 0 : along > 1 ? 1 : along);
  };

  // The grid: for every cell the parts that reach into it, in the order `surfaceAt` decides in,
  // and, where the whole cell is one level deck (or no deck at all), the answer itself.
  const extent = world.recallRadius;
  const cells = Math.max(1, Math.ceil((extent * 2) / CELL));
  const originX = centerX - (cells * CELL) / 2;
  const originZ = centerZ - (cells * CELL) / 2;
  const perMetre = 1 / CELL;
  const cellStart = new Int32Array(cells * cells + 1);
  const cellHeight = new Float64Array(cells * cells);
  const cellKind = new Uint8Array(cells * cells);
  const listed: number[] = [];
  /** Does the part reach into the cell, and does it cover all of it? */
  const reaches = (p: number, x0: number, z0: number, x1: number, z1: number): number => {
    const part = parts[p];
    if (part.x1 < x0 || part.x0 > x1 || part.z1 < z0 || part.z0 > z1) return 0;
    if (part.kind === QUAD) {
      return inside(p, x0, z0) && inside(p, x1, z0) && inside(p, x0, z1) && inside(p, x1, z1) ? 2 : 1;
    }
    const nearX = Math.min(Math.max(part.cx, x0), x1) - part.cx;
    const nearZ = Math.min(Math.max(part.cz, z0), z1) - part.cz;
    const farX = Math.max(Math.abs(x0 - part.cx), Math.abs(x1 - part.cx));
    const farZ = Math.max(Math.abs(z0 - part.cz), Math.abs(z1 - part.cz));
    const nearSq = nearX * nearX + nearZ * nearZ;
    const farSq = farX * farX + farZ * farZ;
    if (nearSq > part.outerSq || farSq < part.innerSq) return 0;
    return farSq <= part.outerSq && nearSq >= part.innerSq ? 2 : 1;
  };
  for (let row = 0; row < cells; row++) {
    if ((row & 3) === 3) yield;
    const z0 = originZ + row * CELL;
    for (let col = 0; col < cells; col++) {
      const x0 = originX + col * CELL;
      const cell = row * cells + col;
      cellStart[cell] = listed.length;
      let level = NaN;
      let kind = MIXED;
      let whole = false;
      let agree = true;
      for (let p = 0; p < partCount; p++) {
        const reach = reaches(p, x0, z0, x0 + CELL, z0 + CELL);
        if (reach === 0) continue;
        const first = listed.length === cellStart[cell];
        listed.push(p);
        const top = partLevel[p];
        if (first) level = top;
        else if (top !== level) agree = false;
        if (reach === 2 && !whole) {
          // The first part that covers the whole cell names its kind, if nothing listed before it says otherwise.
          whole = true;
          kind = deckKind[partDeck[p]];
          for (let q = cellStart[cell]; q < listed.length - 1; q++) if (deckKind[partDeck[listed[q]]] !== kind) kind = MIXED;
        }
      }
      if (listed.length === cellStart[cell]) {
        cellHeight[cell] = NO_GROUND;
        cellKind[cell] = 0;
      } else {
        cellHeight[cell] = whole && agree && level === level ? level : NaN;
        cellKind[cell] = whole ? kind : MIXED;
      }
    }
  }
  cellStart[cells * cells] = listed.length;
  const cellParts = new Uint16Array(listed);

  /** The cell under (x, z), or -1 off the grid (and for NaN). */
  const cellAt = (x: number, z: number): number => {
    const col = (x - originX) * perMetre;
    const row = (z - originZ) * perMetre;
    if (!(col >= 0 && col < cells && row >= 0 && row < cells)) return -1;
    return (row | 0) * cells + (col | 0);
  };

  function heightAt(x: number, z: number): number {
    const cell = cellAt(x, z);
    if (cell < 0) return NO_GROUND;
    const known = cellHeight[cell];
    if (known === known) return known;
    // The lowest deck here: decks that overlap are meant to agree, and where they do not the floor is the lower.
    let lowest = Infinity;
    for (let i = cellStart[cell], end = cellStart[cell + 1]; i < end; i++) {
      const p = cellParts[i];
      if (!inside(p, x, z)) continue;
      const top = topOf(p, x, z);
      if (top < lowest) lowest = top;
    }
    return lowest === Infinity ? NO_GROUND : lowest;
  }

  function normalAt(x: number, z: number, target: THREE.Vector3): THREE.Vector3 {
    const cell = cellAt(x, z);
    if (cell >= 0 && cellHeight[cell] !== cellHeight[cell]) {
      // Only a strip that climbs has a normal of its own: the slope of the quad the floor belongs to.
      let lowest = Infinity;
      let floor = -1;
      for (let i = cellStart[cell], end = cellStart[cell + 1]; i < end; i++) {
        const p = cellParts[i];
        if (!inside(p, x, z)) continue;
        const top = topOf(p, x, z);
        if (top < lowest) {
          lowest = top;
          floor = p;
        }
      }
      if (floor >= 0 && partLevel[floor] !== partLevel[floor]) {
        const o = floor * 6;
        const rise = partRun[o + 5];
        return target.set(-rise * partRun[o + 2], 1, -rise * partRun[o + 3]).normalize();
      }
    }
    return target.set(0, 1, 0);
  }

  function surfaceAt(x: number, z: number): SurfaceKind {
    const cell = cellAt(x, z);
    if (cell < 0) return 'void';
    const known = cellKind[cell];
    if (known !== MIXED) return KINDS[known];
    for (let i = cellStart[cell], end = cellStart[cell + 1]; i < end; i++) {
      const p = cellParts[i];
      if (inside(p, x, z)) return KINDS[deckKind[partDeck[p]]];
    }
    return 'void';
  }
  yield;

  /* ----------------------------------------------------- slabs and colliders */

  building.stage = 'slabs and colliders';
  const object = new THREE.Group();
  object.name = 'terrain';
  object.position.set(centerX, 0, centerZ);
  object.matrixAutoUpdate = false;
  object.updateMatrix();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const colliders: RAPIER.Collider[] = [];
  let triangles = 0;
  let solid = 0;
  const thickness = Math.max(world.thickness, HULL_GAP * 2);
  // One material per rank: the three differ only in how far they are pulled towards the eye,
  // so a zone's disc lying in a ring at the same height is drawn over it without flicker.
  const byRank = [0, 1, 2].map((rank) => {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 });
    if (rank > 0) {
      material.polygonOffset = true;
      material.polygonOffsetFactor = -rank;
      material.polygonOffsetUnits = -2 * rank;
    }
    materials.push(material);
    return material;
  });
  const release = (): void => {
    for (const collider of colliders) ctx.physics.removeStatic(collider);
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
  };

  let kept = false;
  try {
    const flags = ctx.rapier.TriMeshFlags.FIX_INTERNAL_EDGES;
    const place = { position: { x: centerX, y: 0, z: centerZ }, friction: FRICTION, restitution: 0 };
    for (const deck of decks) {
      const slab = slabGeometry(deck.mesh, thickness, new THREE.Color(deck.color));
      geometries.push(slab.geometry);
      triangles += slab.triangles;
      const mesh = new THREE.Mesh(slab.geometry, byRank[deck.rank]);
      mesh.name = deck.name;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      object.add(mesh);
      yield;

      // Handing a mesh to the physics is one step that cannot be cut, and its cost grows with the
      // mesh: a big deck goes over in pieces. Sheets that only share an edge are as seamless to a
      // body crossing them as one sheet (measured), so where the pieces are cut does not matter.
      const hull = hullOf(deck.mesh, HULL_GAP, thickness);
      for (const [positions, index] of [
        [deck.mesh.top, deck.mesh.topIndex],
        [hull.positions, hull.index],
      ] as const) {
        for (let start = 0; start < index.length; start += PIECE * 3) {
          const piece = pieceOf(positions, index, start, Math.min(start + PIECE * 3, index.length));
          yield;
          const from = performance.now();
          colliders.push(ctx.physics.addStatic(ctx.rapier.ColliderDesc.trimesh(piece.positions, piece.index, flags), place));
          solid = Math.max(solid, performance.now() - from);
          yield;
        }
      }
    }
    kept = true;
  } finally {
    // Decks that are solid but not drawn (or drawn but not solid) would be worse than none. A
    // build given up between two slices ends here too: `return()` on a generator runs this and no `catch`.
    if (!kept) release();
  }

  return {
    object,
    heightAt,
    normalAt,
    surfaceAt,
    decks: decks.length,
    colliders: colliders.length,
    triangles,
    solid,
    dispose: release,
  };
}

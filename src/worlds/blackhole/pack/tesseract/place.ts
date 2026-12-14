/**
 * The tesseract's pocket of space: where it lies, how it is laid out, and the plain pieces of
 * it: the dark round it, the lane's glass, what is solid, where the further windows are cut,
 * and the builder every sheet and strand of light is collected in. The table of every piece of
 * wall is grid.ts, the bookcases shelves.ts (the lane's own, and the patterns of the rest) and
 * stacks.ts (the rest, stocked round the rover), the strands strands.ts, the dust dust.ts.
 * build.ts makes the lattice from these, one slice at a time, the first time a rover falls in.
 * The windows are windows.ts.
 *
 * THE FRAME used here: `s` metres east along the lane from its west end (the past) to its east
 * end (the present), `u` metres across it with south positive, and `h` metres above the top of
 * the lane's glass. `sceneX`, `sceneZ` and `LANE.y + h` turn the three into scene coordinates.
 *
 * THE LATTICE. Corridors of one section (14 m wide, 12 m high: the lane's own) run in three
 * directions and cross at right angles: six crossings along the lane (`NODES`, 39 m apart),
 * four rows of corridors (`ROWS`, 42 m apart, going north from the lane's) and three storeys
 * of them (`LEVELS`, 36 m apart, going up from the lane's). That is 72 crossings and, between
 * them, 162 runs of corridor: 60 along the lane, 54 across it and 48 up. A crossing is 12 m
 * long where a corridor across or a shaft cuts through. Between two crossings a wall is 27 m
 * long: a post at either end and 25 m of bookcase. The lane is one of the corridors, the
 * lowest and the southernmost; its cases have three windows to a stretch, by turns left and
 * right (`windowAt`, `windowSide`: where there is a world more than there are slots, the last
 * two windows face each other), and it alone runs on past the last crossing, to the present.
 * A rover floats in here (the pack sets it weightless): every corridor is somewhere it can go.
 * One wall of one corridor keeps a shelf of loose books at its foot (`MESSAGE`, `LEDGE`:
 * message.ts).
 *
 * WHERE. The lane's glass lies at y = -26, its axis 228 m due north of the hole, running east
 * for 182 m; the lattice stands north of it and over it. In the scene the corridors fill
 * x CX - 123 … CX + 91, z CZ - 361 … CZ - 221 and y -26 … 58: the far corner is 381 m from the
 * hole's axis. Every face of that box is where it is for something nobody here can change:
 *  - south, the lane: the chase camera keeps above the terrain, and under the disc (out to
 *    190 m) the terrain is the disc, at y = 0. A row further south would lie under it, where
 *    the lens is lifted out of the place, prompts are switched off and a teleport lands on the
 *    disc. North of the rim the terrain is void, under all of this;
 *  - below, the lane: under it lie the height a rover is recalled at (-30) and the floor the
 *    physics fetches a lost body back from (-40). The glass stays a floor;
 *  - above, three storeys: the lens must stay under y = 70, over which the far-cull shows
 *    every small thing of the world (core/farcull.ts). The top corridors' ceilings are at 58;
 *  - west, the crossing at s = -26: the lens of a rover that has just arrived stands 13 m
 *    behind it, and that is inside a corridor like any other;
 *  - east, the present: nothing lies beyond now;
 *  - and all of it inside this world's own cell of the map (500 m either way from its middle)
 *    and nearer than its haze begins (600 m).
 * The world's radius and its recall height mean nothing to a weightless rover: whoever sets
 * it weightless owns the bounds (types.ts), and `inVolume` is what the pack keeps it to.
 *
 * WHAT IS SOLID (`solids`). Everything that is not corridor: a shell round the lattice, the
 * blocks between its corridors, the wall of the present. So a rover cannot leave the
 * corridors, and neither can the chase camera's lens, which is what matters more: a bookcase
 * is not seen through from behind (the tops of its shelves and of its books lie across the
 * picture), and with every wall solid the lens is never behind one.
 *
 * WHAT THERE IS TO SEE. The lane's own corridor is built once and whole and is always lit: it
 * is the landmark, and the way home ends in it. Every other wall is a bookcase only while the
 * rover is near it (stacks.ts stocks the walls round the rover and lights them as a lantern
 * would); far off a wall is its strands alone, and the strands are everywhere, always
 * (strands.ts). `gloom` is how much paint is left a little way outside the lane's corridor,
 * where the backs of its own cases are: all of it, to within a hair.
 *
 * WHAT IT DRAWS WITH. Programs the kit has parked on this world (world/dress/swatch.ts), and
 * nothing else:
 *   the dark      one mesh of the kit's black glow, its faces turned inward: it hides the disc,
 *                 the sky and whatever stands on the world
 *   the light     additive with a colour per vertex (`lightMaterial`): the strands, the lane's
 *                 glass, the arrows, and what the windows throw
 *   the cases     unlit with a colour per vertex (the lane's wood), and the kit's glow
 *                 instanced with a colour each (every book, and the wood of the walls that are
 *                 stocked round the rover); the dust is the glow instanced too
 * A program is the parked one only if its geometry has what the parked geometry has: every
 * geometry made here carries normals for that reason, whether or not anything reads them.
 */
import * as THREE from 'three';
import { glow, holo } from '../../../../world/materials';
import { Sculpt } from '../../../../world/props';
import { CX, CZ } from '../layout';

/** The lane: where its west end and its axis lie in the scene, the top of its glass, its length and half its width. */
export const LANE = { x: CX - 91, z: CZ - 228, y: -26, length: 182, half: 7 } as const;
/** How high a corridor is: the lane's ceiling, over the glass. */
export const HEIGHT = 12;
/** The lattice: the next crossing this far along the lane, the next corridor beside it this far across, the next one above this far up. */
export const PITCH = { s: 39, u: 42, h: 36 } as const;
/** How long a crossing is along the lane: the width of the corridors and shafts that cut it. */
export const CROSSING = 12;
/**
 * The middle of every crossing of the lattice, metres along the lane. The first lies west of
 * where a rover arrives; the lane runs on from the last to the present.
 */
export const NODES: readonly number[] = [-26, 13, 52, 91, 130, 169];
/** Lines of corridors beside the lane's, going north (row 0 is the lane's own), and storeys of them above it (level 0 is the lane's). */
export const ROWS = 4;
export const LEVELS = 3;
/** Where a row and a level lie in the lane's frame: metres across (north is negative) and metres over the lane's glass. */
export const rowU = (row: number): number => -PITCH.u * row;
export const levelH = (level: number): number => PITCH.h * level;
/**
 * A bookcase: how deep it stands behind the face of its wall, the pitch of its shelves, the
 * widest a bay is, and how thick its shelves, its uprights and its end pieces are.
 */
export const CASE = { depth: 1, row: 2, bay: 3.4, board: 0.14, upright: 0.12, end: 0.2 } as const;
/** The bookcase under the lane lies this far below the top of the glass, so that nothing of it stands proud. */
export const UNDER = 0.06;

export const sceneX = (s: number): number => LANE.x + s;
export const sceneZ = (u: number): number => LANE.z + u;

/**
 * Where a rover arrives: near the lane's west end, on its axis, nose to the east, afloat
 * `lift` metres over the glass (the teleport's `surfaceY` is `LANE.y + START.lift`).
 */
export const START = { x: sceneX(4.5), z: sceneZ(0), heading: -Math.PI / 2, lift: 1.6 } as const;
/** The pad of the present, short of the lane's east end. */
export const PAD = { x: sceneX(LANE.length - 5.5), z: sceneZ(0) } as const;

/** A window: a bay this wide whose books and shelves are missing from shelf `rows[0]` to shelf `rows[1]`, counted from the glass. */
export const OPENING = { width: 7.5, rows: [1, 3] as const } as const;
/** The present: the same, in the bookcase across the lane's east end. */
export const PRESENT = { width: 10, rows: [1, 3] as const } as const;
/** How far behind the face of its wall a window's panel hangs: a rover leaning on the wall does not reach it. */
export const INSET = 0.55;
/** Windows to a stretch of wall between two crossings, and where each lies from the middle of the crossing before it. */
const PER_STRETCH = 3;
const WINDOW_OFFSETS: readonly number[] = [10.75, 19.5, 28.25];
/**
 * Where window `index` is, metres along the lane. The lane has `PER_STRETCH` slots to each of
 * its stretches between two crossings, and no more. An index past the last slot is held ON the
 * last slot, and `windowSide` puts it on the other wall: where the worlds are one more than
 * the slots, the last world's window faces the one before it across the lane. (One more is all
 * the lane has room for: a second would hang where the last slot's own window does.)
 */
export const windowAt = (index: number): number => {
  const slot = Math.min(index, PER_STRETCH * (NODES.length - 2) - 1);
  return NODES[1 + Math.floor(slot / PER_STRETCH)] + WINDOW_OFFSETS[slot % PER_STRETCH];
};
/** The side it is on: -1 north (the traveller's left), +1 south. */
export const windowSide = (index: number): -1 | 1 => (index % 2 === 0 ? -1 : 1);

/**
 * The clear height of an opening over shelves `rows`, in metres over the glass: from the top
 * of its sill to the underside of its head. (A wall's bookcase stands on the floor's, so its
 * shelves are a hair more than `CASE.row` apart.)
 */
export function openingSpan(rows: readonly [number, number]): readonly [number, number] {
  const pitch = (HEIGHT + UNDER) / Math.round((HEIGHT + UNDER) / CASE.row);
  return [rows[0] * pitch - UNDER + CASE.board / 2, (rows[1] + 1) * pitch - UNDER - CASE.board / 2];
}

/** The plaque: a plate under the glass beside where a rover arrives. Its middle, its size across the lane and along it, and its height over the glass. */
export const PLAQUE = { s: 4.8, u: 4.2, width: 4, depth: 2, h: -0.045 } as const;

/**
 * The box round every corridor, in the lane's frame: from the west face of the first crossing
 * to the east face of the last, from the north wall of the last row to the lane's south wall,
 * from the glass to the ceiling of the top storey. Only the lane itself runs on further east,
 * to the present (`LANE.length`).
 */
export const SPACE = {
  west: NODES[0] - CROSSING / 2,
  east: NODES[NODES.length - 1] + CROSSING / 2,
  north: rowU(ROWS - 1) - LANE.half,
  south: LANE.half,
  bottom: 0,
  top: levelH(LEVELS - 1) + HEIGHT,
} as const;

/**
 * The dark round it all, in the lane's frame (heights over the glass): one plain box, 14 m
 * clear of the corridors to the west, the east and the north, 8 m under the glass and over the
 * top ceilings, and 6 m beyond the lane's south wall, which is still well outside the disc's
 * rim. In the scene it is 34 m under the disc's plane at the bottom and 66 m over it at the top.
 */
export const BOUNDS = {
  west: SPACE.west - 14,
  east: LANE.length + 14,
  north: SPACE.north - 14,
  south: SPACE.south + 6,
  bottom: SPACE.bottom - 8,
  top: SPACE.top + 8,
} as const;

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};

/** How far a point is from the lane's own corridor, which runs from the west face of its first crossing to the present: 0 inside it. */
export function reach(s: number, u: number, h: number): number {
  const along = s < SPACE.west ? SPACE.west - s : s > LANE.length ? s - LANE.length : 0;
  const across = Math.max(0, Math.abs(u) - LANE.half);
  const up = h < 0 ? -h : h > HEIGHT ? h - HEIGHT : 0;
  return Math.hypot(along, across, up);
}

/** Where the lane's paint would be black: beyond this `gloom` is nothing. */
export const GLOOM_END = 15;
/** How much of a painted colour is left `d` metres from the lane's corridor: all of it in the lane's own bookcases, none 15 m out. */
export const gloom = (d: number): number => Math.pow(clamp01(1 - (d - 1) / (GLOOM_END - 1)), 2.2);
/** How much of one of the lane's strands is left that far out of its corridor. */
export const shine = (d: number): number => Math.exp(-d / 24);

/** How deep inside the dark a point is, metres: nothing is lit at the dark itself. */
export function margin(s: number, u: number, h: number): number {
  return Math.min(s - BOUNDS.west, BOUNDS.east - s, u - BOUNDS.north, BOUNDS.south - u, h - BOUNDS.bottom, BOUNDS.top - h);
}

/**
 * The one material every strand and sheet of light here shares: additive, a colour per
 * vertex, seen from both sides (the kit's `holo` with vertex colours, as its light pools are).
 * The caller owns it.
 */
export function lightMaterial(): THREE.MeshBasicMaterial {
  const material = holo('#ffffff', 1).clone();
  material.vertexColors = true;
  return material;
}

/**
 * Collects strands and sheets of light into one geometry of positions and colours. Colours
 * are linear and may pass 1: drawn additively, whatever lies behind adds up, and what passes
 * white blooms.
 */
export class LightBuilder {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];

  /** Triangles so far. */
  get triangles(): number {
    return this.idx.length / 3;
  }

  /**
   * A strand `t` thick from (ax, ay, az) to (bx, by, bz), of one colour at each end: a square
   * tube without ends. It must run along one of the three axes.
   */
  strand(ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, ar: number, ag: number, ab: number, br: number, bg: number, bb: number): void {
    const h = t / 2;
    // The two axes across it.
    const alongX = Math.abs(bx - ax) > Math.abs(by - ay) && Math.abs(bx - ax) > Math.abs(bz - az);
    const alongY = !alongX && Math.abs(by - ay) > Math.abs(bz - az);
    const px = alongX ? 0 : h;
    const py = alongX ? h : 0;
    const pz = 0;
    const qx = 0;
    const qy = alongX || alongY ? 0 : h;
    const qz = alongX || alongY ? h : 0;
    const base = this.pos.length / 3;
    for (let end = 0; end < 2; end++) {
      const x = end === 0 ? ax : bx;
      const y = end === 0 ? ay : by;
      const z = end === 0 ? az : bz;
      const r = end === 0 ? ar : br;
      const g = end === 0 ? ag : bg;
      const b = end === 0 ? ab : bb;
      // Round the tube: (+p +q), (-p +q), (-p -q), (+p -q).
      this.pos.push(x + px + qx, y + py + qy, z + pz + qz, x - px + qx, y - py + qy, z - pz + qz, x - px - qx, y - py - qy, z - pz - qz, x + px - qx, y + py - qy, z + pz - qz);
      this.col.push(r, g, b, r, g, b, r, g, b, r, g, b);
    }
    for (let side = 0; side < 4; side++) {
      const i = base + side;
      const j = base + ((side + 1) % 4);
      this.idx.push(i, j, j + 4, i, j + 4, i + 4);
    }
  }

  /**
   * A ribbon `t` wide from a to b, of one colour at each end, lying across the scene's axis
   * `across` (0 x, 1 y, 2 z), which must not be the one it runs along. Two triangles.
   */
  ribbon(across: 0 | 1 | 2, ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, ar: number, ag: number, ab: number, br: number, bg: number, bb: number): void {
    const h = t / 2;
    const px = across === 0 ? h : 0;
    const py = across === 1 ? h : 0;
    const pz = across === 2 ? h : 0;
    const base = this.pos.length / 3;
    this.pos.push(ax - px, ay - py, az - pz, ax + px, ay + py, az + pz, bx + px, by + py, bz + pz, bx - px, by - py, bz - pz);
    this.col.push(ar, ag, ab, ar, ag, ab, br, bg, bb, br, bg, bb);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /**
   * A thread of light `t` wide from a to b along the scene's axis `along` (0 x, 1 y, 2 z): two
   * ribbons crossed, so that it shows from every side. Four triangles, half a tube's.
   */
  thread(along: 0 | 1 | 2, ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, ar: number, ag: number, ab: number, br: number, bg: number, bb: number): void {
    this.ribbon(along === 0 ? 1 : 0, ax, ay, az, bx, by, bz, t, ar, ag, ab, br, bg, bb);
    this.ribbon(along === 2 ? 1 : 2, ax, ay, az, bx, by, bz, t, ar, ag, ab, br, bg, bb);
  }

  /** A flat sheet through four corners, in order round it, with a colour at each. */
  sheet(corners: readonly (readonly [number, number, number])[], colors: readonly THREE.Color[]): void {
    const base = this.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      this.pos.push(corners[i][0], corners[i][1], corners[i][2]);
      this.col.push(colors[i].r, colors[i].g, colors[i].b);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    // Light has no facing, and nothing reads this. But three keys a program by whether its
    // geometry has normals at all, and the kit's parked programs were compiled for geometry
    // that has: without them this mesh would be a program of its own, compiled at the first
    // frame a rover is inside. So: every normal straight up, as the kit's merged parts have
    // them where they were given none.
    const normals = new Float32Array(this.pos.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(this.idx);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** The warm white the glass is tinted with, and the amber of its arrowheads. */
const GLASS = new THREE.Color('#ffd9a0');
const ARROW = new THREE.Color('#ffa64a');

/**
 * The lane's glass: a sheet of warm light from wall to wall and from the lane's west end to
 * the present, so faint over the bookcase under it that it is only seen as a sheen; and every
 * 13 m an arrowhead that points the way time runs. (strands.ts lays the same arrowheads in
 * the shafts and in the corridors that lead back to the lane: followed, they end here.)
 */
export function laneGlass(light: LightBuilder): void {
  const y = LANE.y + 0.006;
  const z0 = sceneZ(-LANE.half);
  const z1 = sceneZ(LANE.half);
  // The same strength all the way: there is a bookcase under every metre of it.
  const sheet = new THREE.Color(GLASS).multiplyScalar(0.016);
  const sheets = [sheet, sheet, sheet, sheet];
  const x0 = sceneX(SPACE.west);
  const x1 = sceneX(LANE.length);
  light.sheet([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], sheets);
  // The arrowheads: two arms from the tip, on the axis.
  const arrow = new THREE.Color(ARROW).multiplyScalar(0.3);
  const arrows = [arrow, arrow, arrow, arrow];
  const z = sceneZ(0);
  for (let s = -19.5; s < LANE.length - 8; s += 13) {
    const tip = sceneX(s + 1.1);
    for (const side of [-1, 1]) {
      light.sheet([[tip, y + 0.004, z], [tip - 0.55, y + 0.004, z], [tip - 2.05, y + 0.004, z + side * 1.4], [tip - 1.5, y + 0.004, z + side * 1.4]], arrows);
    }
  }
}

/**
 * The dark: the pocket's walls, floor and roof as one mesh of the kit's black, every face
 * turned inward. Seen from inside it hides the world; from outside it is not there.
 */
export function makeDark(): { mesh: THREE.Mesh; dispose(): void } {
  const s = new Sculpt();
  type P = readonly [number, number, number];
  const at = (along: number, u: number, h: number): P => [sceneX(along), LANE.y + h, sceneZ(u)];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  /** A wall through four corners, in order round it, turned to face `towards`. */
  const wall = (p0: P, p1: P, p2: P, p3: P, towards: P): void => {
    a.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    b.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]);
    c.set(towards[0] - p0[0], towards[1] - p0[1], towards[2] - p0[2]);
    if (a.cross(b).dot(c) > 0) s.quad(p0, p1, p2, p3, '#000000');
    else s.quad(p3, p2, p1, p0, '#000000');
  };
  const { west, east, north, south, bottom, top } = BOUNDS;
  const inside = at((west + east) / 2, (north + south) / 2, (bottom + top) / 2);
  for (const h of [bottom, top]) wall(at(west, north, h), at(east, north, h), at(east, south, h), at(west, south, h), inside);
  for (const u of [north, south]) wall(at(west, u, bottom), at(east, u, bottom), at(east, u, top), at(west, u, top), inside);
  for (const end of [west, east]) wall(at(end, north, bottom), at(end, south, bottom), at(end, south, top), at(end, north, top), inside);
  const geometry = s.build();
  // Black that no light, haze or tone curve touches: what the hole itself is drawn with.
  const mesh = new THREE.Mesh(geometry, glow('#000000', 1));
  mesh.name = 'tesseract-dark';
  return { mesh, dispose: () => geometry.dispose() };
}

/** Small deterministic generator (mulberry32): the place is the same on every visit. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The middle of the crossing at (node, row, level), in scene coordinates; `y` is its floor. */
export function crossingAt(node: number, row: number, level: number): { x: number; y: number; z: number } {
  return { x: sceneX(NODES[node]), y: LANE.y + levelH(level), z: sceneZ(rowU(row)) };
}

/**
 * Is this point (scene coordinates) in the lattice, as a rover's middle can be: inside the
 * box round every corridor, with a metre and a half to spare? What is solid keeps a rover to
 * the corridors; this is the net for one that is somehow outside them.
 */
export function inVolume(x: number, y: number, z: number): boolean {
  const s = x - LANE.x;
  const u = z - LANE.z;
  const h = y - LANE.y;
  const spare = 1.5;
  return s > SPACE.west - spare && s < LANE.length + spare && u > SPACE.north - spare && u < SPACE.south + spare && h > SPACE.bottom - spare && h < SPACE.top + spare;
}

/**
 * The level whose corridors the height `y` (scene) is in, with `slack` metres to spare under
 * their floor and over their ceiling: 0 … LEVELS - 1, or -1 in a shaft between two levels.
 */
export function storeyOf(y: number, slack = 1): number {
  const h = y - LANE.y;
  for (let level = 0; level < LEVELS; level++) {
    if (h >= levelH(level) - slack && h <= levelH(level) + HEIGHT + slack) return level;
  }
  return -1;
}

/** The row nearest to `z` and the level nearest to `y` (scene), held to the lattice: how far north of the lane, how far above it. */
export function nearestRow(z: number): number {
  return Math.min(ROWS - 1, Math.max(0, Math.round(-(z - LANE.z) / PITCH.u)));
}
export function nearestLevel(y: number): number {
  // A storey is nearest by the middle of its corridors' height.
  return Math.min(LEVELS - 1, Math.max(0, Math.round((y - LANE.y - HEIGHT / 2) / PITCH.h)));
}

/** One solid box of the place: half its size and where its middle is, in scene coordinates. */
export interface Solid {
  half: readonly [number, number, number];
  at: readonly [number, number, number];
}

/** How thick the shell round the lattice is, metres. */
const SHELL = 2;

/**
 * Everything that is solid while a rover is inside, in scene coordinates: the shell round
 * the lattice, the blocks between its corridors, the wall of the present. 69 boxes, none
 * thinner than 2 m, so the chase camera counts every one (core/camera/occlusion.ts).
 *
 * They are what is NOT corridor, whole, for as long as the visit lasts: nothing follows the
 * rover, so nothing is ever a step late, and the lens (whose arm is 13 m and more, in
 * corridors 7 m to a wall) is pulled in at a wall wherever it is. The bookcases themselves
 * are not solid; every one of them stands inside one of these, behind its face. The top of
 * the shell's floor is the top of the lane's glass.
 */
export function solids(): Solid[] {
  const out: Solid[] = [];
  /** One box, given in the lane's frame. */
  const box = (s0: number, s1: number, u0: number, u1: number, h0: number, h1: number): void => {
    out.push({ half: [(s1 - s0) / 2, (h1 - h0) / 2, (u1 - u0) / 2], at: [sceneX((s0 + s1) / 2), LANE.y + (h0 + h1) / 2, sceneZ((u0 + u1) / 2)] });
  };
  const { west, east, north, south, bottom, top } = SPACE;
  /** How far east anything reaches: the back of the wall of the present. */
  const end = LANE.length + SHELL;
  const half = CROSSING / 2;

  // The shell: floor and roof, south and north, west, and the east in three (the lane runs on through it to the present).
  box(west - SHELL, end, north - SHELL, south + SHELL, bottom - SHELL, bottom);
  box(west - SHELL, end, north - SHELL, south + SHELL, top, top + SHELL);
  box(west - SHELL, end, south, south + SHELL, bottom, top);
  box(west - SHELL, end, north - SHELL, north, bottom, top);
  box(west - SHELL, west, north, south, bottom, top);
  box(east, end, north, south, HEIGHT, top);
  box(east, end, north, -LANE.half, bottom, HEIGHT);
  box(LANE.length, end, -LANE.half, LANE.half, bottom, HEIGHT);

  // The pillars: what stands between four corridors, from the glass to the roof.
  for (let i = 0; i + 1 < NODES.length; i++) {
    for (let j = 0; j + 1 < ROWS; j++) box(NODES[i] + half, NODES[i + 1] - half, rowU(j + 1) + LANE.half, rowU(j) - LANE.half, bottom, top);
  }

  // Between two storeys: over every run of corridor along the lane, and one band from west to
  // east between each two rows (over the corridors across, and through the pillars).
  for (let k = 0; k + 1 < LEVELS; k++) {
    const h0 = levelH(k) + HEIGHT;
    const h1 = levelH(k + 1);
    for (let i = 0; i + 1 < NODES.length; i++) {
      for (let j = 0; j < ROWS; j++) box(NODES[i] + half, NODES[i + 1] - half, rowU(j) - LANE.half, rowU(j) + LANE.half, h0, h1);
    }
    for (let j = 0; j + 1 < ROWS; j++) box(west, east, rowU(j + 1) + LANE.half, rowU(j) - LANE.half, h0, h1);
  }
  return out;
}

/** A gap in the shelves deeper in the lattice, where something the content already holds is shown. */
export interface Niche {
  /** Which list of the content it is for, and which entry of that list (0 is the first as the file has it). There may be more niches than entries. */
  readonly kind: 'experience' | 'skill' | 'project';
  readonly index: number;
  /** The level its corridor is on: its prompt is listed only while the rover is on that level. */
  readonly level: number;
  /** The middle of its opening along the wall, in the face of the wall, at the corridor's floor: scene coordinates. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The wall it is in: -1 the corridor's north wall (it looks south), +1 its south wall (it looks north). As `windowSide`. */
  readonly side: -1 | 1;
  /** The opening: its width along the wall, and its clear height from the top of its sill to the underside of its head, metres over `y`. */
  readonly width: number;
  readonly span: readonly [number, number];
  /** The middle of the corridor abeam of it: where its prompt is centred. */
  readonly spot: { readonly x: number; readonly z: number };
}

/**
 * The three galleries: a kind of entry each, in one corridor along the lane each, in the
 * runs between the crossings named here (by the crossing a run starts from, going east).
 * Experience hangs straight over the lane, skills two rows north on the lane's own level,
 * projects in the far top row: one found by going up, one by going north, one by both.
 */
const GALLERIES: readonly { kind: Niche['kind']; row: number; level: number; from: readonly number[] }[] = [
  { kind: 'experience', row: 0, level: 1, from: [1, 2] },
  { kind: 'skill', row: 2, level: 0, from: [1, 2, 3] },
  { kind: 'project', row: 3, level: 2, from: [1, 2, 3] },
];

/**
 * Every niche, the three kinds in the order experience, skill, project, each kind in the order of its `index`.
 *
 * Two to a run, each in the middle of one half of its 25 m of bookcase (grid.ts halves every
 * wall there): the west half's in the north wall, the east half's in the south wall, so that
 * a rover going east passes them left and right by turns, as it passes the lane's.
 */
export const GALLERY: readonly Niche[] = GALLERIES.flatMap(({ kind, row, level, from }) => {
  /** Where a run's bookcase begins, from the middle of its crossing, and half its length. */
  const start = CROSSING / 2 + CASE.depth;
  const half = (PITCH.s - CROSSING) / 2 - CASE.depth;
  // A wall here stands on its corridor's floor (there is no glass to stand under), so its shelves are `CASE.row` apart.
  const span: readonly [number, number] = [OPENING.rows[0] * CASE.row + CASE.board / 2, (OPENING.rows[1] + 1) * CASE.row - CASE.board / 2];
  const niches: Niche[] = [];
  for (const node of from) {
    for (const side of [-1, 1] as const) {
      const x = sceneX(NODES[node] + start + (side < 0 ? 0.5 : 1.5) * half);
      niches.push({ kind, index: niches.length, level, x, y: LANE.y + levelH(level), z: sceneZ(rowU(row) + side * LANE.half), side, width: OPENING.width, span, spot: { x, z: sceneZ(rowU(row)) } });
    }
  }
  return niches;
});

/**
 * The loose shelf (message.ts): the run of corridor it is in, named as `GALLERIES` names one
 * (its row, its level, the crossing the run starts from, going east), and the wall of it: -1
 * the north wall. One row north of the lane on the lane's own level: in no gallery's corridor,
 * beside the way north to the skills, and led to from the lane by two strands of its own.
 */
export const MESSAGE = { row: 1, level: 0, from: 2, side: -1 } as const;

/** Where that puts things, in scene coordinates: what grid.ts, message.ts and the checks agree on. */
export const LEDGE = (() => {
  const run = PITCH.s - CROSSING - 2 * CASE.depth;
  const half = run / 2;
  const x0 = sceneX(NODES[MESSAGE.from] + CROSSING / 2 + CASE.depth);
  const y = LANE.y + levelH(MESSAGE.level);
  const mid = sceneZ(rowU(MESSAGE.row));
  const z = mid + MESSAGE.side * LANE.half;
  // The opening is in the wall's second half, as every niche is (grid.ts): of a north wall, whose shelves run west, the west half.
  const x = x0 + (MESSAGE.side < 0 ? 0.5 : 1.5) * half;
  return {
    /** The wall's bookcase from end to end (x), the floor it stands on, the face of the wall (z), the middle of its corridor, and its side. */
    x0, x1: x0 + run, y, z, mid, side: MESSAGE.side,
    /** The slot its two halves leave empty: from the top of the bottom board to the underside of the shelf over it, metres over `y`. */
    slot: [CASE.board, CASE.row - CASE.board / 2] as const,
    /** The slot's two stretches, west and east of the upright the halves share. */
    segments: [[x0 + CASE.end, x0 + half - CASE.upright / 2], [x0 + half + CASE.upright / 2, x0 + run - CASE.end]] as const,
    /** The opening over that half: where a niche of the gallery would be in such a wall, as wide and as high. */
    niche: { x, width: OPENING.width, span: [OPENING.rows[0] * CASE.row + CASE.board / 2, (OPENING.rows[1] + 1) * CASE.row - CASE.board / 2] as const },
  };
})();

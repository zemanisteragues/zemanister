/**
 * The Mars ship from inside: three decks a rover drives on and floats through.
 *
 *   cargo bay (40.4)  the door to the south, the freight lift in the middle of the floor, the
 *                     berth against the north wall (a pad: park here for a trip), crates under
 *                     a net to the west, lockers, the MANIFEST and the plaque to the east
 *   crew deck (45.2)  eleven windows across the whole steel side, the viewing pad by the south
 *                     glass, three boards on the windowless north wall, bunks and a galley
 *   bridge (50.0)     the whole glass nose up to the bulkhead at 64.4 m, with all four rows of
 *                     the canopy: the helm pad facing the glass, a console under it, the deck
 *                     plan and what is in view on the north wall
 *
 * A well 4 m square runs through all three floors on the ship's axis; the freight platform
 * fills it at one deck at a time, and with the platform away a deck is a ring road round a
 * hole edged in yellow and black. Four posts at its corners carry lamps, which can be run
 * upward (the cruise: "the windows are up here").
 *
 * WHAT IT DRAWS: four draw calls of the six the rooms cost (boards.ts has the other two): what
 * is painted, the lamps, the glass, the freight platform. And four loose things by the lander
 * package's `makeLoose`: two crates and a ball in the cargo bay, a toolbox on the crew deck,
 * made out of the simulation (liner.ts puts them in when the rooms show on a solid ship).
 *
 * WHY LAMPS. An interior is never dark and has no light of its own: walls and ceilings are
 * lamps (the shade colour at 0.5 and 0.42), floors are painted and shadowed by the hull, whose
 * windows are real holes: the sun comes in by them.
 *
 * THE GLASS GIVES WAY TO DAYLIGHT. A pane is a hole with a sheen on it, and the sheen is ADDED
 * to what is seen through the hole, in the buffer the scene is drawn into, which is encoded for
 * the display (render/postfx.ts). There the pane's faint middle (the glass colour at 0.05) is a
 * quarter of the way to white on its strongest channel and the strips along its frame (at 0.2)
 * nearly half. Over the black of space that is the sheen. Over a bright sky it was a whiteout:
 * Mars's haze stands at 0.85 of white there, the pane's middle came to 0.99 and its strips to
 * 1.14, and the glow pass, which takes whatever is brighter than 0.95 in linear light (0.98
 * there), smeared the strips over the rest: a ring of blank near-white panes. (No tone curve
 * stands between: the sky and the glass are both drawn past it.) So the panes have a material
 * of their own, a copy of the lander package's glass and so the same program, whose strength
 * is set from what is outside (`setOutside`, every frame the rooms are drawn): whole while
 * the sky's haze is dark (space, every world with a black sky), and where the haze is bright
 * no more than lifts the haze to the ceiling the sky itself is held under (SKY_CEILING: 0.93
 * in linear light, 0.97 as the display has it, under the glow's default threshold). On Mars
 * by day that is a quarter of it: the strips at 0.92 on their strongest channel, the middle
 * at 0.89. The haze is the brightest part of a day sky everywhere but where the dome adds
 * light of its own before the same ceiling: along the horizon on the warm side under the
 * sun above all (and close round the sun, and in a flash of lightning). There the sky stands
 * nearer the ceiling than its haze does, a pane goes over the ceiling by up to what is left
 * of its sheen, and one strength cannot follow a bearing. On Venus (warmth 0.35) that is the
 * east-south-east panes at the horizon: the middle at 1.00 and the strips at 1.03 against the
 * threshold's 0.98, a faint glow. Earth's strips come to 1.00, under its own threshold (1.05
 * in linear light, 1.02 as the display has it); Mars's worst is 0.95. Nothing is taken from
 * what is behind a pane, there or anywhere: space is not dimmed. Reckoned, not driven.
 *
 * RULES. Nothing here is solid (solids.ts builds that from the same numbers) and nothing
 * decides when anything happens. Every mesh has `castShadow` false. No allocation after the
 * build: the well's lamps are rewritten in place, ten times a second while they run and once
 * when they stop. Under reduced motion they do not run: they stand brighter towards the top.
 * The sheen's strength is one number written to one material when the haze has changed.
 *
 * DEBUG: none of its own; `…flight.debug.ships.liner` (liner.ts) reads the counts, `loose` and
 * the sheen's strength (`glass.sheen`).
 */
import * as THREE from 'three';
import { LINER } from '../../config';
import { KIT_COLORS as C, Sculpt, paintMaterial } from '../props';
import { LAMP, Lamps, WORK_LIGHT, glassPaint, lampPaint, makeLoose, type Loose } from '../rocket';
import { SKY_CEILING } from '../sky/shared';
import type { GameContext } from '../../types';
import {
  BOARDS,
  BULKHEAD,
  CLEAR,
  DECKS,
  DOOR,
  HALF_PI,
  INNER,
  INNER_APOTHEM,
  LIFT,
  R,
  SIDES,
  SLAB,
  STATIONS,
  STEP,
  TAU,
  WALL,
  WELL,
  WINDOW_ROWS,
  around,
  boardCentre,
  facetPoint,
  facetQuad,
  facetWidth,
  hullRadius,
  isSteel,
  linerStill,
  windowIn,
  type BoardId,
  type V3,
} from './shared';
import { BRASS, STEEL } from './steel';

export interface Rooms {
  /** Everything inside. Hang it in the ship's group; hide it while the rooms are not drawn. */
  readonly group: THREE.Group;
  /** The build, in slices: call each once, in order. */
  readonly steps: readonly (() => void)[];
  /** The freight platform's picture: the height of its top above the ship's base. */
  setFreight(y: number): void;
  /** Run the well's lamps upward, or let them burn steadily. Cheap to call every frame. */
  runLamps(run: boolean, elapsed: number): void;
  /**
   * What is outside the glass: the haze of the sky as it stands (`ctx.sky.light.fogColor`: the
   * horizon's colour: the brightest part of a day sky but for the warm side under the sun;
   * black in space), in linear light. The panes' sheen gives way to it (see THE GLASS GIVES WAY
   * TO DAYLIGHT). Cheap to call every frame.
   */
  setOutside(haze: { readonly r: number; readonly g: number; readonly b: number }): void;
  /** How much of the panes' sheen is drawn, 0 … 1 (1 until the rooms are built). */
  readonly sheen: number;
  /** Null until the last slice (and for good where the lander package builds none). */
  readonly loose: Loose | null;
  readonly calls: number;
  readonly triangles: number;
  dispose(): void;
}

/** Where the loose things lie, in the ship's space: clear of the well, the berth and the door. */
const THINGS: readonly { kind: 'crate' | 'ball' | 'toolbox'; x: number; y: number; z: number }[] = [
  { kind: 'crate', x: 3.5, y: DECKS[0], z: -2.7 },
  { kind: 'crate', x: -3.4, y: DECKS[0], z: -3 },
  { kind: 'ball', x: -3.3, y: DECKS[0], z: 3.3 },
  { kind: 'toolbox', x: 3.7, y: DECKS[1], z: 0.6 },
];

/** The well's lamps: on each of the four posts, one every `pitch` metres from `from` to `to`. */
const WELL_LAMPS = { from: DECKS[0] + 0.4, to: DECKS[2] - 0.4, pitch: 0.8, steps: 10 } as const;
const PER_POST = Math.floor((WELL_LAMPS.to - WELL_LAMPS.from) / WELL_LAMPS.pitch) + 1;
/** Vertices of one lamp (a box). */
const LAMP_VERTICES = 24;
/** Where the posts stand: in the corners of the well, a hair outside the platform's. */
const POST = WELL.half + 0.03;

/** A pane's sheen: the glass colour at this strength across its middle and along its frame. */
const PANE = { middle: 0.05, frame: 0.2 } as const;

/** A level of linear light as the display has it (the sRGB curve): what an additive pane adds to the picture. */
function shown(level: number): number {
  return level <= 0.0031308 ? Math.max(0, level) * 12.92 : 1.055 * Math.pow(level, 1 / 2.4) - 0.055;
}

/** The brightest a pane's sheen is where it is whole: its frame strips, on the glass colour's strongest channel, as the display has it (0.48). */
const SHEEN_PEAK = (() => {
  const glass = new THREE.Color(C.glass);
  return shown(Math.max(glass.r, glass.g, glass.b) * PANE.frame);
})();

/** The sky's own ceiling as the display has it (0.97): the haze and the sheen together stay under it, and so under the glow's threshold. */
const CEILING = shown(SKY_CEILING);

/** How much of the sheen is drawn over a sky whose haze has `peak` on its strongest channel (linear): all of it over a dark one, and never more than lifts a bright one to that ceiling. */
function sheenOver(peak: number): number {
  const share = (CEILING - shown(peak)) / SHEEN_PEAK;
  // (A haze that is no number takes nothing off.)
  return share >= 1 || share !== share ? 1 : Math.max(0, share);
}

const _teal = new THREE.Color();

/** A point of the ship's space is in its rooms, in the door's passage or on the platform before it: a loose thing found anywhere else goes back to its mark. */
function aboard(x: number, y: number, z: number): boolean {
  if (y < DECKS[0] - SLAB - 0.3 || y > BULKHEAD + 0.3) return false;
  return x * x + z * z < R * R || (Math.abs(x) < DOOR.portal.halfWidth && z > 0 && z < LIFT.to + 0.3 && y < DOOR.portal.top);
}

/** A deck as seen from above or below: the lining's outline, with the well left out. */
function deck(radius: number, well: boolean): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < SIDES; i++) {
    const a = (i + 0.5) * STEP;
    if (i === 0) shape.moveTo(Math.sin(a) * radius, Math.cos(a) * radius);
    else shape.lineTo(Math.sin(a) * radius, Math.cos(a) * radius);
  }
  shape.closePath();
  if (well) {
    const hole = new THREE.Path();
    hole.moveTo(-WELL.half, -WELL.half);
    hole.lineTo(WELL.half, -WELL.half);
    hole.lineTo(WELL.half, WELL.half);
    hole.lineTo(-WELL.half, WELL.half);
    hole.closePath();
    shape.holes.push(hole);
  }
  return new THREE.ShapeGeometry(shape);
}

function triangles(geometry: THREE.BufferGeometry): number {
  const index = geometry.getIndex();
  return (index ? index.count : geometry.getAttribute('position').count) / 3;
}

/** A point on the wall at bearing `a`, `distance` from the axis, `across` metres along the wall from there. */
function onWall(a: number, distance: number, y: number, across: number): V3 {
  return [Math.sin(a) * distance + Math.cos(a) * across, y, Math.cos(a) * distance - Math.sin(a) * across];
}

/** The lining's corner radius at height `y`: the skin's, less the wall. */
function liningRadius(y: number): number {
  return hullRadius(y) - WALL;
}

export function makeRooms(ctx: GameContext): Rooms {
  const group = new THREE.Group();
  group.name = 'liner-rooms';
  const owned: { dispose(): void }[] = [];
  let calls = 0;
  let tris = 0;

  const paint = new Sculpt();
  const lamps = new Lamps();
  const well = new Lamps();
  const glass = new Lamps();
  let freight: THREE.Mesh | null = null;
  /** The panes' own material (its opacity is the sheen's strength), and the haze it was last set from. */
  let pane: ReturnType<typeof glassPaint> | null = null;
  let hazePeak = 0;
  let loose: Loose | null = null;
  /** The lamps' colours and where the well's begin in them, once built. */
  let lampColors: THREE.BufferAttribute | null = null;
  let wellStart = 0;
  let lampStep = Number.NaN;

  const shade = (): Sculpt => lamps.of(C.shade, 0.5);
  const floorAt = (d: number): number => DECKS[d];
  const ceilingAt = (d: number): number => (d < 2 ? DECKS[d] + CLEAR : BULKHEAD);

  /** The lining of one deck: its wall facet by facet between the stations it spans, with the door and the windows left open. */
  const lining = (d: number): void => {
    const from = floorAt(d);
    const to = ceilingAt(d);
    const cuts = [from, ...STATIONS.filter((y) => y > from + 1e-6 && y < to - 1e-6), to];
    if (d === 0 && !cuts.includes(DOOR.top)) cuts.push(DOOR.top);
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const y0 = cuts[k];
      const y1 = cuts[k + 1];
      const r0 = liningRadius(y0);
      const r1 = liningRadius(y1);
      for (let i = 0; i < SIDES; i++) {
        if (d === 0 && DOOR.facets.includes(i) && y1 <= DOOR.top + 1e-6) continue;
        const row = windowIn(i, y0, y1);
        if (!row) {
          facetQuad(shade(), i, y0, y1, r0, r1, LAMP, true);
          continue;
        }
        // The same share of the facet as the hole in the skin, so the two line up through the wall.
        const f0 = row.frame / facetWidth(hullRadius(y0));
        const f1 = row.frame / facetWidth(hullRadius(y1));
        facetQuad(shade(), i, y0, y1, r0, r1, LAMP, true, 0, f0, 0, f1);
        facetQuad(shade(), i, y0, y1, r0, r1, LAMP, true, 1 - f0, 1, 1 - f1, 1);
      }
    }
    // An orange line at the skirting and a teal one under the ceiling, as in the lander's cabin.
    for (let i = 0; i < SIDES; i++) {
      if (!(d === 0 && DOOR.facets.includes(i))) facetQuad(lamps.of(C.orange, 0.9), i, from + 0.02, from + 0.3, liningRadius(from) - 0.02, liningRadius(from + 0.3) - 0.02, LAMP, true);
      facetQuad(lamps.of(C.teal, 1.5), i, to - 0.5, to - 0.38, liningRadius(to - 0.5) - 0.02, liningRadius(to - 0.38) - 0.02, LAMP, true);
    }
  };

  /** The four sides of every window through the wall, and the glass in it: faint across its middle, brighter along its frame. */
  const windows = (): void => {
    const edge = 0.07;
    for (const row of WINDOW_ROWS) {
      const outer0 = hullRadius(row.y0);
      const outer1 = hullRadius(row.y1);
      const f0 = row.frame / facetWidth(outer0);
      const f1 = row.frame / facetWidth(outer1);
      for (const i of row.facets) {
        const ol0 = facetPoint(i, f0, outer0, row.y0);
        const or0 = facetPoint(i, 1 - f0, outer0, row.y0);
        const ol1 = facetPoint(i, f1, outer1, row.y1);
        const or1 = facetPoint(i, 1 - f1, outer1, row.y1);
        const il0 = facetPoint(i, f0, outer0 - WALL, row.y0);
        const ir0 = facetPoint(i, 1 - f0, outer0 - WALL, row.y0);
        const il1 = facetPoint(i, f1, outer1 - WALL, row.y1);
        const ir1 = facetPoint(i, 1 - f1, outer1 - WALL, row.y1);
        paint.quad(ol0, il0, il1, ol1, STEEL.seam);
        paint.quad(ir0, or0, or1, ir1, STEEL.seam);
        paint.quad(ol0, or0, ir0, il0, STEEL.seam);
        paint.quad(or1, ol1, il1, ir1, STEEL.seam);

        const mid0 = outer0 - WALL / 2;
        const mid1 = outer1 - WALL / 2;
        const e0 = edge / facetWidth(outer0);
        const e1 = edge / facetWidth(outer1);
        facetQuad(glass.of(C.glass, PANE.middle), i, row.y0, row.y1, mid0, mid1, LAMP, false, f0, 1 - f0, f1, 1 - f1);
        facetQuad(glass.of(C.glass, PANE.frame), i, row.y0, row.y1, mid0, mid1, LAMP, false, f0, f0 + e0, f1, f1 + e1);
        facetQuad(glass.of(C.glass, PANE.frame), i, row.y0, row.y1, mid0, mid1, LAMP, false, 1 - f0 - e0, 1 - f0, 1 - f1 - e1, 1 - f1);
        facetQuad(glass.of(C.glass, PANE.frame), i, row.y0, row.y0 + edge, mid0, mid0, LAMP, false, f0, 1 - f0);
        facetQuad(glass.of(C.glass, PANE.frame), i, row.y1 - edge, row.y1, mid1, mid1, LAMP, false, f1, 1 - f1);
      }
    }
  };

  /** The inner faces of the well where it passes through a slab from `y0` to `y1`: yellow and black. */
  const wellEdge = (y0: number, y1: number): void => {
    const h = WELL.half;
    const cut = 5;
    for (let n = 0; n < cut; n++) {
      const a = -h + (2 * h * n) / cut;
      const b = -h + (2 * h * (n + 1)) / cut;
      const color = n % 2 === 0 ? C.yellow : C.trim;
      paint.quad([a, y0, -h], [b, y0, -h], [b, y1, -h], [a, y1, -h], color);
      paint.quad([b, y0, h], [a, y0, h], [a, y1, h], [b, y1, h], color);
      paint.quad([h, y0, a], [h, y0, b], [h, y1, b], [h, y1, a], color);
      paint.quad([-h, y0, b], [-h, y0, a], [-h, y1, a], [-h, y1, b], color);
    }
  };

  /** A flat board's backing: a slab from its face back to the wall. */
  const backing = (id: BoardId): void => {
    const board = BOARDS[id];
    const [, y] = boardCentre(id);
    paint.box(board.width + 0.14, board.height + 0.14, 0.3, C.trim, { p: around(board.angle, board.distance + 0.156, y), r: [0, board.angle, 0] });
  };

  /** Something standing against the wall of facet `i`: `w` across, `h` tall, `d` deep, on the floor of deck `deck`. */
  const against = (s: Sculpt, i: number, deckIndex: number, w: number, h: number, d: number, color: string, lift = 0): void => {
    const a = i * STEP;
    s.box(w, h, d, color, { p: around(a, INNER_APOTHEM - d / 2 - 0.02, floorAt(deckIndex) + lift + h / 2), r: [0, a, 0] });
  };

  /** A ring of light on a floor: one of the three pads. */
  const pad = (at: { x: number; z: number; radius: number }, y: number): void => {
    const s = lamps.of(C.teal, 1.3);
    s.push({ p: [at.x, 0, at.z] });
    s.sector(at.radius - 0.12, at.radius, 0, TAU, LAMP, y + 0.012);
    s.pop();
  };

  const steps: (() => void)[] = [
    // Floors, ceilings and what the well cuts through.
    () => {
      for (let d = 0; d < 3; d++) {
        const y = floorAt(d);
        paint.add(deck(liningRadius(y), true), C.floor, { p: [0, y, 0], r: [-HALF_PI, 0, 0] });
        // The well's edge, painted on the floor round it.
        for (const side of [-1, 1]) {
          paint.box(WELL.half * 2 + 0.24, 0.012, 0.12, C.yellow, { p: [0, y + 0.006, side * (WELL.half + 0.06)] });
          paint.box(0.12, 0.012, WELL.half * 2, C.yellow, { p: [side * (WELL.half + 0.06), y + 0.006, 0] });
        }
        wellEdge(y - SLAB, y);
        if (d < 2) lamps.of(C.shade, 0.42).add(deck(liningRadius(ceilingAt(d)), true), LAMP, { p: [0, ceilingAt(d), 0], r: [HALF_PI, 0, 0] });
      }
      lamps.of(C.shade, 0.42).add(deck(liningRadius(BULKHEAD), false), LAMP, { p: [0, BULKHEAD, 0], r: [HALF_PI, 0, 0] });
      // Under the cargo deck the well ends on the tank's dome.
      const h = WELL.half;
      paint.quad([-h, DECKS[0] - SLAB, h], [h, DECKS[0] - SLAB, h], [h, DECKS[0] - SLAB, -h], [-h, DECKS[0] - SLAB, -h], C.trim);
      // The four posts the freight platform runs between.
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) paint.box(WELL.post, DECKS[2] - DECKS[0] + SLAB, WELL.post, STEEL.seam, { p: [sx * POST, (DECKS[2] + DECKS[0] - SLAB) / 2, sz * POST] });
    },
    // The lining of the cargo bay and the crew deck.
    () => {
      lining(0);
      lining(1);
      // The door's jambs: the lining between the doorway and the corners of the three facets it stands in.
      const z = DOOR.inner;
      const corner = INNER * Math.sin(1.5 * STEP);
      shade().quad([corner, DOOR.sill, z], [DOOR.halfWidth, DOOR.sill, z], [DOOR.halfWidth, DOOR.top, z], [corner, DOOR.top, z], LAMP);
      shade().quad([-DOOR.halfWidth, DOOR.sill, z], [-corner, DOOR.sill, z], [-corner, DOOR.top, z], [-DOOR.halfWidth, DOOR.top, z], LAMP);
    },
    // The bridge's lining, all the way up the nose, and every window.
    () => {
      lining(2);
      windows();
    },
    // The cargo bay.
    () => {
      const y = floorAt(0);
      const berth = LINER.berth;
      // The berth: a bay for a rover parked across the ship, marked on the floor, with its tie-downs and a charging arm.
      for (const side of [-1, 1]) {
        lamps.of(C.yellow, 1.25).box(3.6, 0.02, 0.06, LAMP, { p: [berth.x, y + 0.012, berth.z + side * 1.2] });
        lamps.of(C.yellow, 1.25).box(0.06, 0.02, 2.4, LAMP, { p: [berth.x + side * 1.8, y + 0.012, berth.z] });
        for (const end of [-1, 1]) paint.cyl(0.09, 0.09, 0.02, 8, C.trimLight, { p: [berth.x + side * 1.25, y + 0.01, berth.z + end * 0.8] });
      }
      pad(berth, y);
      paint.box(3, 0.08, 0.08, C.trimLight, { p: [0, y + 1.9, -INNER_APOTHEM + 0.1] });
      paint.box(0.22, 1, 0.22, C.trim, { p: [1.5, y + 0.5, -INNER_APOTHEM + 0.2] });
      paint.beam([1.5, y + 1, -INNER_APOTHEM + 0.2], [1.5, y + 1.25, -INNER_APOTHEM + 0.75], 0.08, 0.08, C.trimLight);
      lamps.of(C.teal, 1.6).box(0.12, 0.12, 0.12, LAMP, { p: [1.5, y + 1.25, -INNER_APOTHEM + 0.78] });
      // West: three crates under a net. East: three lockers, the MANIFEST and the plaque in its brass rim.
      for (let n = -1; n <= 1; n++) {
        paint.box(1.1, 1.1, 1.1, n === 0 ? STEEL.b : C.shade, { p: [-4.75, y + 0.55, n * 1.2] });
        paint.beam([-4.2, y + 0.02, n * 1.2 - 0.5], [-5.25, y + 1.14, n * 1.2 + 0.5], 0.04, 0.04, C.trimLight);
        paint.beam([-4.2, y + 0.02, n * 1.2 + 0.5], [-5.25, y + 1.14, n * 1.2 - 0.5], 0.04, 0.04, C.trimLight);
      }
      for (const i of [7, 8, 9]) against(paint, i, 0, 1.1, 1.5, 0.5, i === 8 ? STEEL.b : C.shade);
      backing('manifest');
      backing('plaque');
      const plaque = BOARDS.plaque;
      const [, py] = boardCentre('plaque');
      for (const side of [-1, 1]) {
        paint.box(0.06, plaque.height + 0.12, 0.04, BRASS, { p: onWall(plaque.angle, plaque.distance - 0.014, py, side * (plaque.width / 2 + 0.03)), r: [0, plaque.angle, 0] });
        paint.box(plaque.width + 0.12, 0.06, 0.04, BRASS, { p: around(plaque.angle, plaque.distance - 0.014, py + side * (plaque.height / 2 + 0.03)), r: [0, plaque.angle, 0] });
      }
    },
    // The crew deck.
    () => {
      const y = floorAt(1);
      backing('destination');
      backing('route');
      backing('clock');
      // Bunks either side of the boards, two alcoves high, each with a warm lamp; a galley counter on the west.
      for (const i of [6, 7, 17]) {
        against(paint, i, 1, 1.3, 2.9, 0.85, C.shade);
        const a = i * STEP;
        for (const lift of [0.3, 1.65]) {
          paint.box(1.06, 1.05, 0.04, C.trim, { p: around(a, INNER_APOTHEM - 0.89, y + lift + 0.52), r: [0, a, 0] });
          lamps.of(WORK_LIGHT, 1.3).box(0.5, 0.05, 0.03, LAMP, { p: around(a, INNER_APOTHEM - 0.915, y + lift + 0.97), r: [0, a, 0] });
        }
      }
      against(paint, 18, 1, 1.4, 0.86, 0.6, C.trimLight);
      against(paint, 18, 1, 1.46, 0.05, 0.66, STEEL.c, 0.86);
      // A thin handrail under the windows: nothing solid, so a rover can nose up to the glass.
      for (let i = 0; i < SIDES; i++) {
        if (!isSteel(i)) continue;
        const a = i * STEP;
        paint.box(facetWidth(INNER) - 0.02, 0.04, 0.04, C.trimLight, { p: around(a, INNER_APOTHEM - 0.1, y + 0.82), r: [0, a, 0] });
      }
      pad(LINER.watch, y);
    },
    // The bridge.
    () => {
      const y = floorAt(2);
      backing('plan');
      backing('view');
      // A console in an arc under the glass, with its three screens; a locker by each forward flap's hinge.
      for (const i of [23, 0, 1]) {
        const a = i * STEP;
        against(paint, i, 2, facetWidth(INNER) - 0.04, 0.86, 0.55, C.trim);
        against(paint, i, 2, facetWidth(INNER) - 0.04, 0.04, 0.6, STEEL.b, 0.86);
        const at = around(a, INNER_APOTHEM - 0.32, y + 0.912);
        const screen = lamps.of(C.teal, 0.8);
        screen.push({ p: at, r: [0, a, 0] });
        if (i === 0) {
          // The six engines: three small circles inside three large ones.
          for (const deg of [0, 120, 240]) {
            const small = (deg * Math.PI) / 180;
            const large = ((deg + 60) * Math.PI) / 180;
            screen.push({ p: [Math.sin(small) * 0.055, 0, Math.cos(small) * 0.055] }).sector(0.022, 0.04, 0, TAU, LAMP).pop();
            screen.push({ p: [Math.sin(large) * 0.16, 0, Math.cos(large) * 0.16] }).sector(0.05, 0.075, 0, TAU, LAMP).pop();
          }
        } else {
          // Attitude to one side, destination and height to the other: a ring and its level, bars.
          screen.sector(0.14, 0.17, 0, TAU, LAMP);
          screen.box(0.5, 0.004, 0.03, LAMP, {});
          const bars = lamps.of(C.yellow, 1.2);
          bars.push({ p: at, r: [0, a, 0] });
          for (let n = 0; n < 4; n++) bars.box(0.05, 0.004, 0.08 + n * 0.05, LAMP, { p: [0.32 + n * 0.09, 0, 0] });
          bars.pop();
        }
        screen.pop();
      }
      for (const i of [6, 18]) against(paint, i, 2, 1.1, 1.5, 0.5, C.shade);
      pad(LINER.helm, y);
    },
    // The meshes; the well's lamps, last in the lamps so that they can be rewritten by themselves; the freight platform; what lies loose.
    () => {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          for (let n = 0; n < PER_POST; n++) {
            // On the corner of the post that looks into the well, a hair clear of the platform's.
            well.of(C.teal, 1.6).box(0.05, 0.34, 0.05, LAMP, { p: [sx * (POST - 0.045), WELL_LAMPS.from + n * WELL_LAMPS.pitch, sz * (POST - 0.045)] });
          }
        }
      }
      const painted = paint.build();
      const mesh = new THREE.Mesh(painted, paintMaterial());
      mesh.name = 'liner-rooms-painted';
      mesh.receiveShadow = true;

      const fixed = lamps.build();
      const run = well.build();
      const lit = new Sculpt().merge(fixed).merge(run).build();
      wellStart = fixed.getAttribute('position').count;
      lampColors = lit.getAttribute('color') as THREE.BufferAttribute;
      fixed.dispose();
      run.dispose();
      const lampMesh = new THREE.Mesh(lit, lampPaint());
      lampMesh.name = 'liner-rooms-lamps';

      const panes = glass.build();
      // A copy of the one glass material (the same program): its strength is this ship's own to set (`setOutside`).
      pane = glassPaint().clone();
      pane.opacity = sheenOver(hazePeak);
      owned.push(pane);
      const glassMesh = new THREE.Mesh(panes, pane);
      glassMesh.name = 'liner-rooms-glass';
      // After what is behind it, as every additive thing is.
      glassMesh.renderOrder = 2;

      // The freight platform: its top is the place to ride, marked with a ring, chevrons and four tie-down eyes.
      const plate = new Sculpt();
      const p = WELL.platform;
      plate.box(p * 2, WELL.thickness, p * 2, C.floor, { p: [0, -WELL.thickness / 2, 0] });
      plate.sector(1.34, 1.46, 0, TAU, C.yellow, 0.006);
      for (const side of [-1, 1]) {
        plate.beam([side * 0.5, 0.006, -0.35], [0, 0.006, -0.85], 0.12, 0.012, C.yellow);
        for (const end of [-1, 1]) plate.cyl(0.09, 0.09, 0.02, 8, C.trimLight, { p: [side * 1.6, 0.01, end * 1.6] });
      }
      const platform = plate.build();
      freight = new THREE.Mesh(platform, paintMaterial());
      freight.name = 'liner-freight';
      freight.receiveShadow = true;
      freight.position.y = DECKS[0];

      for (const geometry of [painted, lit, panes, platform]) {
        owned.push(geometry);
        tris += triangles(geometry);
      }
      calls += 4;
      group.add(mesh, lampMesh, glassMesh, freight);

      loose = makeLoose(ctx, group, THINGS, { within: aboard });
      // Out of the simulation until the rooms show: their floors are not solid yet, and on a parked ship a drum stands where the rooms will be.
      loose.setEnabled(false);
    },
  ];

  return {
    group,
    steps,
    setFreight(y) {
      if (freight) freight.position.y = y;
    },
    runLamps(run, elapsed) {
      if (!lampColors) return;
      const still = linerStill();
      const step = run && !still ? Math.floor(elapsed * WELL_LAMPS.steps) % 4 : run ? -2 : -1;
      if (step === lampStep) return;
      lampStep = step;
      for (let lamp = 0; lamp < PER_POST * 4; lamp++) {
        const n = lamp % PER_POST;
        // Running: one lamp in four is bright, and the bright ones climb. Still: brighter towards the top.
        const level = step >= 0 ? ((((n - step) % 4) + 4) % 4 === 0 ? 1.9 : 0.35) : step === -2 ? 0.5 + (1.4 * n) / (PER_POST - 1) : 1;
        _teal.set(C.teal).multiplyScalar(level);
        const first = wellStart + lamp * LAMP_VERTICES;
        for (let v = 0; v < LAMP_VERTICES; v++) lampColors.setXYZ(first + v, _teal.r, _teal.g, _teal.b);
      }
      lampColors.addUpdateRange(wellStart * 3, PER_POST * 4 * LAMP_VERTICES * 3);
      lampColors.needsUpdate = true;
    },
    setOutside(haze) {
      const peak = Math.max(haze.r, haze.g, haze.b);
      if (peak === hazePeak) return;
      hazePeak = peak;
      if (pane) pane.opacity = sheenOver(peak);
    },
    get sheen() {
      return pane ? pane.opacity : 1;
    },
    get loose() {
      return loose;
    },
    get calls() {
      return calls;
    },
    get triangles() {
      return tris;
    },
    dispose() {
      loose?.dispose();
      loose = null;
      for (const item of owned) item.dispose();
      owned.length = 0;
      pane = null;
      group.removeFromParent();
    },
  };
}

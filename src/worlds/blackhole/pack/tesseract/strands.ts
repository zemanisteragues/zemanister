/**
 * The tesseract's strands: every shelf line of every corridor drawn out along it into long,
 * fine, straight threads of light, as if each moment had been smeared along time. (This is
 * the film's picture of it, and what makes the place that place.)
 *
 *   in the lane   a bundle along every shelf of its two walls, and between two shelves a
 *                 dozen fine threads at every height, for the edges of the books that stand
 *                 there: the wall itself is drawn out, not its shelf lines alone. Bundles along
 *                 the shelves of its ceiling and under its glass, and a fine thread every hand's
 *                 breadth between them. They run the length of the lane, a little brighter
 *                 towards the present, and stop at a window (the shelves are out there) and at
 *                 the present's wall.
 *   the skeleton  everywhere else, one thread along every shelf line of every corridor, of
 *                 every corridor across and of every shaft: the whole lattice, always there,
 *                 whether or not a wall has its books (stacks.ts stocks those round the rover).
 *                 Far from a stocked wall the strands are all there is of the place, and they
 *                 are how a way through it is seen. Brighter and paler towards the lane.
 *   the arrows    arrowheads of light like those on the lane's glass (place.ts `laneGlass`),
 *                 wherever the way home is not the way the lane runs: on the four walls of
 *                 every shaft, pointing down; on the floor and the ceiling of every corridor
 *                 across on the lane's level, pointing south. Followed the way they point,
 *                 down, then south, then east along the lane, they end at the present.
 *
 * AN OPEN MOUTH IS OPEN. Every corridor can be flown into, so nothing is drawn across the
 * mouth of one: a thread stops at the face of each crossing it comes to and begins again
 * beyond it. That goes for the lane's too, where a corridor leaves it: its north wall's
 * shelf lines and fine threads, and its ceiling's, are cut at its six crossings (its south
 * wall and its floor are whole there, and so are their strands). Only the four corner lines
 * of a corridor run on through a crossing, from one face of the lattice to the other: they
 * are the edges of the crossing itself, and in the faces of its walls.
 *
 * A strand is a thread (two ribbons crossed: four triangles a piece). The lane's are in
 * pieces of 26 m, the skeleton's one piece to a run of corridor between two crossings; each
 * piece has a colour at either end. All of it goes into the one additive mesh.
 */
import * as THREE from 'three';
import { WORLD_IDS } from '../../../../config';
import { CASE, CROSSING, HEIGHT, LANE, LEVELS, type LightBuilder, NODES, OPENING, PLAQUE, ROWS, SPACE, UNDER, levelH, margin, reach, rng, rowU, sceneX, sceneZ, shine, smooth, windowAt, windowSide } from './place';

/** The way a strand runs, in the lane's frame: along it, across it, or up. */
export type Axis = 's' | 'u' | 'h';
type Hole = readonly [number, number];

/** Tungsten amber near the shelves, a paler gold for the finest, and ember where they are far. */
const AMBER = new THREE.Color('#ffb45a');
const GOLD = new THREE.Color('#ffd391');
const EMBER = new THREE.Color('#d9822f');
/** A piece dimmer than this at both ends is not built. */
const FAINT = 0.02;
/** Fine threads between two shelves of a wall of the lane, and how far apart they lie on its floor and its ceiling, metres. */
const FINE = 11;
const FINE_PITCH = 0.35;
/**
 * Nothing is lit at the dark itself: light fades to nothing over this many metres short of
 * it. (Every corridor is six metres and more inside the dark, so as the lattice stands this
 * takes nothing off; it is the guard for whatever is laid nearer to it.)
 */
const DARK_FADE = 6;
/**
 * The skeleton's light, and the first numbers to tune by eye. `gain` is how bright a thread is
 * in the lane's own corridor; it falls towards half of that with distance from the lane, by
 * `far` metres to the e-fold. `thick` is a thread's width. Its amber has gone to ember
 * `ember` metres from the lane. (Too bright, and 250 m of open lattice is a wash; too thin,
 * and it shimmers.)
 */
const SKELETON = { gain: 0.34, thick: 0.06, far: 70, ember: 140 } as const;
/** The arrows: gold, dimmer than a strand, this far proud of the face they lie on; three to a wall of a shaft and two to a floor, this far apart. */
const ARROW = { level: 0.45, proud: 0.05, shaft: 6, floor: 13 } as const;
/** How far a thread lies inside the face of the wall it runs along. */
const PROUD = 0.05;
/** The corner lines are laid in pieces of about this length, metres. */
const PIECE = 27;

interface Run {
  /** How bright it is at the lane, and how thick. */
  gain: number;
  thick: number;
  /** Metres to a piece. */
  step: number;
  /** Stretches of it that are left out. */
  holes?: readonly Hole[];
  /** 0: amber. 1: gold. */
  pale?: number;
  /** It runs along the lane and brightens towards the present. */
  rising?: boolean;
  /** Not a thread but one ribbon, as wide as `thick` in this direction: the soft band behind a bundle. */
  flat?: Axis;
}

/** The scene's axis (0 x, 1 y, 2 z) of a direction in the lane's frame. */
const sceneAxis = (axis: Axis): 0 | 1 | 2 => (axis === 's' ? 0 : axis === 'h' ? 1 : 2);

/** Lays strands into the light. Its parts are slices of the place's build: the lane's, the skeleton's three directions, the arrows. */
export class Loom {
  /** Strands laid (an arrowhead counts as one), and the pieces they are made of. */
  strands = 0;
  pieces = 0;
  private readonly stops: number[] = [];
  /** The colour of a piece at its two ends. */
  private readonly head = new THREE.Color();
  private readonly tail = new THREE.Color();
  private readonly random = rng(120053);

  constructor(private readonly light: LightBuilder) {}

  /** The colour of one of the lane's strands at (s, u, h), into `out`; returns how bright it is there. */
  private tint(s: number, u: number, h: number, o: Run, out: THREE.Color): number {
    const d = reach(s, u, h);
    let k = o.gain * shine(d) * smooth(margin(s, u, h) / DARK_FADE);
    if (o.rising) k *= 0.55 + 0.45 * Math.min(1, Math.max(0, s / LANE.length));
    out.copy(AMBER).lerp(GOLD, o.pale ?? 0).lerp(EMBER, smooth(d / 45)).multiplyScalar(k);
    return k;
  }

  /**
   * One strand along `axis` from `from` to `to`, through (p, q) across it: for a strand along
   * the lane (u, h), for one across it (s, h), for an upright one (s, u).
   */
  private run(axis: Axis, p: number, q: number, from: number, to: number, o: Run): void {
    const stops = this.stops;
    stops.length = 0;
    stops.push(from);
    for (let t = Math.ceil((from + 1e-6) / o.step) * o.step; t < to - 1e-6; t += o.step) stops.push(t);
    for (const [a, b] of o.holes ?? []) {
      if (a > from && a < to) stops.push(a);
      if (b > from && b < to) stops.push(b);
    }
    stops.push(to);
    stops.sort((a, b) => a - b);
    const along = sceneAxis(axis);
    let any = false;
    for (let i = 0; i + 1 < stops.length; i++) {
      const t0 = stops[i];
      const t1 = stops[i + 1];
      if (t1 - t0 < 0.01) continue;
      const middle = (t0 + t1) / 2;
      if (o.holes?.some(([a, b]) => middle > a && middle < b)) continue;
      const s0 = axis === 's' ? t0 : p;
      const s1 = axis === 's' ? t1 : p;
      const u0 = axis === 'u' ? t0 : axis === 's' ? p : q;
      const u1 = axis === 'u' ? t1 : axis === 's' ? p : q;
      const h0 = axis === 'h' ? t0 : q;
      const h1 = axis === 'h' ? t1 : q;
      const k0 = this.tint(s0, u0, h0, o, this.head);
      const k1 = this.tint(s1, u1, h1, o, this.tail);
      if (k0 < FAINT && k1 < FAINT) continue;
      // Thin at the lane; a little thicker far out, where it is dim.
      const thick = o.thick + 0.0016 * Math.min(reach(s0, u0, h0), reach(s1, u1, h1));
      const { head, tail } = this;
      if (o.flat) this.light.ribbon(sceneAxis(o.flat), sceneX(s0), LANE.y + h0, sceneZ(u0), sceneX(s1), LANE.y + h1, sceneZ(u1), thick, head.r, head.g, head.b, tail.r, tail.g, tail.b);
      else this.light.thread(along, sceneX(s0), LANE.y + h0, sceneZ(u0), sceneX(s1), LANE.y + h1, sceneZ(u1), thick, head.r, head.g, head.b, tail.r, tail.g, tail.b);
      this.pieces++;
      any = true;
    }
    if (any) this.strands++;
  }

  /** The lane's own: along its two walls, its ceiling and under its glass, from its west end to the wall of the present. */
  lane(): void {
    const from = SPACE.west + 0.2;
    const to = LANE.length;
    const rows = Math.round(HEIGHT / CASE.row);
    const face = LANE.half - PROUD;
    const r = this.random;
    /** Where a corridor leaves the lane to the north and a shaft leaves it upwards: its six crossings. */
    const mouths: readonly Hole[] = NODES.map((node) => [node - CROSSING / 2, node + CROSSING / 2]);
    for (const side of [-1, 1] as const) {
      // Where this wall's windows are: the shelves, and so their strands, are out there.
      const holes: Hole[] = [];
      for (let index = 0; index < WORLD_IDS.length; index++) {
        if (windowSide(index) === side) holes.push([windowAt(index) - OPENING.width / 2, windowAt(index) + OPENING.width / 2]);
      }
      /** The same, and for the north wall its mouths too: what is cut out of a line that is neither its foot nor its top. */
      const gaps: readonly Hole[] = side < 0 ? [...holes, ...mouths] : holes;
      const open: readonly Hole[] | undefined = side < 0 ? mouths : undefined;
      for (let j = 0; j <= rows; j++) {
        const h = j === 0 ? 0.05 : j === rows ? HEIGHT - 0.05 : j * CASE.row;
        // A window's sill and its head stay; the shelves between them do not. A mouth takes
        // every shelf line of its wall but the two that are the corridor's corners.
        const cut = j > OPENING.rows[0] && j <= OPENING.rows[1] ? gaps : j > 0 && j < rows ? open : undefined;
        const off = j === rows ? -0.07 : 0.07;
        this.run('s', side * face, h, from, to, { gain: 0.55, thick: 0.045, step: 26, holes: cut, pale: 0.25, rising: true });
        this.run('s', side * (face - 0.04), h + off, from, to, { gain: 0.3, thick: 0.03, step: 26, holes: cut, pale: 0.5, rising: true });
        this.run('s', side * (face + 0.02), h + 2 * off, from, to, { gain: 0.24, thick: 0.03, step: 26, holes: cut, pale: 0.1, rising: true });
        // The soft band behind the three: far down the lane it is what is left of them.
        this.run('s', side * (LANE.half - 0.015), h, from, to, { gain: 0.07, thick: 0.22, step: 26, holes: cut, rising: true, flat: 'h' });
      }
      // The edges of the books, smeared too: fine threads from the foot of every shelf to its
      // top, one to each slice of its height and anywhere in that slice, none like the next.
      // They hang a few centimetres proud of the case, so that they run on over uprights, paper
      // and wood alike (over the room's own light a thread adds nothing that shows).
      for (let row = 0; row < rows; row++) {
        const cut = row >= OPENING.rows[0] && row <= OPENING.rows[1] ? gaps : open;
        for (let n = 0; n < FINE; n++) {
          const h = row * CASE.row + CASE.board / 2 + (CASE.row - CASE.board) * (0.08 + (0.87 * (n + r())) / FINE);
          this.run('s', side * (LANE.half - 0.02 - 0.1 * r()), h, from, to, { gain: 0.1 + 0.2 * r(), thick: 0.02 + 0.015 * r(), step: 26, holes: cut, pale: 0.55 + 0.45 * r(), rising: true });
        }
      }
    }
    // Along the shelves of the ceiling and of the floor under the glass. Not over the plaque:
    // it is there to be read. And not across the foot of a shaft, in the ceiling.
    const plate: readonly Hole[] = [[PLAQUE.s - PLAQUE.depth / 2 - 0.15, PLAQUE.s + PLAQUE.depth / 2 + 0.15]];
    for (let u = -LANE.half + CASE.row; u < LANE.half - 0.5; u += CASE.row) {
      const overPlate = Math.abs(u - PLAQUE.u) < PLAQUE.width / 2 + 0.2;
      for (const h of [HEIGHT - 0.05, -UNDER / 2]) {
        const cut = h > 0 ? mouths : overPlate ? plate : undefined;
        this.run('s', u, h, from, to, { gain: 0.42, thick: 0.04, step: 26, holes: cut, pale: 0.25, rising: true });
        this.run('s', u + 0.07, h, from, to, { gain: 0.24, thick: 0.03, step: 26, holes: cut, pale: 0.5, rising: true });
      }
    }
    // And fine ones all the way across between those, for the books that stand there.
    for (let u = -LANE.half + 0.3; u < LANE.half - 0.2; u += FINE_PITCH) {
      for (const h of [HEIGHT - 0.05, -UNDER / 2]) {
        const at = u + 0.2 * (r() - 0.5);
        const overPlate = Math.abs(at - PLAQUE.u) < PLAQUE.width / 2 + 0.2;
        this.run('s', at, h, from, to, { gain: 0.08 + 0.16 * r(), thick: 0.02 + 0.015 * r(), step: 26, holes: h > 0 ? mouths : overPlate ? plate : undefined, pale: 0.55 + 0.45 * r(), rising: true });
      }
    }
  }

  /** The colour of a thread of the skeleton at (s, u, h), into `out`. */
  private hue(s: number, u: number, h: number, out: THREE.Color): void {
    const d = reach(s, u, h);
    const k = SKELETON.gain * (0.5 + 0.5 * Math.exp(-d / SKELETON.far)) * smooth(margin(s, u, h) / DARK_FADE);
    out.copy(AMBER).lerp(EMBER, smooth(d / SKELETON.ember)).multiplyScalar(k);
  }

  /** One thread of the skeleton along `axis` through (p, q) across it (as `run`), from `from` to `to`, in `count` pieces of one length. */
  private line(axis: Axis, p: number, q: number, from: number, to: number, count: number): void {
    const along = sceneAxis(axis);
    const { head, tail } = this;
    for (let n = 0; n < count; n++) {
      const t0 = from + ((to - from) * n) / count;
      const t1 = from + ((to - from) * (n + 1)) / count;
      const s0 = axis === 's' ? t0 : p;
      const s1 = axis === 's' ? t1 : p;
      const u0 = axis === 'u' ? t0 : axis === 's' ? p : q;
      const u1 = axis === 'u' ? t1 : axis === 's' ? p : q;
      const h0 = axis === 'h' ? t0 : q;
      const h1 = axis === 'h' ? t1 : q;
      this.hue(s0, u0, h0, head);
      this.hue(s1, u1, h1, tail);
      this.light.thread(along, sceneX(s0), LANE.y + h0, sceneZ(u0), sceneX(s1), LANE.y + h1, sceneZ(u1), SKELETON.thick, head.r, head.g, head.b, tail.r, tail.g, tail.b);
      this.pieces++;
    }
    this.strands++;
  }

  /**
   * The skeleton, one direction to a call: a thread along every shelf line of every corridor
   * that runs that way, the lane's own corridor left out (it has `lane`).
   *   's'   along the lane: the seven shelf lines of each side wall, and six lines 2 m apart
   *         on the floor and on the ceiling
   *   'u'   across: seven to a wall, five on the floor and on the ceiling
   *   'h'   up the shafts: eight on each of the two wide walls, five on each narrow one
   * A corridor's four corner lines run through, from one face of the lattice to the other;
   * every other line is one piece to each run between two crossings.
   */
  skeleton(axis: Axis): void {
    const rows = Math.round(HEIGHT / CASE.row);
    const half = CROSSING / 2;
    const wide = LANE.half - PROUD;
    const narrow = half - PROUD;
    /** The heights of a wall's shelf lines over its corridor's floor: its foot and its top just inside the corridor. */
    const shelves: number[] = [];
    for (let j = 0; j <= rows; j++) shelves.push(j === 0 ? PROUD : j === rows ? HEIGHT - PROUD : j * CASE.row);
    /** Lines `CASE.row` apart between the two walls of a face `width` across, from its middle. */
    const between = (width: number): number[] => {
      const out: number[] = [];
      for (let x = -width / 2 + CASE.row; x < width / 2 - 0.5; x += CASE.row) out.push(x);
      return out;
    };
    /** A corner line: whole, from `from` to `to`, in pieces of about `PIECE` metres. */
    const through = (p: number, q: number, from: number, to: number): void => this.line(axis, p, q, from, to, Math.max(1, Math.round((to - from) / PIECE)));

    if (axis === 's') {
      const across = between(2 * LANE.half);
      for (let k = 0; k < LEVELS; k++) {
        for (let j = 0; j < ROWS; j++) {
          if (j === 0 && k === 0) continue;
          const u = rowU(j);
          const floor = levelH(k);
          for (const side of [-1, 1]) {
            for (const dh of [PROUD, HEIGHT - PROUD]) through(u + side * wide, floor + dh, SPACE.west, SPACE.east);
          }
          for (let i = 0; i + 1 < NODES.length; i++) {
            const from = NODES[i] + half;
            const to = NODES[i + 1] - half;
            for (const side of [-1, 1]) {
              for (let n = 1; n < rows; n++) this.line('s', u + side * wide, floor + shelves[n], from, to, 1);
            }
            for (const du of across) {
              for (const dh of [PROUD, HEIGHT - PROUD]) this.line('s', u + du, floor + dh, from, to, 1);
            }
          }
        }
      }
    } else if (axis === 'u') {
      const along = between(CROSSING);
      for (let k = 0; k < LEVELS; k++) {
        const floor = levelH(k);
        for (const node of NODES) {
          for (const side of [-1, 1]) {
            for (const dh of [PROUD, HEIGHT - PROUD]) through(node + side * narrow, floor + dh, SPACE.north, SPACE.south);
          }
          for (let j = 0; j + 1 < ROWS; j++) {
            const from = rowU(j + 1) + LANE.half;
            const to = rowU(j) - LANE.half;
            for (const side of [-1, 1]) {
              for (let n = 1; n < rows; n++) this.line('u', node + side * narrow, floor + shelves[n], from, to, 1);
            }
            for (const ds of along) {
              for (const dh of [PROUD, HEIGHT - PROUD]) this.line('u', node + ds, floor + dh, from, to, 1);
            }
          }
        }
      }
    } else {
      const across = between(2 * LANE.half);
      const along = between(CROSSING);
      for (let j = 0; j < ROWS; j++) {
        const u = rowU(j);
        for (const node of NODES) {
          for (const side of [-1, 1]) {
            for (const end of [-1, 1]) through(node + side * narrow, u + end * wide, SPACE.bottom, SPACE.top);
          }
          for (let k = 0; k + 1 < LEVELS; k++) {
            const from = levelH(k) + HEIGHT;
            const to = levelH(k + 1);
            for (const side of [-1, 1]) {
              // The two walls across the lane's direction, and the two in the faces of the lane's own.
              for (const du of across) this.line('h', node + side * narrow, u + du, from, to, 1);
              for (const ds of along) this.line('h', node + ds, u + side * wide, from, to, 1);
            }
          }
        }
      }
    }
  }

  /**
   * One arrowhead, shaped as the lane's glass has them: two arms from the tip, 1.4 m to
   * either side. It is centred near (s, u, h) of the lane's frame, lies in the plane across
   * `flat`, and points `sign` along `points`.
   */
  private arrow(s: number, u: number, h: number, points: Axis, sign: 1 | -1, flat: Axis, colors: readonly THREE.Color[]): void {
    /** A corner of it: `t` metres on from the middle the way it points, `w` metres to the side. */
    const at = (t: number, w: number): [number, number, number] => {
      const side: Axis = points !== 's' && flat !== 's' ? 's' : points !== 'u' && flat !== 'u' ? 'u' : 'h';
      const ds = points === 's' ? sign * t : side === 's' ? w : 0;
      const du = points === 'u' ? sign * t : side === 'u' ? w : 0;
      const dh = points === 'h' ? sign * t : side === 'h' ? w : 0;
      return [sceneX(s + ds), LANE.y + h + dh, sceneZ(u + du)];
    };
    const tip = 1.1;
    for (const side of [-1, 1]) this.light.sheet([at(tip, 0), at(tip - 0.55, 0), at(tip - 2.05, side * 1.4), at(tip - 1.5, side * 1.4)], colors);
    this.strands++;
    this.pieces += 2;
  }

  /**
   * The way back, wherever it is not the way the lane runs. In every run of shaft: three
   * arrowheads on each of its four walls, pointing down. In every run of corridor across on
   * the lane's level: two on its floor and two on its ceiling, pointing south. (The lane's own
   * point east: place.ts `laneGlass`.) So at any crossing the arrows in sight point one way,
   * and whoever follows them comes down to the lane's level, south to the lane, and east to now.
   */
  arrows(): void {
    const tint = new THREE.Color(GOLD).multiplyScalar(ARROW.level);
    const colors = [tint, tint, tint, tint];
    const half = CROSSING / 2;
    for (let j = 0; j < ROWS; j++) {
      const u = rowU(j);
      for (const node of NODES) {
        for (let k = 0; k + 1 < LEVELS; k++) {
          const middle = (levelH(k) + HEIGHT + levelH(k + 1)) / 2;
          for (const n of [-1, 0, 1]) {
            const h = middle + n * ARROW.shaft;
            for (const side of [-1, 1]) {
              this.arrow(node + side * (half - ARROW.proud), u, h, 'h', -1, 's', colors);
              this.arrow(node, u + side * (LANE.half - ARROW.proud), h, 'h', -1, 'u', colors);
            }
          }
        }
      }
    }
    for (let j = 0; j + 1 < ROWS; j++) {
      const middle = (rowU(j + 1) + rowU(j)) / 2;
      for (const node of NODES) {
        for (const n of [-0.5, 0.5]) {
          for (const h of [ARROW.proud, HEIGHT - ARROW.proud]) this.arrow(node, middle + n * ARROW.floor, h, 'u', 1, 'h', colors);
        }
      }
    }
  }
}

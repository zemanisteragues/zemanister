/**
 * What hangs in the windows on a ship's trip: the world left, the world ahead, the worlds that
 * pass on the way, and above the home world the home world and the Earth. It gives each globe
 * a place and a size for every leg and hands them to world/space (`Space.hang`), which moves
 * them (never more than SPACE.swing a frame) and draws them.
 *
 * WHY. The sky draws at infinity, so glass shows it: stars and the sun cannot turn, so only
 * globes move, and a globe going past a window is what makes a ship in open space read as
 * under way. The Mars ship's glass faces south and up the nose and it flies nose first, so
 * ahead is high in the south and behind is low; the lander's glass is its two doors (north and
 * south) and four side windows.
 *
 * THE STAGING (bearing clockwise from north, elevation, angular radius; degrees):
 *  - The world left, from the Mars ship: from where the climb left it to (180, -24, 17) by
 *    cut-off, then shrinking to 6 at -55; it shrinks away where it hangs when the turn begins.
 *  - From the lander above the home world: the home world at (180, -36, 30), low in the pane
 *    behind; the Earth from where the home sky has it down to (0, +6, 14), in the forward pane.
 *    Once the rover is in the Mars ship and it burns, both swing over the nose into the south
 *    glass and set.
 *  - The world ahead: (180, +24), inside the bridge's resting view, as large as the sky left
 *    gave it or 2.5, whichever is more, growing to 9 with the share of it that is built and
 *    never shrinking; at the turn to (180, -60, 20); at the retro burn to straight below, as
 *    large as the hand-over will hang it (`handover`: `atan(radius / swap height)`, the sphere
 *    under its ground; for Saturn and the black hole the body in their middle as it is seen
 *    from that height, times the reach of its rings or its disc).
 *  - Coming to the home world in the Mars ship: after the trim burn the home world swings in
 *    to (180, -36, 30) and the Earth stands at (150, +24, 12), the size the home sky gives it.
 *    In the retro burn the Earth goes to where the home sky has it: the landing takes every
 *    globe over on its spot in that sky, and one that is not there when the looks begin to
 *    blend is taken out of the picture. The landing has the sky from the step that carries
 *    the ship over the pad (trip.ts calls `Space.sink` from there), so it is world/space that
 *    swings the Earth to that spot and rolls its face to the sky's as it goes; the goal the
 *    stage gives it for the first 0.8 of the burn is the same spot, and is what it follows
 *    until that step.
 *  - A world that passes: bearing 180 -/+ 28 by its side of the way, elevation +62 down to
 *    -45, radius `e^-((el - 8) / 26)^2` between 0.35 and 1 of its own; its own is
 *    `clamp(0.085 x FIELD.radius x (1 + 0.7 (1 - miss / 620)), 4, 34)`. It grows from nothing
 *    over the first 8% of its pass and shrinks to nothing between 84% and 92% of it, so that
 *    it is gone when it is taken out of the sky. Rings and a hole's disc open as the pass
 *    goes.
 *
 * WHICH WORLDS PASS: `passers` of contract/space.ts (those near the straight way on this
 * world's own lattice, at most `plan.passers`); every other world on the long way round. THEY
 * WAIT FOR AN AUDIENCE: the first sets out when the rover is on a deck with glass, or
 * WAITS.audience seconds into the cruise. IN A HOLD, after those of the way, every other world
 * passes in turn, round and round.
 *
 * RULES. At most three globes are staged at once (the star cover is two discs): the world
 * left, the world ahead and one more. No body shrinks while the ship nears it. With reduced
 * motion nothing sweeps: a goal is given whole and world/space fades the globe out where it is
 * and in where it goes; a passer stands in the south and swells and shrinks. Nothing is
 * allocated per frame (the lists are made once per trip, in `begin`). Reckoned, not driven.
 *
 * DEBUG: `route`, `passing`, `passed`, `count` show as `state.stage` of the flight's
 * (`window.__zemanister.systems.flight.debug`); where each globe hangs is world/space's
 * (`…flight.debug.space.globes`).
 */
import { CENTERS, HOME_WORLD, WORLDS } from '../../config';
import { FIELD, SPACE, passers as passersOf, swapHeight, type Passer, type Space } from '../../contract/space';
import type { GameContext, WorldId } from '../../types';
import { WAITS, clamp01, lerp, smooth, type Leg, type Plan, type Route } from './plan';

/** The world that hangs in the home world's sky and beside it from space. */
const EARTH: WorldId = 'earth';

type Place = readonly [bearing: number, elevation: number, radius: number];

const STAGING = {
  /** The world left, from the Mars ship: at cut-off, and in the cruise. */
  left: { near: [180, -24, 17] as Place, far: [180, -55, 6] as Place },
  /** From the lander above the home world. */
  lander: { home: [180, -36, 30] as Place, earth: [0, 6, 14] as Place },
  /** The Earth as it sets over the nose while the Mars ship burns away from the home world. */
  set: [180, -40, 5] as Place,
  /** Coming to the home world in the Mars ship. */
  homing: { home: [180, -36, 30] as Place, earth: [150, 24, 12] as Place },
  /** The world ahead: where, its least radius, and its radius once it is built. */
  ahead: { bearing: 180, elevation: 24, least: 2.5, built: 9 },
  turned: [180, -60, 20] as Place,
  /** The share of the retro burn over which a globe that stands beside the world ahead goes to its place in that world's own sky. */
  settle: 0.8,
  /**
   * A world that passes. `swell`: the share of its pass over which it grows from nothing, and
   * over which it shrinks to nothing again, one such share before the pass ends: world/space
   * eases a staged size (at 3 to 4 a second), and the globe has that last share to follow its
   * goal down before it is taken away. Reckoned, not driven.
   */
  pass: { aside: 28, from: 62, to: -45, peak: 8, width: 26, least: 0.35, swell: 0.08 },
  size: { perMetre: 0.085, near: 0.7, min: 4, max: 34 },
  /** How far rings and a hole's disc are opened: a world left behind, a world come down on. */
  open: { ringsLeft: 62, holeLeft: 70, ringsBelow: 86, holeBelow: 84, holeNear: 72 },
} as const;

/** The worlds a ship passes close enough for their string of satellites to be seen. */
const CONVOY: ReadonlySet<WorldId> = new Set<WorldId>(['earth', 'mars']);

/** One staged globe: where it was when it was last given a goal, the goal, and how far it has got. */
interface Slot {
  id: WorldId | null;
  b0: number;
  e0: number;
  r0: number;
  b1: number;
  e1: number;
  r1: number;
  /** It goes over the top of the sky (through the zenith), not round the horizon. */
  over: boolean;
  t: number;
  span: number;
}

const slot = (): Slot => ({ id: null, b0: 0, e0: 0, r0: 0, b1: 0, e1: 0, r1: 0, over: false, t: 0, span: 1 });

/** How a world's rings or disc open: as it is neared or passed (from, to), left behind, and come down on. Null: it has nothing to open. */
function openingOf(world: WorldId): { from: number; to: number; left: number; below: number } | null {
  const body = WORLDS[world].sky.space;
  if (body.family === 'hole') return { from: body.open, to: STAGING.open.holeNear, left: STAGING.open.holeLeft, below: STAGING.open.holeBelow };
  if (body.family === 'gas' && body.rings && body.rings.drawn !== false) {
    const own = body.rings.open;
    // From a little flatter than they are drawn far off to a little more open.
    return { from: Math.max(3, 0.4 * own), to: Math.min(86, own + 16), left: STAGING.open.ringsLeft, below: STAGING.open.ringsBelow };
  }
  return null;
}

/** A passing world's own angular radius, degrees. */
function sizeOf(passer: Passer): number {
  const size = STAGING.size;
  return Math.min(size.max, Math.max(size.min, size.perMetre * FIELD[passer.id].radius * (1 + size.near * (1 - passer.miss / SPACE.pass.miss))));
}

/**
 * The size a world's globe has straight below at its swap height, degrees: what the hand-over
 * hangs, so that the globe the retro burn brings under the ship is the one the landing takes
 * over. For ten worlds that is the sphere under their ground, whose limb is the ground's rim
 * seen from there. Saturn's ground and the black hole's lie ROUND a body (`WorldDef.map.body`),
 * and there the hand-over hangs that body, where it stands and as large as it is; a size of
 * theirs is the size of the whole picture, rings or disc included: the body's angular radius
 * times how far its picture reaches in radii of it (Saturn 21.9 x 2.05 = 45, the hole 5.3 x 6.3
 * = 33; the ground's rim would have made them 38 both, the one a seventh too small and the
 * other a seventh too large). World/space's rule (globes.ts, `shapeOf` and `sphere`), kept the
 * same by hand.
 */
function handover(world: WorldId): number {
  const def = WORLDS[world];
  const height = swapHeight(def.radius);
  const body = def.sky.space;
  const middle = def.map?.body;
  const reach = body.family === 'hole' ? body.outer : body.family === 'gas' && body.rings && body.rings.drawn !== false ? body.rings.outer : 1;
  if (middle && reach > 1) return ((Math.asin(Math.min(1, middle.radius / height)) * 180) / Math.PI) * reach;
  return (Math.atan(def.radius / height) * 180) / Math.PI;
}

export interface Stage {
  /** A trip begins: its passers are listed and every sky it will hang is prepared. */
  begin(route: Route, from: WorldId, to: WorldId, plan: Plan, tour: boolean): void;
  /** A leg of open space begins: the globes are given their goals for it. */
  enter(leg: Leg): void;
  /** Every frame of open space. `u`: 0 … 1 of the leg. `dt`: the trip's own seconds. `share`: how far the destination is built. */
  frame(leg: Leg, u: number, dt: number, share: number): void;
  /** The cruise's fly-pasts, every frame of it. True once every world due has passed and none is passing. */
  pass(dt: number, audience: boolean, holding: boolean): boolean;
  /** Nothing is staged any more (world/space takes its globes back by itself when it closes). */
  end(): void;
  /** From, the worlds of the way in order, to: for the boards aboard. */
  readonly route: readonly WorldId[];
  /** The index in `route` of the world next ahead. */
  readonly ahead: number;
  /** The world going past the glass now. */
  readonly passing: WorldId | null;
  /** Worlds that have passed, and how many the way has. */
  readonly passed: number;
  readonly count: number;
}

export function makeStage(ctx: GameContext, space: Space): Stage {
  let route: Route = 'across';
  let from: WorldId = HOME_WORLD;
  let to: WorldId = HOME_WORLD;
  let plan: Plan | null = null;
  /** The worlds of the way, and every other world in the order of its place along it. */
  let way: Passer[] = [];
  let all: Passer[] = [];
  let worlds: WorldId[] = [];

  const left = slot();
  const ahead = slot();
  const third = slot();
  /** The world ahead hangs where it waits to be reached and grows with its load; from the turn on it is a slot like the others. */
  let waiting = false;
  let aheadRadius = 0;
  let aheadFrom = 0;
  const where = { bearing: 0, elevation: 0, radius: 0 };

  /** The fly-pasts. */
  let next = 0;
  let passing: Passer | null = null;
  let passFor = 0;
  let passSize = 0;
  let waited = 0;
  let passed = 0;
  /** In a hold: where the round has got to, and the worlds that have been seen. */
  let round = 0;
  const seen = new Set<WorldId>();

  /** Give a globe a goal: it starts from where it hangs now (or at the goal, if it does not hang yet). */
  const aim = (s: Slot, id: WorldId, place: Place, span: number, over = false): void => {
    s.id = id;
    s.b1 = place[0];
    s.e1 = place[1];
    s.r1 = place[2];
    s.over = over;
    s.span = Math.max(0.01, span);
    // With reduced motion the goal is given whole: world/space fades the globe out and in.
    s.t = plan?.calm ? s.span : 0;
    if (space.where(id, where)) {
      s.b0 = where.bearing;
      s.e0 = where.elevation;
      s.r0 = where.radius;
    } else {
      // Not hung yet: it swells out of nothing where it is to stand.
      s.b0 = s.b1;
      s.e0 = s.e1;
      s.r0 = 0.01;
    }
    // Straight overhead or underfoot a bearing says nothing.
    if (Math.abs(s.e0) > 85) s.b0 = s.b1;
  };

  /** Let a globe shrink away where it hangs. */
  const fade = (s: Slot, span: number): void => {
    if (!s.id) return;
    if (space.where(s.id, where)) {
      s.b0 = where.bearing;
      s.e0 = where.elevation;
      s.r0 = where.radius;
    }
    s.b1 = s.b0;
    s.e1 = s.e0;
    s.r1 = 0;
    s.over = false;
    s.span = Math.max(0.01, span);
    s.t = 0;
  };

  const show = (s: Slot, dt: number, open?: number): void => {
    if (!s.id) return;
    s.t = Math.min(s.span, s.t + dt);
    const k = smooth(s.t / s.span);
    let bearing: number;
    let elevation: number;
    if (s.over) {
      // Along the meridian: the angle from the northern horizon over the zenith to the southern one.
      const at = lerp(s.b0 > 90 && s.b0 < 270 ? 180 - s.e0 : s.e0, 180 - s.e1, k);
      bearing = at <= 90 ? 0 : 180;
      elevation = at <= 90 ? at : 180 - at;
    } else {
      const turn = ((s.b1 - s.b0 + 540) % 360) - 180;
      bearing = s.b0 + turn * k;
      elevation = lerp(s.e0, s.e1, k);
    }
    const radius = lerp(s.r0, s.r1, k);
    space.hang(s.id, bearing, elevation, radius, open);
    // Shrunk away: world/space has let it go, and so does the stage.
    if (s.r1 <= 0 && s.t >= s.span) s.id = null;
  };

  const start = (passer: Passer): void => {
    passing = passer;
    passFor = 0;
    passSize = sizeOf(passer);
    seen.add(passer.id);
  };

  const drawPass = (): void => {
    if (!passing || !plan) return;
    const P = STAGING.pass;
    const u = clamp01(passFor / plan.passer);
    const bearing = 180 - P.aside * passing.side;
    const opening = openingOf(passing.id);
    const open = opening ? lerp(opening.from, opening.to, smooth(u)) : undefined;
    if (plan.calm) {
      // It stands in the south and swells and shrinks: nothing sweeps.
      space.hang(passing.id, bearing, P.peak, Math.max(0.01, passSize * Math.sin(Math.PI * u)), open);
      return;
    }
    const elevation = lerp(P.from, P.to, u);
    const off = (elevation - P.peak) / P.width;
    const size = passSize * Math.max(P.least, Math.exp(-off * off)) * Math.max(0, Math.min(1, u / P.swell, (1 - u) / P.swell - 1));
    space.hang(passing.id, bearing, elevation, Math.max(0.01, size), open);
  };

  return {
    begin(way0, origin, destination, table, tour) {
      route = way0;
      from = origin;
      to = destination;
      plan = table;
      all = passersOf(from, to, CENTERS, true);
      way = tour ? all.slice() : passersOf(from, to, CENTERS).slice(0, table.passers);
      worlds = [from, ...way.map((passer) => passer.id), to];
      left.id = ahead.id = third.id = null;
      waiting = false;
      aheadRadius = 0;
      aheadFrom = 0;
      next = 0;
      passing = null;
      passFor = 0;
      waited = 0;
      passed = 0;
      round = 0;
      seen.clear();
      // A gas or a hole globe shows only once its sky is prepared (rock compiles at boot): asked for now, so that it is by the time it hangs.
      const sky = ctx.sky;
      if (sky) {
        void sky.prepare(from);
        void sky.prepare(to);
        if (route !== 'across') void sky.prepare(EARTH);
        for (const passer of way) void sky.prepare(passer.id);
      }
    },

    enter(leg) {
      if (!plan) return;
      const S = STAGING;
      switch (leg) {
        case 'away': {
          if (route === 'out') {
            aim(left, from, S.lander.home, plan.away);
            aim(third, EARTH, S.lander.earth, plan.away);
          } else {
            aim(left, from, S.left.near, plan.away);
          }
          // The world ahead: taken over where the sky left had it, if it had it; else it comes up where it waits.
          const had = space.where(to, where);
          aheadFrom = Math.max(S.ahead.least, had ? where.radius : 0);
          aheadRadius = aheadFrom;
          aim(ahead, to, [S.ahead.bearing, S.ahead.elevation, aheadFrom], plan.away);
          // (Bound for the Earth from the lander: the Earth stands in the forward pane until the Mars ship burns.)
          waiting = !(route === 'out' && to === EARTH);
          if (!waiting) ahead.id = null;
          break;
        }
        case 'burn': {
          // The Mars ship turns its nose to the way: what stood over the home world swings over the nose into the south glass.
          aim(left, from, S.left.far, plan.burn);
          if (to === EARTH) {
            third.id = null;
            aheadFrom = Math.max(aheadFrom, S.lander.earth[2]);
            aheadRadius = aheadFrom;
            aim(ahead, to, [S.ahead.bearing, S.ahead.elevation, aheadFrom], plan.burn, true);
            waiting = true;
          } else {
            aim(third, EARTH, S.set, plan.burn, true);
          }
          break;
        }
        case 'cruise': {
          if (route === 'out') fade(third, 1);
          else aim(left, from, S.left.far, plan.cruise);
          break;
        }
        case 'swing': {
          // The home world swings in low to the south, the Earth beside it; the world left has no place any more (unless it is the Earth).
          if (from === EARTH) {
            left.id = null;
          } else {
            fade(left, plan.turn);
          }
          aim(third, EARTH, S.homing.earth, plan.turn);
          aim(ahead, to, S.homing.home, plan.turn);
          waiting = false;
          break;
        }
        case 'turn': {
          fade(left, plan.turn);
          aim(ahead, to, S.turned, plan.turn);
          waiting = false;
          break;
        }
        case 'arrive': {
          aim(ahead, to, [180, -90, handover(to)], plan.arrive);
          waiting = false;
          // What stands beside it (the Earth, coming home) goes to where the destination's own sky has it while the
          // burn lasts: the landing takes it over on that spot. (From the step that carries the ship over the pad
          // the landing has every globe that sky lists, and swings this one there itself: this goal is the same
          // spot, for the frames before that step. A plain globe: the radius that sky gives it is the size it is
          // staged at.)
          if (third.id) {
            const body = third.id;
            const entry = WORLDS[to].sky.bodies?.find((fixture) => fixture.body === body);
            if (entry) aim(third, body, [entry.bearing, entry.elevation, entry.radius], S.settle * plan.arrive);
          }
          break;
        }
        default:
          break;
      }
    },

    frame(leg, u, dt, share) {
      if (!plan) return;
      const leftOpen = left.id ? openingOf(left.id) : null;
      show(left, dt, leftOpen ? leftOpen.left : undefined);
      show(third, dt);
      if (ahead.id) {
        const opening = openingOf(ahead.id);
        if (waiting) {
          // It grows with what is built of it, and never shrinks.
          aheadRadius = Math.max(aheadRadius, lerp(aheadFrom, Math.max(aheadFrom, STAGING.ahead.built), clamp01(share)));
          ahead.r0 = ahead.r1 = aheadRadius;
          show(ahead, dt, opening ? lerp(opening.from, opening.to, smooth(share)) : undefined);
        } else {
          show(ahead, dt, opening ? (leg === 'arrive' ? lerp(opening.to, opening.below, smooth(u)) : opening.to) : undefined);
        }
      }
      // The string of satellites past the south glass: leaving the Earth or Mars, and arriving there.
      if (leg === 'away' && CONVOY.has(from)) space.convoy(clamp01(u));
      else if (leg === 'arrive' && CONVOY.has(to)) space.convoy(clamp01(u));
      else space.convoy(null);
    },

    pass(dt, audience, holding) {
      if (!plan) return true;
      if (!passing) {
        if (next < way.length) {
          // The first waits for somebody at a window; the others follow.
          if (passed > 0 || audience || waited >= WAITS.audience) start(way[next++]);
          else waited += dt;
        } else if (holding && all.length > 0) {
          // After those of the way, every other world in turn, round and round.
          for (let tries = all.length; tries > 0; tries--) {
            const passer = all[round % all.length];
            round++;
            if (round <= all.length && seen.has(passer.id)) continue;
            void ctx.sky?.prepare(passer.id);
            start(passer);
            break;
          }
        }
      }
      if (passing) {
        passFor += dt;
        drawPass();
        if (passFor >= plan.passer) {
          space.drop(passing.id);
          passing = null;
          passed++;
        }
      }
      return next >= way.length && passing === null;
    },

    end() {
      plan = null;
      passing = null;
      left.id = ahead.id = third.id = null;
    },

    get route() {
      return worlds;
    },
    get ahead() {
      return Math.min(worlds.length - 1, 1 + Math.min(passed, way.length));
    },
    get passing() {
      return passing ? passing.id : null;
    },
    get passed() {
      return passed;
    },
    get count() {
      return way.length;
    },
  };
}

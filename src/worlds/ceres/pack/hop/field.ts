/**
 * THE STAIR OF ROCKS, as it acts: the colliders the rover stands on, the two pushes that are
 * the whole of its "gravity", and the state those pushes read. Built with the place
 * ('ceres:hop', hop.ts), from what rocks.ts drew and by the law of plan.ts.
 *
 *   colliders   one fixed convex hull per rock from the SAME points as the drawn rock (rock 0
 *               has two: its body and its ramp) and one for the cairn: 14. The strays have a
 *               ball each, all on ONE kinematic body that never moves: solid to a rover that
 *               flies itself, and left out of the lens's probe, which counts fixed bodies only.
 *   push A      the weight: Ceres's gravity taken off as Ceres lets go, a crown's own put on
 *               over a crown; in the drop, the brake. Vertical, felt whole on wheels.
 *   push B      the pull: towards the holder's seat (round its lip from beside and below),
 *               the drag, the thrust, the tube and the rim, the rescue; in the drop, the draw
 *               to its axis. Felt at a quarter on wheels.
 *   the state   stepped once a fixed step, just before the rover's, from the body itself:
 *               which crown the wheels stand on, the hop that lives, the tether, the drop, the
 *               ONE rock that pulls. ONLY A HOP LETS GO: wheels that leave a crown without one
 *               are that crown's still; a hop is held by the rock it is going to.
 *
 * RULE FREE. `free()`: on Ceres, not stowed, not held by another, not weightless, and the
 * flight has not got the rover (`!ctx.flight?.busy`). While it is false the whole walk stands
 * still: nothing is held, rescued or put back, both pushes return nothing, and whoever asks
 * (`inAir`, `state.holder`) is told nothing is going on. Without it a rover that flew itself
 * and hovered by the stair was "rescued" three times and stood on a crown: a cut that ended
 * its flight.
 *
 * RULES KEPT. Both pushes carry `world: 'ceres'` and depend on nothing but their arguments
 * and this state. Nothing is allocated in a step or a sample (the body is read into objects
 * kept here; the contact question takes a function made once). The pushes only push: the rover
 * is never moved but by the three nets (the rescue's put-back, the net below rock 3, and
 * `put` for whoever stands it on a rock), each a placement that the rig cuts on. `dispose`
 * removes the pushes, the hulls, the strays' body and the listeners, and releases a hold.
 *
 * DEBUG: shown through hop.ts (`window.__zemanister.systems['ceres:hop'].debug`): `on`,
 * `lastOn`, `holder`, `hop`, `tether`, `leaving`, `inAir`, `letGo`, `reach`, `weight`, `pull`,
 * `thrust`, `field()`, `put()`, `launch()`, `strand()`, the counts, `bumps`, `farthest`,
 * `quiet`, `solids`.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameContext, RoverPush } from '../../../../types';
import { CENTERS } from '../../../layout';
import { HOP, LANE, LOOKOUT, ROCKS, axisGap, freshState, hopTo, letGo, nearestSeat, pullAt, reach, seatGap, weightAt, type AxisGap, type HopState, type Vec } from './plan';
import type { HopRocks } from './rocks';

const WORLD = 'ceres';
const [CX, CZ] = CENTERS.ceres;
const DEG = Math.PI / 180;
/** A stray's ball against its drawn lump, whose corners stand 0.78 to 1 of its size from its middle. */
const BALL = 0.9;
/** How a rover is laid across a lip for the test of the nets: its middle this far outside the crown's circle, its belly this far over the plane, held there this long. Metres and seconds. */
const STRAND = { outside: 1.15, over: 0.39, lasts: 4 } as const;
/** How far inside a crown's edge the body stands for a launch with its nose at the lip. */
const NOSE = 1.3;

export interface HopField {
  /** What the pushes read. Read it; only `step` writes it. */
  readonly state: Readonly<HopState>;
  /** RULE FREE, asked now. */
  free(): boolean;
  /** Hold the rover for a countdown, and let it go: a hold of the stair's own does not make the rover unfree. */
  hold(on: boolean): void;
  /** One fixed step of the state: call it from a `fixedUpdate` that runs before the rover's. */
  step(dt: number): void;
  /** The wheels have come to stand on rock `rock`: from the air (`flew`, with the speed it came down at) or by driving onto it. */
  onLand(listener: (rock: number, flew: boolean, fall: number) => void): () => void;
  /** A hop was made off rock `rock`. */
  onHop(listener: (rock: number) => void): () => void;
  /** A hop ran out with the rover in the air and rock `rock` has it now: it is drifting back. */
  onMiss(listener: (rock: number) => void): () => void;
  /** The rover has left the Lookout by its lane ('leave'), or that fall has ended on Ceres's ground ('down'). */
  onDrop(listener: (phase: 'leave' | 'down') => void): () => void;
  /** Stand the rover on rock `i`, facing the next one. */
  put(i: number): boolean;
  /** Tests: see hop.ts's debug. */
  launch(i: number, speed: number, offDegrees: number, hop: boolean, late?: boolean): boolean;
  strand(i: number, forget?: boolean): boolean;
  /** The law at a point, for a rover held by `holder` (default: the nearest seat's rock). */
  field(x: number, y: number, z: number, vx?: number, vy?: number, vz?: number, holder?: number): { x: number; y: number; z: number; weight: number; pull: Vec; letGo: number; reach: number; holder: number };
  /** Off its wheels in the stream. */
  readonly inAir: boolean;
  /** H and W where the rover is; the net downward m/s² of Ceres and push A there; the pull towards the aim there (with the thrust). */
  readonly letGo: number;
  readonly reach: number;
  readonly weight: number;
  readonly pull: Readonly<Vec>;
  readonly counts: Readonly<{ landings: number; misses: number; rescues: number; putBacks: number; drops: number; bumps: number }>;
  readonly farthest: Readonly<{ rock: number; axis: number; centre: number }>;
  /** True switches both pushes off (to test the ground alone). */
  quiet: boolean;
  /** How many hulls and balls stand. */
  readonly solids: { readonly hulls: number; readonly balls: number };
  dispose(): void;
}

export function createHopField(ctx: GameContext, rocks: HopRocks): HopField {
  const R = ctx.rapier;
  const world = ctx.physics.world;
  const count = ROCKS.length;
  const { x: X, y: Y, z: Z, radius: RADIUS } = rocks.crowns;
  const base = rocks.base;

  /* -------------------------------------------------------------- colliders */
  const hulls: RAPIER.Collider[] = [];
  /** Each rock's own hull (rock 0: its body), for the question "has the rover's hull or deck box touched it". */
  const hullOf: (RAPIER.Collider | null)[] = new Array<RAPIER.Collider | null>(count).fill(null);
  for (const hull of rocks.hulls) {
    const desc = R.ColliderDesc.convexHull(hull.points);
    if (!desc) {
      // Never seen: forty points that span a volume always have a hull. Said, not hidden: nothing stands there.
      console.error(`[zemanister] ceres:hop: no collider could be made for ${hull.name}`);
      continue;
    }
    const collider = ctx.physics.addStatic(desc, { position: hull.at });
    hulls.push(collider);
    if (hull.name.startsWith('rock-')) hullOf[hull.rock] = collider;
  }
  // The strays: on one kinematic body that is never moved (see the header).
  const drift = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
  for (let n = 0; n < rocks.strays.count; n++) {
    world.createCollider(R.ColliderDesc.ball(rocks.strays.radius[n] * BALL).setTranslation(rocks.strays.x[n], rocks.strays.y[n], rocks.strays.z[n]), drift);
  }

  /* ------------------------------------------------------------------ state */
  const state = freshState();
  state.base = base;
  state.calm = ctx.reducedMotion;
  /** RULE FREE held on the last step: the pushes act. */
  let live = false;
  let quiet = false;
  let holding = false;
  /** Seconds this field has been stepped for. */
  let clock = 0;
  /** No wheel pair was on anything on the last step; when the wheels last left a crown and which; when the rover last stood on `lastOn`. */
  let aloft = false;
  let leftAt = -Infinity;
  let leftFrom = -1;
  let stoodAt = -Infinity;
  /** The hop that lives: its age; the rock it left (not the holder while the rover still rises from it), and whether it has stopped rising. */
  let hopAge = 0;
  let left = -1;
  let risen = true;
  /** How fast the rover was coming down on its last step in the air. */
  let fall = 0;
  let inAir = false;
  /** The rescue: seconds lying still in the stream; when the last three rescues began; how many since the last landing. */
  let stillFor = 0;
  const rescuedAt = [0, 0, 0];
  let rescued = 0;
  /** The net below rock 3: seconds off its wheels and still there. */
  let netFor = 0;
  /** The test's pin (`strand`): until when, and where. */
  let pinnedUntil = -Infinity;
  const pin = { x: 0, y: 0, z: 0 };
  const pinTurn = { x: 0, y: 0, z: 0, w: 1 };
  const counts = { landings: 0, misses: 0, rescues: 0, putBacks: 0, drops: 0, bumps: 0 };
  const farthest = { rock: 0, axis: 0, centre: 0 };
  /** The rover's hull or deck box is in touch with the holder's hull, and with that of the rock it left, under their planes: one bump a touch. */
  const touching = [false, false];
  let touched = false;
  const onManifold = (manifold: RAPIER.TempContactManifold): void => {
    if (manifold.numContacts() > 0) touched = true;
  };

  const P: Vec = { x: 0, y: 0, z: 0 };
  const V: Vec = { x: 0, y: 0, z: 0 };
  const SPIN: Vec = { x: 0, y: 0, z: 0 };
  const A: Vec = { x: 0, y: 0, z: 0 };
  const B: Vec = { x: 0, y: 0, z: 0 };
  const LINE: Vec = { x: 0, y: 0, z: 0 };
  const ZERO: Readonly<Vec> = { x: 0, y: 0, z: 0 };
  const GAP: AxisGap = { rho: 0, x: 0, z: 0 };
  const LOW: AxisGap = { rho: 0, x: 0, z: 0 };

  const landed: ((rock: number, flew: boolean, fall: number) => void)[] = [];
  const hopped: ((rock: number) => void)[] = [];
  const missed: ((rock: number) => void)[] = [];
  const dropped: ((phase: 'leave' | 'down') => void)[] = [];
  const listen = <T>(list: T[], listener: T): (() => void) => {
    list.push(listener);
    return () => {
      const at = list.indexOf(listener);
      if (at >= 0) list.splice(at, 1);
    };
  };

  const free = (): boolean => {
    const rover = ctx.rover;
    return ctx.worlds.current.id === WORLD && !rover.stowed && !rover.weightless && !(rover.held && !holding) && !ctx.flight?.busy;
  };

  /** A flight between two landings is over, or never was: nothing lives, nothing is counted towards a net. */
  const settle = (): void => {
    state.hopFrom = state.hopTo = -1;
    state.tether = -1;
    state.own = false;
    state.leaving = false;
    state.thrust = false;
    state.rescue = 0;
    left = -1;
    risen = true;
    hopAge = 0;
    stillFor = 0;
    rescued = 0;
    netFor = 0;
    touching[0] = touching[1] = false;
  };

  /** The rover was placed, or is not ours: the walk begins again from nothing. */
  const reset = (): void => {
    settle();
    state.on = state.lastOn = -1;
    state.holder = -1;
    aloft = false;
    inAir = false;
    leftFrom = -1;
    pinnedUntil = -Infinity;
  };

  const headingTo = (x: number, z: number, tx: number, tz: number): number => Math.atan2(-(tx - x), -(tz - z));

  const put = (i: number): boolean => {
    if (i < 0 || i >= count || ctx.worlds.current.id !== WORLD) return false;
    // Facing the next rock; on the Lookout, the cairn (and the disc beyond it).
    const tx = i < LOOKOUT ? X[i + 1] : rocks.spots.cairn.x;
    const tz = i < LOOKOUT ? Z[i + 1] : rocks.spots.cairn.z;
    ctx.rover.teleport(X[i], Z[i], headingTo(X[i], Z[i], tx, tz), Y[i]);
    return true;
  };

  /** One of the nets has the rover: back on the crown it last stood on, or (the low net, with no such crown) at the ramp's foot. */
  const putBack = (low: boolean): void => {
    counts.putBacks++;
    const i = state.lastOn;
    const fresh = low ? i >= 0 && i <= HOP.net.last && clock - stoodAt <= HOP.net.fresh : i >= 0;
    if (fresh) put(i);
    else ctx.rover.teleport(rocks.spots.foot.x, rocks.spots.foot.z, rocks.spots.foot.heading);
  };

  /** A hop off rock `from`, for a rover moving at (vx, vz) on the level. */
  const hopFrom = (from: number, vx: number, vz: number): void => {
    const to = hopTo(from, vx, vz);
    hopAge = 0;
    left = from;
    risen = false;
    if (to >= 0) {
      state.hopFrom = from;
      state.hopTo = to;
      state.tether = -1;
      state.own = false;
    } else {
      // Nowhere to go (the Lookout has no rock above it): nothing is let go.
      state.hopFrom = state.hopTo = -1;
      state.tether = from;
      state.own = true;
    }
    for (let i = 0; i < hopped.length; i++) hopped[i](from);
  };

  /**
   * Has the rover's hull or deck box touched rock `i`'s hull while its wheels are under that rock's plane? One bump a
   * touch. Every collider the rover's body carries is asked (its hull, and the deck box, which stands 0.42 m over the
   * hull's highest points: a nose that passes under a lip meets it with that).
   */
  const judge = (i: number, slot: number): void => {
    const other = i >= 0 ? hullOf[i] : null;
    const body = ctx.rover.body;
    const parts = body.numColliders();
    if (!other || P.y - HOP.ride >= Y[i] || parts === 0) {
      touching[slot] = false;
      return;
    }
    touched = false;
    for (let c = 0; c < parts; c++) world.contactPair(body.collider(c), other, onManifold);
    if (touched && !touching[slot]) counts.bumps++;
    touching[slot] = touched;
  };

  /* ----------------------------------------------------------------- pushes */
  const heightOver = (p: Readonly<Vec>): number => p.y - HOP.ride - ctx.terrain.heightAt(p.x, p.z);
  const weight: RoverPush = {
    world: WORLD,
    grounded: 1,
    sample(p, v, out) {
      if (!live || quiet) return;
      weightAt(state, p, v, heightOver(p), A);
      out.y += A.y;
    },
  };
  const pull: RoverPush = {
    world: WORLD,
    grounded: HOP.pull.wheels,
    sample(p, v, out) {
      if (!live || quiet) return;
      pullAt(state, p, v, heightOver(p), B);
      out.x += B.x;
      out.y += B.y;
      out.z += B.z;
    },
  };
  const handles = [ctx.rover.addPush(weight), ctx.rover.addPush(pull)];

  /* ----------------------------------------------------------------- events */
  const offs = [
    ctx.events.on('rover:hop', () => {
      if (!live || state.leaving || ctx.worlds.current.id !== WORLD) return;
      // On a crown, or within the rover's own coyote time of leaving one.
      const from = state.on >= 0 ? state.on : aloft && leftFrom >= 0 && clock - leftAt <= HOP.hop.coyote ? leftFrom : -1;
      if (from < 0) return;
      ctx.rover.body.linvel(V);
      hopFrom(from, V.x, V.z);
    }),
    ctx.events.on('rover:teleport', reset),
    ctx.events.on('rover:respawn', reset),
    ctx.events.on('world:change', reset),
  ];

  const field: HopField = {
    state,
    free,
    hold(on) {
      if (on) {
        ctx.rover.setHeld(true);
        holding = true;
      } else if (holding) {
        ctx.rover.setHeld(false);
        holding = false;
      }
    },

    step(dt) {
      clock += dt;
      const rover = ctx.rover;
      const body = rover.body;
      if (!free()) {
        // Somebody else has the rover: the walk stands still, and says so to whoever asks.
        live = false;
        settle();
        state.holder = -1;
        state.on = -1;
        aloft = false;
        inAir = false;
        return;
      }
      live = true;
      if (clock < pinnedUntil) {
        body.setTranslation(pin, true);
        body.setRotation(pinTurn, true);
        body.setLinvel(ZERO, true);
        body.setAngvel(ZERO, true);
      }
      body.translation(P);
      body.linvel(V);
      const wheels = P.y - HOP.ride;

      if (rover.grounded) {
        // The crown the wheels stand on. The one already under them keeps them further down than a
        // landing is taken at: a nose dipping over a lip sinks the body with two wheels still on (HOP.on).
        let now = -1;
        for (let i = 0; i < count; i++) {
          const dx = P.x - X[i];
          const dz = P.z - Z[i];
          const reachOut = RADIUS[i] + HOP.on.slack;
          const sunk = Y[i] - wheels;
          if (dx * dx + dz * dz <= reachOut * reachOut && sunk > -HOP.on.plane && sunk < (i === state.on ? HOP.on.dip : HOP.on.plane)) {
            now = i;
            break;
          }
        }
        // Off a crown for a blink and back on it: a bounce, not a flight.
        const blink = aloft && now >= 0 && now === leftFrom && clock - leftAt < HOP.on.blink;
        const flew = aloft && !blink;
        const fell = state.leaving;
        if (flew || (blink && state.hopFrom < 0 && !state.own)) {
          // A landing: the flight is over. (And a bounce with no hop in it: the rock never let go.)
          settle();
          aloft = false;
        } else if (blink) {
          // The wheels have brushed the crown again on their way off it: the hop stands.
          aloft = false;
        } else if (state.hopFrom >= 0 || state.own) {
          // A hop has been heard and the wheels have not left yet (the rover's own step gives the
          // impulse; its wheels are off a step or two later): the hop stands. One whose wheels
          // never leave is forgotten.
          hopAge += dt;
          if (hopAge >= HOP.hop.life) settle();
        }
        inAir = false;
        if (now >= 0) {
          stoodAt = clock;
          if (now !== state.on) {
            state.on = state.lastOn = now;
            if (flew) counts.landings++;
            if (!blink) for (let i = 0; i < landed.length; i++) landed[i](now, flew, fall);
          }
          state.holder = now;
        } else {
          state.on = -1;
          state.holder = nearestSeat(P, base);
          if (fell) {
            counts.drops++;
            for (let i = 0; i < dropped.length; i++) dropped[i]('down');
          }
        }
        return;
      }

      // In the air. First, what the wheels have just left.
      if (!aloft) {
        aloft = true;
        leftAt = clock;
        leftFrom = state.on;
        if (leftFrom === LOOKOUT) {
          // Off the Lookout over its painted lane, moving outward: the way down.
          const dx = P.x - X[LOOKOUT];
          const dz = P.z - Z[LOOKOUT];
          if (Math.abs(dx * LANE.z - dz * LANE.x) <= LANE.half && dx * LANE.x + dz * LANE.z >= LANE.from && V.x * LANE.x + V.z * LANE.z > LANE.slow) {
            settle();
            state.leaving = true;
            for (let i = 0; i < dropped.length; i++) dropped[i]('leave');
          }
        }
        // Without a hop the rock keeps what rolls off it.
        if (leftFrom >= 0 && !state.leaving && state.hopFrom !== leftFrom) state.tether = leftFrom;
        state.on = -1;
      }
      fall = Math.max(0, -V.y);

      // A hop that has had its time: the nearest rock has the rover from here.
      let ran = -1;
      if (state.hopFrom >= 0) {
        hopAge += dt;
        if (hopAge >= HOP.hop.life) {
          ran = state.hopTo;
          state.hopFrom = state.hopTo = -1;
          state.holder = ran;
        }
      }
      if (V.y <= 0) risen = true;
      if (state.tether >= 0 && seatGap(state.tether, P, base) > HOP.tether) {
        // Something else threw it.
        state.tether = -1;
        state.own = false;
      }

      // The one rock that pulls.
      if (state.leaving) state.holder = -1;
      else if (state.hopTo >= 0) state.holder = state.hopTo;
      else if (state.tether >= 0) state.holder = state.tether;
      else {
        const skip = left >= 0 && !risen ? left : -1;
        const near = nearestSeat(P, base, skip);
        if (state.holder < 0 || state.holder === skip) state.holder = near;
        else if (near !== state.holder && seatGap(near, P, base) < seatGap(state.holder, P, base) - HOP.nearer) state.holder = near;
      }
      if (ran >= 0 && state.holder !== ran) {
        counts.misses++;
        for (let i = 0; i < missed.length; i++) missed[i](state.holder);
      }

      const h = heightOver(P);
      axisGap(P.x, P.z, GAP);
      const W = state.leaving ? 0 : reach(h, GAP.rho);
      inAir = W > 0 || state.leaving;
      state.thrust = W > 0 && state.holder >= 0 && ctx.input.state.throttle > HOP.thrust.from;

      // The most a rover that left a crown has been from everything (not in the drop, which is asked for).
      if (leftFrom >= 0 && !state.leaving) {
        farthest.rock = Math.max(farthest.rock, seatGap(nearestSeat(P, base), P, base));
        farthest.axis = Math.max(farthest.axis, GAP.rho);
        farthest.centre = Math.max(farthest.centre, Math.hypot(P.x - CX, P.z - CZ));
      }
      judge(state.holder, 0);
      judge(leftFrom === state.holder ? -1 : leftFrom, 1);

      // The rescue: lying still in the stream (on a lip).
      const speed = V.x * V.x + V.y * V.y + V.z * V.z;
      if (state.rescue > 0) state.rescue = Math.max(0, state.rescue - dt);
      if (W > 0 && speed < HOP.rescue.slow * HOP.rescue.slow) {
        stillFor += dt;
        if (stillFor >= HOP.rescue.after && state.rescue <= 0) {
          stillFor = 0;
          state.rescue = HOP.rescue.lasts;
          counts.rescues++;
          rescuedAt[rescued % HOP.rescue.most] = clock;
          rescued++;
          // So many inside so few seconds, with no landing between: it is not coming free.
          if (rescued >= HOP.rescue.most && clock - rescuedAt[rescued % HOP.rescue.most] <= HOP.rescue.within) {
            putBack(false);
            return;
          }
        }
      } else {
        stillFor = 0;
      }

      // The net below rock 3, where the rescue is too weak and the rover's own rule would send it to the Commons.
      body.angvel(SPIN);
      if (
        speed < HOP.net.slow * HOP.net.slow &&
        SPIN.x * SPIN.x + SPIN.y * SPIN.y + SPIN.z * SPIN.z < HOP.net.spin * HOP.net.spin &&
        h > HOP.net.over &&
        axisGap(P.x, P.z, LOW, 0, HOP.net.top).rho <= HOP.net.reach
      ) {
        netFor += dt;
        if (netFor >= HOP.net.after) putBack(true);
      } else {
        netFor = 0;
      }
    },

    onLand: (listener) => listen(landed, listener),
    onHop: (listener) => listen(hopped, listener),
    onMiss: (listener) => listen(missed, listener),
    onDrop: (listener) => listen(dropped, listener),
    put,

    launch(i, speed, offDegrees, hop, late = false) {
      if (i < 0 || i >= count || !free()) return false;
      // Towards the next rock (off the Lookout: on along the chain), turned clockwise as seen from above.
      const toward = i < LOOKOUT ? i + 1 : i - 1;
      const sign = i < LOOKOUT ? 1 : -1;
      const wx = (X[toward] - X[i]) * sign;
      const wz = (Z[toward] - Z[i]) * sign;
      const length = Math.hypot(wx, wz);
      const cos = Math.cos(offDegrees * DEG);
      const sin = Math.sin(offDegrees * DEG);
      const dx = (wx * cos - wz * sin) / length;
      const dz = (wx * sin + wz * cos) / length;
      const out = RADIUS[i] - (late ? 0 : NOSE);
      ctx.rover.teleport(X[i] + dx * out, Z[i] + dz * out, Math.atan2(-dx, -dz), Y[i]);
      // As the walk and the event would have left it: the wheels on rock i, and the hop heard.
      state.on = state.lastOn = i;
      state.holder = i;
      stoodAt = clock;
      V.x = dx * speed;
      V.y = hop ? HOP.launch : 0;
      V.z = dz * speed;
      ctx.rover.body.setLinvel(V, true);
      if (hop) hopFrom(i, V.x, V.z);
      return true;
    },

    strand(i, forget = false) {
      if (i < 0 || i >= count || !free()) return false;
      // On the side away from the next rock, nose in: the hull's front edge over the lip, every wheel outside it.
      const toward = i < LOOKOUT ? i + 1 : i - 1;
      const length = Math.hypot(X[toward] - X[i], Z[toward] - Z[i]);
      const ux = -(X[toward] - X[i]) / length;
      const uz = -(Z[toward] - Z[i]) / length;
      const heading = Math.atan2(ux, uz);
      const last = forget ? -1 : state.lastOn;
      const stood = stoodAt;
      ctx.rover.teleport(X[i] + ux * (RADIUS[i] + STRAND.outside), Z[i] + uz * (RADIUS[i] + STRAND.outside), heading, Y[i]);
      // The placement began the walk again: what the test asks about is a rover that had stood somewhere.
      state.lastOn = last;
      stoodAt = stood;
      pin.x = X[i] + ux * (RADIUS[i] + STRAND.outside);
      pin.y = Y[i] + STRAND.over;
      pin.z = Z[i] + uz * (RADIUS[i] + STRAND.outside);
      pinTurn.y = Math.sin(heading / 2);
      pinTurn.w = Math.cos(heading / 2);
      pinnedUntil = clock + STRAND.lasts;
      return true;
    },

    field(x, y, z, vx = 0, vy = 0, vz = 0, holder) {
      const probe = freshState();
      probe.base = base;
      probe.calm = state.calm;
      const p = { x, y, z };
      const v = { x: vx, y: vy, z: vz };
      probe.holder = holder ?? nearestSeat(p, base);
      const h = heightOver(p);
      const a = { x: 0, y: 0, z: 0 };
      const b = { x: 0, y: 0, z: 0 };
      const line = { x: 0, y: 0, z: 0 };
      weightAt(probe, p, v, h, a);
      pullAt(probe, p, v, h, b, line);
      const rho = axisGap(x, z, { rho: 0, x: 0, z: 0 }).rho;
      return { x: b.x, y: a.y + b.y, z: b.z, weight: HOP.gravity - a.y, pull: line, letGo: letGo(h, rho), reach: reach(h, rho), holder: probe.holder };
    },

    get inAir() {
      return inAir;
    },
    get letGo() {
      if (!live || state.leaving) return 0;
      ctx.rover.body.translation(P);
      return letGo(heightOver(P), axisGap(P.x, P.z, GAP).rho);
    },
    get reach() {
      if (!live || state.leaving) return 0;
      ctx.rover.body.translation(P);
      return reach(heightOver(P), axisGap(P.x, P.z, GAP).rho);
    },
    get weight() {
      if (!live || quiet) return HOP.gravity;
      ctx.rover.body.translation(P);
      ctx.rover.body.linvel(V);
      weightAt(state, P, V, heightOver(P), A);
      return HOP.gravity - A.y;
    },
    get pull() {
      LINE.x = LINE.y = LINE.z = 0;
      if (!live || quiet) return LINE;
      ctx.rover.body.translation(P);
      ctx.rover.body.linvel(V);
      pullAt(state, P, V, heightOver(P), B, LINE);
      return LINE;
    },
    counts,
    farthest,
    get quiet() {
      return quiet;
    },
    set quiet(on: boolean) {
      quiet = on === true;
    },
    get solids() {
      return { hulls: hulls.length, balls: drift.numColliders() };
    },

    dispose() {
      for (const off of offs) off();
      for (const handle of handles) handle.remove();
      for (const collider of hulls) ctx.physics.removeStatic(collider);
      hulls.length = 0;
      hullOf.fill(null);
      world.removeRigidBody(drift);
      field.hold(false);
      landed.length = hopped.length = missed.length = dropped.length = 0;
    },
  };
  return field;
}

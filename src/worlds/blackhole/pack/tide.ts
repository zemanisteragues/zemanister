/**
 * The tide: what the hole does to everything that is not the rover's own law. The law
 * (`pullAt` in layout.ts, the push in hole.ts) is what the dive is driven against, and it
 * all but vanishes on the station, 215 m out, where the visitor arrives. The tide is the rest
 * of the pull, there and everywhere, in four parts:
 *
 *   THE FLOOR   a second push on the rover that tops the law up to 2.6 m/s² where the two
 *               meet (92 m out) and 2.4 at the world's radius: 2.45 on the station, where
 *               the law leaves 0.5. It adds only the difference, and nothing at all inside
 *               92 m: from there in the pull is the law to the last digit. A rover feels it
 *               wherever it is outside that (what follows is reckoned, not driven; the whole
 *               of it is in src/worlds/blackhole/feel.ts). On the station a hop comes down
 *               1.7 m nearer the hole. A coast towards the hole sheds only 0.75 m/s²: let go
 *               at 5 m/s by the pad the rover rolls 17 m, and let go at 12.8 m/s or more it
 *               does not stop at all, but is carried down the pier and in. A coast across
 *               the pull curves in (the push steers a coasting rover: `RoverPush.steer`),
 *               and the rover's whip hangs towards the hole, by 22 degrees on the station
 *               (`RoverPush.whip`). Parked brakes hold everywhere, as they did: they hold
 *               8 m/s². THE DIVE FEELS IT on its way in: from its mark, 106 m out, to 92 m,
 *               which is the 6 m up to the Safe Line and the outer 8 m of the course, the
 *               pull is 2.6 where the law gives 1.96 to 2.6. Reckoned, that takes the rover
 *               over the line 0.3 m/s faster and the shallowest of the runs written down in
 *               dive.ts 0.2 m deeper, the others less and a pass not at all; the medals
 *               stand. Those runs were driven under the law alone, and are to be driven
 *               again.
 *   THE LEAN    the picture of this world leans towards the hole (src/contract/lean.ts): this
 *               only asks for it (`claimLean`), the core draws it and takes it away again.
 *   THE DUST    slivers streaming in across the decks round the rover (drift.ts).
 *   THE LOOSE   every loose body on this world but the rover, and but what lies loose aboard a
 *               ship (`userData.aboard`: it is the ship's), is dragged in: the pieces of a
 *               broken lamp slide across the station at 1 m/s, those of a bollard down the
 *               pier at 1.3 to 2.8, and over the disc's inner edge, where the breakables
 *               drop them. Only bodies that are awake are looked at, so what lies at rest
 *               costs nothing. There is no deck of this world on which the drag cannot shift
 *               a piece. One that fetches up against something (a rail, a planter, a pylon
 *               of the gate) strains against it, awake, until its prop is put back: the
 *               drag gives it 0.22 m/s and more on every step, and the breakables, whose
 *               turn comes after this system's, put to sleep only what is slower than 0.15.
 *
 * WHEN IT IS OFF. A rover that goes over the lip is still in the decks' picture, and so is
 * the tide: the lean stays and the dust streams on past it until the fall's curtain is down
 * (this is where the pull wins, and it is not seen to let go). Behind that curtain the fall
 * puts the rover into its well, far out to the east (fall/plan.ts), and at its end into the
 * tesseract (`Hole.away`). Neither is on the decks, and both are far from the axis, where the
 * floor would still pull and the picture still lean. So while a falling rover
 * (`Hole.falling`) is further out than the world's radius, which only the well is, or while
 * it is away, the push is nothing, the lean is asked for 0 and cut there and then, and the
 * dust is hidden and left alone. Where the rover stands is asked, and not how the fall is
 * getting on, because the place is true from the instant the rover is put there: the core
 * measures the lean in that instant ('rover:teleport'). So too while a rover is in the
 * wormhole's throat: `tideElsewhere`. A fall that goes dark has no well:
 * the rover is put away where it fell, and the tide goes on under the black curtain, where
 * nobody sees it. The loose are dragged on through a fall (they lie on the decks, whoever
 * looks) and not while the rover is away. For a flight the lean eases to nothing, so that the
 * rocket stands upright before it lifts, and back after touchdown (port.ts casts off its
 * moorings meanwhile). With reduced motion there is no dust; the core leans the picture
 * steadily.
 *
 * DEBUG: `__zemanister.systems['blackhole:tide'].debug`.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS } from '../../../config';
import { claimLean } from '../../../core/lean';
import type { GameContext, RoverSystem, System } from '../../../types';
import { makeDrift } from './drift';
import type { Hole } from './hole';
import { CX, CZ, PULL, WORLD, pullAt } from './layout';

/** The floor under the hole's own law (layout.ts `pullAt`), and what the picture leans by. */
export const TIDE = {
  /** m/s² where the floor meets the law (r = sqrt(PULL / top) = 92.0 m) and at the world's radius (255 m). In between it falls in a straight line: 2.59 at the Safe Line, 2.46 at the pad, 2.45 at the station's middle. */
  top: 2.6,
  rim: 2.4,
  /** As the hole's own push. */
  lever: 0.2,
  /**
   * `RoverPush.steer` and `RoverPush.whip`. The steering goes by the tide's own share of the
   * pull, which on the station is 1.97 m/s²: below 4.6 m/s that asks for all the lock a push
   * may have (0.16 rad: `push.steerMax` in src/vehicle/tuning.ts). The whip goes by the whole
   * pull: 0.39 rad on the station, 0.41 at the Safe Line, and as far as it can hang (0.8:
   * `push.whipMax`) from 66 m in, where the pull is 5. Reckoned, not driven.
   */
  steer: 1,
  whip: 0.16,
  /** The lean: nothing within this of the axis (the far side's arch reaches 62.4 m), nothing at or under this height. */
  inner: 64,
  floor: 0,
} as const;

/** Where the floor meets the law, and where it has come down to `rim`: metres from the axis. */
const R0 = Math.sqrt(PULL / TIDE.top);
const R1 = WORLDS[WORLD].radius;

/** The drag on loose bodies. */
const LOOSE = {
  /**
   * The inward speed a body is dragged towards: `pace / r` m/s at r metres from the axis (1.7
   * at the far rim of the station, 1.95 at its middle, 2.3 to 3.75 down the pier, 4.2 at the
   * Safe Line), at most `fastest`, which it is over the last 8 m of the disc, from 42 m in.
   */
  pace: 420,
  fastest: 10,
  /**
   * How hard: this many m/s² for every m/s it is short of that, at most `most`. A piece that
   * slides on a deck is held back by 7.5 m/s² (its friction 0.6 and the deck's 0.9, averaged,
   * under this world's gravity of 10), and from rest the drag is `gain` times the speed it is
   * dragged towards: with 8 that is `most` itself out to 240 m and 13.2 at the world's radius,
   * so it beats the friction on every deck there is (4 would do so only inside 224 m, short
   * of the far side of the station). A piece gets under way at 6.5 m/s² at the most, and then
   * slides about 0.9 m/s slower than it is dragged: at 1 m/s across the middle of the
   * station, 1.3 to 2.8 down the pier, 3.3 over the Safe Line. One that rolls keeps the pace
   * whatever the gain. Reckoned, not driven.
   */
  gain: 8,
  most: 14,
  /** Not beyond this radius (the bodies of other worlds live in the same physics), not on the axis itself, and not below this height: that one is falling already. */
  reach: 300,
  core: 1,
  under: -1.5,
} as const;

/** The dust: slivers by detail (high, medium, low), and how fast it fades in, 1/s. */
const DUST = { counts: [340, 220, 120], ease: 2 } as const;

/**
 * Places of this pack's own that are off the decks and are neither the fall's well nor where a
 * fall took the rover (the wormhole's throat, far out to the west): while one of them says so
 * the rover is out of the decks' picture, exactly as there. Asked every frame and every fixed
 * step: a test must not throw or allocate.
 */
const elsewhere: (() => boolean)[] = [];
export function tideElsewhere(test: () => boolean): () => void {
  elsewhere.push(test);
  return () => {
    const at = elsewhere.indexOf(test);
    if (at >= 0) elsewhere.splice(at, 1);
  };
}

/** What the tide adds to `pullAt(radius)`, m/s² towards the centre: 0 inside 92.0 m. */
export function tideAt(radius: number): number {
  return radius <= R0 ? 0 : Math.max(0, TIDE.top - (TIDE.top - TIDE.rim) * Math.min(1, (radius - R0) / (R1 - R0)) - pullAt(radius));
}

export interface Tide extends System {
  readonly debug: {
    /** The pull at `radius`: the hole's law, what the tide adds, their sum. */
    pull(radius: number): { law: number; tide: number; total: number };
    /** What the lean is asked for right now, 0 or 1. */
    readonly strength: number;
    /** The dust: slivers in the mesh, and how many are drawn now. */
    readonly dust: { count: number; live: number };
    /** Loose bodies dragged on the last fixed step. */
    readonly loose: number;
  };
}

export function createTide(ctx: GameContext, hole: Hole | null): Tide {
  const rover = ctx.rover as RoverSystem | undefined;
  const detail = ctx.quality.settings.detail;
  /**
   * The rover is out of the decks' picture: in the fall's well, which is the one place a
   * falling rover can be that lies further out than the world's radius, or where the fall
   * took it. Nothing of the tide reaches it there. Over the lip it is in that picture still,
   * and the tide with it.
   */
  const gone = (): boolean => {
    for (let i = 0; i < elsewhere.length; i++) if (elsewhere[i]()) return true;
    if (hole === null) return false;
    if (hole.away) return true;
    if (!hole.falling || !rover) return false;
    const p = rover.position;
    return Math.hypot(p.x - CX, p.z - CZ) > R1;
  };

  /* --------------------------------------------------------------- floor */
  const push = rover?.addPush({
    world: WORLD,
    lever: TIDE.lever,
    steer: TIDE.steer,
    whip: TIDE.whip,
    sample(p, _v, out) {
      if (gone()) return;
      const dx = CX - p.x;
      const dz = CZ - p.z;
      const r = Math.hypot(dx, dz);
      const a = tideAt(r);
      // (More than nothing only outside 92 m: `r` is never small here.)
      if (a <= 0) return;
      out.x = (dx / r) * a;
      out.z = (dz / r) * a;
    },
  });

  /* ---------------------------------------------------------------- lean */
  const wanted = (): number => (gone() || ctx.flight?.busy ? 0 : 1);
  const claim = claimLean(WORLD, { x: CX, z: CZ, inner: TIDE.inner, floor: TIDE.floor, strength: wanted });
  /** `gone()` as the last frame had it: where it changes the picture is cut, and the lean with it. */
  let wasGone = gone();

  /* --------------------------------------------------------------- loose */
  const at = { x: 0, y: 0, z: 0 };
  const lin = { x: 0, y: 0, z: 0 };
  const impulse = { x: 0, y: 0, z: 0 };
  /** The step being taken, seconds, and the rover's own body, which the hole's law and the floor already have. */
  let stepDt = 0;
  let chassis = -1;
  let dragged = 0;
  // Made once: the physics hands it every body that is awake.
  const visit = (body: RAPIER.RigidBody): void => {
    if (!body.isDynamic() || body.handle === chassis) return;
    // What lies loose aboard a ship is the ship's: no world's pull reaches inside a hull.
    if ((body.userData as { aboard?: boolean } | undefined)?.aboard) return;
    body.translation(at);
    const dx = CX - at.x;
    const dz = CZ - at.z;
    const r = Math.hypot(dx, dz);
    if (r > LOOSE.reach || r < LOOSE.core || at.y < LOOSE.under) return;
    body.linvel(lin);
    const inward = (lin.x * dx + lin.z * dz) / r;
    const want = Math.min(LOOSE.fastest, LOOSE.pace / r);
    if (inward >= want) return;
    const m = body.mass() * Math.min(LOOSE.most, LOOSE.gain * (want - inward)) * stepDt;
    impulse.x = (dx / r) * m;
    impulse.z = (dz / r) * m;
    // Kept awake by it: the engine puts to sleep whatever has been slower than 0.4 m/s for two
    // seconds, and a piece sliding down the pier is slower than that for most of its way. What
    // puts a piece to rest is the breakables' own rule (all but still for two seconds).
    body.applyImpulse(impulse, true);
    dragged++;
  };

  /* ---------------------------------------------------------------- dust */
  // None with reduced motion: it is nothing but motion.
  const drift = ctx.reducedMotion ? null : makeDrift(DUST.counts[detail >= 0.9 ? 0 : detail >= 0.6 ? 1 : 2]);
  if (drift) ctx.scene.add(drift.mesh);
  /** How much of the dust is shown, 0 … 1: it comes in over half a second. */
  let show = 0;

  const dust = {
    get count(): number {
      return drift ? drift.count : 0;
    },
    get live(): number {
      return drift && drift.mesh.visible ? drift.live : 0;
    },
  };

  return {
    fixedUpdate(dt) {
      dragged = 0;
      if (hole?.away) return;
      stepDt = dt;
      chassis = rover ? rover.body.handle : -1;
      ctx.physics.world.forEachActiveRigidBody(visit);
    },

    update(dt) {
      const off = gone();
      if (off !== wasGone) {
        wasGone = off;
        // Into the well, into the lattice, back on the station: the rover was put there, behind
        // a curtain or with a cut of the view, so the lean is not seen to go or come.
        claim.cut();
      }
      if (!drift) return;
      if (off) {
        // Hidden, and not stepped: wherever the rover is now, it is not over these decks.
        drift.mesh.visible = false;
        show = 0;
        return;
      }
      drift.mesh.visible = true;
      show = Math.min(1, show + DUST.ease * dt);
      // Round the rover; round the camera while the rover is put away (a flight, a fall gone dark).
      const focus = rover && !rover.stowed ? rover.position : ctx.camera.position;
      drift.step(dt, focus.x, focus.z, show);
    },

    dispose() {
      push?.remove();
      claim.release();
      drift?.dispose();
    },

    debug: {
      pull(radius) {
        const law = pullAt(radius);
        const tide = tideAt(radius);
        return { law, tide, total: law + tide };
      },
      get strength() {
        return wanted();
      },
      dust,
      get loose() {
        return dragged;
      },
    },
  };
}

/**
 * Saturn's pull: a rover that leaves the rings does not go on falling "down". Down is only
 * the way the ring plane happens to face; the planet is what there is to fall towards.
 *
 *   under the plane    once the chassis is clear below the bands the planet has it: it is
 *                      swept inward under the rings at a steady depth, straight for the globe
 *   off the inner edge with nothing between it and the planet it is pulled in at once, and
 *                      falls as it goes
 *   at the cloud tops  it is gone, and is recalled as the world recalls a fallen rover (to
 *                      where it last stood safely)
 *
 * A hop over a gap is untouched: the pull begins below the bands, never above them. All of it
 * is one push through the rover's push API (felt only with the wheels off everything) and one
 * test a step for the cloud tops.
 *
 * THE VIEW. The chase camera stops where a rover falls away and watches it go, which from on
 * top of a band of opaque ice shows nothing of what the planet does to it. So while the planet
 * has the rover the pack takes the view: from under the rings, behind the rover on the side
 * away from the planet, looking past it at the globe it is falling into. It is handed back
 * when the rover is recalled. (Not with reduced motion: the chase view's still look is kept.
 * And not from a visitor who has the picture from the rover's own eye, `rig.seated`: that
 * lens is under the rings with the rover and sees the globe come. They ride the fall.)
 */
import type { CameraShot, CameraSystem, GameContext, RoverPush, System } from '../../../types';
import { BANDS, GLOBE_RADIUS } from '../ground';
import { CX, CZ } from './layout';

const WORLD = 'saturn';

const PULL = {
  /** Height of the chassis centre at which the pull begins and is whole: below the bands' underside with the rover's roof clear of it. */
  from: -1.6,
  full: -4,
  /** Towards the planet's axis, m/s², at full. From the outer edge (115 m) that is about 3 s. */
  toward: 24,
  /** The rings' own gravity, which the pull takes the place of (WorldDef.gravity, as a positive number). */
  gravity: 6,
  /** The depth it is carried in at, and the spring and the damping that bring it there (critically damped). */
  depth: -8,
  spring: 6,
  damping: 4.9,
  /** Inside the inner band's inner edge the planet pulls at once: whole this far in from the edge. */
  innerRun: 4,
  /** The cloud tops: this far outside the globe's own radius (the rover's half length and a little). */
  swallow: 2.6,
} as const;

/** The view of the fall: metres behind the rover (away from the planet), to its side and over it; how far past it the view aims; how quickly it follows. */
const VIEW = {
  behind: 12,
  aside: 3.5,
  over: 2.4,
  /** Never higher than this: the bands' underside is at -0.8, and the lens stays clear below it. */
  ceiling: -2.4,
  ahead: 14,
  rate: 5,
  /** Seconds to ease in from the chase view. */
  blend: 0.7,
  /** The pull must have this much of the rover before the view is taken. */
  from: 0.5,
} as const;

function ramp(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** How much of the planet's pull a point feels, 0 … 1: under the plane, or inside the inner band's inner edge. */
function pullAt(y: number, r: number): number {
  return Math.max(ramp(PULL.from, PULL.full, y), ramp(BANDS.inner[0] - 0.5, BANDS.inner[0] - 0.5 - PULL.innerRun, r));
}

export interface SaturnPull extends System {
  /** For the debug API: how many rovers the cloud tops have had, and the pull on the rover now (0 … 1). */
  readonly debug: { readonly swallowed: number; readonly weight: number };
}

export function createPull(ctx: GameContext): SaturnPull {
  let swallowed = 0;
  let weight = 0;

  // The view while the planet has the rover (see the header).
  const shot: CameraShot = { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };
  let viewing = false;
  const rigOf = (): CameraSystem | undefined => ctx.cameraRig as CameraSystem | undefined;
  /** Where the view wants to be for a rover at (x, y, z): written to the shot, eased by `ease` (1 sets it). */
  const aim = (x: number, y: number, z: number, ease: number): void => {
    const dx = x - CX;
    const dz = z - CZ;
    const r = Math.hypot(dx, dz) || 1;
    const ox = dx / r;
    const oz = dz / r;
    const px = x + ox * VIEW.behind - oz * VIEW.aside;
    const pz = z + oz * VIEW.behind + ox * VIEW.aside;
    const py = Math.min(y + VIEW.over, VIEW.ceiling);
    const tx = x - ox * VIEW.ahead;
    const tz = z - oz * VIEW.ahead;
    const ty = y + 0.6;
    shot.position.x += (px - shot.position.x) * ease;
    shot.position.y += (py - shot.position.y) * ease;
    shot.position.z += (pz - shot.position.z) * ease;
    shot.target.x += (tx - shot.target.x) * ease;
    shot.target.y += (ty - shot.target.y) * ease;
    shot.target.z += (tz - shot.target.z) * ease;
  };
  const release = (): void => {
    if (!viewing) return;
    viewing = false;
    // The rover has been put back on a band (or is gone to another world): a cut, as a recall is.
    rigOf()?.setScripted(null, { blend: 0 });
  };
  const offs = [
    ctx.events.on('rover:respawn', release),
    ctx.events.on('rover:teleport', release),
    ctx.events.on('world:change', release),
    ctx.events.on('cine:begin', release),
  ];

  const push: RoverPush = {
    world: WORLD,
    // Only a rover with nothing under its wheels: one that stands on a band feels none of it.
    grounded: 0,
    sample(p, v, out) {
      const dx = CX - p.x;
      const dz = CZ - p.z;
      const r = Math.hypot(dx, dz);
      if (r < 1e-3) return;
      const under = ramp(PULL.from, PULL.full, p.y);
      const inner = ramp(BANDS.inner[0] - 0.5, BANDS.inner[0] - 0.5 - PULL.innerRun, r);
      const w = Math.max(under, inner);
      if (w <= 0) return;
      out.x += (PULL.toward * w * dx) / r;
      out.z += (PULL.toward * w * dz) / r;
      // Under the plane the fall is taken out and the rover is held at the carrying depth; off
      // the inner edge and still above the plane it simply falls as it goes in.
      out.y += under * (PULL.gravity + PULL.spring * (PULL.depth - p.y) - PULL.damping * v.y);
    },
  };
  const handle = ctx.rover.addPush(push);

  return {
    fixedUpdate() {
      if (ctx.worlds.current.id !== WORLD) return;
      const rover = ctx.rover;
      // Nor a rover the flight has (aboard a ship, or flying itself): it is sheltered from the pull, and the cloud
      // tops do not take it either. One that flies itself comes down over the middle, past the globe's flank.
      if (rover.stowed || ctx.flight?.busy) {
        weight = 0;
        return;
      }
      // The simulated pose, not the drawn one: the step that follows takes its contacts from
      // here, so the rover is gone before its hull can strike the globe (which is solid).
      const p = rover.body.translation();
      const r = Math.hypot(p.x - CX, p.z - CZ);
      const reach = pullAt(p.y, r);
      weight = rover.grounded ? 0 : reach;
      // Off the rings and at the cloud tops, on its wheels or not: gone.
      if (reach > 0 && Math.hypot(r, p.y) < GLOBE_RADIUS + PULL.swallow) {
        swallowed++;
        rover.recall();
      }
    },
    update(dt) {
      if (ctx.worlds.current.id !== WORLD) return;
      const rover = ctx.rover;
      const rig = rigOf();
      if (!rig || !rover) return;
      const p = rover.position;
      if (!viewing) {
        // Never over somebody else's view (a flight's, a cut-scene's), not for a visitor who asked for less motion, and not from one who rides in the rover's own eye.
        if (weight < VIEW.from || ctx.reducedMotion || rover.stowed || rig.scripted || ctx.state.cinematic || ctx.flight?.busy || rig.seated) return;
        aim(p.x, p.y, p.z, 1);
        viewing = true;
        rig.setScripted(shot, { blend: VIEW.blend });
        return;
      }
      // Back on something solid before the planet had it (it caught a band's edge): hand the view back gently.
      if (weight <= 0 && rover.grounded) {
        viewing = false;
        rig.setScripted(null, { blend: VIEW.blend });
        return;
      }
      aim(p.x, p.y, p.z, 1 - Math.exp(-VIEW.rate * dt));
    },
    dispose() {
      release();
      for (const off of offs) off();
      handle.remove();
    },
    get debug() {
      return { swallowed, weight };
    },
  };
}

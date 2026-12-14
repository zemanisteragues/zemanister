/**
 * What the crane does, as numbers only: where its hook is and which section hangs from it.
 *
 * Stacking a section is a fixed timeline (reach down, clamp, lift and swing, lower) played at
 * a rate between 0 and 1. The rate follows the visitor: it runs up to 1 while the rover stands
 * on the section's plate and down to 0 when it leaves, so the load is held where it is and the
 * work carries on from there. Because the path is a function of the timeline's clock alone,
 * a section is always carried the same way, however often the work is interrupted, and the
 * share that is done is exact.
 *
 * What the crane does by itself (letting go, fetching the frame for the next section, going to
 * rest) always runs at full rate.
 */
import { BERTHS, HOOK_MAX, HOVER, PAD_REACH, PAD_SLEW, PARK, RING_CLEAR, TRAVEL_EMPTY, hookFor, hoverOver, reachTo, slewTo, type Berth } from './layout';

export interface Pose {
  /** Heading of the jib (unwrapped, see `slewTo`). */
  slew: number;
  /** Distance of the trolley from the mast's axis. */
  reach: number;
  /** Height of the hook: the top of the lifting frame. */
  hook: number;
  /** How the frame (and a section in it) is turned. */
  yaw: number;
}

export type Phase = 'idle' | 'reach' | 'grip' | 'carry' | 'lower' | 'release' | 'return';

/** What `step` reports: nothing, the frame has just closed on a section, a section has just been seated (`seated` says which). */
export type Did = 'nothing' | 'gripped' | 'seated';

/** Durations of one section's timeline, seconds. */
export interface Plan {
  reach: number;
  grip: number;
  carry: number;
  lower: number;
  /** Within `carry`: how long the lift takes, and when the swing begins (it ends with `carry`). */
  lift: number;
  swing: number;
  total: number;
}

const GRIP = 0.45;
const RELEASE = 0.5;
/** Average speeds the durations are derived from. */
const HOIST = 3.6;
const LOWER = 2.4;
const SLEW = 0.78;
const TROLLEY = 2.5;
/** The empty frame coming down on a section from a long way up. */
const REACH = 4.5;
/** How fast the work runs up and down when the rover arrives on or leaves the plate, 1/s. */
const RAMP = 3;

export function ease(t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

/** Where `ease` reaches `value`. */
function easeInverse(value: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (ease(mid) < value) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Eased, with a long soft tail: for setting something heavy down. */
function settle(t: number): number {
  const s = 1 - ease(t);
  return 1 - s * s;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Where the frame waits above a section on its cradle (or where the crane rests, for index 3). */
export function hoverPose(index: number, out: Pose): Pose {
  const b = BERTHS[index];
  if (!b) {
    out.slew = PARK.slew;
    out.reach = PARK.reach;
    out.hook = PARK.hook;
    out.yaw = 0;
    return out;
  }
  out.slew = slewTo(b.x, b.z);
  out.reach = reachTo(b.x, b.z);
  out.hook = hookFor(b, b.rest) + hoverOver(b);
  out.yaw = b.yaw;
  return out;
}

/**
 * Height of a section's base above the seam it is bound for while it is over the stack: the
 * latches on the deck below stand 0.12 m proud of that seam, and the cabin's own bells hang
 * 0.5 m under its hull. Reckoned, not driven.
 */
const STACK_MARGIN = 0.9;
/**
 * A section is over the stack when its axis is nearer the pad's than this: its own hull with
 * the joint ring (3.2 m), the widest thing of the stack that stands as high as a seam (the
 * foil spheres on the cabin's shoulder, 4 m from the axis: world/rocket/model.ts) and 0.3 m.
 * Reckoned, not driven.
 */
const HULL_OVERLAP = 7.5;

export function planFor(b: Berth): Plan {
  const lift = Math.max(1.4, (b.carry - b.rest) / HOIST);
  const swingTime = Math.max(1.6, Math.abs(PAD_SLEW - slewTo(b.x, b.z)) / SLEW, Math.abs(PAD_REACH - reachTo(b.x, b.z)) / TROLLEY);
  // The swing may begin once the base is high enough to travel, and must end with the carry.
  let swing = easeInverse((b.travel - b.rest) / (b.carry - b.rest)) * lift;
  let carry = Math.max(lift, swing + swingTime);
  swing = carry - swingTime;
  // Over the stack the section must already be above it: put the swing off until it is.
  const from = { slew: slewTo(b.x, b.z), reach: reachTo(b.x, b.z) };
  for (let tries = 0; tries < 40; tries++) {
    let ok = true;
    for (let i = 0; i <= 60 && ok; i++) {
      const t = swing + (i / 60) * swingTime;
      const e = ease((t - swing) / swingTime);
      const slew = lerp(from.slew, PAD_SLEW, e);
      const reach = lerp(from.reach, PAD_REACH, e);
      // Distance of the hook from the pad's axis, by the law of cosines about the mast.
      const apart = Math.sqrt(reach * reach + PAD_REACH * PAD_REACH - 2 * reach * PAD_REACH * Math.cos(slew - PAD_SLEW));
      const base = lerp(b.rest, b.carry, ease(t / lift));
      if (apart < HULL_OVERLAP && base < b.seat + STACK_MARGIN) ok = false;
    }
    if (ok) break;
    swing += 0.15;
    carry = swing + swingTime;
  }
  const lower = Math.max(1.3, (b.carry - b.seat) / LOWER);
  // Down onto the section: the usual drop at an easy pace, a longer one faster.
  const reach = Math.max(HOVER / 2.8, hoverOver(b) / REACH);
  return { reach, grip: GRIP, carry, lower, lift, swing, total: reach + GRIP + carry + lower };
}

export class CraneOps {
  readonly pose: Pose = { slew: 0, reach: 0, hook: 0, yaw: 0 };
  readonly plans: readonly Plan[] = BERTHS.map(planFor);
  phase: Phase = 'idle';
  /** The section being stacked (its index), or -1. */
  job = -1;
  /** The section hanging from the frame, or -1. */
  load = -1;
  /** Height of the load's base, and how far the cabin's legs have come out (0 … 1). */
  base = 0;
  legs = 0;
  /** How fast the work is running, 0 … 1. */
  rate = 0;
  /** Seconds of the current section's timeline that are done. */
  done = 0;
  /** The section the frame is waiting over (3: at rest). */
  home = 0;
  /** The section that was seated last. */
  seated = -1;

  private t = 0;
  private duration = 0;
  private readonly from: Pose = { slew: 0, reach: 0, hook: 0, yaw: 0 };
  private readonly to: Pose = { slew: 0, reach: 0, hook: 0, yaw: 0 };
  private top = 0;
  private rise = 0;
  private travel = 0;

  /** Stand the frame over section `index` at once (3: at rest), with nothing in hand. */
  place(index: number): void {
    this.home = index;
    hoverPose(index, this.pose);
    this.phase = 'idle';
    this.job = this.load = -1;
    this.rate = this.done = this.t = 0;
  }

  /** Drop whatever is going on and take the empty frame to wait over section `index`. */
  send(index: number): void {
    this.job = this.load = -1;
    this.rate = this.done = 0;
    this.home = index;
    this.beginReturn();
  }

  /** Stop dead, without running down: something is in the load's way. */
  halt(): void {
    this.rate = 0;
  }

  /** Share of the current section's work that is done, 0 … 1. */
  get progress(): number {
    return this.job < 0 ? 0 : Math.min(1, this.done / this.plans[this.job].total);
  }

  /** The load is travelling sideways (before that it only rises from its cradle). */
  get swinging(): boolean {
    return this.phase === 'carry' && this.job >= 0 && this.t > this.plans[this.job].swing;
  }

  /** The crane is doing something of its own accord: the next section has to wait for it. */
  get busy(): boolean {
    return this.phase === 'release' || this.phase === 'return';
  }

  private beginReturn(): void {
    const from = this.from;
    from.slew = this.pose.slew;
    from.reach = this.pose.reach;
    from.hook = this.pose.hook;
    from.yaw = this.pose.yaw;
    const to = hoverPose(this.home, this.to);
    this.top = Math.min(HOOK_MAX, Math.max(from.hook + RING_CLEAR, TRAVEL_EMPTY, to.hook));
    this.rise = Math.max(0.4, (this.top - from.hook) / 4.5);
    this.travel = Math.max(0.6, Math.abs(to.slew - from.slew) / 0.9, Math.abs(to.reach - from.reach) / 3.5);
    this.duration = this.rise + this.travel + Math.max(0.4, (this.top - to.hook) / 4.5);
    this.phase = 'return';
    this.t = 0;
  }

  /**
   * Advance by `dt`. `next` is the section that is to be stacked next (3: none), `working`
   * whether the rover stands on its plate and nothing is in the way.
   */
  step(dt: number, next: number, working: boolean): Did {
    const pose = this.pose;
    // Its own business first, at full rate.
    if (this.phase === 'release') {
      this.t += dt;
      if (this.t >= RELEASE) {
        this.home = next;
        this.beginReturn();
      }
      return 'nothing';
    }
    if (this.phase === 'return') {
      this.t = Math.min(this.duration, this.t + dt);
      const { from, to, t } = this;
      const down = this.duration - this.rise - this.travel;
      if (t < this.rise) pose.hook = lerp(from.hook, this.top, ease(t / this.rise));
      else if (t > this.rise + this.travel) pose.hook = lerp(this.top, to.hook, ease((t - this.rise - this.travel) / down));
      else pose.hook = this.top;
      const e = ease((t - this.rise) / this.travel);
      pose.slew = lerp(from.slew, to.slew, e);
      pose.reach = lerp(from.reach, to.reach, e);
      pose.yaw = lerp(from.yaw, to.yaw, e);
      if (t >= this.duration) this.phase = 'idle';
      return 'nothing';
    }
    if (this.phase === 'idle') {
      if (this.home !== next) {
        this.home = next;
        this.beginReturn();
        return 'nothing';
      }
      if (!working || next >= BERTHS.length) return 'nothing';
      this.job = next;
      this.phase = 'reach';
      this.t = this.done = 0;
    }

    // The visitor's work: the clock runs only as fast as the plate allows.
    const want = working ? 1 : 0;
    this.rate += Math.min(RAMP * dt, Math.max(-RAMP * dt, want - this.rate));
    const b = BERTHS[this.job];
    const plan = this.plans[this.job];
    const step = dt * this.rate;
    this.t += step;
    this.done += step;
    const grab = hookFor(b, b.rest);

    if (this.phase === 'reach') {
      pose.hook = lerp(grab + hoverOver(b), grab, ease(this.t / plan.reach));
      if (this.t < plan.reach) return 'nothing';
      this.phase = 'grip';
      this.t = 0;
      return 'nothing';
    }
    if (this.phase === 'grip') {
      pose.hook = grab;
      if (this.t < plan.grip) return 'nothing';
      this.phase = 'carry';
      this.t = 0;
      this.load = this.job;
      this.base = b.rest;
      this.legs = 0;
      return 'gripped';
    }
    if (this.phase === 'carry') {
      const t = Math.min(plan.carry, this.t);
      this.base = lerp(b.rest, b.carry, ease(t / plan.lift));
      const e = ease((t - plan.swing) / (plan.carry - plan.swing));
      pose.slew = lerp(slewTo(b.x, b.z), PAD_SLEW, e);
      pose.reach = lerp(reachTo(b.x, b.z), PAD_REACH, e);
      pose.yaw = lerp(b.yaw, 0, e);
      pose.hook = hookFor(b, this.base);
      if (this.t >= plan.carry) {
        this.phase = 'lower';
        this.t = 0;
      }
      return 'nothing';
    }
    // Lower: the last of it slowly, the cabin's legs coming out on the way down.
    const u = Math.min(1, this.t / plan.lower);
    this.base = lerp(b.carry, b.seat, settle(u));
    this.legs = ease(u / 0.7);
    pose.slew = PAD_SLEW;
    pose.reach = PAD_REACH;
    pose.yaw = 0;
    pose.hook = hookFor(b, this.base);
    if (u < 1) return 'nothing';
    this.base = b.seat;
    this.legs = 1;
    this.done = plan.total;
    this.phase = 'release';
    this.t = 0;
    this.seated = this.job;
    this.job = this.load = -1;
    this.rate = 0;
    return 'seated';
  }
}

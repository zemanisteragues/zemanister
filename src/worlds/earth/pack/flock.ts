/**
 * The flock: six sheep on the meadow, and how they take the rover.
 *
 * They graze. A rover that comes within their notice makes them walk away from it, the
 * faster the nearer it is, keeping loosely together; one that comes fast (or on boost) makes
 * them BOLT, each its own way, and a bolted flock has to be gathered again: flat out is the
 * wrong way to play. They never leave the pasture (they turn along its edge), they go round
 * the foot of the hill and the pen's walls, and they are never under the rover: whatever it
 * does, a sheep the hull would cover skips aside.
 *
 * A sheep that passes the pen's gate is penned: it walks to the back and stays. After a run
 * the pen is let out again and everyone ambles home to graze.
 *
 * The flock is stepped at the fixed physics step and draws nothing itself: `draw` writes each
 * sheep's pose into the herd the beings kit made for it. Its random numbers come from a seed
 * that `reset` rewinds, so every run starts from the same flock.
 */
import type { GameContext } from '../../../types';
import { ACT, type Herd, type Pose } from '../../../world/life';
import { GATE_POSTS, GRAZING, HILL, MEADOW, PASTURE, PEN, PEN_WALLS, inPen } from './layout';

/** How near the rover may come before a sheep moves off, metres; and how much further on boost or at speed. */
const NOTICE = 14;
const NOTICE_FAST = 6;
/** A rover faster than this, m/s, within most of their notice makes them bolt for this long, at this speed. */
const SCARE_SPEED = 8.5;
const BOLT_TIME = 2.2;
const BOLT_SPEED = 7.4;
/** Walking away from a calm rover: from this speed at the edge of their notice to this one at the hull, m/s. */
const WALK = [1.1, 4.4] as const;
/** Grazing pace and the pace home, m/s. */
const AMBLE = 0.55;
const HOMEWARD = 1.25;
/**
 * Keeping together: a sheep that is not pressed itself goes with those within NEAR metres of
 * it that are moving faster than MOVING, at FOLLOW of their speed. So a flock moves off as
 * one, and comes to rest a few seconds after the rover has let it be.
 */
const NEAR = 6;
const MOVING = 0.9;
const FOLLOW = 0.9;
/**
 * The gate draws them in: a sheep that is being moved towards the pen from within CATCH
 * metres in front of the gate turns for the middle of the fold, by up to DRAW of its speed.
 *
 * The draw has to beat the rover's own push, which sends the sheep on the flanks outwards. At
 * 12 m and 1.2 it only matched it: the outermost sheep of a flock brought straight up to the
 * gate walked into the outside of a post about every other time (the same gentle driver took
 * 36 s or 74 s). At these values it comes in with the rest (ten gentle runs of ten), and a
 * flock that is charged still scatters past the fold.
 */
const CATCH = 16;
const DRAW = 2.0;
/** A sheep's own radius, and the room it keeps from a wall's middle line. */
const BODY = 0.5;
const WALL_GAP = 0.85;
/** Seconds a skip aside lasts, and how high it goes. */
const SKIP = { time: 0.36, height: 0.42 } as const;

export interface Sheep {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  readonly homeX: number;
  readonly homeZ: number;
  /** Where it grazes round just now, and the spot it is walking to. */
  anchorX: number;
  anchorZ: number;
  toX: number;
  toZ: number;
  /** Seconds until it picks another spot. */
  rest: number;
  penned: boolean;
  /** Walking out of the pen after a run. */
  leaving: boolean;
  /** Its place at the back of the pen. */
  place: number;
  /** Seconds of bolting left, and the turn off the straight line away that it bolts on. */
  bolt: number;
  veer: number;
  /** Head down, 0 … 1. */
  graze: number;
  /** Seconds of a skip aside left. */
  skip: number;
  stride: number;
  readonly phase: number;
  readonly scale: number;
  /** Its slot in the herd. */
  readonly slot: number;
}

/** What the flock needs to know of the rover each step. */
export interface Chaser {
  /** False: there is no rover to shy from (stowed, on another world). */
  present: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  boosting: boolean;
  halfWidth: number;
  halfLength: number;
}

export interface Flock {
  readonly sheep: readonly Sheep[];
  /** How many are in the pen. */
  readonly penned: number;
  /** Everyone back on its grazing spot, the pen empty, the seed rewound. */
  reset(): void;
  /** Open the pen: whoever is in it walks out and home. */
  release(): void;
  /** One fixed step. `running`: a run is on, so a sheep left alone grazes where it stands instead of heading home. */
  step(dt: number, chaser: Chaser, running: boolean): void;
  draw(elapsed: number): void;
  dispose(): void;
}

/** Things a sheep walks round: [x, z, radius]. The hill's foot, and the two pylons of the arch at the meadow's gate. */
function obstacles(arch: { x: number; z: number; half: number }): readonly (readonly [number, number, number])[] {
  return [
    [HILL.x, HILL.z, HILL.foot + BODY],
    [arch.x - arch.half, arch.z, 1.5],
    [arch.x + arch.half, arch.z, 1.5],
    [GATE_POSTS[0][0], GATE_POSTS[0][1], 0.75],
    [GATE_POSTS[1][0], GATE_POSTS[1][1], 0.75],
  ];
}

export function createFlock(ctx: GameContext, herd: Herd, arch: { x: number; z: number; half: number }): Flock {
  const SEED = 0x5eed1e;
  let state = SEED;
  const random = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const round = obstacles(arch);
  const sheep: Sheep[] = GRAZING.map(([x, z], i) => ({
    x,
    z,
    vx: 0,
    vz: 0,
    heading: 0,
    homeX: x,
    homeZ: z,
    anchorX: x,
    anchorZ: z,
    toX: x,
    toZ: z,
    rest: 0,
    penned: false,
    leaving: false,
    place: 0,
    bolt: 0,
    veer: 0,
    graze: 1,
    skip: 0,
    stride: 0,
    phase: i * 1.7,
    scale: 0.94 + ((i * 37) % 10) * 0.014,
    slot: herd.take(MEADOW.x, 0, MEADOW.z, PASTURE + 6),
  }));
  let penned = 0;

  // Its place in the pen: round the back of the fold, clear of the gate.
  const placeX = (place: number): number => PEN.x - 1.4 + Math.cos(1 + place * 1.05) * 3.3;
  const placeZ = (place: number): number => PEN.z + Math.sin(1 + place * 1.05) * 3.3;

  function reset(): void {
    state = SEED;
    penned = 0;
    sheep.forEach((s, i) => {
      s.x = s.anchorX = s.toX = s.homeX;
      s.z = s.anchorZ = s.toZ = s.homeZ;
      s.vx = s.vz = 0;
      // Not all facing one way: a flock that has been standing about.
      s.heading = i * 2.1;
      s.rest = 1 + random() * 4;
      s.penned = s.leaving = false;
      s.bolt = s.skip = 0;
      s.graze = 1;
    });
  }
  reset();

  function release(): void {
    for (const s of sheep) if (s.penned) s.leaving = true;
  }

  /** Keep a sheep off every wall of the pen: pushed straight out from the nearest point of each. */
  function clearWalls(s: Sheep): void {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < PEN_WALLS.length; i++) {
        const wall = PEN_WALLS[i];
        const wx = wall.bx - wall.ax;
        const wz = wall.bz - wall.az;
        const t = Math.min(1, Math.max(0, ((s.x - wall.ax) * wx + (s.z - wall.az) * wz) / (wx * wx + wz * wz)));
        const px = wall.ax + wx * t;
        const pz = wall.az + wz * t;
        const dx = s.x - px;
        const dz = s.z - pz;
        const gap = Math.hypot(dx, dz);
        if (gap >= WALL_GAP || gap < 1e-4) continue;
        const nx = dx / gap;
        const nz = dz / gap;
        s.x = px + nx * WALL_GAP;
        s.z = pz + nz * WALL_GAP;
        // It keeps what speed it has along the wall.
        const into = s.vx * nx + s.vz * nz;
        if (into < 0) {
          s.vx -= nx * into;
          s.vz -= nz * into;
        }
      }
    }
  }

  /** The mean velocity of the sheep near `i` that are on the move, in `_lead`; false when none is. */
  const _lead = { x: 0, z: 0 };
  function follows(i: number): boolean {
    const s = sheep[i];
    let n = 0;
    _lead.x = 0;
    _lead.z = 0;
    for (let j = 0; j < sheep.length; j++) {
      const other = sheep[j];
      if (j === i || other.penned) continue;
      if (Math.hypot(other.x - s.x, other.z - s.z) > NEAR) continue;
      if (Math.hypot(other.vx, other.vz) < MOVING) continue;
      _lead.x += other.vx;
      _lead.z += other.vz;
      n++;
    }
    if (n === 0) return false;
    _lead.x /= n;
    _lead.z /= n;
    return true;
  }

  function step(dt: number, chaser: Chaser, running: boolean): void {
    // The middle of those still out: what "keeping together" pulls towards.
    let cx = 0;
    let cz = 0;
    let out = 0;
    for (let i = 0; i < sheep.length; i++) {
      const s = sheep[i];
      if (s.penned) continue;
      cx += s.x;
      cz += s.z;
      out++;
    }
    if (out > 0) {
      cx /= out;
      cz /= out;
    }
    const roverSpeed = chaser.present ? Math.hypot(chaser.vx, chaser.vz) : 0;
    const fast = chaser.present && (chaser.boosting || roverSpeed > SCARE_SPEED);
    const notice = NOTICE + (chaser.present && (chaser.boosting || roverSpeed > 12) ? NOTICE_FAST : 0);
    const forwardX = -Math.sin(chaser.heading);
    const forwardZ = -Math.cos(chaser.heading);

    for (let i = 0; i < sheep.length; i++) {
      const s = sheep[i];
      let wantX = 0;
      let wantZ = 0;
      let quick = 4;
      let watched = false;
      const dx = s.x - chaser.x;
      const dz = s.z - chaser.z;
      const gap = chaser.present ? Math.hypot(dx, dz) : Infinity;

      if (s.penned && !s.leaving) {
        // To its place at the back, and there it stays.
        const tx = placeX(s.place) - s.x;
        const tz = placeZ(s.place) - s.z;
        const far = Math.hypot(tx, tz);
        if (far > 0.4) {
          wantX = (tx / far) * 1.5;
          wantZ = (tz / far) * 1.5;
        }
      } else if (s.leaving) {
        // Out by the gate, then it is one of the flock again.
        const gateX = PEN.x + PEN.half;
        const inside = s.x < gateX - 1;
        const tx = (inside ? gateX : gateX + 5) - s.x;
        const tz = PEN.z - s.z;
        const far = Math.hypot(tx, tz) || 1;
        wantX = (tx / far) * HOMEWARD;
        wantZ = (tz / far) * HOMEWARD;
        if (s.x > gateX + 2) {
          s.penned = s.leaving = false;
          penned--;
          s.anchorX = s.homeX;
          s.anchorZ = s.homeZ;
          s.rest = 0;
        }
      } else {
        let pace = 0;
        let awayX = 0;
        let awayZ = 0;
        if (gap < notice) {
          watched = true;
          const pressure = 1 - gap / notice;
          awayX = dx / (gap || 1);
          awayZ = dz / (gap || 1);
          if (roverSpeed > 1) {
            // Out of its path as well as away from it: to the side the sheep is already on.
            const fx = chaser.vx / roverSpeed;
            const fz = chaser.vz / roverSpeed;
            const ahead = dx * fx + dz * fz;
            const side = dx * -fz + dz * fx;
            if (ahead > 0 && Math.abs(side) < 4) {
              const k = (1 - Math.abs(side) / 4) * Math.min(1, roverSpeed / 6);
              const sign = side >= 0 ? 1 : -1;
              awayX += -fz * sign * k;
              awayZ += fx * sign * k;
            }
          }
          pace = WALK[0] + (WALK[1] - WALK[0]) * pressure;
          if (fast && gap < notice * 0.85 && s.bolt <= 0) {
            s.bolt = BOLT_TIME;
            s.veer = (random() - 0.5) * 1.9;
          }
        }
        if (s.bolt > 0) {
          s.bolt -= dt;
          if (!watched) {
            // Still running from where the rover was: straight on.
            const speed = Math.hypot(s.vx, s.vz) || 1;
            awayX = s.vx / speed;
            awayZ = s.vz / speed;
          } else {
            const cos = Math.cos(s.veer);
            const sin = Math.sin(s.veer);
            const rx = awayX * cos - awayZ * sin;
            awayZ = awayX * sin + awayZ * cos;
            awayX = rx;
          }
          pace = BOLT_SPEED;
          watched = true;
        }

        if (pace > 0) {
          const length = Math.hypot(awayX, awayZ) || 1;
          wantX = (awayX / length) * pace;
          wantZ = (awayZ / length) * pace;
          quick = 16;
          // Loosely together: a pull towards the others, which a bolt forgets.
          if (s.bolt <= 0 && out > 1) {
            const tx = cx - s.x;
            const tz = cz - s.z;
            const far = Math.hypot(tx, tz);
            if (far > 3) {
              const pull = Math.min(1.6, (far - 3) * 0.35);
              wantX += (tx / far) * pull;
              wantZ += (tz / far) * pull;
            }
          }
          // Where it stops is where it grazes next.
          s.anchorX = s.x;
          s.anchorZ = s.z;
          s.toX = s.x;
          s.toZ = s.z;
          s.rest = 1.5 + random() * 2;
        } else if (follows(i)) {
          // Not pressed itself, but those beside it are on the move: it goes with them, a little slower.
          wantX = _lead.x * FOLLOW;
          wantZ = _lead.z * FOLLOW;
          quick = 9;
          watched = true;
          s.anchorX = s.x;
          s.anchorZ = s.z;
          s.toX = s.x;
          s.toZ = s.z;
          s.rest = 1.5 + random() * 2;
        } else {
          // Left alone. Between runs it heads home; during one it stays about where it was left.
          if (!running) {
            s.anchorX = s.homeX;
            s.anchorZ = s.homeZ;
          }
          s.rest -= dt;
          if (s.rest <= 0) {
            const angle = random() * Math.PI * 2;
            const reach = 0.8 + random() * 3;
            s.toX = s.anchorX + Math.cos(angle) * reach;
            s.toZ = s.anchorZ + Math.sin(angle) * reach;
            s.rest = 4 + random() * 7;
          }
          const tx = s.toX - s.x;
          const tz = s.toZ - s.z;
          const far = Math.hypot(tx, tz);
          if (far > 0.5) {
            const speed = far > 7 ? HOMEWARD : AMBLE;
            wantX = (tx / far) * speed;
            wantZ = (tz / far) * speed;
          }
        }

        // In front of the gate a sheep on the move makes for the fold: the nearer the gate, the surer.
        const ahead = s.x - (PEN.x + PEN.half);
        if (watched && wantX < 0 && ahead > -1 && ahead < CATCH && Math.abs(s.z - PEN.z) < PEN.gate + ahead * 0.6 + 1.5) {
          const speed = Math.hypot(wantX, wantZ);
          const tx = PEN.x - s.x;
          const tz = PEN.z - s.z;
          const far = Math.hypot(tx, tz) || 1;
          const draw = DRAW * (1 - Math.max(0, ahead) / CATCH) * speed;
          wantX += (tx / far) * draw;
          wantZ += (tz / far) * draw;
          const length = Math.hypot(wantX, wantZ) || 1;
          wantX *= speed / length;
          wantZ *= speed / length;
        }

        // Not on top of one another.
        for (let j = 0; j < sheep.length; j++) {
          if (j === i || sheep[j].penned) continue;
          const ox = s.x - sheep[j].x;
          const oz = s.z - sheep[j].z;
          const near = Math.hypot(ox, oz);
          if (near < 1.5 && near > 1e-3) {
            const push = ((1.5 - near) / 1.5) * 2.2;
            wantX += (ox / near) * push;
            wantZ += (oz / near) * push;
          }
        }
      }

      // Towards what it wants, no faster than its legs allow.
      const gx = wantX - s.vx;
      const gz = wantZ - s.vz;
      const change = Math.hypot(gx, gz);
      const most = quick * dt;
      if (change <= most) {
        s.vx = wantX;
        s.vz = wantZ;
      } else {
        s.vx += (gx / change) * most;
        s.vz += (gz / change) * most;
      }
      s.x += s.vx * dt;
      s.z += s.vz * dt;

      // Never under the rover: out to the side of the hull it is nearer, with a skip.
      if (chaser.present) {
        const rx = s.x - chaser.x;
        const rz = s.z - chaser.z;
        const across = rx * -forwardZ + rz * forwardX;
        const along = rx * forwardX + rz * forwardZ;
        const reachX = chaser.halfWidth + BODY + 0.15;
        const reachZ = chaser.halfLength + BODY + 0.15;
        if (Math.abs(across) < reachX && Math.abs(along) < reachZ) {
          const side = across >= 0 ? reachX : -reachX;
          s.x = chaser.x + -forwardZ * side + forwardX * along;
          s.z = chaser.z + forwardX * side + forwardZ * along;
          if (s.skip <= 0) s.skip = SKIP.time;
        }
      }

      if (s.penned && !s.leaving) {
        // Whatever pushed it, it stays inside the wall and behind the line of the gate.
        const px = s.x - PEN.x;
        const pz = s.z - PEN.z;
        const from = Math.hypot(px, pz);
        const room = PEN.radius - WALL_GAP;
        if (from > room) {
          s.x = PEN.x + (px / from) * room;
          s.z = PEN.z + (pz / from) * room;
        }
        s.x = Math.min(s.x, PEN.x + PEN.half - 1.1);
      } else {
        // The edge of the pasture: it turns along it.
        const mx = s.x - MEADOW.x;
        const mz = s.z - MEADOW.z;
        const from = Math.hypot(mx, mz);
        if (from > PASTURE) {
          const nx = mx / from;
          const nz = mz / from;
          s.x = MEADOW.x + nx * PASTURE;
          s.z = MEADOW.z + nz * PASTURE;
          const outward = s.vx * nx + s.vz * nz;
          if (outward > 0) {
            s.vx -= nx * outward;
            s.vz -= nz * outward;
          }
        }
        for (let k = 0; k < round.length; k++) {
          const ox = s.x - round[k][0];
          const oz = s.z - round[k][1];
          const near = Math.hypot(ox, oz);
          if (near >= round[k][2] || near < 1e-4) continue;
          const nx = ox / near;
          const nz = oz / near;
          s.x = round[k][0] + nx * round[k][2];
          s.z = round[k][1] + nz * round[k][2];
          const inward = s.vx * nx + s.vz * nz;
          if (inward < 0) {
            s.vx -= nx * inward;
            s.vz -= nz * inward;
          }
        }
        clearWalls(s);
        if (!s.penned && inPen(s.x, s.z)) {
          s.penned = true;
          s.place = penned;
          penned++;
          s.bolt = 0;
        }
      }

      // How it looks: which way it faces, its stride, its head.
      const speed = Math.hypot(s.vx, s.vz);
      let face = s.heading;
      if (speed > 0.3) face = Math.atan2(-s.vx, -s.vz);
      else if (gap < notice + 8 && !s.penned) face = Math.atan2(dx, dz);
      let turn = face - s.heading;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      const mostTurn = 7 * dt;
      s.heading += Math.min(mostTurn, Math.max(-mostTurn, turn));
      s.stride += (speed * dt) / 0.62;
      const down = speed < 0.2 && !watched && gap > notice + 8 ? 1 : 0;
      s.graze += Math.min(2.5 * dt, Math.max(-5 * dt, down - s.graze));
      if (s.skip > 0) s.skip -= dt;
    }
  }

  const pose: Pose = { x: 0, y: 0, z: 0, heading: 0, scale: 1, time: 0, phase: 0, stride: 0, pace: 0, spin: 0, act: ACT.tend, settle: 0, wave: 0, duck: 0, sink: 0, rise: 0 };

  function draw(elapsed: number): void {
    for (let i = 0; i < sheep.length; i++) {
      const s = sheep[i];
      pose.x = s.x;
      pose.z = s.z;
      pose.y = ctx.terrain.heightAt(s.x, s.z);
      pose.heading = s.heading;
      pose.scale = s.scale;
      pose.time = elapsed;
      pose.phase = s.phase;
      pose.stride = s.stride;
      pose.pace = Math.hypot(s.vx, s.vz) / 1.1;
      pose.settle = s.graze;
      pose.rise = s.skip > 0 ? Math.sin(Math.PI * (1 - s.skip / SKIP.time)) * SKIP.height : 0;
      herd.write(s.slot, pose);
    }
    herd.flush();
  }

  return {
    sheep,
    get penned() {
      return penned;
    },
    reset,
    release,
    step,
    draw,
    dispose() {
      for (const s of sheep) herd.give(s.slot);
    },
  };
}

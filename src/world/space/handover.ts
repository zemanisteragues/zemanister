/**
 * The hand-over between a world's ground and its globe, for the two things that leave a world:
 * a ship (`sink`) and a rover that flies itself (`above`).
 *
 * A SHIP NEVER MOVES while it climbs or lands: the physics cannot show a rover a floor that
 * moves at speed (no call refreshes its scene queries between steps), so the ship stands on
 * its pad and the WORLD leaves in the picture. `sink` moves the world's group, which is an
 * ordinary group at the scene root: down by the height the trip gives, and along the ground
 * until the world's middle is under the ship (between SPACE.centre.from metres up and
 * SPACE.centre.to of the swap height: the globe is fitted to the ground seen from over its
 * middle, and no pad stands there), and aside by whatever the helm steers. Where the group
 * stands off its own place is `SUNK` (contract/space.ts), for the bend's centre, the rig's
 * probes and the shaders that know a place of their world. Nothing solid moves: colliders, the
 * ground's lookups and the rover are where they were.
 *
 * A ROVER THAT FLIES ITSELF really climbs: `above` moves nothing (a ring apart: next) and goes
 * by the camera's own height over the world it is given.
 *
 * A RING (contract/ring.ts: a strip of land rolled up and driven on from inside) cannot be
 * left as a disc is. Sunk by the whole height of a climb, its far side, 240 m overhead, would
 * come down through the ship; and a rover that climbed straight up would rise through the
 * land overhead. So a craft leaves a ring by `ringAway`, ship and rover alike: it rises
 * RING.rise metres towards the axis, and for every metre more the ring draws away WESTWARD by
 * RING.out metres: the craft leaves through the open east face. Under a ship `sink` puts the
 * ring's group that far down (never further) and that far west, with the helm's steer on top,
 * and does not slide it to its middle: there is no globe under a ring to fit. Under a rover,
 * which climbs itself, `above` only draws the ring away west, by the ROVER's height (the lens
 * hangs some metres off it, and it is the rover that must clear the land). At the swap height
 * the ring stands RING.out x (that height less RING.rise) metres west, and globes.ts hangs
 * its body there. Every other world's arithmetic is what it was.
 *
 * WHAT BOTH DO, by that height h against the world's swap height hs (`swapHeight`):
 *   the world on show   `ctx.worlds.show(world)` below hs, `show(null)` at and above it. During
 *                       a trip nobody else calls `show`, and nobody writes a root's `visible`.
 *                       A ground that has gone stays gone until 2 m under hs, so that a rover
 *                       hovering at the line does not flicker between the two pictures, and
 *                       then until the glow drawn for its return is at its most.
 *   the look            the world's own below 0.2 hs, space from 0.8 hs, smoothly between
 *                       (`ctx.sky.setLook`). With no ground on show it is the space near the
 *                       world the rover is on: a carry changes that world in the first step of
 *                       a burn, and that is where the sun and the light change with it.
 *   the dressing        what the stream plants is drawn whole up to 60 m and not at all from
 *                       110 m (`ctx.stream.setShare`), a share at a time.
 *   the globes          globes.ts is told the world, the way, the blend and where the world
 *                       is drawn: it hangs the world's own sphere under its ground and takes
 *                       the sky's bodies over on the spot.
 *   the glow            veil.ts, at its most as ground and globe change places. Going up it is
 *                       drawn ahead (the time left to hs is reckoned from how fast h closes on
 *                       it), or at the change itself if nothing saw it coming. Coming down
 *                       the ground waits for it: a descent begins at hs itself, 2 m and so a
 *                       frame or two from the line, which is no time to draw it in, so the
 *                       ground comes back only once the glow has come up (0.12 s; the half
 *                       second of the dark dip with reduced motion) and never bare.
 *
 * `surge` is the sideways acceleration of the sunk world in the picture, from the second
 * difference of its slide, eased at 12 a second and held under 60 m/s²: what a rover aboard
 * is given a share of, so that what is seen and what is felt agree. It is reckoned only while
 * the ground shows: with none in the picture nothing is seen to slide, and it dies away.
 *
 * `STILL` lists worlds whose picture cannot be sunk (none, as planned: it is the fallback the
 * orchestrator sets from a check). Such a world's group is not moved and SUNK stays zero: it
 * is hidden 12 m up under the glow, its look going to space over those 12 m, and its globe
 * takes over from there. A still ring's globe is told, from the first frame, where a climb
 * to the swap height would have left the ring (RING.out x (that height less RING.rise)
 * metres west, RING.rise down), not the way there: told the way, its middle hangs over the
 * ship with the eye inside its sphere, where the sky draws no ring, and nothing of it would
 * be drawn for some 150 m of climb. Told its place, it comes in whole under the glow at
 * 12 m (globes.ts does not draw a ring's globe while its ground shows). Reckoned, not
 * driven. A ring listed there is not drawn away under a rover either, so no rover may fly
 * itself to or from it, and for a ring the fallback is three edits, not this list alone:
 * with it go `canFly(to, 'rover')` false to and from the ring (flight/index.ts) and, in
 * flight/solo.ts `cross`, no ring taken for a world passed (`retarget` asks nobody: Sink
 * held over a ring would make it the destination, and the rover would come down through
 * the land overhead).
 *
 * RULES. This module alone writes a world group's position (`position`, `updateMatrix()`,
 * `matrixWorldNeedsUpdate`: the root's own guard places its children the next time it is
 * drawn) and SUNK, and `close` restores both, the dressing's share and its own state. Where it
 * PLACES a ring that is rolled in the picture it also writes the three numbers of `ROLL` that
 * are SUNK's own (contract/ring.ts: `floor`, `slide`, `middle`), in the same call, so that the
 * rig, whose turn comes between the trip's and core/ring.ts's, keeps the lens by the ring as
 * THIS frame draws it (`roll`).
 * Nothing here throws on a height or
 * an offset that is no number: it counts as nought. Nothing is allocated per frame. It reads
 * `ctx.worlds`, `ctx.sky`, `ctx.stream` and `ctx.camera`, all there when the flight is made,
 * and, over a ring, `ctx.rover`, which is there by the time anything flies.
 * The numbers are the plan's; the 2 m of slack, the ground's wait for the glow and the surge's
 * easing are reckoned, not driven. The ring's two arms are reckoned, not driven: the ring's
 * way out has a corner at RING.rise (it stops sinking and begins to draw away in one frame),
 * which a rover aboard feels as one kick of the surge.
 *
 * DEBUG: `world`, `altitude`, `ground`, `blend`, `moved` and `share`, as
 * `window.__zemanister.systems.flight.debug.space`.
 */
import * as THREE from 'three';
import { WORLDS } from '../../config';
import { RING, ROLL, ringAway, ringLength } from '../../contract/ring';
import { SPACE, SUNK, swapHeight } from '../../contract/space';
import type { GameContext, WorldId } from '../../types';
import type { Globes } from './globes';
import type { Veil } from './veil';

/** Worlds whose picture cannot be sunk under a ship: see the header. */
const STILL: readonly WorldId[] = [];
/** The height at which such a world is hidden, metres. */
const STILL_SWAP = 12;
/** A ground that has gone is due back this far under the swap height, metres (and comes once the glow drawn for it is up: `shows`). */
const SLACK = 2;
/** The surge is eased at this rate, 1/s, and held under this, m/s². */
const SURGE_RATE = 12;
const SURGE_MOST = 60;

const { clamp, smoothstep } = THREE.MathUtils;

export interface Handover {
  /** Space.sink. */
  sink(world: WorldId, altitude: number, way: 'up' | 'down', offX?: number, offZ?: number): boolean;
  /** Space.above. */
  above(world: WorldId | null, way: 'up' | 'down'): boolean;
  /** Space.surge. */
  readonly surge: { x: number; z: number };
  /** Once a frame while a trip has the sky: the look of open space, the glow's timing, the surge. */
  update(dt: number): void;
  /** Every world's group at its own place, SUNK zero, the dressing whole, nothing remembered. */
  close(): void;
  /** The world last handed over (null: open space, or none yet), the height it was handed over at, whether its ground shows, and how far the look has gone to space. */
  readonly world: WorldId | null;
  readonly altitude: number;
  readonly ground: boolean;
  readonly blend: number;
  /** World groups that stand off their own place: 0 or 1. */
  readonly moved: number;
  /** The share of the dressing that is drawn. */
  readonly share: number;
}

export function makeHandover(ctx: GameContext, globes: Globes, veil: Veil): Handover {
  const surge = { x: 0, z: 0 };
  let world: WorldId | null = null;
  let altitude = 0;
  let ground = false;
  let blend = 0;
  /** The height at which `world`'s ground and globe change places. */
  let swap = 0;
  /** The world whose group stands off its own place. */
  let moved: WorldId | null = null;
  let share = 1;
  /** `sink` or `above` was called since the last update. */
  let live = false;
  /** No ground was on show at the last call: the look is open space's until the next one. */
  let open = false;
  /** The height at the update before this one, for how fast it closes on the swap; NaN: none. */
  let lastAltitude = NaN;
  /** The slide of a sunk world: where it is, where it was, how fast it went, and how many frames of it are known. */
  let slid = false;
  let slideX = 0;
  let slideZ = 0;
  let lastX = 0;
  let lastZ = 0;
  let speedX = 0;
  let speedZ = 0;
  let known = 0;
  /** How a craft stands to a ring it is leaving or coming down on (`ringAway`): written in place. */
  const away = { down: 0, west: 0 };

  /**
   * A ring that is rolled in the picture is told at once what it is sunk and slid by (the three of `ROLL` that
   * are SUNK's: see contract/ring.ts). core/ring.ts writes the roll once a frame, AFTER the rig's turn, and the
   * rig keeps the lens inside the ring's bore by it (core/camera.ts). In a ship's climb a ring sinks a third of a
   * metre a frame: by last frame's floor a lens above the axis stood, as drawn, a quarter of a metre further out
   * than RING.lens allows (driven: 119.1 m from the axis where 118.9 is the most), and by last frame's middle line
   * a lens that the ring had just drawn over would not be kept in at all (reckoned). The trip has its turn before
   * the rig's, so what is written here is what the rig reads. Only where the ring's group is PLACED (`place`): where
   * it is given back its own place (`restore`: its ground has just gone from the picture, or the trip is over)
   * the roll is left as core/ring.ts last wrote it, which takes it away at this frame's end. Told zeros there, the
   * rig would for that one frame keep the lens in the bore of a ring that stands 366 m off and is not drawn.
   */
  const roll = (): void => {
    if (!ROLL.active) return;
    ROLL.floor = SUNK[1];
    ROLL.slide = SUNK[2];
    ROLL.middle = WORLDS[RING.world].center[0] + SUNK[0];
  };

  const restore = (): void => {
    if (moved !== null) {
      const root = ctx.worlds.root(moved);
      root.position.set(0, 0, 0);
      root.updateMatrix();
      root.matrixWorldNeedsUpdate = true;
      moved = null;
    }
    SUNK[0] = 0;
    SUNK[1] = 0;
    SUNK[2] = 0;
  };

  const place = (id: WorldId, x: number, y: number, z: number): void => {
    if (moved !== null && moved !== id) restore();
    const root = ctx.worlds.root(id);
    root.position.set(x, y, z);
    // The root never updates its own matrix: this is what tells it, and its children, that it moved.
    root.updateMatrix();
    root.matrixWorldNeedsUpdate = true;
    moved = id;
    SUNK[0] = x;
    SUNK[1] = y;
    SUNK[2] = z;
    if (ringLength(WORLDS[id]) > 0) roll();
  };

  const show = (id: WorldId | null): void => {
    if (ctx.worlds.shown !== id) ctx.worlds.show(id);
  };

  /**
   * Does `id`'s ground show from `height`? A ground that shows goes at the swap height; one
   * that has gone is due back a little under it, and comes back under the glow: the glow is
   * drawn for it here, and the ground waits until it is at its most. (No glow in the table,
   * or one already on its way off: the ground comes back at once. Asked twice in a frame it
   * answers the same: the glow's clock runs after both.)
   */
  const shows = (id: WorldId, height: number, at: number): boolean => {
    const was = world === id ? ground : ctx.worlds.shown === id;
    if (was) return height < at;
    if (!(height < at - SLACK)) return false;
    veil.pulse();
    return !veil.rising;
  };

  const thin = (height: number): void => {
    const want = 1 - clamp((height - SPACE.thin[0]) / (SPACE.thin[1] - SPACE.thin[0]), 0, 1);
    if (want === share) return;
    share = want;
    ctx.stream.setShare(want);
  };

  /** The part both ways of leaving a world share, once the height and the place are known. Returns whether the ground shows. */
  const hand = (id: WorldId, way: 'up' | 'down', height: number, at: number, k: number, x: number, y: number, z: number): boolean => {
    const now = shows(id, height, at);
    // Ground and globe have just changed places: under the glow, if it is not up already.
    if (world === id && now !== ground) veil.pulse();
    show(now ? id : null);
    const t = now ? smoothstep(height / at, SPACE.blend[0], SPACE.blend[1]) : 1;
    if (now) ctx.sky.setLook(id, 'space', t);
    else ctx.sky.setLook('space');
    thin(height);
    globes.over(id, way, t, now, k, x, y, z);
    if (world !== id) known = 0;
    world = id;
    altitude = height;
    ground = now;
    blend = t;
    swap = at;
    open = !now;
    live = true;
    return now;
  };

  return {
    sink(id, height, way, offX = 0, offZ = 0) {
      const def = WORLDS[id];
      const still = STILL.includes(id);
      const full = swapHeight(def.radius);
      const at = still ? STILL_SWAP : full;
      const h = Number.isFinite(height) ? Math.max(0, height) : 0;
      // The slide: by the pad's place from the world's middle, so that the middle comes under the ship; and by the helm's steer.
      const centred = smoothstep(h, SPACE.centre.from, SPACE.centre.to * full);
      let x = (def.pad.x - def.center[0]) * centred + (Number.isFinite(offX) ? offX : 0);
      let y = -h;
      let z = (def.pad.z - def.center[1]) * centred + (Number.isFinite(offZ) ? offZ : 0);
      if (ringLength(def) > 0) {
        // A ring: down by RING.rise at the most, then away westward; the helm's steer on top, and no slide to its middle (see the header). A still ring does not draw away: its globe is told where a climb to the swap height would have left it, from the first frame.
        ringAway(still ? full : h, away);
        x = (Number.isFinite(offX) ? offX : 0) - away.west;
        y = 0 - away.down;
        z = Number.isFinite(offZ) ? offZ : 0;
      }
      // Before `hand` asks what shows: the group is where this frame's picture has it, or back at its own place.
      if (!still && shows(id, h, at)) place(id, x, y, z);
      else restore();
      // The globe is told where the world is drawn whether its group is there or not: its sphere goes on sinking.
      const now = hand(id, way, h, at, 1, x, y, z);
      slideX = x;
      slideZ = z;
      // Felt only while the ground is in the picture: an offset that begins where none shows (the helm's, at the start of a landing) is no surge.
      slid = now;
      return now;
    },

    above(id, way) {
      const y = ctx.camera.position.y;
      const h = Number.isFinite(y) ? Math.max(0, y) : 0;
      if (id !== null && ringLength(WORLDS[id]) > 0 && !STILL.includes(id)) {
        // A ring: the rover climbs itself, so nothing sinks; the ring only draws away westward, by the ROVER's own height (see the header).
        const at = swapHeight(WORLDS[id].radius);
        const up = ctx.rover?.position.y;
        ringAway(up !== undefined && Number.isFinite(up) ? up : 0, away);
        const x = 0 - away.west;
        // As in `sink`: the group is where this frame's picture has it, or back at its own place, before `hand` asks what shows.
        if (shows(id, h, at)) place(id, x, 0, 0);
        else restore();
        return hand(id, way, h, at, 1 - smoothstep(h, at, SPACE.floor), x, 0, 0);
      }
      restore();
      if (id === null) {
        if (world !== null && ground) veil.pulse();
        show(null);
        ctx.sky.setLook('space');
        globes.over(null, way, 1, false, 0, 0, 0, 0);
        world = null;
        altitude = h;
        ground = false;
        blend = 1;
        open = true;
        live = true;
        return false;
      }
      const at = swapHeight(WORLDS[id].radius);
      // Its own sphere is the globe that hangs under its ground from the swap height down, whatever the field eases it by, and the field's own from the floor up.
      return hand(id, way, h, at, 1 - smoothstep(h, at, SPACE.floor), 0, 0, 0);
    },

    surge,

    update(dt) {
      if (!live) {
        // Nobody is handing a world over. In open space the look is the space near the world the rover is on, which a carry changes under it.
        if (open) ctx.sky.setLook('space');
        lastAltitude = NaN;
      } else if (world === null || !(dt > 0)) {
        lastAltitude = NaN;
      } else {
        if (lastAltitude === lastAltitude) {
          // How fast the height closes on the change, and whether what is left of the way is what the glow takes to come up.
          const closing = (ground ? altitude - lastAltitude : lastAltitude - altitude) / dt;
          const left = ground ? swap - altitude : altitude - (swap - SLACK);
          if (closing > 0 && left >= 0 && left <= closing * veil.lead) veil.pulse();
        }
        lastAltitude = altitude;
      }

      if (slid && dt > 0) {
        if (known > 0) {
          const vx = (slideX - lastX) / dt;
          const vz = (slideZ - lastZ) / dt;
          if (known > 1) {
            const by = 1 - Math.exp(-SURGE_RATE * dt);
            surge.x += (clamp((vx - speedX) / dt, -SURGE_MOST, SURGE_MOST) - surge.x) * by;
            surge.z += (clamp((vz - speedZ) / dt, -SURGE_MOST, SURGE_MOST) - surge.z) * by;
          }
          speedX = vx;
          speedZ = vz;
        }
        lastX = slideX;
        lastZ = slideZ;
        if (known < 2) known++;
      } else {
        // No sunk world's ground is in the picture: nothing is seen to slide, and what was felt dies away.
        known = 0;
        const by = 1 - Math.exp(-SURGE_RATE * Math.max(0, dt));
        surge.x -= surge.x * by;
        surge.z -= surge.z * by;
      }
      live = false;
      slid = false;
    },

    close() {
      restore();
      world = null;
      altitude = 0;
      ground = false;
      blend = 0;
      swap = 0;
      live = false;
      open = false;
      lastAltitude = NaN;
      slid = false;
      known = 0;
      surge.x = 0;
      surge.z = 0;
      // Last, so that nothing above waits on it: the dressing whole again.
      share = 1;
      ctx.stream.setShare(1);
    },

    get world() {
      return world;
    },
    get altitude() {
      return altitude;
    },
    get ground() {
      return ground;
    },
    get blend() {
      return blend;
    },
    get moved() {
      // (A group that is placed at no offset at all, on the pad before lift-off, has not moved.)
      return moved !== null && (SUNK[0] !== 0 || SUNK[1] !== 0 || SUNK[2] !== 0) ? 1 : 0;
    },
    get share() {
      return share;
    },
  };
}

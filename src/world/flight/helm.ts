/**
 * The helm: what the visitor has while they hold a ship's controls. The pace of the trip's
 * clock, a landing (and a climb) to fly against a drift, the pad guide that brings every
 * landing in whatever the stick does, the mark a flown landing earns, and the two views.
 *
 * WHY. There is no Skip: the way to hurry is to hold thrust, and at a ship's helm thrust runs
 * the trip's clock. And a helm that only hurries is an empty one, so taking it gives a landing
 * to fly: the ship drifts off its line, is steered back and braked, and is marked for how
 * near and how soft. Left alone, at the helm or not, the ship still lands on the pad's centre.
 *
 * WHAT IT DOES.
 *  - TAKING IT holds the rover on the helm pad (`setHeld`) and says so ('flight:helm', with
 *    what the controls do on this leg: 'up', 'down', 'space'). Letting go releases both.
 *  - THE PACE: `1 + (plan.pace - 1) x (boost ? 1 : thrust)`, or `1 - 0.5 x (brake ? 1 :
 *    reverse)`, eased 3 a second. A control that was down as the helm was taken counts once
 *    it has been let go. 1 while the helm is not held and on a leg the helm may not pace.
 *  - THE DRIFT, only while the helm is held, a world is on show under the ship and the ship
 *    is above 60 m: the picture is pushed off the pad's axis at 1.6 m/s on that world's
 *    bearing (seeded by the world; Neptune's is its gale's, to the south). A landing that
 *    begins with the helm held begins 8 to 14 m off, down that bearing.
 *  - THE STEER slides the world against it: 8 m/s, reached at 2.2 a second, to the side the
 *    picture shows (the lens's own left and right), never further off the axis than
 *    `4 + 16 smoothstep(height, 50, 110)` m: 4 m at most below 50 m, where the lander stands
 *    between a tower and a crane. The flames lean against the slide, 8 degrees at most
 *    (`Ship.setLean`: drawn only, the hull never leans; not at all with reduced motion).
 *  - THE PAD GUIDE, in a landing, from 60 m down: the offset decays at `0.15 + 2.6 smooth(1 -
 *    h / 60)` a second whatever the stick does, and what is left is scaled away below 6 m, so
 *    the ship is exactly on the pad at the ground. Its picture: two rings, one on the pad and
 *    one under the ship, one mesh of the kit's additive material, drawn only then. A CLIMB
 *    HAS NO GUIDE (there is no pad to miss): the steer has its whole reach from the pad up,
 *    and the offset is scaled in over the first 6 m as a landing's is scaled away over its
 *    last 6, so a ship on its feet does not slide. (The guide was on in a climb as well: at
 *    10 m up it took 2.6 of the offset a second, a full stick held 2.7 m of its 4, and the
 *    rings showed with no word for them.)
 *    Not at the helm, the ship flies the axis: what offset there is goes at 2 a second.
 *  - THE MARK, for a landing that was flown: the helm held 3 s or more above 60 m, held as
 *    the ship came through 60 m and still held at the ground (let go, the ship flies itself
 *    and earns none). It is the offset as the ship came through 60 m ("Dead centre" up to
 *    1.5 m, "On the beam" up to 5, else "Wide") with the speed at the ground, which is
 *    GROUND_SPEED times the pace then ("soft" up to 1.6 m/s, "firm" up to 2.6, "hard" above).
 *    The offset is read before the reach holds it and counts as no more than the reach at
 *    60 m itself (5.2 m): hands off, the drift has run into the reach by then, and the mark
 *    is "Wide" whichever frame crossed the line.
 *  - TWO VIEWS, and the visitor's zoom chooses. Zoomed out (the view it opens on): the view
 *    turns round the ship from outside (`CameraApi.setSubject`: the ship's own body left out
 *    of the lens's probe, `offset` kept equal to SUNK so that the ground the lens avoids is
 *    the ground in the picture; with no world on show and the ship still on a pad, its height
 *    is the trip's altitude instead, so that the lens is not kept out of a ground and solids
 *    that are not drawn, and plain SUNK again once the ship is truly up at the dock, where the
 *    other ship is probed where it stands). Zoomed all the way in (`rig.zoom` at 0.62 or
 *    under; back out above 0.7) the subject is let go over 0.9 s and the chase view of the
 *    held rover has it: the bridge, through the glass. The outside view rests square to the
 *    drift, so the drift is a slide to one side of the picture and the stick's left and right
 *    answer it; its resting pitch follows the leg (a hint: a drag wins).
 *    AND A PRESS OF HOP, OR OF THE VIEW KEY, goes to the other view, on every device: a pad
 *    has no zoom and a keyboard may have no wheel, and the held rover has no use for either
 *    control (it neither hops nor rises while held, and the rig leaves the view key to the
 *    helm: core/camera.ts `viewKey`). The zoom chooses when it CROSSES its line, not by where
 *    it stands, so the view a press chose stays until the zoom next crosses. A press is the
 *    control found down that was up a frame ago, or an 'action:hop' or an 'action:view' heard
 *    since (a click on the touch button holds nothing down); one held as the helm was taken
 *    is no press.
 *
 * RULES. Nothing of the rover, the rig or the input is touched in the factory's body (it
 * listens for 'action:hop' and 'action:view' from there, and stops in `dispose`). The rings'
 * mesh is built on first use; its vertices are rewritten in place. One 'flight:helm' payload and one rest,
 * reused; nothing is allocated per frame. `HELM_VIEW` is the view the helm opens on: 'inside'
 * never sets a subject (what is left if the rig's `setSubject` fails its checks: one
 * constant). Reckoned, not driven: every number here.
 *
 * DEBUG: `landing { drift, off, speed, mark }` and `state.pace`, `state.helm` of the flight's
 * (`window.__zemanister.systems.flight.debug`); `picture.offX`, `picture.offZ` are the offset
 * as the picture has it.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { LANDER, LINER, PALETTE, ROCKET, WORLDS } from '../../config';
import { SUNK } from '../../contract/space';
import type { GameContext, GameEvents, Ship, WorldId } from '../../types';
import { holo } from '../materials';
import type { Aboard } from './aboard';
import { GROUND_SPEED, lerp, smooth, smoothstep, type Plan } from './plan';
import type { Landing } from './store';

/** The view the helm opens on. 'inside': the helm is flown from the bridge and no subject is ever set. */
export const HELM_VIEW: 'outside' | 'inside' = 'outside';

const DEG = Math.PI / 180;
/** The pace: how far the brake slows the clock, and how quickly the pace comes to what is asked, 1/s. */
const PACE = { slow: 0.5, ease: 3 } as const;
/** The drift: m/s, above this height; and how far off a landing begins with the helm held. */
const DRIFT = { speed: 1.6, above: 60, from: 8, span: 6 } as const;
/** The steer: m/s at full stick, how quickly it is reached (1/s), and the reach off the axis (`near` below `from` m, `near + far` from `to` m up). */
const STEER = { speed: 8, rate: 2.2, near: 4, far: 16, from: 50, to: 110 } as const;
/** The pad guide, a landing's: from this height down, its two rates (1/s); the height below which what is left of an offset is scaled away (in a climb as in a landing); and how fast a ship nobody steers comes to the axis. */
const GUIDE = { below: 60, base: 0.15, gain: 2.6, scale: 6, axis: 2 } as const;
/** The flames' lean: the most, radians (8 degrees), and how quickly it follows the slide, 1/s. */
const LEAN = { max: 0.14, ease: 4 } as const;
/** The mark: seconds the helm must have been held above DRIFT.above, the two offsets and the two speeds that part the names. */
const MARK = { held: 3, centre: 1.5, beam: 5, soft: 1.6, firm: 2.6 } as const;
/** The steer's reach at the height the mark's offset is taken (5.2 m): the most that offset counts as. */
const MARK_REACH = STEER.near + STEER.far * smoothstep(DRIFT.above, STEER.from, STEER.to);
/** The visitor's zoom at which the view goes inside, and comes back out. */
const ZOOM = { in: 0.62, out: 0.7 } as const;
/** Seconds the view takes to turn to the ship, and between the two views. */
const TAKE = { blend: 1.1 } as const;
const SWITCH = { blend: 0.9 } as const;
/** The outside view's resting pitch, degrees: on the pad, climbing (to 0.8 of the swap height), in space, landing above and below 30 m. */
const REST = { pad: 8, climb: 25, space: -22, high: 30, low: 14, lowBelow: 30, easeFrom: 0.8 } as const;
/** The guide's two rings: the one on the pad, and how far outside the hull the one under the ship lies; their width; the segments of each. */
const RINGS = { pad: 8.6, clear: 0.6, width: 0.4, segments: 48, lift: 0.08, opacity: 0.5 } as const;
/** How much shorter the flames are drawn when the ship drops faster, and longer when it brakes; and the same going up, the other way. */
const FLAME = { drop: 0.35, brake: 0.3, burn: 0.2 } as const;

/** A world's own wind, as the bearing the drift goes: Neptune's gale blows from the north. */
const WIND: Partial<Record<WorldId, number>> = { neptune: 180 };

const OFF_NAMES = ['Dead centre', 'On the beam', 'Wide'] as const;
const SPEED_NAMES = ['soft', 'firm', 'hard'] as const;
/** Every mark there is, made once: by how near (0 … 2) and how soft (0 … 2). */
const MARKS: readonly (readonly string[])[] = OFF_NAMES.map((off, i) =>
  SPEED_NAMES.map((speed) => (i < 2 ? `${off}, ${speed}` : `${off}, ${speed}: the pad guide brought it in`)),
);

/** Two numbers 0 … 1 from a world's seed: the same on every visit. */
function seeded(world: WorldId, salt: number): number {
  let h = (WORLDS[world].seed ^ (salt * 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The bearing a world's drift goes, degrees clockwise from north. */
function driftBearing(world: WorldId): number {
  return WIND[world] ?? seeded(world, 1) * 360;
}

/** What the trip tells the helm every frame. */
export interface HelmFrame {
  ship: Ship;
  /** The world the picture is over. */
  world: WorldId;
  leg: 'up' | 'down' | 'space';
  /** The helm may run this leg's clock (plan.ts `paced`), and nothing is being waited for. */
  paced: boolean;
  /** A world is on show under a ship that climbs or lands: the picture can be slid. */
  sliding: boolean;
  /** Metres the world has sunk under the ship: 0 on the pad, the swap height in open space. */
  altitude: number;
  hs: number;
  plan: Plan;
}

/** What a flown landing earned. */
export interface HelmMark {
  landing: Landing;
  mark: string;
  hard: boolean;
}

export interface HelmDebug {
  readonly drift: number;
  readonly off: number;
  readonly speed: number;
  readonly mark: string;
}

export interface Helm {
  readonly active: boolean;
  /** How fast the trip's clock runs. */
  readonly pace: number;
  /** The picture's offset from the pad's axis as `Space.sink` is to have it, metres. */
  readonly offX: number;
  readonly offZ: number;
  /** The pad guide is on and drawn. */
  readonly guiding: boolean;
  /** How long the flames are drawn against what the engines give: shorter when the ship drops faster, longer when it brakes. */
  readonly flame: number;
  /** The visitor takes the controls of `ship`, over `world`. */
  take(ship: Ship, world: WorldId, leg: 'up' | 'down' | 'space'): void;
  /** The visitor lets go, or the trip lets go for them. */
  release(): void;
  /** One frame of a trip, held or not. */
  update(dt: number, frame: HelmFrame): void;
  /** A landing begins over `world`: held, the ship begins it off the axis. */
  beginLanding(world: WorldId): void;
  /** The ship is down: what the landing earned, or null if it was not flown. */
  endLanding(): HelmMark | null;
  /** No trip any more: the offset, the pace and the guide are put away. */
  reset(): void;
  readonly debug: HelmDebug;
  dispose(): void;
}

export function makeHelm(ctx: GameContext, aboard: Aboard): Helm {
  let active = false;
  let ship: Ship | null = null;
  let leg: 'up' | 'down' | 'space' = 'up';
  const said: GameEvents['flight:helm'] = { active: false, leg: 'up' };

  let pace = 1;
  /** Thrust and brake were down as the helm was taken: each counts once it has been let go. */
  let carriedAhead = false;
  let carriedBack = false;

  /** The picture's offset from the pad's axis, metres; how fast the steer slides it; the way the drift goes; this frame's slide. */
  let offX = 0;
  let offZ = 0;
  let steerVel = 0;
  let driftX = 0;
  let driftZ = 0;
  let drifting = false;
  let slideX = 0;
  let slideZ = 0;
  let leanX = 0;
  let leanZ = 0;
  /** What is left of the offset once the last metres have scaled it away. */
  let scale = 1;
  let flame = 1;

  /** A landing: it is on; seconds the helm has been held above the drift's height; the offset as the ship came through it (-1: not yet); the height a frame ago. */
  let landing = false;
  let heldHigh = 0;
  let offAt = -1;
  let lastHeight = Infinity;
  let speedNow = 0;
  let mark = '';

  /** The outside view: it is on; the point it turns round; the rest it was last given. */
  let outside = false;
  /** Which view the visitor's zoom last asked for (true: the outside one): only a change of it chooses, so that a press of Hop stands. */
  let zoomSaid = true;
  /** Hop was down a frame ago; and an 'action:hop' or an 'action:view' has been heard, helm in hand, since the last frame. */
  let hopWas = false;
  let hopHeard = false;
  let middle = 0;
  const subject: {
    position: THREE.Vector3;
    heading: number;
    distance: number;
    drop: number;
    body: RAPIER.RigidBody | null;
    offset: { x: number; y: number; z: number };
  } = { position: new THREE.Vector3(), heading: 0, distance: 1, drop: 0, body: null, offset: { x: 0, y: 0, z: 0 } };
  const rest = { pitch: 0 };
  let restAt = NaN;

  /** The guide's rings: one mesh, its unit circle, and the radius of the ring under the ship. */
  let rings: THREE.Mesh | null = null;
  let guiding = false;
  let underRadius = 0;
  const circle = new Float32Array((RINGS.segments + 1) * 2);
  for (let i = 0; i <= RINGS.segments; i++) {
    const a = (i / RINGS.segments) * Math.PI * 2;
    circle[i * 2] = Math.cos(a);
    circle[i * 2 + 1] = Math.sin(a);
  }

  const say = (): void => {
    said.active = active;
    said.leg = leg;
    ctx.events.emit('flight:helm', said);
  };

  /** The way a world's drift goes, and the outside view's rest square to it (the drift is then a slide to the picture's right). */
  const face = (world: WorldId): void => {
    const bearing = driftBearing(world) * DEG;
    driftX = Math.sin(bearing);
    driftZ = -Math.cos(bearing);
    subject.heading = Math.PI / 2 - bearing;
  };

  /** The outside view's resting pitch for this frame, whole degrees. */
  const restPitch = (frame: HelmFrame): number => {
    if (frame.leg === 'space') return REST.space;
    if (frame.leg === 'down') return frame.altitude > REST.lowBelow ? REST.high : REST.low;
    if (frame.altitude <= 0) return REST.pad;
    // Climbing: from above, looking down past the ship at the world falling away; then level with it through the swap.
    return Math.round(lerp(REST.climb, REST.space, smooth((frame.altitude / frame.hs - REST.easeFrom) / (1 - REST.easeFrom))));
  };

  const buildRings = (): THREE.Mesh => {
    const count = (RINGS.segments + 1) * 2;
    const geometry = new THREE.BufferGeometry();
    const positions = new THREE.BufferAttribute(new Float32Array(count * 2 * 3), 3);
    positions.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', positions);
    const index: number[] = [];
    for (let ring = 0; ring < 2; ring++) {
      const base = ring * count;
      for (let i = 0; i < RINGS.segments; i++) {
        const a = base + i * 2;
        index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, holo(PALETTE.accent2, RINGS.opacity));
    mesh.name = 'flight-pad-guide';
    // Rewritten every frame in scene coordinates: no bound would be right.
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.visible = false;
    ctx.scene.add(mesh);
    return mesh;
  };

  /** One ring of the guide, flat, round (x, z) at height y. */
  const writeRing = (positions: THREE.BufferAttribute, ring: number, x: number, y: number, z: number, inner: number): void => {
    const base = ring * (RINGS.segments + 1) * 2;
    const outer = inner + RINGS.width;
    for (let i = 0; i <= RINGS.segments; i++) {
      const c = circle[i * 2];
      const s = circle[i * 2 + 1];
      positions.setXYZ(base + i * 2, x + c * inner, y, z + s * inner);
      positions.setXYZ(base + i * 2 + 1, x + c * outer, y, z + s * outer);
    }
  };

  const hideRings = (): void => {
    guiding = false;
    if (rings) rings.visible = false;
  };

  const release = (): void => {
    if (!active) return;
    active = false;
    ctx.rover?.setHeld(false);
    if (outside) {
      outside = false;
      ctx.cameraRig?.setSubject(null, SWITCH);
    }
    hopHeard = false;
    // The room's rest is the view's again.
    aboard.placed();
    ship?.setLean(0, 0);
    leanX = leanZ = 0;
    hideRings();
    say();
  };

  // Hop, helm in hand, is the way between the two views (see TWO VIEWS): the press itself, for one that holds nothing down.
  const offHop = ctx.events.on('action:hop', () => {
    if (active) hopHeard = true;
  });
  // The view key (V, a pad's d-pad up), helm in hand, is the same press: the rig leaves it to the helm (core/camera.ts `viewKey`).
  const offView = ctx.events.on('action:view', () => {
    if (active) hopHeard = true;
  });

  return {
    get active() {
      return active;
    },
    get pace() {
      return pace;
    },
    get offX() {
      return offX * scale;
    },
    get offZ() {
      return offZ * scale;
    },
    get guiding() {
      return guiding;
    },
    get flame() {
      return flame;
    },

    take(target, world, now) {
      const rover = ctx.rover;
      if (active || !rover) return;
      active = true;
      ship = target;
      leg = now;
      rover.setHeld(true);
      const input = ctx.input?.state;
      carriedAhead = input !== undefined && (input.boost || input.throttle > 0);
      carriedBack = input !== undefined && (input.brake || input.throttle < 0);
      steerVel = 0;
      face(world);
      const lander = target.id === 'lander';
      middle = lander ? LANDER.subject.middle : LINER.subject.middle;
      subject.distance = lander ? LANDER.subject.distance : LINER.subject.distance;
      subject.body = target.body;
      subject.position.set(target.position.x, target.position.y + middle, target.position.z);
      restAt = NaN;
      const rig = ctx.cameraRig;
      outside = HELM_VIEW === 'outside' && rig !== undefined && rig.zoom > ZOOM.in;
      zoomSaid = rig === undefined || rig.zoom > ZOOM.in;
      // (Hop held as the helm is taken is no press.)
      hopWas = input !== undefined && input.hop;
      hopHeard = false;
      if (outside) rig.setSubject(subject, TAKE);
      underRadius = (lander ? ROCKET.radius : LINER.radius) + RINGS.clear;
      say();
    },

    release,

    update(dt, frame) {
      // The pace: thrust hurries, the brake eases; one that was down as the helm was taken counts once let go.
      const input = ctx.input?.state;
      let ahead = 0;
      let back = 0;
      if (active && input) {
        ahead = input.boost ? 1 : Math.max(0, input.throttle);
        back = input.brake ? 1 : Math.max(0, -input.throttle);
        if (ahead === 0) carriedAhead = false;
        if (back === 0) carriedBack = false;
        if (carriedAhead) ahead = 0;
        if (carriedBack) back = 0;
      }
      const want = active && frame.paced ? (ahead > 0 ? 1 + (frame.plan.pace - 1) * ahead : 1 - PACE.slow * back) : 1;
      pace += (want - pace) * (1 - Math.exp(-PACE.ease * dt));
      const hurry = (pace - 1) / (frame.plan.pace - 1);
      flame =
        frame.leg === 'down'
          ? pace > 1
            ? 1 - FLAME.drop * hurry
            : 1 + (FLAME.brake * (1 - pace)) / PACE.slow
          : frame.leg === 'up'
            ? pace > 1
              ? 1 + FLAME.burn * hurry
              : 1 - (FLAME.burn * (1 - pace)) / PACE.slow
            : 1;

      if (active && frame.leg !== leg) {
        leg = frame.leg;
        say();
      }

      // The slide: the drift, the steer against it, the guide and the reach.
      const h = frame.altitude;
      slideX = slideZ = 0;
      drifting = false;
      if (frame.sliding) {
        if (active) {
          if (h > DRIFT.above) {
            drifting = true;
            slideX += driftX * DRIFT.speed;
            slideZ += driftZ * DRIFT.speed;
            if (landing) heldHigh += dt;
          }
          steerVel += ((input ? input.steer : 0) * STEER.speed - steerVel) * (1 - Math.exp(-STEER.rate * dt));
          // To the side the picture shows: the lens's own right is (cos yaw, -sin yaw) on the ground.
          const yaw = ctx.cameraRig?.yaw ?? 0;
          slideX += Math.cos(yaw) * steerVel;
          slideZ -= Math.sin(yaw) * steerVel;
        } else {
          steerVel = 0;
        }
        offX += slideX * dt;
        offZ += slideZ * dt;
        // The pad guide is a landing's: a climb has no pad to miss, and the steer keeps its reach from the pad up.
        const guide = active ? (frame.leg === 'down' && h < GUIDE.below ? GUIDE.base + GUIDE.gain * smooth(1 - h / GUIDE.below) : 0) : GUIDE.axis;
        if (guide > 0) {
          const keep = Math.exp(-guide * dt);
          offX *= keep;
          offZ *= keep;
        }
        const reach = STEER.near + STEER.far * smoothstep(h, STEER.from, STEER.to);
        const off = Math.hypot(offX, offZ);
        if (off > reach) {
          offX *= reach / off;
          offZ *= reach / off;
        }
        scale = smooth(h / GUIDE.scale);
        // The offset as the ship comes down through the drift's height, helm in hand, is what the mark goes by: as it
        // was before the reach held it, and no more than the reach at that height, so that it does not go by how far
        // under the line this frame happens to land.
        if (active && landing && lastHeight >= DRIFT.above && h < DRIFT.above) offAt = Math.min(off, MARK_REACH);
        lastHeight = h;
      } else {
        // (A landing that begins off the axis keeps that offset until its ground shows: the first frames of it have none to slide.)
        if (!(landing && frame.leg === 'down')) offX = offZ = 0;
        steerVel = 0;
        scale = 1;
        lastHeight = Infinity;
      }
      speedNow = frame.leg === 'down' && frame.sliding ? GROUND_SPEED * pace : 0;

      // The flames lean against the slide (not with reduced motion).
      const lean = active && frame.sliding && !frame.plan.calm ? LEAN.max / STEER.speed : 0;
      const ease = 1 - Math.exp(-LEAN.ease * dt);
      leanX += (Math.max(-LEAN.max, Math.min(LEAN.max, slideZ * lean)) - leanX) * ease;
      leanZ += (Math.max(-LEAN.max, Math.min(LEAN.max, -slideX * lean)) - leanZ) * ease;
      if (active || Math.abs(leanX) + Math.abs(leanZ) > 1e-4) frame.ship.setLean(leanX, leanZ);

      // The two views: the visitor's zoom chooses as it crosses its line, and a press of Hop goes to the other one
      // (a pad has no zoom, a keyboard may have no wheel; the held rover has no use for the control). And the outside
      // view's point, offset and rest.
      const rig = ctx.cameraRig;
      const hop = input !== undefined && input.hop;
      const pressed = active && (hopHeard || (hop && !hopWas));
      hopHeard = false;
      hopWas = hop;
      if (active && rig) {
        const zoom = rig.zoom;
        /** The view asked for this frame: the one that is on, unless the zoom has crossed its line or Hop was pressed. */
        let wanted = outside;
        const zoomedOut = zoomSaid ? zoom > ZOOM.in : zoom > ZOOM.out;
        if (zoomedOut !== zoomSaid) {
          zoomSaid = zoomedOut;
          wanted = zoomedOut;
        }
        if (pressed) wanted = !outside;
        if (HELM_VIEW !== 'outside') wanted = false;
        if (outside && !wanted) {
          outside = false;
          rig.setSubject(null, SWITCH);
          aboard.placed();
        } else if (!outside && wanted) {
          outside = true;
          restAt = NaN;
          rig.setSubject(subject, SWITCH);
        }
        if (outside) {
          const at = frame.ship.position;
          subject.position.set(at.x, at.y + middle, at.z);
          subject.offset.x = SUNK[0];
          // Past the swap height no world is on show and SUNK is zero, but the ship still stands on a pad, among a
          // ground and solids nobody sees: the lens is placed as far above them as the trip has the ship. Not once the
          // ship has been carried up to the dock: there it truly is where it is drawn, and so is the other ship.
          subject.offset.y = ctx.worlds.shown === null && at.y < 1 ? -frame.altitude : SUNK[1];
          subject.offset.z = SUNK[2];
          const pitch = restPitch(frame);
          if (pitch !== restAt) {
            restAt = pitch;
            rest.pitch = pitch * DEG;
            rig.setRest(rest);
          }
        }
      }

      // The pad guide's picture, in a landing: a ring on the pad as it is drawn, and one under the ship.
      if (active && frame.sliding && frame.leg === 'down' && h < GUIDE.below && h > 0) {
        rings ??= buildRings();
        const pad = ROCKET.pads[frame.world];
        const positions = rings.geometry.getAttribute('position') as THREE.BufferAttribute;
        const y = SUNK[1] + RINGS.lift;
        writeRing(positions, 0, pad.x + SUNK[0], y, pad.z + SUNK[2], RINGS.pad);
        writeRing(positions, 1, frame.ship.position.x, y, frame.ship.position.z, underRadius);
        positions.needsUpdate = true;
        rings.visible = true;
        guiding = true;
      } else {
        hideRings();
      }
    },

    beginLanding(world) {
      landing = true;
      heldHigh = 0;
      offAt = -1;
      lastHeight = Infinity;
      face(world);
      if (active) {
        // Held from the start: the ship comes in off its line, down the drift.
        const off = DRIFT.from + DRIFT.span * seeded(world, 2);
        offX = driftX * off;
        offZ = driftZ * off;
      } else {
        offX = offZ = 0;
      }
    },

    endLanding() {
      if (!landing) return null;
      landing = false;
      // Flown to the ground: a helm let go on the way down has left the landing to the ship. (The trip asks before it lets the helm go.)
      if (!active || heldHigh < MARK.held || offAt < 0) return null;
      const speed = GROUND_SPEED * pace;
      const near = offAt <= MARK.centre ? 0 : offAt <= MARK.beam ? 1 : 2;
      const soft = speed <= MARK.soft ? 0 : speed <= MARK.firm ? 1 : 2;
      mark = MARKS[near][soft];
      return { landing: { off: offAt, speed }, mark, hard: soft === 2 };
    },

    reset() {
      landing = false;
      pace = 1;
      flame = 1;
      offX = offZ = steerVel = 0;
      scale = 1;
      speedNow = 0;
      hideRings();
    },

    debug: {
      get drift() {
        return drifting ? DRIFT.speed : 0;
      },
      get off() {
        return Math.hypot(offX, offZ);
      },
      get speed() {
        return speedNow;
      },
      get mark() {
        return mark;
      },
    },

    dispose() {
      release();
      offHop();
      offView();
      if (rings) {
        rings.removeFromParent();
        rings.geometry.dispose();
        rings = null;
      }
    },
  };
}

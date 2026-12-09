/**
 * The camera rig. Three modes hand over to one another:
 *
 *   establish  slow, wide orbit arc south of the pad — the backdrop for the start screen
 *   intro      sweep from that view down into the chase position (playIntro)
 *   chase      lazy follow camera behind the rover, with drag-to-orbit and zoom
 *
 * plus a scripted view for cinematics (setScripted: whoever directs moves the shot, the rig
 * only looks through it) and two test overrides (pinned orbit, free view) that bypass every
 * bit of smoothing.
 *
 * Every mode describes its view as an orbit around a pivot (see OrbitView), so blending
 * between them is a matter of blending a handful of numbers. A scripted view is a bare pose,
 * so the hand-over to and from it blends the camera's position and orientation instead.
 */
import * as THREE from 'three';
import { CONFIG, zoneById } from '../config';
import type {
  CameraShot,
  CameraSystem,
  GameContext,
  Interactable,
  RoverSystem,
  TerrainSystem,
  Vec3Like,
  WorldId,
} from '../types';
import { createOcclusionProbe } from './camera/occlusion';
import { createOrbitInput, type OrbitDelta } from './camera/orbit-input';
import { createShake } from './camera/shake';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ tuning */
/* Angles in radians, distances in metres, rates in 1/s (exponential damping). */

/** Orbit distance at rest and the extra metres added by the time the rover reaches FAST_SPEED. */
const DISTANCE = 13;
const SPEED_DISTANCE = 3.5;
const FAST_SPEED = 20;
/**
 * Elevation of the camera about the pivot: low, so the horizon and the rim stay in frame.
 * Seen from the rover itself (the pivot floats above it) these come out at roughly 19 to 25 degrees.
 */
const PITCH = 17 * DEG;
const PITCH_ZOOMED_IN = 15.5 * DEG;
const PITCH_ZOOMED_OUT = 24 * DEG;
const PITCH_MIN = 3 * DEG;
const PITCH_MAX = 72 * DEG;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.3;
/** The orbit pivots at roof height, so a camera pulled in by a wall ends above the chassis, not inside it. */
const PIVOT_LIFT = 0.5;
/**
 * How far below the centre of the frame the pivot sits, as a fraction of the vertical field of
 * view. This is what keeps the horizon in shot: the camera looks over the rover, not at it.
 */
const FRAME_DROP = 0.215;
/** Tall screens have room to spare above and touch controls along the bottom: sit the rover higher. */
const FRAME_DROP_PORTRAIT = 0.12;
/** On a phone held sideways the HUD's bottom row eats a large share of a very short frame. */
const FRAME_DROP_SHORT = 0.17;
const SHORT_FROM = 420;
const SHORT_TO = 640;
/** Zoomed right in, the rover is tall enough in the frame that the full drop would crop its wheels. */
const FRAME_DROP_CLOSE = 0.45;
/** Looking steeply down there is no horizon to show, so the rover drifts back to the centre. */
const FRAME_DROP_STEEP = 0.04;
const STEEP_FROM = 28 * DEG;
const STEEP_TO = 64 * DEG;

/** How quickly the view swings behind the heading: lazily at a crawl, briskly at speed. */
const YAW_RATE_CRAWL = 0.35;
const YAW_RATE_FAST = 2.8;
const YAW_RATE_REVERSE = 0.2;
const YAW_FAST_SPEED = 10;
/** Tumbling through the air throws the heading around; mostly ignore it until the wheels are down. */
const YAW_AIRBORNE = 0.3;
const YAW_RATE_EASE = 2.5;
/** Ceiling on the follow swing, rad/s: coming round from a long way off (after reversing) stays unhurried. */
const YAW_SPEED_MAX = 2.2;
/** Smoothing of the rendered angles towards their goals — takes the steps out of mouse input. */
const ORBIT_SMOOTH = 18;
const ZOOM_SMOOTH = 8;
const SPEED_DISTANCE_SMOOTH = 1.6;
const PIVOT_HEIGHT_SMOOTH = 6;
/** The pivot may trail the rover vertically by at most this much (long falls, big hops). */
const PIVOT_HEIGHT_SLACK = 2.2;

/** Seconds of driving after the last drag before the view eases back behind the rover. */
const RETURN_DELAY = 2.6;
const RETURN_PITCH_RATE = 1.5;
const DRIVING_SPEED = 1.2;

const LOOK_AHEAD_TIME = 0.3;
const LOOK_AHEAD_MAX = 4;
const LOOK_AHEAD_RATE = 2.4;
/**
 * Share of the look-at shift (look-ahead, focus assist) kept along the view direction. Sideways
 * it pans in full; straight ahead it would only push the rover towards the bottom edge.
 */
const SHIFT_DEPTH = 0.35;

/** Share of the way to a focused interactable that the look-at point moves, capped in metres. */
const FOCUS_SHARE = 0.36;
const FOCUS_MAX = 3.5;
const FOCUS_RATE = 2.2;

const FOV_KICK = 7;
const FOV_KICK_IN = 4.5;
const FOV_KICK_OUT = 2.2;
/** Portrait screens get a taller field of view so the sides do not close in, and stand a little further back. */
const MIN_HORIZONTAL_FOV = 40 * DEG;
const MAX_FOV = 60;
const PORTRAIT_DISTANCE = 1.3;

/** Clearance kept between the camera and the ground under it. */
const GROUND_MARGIN = 0.8;
/** Clearance the line of sight keeps over the ground between the rover and the camera. */
const SIGHT_MARGIN = 0.35;
/** Ground heights sampled along the line of sight. */
const SIGHT_SAMPLES = 6;
/** Softens the moment the ground starts to matter, so the camera glides over rises instead of kinking. */
const GROUND_BLEND = 0.5;
/** The camera climbs out of the ground's way quickly and settles back down slowly. */
const LIFT_UP_RATE = 14;
const LIFT_DOWN_RATE = 3;
/** Extra height kept over water, on top of the ground margins: the swell rises a little above the still level. */
const WATER_MARGIN = 0.15;
/** Gap kept between the lens and whatever blocks the view. */
const OCCLUDE_MARGIN = 0.45;
const MIN_DISTANCE = 1.2;
const CLIP_IN_RATE = 16;
const CLIP_OUT_RATE = 2.2;
/** Used instead of CLIP_IN_RATE while the lens is still on the far side of whatever blocks the view. */
const CLIP_ESCAPE_RATE = 50;
/**
 * The view is also probed where the orbit will be this many seconds from now at its current
 * swing rate, so the pull-in has finished by the time a wall actually crosses the line of sight.
 */
const CLIP_LEAD_TIME = 0.12;

/**
 * Before pulling in, the camera tries to look over whatever blocks the view: a signboard or a
 * low wall behind the rover is cleared by raising the orbit by this much, which keeps the wide
 * view that a close-up loses. A wall too tall for that is left to the pull-in; so is anything
 * met at speed, which is behind the rover again before the camera has moved.
 */
const OVER_RISE = 14 * DEG;
const OVER_MAX_SPEED = 7;
/** No raised orbit goes steeper than this. */
const OVER_MAX_ELEVATION = 52 * DEG;
/** Up briskly (the pull-in covers the moment it takes), down slowly, and only once the low view has stayed clear this long. */
const OVER_UP_RATE = 12;
const OVER_DOWN_RATE = 1.6;
const OVER_HOLD = 0.6;
/** The rover's wheels, below the pivot: a raised orbit must see those too, not just the roof. */
const OVER_LOW = 1;

/**
 * Parked just past an arch, the camera sits behind it and the underside of the arch hangs in
 * the frame, right in front of the lens. With the rover at rest, the part of the frame above
 * the rover is probed for anything that close (a fan of rays from just outside its top edge,
 * because lamps and trim hang lower than the collider they are fixed to, down to this far
 * above the line of sight), and the camera moves in until the thing is behind it. Driving, an
 * arch simply passes through the frame, so the probe fades out with speed.
 */
const CLUTTER_OUTSIDE = 9 * DEG;
const CLUTTER_STEP = 9 * DEG;
const CLUTTER_ABOVE_SIGHT = 10 * DEG;
/** How far ahead of the lens the rays look, as a share of the orbit distance; the one outside the frame not as far. */
const CLUTTER_REACH = 0.55;
const CLUTTER_REACH_OUTSIDE = 0.4;
/**
 * How far past the thing (along the line of sight) the lens goes. If that would bring it closer
 * to the rover than CLUTTER_MIN_DISTANCE it stays where it is: an untidy frame beats a close-up
 * that crops the rover.
 */
const CLUTTER_MARGIN = 1.6;
const CLUTTER_MIN_DISTANCE = 7.5;
const CLUTTER_SLOW = 1.5;
const CLUTTER_FAST = 5;
/** Unhurried: nothing is hidden, the frame is only untidy. */
const CLUTTER_RATE = 2.4;

/** A rover that moves further than this in one frame was teleported: cut, do not fly after it. */
const JUMP = 10;

/**
 * The establishing shot: a low, wide view from south of the pad, level enough that the rim
 * and the home planet fill the top of the frame, drifting slowly from side to side.
 */
const ESTABLISH_DISTANCE = 68;
const ESTABLISH_PITCH = 9 * DEG;
const ESTABLISH_LIFT = 2.5;
/** Where the pad sits in the frame, as fractions of the field of view (see OrbitView.drop). */
const ESTABLISH_DROP = 0.25;
const ESTABLISH_DROP_PORTRAIT = 0.03;
/**
 * On wide screens the pad is framed right of centre (as a fraction of the half-width): the start
 * screen's title sits on the left, and an off-centre subject makes the better picture anyway.
 */
const ESTABLISH_SIDE = 0.3;
/** Heading of the thing to keep in shot: the home planet. (A bearing runs clockwise, a heading the other way.) */
const ESTABLISH_FEATURE_HEADING = -CONFIG.sky.planetBearing * DEG;
/** How far right of centre the feature sits on average, as a fraction of the half field of view. */
const ESTABLISH_FEATURE_BIAS = 0.15;
/**
 * The orbit swings back and forth through this share of the half field of view rather than
 * lapping the pad: the planet stays in shot and the camera never drifts over another zone.
 */
const ESTABLISH_SWAY = 0.45;
const ESTABLISH_SWAY_MIN = 4 * DEG;
const ESTABLISH_SWAY_MAX = 16 * DEG;
const ESTABLISH_SWAY_SECONDS = 80;
/** Start part-way through a swing so the view is already moving when the world first shows. */
const ESTABLISH_START_PHASE = 2.2;
const INTRO_SECONDS = 3.2;

const IMPACT_MIN_SPEED = 0.8;
const IMPACT_TRAUMA_PER_SPEED = 0.16;
const IMPACT_TRAUMA_MAX = 1;
const LAND_MIN_SPEED = 1.5;
const LAND_TRAUMA_PER_SPEED = 0.12;
const LAND_TRAUMA_MAX = 0.75;
/** Used to turn impact force into a speed change when the rover body reports no mass. */
const FALLBACK_MASS = 200;
/**
 * A prop that gives way under the rover: a shiver that grows with the speed, never a jolt (the
 * rover drives on). Props broken further off than BREAK_NEAR metres are somebody else's doing.
 */
const BREAK_TRAUMA = 0.16;
const BREAK_TRAUMA_PER_SPEED = 0.014;
const BREAK_TRAUMA_MAX = 0.5;
const BREAK_NEAR = 14;

/**
 * Handing over to or from a scripted view, the camera is flown between the two poses. Further
 * apart than this it cuts instead: the other world is three kilometres away.
 */
const BLEND_MAX_DISTANCE = 160;
/** A scripted field of view is kept inside what a perspective camera can draw. */
const SCRIPT_FOV_MIN = 4;
const SCRIPT_FOV_MAX = 120;

/* ----------------------------------------------------------------- helpers */

type Mode = 'establish' | 'intro' | 'chase';

/** A view described as an orbit: where the pivot is and how the camera sits around it. */
interface OrbitView {
  x: number;
  y: number;
  z: number;
  /** Heading convention: 0 puts the camera south of the pivot, looking north. */
  yaw: number;
  pitch: number;
  distance: number;
  /** Angle by which the pivot sits below the centre of the frame. */
  drop: number;
  /** Ground-plane shift of the look-at point (look-ahead, focus assist). */
  offX: number;
  offZ: number;
}

const makeView = (): OrbitView => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: PITCH,
  distance: DISTANCE,
  drop: 0,
  offX: 0,
  offZ: 0,
});

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const damp = THREE.MathUtils.damp;
const smoothstep = THREE.MathUtils.smoothstep;

/** Wrap an angle to [-PI, PI]. */
const wrapPi = (angle: number): number => angle - TAU * Math.round(angle / TAU);

/** Smooth maximum: always above both inputs, blending over roughly `k` where they cross. */
const smoothMax = (a: number, b: number, k: number): number => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + k * k));

/** Smootherstep: zero velocity and acceleration at both ends, so the sweep starts and lands softly. */
const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

const _camera = new THREE.Vector3();
const _live = new THREE.Quaternion();
const _pivot = new THREE.Vector3();
const _right = new THREE.Vector3();
const _lead = new THREE.Vector3();
const _low = new THREE.Vector3();
const _trial = new THREE.Vector3();

/* --------------------------------------------------------------------- rig */

export function createCameraRig(ctx: GameContext): CameraSystem {
  const camera = ctx.camera;
  // Installed before this module — but a factory that failed leaves its slot empty.
  const rover: RoverSystem | undefined = ctx.rover;
  const terrain: TerrainSystem | undefined = ctx.terrain;
  const reduced = ctx.reducedMotion;

  const shake = createShake(!reduced);
  const probe = createOcclusionProbe(ctx);

  let mode: Mode = ctx.state.started && rover ? 'chase' : 'establish';
  let pinned: { yaw: number; pitch: number; distance: number } | null = null;
  let free: { position: Vec3Like; target: Vec3Like } | null = null;
  /** The shot a director is looking through (see CameraApi.setScripted). Kept, not copied: it is read every frame. */
  let scripted: CameraShot | null = null;
  /**
   * The hand-over to or from a scripted view: the pose the camera had when it began, and the
   * clock. While it runs the rendered view is that pose eased towards the live one.
   */
  const blendFromP = new THREE.Vector3();
  const blendFromQ = new THREE.Quaternion();
  let blendFromFov: number = CONFIG.camera.fov;
  let blendSeconds = 0;
  let blendTime = 0;

  const orbit = createOrbitInput(
    ctx.canvas,
    () => mode === 'chase' && !pinned && !free && !scripted && !ctx.state.paused,
  );
  const delta: OrbitDelta = { yaw: 0, pitch: 0, zoom: 1 };

  const establish = makeView();
  const introFrom = makeView();
  const chase = makeView();
  const blend = makeView();

  /** Yaw of whatever view was rendered last (unwrapped). */
  let viewYaw = 0;
  let establishPhase = ESTABLISH_START_PHASE;
  /** The home place of the world the establishing view last framed (looked up when the world changes). */
  let homeOf: WorldId = ctx.worlds.current.id;
  let home = zoneById(ctx.worlds.current.home);

  let introTime = 0;
  let introPromise: Promise<void> | null = null;
  let introResolve: (() => void) | null = null;

  // Chase state. Goals are where the visitor or the follow logic wants the view; the view eases to them.
  let yawGoal = 0;
  let pitchGoal = PITCH;
  let followRate = YAW_RATE_CRAWL;
  let zoom = 1;
  let zoomSmooth = 1;
  let speedDistance = 0;
  /** The visitor has taken the view; follow logic is suspended until they drive on. */
  let manual = false;
  let idle = 0;
  let aheadX = 0;
  let aheadZ = 0;
  let focus: Interactable | null = null;
  let focusX = 0;
  let focusZ = 0;
  /** Longest camera distance currently free of obstructions (smoothed). */
  let clip = Infinity;
  /** Extra height at the camera end that carries the line of sight over the terrain (smoothed). */
  let sightLift = 0;
  /** Extra elevation that carries it over a low structure (smoothed), and the seconds left before it may come down. */
  let over = 0;
  let overHold = 0;
  let snapPending = true;
  const lastRover = new THREE.Vector3();
  if (rover) lastRover.copy(rover.position);

  let boosting = false;
  // Derived from the viewport shape on every resize.
  let baseFov: number = CONFIG.camera.fov;
  let frameDropLevel = FRAME_DROP;
  let distanceScale = 1;
  let fov = baseFov;

  /** What the camera must stay above: the terrain, or the water where that lies over it (the lake bed is 3 m down). */
  const ground = (x: number, z: number): number => {
    const floor = terrain ? terrain.heightAt(x, z) : 0;
    return ctx.water ? Math.max(floor, ctx.water.levelAt(x, z) + WATER_MARGIN) : floor;
  };

  function fitViewport(): void {
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    const needed = (2 * Math.atan(Math.tan(MIN_HORIZONTAL_FOV / 2) / aspect)) / DEG;
    baseFov = clamp(needed, CONFIG.camera.fov, MAX_FOV);
    const height = ctx.canvas.clientHeight || window.innerHeight;
    const landscapeDrop = lerp(FRAME_DROP_SHORT, FRAME_DROP, smoothstep(height, SHORT_FROM, SHORT_TO));
    frameDropLevel = lerp(FRAME_DROP_PORTRAIT, landscapeDrop, smoothstep(aspect, 0.75, 1.3));
    distanceScale = lerp(PORTRAIT_DISTANCE, 1, smoothstep(aspect, 0.6, 1.1));
  }

  function applyFov(value: number): void {
    if (Math.abs(camera.fov - value) > 0.01) {
      camera.fov = value;
      camera.updateProjectionMatrix();
    }
  }

  function setFov(goal: number, dt: number, cut: boolean): void {
    fov = cut ? goal : damp(fov, goal, goal > fov ? FOV_KICK_IN : FOV_KICK_OUT, dt);
    applyFov(fov);
  }

  /** The screen shake, on top of whatever view was just placed. */
  function applyShake(dt: number): void {
    shake.update(dt);
    if (shake.active) {
      camera.rotateZ(shake.roll);
      camera.rotateX(shake.pitch);
      camera.rotateY(shake.yaw);
    }
  }

  /** Remember the view as it is now, to ease away from over `seconds` (0: cut). */
  function beginBlend(seconds: number): void {
    blendSeconds = reduced || !(seconds > 0) ? 0 : seconds;
    blendTime = 0;
    if (blendSeconds === 0) return;
    blendFromP.copy(camera.position);
    blendFromQ.copy(camera.quaternion);
    blendFromFov = camera.fov;
  }

  /**
   * Run the hand-over, if one is in flight: the camera has just been placed at the live view
   * (with `fov` its field of view) and is moved back towards the remembered pose by however
   * much of the blend is left.
   */
  function applyBlend(dt: number): void {
    if (blendSeconds === 0) return;
    blendTime += dt;
    if (blendTime >= blendSeconds || blendFromP.distanceToSquared(camera.position) > BLEND_MAX_DISTANCE ** 2) {
      blendSeconds = 0;
      return;
    }
    const t = ease(blendTime / blendSeconds);
    _live.copy(camera.quaternion);
    camera.position.lerpVectors(blendFromP, camera.position, t);
    camera.quaternion.slerpQuaternions(blendFromQ, _live, t);
    // The straight line between two clear views can cross a rise. Lift over it, most in the
    // middle and not at all at either end, so neither pose is disturbed.
    const floor = ground(camera.position.x, camera.position.z) + GROUND_MARGIN;
    if (camera.position.y < floor) camera.position.y += (floor - camera.position.y) * Math.sin(Math.PI * t);
    applyFov(lerp(blendFromFov, fov, t));
  }

  /** Look through the director's shot, exactly as it stands this frame. */
  function updateScripted(shot: CameraShot, dt: number): void {
    const from = shot.position;
    const to = shot.target;
    // A shot that is not ready yet (NaN) must not reach the camera: hold the last good view.
    if (Number.isFinite(from.x + from.y + from.z + to.x + to.y + to.z)) {
      camera.position.set(from.x, from.y, from.z);
      camera.lookAt(to.x, to.y, to.z);
      const roll = shot.roll;
      if (roll !== undefined && roll !== 0 && Number.isFinite(roll)) camera.rotateZ(roll);
      viewYaw = Math.atan2(from.x - to.x, from.z - to.z);
    }
    const wanted = shot.fov;
    fov = wanted !== undefined && Number.isFinite(wanted) ? clamp(wanted, SCRIPT_FOV_MIN, SCRIPT_FOV_MAX) : baseFov;
    applyFov(fov);
    applyBlend(dt);
    applyShake(dt);
  }

  const frameDrop = (pitch: number): number =>
    lerp(frameDropLevel, FRAME_DROP_STEEP, smoothstep(pitch, STEEP_FROM, STEEP_TO)) * baseFov * DEG;

  /** Zooming out lifts the camera a little for overview; zooming in drops it for drama. */
  function restPitch(): number {
    return zoomSmooth >= 1
      ? lerp(PITCH, PITCH_ZOOMED_OUT, Math.log(zoomSmooth) / Math.log(ZOOM_MAX))
      : lerp(PITCH, PITCH_ZOOMED_IN, Math.log(zoomSmooth) / Math.log(ZOOM_MIN));
  }

  /* ------------------------------------------------------------- placing */

  /** The point `distance` from the view's pivot along its yaw, `elevation` above level. */
  function orbitPoint(
    target: THREE.Vector3,
    view: OrbitView,
    dirX: number,
    dirZ: number,
    elevation: number,
    distance: number,
  ): void {
    const reach = Math.cos(elevation) * distance;
    target.set(view.x + dirX * reach, view.y + Math.sin(elevation) * distance, view.z + dirZ * reach);
  }

  /**
   * Put the camera where `view` says and aim it. The ground always gets a say; `live` (the
   * chase camera) adds structure avoidance and eases both corrections, `cut` applies them at once.
   */
  function render(view: OrbitView, live: boolean, dt: number, cut: boolean): void {
    const dirX = Math.sin(view.yaw);
    const dirZ = Math.cos(view.yaw);
    const flat = Math.cos(view.pitch) * view.distance;
    const rise = Math.sin(view.pitch) * view.distance;

    // Terrain: tilt the orbit up until the whole line from pivot to camera clears the ground.
    // Tilting (rather than pulling in) keeps the distance, so a slope or crater wall behind
    // the rover turns the view into a look down the hill instead of a close-up.
    let need = -Infinity;
    for (let i = 1; i <= SIGHT_SAMPLES; i++) {
      const f = i / SIGHT_SAMPLES;
      const margin = i < SIGHT_SAMPLES ? SIGHT_MARGIN : GROUND_MARGIN;
      const floor = ground(view.x + dirX * flat * f, view.z + dirZ * flat * f) + margin;
      // Raising the camera end by L raises the line by L * f at this sample.
      need = Math.max(need, (floor - view.y - rise * f) / f);
    }
    const lift = smoothMax(need, 0, GROUND_BLEND);
    sightLift = !live || cut ? lift : damp(sightLift, lift, lift > sightLift ? LIFT_UP_RATE : LIFT_DOWN_RATE, dt);

    // The orbit's elevation once the ground has had its say; `over` (structures) is added below.
    const level = Math.atan2(rise + sightLift, flat);
    const full = view.distance;
    _pivot.set(view.x, view.y, view.z);
    orbitPoint(_camera, view, dirX, dirZ, level, full);

    if (live) {
      _right.set(dirZ, 0, -dirX);
      const body = rover?.body;
      // Structures: look over what is low enough (see OVER_RISE), pull in for the rest. A cut
      // settles both at once, so it places the camera twice.
      let open = Infinity;
      let direct = Infinity;
      let rising = false;
      for (let pass = cut ? 2 : 1; pass > 0; pass--) {
        const elevation = level + over;
        if (over > 0) orbitPoint(_camera, view, dirX, dirZ, elevation, full);
        // The rendered yaw trails its goal by 1 / ORBIT_SMOOTH seconds, which gives the swing rate.
        const leadYaw = view.yaw + (yawGoal - view.yaw) * ORBIT_SMOOTH * CLIP_LEAD_TIME;
        const reach = Math.cos(elevation) * full;
        _lead.set(view.x + Math.sin(leadYaw) * reach, _camera.y, view.z + Math.cos(leadYaw) * reach);
        open = probe.clearance(_pivot, _camera, _right, _lead, body) - OCCLUDE_MARGIN;
        direct = probe.direct;

        // In open ground this is where it ends: nothing in the way, nothing raised.
        let overGoal = 0;
        if (open < full || over > 0) {
          // How far the unraised view is free.
          let low = open;
          if (over > 0) {
            orbitPoint(_trial, view, dirX, dirZ, level, full);
            low = probe.clearance(_pivot, _trial, _right, _trial, body) - OCCLUDE_MARGIN;
          }
          const wanted = low < full && (over > 0 || (rover !== undefined && Math.abs(rover.speed) < OVER_MAX_SPEED));
          if (wanted && level + OVER_RISE <= OVER_MAX_ELEVATION) {
            _low.set(view.x, view.y - OVER_LOW, view.z);
            orbitPoint(_trial, view, dirX, dirZ, level + OVER_RISE, full);
            if (probe.sees(_low, _pivot, _trial, _right, body)) overGoal = OVER_RISE;
          }
          rising = overGoal - over > DEG;
        }
        if (cut) {
          over = overGoal;
          overHold = 0;
        } else if (overGoal >= over) {
          over = damp(over, overGoal, OVER_UP_RATE, dt);
          overHold = OVER_HOLD;
        } else {
          overHold -= dt;
          if (overHold <= 0) over = damp(over, overGoal, OVER_DOWN_RATE, dt);
          if (over < 1e-3) over = 0;
        }
      }

      // Clutter in the frame above the rover (see CLUTTER_OUTSIDE), looked for from where the camera
      // would be at full distance, so that moving in does not make the thing it avoids go away.
      let tidy = Infinity;
      const calm = rover ? 1 - smoothstep(Math.abs(rover.speed), CLUTTER_SLOW, CLUTTER_FAST) : 0;
      if (calm > 0) {
        const elevation = level + over;
        // Angles above level: the first ray, just outside the top edge of the frame, and the last.
        const first = (baseFov * DEG) / 2 - (elevation - view.drop) + CLUTTER_OUTSIDE;
        const last = CLUTTER_ABOVE_SIGHT - elevation;
        let length = CLUTTER_REACH_OUTSIDE * full * calm;
        for (let up = first; up > last; up -= CLUTTER_STEP) {
          const away = Math.cos(up);
          const hit = probe.reach(_camera, -dirX * away, Math.sin(up), -dirZ * away, length, body);
          // Its distance from the pivot, measured along the line of sight.
          if (hit !== Infinity) tidy = Math.min(tidy, full - hit * Math.cos(up + elevation) - CLUTTER_MARGIN);
          length = CLUTTER_REACH * full * calm;
        }
        if (tidy < CLUTTER_MIN_DISTANCE) tidy = Infinity;
      }

      const clear = clamp(open, MIN_DISTANCE, full);
      const allowed = Math.min(clear, tidy);
      clip = Math.min(clip, full);
      // In fast so the lens is not caught inside a wall (unless it is about to be above it anyway),
      // out slowly so passing a pillar does not pump.
      const rate =
        allowed >= clip
          ? CLIP_OUT_RATE
          : clear >= clip
            ? CLUTTER_RATE
            : clip > direct && !rising
              ? CLIP_ESCAPE_RATE
              : CLIP_IN_RATE;
      clip = cut ? allowed : damp(clip, allowed, rate, dt);
      if (clip < full - 1e-3) _camera.sub(_pivot).multiplyScalar(clip / full).add(_pivot);
    }
    // Whatever the easing above is still catching up on, the camera itself never dips into the ground.
    const floor = ground(_camera.x, _camera.z) + GROUND_MARGIN;
    if (_camera.y < floor) _camera.y = floor;
    camera.position.copy(_camera);

    // Aim above the pivot by whatever height puts it `drop` below the centre of the frame.
    // (The floor on `run` keeps the aim point off the lens when the camera is directly overhead.)
    const run = Math.max(Math.hypot(_camera.x - view.x, _camera.z - view.z), 0.01);
    const height = _camera.y - view.y;
    const aim = height - run * Math.tan(Math.atan2(height, run) - view.drop);
    camera.lookAt(view.x + view.offX, view.y + aim, view.z + view.offZ);
    viewYaw = view.yaw;
  }

  /* ----------------------------------------------------------- establish */

  function updateEstablish(dt: number): void {
    // Frame the zone the rover is waiting in (the landing pad, unless a test started elsewhere),
    // among the places of the world it is on.
    const here = ctx.worlds.current;
    if (here.id !== homeOf) {
      homeOf = here.id;
      home = zoneById(here.home);
    }
    const zones = here.zones;
    let centre = home;
    if (rover) {
      let best = Infinity;
      for (let i = 0; i < zones.length; i++) {
        const zone = zones[i];
        const reach = Math.hypot(zone.center[0] - rover.position.x, zone.center[1] - rover.position.z) - zone.radius;
        if (reach < best) {
          best = reach;
          centre = zone;
        }
      }
    }
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    const halfWidth = Math.tan((baseFov * DEG) / 2) * aspect;
    const halfFov = Math.atan(halfWidth);

    // Aiming to the left of the pad is what moves the pad to the right of the frame.
    const side = ESTABLISH_SIDE * smoothstep(aspect, 1, 1.5) * halfWidth * ESTABLISH_DISTANCE;
    const aimTurn = Math.atan2(side, ESTABLISH_DISTANCE);

    if (!reduced) establishPhase += (dt * TAU) / ESTABLISH_SWAY_SECONDS;
    const sway = clamp(ESTABLISH_SWAY * halfFov, ESTABLISH_SWAY_MIN, ESTABLISH_SWAY_MAX);
    const yaw =
      ESTABLISH_FEATURE_HEADING + ESTABLISH_FEATURE_BIAS * halfFov - aimTurn + sway * Math.sin(establishPhase);

    establish.x = centre.center[0];
    establish.z = centre.center[1];
    establish.y = ground(establish.x, establish.z) + ESTABLISH_LIFT;
    establish.yaw = yaw;
    establish.pitch = ESTABLISH_PITCH;
    establish.distance = ESTABLISH_DISTANCE;
    establish.drop = lerp(ESTABLISH_DROP_PORTRAIT, ESTABLISH_DROP, smoothstep(aspect, 0.75, 1.2)) * baseFov * DEG;
    establish.offX = -Math.cos(yaw) * side;
    establish.offZ = Math.sin(yaw) * side;
  }

  /* --------------------------------------------------------------- chase */

  /** Advance the follow camera's state by one frame. With `cut`, jump straight to rest behind the rover. */
  function updateChase(dt: number, cut: boolean): void {
    if (!rover) return;
    const position = rover.position;
    const speed = rover.speed;
    const absSpeed = Math.abs(speed);
    // A physics blow-up must not poison the smoothed state: hold the last good view until it passes.
    if (!Number.isFinite(position.x + position.y + position.z + speed + rover.heading)) return;
    if (!Number.isFinite(rover.velocity.x + rover.velocity.z)) return;

    const orbited = orbit.take(delta);
    zoom = clamp(zoom * delta.zoom, ZOOM_MIN, ZOOM_MAX);
    if (orbited) {
      manual = true;
      idle = 0;
      yawGoal += delta.yaw;
      pitchGoal = clamp(pitchGoal + delta.pitch, PITCH_MIN, PITCH_MAX);
    }

    const speedDistanceGoal = SPEED_DISTANCE * smoothstep(absSpeed, 2, FAST_SPEED);
    let pivotY = position.y + PIVOT_LIFT;

    if (cut) {
      manual = false;
      idle = 0;
      zoomSmooth = zoom;
      speedDistance = speedDistanceGoal;
      followRate = YAW_RATE_CRAWL;
      yawGoal = chase.yaw = rover.heading;
      pitchGoal = chase.pitch = restPitch();
      aheadX = aheadZ = focusX = focusZ = 0;
      clip = Infinity;
      over = 0;
    } else {
      pivotY = clamp(
        damp(chase.y, pivotY, PIVOT_HEIGHT_SMOOTH, dt),
        pivotY - PIVOT_HEIGHT_SLACK,
        pivotY + PIVOT_HEIGHT_SLACK,
      );
    }
    chase.x = position.x;
    chase.y = pivotY;
    chase.z = position.z;

    zoomSmooth = damp(zoomSmooth, zoom, ZOOM_SMOOTH, dt);
    speedDistance = damp(speedDistance, speedDistanceGoal, SPEED_DISTANCE_SMOOTH, dt);
    chase.distance = DISTANCE * distanceScale * zoomSmooth + speedDistance;

    if (manual) {
      if (orbit.dragging) idle = 0;
      else if (absSpeed > DRIVING_SPEED || ctx.input?.state.throttle) idle += dt;
      if (idle >= RETURN_DELAY) {
        manual = false;
        // Start the swing back from a standstill so handing control back is not a lurch.
        followRate = 0;
      }
    }
    if (!manual) {
      // Follow the nose, not the velocity: reversing or spinning on the spot must not whip the view round.
      let rate =
        speed < -0.5 ? YAW_RATE_REVERSE : lerp(YAW_RATE_CRAWL, YAW_RATE_FAST, smoothstep(speed, 0.6, YAW_FAST_SPEED));
      // (Afloat no wheel touches anything, but the heading is as steady as on the ground.)
      if (!rover.grounded && !rover.swimming) rate *= YAW_AIRBORNE;
      // Nose pointing at the sky or the ground: the heading is meaningless, hold the view.
      if (Math.hypot(rover.forward.x, rover.forward.z) < 0.35) rate = 0;
      followRate = damp(followRate, rate, YAW_RATE_EASE, dt);
      const swing = wrapPi(rover.heading - yawGoal) * (1 - Math.exp(-followRate * dt));
      yawGoal += clamp(swing, -YAW_SPEED_MAX * dt, YAW_SPEED_MAX * dt);
      pitchGoal = damp(pitchGoal, restPitch(), RETURN_PITCH_RATE, dt);
    }
    chase.yaw = damp(chase.yaw, yawGoal, ORBIT_SMOOTH, dt);
    chase.pitch = damp(chase.pitch, pitchGoal, ORBIT_SMOOTH, dt);
    chase.drop =
      frameDrop(chase.pitch) * lerp(FRAME_DROP_CLOSE, 1, smoothstep(chase.distance, DISTANCE * 0.5, DISTANCE));

    // Look a little ahead along the velocity, so the view opens up in the direction of travel.
    let ax = rover.velocity.x * LOOK_AHEAD_TIME;
    let az = rover.velocity.z * LOOK_AHEAD_TIME;
    const reach = Math.hypot(ax, az);
    if (reach > LOOK_AHEAD_MAX) {
      ax *= LOOK_AHEAD_MAX / reach;
      az *= LOOK_AHEAD_MAX / reach;
    }
    const aheadBlend = 1 - Math.exp(-LOOK_AHEAD_RATE * dt);
    aheadX += (ax - aheadX) * aheadBlend;
    aheadZ += (az - aheadZ) * aheadBlend;

    // Focus assist: lean towards the thing the visitor drove up to.
    let fx = 0;
    let fz = 0;
    if (focus) {
      fx = focus.position.x - position.x;
      fz = focus.position.z - position.z;
      const away = Math.hypot(fx, fz);
      const lean = away > 1e-3 ? Math.min(away * FOCUS_SHARE, FOCUS_MAX) / away : 0;
      fx *= lean;
      fz *= lean;
    }
    const focusBlend = 1 - Math.exp(-FOCUS_RATE * dt);
    focusX += (fx - focusX) * focusBlend;
    focusZ += (fz - focusZ) * focusBlend;

    const shiftX = aheadX + focusX;
    const shiftZ = aheadZ + focusZ;
    const viewX = -Math.sin(chase.yaw);
    const viewZ = -Math.cos(chase.yaw);
    const trim = (shiftX * viewX + shiftZ * viewZ) * (1 - SHIFT_DEPTH);
    chase.offX = shiftX - viewX * trim;
    chase.offZ = shiftZ - viewZ * trim;
  }

  function finishIntro(): void {
    mode = 'chase';
    const resolve = introResolve;
    introResolve = null;
    introPromise = null;
    resolve?.();
  }

  /* -------------------------------------------------------------- events */

  const unsubscribe = [
    ctx.events.on('start', () => void api.playIntro()),
    ctx.events.on('resize', fitViewport),
    ctx.events.on('rover:boost', ({ active }) => {
      boosting = active;
    }),
    ctx.events.on('rover:respawn', () => {
      // The rover's interpolated position only catches up on the next frame; cut then.
      snapPending = true;
    }),
    ctx.events.on('rover:teleport', () => {
      // Also for a short hop to a start mark, which the distance test below would not catch:
      // the view must be behind the new heading before a countdown ends, not swinging round.
      snapPending = true;
    }),
    ctx.events.on('world:change', () => {
      // No view carries over from one world to the next: cut (this also ends an intro in flight).
      snapPending = true;
    }),
    ctx.events.on('prop:break', ({ position, speed }) => {
      if (!rover) return;
      const dx = position.x - rover.position.x;
      const dz = position.z - rover.position.z;
      if (dx * dx + dz * dz > BREAK_NEAR * BREAK_NEAR) return;
      api.shake(clamp(BREAK_TRAUMA + speed * BREAK_TRAUMA_PER_SPEED, 0, BREAK_TRAUMA_MAX));
    }),
    ctx.events.on('rover:land', ({ speed }) => {
      api.shake(clamp((speed - LAND_MIN_SPEED) * LAND_TRAUMA_PER_SPEED, 0, LAND_TRAUMA_MAX));
    }),
    ctx.events.on('physics:impact', ({ kind, other, force }) => {
      if (kind !== 'rover' && other !== 'rover') return;
      if (!rover) return;
      // Newtons mean little without the mass: convert to the speed change the hit caused.
      const mass = rover.body.mass();
      const dv = (force * CONFIG.physics.fixedDt) / (mass > 1 ? mass : FALLBACK_MASS);
      api.shake(clamp((dv - IMPACT_MIN_SPEED) * IMPACT_TRAUMA_PER_SPEED, 0, IMPACT_TRAUMA_MAX));
    }),
    ctx.events.on('interact:focus', ({ item }) => {
      focus = item;
    }),
    ctx.events.on('interact:blur', ({ item }) => {
      if (focus === item) focus = null;
    }),
  ];

  /* ----------------------------------------------------------------- api */

  const api: CameraSystem = {
    get yaw() {
      if (free) return Math.atan2(free.position.x - free.target.x, free.position.z - free.target.z);
      if (pinned) return wrapPi(pinned.yaw * DEG);
      return wrapPi(viewYaw);
    },

    shake(amount) {
      // Nothing to rattle while a test view is pinned or the start screen is up. A director's
      // shot shakes like the chase view does (lift-off, touchdown).
      if (pinned || free || (mode !== 'chase' && !scripted)) return;
      shake.add(amount);
    },

    playIntro() {
      if (mode === 'intro' && introPromise) return introPromise;
      if (mode === 'chase' || !rover) return Promise.resolve();
      if (reduced || ctx.params.has('autostart') || pinned || free) {
        mode = 'chase';
        snapPending = true;
        return Promise.resolve();
      }
      updateEstablish(0);
      // The sweep flies from the framed place to the rover. If they are not on the same world
      // (the rover was moved, the world on record has not caught up) there is nothing to fly over.
      if (ctx.worlds.at(establish.x, establish.z) !== ctx.worlds.at(rover.position.x, rover.position.z)) {
        mode = 'chase';
        snapPending = true;
        return Promise.resolve();
      }
      Object.assign(introFrom, establish);
      updateChase(0, true);
      snapPending = false;
      lastRover.copy(rover.position);
      // Express the orbit's yaw on the chase yaw's branch so the sweep takes the short way round.
      introFrom.yaw = chase.yaw + wrapPi(introFrom.yaw - chase.yaw);
      introTime = 0;
      mode = 'intro';
      introPromise = new Promise<void>((resolve) => {
        introResolve = resolve;
      });
      return introPromise;
    },

    setDebugView(view) {
      pinned = view;
      shake.clear();
      if (!view) snapPending = true;
    },

    setFreeView(view) {
      free = view;
      shake.clear();
      if (!view) snapPending = true;
    },

    setScripted(shot, opts) {
      if (!shot && !scripted) return;
      // Ease away from the view as it stands: into the shot, or out of it to the chase view.
      beginBlend(opts?.blend ?? 0);
      scripted = shot;
      // Whatever drag or zoom was under way belongs to neither view.
      orbit.take(delta);
      // Released: the chase view starts afresh, straight behind the rover wherever it is by now.
      if (!shot) snapPending = true;
    },

    get scripted() {
      return scripted !== null;
    },

    update(dt) {
      if (free || pinned) {
        // Test views: exact and immediate. A start that happens meanwhile skips its sweep.
        if (mode === 'intro') finishIntro();
        blendSeconds = 0;
        setFov(baseFov, dt, true);
        if (free) {
          camera.position.set(free.position.x, free.position.y, free.position.z);
          camera.lookAt(free.target.x, free.target.y, free.target.z);
        } else if (pinned) {
          const yaw = pinned.yaw * DEG;
          const pitch = pinned.pitch * DEG;
          const flat = Math.cos(pitch) * pinned.distance;
          const tx = rover ? rover.position.x : 0;
          const ty = rover ? rover.position.y : 0;
          const tz = rover ? rover.position.z : 0;
          const up = Math.sin(pitch) * pinned.distance;
          camera.position.set(tx + Math.sin(yaw) * flat, ty + up, tz + Math.cos(yaw) * flat);
          camera.lookAt(tx, ty, tz);
        }
        if (rover) lastRover.copy(rover.position);
        return;
      }

      if (scripted) {
        // The rover may be put away and carried to another world meanwhile: nothing here follows it.
        if (mode === 'intro') finishIntro();
        updateScripted(scripted, dt);
        if (rover) lastRover.copy(rover.position);
        return;
      }

      if (rover) {
        if (rover.position.distanceToSquared(lastRover) > JUMP * JUMP) snapPending = true;
        lastRover.copy(rover.position);
      }
      if (mode === 'intro' && snapPending) finishIntro();

      if (mode === 'establish') {
        // (A shot released before the start has no chase view to ease to.)
        blendSeconds = 0;
        updateEstablish(dt);
        setFov(baseFov, dt, false);
        render(establish, false, dt, false);
        return;
      }

      if (mode === 'intro') {
        introTime += dt;
        const t = ease(Math.min(1, introTime / INTRO_SECONDS));
        updateChase(dt, false);
        blend.x = lerp(introFrom.x, chase.x, t);
        blend.y = lerp(introFrom.y, chase.y, t);
        blend.z = lerp(introFrom.z, chase.z, t);
        blend.yaw = lerp(introFrom.yaw, chase.yaw, t);
        blend.pitch = lerp(introFrom.pitch, chase.pitch, t);
        // Geometric, so the approach slows in proportion to how close the camera already is.
        blend.distance = introFrom.distance * Math.pow(chase.distance / introFrom.distance, t);
        blend.drop = lerp(introFrom.drop, chase.drop, t);
        blend.offX = lerp(introFrom.offX, chase.offX, t);
        blend.offZ = lerp(introFrom.offZ, chase.offZ, t);
        blendSeconds = 0;
        setFov(baseFov, dt, false);
        render(blend, false, dt, false);
        if (introTime >= INTRO_SECONDS) finishIntro();
        return;
      }

      const cut = snapPending;
      snapPending = false;
      updateChase(dt, cut);
      const kick = boosting && !reduced && rover ? FOV_KICK * smoothstep(Math.abs(rover.speed), 3, 12) : 0;
      setFov(baseFov + kick, dt, cut);
      render(chase, true, dt, cut);
      applyBlend(dt);
      applyShake(dt);
    },

    dispose() {
      for (const off of unsubscribe) off();
      orbit.dispose();
      scripted = null;
      blendSeconds = 0;
      if (mode === 'intro') finishIntro();
      camera.fov = CONFIG.camera.fov;
      camera.updateProjectionMatrix();
    },
  };

  fitViewport();
  fov = baseFov;
  return api;
}

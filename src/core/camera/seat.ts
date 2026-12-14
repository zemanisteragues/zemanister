/**
 * The seat: the view from the rover's own eye, the stereo camera on its mast (the cockpit
 * view). A second way for the camera rig (../camera.ts) to show the rover, beside the chase
 * view and chosen by the visitor: the view key (V, a pad's d-pad up), the HUD's view button
 * and the pause menu's View row ('action:view', 'view:set'). The rig asks `wanted` once a
 * frame on its last branch, where the chase view would have the picture, and `update` places
 * the camera; the rig then runs its own hand-over blend, its shake and the boost's kick.
 *
 * WHY IT IS HERE AND NOT A SCRIPTED SHOT. A scripted shot is somebody else's view: the rig is
 * then `away`, the rover's dome is off and the orbit input is dead. From the seat the picture
 * is the rover's own: the dome stays, a drag looks round, the wheel zooms the lens.
 *
 * WHAT IT IS MADE OF (every number is below, with its reason; the places are contract/seat.ts):
 *  - THE BASE FRAME, the head's gimbal on the sprung body: the rover's heading exactly, every
 *    frame; a share of the chassis's pitch and roll, eased; then the body's own lean on its
 *    springs (`RoverApi.sway`) in full, so the picture squats under boost and dives under the
 *    brake as the rover is seen to from behind.
 *  - THE GAZE, from that frame: at rest a little below level and tilted by whatever a place
 *    hints of the chase view's rest (`SeatHost.restTilt`); a drag or the look keys turn it and
 *    it stays (back ahead once the visitor drives on, by the rig's own rule); a pad's stick
 *    glances and springs back; the wheel or a pinch zooms the lens. The head is told the gaze
 *    (`RoverApi.setGaze`): it, and its shadow, turn where the visitor looks.
 *  - THE EYE: on the mast's top, at the eyes' height and ahead of their glass, on the arm the
 *    head turns on. It keeps ANGLES ONLY and no place in the world: a carry round a world
 *    ('rover:shift') needs nothing of it.
 *
 * ONE RULE KEEPS IT HONEST: THE PICTURE IS FROM THE HEAD, OR IT IS THE CHASE VIEW. The head
 * has no collider, so each frame the choice is the cockpit a ball is swept through the head's
 * place (the neck), and the ground, the water as it stands lifted and the world's body are
 * asked what they would move the eye by. Where the head cannot have the picture the seat
 * STANDS DOWN (`out`) and the rig flies out to the chase view, which has its own way with each
 * case, and back in when it can:
 *    'thrown'  on its side or roof                 'ducked'  something solid in the head's place
 *    'awash'   ground, water or the world's body   'run'     a run that is played at the bumper
 *              over the eye                                  (SEAT.outside), until the visitor
 *                                                            asks for the seat back
 * It is never squeezed, tumbled or lifted off the head: the eye gives a tenth of the neck and
 * follows a surface by AWASH metres, no more.
 *
 * IN OVER THE HEAD, OUT OVER THE HEAD. The straight line from the chase lens to the eye runs
 * through the back of the skull. So a hand-over that is flown arrives SEAT.crest over the eye
 * and settles into it, and the visitor's way out rises as far before the rig flies it back.
 * Not on a cut, not with reduced motion, not under a ceiling, and not when the seat stands
 * down (there is no time, and up may be where the thing is).
 *
 * RULES. Nothing is added to the scene: no mesh, material, program or draw call, and the lens
 * is the chase view's own (the viewport's; wider only where a place's rest that is no room's
 * widens the chase view's too: at a port, to look up at the ship; eased, as the rig eases a
 * lens), so the budgets measured for the chase view hold. No allocation per
 * frame: module-level temporaries, one gaze object, one ball a radius in the probe. The rover's
 * `sway` and `setGaze` are asked through `?.`: a rover without them still has the view (the
 * picture then does not squat, and the head's shadow does not follow the gaze). A number that
 * is no number (a physics blow-up) holds the pose. Reduced motion: no flight in or out, no
 * crest, no sway (the rover's own rule), no look into the turn, no tip with the climb, the
 * horizon never banks and the pitch follows by half. The choice is kept in the browser
 * (`zemanister.view.v1`, `{ view }`); `?seat=0|1` forces it for a visit without reading or
 * writing what is kept, and `?seatfov=42..60` widens the resting lens for a visit (a
 * measurement, and the owner's eye). Reckoned, not driven: every angle, rate and clearance.
 *
 * DEBUG (`window.__zemanister.systems.camera.debug.seat`, `SeatDebug`): the choice, whether the
 * picture is the seat's and why not; the gaze, the lens, the tilt, the eye and the head, the
 * neck and its two sweeps, the lift, the crest, the blend; `set`, `look`, `zoom`; `clearance()`
 * and `selfInView()`, which allocate and are for checks; what is kept, and the counts.
 */
import * as THREE from 'three';
import { SEAT, type CameraView } from '../../contract/seat';
import type { GameContext, RoverSystem, Vec3Like } from '../../types';
import { buildSelfPositions } from '../../vehicle/mesh';
import { TUNING } from '../../vehicle/tuning';
import type { OcclusionProbe } from './occlusion';
import type { OrbitDelta } from './orbit-input';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ tuning */
/* Angles in radians, distances in metres, rates in 1/s (exponential damping), times in seconds. */

/**
 * Where the gaze rests: a little below level, so that the horizon stands a tenth of the
 * picture above its middle and the ground ahead has the larger share.
 */
const REST_PITCH = -4 * DEG;
/**
 * How far the gaze goes. Up: GAZE_UP. Down, by how far it is turned from the nose: GAZE_DOWN
 * within DOWN_NEAR of it, easing to GAZE_ASTERN from DOWN_FAR round to dead astern. Looking
 * back the eye swings behind the mast and stands a hand over the foil box: lower than
 * GAZE_ASTERN the near plane would be in the box. Round in yaw there is no limit.
 */
const GAZE_UP = 75 * DEG;
const GAZE_DOWN = -55 * DEG;
const GAZE_ASTERN = -30 * DEG;
const DOWN_NEAR = 55 * DEG;
const DOWN_FAR = 85 * DEG;
/**
 * The self guard, for what those limits cannot know: the view takes only a share of the
 * chassis's roll and is late with its pitch, so on a side slope the picture's level is off
 * the deck's. Each frame GUARD_ACROSS by GUARD_DOWN points of the near plane are taken into
 * the body's frame; none may lie in SEAT.gear or SEAT.mast. If one does, the pitch DRAWN is
 * the lowest that passes, found by SELF_STEPS halvings towards SELF_SAFE; the gaze's goal is
 * left alone. The rectangle is that of the widest lens the view can have just then (the lens
 * and the boost's whole kick), so that a boost cannot bring the deck into it.
 */
const SELF_SAFE = 25 * DEG;
const SELF_STEPS = 10;
const GUARD_ACROSS = 5;
const GUARD_DOWN = 3;
/** Left alone and driven on, the gaze swings back ahead at this rate, by the short way. (Its pitch goes back at the rig's own rate.) */
const SEAT_RETURN = 2.5;
/**
 * The lens: zoomed up to LENS_MAX times by the wheel or a pinch, back to 1 with the gaze at
 * LENS_RETURN. No zoom-in is taken for LENS_HOLD seconds after the picture comes to the seat:
 * the run-on of a wheel that let a ship's outside view go would arrive as a long lens on the
 * bridge.
 */
const LENS_MAX = 3;
const LENS_RETURN = 2;
const LENS_HOLD = 0.4;
/** Within this of where it is going, an eased number (the lens's zoom, the eye's place on the neck, the resting lens in degrees) is there. */
const SETTLED = 1e-3;
/** A pad's stick is a place to look: this far to a side at full tilt (up to GAZE_UP and down to the limit), eased at GLANCE_RATE (GLANCE_RATE_CALM with reduced motion), and back when it is let go. */
const GLANCE_YAW = 120 * DEG;
const GLANCE_RATE = 10;
const GLANCE_RATE_CALM = 5;
/** Under way the resting gaze looks into the turn: TURN_LOOK at full lock, in full from TURN_FULL m/s and not at all below TURN_FROM, eased at TURN_RATE. Not in reverse, not with reduced motion. */
const TURN_LOOK = 8 * DEG;
const TURN_RATE = 3;
const TURN_FROM = 1;
const TURN_FULL = 6;
/** Weightless with no place's hint, the resting gaze tips towards the climb: up to TIP_RISING going up, TIP_SINKING going down (by the rig's own speeds of climb). */
const TIP_RISING = 35 * DEG;
const TIP_SINKING = -40 * DEG;
/**
 * The base frame. The nose's pitch is where the visitor is going: all of it (half with reduced
 * motion). Of the roll half is felt and the horizon is not thrown (none with reduced motion).
 * Both are eased at TILT_RATE (the rig's own rate for its pivot's height: the springs bounce
 * at 1.3 Hz and this passes three fifths of it) and turn no faster than TILT_SPEED, which is
 * under the rover's own cap on a tumble: a tumble is softened.
 */
const PITCH_SHARE = 1;
const PITCH_SHARE_CALM = 0.5;
const ROLL_SHARE = 0.5;
const ROLL_SHARE_CALM = 0;
const TILT_RATE = 6;
const TILT_RATE_CALM = 2.5;
const TILT_SPEED = 1.5;
const TILT_SPEED_CALM = 0.6;
/**
 * Standing down. On its side or roof (the rover's own `tiltedUp`) for THROWN_AFTER seconds:
 * out; back once it is above its `uprightUp` again and standing, floating or weightless.
 * Whatever stood the seat down, it is back SEAT_BACK seconds after nothing does (a run that is
 * played at the bumper: at once, both ways).
 */
const THROWN_AFTER = 0.25;
const SEAT_BACK = 0.4;
/**
 * The neck: a ball swept from SEAT.roof through the head's place to the eye, and once more
 * with both ends moved by NECK_LEAD seconds of the rover's rise (up is the one way the hull
 * does not guard the head: ahead, astern and to the sides the belt meets a thing first). A
 * sweep that stops short of NECK_GIVE of the way stands the seat down; between that and the
 * whole way the eye stands at the first touch (at once), and goes out again at NECK_OUT.
 */
const NECK_GIVE = 0.9;
const NECK_LEAD = 0.2;
const NECK_OUT = 6;
/** The neck's rise is not led for less than this many metres: a rover at rest makes one sweep. */
const NECK_LEAD_MIN = 1e-3;
/** The swept ball is this much larger than the near plane's corner is far from the lens. */
const BALL_MARGIN = 0.03;
/**
 * The ground, the water as it stands lifted and the world's body move the eye by up to AWASH
 * metres (it follows a surface, which moves continuously); asked for more, the seat stands
 * down, and is back once they ask for less than AWASH_CLEAR.
 */
const AWASH = 0.3;
const AWASH_CLEAR = 0.1;
/** The crest (SEAT.crest over the eye): held for as long as a hand-over is flown, then eased down over SEAT_SETTLE; and risen to over SEAT_RISE on the visitor's way out. */
const SEAT_SETTLE = 0.35;
const SEAT_RISE = 0.3;
/** `?seatfov`: the resting lens it may ask for, degrees. */
const SEATFOV_MIN = 42;
const SEATFOV_MAX = 60;
/** Where the choice is kept between visits. */
const KEY = 'zemanister.view.v1';
/** Said once a visit, the first time a run that is played at the bumper has the chase view from a visitor who chose the seat. */
const RUN_NOTICE = 'Chase view for this run. The view key or button brings the seat back.';
/** `debug.clearance()` looks this far round the lens, in centimetres. */
const CLEARANCE_REACH = 100;

/* ----------------------------------------------------------------- surface */

/** The rig's own numbers that the seat shares: each has one place, in ../camera.ts. */
export interface SeatRig {
  /** Seconds of driving after the last drag before the gaze goes back, and the speed that counts as driving. */
  readonly returnDelay: number;
  readonly drivingSpeed: number;
  /** The rate the pitch goes back at; the smoothing of the rendered angles; of the zoom. */
  readonly returnPitch: number;
  readonly orbitSmooth: number;
  readonly zoomSmooth: number;
  /** Radians a second of a look key held (and of a pad's stick on the chase view), in yaw and in pitch. */
  readonly stickYaw: number;
  readonly stickPitch: number;
  /** Clearance a line of sight keeps over the ground. */
  readonly sightMargin: number;
  /** The most the boost widens the lens, degrees; and the rates at which the rig widens a lens and narrows it (the boost's kick, a place's wider rest). */
  readonly kick: number;
  readonly widen: number;
  readonly narrow: number;
  /** Weightless: the speeds of climb between which the resting view tips. */
  readonly tipFrom: number;
  readonly tipFull: number;
}

/** What the seat asks of the rig that owns it. */
export interface SeatHost {
  /**
   * The lens the picture rests at, degrees: the viewport's, or a place's wider one where its
   * hint is no room's (`CameraApi.setRest`'s `fov` with no `distance`: a port's, to look up at
   * the ship), which is the chase view's lens there too. A room's is for a lens that stands
   * behind the rover in it, and is not taken. Where the lens is GOING: it may step, and the
   * seat eases to it.
   */
  readonly baseFov: number;
  /**
   * How far a place's hint tilts the chase view's line of sight up from its ordinary rest,
   * radians (`CameraApi.setRest`: the world's resting pitch less the hinted one, plus the
   * hinted lift). 0 with no hint, and for a room's hint (one that carries a distance): that
   * says where a lens fits, and from the seat it says nothing.
   */
  readonly restTilt: number;
  /** A place has hinted the view's rest at all, a room's hint included. */
  readonly hinted: boolean;
  /** What the lens must stay above at (x, z): the ground, or the liquid over it as it stands lifted. Not a deck the rover has fallen under: that is a ceiling, which the neck's sweep judges, and no ground over the eye. */
  ground(x: number, z: number): number;
  /** Out of the world's body, if the point is inside it. */
  keepOut(point: THREE.Vector3): void;
  /** Who has the camera instead of the rover's own view (null: nobody), seconds left of a hand-over, and whether the last frame's picture was from the seat. */
  readonly held: 'start' | 'test' | 'subject' | 'scripted' | 'photo' | null;
  readonly blend: number;
  readonly seated: boolean;
  /** The view key was pressed. True: the press is somebody else's (at a ship's helm it is the helm's switch between its two views, which hears the key itself), and the choice stands. */
  viewKey(): boolean;
  /** Place the next frame at once: a hand-over in flight ends. */
  cut(): void;
  readonly rig: SeatRig;
}

/** What the seat shows a script (`window.__zemanister.systems.camera.debug.seat`). Its objects are reused: read them, do not keep them. */
export interface SeatDebug {
  /** The visitor's choice; whether this frame's picture is from the seat; and why not, when it is chosen and is not. */
  readonly view: CameraView;
  readonly seated: boolean;
  readonly why: 'start' | 'test' | 'subject' | 'scripted' | 'photo' | 'stowed' | 'thrown' | 'ducked' | 'awash' | 'run' | null;
  /** As 'view:set'; `cut`: no flight. */
  set(view: CameraView, opts?: { cut?: boolean }): void;
  /** The gaze from the nose, radians: as drawn, where it is going, whether the visitor has it, seconds driven since the last drag or key, the downward limit at this yaw, and how far the self guard lifted the drawn pitch on this frame. */
  readonly gaze: { yaw: number; pitch: number; goalYaw: number; goalPitch: number; manual: boolean; idle: number; floor: number; guard: number };
  /** Put the gaze there, as a drag would. */
  look(yaw: number, pitch: number): void;
  /** The lens: how many times it is zoomed, the field of view drawn, the near plane, the swept ball's radius. */
  readonly lens: number;
  readonly fov: number;
  readonly near: number;
  readonly ball: number;
  /** Zoom the lens, as the wheel would. */
  zoom(lens: number): void;
  /** The base frame's pitch and roll, and the body's own lean inside them, radians. */
  readonly tilt: { pitch: number; roll: number; swayPitch: number; swayRoll: number };
  /** Where the lens is; where the head's eye is (while the seat is stood down too, the cockpit chosen); the share of the neck it stands at (NECK_GIVE … 1: at the head); the two sweeps as last made; metres the ground, the water or the world's body moved it (0 … AWASH); how much of the crest is still on it (0 … 1). */
  readonly eye: Vec3Like;
  readonly head: Vec3Like;
  readonly neck: number;
  readonly sweeps: { now: number; lead: number };
  readonly lift: number;
  readonly crest: number;
  /** Metres from the lens to the nearest solid thing that blocks a view, to a centimetre (a ball grown to 1 m), Infinity for none. Allocates: for checks. */
  clearance(): number;
  /**
   * Does the near plane's rectangle cut any triangle of the rover as it stands (vehicle/mesh.ts `buildSelfPositions`: the body's with its lean, the head's turned as the head is)? Allocates, and builds the positions at its first call: for checks.
   * `lens`: the rectangle of a picture that many degrees high, in place of the one drawn. The pose is the same at every lens (the self guard and the ball reckon with the widest the view can have), so the picture's widest, with the boost's whole kick on it, can be asked for without the speed that brings the kick: a rover held to a circle small enough to judge poses on does not reach it.
   */
  selfInView(lens?: number): boolean;
  /** Seconds left of a flight in or out. */
  readonly blend: number;
  /** What is kept in the browser, as read back; and how often the choice has changed, the picture gone to the seat, and the seat stood down each way. */
  readonly stored: string | null;
  readonly counts: { changes: number; taken: number; thrown: number; ducks: number; awash: number };
}

export interface Seat {
  readonly view: CameraView;
  /** It is chosen and the head cannot have the picture: why. null: it can. */
  readonly out: 'thrown' | 'ducked' | 'awash' | 'run' | null;
  /** The view as last placed: yaw on the ground plane (heading convention) and pitch (up is positive), radians. */
  readonly yaw: number;
  readonly pitch: number;
  /** The zoom the lens could not take on this frame (a factor over 1: a wheel-out with the lens at 1); 1: none. */
  readonly spare: number;
  /** `cut`: no rise out of the eye, no flight. */
  set(view: CameraView, cut?: boolean): void;
  /** Should the picture be from the seat on this frame? Asked once a frame by the rig's last branch, never while a subject is set. Runs the sweeps and the clocks. */
  wanted(dt: number): boolean;
  /** Place the camera. `fresh`: the first frame, or a cut: the gaze at rest, the lens at 1, and the crest if a hand-over is in flight. Returns the lens, degrees, before the boost's kick. */
  update(dt: number, fresh: boolean, delta: Readonly<OrbitDelta>, orbited: boolean, dragging: boolean): number;
  /** The picture is somebody else's from now: the head is given back, and a flight in or out that was under way (the crest, the rise out of the eye) is dropped. Every return to the seat after it is `fresh`: the gaze at its rest, the lens at 1. (Photo mode does not leave: the rig hands the same frame back and `shown(false)` gives the head back for it.) */
  leave(): void;
  /** The rig says, every frame, whether the picture was from the seat: the head is given back if it was not, and 'view:change' goes out when that or the choice differs from what the last one said. */
  shown(seated: boolean): void;
  readonly debug: SeatDebug;
  dispose(): void;
}

/* ----------------------------------------------------------------- helpers */

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const damp = THREE.MathUtils.damp;
const smoothstep = THREE.MathUtils.smoothstep;

/** Wrap an angle to [-PI, PI]. */
const wrapPi = (angle: number): number => angle - TAU * Math.round(angle / TAU);

/** The lowest the gaze goes when it is turned `yaw` from the nose (see GAZE_UP). */
const floorAt = (yaw: number): number => lerp(GAZE_DOWN, GAZE_ASTERN, smoothstep(Math.abs(wrapPi(yaw)), DOWN_NEAR, DOWN_FAR));

type Box = { readonly x: number; readonly y: number; readonly z: number; readonly hx: number; readonly hy: number; readonly hz: number };
const inBox = (x: number, y: number, z: number, box: Box): boolean =>
  Math.abs(x - box.x) < box.hx && Math.abs(y - box.y) < box.hy && Math.abs(z - box.z) < box.hz;

/** Does the segment (x0, y0) to (x1, y1) touch the rectangle of half-width `w` and half-height `h` about the origin? */
function crosses(x0: number, y0: number, x1: number, y1: number, w: number, h: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let from = 0;
  let to = 1;
  // The four sides in turn: how far along the segment each is entered and left.
  for (let side = 0; side < 4; side++) {
    const p = side === 0 ? -dx : side === 1 ? dx : side === 2 ? -dy : dy;
    const q = side === 0 ? x0 + w : side === 1 ? w - x0 : side === 2 ? y0 + h : h - y0;
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const at = q / p;
    if (p < 0) {
      if (at > to) return false;
      if (at > from) from = at;
    } else {
      if (at < from) return false;
      if (at < to) to = at;
    }
  }
  return true;
}

/**
 * Does the rectangle of the near plane (camera space: z = -near, |x| <= w, |y| <= h) cut any
 * triangle of `positions`, taken into camera space by `matrix`? A triangle cuts it where the
 * line it draws on that plane touches the rectangle.
 */
function cutBy(positions: Float32Array, matrix: THREE.Matrix4, near: number, w: number, h: number): boolean {
  const e = matrix.elements;
  const corner = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i + 8 < positions.length; i += 9) {
    let ahead = 0;
    for (let k = 0; k < 3; k++) {
      const x = positions[i + k * 3];
      const y = positions[i + k * 3 + 1];
      const z = positions[i + k * 3 + 2];
      corner[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      corner[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      // How far behind the near plane (towards the lens) the corner is.
      corner[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] + near;
      if (corner[k * 3 + 2] > 0) ahead++;
    }
    // All three on one side of the plane: it draws no line on it.
    if (ahead === 0 || ahead === 3) continue;
    let found = 0;
    let ax = 0;
    let ay = 0;
    for (let k = 0; k < 3; k++) {
      const a = k * 3;
      const b = ((k + 1) % 3) * 3;
      const da = corner[a + 2];
      const db = corner[b + 2];
      if (da > 0 === db > 0) continue;
      const t = da / (da - db);
      const x = corner[a] + (corner[b] - corner[a]) * t;
      const y = corner[a + 1] + (corner[b + 1] - corner[a + 1]) * t;
      if (found === 0) {
        ax = x;
        ay = y;
        found = 1;
      } else if (crosses(ax, ay, x, y, w, h)) {
        return true;
      }
    }
  }
  return false;
}

const _euler = new THREE.Euler();
const _qSway = new THREE.Quaternion();
const _qBody = new THREE.Quaternion();
const _qBase = new THREE.Quaternion();
const _qTurn = new THREE.Quaternion();
const _qView = new THREE.Quaternion();
const _qRel = new THREE.Quaternion();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _roof = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _lens = new THREE.Vector3();
const _headUp = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _gx = new THREE.Vector3();
const _gy = new THREE.Vector3();
const _gz = new THREE.Vector3();

/* -------------------------------------------------------------------- seat */

export function createSeat(ctx: GameContext, probe: OcclusionProbe, host: SeatHost): Seat {
  const camera = ctx.camera;
  const reduced = ctx.reducedMotion;
  const rig = host.rig;

  /** `?seat=0|1`: the choice for this visit, whatever is kept (which is then neither read nor written). */
  const asked = ctx.params.get('seat');
  const forced: CameraView | null = asked === '1' ? 'cockpit' : asked === '0' ? 'chase' : null;
  /** `?seatfov`: the least the resting lens is, degrees; 0: the viewport's own. */
  const lensAsked = Number(ctx.params.get('seatfov'));
  const wide = ctx.params.has('seatfov') && Number.isFinite(lensAsked) ? clamp(lensAsked, SEATFOV_MIN, SEATFOV_MAX) : 0;

  /** What is kept between visits, if it is one of the two views. */
  function kept(): CameraView | null {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const stored: unknown = JSON.parse(raw);
      const value = typeof stored === 'object' && stored !== null ? (stored as { view?: unknown }).view : null;
      return value === 'cockpit' || value === 'chase' ? value : null;
    } catch {
      return null;
    }
  }

  function keep(): void {
    if (forced !== null) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ view }));
    } catch {
      // Storage is off or full: the choice lasts the visit.
    }
  }

  /** The visitor's choice. */
  let view: CameraView = forced ?? kept() ?? 'chase';
  /** What 'view:change' last said. */
  let saidView: CameraView = view;
  let saidSeated = false;
  /** The seat placed the camera on the last frame it was asked to. */
  let inside = false;
  /** The visitor has chosen the chase view from the seat, and the lens is rising out of the eye first. */
  let leaving = false;
  /** Why the head cannot have the picture (null: it can), what holds just now, and the clocks: seconds on its side, seconds since nothing held. */
  let out: Seat['out'] = null;
  let thrown = false;
  let ducked = false;
  let awash = false;
  let benched = false;
  let tipped = 0;
  let clear = 0;
  /** The run for which the visitor has asked the seat back; and the notice of such a run has been given this visit. */
  let runAllowed: string | null = null;
  let runTold = false;

  /** The base frame's pitch and roll, and the body's lean as last read. */
  let tiltPitch = 0;
  let tiltRoll = 0;
  let swayPitch = 0;
  let swayRoll = 0;
  /** The gaze from the base frame: as rendered, as drawn (the self guard's), where the visitor has it, the stick's glance, the look into the turn. */
  let yaw = 0;
  let pitch = REST_PITCH;
  let drawn = REST_PITCH;
  let goalYaw = 0;
  let goalPitch = REST_PITCH;
  let glanceYaw = 0;
  let glancePitch = 0;
  let turn = 0;
  let manual = false;
  let idle = 0;
  /** The lens: times zoomed as drawn and as asked, its field of view in degrees, the resting lens that is reckoned from (eased to `baseLens`: a place's wider rest may step), the zoom it could not take, seconds since the picture came. */
  let lens = 1;
  let lensGoal = 1;
  let lensFov = host.baseFov;
  let baseNow = host.baseFov;
  let spare = 1;
  let since = 0;
  /** The swept ball, and the lens and picture shape it was reckoned for. */
  let ball: number = SEAT.ball;
  let ballFov = NaN;
  let ballAspect = NaN;
  /** The share of the neck the eye stands at, the two sweeps, metres the eye was moved, and the crest (0 … 1, before its ease). */
  let neck = 1;
  let sweepNow = 1;
  let sweepLead = 1;
  let lift = 0;
  let crestLin = 0;
  /** The view as last placed. */
  let viewYaw = 0;
  let viewPitch = 0;
  /** The head has been told where to look and not yet given back; the one object it is told with. */
  let gazeHeld = false;
  const gaze = { yaw: 0, pitch: 0 };
  /** Where the lens was put, and where the head's eye is: for the debug object. */
  const lensAt = new THREE.Vector3();
  const headAt = new THREE.Vector3();
  const counts = { changes: 0, taken: 0, thrown: 0, ducks: 0, awash: 0 };
  /** The rover's triangles, for `debug.selfInView`: built at its first call. */
  let self: { body: Float32Array; head: Float32Array } | null = null;

  /** The lens the picture rests at, degrees: where it is going (`baseNow` is where it is). */
  const baseLens = (): number => (wide > 0 ? Math.max(host.baseFov, wide) : host.baseFov);

  /**
   * The widest the lens can be drawn just now, degrees: the resting lens it is going to or,
   * while that narrows, the wider one it still has, and the boost's whole kick. The resting
   * lens in whole degrees, rounded up: a ball for every step of an ease would be a ball a
   * frame, and the probe keeps each one it is asked for.
   */
  const widestLens = (): number => Math.ceil(Math.max(baseLens(), baseNow)) + rig.kick;

  /** The crest's ease: slow at both ends. */
  const eased = (t: number): number => t * t * (3 - 2 * t);

  /** The swept ball for the picture as it is: the near plane's corner at the widest lens, and a margin; to a millimetre, so that few are ever asked of the probe. */
  function fitBall(): void {
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    const widest = widestLens();
    ballFov = widest;
    ballAspect = aspect;
    const t = Math.tan((widest * DEG) / 2);
    const corner = camera.near * Math.sqrt(1 + t * t * (1 + aspect * aspect));
    ball = Math.max(SEAT.ball, Math.ceil((corner + BALL_MARGIN) * 1000) / 1000);
  }

  /** Ease the base frame's pitch and roll after the chassis (see PITCH_SHARE); `land`: on them at once. */
  function tilt(rover: RoverSystem, dt: number, land: boolean): void {
    _up.set(0, 1, 0).applyQuaternion(rover.quaternion);
    _right.set(1, 0, 0).applyQuaternion(rover.quaternion);
    // On its side or roof the head holds itself level (and the view is out a moment later).
    const over = _up.y < TUNING.recover.tiltedUp;
    const pitchTo = over ? 0 : Math.asin(clamp(rover.forward.y, -1, 1)) * (reduced ? PITCH_SHARE_CALM : PITCH_SHARE);
    const rollTo = over ? 0 : Math.atan2(_right.y, _up.y) * (reduced ? ROLL_SHARE_CALM : ROLL_SHARE);
    if (land) {
      tiltPitch = pitchTo;
      tiltRoll = rollTo;
      return;
    }
    const share = 1 - Math.exp(-(reduced ? TILT_RATE_CALM : TILT_RATE) * dt);
    const most = (reduced ? TILT_SPEED_CALM : TILT_SPEED) * dt;
    tiltPitch += clamp((pitchTo - tiltPitch) * share, -most, most);
    tiltRoll += clamp((rollTo - tiltRoll) * share, -most, most);
  }

  /**
   * The frame the head hangs in, for the rover as it stands: the sprung body (`_qBody`: the
   * chassis and its lean), the gimbal on it (`_qBase`), and the mast's top and the neck's
   * start in the world (`_pivot`, `_roof`).
   */
  function stand(rover: RoverSystem): void {
    // (A rover that does not say how it leans yet is taken as upright on its springs.)
    const sway = rover.sway;
    swayPitch = sway ? sway.pitch : 0;
    swayRoll = sway ? sway.roll : 0;
    _qSway.setFromEuler(_euler.set(swayPitch, 0, swayRoll, 'XYZ'));
    _qBody.copy(rover.quaternion).multiply(_qSway);
    _qBase.setFromEuler(_euler.set(tiltPitch, rover.heading, tiltRoll, 'YXZ')).multiply(_qSway);
    _pivot.set(SEAT.pivot.x, SEAT.pivot.y, SEAT.pivot.z).applyQuaternion(_qBody).add(rover.position);
    _roof.set(SEAT.roof.x, SEAT.roof.y, SEAT.roof.z).applyQuaternion(_qBody).add(rover.position);
  }

  /** The view through a head turned (`gazeYaw`, `gazePitch`) in that frame: `_qView`, the eye's place `_eye` and the head's own up `_headUp`. After `stand`. */
  function look(gazeYaw: number, gazePitch: number): void {
    _qView.copy(_qBase).multiply(_qTurn.setFromEuler(_euler.set(gazePitch, gazeYaw, 0, 'YXZ')));
    _eye.set(0, SEAT.up, -SEAT.ahead).applyQuaternion(_qView).add(_pivot);
    _headUp.set(0, 1, 0).applyQuaternion(_qView);
  }

  /** Is the way from the neck's start to the crest's place over the eye whole? After `look`. */
  function overhead(rover: RoverSystem): boolean {
    _a.copy(_eye).addScaledVector(_headUp, SEAT.crest);
    return probe.sweep(_roof, _a, ball, rover.body) >= 1;
  }

  /** Metres the ground, the water as it stands lifted and the world's body together would move a lens at `at`. */
  function pressed(at: THREE.Vector3): number {
    const up = Math.max(0, host.ground(at.x, at.z) + rig.sightMargin - at.y);
    _a.copy(at);
    host.keepOut(_a);
    return up + _a.distanceTo(at);
  }

  /**
   * Would the near plane, with the gaze pitched `gazePitch`, reach into the deck gear or the
   * mast? In the body's frame, where `_gx`, `_gy`, `_gz` are the axes of the gaze's yaw (see
   * `shield`): the view's right is `_gx` whatever its pitch.
   */
  function cuts(gazePitch: number, halfWidth: number, halfHeight: number, near: number): boolean {
    const c = Math.cos(gazePitch);
    const s = Math.sin(gazePitch);
    const ux = _gy.x * c + _gz.x * s;
    const uy = _gy.y * c + _gz.y * s;
    const uz = _gy.z * c + _gz.z * s;
    const fx = _gy.x * s - _gz.x * c;
    const fy = _gy.y * s - _gz.y * c;
    const fz = _gy.z * s - _gz.z * c;
    // The middle of the near plane: the eye (on its arm from the mast's top), and the near distance on along the gaze.
    const reach = SEAT.ahead + near;
    const mx = SEAT.pivot.x + ux * SEAT.up + fx * reach;
    const my = SEAT.pivot.y + uy * SEAT.up + fy * reach;
    const mz = SEAT.pivot.z + uz * SEAT.up + fz * reach;
    for (let row = 0; row < GUARD_DOWN; row++) {
      const v = ((row / (GUARD_DOWN - 1)) * 2 - 1) * halfHeight;
      for (let col = 0; col < GUARD_ACROSS; col++) {
        const u = ((col / (GUARD_ACROSS - 1)) * 2 - 1) * halfWidth;
        const x = mx + _gx.x * u + ux * v;
        const y = my + _gx.y * u + uy * v;
        const z = mz + _gx.z * u + uz * v;
        if (inBox(x, y, z, SEAT.gear) || inBox(x, y, z, SEAT.mast)) return true;
      }
    }
    return false;
  }

  /** The pitch to draw for a gaze that wants `wanted` at the rendered yaw: itself, or the lowest that keeps the near plane out of the rover (see SELF_SAFE). After `stand`. */
  function shield(wanted: number): number {
    // The gaze's yaw as the body has it: the body's frame is where the deck gear stands still.
    _qRel.copy(_qBody).invert().multiply(_qBase).multiply(_qTurn.setFromEuler(_euler.set(0, yaw, 0, 'YXZ')));
    _gx.set(1, 0, 0).applyQuaternion(_qRel);
    _gy.set(0, 1, 0).applyQuaternion(_qRel);
    _gz.set(0, 0, 1).applyQuaternion(_qRel);
    const near = camera.near;
    const halfHeight = near * Math.tan(((lensFov + rig.kick) * DEG) / 2);
    const halfWidth = halfHeight * (camera.aspect > 0 ? camera.aspect : 1);
    if (wanted >= SELF_SAFE || !cuts(wanted, halfWidth, halfHeight, near)) return wanted;
    let low = wanted;
    let high = SELF_SAFE;
    for (let i = 0; i < SELF_STEPS; i++) {
      const mid = (low + high) / 2;
      if (cuts(mid, halfWidth, halfHeight, near)) low = mid;
      else high = mid;
    }
    return high;
  }

  /** Nothing stands the seat down and no clock runs: the choice is the chase view, or there is no rover to look through. */
  function atRest(): false {
    out = null;
    thrown = ducked = awash = benched = false;
    tipped = clear = 0;
    leaving = false;
    return false;
  }

  /** Say what the choice is and whether the picture is from the seat, if either is news. */
  function say(seated: boolean): void {
    if (seated === saidSeated && view === saidView) return;
    saidSeated = seated;
    saidView = view;
    ctx.events.emit('view:change', { view, seated });
  }

  /** The visitor asks for the seat back for the run that has the chase view (SEAT.outside). */
  function allowRun(): void {
    const run = ctx.activities.current;
    runAllowed = run ? run.def.id : null;
  }

  function choose(next: CameraView, cut: boolean): void {
    if (next === view) return;
    view = next;
    counts.changes++;
    keep();
    // Out of the eye first, where the seat has the picture and there is room over the head;
    // the picture is the seat's until the lens is up (see `wanted`).
    const rover = ctx.rover;
    leaving = false;
    if (next === 'chase' && inside && !cut && !reduced && rover) {
      stand(rover);
      look(yaw, drawn);
      leaving = overhead(rover);
    }
    if (cut) host.cut();
    // A paused game runs no update to say so: at once, with the picture as it stands.
    if (ctx.state.paused) say(host.seated);
  }

  const unsubscribe = [
    ctx.events.on('action:view', () => {
      if (host.viewKey()) return;
      // In a run that has the chase view from a visitor who chose the seat, the key asks for the seat back.
      if (view === 'cockpit' && out === 'run') allowRun();
      else choose(view === 'cockpit' ? 'chase' : 'cockpit', false);
    }),
    ctx.events.on('view:set', ({ view: next }) => api.set(next)),
  ];

  const gazeShown = { yaw: 0, pitch: 0, goalYaw: 0, goalPitch: 0, manual: false, idle: 0, floor: 0, guard: 0 };
  const tiltShown = { pitch: 0, roll: 0, swayPitch: 0, swayRoll: 0 };
  const sweepsShown = { now: 1, lead: 1 };

  const debug: SeatDebug = {
    get view() {
      return view;
    },
    get seated() {
      return host.seated;
    },
    get why() {
      if (view !== 'cockpit' || host.seated) return null;
      return host.held ?? (ctx.rover?.stowed === true ? 'stowed' : out);
    },
    set(next, opts) {
      api.set(next, opts?.cut === true);
    },
    get gaze() {
      gazeShown.yaw = wrapPi(yaw);
      gazeShown.pitch = drawn;
      gazeShown.goalYaw = goalYaw;
      gazeShown.goalPitch = goalPitch;
      gazeShown.manual = manual;
      gazeShown.idle = idle;
      gazeShown.floor = floorAt(yaw);
      gazeShown.guard = drawn - pitch;
      return gazeShown;
    },
    look(toYaw, toPitch) {
      if (!Number.isFinite(toYaw + toPitch)) return;
      goalYaw = toYaw;
      goalPitch = clamp(toPitch, floorAt(toYaw), GAZE_UP);
      manual = true;
      idle = 0;
    },
    get lens() {
      return lens;
    },
    get fov() {
      return camera.fov;
    },
    get near() {
      return camera.near;
    },
    get ball() {
      return ball;
    },
    zoom(to) {
      if (!Number.isFinite(to)) return;
      lensGoal = clamp(to, 1, LENS_MAX);
      manual = true;
      idle = 0;
    },
    get tilt() {
      tiltShown.pitch = tiltPitch;
      tiltShown.roll = tiltRoll;
      tiltShown.swayPitch = swayPitch;
      tiltShown.swayRoll = swayRoll;
      return tiltShown;
    },
    get eye() {
      return lensAt;
    },
    get head() {
      return headAt;
    },
    get neck() {
      return neck;
    },
    get sweeps() {
      sweepsShown.now = sweepNow;
      sweepsShown.lead = sweepLead;
      return sweepsShown;
    },
    get lift() {
      return lift;
    },
    get crest() {
      return eased(crestLin);
    },
    clearance() {
      const body = ctx.rover?.body;
      const to = lensAt.clone();
      // (A ball that starts in touch is stopped where it stands: a hair's sweep asks whether it is.)
      to.y += 1e-3;
      const touches = (centimetres: number): boolean => probe.sweep(lensAt, to, centimetres / 100, body) < 1;
      if (!touches(CLEARANCE_REACH)) return Infinity;
      let free = 0;
      let touching = CLEARANCE_REACH;
      while (touching - free > 1) {
        const mid = (free + touching) >> 1;
        if (touches(mid)) touching = mid;
        else free = mid;
      }
      return touching / 100;
    },
    selfInView(lens) {
      const rover = ctx.rover;
      if (!rover) return false;
      // The sprung body is the hull's parent, the head the skull's (vehicle/mesh.ts names the two meshes).
      const body = rover.group.getObjectByName('rover-hull')?.parent;
      const head = rover.group.getObjectByName('rover-head')?.parent;
      if (!body || !head) return false;
      self ??= buildSelfPositions();
      rover.group.updateWorldMatrix(true, true);
      camera.updateWorldMatrix(true, false);
      const toCamera = camera.matrixWorld.clone().invert();
      const matrix = new THREE.Matrix4();
      const near = camera.near;
      // (The picture as drawn, or one as high as the check asks: the pose is the same at every lens.)
      const high = lens !== undefined && Number.isFinite(lens) && lens > 0 && lens < 180 ? lens : camera.fov;
      const halfHeight = near * Math.tan((high * DEG) / 2);
      const halfWidth = halfHeight * camera.aspect;
      return (
        cutBy(self.body, matrix.multiplyMatrices(toCamera, body.matrixWorld), near, halfWidth, halfHeight) ||
        cutBy(self.head, matrix.multiplyMatrices(toCamera, head.matrixWorld), near, halfWidth, halfHeight)
      );
    },
    get blend() {
      return host.blend;
    },
    get stored() {
      try {
        return localStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    counts,
  };

  const api: Seat = {
    get view() {
      return view;
    },
    get out() {
      return out;
    },
    get yaw() {
      return viewYaw;
    },
    get pitch() {
      return viewPitch;
    },
    get spare() {
      return spare;
    },

    set(next, cut = false) {
      if (next !== 'chase' && next !== 'cockpit') return;
      // The HUD's button asks for the view the visitor does NOT have chosen. In a run that has
      // the chase view from a visitor who chose the seat, that is a wish for the seat: back for
      // this run, and the choice stands. (The pause menu's row is asked of a paused game and
      // means the choice itself.)
      if (next === 'chase' && view === 'cockpit' && out === 'run' && !cut && !ctx.state.paused) {
        allowRun();
        return;
      }
      choose(next, cut);
    },

    wanted(dt) {
      const rover = ctx.rover;
      const run = ctx.activities.current;
      const runId = run ? run.def.id : null;
      // The seat was asked back for one run: it ends with that run.
      if (runAllowed !== null && runAllowed !== runId) runAllowed = null;
      if (!rover || rover.stowed || (view !== 'cockpit' && !leaving)) return atRest();
      const p = rover.position;
      const v = rover.velocity;
      // A physics blow-up says nothing of where the head is: what was, holds.
      if (!Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z + rover.heading)) return inside;

      // On its side or roof.
      _up.set(0, 1, 0).applyQuaternion(rover.quaternion);
      if (_up.y < TUNING.recover.tiltedUp) {
        tipped += dt;
        if (tipped >= THROWN_AFTER) thrown = true;
      } else {
        tipped = 0;
        if (_up.y > TUNING.recover.uprightUp && (rover.grounded || rover.swimming || rover.weightless === true)) thrown = false;
      }

      // A run that is played at the bumper or under the wheels, unless the visitor asked for the seat in it.
      benched = runId !== null && runId !== runAllowed && SEAT.outside.includes(runId);

      // The head's place: the neck, as the rover stands and as it will have risen. (While the
      // picture is not the seat's, its resting lens is wherever it would land: the ball is not
      // kept wide for a lens that is not drawn.)
      if (!inside) baseNow = baseLens();
      if (ballFov !== widestLens() || ballAspect !== camera.aspect) fitBall();
      stand(rover);
      look(yaw, drawn);
      // (For the debug object: where the head's eye is while the seat is stood down too.)
      headAt.copy(_eye);
      sweepNow = probe.sweep(_roof, _eye, ball, rover.body);
      const rise = NECK_LEAD * Math.max(0, v.dot(_up));
      if (rise > NECK_LEAD_MIN) {
        _a.copy(_roof).addScaledVector(_up, rise);
        _b.copy(_eye).addScaledVector(_up, rise);
        sweepLead = probe.sweep(_a, _b, ball, rover.body);
      } else {
        sweepLead = sweepNow;
      }
      const least = Math.min(sweepNow, sweepLead);
      // (Back only on two whole sweeps: between NECK_GIVE and the whole way the two rules would flap.)
      if (least < NECK_GIVE) ducked = true;
      else if (least >= 1) ducked = false;
      // Where the eye stands on the neck: at the first touch at once, out again eased.
      const reach = Math.max(sweepNow, NECK_GIVE);
      neck = !inside || reach <= neck || reach - neck < SETTLED ? reach : damp(neck, reach, NECK_OUT, dt);

      // The ground, the water, the world's body.
      const move = pressed(_eye);
      if (move > AWASH) awash = true;
      else if (move < AWASH_CLEAR) awash = false;

      const holds = out === 'run' ? benched : out === 'thrown' ? thrown : out === 'ducked' ? ducked : out === 'awash' ? awash : false;
      const reason: Seat['out'] = benched ? 'run' : thrown ? 'thrown' : ducked ? 'ducked' : awash ? 'awash' : null;
      if (reason !== null) {
        if (out === null) {
          if (inside) {
            if (reason === 'thrown') counts.thrown++;
            else if (reason === 'ducked') counts.ducks++;
            else if (reason === 'awash') counts.awash++;
          }
        }
        // (The reason it stood down for stands while that still holds.)
        if (!holds) out = reason;
        // Said when the run HAS the chase view, once a visit: also where the seat was already
        // stood down for another cause as the run began, once that cause has ended.
        if (out === 'run' && !runTold) {
          runTold = true;
          ctx.events.emit('ui:notice', { text: RUN_NOTICE });
        }
        clear = 0;
      } else if (out !== null) {
        clear += dt;
        if (out === 'run' || clear >= SEAT_BACK) out = null;
      }

      if (leaving) {
        // The visitor's way out: up out of the eye first, and the picture is the seat's until
        // the lens is there. Then the rig flies it back. (Stood down meanwhile: straight out.)
        crestLin = Math.min(1, crestLin + dt / SEAT_RISE);
        if (out === null && crestLin < 1) return true;
        leaving = false;
        return false;
      }
      return out === null;
    },

    update(dt, fresh, delta, orbited, dragging) {
      spare = 1;
      const rover = ctx.rover;
      if (!rover) return lensFov;
      const p = rover.position;
      const v = rover.velocity;
      // A physics blow-up must not reach the camera: the pose holds until it passes.
      if (!Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z + rover.heading + rover.speed)) return lensFov;
      if (!inside) {
        inside = true;
        counts.taken++;
      }
      const input = ctx.input;
      const locked = ctx.state.inputLocked;
      const afloat = rover.weightless === true;
      const climb = afloat ? v.y : 0;

      tilt(rover, dt, fresh);
      stand(rover);

      // Where the gaze rests: into the turn under way, and as a place's hint tilts it.
      const steer = input ? clamp(input.state.steer, -1, 1) : 0;
      const into = reduced || rover.speed <= 0 ? 0 : TURN_LOOK * steer * smoothstep(rover.speed, TURN_FROM, TURN_FULL);
      turn = fresh ? into : damp(turn, into, TURN_RATE, dt);
      let rest = REST_PITCH + host.restTilt;
      if (afloat && !host.hinted && !reduced) rest = lerp(rest, climb > 0 ? TIP_RISING : TIP_SINKING, smoothstep(Math.abs(climb), rig.tipFrom, rig.tipFull));
      rest = clamp(rest, floorAt(turn), GAZE_UP);

      if (fresh) {
        goalYaw = yaw = turn;
        goalPitch = pitch = rest;
        glanceYaw = glancePitch = 0;
        lens = lensGoal = 1;
        manual = false;
        idle = 0;
        since = 0;
      } else {
        // A zoomed picture moves at the same speed under the finger. (Both as last drawn.)
        const scale = lensFov / baseNow;
        if (orbited) {
          manual = true;
          idle = 0;
          goalYaw += delta.yaw * scale;
          goalPitch -= delta.pitch * scale;
        }
        // The wheel and the pinch zoom the lens; what a wheel-out cannot take of it is `spare`.
        const factor = delta.zoom;
        if (factor !== 1 && !(factor < 1 && since < LENS_HOLD)) {
          const asked = lensGoal / factor;
          if (asked < 1) {
            spare = 1 / asked;
            lensGoal = 1;
          } else {
            lensGoal = Math.min(asked, LENS_MAX);
            manual = true;
            idle = 0;
          }
        }
        // The look keys are a drag made with a key: the gaze turns at a rate and stays.
        const keys = !locked && input ? input.look.keys : null;
        const keyed = keys !== null && (keys.x !== 0 || keys.y !== 0);
        if (keys !== null && keyed) {
          manual = true;
          idle = 0;
          goalYaw -= keys.x * rig.stickYaw * scale * dt;
          goalPitch -= keys.y * rig.stickPitch * scale * dt;
        }
        goalPitch = clamp(goalPitch, floorAt(goalYaw), GAZE_UP);

        if (manual) {
          if (dragging || keyed) idle = 0;
          else if (Math.abs(rover.speed) > rig.drivingSpeed || (input !== undefined && input.state.throttle !== 0)) idle += dt;
          // Weightless, going up or down is driving on too.
          else if (afloat && (Math.abs(climb) > rig.drivingSpeed || (input !== undefined && (input.state.hop || input.state.boost)))) idle += dt;
          if (idle >= rig.returnDelay) manual = false;
        }
        if (!manual) {
          // Back ahead by the short way: whole turns are taken off the goal and the rendered yaw alike.
          const laps = TAU * Math.round((goalYaw - turn) / TAU);
          if (laps !== 0) {
            goalYaw -= laps;
            yaw -= laps;
          }
          goalYaw = damp(goalYaw, turn, SEAT_RETURN, dt);
          goalPitch = damp(goalPitch, rest, rig.returnPitch, dt);
          lensGoal = lensGoal - 1 < SETTLED ? 1 : damp(lensGoal, 1, LENS_RETURN, dt);
        }

        // A pad's stick glances: where it points, and back when it is let go.
        const stick = !locked && input ? input.look : null;
        const rate = reduced ? GLANCE_RATE_CALM : GLANCE_RATE;
        glanceYaw = damp(glanceYaw, stick ? -stick.x * GLANCE_YAW : 0, rate, dt);
        const wantYaw = goalYaw + glanceYaw;
        const floor = floorAt(wantYaw);
        const tilted = stick ? stick.y : 0;
        glancePitch = damp(glancePitch, tilted <= 0 ? -tilted * GAZE_UP : tilted * floor, rate, dt);
        yaw = damp(yaw, wantYaw, rig.orbitSmooth, dt);
        // (The limit holds the rendered pitch too: a glance to the side with the gaze down is lifted on the way round.)
        pitch = clamp(damp(pitch, clamp(goalPitch + glancePitch, floor, GAZE_UP), rig.orbitSmooth, dt), floorAt(yaw), GAZE_UP);
        lens = Math.abs(lensGoal - lens) < SETTLED ? lensGoal : damp(lens, lensGoal, rig.zoomSmooth, dt);
      }
      since += dt;
      // The resting lens goes to where a place has it (it may step: a port's hint comes and
      // goes in whole degrees) as the rig eases a lens, wider briskly and narrower slowly; a
      // cut lands on it.
      const baseTo = baseLens();
      baseNow = fresh || Math.abs(baseTo - baseNow) < SETTLED ? baseTo : damp(baseNow, baseTo, baseTo > baseNow ? rig.widen : rig.narrow, dt);
      lensFov = (2 * Math.atan(Math.tan((baseNow * DEG) / 2) / lens)) / DEG;

      // The pose: the eye on its arm, as far along the neck as the sweep allows.
      drawn = shield(pitch);
      look(yaw, drawn);
      headAt.copy(_eye);
      _lens.copy(_eye).sub(_roof).multiplyScalar(neck).add(_roof);
      // The ground, the water and the world's body move it by AWASH at the most (asked for more, the seat stands down: `wanted`).
      const up = Math.min(AWASH, Math.max(0, host.ground(_lens.x, _lens.z) + rig.sightMargin - _lens.y));
      _lens.y += up;
      _a.copy(_lens);
      host.keepOut(_a);
      const aside = _a.distanceTo(_lens);
      const room = AWASH - up;
      if (aside > 0) _lens.lerp(_a, aside <= room ? 1 : room / aside);
      lift = up + Math.min(aside, room);
      // The crest: on for as long as a hand-over is flown, then down into the eye (and up again on the visitor's way out: `wanted`).
      if (fresh) crestLin = host.blend > 0 && !reduced && overhead(rover) ? 1 : 0;
      else if (!leaving && crestLin > 0 && host.blend <= 0) crestLin = Math.max(0, crestLin - dt / SEAT_SETTLE);
      if (crestLin > 0) _lens.addScaledVector(_headUp, SEAT.crest * eased(crestLin));

      camera.position.copy(_lens);
      camera.quaternion.copy(_qView);
      lensAt.copy(_lens);
      // The view as placed: its heading on the ground plane and its pitch. (Straight up or down the heading stands.)
      _a.set(0, 0, -1).applyQuaternion(_qView);
      if (Math.abs(_a.x) + Math.abs(_a.z) > 1e-4) viewYaw = Math.atan2(-_a.x, -_a.z);
      viewPitch = Math.asin(clamp(_a.y, -1, 1));

      // The head looks where the visitor looks, and so does its shadow.
      gaze.yaw = wrapPi(yaw);
      gaze.pitch = drawn;
      rover.setGaze?.(gaze);
      gazeHeld = true;
      return lensFov;
    },

    leave() {
      if (gazeHeld) {
        ctx.rover?.setGaze?.(null);
        gazeHeld = false;
      }
      inside = false;
      leaving = false;
      crestLin = 0;
    },

    shown(seated) {
      if (!seated && gazeHeld) {
        ctx.rover?.setGaze?.(null);
        gazeHeld = false;
      }
      say(seated);
    },

    debug,

    dispose() {
      for (const off of unsubscribe) off();
      api.leave();
    },
  };

  // The interface is built before the rig and hears this: which view is chosen, before any picture.
  ctx.events.emit('view:change', { view, seated: false });
  return api;
}

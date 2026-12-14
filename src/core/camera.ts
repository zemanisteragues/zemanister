/**
 * The camera rig. Three modes hand over to one another:
 *
 *   establish  slow, wide orbit arc south of the pad — the backdrop for the start screen
 *   intro      sweep from that view down into the chase position (playIntro)
 *   chase      lazy follow camera behind the rover, with drag-to-orbit and zoom
 *
 * plus a scripted view for cinematics (setScripted: whoever directs moves the shot, the rig
 * only looks through it), photo mode's free orbit round the rover (setPhotoView: placed at
 * once, because the game is paused and nothing updates the rig meanwhile) and two test
 * overrides (pinned orbit, free view) that bypass every bit of smoothing.
 *
 * The chase view is also the view of a weightless rover (`RoverApi.setWeightless`: inside the
 * black hole's tesseract), with a few rules of its own for a rover that goes up and down as
 * readily as ahead: see YAW_RATE_AFLOAT. Each of them is asked of `rover.weightless`, frame by
 * frame, and nothing of them is left behind when that is false again.
 *
 * A place may also say where the chase view RESTS (`setRest`: the black hole's fall has a
 * ring of light over the rover to show, and a lattice under it; a ship's deck is a room). That
 * is a hint and no more: the pitch the view eases to when nobody is dragging, and for a room
 * how near the lens rests (in place of DISTANCE), the least field of view and how far the
 * look is raised over the rover (what stands tall ahead of it comes into the picture). Inert
 * until somebody calls it, and gone again whenever the rover is placed or changes world (a
 * world it was CARRIED to, in a ship or flying itself, is no placement: the hint stands).
 *
 * The chase mode has a SECOND WAY OF SHOWING THE ROVER: from its own eye, the camera on its
 * mast (camera/seat.ts: the cockpit view), chosen by the visitor (`view`, 'action:view',
 * 'view:set') and kept between visits. It has the picture wherever the chase view would (the
 * last branch of `update`, and nowhere else: a test view, a director's shot, the start
 * screen and a subject's view are as they were) and where the head CAN have it: on its side,
 * with something solid in the head's place or with the ground or the water over the eye, and
 * in a run that is played at the bumper, the view is out at the chase view until it can come
 * back (`seated`). Going in and out is the rig's own hand-over blend, flown over the head and
 * not through it, and over the ground and the lifted water by the eye's own margin on every
 * frame (`blendEye`); shake and the boost's kick apply as ever. From the seat `away` stays false:
 * the picture is the rover's own. At a ship's helm the view key does not change the choice:
 * there it is the helm's own switch between the bridge and the outside, which the helm hears
 * as it hears a press of Hop (world/flight/helm.ts); the rig leaves the choice and the zoom
 * as they stand.
 *
 * A world may say where the chase view rests in place of the rig's own pitch
 * (`ViewHints.pitch`), and that the look may be RAISED above the rover (`ViewHints.up`: a
 * ring, where the land goes over the rover's head). The chase lens cannot go under its floor,
 * so there a pull of the view past the floor (a drag, a pad's right stick, the look keys) goes
 * on as a raise of the AIM, by `chase.raise`, the way a room's `lift` raises it; it is given
 * back when the visitor drives on, like any drag. On a ring (contract/ring.ts) the lens is
 * also kept inside the bore, whatever view placed it, and over the floor AS DRAWN (the seat's
 * apart: it keeps its own lens over the same ground and stands down where it cannot).
 *
 * The chase view may turn round SOMETHING ELSE than the rover (`setSubject`: a ship while the
 * visitor has its helm, the lander's stack while a section is set down). It is the same view
 * and the visitor's in everything (drag, wheel, pinch, a pad's right stick, the rest's pitch,
 * shake), placed by the same `render`; only what follows is a function of its own
 * (`updateSubject`, beside `updateChase` and nothing of it): the pivot is the subject's point
 * as it stands, and what the chase view does for a rover (the lift, the smoothing, the jump
 * and the fall tests, the lean, the look-ahead, the focus assist, the clutter probe, the
 * raise-over) is left out. The rules it keeps are the seven of `CameraApi.setSubject`, and one
 * of the rig's own: what stands right at the subject's point is the subject itself, so the
 * probe's rays start a share of the subject's distance out, and the lens is never pulled in
 * nearer than that (SUBJECT_NEAR).
 * A subject may say that the WORLD in the picture stands off its physics (`offset`: under a
 * ship that climbs or lands the world's group is sunk and slid, and its ground, its body and
 * its colliders are not). `render` then asks the world everything it asks (the ground's
 * heights, the body in the middle, the probe's rays) at `point - offset` and brings the lens
 * it is answered with back by `+ offset`: the tower and the hills are avoided where the
 * picture has them, not 300 m up at their colliders. With no offset every view is placed as
 * it always was, bit for bit.
 *
 * A carry ('rover:shift': round a world, on a lift's platform, with a ship) is no placement:
 * every place the rig keeps goes with the rover, in height too, and nothing cuts. The jump
 * test knows the rover's speed: one that flies itself covers more than JUMP between two
 * frames and has not been teleported.
 *
 * Every mode describes its view as an orbit around a pivot (see OrbitView), so blending
 * between them is a matter of blending a handful of numbers. A scripted view is a bare pose,
 * so the hand-over to and from it blends the camera's position and orientation instead.
 *
 * DEBUG (`window.__zemanister.systems.camera.debug`): `view` (what placed the camera last),
 * `cuts` (times the chase or a subject's view was placed at once), `reach` and `full` (metres
 * from the lens to its pivot, and where it would rest), `zoom`, `rest` (the hint in force),
 * `raise` (how far the visitor has raised the look), `guarded` (times a ring's guard moved the
 * lens), and `seat`: the view from the rover's eye, whole (camera/seat.ts `SeatDebug`).
 */
import * as THREE from 'three';
import { CONFIG, NO_GROUND, worldById, zoneById, type WorldDef } from '../config';
import { RING, ROLL, ringRiseAt } from '../contract/ring';
import type {
  CameraShot,
  CameraSubject,
  CameraSystem,
  GameContext,
  Interactable,
  PhotoView,
  RoverSystem,
  TerrainSystem,
  Vec3Like,
  WorldId,
} from '../types';
import { createOcclusionProbe } from './camera/occlusion';
import { createOrbitInput, type OrbitDelta } from './camera/orbit-input';
import { createSeat, type SeatDebug, type SeatRig } from './camera/seat';
import { createShake } from './camera/shake';
import { edge } from './edge';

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

/**
 * A world whose feature stands at its centre while its roads run round it asks the resting
 * view to turn towards the centre (`WorldDef.view.lean`): in full with the centre abeam, not
 * at all with it dead ahead or astern. The turn eases to its angle at LEAN_RATE, on top of
 * the follow swing, so a flick of the wheel does not throw the view about. It is never more
 * than LEAN_OF_FRAME of half the picture's width: on a narrow screen the way ahead must stay
 * in the picture.
 */
const LEAN_RATE = 0.8;
const LEAN_OF_FRAME = 1;

/** Seconds of driving after the last drag before the view eases back behind the rover. */
const RETURN_DELAY = 2.6;
const RETURN_PITCH_RATE = 1.5;
const DRIVING_SPEED = 1.2;

/**
 * A weightless rover (see the header) drifts at a walking pace between walls, in all three
 * directions, and turns on the spot as readily as under way.
 *  - The view follows its nose at one brisk rate whatever its speed. (Backing up it still
 *    hangs back, as on wheels; and with no wheel down it is not "in the air": nothing tumbles.)
 *  - The lens may go under it: a drag, or a pad's right stick, takes the view down to
 *    PITCH_MIN_AFLOAT. Left alone the view tips with the climb, under a rising rover and over
 *    a sinking one, so that where it is going is in the picture: not at all below
 *    AFLOAT_TIP_FROM m/s of climb, in full from AFLOAT_TIP_FULL.
 *  - Under a ceiling that resting view is held low enough that the lens, at its full distance,
 *    stays AFLOAT_HEADROOM under it: a rover that has risen to a ceiling is seen from behind
 *    and a little below, and one sinking in a corridor from as high as the corridor allows
 *    rather than from close above. (A view the visitor has taken is theirs, and is not held.)
 *  - The right stick orbits as a drag does, at these rates at full deflection (rad/s): there
 *    is no other way to look up a shaft with a pad in the hands.
 *  - It is never lost to the view (there is nothing to fall off), the tidy-frame probe is off
 *    (in a corridor something always hangs close above the frame, and moving in for it would
 *    only crowd the rover), and a knock shakes the view by a share of what it would on
 *    wheels, with a low cap: it bumps along walls slowly and often.
 */
const YAW_RATE_AFLOAT = 3;
const PITCH_MIN_AFLOAT = -60 * DEG;
const PITCH_RISING = -50 * DEG;
const PITCH_SINKING = 66 * DEG;
const AFLOAT_TIP_FROM = 0.6;
const AFLOAT_TIP_FULL = 4;
const STICK_YAW_RATE = 2.4;
const STICK_PITCH_RATE = 1.6;
const AFLOAT_IMPACT_SHARE = 0.35;
const AFLOAT_IMPACT_MAX = 0.3;

/**
 * A place's resting view (`CameraApi.setRest`) beyond its pitch, for a room: how near the lens
 * rests in place of DISTANCE (never nearer than REST_DISTANCE_MIN, never further than the
 * rig's own), the least field of view (held to REST_FOV_MIN … REST_FOV_MAX degrees; the
 * field of view eases as it does for a boost) and how far the look is raised over the rover
 * (REST_LIFT_MAX at most). The distance and the lift ease to what is asked at REST_RATE:
 * within about half a second. Reckoned, not driven.
 */
const REST_RATE = 6;
const REST_DISTANCE_MIN = 2.5;
const REST_FOV_MIN = 42;
const REST_FOV_MAX = 75;
const REST_LIFT_MAX = 20;

/**
 * A subject's view (`CameraApi.setSubject`), left alone for RETURN_DELAY seconds after a drag,
 * swings back behind the subject's heading at this rate, from a standstill (YAW_RATE_EASE)
 * and no faster than YAW_SPEED_MAX. Its pitch goes back as the chase view's does. The lens
 * may go under a subject as far as under a weightless rover (PITCH_MIN_AFLOAT). Reckoned, not
 * driven.
 */
const SUBJECT_YAW_RATE = 1.5;
/**
 * A subject's point is inside the thing it is (a hull, a section on the crane's hook), and not
 * every such thing can be named as one body to leave out of the probe. So the probe's rays
 * round a subject start this share of the subject's distance out, along the line to the lens:
 * what is nearer the point than that is taken for the subject itself, or for something that
 * stands against it, and is never seen; what stands beyond is found as ever, behind a near
 * thing too, and pulls the lens in, to where the rays start at the nearest (less the gap kept
 * from whatever blocks: nearer, it would be in the plating). The metres are of the subject's
 * own distance on every screen, not of the further one an upright screen rests at (a hull is
 * no larger there): 10.2 m of the lander's 34, 28.8 m of the Mars ship's 96, 9.3 to 10.8 m of
 * the 31 to 36 the stack is watched from, each well outside the hull and inside the nearest
 * the visitor can zoom, half the distance. Reckoned, not driven.
 */
const SUBJECT_NEAR = 0.3;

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
/** Extra height kept over water or lava, on top of the ground margins: the swell rises a little above the still level. */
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
 * Weightless under a ceiling, the resting view is held this far under it at its full distance
 * (see YAW_RATE_AFLOAT). The pivot of a rover that has risen to a ceiling is 0.2 m under it,
 * and the pull-in stops at MIN_DISTANCE: at the ordinary resting pitch that is above the
 * ceiling's face, inside whatever the ceiling is. No world with gravity puts a ceiling there.
 */
const AFLOAT_HEADROOM = OCCLUDE_MARGIN + 0.2;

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

/**
 * A rover that moves further than this in one frame, beyond what its own speed covers in that
 * frame, was teleported: cut, do not fly after it. (The speed counts because a rover that
 * flies itself makes 140 m/s: up to 11.7 m between two drawn frames, in a frame that runs four
 * steps and carries most of a fifth, with nothing placed. Carried round its world, on a
 * lift or with a ship it has not moved as far as the rig can tell: what the rig remembers of
 * it is carried with it, see 'rover:shift'. A placement cuts by its own event.)
 */
const JUMP = 10;

/** A height at or below this is no ground at all (see NO_GROUND). */
const VOID_BELOW = NO_GROUND + 1;
/**
 * A rover that goes over an edge is lost to the camera once it is this far below where it last
 * stood with nothing under it to land on (or under the floor itself). The camera does not dive
 * after it: it glides on for a moment (FALL_FOLLOW per second at first, dying away over
 * FALL_GLIDE seconds), stays above the deck and watches the rover drop, then cuts with the
 * recall.
 */
const FALL_DROP = 1.5;
const FALL_UNDER = 0.5;
const FALL_FOLLOW = 9;
const FALL_GLIDE = 0.7;
/** How quickly the view turns down after the falling rover. */
const FALL_LOOK_RATE = 6;
/** Back on its wheels after such a fall (it landed on something after all), the view eases over this long. */
const FALL_RETURN = 0.6;
/**
 * Clearance kept from what stands in the middle of a world and is no ground (Saturn's globe,
 * the black hole: `WorldDef.map.body`). The camera never ends up inside it.
 */
const BODY_MARGIN = 2;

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
/**
 * Bearing of the thing to keep in shot on a world that names none (`WorldDef.view.featureBearing`):
 * the home planet's.
 */
const ESTABLISH_FEATURE_BEARING = CONFIG.sky.planetBearing;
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
 * apart than this it cuts instead: the other world is three kilometres away. So does the
 * hand-over to or from a subject's view, unless that view rests too far off for this: see
 * SUBJECT_BLEND_REACH.
 */
const BLEND_MAX_DISTANCE = 160;
/**
 * A subject's view may rest further off than BLEND_MAX_DISTANCE allows a hand-over to be flown
 * (the Mars ship's: 96 m times the visitor's zoom, up to 2.3, and times 1.3 on an upright
 * screen: 287 m), and taking or leaving it is one motion all the same. So the two poses of a
 * subject's hand-over may be as far apart as this many times the distance its view rests at,
 * where that is more: the view being left as it stands, the one being taken zoomed all the way
 * out (the wheel that chose it may still be turning while the camera is flown). The other end
 * is the view of a rover in or by the subject, nearer its point than the 0.3 of that distance
 * this leaves over (37 m and more wherever it counts, from 123 m up; the lens on the Mars
 * ship's bridge is 30 m at most from the ship's middle). The most it comes to is 373 m (287 x
 * 1.3) and no two worlds' centres are nearer than 1000 m, so nothing is flown between worlds.
 * Reckoned, not driven.
 */
const SUBJECT_BLEND_REACH = 1.3;
/** A scripted field of view is kept inside what a perspective camera can draw. */
const SCRIPT_FOV_MIN = 4;
const SCRIPT_FOV_MAX = 120;
/**
 * A photo view (see CameraApi.setPhotoView) is held to what a camera can aim, and no further:
 * how near, how far and how steep the visitor may go is photo mode's own business. Straight
 * up or down the aim has no "up" left.
 */
const PHOTO_PITCH_MAX = 88 * DEG;
/**
 * Taking the camera over eases from the pose it had into the photo view over this long (a cut
 * with reduced motion): the chase view frames the rover low and leans towards what it drove up
 * to, the orbit puts it in the middle. By the wall clock: the game's own stands still.
 */
const PHOTO_EASE_MS = 450;
/** Flying into the rover's eye and back out of it (camera/seat.ts), seconds; and out of it when the head cannot have the picture (it comes back in at the first). Cuts with reduced motion. */
const SEAT_BLEND = 0.8;
const SEAT_THROWN_BLEND = 0.5;
/**
 * The most a world may let the visitor raise the look above the rover, degrees
 * (`ViewHints.up`), and the most the raise and a room's lift come to together: short of
 * straight up, where the aim has no "up" left.
 */
const LOOK_UP_MAX = 85;
/** The rig's own numbers that the view from the rover's eye shares (camera/seat.ts): each has its one place above. */
const SEAT_RIG: SeatRig = {
  returnDelay: RETURN_DELAY,
  drivingSpeed: DRIVING_SPEED,
  returnPitch: RETURN_PITCH_RATE,
  orbitSmooth: ORBIT_SMOOTH,
  zoomSmooth: ZOOM_SMOOTH,
  stickYaw: STICK_YAW_RATE,
  stickPitch: STICK_PITCH_RATE,
  sightMargin: SIGHT_MARGIN,
  kick: FOV_KICK,
  widen: FOV_KICK_IN,
  narrow: FOV_KICK_OUT,
  tipFrom: AFLOAT_TIP_FROM,
  tipFull: AFLOAT_TIP_FULL,
};

/* ----------------------------------------------------------------- helpers */

type Mode = 'establish' | 'intro' | 'chase';

/** What the rig shows a script (`window.__zemanister.systems.camera.debug`). One object: read it, do not keep it. */
export interface CameraDebug {
  /** What placed the camera last ('seat': the view from the rover's own eye). */
  readonly view: 'photo' | 'free' | 'pinned' | 'scripted' | 'establish' | 'intro' | 'subject' | 'chase' | 'seat';
  /**
   * Times the chase view or a subject's was placed at once, not eased, since the page was
   * opened: a teleport, a recall, a change of world that was not carried, a jump, a view
   * handed over or back. A carry ('rover:shift') is none, and neither is a rover that flies.
   */
  readonly cuts: number;
  /** Metres from the lens to the pivot of the chase view or of a subject's, as the camera stands (from the seat: to the rover's centre). */
  readonly reach: number;
  /** Where that lens would rest with nothing in its way: the distance asked, the visitor's zoom included. */
  readonly full: number;
  /** The visitor's zoom, as `CameraApi.zoom`. */
  readonly zoom: number;
  /** The resting view a place has asked for (`setRest`), as `CameraApi.rest`: its pitch in radians (null: the rig's own), metres, degrees (0: none), degrees. One object, reused. */
  readonly rest: Readonly<{ pitch: number | null; distance: number; fov: number; lift: number }>;
  /** How far the visitor has raised the look above the rover, radians (`ViewHints.up`: a pull of the view past its floor); 0 on a world that has none. */
  readonly raise: number;
  /** Frames on which a ring's guard moved the lens: up over the floor as drawn, or in out of the land round the bore (contract/ring.ts). */
  readonly guarded: number;
  /** The view from the rover's own eye (camera/seat.ts): the choice, whether it has the picture and why not, the gaze, the lens, the neck. */
  readonly seat: SeatDebug;
}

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
  /** The same, in height: how far the look-at point is lowered after a rover that fell away. */
  offY: number;
  /** Angle by which the look is raised above where it would point (a place's resting view: `setRest`'s `lift`); 0 for every other view. */
  raise: number;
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
  offY: 0,
  raise: 0,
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
const _near = new THREE.Vector3();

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
  /** How far apart the two poses of the hand-over in flight may be before it cuts instead: the rig's own BLEND_MAX_DISTANCE, or more for a subject's (see SUBJECT_BLEND_REACH). */
  let blendReach: number = BLEND_MAX_DISTANCE;
  /** The hand-over in flight is the seat's own: into the rover's eye or out of it (camera/seat.ts). It keeps the eye's clearance over the ground and the lifted water all the way (see `applyBlend`). */
  let blendEye = false;
  /**
   * Photo mode has the camera (see CameraApi.setPhotoView). Its orbit is placed the way every
   * view is; what placing a view overwrites (the pose, the field of view, the ground's lift
   * and the yaw on record) is kept, to be handed back exactly as it was.
   */
  let photo = false;
  const photoOrbit = makeView();
  const photoFromP = new THREE.Vector3();
  const photoFromQ = new THREE.Quaternion();
  let photoFromFov: number = CONFIG.camera.fov;
  let photoFromLift = 0;
  let photoFromYaw = 0;
  /** When it was taken over, `performance.now()` milliseconds. */
  let photoSince = 0;
  /**
   * What the chase view turns round in place of the rover (see CameraApi.setSubject). Kept,
   * not copied: it is read every frame. Its orbit is `about`; where the visitor or its rest
   * wants that orbit are these goals, kept apart from the chase view's own, which go on behind
   * the rover from where they were when the subject lets go.
   */
  let subject: CameraSubject | null = null;
  let aboutYaw = 0;
  let aboutPitch = PITCH;
  /** The swing back behind the subject's heading, 1/s: from a standstill after a drag. */
  let aboutRate = 0;
  let aboutManual = false;
  let aboutIdle = 0;
  /** A subject was set and has not been placed yet: its view lands on its rest (the hand-over eases the camera, not the orbit). */
  let aboutFresh = false;
  /** Metres from the subject's point at which the probe's rays start: what is nearer is the subject itself (see SUBJECT_NEAR). */
  let aboutNear = 0;
  /**
   * Where the world in the picture stands off its physics for the view `render` placed last:
   * a subject's `offset` (a ship that climbs or lands), zero for every other view.
   */
  let worldX = 0;
  let worldY = 0;
  let worldZ = 0;
  /** Debug: what placed the camera last, and how often the chase or a subject's view was placed at once. */
  let placedBy: CameraDebug['view'] = 'establish';
  /** What had placed it when photo mode took it over: handed back with the pose. */
  let photoFromBy: CameraDebug['view'] = 'establish';
  let cuts = 0;
  const restShown: { pitch: number | null; distance: number; fov: number; lift: number } = { pitch: null, distance: DISTANCE, fov: 0, lift: 0 };

  const orbit = createOrbitInput(
    ctx.canvas,
    () => mode === 'chase' && !pinned && !free && !scripted && !ctx.state.paused,
  );
  const delta: OrbitDelta = { yaw: 0, pitch: 0, zoom: 1 };

  const establish = makeView();
  const introFrom = makeView();
  const chase = makeView();
  const blend = makeView();
  /** The orbit round a subject (see `subject`). */
  const about = makeView();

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
  /** Where a place has asked the view to rest instead of at the rig's own pitch (see CameraApi.setRest); null: nobody has. */
  let restHint: number | null = null;
  /**
   * What else that hint may ask, for a room (see REST_RATE): the distance the lens rests at
   * (the rig's own DISTANCE when nobody asks), the least field of view in degrees (0: none)
   * and the angle the look is raised by, radians; and the distance as it stands now, eased.
   * (The lift as it stands is `chase.raise`.) Cleared wherever the pitch is.
   */
  let restDistance: number = DISTANCE;
  let restFov = 0;
  let restLift = 0;
  let restNow: number = DISTANCE;
  /** The most the resting view turns towards the middle of this world (see LEAN_RATE): what its data asks for, and what the frame allows. */
  let leanAsked = 0;
  let leanMax = 0;
  /** That turn as it stands now, radians, signed like a yaw. */
  let lean = 0;
  /** Half the picture's width as an angle, from the viewport's shape. */
  let frameHalf = 0;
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
  /** Height at which the rover last stood on something (or floated). */
  let standY = rover ? rover.position.y : 0;
  /** The rover went over an edge and is falling out of the world (see FALL_DROP), and for how long. */
  let lost = false;
  let lostTime = 0;

  /** Heading of the thing the establishing view keeps in shot on this world. (A bearing runs clockwise, a heading the other way.) */
  let featureHeading = -ESTABLISH_FEATURE_BEARING * DEG;
  /** Where the chase view rests on this world: the rig's own PITCH, or what the world's data says (`ViewHints.pitch`). */
  let worldPitch: number = PITCH;
  /**
   * How far the visitor may raise the look above the rover on this world (`ViewHints.up`),
   * radians, 0 where they may not; and how far they have: a pull of the view past its floor
   * goes on as this, and it is given back as a drag is.
   */
  let worldUp = 0;
  let handRaise = 0;
  /** The point the view placed last turns round (an orbit's pivot, what a director's shot looks at): a ring's guard brings the lens in towards it. */
  const turnsRound = new THREE.Vector3();
  /** Debug: frames on which a ring's guard moved the lens. */
  let guarded = 0;
  /** What stands in the middle of this world and is no ground: its centre (at y = 0) and its radius with the margin; 0 for none. */
  let bodyX = 0;
  let bodyZ = 0;
  let bodyRadius = 0;
  const fallRay = new ctx.rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  let boosting = false;
  // Derived from the viewport shape on every resize.
  let baseFov: number = CONFIG.camera.fov;
  let frameDropLevel = FRAME_DROP;
  let distanceScale = 1;
  let fov = baseFov;

  /**
   * What the camera must stay above: the terrain, or the liquid where that lies over it (the
   * lake bed is 3 m down). By the body, not by `levelAt`: that one answers only for water a
   * thing can float in, and a lava lake is as opaque from below as a sea. Where the water is
   * lifted (a wave), over the lifted surface.
   */
  const ground = (x: number, z: number): number => {
    const height = terrain ? terrain.heightAt(x, z) : 0;
    // On a ring the floor is drawn rolled up (contract/ring.ts): the lens stays over it where
    // the picture has it. (Void stays void: there is no floor to roll.)
    const floor = height > VOID_BELOW ? height + ringRiseAt(x, z) : height;
    const water = ctx.water;
    const body = water ? water.bodyAt(x, z) : null;
    // Over the liquid as it stands, and over whatever lifts it just now (a wave: WaterApi.lift), or the lens would look out through the back of the wall.
    return body && water ? Math.max(floor, body.level + water.liftAt(x, z) + WATER_MARGIN) : floor;
  };

  /** The lean this world asks for, held to what the picture's width allows. */
  function fitLean(): void {
    leanMax = Math.min(leanAsked, LEAN_OF_FRAME * frameHalf);
    if (leanMax <= 0) lean = 0;
  }

  /** Where the view rests: straight behind the nose, turned by the lean where the world asks for one. */
  const restYaw = (heading: number): number => (leanMax > 0 ? heading + lean : heading);

  /** Forget what a place asked of the resting view (`setRest`): the pitch, and a room's distance, lens and lift with it. */
  function clearRest(): void {
    restHint = null;
    restDistance = DISTANCE;
    restFov = 0;
    restLift = 0;
  }

  /** Take on a world's view: its far plane, what its establishing and resting views frame, what the camera must stay out of. */
  function applyWorld(world: WorldDef): void {
    featureHeading = -(world.view?.featureBearing ?? ESTABLISH_FEATURE_BEARING) * DEG;
    worldPitch = world.view?.pitch !== undefined ? world.view.pitch * DEG : PITCH;
    worldUp = Math.min(LOOK_UP_MAX, Math.max(0, world.view?.up ?? 0)) * DEG;
    handRaise = 0;
    leanAsked = Math.max(0, world.view?.lean ?? 0) * DEG;
    fitLean();
    const far = world.view?.far ?? CONFIG.camera.far;
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    const body = world.map?.body;
    bodyX = world.center[0];
    bodyZ = world.center[1];
    bodyRadius = body ? body.radius + BODY_MARGIN : 0;
  }

  /**
   * How far from `from` towards `to` the way is clear of the world's body, or Infinity if the
   * line never enters it (or starts inside: nothing to keep out of then).
   */
  function bodyClearance(from: THREE.Vector3, to: THREE.Vector3): number {
    if (bodyRadius <= 0) return Infinity;
    const ox = from.x - bodyX;
    const oy = from.y;
    const oz = from.z - bodyZ;
    const inside = ox * ox + oy * oy + oz * oz - bodyRadius * bodyRadius;
    if (inside <= 0) return Infinity;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-3) return Infinity;
    const along = (ox * dx + oy * dy + oz * dz) / length;
    const root = along * along - inside;
    if (root < 0) return Infinity;
    const hit = -along - Math.sqrt(root);
    return hit >= 0 && hit <= length ? hit : Infinity;
  }

  /** Whatever placed it, the camera itself is never inside the world's body: out along the radius. */
  function keepOutOfBody(point: THREE.Vector3): void {
    if (bodyRadius <= 0) return;
    const ox = point.x - bodyX;
    const oz = point.z - bodyZ;
    const away = Math.hypot(ox, point.y, oz);
    if (away >= bodyRadius) return;
    if (away < 1e-3) {
      point.y = bodyRadius;
      return;
    }
    const out = bodyRadius / away;
    point.set(bodyX + ox * out, Math.abs(point.y) * out, bodyZ + oz * out);
  }

  /** Is there anything fixed under the rover to land on before it falls out of its world? */
  function somethingBelow(position: THREE.Vector3): boolean {
    const fallY = ctx.worlds.current.fallY;
    if (position.y <= fallY) return false;
    fallRay.origin.x = position.x;
    fallRay.origin.y = position.y;
    fallRay.origin.z = position.z;
    const flags = ctx.rapier.QueryFilterFlags.ONLY_FIXED | ctx.rapier.QueryFilterFlags.EXCLUDE_SENSORS;
    return ctx.physics.world.castRay(fallRay, position.y - fallY, true, flags) !== null;
  }

  function fitViewport(): void {
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    const needed = (2 * Math.atan(Math.tan(MIN_HORIZONTAL_FOV / 2) / aspect)) / DEG;
    baseFov = clamp(needed, CONFIG.camera.fov, MAX_FOV);
    frameHalf = Math.atan(Math.tan((baseFov * DEG) / 2) * aspect);
    fitLean();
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

  /** Whether the seat had the last frame of the rig's last branch, and whether this frame's picture is from it (`CameraApi.seated`). */
  let inSeat = false;
  let seated = false;
  /** The boost's kick as the seat's lens has it, degrees: eased here as `setFov` eases it for the chase view, so that the seat's own zoom, which is eased already, is not eased twice. */
  let seatKick = 0;
  /**
   * What the rover's eye must stay above at (x, z): the rig's own `ground` (the terrain, or the
   * liquid over it as it stands lifted), but not a deck the rover has fallen under. Asked by
   * the seat for its lens, and by a flight into the eye or out of it (`applyBlend`).
   */
  function eyeGround(x: number, z: number): number {
    // A deck over a rover that has fallen under it is a ceiling, which the neck's sweep
    // judges; it is no ground over the eye (carried in under Saturn's rings the eye is
    // metres below a band's top, and the seat would stand down "awash" in mid-fall). By the
    // rig's own test of a rover sunk under a floor (FALL_UNDER), and only where the ground
    // is decks: a deck has an underside, a heightfield has none (a nose jammed into a steep
    // bank IS under the ground there). Nothing else is left out with it: no world of decks
    // has a liquid.
    if (rover && terrain && ctx.worlds.current.surface === 'platforms') {
      const deck = terrain.heightAt(x, z);
      if (deck > VOID_BELOW && rover.position.y + PIVOT_LIFT < deck - FALL_UNDER) return NO_GROUND;
    }
    return ground(x, z);
  }
  /** The view from the rover's own eye (camera/seat.ts). */
  const seat = createSeat(ctx, probe, {
    get baseFov() {
      // A place's wider lens that is no room's (a port's, to look up at the ship: it carries
      // no distance) is the chase view's own lens there, and the seat's. A room's is for a
      // lens that stands behind the rover in it: not taken.
      return restDistance === DISTANCE ? Math.max(baseFov, restFov) : baseFov;
    },
    get restTilt() {
      // A room's hint (it carries a distance) says where a lens fits; from the seat it says nothing.
      return restHint === null || restDistance !== DISTANCE ? 0 : worldPitch - restHint + restLift;
    },
    get hinted() {
      return restHint !== null || restDistance !== DISTANCE;
    },
    ground: eyeGround,
    keepOut: keepOutOfBody,
    get held() {
      // In the order `update` gives the camera away.
      return photo ? 'photo' : free || pinned ? 'test' : scripted ? 'scripted' : mode !== 'chase' ? 'start' : subject ? 'subject' : null;
    },
    get blend() {
      return blendSeconds > 0 ? blendSeconds - blendTime : 0;
    },
    get seated() {
      return seated;
    },
    viewKey() {
      // At a ship's helm the key is the helm's own switch between its two views: the helm
      // hears it as it hears a press of Hop (world/flight/helm.ts), every press goes to the
      // other view, and the visitor's choice of view and the zoom stand. (The zoom is not
      // sent across the helm's line for it: the helm chooses by a CROSSING, and after a press
      // of Hop the zoom is on the wrong side to cross.)
      return ctx.flight?.helm === true;
    },
    cut() {
      // Asked for by hand (`setView`'s `cut`: checks): no flight at all, so a hand-over still
      // in flight ends here. (Not where the cut is taken: a director's shot let go begins its
      // hand-back and asks for a fresh view on the same call.)
      snapPending = true;
      blendSeconds = 0;
    },
    rig: SEAT_RIG,
  });

  /** Remember the view as it is now, to ease away from over `seconds` (0: cut). */
  function beginBlend(seconds: number): void {
    // Every hand-over begins with the rig's own reach: only `setSubject` widens it, for the one it begins.
    blendReach = BLEND_MAX_DISTANCE;
    // (And as nobody's flight to or from the rover's eye: the seat says so of the ones it begins.)
    blendEye = false;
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
    if (blendTime >= blendSeconds || blendFromP.distanceToSquared(camera.position) > blendReach * blendReach) {
      blendSeconds = 0;
      return;
    }
    const t = ease(blendTime / blendSeconds);
    _live.copy(camera.quaternion);
    camera.position.lerpVectors(blendFromP, camera.position, t);
    camera.quaternion.slerpQuaternions(blendFromQ, _live, t);
    // The straight line between two clear views can cross a rise. Lift over it, most in the
    // middle and not at all at either end, so neither pose is disturbed. (The ground where the
    // picture has it: see `worldX`.)
    const floor = ground(camera.position.x - worldX, camera.position.z - worldZ) + worldY + GROUND_MARGIN;
    if (camera.position.y < floor) camera.position.y += (floor - camera.position.y) * Math.sin(Math.PI * t);
    // A flight into the rover's eye or out of it keeps what the eye itself keeps over the
    // ground and the water as it stands lifted, on every frame of it and not only in its
    // middle. The eye is left when a surface has risen over it (a wave's wall: 'awash'), and
    // the pose the flight begins from stands still in the world while that surface goes on
    // rising: without this the first frames of the way out are from under the water (the
    // ease has moved the lens a thirtieth of the way after a sixth of the flight: reckoned,
    // not seen). Both ends of such a flight keep SIGHT_MARGIN or more already (the eye by its
    // own rule, the chase view by GROUND_MARGIN), so neither is disturbed.
    if (blendEye) {
      const least = eyeGround(camera.position.x - worldX, camera.position.z - worldZ) + worldY + SIGHT_MARGIN;
      if (camera.position.y < least) camera.position.y = least;
    }
    applyFov(lerp(blendFromFov, fov, t));
  }

  /** Look through the director's shot, exactly as it stands this frame. */
  function updateScripted(shot: CameraShot, dt: number): void {
    const from = shot.position;
    const to = shot.target;
    // (A shot knows of no world that stands off its physics: its hand-over is lifted over the ground as it stands.)
    worldX = worldY = worldZ = 0;
    // A shot that is not ready yet (NaN) must not reach the camera: hold the last good view.
    if (Number.isFinite(from.x + from.y + from.z + to.x + to.y + to.z)) {
      camera.position.set(from.x, from.y, from.z);
      camera.lookAt(to.x, to.y, to.z);
      const roll = shot.roll;
      if (roll !== undefined && roll !== 0 && Number.isFinite(roll)) camera.rotateZ(roll);
      viewYaw = Math.atan2(from.x - to.x, from.z - to.z);
      turnsRound.set(to.x, to.y, to.z);
    }
    const wanted = shot.fov;
    fov = wanted !== undefined && Number.isFinite(wanted) ? clamp(wanted, SCRIPT_FOV_MIN, SCRIPT_FOV_MAX) : baseFov;
    applyFov(fov);
    applyBlend(dt);
    applyShake(dt);
  }

  const frameDrop = (pitch: number): number =>
    lerp(frameDropLevel, FRAME_DROP_STEEP, smoothstep(pitch, STEEP_FROM, STEEP_TO)) * baseFov * DEG;

  /** Zooming out lifts the camera a little for overview; zooming in drops it for drama. (From the world's own resting pitch, where its data names one: see `worldPitch`.) */
  function restPitch(): number {
    return zoomSmooth >= 1
      ? lerp(worldPitch, PITCH_ZOOMED_OUT, Math.log(zoomSmooth) / Math.log(ZOOM_MAX))
      : lerp(worldPitch, PITCH_ZOOMED_IN, Math.log(zoomSmooth) / Math.log(ZOOM_MIN));
  }

  /**
   * The visitor turns the chase view's pitch by `by` radians (a drag, a pad's right stick, the
   * look keys): held to `pitchFloor` … PITCH_MAX. On a world where the look may be raised
   * (`worldUp`), what would go past the floor goes on as a raise of the aim instead, and a
   * pull the other way takes that raise off before it lifts the lens again. Not for a
   * weightless rover, whose lens may go under it.
   */
  function turnPitch(by: number, pitchFloor: number, afloat: boolean): void {
    let turn = by;
    if (worldUp > 0 && !afloat) {
      // A pull back down takes the raise off first; a pull past the floor goes on as a raise of the look.
      if (turn > 0 && handRaise > 0) {
        const back = Math.min(handRaise, turn);
        handRaise -= back;
        turn -= back;
      }
      const want = pitchGoal + turn;
      if (want < pitchFloor) handRaise = Math.min(worldUp, handRaise + pitchFloor - want);
    }
    pitchGoal = clamp(pitchGoal + turn, pitchFloor, PITCH_MAX);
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
   * chase camera, behind the rover or round a subject) adds structure avoidance and eases both
   * corrections, `cut` applies them at once.
   */
  function render(view: OrbitView, live: boolean, dt: number, cut: boolean): void {
    // A subject's view (see `subject`) may say that the world in the picture stands off its
    // physics (CameraSubject.offset). The view is then placed in the world's own space: its
    // pivot goes there by `- offset`, everything below asks the ground, the world's body and
    // the probe exactly as it always does, and the lens that comes of it is brought back by
    // `+ offset` before the camera is put there. Zero, and nothing moved, for every other view.
    const sub = view === about ? subject : null;
    const off = sub ? sub.offset : undefined;
    worldX = worldY = worldZ = 0;
    if (off !== undefined && Number.isFinite(off.x + off.y + off.z)) {
      worldX = off.x;
      worldY = off.y;
      worldZ = off.z;
      view.x -= worldX;
      view.y -= worldY;
      view.z -= worldZ;
    }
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
      // Left out of the probe: the rover's own body, or the subject's (its pivot is inside it).
      const body = sub ? (sub.body ?? undefined) : rover?.body;
      // Where the view is swinging to (see `leadYaw` below).
      const swingTo = sub ? aboutYaw : yawGoal;
      // Structures: look over what is low enough (see OVER_RISE), pull in for the rest. A cut
      // settles both at once, so it places the camera twice.
      let open = Infinity;
      let direct = Infinity;
      let rising = false;
      for (let pass = cut ? 2 : 1; pass > 0; pass--) {
        const elevation = level + over;
        if (over > 0) orbitPoint(_camera, view, dirX, dirZ, elevation, full);
        // The rendered yaw trails its goal by 1 / ORBIT_SMOOTH seconds, which gives the swing rate.
        const leadYaw = view.yaw + (swingTo - view.yaw) * ORBIT_SMOOTH * CLIP_LEAD_TIME;
        const reach = Math.cos(elevation) * full;
        _lead.set(view.x + Math.sin(leadYaw) * reach, _camera.y, view.z + Math.cos(leadYaw) * reach);
        // Round a subject the rays start a share of its distance out along the line to the lens
        // (see SUBJECT_NEAR): what is nearer its point is the subject itself, and what a ray
        // finds is that much further from the point than the ray went.
        const skipped = sub !== null && aboutNear < full ? aboutNear : 0;
        const from = skipped > 0 ? _near.copy(_camera).sub(_pivot).multiplyScalar(skipped / full).add(_pivot) : _pivot;
        open = probe.clearance(from, _camera, _right, _lead, body) - OCCLUDE_MARGIN + skipped;
        direct = probe.direct + skipped;
        // The globe or the hole in the middle of the world blocks the view like a wall does.
        const round = bodyClearance(_pivot, _camera);
        if (round < open) open = round;
        if (round < direct) direct = round;

        // In open ground this is where it ends: nothing in the way, nothing raised.
        let overGoal = 0;
        if (open < full || over > 0) {
          // How far the unraised view is free.
          let low = open;
          if (over > 0) {
            orbitPoint(_trial, view, dirX, dirZ, level, full);
            low = probe.clearance(_pivot, _trial, _right, _trial, body) - OCCLUDE_MARGIN;
          }
          // (Never round a subject: its view is not raised over anything, only pulled in.)
          const wanted = sub === null && low < full && (over > 0 || (rover !== undefined && Math.abs(rover.speed) < OVER_MAX_SPEED));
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
      // (Not round a weightless rover: see YAW_RATE_AFLOAT. Nor round a subject: it is no rover at rest under an arch.)
      const calm = sub === null && rover && rover.weightless !== true ? 1 - smoothstep(Math.abs(rover.speed), CLUTTER_SLOW, CLUTTER_FAST) : 0;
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
    // Whatever the easing above is still catching up on, the camera itself never dips into the
    // ground, nor into what stands in the middle of the world.
    keepOutOfBody(_camera);
    const floor = ground(_camera.x, _camera.z) + GROUND_MARGIN;
    if (_camera.y < floor) _camera.y = floor;
    // Back from the world's own space to the picture's (see the top): the lens, and the pivot it was placed round.
    if (worldX !== 0 || worldY !== 0 || worldZ !== 0) {
      _camera.x += worldX;
      _camera.y += worldY;
      _camera.z += worldZ;
      view.x += worldX;
      view.y += worldY;
      view.z += worldZ;
    }
    camera.position.copy(_camera);

    // Aim above the pivot by whatever height puts it `drop` below the centre of the frame.
    // (The floor on `run` keeps the aim point off the lens when the camera is directly overhead.)
    const run = Math.max(Math.hypot(_camera.x - view.x, _camera.z - view.z), 0.01);
    const height = _camera.y - view.y;
    const aim = height - run * Math.tan(Math.atan2(height, run) - view.drop);
    // A room's rest may raise the look (`setRest`'s lift): the point aimed at goes up by what
    // turns the view that many degrees at the lens's distance; the rover stays where the pitch
    // puts it, lower in the picture.
    const lifted = view.raise > 0 ? Math.tan(view.raise) * Math.hypot(run, height) : 0;
    camera.lookAt(view.x + view.offX, view.y + aim + view.offY + lifted, view.z + view.offZ);
    viewYaw = view.yaw;
    turnsRound.set(view.x, view.y, view.z);
  }

  /**
   * On a ring (contract/ring.ts) the land is drawn rolled up round the rover, and a lens that
   * stands where the flat world has nothing may be under the floor as drawn, or out through
   * the land overhead. Whatever view placed it (the test views apart, which are exact), the
   * lens is kept RING.lens over the drawn floor near the rover and that far inside the bore
   * everywhere else, or as near to that as its own line comes: it is brought in along the
   * line to what it turns round and never off that line, so a lens whose line has no point
   * that far in (round a rover afloat in a pond, which lies under the floor) is moved a
   * little or not at all, and never thrown onto the rover. Nothing off a ring, and nothing
   * once a craft has left through the open face (the lens is then outside the strip's width).
   */
  function ringGuard(): void {
    if (!ROLL.active || free || pinned) return;
    const at = camera.position;
    if (!(Math.abs(at.x - ROLL.middle) < RING.width / 2)) return;
    let moved = false;
    // Near the rover the level column is flat and the bore is not: the floor as drawn. (A subject's view and a sunk world ask their ground at `point - offset` in the follow itself.)
    // Not the seat's lens: that is at the rover's head or it is not the seat's, it follows the
    // same ground by its own AWASH and stands down beyond it (camera/seat.ts); lifted here it
    // would leave the head (afloat in a pond the eye stands less than RING.lens over the water).
    if (ROLL.floor === 0 && subject === null && !seated) {
      const least = ground(at.x, at.z) + RING.lens;
      if (at.y < least) {
        at.y = least;
        moved = true;
      }
    }
    // Far along the ring and above the axis: the bore, a subject's view and a sunk ring's included.
    const dz = at.z - ROLL.centre;
    const dy = at.y - (ROLL.floor + RING.radius);
    const most = RING.radius - RING.lens;
    if ((Math.abs(dz) > 4 * ROLL.flat || dy > 0) && dy * dy + dz * dz > most * most) {
      // In along its own line towards the point it turns round: to the first point of that
      // line that is inside; where the line has none, to its nearest point to the axis (the
      // lens itself when the line runs outward: it stays). The two meet where a line gains or
      // loses its way in, so the lens does not jump there. And never nearer that point than
      // the rig ever brings a lens to what it turns round: MIN_DISTANCE. (One step is left,
      // the clause's own edge: a lens that is already outside as it passes four level columns
      // from the centre is moved at once by what the rule asks there: round a rover afloat
      // in a pond, with the view at its floor, 0.7 m at the resting distance and 1.2 m zoomed
      // right out. Reckoned, not driven.)
      const ex = turnsRound.x - at.x;
      const ey = turnsRound.y - at.y;
      const ez = turnsRound.z - at.z;
      const length = Math.hypot(ex, ey, ez);
      const reach = length > MIN_DISTANCE ? 1 - MIN_DISTANCE / length : 0;
      let share = 0;
      const a = ey * ey + ez * ez;
      if (a > 1e-9) {
        const b = dy * ey + dz * ez;
        const root = b * b - a * (dy * dy + dz * dz - most * most);
        share = Math.min(reach, Math.max(0, root >= 0 ? (-b - Math.sqrt(root)) / a : -b / a));
      }
      if (share > 0) {
        at.x += ex * share;
        at.y += ey * share;
        at.z += ez * share;
        moved = true;
      }
    }
    if (moved) guarded++;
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
    const yaw = featureHeading + ESTABLISH_FEATURE_BIAS * halfFov - aimTurn + sway * Math.sin(establishPhase);

    establish.x = centre.center[0];
    establish.z = centre.center[1];
    // (A place's disc is level at 0 on every world; where its centre is no ground, that is the height.)
    const level = ground(establish.x, establish.z);
    establish.y = (level > VOID_BELOW ? level : 0) + ESTABLISH_LIFT;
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

    // Weightless (see YAW_RATE_AFLOAT): how fast it climbs, and how low the view may go.
    const afloat = rover.weightless === true;
    const climb = afloat && Number.isFinite(rover.velocity.y) ? rover.velocity.y : 0;
    const pitchFloor = afloat ? PITCH_MIN_AFLOAT : PITCH_MIN;
    // (The mode ended with no cut, the view still under the rover: back over the ground.)
    if (!afloat && pitchGoal < PITCH_MIN) pitchGoal = PITCH_MIN;

    const orbited = orbit.take(delta);
    zoom = clamp(zoom * delta.zoom, ZOOM_MIN, ZOOM_MAX);
    if (orbited) {
      manual = true;
      idle = 0;
      yawGoal += delta.yaw;
      turnPitch(delta.pitch, pitchFloor, afloat);
    }
    // A pad's right stick and the keyboard's look keys look round while the rover is weightless,
    // on its wheels wherever it is aboard a ship (every deck has glass to look out of, and no
    // other way to with a pad), and on a world where the look may be raised (there is no other
    // way to look up without a pointer).
    if ((afloat || ctx.flight?.aboard != null || worldUp > 0) && !ctx.state.inputLocked) {
      // As a drag: right looks right, down looks down.
      const look = ctx.input?.look;
      const lookX = look ? clamp(look.x + look.keys.x, -1, 1) : 0;
      const lookY = look ? clamp(look.y + look.keys.y, -1, 1) : 0;
      if (lookX !== 0 || lookY !== 0) {
        manual = true;
        idle = 0;
        yawGoal -= lookX * STICK_YAW_RATE * dt;
        turnPitch(lookY * STICK_PITCH_RATE * dt, pitchFloor, afloat);
      }
    }

    const speedDistanceGoal = SPEED_DISTANCE * smoothstep(absSpeed, 2, FAST_SPEED);
    let pivotY = position.y + PIVOT_LIFT;

    // Over an edge and falling out of the world? Only where the ground can end: one height
    // lookup a frame, and a ray while the rover is in the air over a void.
    const standing = rover.grounded || rover.swimming || afloat;
    if (standing || cut) {
      if (lost && !cut) beginBlend(FALL_RETURN);
      standY = position.y;
      lost = false;
    } else if (!lost && terrain) {
      const floor = terrain.heightAt(position.x, position.z);
      const sunk = floor > VOID_BELOW && pivotY < floor - FALL_UNDER;
      const dropped = floor <= VOID_BELOW && position.y < standY - FALL_DROP && !somethingBelow(position);
      if (sunk || dropped) {
        lost = true;
        lostTime = 0;
      }
    }

    // Where the lean wants to be: towards the middle of the world, by how far across the way
    // there the nose points. (Forward is (-sin h, -cos h): this is the sine of the angle from
    // the heading round to the middle, so the turn has the sign of a yaw.)
    let leanGoal = 0;
    if (leanMax > 0) {
      const dx = bodyX - position.x;
      const dz = bodyZ - position.z;
      const away = Math.hypot(dx, dz);
      // (Driven out over a world that ends in its own curve, the middle sinks behind the rover
      // and, once it has been carried round, lies the other way: the lean lets go with the
      // bend's weight, so it is nothing on both sides of the carry. No such world leans yet.)
      if (away > 1) leanGoal = (leanMax * (dz * Math.sin(rover.heading) - dx * Math.cos(rover.heading))) / away;
      if (edge.weight > 0) leanGoal *= 1 - edge.weight;
    }

    if (cut) {
      manual = false;
      idle = 0;
      handRaise = 0;
      zoomSmooth = zoom;
      speedDistance = speedDistanceGoal;
      followRate = YAW_RATE_CRAWL;
      lean = leanGoal;
      yawGoal = chase.yaw = restYaw(rover.heading);
      // (A cut lands where the view rests: on a place's hint, where one is set.)
      pitchGoal = chase.pitch = restHint === null ? restPitch() : clamp(restHint, pitchFloor, PITCH_MAX);
      aheadX = aheadZ = focusX = focusZ = 0;
      clip = Infinity;
      over = 0;
      chase.offY = 0;
    } else if (!lost) {
      pivotY = clamp(
        damp(chase.y, pivotY, PIVOT_HEIGHT_SMOOTH, dt),
        pivotY - PIVOT_HEIGHT_SLACK,
        pivotY + PIVOT_HEIGHT_SLACK,
      );
      chase.offY = damp(chase.offY, 0, FALL_LOOK_RATE, dt);
    }
    if (lost) {
      // Glide to a stop above the deck, and turn the view down after the rover.
      lostTime += dt;
      const follow = 1 - Math.exp(-FALL_FOLLOW * Math.max(0, 1 - lostTime / FALL_GLIDE) * dt);
      chase.x += (position.x - chase.x) * follow;
      chase.z += (position.z - chase.z) * follow;
      chase.offY = damp(chase.offY, position.y + PIVOT_LIFT - chase.y, FALL_LOOK_RATE, dt);
    } else {
      chase.x = position.x;
      chase.y = pivotY;
      chase.z = position.z;
    }

    zoomSmooth = damp(zoomSmooth, zoom, ZOOM_SMOOTH, dt);
    speedDistance = damp(speedDistance, speedDistanceGoal, SPEED_DISTANCE_SMOOTH, dt);
    // Where the lens rests: at the rig's own DISTANCE, or nearer where a place has asked for a
    // room's (`setRest`), eased, a cut landing on it; the speed's extra shrinks in proportion.
    // So does the lift of the look, to which the visitor's own raise of it is added (see
    // `turnPitch`): that follows the hand as the orbit does. (With nothing asked both stand
    // exactly where they were.)
    if (restNow !== restDistance) restNow = cut || Math.abs(restDistance - restNow) < 1e-3 ? restDistance : damp(restNow, restDistance, REST_RATE, dt);
    const raiseGoal = Math.min(restLift + handRaise, LOOK_UP_MAX * DEG);
    if (chase.raise !== raiseGoal) chase.raise = cut || Math.abs(raiseGoal - chase.raise) < 1e-4 ? raiseGoal : damp(chase.raise, raiseGoal, handRaise > 0 ? ORBIT_SMOOTH : REST_RATE, dt);
    chase.distance = restNow * distanceScale * zoomSmooth + speedDistance * (restNow / DISTANCE);

    if (manual) {
      if (orbit.dragging) idle = 0;
      else if (absSpeed > DRIVING_SPEED || ctx.input?.state.throttle) idle += dt;
      // Weightless, going up or down is driving on too.
      else if (afloat && (Math.abs(climb) > DRIVING_SPEED || ctx.input?.state.hop || ctx.input?.state.boost)) idle += dt;
      if (idle >= RETURN_DELAY) {
        manual = false;
        // Start the swing back from a standstill so handing control back is not a lurch.
        followRate = 0;
      }
    }
    if (!manual) {
      // A look the visitor raised comes back down as the pitch does.
      if (handRaise > 0) handRaise = handRaise < 1e-4 ? 0 : damp(handRaise, 0, RETURN_PITCH_RATE, dt);
      // Follow the nose, not the velocity: reversing or spinning on the spot must not whip the view round.
      let rate =
        speed < -0.5
          ? YAW_RATE_REVERSE
          : afloat
            ? YAW_RATE_AFLOAT
            : lerp(YAW_RATE_CRAWL, YAW_RATE_FAST, smoothstep(speed, 0.6, YAW_FAST_SPEED));
      // (Afloat no wheel touches anything, but the heading is as steady as on the ground. The
      // same weightless.)
      if (!rover.grounded && !rover.swimming && !afloat) rate *= YAW_AIRBORNE;
      // Nose pointing at the sky or the ground: the heading is meaningless, hold the view.
      // The same for a rover tumbling out of the world.
      if (lost || Math.hypot(rover.forward.x, rover.forward.z) < 0.35) rate = 0;
      followRate = damp(followRate, rate, YAW_RATE_EASE, dt);
      // The lean goes by the nose too: held through a tumble, lazy in the air.
      if (leanMax > 0 && rate > 0) lean = damp(lean, leanGoal, rover.grounded || rover.swimming ? LEAN_RATE : LEAN_RATE * YAW_AIRBORNE, dt);
      const swing = wrapPi(restYaw(rover.heading) - yawGoal) * (1 - Math.exp(-followRate * dt));
      yawGoal += clamp(swing, -YAW_SPEED_MAX * dt, YAW_SPEED_MAX * dt);
      // Where the view rests: at the rig's own pitch, or where a place has asked for (`setRest`),
      // as low as a drag may take it and no lower.
      let rest = restHint === null ? restPitch() : clamp(restHint, pitchFloor, PITCH_MAX);
      if (afloat) {
        // Weightless, the rig's own resting pitch tips with the climb: under a rising rover, over
        // a sinking one. (A place's hint is where the view rests whichever way the rover goes.)
        if (restHint === null) rest = lerp(rest, climb > 0 ? PITCH_RISING : PITCH_SINKING, smoothstep(Math.abs(climb), AFLOAT_TIP_FROM, AFLOAT_TIP_FULL));
        // And no steeper than keeps the lens under what is over the rover (see AFLOAT_HEADROOM):
        // one ray straight up from the pivot, as far as the lens stands off.
        _trial.set(chase.x, chase.y, chase.z);
        const headroom = probe.reach(_trial, 0, 1, 0, chase.distance, rover.body);
        if (headroom < chase.distance) {
          const steepest = Math.asin(clamp((headroom - AFLOAT_HEADROOM) / chase.distance, -1, 1));
          if (rest > steepest) rest = steepest;
          // A cut lands on the resting view, so it lands under the ceiling too.
          if (cut && pitchGoal > steepest) pitchGoal = chase.pitch = steepest;
        }
      }
      pitchGoal = damp(pitchGoal, rest, RETURN_PITCH_RATE, dt);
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
    let aheadBlend = 1 - Math.exp(-LOOK_AHEAD_RATE * dt);
    if (lost) {
      // After a rover that fell away the view looks at the rover itself, however far it has
      // gone, but never nearer the lens than the pivot the rig stopped on: one brought back
      // under the camera (Saturn's pull sweeps it in beneath the band it left) would turn the
      // view through straight down, where lookAt flips: half a turn in one frame.
      ax = position.x - chase.x;
      az = position.z - chase.z;
      const awayX = -Math.sin(chase.yaw);
      const awayZ = -Math.cos(chase.yaw);
      const along = ax * awayX + az * awayZ;
      if (along < 0) {
        ax -= awayX * along;
        az -= awayZ * along;
      }
      aheadBlend = 1 - Math.exp(-FALL_LOOK_RATE * dt);
    }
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
    // Split along the view as it would stand without the lean. A leaned view sees the way
    // ahead from one side, and the look-ahead would pan it straight back off what the lean is
    // there to show (a fifth of the turn at speed).
    const splitYaw = leanMax > 0 ? chase.yaw - lean : chase.yaw;
    const viewX = -Math.sin(splitYaw);
    const viewZ = -Math.cos(splitYaw);
    const trim = lost ? 0 : (shiftX * viewX + shiftZ * viewZ) * (1 - SHIFT_DEPTH);
    chase.offX = shiftX - viewX * trim;
    chase.offZ = shiftZ - viewZ * trim;
  }

  /* ------------------------------------------------------------- subject */

  /**
   * Advance the view round a subject by one frame (see CameraApi.setSubject): the chase view's
   * orbit, zoom and rest, round a point that is not the rover. With `fresh` (the subject was
   * just set) it lands on its rest, behind the subject's heading; the hand-over eases the
   * camera, not the orbit. False, and nothing touched, while the subject is not ready (NaN):
   * the last good view holds.
   */
  function updateSubject(s: CameraSubject, dt: number, fresh: boolean): boolean {
    const at = s.position;
    if (!Number.isFinite(at.x + at.y + at.z + s.heading + s.distance)) return false;

    // The visitor's, as round the rover: a drag, the wheel or a pinch, a pad's right stick.
    const orbited = orbit.take(delta);
    zoom = clamp(zoom * delta.zoom, ZOOM_MIN, ZOOM_MAX);
    let looking = orbit.dragging;
    if (orbited) {
      looking = true;
      aboutYaw += delta.yaw;
      aboutPitch = clamp(aboutPitch + delta.pitch, PITCH_MIN_AFLOAT, PITCH_MAX);
    }
    if (!ctx.state.inputLocked) {
      const look = ctx.input?.look;
      if (look && (look.x !== 0 || look.y !== 0)) {
        looking = true;
        aboutYaw -= look.x * STICK_YAW_RATE * dt;
        aboutPitch = clamp(aboutPitch + look.y * STICK_PITCH_RATE * dt, PITCH_MIN_AFLOAT, PITCH_MAX);
      }
    }
    if (looking) {
      aboutManual = true;
      aboutIdle = 0;
    }

    // Where it rests: at the rig's own pitch or a place's hint (the pitch alone: a room's
    // distance, lens and lift are for the view behind the rover), as low as the lens may go.
    const rest = restHint === null ? restPitch() : clamp(restHint, PITCH_MIN_AFLOAT, PITCH_MAX);
    if (fresh) {
      aboutManual = false;
      aboutIdle = 0;
      aboutRate = 0;
      aboutYaw = about.yaw = s.heading;
      aboutPitch = about.pitch = rest;
    } else {
      if (aboutManual) {
        // Left alone for RETURN_DELAY it goes back by itself, wherever the rover is: nobody drives a subject.
        aboutIdle += dt;
        if (aboutIdle >= RETURN_DELAY) {
          aboutManual = false;
          // From a standstill, so that handing the view back is not a lurch.
          aboutRate = 0;
        }
      }
      if (!aboutManual) {
        aboutRate = damp(aboutRate, SUBJECT_YAW_RATE, YAW_RATE_EASE, dt);
        const swing = wrapPi(s.heading - aboutYaw) * (1 - Math.exp(-aboutRate * dt));
        aboutYaw += clamp(swing, -YAW_SPEED_MAX * dt, YAW_SPEED_MAX * dt);
        aboutPitch = damp(aboutPitch, rest, RETURN_PITCH_RATE, dt);
      }
      about.yaw = damp(about.yaw, aboutYaw, ORBIT_SMOOTH, dt);
      about.pitch = damp(about.pitch, aboutPitch, ORBIT_SMOOTH, dt);
    }
    // (The zoom is one: it goes on from where the chase view had it, and back.)
    zoomSmooth = damp(zoomSmooth, zoom, ZOOM_SMOOTH, dt);

    // The pivot is the subject's point itself, as it stands this frame: no lift, no smoothing.
    about.x = at.x;
    about.y = at.y;
    about.z = at.z;
    const resting = Math.max(s.distance, MIN_DISTANCE) * distanceScale;
    about.distance = resting * zoomSmooth;
    // (Of the subject's own distance: what an upright screen adds to the view makes no hull larger.)
    aboutNear = Math.max(s.distance, MIN_DISTANCE) * SUBJECT_NEAR;
    const drop = s.drop;
    about.drop = drop !== undefined && Number.isFinite(drop) ? drop * baseFov * DEG : 0;
    return true;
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
      // A subject's view is of something else: where the rover is put neither cuts it nor
      // takes its rest. (The chase view cuts when the subject lets go, wherever the rover is by then.)
      if (subject) return;
      // The rover's interpolated position only catches up on the next frame; cut then.
      snapPending = true;
      // Wherever a place asked the view to rest, the rover is not there any more; nor is what the visitor had raised the look at.
      clearRest();
      handRaise = 0;
    }),
    ctx.events.on('rover:teleport', () => {
      if (subject) return;
      // Also for a short hop to a start mark, which the distance test below would not catch:
      // the view must be behind the new heading before a countdown ends, not swinging round.
      snapPending = true;
      clearRest();
      handRaise = 0;
    }),
    ctx.events.on('rover:shift', ({ dx, dz, dy }) => {
      // The rover was carried: round its world (src/contract/edge.ts), by a lift's platform
      // under its wheels, or with a ship that was put somewhere else (RoverApi.shift). That is
      // no teleport and nothing cuts: every place the rig keeps goes with the rover, here and
      // now, so that the next update finds what it would have found and places the same view,
      // moved by as much. Only places move: the angles, the zoom, the look-ahead, the shake
      // and the field of view are no places. In height too: round a world the two sides are
      // level (`dy` is 0), a lift and a ship carry it up and down.
      lastRover.x += dx;
      lastRover.y += dy;
      lastRover.z += dz;
      chase.x += dx;
      chase.y += dy;
      chase.z += dz;
      standY += dy;
      // A view that is somebody else's (a director's shot, a free view) stays where they put
      // it, and nothing of a subject's view moves: its point is its owner's to write.
      if (free || scripted || subject) return;
      if (mode === 'intro') {
        introFrom.x += dx;
        introFrom.y += dy;
        introFrom.z += dz;
      }
      if (blendSeconds > 0) {
        blendFromP.x += dx;
        blendFromP.y += dy;
        blendFromP.z += dz;
      }
      if (photo) {
        photoOrbit.x += dx;
        photoOrbit.y += dy;
        photoOrbit.z += dz;
        photoFromP.x += dx;
        photoFromP.y += dy;
        photoFromP.z += dz;
      }
      // The camera itself too, and its matrices: the sky, the far-cull and the sounds read
      // them before the rig's next turn, and must find the camera where the rover now is.
      camera.position.x += dx;
      camera.position.y += dy;
      camera.position.z += dz;
      camera.updateMatrixWorld();
    }),
    ctx.events.on('world:change', ({ to, carried }) => {
      // No view carries over from one world to the next: cut (this also ends an intro in
      // flight). Unless the rover was CARRIED there, in a ship or flying itself: it was not
      // placed, the picture is open space on both sides, and the view and its rest go on. Nor
      // is a subject's view cut by where the rover goes. Either way the new world's far plane
      // and body are taken on.
      if (carried !== true && !subject) {
        snapPending = true;
        clearRest();
      }
      applyWorld(worldById(to));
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
      const amount = clamp((dv - IMPACT_MIN_SPEED) * IMPACT_TRAUMA_PER_SPEED, 0, IMPACT_TRAUMA_MAX);
      // (A weightless rover's knocks count for less: see YAW_RATE_AFLOAT.)
      api.shake(rover.weightless === true ? Math.min(amount * AFLOAT_IMPACT_SHARE, AFLOAT_IMPACT_MAX) : amount);
    }),
    ctx.events.on('interact:focus', ({ item }) => {
      focus = item;
    }),
    ctx.events.on('interact:blur', ({ item }) => {
      if (focus === item) focus = null;
    }),
  ];

  /* ----------------------------------------------------------------- api */

  const api: CameraSystem & { readonly debug: CameraDebug } = {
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

    get away() {
      return scripted !== null || free !== null || subject !== null;
    },

    setSubject(next, opts) {
      if (next === subject) return;
      // Ease away from the view as it stands: into the subject's, or out of it to the chase
      // view. (Under a director's shot or a test view there is nothing of this to ease from:
      // that view goes on, and whichever follows it is cut to.)
      if (!scripted && !free && !pinned) {
        beginBlend(opts?.blend ?? 0);
        // One motion however far off a subject's view rests (see SUBJECT_BLEND_REACH): by the
        // view being left, as it stands (one that was set and never placed has no distance
        // yet), and by the furthest the one being taken can rest.
        const from = subject !== null && !aboutFresh ? about.distance : 0;
        const to = next !== null && Number.isFinite(next.distance) ? Math.max(next.distance, MIN_DISTANCE) * distanceScale * ZOOM_MAX : 0;
        blendReach = Math.max(BLEND_MAX_DISTANCE, SUBJECT_BLEND_REACH * Math.max(from, to));
      }
      subject = next;
      // A new subject lands on its rest, behind its heading. The drag or the zoom under way
      // goes on: the view is the visitor's on both sides.
      aboutFresh = next !== null;
      // Released: the chase view starts afresh, straight behind the rover wherever it is by now.
      if (!next) snapPending = true;
    },

    get subject() {
      return subject;
    },

    get zoom() {
      return zoomSmooth;
    },

    readOrbit(out) {
      if (seated) {
        // From the seat the camera is inside the rover: an orbit from here would look back at
        // its own deck. It begins straight behind the line of sight instead, an arm's length
        // out: taking the camera over pulls it back out of the head, looking where the visitor looked.
        out.yaw = wrapPi(viewYaw);
        out.pitch = -seat.pitch;
        out.distance = DISTANCE * distanceScale;
        out.fov = camera.fov;
        out.roll = 0;
        return out;
      }
      // About the pivot a photo view turns round, so that taking the camera over from here
      // moves nothing: it only turns it to put the rover in the middle of the frame.
      const at = rover ? rover.position : null;
      _trial.set(camera.position.x - (at ? at.x : 0), camera.position.y - (at ? at.y + PIVOT_LIFT : 0), camera.position.z - (at ? at.z : 0));
      const away = Math.max(_trial.length(), 1e-3);
      out.yaw = Math.atan2(_trial.x, _trial.z);
      // (A look the visitor has raised, on a world that lets them, is a pitch under level to a
      // photo view: `setPhotoView` turns it back into the same raise, and the picture stays.)
      out.pitch = worldUp > 0 && handRaise > 0 && placedBy === 'chase' ? -chase.raise : Math.asin(clamp(_trial.y / away, -1, 1));
      out.distance = away;
      out.fov = camera.fov;
      out.roll = 0;
      return out;
    },

    setPhotoView(view) {
      if (!view) {
        if (!photo) return;
        photo = false;
        // Exactly the view that was taken over. Nothing was updated meanwhile, so whichever
        // mode had the camera goes on from the state it stopped in.
        camera.position.copy(photoFromP);
        camera.quaternion.copy(photoFromQ);
        applyFov(photoFromFov);
        sightLift = photoFromLift;
        viewYaw = photoFromYaw;
        placedBy = photoFromBy;
        return;
      }
      // Nothing to orbit without a rover; and a view that is not ready (NaN) must not reach the camera.
      if (!rover || !Number.isFinite(view.yaw + view.pitch + view.distance + view.fov + view.roll)) return;
      const at = rover.position;
      if (!Number.isFinite(at.x + at.y + at.z)) return;
      if (!photo) {
        photo = true;
        photoFromP.copy(camera.position);
        photoFromQ.copy(camera.quaternion);
        photoFromFov = camera.fov;
        photoFromLift = sightLift;
        photoFromYaw = viewYaw;
        photoFromBy = placedBy;
        placedBy = 'photo';
        photoSince = performance.now();
        // Taken from the seat: the head is given back (`shown`: it is in the photograph, looking
        // where it looked) and the picture is the seat's no longer. The game is paused and no
        // update will say so, so it is said here. The seat is not left: nothing is updated
        // meanwhile, and the next seated frame goes on from the gaze, the crest and the rise it
        // stopped in, and takes the head again.
        seated = false;
        seat.shown(false);
      }
      photoOrbit.x = at.x;
      photoOrbit.y = at.y + PIVOT_LIFT;
      photoOrbit.z = at.z;
      photoOrbit.yaw = view.yaw;
      if (worldUp > 0 && view.pitch < 0) {
        // Where the look may be raised (`ViewHints.up`) a pitch under level keeps the lens
        // level and raises the look by as much: on a ring the land overhead is the picture.
        photoOrbit.pitch = 0;
        photoOrbit.raise = Math.min(worldUp, -view.pitch);
      } else {
        photoOrbit.pitch = clamp(view.pitch, -PHOTO_PITCH_MAX, PHOTO_PITCH_MAX);
        photoOrbit.raise = 0;
      }
      photoOrbit.distance = Math.max(view.distance, MIN_DISTANCE);
      // Placed like the establishing view: at once, over the ground and outside the world's
      // body, with the pivot in the middle of the frame (no drop, no look-ahead).
      render(photoOrbit, false, 0, true);
      // On a ring the photo view keeps the lens RING.lens over the floor as drawn and inside the
      // bore, as every other view of the rig's does (`ringGuard`). The game stands still in photo
      // mode and `update`, where the guard has its turn, is not run: so it has it here, before
      // the roll, the lens and the ease from the pose that was taken over.
      ringGuard();
      if (view.roll !== 0) camera.rotateZ(view.roll);
      const wanted = clamp(view.fov, SCRIPT_FOV_MIN, SCRIPT_FOV_MAX);
      // The first moments ease in from the pose that was taken over (see PHOTO_EASE_MS).
      const t = reduced ? 1 : (performance.now() - photoSince) / PHOTO_EASE_MS;
      if (t >= 0 && t < 1) {
        const share = ease(t);
        _live.copy(camera.quaternion);
        camera.position.lerpVectors(photoFromP, camera.position, share);
        camera.quaternion.slerpQuaternions(photoFromQ, _live, share);
        applyFov(lerp(photoFromFov, wanted, share));
      } else {
        applyFov(wanted);
      }
    },

    setRest(rest) {
      // Only numbers are kept: the chase view reads each where it reads its own (the resting
      // pitch, DISTANCE, the base field of view, the aim), and nothing else of the rig knows of
      // them. A field that is left out, or is no number, is no hint: the rig's own is back.
      const pitch = rest?.pitch;
      restHint = pitch !== undefined && Number.isFinite(pitch) ? pitch : null;
      const distance = rest?.distance;
      restDistance = distance !== undefined && Number.isFinite(distance) ? clamp(distance, REST_DISTANCE_MIN, DISTANCE) : DISTANCE;
      const wide = rest?.fov;
      restFov = wide !== undefined && Number.isFinite(wide) ? clamp(wide, REST_FOV_MIN, REST_FOV_MAX) : 0;
      const lift = rest?.lift;
      restLift = lift !== undefined && Number.isFinite(lift) ? clamp(lift, 0, REST_LIFT_MAX) * DEG : 0;
    },

    get rest() {
      restShown.pitch = restHint;
      restShown.distance = restDistance;
      restShown.fov = restFov;
      restShown.lift = Math.round((restLift / DEG) * 100) / 100;
      return restShown;
    },

    get view() {
      return seat.view;
    },

    get seated() {
      return seated;
    },

    setView(view, opts) {
      seat.set(view, opts?.cut === true);
    },

    debug: {
      get view() {
        return placedBy;
      },
      get cuts() {
        return cuts;
      },
      get reach() {
        const pivot = placedBy === 'subject' && subject ? subject.position : placedBy === 'seat' && rover ? rover.position : chase;
        return Math.hypot(camera.position.x - pivot.x, camera.position.y - pivot.y, camera.position.z - pivot.z);
      },
      get full() {
        return placedBy === 'subject' ? about.distance : chase.distance;
      },
      get zoom() {
        return zoomSmooth;
      },
      get rest() {
        return api.rest;
      },
      get raise() {
        return handRaise;
      },
      get guarded() {
        return guarded;
      },
      get seat() {
        return seat.debug;
      },
    },

    update(dt) {
      seated = false;
      place(dt);
      // Somebody else had this frame (a test view, a director's shot, a subject, the start
      // screen): the seat has the picture no longer, and comes back afresh.
      if (inSeat && !seated) {
        inSeat = false;
        seat.leave();
      }
      ringGuard();
      seat.shown(seated);
    },

    dispose() {
      seat.dispose();
      for (const off of unsubscribe) off();
      orbit.dispose();
      scripted = null;
      subject = null;
      photo = false;
      blendSeconds = 0;
      if (mode === 'intro') finishIntro();
      camera.fov = CONFIG.camera.fov;
      camera.far = CONFIG.camera.far;
      camera.updateProjectionMatrix();
    },
  };

  /**
   * One frame of the rig: whoever has the camera places it. A ladder: photo mode, the test
   * views, a director's shot, the start screen and its sweep, a subject's view, and last the
   * rover's own view, from behind it or from its eye.
   */
  function place(dt: number): void {
    if (photo) {
      // Photo mode holds the camera until it lets go (the game stands still meanwhile, so
      // this is only ever reached if something resumed it behind photo mode's back).
      if (rover) lastRover.copy(rover.position);
      return;
    }
    if (free || pinned) {
      // Test views: exact and immediate. A start that happens meanwhile skips its sweep.
      if (mode === 'intro') finishIntro();
      placedBy = free ? 'free' : 'pinned';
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
      placedBy = 'scripted';
      return;
    }

    if (rover) {
      // Further than JUMP and what its own speed covers in this frame: it was put there (see
      // JUMP). Not asked while the view turns round a subject: that view follows no rover.
      if (!subject) {
        const v = rover.velocity;
        const pace = Math.hypot(v.x, v.y, v.z);
        const reach = JUMP + (Number.isFinite(pace) ? pace * dt : 0);
        if (rover.position.distanceToSquared(lastRover) > reach * reach) snapPending = true;
      }
      lastRover.copy(rover.position);
    }
    // (A subject set during the sweep ends it too: its view is the chase view's, not the start screen's.)
    if (mode === 'intro' && (snapPending || subject)) finishIntro();

    if (mode === 'establish') {
      // (A shot released before the start has no chase view to ease to.)
      blendSeconds = 0;
      updateEstablish(dt);
      setFov(baseFov, dt, false);
      render(establish, false, dt, false);
      placedBy = 'establish';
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
      blend.offY = lerp(introFrom.offY, chase.offY, t);
      blend.raise = lerp(introFrom.raise, chase.raise, t);
      blendSeconds = 0;
      setFov(baseFov, dt, false);
      render(blend, false, dt, false);
      placedBy = 'intro';
      if (introTime >= INTRO_SECONDS) finishIntro();
      return;
    }

    if (subject) {
      // The chase view, turned round something else (see CameraApi.setSubject). What cuts
      // here is the rig's own doing: the subject was just set (it lands on its rest), or a
      // director's shot or a test view has let go (the angles stay the visitor's; only what
      // eases settles at once). Where the rover is put cuts nothing of it.
      const fresh = aboutFresh;
      if (!updateSubject(subject, dt, fresh)) return;
      const cut = snapPending || fresh;
      snapPending = false;
      aboutFresh = false;
      if (cut) cuts++;
      // The rig's own lens: a room's is for the view behind the rover, and nothing boosts a subject.
      setFov(baseFov, dt, cut);
      render(about, true, dt, cut);
      applyBlend(dt);
      applyShake(dt);
      placedBy = 'subject';
      return;
    }

    const cut = snapPending;
    snapPending = false;
    if (cut) cuts++;
    // The seat: wherever the chase view would have the picture, the visitor has chosen it and
    // the head can have it (camera/seat.ts). Turned into it or out of it, the camera is flown.
    const want = seat.wanted(dt);
    const turned = want !== inSeat;
    if (turned) {
      inSeat = want;
      // Out of it while it is still the visitor's choice: stood down, which is quicker. (A
      // hand-over somebody began on this frame, a subject let go, keeps its own length.)
      if (!cut && !(blendSeconds > 0 && blendTime === 0)) {
        beginBlend(!want && seat.view === 'cockpit' ? SEAT_THROWN_BLEND : SEAT_BLEND);
        // The seat's own flight: over the ground and the lifted water all the way, as the eye is (see `applyBlend`).
        blendEye = true;
      }
      if (!want) seat.leave();
    }
    // (Out of the seat the chase view starts afresh behind the rover, as after a director's shot.)
    const fresh = cut || turned;
    const kick = boosting && !reduced && rover ? FOV_KICK * smoothstep(Math.abs(rover.speed), 3, 12) : 0;
    if (inSeat) {
      const orbited = orbit.take(delta);
      const lens = seat.update(dt, fresh, delta, orbited, orbit.dragging);
      // A wheel-out the lens could not take goes to the rig's own zoom while that is under 1
      // (the visitor had zoomed the chase view in: at a ship's helm that chose the inside
      // view, and this is the way back out). The eased zoom follows, for `CameraApi.zoom`.
      if (seat.spare > 1 && zoom < 1) zoom = Math.min(1, zoom * seat.spare);
      zoomSmooth = damp(zoomSmooth, zoom, ZOOM_SMOOTH, dt);
      // No view of this frame stands off its physics, and the lens turns with the rover it is in.
      worldX = worldY = worldZ = 0;
      viewYaw = seat.yaw;
      if (rover) turnsRound.copy(rover.position);
      // The seat's lens as it has zoomed it (the viewport's, or a place's wider one that is no room's: the seat eases to that itself; a room's is the chase view's alone), and the boost's kick eased as `setFov` eases it.
      seatKick = fresh ? kick : damp(seatKick, kick, kick > seatKick ? FOV_KICK_IN : FOV_KICK_OUT, dt);
      fov = lens + seatKick;
      applyFov(fov);
      seated = true;
      placedBy = 'seat';
    } else {
      updateChase(dt, fresh);
      // (No narrower than a room's rest asks for: `setRest`'s `fov`; 0 when nobody asks.)
      setFov(Math.max(baseFov, restFov) + kick, dt, fresh);
      render(chase, true, dt, fresh);
      placedBy = 'chase';
    }
    applyBlend(dt);
    applyShake(dt);
  }

  applyWorld(ctx.worlds.current);
  fitViewport();
  fov = baseFov;
  return api;
}

/**
 * The satellite train: a string of steady points of light in single file, and the one point of
 * the ship that waits above the home world. Neither is named, here or anywhere a visitor reads.
 *
 * THREE SIGHTS.
 *  - A PASS over the ground of Earth and of Mars: 24 points (16 on the low tier), 0.75 degrees
 *    apart on one great circle. They come up out of the north-north-east (bearing 24), inside
 *    the picture of a rover that faces north as it arrives; lean west as they climb, 60 degrees
 *    up at their highest in the west-north-west, clear of every moon and neighbour of both
 *    skies (of the nearest, Mars's smaller moon, by 6 degrees) and a quarter of the sky from
 *    the sun all the way; and go out one by one 30 degrees short of setting, 26 degrees up in
 *    the south-west. 50 s from the first point's rise to the last one's going out (3.3 degrees
 *    a second: some of the string is in a resting northward picture for about 9 s). The first
 *    pass begins 40 s after an arrival, the next four minutes after each began.
 *  - A RING round a globe seen from space (`ctx.sky.train.ring`, fed every frame by whoever
 *    hangs that globe): the same points evenly round a circle 1.09 globe radii from the
 *    globe's centre, opened 72 degrees towards the eye and rolled 24, once round in two
 *    minutes. It is a circle in depth, not a hoop on the picture: its near side stands clear
 *    under the limb, its far side dips behind the globe (about 17 of 24 show round a globe of
 *    12 degrees; round one of 41.45 or more none can, and the string is then left out of the
 *    frame). From 8 degrees of radius only: under that it is two pixels on a thumbnail.
 *  - THE SHIP THAT WAITS above the home world, once the lander is complete: ONE point, up out
 *    of the north-north-west (bearing -30: the north is where that ship comes in from when the
 *    two dock), past the Earth 13 degrees clear of its limb, 70 degrees up at its highest in
 *    the west-south-west, 40 degrees from the sun at its nearest and down in the
 *    south-south-east: 50 s from horizon to horizon, the first 20 s after the lander is
 *    complete (or after an arrival there), then every three minutes.
 *
 * HOW THEY ARE DRAWN, AND WHY. The pass and the ring are one `THREE.Points` and one
 * program: a point's place is uCentre + uAxisA cos + uAxisB sin of its angle, made a
 * direction. With no centre and two unit axes that is a great circle; with the globe's
 * direction as the centre and two short axes it is a circle round the globe, seen in depth.
 * One draw call, and only while a pass or a ring is on AND some of it can be in the picture
 * (`cull`, asked as the dome is drawn); compiled at boot with the rest of the sky; drawn after
 * the stars and before every body (SKY_ORDER.train), so a moon or a globe covers what is
 * behind it, and behind the two largest bodies on show it goes out as the stars do
 * (`bodies.covers`). The home world's sky has no draw call to spare (its busiest view stands a
 * few under its budget), so the ship is not a second object: it is the one spare vertex of
 * the stars' own buffer (sky/stars.ts `ship`), which dims into the horizon, goes out behind
 * the Earth and comes down with a lowered sky exactly as a star does.
 *
 * WHOSE SKY. A pass and the ship belong to a ground sky as its moons do. They begin only
 * while that world's look is the whole of the sky (`setSky`, told by the sky at every
 * `setLook`), no trip between worlds is on (`ctx.worlds.travelling`, `ctx.flight.way`) and
 * the game has started. A trip that begins under one fades it out; a sky cut to another
 * world's cuts it. The ring is asked for from outside and wins: the string is one string. It
 * is written where it is asked for, in the call, so it never trails a globe that swings by a
 * frame; it shows as far as the look lets a globe seen from space show, so the two resolve
 * out of a sky together; fed a place more than 6 degrees from where it stood it starts again
 * there from nothing (it never sweeps); and unfed for half a second it goes.
 *
 * RULES KEPT. Steady: no twinkle, no flare. Nothing pops: whatever comes or goes fades over
 * 1.2 s (the ship by its size, as a small star dims). With reduced motion nothing moves at
 * all: a pass stands still, slanted up the north-north-east from 6 to 21 degrees, for its 50 s;
 * the ship stands 11 degrees up beside the Earth; the ring does not turn. Nothing is
 * allocated after the factory, no string is built, and the only buffer written per frame is
 * the ship's one vertex. A sky paused is not updated: the train stands with it. The numbers
 * are reckoned, not driven: nobody has yet seen a pass against a day sky.
 *
 * DEBUG (`ctx.sky.train.debug`, the same object as
 * `window.__zemanister.systems.sky.debug.train`; every field is read live):
 *   mode       'off' | 'pass' | 'ring' | 'ship': what is on show
 *   count      points in it: the string's 24 (16 on the low tier), 1 for the ship
 *   lit        how many of them shine now: up, not yet gone out, not behind a body
 *   phase      0 … 1 of a pass or of the ship's crossing; of a turn of the ring
 *   sky        the world whose ground sky is the whole of the sky with no trip on, or null
 *   offers     what that sky has: 'pass', 'ship' (the lander complete) or null
 *   wait       seconds to the next crossing's start (it counts once the game has started)
 *   level      0 … 1 of the fade (the ring's: times what the look shows of its globe)
 *   bearing, elevation   where the head of a pass, the ship or the ringed globe stands, degrees
 *   drawn      the string is in the draw list: its one draw call is being spent
 * `ctx.sky.train.pass()` starts what the sky on show offers now (a pass, or the ship's
 * crossing), for a test that cannot wait four minutes.
 */
import * as THREE from 'three';
import { HOME_WORLD, PALETTE } from '../../config';
import { SPACE } from '../../contract/space';
import { KEEP_SHARP_ALPHA } from '../../render/bloom';
import type { GameContext, SkyTrain, WorldId } from '../../types';
import { GLSL_SKY_PROJECT, SKY_ORDER, SKY_SINK, SKY_TURN, linear, skyDirection } from './shared';
import type { StarField } from './stars';

const rad = THREE.MathUtils.degToRad;
const deg = THREE.MathUtils.radToDeg;

/** Points in the string, and on the low tier: a quality detail under LOW_DETAIL (the low tier's is 0.35, the medium's 0.7). */
const POINTS = 24;
const POINTS_LOW = 16;
const LOW_DETAIL = 0.5;
/** Between neighbours in the file, along their great circle. */
const SPACING = rad(0.75);
/** A point's size in CSS pixels: a bright plain star (the largest is 3.55). */
const SIZE = 3.2;
/** Seconds anything of the train takes to come up or to go away. */
const FADE = 1.2;
/** Height (the sine of the elevation) under which a point dims into the horizon, as a star does in the home sky. */
const HAZE = 0.1;

/** A pass: seconds from the head's rise to the last point's going out; to the first after an arrival; from one's start to the next. */
const PASS_SECONDS = 50;
const PASS_FIRST = 40;
const PASS_EVERY = 240;
/** How far along its way a point goes out (30 degrees short of setting), and over how much of the way before that. */
const PASS_OUT = Math.PI - rad(30);
const PASS_OUT_SOFT = rad(2);
/** So that the last of 24 is out at the end: 167.25 degrees in 50 s. (The low tier's 16 are out 1.8 s sooner.) */
const PASS_SPEED = (PASS_OUT + (POINTS - 1) * SPACING) / PASS_SECONDS;
/** With reduced motion the head stands here along the way: the string runs from 6 to 21 degrees up. */
const PASS_CALM = rad(24);

/** The ship that waits: seconds from horizon to horizon; to the first crossing; from one's start to the next. */
const SHIP_SECONDS = 50;
const SHIP_FIRST = 20;
const SHIP_EVERY = 180;
/** With reduced motion it stands here along its way: 11 degrees up, at bearing -34. */
const SHIP_CALM = rad(12);

/** The ring: the least globe it is drawn round, degrees of angular radius, and the largest it is reckoned for. */
const RING_MIN = 8;
const RING_MAX = 89;
/** Its radius in globe radii; how far its plane is opened towards the eye; how far its long axis is rolled off the level. */
const RING_REACH = 1.09;
const RING_OPEN = rad(72);
const RING_ROLL = rad(24);
/**
 * Round a globe this large or larger no point of the ring can shine: the point nearest the
 * eye is the last to clear the limb, and it does while RING_REACH × sin(RING_OPEN + radius)
 * is over 1. The cosine of that radius, 41.45 degrees. Reckoned, not driven.
 */
const RING_BLIND = Math.cos(Math.PI - Math.asin(1 / RING_REACH) - RING_OPEN);
/** Seconds once round. */
const RING_TURN = 120;
/** A ring nobody has fed for this long is taken away: whoever hangs the globe has gone without saying so. */
const RING_UNFED = 0.5;
/**
 * The ring never sweeps. A globe swings SPACE.swing degrees a frame at most; a ring fed a
 * place further than twice that from where it stood (another globe; one that has faded out
 * here and in there, as with reduced motion) starts again there, from nothing. The cosine.
 */
const RING_JUMP = Math.cos(rad(2 * SPACE.swing));
/** How far into a blend towards space a globe seen from space is wholly there (`SkyBodies.setLook`): the ring resolves with its globe. */
const RING_CLEAR = 0.6;

/**
 * A way across the sky: a great circle up from the horizon at the bearing `rise`, over its
 * highest point `peak` degrees up a quarter turn to the west of that, down to the horizon
 * opposite. A point `angle` along it stands at a cos(angle) + b sin(angle).
 */
interface Way {
  readonly a: THREE.Vector3;
  readonly b: THREE.Vector3;
}
const wayFrom = (rise: number, peak: number): Way => ({ a: skyDirection(rise, 0), b: skyDirection(rise - 90, peak) });
const PASS_WAY = wayFrom(24, 60);
const SHIP_WAY = wayFrom(-30, 70);

type Crossing = 'pass' | 'ship';
/** What crosses which ground sky. Every other world's has nothing. */
const CROSSINGS: Partial<Record<WorldId, Crossing>> = { earth: 'pass', mars: 'pass', [HOME_WORLD]: 'ship' };

const VERTEX = /* glsl */ `
uniform vec3 uCentre;
uniform vec3 uAxisA;
uniform vec3 uAxisB;
uniform float uHead;
uniform float uStep;
uniform float uGround;
uniform vec4 uGlobe;
uniform vec4 uCover[ 2 ];
uniform float uLevel;
uniform float uPixelRatio;
uniform vec3 uColor;
varying vec3 vColor;
varying float vPixels;
${GLSL_SKY_PROJECT}

void main() {
	// position.x is the point's place in the file: 0 the head, each next one a step behind.
	float angle = uHead - position.x * uStep;
	vec3 direction = normalize( uCentre + uAxisA * cos( angle ) + uAxisB * sin( angle ) );
	gl_Position = skyProject( direction );

	// Over a ground: up out of the horizon's haze, and out short of setting, each in its turn.
	float lit = mix( 1.0, smoothstep( 0.0, ${HAZE.toFixed(3)}, direction.y ) * ( 1.0 - smoothstep( ${(PASS_OUT - PASS_OUT_SOFT).toFixed(6)}, ${PASS_OUT.toFixed(6)}, angle ) ), uGround );
	// Behind the globe it rings (a cosine above 1 when there is none), and behind the two
	// largest bodies on show, as the stars are. Each is a direction and the cosine of a radius.
	float covered = step( uGlobe.w, dot( direction, uGlobe.xyz ) ) + step( uCover[ 0 ].w, dot( direction, uCover[ 0 ].xyz ) ) + step( uCover[ 1 ].w, dot( direction, uCover[ 1 ].xyz ) );
	lit *= ( 1.0 - min( covered, 1.0 ) ) * uLevel;

	float pixels = ${SIZE.toFixed(1)} * uPixelRatio;
	// As a star: a sprite under two pixels flickers as the camera turns; hold the size and dim it instead.
	float drawn = max( pixels, 2.0 );
	vColor = uColor * ( lit * ( pixels * pixels ) / ( drawn * drawn ) );
	vPixels = drawn;
	gl_PointSize = drawn;
	// A point that does not shine is drawn nowhere (beyond the far plane), not as two dark pixels.
	if ( lit <= 0.0 ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vPixels;

void main() {
	// A hard little disc with one pixel of antialiasing, as a plain star is.
	float radius = length( gl_PointCoord - 0.5 ) * 2.0;
	float disc = 1.0 - smoothstep( 1.0 - 3.0 / vPixels, 1.0, radius );
	if ( disc <= 0.002 ) discard;

	gl_FragColor = vec4( vColor * disc, 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.a = ${KEEP_SHARP_ALPHA.toFixed(1)};
}
`;

/** `SkyTrain.debug`, and what else a check wants to read. */
export interface TrainDebug {
  readonly mode: 'off' | 'pass' | 'ring' | 'ship';
  readonly count: number;
  readonly lit: number;
  readonly phase: number;
  readonly sky: WorldId | null;
  readonly offers: 'pass' | 'ship' | null;
  readonly wait: number;
  readonly level: number;
  readonly bearing: number;
  readonly elevation: number;
  readonly drawn: boolean;
}

export interface Train {
  /** The string. Hidden, and so no draw call, unless a pass or a ring is on and in the picture. */
  readonly points: THREE.Points;
  /** What `ctx.sky.train` is. */
  readonly api: SkyTrain & { readonly debug: TrainDebug };
  /**
   * The looks the sky now shows, as `SkyBodies.setFixtures` is told them: the world of each
   * end of the blend (null: space) and `t`, 0 … 1 of the way from `from` to `to`. `clear`: how
   * clearly a world seen from space shows in that blend (`SkyLook.bodies`: 0 under a sky, 1
   * in space); the ring shows as far as its globe does.
   */
  setSky(from: WorldId | null, to: WorldId | null, t: number, clear: number): void;
  /** The string's length for a quality detail of 0 … 1. */
  setDetail(detail: number): void;
  setPixelRatio(pixelRatio: number): void;
  /**
   * Leave the string out of the frame where none of what shines can be in the picture, as
   * `SkyBodies.cull` does for a body: `forward` is the way the camera looks (a unit vector),
   * `halfAngle` the half-angle of a cone that holds its whole picture with room to spare,
   * radians (pi while the sky is turned: the string stands where the sky stands and is seen
   * turned, so the view says nothing of it). What is found holds from the next frame on.
   * Allocates nothing.
   */
  cull(forward: THREE.Vector3, halfAngle: number): void;
  /** Once a frame of a sky that runs. It reads `ctx.flight`, which is not there yet when the sky is made. */
  update(dt: number): void;
  dispose(): void;
}

/**
 * `stars`: whose spare vertex the ship is. `covers`: the two discs of sky behind which no
 * star is drawn (`SkyBodies.covers`); read every frame, as the stars read them.
 */
export function createTrain(ctx: GameContext, stars: Pick<StarField, 'ship'>, covers: readonly [THREE.Vector4, THREE.Vector4]): Train {
  // Only a point's place in the file is in the buffer; where it stands is the shader's sum.
  const places = new Float32Array(POINTS * 3);
  for (let i = 0; i < POINTS; i++) places[i * 3] = i;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));

  const uniforms = {
    uCentre: { value: new THREE.Vector3() },
    uAxisA: { value: PASS_WAY.a.clone() },
    uAxisB: { value: PASS_WAY.b.clone() },
    uHead: { value: 0 },
    uStep: { value: SPACING },
    uGround: { value: 1 },
    uGlobe: { value: new THREE.Vector4(0, 0, 0, 2) },
    uCover: { value: covers },
    uLevel: { value: 0 },
    uPixelRatio: { value: 1 },
    uColor: { value: linear(PALETTE.hull) },
    // Each point goes down with a sky lowered to meet a bent ground (`skyProject`).
    uSkySink: SKY_SINK,
    // And turns with a sky that is still running down as a trip leaves a world that spins
    // (shared.ts, SKY_TURN): the globe it rings is turned by the same, so the ring stays round it.
    uSkyTurn: SKY_TURN,
  };
  const material = new THREE.ShaderMaterial({
    name: 'ZemanisterSkyTrain',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    blending: THREE.AdditiveBlending,
    // Colour and alpha both simply add: the alpha is a marker for the post chain, not coverage.
    premultipliedAlpha: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'sky-train';
  points.frustumCulled = false;
  points.matrixAutoUpdate = false;
  points.renderOrder = SKY_ORDER.train;
  points.visible = false;

  let mode: TrainDebug['mode'] = 'off';
  /** What is on show is being taken away: it fades, and is then off. */
  let ending = false;
  let level = 0;
  /** Seconds into the pass or the ship's crossing on show. */
  let clock = 0;
  /** How far along its way the head of the pass, or the ship, stands. */
  let head = 0;
  let count = POINTS;

  /** The ground sky that is most of the blend, and whether it is all of it. */
  let sky: WorldId | null = null;
  let whole = false;
  /** That sky once it is the whole sky with no trip on, what it offers, and the seconds to its next crossing. */
  let home: WorldId | null = null;
  let due: Crossing | null = null;
  let wait = 0;

  /** The ringed globe: where it hangs, the cosine of its radius, and half the angle the ring reaches across. */
  const centre = new THREE.Vector3(0, 1, 0);
  let cosine = 2;
  let extent = 0;
  /** The ring's long axis and the one across it, both square to `centre`; kept from call to call once placed. */
  const major = new THREE.Vector3(1, 0, 0);
  const minor = new THREE.Vector3(0, 0, 1);
  let placed = false;
  /** How far round the ring has turned, and the seconds since it was last fed. */
  let turn = 0;
  let unfed = 0;
  /** How much of a globe seen from space the look on show lets through, 0 … 1: the ring's share of its own fade. */
  let seen = 0;
  /** How brightly the string shines: its fade, and for the ring what its globe shows of itself. */
  const shown = (): number => (mode === 'ring' ? level * seen : level);

  const spot = new THREE.Vector3();
  const along = (way: Way, angle: number): THREE.Vector3 => spot.copy(way.a).multiplyScalar(Math.cos(angle)).addScaledVector(way.b, Math.sin(angle));
  /** Where point `index` of the ring stands (in `spot`): the shader's own sum. */
  const ringed = (index: number): THREE.Vector3 => {
    const angle = turn - index * uniforms.uStep.value;
    return spot.copy(centre).addScaledVector(uniforms.uAxisA.value, Math.cos(angle)).addScaledVector(uniforms.uAxisB.value, Math.sin(angle)).normalize();
  };
  /** Behind the ringed globe or one of the two covers: the shader's own test. */
  const covered = (direction: THREE.Vector3): boolean => {
    if (mode === 'ring' && direction.dot(centre) >= cosine) return true;
    for (let i = 0; i < covers.length; i++) {
      const cover = covers[i];
      if (direction.x * cover.x + direction.y * cover.y + direction.z * cover.z >= cover.w) return true;
    }
    return false;
  };

  const stop = (): void => {
    if (mode === 'ship') stars.ship(null);
    mode = 'off';
    ending = false;
    level = 0;
    uniforms.uLevel.value = 0;
    points.visible = false;
  };

  const begin = (crossing: Crossing): void => {
    stop();
    mode = crossing;
    clock = 0;
    head = ctx.reducedMotion ? (crossing === 'pass' ? PASS_CALM : SHIP_CALM) : 0;
    wait = crossing === 'pass' ? PASS_EVERY : SHIP_EVERY;
    if (crossing === 'ship') return;
    uniforms.uCentre.value.set(0, 0, 0);
    uniforms.uAxisA.value.copy(PASS_WAY.a);
    uniforms.uAxisB.value.copy(PASS_WAY.b);
    uniforms.uHead.value = head;
    uniforms.uStep.value = SPACING;
    uniforms.uGround.value = 1;
    uniforms.uGlobe.value.set(0, 0, 0, 2);
  };

  const debug: TrainDebug = {
    get mode() {
      return mode;
    },
    get count() {
      return mode === 'ship' ? 1 : count;
    },
    get lit() {
      if (mode === 'off' || shown() <= 0) return 0;
      if (mode === 'ship') return along(SHIP_WAY, head).y > 0 ? 1 : 0;
      let shining = 0;
      for (let i = 0; i < count; i++) {
        if (mode === 'ring') {
          if (!covered(ringed(i))) shining++;
          continue;
        }
        const angle = head - i * SPACING;
        if (angle < PASS_OUT && along(PASS_WAY, angle).y > 0 && !covered(spot)) shining++;
      }
      return shining;
    },
    get phase() {
      if (mode === 'pass') return Math.min(1, clock / PASS_SECONDS);
      if (mode === 'ship') return Math.min(1, clock / SHIP_SECONDS);
      return mode === 'ring' ? turn / (Math.PI * 2) : 0;
    },
    get sky() {
      return home;
    },
    get offers() {
      return due;
    },
    get wait() {
      return due ? Math.max(0, wait) : 0;
    },
    get level() {
      return shown();
    },
    get bearing() {
      if (mode === 'off') return 0;
      const at = mode === 'ring' ? centre : along(mode === 'pass' ? PASS_WAY : SHIP_WAY, head);
      return deg(Math.atan2(at.x, -at.z));
    },
    get elevation() {
      if (mode === 'off') return 0;
      const at = mode === 'ring' ? centre : along(mode === 'pass' ? PASS_WAY : SHIP_WAY, head);
      return deg(Math.asin(THREE.MathUtils.clamp(at.y, -1, 1)));
    },
    get drawn() {
      return points.visible;
    },
  };

  const api: SkyTrain & { readonly debug: TrainDebug } = {
    ring(direction, angularRadiusDeg = 0) {
      const length = direction ? Math.hypot(direction.x, direction.y, direction.z) : 0;
      // A direction of no length, or a size that is no number, says nothing of where the globe is.
      const there = length > 1e-9 && Number.isFinite(length) && angularRadiusDeg > 0;
      const asked = there && angularRadiusDeg >= RING_MIN;
      if (asked && mode !== 'ring') {
        // Whatever crossed a ground sky went with that sky: the string is the ring's now.
        stop();
        mode = 'ring';
        placed = false;
        uniforms.uStep.value = (Math.PI * 2) / count;
        uniforms.uHead.value = turn;
        uniforms.uGround.value = 0;
      }
      if (mode !== 'ring') return;
      // Under its least size, or told to go, it fades where it is; it follows a globe that is still there.
      ending = !asked;
      if (!there || !direction) return;
      unfed = 0;
      spot.set(direction.x / length, direction.y / length, direction.z / length);
      if (placed && spot.dot(centre) < RING_JUMP) {
        // Not a swing but somewhere else: it starts again there, from nothing.
        placed = false;
        level = 0;
      }
      centre.copy(spot);
      // The long axis is kept and only squared up to where the globe now hangs, so the ring
      // neither spins nor flips as its globe swings across the sky.
      if (placed) major.addScaledVector(centre, -major.dot(centre));
      if (!placed || major.lengthSq() < 1e-6) {
        // First placed: level across the globe, then rolled. Straight above or below, "up" on the globe is north.
        if (Math.abs(centre.y) > 0.8) minor.set(0, 0, -1);
        else minor.set(0, 1, 0);
        major.crossVectors(centre, minor).normalize();
        minor.crossVectors(major, centre);
        major.multiplyScalar(Math.cos(RING_ROLL)).addScaledVector(minor, Math.sin(RING_ROLL));
        placed = true;
      }
      major.normalize();
      minor.crossVectors(major, centre);
      // In units of the globe's distance: its radius is the sine of its angular radius. The
      // second axis leans away from the eye, so the side of the ring that stands higher on
      // the globe is the far one: an orbit looked down on.
      const radius = rad(Math.min(angularRadiusDeg, RING_MAX));
      const reach = RING_REACH * Math.sin(radius);
      uniforms.uCentre.value.copy(centre);
      uniforms.uAxisA.value.copy(major).multiplyScalar(reach);
      uniforms.uAxisB.value.copy(minor).multiplyScalar(Math.sin(RING_OPEN)).addScaledVector(centre, Math.cos(RING_OPEN)).multiplyScalar(reach);
      cosine = Math.cos(radius);
      uniforms.uGlobe.value.set(centre.x, centre.y, centre.z, cosine);
      // Every point of the ring is `reach` from the globe's centre: none stands further off it than this.
      extent = reach < 0.999 ? Math.asin(reach) : Math.PI;
      uniforms.uLevel.value = shown();
    },
    pass() {
      if (mode === 'ring' || !due) return false;
      begin(due);
      return true;
    },
    debug,
  };

  return {
    points,
    api,
    setSky(from, to, t, clear) {
      const share = from === to ? 1 : t;
      const most = to !== null && (from === null || share >= 0.5) ? to : from;
      // A pass or the ship belongs to the sky it crosses: a cut to another sky cuts it. (A blend
      // away is a trip, which has faded it by then.)
      if (most !== sky && (mode === 'pass' || mode === 'ship')) stop();
      sky = most;
      whole = most !== null && (most === to ? share : 1 - share) >= 1;
      // A globe seen from space resolves out of a sky early in the blend, and the ring with it.
      seen = THREE.MathUtils.smoothstep(clear, 0, RING_CLEAR);
      if (mode === 'ring') uniforms.uLevel.value = shown();
    },
    setDetail(detail) {
      count = detail < LOW_DETAIL ? POINTS_LOW : POINTS;
      geometry.setDrawRange(0, count);
      if (mode === 'ring') uniforms.uStep.value = (Math.PI * 2) / count;
    },
    setPixelRatio(pixelRatio) {
      uniforms.uPixelRatio.value = pixelRatio;
    },
    cull(forward, halfAngle) {
      // Off, it is hidden already; the ship is a star.
      if (mode !== 'pass' && mode !== 'ring') return;
      // Round a globe that large every point of the ring stands inside its disc: nothing of it can shine.
      if (mode === 'ring' && cosine <= RING_BLIND) {
        points.visible = false;
        return;
      }
      let reach = extent;
      if (mode === 'ring') spot.copy(centre);
      else {
        // What can shine of a pass: from its tail, or the horizon, to its head, or where they go out.
        const from = Math.max(0, head - (count - 1) * SPACING);
        const to = Math.min(PASS_OUT, head);
        if (to <= from) {
          points.visible = false;
          return;
        }
        along(PASS_WAY, (from + to) / 2);
        reach = (to - from) / 2;
      }
      // A sky lowered to meet a bent ground brings a point down by the angle of the sink at most.
      const limit = halfAngle + reach + Math.atan(SKY_SINK.value);
      points.visible = shown() > 0 && (limit >= Math.PI || forward.dot(spot) > Math.cos(limit));
    },
    update(dt) {
      // The slot is filled after the sky is made, and stays empty if the flight failed to build.
      const flight = ctx.flight as GameContext['flight'] | undefined;
      const trip = ctx.worlds.travelling || flight?.way != null;
      const here = whole && !trip ? sky : null;
      const crossing = here ? CROSSINGS[here] : undefined;
      const offer = crossing === 'ship' ? (flight?.built ? crossing : null) : (crossing ?? null);
      if (here !== home || offer !== due) {
        // An arrival, a lander made complete, a trip begun: the count to the first crossing
        // starts again, and what was crossing the sky that was fades out.
        home = here;
        due = offer;
        wait = offer === 'pass' ? PASS_FIRST : SHIP_FIRST;
        if (mode === 'pass' || mode === 'ship') ending = true;
      }
      if (due && ctx.state.started) {
        wait -= dt;
        if (wait <= 0 && mode === 'off') begin(due);
      }
      if (mode === 'off') return;

      level = ending ? level - dt / FADE : Math.min(1, level + dt / FADE);
      if (ending && level <= 0) {
        stop();
        return;
      }
      if (mode === 'ring') {
        unfed += dt;
        if (unfed > RING_UNFED) ending = true;
        if (!ctx.reducedMotion) turn = (turn + (dt * Math.PI * 2) / RING_TURN) % (Math.PI * 2);
        uniforms.uHead.value = turn;
        uniforms.uLevel.value = shown();
        return;
      }
      clock += dt;
      if (mode === 'pass') {
        if (clock >= PASS_SECONDS) ending = true;
        if (!ctx.reducedMotion) head = clock * PASS_SPEED;
        uniforms.uHead.value = head;
        uniforms.uLevel.value = level;
        return;
      }
      if (clock >= SHIP_SECONDS) ending = true;
      if (!ctx.reducedMotion) head = Math.min(Math.PI, (Math.PI * clock) / SHIP_SECONDS);
      stars.ship(along(SHIP_WAY, head), level);
    },
    dispose() {
      stop();
      geometry.dispose();
      material.dispose();
    },
  };
}

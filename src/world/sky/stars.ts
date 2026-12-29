/**
 * The star field: point sprites at infinity with a wide spread of sizes, a dense band,
 * a handful of four-point sparkles and a slow twinkle.
 *
 * The stars are laid out over the upper half of the sky. For space the same buffer is drawn a
 * second time through the centre of the sphere (every star at its opposite point), which
 * fills the lower half and closes the band into a full circle.
 *
 * One vertex of the buffer is no star: the first, kept spare for the ship that waits above the
 * home world (`ship`; sky/train.ts moves it). It is a point of light in a sky that has no draw
 * call to spare, so it rides in the stars' own call: it dims into the horizon, goes out behind
 * a body and comes down with a lowered sky exactly as a star does. Unused it has no size, and
 * a vertex with no size is drawn nowhere.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { KEEP_SHARP_ALPHA } from '../../render/bloom';
import type { Vec3Like } from '../../types';
import { GLSL_SKY_PROJECT, LENS_RING, SKY_ORDER, SKY_SINK, SKY_TURN, STAR_BAND_NORMAL, SUN_DIRECTION, createRandom } from './shared';

/** Stars at full detail; lower tiers draw a prefix of the (shuffled) buffer. */
const MAX_STARS = 3600;
const MIN_STARS = 1700;
/** Share of the stars packed into the band. */
const BAND_SHARE = 0.42;
/** Standard deviation of the band's width, radians. */
const BAND_SPREAD = THREE.MathUtils.degToRad(7.5);
/** One star in this many is a large sparkle. */
const SPARKLE_EVERY = 75;
/**
 * The sun's glare at a look's default `sunGlare` of 16 degrees: stars dim from where the
 * cosine of their angle to the sun passes the first and are out at the second (about 1.6 and
 * 0.45 times the glare). Another glare scales both angles.
 */
const DEFAULT_GLARE = 16;
const GLARE_OUTER_COSINE = 0.9;
const GLARE_INNER_COSINE = 0.992;
/**
 * Vertices ahead of the stars: the one spare vertex is the buffer's first, so that the prefix
 * each tier draws holds it. Shown, it is a bright plain star: just under the largest of them
 * (3.55; from 4.5 a star is drawn as a sparkle) and among the brightest, with no twinkle.
 */
const SPARE = 1;
const SHIP_SIZE = 3.4;
const SHIP_BRIGHTNESS = 1;

const VERTEX = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
attribute vec3 aTwinkle;
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uSunDirection;
uniform float uBrightness;
uniform float uFade;
uniform float uSphere;
uniform float uSide;
uniform vec2 uGlare;
uniform float uCut;
uniform vec4 uLens;
uniform float uLensAmount;
uniform vec4 uCover[ 2 ];
varying vec3 vColor;
varying float vPixels;
varying float vSparkle;
varying vec3 vSmear;
${GLSL_SKY_PROJECT}

void main() {
	// uSide is 1 for the stars as laid out, -1 for their copy on the far side of the sphere.
	vec3 direction = position * uSide;
	// Along the sprite, across it, and how far it is drawn out: a plain round star.
	vSmear = vec3( 1.0, 0.0, 1.0 );
	if ( uLensAmount > 0.0 ) {
		// A black hole bends the light that passes it: every star behind it is seen further out
		// than it stands (none inside the ring where one straight behind would appear), and
		// drawn out sideways into an arc round the hole.
		float along = clamp( dot( direction, uLens.xyz ), - 1.0, 1.0 );
		float angle = acos( along );
		vec3 outward = direction - uLens.xyz * along;
		float reach = length( outward );
		if ( reach > 1e-4 ) {
			outward /= reach;
			float ring = uLens.w * ${LENS_RING};
			float image = mix( angle, 0.5 * ( angle + sqrt( angle * angle + 4.0 * ring * ring ) ), uLensAmount );
			direction = uLens.xyz * cos( image ) + outward * sin( image );
			float smear = clamp( image / max( angle, 1e-3 ), 1.0, 7.0 );
			// Which way "round the hole" runs on screen at this star.
			vec3 around = cross( uLens.xyz, outward );
			vec4 here = skyProject( direction );
			vec4 there = skyProject( direction + around * 0.01 );
			vec2 across = there.xy / there.w - here.xy / here.w;
			float span = length( across );
			if ( here.w > 0.0 && there.w > 0.0 && span > 1e-6 ) vSmear = vec3( across / span, smear );
		}
	}
	gl_Position = skyProject( direction );

	float twinkle = 1.0 + aTwinkle.z * sin( uTime * aTwinkle.y + aTwinkle.x );
	// Dim into the horizon haze and inside the sun's glare instead of popping. In space there
	// is no horizon to dim into, and the far side is only there at all in space.
	float horizon = mix( smoothstep( 0.0, uFade, position.y ), 1.0, uSphere );
	horizon *= uSide > 0.0 ? 1.0 : uSphere;
	float glare = 1.0 - smoothstep( uGlare.x, uGlare.y, dot( position * uSide, uSunDirection ) );
	// A world seen from space fades in over the sky; the stars behind it go out at once, or they
	// would shine through it on the way. Each cover is a direction and the cosine of a radius.
	float covered = step( uCover[ 0 ].w, dot( direction, uCover[ 0 ].xyz ) ) + step( uCover[ 1 ].w, dot( direction, uCover[ 1 ].xyz ) );
	float seen = 1.0 - min( covered, 1.0 );
	// A day sky keeps only its largest stars.
	seen *= smoothstep( uCut - 0.3, uCut, aSize );

	float sparkle = step( 4.5, aSize );
	float pixels = aSize * uPixelRatio;
	// A sprite under two pixels flickers as the camera turns; hold the size and dim it instead.
	float drawn = max( pixels, 2.0 );
	float dimming = ( pixels * pixels ) / ( drawn * drawn );

	vColor = aColor * twinkle * horizon * glare * dimming * uBrightness * seen;
	vSparkle = sparkle;
	vPixels = drawn * mix( 1.0, 3.2, sparkle ) * vSmear.z;
	gl_PointSize = vPixels;
	// The spare vertex while nobody uses it: beyond the far plane, so not even its two dark pixels are drawn.
	if ( aSize <= 0.0 ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vPixels;
varying float vSparkle;
varying vec3 vSmear;

void main() {
	vec2 point = ( gl_PointCoord - 0.5 ) * 2.0;
	// A star drawn out by a lens: the sprite is larger by the smear, and squeezed back across it.
	// (Point coordinates run down the screen, clip space up.)
	vec2 run = vec2( vSmear.x, - vSmear.y );
	point = vec2( dot( point, run ), dot( point, vec2( - run.y, run.x ) ) * vSmear.z );
	float radius = length( point );
	float pixel = 2.0 / vPixels;

	// Plain stars: a hard little disc, one pixel of antialiasing.
	float disc = 1.0 - smoothstep( 1.0 - pixel * 1.5, 1.0, radius );

	// Sparkles: a small core with four thin rays.
	float core = 1.0 - smoothstep( 0.2, 0.34, radius );
	vec2 arms = abs( point );
	float rays = max(
		( 1.0 - smoothstep( 0.0, pixel * 1.6, arms.y ) ) * ( 1.0 - arms.x ),
		( 1.0 - smoothstep( 0.0, pixel * 1.6, arms.x ) ) * ( 1.0 - arms.y )
	);
	float sparkle = max( core, rays * rays * 0.85 ) * ( 1.0 - smoothstep( 0.8, 1.0, radius ) );

	float shape = mix( disc, sparkle, vSparkle );
	if ( shape <= 0.002 ) discard;

	gl_FragColor = vec4( vColor * shape, 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.a = ${KEEP_SHARP_ALPHA.toFixed(1)};
}
`;

export interface StarField {
  readonly points: THREE.Points;
  /** The dome reads the same lens in reverse to locate the gas behind each pixel. */
  readonly lens: { uLens: THREE.IUniform<THREE.Vector4>; uLensAmount: THREE.IUniform<number> };
  /** The same stars on the far side of the sphere; drawn only while a look asks for the whole sphere. */
  readonly under: THREE.Points;
  /** Stars to draw for a quality detail of 0 … 1. */
  setDetail(detail: number): void;
  /**
   * `brightness` 0 … 1; `fade` is the height (sine of the elevation) under which stars dim
   * into the horizon; `sphere` 0 … 1 lifts that dimming and brings in the far side; `glare`
   * is the angle from the sun, degrees, inside which the stars go out; only stars of at least
   * `cut` in size show.
   */
  setLook(brightness: number, fade: number, sphere: number, glare: number, cut: number): void;
  /**
   * Bend the stars round a black hole: `lens` is where it stands (xyz, a unit vector) and the
   * angular radius of its shadow in radians (w); `amount` 0 … 1 how strongly (0: no lens).
   */
  setLens(lens: THREE.Vector4, amount: number): void;
  setPixelRatio(pixelRatio: number): void;
  setTime(seconds: number): void;
  /**
   * The ship that waits above: the buffer's one spare vertex, a bright steady star. `direction`
   * is where it stands in the sky (any length); `level` 0 … 1 how much of it shows (default 1:
   * it shrinks to two pixels and then dims, as a small star does). Null, or a level of 0, puts
   * it away: at the nadir with no size, drawn nowhere. Only that one vertex is sent to the
   * GPU, and only when it has moved. Allocates nothing.
   */
  ship(direction: Vec3Like | null, level?: number): void;
  dispose(): void;
}

/**
 * `covers`: up to two discs of sky (a unit direction, and in `w` the cosine of the angular
 * radius; a `w` above 1 covers nothing) behind which no star is drawn. The vectors are read
 * every frame: whoever owns them moves them.
 */
export function createStars(covers: readonly [THREE.Vector4, THREE.Vector4]): StarField {
  const random = createRandom(90210);
  const gaussian = (): number => {
    const u = Math.max(random(), 1e-6);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
  };

  // The spare vertex first, then the stars.
  const positions = new Float32Array((SPARE + MAX_STARS) * 3);
  const sizes = new Float32Array(SPARE + MAX_STARS);
  const colors = new Float32Array((SPARE + MAX_STARS) * 3);
  const twinkles = new Float32Array((SPARE + MAX_STARS) * 3);

  const tints = [
    { color: new THREE.Color(PALETTE.hull), weight: 0.62 },
    { color: new THREE.Color(PALETTE.glass), weight: 0.16 },
    { color: new THREE.Color(PALETTE.accent4).lerp(new THREE.Color(PALETTE.hull), 0.45), weight: 0.12 },
    { color: new THREE.Color(PALETTE.accent3).lerp(new THREE.Color(PALETTE.hull), 0.35), weight: 0.1 },
  ];

  // Orthonormal frame of the band's great circle.
  const normal = STAR_BAND_NORMAL;
  const bandU = new THREE.Vector3(0, 1, 0).cross(normal).normalize();
  const bandV = new THREE.Vector3().crossVectors(normal, bandU);
  const direction = new THREE.Vector3();

  for (let i = 0; i < MAX_STARS; i++) {
    const inBand = random() < BAND_SHARE;
    do {
      if (inBand) {
        const along = random() * Math.PI * 2;
        const across = gaussian() * BAND_SPREAD;
        direction
          .copy(bandU)
          .multiplyScalar(Math.cos(along))
          .addScaledVector(bandV, Math.sin(along))
          .multiplyScalar(Math.cos(across))
          .addScaledVector(normal, Math.sin(across));
      } else {
        const y = random() * 1.04 - 0.04;
        const angle = random() * Math.PI * 2;
        const flat = Math.sqrt(Math.max(0, 1 - y * y));
        direction.set(Math.cos(angle) * flat, y, Math.sin(angle) * flat);
      }
    } while (direction.y < -0.04);
    direction.normalize();
    // Star i is vertex SPARE + i: the stars are the ones they always were, one place further on.
    const at = SPARE + i;
    positions[at * 3] = direction.x;
    positions[at * 3 + 1] = direction.y;
    positions[at * 3 + 2] = direction.z;

    // Many faint stars, few bright ones. Band stars skew smaller: they are there for density.
    const sparkle = i % SPARKLE_EVERY === 0;
    const magnitude = Math.pow(random(), inBand ? 4.2 : 3);
    sizes[at] = sparkle ? 4.6 + random() * 1.6 : 1.05 + magnitude * 2.5;

    let pick = random();
    let tint = tints[0].color;
    for (const entry of tints) {
      if (pick < entry.weight) {
        tint = entry.color;
        break;
      }
      pick -= entry.weight;
    }
    const brightness = sparkle ? 0.95 : 0.42 + magnitude * 0.55 + random() * 0.12;
    colors[at * 3] = tint.r * brightness;
    colors[at * 3 + 1] = tint.g * brightness;
    colors[at * 3 + 2] = tint.b * brightness;

    twinkles[at * 3] = random() * Math.PI * 2;
    twinkles[at * 3 + 1] = 0.5 + random() * 1.9;
    // Only some stars twinkle, and the big ones the most.
    twinkles[at * 3 + 2] = random() < 0.45 ? 0.12 + magnitude * 0.24 : 0;
  }

  // The spare vertex (vertex 0), put away: at the nadir, with no size. Its colour is the
  // commonest star's at full brightness; its twinkle stays all zeros, which is none.
  positions[1] = -1;
  colors[0] = tints[0].color.r * SHIP_BRIGHTNESS;
  colors[1] = tints[0].color.g * SHIP_BRIGHTNESS;
  colors[2] = tints[0].color.b * SHIP_BRIGHTNESS;

  const geometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.BufferAttribute(positions, 3);
  const sizeAttribute = new THREE.BufferAttribute(sizes, 1);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('aSize', sizeAttribute);
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 3));

  // The spare vertex's numbers in the two buffers that change with it. One range object each,
  // kept: three empties an attribute's list at every upload, and `addUpdateRange` would make a
  // new object each time the ship moves.
  const positionRange = { start: 0, count: 3 };
  const sizeRange = { start: 0, count: 1 };
  const send = (attribute: THREE.BufferAttribute, range: { start: number; count: number }): void => {
    if (attribute.updateRanges.length === 0) attribute.updateRanges.push(range);
    attribute.needsUpdate = true;
  };

  // The two sides share every uniform object but uSide, so one write reaches both.
  const shared = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uSunDirection: { value: SUN_DIRECTION.clone() },
    uBrightness: { value: 1 },
    uFade: { value: 0.1 },
    uSphere: { value: 0 },
    uGlare: { value: new THREE.Vector2(GLARE_OUTER_COSINE, GLARE_INNER_COSINE) },
    uCut: { value: 0 },
    uLens: { value: new THREE.Vector4(0, 1, 0, 0) },
    uLensAmount: { value: 0 },
    uCover: { value: covers },
    // Each star goes down with a sky lowered to meet a bent ground (`skyProject`); it dims and
    // goes out by where it stands in the sky, as before.
    uSkySink: SKY_SINK,
    // And each wheels with a sky that turns over a world that spins (shared.ts, SKY_TURN): the
    // glare, the covers and the lens are all met where the sky stands, and the turn comes last.
    uSkyTurn: SKY_TURN,
  };
  const createSide = (name: string, side: number): { points: THREE.Points; material: THREE.ShaderMaterial } => {
    const material = new THREE.ShaderMaterial({
      name: 'ZemanisterStars',
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { ...shared, uSide: { value: side } },
      blending: THREE.AdditiveBlending,
      // Colour and alpha both simply add: the alpha is a marker for the post chain, not coverage.
      premultipliedAlpha: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const points = new THREE.Points(geometry, material);
    points.name = name;
    points.frustumCulled = false;
    points.matrixAutoUpdate = false;
    points.renderOrder = SKY_ORDER.stars;
    return { points, material };
  };
  const upper = createSide('sky-stars', 1);
  const lower = createSide('sky-stars-under', -1);
  // The far side is drawn once at the start, showing nothing (uSphere is 0), so that its
  // program is ready long before the first flight.
  let lowerWarm = false;
  let lowerShown = false;
  lower.points.onAfterRender = () => {
    if (lowerWarm) return;
    lowerWarm = true;
    lower.points.visible = lowerShown;
  };

  return {
    points: upper.points,
    lens: { uLens: shared.uLens, uLensAmount: shared.uLensAmount },
    under: lower.points,
    setDetail(detail) {
      const share = THREE.MathUtils.clamp(detail, 0, 1);
      geometry.setDrawRange(0, SPARE + Math.round(THREE.MathUtils.lerp(MIN_STARS, MAX_STARS, share)));
    },
    setLook(brightness, fade, sphere, glare, cut) {
      shared.uBrightness.value = brightness;
      // A zero-width step is undefined in GLSL.
      shared.uFade.value = Math.max(fade, 1e-3);
      shared.uSphere.value = sphere;
      if (glare === DEFAULT_GLARE) shared.uGlare.value.set(GLARE_OUTER_COSINE, GLARE_INNER_COSINE);
      else {
        const scale = THREE.MathUtils.degToRad(Math.max(glare, 0.01)) / THREE.MathUtils.degToRad(DEFAULT_GLARE);
        shared.uGlare.value.set(
          Math.cos(Math.min(Math.acos(GLARE_OUTER_COSINE) * scale, Math.PI)),
          Math.cos(Math.min(Math.acos(GLARE_INNER_COSINE) * scale, Math.PI)),
        );
      }
      shared.uCut.value = cut;
      upper.points.visible = brightness > 0.002;
      lowerShown = brightness * sphere > 0.002;
      lower.points.visible = lowerShown || !lowerWarm;
    },
    setLens(lens, amount) {
      shared.uLens.value.copy(lens);
      shared.uLensAmount.value = amount;
    },
    setPixelRatio(pixelRatio) {
      shared.uPixelRatio.value = pixelRatio;
    },
    setTime(seconds) {
      shared.uTime.value = seconds;
    },
    ship(direction, level = 1) {
      // Put away, unless every number says otherwise.
      let x = 0;
      let y = -1;
      let z = 0;
      let size = 0;
      if (direction) {
        const length = Math.hypot(direction.x, direction.y, direction.z);
        const shown = SHIP_SIZE * THREE.MathUtils.clamp(level, 0, 1);
        // A direction of no length, or a number that is none, says nothing. Rounded as the
        // buffer holds them, so a ship that stands still sends nothing.
        if (length > 1e-9 && Number.isFinite(length) && shown > 0) {
          x = Math.fround(direction.x / length);
          y = Math.fround(direction.y / length);
          z = Math.fround(direction.z / length);
          size = Math.fround(shown);
        }
      }
      if (positions[0] !== x || positions[1] !== y || positions[2] !== z) {
        positions[0] = x;
        positions[1] = y;
        positions[2] = z;
        send(positionAttribute, positionRange);
      }
      if (sizes[0] !== size) {
        sizes[0] = size;
        send(sizeAttribute, sizeRange);
      }
    },
    dispose() {
      geometry.dispose();
      upper.material.dispose();
      lower.material.dispose();
    },
  };
}

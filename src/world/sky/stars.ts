/**
 * The star field: point sprites at infinity with a wide spread of sizes, a dense band,
 * a handful of four-point sparkles and a slow twinkle.
 *
 * The stars are laid out over the upper half of the sky. For space the same buffer is drawn a
 * second time through the centre of the sphere (every star at its opposite point), which
 * fills the lower half and closes the band into a full circle.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { KEEP_SHARP_ALPHA } from '../../render/bloom';
import { GLSL_SKY_PROJECT, SKY_ORDER, STAR_BAND_NORMAL, SUN_DIRECTION, createRandom } from './shared';

/** Stars at full detail; lower tiers draw a prefix of the (shuffled) buffer. */
const MAX_STARS = 3600;
const MIN_STARS = 1700;
/** Share of the stars packed into the band. */
const BAND_SHARE = 0.42;
/** Standard deviation of the band's width, radians. */
const BAND_SPREAD = THREE.MathUtils.degToRad(7.5);
/** One star in this many is a large sparkle. */
const SPARKLE_EVERY = 75;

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
uniform vec4 uCover[ 2 ];
varying vec3 vColor;
varying float vPixels;
varying float vSparkle;
${GLSL_SKY_PROJECT}

void main() {
	// uSide is 1 for the stars as laid out, -1 for their copy on the far side of the sphere.
	vec3 direction = position * uSide;
	gl_Position = skyProject( direction );

	float twinkle = 1.0 + aTwinkle.z * sin( uTime * aTwinkle.y + aTwinkle.x );
	// Dim into the horizon haze and inside the sun's glare instead of popping. In space there
	// is no horizon to dim into, and the far side is only there at all in space.
	float horizon = mix( smoothstep( 0.0, uFade, position.y ), 1.0, uSphere );
	horizon *= uSide > 0.0 ? 1.0 : uSphere;
	float glare = 1.0 - smoothstep( 0.9, 0.992, dot( direction, uSunDirection ) );
	// A world seen from space fades in over the sky; the stars behind it go out at once, or they
	// would shine through it on the way. Each cover is a direction and the cosine of a radius.
	float covered = step( uCover[ 0 ].w, dot( direction, uCover[ 0 ].xyz ) ) + step( uCover[ 1 ].w, dot( direction, uCover[ 1 ].xyz ) );
	float seen = 1.0 - min( covered, 1.0 );

	float sparkle = step( 4.5, aSize );
	float pixels = aSize * uPixelRatio;
	// A sprite under two pixels flickers as the camera turns; hold the size and dim it instead.
	float drawn = max( pixels, 2.0 );
	float dimming = ( pixels * pixels ) / ( drawn * drawn );

	vColor = aColor * twinkle * horizon * glare * dimming * uBrightness * seen;
	vSparkle = sparkle;
	vPixels = drawn * mix( 1.0, 3.2, sparkle );
	gl_PointSize = vPixels;
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vPixels;
varying float vSparkle;

void main() {
	vec2 point = ( gl_PointCoord - 0.5 ) * 2.0;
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
  /** The same stars on the far side of the sphere; drawn only while a look asks for the whole sphere. */
  readonly under: THREE.Points;
  /** Stars to draw for a quality detail of 0 … 1. */
  setDetail(detail: number): void;
  /**
   * `brightness` 0 … 1; `fade` is the height (sine of the elevation) under which stars dim
   * into the horizon; `sphere` 0 … 1 lifts that dimming and brings in the far side.
   */
  setLook(brightness: number, fade: number, sphere: number): void;
  setPixelRatio(pixelRatio: number): void;
  setTime(seconds: number): void;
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

  const positions = new Float32Array(MAX_STARS * 3);
  const sizes = new Float32Array(MAX_STARS);
  const colors = new Float32Array(MAX_STARS * 3);
  const twinkles = new Float32Array(MAX_STARS * 3);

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
    positions[i * 3] = direction.x;
    positions[i * 3 + 1] = direction.y;
    positions[i * 3 + 2] = direction.z;

    // Many faint stars, few bright ones. Band stars skew smaller: they are there for density.
    const sparkle = i % SPARKLE_EVERY === 0;
    const magnitude = Math.pow(random(), inBand ? 4.2 : 3);
    sizes[i] = sparkle ? 4.6 + random() * 1.6 : 1.05 + magnitude * 2.5;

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
    colors[i * 3] = tint.r * brightness;
    colors[i * 3 + 1] = tint.g * brightness;
    colors[i * 3 + 2] = tint.b * brightness;

    twinkles[i * 3] = random() * Math.PI * 2;
    twinkles[i * 3 + 1] = 0.5 + random() * 1.9;
    // Only some stars twinkle, and the big ones the most.
    twinkles[i * 3 + 2] = random() < 0.45 ? 0.12 + magnitude * 0.24 : 0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkles, 3));

  // The two sides share every uniform object but uSide, so one write reaches both.
  const shared = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uSunDirection: { value: SUN_DIRECTION.clone() },
    uBrightness: { value: 1 },
    uFade: { value: 0.1 },
    uSphere: { value: 0 },
    uCover: { value: covers },
  };
  const createSide = (name: string, side: number): { points: THREE.Points; material: THREE.ShaderMaterial } => {
    const material = new THREE.ShaderMaterial({
      name: 'OutpostStars',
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
    under: lower.points,
    setDetail(detail) {
      const share = THREE.MathUtils.clamp(detail, 0, 1);
      geometry.setDrawRange(0, Math.round(THREE.MathUtils.lerp(MIN_STARS, MAX_STARS, share)));
    },
    setLook(brightness, fade, sphere) {
      shared.uBrightness.value = brightness;
      // A zero-width step is undefined in GLSL.
      shared.uFade.value = Math.max(fade, 1e-3);
      shared.uSphere.value = sphere;
      upper.points.visible = brightness > 0.002;
      lowerShown = brightness * sphere > 0.002;
      lower.points.visible = lowerShown || !lowerWarm;
    },
    setPixelRatio(pixelRatio) {
      shared.uPixelRatio.value = pixelRatio;
    },
    setTime(seconds) {
      shared.uTime.value = seconds;
    },
    dispose() {
      geometry.dispose();
      upper.material.dispose();
      lower.material.dispose();
    },
  };
}

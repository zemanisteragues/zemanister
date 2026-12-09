/**
 * Directions and GLSL snippets shared by everything that lives in the sky.
 *
 * Sky objects are drawn "at infinity": their vertex shaders apply only the rotation of the
 * view matrix and pin the depth to the far plane, so they never lag behind the camera,
 * never clip, and anything in the world draws over them.
 */
import * as THREE from 'three';
import { CONFIG } from '../../config';

/** Unit vector for a compass bearing (degrees clockwise from north, which is -Z) and an elevation. */
export function skyDirection(bearingDeg: number, elevationDeg: number): THREE.Vector3 {
  const bearing = THREE.MathUtils.degToRad(bearingDeg);
  const elevation = THREE.MathUtils.degToRad(elevationDeg);
  const flat = Math.cos(elevation);
  return new THREE.Vector3(Math.sin(bearing) * flat, Math.sin(elevation), -Math.cos(bearing) * flat);
}

/** From the ground towards the sun: east-south-east and low, so shadows run long across a northbound view. */
export const SUN_DIRECTION: Readonly<THREE.Vector3> = skyDirection(CONFIG.sky.sunBearing, CONFIG.sky.sunElevation);

/** Towards the home planet: a little west of north, so it hangs over the road out of the landing pad. */
export const PLANET_DIRECTION: Readonly<THREE.Vector3> = skyDirection(
  CONFIG.sky.planetBearing,
  CONFIG.sky.planetElevation,
);

/** Angular radius of the home planet, degrees. */
export const PLANET_ANGULAR_RADIUS: number = CONFIG.sky.planetAngularRadius;

/** Normal of the great circle the dense star band follows: it climbs out of the north-east and arcs over the planet. */
export const STAR_BAND_NORMAL: Readonly<THREE.Vector3> = new THREE.Vector3(0.66, 0.6, 0.45).normalize();

/** Draw order inside the opaque pass: after the whole world (so hidden sky pixels are never shaded), back to front. */
export const SKY_ORDER = {
  dome: 1000,
  stars: 1001,
  meteor: 1002,
  halo: 1003,
  moonBehind: 1004,
  planet: 1005,
  moonFront: 1006,
  // A world seen from space: in front of everything else up here.
  world: 1007,
} as const;

/** Deterministic PRNG so the sky is the same on every visit (and in every screenshot). */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Vertex helper: rotate a camera-relative position into view space and park it on the far plane. */
export const GLSL_SKY_PROJECT = /* glsl */ `
vec4 skyProject( vec3 relative ) {
	vec4 clip = projectionMatrix * vec4( mat3( viewMatrix ) * relative, 1.0 );
	// A hair inside the far plane: exactly on it, interpolation error fails the depth test in speckles.
	clip.z = clip.w * 0.999999;
	return clip;
}
`;

/**
 * Fragment helper: break up 8-bit banding. Call after the colour-space conversion, because
 * the noise has to be one display step wide whichever buffer we are rendering into.
 */
export const GLSL_DITHER = /* glsl */ `
float skyDitherNoise() {
	return fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
}
vec3 skyDither( vec3 color ) {
	return color + ( skyDitherNoise() - 0.5 ) * ( 1.5 / 255.0 );
}
`;

export const GLSL_NOISE = /* glsl */ `
float skyHash( vec3 p ) {
	p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
	p *= 17.0;
	return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float skyNoise( vec3 p ) {
	vec3 i = floor( p );
	vec3 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix( mix( skyHash( i ), skyHash( i + vec3( 1.0, 0.0, 0.0 ) ), f.x ),
			mix( skyHash( i + vec3( 0.0, 1.0, 0.0 ) ), skyHash( i + vec3( 1.0, 1.0, 0.0 ) ), f.x ), f.y ),
		mix( mix( skyHash( i + vec3( 0.0, 0.0, 1.0 ) ), skyHash( i + vec3( 1.0, 0.0, 1.0 ) ), f.x ),
			mix( skyHash( i + vec3( 0.0, 1.0, 1.0 ) ), skyHash( i + vec3( 1.0, 1.0, 1.0 ) ), f.x ), f.y ),
		f.z );
}
float skyFbm( vec3 p ) {
	float sum = 0.0;
	float amplitude = 0.5;
	for ( int i = 0; i < 4; i ++ ) {
		sum += amplitude * skyNoise( p );
		p = p * 2.03 + vec3( 11.7, 3.1, 5.3 );
		amplitude *= 0.5;
	}
	return sum / 0.9375;
}
`;

/** Linear-space colour from a palette hex string, optionally scaled (values above 1 are HDR). */
export function linear(hex: string, scale = 1): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(scale);
}

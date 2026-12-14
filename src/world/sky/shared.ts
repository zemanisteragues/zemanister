/**
 * Directions and GLSL snippets shared by everything that lives in the sky.
 *
 * Sky objects are drawn "at infinity": their vertex shaders apply only the rotation of the
 * view matrix and pin the depth to the far plane, so they never lag behind the camera,
 * never clip, and anything in the world draws over them.
 */
import * as THREE from 'three';
import { HOME_PLANET, SUN } from '../../config';
import type { SkyColor } from '../../types';

/** Unit vector for a compass bearing (degrees clockwise from north, which is -Z) and an elevation. */
export function skyDirection(bearingDeg: number, elevationDeg: number): THREE.Vector3 {
  const bearing = THREE.MathUtils.degToRad(bearingDeg);
  const elevation = THREE.MathUtils.degToRad(elevationDeg);
  const flat = Math.cos(elevation);
  return new THREE.Vector3(Math.sin(bearing) * flat, Math.sin(elevation), -Math.cos(bearing) * flat);
}

/** From the ground towards the sun, on every world: east-south-east and low, so shadows run long across a northbound view. */
export const SUN_DIRECTION: Readonly<THREE.Vector3> = skyDirection(SUN.bearing, SUN.elevation);

/**
 * Towards where the Earth hangs in the moon's sky: a little west of north, over the road out
 * of the landing pad. Also the default direction of a look's second light.
 */
export const PLANET_DIRECTION: Readonly<THREE.Vector3> = skyDirection(HOME_PLANET.bearing, HOME_PLANET.elevation);

/** Normal of the great circle the dense star band follows: it climbs out of the north-east and arcs over the planet. */
export const STAR_BAND_NORMAL: Readonly<THREE.Vector3> = new THREE.Vector3(0.66, 0.6, 0.45).normalize();

/** Draw order inside the opaque pass: after the whole world (so hidden sky pixels are never shaded), back to front. */
export const SKY_ORDER = {
  dome: 1000,
  stars: 1001,
  meteor: 1002,
  /** The satellite train (sky/train.ts): over the stars and a streak, under every body, so a moon or a globe covers the points behind it. */
  train: 1002.5,
  /** The bodies of a world's own sky, in the order its look lists them (add the index). */
  fixture: 1003,
  /** Over the stars and the bodies: a cloud passes in front of a moon. */
  clouds: 1060,
  /** A world seen from space: in front of everything else up here. */
  world: 1100,
} as const;

/**
 * Blending for an opaque sky object that can fade: the shader writes colour times presence
 * (and presence as alpha), and the sky behind keeps the rest. Fully present, the result is
 * exactly the object's own colour, as if it were not blended at all.
 */
export const SKY_FADE_BLENDING = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

/** Arbitrary distance of meshes in the sky: they have no parallax, only their angular size matters. */
export const SKY_DISTANCE = 100;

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

/**
 * THE SKY COMES DOWN TO MEET A BENT GROUND. Out on its own dome (a world that ends in its own
 * curve, src/contract/edge.ts) the rover's horizon lies well under eye level: about 12 degrees
 * under it from the chase view at rest and 13 at speed, where the ground 13 m past the rover
 * has been drawn half a metre down and falls away steeply beyond. The sky is not bent with
 * the ground, so the stretch between that horizon and eye level would show the sky's
 * under-the-horizon colour, with no stars in it. Instead the whole sky is lowered to meet it.
 *
 * How: the sky is a sphere of radius 1 round the eye, and the eye is raised inside it by
 * `SKY_SINK.value`. A direction d of the sky as it stands is then seen along d - sink * up:
 * the horizon lies atan(sink) under eye level in every compass direction, the zenith stays
 * overhead, and everything between goes down by less the higher it stands. It is a function
 * of where a thing stands in the sky and of nothing else (not of where the camera looks), so
 * the sky does not swim when the view turns; and every shader up here goes through one of
 * the two helpers below, so stars, bodies, clouds, the gradient and the sun move as one.
 * Things are a little larger for it where they stand high and a little flatter low down (a
 * disc 18 degrees up: a twentieth larger, a fortieth out of round at the full amount).
 *
 * The amount is `SKY_SINK_FULL` times the bend's weight, written once a frame by the sky
 * (`sinkSky`): nothing on the plain and on every world with another kind of edge, where both
 * helpers hand back what they were given, bit for bit. The lights are NOT lowered with it:
 * the sun then stands as high over the horizon the visitor sees (31 degrees over a level
 * one, 18 over eye level and so 30 over the dome's) as the light on the rover says it does.
 */
export const SKY_SINK_FULL = Math.tan(THREE.MathUtils.degToRad(13));
/** The uniform, one object for every material of the sky: `uniforms: { uSkySink: SKY_SINK }`. */
export const SKY_SINK: { value: number } = { value: 0 };

/**
 * Lower the sky for a rover `weight` (0 … 1) of the way onto its own dome: `edge.weight`.
 * (Anything that is no such weight, a NaN from a rover that is nowhere, lowers nothing.)
 */
export function sinkSky(weight: number): void {
  SKY_SINK.value = weight > 0 ? SKY_SINK_FULL * Math.min(weight, 1) : 0;
}

/**
 * THE SKY TURNS OVER A WORLD THAT SPINS. A ring habitat (src/contract/ring.ts) makes its weight
 * by turning, and from inside it that is seen as the whole sky wheeling about the world's
 * east-west axis: a look says how fast (`SkyLookDef.turn`, radians a second), the sky keeps
 * the angle (src/world/sky.ts, THE TURN) and writes it here once a frame (`turnSky`).
 *
 * How: a direction of the sky as it stands is seen turned by that angle about +x (east), the
 * right-handed way: a positive angle carries the zenith south, a negative one north. It is
 * the first thing the two helpers below do to a place in the sky (and the last thing the
 * fragment helper undoes), so stars, the star band, the bodies of a sky, the clouds, the
 * gradient and the sun's disc with its glare turn as one, worked out as the sky stands and
 * turned last. The LIGHTS do not turn: the land of such a world is lit by its own line of sun.
 *
 * The uniform is the angle's cosine and sine, (1, 0) at no turn, where both helpers hand back
 * what they were given, bit for bit (they ask the sine alone, so a material that carries the
 * snippet and not the uniform, which three then leaves at zero, is not turned either: the
 * black hole's lens sheet, and the one body that must not turn, sky/bodies/wheel.ts). Angle 0
 * is the only angle whose sine is 0 here: pi's is a hair off it in floating point.
 *
 * `angle` and `rate` are what the uniform was last written from, radians and radians a second
 * (the look's `turn` in force; 0 while the angle is held or run down): for a world's own
 * debug, which cannot ask the sky system.
 */
export const SKY_TURN: { value: THREE.Vector2; angle: number; rate: number } = { value: new THREE.Vector2(1, 0), angle: 0, rate: 0 };

/** Turn the sky by `angle` radians about its east-west axis (0: it stands as on every other world); `rate` is only kept for whoever reads it. */
export function turnSky(angle: number, rate = 0): void {
  // A number that is none turns nothing.
  const turn = Number.isFinite(angle) ? angle : 0;
  SKY_TURN.angle = turn;
  SKY_TURN.rate = Number.isFinite(rate) ? rate : 0;
  if (turn === 0) SKY_TURN.value.set(1, 0);
  else SKY_TURN.value.set(Math.cos(turn), Math.sin(turn));
}

/**
 * A direction as it is SEEN, put back into the sky as it stands (the turn taken off), in
 * place: for a place of the scene that a shader of the sky is to meet where the sky stands
 * (the centre the stars bend round). Nothing at no turn. `skyStands` without the lowering.
 */
export function unturnSky(direction: { y: number; z: number }): void {
  const cosine = SKY_TURN.value.x;
  const sine = SKY_TURN.value.y;
  if (sine === 0) return;
  const y = direction.y;
  direction.y = y * cosine + direction.z * sine;
  direction.z = direction.z * cosine - y * sine;
}

/**
 * Vertex helper: rotate a camera-relative position into view space and park it on the far
 * plane. `skyProject` is for a thing that has a place in the sky (a star, a body, a streak):
 * it is turned and lowered with the sky, each vertex by where it stands. `skyProjectSeen`
 * turns and lowers nothing: for the two shaders that paint the whole sky on a cube round the
 * camera and ask `skyStands` (below), pixel by pixel, which part of the sky they are looking at.
 */
export const GLSL_SKY_PROJECT = /* glsl */ `
uniform float uSkySink;
uniform vec2 uSkyTurn;
// A camera-relative position, turned and then lowered with the sky; \`range\` is how far off the eye it counts as standing.
vec3 skySunk( vec3 relative, float range ) {
	if ( uSkyTurn.y != 0.0 ) relative.yz = vec2( relative.y * uSkyTurn.x - relative.z * uSkyTurn.y, relative.y * uSkyTurn.y + relative.z * uSkyTurn.x );
	if ( uSkySink > 0.0 ) relative.y -= uSkySink * range;
	return relative;
}
vec4 skyProjectSeen( vec3 relative ) {
	vec4 clip = projectionMatrix * vec4( mat3( viewMatrix ) * relative, 1.0 );
	// A hair inside the far plane: exactly on it, interpolation error fails the depth test in speckles.
	clip.z = clip.w * 0.999999;
	return clip;
}
vec4 skyProject( vec3 relative ) {
	return skyProjectSeen( skySunk( relative, length( relative ) ) );
}
`;

/**
 * Fragment helper, the other way round: the direction in the sky as it stands that is seen
 * along the unit vector `seen`. (Where the line of sight from the raised eye meets the
 * sphere, and then the sky's turn taken off again.)
 */
export const GLSL_SKY_STANDS = /* glsl */ `
uniform float uSkySink;
uniform vec2 uSkyTurn;
vec3 skyStands( vec3 seen ) {
	vec3 stands = seen;
	if ( uSkySink > 0.0 ) {
		float reach = sqrt( 1.0 - uSkySink * uSkySink * ( 1.0 - seen.y * seen.y ) ) - uSkySink * seen.y;
		stands = vec3( seen.x * reach, seen.y * reach + uSkySink, seen.z * reach );
	}
	if ( uSkyTurn.y != 0.0 ) stands.yz = vec2( stands.y * uSkyTurn.x + stands.z * uSkyTurn.y, stands.z * uSkyTurn.x - stands.y * uSkyTurn.y );
	return stands;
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

/** Value noise over a plane: four hashes a lookup, for patterns that are flat anyway (clouds, ring profiles). */
export const GLSL_NOISE_2D = /* glsl */ `
float skyHash2( vec2 p ) {
	vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
	q += dot( q, q.yzx + 33.33 );
	return fract( ( q.x + q.y ) * q.z );
}
float skyNoise2( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix( skyHash2( i ), skyHash2( i + vec2( 1.0, 0.0 ) ), f.x ),
		mix( skyHash2( i + vec2( 0.0, 1.0 ) ), skyHash2( i + vec2( 1.0, 1.0 ) ), f.x ),
		f.y );
}
`;

/**
 * Nothing in the sky may glow by accident: the bloom takes whatever passes its threshold
 * (0.95 by default), so sky colours that add up (a glow over a pale horizon, a flash) are
 * held under this, keeping their hue. Only the sun's disc and colours a world's data writes
 * above 1 on purpose go over.
 */
export const SKY_CEILING = 0.93;

export const GLSL_CEILING = /* glsl */ `
vec3 skyCeiling( vec3 color ) {
	float peak = max( color.r, max( color.g, color.b ) );
	return color * min( 1.0, ${SKY_CEILING} / max( peak, 1e-4 ) );
}
`;

/** Linear-space colour from a palette hex string, optionally scaled (values above 1 are HDR). */
export function linear(hex: string, scale = 1): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(scale);
}

/** A colour of the sky's data in three's linear working space: a hex string is sRGB, a triple is linear already. */
export function skyColor(value: SkyColor, target = new THREE.Color()): THREE.Color {
  if (typeof value === 'string') return target.set(value);
  return target.setRGB(value[0], value[1], value[2]);
}

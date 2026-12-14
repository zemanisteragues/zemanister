/**
 * A banded giant: Jupiter, Saturn, Uranus, Neptune. Cloud bands in a few flat tones pushed
 * about by slow turbulence, pale storm streaks, one oval storm with a dark collar, dusky
 * poles, a thin glow of air at the limb, and rings.
 *
 * The rings are a real plane through the planet's middle, met by each view ray: so they are
 * right from a dot in the distance to the view from just above them, they pass behind the
 * globe and in front of it, the planet's shadow falls across them and theirs across the
 * planet, and seen from the side the sun does not light they glow where they are thin.
 */
import * as THREE from 'three';
import type { GasBodyDef } from '../../../types';
import { skyColor } from '../shared';
import { GLSL_BODY } from './common';

/** How far the pole of a giant with no rings is tipped towards the camera, degrees: bands read as curves, not rulers. */
export const GAS_TIP = 14;
/** How far past the limb the air glows, in radii. */
export const GAS_GLOW_REACH = 0.075;

export const GAS_FRAGMENT = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uBright;
uniform vec3 uPale;
uniform vec3 uNight;
uniform vec3 uRim;
uniform float uBands;
uniform float uTurbulence;
uniform float uStreaks;
uniform vec3 uStorm;
uniform vec3 uCollar;
uniform vec4 uStormAt;
uniform mat3 uFrame;
uniform vec3 uPole;
uniform vec3 uRing;
uniform vec4 uRings;
uniform vec2 uGap;
${GLSL_BODY}

float ringNoise( float x ) {
	float i = floor( x );
	float f = fract( x );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( skyHash( vec3( i, 7.3, 1.7 ) ), skyHash( vec3( i + 1.0, 7.3, 1.7 ) ), f );
}

/*
 * How much ring there is at a distance from the axis, in radii: none outside the rings or in
 * their gap. \`blur\` is the distance one pixel spans: ringlets finer than that melt into
 * their average, and rings seen all but edge-on thin away instead of shimmering.
 */
float ringDensity( float r, float blur ) {
	// Never wider than the rings themselves: where the plane runs off edge-on a pixel spans any distance.
	float w = clamp( blur, 0.004, 0.5 * ( uRings.y - uRings.x ) );
	float band = clamp( ( r - uRings.x ) / w + 0.5, 0.0, 1.0 ) * clamp( ( uRings.y - r ) / w + 0.5, 0.0, 1.0 );
	if ( band <= 0.0 ) return 0.0;
	if ( uGap.y > uGap.x ) band *= 1.0 - clamp( ( r - uGap.x ) / w + 0.5, 0.0, 1.0 ) * clamp( ( uGap.y - r ) / w + 0.5, 0.0, 1.0 );
	float s = ( r - uRings.x ) / ( uRings.y - uRings.x );
	float fine = ringNoise( r * 17.0 ) * 0.5
		+ mix( 0.5, ringNoise( r * 59.0 + 3.0 ), 1.0 - smoothstep( 0.004, 0.018, w ) ) * 0.3
		+ mix( 0.5, ringNoise( r * 167.0 + 9.0 ), 1.0 - smoothstep( 0.0015, 0.007, w ) ) * 0.2;
	// Thin at the inner edge, densest past the middle, thinning again towards the outside.
	float body = smoothstep( 0.0, 0.24, s ) * ( 1.0 - 0.5 * smoothstep( 0.6, 1.0, s ) );
	return band * ( 0.22 + 0.78 * fine ) * ( 0.3 + 0.7 * body );
}

void main() {
	vec3 ray;
	vec3 normal;
	float footprint;
	float coverage = globe( ray, normal, footprint );
	float along = - ray.z;

	// Where this ray meets the ring plane, and how far from the axis (the planet is one unit away).
	float tilt = dot( ray, uPole );
	float reach = abs( tilt ) > 1e-5 ? - uPole.z / tilt : - 1.0;
	vec3 onPlane = ray * reach + vec3( 0.0, 0.0, 1.0 );
	float radius = length( onPlane ) / uSin;
	// What one pixel spans out there, from its angle and how flat the plane lies to the ray.
	// Worked out rather than measured between neighbouring pixels, which disagree wildly
	// where the plane runs off edge-on.
	float blur = length( fwidth( ray ) ) * abs( reach ) / ( max( abs( tilt ), 1e-4 ) * uSin );
	bool ringed = uRings.z > 0.0 && uRings.w > 0.5 && reach > 0.0 && radius < uRings.y + blur;
	float glow = limbGlow( ray ) * 0.55;
	if ( ( coverage <= 0.0 && glow <= 0.0 && ! ringed ) || uShow <= 0.0 ) discard;

	vec3 ringColor = vec3( 0.0 );
	float ringAlpha = 0.0;
	bool ringFront = true;
	if ( ringed ) {
		float density = ringDensity( radius, blur );
		if ( density > 0.0 ) {
			// The rings are opened towards the viewer, who therefore looks at the side the pole points
			// to. Lit from that side they shine as dust does; lit from the other, the light comes
			// through, and most where they are thin.
			float sunSide = dot( uSunDirection, uPole );
			float light = sunSide >= 0.0
				? 0.55 + 0.45 * sqrt( min( 1.0, sunSide * 2.5 ) )
				: 0.07 + 1.5 * density * ( 1.0 - density );
			// The planet's shadow across them.
			float behind = dot( onPlane, uSunDirection );
			float aside = length( onPlane - uSunDirection * behind ) / uSin;
			light *= 1.0 - 0.95 * ( behind < 0.0 ? 1.0 - smoothstep( 0.97, 1.04, aside ) : 0.0 );
			ringColor = uRing * ( 0.7 + 0.3 * ringNoise( radius * 6.0 + 21.0 ) ) * light;
			ringAlpha = clamp( density * uRings.z * 1.25, 0.0, 1.0 );
			// In a day sky the rings go the way of the globe's night side: where the planet's shadow
			// lies across them, or the sun lights them from behind, they are sky and not a dark patch.
			ringAlpha *= mix( 1.0, min( light * 1.8, 1.0 ), uDaylight );
			// Nearer than the globe's surface along this ray, or behind it?
			ringFront = coverage <= 0.0 || reach < along - sqrt( max( along * along - uCos * uCos, 0.0 ) );
		}
	}

	vec3 globeColor = vec3( 0.0 );
	float seen = coverage;
	if ( coverage > 0.0 ) {
		// The planet's own axes: y along the pole, turning with it.
		vec3 p = normal * uFrame;
		float latitude = p.y;

		// Bands follow latitude, pushed around by slow turbulence stretched along the flow.
		float flow = broad( vec3( p.x * 1.6, p.y * 4.5, p.z * 1.6 ) + 4.0 );
		float ripple = uDetail > 0.6 ? skyNoise( vec3( p.x * 5.0, p.y * 15.0, p.z * 5.0 ) - 2.0 ) : 0.5;
		float coordinate = latitude * uBands * 0.55 + ( ( flow - 0.5 ) * 1.5 + ( ripple - 0.5 ) * 0.32 ) * uTurbulence * 1.6;
		float band = 0.5 + 0.5 * sin( coordinate * 3.14159 + 1.2 * sin( coordinate * 1.13 ) );

		// Posterise into a few flat tones with soft joins: chunky, like the rest of the world.
		float steps = band * 4.0;
		float tone = ( floor( steps ) + smoothstep( 0.3, 0.7, fract( steps ) ) ) / 4.0;
		vec3 color = mix( uDeep, uMid, smoothstep( 0.0, 0.5, tone ) );
		color = mix( color, uBright, smoothstep( 0.45, 1.0, tone ) );

		// Pale storm streaks dragged out along the bands.
		if ( uStreaks > 0.0 ) {
			vec3 q = vec3( p.x * 2.6, p.y * 17.0, p.z * 2.6 ) + ( flow - 0.5 ) * vec3( 1.4, 0.0, 1.4 );
			color = mix( color, uPale, smoothstep( 0.56, 0.74, broad( q + 9.0 ) ) * min( uStreaks * 1.4, 1.0 ) );
		}

		// One long-lived oval storm with a collar.
		if ( uStormAt.w > 0.0 ) {
			vec3 eye = p - uStormAt.xyz;
			float oval = length( vec3( eye.x, eye.y * 2.3, eye.z ) ) * ( 0.16 / uStormAt.w );
			color = mix( color, uCollar, ( 1.0 - smoothstep( 0.17, 0.25, oval ) ) * 0.6 );
			color = mix( color, uStorm, ( 1.0 - smoothstep( 0.09, 0.16, oval ) ) * 0.92 );
		}

		// Wisps drawn out along the flow, sized for the screen: from far off they are the grain of
		// the bands, from close by (where one band is wider than the view) they are all there is
		// to see. Two sizes cross-fade as the globe grows, as the facets of a rocky world do.
		float level = clamp( log2( 0.03 / max( footprint, 1e-6 ) ), 4.0, 16.0 );
		float lower = floor( level );
		float size = exp2( lower );
		float wisps = skyNoise( vec3( p.x * size * 0.2, p.y * size, p.z * size * 0.2 ) + flow * 3.0 + lower * 7.13 );
		if ( uDetail > 0.6 ) {
			float finer = skyNoise( vec3( p.x * size * 0.4, p.y * size * 2.0, p.z * size * 0.4 ) + flow * 3.0 + ( lower + 1.0 ) * 7.13 );
			wisps = mix( wisps, finer, smoothstep( 0.0, 1.0, level - lower ) );
		}
		// In flat steps with soft joins, like the bands.
		wisps = ( floor( wisps * 4.0 ) + smoothstep( 0.3, 0.7, fract( wisps * 4.0 ) ) ) / 4.0;
		color *= 1.0 + ( wisps - 0.5 ) * 0.26;
		color = mix( color, uPale, smoothstep( 0.7, 0.8, wisps ) * 0.2 * min( uStreaks * 2.0, 1.0 ) );

		// Dusky poles.
		color = mix( color, uDeep, smoothstep( 0.72, 0.98, abs( latitude ) ) * 0.8 );

		float sun = dot( normal, uSunDirection );
		float day = smoothstep( - 0.06, 0.2, sun );
		// The rings' shadow across the globe: from this point of the surface towards the sun,
		// is there ring in the way?
		if ( uRings.z > 0.0 ) {
			float towards = dot( uSunDirection, uPole );
			float ahead = abs( towards ) > 1e-4 ? - dot( normal, uPole ) / towards : - 1.0;
			if ( ahead > 0.0 ) day *= 1.0 - 0.82 * min( 1.0, ringDensity( length( normal + uSunDirection * ahead ), 0.012 + footprint * 2.0 ) * uRings.z * 1.4 );
		}
		vec3 lit = color * ( 0.5 + 0.5 * clamp( sun, 0.0, 1.0 ) );
		globeColor = mix( uNight + color * 0.012, lit, day );

		// Atmosphere seen edge-on: a thin bright rim on the sunlit limb, the faintest line on the dark one.
		float facing = clamp( dot( normal, - ray ), 0.0, 1.0 );
		globeColor += uRim * ( pow( 1.0 - facing, 2.6 ) * ( 0.02 + 0.98 * smoothstep( - 0.25, 0.4, sun ) ) * 0.55 );
		globeColor = skyCeiling( globeColor );
		// In a day sky only the lit side shows.
		seen = coverage * mix( 1.0, day * ( 0.5 + 0.5 * clamp( sun, 0.0, 1.0 ) ), uDaylight );
		globeColor = mix( globeColor, skyCeiling( color ), uDaylight );
	}

	// Back to front: the far half of the rings, the glow of air past the limb, the globe, the near half.
	vec4 sum = vec4( 0.0 );
	if ( ringAlpha > 0.0 && ! ringFront ) sum = vec4( ringColor * ringAlpha, ringAlpha );
	if ( glow > 0.0 ) {
		float under = glow * ( 1.0 - coverage );
		sum = vec4( skyCeiling( uRim ) * under, under ) + sum * ( 1.0 - under );
	}
	// In a day sky the globe's dark side is sky to look at, but it is still a globe: the far half
	// of the rings stays behind all of it, and does not show through where the globe is faint.
	sum = vec4( globeColor * seen, seen ) + sum * ( 1.0 - mix( seen, coverage, uDaylight ) );
	if ( ringAlpha > 0.0 && ringFront ) sum = vec4( ringColor * ringAlpha, ringAlpha ) + sum * ( 1.0 - ringAlpha );
	if ( sum.a <= 0.0 ) discard;
	finish( sink( skyCeiling( sum.rgb / sum.a ) ), sum.a );
}
`;

export function gasUniforms(): Record<string, THREE.IUniform> {
  return {
    uDeep: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uBright: { value: new THREE.Color() },
    uPale: { value: new THREE.Color() },
    uNight: { value: new THREE.Color() },
    uRim: { value: new THREE.Color() },
    uBands: { value: 6 },
    uTurbulence: { value: 0.5 },
    uStreaks: { value: 0 },
    uStorm: { value: new THREE.Color() },
    uCollar: { value: new THREE.Color() },
    // Where the storm sits in the planet's own axes, and its size (0: none).
    uStormAt: { value: new THREE.Vector4(0, 0, 1, 0) },
    // Columns: across, the pole, towards; the planet's own axes as the camera sees them, turning with it.
    uFrame: { value: new THREE.Matrix3() },
    uPole: { value: new THREE.Vector3(0, 1, 0) },
    uRing: { value: new THREE.Color() },
    // Inner and outer radius in body radii, opacity (0: no rings), and 1 if they are drawn, 0 if only their shadow is.
    uRings: { value: new THREE.Vector4(1.5, 2, 0, 0) },
    uGap: { value: new THREE.Vector2(0, 0) },
  };
}

const color = (uniform: THREE.IUniform): THREE.Color => uniform.value as THREE.Color;

/** Write a giant's data into a set of uniforms. Its pole and frame are placed by `orientGas`. */
export function configureGas(u: Record<string, THREE.IUniform>, def: GasBodyDef): void {
  skyColor(def.deep, color(u.uDeep));
  skyColor(def.mid, color(u.uMid));
  skyColor(def.bright, color(u.uBright));
  skyColor(def.pale, color(u.uPale));
  skyColor(def.night, color(u.uNight));
  skyColor(def.rim, color(u.uRim));
  u.uBands.value = def.bands;
  u.uTurbulence.value = def.turbulence;
  u.uStreaks.value = def.streaks;
  const storm = u.uStormAt.value as THREE.Vector4;
  if (def.storm) {
    skyColor(def.storm.color, color(u.uStorm));
    skyColor(def.storm.collar, color(u.uCollar));
    // On the face turned to the camera when the visit begins, a little to one side.
    const latitude = THREE.MathUtils.clamp(def.storm.latitude, -0.95, 0.95);
    const flat = Math.sqrt(1 - latitude * latitude);
    storm.set(-0.34 * flat, latitude, 0.94 * flat, def.storm.size);
  } else storm.set(0, 0, 1, 0);
  const rings = u.uRings.value as THREE.Vector4;
  const gap = u.uGap.value as THREE.Vector2;
  if (def.rings) {
    skyColor(def.rings.color, color(u.uRing));
    rings.set(def.rings.inner, def.rings.outer, def.rings.opacity, def.rings.drawn === false ? 0 : 1);
    if (def.rings.gap) gap.set(def.rings.gap[0], def.rings.gap[1]);
    else gap.set(0, 0);
  } else {
    rings.set(1.5, 2, 0, 0);
    gap.set(0, 0);
  }
}

const pole = new THREE.Vector3();
const across = new THREE.Vector3();
const towards = new THREE.Vector3();
const reference = new THREE.Vector3();

/**
 * Stand the planet's pole (which is also the normal of its rings): tilted `axisDeg` against
 * the screen's up, and opened `openDeg` towards the viewer; then turn the planet `spin`
 * radians about it. Allocates nothing.
 */
export function orientGas(u: Record<string, THREE.IUniform>, axisDeg: number, openDeg: number, spin: number): void {
  const axis = THREE.MathUtils.degToRad(axisDeg);
  const open = THREE.MathUtils.degToRad(openDeg);
  pole.set(-Math.sin(axis) * Math.cos(open), Math.cos(axis) * Math.cos(open), Math.sin(open));
  // Any direction off the pole fixes where longitude nought lies.
  if (Math.abs(pole.z) < 0.9) reference.set(0, 0, 1);
  else reference.set(1, 0, 0);
  across.crossVectors(reference, pole).normalize();
  towards.crossVectors(pole, across);
  const c = Math.cos(spin);
  const s = Math.sin(spin);
  const ax = across.x * c + towards.x * s;
  const ay = across.y * c + towards.y * s;
  const az = across.z * c + towards.z * s;
  const tx = towards.x * c - across.x * s;
  const ty = towards.y * c - across.y * s;
  const tz = towards.z * c - across.z * s;
  (u.uFrame.value as THREE.Matrix3).set(ax, pole.x, tx, ay, pole.y, ty, az, pole.z, tz);
  (u.uPole.value as THREE.Vector3).copy(pole);
}

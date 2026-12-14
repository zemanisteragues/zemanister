/**
 * A black hole: a round shadow, a thin bright ring of light hugging it, and a glowing disc
 * whose far side is seen arched over the top of the shadow (and, fainter, tucked under it).
 *
 * The disc is a real plane through the hole, met by each view ray, as a giant's rings are; so
 * it is right from a speck to the view from just above it. What makes it a black hole is one
 * step more: a ray that passes the hole is bent towards it where it comes closest, and then
 * meets the disc's plane behind. That one bend lifts the far side into view, and nothing here
 * is painted on.
 */
import * as THREE from 'three';
import type { HoleBodyDef } from '../../../types';
import { skyColor } from '../shared';
import { GLSL_BODY } from './common';

/** Radians a second the disc's inner edge turns; the rest lags behind it as orbits do. */
export const HOLE_SWIRL = 0.22;

export const HOLE_FRAGMENT = /* glsl */ `
uniform vec3 uRingLight;
uniform vec3 uHot;
uniform vec3 uCool;
uniform vec2 uDisc;
uniform vec3 uPole;
uniform float uBeaming;
uniform float uSwirl;
${GLSL_BODY}

/*
 * The disc's light at a point of its plane (given from the hole, in shadow radii), as it
 * leaves along \`heading\`: colour, and in alpha how solid the disc is there. \`blur\` is the
 * distance one pixel spans.
 */
vec4 discLight( vec3 at, vec3 heading, float blur ) {
	float r = length( at );
	// Never wider than the disc itself: where the plane runs off edge-on a pixel spans any distance.
	float w = clamp( blur, 0.012, 0.4 * ( uDisc.y - uDisc.x ) );
	float band = clamp( ( r - uDisc.x ) / w + 0.5, 0.0, 1.0 ) * clamp( ( uDisc.y - r ) / w + 0.5, 0.0, 1.0 );
	if ( band <= 0.0 ) return vec4( 0.0 );
	float s = clamp( ( r - uDisc.x ) / ( uDisc.y - uDisc.x ), 0.0, 1.0 );

	// Streaks drawn out round the hole, the inner ones running ahead of the outer.
	float turn = uSwirl * pow( uDisc.x / r, 1.5 );
	vec2 around = vec2( at.x, dot( at, cross( uPole, vec3( 1.0, 0.0, 0.0 ) ) ) ) / r;
	float c = cos( turn );
	float sn = sin( turn );
	around = vec2( c * around.x - sn * around.y, sn * around.x + c * around.y );
	// Long arcs, many to the radius and few round it; they melt away where a pixel is wider than they are.
	float streak = mix( 0.5, skyNoise( vec3( around * 1.7, r * 9.0 ) ), 1.0 - smoothstep( 0.03, 0.12, w ) );
	float fine = mix( 0.5, skyNoise( vec3( around * 3.1 + 5.0, r * 31.0 ) ), 1.0 - smoothstep( 0.008, 0.035, w ) );
	float lanes = streak * 0.62 + fine * 0.38;
	lanes = smoothstep( 0.18, 0.82, lanes );

	// Hot and bright at the inner edge, cooling and thinning outwards.
	// Most of it sits under white, where its colour shows; only the brightest arcs of the inner
	// edge go over and glow.
	float heat = pow( 1.0 - s, 2.4 );
	vec3 color = mix( uCool * 0.9, uHot * mix( 0.42, 0.8, heat * heat ), heat );
	float power = 0.26 + 0.74 * lanes;
	// The side turning towards the eye is the brighter.
	float doppler = 1.0 + uBeaming * dot( normalize( cross( uPole, at ) ), - heading );
	power *= clamp( doppler * doppler, 0.3, 1.9 );
	// Solid near the hole, thinning to nothing at the rim.
	float solid = ( 0.55 + 0.45 * lanes ) * ( 1.0 - smoothstep( 0.42, 1.0, s ) );
	return vec4( color * power, clamp( solid * 2.4, 0.0, 1.0 ) * band );
}

void main() {
	vec3 ray = normalize( vDirection );
	// The hole is one unit away on -Z; its shadow has the radius uSin there.
	float along = - ray.z;
	float off = sqrt( max( 1.0 - along * along, 0.0 ) );
	// How near this ray passes the hole, in shadow radii. A ray that points away never comes nearer than the eye is.
	float pass = ( along > 0.0 ? off : 1.0 ) / uSin;
	// What one pixel spans, as an angle. Every blur below is worked out from it rather than
	// measured between neighbouring pixels: two neighbours on either side of where the picture
	// changes from the near side of the disc to the far side disagree wildly.
	float pixel = length( fwidth( ray ) );
	float passBlur = pixel * max( along, 0.0 ) / uSin;

	// Straight to the disc's plane: the near side, in front of the hole.
	float tilt = dot( ray, uPole );
	float reach = abs( tilt ) > 1e-5 ? - uPole.z / tilt : - 1.0;
	vec3 front = ( ray * reach + vec3( 0.0, 0.0, 1.0 ) ) / uSin;
	float frontBlur = pixel * abs( reach ) / ( max( abs( tilt ), 1e-4 ) * uSin );

	// Past the hole: bent towards it where the ray comes closest, then on to the plane behind.
	vec3 closest = ray * along;
	vec3 toHole = vec3( 0.0, 0.0, - 1.0 ) - closest;
	float bend = 0.77 / pass + 1.25 / ( pass * pass * pass * pass * pass * pass );
	vec3 bent = ray * cos( bend ) + ( toHole / max( off, 1e-5 ) ) * sin( bend );
	float tilt2 = dot( bent, uPole );
	float reach2 = abs( tilt2 ) > 1e-5 ? dot( toHole, uPole ) / tilt2 : - 1.0;
	// Where the turn itself lies on the plane the two halves of the picture meet: no gap between them.
	if ( reach2 > - 0.01 ) reach2 = max( reach2, 0.0 );
	vec3 back = ( closest + bent * reach2 + vec3( 0.0, 0.0, 1.0 ) ) / uSin;
	float backBlur = pixel * ( along + abs( reach2 ) ) / ( max( abs( tilt2 ), 1e-4 ) * uSin );

	if ( uShow <= 0.0 ) discard;

	vec4 sum = vec4( 0.0 );
	if ( along > 0.0 ) {
		// Behind the hole: the far side of the disc, lifted into view.
		bool before = reach > 0.0 && reach < along;
		if ( pass >= 1.0 && reach2 >= 0.0 && ! before ) {
			vec4 light = discLight( back, bent, backBlur );
			sum = vec4( light.rgb * light.a, light.a );
		}
		// Light that has been all the way round: a thin ring just outside the shadow. Kept as
		// bright when it is narrower than a pixel, by drawing it wider and fainter.
		// It stays a thin line from close by, where a share of the shadow's radius is a wide angle.
		float thin = min( 0.022, 0.006 * max( along, 0.05 ) / uSin );
		float width = max( thin, passBlur * 1.3 );
		float away = ( pass - 1.0 - 1.8 * thin ) / width;
		vec2 outward = ray.xy / max( length( ray.xy ), 1e-5 );
		float doppler = 1.0 + uBeaming * 0.8 * ( uPole.x * outward.y - uPole.y * outward.x );
		float ring = exp( - away * away ) * ( thin / width ) * doppler;
		sum += vec4( uRingLight * ring, min( ring, 1.0 ) * ( 1.0 - sum.a ) );
		// The shadow itself.
		float shadow = clamp( ( 1.0 - pass ) / max( passBlur, 1e-5 ) + 0.5, 0.0, 1.0 );
		sum = sum * ( 1.0 - shadow ) + vec4( 0.0, 0.0, 0.0, shadow );
	}
	// In front of it all: the near side of the disc, seen straight.
	if ( reach > 0.0 && ( along <= 0.0 || reach < along ) ) {
		vec4 light = discLight( front, ray, frontBlur );
		sum = vec4( light.rgb * light.a, light.a ) + sum * ( 1.0 - light.a );
	}
	if ( sum.a <= 0.0 ) discard;
	// The disc and the ring are meant to glow: their colours go out as bright as the data made them.
	finish( sink( sum.rgb / sum.a ), sum.a );
}
`;

export function holeUniforms(): Record<string, THREE.IUniform> {
  return {
    uRingLight: { value: new THREE.Color() },
    uHot: { value: new THREE.Color() },
    uCool: { value: new THREE.Color() },
    // Inner and outer radius of the disc, in shadow radii.
    uDisc: { value: new THREE.Vector2(1.2, 6) },
    // The disc's normal as the camera sees it: opened towards the viewer.
    uPole: { value: new THREE.Vector3(0, 1, 0) },
    uBeaming: { value: 0 },
    uSwirl: { value: 0 },
  };
}

export function configureHole(u: Record<string, THREE.IUniform>, def: HoleBodyDef): void {
  skyColor(def.ring, u.uRingLight.value as THREE.Color);
  skyColor(def.hot, u.uHot.value as THREE.Color);
  skyColor(def.cool, u.uCool.value as THREE.Color);
  (u.uDisc.value as THREE.Vector2).set(def.inner, def.outer);
  u.uBeaming.value = def.beaming;
}

/** Open the disc `openDeg` towards the viewer: 0 edge-on, 90 face-on. */
export function orientHole(u: Record<string, THREE.IUniform>, openDeg: number): void {
  const open = THREE.MathUtils.degToRad(openDeg);
  (u.uPole.value as THREE.Vector3).set(0, Math.cos(open), Math.sin(open));
}

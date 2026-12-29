/**
 * What every round body in the sky shares, whichever family draws it.
 *
 * A body is not a mesh. It is a sphere worked out per pixel from the view direction, so its
 * edge is round and its surface has detail at any size, from a dot ahead to a globe that
 * fills the view from low orbit. The body sits on its own -Z axis: local +Z is the face
 * turned to the camera, +Y is up on it and +X is right.
 */
import * as THREE from 'three';
import { GLSL_CEILING, GLSL_DITHER, GLSL_NOISE, GLSL_SKY_PROJECT, SKY_SINK, SKY_TURN, SUN_DIRECTION } from '../shared';

/**
 * Drawn on a cube round the camera. A body far enough away squashes the cube into one square
 * that just covers it (`uExtent`, the tangent of the half-angle), so only its own patch of sky
 * is shaded; one whose rings or disc surround the camera keeps the whole cube.
 */
export const BODY_VERTEX = /* glsl */ `
uniform float uExtent;
varying vec3 vDirection;
varying vec3 vWorld;
${GLSL_SKY_PROJECT}
void main() {
	vec3 local = uExtent > 0.0 ? vec3( position.xy * uExtent, - 1.0 ) : position;
	// The fragment shader works in the body's own axes; the projection and the horizon need the world's.
	vDirection = local;
	vWorld = mat3( modelMatrix ) * local;
	// Lowered with the sky (see SKY_SINK). A body on its one square goes down in one piece, by
	// where its middle stands (the square is 1 away), which keeps the square flat and so the
	// body true inside it: its rim is then out by about a fiftieth of the lowering at most (a
	// body of 12 degrees), the middle not at all. One on the whole cube goes down corner by corner,
	// which eight corners cannot do well: no world that lowers its sky hangs up such a body.
	// (Under a sky that turns, SKY_TURN, the square or the cube is turned first, whole and exactly:
	// the body inside it is worked out as the sky stands, lit by the sun as it stands there.)
	gl_Position = skyProjectSeen( skySunk( vWorld, uExtent > 0.0 ? 1.0 : length( vWorld ) ) );
}
`;

export const GLSL_BODY = /* glsl */ `
uniform float uSin;
uniform float uCos;
uniform float uNear;
uniform float uSpread;
uniform vec3 uSunDirection;
uniform float uShow;
uniform float uDetail;
uniform float uDaylight;
uniform float uSink;
uniform float uReach;
uniform vec3 uHorizon;
varying vec3 vDirection;
varying vec3 vWorld;
${GLSL_NOISE}
${GLSL_DITHER}
${GLSL_CEILING}

/* Broad, soft patches for the lie of the land: two octaves are plenty for one flat tone per facet. */
float broad( vec3 p ) {
	return skyNoise( p ) * 0.64 + skyNoise( p * 2.07 + vec3( 11.7, 3.1, 5.3 ) ) * 0.36;
}

/* The globe under this pixel: its outward normal, how much of the pixel it covers and the surface one pixel spans. */
float globe( out vec3 ray, out vec3 normal, out float footprint ) {
	ray = normalize( vDirection );
	float along = - ray.z;
	float coverage = clamp( ( along - uCos ) / max( fwidth( along ), 1e-6 ) + 0.5, 0.0, 1.0 );
	float root = sqrt( max( along * along - uCos * uCos, 0.0 ) );
	normal = normalize( ray * ( along - root ) + vec3( 0.0, 0.0, 1.0 ) );
	// Radians of surface under one pixel: uNear times the pixel's own angle straight below the
	// camera, more towards the limb. Far discs keep one facet size all over (uSpread 1).
	float pixel = length( fwidth( ray ) ) * uNear;
	footprint = clamp( length( fwidth( normal ) ), pixel, pixel * uSpread );
	return coverage;
}

/*
 * Air glowing past the limb: 1 at the limb, 0 at uReach radii beyond it, brightest on the
 * sunlit side. A body that sinks into a horizon loses its glow there with it.
 */
float limbGlow( vec3 ray ) {
	float along = - ray.z;
	if ( along <= 0.0 ) return 0.0;
	float off = sqrt( max( 1.0 - along * along, 0.0 ) ) / uSin;
	float altitude = clamp( ( off - 1.0 ) / max( uReach, 1e-5 ), 0.0, 1.0 );
	vec2 outward = ray.xy / max( length( ray.xy ), 1e-5 );
	float sun = smoothstep( - 0.32, 0.45, dot( outward, uSunDirection.xy ) );
	float clear = mix( 1.0, smoothstep( - 0.02, 0.16, normalize( vWorld ).y ), min( uSink * 2.0, 1.0 ) );
	// A dense lower layer hugs the limb, with a broader, tenuous veil above it.
	float density = 0.62 * exp( -12.0 * altitude ) + 0.38 * exp( -3.4 * altitude );
	return density * ( 1.0 - smoothstep( 0.64, 1.0, altitude ) ) * ( 0.12 + 0.88 * sun ) * clear;
}

// Distance to the top of a spherical atmosphere from the surface (in planet radii).
// Subtract the vertical path, already included in the body's face-on palette.
float slantDepth( float facing ) {
	const float h = 0.012;
	float path = sqrt( facing * facing + h * ( 2.0 + h ) ) - facing;
	return 1.0 - exp( -14.0 * max( path - h, 0.0 ) );
}

/* The lower part of a body low in the sky sinks into the horizon haze. */
vec3 sink( vec3 color ) {
	return mix( color, uHorizon, ( 1.0 - smoothstep( 0.0, 0.2, normalize( vWorld ).y ) ) * uSink );
}

void finish( vec3 color, float alpha ) {
	gl_FragColor = vec4( max( color, 0.0 ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.rgb = skyDither( gl_FragColor.rgb );
	// Colour times presence, blended over the sky: the edge is smooth and the body can fade in.
	gl_FragColor *= alpha * uShow;
}
`;

/** The uniforms of GLSL_BODY and BODY_VERTEX. `horizon` and `detail` are shared by every body, and the sky's lowering and its turn by everything up here: one write reaches all. */
export function bodyUniforms(horizon: THREE.IUniform, detail: THREE.IUniform): Record<string, THREE.IUniform> {
  return {
    uExtent: { value: 0 },
    uSin: { value: 0.01 },
    uCos: { value: 1 },
    uNear: { value: 100 },
    uSpread: { value: 1 },
    uSunDirection: { value: SUN_DIRECTION.clone() },
    uShow: { value: 0 },
    uDetail: detail,
    uDaylight: { value: 0 },
    uSink: { value: 0 },
    // How far past the limb its air glows, in radii.
    uReach: { value: 0.08 },
    uHorizon: horizon,
    uSkySink: SKY_SINK,
    uSkyTurn: SKY_TURN,
  };
}

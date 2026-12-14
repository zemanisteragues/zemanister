/**
 * A small lumpy moon: an icosahedron pulled out of round, the same every visit. One of the
 * two bodies that are a real mesh (the ring habitat, wheel.ts, is the other): it is never
 * larger than a thumbnail, and its facets catch the sun as it tumbles.
 */
import * as THREE from 'three';
import type { LumpBodyDef } from '../../../types';
import { GLSL_SKY_PROJECT, SKY_SINK, SKY_TURN, SUN_DIRECTION, createRandom, skyColor } from '../shared';

export const LUMP_VERTEX = /* glsl */ `
varying vec3 vRelative;
${GLSL_SKY_PROJECT}
void main() {
	vRelative = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
	gl_Position = skyProject( vRelative );
}
`;

export const LUMP_FRAGMENT = /* glsl */ `
uniform vec3 uSunDirection;
uniform vec3 uColor;
uniform float uShow;
uniform float uDaylight;
varying vec3 vRelative;

void main() {
	// Face normal from screen-space derivatives: flat facets without duplicating vertices.
	vec3 facet = cross( dFdx( vRelative ), dFdy( vRelative ) );
	float area = length( facet );
	// Degenerate derivatives (a sample on a sliver) would normalise to NaN.
	vec3 normal = area > 0.0 ? facet / area : - normalize( vRelative );
	float sun = clamp( dot( normal, uSunDirection ), 0.0, 1.0 );
	float lit = 0.1 + 0.9 * sun;
	// In a daytime sky the lit side pales the sky towards the moon's colour and the dark side is
	// simply sky. Blended over whatever the sky is there, so it can never end up brighter than
	// its own colour and bloom, however pale the horizon behind it. In a dark sky it is solid.
	gl_FragColor = vec4( mix( uColor * lit, uColor, uDaylight ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor *= mix( 1.0, lit * 0.62, uDaylight ) * uShow;
}
`;

export function lumpUniforms(): Record<string, THREE.IUniform> {
  return {
    uSunDirection: { value: SUN_DIRECTION.clone() },
    uColor: { value: new THREE.Color() },
    uShow: { value: 0 },
    uDaylight: { value: 0 },
    uSkySink: SKY_SINK,
    // It turns with a sky that turns (shared.ts, SKY_TURN): its facets are lit where the sky stands.
    uSkyTurn: SKY_TURN,
  };
}

export function configureLump(uniforms: Record<string, THREE.IUniform>, def: LumpBodyDef): void {
  skyColor(def.color, uniforms.uColor.value as THREE.Color);
}

/** The rock itself. A function of the direction alone, so vertices shared between faces stay together. */
export function lumpGeometry(seed: number, stretch: readonly [number, number, number]): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const random = createRandom(seed);
  const phase = [random() * 6, random() * 6, random() * 6];
  const position = geometry.getAttribute('position');
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const bump =
      1 +
      0.16 * Math.sin(point.x * 2.9 + phase[0]) * Math.sin(point.y * 3.4 + phase[1]) +
      0.12 * Math.sin(point.z * 4.1 + phase[2]);
    point.multiplyScalar(bump);
    position.setXYZ(i, point.x * stretch[0], point.y * stretch[1], point.z * stretch[2]);
  }
  return geometry;
}

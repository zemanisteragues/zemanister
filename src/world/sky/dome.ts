/**
 * The sky itself: zenith-to-horizon gradient, the one colour under the horizon, a thin band on
 * the horizon where a look asks for one, the warm side of the horizon under the sun, the sun
 * disc with its glow, and a faint haze along the star band.
 *
 * Nothing is painted under the horizon but a colour: over a world with no ground the sky
 * runs from the haze at the horizon down into the look's `below`, with no line between them.
 */
import * as THREE from 'three';
import type { SkyLook } from './looks';
import {
  GLSL_CEILING,
  GLSL_DITHER,
  GLSL_NOISE,
  GLSL_SKY_PROJECT,
  GLSL_SKY_STANDS,
  SKY_ORDER,
  SKY_SINK,
  SKY_TURN,
  STAR_BAND_NORMAL,
  SUN_DIRECTION,
} from './shared';

// The cube is drawn where it is: which part of the sky a pixel looks at is asked in the
// fragment shader (`skyStands`), so a sky lowered to meet a bent ground is exact in every pixel,
// and so is one that turns over a world that spins (the gradient, the star haze, the sun's
// disc and its glare are all worked out where the sky stands).
const VERTEX = /* glsl */ `
varying vec3 vDirection;
${GLSL_SKY_PROJECT}
void main() {
	vDirection = position;
	gl_Position = skyProjectSeen( position );
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uBelow;
uniform vec3 uRim;
uniform vec3 uGlow;
uniform vec3 uSunCore;
uniform vec3 uHaze;
uniform vec3 uSunDirection;
uniform vec3 uBandNormal;
uniform vec3 uFlashDirection;
uniform float uSunRadius;
uniform float uWarmth;
uniform float uCorona;
uniform float uCoronaTighten;
uniform float uBandHaze;
uniform float uSphere;
uniform float uRimAmount;
uniform float uRimWidth;
uniform float uFlash;
varying vec3 vDirection;
${GLSL_NOISE}
${GLSL_DITHER}
${GLSL_CEILING}
${GLSL_SKY_STANDS}

void main() {
	vec3 direction = skyStands( normalize( vDirection ) );
	float height = direction.y;

	// At and below the horizon the sky is the fog colour, so distant ground melts into it.
	vec3 color = mix( uHorizon, uMid, smoothstep( 0.0, 0.3, height ) );
	color = mix( color, uTop, smoothstep( 0.16, 0.8, height ) );
	// Under the horizon: the haze at the horizon line deepens into the look's own colour for
	// what lies below. Over a ground the two are the same; in space both are the sky's.
	color += ( uBelow - uHorizon ) * ( 1.0 - smoothstep( - 0.42, 0.0, height ) );

	// A thin bright band on the horizon: far rings, a far glow.
	if ( uRimAmount > 0.0 ) {
		float off = height / uRimWidth;
		color += uRim * ( exp( - off * off ) * uRimAmount );
	}

	// Warm side of the sky: hugs the horizon under the sun and fades with height.
	vec2 flatDirection = direction.xz / max( length( direction.xz ), 1e-4 );
	float towardsSun = max( dot( flatDirection, normalize( uSunDirection.xz ) ), 0.0 );
	float warmth = towardsSun * towardsSun * towardsSun * exp( - max( height, 0.0 ) * 6.5 ) * smoothstep( -0.12, 0.03, height );
	color += uGlow * warmth * uWarmth;

	// Faint dust along the star band, broken up so it reads as a river rather than a stripe.
	if ( uBandHaze > 0.0 ) {
		float offBand = dot( direction, uBandNormal );
		float river = exp( - offBand * offBand * 42.0 );
		float clumps = skyFbm( direction * 5.5 + 2.0 );
		// Over a world it thins out towards the horizon; in space it runs all the way round.
		color += uHaze * river * ( 0.25 + 0.75 * clumps * clumps ) * mix( smoothstep( 0.02, 0.3, height ), 1.0, uSphere ) * uBandHaze;
	}

	// Sun: crisp disc, tight corona, soft outer glow. Near the centre the angle comes from the
	// sine, which stays precise where acos does not; the two agree where they meet.
	float cosine = dot( direction, uSunDirection );
	float angle = cosine > 0.5
		? asin( min( length( cross( direction, uSunDirection ) ), 1.0 ) )
		: acos( clamp( cosine, - 1.0, 1.0 ) );
	float edge = clamp( fwidth( angle ), 1e-5, 0.01 ) * 1.25;
	// A look with no disc (an overcast, a world with no sun) keeps only the glare.
	float disc = uSunRadius > 0.0 ? 1.0 - smoothstep( uSunRadius - edge, uSunRadius + edge, angle ) : 0.0;
	float away = max( angle - uSunRadius, 0.0 ) * uCoronaTighten;
	float corona = exp( - away * 46.0 ) * 0.5 + exp( - away * 12.0 ) * 0.11 + exp( - away * 4.5 ) * 0.028;
	color += uGlow * corona * ( 1.0 - disc ) * uCorona;

	// Lightning: the sky brightens, most around where the stroke was.
	if ( uFlash > 0.0 ) {
		float near = 0.5 + 0.5 * dot( direction, uFlashDirection );
		color += ( color * 1.1 + uHorizon * 0.12 + 0.03 ) * ( uFlash * ( 0.3 + 0.7 * near * near * near ) );
	}

	// Only the disc may pass the bloom threshold.
	color = skyCeiling( max( color, 0.0 ) );
	color = mix( color, uSunCore, disc );

	gl_FragColor = vec4( max( color, 0.0 ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.rgb = skyDither( gl_FragColor.rgb );
}
`;

export interface SkyDome {
  readonly mesh: THREE.Mesh;
  /** Take the colours and levels of a look. Uniform writes only. */
  apply(look: Readonly<SkyLook>): void;
  /** Lightning: how bright the flash is right now (0: none) and the direction it struck in. */
  setFlash(amount: number, direction: THREE.Vector3): void;
  dispose(): void;
}

export function createDome(): SkyDome {
  // Any shape that surrounds the camera works: the fragment shader only uses the direction.
  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const material = new THREE.ShaderMaterial({
    name: 'ZemanisterSkyDome',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uTop: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uBelow: { value: new THREE.Color() },
      uRim: { value: new THREE.Color() },
      uGlow: { value: new THREE.Color() },
      // Above 1 so the disc is the one thing in the sky the bloom pass really picks up.
      uSunCore: { value: new THREE.Color() },
      uHaze: { value: new THREE.Color() },
      uSunDirection: { value: SUN_DIRECTION.clone() },
      uBandNormal: { value: STAR_BAND_NORMAL.clone() },
      uFlashDirection: { value: new THREE.Vector3(0, 1, 0) },
      uSunRadius: { value: 0 },
      uWarmth: { value: 0 },
      uCorona: { value: 0 },
      uCoronaTighten: { value: 1 },
      uBandHaze: { value: 0 },
      uSphere: { value: 0 },
      uRimAmount: { value: 0 },
      uRimWidth: { value: 0.02 },
      uFlash: { value: 0 },
      uSkySink: SKY_SINK,
      uSkyTurn: SKY_TURN,
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sky-dome';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = SKY_ORDER.dome;

  const uniforms = material.uniforms;
  return {
    mesh,
    apply(look) {
      (uniforms.uTop.value as THREE.Color).copy(look.top);
      (uniforms.uMid.value as THREE.Color).copy(look.mid);
      (uniforms.uHorizon.value as THREE.Color).copy(look.horizon);
      (uniforms.uBelow.value as THREE.Color).copy(look.below);
      (uniforms.uRim.value as THREE.Color).copy(look.rim);
      (uniforms.uGlow.value as THREE.Color).copy(look.sunGlow);
      (uniforms.uSunCore.value as THREE.Color).copy(look.sunCore);
      (uniforms.uHaze.value as THREE.Color).copy(look.bandHaze);
      uniforms.uSunRadius.value = THREE.MathUtils.degToRad(look.sunRadius);
      uniforms.uWarmth.value = look.warmth;
      uniforms.uCorona.value = look.corona;
      // The corona's three widths are fixed angles; a larger corona is the same curve read more slowly.
      uniforms.uCoronaTighten.value = 1 / Math.max(look.coronaSize, 0.05);
      uniforms.uBandHaze.value = look.bandHazeAmount;
      uniforms.uSphere.value = look.sphere;
      uniforms.uRimAmount.value = look.rimAmount;
      // A zero width would divide by zero in the shader.
      uniforms.uRimWidth.value = Math.max(look.rimWidth, 1e-3);
    },
    setFlash(amount, direction) {
      uniforms.uFlash.value = amount;
      (uniforms.uFlashDirection.value as THREE.Vector3).copy(direction);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

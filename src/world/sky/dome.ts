/**
 * The sky itself: zenith-to-horizon gradient, the one colour under the horizon, a thin band on
 * the horizon where a look asks for one, the warm side of the horizon under the sun, the sun
 * disc with its glow, and a luminous nebula along the star band.
 *
 * The gradient runs from the horizon into the look's `below` without a hard line. Only
 * looks with stars on the far side of the sphere carry the nebula under the horizon.
 */
import * as THREE from 'three';
import { SOLAR_COVER, SUN_IMAGE } from '../../render/screen';
import type { QualityTier } from '../../types';
import { createAtmosphere, GLSL_AIR } from './atmosphere';
import type { SkyLook } from './looks';
import type { StarField } from './stars';
import { createNebula, GLSL_NEBULA } from './nebula';
import {
  GLSL_CEILING,
  GLSL_DITHER,
  GLSL_SKY_PROJECT,
  GLSL_SKY_STANDS,
  SKY_ORDER,
  SKY_SINK,
  SKY_TURN,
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
uniform vec3 uFlashDirection;
uniform float uSunRadius;
uniform float uWarmth;
uniform float uCorona;
uniform float uCoronaTighten;
uniform vec4 uOcculter;
uniform float uOccultFade;
uniform float uSolarCover;
uniform float uBandHaze;
uniform float uSphere;
uniform float uRimAmount;
uniform float uRimWidth;
uniform float uFlash;
varying vec3 vDirection;
${GLSL_AIR}
${GLSL_NEBULA}
${GLSL_DITHER}
${GLSL_CEILING}
${GLSL_SKY_STANDS}

void main() {
	vec3 direction = skyStands( normalize( vDirection ) );
	float height = direction.y;

	// At and below the horizon the sky is the fog colour, so distant ground melts into it.
	vec3 color = mix( uHorizon, uMid, smoothstep( 0.0, 0.3, height ) );
	color = mix( color, uTop, smoothstep( 0.16, 0.8, height ) );
	float cosine = clamp( dot( direction, uSunDirection ), -1.0, 1.0 );
	color = scatterSky( color, height, cosine );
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

	// Retain the world's haze tint on the folds. The nebula clears the fog line on
	// the ground and winds right round the sphere in space.
	if ( height > 0.0 || uSphere > 0.0 ) {
		vec3 gas = nebula( direction );
		gas += uHaze * uBandHaze * dot( gas, vec3( 0.75 ) );
		color += gas * mix( smoothstep( 0.0, 0.11, height ), 1.0, uSphere );
	}

	// Sun: crisp disc, tight corona, soft outer glow. Near the centre the angle comes from the
	// sine, which stays precise where acos does not; the two agree where they meet.
	float angle = cosine > 0.5
		? asin( min( length( cross( direction, uSunDirection ) ), 1.0 ) )
		: acos( clamp( cosine, - 1.0, 1.0 ) );
	float edge = clamp( fwidth( angle ), 1e-5, 0.01 ) * 1.25;
	// A look with no disc (an overcast, a world with no sun) keeps only the glare.
	float disc = uSunRadius > 0.0 ? 1.0 - smoothstep( uSunRadius - edge, uSunRadius + edge, angle ) : 0.0;
	float away = max( angle - uSunRadius, 0.0 ) * uCoronaTighten;
	float corona = exp( - away * 46.0 ) * 0.5 + exp( - away * 12.0 ) * 0.11 + exp( - away * 4.5 ) * 0.028;
	color += uGlow * corona * ( 1.0 - disc ) * uCorona;
	color *= 1.0 - uSolarCover * vec3( 0.85, 0.82, 0.70 );

	// Lightning: the sky brightens, most around where the stroke was.
	if ( uFlash > 0.0 ) {
		float near = 0.5 + 0.5 * dot( direction, uFlashDirection );
		color += ( color * 1.1 + uHorizon * 0.12 + 0.03 ) * ( uFlash * ( 0.3 + 0.7 * near * near * near ) );
	}

	// Reserve the brightest part of the glow for the disc.
	color = skyCeiling( max( color, 0.0 ) );
	color = mix( color, uSunCore, disc );
	if ( uOccultFade > 0.0 ) {
		float limb = length( direction - uOcculter.xyz ) - uOcculter.w;
		float visibility = smoothstep( -edge, edge, limb );
		// The outer corona remains visible at totality, even with the core hidden.
		float rim = exp( -max( 0.0, limb ) * 320.0 ) + 0.14 * exp( -away * 36.0 );
		color += uSunCore * rim * uSolarCover * uSolarCover * 0.68;
		color = mix( color, vec3( 0.001, 0.002, 0.006 ), uOccultFade * ( 1.0 - visibility ) );
	}

	gl_FragColor = vec4( max( color, 0.0 ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.rgb = skyDither( gl_FragColor.rgb );
}
`;

export interface SkyDome {
  readonly mesh: THREE.Mesh;
  readonly atmosphere: ReturnType<typeof createAtmosphere>;
  readonly nebula: ReturnType<typeof createNebula>['debug'];
  setQuality(tier: QualityTier): void;
  setEclipse(disc: THREE.Vector4, fade: number): void;
  projectSun(camera: THREE.PerspectiveCamera): void;
  /** Take the colours and levels of a look. Uniform writes only. */
  apply(look: Readonly<SkyLook>): void;
  /** Lightning: how bright the flash is right now (0: none) and the direction it struck in. */
  setFlash(amount: number, direction: THREE.Vector3): void;
  dispose(): void;
}

export function createDome(renderer: THREE.WebGLRenderer, lens: StarField['lens']): SkyDome {
  const nebula = createNebula(renderer);
  const atmosphere = createAtmosphere();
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
      ...lens,
      ...atmosphere.uniforms,
      ...nebula.uniforms,
      uFlashDirection: { value: new THREE.Vector3(0, 1, 0) },
      uSunRadius: { value: 0 },
      uWarmth: { value: 0 },
      uCorona: { value: 0 },
      uCoronaTighten: { value: 1 },
      uOcculter: { value: new THREE.Vector4() },
      uOccultFade: { value: 0 },
      uSolarCover: SOLAR_COVER,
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
  const seen = new THREE.Vector3();
  return {
    mesh,
    atmosphere,
    nebula: nebula.debug,
    setQuality: nebula.setQuality,
    setEclipse(disc, fade) {
      uniforms.uOcculter.value = disc;
      uniforms.uOccultFade.value = fade;
    },
    projectSun(camera) {
      const { x: c, y: s } = SKY_TURN.value;
      const { x, y, z } = SUN_DIRECTION;
      seen.set(x, y * c - z * s - SKY_SINK.value, y * s + z * c).transformDirection(camera.matrixWorldInverse);
      SUN_IMAGE.z = 0;
      if (seen.z >= -0.01 || uniforms.uSunRadius.value <= 0) return;
      const radius = -0.5 * camera.projectionMatrix.elements[5] * uniforms.uSunRadius.value / seen.z;
      seen.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1) return;
      SUN_IMAGE.set(0.5 + 0.5 * seen.x, 0.5 + 0.5 * seen.y, 1 - SOLAR_COVER.value, radius);
    },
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
      // The stars fade geometrically into daylight. Leave the black hole's own disc
      // the bright feature of its sky.
      uniforms.uNebulaStrength.value = THREE.MathUtils.smoothstep(look.stars, 0.06, 1) * (1 - 0.83 * look.lens);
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
      atmosphere.dispose();
      nebula.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

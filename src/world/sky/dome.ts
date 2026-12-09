/**
 * The sky itself: zenith-to-horizon gradient, the warm side of the horizon under the sun,
 * the sun disc with its glow, and a faint haze along the star band.
 */
import * as THREE from 'three';
import { SKY_LOOKS, type SkyLook } from './looks';
import { GLSL_DITHER, GLSL_NOISE, GLSL_SKY_PROJECT, SKY_ORDER, STAR_BAND_NORMAL, SUN_DIRECTION } from './shared';

const VERTEX = /* glsl */ `
varying vec3 vDirection;
${GLSL_SKY_PROJECT}
void main() {
	vDirection = position;
	gl_Position = skyProject( position );
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uBelow;
uniform vec3 uGlow;
uniform vec3 uSunCore;
uniform vec3 uHaze;
uniform vec3 uSunDirection;
uniform vec3 uBandNormal;
uniform float uSunRadius;
uniform float uWarmth;
uniform float uCorona;
uniform float uBandHaze;
uniform float uSphere;
varying vec3 vDirection;
${GLSL_NOISE}
${GLSL_DITHER}

void main() {
	vec3 direction = normalize( vDirection );
	float height = direction.y;

	// At and below the horizon the sky is the fog colour, so distant ground melts into it.
	vec3 color = mix( uHorizon, uMid, smoothstep( 0.0, 0.3, height ) );
	color = mix( color, uTop, smoothstep( 0.16, 0.8, height ) );
	// Under the horizon: the fog colour over a world (the two are the same there), plain sky in space.
	color += ( uBelow - uHorizon ) * ( 1.0 - smoothstep( - 0.08, 0.0, height ) );

	// Warm side of the sky: hugs the horizon under the sun and fades with height.
	vec2 flatDirection = direction.xz / max( length( direction.xz ), 1e-4 );
	float towardsSun = max( dot( flatDirection, normalize( uSunDirection.xz ) ), 0.0 );
	float warmth = towardsSun * towardsSun * towardsSun * exp( - max( height, 0.0 ) * 6.5 ) * smoothstep( -0.12, 0.03, height );
	color += uGlow * warmth * uWarmth;

	// Faint dust along the star band, broken up so it reads as a river rather than a stripe.
	float offBand = dot( direction, uBandNormal );
	float river = exp( - offBand * offBand * 42.0 );
	float clumps = skyFbm( direction * 5.5 + 2.0 );
	// Over a world it thins out towards the horizon; in space it runs all the way round.
	color += uHaze * river * ( 0.25 + 0.75 * clumps * clumps ) * mix( smoothstep( 0.02, 0.3, height ), 1.0, uSphere ) * uBandHaze;

	// Sun: crisp disc, tight corona, soft outer glow. Near the centre the angle comes from the
	// sine, which stays precise where acos does not; the two agree where they meet.
	float cosine = dot( direction, uSunDirection );
	float angle = cosine > 0.5
		? asin( min( length( cross( direction, uSunDirection ) ), 1.0 ) )
		: acos( clamp( cosine, - 1.0, 1.0 ) );
	float edge = clamp( fwidth( angle ), 1e-5, 0.01 ) * 1.25;
	float disc = 1.0 - smoothstep( uSunRadius - edge, uSunRadius + edge, angle );
	float away = max( angle - uSunRadius, 0.0 );
	float corona = exp( - away * 46.0 ) * 0.5 + exp( - away * 12.0 ) * 0.11 + exp( - away * 4.5 ) * 0.028;
	color += uGlow * corona * ( 1.0 - disc ) * uCorona;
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
  dispose(): void;
}

export function createDome(): SkyDome {
  // Any shape that surrounds the camera works: the fragment shader only uses the direction.
  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const material = new THREE.ShaderMaterial({
    name: 'OutpostSkyDome',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uTop: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uBelow: { value: new THREE.Color() },
      uGlow: { value: new THREE.Color() },
      // Above 1 so the disc is the one thing in the sky the bloom pass really picks up.
      uSunCore: { value: new THREE.Color() },
      uHaze: { value: new THREE.Color() },
      uSunDirection: { value: SUN_DIRECTION.clone() },
      uBandNormal: { value: STAR_BAND_NORMAL.clone() },
      uSunRadius: { value: 0 },
      uWarmth: { value: 0 },
      uCorona: { value: 0 },
      uBandHaze: { value: 0 },
      uSphere: { value: 0 },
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
  const apply = (look: Readonly<SkyLook>): void => {
    (uniforms.uTop.value as THREE.Color).copy(look.top);
    (uniforms.uMid.value as THREE.Color).copy(look.mid);
    (uniforms.uHorizon.value as THREE.Color).copy(look.horizon);
    (uniforms.uBelow.value as THREE.Color).copy(look.below);
    (uniforms.uGlow.value as THREE.Color).copy(look.sunGlow);
    (uniforms.uSunCore.value as THREE.Color).copy(look.sunCore);
    (uniforms.uHaze.value as THREE.Color).copy(look.bandHaze);
    uniforms.uSunRadius.value = THREE.MathUtils.degToRad(look.sunRadius);
    uniforms.uWarmth.value = look.warmth;
    uniforms.uCorona.value = look.corona;
    uniforms.uBandHaze.value = look.bandHazeAmount;
    uniforms.uSphere.value = look.sphere;
  };
  apply(SKY_LOOKS.moon);

  return {
    mesh,
    apply,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

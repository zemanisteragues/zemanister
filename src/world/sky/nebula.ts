/**
 * The dust and ionized gas behind the stars. Even the longest trip is too short to
 * give a nebula parallax. Integrate the volume once, in the star band's frame, then
 * read it in the dome's existing draw call. Its direction comes from skyStands so the
 * Wheel turns the nebula with the stars and a curved horizon lowers both together.
 *
 * The cache wraps in longitude. Latitude is stored as its sine, only across the strip
 * containing the band. Square-root encoding preserves the faint edges in RGBA8 even
 * on devices without floating-point render targets.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { QualityTier } from '../../types';
import { LENS_RING, STAR_BAND_NORMAL, createRandom } from './shared';

const TIERS = {
  low: { width: 1024, steps: 7, octaves: 1 },
  medium: { width: 1536, steps: 10, octaves: 2 },
  high: { width: 2048, steps: 14, octaves: 3 },
};
const SPAN = 1.12;
const SIDE = 64;

const NOISE = /* glsl */ `
uniform highp sampler3D uNoise;
float noiseAt( vec3 p, float frequency ) {
	return textureLod( uNoise, p * ( frequency / ${SIDE}.0 ), 0.0 ).r - 0.5;
}
`;

const FRAGMENT = /* glsl */ `
${NOISE}
uniform int uSteps;
uniform int uDustOctaves;
varying vec2 vUv;

float source( vec3 offset, float falloff ) {
	return 1.0 / ( 1.0 + falloff * dot( offset, offset ) );
}

void main() {
	float angle = 6.28318530718 * vUv.x;
	float z = ( vUv.y - 0.5 ) * ${SPAN};
	vec3 ray = vec3( vec2( cos( angle ), sin( angle ) ) * sqrt( 1.0 - z * z ), z );
	// The first two foreground folds fit in the table. Pack the change in
	// brightness into alpha, leaving the RGB range for luminous filaments.
	float a = noiseAt( ray, 48.0 );
	float b = uDustOctaves > 1 ? noiseAt( vec3( ray.z + 0.014 * a, ray.x, ray.y * 0.72 ), 156.0 ) : 0.0;
	float detail = 1.12 + 0.79 * a + 0.73 * b;
	float fold = 0.021 * a + 0.012 * b;
	angle += 0.48 * fold;
	z += fold;
	ray = vec3( vec2( cos( angle ), sin( angle ) ) * sqrt( 1.0 - z * z ), z );
	// Fold the gas into filaments. The large-scale turbulence is shared through
	// the shell, while the small eddies within it change at every step.
	float warp = 0.23 * noiseAt( ray, 3.0 ) + 0.135 * noiseAt( ray.yzx, 12.0 )
		+ 0.063 * noiseAt( ray.zxy, 38.0 ) + 0.035 * noiseAt( ray.yxz, 123.0 );
	ray += vec3( 0.09, 0.48, 1.0 ) * warp;
	vec3 radiance = vec3( 0.0 );
	float transmission = 1.0;
	float stepLength = 1.0 / float( uSteps );
	for ( int i = 0; i < uSteps; ++i ) {
		float t = ( float( i ) + 0.5 ) * stepLength;
		vec3 p = ray * ( 0.83 + 0.38 * t );
		float f = 0.5 * noiseAt( p, 6.0 ) + 0.26 * noiseAt( p.yzx, 14.0 )
			+ 0.15 * noiseAt( p.zxy, 33.0 ) + 0.09 * noiseAt( p, 83.0 );
		float band = p.z + 0.58 * f;
		// Cold foreground dust absorbs the brighter gas behind it.
		float dust = exp( -255.0 * band * band ) * ( 1.0 - smoothstep( 0.14, 0.62, t ) );
		float gas = exp( -29.0 * band * band ) * smoothstep( -0.065, 0.158, f );
		float opacity = 1.0 - exp( -( 8.3 * dust + 3.1 * gas ) * stepLength );

		// Two embedded light sources, low to the right of the Earth at the landing pad.
		float blue = source( p - vec3( 1.017, 0.34, -0.18 ), 67.0 );
		float amber = source( p - vec3( 1.12, 0.19, 0.071 ), 105.0 );
		float warmth = smoothstep( -0.137, 0.187, band + 0.03 * p.x + 0.11 * amber - 0.127 * blue + 0.18 * f );
		vec3 tint = mix( vec3( 0.052, 0.213, 0.48 ), vec3( 0.55, 0.228, 0.154 ), warmth );
		float light = 0.29 + blue * ( 1.76 + 7.1 * blue ) + amber * ( 1.26 + 2.1 * amber );
		float glow = ( 0.2 + 4.0 * max( 0.0, f + 0.066 ) ) * ( 0.018 + smoothstep( 0.18, 0.69, t ) );
		radiance += transmission * opacity * light * glow * tint;
		transmission *= 1.0 - opacity;
	}
	gl_FragColor = vec4( sqrt( radiance * ( 1.0 - smoothstep( 0.42, 0.53, abs( z ) ) ) ), detail * 0.5 );
}
`;

export const GLSL_NEBULA = /* glsl */ `
${NOISE}
uniform mat3 uStarFrame;
uniform sampler2D uNebula;
uniform float uNebulaStrength;
uniform int uDustOctaves;
uniform vec4 uLens;
uniform float uLensAmount;
vec3 nebula( vec3 direction ) {
	if ( uNebulaStrength <= 0.0 ) return vec3( 0.0 );
	// Invert the star displacement (stars.ts), including its blend on approach.
	// The primary image ends at the ring. No background shines through the gap.
	float visibility = 1.0;
	if ( uLensAmount > 0.0 && uLens.w > 0.0 ) {
		float along = clamp( dot( direction, uLens.xyz ), -1.0, 1.0 );
		float angle = acos( along );
		float ring = uLens.w * ${LENS_RING};
		if ( angle <= uLensAmount * ring ) return vec3( 0.0 );
		float image = 0.5 * ( angle + sqrt( angle * angle + 4.0 * ( 1.0 - uLensAmount ) * ring * ring ) );
		float source = angle - uLensAmount * ring * ring / max( image, 1e-5 );
		visibility = smoothstep( 0.0, 0.12 * uLensAmount * ring, source );
		// At the antipode there is no unique outward direction.
		source = mix( source, angle, smoothstep( 2.8, 3.14, angle ) );
		vec3 outward = direction - uLens.xyz * along;
		direction = uLens.xyz * cos( source ) + outward * ( sin( source ) / max( length( outward ), 1e-5 ) );
	}
	vec3 band = uStarFrame * direction;
	if ( abs( band.z ) >= ${SPAN / 2} ) return vec3( 0.0 );
	// Only the finest high-tier wisps need the screen's full resolution.
	float c = uDustOctaves > 2 ? noiseAt( vec3( band.y * 0.66, band.z, band.x ), 358.0 ) : 0.0;
	float warp = 0.007 * c;
	vec2 uv = vec2( ( atan( band.y, band.x ) + 0.48 * warp ) / 6.28318530718, ( band.z + warp ) / ${SPAN} + 0.5 );
	vec4 light = textureLod( uNebula, uv, 0.0 );
	float detail = 2.0 * light.a + 0.61 * c;
	return light.rgb * light.rgb * ( detail * uNebulaStrength * visibility );
}
`;

export function createNebula(renderer: THREE.WebGLRenderer) {
  const random = createRandom(43871);
  const data = new Uint8Array(SIDE ** 3);
  for (let i = 0; i < data.length; i++) data[i] = random() * 256;
  const noise = new THREE.Data3DTexture(data, SIDE, SIDE, SIDE);
  noise.format = THREE.RedFormat;
  noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
  noise.magFilter = noise.minFilter = THREE.LinearFilter;
  noise.needsUpdate = true;
  const steps = { value: 0 };
  const octaves = { value: 0 };
  const material = new THREE.ShaderMaterial({
    name: 'ZemanisterNebula',
    uniforms: { uNoise: { value: noise }, uSteps: steps, uDustOctaves: octaves },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new FullScreenQuad(material);
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, wrapS: THREE.RepeatWrapping });
  target.texture.name = 'Zemanister.nebula';
  let bakes = 0;
  function bake() {
    const previous = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const level = renderer.getActiveMipmapLevel();
    try {
      renderer.setRenderTarget(target);
      quad.render(renderer);
      bakes++;
    } finally {
      renderer.setRenderTarget(previous, face, level);
    }
  }
  renderer.domElement.addEventListener('webglcontextrestored', bake);

  const n = STAR_BAND_NORMAL;
  const u = new THREE.Vector3(0, 1, 0).cross(n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u);
  const frame = new THREE.Matrix3().set(u.x, u.y, u.z, v.x, v.y, v.z, n.x, n.y, n.z);
  const strength = { value: 0 };
  return {
    uniforms: {
      uStarFrame: { value: frame },
      uNebula: { value: target.texture },
      uNebulaStrength: strength,
      uDustOctaves: octaves,
      uNoise: material.uniforms.uNoise,
    },
    debug: {
      get width() { return target.width; },
      get steps() { return steps.value; },
      get bakes() { return bakes; },
      get strength() { return strength.value; },
    },
    setQuality(tier: QualityTier) {
      const detail = TIERS[tier];
      if (detail.width === target.width) return;
      steps.value = detail.steps;
      octaves.value = detail.octaves;
      target.setSize(detail.width, (detail.width * 3) / 16);
      bake();
    },
    dispose() {
      renderer.domElement.removeEventListener('webglcontextrestored', bake);
      target.dispose();
      noise.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}

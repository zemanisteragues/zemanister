/**
 * Integrate a repeating cloud volume once in wind coordinates. A single draw
 * deposits opacity and premultiplied sunlight in three height slices. The sky
 * samples them at different points along each sightline to preserve parallax.
 * Store the usual sky in RG and the storm front in BA so changing the weather
 * needs no new integration. All three attachments use ordinary RGBA8.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { cloudField } from './cloudField';
import type { SkyLook } from './looks';
import { SUN_DIRECTION } from './shared';

export const STORM_COVER = 0.88;
export const THICKNESS = 0.42;

const FRAGMENT = /* glsl */ `
uniform highp sampler3D uCloud;
uniform int uSteps;
uniform float uCover;
uniform vec3 uSun;
in vec2 vUv;
layout(location = 0) out vec4 bottom;
layout(location = 1) out vec4 middle;
layout(location = 2) out vec4 top;

vec2 densityAt( vec3 p, vec2 threshold ) {
	if ( p.z <= 0.0 || p.z >= 1.0 ) return vec2( 0.0 );
	float vertical = p.z - 0.36;
	float field = textureLod( uCloud, p, 0.0 ).r - 0.52 * vertical * vertical;
	float edge = smoothstep( 0.0, 0.18, p.z ) * ( 1.0 - smoothstep( 0.76, 1.0, p.z ) );
	return edge * smoothstep( threshold - 0.055, threshold + 0.145, vec2( field ) );
}

vec4 integrate( vec4 layer, vec2 opacity, vec2 light ) {
	vec2 absorbed = ( 1.0 - layer.xz ) * opacity;
	return layer + absorbed.xxyy * vec4( 1.0, light.x, 1.0, light.y );
}

void main() {
	bottom = middle = top = vec4( 0.0 );
	vec2 threshold = 0.70 - 0.59 * vec2( uCover, ${STORM_COVER} );
	float dt = 1.0 / float( uSteps );
	float stepDepth = 14.0 * dt * ${THICKNESS};
	for ( int i = 0; i < uSteps; i ++ ) {
		float t = ( float( i ) + 0.5 ) * dt;
		vec3 p = vec3( vUv, t );
		vec2 density = densityAt( p, threshold );
		if ( density.y <= 0.0 ) continue;
		if ( uSteps > 5 ) {
			// Whole repeats in the horizontal plane leave no seams in the tile.
			float erosion = textureLod( uCloud, p * vec3( 6.0, 6.0, 1.8 ), 0.0 ).g;
			density *= smoothstep( 0.36, 0.86, erosion + density * 0.25 );
		}
		vec2 opacity = 1.0 - exp( -density * stepDepth );
		vec2 shadow = 1.9 * densityAt( p + uSun * 0.125, threshold );
		if ( uSteps > 8 ) shadow += 2.4 * densityAt( p + uSun * 0.34, threshold );
		vec2 light = 0.045 + 0.29 * t + 0.81 * exp( -shadow - 0.45 * density );
		if ( t < 1.0 / 3.0 ) bottom = integrate( bottom, opacity, light );
		else if ( t < 2.0 / 3.0 ) middle = integrate( middle, opacity, light );
		else top = integrate( top, opacity, light );
	}
}
`;

export function createCloudCache(renderer: THREE.WebGLRenderer) {
  const cloud = { value: null as THREE.Data3DTexture | null };
  const sun = { value: new THREE.Vector3() };
  const frame = new THREE.Vector4();
  const steps = { value: 12 };
  const cover = { value: 0 };
  const material = new THREE.ShaderMaterial({
    name: 'ZemanisterCloudVolume',
    glslVersion: THREE.GLSL3,
    uniforms: { uCloud: cloud, uSun: sun, uSteps: steps, uCover: cover },
    vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new FullScreenQuad(material);
  const target = new THREE.WebGLRenderTarget(1, 1, {
    count: 3, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
  target.textures.forEach((texture, i) => { texture.name = 'Zemanister.clouds.' + i; });
  let bakes = 0;
  let size = 512;
  function bake() {
    if (!cloud.value) return;
    target.setSize(size, size);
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
  return {
    uniforms: {
      uCloud: cloud, uSteps: steps,
      uFrame: { value: frame },
      uBottom: { value: target.textures[0] },
      uMiddle: { value: target.textures[1] },
      uTop: { value: target.textures[2] },
    },
    get bakes() { return bakes; },
    get width() { return cloud.value ? target.width : 0; },
    setDetail(detail: number, visible: boolean) {
      const count = detail > 0.85 ? 12 : detail > 0.5 ? 8 : 5;
      if (steps.value === count) return;
      steps.value = count;
      size = count === 12 ? 512 : count === 8 ? 320 : 192;
      if (visible) bake();
    },
    prepare(look: Readonly<SkyLook>, baseCover: number) {
      if (baseCover <= 0) return;
      // Compute the projection once for the whole sky. Clouds stretch along
      // the wind and a still layer lies east to west.
      const drift = look.cloudDrift;
      const speed = drift.length();
      const x = speed > 0.001 ? drift.x / speed : 1;
      const y = speed > 0.001 ? drift.y / speed : 0;
      const scale = look.cloudScale / 6;
      const stretched = scale / Math.max(look.cloudStretch, 0.05);
      frame.set(x * stretched, y * stretched, -y * scale, x * scale);
      const along = SUN_DIRECTION.x * frame.x + SUN_DIRECTION.z * frame.y;
      const across = SUN_DIRECTION.x * frame.z + SUN_DIRECTION.z * frame.w;
      if (target.width === size && Math.abs(cover.value - baseCover) < 1e-6 &&
          Math.abs(sun.value.x - along) < 1e-6 && Math.abs(sun.value.y - across) < 1e-6) return;
      cloud.value ??= cloudField();
      sun.value.set(along, across, SUN_DIRECTION.y / THICKNESS);
      cover.value = baseCover;
      bake();
    },
    dispose() {
      renderer.domElement.removeEventListener('webglcontextrestored', bake);
      target.dispose();
      cloud.value?.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}

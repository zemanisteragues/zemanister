/**
 * The tone curve for the whole world.
 *
 * Keep the base paint intact, roll the highlights towards white and reserve a little
 * headroom for real glints. The direct canvas saturates those. The float buffer keeps
 * their energy for the lens glow before the final grade.
 *
 * It is installed through three's `CustomToneMapping` hook, which means replacing a
 * function in a shader chunk before any material is compiled.
 */
import * as THREE from 'three';

const STOCK = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
const MARK = 'zemanisterToneKnee';

const CURVE = /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
	const float ${MARK} = 0.68;
	// Interpolation can dip a hair below zero, and a negative turns into NaN in the sRGB curve.
	color = max( color, 0.0 ) * toneMappingExposure;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < ${MARK} ) return color;
	float headroom = 1.0 - ${MARK};
	float newPeak = 1.0 - headroom * headroom / ( peak + headroom - ${MARK} );
	// Ordinary sunlit paint stays on the shoulder. Bound even a mirror of the sun.
	newPeak += 2.4 * smoothstep( 1.68, 7.5, peak );
	color *= newPeak / peak;
	float whiten = 1.0 - 1.0 / ( 0.12 * ( peak - newPeak ) + 1.0 );
	return mix( color, vec3( newPeak ), whiten );
}`;

/** Sets `renderer.toneMapping` and `toneMappingExposure`. Call before the first frame is rendered. */
export function installToneMapping(renderer: THREE.WebGLRenderer): void {
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  let installed = chunk.includes(MARK);
  if (!installed && chunk.includes(STOCK)) {
    THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(STOCK, CURVE);
    installed = true;
  }
  // If three ever reshapes that chunk, Neutral is the closest stock operator.
  renderer.toneMapping = installed ? THREE.CustomToneMapping : THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
}

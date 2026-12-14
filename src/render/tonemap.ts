/**
 * The tone curve for the whole world.
 *
 * None of three's built-in operators suit a flat-shaded scene painted from a fixed
 * palette: ACES and AgX bend the lavender ground and wash out the orange and teal accents,
 * Neutral crushes the dark trim colours, and no tone mapping at all clips the sunlit hull
 * panels to a flat white. This curve leaves every colour below the knee exactly as authored
 * and only rolls the highlights off towards white, keeping their hue.
 *
 * It is installed through three's `CustomToneMapping` hook, which means replacing a
 * function in a shader chunk before any material is compiled.
 */
import * as THREE from 'three';

const STOCK = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
const MARK = 'zemanisterToneKnee';

const CURVE = /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
	const float ${MARK} = 0.78;
	// Interpolation can dip a hair below zero, and a negative turns into NaN in the sRGB curve.
	color = max( color, 0.0 ) * toneMappingExposure;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < ${MARK} ) return color;
	float headroom = 1.0 - ${MARK};
	float newPeak = 1.0 - headroom * headroom / ( peak + headroom - ${MARK} );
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

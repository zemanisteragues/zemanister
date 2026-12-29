/**
 * World text shares the scene pass. Stabilize its projection before sampling its
 * mipmaps, then tell postprocessing which pixels are safe to leave untouched.
 * Keep the hooks on material classes so cloned signs retain the same treatment.
 */
import * as THREE from 'three';
import { PROJECTION_JITTER, SCREEN_INK_ALPHA } from './screen';

/**
 * Dedicated opaque artwork. Filter and build mips in display space to keep
 * white strokes from filling in their dark counters. Decode after sampling.
 * Shared sRGB maps and coverage atlases retain their own upload settings.
 */
export class InkTexture extends THREE.CanvasTexture {
  override anisotropy = 8;
}

/** Opaque artwork on a transparent plane can fade as a unit via blendAlpha. */
export function fadeAsSheet(material: THREE.MeshBasicMaterial): void {
  material.depthWrite = true;
  material.blendSrc = THREE.ConstantAlphaFactor;
  material.blendDst = THREE.OneMinusConstantAlphaFactor;
  material.blendAlpha = 1;
}

// Use the next half mip of detail up close and restore the full pixel
// footprint for distant or steeply angled lettering. Keep anisotropic taps.
const FILTER = /* glsl */ `
  vec4 sampleInk(sampler2D art, vec2 uv) {
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    vec2 size = vec2(textureSize(art, 0));
    float footprint = max(length(dx * size), length(dy * size));
    float scale = mix(0.70, 1.0, smoothstep(12.0, 32.0, footprint));
    return textureGrad(art, uv, scale * dx, scale * dy);
  }
`;

type TextSurface = THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;

// Coverage, premultiplication and ordinary alpha fades all need the real alpha.
function canMark(surface: TextSurface): boolean {
  if (surface.premultipliedAlpha || surface.alphaToCoverage) return false;
  if (surface.blending === THREE.CustomBlending) {
    return surface.blendSrc === THREE.ConstantAlphaFactor && surface.blendDst === THREE.OneMinusConstantAlphaFactor;
  }
  return !surface.transparent && surface.blending === THREE.NormalBlending;
}

function letteringKey(surface: TextSurface): string {
  return `zemanister-lettering:${surface.map instanceof InkTexture}:${canMark(surface)}`;
}

function lettering(surface: TextSurface, shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uScreenJitter = PROJECTION_JITTER;
  shader.vertexShader = 'uniform vec2 uScreenJitter;\n' + shader.vertexShader.replace(
    '#include <project_vertex>',
    '#include <project_vertex>\n gl_Position.xy += uScreenJitter * gl_Position.w;',
  );
  shader.fragmentShader = FILTER + shader.fragmentShader.replace('#include <map_fragment>', `
    #ifdef USE_MAP
      vec4 ink = sampleInk(map, vMapUv);
      ${surface.map instanceof InkTexture ? 'ink = sRGBTransferEOTF(ink);' : ''}
      diffuseColor *= ink;
    #endif
  `).replace('#include <alphamap_fragment>', `
    #ifdef USE_ALPHAMAP
      diffuseColor.a *= sampleInk(alphaMap, vAlphaMapUv).g;
    #endif
  `);
  if (canMark(surface)) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #include <opaque_fragment>
      gl_FragColor.a = ${SCREEN_INK_ALPHA.toFixed(1)};
    `);
  }
}

export class LetteringMaterial extends THREE.MeshBasicMaterial {
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    lettering(this, shader);
  }

  override customProgramCacheKey(): string {
    return letteringKey(this);
  }
}

/** Ground paint and cloth still receive the scene's lighting and shadows. */
export class PaintedLetteringMaterial extends THREE.MeshStandardMaterial {
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    lettering(this, shader);
  }

  override customProgramCacheKey(): string {
    return letteringKey(this);
  }
}

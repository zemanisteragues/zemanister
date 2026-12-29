/**
 * Stone cut from a volume. The boulders are UV-less triangles, often stretched or turned
 * by an instance. Sample in their local frame so a grain crosses a face edge continuously,
 * follows a tumbling rock and stays the same size in metres on a pebble and a cliff.
 *
 * A 32³ single-channel texture supplies all three scales of relief. Its smaller mip levels
 * flatten the grain at a distance. Three still does the lighting, shadow lookup and bend.
 * The owner of each field disposes the material, which releases its texture with it.
 */
import * as THREE from 'three';
import { createRandom } from './terrain/noise';

function grain(): THREE.Data3DTexture {
  const side = 32;
  const bytes = new Uint8Array(side ** 3);
  const rand = createRandom(30277);
  for (let i = 0; i < bytes.length; i++) bytes[i] = rand() * 256;
  const volume = new THREE.Data3DTexture(bytes, side, side, side);
  volume.format = THREE.RedFormat;
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping;
  volume.magFilter = THREE.LinearFilter;
  volume.minFilter = THREE.LinearMipmapLinearFilter;
  volume.generateMipmaps = true;
  volume.needsUpdate = true;
  return volume;
}

const coordinates = /* glsl */ `
  vStone = position;
  #ifdef USE_INSTANCING
    vStone *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    #ifdef USE_INSTANCING_COLOR
      vStone += instanceColor.r * vec3(5.1, 3.7, 9.3);
    #endif
  #endif
`;

const relief = /* glsl */ `
  // Dark, rough clefts between warmer faces. Compress the layers along the bedding plane.
  vec3 bed = vStone * vec3(0.085, 0.16, 0.085);
  float seam = abs(texture(stoneGrain, bed).r - 0.5);
  float chip = texture(stoneGrain, bed.zxy * 4.13).r - 0.5;
  float sand = texture(stoneGrain, bed.yzx * 17.7).r - 0.5;
  float ridge = smoothstep(0.0, 0.17, seam + 0.06 * chip);
  diffuseColor.rgb *= vec3(0.82, 0.84, 0.86) + vec3(0.30, 0.27, 0.23) * ridge + 0.26 * chip + 0.19 * sand;
  roughnessFactor = clamp(roughnessFactor + 0.13 - 0.19 * ridge + 0.23 * sand, 0.52, 1.0);

  // Convert a height gradient into a view-space normal without a tangent frame. Both
  // derivatives are in metres per pixel, so zooming in does not flatten the relief.
  float height = 0.017 * ridge + 0.013 * chip + 0.003 * sand;
  vec3 dx = dFdx(-vViewPosition);
  vec3 dy = dFdy(-vViewPosition);
  vec3 across = cross(dy, normal);
  vec3 along = cross(normal, dx);
  float area = dot(dx, across);
  vec3 slope = (dFdx(height) * across + dFdy(height) * along) * sign(area) / max(abs(area), 1e-10);
  normal = normalize(normal - slope / max(1.0, length(slope) * 1.5));
`;

/** An optional vertex step for non-casting rocks, before the instance matrix. */
export interface RockMotion {
  readonly key: string;
  readonly time?: THREE.IUniform<number>;
  readonly declarations: string;
  readonly transform: string;
}

export function rockMaterial(motion?: RockMotion): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82 });
  const volume = grain();
  material.name = 'Regolith';
  material.addEventListener('dispose', () => volume.dispose());
  material.customProgramCacheKey = () => motion?.key ?? 'regolith';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stoneGrain = { value: volume };
    if (motion?.time) shader.uniforms.stoneTime = motion.time;
    shader.vertexShader = `varying vec3 vStone;\n${motion?.declarations ?? ''}\n` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${coordinates}\n${motion?.transform ?? ''}`,
    );
    shader.fragmentShader = 'varying vec3 vStone;\nuniform highp sampler3D stoneGrain;\n' +
      shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${relief}`);
  };
  return material;
}

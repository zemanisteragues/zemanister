/**
 * Centimetre-scale relief, below the resolution of the ground grid. A periodic tile
 * packs two slopes and the height that produced them, with directional erosion in alpha.
 * Mip filtering averages the slopes back to a level surface.
 */
import * as THREE from 'three';
import { erode, GRAIN_SIDE } from './erosion';
import { createRandom } from './noise';

export function* makeGrain(seed: number, anisotropy: number): Generator<void, THREE.DataTexture, void> {
  const side = GRAIN_SIDE;
  const random = createRandom(seed);
  const heights = new Float32Array(side * side);
  const bytes = new Uint8Array(heights.length * 4);
  for (let i = 0; i < heights.length; i++) heights[i] = random();
  yield;
  const at = (x: number, y: number) => heights[(y & (side - 1)) * side + (x & (side - 1))];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = 4 * (y * side + x);
      bytes[i] = 127.5 * (1 + at(x - 1, y) - at(x + 1, y));
      bytes[i + 1] = 127.5 * (1 + at(x, y - 1) - at(x, y + 1));
      bytes[i + 2] = 255 * at(x, y);
    }
    if (y % 16 === 15) yield;
  }
  yield* erode(heights, bytes);
  const grain = new THREE.DataTexture(bytes, side, side);
  grain.name = 'Ground microrelief';
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.minFilter = THREE.LinearMipmapLinearFilter;
  grain.magFilter = THREE.LinearFilter;
  grain.generateMipmaps = true;
  grain.anisotropy = Math.min(anisotropy, 4);
  grain.needsUpdate = true;
  return grain;
}

/** Runs after the standard normal is known. The shader's existing ground paint stays under the texture. */
export const GROUND_FINISH = /* glsl */ `
{
  // Fade out before any carry around the planet. The exposed far side has its own periodic pattern.
  float visible = 1.0 - smoothstep(55.0, 175.0, vViewPosition.z);
  visible *= 1.0 - zemanisterBend[0].z;
  vec2 p = vGround.xz;
  float radius = length(p - uApron.xy);
  float apron = (1.0 - smoothstep(uApron.z - 0.22, uApron.z, radius)) * visible;
  vec3 grit = texture2D(uGrain, p / 3.4).xyz - 0.5;
  vec3 gravel = texture2D(uGrain, p.yx / 14.7).yxz - 0.5;
  vec3 deposits = texture2D(uGrain, p / 62.0).xyz - 0.5;
  float dust = 0.28 * grit.z + 0.16 * gravel.z + 0.14 * deposits.z;
  vec2 slope = (grit.xy * 0.36 + gravel.xy * 0.25 + deposits.xy * 0.095) * visible;
  diffuseColor.rgb *= 1.0 + dust * visible;
  roughnessFactor = mix(roughnessFactor, clamp(0.9 - 0.42 * dust, 0.64, 1.0), visible);

  // Project the channels onto two fixed bearings bracketing the smooth downhill direction.
  // Rotating the coordinates themselves at every fragment would tear at a change of slope.
  // Include height along the run so rills keep their length on near-vertical cliffs.
  vec2 fall = abs(vDownhill);
  vec2 quadrant = sign(vDownhill);
  vec2 axis = fall.x > fall.y ? vec2(quadrant.x, 0.0) : vec2(0.0, quadrant.y);
  vec2 diagonal = quadrant * 0.70710678;
  float ratio = min(fall.x, fall.y) / max(0.001, max(fall.x, fall.y));
  vec2 runA = vec2(dot(p, vec2(-axis.y, axis.x)), dot(p, axis) - vGround.y);
  vec2 runB = vec2(dot(p, vec2(-diagonal.y, diagonal.x)), dot(p, diagonal) - vGround.y);
  // The flow bends around harder outcrops. Keep the warp continuous across
  // facets and use the same low-frequency grain already in the rock colour.
  float bend = 0.13 * deposits.z + 0.032 * gravel.z;
  runA.x += bend + 0.19 * sin(runA.y * 0.78 + runA.x * 0.91);
  runB.x += bend + 0.16 * sin(runB.y * 0.89 + runB.x * 0.95);
  float cardinalCut = texture2D(uGrain, runA / vec2(20.5, 37.0)).a;
  float diagonalCut = texture2D(uGrain, runB / vec2(17.5, 32.0)).a;
  float rill = mix(cardinalCut, diagonalCut, smoothstep(0.04, 0.94, ratio)) - 0.5;
  float erosion = smoothstep(0.055, 0.48, length(fall)) * exposedSlope * uErosion * (visible - apron) * (1.0 - terrainGlow);
  diffuseColor.rgb *= 1.0 + 1.08 * rill * erosion;
  roughnessFactor = clamp(roughnessFactor - 0.26 * rill * erosion, 0.52, 1.0);

  // Disturb the lighting across the trough and up the banks, without moving the drivable
  // surface. Use the height difference per metre along the face, even on a sheer wall.
  vec3 rillDx = dFdx(-vViewPosition);
  vec3 rillDy = dFdy(-vViewPosition);
  vec3 rillX = cross(rillDy, normal);
  vec3 rillY = cross(normal, rillDx);
  float area = dot(rillDx, rillX);
  vec3 gradient = (rillX * dFdx(rill) + rillY * dFdy(rill)) * sign(area) / max(abs(area), 1e-10);
  normal -= erosion * gradient * min(0.23, 0.55 / max(0.001, length(gradient)));

  // Inset panels on the landing apron. Their bevels and countersunk fixings
  // change the reflected light with the viewing angle. All dimensions in metres.
  vec2 pixel = max(fwidth(p), vec2(0.001));
  if (apron > 0.0) {
    vec2 pitch = vec2(3.8, 2.7);
    vec2 panel = (p - uApron.xy) / pitch + 0.5;
    vec2 local = (fract(panel) - 0.5) * pitch;
    vec2 edge = pitch * 0.5 - abs(local);
    vec2 ramp = 1.0 - smoothstep(vec2(0.014) - pixel * 0.42, vec2(0.014) + pixel * 0.62, edge);
    float aa = max(pixel.x, pixel.y);
    float sharp = 1.0 - smoothstep(0.055, 0.21, aa);
    float joint = max(ramp.x, ramp.y);
    vec2 stud = edge - vec2(0.105);
    float bolt = 1.0 - smoothstep(0.029 - 0.45*aa, 0.034 + 0.45*aa, length(stud));
    float finish = fract(dot(floor(panel), vec2(0.391, 0.713)));
    float recess = sharp * (0.56 * joint + 0.65 * bolt);
    vec2 bevel = smoothstep(vec2(0.0), vec2(0.02), edge) * (1.0 - smoothstep(vec2(0.02), vec2(0.045), edge));
    slope = mix(slope, slope * 0.24 + sign(local) * bevel * 0.45 * sharp, apron);
    float wear = finish + deposits.z + gravel.z * 0.5;
    vec3 alloy = vec3(0.55, 0.66, 0.78) * (0.9 + 0.16 * finish - recess + 0.12 * deposits.z);
    diffuseColor.rgb *= mix(vec3(1.0), alloy, apron);
    roughnessFactor = mix(roughnessFactor, clamp(0.43 + 0.125 * wear + 0.58 * dust, 0.32, 0.78), apron);
    metalnessFactor = 0.27 * apron;
  }
  normal = normalize(normal + mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y));
}
`;

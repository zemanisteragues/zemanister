/**
 * A distant reflection probe shared by the worlds. The key and the cool bounce are in
 * the same directions as the sky rig. A broken ridgeline splits the narrow bright horizon
 * from the much darker sky, which makes changes of curvature readable on polished metal.
 * Bake once at the first lit tier. The prefiltered cube holds the sharp reflection through
 * to diffuse irradiance, so no scene capture or filtering runs while driving or blending.
 */
import * as THREE from 'three';
import { PLANET_DIRECTION, SUN_DIRECTION } from './shared';

const PANORAMA = /* glsl */ `
varying vec3 vRay;
uniform vec3 uSun;
uniform vec3 uBounce;
void main() {
  vec3 d = normalize(vRay);
  float ridge = 0.035 * sin(14.0*d.x + 7.0*d.z) + 0.018 * cos(38.0*d.z - 25.0*d.x);
  float elevation = d.y - ridge;
  float horizon = exp(-abs(elevation) * 13.0);
  vec3 ground = vec3(0.20, 0.18, 0.19) * (0.8 + 0.35 * d.x);
  vec3 sky = mix(vec3(0.26, 0.45, 0.74), vec3(0.018, 0.033, 0.095), smoothstep(0.0, 0.6, elevation));
  vec3 light = mix(ground, sky + vec3(0.66, 0.85, 1.0) * horizon, smoothstep(-0.008, 0.008, elevation));
  float key = max(dot(d, uSun), 0.0);
  float bounce = max(dot(d, uBounce), 0.0);
  light += vec3(1.0, 0.78, 0.51) * (58.0 * pow(key, 560.0) + 2.4 * pow(key, 35.0));
  light += vec3(0.35, 0.77, 1.0) * (3.2 * smoothstep(0.968, 0.988, bounce) + 0.75 * pow(bounce, 9.0));
  gl_FragColor = vec4(light, 1.0);
}
`;

export function bakeEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLCubeRenderTarget | null {
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) return null;
  const probe = new THREE.Scene();
  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const material = new THREE.ShaderMaterial({
    name: 'HorizonProbe',
    uniforms: { uSun: { value: SUN_DIRECTION }, uBounce: { value: PLANET_DIRECTION } },
    side: THREE.BackSide,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main() {
        vRay = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: PANORAMA,
  });
  probe.add(new THREE.Mesh(geometry, material));
  const generator = new THREE.PMREMGenerator(renderer);
  const previous = renderer.getRenderTarget();
  try {
    const reflection = generator.fromScene(probe, 0, 0.1, 4);
    reflection.texture.name = 'Horizon radiance';
    return reflection;
  } catch (error) {
    console.warn('[zemanister] Could not bake the reflection probe. Using sky fill alone.', error);
    return null;
  } finally {
    renderer.setRenderTarget(previous);
    generator.dispose();
    material.dispose();
    geometry.dispose();
  }
}

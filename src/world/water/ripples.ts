/**
 * Short waves too small to displace the water grid. One repeating, mipmapped
 * field supplies slopes (RG), height (B) and fine, bubbly foam (A) to both the sea
 * and its breaking wave. Integer wave counts across the tile keep every edge
 * continuous, even at the smaller mip levels. All the motion uses the swell clock.
 */
import * as THREE from 'three';

const EDGE = 128;
/** X and Z cycles per tile, phase in texels, and relative slope. */
const MODES = [
  [3, 5, 3, 1], [-2, 8, 17, 0.89], [6, 7, 52, 0.78], [7, -4, 115, 0.66],
  [-9, 14, 86, 0.55], [4, 19, 34, 0.47], [12, 11, 92, 0.44], [-12, 5, 106, 0.35],
  [14, 21, 4, 0.34], [-4, 23, 60, 0.3], [19, -11, 80, 0.26],
] as const;

const byte = (n: number): number => Math.round(255 * Math.max(0, Math.min(1, n)));

export function makeRippleMap(): THREE.DataTexture {
  const data = new Uint8Array(EDGE * EDGE * 4);
  const waves = new Float32Array(data.length);
  const sine = Float32Array.from({ length: EDGE }, (_, i) => Math.sin(2 * Math.PI * i / EDGE));
  // Relative height falls with frequency. The first two channels are the analytic
  // derivatives of the same height pattern, scaled to leave room at the peaks.
  for (const [kx, kz, phase, strength] of MODES) {
    const height = strength / Math.hypot(kx, kz);
    const dx = kx * height;
    const dz = kz * height;
    for (let z = 0; z < EDGE; z++) {
      for (let x = 0; x < EDGE; x++) {
        const i = (z * EDGE + x) * 4;
        const p = (kx * x + kz * z + phase) & (EDGE - 1);
        const c = sine[(p + EDGE / 4) & (EDGE - 1)];
        waves[i] += dx * c;
        waves[i + 1] += dz * c;
        waves[i + 2] += height * sine[p];
      }
    }
  }
  // Thin films between bubbles. Find the two nearest jittered cells on a torus.
  const cells = 16;
  const jitter = Float32Array.from({ length: cells * cells * 2 }, (_, i) => {
    const h = Math.sin(i * 78.23 + 13.7) * 43758.545;
    return 0.1 + 0.8 * (h - Math.floor(h));
  });
  for (let z = 0; z < EDGE; z++) {
    for (let x = 0; x < EDGE; x++) {
      const i = (z * EDGE + x) * 4;
      const u = x * cells / EDGE;
      const v = z * cells / EDGE;
      let first = Infinity;
      let second = Infinity;
      for (let a = Math.floor(u) - 1; a <= Math.floor(u) + 1; a++) {
        for (let b = Math.floor(v) - 1; b <= Math.floor(v) + 1; b++) {
          const j = 2 * ((a & (cells - 1)) + (b & (cells - 1)) * cells);
          const d = (a + jitter[j] - u) ** 2 + (b + jitter[j + 1] - v) ** 2;
          second = Math.min(second, Math.max(first, d));
          first = Math.min(first, d);
        }
      }
      data[i] = byte(0.5 + waves[i] * 0.125);
      data[i + 1] = byte(0.5 + waves[i + 1] * 0.125);
      data[i + 2] = byte(0.5 + waves[i + 2] * 1.12);
      data[i + 3] = byte(1 - 3.5 * (Math.sqrt(second) - Math.sqrt(first)));
    }
  }
  const map = new THREE.DataTexture(data, EDGE, EDGE);
  map.name = 'Water ripples';
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export const RIPPLE_GLSL = /* glsl */ `
  uniform sampler2D uRipples;
  uniform float uDetail;
  uniform vec3 uSkyTop;

  // Crossing wave systems drift at different speeds. The texture's mip levels
  // filter out wavelengths too small to resolve in a distant or grazing view.
  vec4 waterDetail(vec2 p, float time) {
    vec4 a = texture2D(uRipples, p * 0.071 + time * vec2(0.026, 0.044));
    vec2 slope = (a.xy - 0.5) * 0.42;
    if (uDetail > 0.5) {
      mat2 turn = mat2(0.6, -0.8, 0.8, 0.6);
      vec4 b = texture2D(uRipples, turn * p * 0.197 + time * vec2(-0.048, 0.071));
      slope += ((b.xy - 0.5) * turn) * 0.26;
      a.ba = mix(a.ba, b.ba, 0.44);
      if (uDetail > 0.85) {
        vec4 c = texture2D(uRipples, p.yx * 0.533 + time * vec2(0.091, -0.073));
        slope += (c.yx - 0.5) * 0.16;
        a.a = mix(a.a, c.a, 0.55);
      }
    }
    return vec4(slope, a.ba);
  }

  // At grazing angles the reflected sky takes over from the colour of the bed.
  // The broad solar aureole underlies the much tighter HDR spark on the surface.
  vec3 waterReflection(vec3 normal, vec3 view) {
    vec3 ray = reflect(-view, normal);
    vec3 sky = mix(uSheen, uSkyTop, smoothstep(0.0, 0.88, ray.y));
    return sky + uSunGlint * 0.11 * pow(clamp(dot(ray, uSunDir), 0.0, 1.0), 16.0);
  }

  float waterGlint(vec3 normal, vec3 view) {
    float halfCos = clamp(dot(normal, normalize(uSunDir + view)), 0.0, 1.0);
    float path = pow(halfCos, 64.0);
    return path * (0.08 + 1.3 * path * path * path * path * path);
  }
`;

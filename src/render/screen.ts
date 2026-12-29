/** Values shared across render passes and materials. The engine owns one viewer. */
import * as THREE from 'three';

/** Sun's screen UV, radiant strength and angular radius projected onto screen height. */
export const SUN_IMAGE = new THREE.Vector4(0, 0, 0, 0);
/** Signed offsets added to the projection while sampling the current frame. */
export const PROJECTION_JITTER = { value: new THREE.Vector2() };
/** Opaque reading screens use a larger marker than the small lights in the float scene buffer. */
export const SCREEN_INK_ALPHA = 32;
export const SOLAR_COVER = { value: 0 };
export const SCREEN_HISTORY = {
  uLastImage: { value: null as THREE.Texture | null },
  uLastClip: { value: new THREE.Matrix4() },
  uTrace: { value: false },
};

/** RGB is the previous graded picture. Alpha holds logarithmic view depth for both
 * reflections and temporal disocclusion. Sample only from the previous frame. */
export const GLSL_REFLECTION = /* glsl */ `
  uniform sampler2D uLastImage;
  uniform mat4 uLastClip;
  uniform bool uTrace;
  vec4 screenReflection(vec3 point, vec3 ray) {
    vec4 start = uLastClip * vec4(point, 1.0);
    vec4 stepClip = uLastClip * vec4(ray, 0.0);
    if (start.w < 0.3 || start.w > 88.0 || ray.y <= 0.025) return vec4(0.0);
    float stride = clamp(0.16 * start.w, 0.38, 2.2);
    float before = 0.0;
    for (int i = 1; i <= 9; i++) {
      float distance = stride * float(i * i);
      vec4 clip = start + stepClip * distance;
      if (clip.w <= 0.1) break;
      vec2 uv = 0.5 + 0.5 * clip.xy / clip.w;
      vec2 side = min(uv, 1.0 - uv);
      float edge = min(side.x, side.y);
      if (edge < 0.0) break;
      vec4 hit = textureLod(uLastImage, uv, 0.0);
      float delta = clip.w + 1.0 - exp2(hit.a * 12.0);
      if (delta >= 0.0) {
        // Bound the hit to this step so silhouettes don't reflect over empty space.
        float thickness = distance - before + 0.025 * clip.w;
        float weight = 1.0 - smoothstep(thickness * 0.65, thickness, delta);
        weight *= smoothstep(0.0, 0.055, edge) * (1.0 - smoothstep(45.0, 88.0, start.w));
        return vec4(hit.rgb, weight);
      }
      before = distance;
    }
    return vec4(0.0);
  }
`;

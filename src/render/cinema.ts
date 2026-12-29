/**
 * One small depth pass for contact shadows and lens effects. On high, two RGBA8
 * targets alternate as the resolved picture and history. The history doubles as
 * the source for reflections in transparent water, which has no scene depth of
 * its own. Nothing reads from a target while it is being drawn.
 */
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import type { GameContext, WorldId } from '../types';
import { MAX_ADAPTIVE_PIXELS } from '../core/resolution';
import { PROJECTION_JITTER, SCREEN_HISTORY, SUN_IMAGE } from './screen';

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDepth;
uniform sampler2D tScene;
uniform vec4 uSun;
uniform vec4 uView; // near, far, focal length / screen height, aspect ratio
uniform float uRays;

float eyeDepth(vec2 uv) {
  float z = textureLod(tDepth, uv, 0.0).r;
  return uView.x * uView.y / mix(uView.y, uView.x, z);
}

// Opposite horizon angles cancel on a flat, inclined surface. Only geometry
// close to the pixel can block its sky. Reconstructed depth is in metres.
float horizon(vec2 uv, float z, float radius) {
  float delta = z - eyeDepth(uv);
  float reach = 1.0 - smoothstep(0.24, 1.6, abs(delta));
  return reach * delta * inversesqrt(delta * delta + radius * radius);
}
float pairOcclusion(vec2 axis, float z, float radius) {
  vec2 delta = axis * (radius * uView.z / z);
  delta.x /= uView.w;
  float slope = horizon(vUv + delta, z, radius) + horizon(vUv - delta, z, radius);
  return max(0.0, slope - 0.10);
}
float obscurance(float z) {
  if (z > 96.0) return 0.0;
  float radius = clamp(z * 0.022, 0.04, 0.58);
  float sum = pairOcclusion(vec2(1.0, 0.0), z, radius)
    + pairOcclusion(vec2(0.0, 1.0), z, radius)
    + pairOcclusion(vec2(0.707, 0.707), z, radius * 2.0)
    + pairOcclusion(vec2(-0.707, 0.707), z, radius * 2.0);
  return min(0.46, sum * 0.153) * (1.0 - smoothstep(34.0, 96.0, z));
}

float sunAt(vec2 uv) {
  // The actual HDR disc must be visible. Terrain, bodies, clouds and a
  // passing silhouette can all block the lens, even without writing depth.
  return smoothstep(1.02, 1.34, textureLod(tScene, uv, 0.0).r)
    * step(0.999999, textureLod(tDepth, uv, 0.0).r);
}
float ghost(vec2 offset, float radius) {
  float square = dot(offset, offset) / (radius * radius);
  return (1.0 - smoothstep(0.46, 1.0, square)) * (0.17 + 0.67 * square);
}
vec3 optics() {
  if (uSun.z <= 0.001) return vec3(0.0);
  vec2 x = vec2(0.57 * uSun.w / uView.w, 0.0);
  vec2 y = vec2(0.0, 0.57 * uSun.w);
  float visible = 0.2 * (sunAt(uSun.xy) + sunAt(uSun.xy - x) + sunAt(uSun.xy + x)
    + sunAt(uSun.xy - y) + sunAt(uSun.xy + y));
  vec2 border = min(uSun.xy, 1.0 - uSun.xy);
  float gain = smoothstep(0.0, 0.05, min(border.x, border.y)) * uSun.z;
  vec2 axis = (uSun.xy - 0.5) * vec2(uView.w, 1.0);
  vec2 pos = (vUv - 0.5) * vec2(uView.w, 1.0);
  vec2 delta = pos - axis;
  vec3 glare = vec3(0.027, 0.11, 0.16) * ghost(pos + axis * 0.63, 0.072)
    + vec3(0.11, 0.047, 0.018) * ghost(pos + axis * 1.18, 0.112)
    + vec3(0.075, 0.12, 0.085) * ghost(pos - axis * 0.28, 0.027);
  glare *= smoothstep(0.02, 0.27, length(axis));
  glare += vec3(0.22, 0.16, 0.10) * exp(-abs(delta.y) * 205.0 - abs(delta.x) * 7.0);
  glare *= visible;
  float range = length(delta);
  if (range < 0.63 && uRays > 0.0) {
    // Integrate the visible sky from here towards the sun. Fine spatial
    // jitter breaks up step bands without a changing, noisy pattern.
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float openSky = 0.0;
    for (int i = 0; i < 9; i++) {
      vec2 uv = mix(vUv, uSun.xy, (float(i) + jitter) / 9.0);
      openSky += step(0.999999, textureLod(tDepth, uv, 0.0).r);
    }
    float falloff = 1.0 - smoothstep(0.015, 0.63, range);
    glare += vec3(0.135, 0.099, 0.055) * openSky / 9.0
      * falloff * falloff * uRays * (0.30 + 0.70 * visible);
  }
  return glare * gain;
}

void main() {
  // Square-root encoding reserves more of the RGBA8 steps for dim glare.
  gl_FragColor = vec4(obscurance(eyeDepth(vUv)), sqrt(optics() * 2.0));
}
`;

const COPY = /* glsl */ `
uniform sampler2D tImage;
uniform float uDetail;
varying vec2 vUv;
void main() {
  vec3 color = texture2D(tImage, vUv).rgb;
  if (uDetail > 0.0) {
    // Restore fine strokes only on the displayed image. Never feed amplified
    // contrast into the next frame. Bound the change to avoid ringing.
    vec2 pixel = 1.0 / vec2(textureSize(tImage, 0));
    vec3 a = texture2D(tImage, vUv + vec2(pixel.x, 0.0)).rgb;
    vec3 b = texture2D(tImage, vUv - vec2(pixel.x, 0.0)).rgb;
    vec3 c = texture2D(tImage, vUv + vec2(0.0, pixel.y)).rgb;
    vec3 d = texture2D(tImage, vUv - vec2(0.0, pixel.y)).rgb;
    // Target mid-contrast texture. Reduce the gain at hard silhouettes and
    // on almost-flat gradients so bloom, lettering and sky stay smooth.
    vec3 lo = min(color, min(min(a, b), min(c, d)));
    vec3 hi = max(color, max(max(a, b), max(c, d)));
    float contrast = dot(hi - lo, vec3(0.299, 0.587, 0.114));
    float gain = smoothstep(0.01, 0.045, contrast) * (1.0 - 0.65 * smoothstep(0.28, 0.76, contrast));
    vec3 detail = color - 0.25 * (a + b + c + d);
    vec3 margin = min(vec3(0.065), 0.23 * (hi - lo));
    color = clamp(color + gain * uDetail * detail, max(vec3(0.0), lo - margin), min(vec3(1.0), hi + margin));
  }
  gl_FragColor = vec4(color, 1.0);
}
`;

/** Fold depth-aware camera motion and history rejection into the existing composite. */
export const GLSL_CINEMA = /* glsl */ `
uniform sampler2D tDepth;
uniform sampler2D tOptics;
uniform sampler2D tHistory;
uniform vec4 uView;
uniform mat4 uToPrevious;
uniform bool uEnhance;
uniform bool uRecord;
uniform float uAccumulate;
uniform float uShutter;

float eyeZ(float depth) {
  return uView.x * uView.y / mix(uView.y, uView.x, depth);
}

vec3 shutter(vec3 scene, vec2 velocity, float z) {
  if (uShutter <= 0.0 || z >= uView.y * 0.99) return scene;
  vec2 pixels = velocity / uPixel;
  float speed = length(pixels);
  if (speed < 4.0 || speed > 95.0) return scene;
  // Preserve the followed rover near the centre. Bound the exposure at
  // one pixel in either direction and reject taps across silhouettes.
  float edge = smoothstep(0.13, 0.51, length(vUv - vec2(0.5, 0.38)));
  vec2 span = velocity * (min(0.11, 1.0 / speed) * edge * uShutter);
  float a = 1.0 - smoothstep(0.02, 0.12, abs(eyeZ(texture2D(tDepth, vUv + span).r) / z - 1.0));
  float b = 1.0 - smoothstep(0.02, 0.12, abs(eyeZ(texture2D(tDepth, vUv - span).r) / z - 1.0));
  return (scene * 2.0 + a * sceneAt(vUv + span, scene) + b * sceneAt(vUv - span, scene)) / (2.0 + a + b);
}

vec3 temporal(vec3 current, vec2 uv, float prevZ) {
  if (uAccumulate <= 0.0 || prevZ <= 0.0 || any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return current;
  vec4 old = texture2D(tHistory, uv);
  float error = abs(log2(1.0 + prevZ) - 12.0 * old.a);
  float trust = 1.0 - smoothstep(0.038, 0.15, error);
  float change = abs(dot(old.rgb - current, vec3(0.299, 0.587, 0.114)));
  // Clip history to limit trails on moving objects without velocity buffers.
  trust *= 1.0 - smoothstep(0.14, 0.48, change);
  // Fractionally translated history softens moving ground and rover parts.
  trust *= 1.0 - 0.5 * smoothstep(0.75, 5.0, length((uv - vUv) / uPixel));
  return mix(current, clamp(old.rgb, current - 0.12, current + 0.12), uAccumulate * trust);
}
`;

const JITTER = [
  [0.08, -0.24], [-0.08, 0.24], [0.24, 0.08], [-0.24, -0.08],
] as const;

function imageTarget(name: string) {
  const target = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false });
  target.texture.name = name;
  return target;
}

export class CinemaPass extends Pass {
  private readonly optics = imageTarget('Screen.ambient');
  private read = imageTarget('Screen.history.0');
  private write = imageTarget('Screen.history.1');
  private readonly projection = new THREE.Matrix4();
  private readonly inverse = new THREE.Matrix4();
  private readonly clip = new THREE.Matrix4();
  private readonly lastPosition = new THREE.Vector3();
  private readonly lastQuaternion = new THREE.Quaternion();
  private world: WorldId | null = null;
  private valid = false;
  private jittered = false;
  private phase = 0;
  private temporal = false;
  private readonly view = new THREE.Vector4();
  private readonly depth: THREE.IUniform<THREE.DepthTexture | null> = { value: null };
  private readonly ambient = new THREE.ShaderMaterial({
    name: 'CinematicDepth', vertexShader: VERTEX, fragmentShader: FRAGMENT,
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: {
      tScene: { value: null }, tDepth: this.depth, uView: { value: this.view },
      uSun: { value: SUN_IMAGE }, uRays: { value: 1 },
    },
  });
  private readonly copy = new THREE.ShaderMaterial({
    name: 'CinematicResolve', vertexShader: VERTEX, fragmentShader: COPY,
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: { tImage: { value: null }, uDetail: { value: 0 } },
  });
  private readonly quad = new FullScreenQuad();
  readonly uniforms = {
    tDepth: this.depth,
    tOptics: { value: null as THREE.Texture | null },
    tHistory: { value: null as THREE.Texture | null },
    uView: { value: this.view },
    uEnhance: { value: false },
    uRecord: { value: false },
    uAccumulate: { value: 0 },
    uInlineDetail: { value: 0 },
    uShutter: { value: 0 },
    uToPrevious: { value: new THREE.Matrix4() },
  };
  readonly debug = { enabled: false, temporal: false, reflections: false, blur: false, frames: 0 };

  constructor(private readonly ctx: GameContext) {
    super();
    this.needsSwap = false;
    this.ctx.canvas.addEventListener('webglcontextrestored', this.invalidate);
  }

  configure(width: number, height: number, temporal: boolean): void {
    this.temporal = temporal;
    this.read.setSize(width, height);
    this.write.setSize(width, height);
    this.invalidate();
  }

  override setSize(width: number, height: number) {
    const scale = this.ctx.quality.settings.tier === 'high' ? 0.43 : 0.32;
    this.optics.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  }

  readonly invalidate = () => {
    this.valid = false;
    this.phase = 0;
    SCREEN_HISTORY.uTrace.value = false;
    SCREEN_HISTORY.uLastImage.value = null;
    this.debug.enabled = this.debug.temporal = this.debug.reflections = this.debug.blur = false;
  };

  begin(dt: number, buffer: THREE.WebGLRenderTarget) {
    const { camera, quality, worlds, state, reducedMotion } = this.ctx;
    const u = this.uniforms;
    const high = quality.settings.tier === 'high';
    const enabled = quality.settings.tier !== 'low' && !quality.pressure && quality.scale >= 0.88 && !state.inspecting;
    const historyLimit = quality.adaptive ? MAX_ADAPTIVE_PIXELS : 2_600_000;
    const record = enabled && high && this.read.width * this.read.height <= historyLimit;
    const moving = dt > 0 && !reducedMotion && !state.paused && !state.photo;
    const temporal = record && this.temporal && moving;
    camera.updateMatrixWorld();
    // Saving a still calls render(0). A matching previous frame is still a
    // valid reflection source then, but the shutter and jitter must be off.
    const continuous = this.valid && dt >= 0 && dt < 0.09 && worlds.shown === this.world
      && camera.position.distanceToSquared(this.lastPosition) < 25
      && Math.abs(camera.quaternion.dot(this.lastQuaternion)) > 0.994;
    this.projection.copy(camera.projectionMatrix);
    this.clip.multiplyMatrices(this.projection, camera.matrixWorldInverse);
    this.view.set(camera.near, camera.far, 0.5 * this.projection.elements[5], camera.aspect);
    if (continuous) {
      u.uToPrevious.value.multiplyMatrices(SCREEN_HISTORY.uLastClip.value, camera.matrixWorld)
        .multiply(camera.projectionMatrixInverse);
    }
    u.uEnhance.value = this.enabled = enabled;
    u.uRecord.value = record;
    u.uAccumulate.value = continuous && temporal ? 0.56 : 0;
    // Use exactly one filter. Under pressure or on medium, reuse the four
    // diagonal samples in FXAA without adding a pass or allocating history.
    const detail = quality.sharpness * 0.5;
    this.copy.uniforms.uDetail.value = record ? detail * 0.68 : 0;
    u.uInlineDetail.value = record ? 0 : detail * 0.36;
    u.uShutter.value = continuous && record && moving
      ? Math.min(1, 1 / (60 * dt)) : 0;
    u.tOptics.value = enabled ? this.optics.texture : null;
    u.tHistory.value = record && continuous ? this.read.texture : null;
    this.depth.value = buffer.depthTexture;
    SCREEN_HISTORY.uLastImage.value = u.tHistory.value;
    SCREEN_HISTORY.uTrace.value = record && continuous && worlds.shown !== 'wheel' && !worlds.travelling;
    this.debug.reflections = SCREEN_HISTORY.uTrace.value;
    this.debug.temporal = temporal;
    this.debug.blur = u.uShutter.value > 0;
    this.debug.enabled = enabled;
    this.jittered = temporal;
    if (temporal) {
      this.inverse.copy(camera.projectionMatrixInverse);
      const sample = JITTER[this.phase++ % JITTER.length];
      const jitter = PROJECTION_JITTER.value.set(2 * sample[0] / buffer.width, 2 * sample[1] / buffer.height);
      camera.projectionMatrix.elements[8] += jitter.x;
      camera.projectionMatrix.elements[9] += jitter.y;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
  }

  finish() {
    const { camera } = this.ctx;
    if (this.jittered) {
      PROJECTION_JITTER.value.set(0, 0);
      camera.projectionMatrix.copy(this.projection);
      camera.projectionMatrixInverse.copy(this.inverse);
      this.jittered = false;
    }
    this.valid = this.uniforms.uRecord.value;
    SCREEN_HISTORY.uLastClip.value.copy(this.clip);
    this.lastPosition.copy(camera.position);
    this.lastQuaternion.copy(camera.quaternion);
    this.world = this.ctx.worlds.shown;
    this.debug.frames++;
  }

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    this.ambient.uniforms.tScene.value = read.texture;
    this.ambient.uniforms.uRays.value = this.ctx.reducedMotion ? 0 : 1;
    this.quad.material = this.ambient;
    renderer.setRenderTarget(this.optics);
    this.quad.render(renderer);
  }

  get output() { return this.uniforms.uRecord.value ? this.write : null; }

  present(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    this.copy.uniforms.tImage.value = this.write.texture;
    this.quad.material = this.copy;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
    const next = this.read;
    this.read = this.write;
    this.write = next;
  }

  release() {
    this.invalidate();
    this.read.dispose();
    this.write.dispose();
    this.optics.dispose();
  }

  override dispose() {
    this.ctx.canvas.removeEventListener('webglcontextrestored', this.invalidate);
    this.release();
    this.quad.dispose();
    this.ambient.dispose();
    this.copy.dispose();
  }
}

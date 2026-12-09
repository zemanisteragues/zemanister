/**
 * Post-processing: render pass → bloom → composite to the canvas.
 *
 * The scene is rendered into a floating-point buffer that is display-encoded exactly like
 * the canvas: materials tone-map and convert to sRGB in their own shaders, fog and blending
 * happen in the same space, MSAA resolves the same values. The only differences are that
 * nothing is clamped at white and there is more precision. That has two consequences:
 *
 *  - With bloom off (low quality, ?nofx=1) the plain `renderer.render()` path produces the
 *    same image minus the glow. There is no second colour pipeline to keep in sync.
 *  - glow()/holo() are `toneMapped: false`, so they are the only things above white in the
 *    buffer, and "brighter than white" is all the bloom has to look for.
 *
 * three renders "like the canvas" into a target only when it is flagged as an XR target,
 * which is an internal convention. `probeDisplayEncoding` checks that the flag still does
 * what we need; if it ever stops, or anything else here fails, we fall back to rendering
 * directly, which is always correct.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import type { GameContext, RenderPipeline } from '../types';
import { BloomPass, CompositePass } from './bloom';

type DisplayEncodedTarget = THREE.WebGLRenderTarget & { isXRRenderTarget?: boolean };

/** Make three treat `target` like the canvas: in-shader tone mapping and output colour space. */
function markDisplayEncoded(target: THREE.WebGLRenderTarget, renderer: THREE.WebGLRenderer): void {
  (target as DisplayEncodedTarget).isXRRenderTarget = true;
  target.texture.colorSpace = renderer.outputColorSpace;
}

const PROBE_FRAGMENT = /* glsl */ `
void main() {
	float toneMapped = 0.0;
	#ifdef TONE_MAPPING
		toneMapped = 1.0;
	#endif
	gl_FragColor = vec4( toneMapped, linearToOutputTexel( vec4( vec3( 0.5 ), 1.0 ) ).g, 0.0, 1.0 );
}
`;

/**
 * Render one pixel into a flagged float target and check it came out tone-mapped and
 * sRGB-encoded. The result is copied to an ordinary 8-bit target before it is read back,
 * because reading float pixels directly is not supported everywhere.
 */
function probeDisplayEncoding(renderer: THREE.WebGLRenderer): boolean {
  if (renderer.outputColorSpace !== THREE.SRGBColorSpace) return false;
  const encoded = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  markDisplayEncoded(encoded, renderer);
  const readable = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const vertexShader = 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
  const probe = new THREE.ShaderMaterial({ vertexShader, fragmentShader: PROBE_FRAGMENT, depthTest: false, depthWrite: false });
  const copy = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: 'uniform sampler2D tSource; void main() { gl_FragColor = texture2D( tSource, vec2( 0.5 ) ); }',
    uniforms: { tSource: { value: encoded.texture } },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(probe);
  const pixel = new Uint8Array(4);
  const previousTarget = renderer.getRenderTarget();
  const previousToneMapping = renderer.toneMapping;
  try {
    // The probe needs some operator to be active; which one does not matter.
    if (previousToneMapping === THREE.NoToneMapping) renderer.toneMapping = THREE.LinearToneMapping;
    renderer.setRenderTarget(encoded);
    quad.render(renderer);
    quad.material = copy;
    renderer.setRenderTarget(readable);
    quad.render(renderer);
    renderer.readRenderTargetPixels(readable, 0, 0, 1, 1, pixel);
  } finally {
    renderer.toneMapping = previousToneMapping;
    renderer.setRenderTarget(previousTarget);
    probe.dispose();
    copy.dispose();
    encoded.dispose();
    readable.dispose();
  }
  // 0.5 linear is 188 in sRGB; it would read 128 if it had been left linear.
  return pixel[0] > 200 && pixel[1] > 178 && pixel[1] < 198;
}

/**
 * How edges are smoothed while the scene goes through the float buffer.
 *
 * Multisampling a float target is the best-looking option but it is not cheap: on Apple
 * GPUs (measured: M4 through ANGLE/Metal) a 4x half-float buffer at Retina size doubles the
 * whole frame's GPU time, where the same buffer without MSAA costs nothing measurable. So
 * MSAA is kept for the high tier at ordinary pixel counts, and everything else (Retina,
 * 4K, the medium tier, any device that proves too slow) is smoothed with FXAA inside the
 * composite pass instead.
 */
type AntiAlias = 'msaa' | 'fxaa';

/** Largest scene buffer, in pixels, that is still multisampled (1920×1200 fits, Retina does not). */
const MSAA_MAX_PIXELS = 2.6e6;
const MSAA_SAMPLES = 4;
/** MSAA is dropped for good once frames have been slower than this for a while. */
const SLOW_FRAME = 1 / 45;
const SLOW_SECONDS_BEFORE_FXAA = 2.5;
/** Seconds after the visitor starts before frame times count: shaders are still compiling. */
const WATCHDOG_WARMUP = 3;

interface Chain {
  readonly composer: EffectComposer;
  readonly bloom: BloomPass;
  setAntiAlias(mode: AntiAlias): void;
  dispose(): void;
}

function buildChain(ctx: GameContext): Chain {
  const { renderer, scene, camera } = ctx;
  // Depth is only needed while the scene is drawn, so it is never resolved out of a multisampled buffer.
  const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, resolveDepthBuffer: false });
  target.texture.name = 'Outpost.scene';

  const composer = new EffectComposer(renderer, target);
  // The composer clones the target for its second buffer, and a clone does not carry the flag.
  // No pass swaps buffers, so only the clone (the read buffer) is ever allocated on the GPU.
  const buffers = [composer.renderTarget1, composer.renderTarget2];
  for (const buffer of buffers) {
    markDisplayEncoded(buffer, renderer);
    buffer.resolveDepthBuffer = false;
  }

  const bloom = new BloomPass();
  const composite = new CompositePass(bloom);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(composite);

  const maxSamples = renderer.capabilities.maxSamples;
  let current: AntiAlias | null = null;

  return {
    composer,
    bloom,
    setAntiAlias(requested) {
      const mode: AntiAlias = requested === 'msaa' && maxSamples >= MSAA_SAMPLES ? 'msaa' : 'fxaa';
      if (mode === current) return;
      current = mode;
      const samples = mode === 'msaa' ? MSAA_SAMPLES : 0;
      for (const buffer of buffers) {
        if (buffer.samples === samples) continue;
        buffer.samples = samples;
        // Releases the GPU side; three rebuilds it with the new sample count on next use.
        buffer.dispose();
      }
      composite.setEdgeSmoothing(mode === 'fxaa');
    },
    dispose() {
      bloom.dispose();
      composite.dispose();
      composer.dispose();
    },
  };
}

export function createPostFX(ctx: GameContext): RenderPipeline | null {
  const { renderer, scene, camera, events, quality } = ctx;
  const nofx = ctx.params.get('nofx');
  if (nofx !== null && nofx !== '0') return null;

  // ?aa=msaa|fxaa pins the mode (tests, side-by-side comparisons).
  const forced = ctx.params.get('aa');
  const forcedMode: AntiAlias | null = forced === 'msaa' || forced === 'fxaa' ? forced : null;

  let chain: Chain | null = null;
  let broken = false;
  let width = Math.max(1, renderer.domElement.clientWidth || window.innerWidth);
  let height = Math.max(1, renderer.domElement.clientHeight || window.innerHeight);
  let pixelRatio = quality.settings.pixelRatio;
  let msaaTooSlow = false;
  let slowSeconds = 0;
  let startedSeconds = 0;

  const bufferWidth = (): number => Math.max(1, Math.floor(width * pixelRatio));
  const bufferHeight = (): number => Math.max(1, Math.floor(height * pixelRatio));

  const pickAntiAlias = (): AntiAlias => {
    if (forcedMode) return forcedMode;
    const affordable = quality.settings.tier === 'high' && bufferWidth() * bufferHeight() <= MSAA_MAX_PIXELS;
    return affordable && !msaaTooSlow ? 'msaa' : 'fxaa';
  };

  const configure = (target: Chain): void => {
    target.setAntiAlias(pickAntiAlias());
    // Glow is low-frequency: size it from CSS pixels so a high-DPI screen does not pay four times for it.
    target.bloom.resolutionScale = 0.5 / Math.max(1, pixelRatio);
    // Whole buffer pixels, the same rounding the renderer uses for the canvas.
    target.composer.setSize(bufferWidth(), bufferHeight());
  };

  const fail = (stage: string, err: unknown): void => {
    broken = true;
    console.warn(`[outpost] post-processing failed while ${stage}; rendering directly from now on`, err);
    try {
      chain?.dispose();
    } catch {
      /* already half torn down */
    }
    chain = null;
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
  };

  /** Built on first use, so a device that never enables bloom never allocates (or even probes for) the buffers. */
  const ensureChain = (): Chain | null => {
    if (chain || broken) return chain;
    try {
      const floatTargets = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
      if (!floatTargets || !probeDisplayEncoding(renderer)) {
        broken = true;
        console.warn('[outpost] post-processing is unavailable on this renderer; rendering directly');
        return null;
      }
      chain = buildChain(ctx);
      // The composer would multiply by the renderer's pixel ratio; we hand it buffer pixels ourselves.
      chain.composer.setPixelRatio(1);
      configure(chain);
    } catch (err) {
      fail('building the passes', err);
    }
    return chain;
  };

  /** Hold the frame rate: if multisampling is what makes this device slow, stop multisampling. */
  const watchFrameTime = (dt: number): void => {
    if (msaaTooSlow || forcedMode || !chain || pickAntiAlias() !== 'msaa') return;
    if (!ctx.state.started || ctx.state.paused || document.hidden) return;
    startedSeconds += dt;
    if (startedSeconds < WATCHDOG_WARMUP) return;
    slowSeconds = dt > SLOW_FRAME ? slowSeconds + dt : Math.max(0, slowSeconds - dt);
    if (slowSeconds < SLOW_SECONDS_BEFORE_FXAA) return;
    msaaTooSlow = true;
    chain.setAntiAlias('fxaa');
  };

  const offQuality = events.on('quality:change', ({ settings }) => {
    if (!chain) return;
    if (!settings.bloom) {
      chain.dispose();
      chain = null;
      return;
    }
    try {
      configure(chain);
    } catch (err) {
      fail('changing quality', err);
    }
  });

  return {
    render(dt) {
      if (quality.settings.bloom) {
        const active = ensureChain();
        if (active) {
          try {
            active.composer.render(dt);
            watchFrameTime(dt);
            return;
          } catch (err) {
            fail('rendering', err);
          }
        }
      }
      renderer.render(scene, camera);
    },
    setSize(nextWidth, nextHeight, nextPixelRatio) {
      if (nextWidth === width && nextHeight === height && nextPixelRatio === pixelRatio) return;
      width = nextWidth;
      height = nextHeight;
      pixelRatio = nextPixelRatio;
      if (!chain) return;
      try {
        configure(chain);
      } catch (err) {
        fail('resizing', err);
      }
    },
    dispose() {
      offQuality();
      chain?.dispose();
      chain = null;
    },
  };
}

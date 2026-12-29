/**
 * Post-processing: scene → depth effects → bloom → composite → optional temporal resolve.
 *
 * The scene is rendered into a floating-point buffer that is display-encoded exactly like
 * the canvas: materials tone-map and convert to sRGB in their own shaders, fog and blending
 * happen in the same space, MSAA resolves the same values. The only differences are that
 * nothing is clamped at white and there is more precision. That has two consequences:
 *
 *  - With bloom off (low quality, ?nofx=1) the plain `renderer.render()` path bypasses the
 *    glow and the final colour grade. A place
 *    may ask for that path while the chain stands built (`claimPostAside`: the workshop on
 *    Ceres shows what the chain adds); `postDrawnBy` says which way the last frame went.
 *  - Lamps, plasma and reflected glints keep their energy above white. The bloom filter
 *    extracts highlights in linear light before the composite compresses them for display.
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
import type { GameContext, RenderPipeline, WorldId } from '../types';
import { BloomPass, CompositePass } from './bloom';
import { CinemaPass } from './cinema';
import { prewarmRoot, setSceneTarget } from './prewarm';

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
 * the adaptive path smooths edges in the composite. With adaptive graphics off,
 * MSAA is available on high at ordinary pixel counts.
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
/** Seconds after a world has finished loading before frame times count again: its first frames upload buffers. */
const WATCHDOG_AFTER_LOAD = 2;

interface Chain {
  readonly composer: EffectComposer;
  readonly bloom: BloomPass;
  readonly cinema: CinemaPass;
  /** The buffer the scene is drawn into. */
  readonly sceneBuffer: THREE.WebGLRenderTarget;
  setAntiAlias(mode: AntiAlias): void;
  /**
   * Free the buffers and keep the passes, for a tier without glow: a chain built anew on the
   * way back would link all its programs again in a frame the visitor is looking at.
   */
  release(): void;
  dispose(): void;
}

function buildChain(ctx: GameContext): Chain {
  const { renderer, scene, camera } = ctx;
  const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType });
  target.texture.name = 'Zemanister.scene';

  const composer = new EffectComposer(renderer, target);
  // The composer clones the target for its second buffer, and a clone does not carry the flag.
  // No pass swaps buffers, so only the clone (the read buffer) is ever allocated on the GPU.
  const buffers = [composer.renderTarget1, composer.renderTarget2];
  for (const buffer of buffers) {
    markDisplayEncoded(buffer, renderer);
  }
  // Transparent water leaves the solid geometry in this depth texture. The
  // same depth drives AO, shafts, exposure time and the reflection history.
  composer.readBuffer.depthTexture = new THREE.DepthTexture(2, 2);
  composer.readBuffer.depthTexture.name = 'Zemanister.depth';

  const bloom = new BloomPass(renderer.extensions.has('EXT_color_buffer_float'));
  const cinema = new CinemaPass(ctx);
  const composite = new CompositePass(bloom, cinema);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(cinema);
  composer.addPass(bloom);
  composer.addPass(composite);
  // The chain is built behind the loading card (or in the frame of a change of tier). The
  // form of the last pass that is not in use yet is linked now too: the watchdog changes
  // over while the visitor drives.
  composite.warm(renderer);

  const maxSamples = renderer.capabilities.maxSamples;
  let current: AntiAlias | null = null;

  return {
    composer,
    bloom,
    cinema,
    // The render pass draws into the composer's read buffer; no pass ever swaps the two.
    sceneBuffer: composer.readBuffer,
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
    release() {
      // Only the GPU side goes: three allocates a target again the next time it is drawn into.
      for (const buffer of buffers) buffer.dispose();
      bloom.release();
      cinema.release();
    },
    dispose() {
      bloom.dispose();
      cinema.dispose();
      composite.dispose();
      composer.dispose();
    },
  };
}

/**
 * The pipeline in use, for whoever cannot be handed it (tests, the debug overlay): the game
 * owns the one made at boot. Null before boot.
 */
let current: RenderPipeline | null = null;
export function currentPipeline(): RenderPipeline | null {
  return current;
}

/** Live readings while a post chain exists. */
export let cinemaDebug: CinemaPass['debug'] | undefined;

/**
 * A place that shows what the chain adds (the workshop on Ceres) may ask for the scene to be
 * drawn straight to the canvas, as on a tier without glow: while `wanted()` says so and
 * `world` is the one in the picture. Never in photo mode, which asked for the glow when it
 * opened. One claim; returns its release. `wanted` is asked once a frame: no throw, no
 * allocation. The pipeline owns it, as the edge owns `claimFlat`.
 */
let aside: { world: WorldId; wanted: () => boolean } | null = null;
export function claimPostAside(world: WorldId, wanted: () => boolean): () => void {
  const claim = { world, wanted };
  aside = claim;
  return () => {
    if (aside === claim) aside = null;
  };
}
/** How the last frame was drawn: through the chain, straight because a claim stood the chain aside, or straight because this tier or renderer has none. */
let drawnBy: 'chain' | 'aside' | 'none' = 'none';
export function postDrawnBy(): 'chain' | 'aside' | 'none' {
  return drawnBy;
}

/**
 * A frame links only the programs of what the camera sees; the rest would link, one stall
 * each, as the visitor first drives up to it. So the whole scene is compiled, hidden things
 * included, with the first frame (the loading card is still up) and again with the first
 * frame after a change of tier, which alters every lit program. `run` is called before each
 * frame is drawn; `prewarm` is the pipeline's own.
 */
function sceneWarmer(ctx: GameContext, prewarm: (root: THREE.Object3D) => Promise<void>): { run(): void; dispose(): void } {
  let due = true;
  const off = ctx.events.on('quality:change', () => {
    due = true;
  });
  return {
    run() {
      if (!due) return;
      due = false;
      void prewarm(ctx.scene);
    },
    dispose: off,
  };
}

/**
 * ?nofx=1: no post chain at all. Still a pipeline, so that a world can be compiled before
 * it is shown whichever way the picture is drawn.
 */
function createDirect(ctx: GameContext): RenderPipeline {
  const { renderer, scene, camera } = ctx;
  setSceneTarget(null);
  const prewarm = (root: THREE.Object3D): Promise<void> => prewarmRoot(ctx, root);
  const warmer = sceneWarmer(ctx, prewarm);
  return {
    render() {
      warmer.run();
      renderer.render(scene, camera);
    },
    setSize() {
      // The game sizes the renderer itself; there are no buffers of our own.
    },
    prewarm,
    dispose: warmer.dispose,
  };
}

export function createPostFX(ctx: GameContext): RenderPipeline {
  cinemaDebug = undefined;
  const { renderer, scene, camera, events, quality } = ctx;
  const nofx = ctx.params.get('nofx');
  if (nofx !== null && nofx !== '0') {
    current = createDirect(ctx);
    return current;
  }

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
  let wasLoading = false;
  let photo = false;

  const bufferWidth = (): number => Math.max(1, Math.floor(width * pixelRatio));
  const bufferHeight = (): number => Math.max(1, Math.floor(height * pixelRatio));

  const pickAntiAlias = (): AntiAlias => {
    if (forcedMode) return forcedMode;
    if (quality.adaptive) return 'fxaa';
    const affordable = quality.settings.tier === 'high' && bufferWidth() * bufferHeight() <= MSAA_MAX_PIXELS;
    return affordable && !msaaTooSlow ? 'msaa' : 'fxaa';
  };

  const configure = (target: Chain): void => {
    const aa = pickAntiAlias();
    target.setAntiAlias(aa);
    photo = ctx.state.photo;
    const temporal = aa === 'fxaa' && forcedMode === null && quality.settings.tier === 'high' && !ctx.reducedMotion && !photo;
    target.cinema.configure(bufferWidth(), bufferHeight(), temporal);
    // Two saved blur passes pay for the depth and history draws.
    target.bloom.levelCount = quality.adaptive ? 4 : 5;
    // Glow is low-frequency: size it from CSS pixels so a high-DPI screen does not pay four times for it.
    target.bloom.resolutionScale = (quality.adaptive ? 0.4 : 0.5) / Math.max(1, pixelRatio);
    // Quality.viewport already accounts for both GPU pressure and the pixel
    // budget. Keep scene, depth, history and canvas pixels aligned.
    target.composer.setSize(bufferWidth(), bufferHeight());
  };

  const fail = (stage: string, err: unknown): void => {
    broken = true;
    console.warn(`[zemanister] post-processing failed while ${stage}; rendering directly from now on`, err);
    try {
      chain?.dispose();
    } catch {
      /* already half torn down */
    }
    chain = null;
    cinemaDebug = undefined;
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
        console.warn('[zemanister] post-processing is unavailable on this renderer; rendering directly');
        return null;
      }
      chain = buildChain(ctx);
      cinemaDebug = chain.cinema.debug;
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
    // A place is showing the engine's own workings (`GameState.inspecting`): those frames say nothing about multisampling.
    if (ctx.state.inspecting) {
      slowSeconds = 0;
      return;
    }
    if (!ctx.state.started || ctx.state.paused || document.hidden) return;
    // A world being built or compiled makes slow frames that say nothing about multisampling;
    // nor do the first frames after it, which upload what was built.
    if (ctx.worlds.loading) {
      wasLoading = true;
      slowSeconds = 0;
      return;
    }
    if (wasLoading) {
      wasLoading = false;
      startedSeconds = Math.min(startedSeconds, WATCHDOG_WARMUP - WATCHDOG_AFTER_LOAD);
    }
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
      // The memory is given back; the passes stay, so the way back to a tier with glow links nothing.
      chain.release();
      return;
    }
    try {
      configure(chain);
    } catch (err) {
      fail('changing quality', err);
    }
  });
  const offExpedition = events.on('expedition:scene', () => chain?.cinema.invalidate());

  // With the chain on, the scene is drawn into its buffer; without it (the low tier, a
  // renderer that cannot do it), straight to the canvas.
  setSceneTarget(() => (quality.settings.bloom && chain ? chain.sceneBuffer : null));

  const prewarm = (root: THREE.Object3D): Promise<void> => {
    // Before the first frame the chain is not built yet: build it now, so the programs are
    // compiled against the buffer they will be drawn into.
    if (quality.settings.bloom) ensureChain();
    return prewarmRoot(ctx, root);
  };
  const warmer = sceneWarmer(ctx, prewarm);

  current = {
    render(dt) {
      warmer.run();
      if (quality.settings.bloom) {
        // Stood aside for a place that asked (claimPostAside): the frame goes straight to the canvas, the chain stays built.
        let stood = false;
        if (aside !== null && !ctx.state.photo && ctx.worlds.shown === aside.world) {
          try {
            stood = aside.wanted();
          } catch {
            stood = false;
          }
        }
        const active = stood ? null : ensureChain();
        if (active) {
          try {
            if (photo !== ctx.state.photo) configure(active);
            active.cinema.begin(dt, active.sceneBuffer);
            try {
              active.composer.render(dt);
            } finally {
              active.cinema.finish();
            }
            watchFrameTime(dt);
            drawnBy = 'chain';
            return;
          } catch (err) {
            fail('rendering', err);
          }
        }
        drawnBy = stood && chain ? 'aside' : 'none';
      } else drawnBy = 'none';
      chain?.cinema.invalidate();
      renderer.render(scene, camera);
    },
    prewarm,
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
      offExpedition();
      warmer.dispose();
      chain?.dispose();
      cinemaDebug = undefined;
      chain = null;
      setSceneTarget(null);
    },
  };
  return current;
}

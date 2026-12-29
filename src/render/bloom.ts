/**
 * Glow for surfaces that are brighter than display white.
 *
 * The scene buffer this reads is display-encoded exactly like the canvas (tone-mapped,
 * sRGB) but floating point. The bright pass isolates HDR lamps, the sun and reflected
 * glints with a soft knee so narrow lights fade smoothly across pixels in motion.
 *
 * The blur is a small mip pyramid: filtered downsamples, then tent-filtered upsamples
 * accumulated on the way back up. Two passes build on it: `BloomPass` produces the glow
 * texture, `CompositePass` adds it to the scene and writes the final image (smoothing edges
 * on the way, when the scene buffer could not be multisampled).
 */
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { GLSL_CINEMA, type CinemaPass } from './cinema';
import { SCREEN_INK_ALPHA } from './screen';

const LEVELS = 5;

/**
 * What glows, and how strongly: written by the sky from the look on show (a bright day sky
 * raises the threshold and thins the glow, so holograms over it do not wash to white), read
 * by both passes every frame. Plain uniforms: changing them compiles nothing.
 */
export const GLOW = {
  /** Midpoint of the soft knee (display-linear, 1 = white). Just under 1 so soft teal lamps still register. */
  threshold: 0.95,
  /** How much of the glow is added back onto the picture. */
  strength: 0.9,
};

/** Gain, contrast, saturation and temperature. Shared by both composite programs. */
export const GRADE = new THREE.Vector4(1, 0.16, 1, 0);

/**
 * Alpha written (additively) by point sprites that must stay sharp: stars, dust motes.
 * Edge smoothing would smear a three-pixel dot into a cross, so the composite pass leaves
 * alone any pixel whose neighbourhood carries more alpha than opaque geometry ever writes.
 */
export const KEEP_SHARP_ALPHA = 8;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

const GLSL_TRANSFER = /* glsl */ `
// Bit test rather than isnan(): drivers that compile with fast-math may fold isnan() to false.
bool notFinite( vec3 c ) {
	uvec3 exponent = floatBitsToUint( c ) & 0x7F800000u;
	return any( equal( exponent, uvec3( 0x7F800000u ) ) );
}
vec3 displayToLinear( vec3 c ) {
	return mix( pow( c * 0.9478672986 + 0.0521327014, vec3( 2.4 ) ), c * 0.0773993808, vec3( lessThanEqual( c, vec3( 0.04045 ) ) ) );
}
vec3 linearToDisplay( vec3 c ) {
	return mix( pow( c, vec3( 0.41666 ) ) * 1.055 - 0.055, c * 12.92, vec3( lessThanEqual( c, vec3( 0.0031308 ) ) ) );
}
`;

/** Box-filter highlights down to bloom resolution after applying the soft threshold. */
const BRIGHT_FRAGMENT = /* glsl */ `
uniform sampler2D tScene;
uniform vec2 uTap;
uniform float uThreshold;
varying vec2 vUv;
${GLSL_TRANSFER}

vec3 excess( vec2 uv ) {
	vec3 encoded = texture2D( tScene, uv ).rgb;
	// A NaN or runaway value from any shader in the scene would otherwise smear across the whole screen.
	if ( notFinite( encoded ) ) return vec3( 0.0 );
	vec3 color = displayToLinear( clamp( encoded, 0.0, 6.0 ) );
	float peak = max( color.r, max( color.g, color.b ) );
	float delta = peak - uThreshold;
	const float knee = 0.14;
	float soft = clamp( delta + knee, 0.0, 2.0 * knee );
	float energy = max( delta, soft * soft / ( 4.0 * knee ) );
	// Scale rather than subtract: the glow keeps the hue of whatever is glowing.
	return color * ( energy / max( peak, 1e-4 ) );
}

void main() {
	vec3 sum = excess( vUv + vec2( - uTap.x, - uTap.y ) )
		+ excess( vUv + vec2( uTap.x, - uTap.y ) )
		+ excess( vUv + vec2( - uTap.x, uTap.y ) )
		+ excess( vUv + vec2( uTap.x, uTap.y ) );
	gl_FragColor = vec4( sum * 0.25, 1.0 );
}
`;

/** 13-tap downsample: wide enough that small bright things do not shimmer as they move. */
const DOWN_FRAGMENT = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
varying vec2 vUv;

vec3 tap( float x, float y ) {
	return texture2D( tSource, vUv + uTexel * vec2( x, y ) ).rgb;
}

void main() {
	vec3 centre = tap( 0.0, 0.0 );
	vec3 inner = tap( - 1.0, - 1.0 ) + tap( 1.0, - 1.0 ) + tap( - 1.0, 1.0 ) + tap( 1.0, 1.0 );
	vec3 corners = tap( - 2.0, - 2.0 ) + tap( 2.0, - 2.0 ) + tap( - 2.0, 2.0 ) + tap( 2.0, 2.0 );
	vec3 edges = tap( 0.0, - 2.0 ) + tap( - 2.0, 0.0 ) + tap( 2.0, 0.0 ) + tap( 0.0, 2.0 );
	gl_FragColor = vec4( centre * 0.125 + inner * 0.125 + corners * 0.03125 + edges * 0.0625, 1.0 );
}
`;

/** 3×3 tent upsample of the next-smaller level. */
const UP_FRAGMENT = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uGain;
varying vec2 vUv;

vec3 tap( float x, float y ) {
	// A slight horizontal bias builds up across the pyramid, strongest in the wide halo.
	return texture2D( tSource, vUv + uTexel * vec2( 1.42 * x, 0.95 * y ) ).rgb;
}

void main() {
	vec3 sum = tap( 0.0, 0.0 ) * 4.0
		+ ( tap( - 1.0, 0.0 ) + tap( 1.0, 0.0 ) + tap( 0.0, - 1.0 ) + tap( 0.0, 1.0 ) ) * 2.0
		+ tap( - 1.0, - 1.0 ) + tap( 1.0, - 1.0 ) + tap( - 1.0, 1.0 ) + tap( 1.0, 1.0 );
	gl_FragColor = vec4( sum * ( uGain / 16.0 ), 1.0 );
}
`;

const COMPOSITE_FRAGMENT = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uStrength;
uniform vec4 uGrade;
uniform vec2 uPixel;
varying vec2 vUv;
${GLSL_TRANSFER}

// Retain headroom for coloured lights. Bound FXAA's input at two display whites.
vec3 sceneAt( vec2 uv, vec3 fallback ) {
	vec3 color = texture2D( tScene, uv ).rgb;
	return notFinite( color ) ? fallback : clamp( color, 0.0, 2.0 );
}

// The same, also keeping track of the largest alpha seen.
vec3 sceneAt( vec2 uv, vec3 fallback, inout float marker ) {
	vec4 texel = texture2D( tScene, uv );
	marker = max( marker, texel.a );
	return notFinite( texel.rgb ) ? fallback : clamp( texel.rgb, 0.0, 2.0 );
}

// One NaN sample (flat shading derives normals from derivatives, which degenerate now and then)
// poisons the whole pixel when a float buffer is resolved. Rebuild such a pixel from its neighbours.
vec3 sceneCentre( out float marker ) {
	vec4 texel = texture2D( tScene, vUv );
	marker = texel.a;
	vec3 color = texel.rgb;
	if ( ! notFinite( color ) ) return clamp( color, 0.0, 2.0 );
	vec4 sum = vec4( 0.0 );
	vec3 near;
	near = texture2D( tScene, vUv + vec2( uPixel.x, 0.0 ) ).rgb; if ( ! notFinite( near ) ) sum += vec4( near, 1.0 );
	near = texture2D( tScene, vUv - vec2( uPixel.x, 0.0 ) ).rgb; if ( ! notFinite( near ) ) sum += vec4( near, 1.0 );
	near = texture2D( tScene, vUv + vec2( 0.0, uPixel.y ) ).rgb; if ( ! notFinite( near ) ) sum += vec4( near, 1.0 );
	near = texture2D( tScene, vUv - vec2( 0.0, uPixel.y ) ).rgb; if ( ! notFinite( near ) ) sum += vec4( near, 1.0 );
	return sum.a > 0.0 ? clamp( sum.rgb / sum.a, 0.0, 2.0 ) : vec3( 0.0 );
}

#ifdef EDGE_SMOOTHING

	// Compact FXAA: find the edge direction from the four diagonal neighbours and blur along it.
	const vec3 LUMA = vec3( 0.299, 0.587, 0.114 );
	const float KEEP_SHARP = ${(KEEP_SHARP_ALPHA / 2).toFixed(1)};
	uniform float uInlineDetail;

	vec3 smoothEdges( vec3 centre, float marker, float smoothing ) {
		float lumaNW = dot( sceneAt( vUv + vec2( - uPixel.x, - uPixel.y ), centre, marker ), LUMA );
		float lumaNE = dot( sceneAt( vUv + vec2( uPixel.x, - uPixel.y ), centre, marker ), LUMA );
		float lumaSW = dot( sceneAt( vUv + vec2( - uPixel.x, uPixel.y ), centre, marker ), LUMA );
		float lumaSE = dot( sceneAt( vUv + vec2( uPixel.x, uPixel.y ), centre, marker ), LUMA );
		if ( marker > KEEP_SHARP ) return centre;
		float lumaM = dot( centre, LUMA );
		float lumaMin = min( lumaM, min( min( lumaNW, lumaNE ), min( lumaSW, lumaSE ) ) );
		float lumaMax = max( lumaM, max( max( lumaNW, lumaNE ), max( lumaSW, lumaSE ) ) );
		float contrast = lumaMax - lumaMin;
		// With no history pass, recover fine luminance detail here. Reuse
		// FXAA's neighbourhood and leave high-contrast edges to the smoother.
		float fine = lumaM - 0.25 * ( lumaNW + lumaNE + lumaSW + lumaSE );
		float gain = uInlineDetail * ( 1.0 - smoothstep( 0.20, 0.62, contrast ) );
		float amount = clamp( fine * gain, -0.042, 0.042 ) * smoothstep( 0.01, 0.04, contrast );
		if ( contrast < max( 0.03, lumaMax * 0.1 ) ) return max( centre + amount, 0.0 );

		vec2 along = vec2( ( lumaSW + lumaSE ) - ( lumaNW + lumaNE ), ( lumaNW + lumaSW ) - ( lumaNE + lumaSE ) );
		float reduce = max( ( lumaNW + lumaNE + lumaSW + lumaSE ) * 0.03125, 0.0078125 );
		along = clamp( along / ( min( abs( along.x ), abs( along.y ) ) + reduce ), - 4.0, 4.0 ) * uPixel;

		vec3 narrow = 0.5 * ( sceneAt( vUv - along / 6.0, centre ) + sceneAt( vUv + along / 6.0, centre ) );
		vec3 wide = 0.5 * narrow + 0.25 * ( sceneAt( vUv - along * 0.5, centre ) + sceneAt( vUv + along * 0.5, centre ) );
		float lumaWide = dot( wide, LUMA );
		vec3 edge = ( lumaWide < lumaMin || lumaWide > lumaMax ) ? narrow : wide;
		return max( mix( centre, edge, smoothing ) + amount, 0.0 );
	}

#endif

${GLSL_CINEMA}
vec3 grade( vec3 radiance ) {
	// Lens falloff precedes highlight compression, so lamps stay bright at the edges.
	vec2 offset = vUv - 0.5;
	radiance *= uGrade.x * ( 1.0 - 0.29 * smoothstep( 0.02, 0.48, dot( offset, offset ) ) );
	float peak = max( radiance.r, max( radiance.g, radiance.b ) );
	if ( peak > 0.78 ) {
		float white = 1.0 - 0.0484 / ( peak - 0.56 );
		radiance *= white / peak;
		// The very hottest cores lose some dye, with colour left in the surrounding glow.
		radiance = mix( radiance, vec3( white ), 0.45 * smoothstep( 1.3, 5.0, peak ) );
	}
	vec3 c = linearToDisplay( radiance );
	float y = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	// Give muted colours more of the saturation change than bright signage.
	float chroma = max( c.r, max( c.g, c.b ) ) - min( c.r, min( c.g, c.b ) );
	float vibrance = 1.0 - smoothstep( 0.18, 0.78, chroma );
	float body = 4.0 * y * ( 1.0 - y );
	float sun = smoothstep( 0.36, 0.83, y );
	c = mix( vec3( y ), c, 0.94 + 0.09 * body + ( uGrade.z - 1.0 ) * vibrance );
	// Preserve black and white. Balance the shadows against the warm key.
	vec3 split = mix( vec3( -0.03, 0.013, 0.032 ), vec3( 0.024, 0.007, -0.022 ), sun );
	c += body * ( uGrade.y * ( y - 0.56 ) + split + uGrade.w * vec3( 0.97, -0.18, -1.07 ) );
	return clamp( c, 0.0, 1.0 );
}

void main() {
	float marker;
	vec3 scene = sceneCentre( marker );
	// These signs already have coverage-filtered lettering at the unjittered
	// position. A moving camera must not blend their strokes with past frames.
	bool ink = marker > ${(SCREEN_INK_ALPHA * 0.75).toFixed(1)};
	#ifdef EDGE_SMOOTHING
		// A long filter can bridge two strokes of the same letter. Retain the
		// centre sample, especially where time already smooths edges.
		if ( ! ink ) scene = smoothEdges( scene, marker, uAccumulate > 0.0 ? 0.46 : 0.62 );
	#endif
	vec3 bloom = texture2D( tBloom, vUv ).rgb * uStrength;
	float depth = uEnhance ? texture2D( tDepth, vUv ).r : 1.0;
	float z = eyeZ( depth );
	vec4 fx = uEnhance ? texture2D( tOptics, vUv ) : vec4( 0.0 );
	vec4 previous = uToPrevious * vec4( 2.0 * vUv - 1.0, 2.0 * depth - 1.0, 1.0 );
	vec2 oldUV = 0.5 + 0.5 * previous.xy / max( previous.w, 0.00001 );
	if ( ! ink && uShutter > 0.0 ) scene = shutter( scene, oldUV - vUv, z );
	float ao = depth < 0.999999 ? fx.r : 0.0;
	vec3 color = grade( displayToLinear( scene ) * ( 1.0 - ao ) + bloom + fx.gba * fx.gba * 0.5 );
	if ( ! ink && uAccumulate > 0.0 ) color = temporal( color, oldUV, previous.w * z );
	// The glow is a smooth gradient over a dark sky: dither it or it bands in 8 bits.
	float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
	float distanceCode = uRecord ? log2( 1.0 + z ) / 12.0 : 1.0;
	gl_FragColor = vec4( min( color, 1.0 ) + ( noise - 0.5 ) / 255.0, distanceCode );
}
`;

function quadMaterial(name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name,
    vertexShader: VERTEX,
    fragmentShader,
    uniforms,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

export class BloomPass extends Pass {
  levelCount = LEVELS;
  /** How much each wider blur level contributes relative to the one below it: lower is tighter. */
  spread = 0.83;
  /** Bloom resolution relative to the scene buffer (level 0). Set before `setSize`. */
  resolutionScale = 0.5;

  private readonly levels: THREE.WebGLRenderTarget[] = [];
  private readonly texels: THREE.Vector2[] = [];
  private readonly tap = new THREE.Vector2();
  private readonly quad = new FullScreenQuad();
  private readonly bright: THREE.ShaderMaterial;
  private readonly down: THREE.ShaderMaterial;
  private readonly upAdd: THREE.ShaderMaterial;
  private readonly upFinal: THREE.ShaderMaterial;

  constructor(packed = false) {
    super();
    this.needsSwap = false;

    // The blur only accumulates positive RGB. R11F_G11F_B10F keeps the HDR
    // range in four bytes per pixel. The full scene still needs signed RGBA16F.
    for (let i = 0; i < LEVELS; i++) {
      const target = new THREE.WebGLRenderTarget(2, 2, {
        format: packed ? THREE.RGBFormat : THREE.RGBAFormat,
        type: packed ? THREE.UnsignedInt101111Type : THREE.HalfFloatType,
        depthBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: false,
      });
      target.texture.name = `Bloom.level${i}`;
      this.levels.push(target);
      this.texels.push(new THREE.Vector2(0.5, 0.5));
    }

    this.bright = quadMaterial('BloomBright', BRIGHT_FRAGMENT, {
      tScene: { value: null },
      uTap: { value: this.tap },
      uThreshold: { value: GLOW.threshold },
    });
    this.down = quadMaterial('BloomDown', DOWN_FRAGMENT, {
      tSource: { value: null },
      uTexel: { value: this.texels[0] },
    });
    this.upAdd = quadMaterial('BloomUpAdd', UP_FRAGMENT, {
      tSource: { value: null },
      uTexel: { value: this.texels[0] },
      uGain: { value: this.spread },
    });
    this.upAdd.blending = THREE.CustomBlending;
    this.upAdd.blendEquation = THREE.AddEquation;
    this.upAdd.blendSrc = THREE.OneFactor;
    this.upAdd.blendDst = THREE.OneFactor;
    this.upFinal = quadMaterial('BloomUpFinal', UP_FRAGMENT, {
      tSource: { value: null },
      uTexel: { value: this.texels[0] },
      uGain: { value: 1 },
    });
  }

  /** The finished glow, at bloom resolution, in linear light. */
  get texture(): THREE.Texture {
    return this.levels[0].texture;
  }

  /** `width` × `height` is the size of the scene buffer in pixels. */
  override setSize(width: number, height: number): void {
    let w = Math.max(2, Math.round(width * this.resolutionScale));
    let h = Math.max(2, Math.round(height * this.resolutionScale));
    // Four bilinear taps, a quarter of the reduction apart, cover the source footprint with no gaps.
    this.tap.set(0.25 / w, 0.25 / h);
    for (let i = 0; i < LEVELS; i++) {
      this.levels[i].setSize(w, h);
      this.texels[i].set(1 / w, 1 / h);
      w = Math.max(2, Math.round(w / 2));
      h = Math.max(2, Math.round(h / 2));
    }
  }

  override render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const { levels, texels, quad } = this;
    const autoClear = renderer.autoClear;
    // The upsamples accumulate into levels that already hold their downsample.
    renderer.autoClear = false;

    this.bright.uniforms.tScene.value = readBuffer.texture;
    this.bright.uniforms.uThreshold.value = GLOW.threshold;
    quad.material = this.bright;
    renderer.setRenderTarget(levels[0]);
    quad.render(renderer);

    quad.material = this.down;
    for (let i = 1; i < this.levelCount; i++) {
      this.down.uniforms.tSource.value = levels[i - 1].texture;
      this.down.uniforms.uTexel.value = texels[i - 1];
      renderer.setRenderTarget(levels[i]);
      quad.render(renderer);
    }

    quad.material = this.upAdd;
    this.upAdd.uniforms.uGain.value = this.spread;
    for (let i = this.levelCount - 2; i >= 1; i--) {
      this.upAdd.uniforms.tSource.value = levels[i + 1].texture;
      this.upAdd.uniforms.uTexel.value = texels[i + 1];
      renderer.setRenderTarget(levels[i]);
      quad.render(renderer);
    }

    // Level 0 still holds the unblurred bright pass. Replace it rather than add to it:
    // at bloom resolution it would show as blocky copies of every glowing shape.
    let weight = 0;
    for (let i = 0, w = 1; i < this.levelCount - 1; i++, w *= this.spread) weight += w;
    quad.material = this.upFinal;
    this.upFinal.uniforms.tSource.value = levels[1].texture;
    this.upFinal.uniforms.uTexel.value = texels[1];
    this.upFinal.uniforms.uGain.value = 1 / weight;
    renderer.setRenderTarget(levels[0]);
    quad.render(renderer);

    renderer.autoClear = autoClear;
  }

  /** Give the blur's buffers back and keep the programs: three allocates the buffers again on the next render. */
  release(): void {
    for (const level of this.levels) level.dispose();
  }

  override dispose(): void {
    for (const level of this.levels) level.dispose();
    this.bright.dispose();
    this.down.dispose();
    this.upAdd.dispose();
    this.upFinal.dispose();
  }
}

/** Final pass: scene (+ optional edge smoothing) + glow → the canvas. */
export class CompositePass extends Pass {
  private readonly quad = new FullScreenQuad();
  /**
   * The pass with and without edge smoothing: the same source, one program each. Two
   * materials rather than one whose define is flipped, because a flipped define links its
   * program in the frame that first draws it, and that frame is one the visitor drives through.
   */
  private readonly plain: THREE.ShaderMaterial;
  private readonly smoothed: THREE.ShaderMaterial;
  private readonly uniforms: {
    tScene: THREE.IUniform<THREE.Texture | null>;
    tBloom: THREE.IUniform<THREE.Texture | null>;
    uStrength: THREE.IUniform<number>;
    uGrade: THREE.IUniform<THREE.Vector4>;
    uPixel: THREE.IUniform<THREE.Vector2>;
  };
  private readonly savedViewport = new THREE.Vector4();
  private readonly savedScissor = new THREE.Vector4();

  constructor(private readonly bloom: BloomPass, private readonly cinema: CinemaPass) {
    super();
    this.needsSwap = false;
    this.uniforms = {
      ...cinema.uniforms,
      tScene: { value: null },
      tBloom: { value: null },
      uStrength: { value: GLOW.strength },
      uGrade: { value: GRADE },
      uPixel: { value: new THREE.Vector2(1, 1) },
    };
    // One set of uniforms for both: whichever draws reads the same values.
    this.plain = quadMaterial('BloomComposite', COMPOSITE_FRAGMENT, this.uniforms);
    this.smoothed = quadMaterial('BloomCompositeSmoothed', COMPOSITE_FRAGMENT, this.uniforms);
    this.smoothed.defines.EDGE_SMOOTHING = '';
    this.quad.material = this.plain;
  }

  /** Anti-alias in this pass. For when the scene buffer is not multisampled. Links nothing once `warm` has run. */
  setEdgeSmoothing(enabled: boolean): void {
    this.quad.material = enabled ? this.smoothed : this.plain;
  }

  /**
   * Link both forms and draw each once, into one pixel of the canvas (where this pass, the
   * last of the chain, writes). Call it while the loading card is up or just before a frame
   * is drawn: the frame covers the pixel. After it, changing over costs nothing.
   */
  warm(renderer: THREE.WebGLRenderer): void {
    const inUse = this.quad.material;
    const target = renderer.getRenderTarget();
    const viewport = renderer.getViewport(this.savedViewport);
    const scissor = renderer.getScissor(this.savedScissor);
    const scissorTest = renderer.getScissorTest();
    const pixel = 1 / renderer.getPixelRatio();
    try {
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, pixel, pixel);
      renderer.setScissor(0, 0, pixel, pixel);
      renderer.setScissorTest(true);
      // Nothing to read yet: the buffers may not exist. An unset sampler reads black.
      this.uniforms.tScene.value = null;
      this.uniforms.tBloom.value = null;
      this.quad.material = this.plain;
      this.quad.render(renderer);
      this.quad.material = this.smoothed;
      this.quad.render(renderer);
    } finally {
      this.quad.material = inUse;
      renderer.setViewport(viewport);
      renderer.setScissor(scissor);
      renderer.setScissorTest(scissorTest);
      renderer.setRenderTarget(target);
    }
  }

  override setSize(width: number, height: number): void {
    this.uniforms.uPixel.value.set(1 / width, 1 / height);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const uniforms = this.uniforms;
    uniforms.tScene.value = readBuffer.texture;
    uniforms.tBloom.value = this.bloom.texture;
    uniforms.uStrength.value = GLOW.strength;
    const output = this.renderToScreen ? null : writeBuffer;
    const history = this.cinema.output;
    renderer.setRenderTarget(history ?? output);
    this.quad.render(renderer);
    if (history) this.cinema.present(renderer, output);
  }

  override dispose(): void {
    this.plain.dispose();
    this.smoothed.dispose();
  }
}

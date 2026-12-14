/**
 * One layer of cloud above the horizon: fat flat-toned heaps over Earth, a mottled ceiling
 * over Venus, long streaks tearing past over Neptune. All from four numbers and two colours
 * of a look.
 *
 * A pass of its own, drawn after the stars and the bodies of the sky, so a cloud passes in
 * front of a moon and the sky's own shader pays nothing for worlds without clouds. Nothing is
 * drawn under the horizon: a world with no ground builds its own deck down there.
 */
import * as THREE from 'three';
import type { SkyLook } from './looks';
import {
  GLSL_CEILING,
  GLSL_DITHER,
  GLSL_NOISE_2D,
  GLSL_SKY_PROJECT,
  GLSL_SKY_STANDS,
  SKY_FADE_BLENDING,
  SKY_ORDER,
  SKY_SINK,
  SKY_TURN,
  SUN_DIRECTION,
} from './shared';

/** Height of the layer above the ground, metres: turns a drift in m/s into a speed across the sky. */
const LAYER_HEIGHT = 600;

// Painted on a cube round the camera, like the sky itself: the cube is drawn where it is, and
// the fragment shader asks which part of the sky each pixel looks at (`skyStands`).
const VERTEX = /* glsl */ `
varying vec3 vDirection;
${GLSL_SKY_PROJECT}
void main() {
	vDirection = position;
	gl_Position = skyProjectSeen( position );
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uHorizon;
uniform vec3 uSunDirection;
uniform vec2 uAlong;
uniform vec2 uOffset;
uniform float uCover;
uniform float uFade;
uniform float uScale;
uniform float uStretch;
uniform float uDetail;
uniform float uFlash;
uniform float uSunClear;
uniform float uPart;
uniform vec4 uClear[ CLEARINGS ];
varying vec3 vDirection;
${GLSL_NOISE_2D}
${GLSL_DITHER}
${GLSL_CEILING}
${GLSL_SKY_STANDS}

float heaps( vec2 p ) {
	float sum = skyNoise2( p ) * 0.56 + skyNoise2( p * 2.13 + vec2( 17.3, 5.1 ) ) * 0.29;
	if ( uDetail > 0.6 ) sum += skyNoise2( p * 4.31 + vec2( 3.7, 29.9 ) ) * 0.15;
	else sum /= 0.85;
	return sum;
}

void main() {
	vec3 direction = skyStands( normalize( vDirection ) );
	float height = direction.y;
	if ( height <= 0.003 || uCover <= 0.0 ) discard;

	// Where the view ray meets a flat layer overhead, in layer heights. The small term bends
	// the layer down towards the horizon, so it meets it instead of running out to infinity.
	vec2 plane = direction.xz / ( height + 0.07 ) - uOffset;
	vec2 across = vec2( - uAlong.y, uAlong.x );
	vec2 p = vec2( dot( plane, uAlong ) / uStretch, dot( plane, across ) ) * ( 1.5 * uScale );

	// As much of the sky as the look asks for: the noise is spread about a half.
	float threshold = 0.71 - 0.42 * uCover;
	float towards = max( dot( direction, uSunDirection ), 0.0 );
	// Where the sun has a disc it stands in a clearing: a layer that never moves must not hide it for good.
	float density = heaps( p );
	// The clearing's edge follows the cloud's own grain, or it would be a hole cut with a compass.
	float ragged = ( density - 0.5 ) * 0.05;
	density -= 0.32 * uSunClear * smoothstep( 0.94, 0.998, towards + ragged );
	// So do the moons and planets of this sky.
	for ( int i = 0; i < CLEARINGS; i ++ ) {
		density -= 0.32 * uPart * smoothstep( uClear[ i ].w - 0.045, uClear[ i ].w + 0.004, dot( direction, uClear[ i ].xyz ) + ragged );
	}
	float edge = max( fwidth( density ) * 1.5, 0.012 );
	float body = smoothstep( threshold - edge, threshold + edge, density );
	if ( body <= 0.0 ) discard;

	// Lit where there is less cloud towards the sun, in three flat tones, darker where the heap is deep.
	float depth = clamp( ( density - threshold ) / 0.22, 0.0, 1.0 );
	float tone = 1.0 - 0.55 * depth;
	if ( uDetail > 0.6 ) {
		vec2 sunward = normalize( uSunDirection.xz );
		vec2 shift = vec2( dot( sunward, uAlong ) / uStretch, dot( sunward, across ) ) * 0.22;
		tone = clamp( 0.55 + ( heaps( p ) - heaps( p + shift ) ) * 5.0 - 0.3 * depth, 0.0, 1.0 );
	}
	float steps = tone * 3.0;
	tone = ( floor( steps ) + smoothstep( 0.35, 0.65, fract( steps ) ) ) / 3.0;
	// A silver edge where the sun stands behind.
	tone = min( 1.0, tone + 0.35 * towards * towards * towards * towards * ( 1.0 - depth ) );
	vec3 color = mix( uShade, uLit, tone );
	color += color * ( 0.9 * uFlash );

	// Far clouds sink into the haze at the horizon.
	float clear = smoothstep( 0.0, 0.26, height );
	color = mix( uHorizon, color, 0.25 + 0.75 * clear );
	float alpha = body * smoothstep( 0.003, 0.11, height ) * uFade;

	gl_FragColor = vec4( skyCeiling( max( color, 0.0 ) ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.rgb = skyDither( gl_FragColor.rgb );
	gl_FragColor *= alpha;
}
`;

export interface CloudLayer {
  readonly mesh: THREE.Mesh;
  /**
   * Take the cover, colours, size and drift of a look. Uniform writes only. `moving`: the layer
   * really drifts (it stands still for a visitor who asked for reduced motion).
   */
  apply(look: Readonly<SkyLook>, moving: boolean): void;
  setDetail(detail: number): void;
  /** The layer drifts by the look's speed for the time passed since the last call. */
  setTime(seconds: number): void;
  setFlash(amount: number): void;
  dispose(): void;
}

/**
 * `clearings`: where the bodies of the sky hang (a unit direction, and in `w` the cosine of
 * the angle round it to keep clear; a `w` above 1 clears nothing). The vectors are read every
 * frame: whoever owns them moves them.
 */
export function createClouds(clearings: readonly THREE.Vector4[]): CloudLayer {
  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const material = new THREE.ShaderMaterial({
    name: 'ZemanisterClouds',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: { CLEARINGS: clearings.length },
    uniforms: {
      uClear: { value: clearings },
      uLit: { value: new THREE.Color() },
      uShade: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunDirection: { value: SUN_DIRECTION.clone() },
      uAlong: { value: new THREE.Vector2(1, 0) },
      uOffset: { value: new THREE.Vector2() },
      uCover: { value: 0 },
      uFade: { value: 1 },
      uScale: { value: 1 },
      uStretch: { value: 1 },
      uDetail: { value: 1 },
      uFlash: { value: 0 },
      uSunClear: { value: 0 },
      // How far the layer parts round the bodies of the sky: 1 standing still, 0 on the move.
      uPart: { value: 1 },
      uSkySink: SKY_SINK,
      // A layer under a sky that turns (shared.ts, SKY_TURN) turns with it, as the bodies it parts for do.
      uSkyTurn: SKY_TURN,
    },
    side: THREE.BackSide,
    ...SKY_FADE_BLENDING,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sky-clouds';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = SKY_ORDER.clouds;
  mesh.visible = false;

  const uniforms = material.uniforms;
  const along = uniforms.uAlong.value as THREE.Vector2;
  const offset = uniforms.uOffset.value as THREE.Vector2;
  const drift = new THREE.Vector2();
  let last = 0;

  return {
    mesh,
    apply(look, moving) {
      (uniforms.uLit.value as THREE.Color).copy(look.cloudLit);
      (uniforms.uShade.value as THREE.Color).copy(look.cloudShade);
      (uniforms.uHorizon.value as THREE.Color).copy(look.horizon);
      uniforms.uCover.value = look.cloudCover;
      uniforms.uFade.value = look.cloudFade;
      uniforms.uScale.value = look.cloudScale;
      uniforms.uStretch.value = Math.max(look.cloudStretch, 0.05);
      drift.copy(look.cloudDrift);
      // A layer on the move hides nothing for good, so it parts for nothing: a clearing that
      // stood still in travelling cloud would be a hole cut with a compass.
      const part = moving ? 1 - THREE.MathUtils.smoothstep(drift.length(), 0.5, 4) : 1;
      uniforms.uPart.value = part;
      // An overcast with no disc (a glare only) stays closed.
      uniforms.uSunClear.value = THREE.MathUtils.clamp(look.sunRadius / 0.1, 0, 1) * part;
      // Clouds stretch along the way they travel; a still layer lies east to west.
      if (drift.lengthSq() > 1e-6) along.copy(drift).normalize();
      else along.set(1, 0);
      mesh.visible = look.cloudCover > 0.002 && look.cloudFade > 0.002;
    },
    setDetail(detail) {
      uniforms.uDetail.value = detail;
    },
    setTime(seconds) {
      // Summed rather than multiplied by the clock: a look that changes speed never makes the layer jump.
      offset.addScaledVector(drift, (seconds - last) / LAYER_HEIGHT);
      last = seconds;
    },
    setFlash(amount) {
      uniforms.uFlash.value = amount;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

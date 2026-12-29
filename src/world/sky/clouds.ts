/**
 * Project the cached slices of a cloud volume onto concentric curved shells. Drift,
 * forward scattering, flashes, weather and the clearings around bodies all stay live.
 * Only the cache pass (cloudCache.ts) marches the volume and traces self-shadows.
 *
 * A pass of its own, drawn after the stars and the bodies of the sky, so a cloud passes in
 * front of a moon and the sky's own shader pays nothing for worlds without clouds. Nothing is
 * drawn under the horizon: a world with no ground builds its own deck down there.
 */
import * as THREE from 'three';
import { SOLAR_COVER } from '../../render/screen';
import { createCloudCache, STORM_COVER, THICKNESS } from './cloudCache';
import type { SkyLook } from './looks';
import {
  GLSL_CEILING,
  GLSL_DITHER,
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
uniform vec4 uFrame;
uniform vec2 uOffset;
uniform float uWeather;
uniform sampler2D uBottom;
uniform sampler2D uMiddle;
uniform sampler2D uTop;
uniform float uFade;
uniform highp sampler3D uCloud;
uniform int uSteps;
uniform float uFlash;
uniform float uSolarCover;
uniform float uSunClear;
uniform float uPart;
uniform vec4 uClear[ CLEARINGS ];
varying vec3 vDirection;
${GLSL_DITHER}
${GLSL_CEILING}
${GLSL_SKY_STANDS}

// All lengths in cloud-base heights. Bound the travel along grazing rays by
// intersecting the two spheres instead of projecting onto an infinite plane.
const float radius = 8.0;
const float thickness = ${THICKNESS};
float shell( float altitude, float h ) {
	float rise = radius * h;
	return sqrt( rise * rise + altitude * ( 2.0 * radius + altitude ) ) - rise;
}

// The two pairs hold premultiplied opacity and light before and during a
// storm. Interpolate between one and two traversals for oblique sightlines.
vec2 sliceAt( vec4 sampleValue, float extra ) {
	vec2 layer = mix( sampleValue.rg, sampleValue.ba, uWeather );
	return layer * ( 1.0 + extra * ( 1.0 - layer.x ) );
}

void main() {
	vec3 direction = skyStands( normalize( vDirection ) );
	float height = direction.y;
	if ( height <= 0.003 ) discard;

	float entry = shell( 1.0, height );
	float path = shell( 1.0 + thickness, height ) - entry;
	// X follows the wind, Y runs across it, Z is height within the layer.
	mat2 frame = mat2( uFrame.xy, uFrame.zw );
	vec2 travel = direction.xz * frame;
	vec2 start = travel * entry - uOffset * frame + vec2( 0.21, 0.53 );
	vec2 span = travel * path;
	// Shear the column in the wind's frame. These small filaments stay attached
	// to the cloud as it moves, even where the view grazes its edge.
	if ( uSteps > 5 ) {
		vec2 front = start + span * 0.38;
		start += 0.017 * ( textureLod( uCloud, vec3( front * 9.8, 0.42 ), 0.0 ).rg - vec2( 0.41, 0.70 ) );
	}
	float extra = clamp( path / thickness - 1.0, 0.0, 1.0 );
	vec2 bottom = sliceAt( texture2D( uBottom, start + span / 6.0 ), extra );
	vec2 middle = sliceAt( texture2D( uMiddle, start + span * 0.5 ), extra );
	vec2 top = sliceAt( texture2D( uTop, start + span * ( 5.0 / 6.0 ) ), extra );
	vec2 result = bottom + ( 1.0 - bottom.x ) * ( middle + ( 1.0 - middle.x ) * top );
	float body = result.x;
	if ( body <= 0.001 ) discard;
	float toward = max( dot( direction, uSunDirection ), 0.0 );

	// Let the cloud's own edge break up the clearings round slow-moving bodies.
	float gap = 0.0;
	if ( uPart > 0.0 ) {
		float ragged = ( middle.x - 0.45 ) * 0.018;
		gap = uSunClear * smoothstep( 0.965, 0.998, toward + ragged );
		for ( int i = 0; i < CLEARINGS; i ++ ) {
			float nearBody = dot( direction, uClear[ i ].xyz );
			gap = max( gap, uPart * smoothstep( uClear[ i ].w - 0.026, uClear[ i ].w + 0.003, nearBody + ragged ) );
		}
	}
	// Forward scattering brightens thin sunward edges more than the shaded belly.
	float light = result.y / body;
	light += max( light - 0.17, 0.0 ) * 0.66 * pow( toward, 10.0 );
	vec3 color = mix( uShade, uLit, light ) * ( 1.0 + 0.9 * uFlash );
	body *= 1.0 - smoothstep( 0.0, 0.8, gap );
	color = mix( uHorizon, color, 0.19 + 0.81 * smoothstep( 0.0, 0.23, height ) );
	color *= 1.0 - uSolarCover * vec3( 0.85, 0.82, 0.70 );
	float alpha = body * smoothstep( 0.003, 0.09, height ) * uFade;

	gl_FragColor = vec4( skyCeiling( max( color, 0.0 ) ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.rgb = skyDither( gl_FragColor.rgb );
	gl_FragColor *= alpha;
}
`;

export interface CloudLayer {
  readonly mesh: THREE.Mesh;
  readonly debug: {
    readonly visible: boolean;
    readonly steps: number;
    readonly width: number;
    readonly bakes: number;
    readonly layers: number;
    readonly cover: number;
    readonly fade: number;
    readonly driftX: number;
    readonly driftZ: number;
    readonly offsetX: number;
    readonly offsetZ: number;
    readonly part: number;
    readonly flash: number;
  };
  /** Prepare the first volume of a trip while the sky is clear. */
  prepare(look: Readonly<SkyLook>): void;
  /** baseCover is the world's authored cloud cover, before any weather front. */
  apply(look: Readonly<SkyLook>, moving: boolean, baseCover?: number): void;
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
export function createClouds(clearings: readonly THREE.Vector4[], renderer: THREE.WebGLRenderer): CloudLayer {
  const cache = createCloudCache(renderer);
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
      uOffset: { value: new THREE.Vector2() },
      uFade: { value: 1 },
      ...cache.uniforms,
      uWeather: { value: 0 },
      uFlash: { value: 0 },
      uSolarCover: SOLAR_COVER,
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
  const offset = uniforms.uOffset.value as THREE.Vector2;
  const drift = new THREE.Vector2();
  let last = 0;
  let cover = 0;
  return {
    mesh,
    prepare(look) {
      // A flight also prepares every globe it passes, often in the same frame.
      // Warm the volume once and let the sky actually drawn choose later bakes.
      if (!cache.width) cache.prepare(look, look.cloudCover);
    },
    debug: {
      get visible() { return mesh.visible; },
      get steps() { return uniforms.uSteps.value; },
      get width() { return cache.width; },
      get bakes() { return cache.bakes; },
      get layers() { return cache.width ? 3 : 0; },
      get cover() { return cover; },
      get fade() { return uniforms.uFade.value; },
      get driftX() { return drift.x; },
      get driftZ() { return drift.y; },
      get offsetX() { return offset.x; },
      get offsetZ() { return offset.y; },
      get part() { return uniforms.uPart.value; },
      get flash() { return uniforms.uFlash.value; },
    },
    apply(look, moving, baseCover = look.cloudCover) {
      (uniforms.uLit.value as THREE.Color).copy(look.cloudLit);
      (uniforms.uShade.value as THREE.Color).copy(look.cloudShade);
      (uniforms.uHorizon.value as THREE.Color).copy(look.horizon);
      cover = look.cloudCover;
      uniforms.uWeather.value = THREE.MathUtils.clamp((cover - baseCover) / Math.max(STORM_COVER - baseCover, 1e-6), 0, 1);
      uniforms.uFade.value = look.cloudFade;
      drift.copy(look.cloudDrift);
      // A layer on the move hides nothing for good, so it parts for nothing: a clearing that
      // stood still in travelling cloud would be a hole cut with a compass.
      const part = moving ? 1 - THREE.MathUtils.smoothstep(drift.length(), 0.5, 4) : 1;
      uniforms.uPart.value = part;
      // An overcast with no disc (a glare only) stays closed.
      uniforms.uSunClear.value = THREE.MathUtils.clamp(look.sunRadius / 0.1, 0, 1) * part;
      if (!moving) drift.set(0, 0);
      mesh.visible = look.cloudCover > 0.002 && look.cloudFade > 0.002;
      if (mesh.visible) cache.prepare(look, baseCover);
    },
    setDetail(detail) {
      cache.setDetail(detail, mesh.visible);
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
      cache.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

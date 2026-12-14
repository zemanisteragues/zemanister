/**
 * Optional life: an occasional shooting star and a few sunlit dust motes drifting near the
 * camera, both scaled by quality, and the clock of a sky that flashes with lightning.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { KEEP_SHARP_ALPHA } from '../../render/bloom';
import { GLSL_SKY_PROJECT, SKY_ORDER, SKY_SINK, SKY_TURN, createRandom, linear, unturnSky } from './shared';

/* ------------------------------------------------------------ shooting star */

/** Seconds a streak takes to cross its arc, and the arc it covers (radians). */
const METEOR_LIFE = 0.85;
const METEOR_TRAVEL = THREE.MathUtils.degToRad(17);
const METEOR_TAIL = THREE.MathUtils.degToRad(6.5);
const METEOR_WIDTH = THREE.MathUtils.degToRad(0.16);
/** Seconds between streaks at full detail; stretched as detail drops. */
const METEOR_GAP_MIN = 7;
const METEOR_GAP_MAX = 19;
/** Below this quality detail there are no shooting stars at all. */
const METEOR_MIN_DETAIL = 0.5;

const METEOR_VERTEX = /* glsl */ `
uniform vec3 uHead;
uniform vec3 uTail;
uniform float uWidth;
varying vec2 vStreak;
${GLSL_SKY_PROJECT}
void main() {
	// x runs tail → head, y across the streak.
	vStreak = vec2( position.x + 0.5, position.y * 2.0 );
	vec3 along = normalize( mix( uTail, uHead, vStreak.x ) );
	vec3 side = normalize( cross( uHead, uTail ) );
	gl_Position = skyProject( along + side * position.y * uWidth * 2.0 );
}
`;

const METEOR_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vStreak;
void main() {
	// Multisampling can extrapolate a varying past the edge of the quad, and a negative
	// colour turns into NaN in the sRGB curve.
	float along = clamp( vStreak.x, 0.0, 1.0 );
	float across = clamp( 1.0 - abs( vStreak.y ), 0.0, 1.0 );
	float body = along * along * along;
	float head = smoothstep( 0.93, 1.0, along ) * ( 1.0 - smoothstep( 0.985, 1.0, along ) );
	float intensity = ( body * 0.7 + head * 0.9 ) * across * across * uAlpha;
	gl_FragColor = vec4( uColor * intensity, 1.0 );
	#include <colorspace_fragment>
}
`;

export interface Meteors {
  readonly mesh: THREE.Mesh;
  setDetail(detail: number): void;
  /** Whether this sky has shooting stars at all. Switched off, a streak in flight still burns out. */
  setActive(active: boolean): void;
  update(dt: number, camera: THREE.Camera): void;
  dispose(): void;
}

export function createMeteors(): Meteors {
  const random = createRandom(4711);
  const geometry = new THREE.PlaneGeometry(1, 1, 8, 1);
  const material = new THREE.ShaderMaterial({
    name: 'ZemanisterMeteor',
    vertexShader: METEOR_VERTEX,
    fragmentShader: METEOR_FRAGMENT,
    uniforms: {
      uHead: { value: new THREE.Vector3(0, 1, 0) },
      // A hair off the head: the shader needs two distinct directions, also for the one frame it warms up in.
      uTail: { value: new THREE.Vector3(0.05, 1, 0).normalize() },
      uWidth: { value: METEOR_WIDTH },
      uColor: { value: linear(PALETTE.hull).lerp(linear(PALETTE.glass), 0.4) },
      uAlpha: { value: 0 },
      uSkySink: SKY_SINK,
      // A streak crosses the sky it is in: it turns with one that turns (shared.ts, SKY_TURN).
      uSkyTurn: SKY_TURN,
    },
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sky-meteor';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = SKY_ORDER.meteor;
  // Drawn once at the start with nothing to show, so the first streak does not wait for its program.
  let warm = false;
  let flying = false;
  mesh.onAfterRender = () => {
    if (warm) return;
    warm = true;
    mesh.visible = flying;
  };

  const start = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const sideways = new THREE.Vector3();
  const head = material.uniforms.uHead.value as THREE.Vector3;
  const tail = material.uniforms.uTail.value as THREE.Vector3;
  let detail = 1;
  let active = true;
  let age = 0;
  let wait = 4 + random() * 6;

  const launch = (camera: THREE.Camera): void => {
    // Start in the part of the sky the camera faces, low enough to be in frame.
    camera.getWorldDirection(sideways);
    const bearing = Math.atan2(sideways.x, -sideways.z) + (random() - 0.5) * 1.4;
    const elevation = THREE.MathUtils.degToRad(14 + random() * 26);
    start.set(Math.sin(bearing) * Math.cos(elevation), Math.sin(elevation), -Math.cos(bearing) * Math.cos(elevation));
    // That is where it is to be SEEN: under a sky that turns it starts where the sky stands, and is drawn turned back into the frame.
    unturnSky(start);
    // Direction of travel: along the sky to one side, slanting down towards the horizon.
    sideways.set(start.z, 0, -start.x).normalize();
    const slant = 0.3 + random() * 0.6;
    tangent
      .crossVectors(start, sideways)
      .multiplyScalar(-Math.sin(slant))
      .addScaledVector(sideways, (random() < 0.5 ? -1 : 1) * Math.cos(slant));
    age = 0;
    flying = true;
    mesh.visible = true;
  };

  const place = (target: THREE.Vector3, angle: number): void => {
    target.copy(start).multiplyScalar(Math.cos(angle)).addScaledVector(tangent, Math.sin(angle));
  };

  return {
    mesh,
    setDetail(value) {
      detail = value;
      if (detail < METEOR_MIN_DETAIL) {
        flying = false;
        mesh.visible = !warm;
      }
    },
    setActive(value) {
      active = value;
    },
    update(dt, camera) {
      if (detail < METEOR_MIN_DETAIL) return;
      if (!flying) {
        if (!active) return;
        wait -= dt;
        if (wait > 0) return;
        launch(camera);
      }
      age += dt;
      const t = age / METEOR_LIFE;
      if (t >= 1) {
        flying = false;
        mesh.visible = false;
        wait = (METEOR_GAP_MIN + random() * (METEOR_GAP_MAX - METEOR_GAP_MIN)) / detail;
        return;
      }
      const travelled = t * METEOR_TRAVEL;
      // The head stays a hair ahead of the tail: the shader needs two distinct directions to build the streak.
      place(head, travelled + 0.004);
      place(tail, Math.max(0, travelled - METEOR_TAIL));
      // Quick flare, slow burn-out.
      material.uniforms.uAlpha.value = Math.min(1, t * 6) * (1 - t * t);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/* --------------------------------------------------------------- dust motes */

const MOTE_MAX = 56;
/**
 * The motes live in a box that wraps around the camera, so a handful is always nearby. Each
 * hangs at a place in the world, which the wrap finds again from where the camera is; a camera
 * carried round its world with the rover (src/contract/edge.ts) is no further on, so what it
 * was carried by is taken out again (`uCarried`) and the motes round it are the ones they were.
 */
const MOTE_BOX = new THREE.Vector3(30, 12, 30);

const MOTE_VERTEX = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uScale;
uniform vec3 uBox;
uniform vec3 uDrifted;
uniform vec3 uCarried;
uniform float uAmount;
varying float vAlpha;
void main() {
	// How far the air has carried them so far, each at its own share of the wind.
	vec3 drift = uDrifted * ( 0.5 + aSeed.x );
	drift.y += sin( uTime * ( 0.2 + aSeed.y * 0.3 ) + aSeed.z * 6.283 ) * 0.25;
	// Wrap into a box centred on the camera (where it would be had it never been carried round).
	vec3 offset = mod( position + drift - ( cameraPosition + uCarried ) + uBox * 0.5, uBox ) - uBox * 0.5;
	vec4 viewPosition = viewMatrix * vec4( cameraPosition + offset, 1.0 );
	gl_Position = projectionMatrix * viewPosition;

	float range = - viewPosition.z;
	vec3 edge = abs( offset ) / ( uBox * 0.5 );
	// Fade at the walls of the box (where motes wrap around) and right in front of the lens.
	float inside = 1.0 - smoothstep( 0.72, 1.0, max( edge.x, max( edge.y, edge.z ) ) );
	float glint = 0.55 + 0.45 * sin( uTime * ( 0.6 + aSeed.w ) + aSeed.z * 40.0 );
	vAlpha = inside * smoothstep( 1.5, 5.0, range ) * glint * ( 0.07 + 0.13 * aSeed.y ) * uAmount;
	gl_PointSize = clamp( uScale * ( 0.02 + 0.03 * aSeed.w ) / max( range, 0.5 ), 1.5, 4.0 );
}
`;

const MOTE_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
	float radius = length( gl_PointCoord - 0.5 ) * 2.0;
	float soft = 1.0 - smoothstep( 0.25, 1.0, radius );
	if ( soft * vAlpha <= 0.003 ) discard;
	gl_FragColor = vec4( uColor * soft * vAlpha, 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.a = ${KEEP_SHARP_ALPHA.toFixed(1)};
}
`;

export interface DustMotes {
  readonly points: THREE.Points;
  setDetail(detail: number): void;
  /** Their colour, how strongly they show, 0 … 1 (0 draws nothing), and the wind that carries them, m/s. */
  setLook(color: THREE.Color, amount: number, drift: THREE.Vector3): void;
  /** `viewportHeight` in drawing-buffer pixels, `fovDeg` the camera's vertical field of view. */
  setProjection(viewportHeight: number, fovDeg: number): void;
  setTime(seconds: number): void;
  /**
   * The camera was moved by (dx, dz) with the rover it follows, carried round its world: the
   * motes go with it, every one where it was in the picture. (Call it in the same step.)
   */
  carry(dx: number, dz: number): void;
  dispose(): void;
}

export function createDustMotes(): DustMotes {
  const random = createRandom(1337);
  const positions = new Float32Array(MOTE_MAX * 3);
  const seeds = new Float32Array(MOTE_MAX * 4);
  for (let i = 0; i < MOTE_MAX; i++) {
    positions[i * 3] = random() * MOTE_BOX.x;
    positions[i * 3 + 1] = random() * MOTE_BOX.y;
    positions[i * 3 + 2] = random() * MOTE_BOX.z;
    for (let k = 0; k < 4; k++) seeds[i * 4 + k] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const material = new THREE.ShaderMaterial({
    name: 'ZemanisterDustMotes',
    vertexShader: MOTE_VERTEX,
    fragmentShader: MOTE_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 1000 },
      uBox: { value: MOTE_BOX.clone() },
      uDrifted: { value: new THREE.Vector3() },
      // Less every carry so far (see MOTE_BOX), kept inside one box: zero until the first.
      uCarried: { value: new THREE.Vector3() },
      uColor: { value: new THREE.Color() },
      uAmount: { value: 0 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    // Colour and alpha both simply add: the alpha is a marker for the post chain, not coverage.
    premultipliedAlpha: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'dust-motes';
  points.frustumCulled = false;
  points.matrixAutoUpdate = false;

  const drifted = material.uniforms.uDrifted.value as THREE.Vector3;
  const carried = material.uniforms.uCarried.value as THREE.Vector3;
  const wind = new THREE.Vector3();
  let last = 0;

  return {
    points,
    setDetail(detail) {
      geometry.setDrawRange(0, Math.round(MOTE_MAX * THREE.MathUtils.clamp(detail, 0, 1)));
    },
    setLook(color, amount, drift) {
      (material.uniforms.uColor.value as THREE.Color).copy(color);
      material.uniforms.uAmount.value = amount;
      wind.copy(drift);
      points.visible = amount > 0.002;
    },
    setProjection(viewportHeight, fovDeg) {
      // Pixels covered by one metre at one metre from the camera.
      material.uniforms.uScale.value = viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    },
    setTime(seconds) {
      material.uniforms.uTime.value = seconds;
      // Summed rather than multiplied by the clock: a look with another wind never makes them jump.
      drifted.addScaledVector(wind, seconds - last);
      last = seconds;
    },
    carry(dx, dz) {
      // Whole boxes change nothing in the wrap: dropping them keeps the sum small and exact.
      carried.x = (carried.x - dx) % MOTE_BOX.x;
      carried.z = (carried.z - dz) % MOTE_BOX.z;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/* ---------------------------------------------------------------- lightning */

/** Seconds between strokes, and between the two flickers of a double stroke. */
const STROKE_GAP_MIN = 4.5;
const STROKE_GAP_MAX = 14;
const FLICKER_GAP = 0.2;
/** One stroke in this many flickers twice. */
const FLICKER_SHARE = 0.35;

export interface Lightning {
  /** Whether this sky flashes by itself at all. */
  setActive(active: boolean): void;
  /**
   * Count down to the next stroke. When one is due, `strike` is called with its strength
   * (0 … 1), how long it lasts in seconds, and the part of the sky it lit.
   */
  update(dt: number, strike: (strength: number, seconds: number, direction: THREE.Vector3) => void): void;
}

/**
 * The clock of a sky with lightning: strokes several seconds apart, some flickering twice.
 * Soft and rare on purpose (never more than two flashes in a second).
 */
export function createLightning(): Lightning {
  const random = createRandom(2718);
  const direction = new THREE.Vector3(0, 1, 0);
  let active = false;
  let wait = 3 + random() * 4;
  let flicker = false;

  const aim = (): void => {
    const bearing = random() * Math.PI * 2;
    const elevation = THREE.MathUtils.degToRad(8 + random() * 34);
    direction.set(Math.sin(bearing) * Math.cos(elevation), Math.sin(elevation), -Math.cos(bearing) * Math.cos(elevation));
  };

  return {
    setActive(value) {
      active = value;
    },
    update(dt, strike) {
      if (!active) return;
      wait -= dt;
      if (wait > 0) return;
      if (flicker) {
        // The second, weaker flicker of a double stroke, from the same part of the sky.
        flicker = false;
        strike(0.3 + random() * 0.3, 0.3, direction);
        wait = STROKE_GAP_MIN + random() * (STROKE_GAP_MAX - STROKE_GAP_MIN);
        return;
      }
      aim();
      strike(0.5 + random() * 0.5, 0.3 + random() * 0.25, direction);
      flicker = random() < FLICKER_SHARE;
      wait = flicker ? FLICKER_GAP : STROKE_GAP_MIN + random() * (STROKE_GAP_MAX - STROKE_GAP_MIN);
    },
  };
}

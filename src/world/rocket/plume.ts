/**
 * The exhaust of a ship: under each nozzle a small white-hot core inside an orange flame
 * inside a soft outer glow, plus the glow in the throat of each bell and a pool of light on the
 * ground below. All of it is ONE additive mesh with no real light in it.
 *
 * WHY. The nozzles are DATA (`makePlume(nozzles)`): the Moon lander burns three small bells
 * under its floor, the Mars ship three small inside three large, and both are drawn by this
 * one program. A flame is as long and as wide as its nozzle is large (the shapes were first
 * drawn for a bell of 0.78 m), and the pool as wide as all of them together.
 *
 * The three nested shapes carry the gradient themselves, so it reads with the bloom off; with
 * it on, only the core and the throat are bright enough to flare. Near the ground the flames
 * do not pass through it: they flatten against it and spread, which is most of what a lift-off
 * looks like. In vacuum they open into wide, faint bells. They can LEAN (`lean`): a ship whose
 * helm is steered keeps its hull upright (a rover is in it) and tips its fire instead.
 *
 * The mesh lives in the ship's own space, its origin on the middle of the plane the exhaust
 * leaves from, and is shaped in the vertex shader, so it goes wherever the ship is put. Every
 * corner is then lowered by the world's bend (render/bend), as the corners of the ship and of
 * the ground under it are: the flames stay in the bells and the pool stays on the ground.
 *
 * RULES. One draw call, only while it burns; nothing allocated after it is made; calmer under
 * reduced motion (a quarter of the flicker, no lean).
 *
 * DEBUG: none of its own. A ship's `setThrust`, `setLean` and `setGround` drive it
 * (`window.__zemanister.systems.flight.debug.ships`), and `?rocketlab=1` burns the lander's.
 */
import * as THREE from 'three';
import { BEND_PARS, BEND_UNIFORM } from '../../render/bend';
import { rocketLod, rocketReducedMotion } from './shared';

/** The radius of the bell the flames' shapes were drawn for: a nozzle of another size scales them by its own over this. */
const DRAWN_FOR = 0.78;
/** The most a flame leans, radians. */
const MAX_LEAN = 0.14;

const VERTEX = /* glsl */ `
uniform float uThrust;
uniform float uVacuum;
uniform float uGround;
uniform float uTime;
uniform float uFlicker;
uniform float uSpread;
uniform vec2 uLean;
attribute vec3 aCentre;
attribute float aLayer;
attribute float aSeed;
attribute float aSize;
varying float vT;
varying float vLayer;
varying float vEdge;
varying float vSplash;
${BEND_PARS}
void main() {
	vLayer = aLayer;
	vSplash = 0.0;
	vEdge = 1.0;
	vec3 local;
	if ( aLayer < 2.5 ) {
		// A flame: position is ( cos, distance along 0..1, sin ).
		float wide = aLayer * 0.5;
		float t = position.y;
		float flick = 1.0 + uFlicker * ( 0.06 * sin( uTime * 37.0 + aSeed * 1.7 + aLayer ) + 0.04 * sin( uTime * 61.0 + aSeed * 4.1 ) ) * ( 0.4 + t );
		float len = aSize * mix( 6.5, 21.0, wide ) * ( 0.28 + 0.72 * uThrust ) * mix( 1.0, 0.85, uVacuum ) * flick;
		float r0 = aSize * mix( 0.36, 0.84, wide );
		// On the pad a spindle that closes to a point; in vacuum a bell that only fades.
		float spindle = ( 1.0 + 0.45 * wide * sin( 3.14159 * sqrt( t ) ) ) * pow( max( 1.0 - t, 0.0 ), 0.6 );
		float bell = 1.0 + ( 1.4 + 3.6 * wide ) * pow( t, 0.75 );
		float r = r0 * mix( spindle, bell, uVacuum );
		float d = t * len;
		// What would go into the ground spreads along it.
		float g = max( uGround - 0.05 - 0.03 * aLayer, 0.0 );
		float over = max( d - g, 0.0 );
		r += over * 0.5;
		vSplash = clamp( over * 1.5, 0.0, 1.0 );
		// ... and curls up a little as it goes, so the sheet of fire has some height from the side.
		// A leaning flame is carried sideways by as much as it has fallen.
		float fall = min( d, g );
		local = aCentre + vec3( position.x * r + uLean.x * fall, 0.14 * over - fall, position.z * r + uLean.y * fall );
		vec3 n = normalize( mix( vec3( position.x, 0.2, position.z ), vec3( 0.0, 1.0, 0.0 ), vSplash ) );
		vec4 mv = modelViewMatrix * vec4( local, 1.0 );
		vEdge = abs( dot( normalize( normalMatrix * n ), normalize( - mv.xyz ) ) );
		vT = t;
		gl_Position = projectionMatrix * zemanisterBent( mv );
	} else {
		// A disc: position is a point of the unit disc. The throat glows inside the bell, the pool lies on the ground.
		vT = length( position.xz );
		if ( aLayer < 3.5 ) {
			local = aCentre + aSize * vec3( position.x * 0.52, 0.42, position.z * 0.52 );
		} else {
			// The pool lies where the flames strike: under a leaning fire, to that side.
			float radius = uSpread * mix( 11.0, 26.0, smoothstep( 0.0, 60.0, uGround ) );
			local = aCentre + vec3( position.x * radius + uLean.x * uGround, 0.04 - uGround, position.z * radius + uLean.y * uGround );
		}
		gl_Position = projectionMatrix * zemanisterBent( modelViewMatrix * vec4( local, 1.0 ) );
	}
}
`;

const FRAGMENT = /* glsl */ `
uniform float uThrust;
uniform float uVacuum;
uniform float uGround;
uniform float uTime;
uniform float uFlicker;
uniform vec3 uCore;
uniform vec3 uCoreTip;
uniform vec3 uMid;
uniform vec3 uMidTip;
uniform vec3 uOuter;
uniform vec3 uOuterTip;
uniform vec3 uPool;
varying float vT;
varying float vLayer;
varying float vEdge;
varying float vSplash;

void main() {
	// Interpolation can overshoot 0 … 1 by a hair; a negative base to pow() is undefined and flashed.
	float t = clamp( vT, 0.0, 1.0 );
	float edge = clamp( vEdge, 0.0, 1.0 );
	float power = smoothstep( 0.0, 0.12, uThrust ) * ( 0.6 + 0.4 * uThrust );
	vec3 color;
	float alpha;
	if ( vLayer < 0.5 ) {
		color = mix( uCore, uCoreTip, t );
		// Standing shock diamonds down the core.
		float diamonds = 0.78 + 0.22 * sin( t * 24.0 - uTime * 9.0 * uFlicker );
		alpha = pow( 1.0 - t, 1.2 ) * diamonds;
	} else if ( vLayer < 1.5 ) {
		color = mix( uMid, uMidTip, t );
		alpha = 0.62 * pow( 1.0 - t, 1.1 ) * mix( 1.0, 0.6, uVacuum );
	} else if ( vLayer < 2.5 ) {
		color = mix( uOuter, uOuterTip, t );
		alpha = 0.3 * ( 1.0 - t ) * mix( 1.0, 0.55, uVacuum );
	} else if ( vLayer < 3.5 ) {
		color = uCore;
		alpha = 1.0 - t * t;
	} else {
		color = uPool;
		float fall = 1.0 - t * t;
		alpha = 0.55 * fall * fall * ( 1.0 - smoothstep( 4.0, 70.0, uGround ) );
	}
	// A flame is a volume: brightest looked through its middle, gone at its outline.
	if ( vLayer < 2.5 ) {
		float body = mix( 0.16, 1.0, pow( edge, 1.3 ) );
		// Spread on the ground it is a sheet, seen edge-on from most places: keep some of it.
		alpha *= mix( body, max( body, 0.5 ) * 0.6, vSplash );
	}
	alpha *= power;
	if ( alpha < 0.003 ) discard;
	gl_FragColor = vec4( color, alpha );
	#include <colorspace_fragment>
}
`;

/** One nozzle: where its axis stands in the ship's plan, and the radius of its bell where the exhaust leaves it. */
export interface PlumeNozzle {
  x: number;
  z: number;
  radius: number;
}

export interface Plume {
  /** Hang it in the ship's group with its origin on the middle of the plane the exhaust leaves from. */
  readonly mesh: THREE.Mesh;
  /** `thrust` 0 … 1 is the throttle; `vacuum` 0 … 1 opens the flames out. */
  set(thrust: number, vacuum: number): void;
  /**
   * Lean the flames as if the ship leaned: radians about its x and its z axis, each held to
   * 0.14. Turned about x by a positive angle the fire points towards -Z, about z towards +X
   * (a right-handed turn of the way the exhaust goes, which is down). Nothing under reduced motion.
   */
  lean(x: number, z: number): void;
  /** `ground`: height of the nozzle plane above the ground under the ship, metres. */
  update(elapsed: number, ground: number): void;
  dispose(): void;
}

function buildGeometry(nozzles: readonly PlumeNozzle[], reach: number): THREE.BufferGeometry {
  const rich = rocketLod() >= 1;
  const sides = rich ? 12 : 8;
  const rings = rich ? 10 : 6;
  const position: number[] = [];
  const centre: number[] = [];
  const layer: number[] = [];
  const seed: number[] = [];
  const size: number[] = [];
  const index: number[] = [];

  const vertex = (x: number, y: number, z: number, c: readonly [number, number, number], l: number, s: number, k: number): void => {
    position.push(x, y, z);
    centre.push(c[0], c[1], c[2]);
    layer.push(l);
    seed.push(s);
    size.push(k);
  };
  const disc = (c: readonly [number, number, number], l: number, s: number, k: number, bands: number): void => {
    const base = position.length / 3;
    vertex(0, 0, 0, c, l, s, k);
    for (let b = 1; b <= bands; b++) {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        vertex((Math.cos(a) * b) / bands, 0, (Math.sin(a) * b) / bands, c, l, s, k);
      }
    }
    for (let i = 0; i < sides; i++) index.push(base, base + 1 + i, base + 1 + ((i + 1) % sides));
    for (let b = 1; b < bands; b++) {
      const inner = base + 1 + (b - 1) * sides;
      const outer = inner + sides;
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        index.push(inner + i, outer + i, outer + j, inner + i, outer + j, inner + j);
      }
    }
  };

  nozzles.forEach((nozzle, e) => {
    const c = [nozzle.x, 0, nozzle.z] as const;
    const k = nozzle.radius / DRAWN_FOR;
    // Outside in, so the core is laid over its own glow.
    for (const l of [2, 1, 0]) {
      const base = position.length / 3;
      for (let r = 0; r <= rings; r++) {
        // Rings crowd towards the nozzle, where the flame meets the ground on the pad.
        const t = (r / rings) ** 1.6;
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2;
          vertex(Math.cos(a), t, Math.sin(a), c, l, e, k);
        }
      }
      for (let r = 0; r < rings; r++) {
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides;
          const a = base + r * sides + i;
          const b = base + r * sides + j;
          index.push(a, a + sides, b + sides, a, b + sides, b);
        }
      }
    }
    disc(c, 3, e, k, 1);
  });
  disc([0, 0, 0], 4, 0, 1, 3);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aCentre', new THREE.Float32BufferAttribute(centre, 3));
  geometry.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  geometry.setIndex(index);
  // The shader moves every vertex: this is the room the flames and the pool can take up
  // (40 m round a point 12 m down for a bell of 0.78 m, and as much more as the largest is larger).
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -12 * reach, 0), 40 * reach);
  return geometry;
}

/** Linear colour scaled past display white. */
function hot(hex: string, gain: number): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(gain);
}

/**
 * The flames of one ship. `nozzles`: each bell's axis in the ship's plan and its radius where
 * the exhaust leaves it. The mesh's origin is the middle of that plane: the caller hangs it there.
 */
export function makePlume(nozzles: readonly PlumeNozzle[]): Plume {
  // The pool on the ground is as wide as the fire is large: by the root of the bells' area over
  // that of the four 0.78 m bells it was first drawn for (the lander's three of 0.5 m: 0.56).
  let area = 0;
  let largest = 0;
  for (const nozzle of nozzles) {
    area += nozzle.radius * nozzle.radius;
    largest = Math.max(largest, nozzle.radius);
  }
  const spread = Math.sqrt(area / (4 * DRAWN_FOR * DRAWN_FOR));
  const geometry = buildGeometry(nozzles, Math.max(1, largest / DRAWN_FOR, spread));
  const gentle = rocketReducedMotion();
  const uniforms = {
    uThrust: { value: 0 },
    uVacuum: { value: 0 },
    uGround: { value: 0 },
    uTime: { value: 0 },
    uFlicker: { value: gentle ? 0.25 : 1 },
    uSpread: { value: spread },
    uLean: { value: new THREE.Vector2() },
    uCore: { value: hot('#fff4d8', 3.2) },
    uCoreTip: { value: hot('#ffd9a0', 1.5) },
    uMid: { value: hot('#ff9030', 1.1) },
    uMidTip: { value: hot('#ff6a22', 0.85) },
    uOuter: { value: hot('#ff6424', 0.9) },
    uOuterTip: { value: hot('#b0401e', 0.6) },
    uPool: { value: hot('#ff8a48', 1) },
    zemanisterBend: BEND_UNIFORM,
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    // Additive and unsorted, so both faces go in one draw call.
    forceSinglePass: true,
    toneMapped: false,
    fog: false,
    // The pool and the spread flames lie on the ground.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'rocket-plume';
  // After the pad smoke (4): fire shows through the smoke it lights.
  mesh.renderOrder = 5;

  // Drawn (as nothing) for its first frames so its program is compiled before the first
  // ignition instead of in the middle of it; after that it is only drawn while it burns.
  let warm = 0;
  mesh.frustumCulled = false;
  mesh.onBeforeRender = () => {
    if (++warm < 3) return;
    mesh.onBeforeRender = () => {};
    mesh.frustumCulled = true;
  };

  return {
    mesh,
    set(thrust, vacuum) {
      uniforms.uThrust.value = thrust;
      uniforms.uVacuum.value = vacuum;
    },
    lean(x, z) {
      if (gentle) return;
      // The exhaust goes down: turned about z it is carried towards +X, about x towards -Z.
      uniforms.uLean.value.set(
        Math.sin(Math.min(MAX_LEAN, Math.max(-MAX_LEAN, Number.isFinite(z) ? z : 0))),
        -Math.sin(Math.min(MAX_LEAN, Math.max(-MAX_LEAN, Number.isFinite(x) ? x : 0))),
      );
    },
    update(elapsed, ground) {
      uniforms.uTime.value = elapsed % 1000;
      uniforms.uGround.value = Math.max(0, ground);
      mesh.visible = warm < 3 || uniforms.uThrust.value > 0.002;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * The exhaust: under each of the four nozzles a small white-hot core inside an orange flame
 * inside a soft outer glow, plus the glow in the throat of each bell and a pool of light on the
 * ground below. All of it is ONE additive mesh with no real light in it.
 *
 * The three nested shapes carry the gradient themselves, so it reads with the bloom off; with
 * it on, only the core and the throat are bright enough to flare. Near the ground the flames
 * do not pass through it: they flatten against it and spread, which is most of what a lift-off
 * looks like. In vacuum they open into wide, faint bells.
 *
 * The mesh lives in the rocket's own space and is shaped in the vertex shader, so it follows
 * the rocket wherever it is flown.
 */
import * as THREE from 'three';
import { BAY, POD_ANGLES, around, rocketLod, rocketReducedMotion } from './shared';

const VERTEX = /* glsl */ `
uniform float uThrust;
uniform float uVacuum;
uniform float uGround;
uniform float uTime;
uniform float uFlicker;
attribute vec3 aCentre;
attribute float aLayer;
attribute float aSeed;
varying float vT;
varying float vLayer;
varying float vEdge;
varying float vSplash;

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
		float len = mix( 6.5, 21.0, wide ) * ( 0.28 + 0.72 * uThrust ) * mix( 1.0, 0.85, uVacuum ) * flick;
		float r0 = mix( 0.36, 0.84, wide );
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
		local = aCentre + vec3( position.x * r, 0.14 * over - min( d, g ), position.z * r );
		vec3 n = normalize( mix( vec3( position.x, 0.2, position.z ), vec3( 0.0, 1.0, 0.0 ), vSplash ) );
		vec4 mv = modelViewMatrix * vec4( local, 1.0 );
		vEdge = abs( dot( normalize( normalMatrix * n ), normalize( - mv.xyz ) ) );
		vT = t;
		gl_Position = projectionMatrix * mv;
	} else {
		// A disc: position is a point of the unit disc. The throat glows inside the bell, the pool lies on the ground.
		vT = length( position.xz );
		if ( aLayer < 3.5 ) {
			local = aCentre + vec3( position.x * 0.52, 0.42, position.z * 0.52 );
		} else {
			float radius = mix( 11.0, 26.0, smoothstep( 0.0, 60.0, uGround ) );
			local = aCentre + vec3( position.x * radius, 0.04 - uGround, position.z * radius );
		}
		gl_Position = projectionMatrix * modelViewMatrix * vec4( local, 1.0 );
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
	float power = smoothstep( 0.0, 0.12, uThrust ) * ( 0.6 + 0.4 * uThrust );
	vec3 color;
	float alpha;
	if ( vLayer < 0.5 ) {
		color = mix( uCore, uCoreTip, vT );
		// Standing shock diamonds down the core.
		float diamonds = 0.78 + 0.22 * sin( vT * 24.0 - uTime * 9.0 * uFlicker );
		alpha = pow( 1.0 - vT, 1.2 ) * diamonds;
	} else if ( vLayer < 1.5 ) {
		color = mix( uMid, uMidTip, vT );
		alpha = 0.62 * pow( 1.0 - vT, 1.1 ) * mix( 1.0, 0.6, uVacuum );
	} else if ( vLayer < 2.5 ) {
		color = mix( uOuter, uOuterTip, vT );
		alpha = 0.3 * ( 1.0 - vT ) * mix( 1.0, 0.55, uVacuum );
	} else if ( vLayer < 3.5 ) {
		color = uCore;
		alpha = 1.0 - vT * vT;
	} else {
		color = uPool;
		float fall = 1.0 - vT * vT;
		alpha = 0.55 * fall * fall * ( 1.0 - smoothstep( 4.0, 70.0, uGround ) );
	}
	// A flame is a volume: brightest looked through its middle, gone at its outline.
	if ( vLayer < 2.5 ) {
		float body = mix( 0.16, 1.0, pow( vEdge, 1.3 ) );
		// Spread on the ground it is a sheet, seen edge-on from most places: keep some of it.
		alpha *= mix( body, max( body, 0.5 ) * 0.6, vSplash );
	}
	alpha *= power;
	if ( alpha < 0.003 ) discard;
	gl_FragColor = vec4( color, alpha );
	#include <colorspace_fragment>
}
`;

export interface Plume {
  readonly mesh: THREE.Mesh;
  /** `thrust` 0 … 1 is the throttle; `vacuum` 0 … 1 opens the flames out. */
  set(thrust: number, vacuum: number): void;
  /** `ground`: height of the nozzle plane above the ground under the rocket, metres. */
  update(elapsed: number, ground: number): void;
  dispose(): void;
}

function buildGeometry(): THREE.BufferGeometry {
  const rich = rocketLod() >= 1;
  const sides = rich ? 12 : 8;
  const rings = rich ? 10 : 6;
  const position: number[] = [];
  const centre: number[] = [];
  const layer: number[] = [];
  const seed: number[] = [];
  const index: number[] = [];

  const vertex = (x: number, y: number, z: number, c: readonly [number, number, number], l: number, s: number): void => {
    position.push(x, y, z);
    centre.push(c[0], c[1], c[2]);
    layer.push(l);
    seed.push(s);
  };
  const disc = (c: readonly [number, number, number], l: number, s: number, bands: number): void => {
    const base = position.length / 3;
    vertex(0, 0, 0, c, l, s);
    for (let b = 1; b <= bands; b++) {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        vertex((Math.cos(a) * b) / bands, 0, (Math.sin(a) * b) / bands, c, l, s);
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

  POD_ANGLES.forEach((angle, e) => {
    const c = around(angle, BAY.pod.ring, BAY.nozzle.y);
    // Outside in, so the core is laid over its own glow.
    for (const l of [2, 1, 0]) {
      const base = position.length / 3;
      for (let r = 0; r <= rings; r++) {
        // Rings crowd towards the nozzle, where the flame meets the ground on the pad.
        const t = (r / rings) ** 1.6;
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2;
          vertex(Math.cos(a), t, Math.sin(a), c, l, e);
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
    disc(c, 3, e, 1);
  });
  disc([0, BAY.nozzle.y, 0], 4, 0, 3);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aCentre', new THREE.Float32BufferAttribute(centre, 3));
  geometry.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  geometry.setIndex(index);
  // The shader moves every vertex: this is the room the flames and the pool can take up.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -12, 0), 40);
  return geometry;
}

/** Linear colour scaled past display white. */
function hot(hex: string, gain: number): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(gain);
}

export function makePlume(): Plume {
  const geometry = buildGeometry();
  const uniforms = {
    uThrust: { value: 0 },
    uVacuum: { value: 0 },
    uGround: { value: BAY.nozzle.y as number },
    uTime: { value: 0 },
    uFlicker: { value: rocketReducedMotion() ? 0.25 : 1 },
    uCore: { value: hot('#fff4d8', 3.2) },
    uCoreTip: { value: hot('#ffd9a0', 1.5) },
    uMid: { value: hot('#ff9030', 1.1) },
    uMidTip: { value: hot('#ff6a22', 0.85) },
    uOuter: { value: hot('#ff6424', 0.9) },
    uOuterTip: { value: hot('#b0401e', 0.6) },
    uPool: { value: hot('#ff8a48', 1) },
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

/**
 * Glints: every light halo of the scatter (lamp glare, marker blinks, drone lights) as ONE
 * instanced, camera-facing quad. The kit's halo is a sprite, which is a draw call each; with
 * forty lamp posts along the roads that would be most of the budget.
 *
 * Blinking runs in the vertex shader from a time uniform, so it costs nothing per frame.
 *
 * A glint is drawn where the world's bend (render/bend) draws the lamp it belongs to: the whole
 * quad is lowered by the drop at its centre, so it stays a square facing the camera.
 */
import * as THREE from 'three';
import { BEND_PARS, BEND_UNIFORM } from '../../render/bend';

export interface GlintBlink {
  /** Seconds per cycle. */
  period: number;
  /** Where in the cycle this glint starts, 0 … 1. */
  phase?: number;
  /** Fraction of the cycle it is lit. Default 0.12. */
  duty?: number;
  /** Brightness while "off", 0 … 1. Default 0.08. */
  floor?: number;
}

export interface Glints {
  readonly mesh: THREE.InstancedMesh;
  /**
   * Add a halo of `size` metres across. Returns its index for `move`, `dim` and `level`, or -1
   * when the capacity is used up (the other calls ignore that index).
   */
  add(x: number, y: number, z: number, size: number, color: string, opacity: number, blink?: GlintBlink): number;
  /** Reposition a glint (call `commit` once after moving any). */
  move(index: number, x: number, y: number, z: number): void;
  /** Change a glint's brightness. */
  dim(index: number, opacity: number): void;
  /** A glint's brightness as it is now: what to give back to `dim` after switching it off. */
  level(index: number): number;
  commit(): void;
  /** Upload what was added so far and fix the bounding sphere. Call once after the last `add`. */
  seal(): void;
  update(elapsed: number): void;
  dispose(): void;
}

const VERTEX = /* glsl */ `
uniform float uTime;
attribute vec4 aTint;
attribute vec4 aBlink;
varying vec2 vUv;
varying vec4 vTint;
${BEND_PARS}
void main() {
	vUv = uv;
	vec4 centre = modelViewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
	vec4 corner = centre;
	corner.xy += position.xy * length( instanceMatrix[ 0 ].xyz );
	gl_Position = projectionMatrix * zemanisterBentAt( corner, centre );
	float level = 1.0;
	if ( aBlink.x > 0.0 ) {
		float t = fract( uTime / aBlink.x + aBlink.y );
		level = mix( aBlink.w, 1.0, step( t, aBlink.z ) );
	}
	vTint = vec4( aTint.rgb, aTint.a * level );
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vTint;
void main() {
	gl_FragColor = vec4( vTint.rgb, vTint.a * texture2D( uMap, vUv ).a );
	#include <colorspace_fragment>
}
`;

function haloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

const _m = new THREE.Matrix4();
const _c = new THREE.Color();

/**
 * `capacity` is fixed up front. `still` freezes the blinking at a steady glow (reduced motion).
 * `roaming` glints move every frame, so the mesh is never culled and uploads on `commit`.
 */
export function createGlints(capacity: number, opts: { still?: boolean; roaming?: boolean; name?: string } = {}): Glints {
  const size = Math.max(1, capacity);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4);
  const blink = new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4);
  geometry.setAttribute('aTint', tint);
  geometry.setAttribute('aBlink', blink);
  const map = haloTexture();
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uMap: { value: map }, zemanisterBend: BEND_UNIFORM },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, size);
  mesh.name = opts.name ?? 'scatter-glints';
  mesh.count = 0;
  mesh.frustumCulled = !opts.roaming;
  if (opts.roaming) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tint.setUsage(THREE.DynamicDrawUsage);
  }
  let full = false;

  return {
    mesh,
    add(x, y, z, diameter, color, opacity, pulse) {
      const i = mesh.count;
      if (i >= size) {
        if (!full) console.warn(`[zemanister] ${mesh.name}: more than ${size} glints asked for; the rest are left out`);
        full = true;
        return -1;
      }
      mesh.count = i + 1;
      mesh.setMatrixAt(i, _m.makeScale(diameter, diameter, diameter).setPosition(x, y, z));
      _c.set(color);
      tint.setXYZW(i, _c.r, _c.g, _c.b, opacity);
      if (pulse && !opts.still) blink.setXYZW(i, pulse.period, pulse.phase ?? 0, pulse.duty ?? 0.12, pulse.floor ?? 0.08);
      else blink.setXYZW(i, 0, 0, 1, 1);
      // A steady glow in place of a blink sits between "on" and "off".
      if (pulse && opts.still) tint.setW(i, opacity * 0.6);
      return i;
    },
    move(index, x, y, z) {
      if (index < 0) return;
      const e = mesh.instanceMatrix.array;
      e[index * 16 + 12] = x;
      e[index * 16 + 13] = y;
      e[index * 16 + 14] = z;
    },
    dim(index, opacity) {
      if (index < 0) return;
      tint.setW(index, opacity);
      tint.needsUpdate = true;
    },
    level(index) {
      return index < 0 ? 0 : tint.getW(index);
    },
    commit() {
      mesh.instanceMatrix.needsUpdate = true;
    },
    seal() {
      mesh.instanceMatrix.needsUpdate = true;
      tint.needsUpdate = true;
      blink.needsUpdate = true;
      if (!opts.roaming) mesh.computeBoundingSphere();
    },
    update(elapsed) {
      material.uniforms.uTime.value = elapsed;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      map.dispose();
      mesh.dispose();
    },
  };
}

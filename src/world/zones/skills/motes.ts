/**
 * Motes of light drifting up off the crystals: one small additive point cloud for the whole
 * field. With reduced motion they hang still.
 */
import * as THREE from 'three';

export interface MoteSource {
  x: number;
  z: number;
  /** Motes start between these distances from (x, z) … */
  inner: number;
  outer: number;
  /** … and rise from `bottom` to `top`, metres above y = 0, fading in and out at the ends. */
  bottom: number;
  top: number;
  color: string;
  count: number;
}

export interface Motes {
  object: THREE.Points;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

function spriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.6)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 32, 32);
  }
  return new THREE.CanvasTexture(canvas);
}

export function createMotes(sources: readonly MoteSource[], rand: () => number, reducedMotion: boolean): Motes {
  const total = sources.reduce((sum, source) => sum + source.count, 0);
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  // Per mote: x, z, bottom, span, phase, rate, sway phase, then its colour.
  const seed = new Float32Array(total * 10);
  const tint = new THREE.Color();
  let n = 0;
  for (const source of sources) {
    tint.set(source.color).multiplyScalar(1.6);
    for (let i = 0; i < source.count; i++, n++) {
      const a = rand() * Math.PI * 2;
      const d = source.inner + rand() * (source.outer - source.inner);
      const span = (source.top - source.bottom) * (0.6 + rand() * 0.4);
      seed.set([source.x + Math.cos(a) * d, source.z + Math.sin(a) * d, source.bottom, span, rand(), (0.16 + rand() * 0.22) / span, rand() * 6.283, tint.r, tint.g, tint.b], n * 10);
    }
  }

  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3);
  const color = new THREE.BufferAttribute(colors, 3);
  position.setUsage(THREE.DynamicDrawUsage);
  color.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  const map = spriteTexture();
  const material = new THREE.PointsMaterial({
    size: 0.2,
    sizeAttenuation: true,
    map,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const object = new THREE.Points(geometry, material);
  object.name = 'crystal-motes';
  // The cloud spans the whole field and its points move: culling it by a stale sphere would pop.
  object.frustumCulled = false;

  const place = (elapsed: number): void => {
    for (let i = 0; i < total; i++) {
      const k = i * 10;
      const t = (seed[k + 4] + elapsed * seed[k + 5]) % 1;
      const sway = elapsed * 0.35 + seed[k + 6];
      positions[i * 3] = seed[k] + Math.sin(sway) * 0.3;
      positions[i * 3 + 1] = seed[k + 2] + t * seed[k + 3];
      positions[i * 3 + 2] = seed[k + 1] + Math.cos(sway * 0.8) * 0.3;
      const fade = Math.min(1, t * 6, (1 - t) * 3);
      colors[i * 3] = seed[k + 7] * fade;
      colors[i * 3 + 1] = seed[k + 8] * fade;
      colors[i * 3 + 2] = seed[k + 9] * fade;
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
  };
  place(0);

  return {
    object,
    update(_dt, elapsed) {
      if (!reducedMotion) place(elapsed);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      map.dispose();
      object.removeFromParent();
    },
  };
}

/**
 * What moves on top of the water: expanding ripple rings and flung droplets. Two pooled,
 * instanced meshes shared by every body of water; nothing is allocated after start-up.
 */
import * as THREE from 'three';
import { CONFIG, PALETTE } from '../../config';
import type { GameContext } from '../../types';

const MAX_RINGS = 96;
const MAX_DROPS = 160;
/** Floats per droplet: position, velocity, life left, life span, size, water level under it. */
const DROP_STRIDE = 10;
const DROP_GRAVITY = Math.abs(CONFIG.physics.gravity);
/** Rings are laid this far above the still surface, clear of the swell under them. */
const RING_LIFT = 0.05;

const RING_VERTEX = /* glsl */ `
  attribute vec4 aRing;  // centre x, y, z and birth time
  attribute vec4 aShape; // start radius, end radius, life, strength
  uniform float uTime;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vBand;
  #include <fog_pars_vertex>
  void main() {
    float age = (uTime - aRing.w) / aShape.z;
    float live = step(0.0, age) * step(age, 1.0);
    // Fast at first, then easing out, like a real ripple.
    float radius = mix(aShape.x, aShape.y, 1.0 - (1.0 - age) * (1.0 - age)) * live;
    vUv = position.xz;
    vAlpha = aShape.w * live * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.08, age);
    // Line width as a share of the radius: about 14 cm on the water whatever the size.
    vBand = clamp(0.14 / max(radius, 0.01), 0.02, 0.5);
    vec4 mvPosition = viewMatrix * vec4(aRing.x + position.x * radius, aRing.y, aRing.z + position.z * radius, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const RING_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vBand;
  #include <fog_pars_fragment>
  void main() {
    float r = length(vUv);
    float outer = smoothstep(1.0 - 2.0 * vBand, 1.0 - vBand, r) * (1.0 - smoothstep(1.0 - vBand, 1.0, r));
    // A fainter trailing ring inside the first.
    float inner = smoothstep(0.62 - 2.0 * vBand, 0.62 - vBand, r) * (1.0 - smoothstep(0.62 - vBand, 0.62, r));
    float alpha = vAlpha * (outer + inner * 0.45);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const DROP_VERTEX = /* glsl */ `
  attribute vec4 aDrop; // world centre, radius
  attribute float aFade;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_vertex>
  void main() {
    vUv = position.xy;
    vFade = aFade;
    vec4 mvPosition = viewMatrix * vec4(aDrop.xyz, 1.0);
    mvPosition.xy += position.xy * aDrop.w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const DROP_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_fragment>
  void main() {
    // Chunky square-cut beads rather than soft discs: they belong to the faceted water.
    float edge = max(abs(vUv.x), abs(vUv.y));
    float alpha = vFade * (1.0 - smoothstep(0.8, 1.0, edge));
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export interface Spray {
  /** One ring spreading from `r0` to `r1` metres over `life` seconds, starting `delay` seconds from now. */
  ring(x: number, y: number, z: number, r0: number, r1: number, life: number, strength: number, delay?: number): void;
  /** One droplet; it is dropped when it falls back to `level`. */
  drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, level: number): void;
  update(dt: number, time: number): void;
  dispose(): void;
}

export function createSpray(ctx: GameContext): Spray {
  const tint = new THREE.Color(PALETTE.hull).lerp(new THREE.Color(PALETTE.glass), 0.25);
  let time = 0;

  /* ---------------------------------------------------------------- rings */

  const ringGeometry = new THREE.InstancedBufferGeometry();
  ringGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, 1]), 3),
  );
  ringGeometry.setIndex([0, 1, 2, 2, 1, 3]);
  const ringCentres = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS * 4), 4);
  const ringShapes = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS * 4), 4);
  // Unused slots must not divide by a zero life in the shader.
  for (let i = 0; i < MAX_RINGS; i++) {
    ringCentres.setW(i, -1e4);
    ringShapes.setZ(i, 1);
  }
  ringCentres.setUsage(THREE.DynamicDrawUsage);
  ringShapes.setUsage(THREE.DynamicDrawUsage);
  ringGeometry.setAttribute('aRing', ringCentres);
  ringGeometry.setAttribute('aShape', ringShapes);
  ringGeometry.instanceCount = MAX_RINGS;
  const ringMaterial = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uColor: { value: tint } }]),
    vertexShader: RING_VERTEX,
    fragmentShader: RING_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
  const rings = new THREE.Mesh(ringGeometry, ringMaterial);
  rings.name = 'water-ripples';
  rings.frustumCulled = false;
  rings.renderOrder = 0;
  /** When the youngest ring dies; the mesh is hidden once the time is past it. */
  let ringsUntil = -1;
  let ringCursor = 0;
  rings.visible = false;

  /* ---------------------------------------------------------------- drops */

  const dropGeometry = new THREE.InstancedBufferGeometry();
  dropGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3),
  );
  dropGeometry.setIndex([0, 1, 2, 2, 1, 3]);
  const dropCentres = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DROPS * 4), 4);
  const dropFades = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DROPS), 1);
  dropCentres.setUsage(THREE.DynamicDrawUsage);
  dropFades.setUsage(THREE.DynamicDrawUsage);
  dropGeometry.setAttribute('aDrop', dropCentres);
  dropGeometry.setAttribute('aFade', dropFades);
  dropGeometry.instanceCount = MAX_DROPS;
  const dropMaterial = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: tint } }]),
    vertexShader: DROP_VERTEX,
    fragmentShader: DROP_FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const drops = new THREE.Mesh(dropGeometry, dropMaterial);
  drops.name = 'water-droplets';
  drops.frustumCulled = false;
  drops.renderOrder = 3;
  drops.visible = false;
  const drop = new Float32Array(MAX_DROPS * DROP_STRIDE);
  let dropCursor = 0;
  let dropsAlive = 0;

  ctx.scene.add(rings, drops);

  function stepDrops(dt: number): void {
    const centres = dropCentres.array as Float32Array;
    const fades = dropFades.array as Float32Array;
    for (let n = 0; n < MAX_DROPS; n++) {
      const i = n * DROP_STRIDE;
      if (drop[i + 6] <= 0) continue;
      drop[i + 6] -= dt;
      drop[i + 4] -= DROP_GRAVITY * dt;
      drop[i] += drop[i + 3] * dt;
      drop[i + 1] += drop[i + 4] * dt;
      drop[i + 2] += drop[i + 5] * dt;
      if (drop[i + 6] <= 0 || (drop[i + 4] < 0 && drop[i + 1] < drop[i + 9])) {
        drop[i + 6] = 0;
        dropsAlive--;
        centres[n * 4 + 3] = 0;
        fades[n] = 0;
        continue;
      }
      const left = drop[i + 6] / drop[i + 7];
      centres[n * 4] = drop[i];
      centres[n * 4 + 1] = drop[i + 1];
      centres[n * 4 + 2] = drop[i + 2];
      centres[n * 4 + 3] = drop[i + 8] * (0.55 + 0.45 * left);
      fades[n] = Math.min(1, left * 3) * 0.9;
    }
    dropCentres.needsUpdate = true;
    dropFades.needsUpdate = true;
  }

  return {
    ring(x, y, z, r0, r1, life, strength, delay = 0) {
      const i = ringCursor * 4;
      ringCursor = (ringCursor + 1) % MAX_RINGS;
      const centres = ringCentres.array as Float32Array;
      const shapes = ringShapes.array as Float32Array;
      centres[i] = x;
      centres[i + 1] = y + RING_LIFT;
      centres[i + 2] = z;
      centres[i + 3] = time + delay;
      shapes[i] = r0;
      shapes[i + 1] = r1;
      shapes[i + 2] = life;
      shapes[i + 3] = strength;
      ringCentres.needsUpdate = true;
      ringShapes.needsUpdate = true;
      ringsUntil = Math.max(ringsUntil, time + delay + life);
      rings.visible = true;
    },
    drop(x, y, z, vx, vy, vz, size, life, level) {
      const i = dropCursor * DROP_STRIDE;
      dropCursor = (dropCursor + 1) % MAX_DROPS;
      if (drop[i + 6] <= 0) dropsAlive++;
      drop[i] = x;
      drop[i + 1] = y;
      drop[i + 2] = z;
      drop[i + 3] = vx;
      drop[i + 4] = vy;
      drop[i + 5] = vz;
      drop[i + 6] = life;
      drop[i + 7] = life;
      drop[i + 8] = size;
      drop[i + 9] = level;
      drops.visible = true;
    },
    update(dt, now) {
      time = now;
      ringMaterial.uniforms.uTime.value = now;
      if (rings.visible && now > ringsUntil) rings.visible = false;
      if (dropsAlive > 0) stepDrops(dt);
      else if (drops.visible) drops.visible = false;
    },
    dispose() {
      rings.removeFromParent();
      drops.removeFromParent();
      ringGeometry.dispose();
      dropGeometry.dispose();
      ringMaterial.dispose();
      dropMaterial.dispose();
    },
  };
}

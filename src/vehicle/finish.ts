/**
 * Surface properties stay attached to the part as its livery changes. Store one
 * short record per vertex so that the rubber, painted panels, bare metal and glass
 * can share a draw, the scene's environment lighting and the usual shadow pass.
 */
import * as THREE from 'three';
import { PALETTE as P } from '../config';
import type { Plasma } from './plasma';

/** Fixed finishes outside the three paints. */
export const PART = {
  steel: '#adb9c8',
  graphite: '#3b465b',
  rubber: '#1d2030',
  tread: '#32394a',
  cell: '#243e68',
  contact: '#8b9cc8',
  throat: '#0c1020',
} as const;

/** Linear roughness and metalness, independent of the sRGB paint. */
const COATING: Record<string, readonly [number, number]> = {
  [P.hull]: [0.34, 0.07],
  [P.hullShade]: [0.43, 0.26],
  [P.accent]: [0.31, 0.12],
  [P.trim]: [0.48, 0.32],
  [P.trimLight]: [0.37, 0.5],
  [P.foil]: [0.3, 0.78],
  [P.glass]: [0.21, 0.14],
  [PART.steel]: [0.25, 0.85],
  [PART.graphite]: [0.4, 0.68],
  [PART.rubber]: [0.9, 0],
  [PART.tread]: [0.8, 0],
  [PART.cell]: [0.17, 0.32],
  [PART.contact]: [0.34, 0.65],
  [PART.throat]: [0.72, 0.18],
};

export function finishOf(color: string): readonly [number, number] {
  return COATING[color] ?? COATING[P.hull];
}

/**
 * The last two bytes hold the fall-off of light from each bank, in the hull's own
 * frame. Only the hull has nozzles. The other parts keep zeroes for those bytes.
 */
export function reflectJets(hull: THREE.BufferGeometry, nozzles: readonly (readonly [number, number, number])[], bank: 'boost' | 'hop'): void {
  const position = hull.getAttribute('position');
  const surface = hull.getAttribute('aFinish');
  for (let i = 0; i < position.count; i++) {
    let nearest = Infinity;
    for (const [x, y, z] of nozzles) {
      const d2 = (position.getX(i) - x) ** 2 + (position.getY(i) - y) ** 2 + (position.getZ(i) - z) ** 2;
      nearest = Math.min(nearest, d2);
    }
    const spill = Math.exp(-nearest * 80);
    if (bank === 'boost') surface.setZ(i, spill);
    else surface.setW(i, spill);
  }
}

export function roverMaterial(boost: Plasma, hop: Plasma): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ flatShading: true, vertexColors: true });
  material.customProgramCacheKey = () => 'zemanister-rover';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBoostSpill = boost.spill;
    shader.uniforms.uHopSpill = hop.spill;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFinish;\nvarying vec4 vFinish;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = aFinish;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uBoostSpill;
        uniform vec3 uHopSpill;
        varying vec4 vFinish;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        roughnessFactor = vFinish.x;
        metalnessFactor = vFinish.y;
        totalEmissiveRadiance += vFinish.z * uBoostSpill + vFinish.w * uHopSpill;`);
  };
  return material;
}

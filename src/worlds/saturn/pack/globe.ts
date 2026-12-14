/**
 * The planet: a real banded globe at the centre of the rings, sunk to its equator in the ring
 * plane, so that from the bands it rises like a wall that fills the sky inside them.
 *
 * Low-poly in the house style: one flat facet per patch of cloud, coloured by its latitude
 * (the belts and zones), with the belts' edges wandering a little and two pale ovals drifting
 * in the southern belts. The scene's own sun lights it, so its day side and its night side
 * agree with every shadow on the ring. The rings' shadow is painted into the half below the
 * ring plane, where the sun (which stands above the plane) really throws it: it shows from the
 * inner band, through the gap, and on the way down when the rover falls.
 *
 * One mesh, one draw call, drawn with the kit's paint. It is solid: a rover that hops off the
 * inner edge at full boost meets it and drops, instead of flying through the clouds.
 */
import * as THREE from 'three';
import type { GameContext, System } from '../../../types';
import { paintMaterial } from '../../../world/props';
import { GLOBE_RADIUS } from '../ground';
import { CX, CZ, RAD, ringShade } from './layout';

/** Belts and zones from the equator to the pole: [latitude where it ends, colour]. The south is the north, a shade warmer. */
const BELTS: readonly (readonly [number, string])[] = [
  [7, '#f4e6ba'],
  [13, '#dcc48a'],
  [21, '#ecd9a6'],
  [28, '#c9aa6c'],
  [36, '#dfc890'],
  [44, '#b9995f'],
  [52, '#cfb47c'],
  [60, '#aa8c58'],
  [70, '#bfa672'],
  [79, '#9d875a'],
  [90, '#8c8468'],
];
const OVAL = '#f6edcf';
/** The pale ovals: [latitude, longitude, half-height, half-width], degrees. */
const OVALS: readonly (readonly [number, number, number, number])[] = [
  [-33, 205, 5, 13],
  [-49, 320, 4, 9],
  [41, 150, 3.5, 9],
];

function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function beltColor(latitude: number, target: THREE.Color): THREE.Color {
  const lat = Math.abs(latitude);
  for (const [end, color] of BELTS) {
    if (lat <= end) return target.set(color);
  }
  return target.set(BELTS[BELTS.length - 1][1]);
}

/** The globe's facets: `rows` from pole to pole, twice as many round. */
function globeGeometry(rows: number): THREE.BufferGeometry {
  const around = rows * 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  const pale = new THREE.Color(OVAL);
  const point = (lat: number, lon: number): [number, number, number] => {
    const c = Math.cos(lat * RAD);
    return [Math.sin(lon * RAD) * c * GLOBE_RADIUS, Math.sin(lat * RAD) * GLOBE_RADIUS, -Math.cos(lon * RAD) * c * GLOBE_RADIUS];
  };
  const push = (p: readonly [number, number, number], shade: number): void => {
    positions.push(p[0], p[1], p[2]);
    normals.push(p[0] / GLOBE_RADIUS, p[1] / GLOBE_RADIUS, p[2] / GLOBE_RADIUS);
    colors.push(color.r * shade, color.g * shade, color.b * shade);
  };
  const step = 180 / rows;
  for (let row = 0; row < rows; row++) {
    const top = 90 - row * step;
    const bottom = top - step;
    const middle = (top + bottom) / 2;
    for (let i = 0; i < around; i++) {
      const lon0 = (i / around) * 360;
      const lon1 = ((i + 1) / around) * 360;
      const lon = (lon0 + lon1) / 2;
      // The belts' edges wander: each facet reads its colour a little north or south of itself.
      const wander = Math.sin(lon * RAD * 5 + middle * 0.21) * 1.5 + Math.sin(lon * RAD * 11 + middle * 0.5) * 0.8;
      beltColor(middle + wander, color);
      if (middle < 0) color.offsetHSL(0.006, 0.02, -0.012);
      for (const [lat, at, tall, wide] of OVALS) {
        const dLon = ((lon - at + 540) % 360) - 180;
        const inside = 1 - (((middle - lat) / tall) ** 2 + (dLon / wide) ** 2);
        if (inside > 0) color.lerp(pale, Math.min(1, inside * 2.2));
      }
      const gain = 0.975 + hash(row, i) * 0.05;
      const a = point(top, lon0);
      const b = point(bottom, lon0);
      const c = point(bottom, lon1);
      const d = point(top, lon1);
      // The rings' shadow, judged at the facet's own corners so its edge follows the bands.
      const shade = (p: readonly [number, number, number]): number => gain * (1 - 0.62 * ringShade(CX + p[0], p[1], CZ + p[2]));
      // Counter-clockwise seen from outside (longitude grows to the left of someone facing the globe).
      if (row > 0) {
        push(a, shade(a));
        push(d, shade(d));
        push(b, shade(b));
      }
      if (row < rows - 1) {
        push(d, shade(d));
        push(c, shade(c));
        push(b, shade(b));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

export interface Globe extends System {
  readonly object: THREE.Mesh;
}

export function createGlobe(ctx: GameContext): Globe {
  const detail = ctx.quality.settings.detail;
  // Facets of about 5 m at the equator on the high tier, 10 m on the low: seen from 100 m and more.
  const geometry = globeGeometry(detail >= 0.9 ? 72 : detail >= 0.6 ? 52 : 36);
  // Cloud tops are matt: the kit's paint with no sheen (the same program, another roughness).
  const material = paintMaterial().clone();
  material.roughness = 1;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'saturn-globe';
  mesh.position.set(CX, 0, CZ);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  // It is the world's one landmark: never the far-cull's to hide.
  mesh.userData.selfCulled = true;
  ctx.scene.add(mesh);

  const collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.ball(GLOBE_RADIUS), { position: { x: CX, y: 0, z: CZ }, friction: 0.2, restitution: 0.1 });

  return {
    object: mesh,
    dispose() {
      ctx.physics.removeStatic(collider);
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

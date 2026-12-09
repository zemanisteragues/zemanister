/**
 * The drawn surface of one body of water: a faceted sheet clipped to where the ground is
 * actually under water, shaded by depth.
 *
 * The depth comes from a small map baked from the terrain when the body is added, read per
 * pixel: that is what gives the clear shallows, the deep middle and a shoreline band that
 * laps in and out with the swell, without a second render pass.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import type { GameContext, WaterBodyDef } from '../../types';
import { PLANET_DIRECTION, SUN_DIRECTION } from '../sky/shared';
import { SWELL_GLSL, SWELL_MAX } from './swell';

/** Texels along one edge of the depth map. */
const DEPTH_MAP = 128;
/** The map stores depths from -DEPTH_BIAS (dry ground just above the water) to DEPTH_SPAN - DEPTH_BIAS metres. */
const DEPTH_BIAS = 0.5;
const DEPTH_SPAN = 5;
/** Height of the per-vertex chop that breaks the sheet into facets, metres. */
const CHOP = 0.028;
/** Depth over which the swell dies away towards the shore, so the water never lifts off the beach. */
const CALM_DEPTH = 0.9;

/** Share of the swell that is drawn over water `depth` metres deep: none at the waterline, all of it in the open. */
export const swellShare = (depth: number): number => THREE.MathUtils.smoothstep(depth, 0.05, CALM_DEPTH);
/** Triangle budget of one body at the lowest and the highest detail. */
const TRIANGLES_MIN = 2400;
const TRIANGLES_MAX = 5600;

const VERTEX = /* glsl */ `
  attribute float aCalm;
  attribute float aSeed;
  uniform float uTime;
  uniform vec3 uBody; // centre x, centre z, 1 / edge of the depth map
  varying vec3 vWorld;
  varying vec2 vMapUv;
  varying float vWave;
  #include <fog_pars_vertex>
  ${SWELL_GLSL}
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    float chop = ${CHOP.toFixed(4)} * sin(uTime * (1.1 + aSeed * 1.3) + aSeed * 43.0);
    vWave = (outpostSwell(world.xz, uTime) + chop) * aCalm;
    world.y += vWave;
    vWorld = world.xyz;
    vMapUv = (world.xz - uBody.xy) * uBody.z + 0.5;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uDepthMap;
  uniform float uTime;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uSheen;
  uniform vec3 uFoam;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlint;
  uniform vec3 uPlanetDir;
  uniform vec3 uPlanetGlint;
  varying vec3 vWorld;
  varying vec2 vMapUv;
  varying float vWave;
  #include <fog_pars_fragment>
  void main() {
    float depth = texture2D(uDepthMap, vMapUv).r * ${DEPTH_SPAN.toFixed(1)} - ${DEPTH_BIAS.toFixed(1)} + vWave;
    // One normal per triangle, from the surface as displaced: the facets. The real slopes are a
    // few degrees, so they are steepened for shading, or the sheet would read as a flat mirror.
    vec3 n = cross(dFdx(vWorld), dFdy(vWorld));
    n = normalize(n.y < 0.0 ? -n : n);
    n = normalize(vec3(n.x * 5.0, n.y, n.z * 5.0));
    vec3 view = normalize(cameraPosition - vWorld);

    float body = 1.0 - exp(-max(depth, 0.0) * 0.95);
    vec3 color = mix(uShallow, uDeep, body);
    float alpha = mix(0.34, 0.9, body);
    color *= 0.78 + 0.44 * max(dot(n, uSunDir), 0.0);

    // Towards the horizon the water turns to sky sheen and hides what lies under it.
    float graze = pow(1.0 - max(dot(n, view), 0.0), 3.0);
    color = mix(color, uSheen, graze * 0.5);
    alpha = mix(alpha, 0.96, graze * 0.75);

    // Shoreline: a bright band at the water's edge and one fainter line lapping a little way out.
    float foam = 1.0 - smoothstep(0.02, 0.2, depth);
    float lap = 0.42 + 0.1 * sin(uTime * 0.7 + vWorld.x * 0.21 + vWorld.z * 0.17);
    foam = max(foam, 0.4 * (1.0 - smoothstep(0.0, 0.07, abs(depth - lap))));
    color = mix(color, uFoam, foam);
    alpha = mix(alpha, 0.92, foam) * smoothstep(-0.03, 0.03, depth);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    // Glints go in after the tone curve, so they stay above white and the bloom picks them up:
    // a tight one from the sun, a broad path of planet-shine under the home planet.
    float sun = pow(max(dot(n, normalize(uSunDir + view)), 0.0), 300.0);
    float planet = pow(max(dot(n, normalize(uPlanetDir + view)), 0.0), 70.0);
    gl_FragColor.rgb += (uSunGlint * sun + uPlanetGlint * planet) * (1.0 - foam);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export interface WaterSurface {
  readonly mesh: THREE.Mesh;
  setTime(time: number): void;
  dispose(): void;
}

/** Deterministic 0 … 1 hash of a grid position. */
function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createWaterSurface(ctx: GameContext, def: WaterBodyDef): WaterSurface {
  const heightAt = (x: number, z: number): number => ctx.terrain.heightAt(x, z);
  const size = def.radius * 2;

  // Depth map over the body's bounding square. A texel outside the disc counts as dry.
  const data = new Uint8Array(DEPTH_MAP * DEPTH_MAP);
  let wet = 0;
  for (let j = 0; j < DEPTH_MAP; j++) {
    for (let i = 0; i < DEPTH_MAP; i++) {
      const lx = ((i + 0.5) / DEPTH_MAP - 0.5) * size;
      const lz = ((j + 0.5) / DEPTH_MAP - 0.5) * size;
      const inside = lx * lx + lz * lz <= def.radius * def.radius;
      const depth = inside ? def.level - heightAt(def.x + lx, def.z + lz) : -DEPTH_BIAS;
      if (depth > 0) wet++;
      data[j * DEPTH_MAP + i] = Math.round(THREE.MathUtils.clamp((depth + DEPTH_BIAS) / DEPTH_SPAN, 0, 1) * 255);
    }
  }
  const depthMap = new THREE.DataTexture(data, DEPTH_MAP, DEPTH_MAP, THREE.RedFormat, THREE.UnsignedByteType);
  depthMap.magFilter = THREE.LinearFilter;
  depthMap.minFilter = THREE.LinearFilter;
  depthMap.needsUpdate = true;

  // A jittered triangular grid, spaced so the wet part of the square lands on the budget.
  const budget = THREE.MathUtils.lerp(TRIANGLES_MIN, TRIANGLES_MAX, ctx.quality.settings.detail);
  const wetArea = Math.max(1, (wet / (DEPTH_MAP * DEPTH_MAP)) * size * size);
  const spacing = THREE.MathUtils.clamp(Math.sqrt(wetArea / (0.433 * budget)) * 1.04, 0.6, 4);
  const rowStep = spacing * 0.866;
  const columns = Math.ceil(size / spacing) + 2;
  const rows = Math.ceil(size / rowStep) + 2;
  const count = columns * rows;

  const positions = new Float32Array(count * 3);
  const calm = new Float32Array(count);
  const seeds = new Float32Array(count);
  const depths = new Float32Array(count);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const v = r * columns + c;
      const lx = (c - (columns - 1) / 2 + (r % 2 === 0 ? 0 : 0.5)) * spacing + (hash(c, r) - 0.5) * spacing * 0.36;
      const lz = (r - (rows - 1) / 2) * rowStep + (hash(r + 17, c + 5) - 0.5) * spacing * 0.36;
      const depth = def.level - heightAt(def.x + lx, def.z + lz);
      positions[v * 3] = lx;
      positions[v * 3 + 2] = lz;
      depths[v] = lx * lx + lz * lz <= (def.radius + spacing) ** 2 ? depth : -1;
      calm[v] = swellShare(depth);
      seeds[v] = hash(c * 3 + 1, r * 7 + 2);
    }
  }
  const indices: number[] = [];
  const dry = -SWELL_MAX - CHOP;
  const tri = (a: number, b: number, c: number): void => {
    if (depths[a] > dry || depths[b] > dry || depths[c] > dry) indices.push(a, b, c);
  };
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < columns - 1; c++) {
      const a = r * columns + c;
      const b = a + 1;
      const d = a + columns;
      const e = d + 1;
      if (r % 2 === 0) {
        tri(a, d, b);
        tri(b, d, e);
      } else {
        tri(a, d, e);
        tri(a, e, b);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aCalm', new THREE.BufferAttribute(calm, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), def.radius + spacing);

  const base = new THREE.Color(def.color ?? PALETTE.water);
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uBody: { value: new THREE.Vector3(def.x, def.z, 1 / size) },
        uDepthMap: { value: null },
        uShallow: { value: base.clone().lerp(new THREE.Color(PALETTE.glass), 0.4) },
        uDeep: { value: base.clone().multiplyScalar(0.42).lerp(new THREE.Color(PALETTE.skyMid), 0.3) },
        uSheen: { value: base.clone().lerp(new THREE.Color(PALETTE.hull), 0.25) },
        uFoam: { value: new THREE.Color(PALETTE.hull) },
        uSunDir: { value: SUN_DIRECTION.clone() },
        uSunGlint: { value: new THREE.Color('#fff1dc').multiplyScalar(2.6) },
        uPlanetDir: { value: PLANET_DIRECTION.clone() },
        uPlanetGlint: {
          value: new THREE.Color(PALETTE.accent2).lerp(new THREE.Color(PALETTE.hull), 0.55).multiplyScalar(0.9),
        },
      },
    ]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
  // After the merge, which would have cloned the texture.
  material.uniforms.uDepthMap.value = depthMap;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `water:${def.id}`;
  mesh.position.set(def.x, def.level, def.z);
  // Ahead of every other see-through thing, so buoys, holograms and spray draw over the water.
  mesh.renderOrder = -1;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();

  return {
    mesh,
    setTime(time) {
      material.uniforms.uTime.value = time;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      depthMap.dispose();
    },
  };
}

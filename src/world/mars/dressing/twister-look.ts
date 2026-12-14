/**
 * What a dust devil looks like: a tall funnel of dark dust, narrow at the foot and wide at the
 * top, that leans back from its own travel, snakes, and visibly turns; a skirt of dust churning
 * on the ground round its foot; streamers climbing it; a ragged head; stones circling its foot.
 *
 * Two draw calls for each funnel in view and two more for all the rest, and no shader of their own:
 *
 *   funnels   one mesh each, rewritten in place every frame (180 corners). Ordinary
 *             alpha-blended, lit, faceted dust from `mat()`, in two tones that wind round the
 *             funnel like the stripes of a barber's pole, so that it is seen to turn: two
 *             groups, two calls for each funnel in view. Only its outside is drawn, so from
 *             inside the view is clear; and the one that carries the rover thins to a veil.
 *   dust      one instanced call of soft camera-facing puffs. The vertex and fragment text is
 *             the rover's own dust (vehicle/effects.ts), character for character, so three
 *             hands back the program the rover compiled at load.
 *   debris    one instanced call of the kit's rock in the kit's paint, like the loose stones.
 *
 * Everything is in the scene and drawn from the first frame Mars is shown; nothing is switched
 * on when a devil comes near. An additive column washes out to a pale slab against the bright
 * sky and haze of Mars, which is why none of this adds light.
 *
 * Detail thins the dust and the debris, never the funnels. Reduced motion slows the clock the
 * devils run on (see weather.ts), which calms every part of this at once.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { BEND_PARS, BEND_UNIFORM } from '../../../render/bend';
import { mat } from '../../materials';
import { makeRock, paintMaterial } from '../../props';
import { meshesOf } from '../../scatter/shared';
import type { GameContext } from '../../../types';
import { funnelAxis, funnelRadius, type Twister } from './twister';

/** Rings up a funnel and corners round it. */
const ROWS = 15;
const SEG = 12;
/** Radians each ring is turned against the one below: the facets wind. */
const TWIST = 0.21;
/** The two tones of the funnel, and how solid each is. Dark enough to stand against a butterscotch sky. */
const DUST_LIGHT = '#96593a';
const DUST_DARK = '#5a2f1f';
const OPACITY_LIGHT = 0.86;
const OPACITY_DARK = 0.93;
/**
 * How much of that a funnel loses while it carries the rover: enough that the rover shows
 * through the near wall when it is behind it, not so much that the devil all but vanishes at
 * the very moment it has the rover (0.66 did that).
 */
const VEIL = 0.4;
/** The soft dust: its sunlit crown and its shaded underside. */
const PUFF_LIT = '#b98562';
const PUFF_SHADE = '#5c3524';

/** Puffs per devil at full detail: [skirt, streamers, head], for a small one and for the big one. */
const PUFFS_SMALL = [16, 9, 11] as const;
const PUFFS_BIG = [30, 16, 22] as const;
const DEBRIS_SMALL = 8;
const DEBRIS_BIG = 16;
const SKIRT = 0;
const STREAMER = 1;
const HEAD = 2;
/** Floats per puff or stone in its table: devil, kind, place in its set, then four numbers 0 … 1 of its own. */
const SEED = 7;

const GROUND = WORLDS.mars.ground;
/** The tones rocks.ts paints its loose stones in, so the kit hands back the very same geometry. */
const TONES = { base: GROUND.rock, dark: GROUND.rockDark, dust: GROUND.groundLight } as const;

/*
 * The rover's dust shader (vehicle/effects.ts, PUFF_VERTEX and PUFF_FRAGMENT), copied to the
 * letter: three keys a program on its source text, so an exact copy with the same options is
 * the same program and compiles nothing. If the two ever drift apart this simply becomes a
 * program of its own, compiled with the rest of Mars on the first frame it is shown.
 * (The text bends each puff with the ground under it, src/render/bend.ts, like the rover's:
 * the material below must hand it the same uniform.)
 */
const PUFF_VERTEX = /* glsl */ `
  attribute vec4 aPuff; // world centre, radius
  attribute float aFade;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_vertex>
  ${BEND_PARS}
  void main() {
    vUv = position.xy;
    vFade = aFade;
    vec4 mvCentre = viewMatrix * vec4(aPuff.xyz, 1.0);
    vec4 mvPosition = mvCentre;
    mvPosition.xy += position.xy * aPuff.w;
    gl_Position = projectionMatrix * zemanisterBentAt(mvPosition, mvCentre);
    #include <fog_vertex>
  }
`;

const PUFF_FRAGMENT = /* glsl */ `
  uniform vec3 uLit;
  uniform vec3 uShade;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_fragment>
  void main() {
    float r = length(vUv);
    // Soft rim, and a soft underside so the puff melts into the ground it sits on.
    float alpha = vFade * (1.0 - smoothstep(0.45, 1.0, r)) * smoothstep(-0.95, -0.2, vUv.y);
    if (alpha < 0.004) discard;
    // Sunlit crown, shaded underside: enough to give the puff some body.
    gl_FragColor = vec4(mix(uShade, uLit, clamp(vUv.y * 0.55 + 0.6, 0.0, 1.0)), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export interface TwisterLook {
  /** Thin or thicken the dust and the debris. The funnels are always whole. */
  applyDetail(detail: number): void;
  /** Pose everything from the devils as they are now. `holder` is the devil that has the rover, or -1. */
  update(dt: number, holder: number): void;
  /** Puffs and stones drawn right now. */
  readonly puffs: number;
  readonly stones: number;
  dispose(): void;
}

/** Small seeded stream, so the dust and the debris are the same on every visit. */
function stream(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
const fract = (value: number): number => value - Math.floor(value);

export function createTwisterLook(ctx: GameContext, twisters: readonly Twister[], parent: THREE.Object3D): TwisterLook {
  const count = twisters.length;
  const rand = stream(8123);

  /* ------------------------------------------------------------------ funnels */

  // Never read by a flat-shaded material, but whether a geometry HAS normals is part of what
  // three keys a program on: without them these meshes would be a variant of their own.
  const normals = new Float32Array(ROWS * SEG * 3);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  const light: number[] = [];
  const dark: number[] = [];
  for (let row = 0; row < ROWS - 1; row++) {
    for (let col = 0; col < SEG; col++) {
      const a = row * SEG + col;
      const b = row * SEG + ((col + 1) % SEG);
      const c = a + SEG;
      const d = b + SEG;
      // Two dark bands, each two corners wide, that climb one corner per ring. A quad's two
      // triangles meet on the diagonal that runs the same way, so each is toned by itself and
      // the bands come out as clean stripes winding round the funnel.
      ((col + row) % 6 < 2 ? dark : light).push(a, c, b);
      ((col + row + 1) % 6 < 2 ? dark : light).push(b, c, d);
    }
  }
  const index = [...light, ...dark];
  /** One funnel: a mesh standing on its devil's foot, rewritten in place every frame, in its own two tones. */
  const funnels = twisters.map((tw) => {
    const positions = new THREE.BufferAttribute(new Float32Array(ROWS * SEG * 3), 3);
    positions.setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', positions);
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(index);
    geometry.addGroup(0, light.length, 0);
    geometry.addGroup(light.length, dark.length, 1);
    // Wide enough for the tallest lean and sway: the corners move, the bound does not.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, tw.height * 0.5, 0), tw.height * 0.62 + tw.top * 1.4 + 10);
    // Clones of the factory's cached materials (the same program): a funnel thins while it
    // carries the rover, and a shared material must never be changed.
    const tones = [
      mat(DUST_LIGHT, { transparent: true, opacity: OPACITY_LIGHT, roughness: 1 }).clone(),
      mat(DUST_DARK, { transparent: true, opacity: OPACITY_DARK, roughness: 1 }).clone(),
    ];
    const mesh = new THREE.Mesh(geometry, tones);
    mesh.name = `mars-twister-funnel-${tw.index}`;
    // The big one is always drawn, so its program is compiled on the first frame of Mars and
    // never when a devil first comes into view; the others are left out when out of sight.
    mesh.frustumCulled = !tw.big;
    // After everything solid and before the dust, which is tested against the funnel's depth.
    mesh.renderOrder = 2;
    parent.add(mesh);
    return { mesh, geometry, positions, tones, thin: 0 };
  });

  const rowT = new Float32Array(ROWS);
  for (let row = 0; row < ROWS; row++) rowT[row] = (row / (ROWS - 1)) ** 1.25;
  const colCos = new Float32Array(SEG);
  const colSin = new Float32Array(SEG);
  /** A funnel is not round: every other corner stands a little proud, and the top ring is torn. */
  const ridge = new Float32Array(SEG);
  const tornOut = new Float32Array(SEG);
  const tornUp = new Float32Array(SEG);
  for (let col = 0; col < SEG; col++) {
    colCos[col] = Math.cos((col / SEG) * TAU);
    colSin[col] = Math.sin((col / SEG) * TAU);
    ridge[col] = col % 2 === 0 ? 1.03 : 0.97;
    tornOut[col] = 0.92 + 0.34 * rand();
    tornUp[col] = (rand() - 0.3) * 0.1;
  }

  /* --------------------------------------------------------------------- dust */

  let puffTotal = 0;
  for (const tw of twisters) for (const n of tw.big ? PUFFS_BIG : PUFFS_SMALL) puffTotal += n;
  const puffSeeds = new Float32Array(Math.max(1, puffTotal) * SEED);
  {
    let o = 0;
    for (const tw of twisters) {
      const sets = tw.big ? PUFFS_BIG : PUFFS_SMALL;
      for (let kind = 0; kind < sets.length; kind++) {
        for (let i = 0; i < sets[kind]; i++) {
          puffSeeds[o] = tw.index;
          puffSeeds[o + 1] = kind;
          puffSeeds[o + 2] = i;
          for (let s = 3; s < SEED; s++) puffSeeds[o + s] = rand();
          o += SEED;
        }
      }
    }
  }
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  quad.setIndex([0, 1, 2, 2, 1, 3]);
  const puffCentres = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, puffTotal) * 4), 4);
  const puffFades = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, puffTotal)), 1);
  puffCentres.setUsage(THREE.DynamicDrawUsage);
  puffFades.setUsage(THREE.DynamicDrawUsage);
  quad.setAttribute('aPuff', puffCentres);
  quad.setAttribute('aFade', puffFades);
  quad.instanceCount = 1;
  const puffMaterial = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        { uLit: { value: new THREE.Color(PUFF_LIT) }, uShade: { value: new THREE.Color(PUFF_SHADE) } },
      ]),
      zemanisterBend: BEND_UNIFORM,
    },
    vertexShader: PUFF_VERTEX,
    fragmentShader: PUFF_FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const dust = new THREE.Mesh(quad, puffMaterial);
  dust.name = 'mars-twister-dust';
  // Puffs are placed in scene coordinates by the shader: no bound would be right.
  dust.frustumCulled = false;
  dust.renderOrder = 3;
  parent.add(dust);

  /* ------------------------------------------------------------------- debris */

  let stoneTotal = 0;
  for (const tw of twisters) stoneTotal += tw.big ? DEBRIS_BIG : DEBRIS_SMALL;
  const stoneSeeds = new Float32Array(Math.max(1, stoneTotal) * SEED);
  // The kit's rock, cached there and shared with the loose stones: not ours to dispose.
  const stoneShape = meshesOf(makeRock({ seed: 5, tones: TONES }))[0].geometry;
  const debris = new THREE.InstancedMesh(stoneShape, paintMaterial(), Math.max(1, stoneTotal));
  debris.name = 'mars-twister-debris';
  debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  debris.frustumCulled = false;
  debris.castShadow = false;
  debris.receiveShadow = false;
  {
    const tint = new THREE.Color();
    let i = 0;
    for (const tw of twisters) {
      const n = tw.big ? DEBRIS_BIG : DEBRIS_SMALL;
      for (let j = 0; j < n; j++, i++) {
        const o = i * SEED;
        stoneSeeds[o] = tw.index;
        stoneSeeds[o + 2] = j;
        for (let s = 3; s < SEED; s++) stoneSeeds[o + s] = rand();
        // Every stone a shade of its own, none brighter than the ground.
        debris.setColorAt(i, tint.setScalar(0.62 + 0.42 * rand()));
      }
    }
  }
  debris.count = 0;
  parent.add(debris);

  /* ------------------------------------------------------------------- detail */

  /** Share of the dust and of the debris that is drawn: all of it on the top tier, half on the lowest. */
  let share = 1;
  let puffsDrawn = 0;
  let stonesDrawn = 0;
  const applyDetail = (detail: number): void => {
    share = detail >= 0.9 ? 1 : detail >= 0.6 ? 0.75 : 0.5;
  };
  applyDetail(ctx.quality.settings.detail);

  /* --------------------------------------------------------------------- pose */

  const axis = { x: 0, z: 0 };
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const tumble = new THREE.Quaternion();
  const euler = new THREE.Euler();

  const poseFunnels = (dt: number, holder: number): void => {
    for (let k = 0; k < count; k++) {
      const tw = twisters[k];
      const funnel = funnels[k];
      // The funnel that has the rover thins to a veil, so the ride is seen from behind it.
      funnel.thin += ((k === holder ? 1 : 0) - funnel.thin) * (1 - Math.exp(-5 * dt));
      funnel.tones[0].opacity = OPACITY_LIGHT * (1 - VEIL * funnel.thin);
      funnel.tones[1].opacity = OPACITY_DARK * (1 - VEIL * funnel.thin);
      funnel.mesh.position.set(tw.px, tw.ground, tw.pz);
      const P = funnel.positions.array as Float32Array;
      const turned = tw.dir * tw.spun;
      let o = 0;
      for (let row = 0; row < ROWS; row++) {
        const h = rowT[row] * tw.height;
        funnelAxis(tw, h, axis);
        const radius = funnelRadius(tw, h);
        const angle = turned + row * TWIST * tw.dir;
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        const last = row === ROWS - 1;
        // The lowest ring is under the ground, so no gap shows on a slope.
        const y = row === 0 ? -1 : h;
        for (let col = 0; col < SEG; col++) {
          const c = colCos[col] * ca - colSin[col] * sa;
          const s = colSin[col] * ca + colCos[col] * sa;
          const r = radius * ridge[col] * (last ? tornOut[col] : 1);
          P[o] = axis.x + c * r;
          P[o + 1] = y + (last ? tornUp[col] * tw.height : 0);
          P[o + 2] = axis.z + s * r;
          o += 3;
        }
      }
      funnel.positions.needsUpdate = true;
    }
  };

  const poseDust = (): void => {
    const centre = puffCentres.array as Float32Array;
    const fade = puffFades.array as Float32Array;
    let n = 0;
    for (let i = 0; i < puffTotal; i++) {
      const o = i * SEED;
      const tw = twisters[puffSeeds[o]];
      const kind = puffSeeds[o + 1];
      const sets = tw.big ? PUFFS_BIG : PUFFS_SMALL;
      if (puffSeeds[o + 2] >= Math.ceil(sets[kind] * share)) continue;
      const s1 = puffSeeds[o + 3];
      const s2 = puffSeeds[o + 4];
      const s3 = puffSeeds[o + 5];
      const s4 = puffSeeds[o + 6];
      const clock = tw.clock;
      let x: number;
      let y: number;
      let z: number;
      let radius: number;
      let alpha: number;
      if (kind === SKIRT) {
        // Thrown up at the foot, carried round and outwards while it grows and thins.
        const life = fract(clock * (0.26 + 0.26 * s1) + s2);
        const angle = s3 * TAU + tw.dir * clock * (1.3 + 1.5 * s4);
        const out = tw.core * (0.25 + 1.45 * life ** 0.75);
        radius = tw.core * (0.36 + 0.62 * life);
        x = tw.px + Math.cos(angle) * out;
        z = tw.pz + Math.sin(angle) * out;
        y = tw.ground + radius * 0.3 + tw.core * 0.35 * life;
        alpha = Math.min(1, life / 0.1) * (1 - life) ** 1.1 * 0.95;
      } else if (kind === STREAMER) {
        // Climbing the funnel on its skin, round and round.
        const life = fract(clock * (0.15 + 0.12 * s1) + s2);
        const h = tw.height * (0.03 + 0.85 * life);
        const girth = funnelRadius(tw, h);
        funnelAxis(tw, h, axis);
        const angle = s3 * TAU + tw.dir * clock * (1.7 + 1.3 * s4);
        const out = girth * (0.9 + 0.25 * s4);
        radius = girth * 0.55 + tw.foot * 0.5;
        x = tw.px + axis.x + Math.cos(angle) * out;
        z = tw.pz + axis.z + Math.sin(angle) * out;
        y = tw.ground + h;
        alpha = Math.sin(Math.PI * life) ** 0.7 * 0.55;
      } else {
        // The head: a slow ring of big soft puffs that hides the torn rim.
        const h = tw.height * (0.86 + 0.2 * s4 + 0.02 * Math.sin(clock * 0.6 + s2 * 9));
        funnelAxis(tw, h, axis);
        const angle = s2 * TAU + tw.dir * clock * (0.35 + 0.5 * s1);
        const out = tw.top * (0.45 + 0.75 * s3);
        radius = tw.top * (0.46 + 0.34 * s1);
        x = tw.px + axis.x + Math.cos(angle) * out;
        z = tw.pz + axis.z + Math.sin(angle) * out;
        y = tw.ground + h;
        alpha = 0.72 + 0.16 * Math.sin(clock * 0.9 + s3 * 7);
      }
      centre[n * 4] = x;
      centre[n * 4 + 1] = y;
      centre[n * 4 + 2] = z;
      centre[n * 4 + 3] = radius;
      fade[n] = alpha;
      n++;
    }
    puffsDrawn = n;
    // One puff of no size keeps the mesh drawn (and its program alive) when there is nothing to show.
    if (n === 0) centre[3] = 0;
    quad.instanceCount = Math.max(1, n);
    puffCentres.needsUpdate = true;
    puffFades.needsUpdate = true;
  };

  const poseDebris = (): void => {
    let n = 0;
    for (let i = 0; i < stoneTotal; i++) {
      const o = i * SEED;
      const tw = twisters[stoneSeeds[o]];
      if (stoneSeeds[o + 2] >= Math.ceil((tw.big ? DEBRIS_BIG : DEBRIS_SMALL) * share)) continue;
      const s1 = stoneSeeds[o + 3];
      const s2 = stoneSeeds[o + 4];
      const s3 = stoneSeeds[o + 5];
      const s4 = stoneSeeds[o + 6];
      const clock = tw.clock;
      // Round the foot, the near ones faster, each bobbing between the ground and a few metres up.
      const bob = 0.5 + 0.5 * Math.sin(clock * (0.5 + 0.9 * s4) + s2 * 20);
      const h = 0.35 + tw.lift * 0.62 * (0.06 + 0.94 * bob * bob);
      funnelAxis(tw, h, axis);
      const angle = s2 * TAU + tw.dir * clock * (3.3 - 1.9 * s3);
      const out = (funnelRadius(tw, h) + tw.core * (0.18 + 0.72 * s3)) * (1 + 0.12 * Math.sin(clock * 1.3 + s4 * 9));
      at.set(tw.px + axis.x + Math.cos(angle) * out, tw.ground + h, tw.pz + axis.z + Math.sin(angle) * out);
      tumble.setFromEuler(euler.set(clock * (1 + 2 * s1), clock * (0.7 + 2 * s3), s4 * 6));
      size.setScalar((0.13 + 0.3 * s1 * s1) * (tw.big ? 1.7 : 1));
      debris.setMatrixAt(n, matrix.compose(at, tumble, size));
      n++;
    }
    stonesDrawn = n;
    debris.count = n;
    debris.instanceMatrix.needsUpdate = true;
  };

  return {
    applyDetail,
    update(dt, holder) {
      poseFunnels(dt, holder);
      poseDust();
      poseDebris();
    },
    get puffs() {
      return puffsDrawn;
    },
    get stones() {
      return stonesDrawn;
    },
    dispose() {
      for (const funnel of funnels) {
        funnel.mesh.removeFromParent();
        funnel.geometry.dispose();
        for (const tone of funnel.tones) tone.dispose();
      }
      dust.removeFromParent();
      debris.removeFromParent();
      quad.dispose();
      puffMaterial.dispose();
      debris.dispose();
    },
  };
}

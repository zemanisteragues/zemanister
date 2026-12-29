/**
 * The drawn surface of one body of water. The same swell as the simulation moves
 * the sheet. Analytic slopes and crossing ripples pick out smaller crests in the
 * reflection, down to the finest wave that fits in a pixel.
 *
 * The depth comes from a map baked from the terrain when the body is added, read per pixel:
 * that is what gives the clear shallows, the deep middle and a shoreline band that laps in and
 * out with the swell, without a second render pass. It follows the ground as it is, so the
 * foam of a sea runs round every bay and headland of its island. A body with surf bakes a
 * second channel beside the depth: how steeply its bed shelves, which is where waves break.
 *
 * One shader draws every body, on every world: a lake, a sea round an island, a lake of lava.
 * What differs is uniforms (see `WaterShade`), so adding a body never compiles a program. A
 * sea that runs to the horizon is the same sheet with a flat skirt of deep water round it,
 * in the same draw call, fading into the haze before it ends.
 *
 * UNDER A SHIP that climbs or lands, the body's world is drawn `zemanisterSunk` off its own
 * place (contract/space.ts; zero at every other time) and the sheet with it. The swell, the
 * depth map, the body's radius and the shoreline's patterns are all places of that world, so
 * the vertex stage takes each point as it stands in its world (the drawn point less that
 * vector) and hands the fragment stage that; the eye is taken the same way where the two are
 * compared. What is drawn is the point as the group has it. With the vector zero the program
 * is what it was, bit for bit.
 *
 * ON A RING (contract/ring.ts; render/bend.ts, slot 5) a pond may hang 240 m overhead and be
 * looked straight down into, while in the flat world it lies 380 m off and is seen at half a
 * degree: shaded by the flat eye vector it would be a pale sheen with nothing under it. So
 * there the vertex stage hands the fragments the eye's direction FROM WHERE THE POINT IS
 * DRAWN, turned back into the water's own frame (`vLook`, added to the flat eye vector):
 * sheen, depth, the clear shallows and the glints are then those of the picture, from the far
 * side, from the wall of land ahead and from the pond's own bank. No uniform and no program
 * is added, and off a ring exactly zero is added.
 */
import * as THREE from 'three';
import { SUNK_UNIFORM } from '../../contract/space';
import { BEND_PARS, BEND_UNIFORM } from '../../render/bend';
import { GLSL_REFLECTION, SCREEN_HISTORY, SOLAR_COVER } from '../../render/screen';
import type { GameContext, WaterBodyDef } from '../../types';
import type { WaterShade } from './look';
import { RIPPLE_GLSL } from './ripples';
import { SWELL_GLSL, SWELL_MAX } from './swell';

/** Texels along one edge of the depth map: about two to the metre, between these two sizes. */
const DEPTH_MAP_MIN = 32;
const DEPTH_MAP_MAX = 512;
const DEPTH_TEXEL = 0.5;
/** The map stores depths from -DEPTH_BIAS (dry ground just above the water) to DEPTH_SPAN - DEPTH_BIAS metres. */
const DEPTH_BIAS = 0.5;
const DEPTH_SPAN = 5;
/** Height of the per-vertex chop that breaks a glowing lava lake into facets, metres. */
const CHOP = 0.028;
/** Depth over which the swell dies away towards the shore, so the water never lifts off the beach. */
const CALM_DEPTH = 0.9;
/** A sea that runs to the horizon lies flat, and hides its bed, over this much of its rim: metres, and share of its radius at most. */
const RIM_BAND = 40;
const RIM_BAND_SHARE = 0.2;
/** Each ring of the skirt is this many times wider than the one inside it. */
const SKIRT_GROWTH = 1.7;
/** The skirt has turned to haze from this share of its radius to this one. */
const HAZE_FROM = 0.55;
const HAZE_TO = 0.97;
/** Bed slopes (metres per metre) between which surf comes in: none over flat shallows, all of it on a beach. */
const SHELF_FROM = 0.03;
const SHELF_TO = 0.09;
/** Heights asked of the terrain between two breaths, when a body is built in slices. */
const CHUNK_SAMPLES = 6000;

/** Share of the swell that is drawn over water `depth` metres deep: none at the waterline, all of it in the open. */
export const swellShare = (depth: number): number => THREE.MathUtils.smoothstep(depth, 0.05, CALM_DEPTH);

/** Width of the band at the rim of a body with a skirt over which it settles flat. */
const rimBand = (def: WaterBodyDef): number => Math.min(RIM_BAND, def.radius * RIM_BAND_SHARE);

/** A body draws a skirt when its `horizon` lies beyond its radius. */
const hasSkirt = (def: WaterBodyDef): boolean => def.horizon !== undefined && def.horizon > def.radius;

/**
 * Share of the swell that is drawn `distance` metres from the centre of `def`: all of it,
 * except towards the rim of a sea with a skirt, which meets the flat skirt flat.
 */
export function rimShare(def: WaterBodyDef, distance: number): number {
  if (!hasSkirt(def)) return 1;
  return 1 - THREE.MathUtils.smoothstep(distance, def.radius - rimBand(def), def.radius);
}

/** Triangle budget of one body at the lowest and the highest detail. */
const TRIANGLES_MIN = 2400;
const TRIANGLES_MAX = 5600;

const VERTEX = /* glsl */ `
  attribute float aCalm;
  attribute float aSeed; // 0 … 1 on the sheet; below zero marks the skirt
  uniform float uTime;
  uniform vec3 uBody; // centre x, centre z, 1 / edge of the depth map
  uniform float uSwell;
  uniform float uCeiling;
  uniform vec3 uOrigin; // centre of the world the body lies on
  uniform vec3 zemanisterSunk; // where a ship's climb or landing has that world drawn off its own place
  varying vec3 vWorld;
  varying vec3 vNear;
  varying vec2 vMapUv;
  varying float vWave;
  varying float vCalm;
  varying float vSkirt;
  varying float vReach;
  varying vec3 vLook;
  flat varying float vFacet;
  #include <fog_pars_vertex>
  ${SWELL_GLSL}
  ${BEND_PARS}
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    // Where the point stands in its world: the swell, the depth map and the shore are that world's.
    vec3 stood = world.xyz - zemanisterSunk;
    float chop = uCeiling < 100.0 ? ${CHOP.toFixed(4)} * sin(uTime * (1.1 + aSeed * 1.3) + aSeed * 43.0) : 0.0;
    vWave = (zemanisterSwell(stood.xz, uTime) + chop) * aCalm * uSwell;
    vCalm = aCalm;
    world.y += vWave;
    stood.y += vWave;
    vWorld = stood;
    // On a ring (render/bend, slot 5) the water is SEEN from where it is drawn: what must be
    // added to the flat eye vector for the eye's direction as the picture has it, in the
    // water's own frame. Zero everywhere else. (The roll is reckoned from the point as the
    // group has it, as the bend is; the eye vector it is added to is the same sunk or not.)
    vLook = vec3( 0.0 );
    if ( zemanisterBend[ 5 ].y > 0.0 ) {
      vec2 roll = zemanisterRing( world.xyz );
      float turn = zemanisterRingTurn( world.xyz );
      vec3 eye = cameraPosition - world.xyz - vec3( 0.0, roll.x, roll.y );
      float c = cos( turn );
      float s = sin( turn );
      // The roll draws the water's own up as (0, cos, -sin) and its own +z as (0, sin, cos): a direction of the picture goes back into the water's frame by the transpose.
      vLook = vec3( eye.x, eye.y * c - eye.z * s, eye.y * s + eye.z * c ) - ( cameraPosition - world.xyz );
    }
    // The same point counted from its world's centre: small numbers, whichever world it is.
    vNear = stood - uOrigin;
    vMapUv = (stood.xz - uBody.xy) * uBody.z + 0.5;
    vSkirt = step(aSeed, -0.5);
    // Not interpolated: one value for the whole triangle.
    vFacet = aSeed;
    vec4 mvPosition = viewMatrix * world;
    // How far out towards the far plane, 0 … 1: the far plane is read back from the projection.
    vReach = -mvPosition.z * (projectionMatrix[2][2] + 1.0) / projectionMatrix[3][2];
    // Only where it is drawn is bent, with the ground it lies in (render/bend): the depth, the
    // facets, the glints and the haze are those of the water as it stands, but for the eye's
    // direction on a ring (vLook).
    gl_Position = projectionMatrix * zemanisterBent(mvPosition);
    #include <fog_vertex>
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uDepthMap;
  uniform float uTime;
  uniform vec3 uBody;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uSheen;
  uniform vec3 uFoam;
  uniform vec4 uAlpha; // over no depth, over deep water, at a grazing angle, under foam
  uniform vec3 uGlow;
  uniform float uCeiling;
  uniform float uSurf;
  uniform float uSwell;
  uniform vec3 uRim;  // radius of the sheet, where the rim band of a sea starts, 1 with a skirt (else 0)
  uniform vec2 uHaze; // radii between which the skirt turns to haze
  uniform vec3 uSunDir;
  uniform vec3 uSunGlint;
  uniform float uSolarCover;
  uniform vec3 uPlanetDir;
  uniform vec3 uPlanetGlint;
  uniform vec3 zemanisterSunk;
  varying vec3 vWorld;
  varying vec3 vNear;
  varying vec2 vMapUv;
  varying float vWave;
  varying float vCalm;
  varying float vSkirt;
  varying float vReach;
  varying vec3 vLook;
  flat varying float vFacet;
  #include <fog_pars_fragment>
  ${SWELL_GLSL}
  ${RIPPLE_GLSL}
  ${GLSL_REFLECTION}

  // One line of surf: foam on the depth contour a breaker has reached on its way in.
  float breaker(float depth, float run) {
    float crest = mix(1.6, 0.1, run);
    float line = 1.0 - smoothstep(0.0, 0.04 + 0.12 * (1.0 - run), abs(depth - crest));
    return line * smoothstep(0.0, 0.2, run) * (1.0 - smoothstep(0.8, 1.0, run));
  }

  void main() {
    // The sheet ends at its radius and the skirt starts there: each is cut where the other
    // takes over (below zero on the wrong side).
    float radius = length(vWorld.xz - uBody.xy);
    float side = (radius - uRim.x) * (vSkirt * 2.0 - 1.0);
    float rim = uRim.z * smoothstep(uRim.y, uRim.x, radius);

    // Red: the depth. Green: how far the bed shelves here, 0 … 1 (absent, so 0, without surf).
    vec4 bed = texture2D(uDepthMap, vMapUv);
    float depth = bed.r * ${DEPTH_SPAN.toFixed(1)} - ${DEPTH_BIAS.toFixed(1)} + vWave;
    depth = mix(depth, ${(DEPTH_SPAN - DEPTH_BIAS).toFixed(1)}, vSkirt);
    // Surf needs a shelving bed: over flat shallows there is nothing for a wave to break on.
    float surf = uSurf * bed.g;
    // Keep a contribution from the real slope, especially near the calm edge.
    // Taken from the position within its world: a thousand metres from the scene's origin the
    // differences between neighbouring pixels drown in rounding, and the glints turn to grain.
    vec3 n = cross(dFdx(vNear), dFdy(vNear));
    n = normalize(n.y < 0.0 ? -n : n);
    bool lava = uCeiling < 100.0;
    vec4 detail = vec4(0.0, 0.0, 0.5, 0.0);
    if (lava) {
      n = normalize(vec3(n.x * 5.0, n.y, n.z * 5.0));
    } else {
      detail = waterDetail(vNear.xz, uTime);
      vec2 slope = detail.xy * (0.66 + 0.28 * uSwell);
      if (uDetail > 0.5) {
        // Resolve the swell even between vertices on the broad, coarser ocean grid.
        float pixel = length(fwidth(vNear.xz));
        slope += 1.55 * uSwell * zemanisterSlope(vWorld.xz, uTime) * (1.0 - smoothstep(0.45, 2.0, pixel));
      }
      n = normalize(vec3(n.x, 1.0, n.z) - vec3(slope.x, 0.0, slope.y) * vCalm);
    }
    // (vWorld is the point as it stands in its world: the eye is taken the same way. On a ring
    // vLook turns it into the eye's direction as the picture has it; it is zero everywhere else.)
    vec3 view = normalize(cameraPosition - zemanisterSunk - vWorld + vLook);

    float body = 1.0 - exp(-max(depth, 0.0) * 0.95);
    vec3 color = mix(uShallow, uDeep, body);
    float alpha = mix(uAlpha.x, uAlpha.y, body);
    float incidence = max(dot(n, uSunDir), 0.0);
    color *= 0.78 + 0.44 * incidence;

    // Towards the horizon the water turns to sky sheen and hides what lies under it.
    float graze = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0);
    if (lava) {
      color = mix(color, uSheen, graze * 0.5);
    } else {
      // Light passing through the thin high parts gives the crests their shallower colour.
      float crest = smoothstep(0.02, 0.15, vWave + (detail.b - 0.5) * 0.18);
      color += uShallow * crest * body * (0.06 + 0.22 * incidence);
      color = mix(color, waterReflection(n, view), 0.035 + 0.74 * graze);
    }
    alpha = mix(alpha, uAlpha.z, graze * 0.75);

    // Shoreline: a bright band at the water's edge and one fainter line lapping a little way out.
    float froth = (detail.b - 0.5) + detail.a * 0.32;
    float shore = depth - froth * (0.3 + 0.25 * surf);
    float foam = 1.0 - smoothstep(0.02, 0.2 + 0.25 * surf, shore);
    float lap = 0.42 + 0.1 * sin(uTime * 0.7 + vWorld.x * 0.21 + vWorld.z * 0.17);
    foam = max(foam, 0.4 * (1.0 - smoothstep(0.0, 0.07, abs(shore - lap))));
    // Surf: two breakers run in over the shallows, one behind the other, arriving at
    // different times along the coast.
    float run = uTime * 0.085 + vWorld.x * 0.011 + vWorld.z * 0.007;
    foam = max(foam, surf * 0.85 * max(breaker(shore, fract(run)), breaker(shore, fract(run + 0.5))));
    // Whitecaps on open water gather in clusters above the highest swells.
    foam = max(foam, uSurf * smoothstep(0.04, 0.15, vWave) * smoothstep(0.26, 0.53, froth) * 0.8);
    color = mix(color, uFoam, foam);
    alpha = mix(alpha, uAlpha.w, foam) * smoothstep(-0.03, 0.03, depth);
    // The rim of a sea hides its bed, so the edge of the ground under it never shows.
    alpha = mix(alpha, 1.0, rim);
    if (alpha < 0.004 || side < 0.0) discard;

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    // Glints go in after the tone curve, so they stay above white and the bloom picks them up:
    // a tight one from the sun, a broad path of planet-shine under the home planet.
    float sun = waterGlint(n, view);
    float planet = pow(max(dot(n, normalize(uPlanetDir + view)), 0.0), 70.0);
    // Where a sea lies flat (its rim and its skirt) no facets break the glint up: left whole it
    // would be one blinding mirror of the sun from above, so there it is only a soft sheen.
    float flatness = max(vSkirt, rim);
    gl_FragColor.rgb += (uSunGlint * sun * (1.0 - uSolarCover) + uPlanetGlint * planet) * (1.0 - foam) * (1.0 - 0.9 * flatness);
    // A body that glows (lava) is lifted towards white and then held under its ceiling by
    // scaling, which keeps its hue. Each facet breathes between hot and crusted over by itself
    // (a crust in the body's sheen colour), and the troughs of the swell run hotter than the crests.
    float glows = uCeiling < 100.0 ? 1.0 : 0.0;
    float heat = clamp(0.62 + 0.38 * sin(vFacet * 47.0 + uTime * (0.5 + vFacet)) - vWave * 4.0, 0.0, 1.0);
    gl_FragColor.rgb += uGlow * heat;
    float peak = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
    gl_FragColor.rgb *= min(1.0, uCeiling / max(peak, 0.0001));
    float crust = glows * 0.6 * (1.0 - smoothstep(0.3, 0.8, heat)) * (1.0 - foam);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, uSheen, crust);
    #include <colorspace_fragment>
    if (!lava) {
      gl_FragColor.rgb *= 1.0 - 0.46 * uSolarCover;
      if (uTrace && graze > 0.015 && flatness < 0.5) {
        vec4 reflected = screenReflection(vWorld + zemanisterSunk, reflect(-view, n));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, reflected.rgb, reflected.a * (0.14 + 0.55 * graze) * (1.0 - foam));
      }
    }
    #include <fog_fragment>
    #ifdef USE_FOG
      // A sea that runs to the horizon ends in the haze: wholly its colour before the skirt
      // stops, and before the far plane cuts it.
      float haze = uRim.z * max(smoothstep(uHaze.x, uHaze.y, radius), smoothstep(0.78, 0.96, vReach));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, haze);
    #endif
  }
`;

export interface WaterSurface {
  /** Resolves when the sheet hangs in the scene (or could not be built): at once when it was built on the spot. */
  readonly ready: Promise<void>;
  /** `time` is the swell clock; the body's own pace is applied here. */
  setTime(time: number): void;
  dispose(): void;
}

/** Deterministic 0 … 1 hash of a grid position. */
function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Edge of the depth map of a body `size` metres across. */
function depthMapEdge(size: number): number {
  const wanted = THREE.MathUtils.ceilPowerOfTwo(size / DEPTH_TEXEL);
  return THREE.MathUtils.clamp(wanted, DEPTH_MAP_MIN, DEPTH_MAP_MAX);
}

interface Built {
  geometry: THREE.BufferGeometry;
  depthMap: THREE.DataTexture;
}

const DONE = Promise.resolve();

/**
 * The depth map and the sheet of one body, in chunks: it yields between them, so a caller with
 * a frame to keep can stop for breath. Run straight through, it is the lake's build as it
 * always was.
 */
function* build(ctx: GameContext, def: WaterBodyDef, shade: WaterShade): Generator<void, Built, void> {
  const heightAt = (x: number, z: number): number => ctx.terrain.heightAt(x, z);
  const size = def.radius * 2;
  const radiusSq = def.radius * def.radius;
  const inner = def.innerRadius ?? 0;
  const innerSq = inner * inner;
  const skirt = hasSkirt(def);
  let pending = 0;

  // Depth map over the body's bounding square. A texel outside the body counts as dry: on the
  // island of a sea, and off the disc where the ground stands above the level. Where the
  // ground off the disc lies under the level too (a pool on a deck, a pool smaller than its
  // hollow) the liquid simply goes on, and it is the circle in the shader that ends the sheet:
  // cleanly, where dry texels would cut a scalloped edge. With a skirt, what lies off the
  // disc is deep water.
  const edge = depthMapEdge(size);
  // With surf the map has a second channel, and the depths are kept unrounded until it is filled.
  const channels = shade.surf > 0 ? 2 : 1;
  const data = new Uint8Array(edge * edge * channels);
  const still = channels === 2 ? new Float32Array(edge * edge) : null;
  let wet = 0;
  /** Texels off the disc that are under the level: somewhere the body ends in open liquid. */
  let beyond = 0;
  for (let j = 0; j < edge; j++) {
    for (let i = 0; i < edge; i++) {
      const lx = ((i + 0.5) / edge - 0.5) * size;
      const lz = ((j + 0.5) / edge - 0.5) * size;
      const distanceSq = lx * lx + lz * lz;
      let depth = -DEPTH_BIAS;
      if (distanceSq > radiusSq) {
        if (skirt) depth = DEPTH_SPAN;
        else {
          const past = def.level - heightAt(def.x + lx, def.z + lz);
          if (past > 0) {
            depth = past;
            beyond++;
          }
        }
      } else if (distanceSq >= innerSq) {
        depth = def.level - heightAt(def.x + lx, def.z + lz);
        if (depth > 0) wet++;
      }
      data[(j * edge + i) * channels] = Math.round(THREE.MathUtils.clamp((depth + DEPTH_BIAS) / DEPTH_SPAN, 0, 1) * 255);
      if (still) still[j * edge + i] = depth;
    }
    pending += edge;
    if (pending >= CHUNK_SAMPLES) {
      pending = 0;
      yield;
    }
  }
  if (still) {
    // How steeply the bed shelves at each texel, from its neighbours on either side.
    const perMetre = edge / size / 2;
    for (let j = 0; j < edge; j++) {
      const up = Math.max(j - 1, 0) * edge;
      const down = Math.min(j + 1, edge - 1) * edge;
      for (let i = 0; i < edge; i++) {
        const dx = still[j * edge + Math.min(i + 1, edge - 1)] - still[j * edge + Math.max(i - 1, 0)];
        const dz = still[down + i] - still[up + i];
        const slope = Math.hypot(dx, dz) * perMetre;
        data[(j * edge + i) * 2 + 1] = Math.round(THREE.MathUtils.smoothstep(slope, SHELF_FROM, SHELF_TO) * 255);
      }
      if (j % 64 === 63) yield;
    }
  }
  const depthMap = new THREE.DataTexture(data, edge, edge, channels === 2 ? THREE.RGFormat : THREE.RedFormat, THREE.UnsignedByteType);
  depthMap.magFilter = THREE.LinearFilter;
  depthMap.minFilter = THREE.LinearFilter;
  depthMap.needsUpdate = true;

  // A jittered triangular grid, spaced so the wet part of the square lands on the budget.
  const budget = THREE.MathUtils.lerp(TRIANGLES_MIN, TRIANGLES_MAX, ctx.quality.settings.detail);
  const wetArea = Math.max(1, (wet / (edge * edge)) * size * size);
  const spacing = THREE.MathUtils.clamp(Math.sqrt(wetArea / (0.433 * budget)) * 1.04, 0.6, shade.maxSpacing);
  const rowStep = spacing * 0.866;
  // Every other row is set half a facet in, and can stop a little short of the rim on one side.
  // That shows only where liquid reaches the rim (a sea with a skirt, a body that ends in open
  // liquid): there the grid is one column wider.
  const columns = Math.ceil(size / spacing) + (skirt || beyond > 0 ? 3 : 2);
  const rows = Math.ceil(size / rowStep) + 2;
  const sheet = columns * rows;

  // The skirt: flat rings of deep water from just inside the rim out to the horizon, each
  // wider than the last. The sheet is cut at the rim in the shader, the skirt from there on.
  const around = skirt ? Math.round(THREE.MathUtils.lerp(32, 64, ctx.quality.settings.detail)) : 0;
  const rings: number[] = [];
  if (skirt) {
    // The outermost ring stands far enough out that its straight edges still reach the horizon.
    const last = (def.horizon as number) / Math.cos(Math.PI / around);
    for (let r = def.radius * 0.98; r < last; r *= SKIRT_GROWTH) rings.push(r);
    rings.push(last);
  }
  const count = sheet + rings.length * around;

  const positions = new Float32Array(count * 3);
  const calm = new Float32Array(count);
  const seeds = new Float32Array(count);
  const depths = new Float32Array(sheet);
  const reachSq = (def.radius + spacing) ** 2;
  // Nothing is drawn on the island of a sea, even where a hollow dips below the sea's level.
  const coreSq = Math.max(0, inner - spacing) ** 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const v = r * columns + c;
      const lx = (c - (columns - 1) / 2 + (r % 2 === 0 ? 0 : 0.5)) * spacing + (hash(c, r) - 0.5) * spacing * 0.36;
      const lz = (r - (rows - 1) / 2) * rowStep + (hash(r + 17, c + 5) - 0.5) * spacing * 0.36;
      const depth = def.level - heightAt(def.x + lx, def.z + lz);
      const distanceSq = lx * lx + lz * lz;
      positions[v * 3] = lx;
      positions[v * 3 + 2] = lz;
      depths[v] = distanceSq <= reachSq && distanceSq >= coreSq ? depth : -1;
      calm[v] = skirt ? swellShare(depth) * rimShare(def, Math.sqrt(distanceSq)) : swellShare(depth);
      seeds[v] = hash(c * 3 + 1, r * 7 + 2);
    }
    pending += columns;
    if (pending >= CHUNK_SAMPLES) {
      pending = 0;
      yield;
    }
  }
  const indices: number[] = [];
  const dry = -(SWELL_MAX + CHOP) * shade.swell;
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
  for (let k = 0; k < rings.length; k++) {
    for (let s = 0; s < around; s++) {
      const v = sheet + k * around + s;
      const angle = (s / around) * Math.PI * 2;
      positions[v * 3] = Math.cos(angle) * rings[k];
      positions[v * 3 + 2] = Math.sin(angle) * rings[k];
      // No swell out here, and the mark of the skirt.
      seeds[v] = -1;
    }
  }
  for (let k = 0; k < rings.length - 1; k++) {
    for (let s = 0; s < around; s++) {
      const near = sheet + k * around + s;
      const nearNext = sheet + k * around + ((s + 1) % around);
      const far = near + around;
      const farNext = nearNext + around;
      indices.push(near, nearNext, far, nearNext, farNext, far);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aCalm', new THREE.BufferAttribute(calm, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1));
  const reach = skirt ? rings[rings.length - 1] : def.radius + spacing;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), reach);
  return { geometry, depthMap };
}

/**
 * Build the sheet of `def` and hang it under `parent` (the group of the world it lies on).
 * Before the visit has started (the loading screen is up) it is built on the spot, as the
 * moon's lake always was. Once somebody is driving, or watching a flight, it is built in
 * slices of the frame's background time (`ctx.stream.breath`) and appears when it is whole:
 * `ready` says when. A lake takes a frame or two, a sea to the horizon about a tenth of a second.
 */
export function createWaterSurface(
  ctx: GameContext, def: WaterBodyDef, shade: WaterShade, parent: THREE.Object3D, ripples: THREE.Texture | null,
): WaterSurface {
  const skirt = hasSkirt(def);
  const centre = ctx.worlds.at(def.x, def.z).center;
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uBody: { value: new THREE.Vector3(def.x, def.z, 1 / (def.radius * 2)) },
        uOrigin: { value: new THREE.Vector3(centre[0], 0, centre[1]) },
        uDepthMap: { value: null },
        uShallow: { value: shade.shallow },
        uDeep: { value: shade.deep },
        uSheen: { value: shade.sheen },
        uSkyTop: { value: shade.skyTop },
        uDetail: { value: ctx.quality.settings.detail },
        uFoam: { value: shade.foam },
        uAlpha: { value: shade.alpha },
        uGlow: { value: shade.glow },
        uCeiling: { value: shade.ceiling },
        uSwell: { value: shade.swell },
        uSurf: { value: shade.surf },
        // Every sheet is cut at its radius: the grid it is made of reaches a little past it, and
        // where a body's edge lies in open water that fringe would show. Only a sea with a skirt
        // settles and hides its bed towards the rim.
        uRim: { value: new THREE.Vector3(def.radius, def.radius - rimBand(def), skirt ? 1 : 0) },
        uHaze: {
          value: skirt
            ? new THREE.Vector2((def.horizon as number) * HAZE_FROM, (def.horizon as number) * HAZE_TO)
            : new THREE.Vector2(5e8, 1e9),
        },
        uSunDir: { value: shade.sunDirection },
        uSunGlint: { value: shade.sunGlint },
        uPlanetDir: { value: shade.shineDirection },
        uPlanetGlint: { value: shade.shineGlint },
      },
    ]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    // See-through water leaves the depth alone, so what lies under it shows. A body that hides
    // its bed altogether (lava) writes it, so nothing drawn later shows through from below.
    depthWrite: shade.alpha.x >= 1 && shade.alpha.y >= 1,
    side: THREE.DoubleSide,
    // Height field with an upward normal on both sides. Draw front and back together.
    forceSinglePass: true,
    fog: true,
  });
  // Not through the merge, which copies what it is given: the bend's uniform is the one every
  // program shares, and so is the vector a sunk world is drawn off its place by.
  material.uniforms.zemanisterBend = BEND_UNIFORM;
  material.uniforms.zemanisterSunk = SUNK_UNIFORM;
  material.uniforms.uRipples = { value: ripples };
  material.uniforms.uSolarCover = SOLAR_COVER;
  Object.assign(material.uniforms, SCREEN_HISTORY);

  let mesh: THREE.Mesh | null = null;
  let built: Built | null = null;
  let disposed = false;
  let time = 0;

  const finish = (result: Built): void => {
    if (disposed) {
      result.geometry.dispose();
      result.depthMap.dispose();
      return;
    }
    built = result;
    // After the merge, which would have cloned the texture.
    material.uniforms.uDepthMap.value = result.depthMap;
    material.uniforms.uTime.value = time * shade.pace;
    mesh = new THREE.Mesh(result.geometry, material);
    mesh.name = `water:${def.id}`;
    mesh.position.set(def.x, def.level, def.z);
    // Ahead of every other see-through thing, so buoys, holograms and spray draw over the water.
    mesh.renderOrder = -1;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    parent.add(mesh);
  };

  const job = build(ctx, def, shade);
  let ready: Promise<void> = DONE;
  if (!ctx.state.started) {
    let step = job.next();
    while (!step.done) step = job.next();
    finish(step.value);
  } else {
    ready = (async () => {
      try {
        for (;;) {
          await ctx.stream.breath();
          if (disposed) return;
          const step = job.next();
          if (step.done) {
            finish(step.value);
            // Its world may not be shown yet: send the map now, not in the first frame it is drawn.
            if (!disposed) ctx.renderer.initTexture(step.value.depthMap);
            return;
          }
        }
      } catch (err) {
        // The body still answers `levelAt` and floats things; it is only not drawn.
        console.error(`[zemanister] the surface of water body "${def.id}" could not be built`, err);
      }
    })();
  }

  return {
    ready,
    setTime(now) {
      time = now;
      material.uniforms.uTime.value = now * shade.pace;
      material.uniforms.uDetail.value = ctx.quality.settings.detail;
    },
    dispose() {
      disposed = true;
      mesh?.removeFromParent();
      mesh = null;
      built?.geometry.dispose();
      built?.depthMap.dispose();
      built = null;
      material.dispose();
    },
  };
}

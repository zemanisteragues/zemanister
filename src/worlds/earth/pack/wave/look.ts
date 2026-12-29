/**
 * The big wave as it is drawn: one mesh that travels with the crest, and the spray off it.
 * (Its shape is ./form.ts, what it does ./force.ts; when one comes is ../wave.ts.)
 *
 * WHY ITS OWN MESH. The sea's sheet is one shader shared by every body of water on every
 * world, and is not touched: whoever lifts the water draws what rises (`WaterApi.lift`). So
 * the wave is a strip of its own laid over the sea: a grid in the wave's own coordinates,
 * from 30 m behind the crest to 10.5 m ahead of it and 72 m to either side, 18 x 48 quads on
 * the high tier, 16 x 36 on medium, 12 x 24 on low (1,728, 1,152 and 576 triangles), two
 * thirds of its rows on the face. Every vertex is placed and lifted in the vertex shader by
 * the wave's own shape (`WAVE_GLSL`, generated from the numbers the physics reads), so the
 * picture is the water the rover floats on. The rows round the crest lean up to 1.2 m ahead
 * of where they stand, where the wall is tall: a lip. It is bent with the ground it lies on
 * (render/bend.ts), like the sea.
 *
 * WHAT IT COSTS. One draw call and one program, both only while a wave stands: hidden when
 * calm. It casts and takes no shadow. It writes depth, so that spray and whatever else is
 * see-through sorts against the wall, and is drawn just after the sea (-0.5 against the sea's
 * -1). Where the water is under 0.3 m it thins to nothing, all foam, so its edges are lost in
 * the sea's own surface.
 *
 * WHAT IT LOOKS LIKE. The sea's own colours (its body's look, through the same `waterShade`
 * the sea's sheet is given), deeper where the wall stands taller. The same ripples
 * as on open water are carried over the crest. Light comes through its thin lip,
 * and the cap runs down the face and over the shoulder as it breaks.
 *
 * THE CREST THAT IS DRAWN is advanced every frame at the crest's speed and pulled to the
 * physics' own (which moves a fixed step at a time) at 8 a second: smooth, and never a
 * quarter of a metre from the water that is felt.
 *
 * SPRAY. Droplets off the crest where it passes within 60 m of the camera: at most 40 a
 * second at full detail, two fifths of that with reduced motion.
 *
 * UNDER A SHIP that climbs or lands, the Earth is drawn `zemanisterSunk` off its own place
 * (contract/space.ts; zero at every other time). The strip's vertices are placed by the wave's
 * own line, which is a place of that world, and not by the mesh's matrix: so the vertex stage
 * draws each of them that vector off where it stands, and the wave goes down with its sea. The
 * fragment stage is handed the point as it stands and takes the eye the same way. With the
 * vector zero the program is what it was.
 *
 * RULES IT KEEPS. Nothing is built for a tier that is not on; nothing is allocated per frame;
 * everything is disposed. DEBUG: through ../wave.ts (`look.visible`, `.triangles`,
 * `.drawnCrest`).
 */
import * as THREE from 'three';
import { WORLDS } from '../../../../config';
import { SUNK_UNIFORM } from '../../../../contract/space';
import { BEND_PARS, BEND_UNIFORM } from '../../../../render/bend';
import type { GameContext, QualityTier, WaterBodyDef } from '../../../../types';
import { waterFx } from '../../../../world/water';
import { waterShade } from '../../../../world/water/look';
import { RIPPLE_GLSL } from '../../../../world/water/ripples';
import { swellClock } from '../../../../world/water/swell';
import { FROM, WAVE, WAVE_GLSL, acrossOf, pointAt, waveShare, type WaveState } from './form';

/** Quads along the wave's travel and across it, by tier. */
const GRID: Readonly<Record<QualityTier, readonly [number, number]>> = { high: [18, 48], medium: [16, 36], low: [12, 24] };
/** The strip reaches this far ahead of the crest, metres: the face (9 m) and room for the lip. */
const AHEAD = 10.5;
/** The lip: the rows within `span` metres of `at` metres ahead of the crest are drawn up to `reach` metres further ahead, where the wall stands between `from` and `full` metres tall. */
const LIP = { reach: 1.2, at: 0.6, span: 2.6, from: 1, full: 3 } as const;
/** Height of the shimmer that breaks the wall into facets that move, metres. */
const CHOP = 0.07;
/** The drawn crest is pulled to the physics' at this rate, 1/s. */
const FOLLOW = 8;
/** Spray: droplets a second at full detail, the share of that with reduced motion, how near the camera the crest must pass, and how tall the wall must stand there. */
const SPRAY = { rate: 40, calm: 0.4, near: 60, from: 1.2, owed: 5 } as const;

const f = (value: number): string => value.toFixed(4);

const VERTEX = /* glsl */ `
  attribute float aSeed;
  uniform vec4 uWave;  // the drawn crest (metres out), the crest's height now (metres), how far it has broken (0 … 1), the swell's clock
  uniform vec4 uSea;   // the still level, then the centre of the world (x, z) the wave lies on
  uniform vec3 zemanisterSunk; // where a ship's climb or landing has that world drawn off its own place
  varying vec3 vWorld;
  varying vec3 vNear;
  varying float vHeight;
  varying float vAhead;
  flat varying float vFacet;
  #include <fog_pars_vertex>
  ${WAVE_GLSL}
  ${BEND_PARS}
  void main() {
    // The grid is in the wave's own coordinates: x metres ahead of the crest, z metres off the middle line.
    vec2 ground = zemanisterWaveGround(position.x, position.z, uWave.x);
    float height = uWave.y * zemanisterWaveShare(ground, uWave.x);
    // The lip: round the crest the wall leans ahead of where it stands.
    float lip = ${f(LIP.reach)} * (1.0 - smoothstep(0.0, ${f(LIP.span)}, abs(position.x - ${f(LIP.at)}))) * smoothstep(${f(LIP.from)}, ${f(LIP.full)}, height);
    vec2 drawn = zemanisterWaveGround(position.x + lip, position.z, uWave.x);
    float chop = ${f(CHOP)} * sin(uWave.w * (1.1 + aSeed * 1.3) + aSeed * 43.0) * min(1.0, height);
    vec3 world = vec3(drawn.x, uSea.x + height + chop, drawn.y);
    vWorld = world;
    // The same point counted from its world's centre: small numbers, for the facets' normals.
    vNear = world - vec3(uSea.y, 0.0, uSea.z);
    vHeight = height;
    vAhead = position.x;
    // Not interpolated: one value for the whole triangle.
    vFacet = aSeed;
    // Drawn where its world is drawn (the wave's line is that world's, and the mesh's matrix places nothing here).
    vec4 mvPosition = viewMatrix * vec4(world + zemanisterSunk, 1.0);
    // Bent with the ground it lies on, as the sea is (render/bend).
    gl_Position = projectionMatrix * zemanisterBent(mvPosition);
    #include <fog_vertex>
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec4 uWave;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uSheen;
  uniform vec3 uFoam;
  uniform vec4 uAlpha; // over no depth, over deep water, at a grazing angle, under foam
  uniform vec3 uSunDir;
  uniform vec3 uSunGlint;
  uniform vec3 zemanisterSunk;
  varying vec3 vWorld;
  varying vec3 vNear;
  varying float vHeight;
  varying float vAhead;
  flat varying float vFacet;
  #include <fog_pars_fragment>
  ${RIPPLE_GLSL}
  void main() {
    // The short waves ride with the crest. Count distance down its sloping
    // face as well as across it, so near-vertical water still has texture.
    vec2 flow = vec2(vNear.x, vAhead - 0.6 * vHeight);
    vec4 detail = waterDetail(flow, uWave.w);
    vec3 n = cross(dFdx(vNear), dFdy(vNear));
    n = normalize(n.y < 0.0 ? -n : n);
    n = normalize(n - vec3(detail.x, 0.0, -detail.y) * 1.3);
    // (vWorld is the point as it stands in its world: the eye is taken the same way.)
    vec3 view = normalize(cameraPosition - zemanisterSunk - vWorld);

    // The taller the wall, the more water the light has to cross: the sea's deep colour.
    float body = 1.0 - exp(-vHeight * 0.55);
    vec3 color = mix(uShallow, uDeep, body);
    // A long path through the foot of the wall obscures the flat water behind it.
    float absorption = 1.0 - exp(-vHeight * 1.15);
    float alpha = mix(uAlpha.x, mix(uAlpha.y, 1.0, 0.75), absorption);
    color *= 0.78 + 0.44 * max(dot(n, uSunDir), 0.0);
    float lipLight = 1.0 - smoothstep(0.0, 5.0, abs(vAhead));
    color += uShallow * lipLight * (0.18 + 0.42 * detail.b);
    float graze = pow(1.0 - min(1.0, abs(dot(n, view))), 3.0);
    color = mix(color, waterReflection(n, view), 0.035 + 0.74 * graze);
    alpha = mix(alpha, uAlpha.z, graze * 0.75);

    // The cap: white on the crest, running down the face and back over the shoulder as the
    // wave breaks, each facet a little further or less far than its neighbour.
    float ragged = 0.52 + 0.19 * vFacet + 0.65 * detail.b + 0.24 * detail.a;
    float down = mix(2.1, ${f(WAVE.face)}, uWave.z) * ragged;
    float behind = mix(0.7, 11.0, uWave.z) * ragged;
    float cap = vAhead >= 0.0 ? 1.0 - smoothstep(0.35 * down, down, vAhead) : 1.0 - smoothstep(0.35 * behind, behind, -vAhead);
    // Thin water is all foam, and under 0.3 m it thins to nothing.
    float foam = max(cap * smoothstep(0.4, 1.2, vHeight), 1.0 - smoothstep(0.3, 1.1, vHeight));
    // Wind pulls strands of foam down the face before the whole wave breaks.
    float lace = smoothstep(0.44, 0.76, detail.a + 0.39 * detail.b);
    foam = max(foam, 0.74 * lace * lipLight * smoothstep(1.1, 3.4, vHeight));
    foam *= smoothstep(0.0, 0.8, foam + detail.a * 0.65 + detail.b * 0.55);
    foam *= 0.78 + 0.22 * smoothstep(0.12, 0.54, detail.a);
    color = mix(color, uFoam, foam);
    alpha = mix(alpha, uAlpha.w, foam) * smoothstep(0.0, 0.3, vHeight);
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    // The sun's glint goes in after the tone curve, as on the sea, and not on foam.
    float sun = waterGlint(n, view);
    gl_FragColor.rgb += uSunGlint * sun * (1.0 - foam);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/** Deterministic 0 … 1 hash of a grid position. */
function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** The strip for one tier: its rows crowded on the face, its inner vertices shaken off the lines so that no two facets are alike. */
function buildStrip(tier: QualityTier): THREE.BufferGeometry {
  const [along, across] = GRID[tier];
  const backRows = Math.round(along / 3);
  const faceRows = along - backRows;
  const count = (along + 1) * (across + 1);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const step = (2 * WAVE.half) / across;
  // Where each row stands: from the tail of the back up to the crest, closer together as they near it, then evenly down the face.
  const rowAt = (row: number): number => (row <= backRows ? -WAVE.back * (1 - row / backRows) ** 1.5 : (AHEAD * (row - backRows)) / faceRows);
  for (let row = 0; row <= along; row++) {
    const ahead = rowAt(row);
    const room = row > 0 && row < along ? Math.min(ahead - rowAt(row - 1), rowAt(row + 1) - ahead) : 0;
    for (let column = 0; column <= across; column++) {
      const v = row * (across + 1) + column;
      const inner = column > 0 && column < across;
      // The crest's own row is left on its line: the cap and the lip are measured from it.
      const shake = row === backRows ? 0 : 0.3;
      positions[v * 3] = ahead + (hash(row, column) - 0.5) * room * shake;
      positions[v * 3 + 2] = -WAVE.half + column * step + (inner ? (hash(column + 17, row + 5) - 0.5) * step * 0.3 : 0);
      seeds[v] = hash(row * 3 + 1, column * 7 + 2);
    }
  }
  const indices = new Uint16Array(along * across * 6);
  let at = 0;
  for (let row = 0; row < along; row++) {
    for (let column = 0; column < across; column++) {
      const a = row * (across + 1) + column;
      const b = a + 1;
      const d = a + across + 1;
      const e = d + 1;
      // The diagonal turns from quad to quad, as on the sea's sheet.
      if ((row + column) % 2 === 0) {
        indices.set([a, b, d, b, e, d], at);
      } else {
        indices.set([a, e, d, a, b, e], at);
      }
      at += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}

export interface WaveLook {
  /** The mesh is in the picture: a wave stands. */
  readonly visible: boolean;
  /** Triangles of the strip on the tier that is on. */
  readonly triangles: number;
  /** Metres out of the crest as it is drawn. */
  readonly drawnCrest: number;
  /** A wave begins: the drawn crest is put on the physics' own. */
  begin(crest: number): void;
  /** One frame: move the drawn crest on, hand the wave to the shader, throw the spray. */
  update(dt: number, state: Readonly<WaveState>): void;
  /** No wave: out of the picture. */
  hide(): void;
  dispose(): void;
}

/** `body` is the sea the wave lifts: its level and its look are the wave's. */
export function createWaveLook(ctx: GameContext, body: WaterBodyDef): WaveLook {
  const world = WORLDS.earth;
  const shade = waterShade(body, world);
  const fx = waterFx(ctx.water);
  const level = body.level;
  const wave = new THREE.Vector4(0, 0, 0, 0);
  const material = new THREE.ShaderMaterial({
    name: 'earth-wave',
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uSea: { value: new THREE.Vector4(level, world.center[0], world.center[1], 0) },
        uShallow: { value: shade.shallow },
        uDeep: { value: shade.deep },
        uSheen: { value: shade.sheen },
        uSkyTop: { value: shade.skyTop },
        uDetail: { value: ctx.quality.settings.detail },
        uFoam: { value: shade.foam },
        uAlpha: { value: shade.alpha },
        uSunDir: { value: shade.sunDirection },
        uSunGlint: { value: shade.sunGlint },
      },
    ]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: true,
    // Seen from under too: a lens that dips into the wall looks at water, not through it. Both
    // faces in one draw (three would draw a see-through, two-sided mesh twice, back then front):
    // it writes depth, and the fragment turns the facet's normal up whichever face it is.
    side: THREE.DoubleSide,
    forceSinglePass: true,
    fog: true,
  });
  // Not through the merge, which copies what it is given: the wave's own vector is written every
  // frame, and the bend's uniform is the one every program shares, as is the vector a sunk world
  // is drawn off its place by.
  material.uniforms.uWave = { value: wave };
  material.uniforms.uRipples = { value: fx?.ripples ?? null };
  material.uniforms.zemanisterBend = BEND_UNIFORM;
  material.uniforms.zemanisterSunk = SUNK_UNIFORM;

  let tier = ctx.quality.settings.tier;
  let geometry = buildStrip(tier);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'earth-wave';
  mesh.visible = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Its vertices are placed in the shader, far from where the grid's numbers say: never culled
  // by them, and not the far-cull's to hide (it is hidden here, when the sea is calm).
  mesh.frustumCulled = false;
  mesh.userData.selfCulled = true;
  // Just after the sea's sheet (-1), ahead of every other see-through thing.
  mesh.renderOrder = -0.5;
  mesh.matrixAutoUpdate = false;
  ctx.scene.add(mesh);

  const offQuality = ctx.events.on('quality:change', ({ settings }) => {
    material.uniforms.uDetail.value = settings.detail;
    if (settings.tier === tier) return;
    tier = settings.tier;
    geometry.dispose();
    geometry = buildStrip(tier);
    mesh.geometry = geometry;
  });

  const calm = ctx.reducedMotion ? SPRAY.calm : 1;
  const spot = { x: 0, z: 0 };
  let drawn = 0;
  /** Droplets owed: what the rate has earned and has not been thrown yet. */
  let owed = 0;

  /** One droplet off the crest, somewhere along it within reach of the camera: thrown ahead of the wall and up. */
  const throwDroplet = (state: Readonly<WaveState>): void => {
    if (!fx) return;
    const camera = ctx.camera.position;
    const across = acrossOf(camera.x, camera.z) + (Math.random() * 2 - 1) * SPRAY.near;
    if (Math.abs(across) > WAVE.half) return;
    pointAt(drawn, across, spot);
    if (Math.hypot(spot.x - camera.x, spot.z - camera.z) > SPRAY.near) return;
    const height = state.amp * waveShare(spot.x, spot.z, drawn);
    if (height < SPRAY.from) return;
    // Off the top of the wall, at something like its own pace: more of it, and higher, once it has broken.
    const pace = state.speed * (0.5 + 0.6 * Math.random());
    const aside = (Math.random() - 0.5) * 3;
    fx.droplet(
      spot.x,
      level + height,
      spot.z,
      -FROM.x * pace + FROM.z * aside,
      (1.5 + 3.5 * Math.random()) * (0.6 + 0.6 * state.broken),
      -FROM.z * pace - FROM.x * aside,
      0.07 + Math.random() * 0.1,
      1.6,
      level,
    );
  };

  return {
    get visible() {
      return mesh.visible;
    },
    get triangles() {
      return GRID[tier][0] * GRID[tier][1] * 2;
    },
    get drawnCrest() {
      return drawn;
    },
    begin(crest) {
      drawn = crest;
      owed = 0;
    },
    update(dt, state) {
      // On with the crest, then towards where the physics has it: between two fixed steps the picture does not stand still.
      drawn -= state.speed * dt;
      drawn += (state.crest - drawn) * Math.min(1, FOLLOW * dt);
      wave.set(drawn, state.amp, state.broken, swellClock.time);
      mesh.visible = state.amp > 0.01;
      if (!mesh.visible || state.washing) return;
      owed = Math.min(SPRAY.owed, owed + SPRAY.rate * ctx.quality.settings.detail * calm * (0.4 + 0.6 * state.broken) * dt);
      while (owed >= 1) {
        owed -= 1;
        throwDroplet(state);
      }
    },
    hide() {
      mesh.visible = false;
      wave.set(drawn, 0, 0, swellClock.time);
    },
    dispose() {
      offQuality();
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

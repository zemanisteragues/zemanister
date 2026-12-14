/**
 * The look of the black hole's ground and of the hole itself. The terrain has built the decks
 * (solid, looked up, drawn as plain slabs); this hides the slabs and draws in their place:
 *
 *   the disc      one ring of light from the hole's edge to the rim: white-hot inside, signal
 *                 orange, then violet, in concentric bands that turn about the hole, the inner
 *                 ones faster, their clots drifting in towards it at a walking pace (1.3 m/s:
 *                 across a band in four seconds). The Safe Line is part of it (a dashed pale
 *                 circle at 100 m), and so is a fine ring every ten metres inside the line,
 *                 to read a depth by. For the length of an orbit run (pack/orbit.ts) it also
 *                 carries one solid line in the Safe Line's blue, where the rover's speed
 *                 holds (`uOrbit`, `DiscSystem.orbit`): part of the same light, so the lens
 *                 bends it with the disc.
 *   the hole      a black sphere, a thin ring of light lying round it, and what the hole's
 *                 gravity makes of the disc behind it: a bright rim round the shadow and the
 *                 far side arched over the top, both turned to whoever looks.
 *   the decks     the station's platform and the pier as dark plating with lit edges.
 *
 * The disc is its own light, so nothing casts a shadow on it; a soft dark patch under the
 * rover stands in for one, or the rover would seem to float.
 *
 * One shader of its own (the disc), drawn from the first frame, so the world's load compiles
 * it. Everything else is the kit's paint and glow.
 *
 * WITH THE LENS ON (lens.ts, `setLensed`) the rim and the arch above are not drawn: they are a
 * model of the bent light, and the lens draws the light itself. The disc's part in that:
 *  - its pattern is one function of a point of the ground, `discLight` (`DISC_LIGHT`), which
 *    this mesh and the lens's sheet both call with the same uniforms. What is seen arched over
 *    the hole is this very disc, band for band and clot for clot;
 *  - the ring of light round the hole is then a band of that function (`GLOW_BAND`) and its
 *    own mesh is hidden, so that the ring's far half is bent with the rest, and the disc's
 *    inner edge is softened over a pixel (through the lens it is the brightest edge there is);
 *  - this mesh gives up the ground the lens redraws (`lensTakes`: what lies beyond where the
 *    eye's ray comes closest to the hole, wherever that ray is bent).
 * With the lens off the picture is what it was before there was one, but for one thing: the
 * clots fade to their mean where a pixel spans more ground than a clot is long, as they should
 * have (seen low across the far side they sparkled).
 *
 * UNDER A SHIP. A ship that climbs from this world or lands on it stays where it is and the
 * world leaves in the picture: its group is drawn `zemanisterSunk` off its own place
 * (contract/space.ts; world/space writes it, and it is zero at every other time). The disc's
 * pattern, the lens's law and the modelled rim and arch are all reckoned from the hole's own
 * place, so each takes its point less that vector first: a fragment as it stands in its world
 * (`vGround`, `vWorld`), the eye as it stands to that world (`LENS_LAW`, and `face` below), the
 * rover's ground (`uRover`). With the vector zero the shader is what it was, bit for bit.
 */
import * as THREE from 'three';
import { SUNK, SUNK_UNIFORM } from '../../../contract/space';
import { glow, holo } from '../../../world/materials';
import { KIT_COLORS as C, Sculpt, paintMaterial } from '../../../world/props';
import type { GameContext, RoverSystem, System } from '../../../types';
import { ACCENT, COOL, CX, CZ, DISC, HOLE_RADIUS, LIGHT, PIER, SAFE_LINE, STATION, WORLD } from './layout';
import { LENS_PARS } from './lens/law';

const TAU = Math.PI * 2;
/** Slabs of the terrain this draws over (PlatformGround.object's children). */
const SLABS = ['accretion-disc', 'safe-line', 'zone:horizon', 'road:now-pier'] as const;
/** Width of one band of the disc, metres. */
const BAND = 5.5;
/** Height of the rover's chassis centre on its wheels: the patch under it fades as it leaves the ground. */
const RIDE = 0.87;
/** The plating of the station and the pier: dark against the glow, light enough to read as a floor. */
const PLATE = '#57527c';
const PLATE_LIGHT = '#6a6592';
/**
 * The ring of light in the gap between the hole and the disc: its inner and outer radius,
 * metres. A mesh of its own, or, with the lens on, a band of the disc's own light.
 */
export const GLOW_BAND = { from: DISC.inner - 1.7, to: DISC.inner - 0.3 } as const;

const VERTEX = /* glsl */ `
uniform vec3 zemanisterSunk;
varying vec2 vGround;
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  // Where it stands in its world, not where a ship's climb has sunk the picture to: the pattern and the lens are reckoned there.
  vGround = world.xz - zemanisterSunk.xz;
  vWorld = world.xyz - zemanisterSunk;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * The lens's law (lens/law.ts, `LENS_PARS`) as this world's two fragment shaders include it,
 * after `DISC_LIGHT`: the same text, with the eye taken as it stands to the world's own place.
 * The law measures from `cameraPosition` to the hole's middle, which is a constant; under a
 * ship the hole is drawn `zemanisterSunk` off that, so the eye is taken that far the other way
 * (`zemanisterEye`) and every length and angle of the law is right again. Hand `lensTakes` a
 * point as it stands in its world (`vWorld`). It declares the uniform: a material that
 * includes this holds `zemanisterSunk: SUNK_UNIFORM`.
 */
export const LENS_LAW = /* glsl */ `
uniform vec3 zemanisterSunk;
#define zemanisterEye ( cameraPosition - zemanisterSunk )
${LENS_PARS.replace(/\bcameraPosition\b/g, 'zemanisterEye')}
`;

/**
 * The disc's light as GLSL, for a fragment shader: its uniforms (the disc's material holds
 * them: hand the same objects to whoever else includes this), its constants, and
 * `vec4 discLight(vec2 ground, float w)`: the light at a point of the ground (scene x and z),
 * where one pixel spans `w` metres of radius. It returns the colour times how much of that
 * pixel is lit, and that share in alpha: nothing at all off the disc.
 */
export const DISC_LIGHT = /* glsl */ `
uniform vec2 uCenter;
uniform float uTime;
uniform vec3 uRover;
uniform vec3 uRamp[6];
uniform vec3 uLine;
// The lit ring of an orbit run (pack/orbit.ts): x its radius, y its least half width, z how much of it shows, w how near the rover is to it.
uniform vec4 uOrbit;
// Above a half: the lens is on (lens.ts), and the ring of light is this function's to draw.
uniform float uLens;
uniform vec3 uBandLight;

const float INNER = ${DISC.inner.toFixed(1)};
const float OUTER = ${DISC.outer.toFixed(1)};
const float SAFE = ${SAFE_LINE.toFixed(1)};
const float BAND = ${BAND.toFixed(2)};
// The ring of light in the gap between the hole and the disc.
const float GLOW_FROM = ${GLOW_BAND.from.toFixed(1)};
const float GLOW_TO = ${GLOW_BAND.to.toFixed(1)};
// How fast the clots drift towards the hole, m/s. (A clot is 1.8 m from front to back: one passes a spot every 1.4 s.)
const float FLOW = 1.3;

float hash(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec3 ramp(float t) {
  // Six stops, bunched towards the hole where the colour changes fastest.
  float s = clamp(t, 0.0, 1.0);
  if (s < 0.06) return mix(uRamp[0], uRamp[1], s / 0.06);
  if (s < 0.2) return mix(uRamp[1], uRamp[2], (s - 0.06) / 0.14);
  if (s < 0.42) return mix(uRamp[2], uRamp[3], (s - 0.2) / 0.22);
  if (s < 0.7) return mix(uRamp[3], uRamp[4], (s - 0.42) / 0.28);
  return mix(uRamp[4], uRamp[5], (s - 0.7) / 0.3);
}

// How much of a stretch w metres wide, centred r metres from the axis, lies between from and to.
float discCover(float r, float w, float from, float to) {
  return clamp((min(r + 0.5 * w, to) - max(r - 0.5 * w, from)) / w, 0.0, 1.0);
}

vec4 discLight(vec2 ground, float w) {
  vec2 d = ground - uCenter;
  float r = length(d);
  // Lit or not, cut at the true circles. With the lens on, the ring of light in the gap is drawn
  // here as well, and it and the disc's inner edge are taken over the width of the pixel.
  float cover = step(INNER, r);
  float glow = 0.0;
  if (uLens > 0.5) {
    cover = clamp((r - INNER) / w + 0.5, 0.0, 1.0);
    glow = discCover(r, w, GLOW_FROM, GLOW_TO);
  }
  if (r > OUTER || cover + glow <= 0.0) return vec4(0.0);
  // The ring of light is brighter than the disc may be: it glows, and so does its far half, bent.
  vec4 lit = vec4(uBandLight * glow, glow);
  if (cover <= 0.0) return lit;

  float t = (r - INNER) / (OUTER - INNER);
  vec3 color = ramp(t);

  // Bands, each turning as one about the hole, the inner ones faster (as orbits do).
  float band = floor(r / BAND);
  float across = fract(r / BAND);
  float seed = hash(band);
  float middle = (band + 0.5) * BAND;
  float angle = atan(d.y, d.x) + uTime * 26.0 / pow(middle, 1.5) + seed * 6.2832;
  // Streaks: noise read round a circle, so it closes on itself.
  float count = 3.0 + floor(seed * 5.0) + middle * 0.05;
  vec2 round = vec2(cos(angle), sin(angle));
  float streak = noise(round * count + seed * 37.0);
  // Clots a couple of metres long, so that the ground is seen to pass under the wheels. They
  // drift towards the hole as well as round it: the disc is falling in (see tide.ts).
  float clot = noise(round * middle * 0.42 + vec2((r + uTime * FLOW) * 0.55, seed * 91.0));
  float seam = smoothstep(0.0, 0.07, across) * smoothstep(1.0, 0.93, across);
  float bright = (0.72 + 0.2 * seed) * mix(0.7, 1.0, seam);
  // The clots fade to their mean where a pixel spans more ground than a clot is long (seen low
  // across the far side, and squeezed into the arch by the lens): half a clot to one and a half.
  bright += 0.36 * smoothstep(0.42, 0.85, streak) + 0.3 * (smoothstep(0.35, 0.75, clot) - 0.4) * (1.0 - smoothstep(0.9, 2.7, w));
  color *= bright;

  // A fine ring every ten metres inside the line.
  float ten = abs(fract(r / 10.0 + 0.5) - 0.5) * 10.0;
  float mark = (1.0 - smoothstep(0.09, 0.09 + w, ten)) * step(r, SAFE - 2.0) * step(INNER + 3.0, r);
  color = mix(color, uLine, 0.5 * mark);
  // The Safe Line: dashed, pale.
  float dash = step(0.3, fract(atan(d.y, d.x) * 96.0 / 6.2832));
  float line = (1.0 - smoothstep(0.42, 0.42 + w, abs(r - SAFE))) * dash;
  color = mix(color, uLine, line);

  // The rim catches a little light, so the edge of the floor can be seen; the hole's edge burns.
  color += uRamp[4] * 0.9 * (1.0 - smoothstep(0.0, 0.7, OUTER - r));
  color = mix(color, uRamp[0], 0.85 * (1.0 - smoothstep(0.0, 2.2, r - INNER)));

  // The orbit ring (pack/orbit.ts): the nearest circle the rover's speed holds, for the length
  // of a run, in the Safe Line's blue (the one colour the disc has none of). After the hole's
  // edge, so that the lip does not paint over a ring that boost has brought to it. The line is
  // up to twice as wide as the rover closes on it. With nothing of it showing (uOrbit.z 0) every
  // statement below leaves the colour as it was.
  float orbitOff = abs(r - uOrbit.x);
  float orbitHalf = uOrbit.y * (1.0 + uOrbit.w);
  // A dark keyline either side, so that the line reads on the white-hot lip as on the orange. Only where a pixel spans little ground: far off it would be a dark band.
  color *= 1.0 - 0.55 * uOrbit.z * (1.0 - smoothstep(orbitHalf, orbitHalf + 0.6 + w, orbitOff)) * (1.0 - smoothstep(0.6, 2.4, w));
  float orbit = (1.0 - smoothstep(orbitHalf, orbitHalf + w, orbitOff)) * uOrbit.z;
  // Three metres of the line's colour, thin, on its inner side: that way is in.
  orbit = max(orbit, 0.3 * uOrbit.z * step(r, uOrbit.x) * (1.0 - smoothstep(0.0, 3.0, uOrbit.x - r)));
  color = mix(color, uLine, orbit);

  // No shadow falls on light: a soft patch under the rover instead.
  float under = 1.0 - smoothstep(0.9, 2.7, distance(ground, uRover.xy));
  color *= 1.0 - 0.5 * uRover.z * under;

  // Under the bloom's threshold: the ground glows, it does not flare.
  return lit + vec4(min(color, vec3(0.92)) * cover, cover);
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vGround;
varying vec3 vWorld;
${DISC_LIGHT}
${LENS_LAW}
void main() {
  // What one pixel spans of the radius. (Measured before anything is thrown away: a pixel beside one that was has nothing to measure against.)
  float w = fwidth(length(vGround - uCenter)) + 0.001;
  // With the lens on, the ground beyond the hole is the lens's to draw.
  if (uLens > 0.5 && lensTakes(vWorld)) discard;
  vec4 light = discLight(vGround, w);
  if (light.a <= 0.0) discard;
  gl_FragColor = vec4(light.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The disc's colours from the hole outwards (sRGB, as a designer would pick them). */
const RAMP = ['#fff2d6', '#ffd27a', '#ff8a3d', '#c8405a', '#63309a', '#2c1c5c'] as const;

function discMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'blackhole-disc',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uCenter: { value: new THREE.Vector2(CX, CZ) },
      uTime: { value: 0 },
      uRover: { value: new THREE.Vector3(CX, CZ + 1000, 0) },
      uRamp: { value: RAMP.map((hex) => new THREE.Color(hex)) },
      uLine: { value: new THREE.Color(COOL).multiplyScalar(0.9) },
      // The lit ring of an orbit run (see `DiscSystem.orbit`): nothing until a run sets it.
      uOrbit: { value: new THREE.Vector4(0, 0.3, 0, 0) },
      // The lens (lens.ts): 0 until it is on. The band is the ring of light's own glow (`glow(LIGHT, 2.4)` below).
      uLens: { value: 0 },
      uBandLight: { value: new THREE.Color(LIGHT).multiplyScalar(2.4) },
      // Where a ship's climb or landing has the world drawn off its own place (contract/space.ts): the one vector, shared.
      zemanisterSunk: SUNK_UNIFORM,
    },
    toneMapped: false,
  });
}

/** A flat plate facing up between two corners, at height `y`. */
function plate(s: Sculpt, x0: number, z0: number, x1: number, z1: number, color: string, y: number): void {
  s.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], color);
}

/** A piece of a flat ring facing up, between two radii and two angles, at height `y`. */
function ringPiece(s: Sculpt, r0: number, r1: number, a0: number, a1: number, color: string, y = 0): void {
  const at = (r: number, a: number): [number, number, number] => [Math.cos(a) * r, y, Math.sin(a) * r];
  // Wound so that it faces up (angles grow from +X towards +Z).
  if (r0 <= 0) s.tri(at(r1, a1), at(r1, a0), [0, y, 0], color);
  else s.quad(at(r0, a0), at(r0, a1), at(r1, a1), at(r1, a0), color);
}

/** Corners of the polygon the station's round deck is drawn as, by detail. */
function stationSides(detail: number): number {
  return detail >= 0.9 ? 48 : detail >= 0.6 ? 36 : 24;
}

/**
 * The station's platform, in its own frame (origin at its centre): rings of dark plating, a
 * pale kerb line, a lit rim. Every ring is cut at the same angles, so no gap opens between two
 * of them.
 */
function stationPlating(detail: number): { floor: THREE.BufferGeometry; lights: THREE.BufferGeometry } {
  const s = new Sculpt();
  const l = new Sculpt();
  const sides = stationSides(detail);
  const reach = STATION.radius;
  const step = TAU / sides;
  /** [from, to, sides to a plate]. */
  const rings: readonly (readonly [number, number, number])[] = [
    [0, 9, 6],
    [9, 17, 4],
    [17, 25, 3],
    [25, 32.3, 2],
  ];
  for (let i = 0; i < sides; i++) {
    const a0 = i * step;
    const a1 = (i + 1) * step;
    rings.forEach(([from, to, each], ring) => ringPiece(s, from, to, a0, a1, (Math.floor(i / each) + ring) % 2 === 0 ? PLATE : PLATE_LIGHT));
    ringPiece(s, 32.3, 32.75, a0, a1, C.hull);
    ringPiece(s, 32.75, reach, a0, a1, C.trim);
    ringPiece(l, 33.2, 33.5, a0, a1, '#ffffff', 0.012);
  }
  return { floor: s.build(), lights: l.build() };
}

/** The pier, in scene coordinates: plates across it, a lit line down each edge, chevrons that point at the hole. */
function pierPlating(): { floor: THREE.BufferGeometry; lights: THREE.BufferGeometry } {
  const s = new Sculpt();
  const l = new Sculpt();
  const length = PIER.from - PIER.to;
  const plates = Math.round(length / 3.7);
  for (let i = 0; i < plates; i++) {
    const z0 = PIER.to + (length * i) / plates;
    const z1 = PIER.to + (length * (i + 1)) / plates;
    plate(s, PIER.x - PIER.half, z0, PIER.x + PIER.half, z1, i % 2 === 0 ? PLATE : PLATE_LIGHT, 0);
  }
  for (const side of [-1, 1]) {
    const x = PIER.x + side * (PIER.half - 0.35);
    plate(l, x - 0.09, PIER.to, x + 0.09, PIER.from, '#ffffff', 0.012);
  }
  // Chevrons down the middle, every dozen metres, pointing north.
  for (let z = PIER.from - 8; z > PIER.to + 4; z -= 12) {
    const tip: [number, number, number] = [PIER.x, 0.012, z - 1.1];
    const notch: [number, number, number] = [PIER.x, 0.012, z - 0.6];
    // Wound so that both arms face up.
    l.quad(tip, notch, [PIER.x + 1.3, 0.012, z + 0.7], [PIER.x + 1.3, 0.012, z + 0.2], '#ffffff');
    l.quad(notch, tip, [PIER.x - 1.3, 0.012, z + 0.2], [PIER.x - 1.3, 0.012, z + 0.7], '#ffffff');
  }
  return { floor: s.build(), lights: l.build() };
}

/** A flat half ring in the XY plane (the upper half), bright at `inner`, fading to nothing at `outer`. */
function archGeometry(inner: number, outer: number, segments: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const tint = new THREE.Color(ACCENT);
  const hot = new THREE.Color(LIGHT);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI;
    // Brightest over the top, thinning to nothing where the arch meets the disc.
    const lift = Math.sin(a);
    const reach = inner + (outer - inner) * (0.25 + 0.75 * lift);
    positions.push(Math.cos(a) * inner, Math.sin(a) * inner, 0, Math.cos(a) * reach, Math.sin(a) * reach, 0);
    const level = 0.35 + 0.65 * lift;
    colors.push(hot.r * level, hot.g * level, hot.b * level, tint.r * 0, tint.g * 0, tint.b * 0);
    if (i < segments) {
      const k = i * 2;
      index.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export interface DiscSystem extends System {
  /** The disc's own material: for a test, and for the lens, whose sheet reads the same uniforms. */
  readonly material: THREE.ShaderMaterial;
  /**
   * The lens is drawing the bent light (lens.ts), or it is not. On: the modelled rim and arch
   * and the ring's own mesh are hidden, the ring is a band of the disc's light, and the disc
   * gives up the ground the lens redraws. Off: everything as it was.
   */
  setLensed(on: boolean): void;
  readonly lensed: boolean;
  /**
   * The lit ring of an orbit run (pack/orbit.ts), as the shader is given it: x its radius in
   * metres, y its least half width, z how much of it shows (0: none), w how near the rover is
   * to it (0: six metres or more outside … 1: on it or inside; the line is drawn up to twice
   * as wide). Always the Safe Line's blue. Written in place by the orbit, every frame of a
   * run; whoever writes it leaves z at 0 when it has done. The lens's sheet reads the same
   * vector, so the ring is bent with the disc it lies on.
   */
  readonly orbit: THREE.Vector4;
}

export function createDisc(ctx: GameContext): DiscSystem {
  const detail = ctx.quality.settings.detail;
  const still = ctx.reducedMotion;
  const group = new THREE.Group();
  group.name = 'blackhole-disc';
  // Seen from everywhere on this world: not the far-cull's to hide.
  group.userData.selfCulled = true;
  ctx.scene.add(group);

  const ground = ctx.terrain.of(WORLD).object;
  const hidden: THREE.Object3D[] = [];
  for (const name of SLABS) {
    const slab = ground?.getObjectByName(name);
    if (!slab) continue;
    slab.visible = false;
    hidden.push(slab);
  }

  /* ---------------------------------------------------------------- disc */
  const segments = detail >= 0.9 ? 128 : detail >= 0.6 ? 96 : 64;
  // Drawn a little wide and cut to the true circles in the shader: the edges stay round. Inside
  // it reaches half a metre past the ring of light in the gap (`GLOW_BAND`), which is this
  // mesh's to draw while the lens is on; with the lens off the shader lights nothing in there.
  const widen = 1 / Math.cos(Math.PI / segments);
  const discGeometry = new THREE.RingGeometry(DISC.inner - 2.2, (DISC.outer + 0.2) * widen, segments, 1);
  discGeometry.rotateX(-Math.PI / 2);
  const material = discMaterial();
  const disc = new THREE.Mesh(discGeometry, material);
  disc.name = 'accretion-disc-light';
  disc.position.set(CX, 0, CZ);
  group.add(disc);

  /* --------------------------------------------------------------- decks */
  // The plating lies in the plane of the disc's light, and the pier's under the station's
  // where they meet. Each is pulled towards the eye a step further than what it lies on, as
  // the terrain orders its own slabs (and as the port's paint expects of a zone's disc).
  const offset = <T extends THREE.Material>(material: T, rank: number): T => {
    const copy = material.clone() as T;
    copy.polygonOffset = true;
    copy.polygonOffsetFactor = -rank;
    copy.polygonOffsetUnits = -2 * rank;
    return copy;
  };
  const pierPaint = offset(paintMaterial(), 1);
  const stationPaint = offset(paintMaterial(), 2);
  const stripLight = offset(glow(ACCENT, 1.5), 3);
  const station = stationPlating(detail);
  const pier = pierPlating();
  const stationFloor = new THREE.Mesh(station.floor, stationPaint);
  stationFloor.receiveShadow = true;
  stationFloor.position.set(STATION.x, 0, STATION.z);
  const stationLights = new THREE.Mesh(station.lights, stripLight);
  stationLights.position.copy(stationFloor.position);
  const pierFloor = new THREE.Mesh(pier.floor, pierPaint);
  pierFloor.receiveShadow = true;
  const pierLights = new THREE.Mesh(pier.lights, stripLight);
  group.add(stationFloor, stationLights, pierFloor, pierLights);

  /* ---------------------------------------------------------------- hole */
  const around = detail >= 0.6 ? 40 : 24;
  const sphereGeometry = new THREE.SphereGeometry(HOLE_RADIUS, around, Math.round(around / 2));
  // Black that no light, haze or tone curve touches.
  const sphere = new THREE.Mesh(sphereGeometry, glow('#000000', 1));
  sphere.name = 'hole';
  sphere.position.set(CX, 0, CZ);
  const ringGeometry = new THREE.RingGeometry(GLOW_BAND.from, GLOW_BAND.to, detail >= 0.6 ? 96 : 48, 1);
  ringGeometry.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringGeometry, glow(LIGHT, 2.4));
  ring.name = 'ring-of-light';
  ring.position.set(CX, 0.05, CZ);

  // What the hole's gravity shows of the disc behind it. Both face the camera and are scaled
  // to the shadow's outline as it is seen from there.
  const rimGeometry = new THREE.RingGeometry(HOLE_RADIUS, HOLE_RADIUS + 0.42, detail >= 0.6 ? 96 : 48, 1);
  const rim = new THREE.Mesh(rimGeometry, glow(LIGHT, 1.9));
  rim.name = 'shadow-rim';
  const archShape = archGeometry(HOLE_RADIUS + 0.4, HOLE_RADIUS + 9, detail >= 0.6 ? 48 : 24);
  const archMaterial = holo('#ffffff', 0.5).clone();
  archMaterial.vertexColors = true;
  const arch = new THREE.Mesh(archShape, archMaterial);
  arch.name = 'far-side-arch';
  const lensed = new THREE.Group();
  lensed.position.set(CX, 0, CZ);
  lensed.add(rim, arch);
  group.add(sphere, ring, lensed);

  const eye = new THREE.Vector3();
  const flatEye = new THREE.Vector3();
  let clock = 0;
  /** The lens is on (`setLensed`). */
  let lensOn = false;

  /**
   * Turn the rim and the arch to the camera. The arch stands upright (it is the far side of a
   * level disc), so it turns about the vertical only and thins out seen from above.
   */
  const face = (): void => {
    eye.copy(ctx.camera.position);
    // From the hole as it is drawn: under a ship the world stands SUNK off its own place, the hole with it.
    const dx = eye.x - SUNK[0] - CX;
    const dy = eye.y - SUNK[1];
    const dz = eye.z - SUNK[2] - CZ;
    const distance = Math.max(HOLE_RADIUS + 2, Math.hypot(dx, dy, dz));
    // The outline of a sphere seen from `distance`, measured in the plane through its centre.
    const outline = distance / Math.sqrt(distance * distance - HOLE_RADIUS * HOLE_RADIUS);
    rim.lookAt(eye);
    rim.scale.setScalar(Math.min(outline, 1.6));
    // The eye brought down (or up) to the disc's level, wherever that is drawn.
    flatEye.set(eye.x, SUNK[1], eye.z);
    arch.lookAt(flatEye);
    arch.scale.setScalar(Math.min(outline, 1.6));
    const height = Math.abs(dy) / distance;
    archMaterial.opacity = 0.5 * (1 - THREE.MathUtils.smoothstep(height, 0.18, 0.55));
    arch.visible = archMaterial.opacity > 0.01;
  };

  return {
    material,
    setLensed(on) {
      lensOn = on;
      material.uniforms.uLens.value = on ? 1 : 0;
      ring.visible = !on;
      lensed.visible = !on;
      // Shown again, the two are turned to the camera there and then: a frame may be drawn
      // before the next update has its turn (a paused game still draws).
      if (!on) face();
    },
    get lensed() {
      return lensOn;
    },
    orbit: material.uniforms.uOrbit.value as THREE.Vector4,
    update(dt) {
      if (!still) clock += dt;
      material.uniforms.uTime.value = clock;

      const rover = ctx.rover as RoverSystem | undefined;
      const patch = material.uniforms.uRover.value as THREE.Vector3;
      if (rover && !rover.stowed) {
        const p = rover.position;
        // As it stands to the world's own place (see UNDER A SHIP in the header): aboard a ship it is far over the disc, and the patch is none.
        patch.set(p.x - SUNK[0], p.z - SUNK[2], THREE.MathUtils.clamp(1 - (p.y - SUNK[1] - RIDE) / 2.5, 0, 1));
      } else {
        patch.z = 0;
      }

      // With the lens on neither the rim nor the arch is drawn: nothing to turn.
      if (!lensOn) face();
    },
    dispose() {
      for (const slab of hidden) slab.visible = true;
      group.removeFromParent();
      discGeometry.dispose();
      material.dispose();
      station.floor.dispose();
      station.lights.dispose();
      pier.floor.dispose();
      pier.lights.dispose();
      pierPaint.dispose();
      stationPaint.dispose();
      stripLight.dispose();
      sphereGeometry.dispose();
      ringGeometry.dispose();
      rimGeometry.dispose();
      archShape.dispose();
      archMaterial.dispose();
    },
  };
}

/**
 * The Wheel's ground: the strip as the physics has it, and the floor as the picture has it.
 *
 * WHAT IT MAKES. One height grid over the strip and its two margins (489 by 49 heights, the
 * field worlds' own cell of 1.72 m), sampled from `floorHeight` (../ground.ts) and the same
 * one length further on. From it: ONE heightfield collider; the lookups it hands the terrain
 * (`ctx.terrain.provide`), with the collider's own two triangles a cell; and the drawn floor,
 * one mesh over exactly one turn of the same grid, so that what is drawn is what the wheels
 * touch. The margins are collider only: what is seen past an end is the other end, by the
 * picture's roll (contract/ring.ts).
 *
 * THE FLOOR'S PAINT. Broad tones of meadow are on its vertices. Everything with an edge is
 * painted in the fragment shader, as on a field world, because a cell of 1.7 m cannot carry
 * one: the loop road with its shoulder and ruts and the block numerals from ONE map (1760 by
 * 192 texels of 0.43 m, two channels: the distance to the nearest road centre-line in
 * half-widths over TRACK_RANGE, and the distance to the nearest stroke of a numeral in metres
 * over MAP.mark); the landing place's disc and its tile joints from the disc's own circle;
 * the glass walk's plates from its rectangle; the Meridian's line from the strip's two ends.
 * Both channels are distances, so an edge is sharp at any range (`fwidth`). The map repeats
 * along the ring, as the road does. The numerals and the Meridian's line are pale on the
 * meadow and dark on the road: every numeral lies across the loop road, whose own colour the
 * pale paint nearly is, and its middle digit, the one that tells "030" from "060", would not
 * be read there. Reckoned from the colours, not seen.
 *
 * WHY A LAMBERT SURFACE. Light, shadow and the eye's direction are reckoned on the strip
 * unrolled round the rover (render/bend.ts): nothing in this floor's shading reads the eye, so
 * the land overhead and the land underfoot are lit alike and no line shows where that
 * reckoning turns over, 240 m up.
 *
 * RULES IT KEEPS. Outside itself the Wheel is no ground: the lookups answer NO_GROUND and
 * 'void' east and west of the walls and beyond the margins, never 0. 'road' ends exactly where
 * the paint does (the lookup reads the map the shader reads). The map and the mesh are made
 * in slices with a breath between them, and the ground is handed to the terrain only when
 * everything that could fail has been made: a build that throws leaves nothing behind. One
 * program of its own ('zemanister-wheel-floor', linked by the pack loader with the load), one
 * draw call, no shadow cast. Nothing is allocated after the build but by the debug calls.
 * `dispose` takes the mesh, the map and the collider; the lookups go when the core releases
 * the ground (`ctx.terrain.release`). Reckoned, not seen or driven.
 *
 * DEBUG: `window.__zemanister.systems['wheel:ground'].debug`: `cells`, `triangles`,
 * `colliders`; `heightAt(x, z)`; `periodic()` (the largest difference between a margin and
 * the end it copies: 0); `seamClear()` (`{ solids, stands, homes }`: colliders within
 * RING.clear of an end, static ones within RING.stand, Turners' patches within RING.herd: all
 * 0); `outside()` (true when every sample beyond a wall or a margin is void); `kinds()`
 * (what the ground is made of, counted over the grid); `paint` (the map's size, and what it
 * holds at a place: `road` in half-widths, `mark` in metres).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { NO_GROUND } from '../../../config';
import { RING } from '../../../contract/ring';
import { roadPaths } from '../../../world/roads';
import { TRACK_RANGE } from '../../../world/terrain/field';
import type { GameContext, SurfaceKind, System } from '../../../types';
import { GROUND, floorHeight, floorKind } from '../ground';
import { CELL, PORT, RISE, WALK, loopEast, walkOpen } from '../places';
import { CX, CZ, END, GRID, MAP, NUMERALS, SIDE, TURNERS, WORLD } from './layout';

/** Cells along the whole grid, margins included, and its vertices across and along. */
const ROWS = GRID.turn + 2 * GRID.margin;
const VX = GRID.across + 1;
const VZ = ROWS + 1;
/** Where the grid begins: the west wall's foot, and the far end of the north margin. */
const X0 = CX - SIDE;
const Z0 = CZ - END - RING.margin;
/** One texel of the floor's map, metres. */
const TEXEL = RING.length / MAP.along;
/** A slice of the build runs about this long before it takes a breath, milliseconds. */
const SLICE_MS = 3;
/** The tile joints of the landing place lie on the lattice. */
const TILE = RING.lattice;

/** The seven strokes of a block digit, as pairs of corners of its box (0 … 1 across, 0 … 1 up), and which of them each digit has. */
const STROKES: readonly (readonly [number, number, number, number])[] = [
  [0, 1, 1, 1],
  [1, 1, 1, 0.5],
  [1, 0.5, 1, 0],
  [0, 0, 1, 0],
  [0, 0, 0, 0.5],
  [0, 0.5, 0, 1],
  [0, 0.5, 1, 0.5],
];
const DIGITS: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5],
  [1, 2],
  [0, 1, 6, 4, 3],
  [0, 1, 6, 2, 3],
  [5, 6, 1, 2],
  [0, 5, 6, 2, 3],
  [0, 5, 6, 4, 3, 2],
  [0, 1, 2],
  [0, 1, 2, 3, 4, 5, 6],
  [0, 1, 5, 6, 2, 3],
];

export interface WheelGround extends System {
  readonly debug: {
    readonly cells: number;
    readonly triangles: number;
    readonly colliders: number;
    heightAt(x: number, z: number): number;
    periodic(): number;
    seamClear(): { solids: number; stands: number; homes: number };
    outside(): boolean;
    kinds(): Record<string, number>;
    readonly paint: { readonly width: number; readonly height: number; readonly bytes: number; road(x: number, z: number): number; mark(x: number, z: number): number };
  };
}

/** `south` moved by whole lengths into the strip. */
function along(south: number): number {
  return south - RING.length * Math.round(south / RING.length);
}

function smooth(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 0 … 1 at a point of a lattice that comes round again after `period` steps along the ring. */
function latticeValue(ix: number, iz: number, period: number, salt: number): number {
  const z = ((iz % period) + period) % period;
  let h = Math.imul(ix + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(z + salt, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Smooth noise 0 … 1 over the strip, `step` metres to a patch, the same one turn further on (`period` patches to the turn). */
function patches(east: number, south: number, step: number, period: number, salt: number): number {
  const fx = (east + SIDE) / step;
  const fz = (south + END) / step;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const u = smooth(0, 1, fx - ix);
  const v = smooth(0, 1, fz - iz);
  const a = latticeValue(ix, iz, period, salt);
  const b = latticeValue(ix + 1, iz, period, salt);
  const c = latticeValue(ix, iz + 1, period, salt);
  const d = latticeValue(ix + 1, iz + 1, period, salt);
  return a + (b - a) * u + (c + (d - c) * u - (a + (b - a) * u)) * v;
}

/** A number as GLSL writes a float. */
function glsl(value: number): string {
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

/**
 * Build the Wheel's ground and hand it to the terrain. `breath` is the pack's slice point
 * (`host.breath`). Rejects, leaving nothing behind, if any part of it cannot be made.
 */
export async function createGround(ctx: GameContext, breath: (label?: string) => Promise<void>): Promise<WheelGround> {
  let sliceBegan = performance.now();
  const breathe = async (label: string): Promise<void> => {
    if (performance.now() - sliceBegan < SLICE_MS) return;
    await breath(label);
    sliceBegan = performance.now();
  };

  /* -------------------------------------------------------------- heights */
  // One turn from the land's own account; the margins are copies of the far end, so that the
  // ground is the same one length further on to the last bit.
  const heights = new Float32Array(VZ * VX);
  for (let j = 0; j < GRID.turn; j++) {
    const row = (GRID.margin + j) * VX;
    const z = CZ - END + j * CELL;
    for (let i = 0; i < VX; i++) heights[row + i] = floorHeight(X0 + i * CELL, z);
    if ((j & 63) === 63) await breathe('wheel: heights');
  }
  for (let iz = 0; iz < VZ; iz++) {
    const from = GRID.margin + ((((iz - GRID.margin) % GRID.turn) + GRID.turn) % GRID.turn);
    if (from !== iz) heights.copyWithin(iz * VX, from * VX, from * VX + VX);
  }

  /** Height of the grid's surface, the same two triangles a cell as the collider; a point outside is taken to the nearest edge. */
  const gridHeight = (x: number, z: number): number => {
    let fx = (x - X0) / CELL;
    let fz = (z - Z0) / CELL;
    // Written so that a number that is none falls into the first branch too.
    if (!(fx > 0)) fx = 0;
    else if (fx > GRID.across) fx = GRID.across;
    if (!(fz > 0)) fz = 0;
    else if (fz > ROWS) fz = ROWS;
    let ix = fx | 0;
    let iz = fz | 0;
    if (ix >= GRID.across) ix = GRID.across - 1;
    if (iz >= ROWS) iz = ROWS - 1;
    fx -= ix;
    fz -= iz;
    const index = iz * VX + ix;
    const h10 = heights[index + 1];
    const h01 = heights[index + VX];
    // The cell's diagonal runs from (x0, z1) to (x1, z0); the triangle on this side of it.
    if (fx + fz <= 1) {
      const h00 = heights[index];
      return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    }
    const h11 = heights[index + VX + 1];
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  };
  const heightAt = (x: number, z: number): number => {
    // Outside itself the Wheel is no ground. (False for a number that is none, too.)
    if (!(Math.abs(x - CX) <= SIDE) || !(Math.abs(z - CZ) <= END + RING.margin)) return NO_GROUND;
    return gridHeight(x, z);
  };
  // Half a cell either side, as the field's: continuous across the triangles' seams, and it follows every facet.
  const reach = CELL * 0.5;
  const normalAt = (x: number, z: number, target: THREE.Vector3): THREE.Vector3 => {
    const slopeX = (gridHeight(x + reach, z) - gridHeight(x - reach, z)) / (2 * reach);
    const slopeZ = (gridHeight(x, z + reach) - gridHeight(x, z - reach)) / (2 * reach);
    return target.set(-slopeX, 1, -slopeZ).normalize();
  };

  /* -------------------------------------------------------------- the map */
  const map = new Uint8Array(MAP.along * MAP.across * 2).fill(255);
  /**
   * Lower one channel of the map to the distance from the stroke that runs from (e0, s0) to
   * (e1, s1), metres east and south, wherever that is nearer than what is there: `full` metres
   * is the channel's full value. Texels past an end are those of the other end.
   */
  const paintStroke = (channel: 0 | 1, e0: number, s0: number, e1: number, s1: number, full: number): void => {
    const runEast = e1 - e0;
    const runSouth = s1 - s0;
    const lengthSq = runEast * runEast + runSouth * runSouth;
    const r0 = Math.max(0, Math.floor((Math.min(e0, e1) - full + SIDE) / TEXEL));
    const r1 = Math.min(MAP.across - 1, Math.ceil((Math.max(e0, e1) + full + SIDE) / TEXEL));
    const c0 = Math.floor((Math.min(s0, s1) - full + END) / TEXEL);
    const c1 = Math.ceil((Math.max(s0, s1) + full + END) / TEXEL);
    for (let c = c0; c <= c1; c++) {
      // Texel centres sit at (index + 0.5) texels from the strip's north end and from its west wall.
      const south = (c + 0.5) * TEXEL - END;
      const col = ((c % MAP.along) + MAP.along) % MAP.along;
      for (let r = r0; r <= r1; r++) {
        const east = (r + 0.5) * TEXEL - SIDE;
        const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((east - e0) * runEast + (south - s0) * runSouth) / lengthSq)) : 0;
        const value = Math.round((Math.hypot(east - (e0 + runEast * t), south - (s0 + runSouth * t)) / full) * 255);
        const index = (r * MAP.along + col) * 2 + channel;
        if (value < map[index]) map[index] = value;
      }
    }
  };

  // The roads, chord by chord of their sampled centre-lines (the lines the fence, the lamps and the map go by).
  for (const path of roadPaths(WORLD)) {
    const full = (path.width / 2) * TRACK_RANGE;
    const points = path.points;
    for (let s = 0; s + 1 < points.length; s++) {
      paintStroke(0, points[s][0] - CX, points[s][1] - CZ, points[s + 1][0] - CX, points[s + 1][1] - CZ, full);
      if ((s & 31) === 31) await breathe('wheel: painting the road');
    }
  }
  // The numerals: three block digits each, across the loop road, upright to whoever drives north.
  {
    // A digit is the box its strokes' middle lines run round; 0.9 m of floor shows between two digits' strokes.
    const between = 2 * NUMERALS.stroke + 0.9;
    const boxWide = (NUMERALS.width - 2 * NUMERALS.stroke - 2 * between) / 3;
    const boxTall = NUMERALS.height - 2 * NUMERALS.stroke;
    const pitch = boxWide + between;
    for (let degrees = 0; degrees < 360; degrees += NUMERALS.every) {
      if (degrees === NUMERALS.skip) continue;
      const south = END - (degrees / 360) * RING.length;
      const east = loopEast(south);
      const text = String(degrees).padStart(3, '0');
      for (let place = 0; place < 3; place++) {
        const left = east - NUMERALS.width / 2 + NUMERALS.stroke + place * pitch;
        for (const stroke of DIGITS[text.charCodeAt(place) - 48]) {
          const [u0, v0, u1, v1] = STROKES[stroke];
          // Up the digit is north.
          paintStroke(1, left + u0 * boxWide, south + (0.5 - v0) * boxTall, left + u1 * boxWide, south + (0.5 - v1) * boxTall, MAP.mark);
        }
      }
      await breathe('wheel: painting the numerals');
    }
  }

  /** One channel of the map at a place of the strip, 0 … 255, between its four texels as the shader reads it. */
  const sampleMap = (channel: 0 | 1, east: number, south: number): number => {
    const u = (south + END) / TEXEL - 0.5;
    const whole = Math.floor(u);
    const fu = u - whole;
    const col = ((whole % MAP.along) + MAP.along) % MAP.along;
    const next = (col + 1) % MAP.along;
    const v = Math.min(Math.max((east + SIDE) / TEXEL - 0.5, 0), MAP.across - 1);
    const row = Math.min(v | 0, MAP.across - 2);
    const fv = v - row;
    const at = row * MAP.along;
    const near = map[(at + col) * 2 + channel] + (map[(at + next) * 2 + channel] - map[(at + col) * 2 + channel]) * fu;
    const far = map[(at + MAP.along + col) * 2 + channel] + (map[(at + MAP.along + next) * 2 + channel] - map[(at + MAP.along + col) * 2 + channel]) * fu;
    return near + (far - near) * fv;
  };
  /** The map's value at exactly one half-width from a centre-line: the painted edge of a road. */
  const roadEdge = 255 / TRACK_RANGE;
  const surfaceAt = (x: number, z: number): SurfaceKind => {
    const kind = floorKind(x, z);
    // The disc and the walk are what they are whatever is painted across them; a road is where the paint is.
    if (kind !== 'regolith') return kind;
    return sampleMap(0, x - CX, along(z - CZ)) <= roadEdge ? 'road' : 'regolith';
  };

  /* ------------------------------------------------------------- the floor */
  await breathe('wheel: the floor');
  const palette = GROUND.ground;
  const mid = new THREE.Color(palette.ground);
  const dark = new THREE.Color(palette.groundDark);
  const pale = new THREE.Color(palette.groundLight);
  const crest = new THREE.Color(palette.peak);
  const road = new THREE.Color(palette.road);
  // The pond's bed: dry and pale where the water last reached, damp below it.
  const shore = road.clone().lerp(new THREE.Color('#ffffff'), 0.2);
  const damp = dark.clone().lerp(new THREE.Color(palette.crater), 0.6);
  const tone = new THREE.Color();
  const bed = new THREE.Color();

  const rows = GRID.turn + 1;
  const positions = new Float32Array(rows * VX * 3);
  const colors = new Float32Array(rows * VX * 3);
  for (let j = 0; j < rows; j++) {
    const south = -END + j * CELL;
    for (let i = 0; i < VX; i++) {
      const east = -SIDE + i * CELL;
      const height = heights[(GRID.margin + j) * VX + i];
      const at = (j * VX + i) * 3;
      positions[at] = east;
      positions[at + 1] = height;
      positions[at + 2] = south;
      // Broad patches of lighter and darker meadow, the same one turn further on (55 and 22 patches to the turn).
      const n = 0.6 * patches(east, south, 8 * CELL, GRID.turn / 8, 17) + 0.4 * patches(east, south, 20 * CELL, GRID.turn / 20, 101);
      if (n < 0.5) tone.copy(dark).lerp(mid, smooth(0.15, 0.5, n));
      else tone.copy(mid).lerp(pale, smooth(0.5, 0.9, n));
      // A knoll pales towards its top; the Rise is packed ground; the pond's bowl is bed.
      if (height > 0) {
        const onRise = east >= RISE.west - CELL / 2 && east <= RISE.east + CELL / 2 && south >= RISE.foot && south <= RISE.lip + CELL / 2;
        if (onRise) tone.lerp(road, 0.7);
        else tone.lerp(crest, 0.3 * Math.min(1, height / 2));
      } else if (height < 0) {
        tone.lerp(bed.copy(damp).lerp(shore, smooth(-0.9, -0.4, height)), smooth(-0.05, -0.35, height));
      }
      colors[at] = tone.r;
      colors[at + 1] = tone.g;
      colors[at + 2] = tone.b;
    }
    if ((j & 63) === 63) await breathe('wheel: the floor');
  }

  // Two triangles a cell, split as the collider splits it; none where a panel of the glass walk is bars over nothing.
  const walkWest = Math.round((WALK.west + SIDE) / CELL);
  const walkEast = Math.round((WALK.east + SIDE) / CELL);
  const walkNorth = Math.round((WALK.north + END) / CELL);
  const walkSouth = Math.round((WALK.south + END) / CELL);
  const panel = Math.round(WALK.panel / CELL);
  const index = new Uint16Array(GRID.turn * GRID.across * 6);
  let filled = 0;
  for (let j = 0; j < GRID.turn; j++) {
    const inWalk = j >= walkNorth && j < walkSouth && walkOpen(Math.floor((j - walkNorth) / panel));
    for (let i = 0; i < GRID.across; i++) {
      if (inWalk && i >= walkWest && i < walkEast) continue;
      const a = j * VX + i;
      const b = a + VX;
      index[filled++] = a;
      index[filled++] = b;
      index[filled++] = a + 1;
      index[filled++] = b + 1;
      index[filled++] = a + 1;
      index[filled++] = b;
    }
  }
  const triangles = filled / 3;

  const texture = new THREE.DataTexture(map, MAP.along, MAP.across, THREE.RGFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(index.subarray(0, filled), 1));
  geometry.computeBoundingSphere();

  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const padColor = mid.clone().lerp(road, 0.62);
  const markColor = road.clone().lerp(new THREE.Color('#ffffff'), 0.45);
  const plateColor = new THREE.Color('#4a525c');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStripMap = { value: texture };
    // One over the strip's length and width, and half its length.
    shader.uniforms.uStrip = { value: new THREE.Vector3(1 / RING.length, 1 / RING.width, END) };
    shader.uniforms.uRoadColor = { value: road };
    shader.uniforms.uMarkColor = { value: markColor };
    shader.uniforms.uPadColor = { value: padColor };
    shader.uniforms.uPlateColor = { value: plateColor };
    shader.uniforms.uDisc = { value: new THREE.Vector3(PORT.east, PORT.south, PORT.radius) };
    // The glass walk: its west and east edges, then its north and south ends.
    shader.uniforms.uWalk = { value: new THREE.Vector4(WALK.west, WALK.east, WALK.north, WALK.south) };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFloor;')
      // Metres east and south of the Wheel's centre: the floor's own space, whatever its group is moved by.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = position.xz;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uStripMap;
        uniform vec3 uStrip;
        uniform vec3 uRoadColor;
        uniform vec3 uMarkColor;
        uniform vec3 uPadColor;
        uniform vec3 uPlateColor;
        uniform vec3 uDisc;
        uniform vec4 uWalk;
        varying vec2 vFloor;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          vec3 meadow = diffuseColor.rgb;
          // The map: along the ring in x (it repeats), across the strip in y.
          vec2 stripAt = vec2( vFloor.y * uStrip.x + 0.5, vFloor.x * uStrip.y + 0.5 );
          vec2 strip = texture2D( uStripMap, stripAt ).rg;

          // Distance to the nearest road centre-line in half-widths: 1.0 is the road's edge.
          float across = strip.r * ${glsl(TRACK_RANGE)};
          float trackAA = min( fwidth( across ), 0.6 );
          float track = 1.0 - smoothstep( 0.92 - trackAA, 1.04 + trackAA, across );
          // Dust thrown to the sides: a soft darker shoulder; and two faint ruts either side of the middle.
          float shoulder = 1.0 - smoothstep( 1.0, 1.7, across );
          float ruts = ( 1.0 - smoothstep( 0.07, 0.2 + trackAA, abs( across - 0.52 ) ) ) * track;
          vec3 land = meadow * ( 1.0 - 0.14 * shoulder );
          vec3 paved = mix( uRoadColor, meadow, 0.1 ) * ( 1.0 - 0.1 * ruts );
          land = mix( land, paved, track );

          // The numerals (metres to the nearest stroke) and the Meridian's line (metres to the nearer end).
          float stroke = strip.g * ${glsl(MAP.mark)};
          float strokeAA = min( fwidth( stroke ), 0.5 ) + 1.0e-4;
          float marked = 1.0 - smoothstep( ${glsl(NUMERALS.stroke)} - strokeAA, ${glsl(NUMERALS.stroke)} + strokeAA, stroke );
          float toEnd = uStrip.z - abs( vFloor.y );
          float endAA = min( fwidth( toEnd ), 0.5 ) + 1.0e-4;
          marked = max( marked, 1.0 - smoothstep( ${glsl(NUMERALS.line)} - endAA, ${glsl(NUMERALS.line)} + endAA, toEnd ) );
          // Pale on the meadow, dark on the road: the road is nearly the pale paint's own colour.
          land = mix( land, mix( uMarkColor, meadow * 0.5, track ), 0.85 * marked );

          // The glass walk: plate, with a joint between one panel and the next. (Its open panels are no floor at all.)
          vec2 inWalk = min( vFloor - uWalk.xz, uWalk.yw - vFloor );
          float walkEdge = min( inWalk.x, inWalk.y );
          float walkAA = fwidth( walkEdge ) + 1.0e-4;
          float onWalk = smoothstep( - walkAA, walkAA, walkEdge );
          float fromJoint = ( 0.5 - abs( fract( ( vFloor.y - uWalk.z ) / ${glsl(WALK.panel)} ) - 0.5 ) ) * ${glsl(WALK.panel)};
          float plateJoint = 1.0 - smoothstep( 0.06, 0.06 + walkAA, min( fromJoint, walkEdge ) );
          land = mix( land, uPlateColor * ( 1.0 - 0.45 * plateJoint ), onWalk );

          // The landing place: signed distance to its disc (negative inside), the dusty shoulder
          // round it, a scraped band inside its edge, and tile joints on the lattice.
          float padDistance = distance( vFloor, uDisc.xy ) - uDisc.z;
          float padAA = fwidth( padDistance );
          float onPad = 1.0 - smoothstep( - 0.25 - padAA, 0.25 + padAA, padDistance );
          land *= 1.0 - 0.14 * ( 1.0 - smoothstep( 0.0, 2.2, padDistance ) ) * ( 1.0 - onPad );
          float scrape = ( 1.0 - smoothstep( 0.25, 0.6 + padAA, abs( padDistance + 1.2 ) ) ) * 0.11;
          vec2 tileAA = fwidth( vFloor ) + 1.0e-4;
          vec2 fromTile = ( 0.5 - abs( fract( vFloor / ${glsl(TILE)} ) - 0.5 ) ) * ${glsl(TILE)};
          vec2 seam = 1.0 - smoothstep( vec2( 0.03 ), vec2( 0.03 ) + tileAA, fromTile );
          // Joints to the pixel: none of them is left where two would share one.
          float joints = max( seam.x, seam.y ) * ( 1.0 - smoothstep( 0.4, 1.4, max( tileAA.x, tileAA.y ) ) );
          land = mix( land, mix( uPadColor, meadow, 0.15 ) * ( 1.0 - scrape ) * ( 1.0 - 0.16 * joints ), onPad );

          diffuseColor.rgb = land;
        }`,
      );
  };
  // three keys a built-in material's program by this string, not by the patched source.
  material.customProgramCacheKey = () => 'zemanister-wheel-floor';

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'wheel-floor';
  mesh.position.set(CX, 0, CZ);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.receiveShadow = true;
  // The whole ring is in the picture from everywhere on it: never tested for the view, never the far-cull's.
  mesh.frustumCulled = false;
  mesh.userData.selfCulled = true;

  /* ------------------------------------------------------------ the solid */
  // Rapier wants the matrix column-major with rows along Z and columns along X: element
  // (row = iz, column = ix) lives at ix * rows + iz, the transpose of this row-major grid.
  const matrix = new Float32Array(VZ * VX);
  for (let iz = 0; iz < VZ; iz++) {
    for (let ix = 0; ix < VX; ix++) matrix[ix * VZ + iz] = heights[iz * VX + ix];
  }
  await breathe('wheel: the collider');
  let floor: RAPIER.Collider | null = null;
  const dropPicture = (): void => {
    geometry.dispose();
    material.dispose();
    texture.dispose();
  };
  try {
    floor = ctx.physics.addStatic(
      ctx.rapier.ColliderDesc.heightfield(
        ROWS,
        GRID.across,
        matrix,
        { x: RING.width, y: 1, z: RING.length + 2 * RING.margin },
        // Without this, bodies sliding over level ground catch on the seams between triangles.
        ctx.rapier.HeightFieldFlags.FIX_INTERNAL_EDGES,
      ),
      { position: { x: CX, y: 0, z: CZ }, friction: 0.9, restitution: 0 },
    );
    // Solid, and only now a ground: the lookups answer from here on.
    ctx.terrain.provide(WORLD, { heightAt, normalAt, surfaceAt });
  } catch (err) {
    if (floor) ctx.physics.removeStatic(floor);
    dropPicture();
    throw err;
  }
  const solid = floor;
  ctx.scene.add(mesh);
  // The world is not shown yet: the map goes to the GPU now, not in the first frame after landing.
  ctx.renderer.initTexture(texture);

  return {
    dispose() {
      mesh.removeFromParent();
      dropPicture();
      ctx.physics.removeStatic(solid);
    },
    debug: {
      cells: ROWS * GRID.across,
      triangles,
      colliders: 1,
      heightAt,
      periodic() {
        let worst = 0;
        for (let iz = 0; iz < VZ; iz++) {
          const twin = iz + GRID.turn;
          if (twin >= VZ) break;
          for (let ix = 0; ix < VX; ix++) worst = Math.max(worst, Math.abs(heights[iz * VX + ix] - heights[twin * VX + ix]));
        }
        return worst;
      },
      seamClear() {
        let solids = 0;
        let stands = 0;
        const rover = ctx.rover ? ctx.rover.body.handle : -1;
        ctx.physics.world.colliders.forEach((collider) => {
          // Not the floor, not a sensor, not the rover's own. (A wall's slab has its middle outside the strip, and is passed over by that.)
          if (collider.handle === solid.handle || collider.isSensor()) return;
          const parent = collider.parent();
          if (parent && parent.handle === rover) return;
          const at = collider.translation();
          if (Math.abs(at.x - CX) > SIDE || Math.abs(at.z - CZ) > END + RING.margin) return;
          const fromEnd = END - Math.abs(at.z - CZ);
          if (fromEnd < RING.clear) solids++;
          if (fromEnd < RING.stand && (parent === null || parent.isFixed())) stands++;
        });
        // A Turner's patch lies at most this far from the centre along the ring (pack/layout.ts).
        const homes = TURNERS.outer + TURNERS.spread > END - RING.herd ? 1 : 0;
        return { solids, stands, homes };
      },
      outside() {
        const terrain = ctx.terrain;
        const isVoid = (x: number, z: number): boolean => terrain.heightAt(x, z) === NO_GROUND && terrain.surfaceAt(x, z) === 'void';
        for (let south = -END - RING.margin; south <= END + RING.margin; south += 13.75) {
          for (const beyond of [0.05, 2, 20]) {
            if (!isVoid(CX - SIDE - beyond, CZ + south) || !isVoid(CX + SIDE + beyond, CZ + south)) return false;
          }
        }
        for (let east = -SIDE; east <= SIDE; east += 5.5) {
          for (const beyond of [0.05, 5, 30]) {
            if (!isVoid(CX + east, CZ - END - RING.margin - beyond) || !isVoid(CX + east, CZ + END + RING.margin + beyond)) return false;
          }
        }
        return true;
      },
      kinds() {
        const counts: Record<string, number> = {};
        for (let j = 0; j < GRID.turn; j++) {
          for (let i = 0; i < VX; i++) {
            const kind = surfaceAt(X0 + i * CELL, CZ - END + j * CELL);
            counts[kind] = (counts[kind] ?? 0) + 1;
          }
        }
        return counts;
      },
      paint: {
        width: MAP.along,
        height: MAP.across,
        bytes: map.length,
        road: (x, z) => (sampleMap(0, x - CX, along(z - CZ)) / 255) * TRACK_RANGE,
        mark: (x, z) => (sampleMap(1, x - CX, along(z - CZ)) / 255) * MAP.mark,
      },
    },
  };
}

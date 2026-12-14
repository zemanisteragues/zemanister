/**
 * What the rover wears, inside the meshes it already has: the three paints of a livery, a
 * pennant on the whip's top joint, brighter lamps and a ring of lights round the beacon, a
 * light for every world. The passport's stamps earn them (src/core/outfit.ts decides what is
 * worn; this file only draws it).
 *
 * WHY IT IS BUILT THIS WAY. The Moon's busiest view stands a few draw calls under its budget,
 * so an outfit may cost none. Nothing is added to the scene: no mesh, material, program,
 * texture or shadow.
 *  - PAINT. vehicle/mesh.ts tags every vertex of the rover with what its colour stands for
 *    (hull, shade, accent, or fixed) and the gain it was baked with (`PaintTags`). `wear`
 *    rewrites the `color` attribute of the tagged geometries as livery[role] x gain, in linear
 *    colour, as the model was baked. A role whose colour is the stock one is given back the
 *    numbers the model was built with, bit for bit. A new paint turns over OUTFIT.blend
 *    seconds (0.6, a smoothstep); `cut` changes it at once.
 *  - LAMPS, PENNANT, LIGHTS. `fitOutfit` runs once, as the rig is built and before anything is
 *    drawn. It swaps the attributes of two geometries (the hull's lamps, the whip's tip) for
 *    longer ones with the old data copied in, and sets the draw range to the old count: a
 *    stock rover draws exactly the vertices it drew before. A fitting is put on by drawing
 *    further into the same buffer. The lamps gain 108 vertices: a bar 0.92 x 0.05 x 0.03 m on
 *    the rear face of the solar frame's rear rail, and a strip 0.014 x 0.036 x 0.5 m over each
 *    sill light, 2 mm proud of it so that the two never fight for a pixel. The whip's tip
 *    gains 12 for each span of the pennant (a span for every world, 0.06 m each, 0.13 m
 *    half-height at the hoist to 0.025 at the fly, both faces) and then 24 for each light (an
 *    octahedron for every world, of radius 0.035 m, on a ring of radius 0.26 m round the
 *    beacon): 36 a world. The pennant comes first in the buffer: with the lights on and no
 *    pennant its vertices are drawn as one point, which rasterises nothing.
 *
 * THE PENNANT IS BLOWN, NOT PLAYED. Each frame the air it hangs in is
 *     flow = -velocity + push x 0.6 s + down x 2.2 (none when weightless) + astern x 0.8
 * (m/s; the rover's way, what pushes it, its own weight and a little set astern so that at
 * rest it hangs clear of the whip), turned into the rover's axes, eased at 9 /s, and the
 * streamer lies along it from a point on the whip 0.16 m under its top. It is square to the
 * whip at the hoist as far as where it points allows, and makes a quarter turn about its own
 * length by the fly: a streamer that lay in one plane would be edge-on, a line, from straight
 * astern, which is where the chase view looks from. A ripple runs down it, 0.012 m at rest
 * to 0.05 m in 10 m/s of air. The ring turns at 0.42 rad/s.
 *
 * RULES IT KEEPS. No allocation after `fitOutfit` returns (`wear` and `update` write into
 * what is there). Under reduced motion (`calm`) the pennant eases at 3 /s with no ripple and
 * is not rewritten while it hangs still, and the ring stands still. `fitOutfit` NEVER THROWS:
 * a fault in a fitting must not cost the rover, so on any error it logs once and hands back an
 * outfit that does nothing (`wear` a no-op, `tailGain` 1, the stock state); the two geometries
 * are checked before either is touched. Nothing here is a flag of a country or a person: the
 * pennant's bands are the worlds' colours. The two bounding spheres are set to hold what was
 * added (a geometry's sphere must hold its own vertices); nothing else's is touched.
 * Imports three, the palette (the two lamp colours) and src/contract/outfit.ts; nothing from
 * ./mesh, which imports this.
 *
 * NUMBERS. Those of src/contract/outfit.ts (`OUTFIT`), and six of this file's own below (where
 * the hoist stands, the quarter turn, the ripple's wave and pace, how far a strip stands
 * proud, the depth of the rail the bar is fixed behind). Reckoned, not driven.
 *
 * DEBUG: none of its own. `RigOutfit.state` is what `RoverApi.outfit` hands out, and
 * `window.__zemanister.systems.outfit.debug` (src/core/outfit.ts) reads the meshes back:
 * `colors()`, `ranges()`, `measure()`. For that, `fitOutfit` leaves `geometry.userData.outfit`
 * (`OutfitRanges`) on the two geometries it lengthened.
 */
import * as THREE from 'three';
import { PALETTE } from '../config';
import { OUTFIT, PAINT, STOCK, type Livery, type PaintTags, type RoverOutfit, type RoverOutfitState } from '../contract/outfit';

/** What the rig hands over: the geometries an outfit repaints or lengthens, and where the fittings go. */
export interface OutfitParts {
  /** Every geometry that carries paint (`geometry.userData.paint`); one without tags is left as it is. */
  paint: readonly THREE.BufferGeometry[];
  /** The hull's lamps: lengthened by the bar and the two strips. */
  lamps: THREE.BufferGeometry;
  /** The whip's top segment: lengthened by the pennant and the ring of lights. */
  tip: THREE.BufferGeometry;
  /** The joint the top segment hangs on: the pennant is blown in its frame. */
  tipJoint: THREE.Object3D;
  /** Length of a whip segment, metres. */
  segment: number;
  /** The solar frame: its width and length, where its middle is in the chassis, and its tilt about x. */
  bar: { width: number; length: number; y: number; z: number; tilt: number };
  /** The right-hand sill light: its middle in the chassis and its roll about z (mirrored for the left). */
  strip: { x: number; y: number; z: number; roll: number };
}

/** The outfit of one rig. */
export interface RigOutfit {
  /** Put it on. `cut`: at once, with no turn of the paint. The object is read and not kept. */
  wear(outfit: Readonly<RoverOutfit>, cut: boolean): void;
  /**
   * Once a frame while the rover is drawn: turn the paint, blow the pennant, turn the ring.
   * `velocity` and `push` in scene axes (m/s, m/s²), `quaternion` the chassis's. `calm`: reduced motion.
   */
  update(dt: number, velocity: THREE.Vector3, push: THREE.Vector3, quaternion: THREE.Quaternion, weightless: boolean, calm: boolean): void;
  /** What the tail lights are multiplied by: 1, or OUTFIT.lamps.tail with the bright lamps on. */
  readonly tailGain: number;
  /** What is worn and how it is drawn: one live object. */
  readonly state: RoverOutfitState;
}

/**
 * Left on the two lengthened geometries as `geometry.userData.outfit`: where each fitting's
 * vertices are ([first, count]). For a check that measures the fittings in the picture.
 */
export interface OutfitRanges {
  parts: Readonly<Record<string, readonly [first: number, count: number]>>;
}

const PENNANT = OUTFIT.pennant;
const LAMPS = OUTFIT.lamps;
const LIGHTS = OUTFIT.lights;
const TAU = Math.PI * 2;

/** A box drawn without an index: twelve triangles. */
const BOX_VERTICES = 36;
/** The bar and the two strips. */
const LAMP_VERTICES = 3 * BOX_VERTICES;
/** Two faces of two triangles to a span. */
const SPAN_VERTICES = 12;
const PENNANT_VERTICES = PENNANT.spans * SPAN_VERTICES;
/** An octahedron: eight triangles. */
const LIGHT_VERTICES = 24;
const RING_VERTICES = LIGHTS.count * LIGHT_VERTICES;

/* This file's own numbers. Reckoned, not driven. */
/** The hoist's top stands this far under the top of the whip's segment: where the beacon's lowest point is (it is 0.05 m in radius, 0.02 m above the segment). */
const HOIST_BELOW = 0.03;
/** The turn the pennant makes about its own length from hoist to fly, radians: a quarter. */
const TWIST = Math.PI / 2;
/** The ripple: radians of its wave from one section to the next, and how fast the wave runs (rad/s) at rest and in OUTFIT.pennant.rippleSpeed of air. */
const RIPPLE_STEP = 0.9;
const RIPPLE_RATE: readonly [number, number] = [5, 14];
/** A strip stands this far out of the sill light it lies over, metres. */
const STRIP_PROUD = 0.002;
/** Half the depth of the solar frame's rear rail (vehicle/mesh.ts, `buildHull`: 0.035 m deep), which the bar is fixed behind. */
const RAIL_HALF_DEPTH = 0.0175;

/** The pennant at rest, in the chassis's axes: what the flow comes to with nothing moving. */
const REST = (() => {
  const length = Math.hypot(PENNANT.hang, PENNANT.aft);
  return { y: -PENNANT.hang / length, z: PENNANT.aft / length };
})();

/** The turn of each section of the pennant about its length: cosine and sine, hoist first. */
const TWIST_COS = new Float32Array(PENNANT.spans + 1);
const TWIST_SIN = new Float32Array(PENNANT.spans + 1);
for (let k = 0; k <= PENNANT.spans; k++) {
  TWIST_COS[k] = Math.cos((TWIST * k) / PENNANT.spans);
  TWIST_SIN[k] = Math.sin((TWIST * k) / PENNANT.spans);
}

/** A unit octahedron as 24 vertices, each face wound to look outward. */
const OCTAHEDRON = (() => {
  const out = new Float32Array(LIGHT_VERTICES * 3);
  let at = 0;
  for (const sx of [1, -1]) {
    for (const sy of [1, -1]) {
      for (const sz of [1, -1]) {
        // The corners on x, y and z in that order look outward where the three signs multiply to +1; elsewhere it is x, z, y.
        const flip = sx * sy * sz < 0;
        out[at] = sx;
        out[at + (flip ? 7 : 4)] = sy;
        out[at + (flip ? 5 : 8)] = sz;
        at += 9;
      }
    }
  }
  return out;
})();

const _color = new THREE.Color();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** 0 to 1; what is not a number is 0. */
const clamp01 = (value: number): number => (value > 0 ? (value > 1 ? 1 : value) : 0);

/** A fresh state: the stock rover, at rest. */
function stockState(): RoverOutfitState {
  return { livery: { ...STOCK }, blend: 1, bands: 0, fly: { x: 0, y: REST.y, z: REST.z }, lamps: false, lights: 0, turn: 0, wrote: 0 };
}

/** An outfit that does nothing: what a rig is left with when its fittings could not be made. */
function inert(): RigOutfit {
  return { wear() {}, update() {}, tailGain: 1, state: stockState() };
}

/** One attribute of a geometry this file may lengthen or repaint: a plain array of floats, or an error. */
function floats(geometry: THREE.BufferGeometry, name: string): THREE.BufferAttribute {
  const attribute = geometry.getAttribute(name);
  if (!(attribute instanceof THREE.BufferAttribute) || !(attribute.array instanceof Float32Array)) {
    throw new Error(`the "${name}" of a rover geometry is not a plain array of floats`);
  }
  return attribute;
}

/** Give every attribute of `geometry` room for `extra` more vertices, keep what it held, and go on drawing only that. Returns the old count. */
function lengthen(geometry: THREE.BufferGeometry, extra: number): number {
  const base = floats(geometry, 'position').count;
  for (const name of Object.keys(geometry.attributes)) {
    const old = floats(geometry, name);
    const array = new Float32Array((base + extra) * old.itemSize);
    array.set(old.array);
    geometry.setAttribute(name, new THREE.BufferAttribute(array, old.itemSize, old.normalized));
  }
  geometry.setDrawRange(0, base);
  return base;
}

/** The 36 vertices of a box of `size` placed by `matrix`: positions and normals, three floats each. */
function boxAt(size: readonly [number, number, number], matrix: THREE.Matrix4): { positions: Float32Array; normals: Float32Array } {
  const indexed = new THREE.BoxGeometry(size[0], size[1], size[2]);
  const flat = indexed.toNonIndexed();
  flat.applyMatrix4(matrix);
  const positions = Float32Array.from(floats(flat, 'position').array);
  const normals = Float32Array.from(floats(flat, 'normal').array);
  indexed.dispose();
  flat.dispose();
  if (positions.length !== BOX_VERTICES * 3) throw new Error('a box did not come as twelve triangles');
  return { positions, normals };
}

/** One geometry's painted vertices: which they are, what each stands for, its gain, and the colour it was built with. */
interface Painted {
  attribute: THREE.BufferAttribute;
  array: Float32Array;
  index: Uint32Array;
  /** 0 hull, 1 shade, 2 accent. */
  slot: Uint8Array;
  gain: Float32Array;
  stock: Float32Array;
}

/** The painted vertices of every tagged geometry (each geometry once). */
function paintedOf(geometries: readonly THREE.BufferGeometry[]): Painted[] {
  const out: Painted[] = [];
  const seen = new Set<THREE.BufferGeometry>();
  for (const geometry of geometries) {
    if (seen.has(geometry)) continue;
    seen.add(geometry);
    const tags = geometry.userData.paint as PaintTags | undefined;
    if (!tags || !(tags.roles instanceof Uint8Array) || !(tags.gains instanceof Float32Array)) continue;
    const attribute = floats(geometry, 'color');
    // The tags are of the vertices the model was built with: a lengthened geometry has more.
    if (tags.roles.length !== tags.gains.length || tags.roles.length > attribute.count) continue;
    const array = attribute.array as Float32Array;
    const index: number[] = [];
    const slot: number[] = [];
    for (let i = 0; i < tags.roles.length; i++) {
      const role = tags.roles[i];
      const at = role === PAINT.hull ? 0 : role === PAINT.shade ? 1 : role === PAINT.accent ? 2 : -1;
      if (at < 0) continue;
      index.push(i);
      slot.push(at);
    }
    if (index.length === 0) continue;
    const gain = new Float32Array(index.length);
    const stock = new Float32Array(index.length * 3);
    for (let i = 0; i < index.length; i++) {
      gain[i] = tags.gains[index[i]];
      stock[i * 3] = array[index[i] * 3];
      stock[i * 3 + 1] = array[index[i] * 3 + 1];
      stock[i * 3 + 2] = array[index[i] * 3 + 2];
    }
    out.push({ attribute, array, index: Uint32Array.from(index), slot: Uint8Array.from(slot), gain, stock });
  }
  return out;
}

function fit(parts: OutfitParts): RigOutfit {
  const { lamps, tip, tipJoint } = parts;
  if (!(tipJoint instanceof THREE.Object3D) || !(parts.segment > 0)) throw new Error('the whip is not what an outfit hangs on');
  // Both are looked over before either is touched: a rig is never left half fitted.
  for (const geometry of [lamps, tip]) {
    if (geometry.index !== null) throw new Error('a rover geometry is indexed');
    for (const name of Object.keys(geometry.attributes)) floats(geometry, name);
    floats(geometry, 'color');
  }

  /* The lamps: a bar behind the solar frame's rear rail, a strip over each sill light. */
  const frame = new THREE.Matrix4().compose(
    new THREE.Vector3(0, parts.bar.y, parts.bar.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(parts.bar.tilt, 0, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  const boxes = [boxAt(LAMPS.bar, frame.multiply(new THREE.Matrix4().makeTranslation(0, 0, parts.bar.length / 2 + RAIL_HALF_DEPTH + LAMPS.bar[2] / 2)))];
  for (const side of [1, -1]) {
    const sill = new THREE.Matrix4().compose(
      new THREE.Vector3(side * parts.strip.x, parts.strip.y, parts.strip.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, side * parts.strip.roll)),
      new THREE.Vector3(1, 1, 1),
    );
    boxes.push(boxAt(LAMPS.strip, sill.multiply(new THREE.Matrix4().makeTranslation(side * STRIP_PROUD, 0, 0))));
  }

  const lampBase = lengthen(lamps, LAMP_VERTICES);
  const tipBase = lengthen(tip, PENNANT_VERTICES + RING_VERTICES);

  const lampPosition = floats(lamps, 'position').array as Float32Array;
  const lampColor = floats(lamps, 'color').array as Float32Array;
  const lampNormal = lamps.hasAttribute('normal') ? (floats(lamps, 'normal').array as Float32Array) : null;
  for (let b = 0; b < boxes.length; b++) {
    const at = (lampBase + b * BOX_VERTICES) * 3;
    lampPosition.set(boxes[b].positions, at);
    lampNormal?.set(boxes[b].normals, at);
    // The bar burns in the head lamps' yellow, the strips in the sill lights' teal.
    _color.set(b === 0 ? PALETTE.accent3 : PALETTE.accent2).multiplyScalar(LAMPS.gain);
    for (let i = 0; i < BOX_VERTICES; i++) {
      lampColor[at + i * 3] = _color.r;
      lampColor[at + i * 3 + 1] = _color.g;
      lampColor[at + i * 3 + 2] = _color.b;
    }
  }
  lamps.computeBoundingSphere();
  lamps.userData.outfit = { parts: { bar: [lampBase, BOX_VERTICES] } } satisfies OutfitRanges;

  /* The whip's tip: the pennant, then the ring. Rewritten while they show; one point until then. */
  const hoist = parts.segment - HOIST_BELOW - PENNANT.half;
  const tipPosition = floats(tip, 'position');
  tipPosition.setUsage(THREE.DynamicDrawUsage);
  const tipArray = tipPosition.array as Float32Array;
  const tipColor = floats(tip, 'color');
  const tipColors = tipColor.array as Float32Array;
  const pennantAt = tipBase * 3;
  const ringAt = (tipBase + PENNANT_VERTICES) * 3;
  for (let at = pennantAt; at < tipArray.length; at += 3) tipArray[at + 1] = hoist;
  // Everything it can reach: the streamer at full stretch any way round the hoist, which the segment and the ring lie well inside.
  tip.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, hoist, 0), PENNANT.spans * PENNANT.span + PENNANT.ripple[1] + PENNANT.half);
  tip.userData.outfit = { parts: { pennant: [tipBase, PENNANT_VERTICES], lights: [tipBase + PENNANT_VERTICES, RING_VERTICES] } } satisfies OutfitRanges;

  /* The paint. */
  const painted = paintedOf(parts.paint);
  /** Three linear colours, hull, shade, accent: what the paint turns from, to, and what is on the model now. */
  const from = new Float32Array(9);
  const to = new Float32Array(9);
  const mix = new Float32Array(9);
  /** Which of the three the paint is turning to is the stock colour: those are given the model's own numbers back. */
  const stockTo = [true, true, true];
  const linear = (livery: Livery, out: Float32Array): void => {
    _color.set(livery.hull).toArray(out, 0);
    _color.set(livery.shade).toArray(out, 3);
    _color.set(livery.accent).toArray(out, 6);
  };
  linear(STOCK, mix);
  to.set(mix);
  from.set(mix);

  const state = stockState();
  let tailGain = 1;
  /** Vertices `wear` rewrote since the last frame: counted into that frame's `wrote`. */
  let carry = 0;
  /** Where the pennant points in the tip joint's own frame, as it was last drawn; and across it, level. */
  const aim = new THREE.Vector3(0, REST.y, REST.z);
  const side = new THREE.Vector3(-1, 0, 0);
  let phase = 0;
  /** The two edges of the pennant, section by section: six floats each. */
  const edges = new Float32Array((PENNANT.spans + 1) * 6);

  /** Write `mix` onto the model; `settled`: the turn is over, so the stock colours go back exactly as built. */
  function paint(settled: boolean): number {
    let wrote = 0;
    for (let p = 0; p < painted.length; p++) {
      const { array, index, slot, gain, stock } = painted[p];
      for (let i = 0; i < index.length; i++) {
        const at = index[i] * 3;
        const s = slot[i];
        if (settled && stockTo[s]) {
          array[at] = stock[i * 3];
          array[at + 1] = stock[i * 3 + 1];
          array[at + 2] = stock[i * 3 + 2];
        } else {
          const g = gain[i];
          array[at] = mix[s * 3] * g;
          array[at + 1] = mix[s * 3 + 1] * g;
          array[at + 2] = mix[s * 3 + 2] * g;
        }
      }
      painted[p].attribute.needsUpdate = true;
      wrote += index.length;
    }
    return wrote;
  }

  /** Lay the pennant along `aim`, with a ripple of `amplitude` metres at the fly. */
  function posePennant(amplitude: number): number {
    // Across it, level and square to where it points; kept from the last frame where it points straight up or down the whip.
    const length = Math.hypot(aim.z, aim.x);
    if (length > 0.02) side.set(-aim.z / length, 0, aim.x / length);
    // Up its hoist: square to both, so as near the whip's own line as where it points allows.
    let ux = -side.z * aim.y;
    let uy = side.z * aim.x - side.x * aim.z;
    let uz = side.x * aim.y;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    for (let k = 0; k <= PENNANT.spans; k++) {
      const along = k / PENNANT.spans;
      const c = TWIST_COS[k];
      const s = TWIST_SIN[k];
      // This section's own edge-to-edge line and the way its face looks, a quarter turn on by the fly.
      const ax = ux * c + side.x * s;
      const ay = uy * c;
      const az = uz * c + side.z * s;
      const wave = amplitude * along * Math.sin(phase - k * RIPPLE_STEP);
      const d = k * PENNANT.span;
      const cx = aim.x * d + (side.x * c - ux * s) * wave;
      const cy = hoist + aim.y * d - uy * s * wave;
      const cz = aim.z * d + (side.z * c - uz * s) * wave;
      const half = PENNANT.half + (PENNANT.tip - PENNANT.half) * along;
      const e = k * 6;
      edges[e] = cx + ax * half;
      edges[e + 1] = cy + ay * half;
      edges[e + 2] = cz + az * half;
      edges[e + 3] = cx - ax * half;
      edges[e + 4] = cy - ay * half;
      edges[e + 5] = cz - az * half;
    }
    let at = pennantAt;
    for (let k = 0; k < PENNANT.spans; k++) {
      // The span's four corners: the upper and lower edge here (a, b) and one section on (c, d). One face is a b c, c b d; the other the same two, turned over.
      const a = k * 6;
      const b = a + 3;
      const c = a + 6;
      const d = a + 9;
      at = corner(at, a);
      at = corner(at, b);
      at = corner(at, c);
      at = corner(at, c);
      at = corner(at, b);
      at = corner(at, d);
      at = corner(at, a);
      at = corner(at, c);
      at = corner(at, b);
      at = corner(at, c);
      at = corner(at, d);
      at = corner(at, b);
    }
    tipPosition.needsUpdate = true;
    return PENNANT_VERTICES;
  }
  function corner(at: number, from3: number): number {
    tipArray[at] = edges[from3];
    tipArray[at + 1] = edges[from3 + 1];
    tipArray[at + 2] = edges[from3 + 2];
    return at + 3;
  }

  /** Put the pennant away: every vertex on the hoist, so that what is drawn of it (under the lights) is nothing. */
  function furlPennant(): void {
    for (let at = pennantAt; at < ringAt; at += 3) {
      tipArray[at] = 0;
      tipArray[at + 1] = hoist;
      tipArray[at + 2] = 0;
    }
    tipPosition.needsUpdate = true;
  }

  /** Stand the lights on their ring, turned by `state.turn`. */
  function poseLights(): number {
    let at = ringAt;
    for (let i = 0; i < LIGHTS.count; i++) {
      const angle = state.turn + (i / LIGHTS.count) * TAU;
      const cx = Math.cos(angle) * LIGHTS.radius;
      const cz = Math.sin(angle) * LIGHTS.radius;
      for (let j = 0; j < LIGHT_VERTICES * 3; j += 3) {
        tipArray[at] = cx + OCTAHEDRON[j] * LIGHTS.size;
        tipArray[at + 1] = LIGHTS.height + OCTAHEDRON[j + 1] * LIGHTS.size;
        tipArray[at + 2] = cz + OCTAHEDRON[j + 2] * LIGHTS.size;
        at += 3;
      }
    }
    tipPosition.needsUpdate = true;
    return RING_VERTICES;
  }

  /** `count` vertices from float `at` on, in one colour (the one in `_color`). */
  function tint(at: number, count: number): void {
    for (let i = 0; i < count; i++) {
      tipColors[at + i * 3] = _color.r;
      tipColors[at + i * 3 + 1] = _color.g;
      tipColors[at + i * 3 + 2] = _color.b;
    }
  }

  return {
    wear(outfit, cut) {
      /* The paint: turned from what is on the model now, or cut. */
      const next = outfit.livery;
      const worn = state.livery;
      if (next.hull !== worn.hull || next.shade !== worn.shade || next.accent !== worn.accent) {
        from.set(mix);
        linear(next, to);
        worn.hull = next.hull;
        worn.shade = next.shade;
        worn.accent = next.accent;
        stockTo[0] = next.hull.toLowerCase() === STOCK.hull;
        stockTo[1] = next.shade.toLowerCase() === STOCK.shade;
        stockTo[2] = next.accent.toLowerCase() === STOCK.accent;
        state.blend = 0;
      }
      if (state.blend < 1 && cut) {
        state.blend = 1;
        mix.set(to);
        carry += paint(true);
      }

      /* The pennant: its bands shared out over its spans, hoist first. */
      const bands = outfit.pennant ? Math.min(outfit.pennant.length, PENNANT.spans) : 0;
      if (outfit.pennant && bands > 0) {
        for (let k = 0; k < PENNANT.spans; k++) {
          _color.set(outfit.pennant[Math.floor((k * bands) / PENNANT.spans)]).multiplyScalar(PENNANT.gain);
          tint(pennantAt + k * SPAN_VERTICES * 3, SPAN_VERTICES);
        }
        tipColor.needsUpdate = true;
        if (state.bands === 0) carry += posePennant(0);
      } else if (state.bands > 0) {
        furlPennant();
      }
      state.bands = bands;

      /* The ring: one light a world. */
      const lights = outfit.lights && outfit.lights.length >= LIGHTS.count ? LIGHTS.count : 0;
      if (outfit.lights && lights > 0) {
        for (let i = 0; i < LIGHTS.count; i++) {
          _color.set(outfit.lights[i]).multiplyScalar(LIGHTS.gain);
          tint(ringAt + i * LIGHT_VERTICES * 3, LIGHT_VERTICES);
        }
        tipColor.needsUpdate = true;
        if (state.lights === 0) carry += poseLights();
      }
      state.lights = lights;

      state.lamps = outfit.lamps === true;
      tailGain = state.lamps ? LAMPS.tail : 1;

      lamps.setDrawRange(0, lampBase + (state.lamps ? LAMP_VERTICES : 0));
      tip.setDrawRange(0, tipBase + (lights > 0 ? PENNANT_VERTICES + RING_VERTICES : bands > 0 ? PENNANT_VERTICES : 0));
    },

    update(dt, velocity, push, quaternion, weightless, calm) {
      const step = dt > 0 ? dt : 0;
      let wrote = carry;
      carry = 0;

      if (state.blend < 1) {
        state.blend = Math.min(1, state.blend + step / OUTFIT.blend);
        const b = state.blend;
        const k = b * b * (3 - 2 * b);
        for (let i = 0; i < 9; i++) mix[i] = from[i] + (to[i] - from[i]) * k;
        wrote += paint(b >= 1);
      }

      if (state.bands > 0) {
        // The air it hangs in, scene axes: the rover's own way and what pushes it ...
        let fx = push.x * PENNANT.pushAir - velocity.x;
        let fy = push.y * PENNANT.pushAir - velocity.y;
        let fz = push.z * PENNANT.pushAir - velocity.z;
        const air = clamp01(Math.hypot(fx, fy, fz) / PENNANT.rippleSpeed);
        // ... its weight, where there is any, and a little set astern.
        _v.set(0, 0, 1).applyQuaternion(quaternion);
        fx += _v.x * PENNANT.aft;
        fy += _v.y * PENNANT.aft - (weightless ? 0 : PENNANT.hang);
        fz += _v.z * PENNANT.aft;
        // Into the rover's axes, and eased. (A flow of nothing, or one that is not a number, leaves it as it hangs.)
        _v.set(fx, fy, fz).applyQuaternion(_q.copy(quaternion).invert());
        const length = _v.length();
        const fly = state.fly;
        if (length > 1e-6) {
          const ease = 1 - Math.exp(-(calm ? PENNANT.calmFollow : PENNANT.follow) * step);
          fly.x += (_v.x / length - fly.x) * ease;
          fly.y += (_v.y / length - fly.y) * ease;
          fly.z += (_v.z / length - fly.z) * ease;
          const unit = Math.hypot(fly.x, fly.y, fly.z);
          if (unit > 1e-6) {
            fly.x /= unit;
            fly.y /= unit;
            fly.z /= unit;
          } else {
            fly.x = _v.x / length;
            fly.y = _v.y / length;
            fly.z = _v.z / length;
          }
        }
        // Into the frame of the joint it hangs on, which the sprung body and the whip's own swing have turned.
        tipJoint.getWorldQuaternion(_q).invert().multiply(quaternion);
        _v.set(fly.x, fly.y, fly.z).applyQuaternion(_q);
        const amplitude = calm ? 0 : PENNANT.ripple[0] + (PENNANT.ripple[1] - PENNANT.ripple[0]) * air;
        if (!calm) phase = (phase + step * (RIPPLE_RATE[0] + (RIPPLE_RATE[1] - RIPPLE_RATE[0]) * air)) % TAU;
        // Hanging still with no ripple, it is not rewritten (a ten-thousandth of where it points is a ten-thousandth of its length at the fly: under a tenth of a millimetre).
        if (amplitude > 0 || Math.abs(_v.x - aim.x) + Math.abs(_v.y - aim.y) + Math.abs(_v.z - aim.z) > 1e-4) {
          aim.copy(_v);
          wrote += posePennant(amplitude);
        }
      }

      if (state.lights > 0 && !calm) {
        // Not wrapped: a check reads its rate.
        state.turn += LIGHTS.spin * step;
        wrote += poseLights();
      }

      state.wrote = wrote;
    },

    get tailGain() {
      return tailGain;
    },
    state,
  };
}

/**
 * Fit the rig for an outfit: once, as it is built and before it is drawn. Never throws: if the
 * rig is not what this expects, the rover is left exactly as it was and wears nothing.
 */
export function fitOutfit(parts: OutfitParts): RigOutfit {
  try {
    return fit(parts);
  } catch (err) {
    console.error("[zemanister] the rover's outfit could not be fitted: it stays stock", err);
    return inert();
  }
}

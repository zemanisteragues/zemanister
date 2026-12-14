/**
 * The companion's body: what it looks like and how it is posed. What it does is in
 * ../companion.ts.
 *
 * AN ORIGINAL DESIGN, like every being of the kit (see life/beings/species.ts): nothing here
 * may be made to resemble a character from a film, a show, a game or another site. What it
 * is: a smooth pebble of a body about 0.6 m long, deep teal with a cream face, two eyes set
 * wide on that face, a leaf of a fin on either side, three pale freckles on its back, and
 * behind it a string of three leaf-shaped lights that are joined neither to it nor to each
 * other and trail after it like the tail of a comet. That tail is its one glow.
 *
 * TWO DRAW CALLS, 380 triangles, and no program of its own:
 *  - Body, fins, eyes and freckles are ONE mesh in the kit's paint (`painted`). The fins flap
 *    and fold, and the eyes blink and look, by moving their vertices here (about 220 of them
 *    a frame). The paint is flat-shaded, so the normals need not follow.
 *  - The tail is ONE mesh in a clone of the kit's glow: the same program, and a clone because
 *    its colour is animated (see materials.ts). Its 18 vertices are written every frame from
 *    a chain of three links dragged behind the body.
 * An emote (a heart, a spark) is a third mesh in the kit's glow, drawn only for the second it
 * lasts. Where shadows are on, the body goes into the shadow pass as every painted thing does.
 *
 * Front is -Z, as for every prop of the kit; the origin is the middle of the body. It hangs
 * at the scene root, because it belongs to no world.
 */
import * as THREE from 'three';
import { glow } from '../materials';
import { KIT_COLORS, Sculpt, painted } from '../props';

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;

const COAT = '#2f7f8c';
const COAT_DARK = '#255f6b';
const FACE = '#f6ecd9';
/** The eyes of the kit's beings (life/beings/parts.ts), so that it belongs with them. */
const EYE = '#f6f3ff';
const PUPIL = '#1c1930';
/** The colour of its tail while nothing has its attention: the kit's lamp yellow. */
export const TAIL_COLOR = KIT_COLORS.yellow;

export type EmoteKind = 'heart' | 'spark';
/** How long an emote stays over its head, seconds. */
export const EMOTE_SECONDS = 1.1;
const EMOTES: Record<EmoteKind, { color: string; level: number }> = {
  heart: { color: KIT_COLORS.danger, level: 1.5 },
  spark: { color: KIT_COLORS.yellow, level: 1.7 },
};

/* ------------------------------------------------------------------ measures */

type Profile = readonly (readonly [number, number])[];

/**
 * The body's outline as [radius, distance along the axis it travels on], tail end first: the
 * coat as far as the shoulders, the face from there to the nose. Blunt in front, drawn out
 * behind.
 */
const REAR: Profile = [[0, -0.3], [0.07, -0.272], [0.15, -0.18], [0.215, -0.04], [0.238, 0.06]];
const FRONT: Profile = [[0.238, 0.06], [0.232, 0.12], [0.21, 0.19], [0.165, 0.25], [0.085, 0.293], [0, 0.305]];
/** The outline is turned round that axis, then made wider than it is tall. */
const WIDE = 1.08;
const TALL = 0.86;
const SIDES = 8;

const EYE_AT = { x: 0.115, y: 0.075, z: -0.245 } as const;
const EYE_RADIUS = 0.064;
/** The way an eye faces, for the right one (the left mirrors it): ahead and a little outward. */
const EYE_FACING = new THREE.Vector3(0.3, 0.12, -1).normalize();
const PUPIL_OUT = 0.05;
const PUPIL_RADIUS = 0.036;
/** How far a pupil travels to look aside, and up or down, metres. */
const LOOK_ASIDE = 0.017;
const LOOK_UP = 0.012;

/** Where the right fin is hinged on the body (the left mirrors it), and what it measures. */
const FIN_HINGE = { x: 0.222, y: -0.035, z: 0.01 } as const;
const FIN = { length: 0.26, chord: 0.15, thick: 0.04 } as const;
/** How a fin hangs at rest: its tip this far below level and this far back, radians; and folded right back. */
const FIN_DROOP = 0.28;
const FIN_BACK = 0.32;
const FIN_FOLDED = 1.2;

/** The freckles on its back, on the coat: a small constellation. */
const FRECKLES: readonly (readonly [number, number, number])[] = [
  [0, 0.178, 0.05],
  [-0.07, 0.123, 0.13],
  [0.062, 0.11, 0.17],
];

/** The tail's lights: how many, and for each the length of its link, its half-width and its half-thickness. */
const VANES = 3;
const LINK = [0.25, 0.21, 0.17] as const;
const VANE_WIDTH = [0.075, 0.06, 0.045] as const;
const VANE_THICK = [0.024, 0.02, 0.016] as const;
/** The first light starts inside the body's tail end; the others leave this much air between them. */
const VANE_GAP = [-0.03, 0.035, 0.035] as const;
/** Where along itself a light is widest. */
const VANE_BELLY = 0.4;
/** How quickly each light swings back in line behind the one before it, 1/s: the last is the laziest. */
const VANE_PULL = [15, 10.5, 7.5] as const;
/** The tail hangs a little below level at rest. */
const TAIL_DROOP = 0.1;
/** Where the tail leaves the body, along its axis. */
const TAIL_ROOT = 0.285;

/* ----------------------------------------------------------------- sculpting */

/** A run of vertices of the merged body: one part that moves. */
interface Span {
  readonly start: number;
  readonly count: number;
}

interface Body {
  readonly geometry: THREE.BufferGeometry;
  /** Every vertex where the sculpture put it. */
  readonly rest: Float32Array;
  readonly finRight: Span;
  readonly finLeft: Span;
  /** The whites and the pupils, right then left. */
  readonly whites: readonly [Span, Span];
  readonly pupils: readonly [Span, Span];
}

function sculptBody(): Body {
  const whole = new Sculpt();
  let cursor = 0;
  /** Sculpt one part by itself and add it to the whole, remembering which vertices are its own. */
  const part = (build: (sculpt: Sculpt) => void): Span => {
    const sculpt = new Sculpt();
    build(sculpt);
    const geometry = sculpt.build();
    const count = geometry.getAttribute('position').count;
    whole.merge(geometry);
    geometry.dispose();
    const span = { start: cursor, count };
    cursor += count;
    return span;
  };

  // The outline is turned about +Y; this lays that axis along -Z (nose first) and squashes it.
  const lying = { r: [-HALF_PI, 0, 0], s: [WIDE, 1, TALL] } as const;
  part((sculpt) => {
    sculpt.lathe(REAR, SIDES, COAT, lying);
    sculpt.lathe(FRONT, SIDES, FACE, lying);
    for (const [x, y, z] of FRECKLES) sculpt.ball(0.024, 5, 3, FACE, { p: [x, y, z], s: [1, 0.6, 1] });
  });

  const fin = (side: 1 | -1): Span =>
    part((sculpt) => {
      const { x, y, z } = FIN_HINGE;
      // A leaf lying along x with its stalk at the hinge, and a pale tip.
      sculpt.add(new THREE.OctahedronGeometry(1, 0), COAT_DARK, {
        p: [side * (x + FIN.length / 2 - 0.015), y, z + 0.015],
        s: [FIN.length / 2, FIN.thick / 2, FIN.chord / 2],
      });
      sculpt.add(new THREE.OctahedronGeometry(1, 0), FACE, {
        p: [side * (x + FIN.length - 0.06), y, z + 0.015],
        s: [0.055, FIN.thick * 0.62, FIN.chord * 0.3],
      });
    });
  const finRight = fin(1);
  const finLeft = fin(-1);

  const flat = new THREE.Quaternion();
  const facing = new THREE.Vector3();
  const white = (side: 1 | -1): Span =>
    part((sculpt) => sculpt.ball(EYE_RADIUS, 6, 4, EYE, { p: [side * EYE_AT.x, EYE_AT.y, EYE_AT.z] }));
  const pupil = (side: 1 | -1): Span =>
    part((sculpt) => {
      facing.set(side * EYE_FACING.x, EYE_FACING.y, EYE_FACING.z);
      flat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), facing);
      sculpt.ball(PUPIL_RADIUS, 6, 3, PUPIL, {
        p: [side * EYE_AT.x + facing.x * PUPIL_OUT, EYE_AT.y + facing.y * PUPIL_OUT, EYE_AT.z + facing.z * PUPIL_OUT],
        q: flat,
        s: [1, 1, 0.55],
      });
    });
  const whites = [white(1), white(-1)] as const;
  const pupils = [pupil(1), pupil(-1)] as const;

  const geometry = whole.build();
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  position.setUsage(THREE.DynamicDrawUsage);
  // Whatever the fins do, it stays inside this: nothing is measured again.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.62);
  return { geometry, rest: (position.array as Float32Array).slice(), finRight, finLeft, whites, pupils };
}

/** The tail: six corners and eight faces to a light, the corners written every frame. */
function sculptTail(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(VANES * 6 * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  const index: number[] = [];
  for (let k = 0; k < VANES; k++) {
    const o = k * 6;
    // Corners: 0 the near tip, 1 the far tip, then right, top, left, bottom of its belly.
    index.push(o, o + 3, o + 2, o, o + 4, o + 3, o, o + 5, o + 4, o, o + 2, o + 5);
    index.push(o + 1, o + 2, o + 3, o + 1, o + 3, o + 4, o + 1, o + 4, o + 5, o + 1, o + 5, o + 2);
  }
  geometry.setIndex(index);
  // The mesh stands where the body is; the tail never reaches further from it than this.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.6);
  return geometry;
}

function sculptHeart(): THREE.BufferGeometry {
  return new Sculpt()
    .prism(
      [[0, -0.11], [0.11, 0], [0.115, 0.06], [0.085, 0.105], [0.04, 0.11], [0, 0.07], [-0.04, 0.11], [-0.085, 0.105], [-0.115, 0.06], [-0.11, 0]],
      0.03,
      EMOTES.heart.color,
    )
    .build();
}

/** A four-pointed star. */
function sculptSpark(): THREE.BufferGeometry {
  const outline: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const radius = i % 2 === 0 ? 0.125 : 0.042;
    outline.push([Math.cos((i / 8) * TAU + HALF_PI) * radius, Math.sin((i / 8) * TAU + HALF_PI) * radius]);
  }
  return new Sculpt().prism(outline, 0.03, EMOTES.spark.color).build();
}

/* ------------------------------------------------------------------ creature */

export interface Creature {
  /** Body, tail and emote. Hangs at the scene root. */
  readonly root: THREE.Group;
  /** Triangles of the body and the tail. */
  readonly triangles: number;
  /**
   * Stand the body at a point: `heading` as in types.ts, `pitch` nose up, `roll` left side
   * down, radians. `size` is the whole of it (1 at rest; the pop), `stretch` 0 … 1 how far it
   * is drawn out along its path.
   */
  place(x: number, y: number, z: number, heading: number, pitch: number, roll: number, size: number, stretch: number): void;
  /**
   * The parts of the body that move. Fins: `lift` radians above where they hang, `fold` 0
   * spread … 1 laid back along the body. Eyes: `blink` 0 open … 1 shut; `lookX` -1 its left …
   * 1 its right, `lookY` -1 down … 1 up.
   */
  face(lift: number, fold: number, blink: number, lookX: number, lookY: number): void;
  /** Drag the tail after the body as it now stands. `wag` swings its rest line, radians towards its right. */
  trail(dt: number, wag: number): void;
  /** Lay the tail out behind the body as it now stands, at rest (it was put somewhere else). */
  settle(): void;
  /**
   * Move the whole of it by (dx, dz), scene axes, as it is: the body, the emote, and every
   * joint of the tail where it hangs. For a rover carried round its world ('rover:shift'):
   * nothing is laid out afresh, so the tail goes on swinging as if nothing had happened.
   */
  shift(dx: number, dz: number): void;
  /** The tail's colour (a linear colour, as THREE.Color holds one) and how bright: above about 1.2 it blooms. */
  light(color: THREE.Color, level: number): void;
  /** Show an emote over its head, for EMOTE_SECONDS. */
  emote(kind: EmoteKind): void;
  /** The emote on show, or null. */
  readonly emoting: EmoteKind | null;
  /** Move the emote on. It faces `view` (the camera's attitude); `still` holds it level. */
  stepEmote(dt: number, view: THREE.Quaternion, still: boolean): void;
  dispose(): void;
}

const _turn = new THREE.Euler(0, 0, 0, 'YXZ');
const _back = new THREE.Vector3();
const _right = new THREE.Vector3();
const _hinge = new THREE.Matrix4();
const _spin = new THREE.Matrix4();

/** Smooth 0 → 1 that overshoots a little on the way: something popping into being. */
export function popCurve(t: number): number {
  const u = Math.min(1, Math.max(0, t)) - 1;
  return 1 + 2.4 * u * u * u + 1.4 * u * u;
}

export function createCreature(): Creature {
  const root = new THREE.Group();
  root.name = 'companion';
  // The far-cull passes it over: it is small, and never far from the rover for long.
  root.userData.selfCulled = true;

  const sculpted = sculptBody();
  const rest = sculpted.rest;
  const livePosition = sculpted.geometry.getAttribute('position') as THREE.BufferAttribute;
  const live = livePosition.array as Float32Array;
  const body = painted(sculpted.geometry);
  body.name = 'companion:body';

  const tailGeometry = sculptTail();
  const tailPosition = tailGeometry.getAttribute('position') as THREE.BufferAttribute;
  const tailArray = tailPosition.array as Float32Array;
  const tailMaterial = glow(TAIL_COLOR, 1).clone();
  const tail = new THREE.Mesh(tailGeometry, tailMaterial);
  tail.name = 'companion:tail';

  const emotes: Record<EmoteKind, THREE.BufferGeometry> = { heart: sculptHeart(), spark: sculptSpark() };
  const emoteMesh = new THREE.Mesh(emotes.heart, glow(EMOTES.heart.color, EMOTES.heart.level));
  emoteMesh.name = 'companion:emote';
  emoteMesh.visible = false;
  let emoting: EmoteKind | null = null;
  let emoteTime = 0;

  root.add(body, tail, emoteMesh);

  /** The body's size and how far it is drawn out, as `place` last set them. */
  let whole = 1;
  let long = 1;
  /** The far end of each link, in scene coordinates. */
  const nodes = new Float64Array(VANES * 3);

  /** One part of the body, turned about a point of its own: `matrix` takes its resting vertices to where they are now. */
  const move = (span: Span, matrix: THREE.Matrix4): void => {
    const e = matrix.elements;
    for (let i = span.start, end = span.start + span.count; i < end; i++) {
      const o = i * 3;
      const x = rest[o];
      const y = rest[o + 1];
      const z = rest[o + 2];
      live[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      live[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      live[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
  };

  /** A fin about its hinge: `side` 1 the right one. `lift` raises its tip, `back` sweeps it towards the tail. */
  const fin = (span: Span, side: 1 | -1, lift: number, back: number): void => {
    const x = side * FIN_HINGE.x;
    _hinge.makeTranslation(x, FIN_HINGE.y, FIN_HINGE.z);
    _hinge.multiply(_spin.makeRotationY(-side * back));
    _hinge.multiply(_spin.makeRotationZ(side * lift));
    _hinge.multiply(_spin.makeTranslation(-x, -FIN_HINGE.y, -FIN_HINGE.z));
    move(span, _hinge);
  };

  /** An eye's white or pupil, closed towards the level of the eye's middle and shifted across it. */
  const eye = (span: Span, open: number, dx: number, dy: number): void => {
    for (let i = span.start, end = span.start + span.count; i < end; i++) {
      const o = i * 3;
      live[o] = rest[o] + dx;
      live[o + 1] = EYE_AT.y + (rest[o + 1] - EYE_AT.y) * open + dy * open;
      live[o + 2] = rest[o + 2];
    }
  };

  /** Write one light of the tail, from the joint before it (a) to its own (b), both relative to the body's middle. */
  const vane = (k: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void => {
    let dx = bx - ax;
    let dy = by - ay;
    let dz = bz - az;
    const length = Math.hypot(dx, dy, dz) || 1e-6;
    dx /= length;
    dy /= length;
    dz /= length;
    // Flat as a leaf: its width lies level, across its length (up × along).
    let sx = dz;
    let sz = -dx;
    const level = Math.hypot(sx, sz);
    if (level < 1e-4) {
      // Hanging straight down or standing straight up: any level line will do.
      sx = 1;
      sz = 0;
    } else {
      sx /= level;
      sz /= level;
    }
    // And its thickness square to both (along × width).
    const ux = dy * sz;
    const uy = dz * sx - dx * sz;
    const uz = -dy * sx;
    const gap = VANE_GAP[k] * whole;
    const belly = gap + (length - gap) * VANE_BELLY;
    const w = VANE_WIDTH[k] * whole;
    const t = VANE_THICK[k] * whole;
    const cx = ax + dx * belly;
    const cy = ay + dy * belly;
    const cz = az + dz * belly;
    const o = k * 18;
    tailArray[o] = ax + dx * gap;
    tailArray[o + 1] = ay + dy * gap;
    tailArray[o + 2] = az + dz * gap;
    tailArray[o + 3] = bx;
    tailArray[o + 4] = by;
    tailArray[o + 5] = bz;
    tailArray[o + 6] = cx + sx * w;
    tailArray[o + 7] = cy;
    tailArray[o + 8] = cz + sz * w;
    tailArray[o + 9] = cx + ux * t;
    tailArray[o + 10] = cy + uy * t;
    tailArray[o + 11] = cz + uz * t;
    tailArray[o + 12] = cx - sx * w;
    tailArray[o + 13] = cy;
    tailArray[o + 14] = cz - sz * w;
    tailArray[o + 15] = cx - ux * t;
    tailArray[o + 16] = cy - uy * t;
    tailArray[o + 17] = cz - uz * t;
  };

  /**
   * The tail, one link after another. Each far end is drawn towards where it would hang at
   * rest behind the joint before it (`pull` 1 puts it there) and then held at its link's
   * length from that joint: so a body that moves drags the lights out behind it, and one that
   * stops lets them swing back into line.
   */
  const chain = (dt: number, wag: number, settle: boolean): void => {
    const at = body.position;
    _back.set(0, 0, 1).applyQuaternion(body.quaternion);
    _right.set(1, 0, 0).applyQuaternion(body.quaternion);
    // The line it rests along: straight back, swung by the wag, hanging a little.
    const cos = Math.cos(wag);
    const sin = Math.sin(wag);
    let lx = _back.x * cos + _right.x * sin;
    let ly = _back.y * cos + _right.y * sin - TAIL_DROOP;
    let lz = _back.z * cos + _right.z * sin;
    const line = Math.hypot(lx, ly, lz) || 1;
    lx /= line;
    ly /= line;
    lz /= line;
    const reach = TAIL_ROOT * whole * long;
    let px = at.x + _back.x * reach;
    let py = at.y + _back.y * reach;
    let pz = at.z + _back.z * reach;
    for (let k = 0; k < VANES; k++) {
      const o = k * 3;
      const link = LINK[k] * whole;
      const rx = px + lx * link;
      const ry = py + ly * link;
      const rz = pz + lz * link;
      const pull = settle ? 1 : 1 - Math.exp(-VANE_PULL[k] * dt);
      let nx = nodes[o] + (rx - nodes[o]) * pull;
      let ny = nodes[o + 1] + (ry - nodes[o + 1]) * pull;
      let nz = nodes[o + 2] + (rz - nodes[o + 2]) * pull;
      const ex = nx - px;
      const ey = ny - py;
      const ez = nz - pz;
      const far = Math.hypot(ex, ey, ez);
      if (far > 1e-6) {
        const hold = link / far;
        nx = px + ex * hold;
        ny = py + ey * hold;
        nz = pz + ez * hold;
      } else {
        nx = rx;
        ny = ry;
        nz = rz;
      }
      nodes[o] = nx;
      nodes[o + 1] = ny;
      nodes[o + 2] = nz;
      vane(k, px - at.x, py - at.y, pz - at.z, nx - at.x, ny - at.y, nz - at.z);
      px = nx;
      py = ny;
      pz = nz;
    }
    tail.position.copy(at);
    tailPosition.needsUpdate = true;
  };

  return {
    root,
    triangles: ((sculpted.geometry.getIndex()?.count ?? 0) + (tailGeometry.getIndex()?.count ?? 0)) / 3,
    place(x, y, z, heading, pitch, roll, size, stretch) {
      whole = size;
      long = 1 + 0.1 * stretch;
      const thin = 1 - 0.05 * stretch;
      body.position.set(x, y, z);
      body.quaternion.setFromEuler(_turn.set(pitch, heading, roll));
      body.scale.set(size * thin, size * thin, size * long);
    },
    face(lift, fold, blink, lookX, lookY) {
      const back = FIN_BACK + (FIN_FOLDED - FIN_BACK) * fold;
      // Folded, they lie along the body instead of hanging from it.
      const up = lift - FIN_DROOP * (1 - fold);
      fin(sculpted.finRight, 1, up, back);
      fin(sculpted.finLeft, -1, up, back);
      const open = 1 - 0.92 * Math.min(1, Math.max(0, blink));
      const dx = lookX * LOOK_ASIDE;
      const dy = lookY * LOOK_UP;
      eye(sculpted.whites[0], open, 0, 0);
      eye(sculpted.whites[1], open, 0, 0);
      eye(sculpted.pupils[0], open, dx, dy);
      eye(sculpted.pupils[1], open, dx, dy);
      livePosition.needsUpdate = true;
    },
    trail(dt, wag) {
      chain(dt, wag, false);
    },
    settle() {
      chain(0, 0, true);
    },
    shift(dx, dz) {
      // The joints are kept in scene coordinates (see `nodes`); the vanes are written relative to the body, so they need nothing.
      for (let o = 0; o < nodes.length; o += 3) {
        nodes[o] += dx;
        nodes[o + 2] += dz;
      }
      body.position.x += dx;
      body.position.z += dz;
      tail.position.x += dx;
      tail.position.z += dz;
      emoteMesh.position.x += dx;
      emoteMesh.position.z += dz;
    },
    light(color, level) {
      tailMaterial.color.copy(color).multiplyScalar(level);
    },
    emote(kind) {
      emoting = kind;
      emoteTime = 0;
      emoteMesh.geometry = emotes[kind];
      // The kit's own cached glow, one per emote: nothing of ours to dispose of.
      emoteMesh.material = glow(EMOTES[kind].color, EMOTES[kind].level);
      emoteMesh.scale.setScalar(0.001);
      emoteMesh.visible = true;
    },
    get emoting() {
      return emoting;
    },
    stepEmote(dt, view, still) {
      if (emoting === null) return;
      emoteTime += dt;
      const u = emoteTime / EMOTE_SECONDS;
      if (u >= 1) {
        emoting = null;
        emoteMesh.visible = false;
        return;
      }
      // In with a pop, out by shrinking, rising a little all the while.
      const size = u < 0.2 ? popCurve(u / 0.2) : u > 0.78 ? (1 - u) / 0.22 : 1;
      emoteMesh.scale.setScalar(Math.max(0.001, size * whole));
      emoteMesh.position.set(body.position.x, body.position.y + (0.46 + 0.24 * u) * whole, body.position.z);
      emoteMesh.quaternion.copy(view);
      if (!still) emoteMesh.rotateZ(Math.sin(emoteTime * 9) * 0.14);
    },
    dispose() {
      root.removeFromParent();
      sculpted.geometry.dispose();
      tailGeometry.dispose();
      tailMaterial.dispose();
      emotes.heart.dispose();
      emotes.spark.dispose();
    },
  };
}

/**
 * What the Tiltyard is furnished with: lamp posts that all lean the same way, signs bolted on
 * sideways, a station hut that has tipped over, and a mast with a plumb line that shows which
 * way is still down. Everything draws with the kit's paint, glow and text.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { FONTS, PALETTE } from '../../../config';
import type { GameContext } from '../../../types';
import { KIT_COLORS as C, Sculpt, asProp, breakable, keepLive, lit, painted } from '../../../world/props';
import { makeTextMaterial } from '../../../world/text';
import { ICE, MINT, RUBBER, RUBBER_DARK, SIGNAL, WARM } from './tones';

/* ------------------------------------------------------------ leaning lamps */

export interface LampParts {
  readonly body: THREE.BufferGeometry;
  readonly lamp: THREE.BufferGeometry;
  readonly height: number;
  readonly lean: number;
  dispose(): void;
}

/**
 * The geometry of a leaning lamp post, made once and shared by every lamp of a place. It
 * stands on the origin and leans towards its front (-Z): placed with the heading of the tilt,
 * every lamp leans the way the whole world does.
 */
export function leaningLampParts(height = 4.2, lean = 0.3): LampParts {
  const s = new Sculpt();
  const l = new Sculpt();
  s.box(0.5, 0.22, 0.5, RUBBER_DARK, { p: [0, 0.11, 0] });
  s.box(0.34, 0.1, 0.34, C.hull, { p: [0, 0.27, 0] });
  s.push({ p: [0, 0.3, 0], r: [-lean, 0, 0] });
  s.cyl(0.06, 0.085, height - 0.7, 6, C.trimLight, { p: [0, (height - 0.7) / 2, 0] });
  s.cyl(0.105, 0.105, 0.14, 6, SIGNAL, { p: [0, 0.95, 0] });
  s.cyl(0.13, 0.09, 0.14, 8, RUBBER, { p: [0, height - 0.76, 0] });
  s.cyl(0.14, 0.4, 0.17, 8, C.hull, { p: [0, height - 0.36, 0] });
  s.cyl(0.43, 0.43, 0.045, 8, RUBBER, { p: [0, height - 0.45, 0] });
  s.pop();
  l.push({ p: [0, 0.3, 0], r: [-lean, 0, 0] });
  l.cyl(0.21, 0.16, 0.25, 8, '#ffffff', { p: [0, height - 0.59, 0] });
  l.pop();
  const body = s.build();
  const lamp = l.build();
  return {
    body,
    lamp,
    height,
    lean,
    dispose() {
      body.dispose();
      lamp.dispose();
    },
  };
}

/** One leaning lamp from shared parts. It breaks when rammed, and falls as it stands. */
export function makeLeaningLamp(parts: LampParts, color: string = WARM): THREE.Group {
  const group = new THREE.Group();
  group.add(painted(parts.body), lit(parts.lamp, color, 1.9));
  const H = parts.height;
  const reach = H - 0.4;
  asProp(group, 'leaning-lamp', [
    { shape: 'box', half: [0.25, 0.12, 0.25], at: [0, 0.12, 0] },
    { shape: 'box', half: [0.1, reach / 2, 0.1], at: [0, 0.3 + (Math.cos(parts.lean) * reach) / 2, (-Math.sin(parts.lean) * reach) / 2], rot: [-parts.lean, 0, 0] },
  ]);
  return breakable(group, { kind: 'post', lit: true, mass: 14 });
}

/* ----------------------------------------------------------- sideways signs */

export interface SideSign {
  x: number;
  z: number;
  /** The way its face looks (heading of types.ts): a reader stands on that side. */
  heading: number;
  /** What it says: a small line over a large one. */
  card: { kicker?: string; title: string };
  /** The board's long side, which runs UP the post, and its short side, metres. Default 3 by 1. */
  long?: number;
  short?: number;
  /** Height of the board's lower end above the ground. Default 0.9. */
  clear?: number;
  /** Printed on the back as well. Default false. */
  both?: boolean;
  /** Light board with dark ink instead of the dark one. Default false. */
  light?: boolean;
  accent?: string;
}

export interface SideSigns {
  readonly object: THREE.Group;
  dispose(): void;
}

/** Texture pixels per metre of board, at full detail. */
const SIGN_PX = 190;

interface SignCell {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/**
 * Every sign of a place printed into one texture, each the right way up in its own cell (it
 * is the board that is turned, not the print): a bar of the accent colour, a small line in
 * capitals, and under it the title as large as the board takes.
 */
function printSigns(signs: readonly SideSign[], scale: number): { texture: THREE.CanvasTexture; cells: SignCell[] } {
  const GUTTER = 6;
  const boxes = signs.map((sign) => ({ w: Math.round((sign.long ?? 3) * SIGN_PX * scale), h: Math.round((sign.short ?? 1) * SIGN_PX * scale) }));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, ...boxes.map((box) => box.w)) + GUTTER * 2;
  canvas.height = boxes.reduce((sum, box) => sum + box.h + GUTTER, GUTTER);
  const g = canvas.getContext('2d');
  const cells: SignCell[] = [];
  let y = GUTTER;
  signs.forEach((sign, i) => {
    const { w, h } = boxes[i];
    const x = GUTTER;
    if (g) {
      const accent = sign.accent ?? MINT;
      const ink = sign.light ? PALETTE.trim : PALETTE.uiInk;
      g.fillStyle = sign.light ? PALETTE.hull : PALETTE.uiBg;
      g.fillRect(x - GUTTER / 2, y - GUTTER / 2, w + GUTTER, h + GUTTER);
      const pad = h * 0.13;
      g.fillStyle = accent;
      g.fillRect(x + pad, y + pad, h * 0.07, h - pad * 2);
      const left = x + pad + h * 0.2;
      const room = w - (left - x) - pad;
      g.textBaseline = 'alphabetic';
      let top = y + pad;
      if (sign.card.kicker) {
        const px = h * 0.17;
        g.font = `600 ${px}px ${FONTS.mono}`;
        g.fillStyle = sign.light ? PALETTE.trimLight : accent;
        g.fillText(sign.card.kicker.toUpperCase(), left, top + px * 0.86, room);
        top += px * 1.25;
      }
      // The title: as tall as what is left, or as much smaller as the board's length asks.
      // (Measured once at one size: a line's width grows with its type, and canvas text is slow.)
      const tall = (y + h - pad - top) * 0.98;
      g.font = `700 ${tall}px ${FONTS.display}`;
      const wide = g.measureText(sign.card.title).width;
      const px = wide > room ? (tall * room) / wide : tall;
      if (px !== tall) g.font = `700 ${px}px ${FONTS.display}`;
      g.fillStyle = ink;
      g.fillText(sign.card.title, left, y + h - pad - px * 0.08, room);
    }
    cells.push({ u0: x / canvas.width, v0: 1 - (y + h) / canvas.height, u1: (x + w) / canvas.width, v1: 1 - y / canvas.height });
    y += h + GUTTER;
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return { texture, cells };
}

/**
 * Signs bolted on sideways: each board is turned a quarter, so what it says runs up the post
 * and is read with the head on one side. All of a place's signs are one painted mesh for the
 * posts and one textured mesh for the faces; each sign is solid.
 */
export function createSideSigns(ctx: GameContext, signs: readonly SideSign[], name = 'side-signs'): SideSigns {
  const group = new THREE.Group();
  group.name = name;
  const s = new Sculpt();
  const detail = ctx.quality.settings.detail;
  const atlas = printSigns(signs, detail >= 0.9 ? 1 : detail >= 0.6 ? 0.75 : 0.55);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const colliders: RAPIER.Collider[] = [];
  const matrix = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);

  signs.forEach((sign, i) => {
    const long = sign.long ?? 3;
    const short = sign.short ?? 1;
    const clear = sign.clear ?? 0.9;
    const ground = ctx.terrain.heightAt(sign.x, sign.z);
    const cy = clear + long / 2;
    turn.setFromAxisAngle(UP, sign.heading);
    matrix.compose(point.set(sign.x, ground, sign.z), turn, new THREE.Vector3(1, 1, 1));
    // A foot and a post beside the board (so both faces stay clear), two arms, the board, and
    // the bolts that hold it the wrong way round.
    const post = short / 2 + 0.2;
    s.push({ p: [sign.x, ground, sign.z], r: [0, sign.heading, 0] });
    s.box(0.5, 0.2, 0.5, RUBBER_DARK, { p: [post, 0.1, 0] });
    s.box(0.14, clear + long * 0.9, 0.14, C.trimLight, { p: [post, (clear + long * 0.9) / 2, 0] });
    for (const arm of [-0.3, 0.3]) s.box(0.3, 0.09, 0.09, C.trimLight, { p: [post - 0.14, cy + arm * long, 0] });
    s.box(short + 0.16, long + 0.16, 0.1, sign.light ? C.trim : C.hull, { p: [0, cy, 0] });
    for (const [bx, by] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      s.box(0.09, 0.09, 0.16, SIGNAL, { p: [bx * (short / 2 + 0.02), cy + by * (long / 2 + 0.02), 0] });
    }
    s.pop();

    const uv = atlas.cells[i];
    const face = (front: boolean): void => {
      const base = positions.length / 3;
      const side = front ? 1 : -1;
      const z = front ? -0.056 : 0.056;
      // Turned a quarter: the card's left edge is at the bottom, its top edge on the reader's left.
      const corners: readonly (readonly [number, number, number, number])[] = [
        [(side * short) / 2, -long / 2, uv.u0, uv.v1],
        [(-side * short) / 2, -long / 2, uv.u0, uv.v0],
        [(-side * short) / 2, long / 2, uv.u1, uv.v0],
        [(side * short) / 2, long / 2, uv.u1, uv.v1],
      ];
      normal.set(0, 0, -side).transformDirection(matrix);
      for (const [x, y, u, v] of corners) {
        point.set(x, cy + y, z).applyMatrix4(matrix);
        positions.push(point.x, point.y, point.z);
        normals.push(normal.x, normal.y, normal.z);
        uvs.push(u, v);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    face(true);
    if (sign.both) face(false);

    // One box for the board and its post: the post stands on the reader's left.
    const half = (short + 0.5) / 2;
    const shift = post + 0.1 - half;
    colliders.push(
      ctx.physics.addStatic(ctx.rapier.ColliderDesc.cuboid(half, (clear + long) / 2, 0.12), {
        position: { x: sign.x + Math.cos(sign.heading) * shift, y: ground + (clear + long) / 2, z: sign.z - Math.sin(sign.heading) * shift },
        rotation: turn,
      }),
    );
  });

  const posts = s.build();
  const faces = new THREE.BufferGeometry();
  faces.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  faces.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  faces.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  faces.setIndex(indices);
  const material = makeTextMaterial(atlas.texture, { transparent: false });
  const faceMesh = new THREE.Mesh(faces, material);
  faceMesh.name = `${name}-faces`;
  group.add(painted(posts), faceMesh);
  ctx.scene.add(group);

  return {
    object: group,
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      group.removeFromParent();
      posts.dispose();
      faces.dispose();
      material.dispose();
      atlas.texture.dispose();
    },
  };
}

/* ---------------------------------------------------------------- the hut */

/**
 * The station hut: a cabin that has tipped over to one side (+X as it stands) and been left
 * that way, one edge sunk in the ice, its windows still lit. Front towards -Z.
 */
export function makeTippedHut(opts: { width?: number; tilt?: number } = {}): THREE.Group {
  const W = opts.width ?? 5.2;
  const tilt = opts.tilt ?? 0.3;
  const H = 2.7;
  const D = 3.4;
  const s = new Sculpt();
  const l = new Sculpt();
  const sunk = Math.sin(tilt) * (W / 2) - 0.1;
  const tipped = { p: [0, sunk, 0] as const, r: [0, 0, -tilt] as const };
  s.push(tipped);
  s.box(W, H, D, C.hull, { p: [0, H / 2, 0] });
  s.box(W + 0.04, 0.3, D + 0.04, SIGNAL, { p: [0, H * 0.3, 0] });
  s.box(W + 0.36, 0.2, D + 0.36, RUBBER, { p: [0, H + 0.1, 0] });
  s.box(W * 0.5, 0.42, D * 0.5, C.shade, { p: [-W * 0.12, H + 0.41, 0] });
  s.cyl(0.05, 0.07, 1.6, 5, RUBBER_DARK, { p: [W * 0.34, H + 1, D * 0.2] });
  // The stilts it stood on: those of the low side went through the ice.
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(0.24, 1.8, 0.24, RUBBER, { p: [x * W * 0.42, -0.9, z * D * 0.36] });
  // Door and its step.
  s.box(1.05, 1.95, 0.1, RUBBER, { p: [W * 0.26, 0.98, -D / 2 - 0.04] });
  s.box(1.3, 0.14, 0.6, C.shade, { p: [W * 0.26, 0.07, -D / 2 - 0.34] });
  s.pop();
  l.push(tipped);
  for (const x of [-W * 0.3, -W * 0.02]) l.box(0.95, 0.72, 0.06, '#ffffff', { p: [x, H * 0.66, -D / 2 - 0.035] });
  l.box(0.5, 0.26, 0.06, '#ffffff', { p: [W * 0.26, 1.62, -D / 2 - 0.1] });
  l.box(0.06, 0.6, 0.95, '#ffffff', { p: [-W / 2 - 0.035, H * 0.66, 0] });
  l.pop();
  // Ice heaped against the low side, where it went in.
  s.box(1.5, 0.7, 1.7, ICE.light, { p: [W * 0.5, 0.2, D * 0.1], r: [0.1, 0.5, 0.2] });
  s.box(1.0, 0.5, 1.1, ICE.mid, { p: [W * 0.46, 0.15, -D * 0.4], r: [0, -0.3, 0.3] });
  s.box(0.8, 0.45, 0.9, ICE.pale, { p: [W * 0.58, 0.14, D * 0.55], r: [0.2, 0.2, 0] });
  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, WARM, 1.5));
  return asProp(group, 'tipped-hut', [{ shape: 'box', half: [W / 2 + 0.1, H / 2 + 0.15, D / 2 + 0.1], at: [Math.sin(tilt) * (H / 2), sunk + Math.cos(tilt) * (H / 2), 0], rot: [0, 0, -tilt] }], { owned: [body, glass] });
}

/* ----------------------------------------------------------- the plumb mast */

export interface PlumbMast {
  readonly object: THREE.Group;
  update(dt: number, elapsed: number): void;
}

/**
 * The tilt gauge: a mast that leans as everything here does (towards its front, -Z), with a
 * weight on a line from its tip. The line hangs straight down: the one upright thing in the
 * yard. The weight swings a little unless the visitor asked for stillness.
 */
export function makePlumbMast(opts: { height?: number; lean?: number; still?: boolean } = {}): PlumbMast {
  const L = opts.height ?? 8.5;
  const lean = opts.lean ?? 0.36;
  const tipY = 0.4 + Math.cos(lean) * L;
  const tipZ = -Math.sin(lean) * L;
  const s = new Sculpt();
  s.cyl(0.55, 0.75, 0.4, 8, RUBBER_DARK, { p: [0, 0.2, 0] });
  s.beam([0, 0.4, 0], [0, tipY, tipZ], 0.18, 0.18, C.hull);
  s.beam([0, 0.4, 0], [0, 0.4 + (tipY - 0.4) * 0.3, tipZ * 0.3], 0.26, 0.26, C.trimLight);
  // Rings of signal colour up the mast: a scale to read the lean against.
  for (const t of [0.4, 0.55, 0.7, 0.85]) s.box(0.24, 0.1, 0.24, SIGNAL, { p: [0, 0.4 + (tipY - 0.4) * t, tipZ * t], r: [-lean, 0, 0] });
  // The dial on the ground under the tip: where the weight would rest if the mast stood straight is marked too.
  s.cyl(0.9, 0.9, 0.04, 12, C.trim, { p: [0, 0.02, tipZ] });
  s.cyl(0.14, 0.14, 0.06, 8, SIGNAL, { p: [0, 0.03, tipZ] });
  const body = s.build();
  const w = new Sculpt();
  const line = tipY - 1.0;
  w.box(0.025, line, 0.025, RUBBER_DARK, { p: [0, -line / 2, 0] });
  w.cyl(0.2, 0.05, 0.5, 8, C.foil, { p: [0, -line - 0.2, 0] });
  w.cyl(0.08, 0.2, 0.12, 8, C.trim, { p: [0, -line + 0.1, 0] });
  const weightGeometry = w.build();
  const weight = keepLive(painted(weightGeometry));
  weight.position.set(0, tipY, tipZ);
  const l = new Sculpt();
  l.ball(0.16, 6, 4, '#ffffff', { p: [0, tipY + 0.12, tipZ] });
  const lampGeometry = l.build();
  const group = new THREE.Group();
  group.add(painted(body), weight, lit(lampGeometry, MINT, 1.8));
  asProp(
    group,
    'plumb-mast',
    [
      { shape: 'cylinder', halfHeight: 0.25, radius: 0.75, at: [0, 0.25, 0] },
      { shape: 'box', half: [0.13, L / 2, 0.13], at: [0, 0.4 + (tipY - 0.4) / 2, tipZ / 2], rot: [-lean, 0, 0] },
    ],
    { owned: [body, weightGeometry, lampGeometry] },
  );
  const still = opts.still ?? false;
  return {
    object: group,
    update(_dt, elapsed) {
      if (still) return;
      weight.rotation.x = Math.sin(elapsed * 0.9) * 0.035;
      weight.rotation.z = Math.sin(elapsed * 0.63 + 1.1) * 0.025;
    },
  };
}

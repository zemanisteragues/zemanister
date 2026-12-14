/**
 * The park's landmark: a tall striped mast with strings of pennants running down to a ring of
 * posts, like the skeleton of a big top. Its lamps are one self-lit mesh that flares up
 * whenever something in the park is worth celebrating.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow } from '../../materials';
import type { ColliderSpec, PropMeta } from '../../props';
import { disposable, keepLive } from './batch';
import { Sculpt, type V3 } from './sculpt';

export interface PennantMast {
  object: THREE.Group;
  /** Height of the lamp on top, metres. */
  readonly height: number;
  /** Flare the lamps for a moment. */
  celebrate(): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export interface PennantMastOptions {
  /** The kit's shared paint material. */
  paint: THREE.Material;
  color: string;
  /** Height of the lamp on top. Default 16.5. */
  height?: number;
  /** Radius of the ring of posts. Default 9. */
  reach?: number;
  /** Bearings of the posts the pennant strings run to: radians from the mast's front (-Z), positive to its right. */
  posts: readonly number[];
  /** Height of the posts; pennants hang about a metre lower. Default 4.8. */
  postHeight?: number;
  detail: number;
  reducedMotion: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);
const _along = new THREE.Vector3();
/** Radius of the three-sided bar a pennant string is drawn with below full detail: as wide across as the square one's four centimetres. */
const STRAND = 0.026;

function haloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.22, 'rgba(255,255,255,0.5)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

export function makePennantMast(opts: PennantMastOptions): PennantMast {
  const H = opts.height ?? 16.5;
  const reach = opts.reach ?? 9;
  const postH = opts.postHeight ?? 4.8;
  const color = opts.color;
  const rich = opts.detail >= 0.6;
  const full = opts.detail >= 0.9;
  const sides = rich ? 8 : 6;

  const s = new Sculpt();
  const lamps = new Sculpt();

  /**
   * One step of a pennant string, four centimetres thick. At full detail a square bar, as it
   * always was. Below it a three-sided bar with no ends (each end lies inside the next step,
   * the hub or the post's lamp): six triangles for twelve, and the four strings were 1,248 of
   * the mast's triangles at medium detail, drawn again in the shadow pass. Reckoned, not driven.
   */
  const strand = (a: V3, b: V3): void => {
    if (full) {
      s.beam(a, b, 0.04, 0.04, PALETTE.trim);
      return;
    }
    _along.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const length = _along.length();
    if (length < 1e-5) return;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _along.divideScalar(length));
    s.cyl(STRAND, STRAND, length, 3, PALETTE.trim, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q }, true);
  };

  // Plinth.
  s.cyl(2.0, 2.25, 0.5, 8, PALETTE.trim, { p: [0, 0.25, 0] });
  s.cyl(1.55, 1.75, 0.34, 8, PALETTE.hull, { p: [0, 0.67, 0] });
  s.cyl(1.6, 1.6, 0.1, 8, color, { p: [0, 0.9, 0] });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    lamps.box(0.36, 0.1, 0.06, '#ffffff', { p: [Math.sin(a) * 2.14, 0.32, Math.cos(a) * 2.14], r: [0, a, 0] });
  }

  // Shaft: tapering bands in the zone colour and hull white.
  const y0 = 0.84;
  const yTop = H - 1.7;
  const bands = 9;
  const bandH = (yTop - y0) / bands;
  const radiusAt = (y: number): number => 0.56 - 0.28 * ((y - y0) / (yTop - y0));
  for (let i = 0; i < bands; i++) {
    const ya = y0 + i * bandH;
    s.cyl(radiusAt(ya + bandH), radiusAt(ya), bandH, sides, i % 2 === 0 ? color : PALETTE.hull, { p: [0, ya + bandH / 2, 0] });
  }

  // Lamp gallery two thirds of the way up.
  const yGallery = y0 + bandH * 6;
  s.cyl(1.05, 0.7, 0.28, sides, PALETTE.trim, { p: [0, yGallery, 0] });
  s.cyl(1.12, 1.12, 0.08, sides, PALETTE.hull, { p: [0, yGallery + 0.18, 0] });
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    lamps.box(0.3, 0.16, 0.08, '#ffffff', { p: [Math.sin(a) * 0.98, yGallery - 0.02, Math.cos(a) * 0.98], r: [0, a, 0] });
  }

  // Head: the hub the strings are tied to, a spire and the lamp.
  const yHub = yTop + 0.1;
  s.cyl(0.62, 0.4, 0.3, sides, PALETTE.trim, { p: [0, yHub, 0] });
  s.cyl(0.66, 0.66, 0.08, sides, color, { p: [0, yHub + 0.19, 0] });
  s.cyl(0.07, 0.16, 1.0, 6, PALETTE.trimLight, { p: [0, yHub + 0.7, 0] });
  const lampY = H - 0.3;
  const lampGeometry = new THREE.OctahedronGeometry(0.46, 0);
  lampGeometry.scale(1, 1.3, 1);
  lamps.add(lampGeometry, '#ffffff', { p: [0, lampY, 0] });

  const colliders: ColliderSpec[] = [
    { shape: 'cylinder', halfHeight: 0.42, radius: 2.15, at: [0, 0.42, 0] },
    // Kept under 0.4 m so the chase camera treats it as a pole and does not lunge past it.
    { shape: 'cylinder', halfHeight: (yTop - 0.8) / 2, radius: 0.39, at: [0, 0.8 + (yTop - 0.8) / 2, 0] },
  ];
  // Pennant strings down to the posts.
  const cloth = [color, PALETTE.hull, PALETTE.accent2, PALETTE.accent3, color, PALETTE.hull, PALETTE.accent];
  const flags = rich ? 13 : 8;
  const steps = flags * 2;
  opts.posts.forEach((bearing, line) => {
    const px = Math.sin(bearing) * reach;
    const pz = -Math.cos(bearing) * reach;
    // Post.
    s.box(0.5, 0.2, 0.5, PALETTE.trim, { p: [px, 0.1, pz] });
    s.cyl(0.06, 0.09, postH - 0.2, 6, PALETTE.hull, { p: [px, 0.2 + (postH - 0.2) / 2, pz] });
    s.cyl(0.12, 0.12, 0.12, 6, color, { p: [px, 1.2, pz] });
    lamps.ball(0.15, 6, 4, '#ffffff', { p: [px, postH + 0.1, pz] });
    colliders.push(
      { shape: 'cylinder', halfHeight: postH / 2, radius: 0.1, at: [px, postH / 2, pz] },
      { shape: 'box', half: [0.25, 0.1, 0.25], at: [px, 0.1, pz] },
    );

    const ax = Math.sin(bearing) * 0.5;
    const az = -Math.cos(bearing) * 0.5;
    const sag = 1.5;
    const point = (t: number): V3 => [ax + (px - ax) * t, yHub + (postH - yHub) * t - sag * 4 * t * (1 - t), az + (pz - az) * t];
    for (let i = 0; i < steps; i++) strand(point(i / steps), point((i + 1) / steps));
    for (let i = 0; i < flags; i++) {
      const t = (i + 0.5) / flags;
      // Pennants are 0.6 m across the top whatever the length of the string.
      const half = 0.3 / Math.hypot(px - ax, pz - az, yHub - postH);
      const a = point(t - half);
      const b = point(t + half);
      const drop = 0.82;
      s.tri(a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - drop, (a[2] + b[2]) / 2], cloth[(i + line * 2) % cloth.length], true);
    }
  });

  const group = new THREE.Group();
  group.name = 'pennant-mast';
  group.userData.prop = { kind: 'pennant-mast', colliders, owned: [] } satisfies PropMeta;

  const body = disposable(new THREE.Mesh(s.build(), opts.paint));
  body.castShadow = true;
  body.receiveShadow = true;

  const tint = new THREE.Color(color);
  const lampMaterial = glow(color, 1).clone();
  const lampMesh = keepLive(new THREE.Mesh(lamps.build(), lampMaterial));
  const haloMap = haloTexture();
  const haloMaterial = new THREE.SpriteMaterial({
    map: haloMap,
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const halo = new THREE.Sprite(haloMaterial);
  halo.position.y = lampY;
  group.add(body, lampMesh, halo);

  let flare = 0;
  const gain = opts.reducedMotion ? 0.35 : 1;
  const apply = (pulse: number): void => {
    lampMaterial.color.copy(tint).multiplyScalar(1.7 + 0.3 * pulse + 2.4 * gain * flare);
    haloMaterial.opacity = 0.34 + 0.1 * pulse + 0.5 * gain * flare;
    halo.scale.setScalar(4.2 + 0.5 * pulse + 3.5 * gain * flare);
  };
  apply(0.5);

  return {
    object: group,
    height: lampY,
    celebrate() {
      flare = 1;
    },
    update(dt, elapsed) {
      flare = Math.max(0, flare - dt / 1.8);
      if (opts.reducedMotion) {
        apply(0.5);
        return;
      }
      // A slow breath, with a fast flicker on top while the flare lasts.
      apply(0.5 + 0.5 * Math.sin(elapsed * 1.5) + flare * 0.6 * Math.sin(elapsed * 21));
    },
    dispose() {
      lampMesh.geometry.dispose();
      lampMaterial.dispose();
      haloMaterial.dispose();
      haloMap.dispose();
    },
  };
}

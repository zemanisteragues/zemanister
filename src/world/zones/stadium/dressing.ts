/**
 * Match-day dressing: the four floodlight masts (the stadium's landmark), the dugouts either
 * side of the players' entrance, the trophy on its podium and the corner flags.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import type { BreakableHandle } from '../../../types';
import { glow } from '../../materials';
import { Sculpt, paintMaterial } from '../../props';
import { makeLabel } from '../../text';
import type { Builder } from './build';
import { STAND, type Seat } from './crowd';
import { BOARD, GAPS, PITCH, worldX, worldZ } from './frame';

/* ------------------------------------------------------------ floodlights */

export const MAST_HEIGHT = 15;
/** How far in front of the shaft the lamp bank hangs: far enough that its tipped lower edge clears it. */
const HEAD_REACH = 1.05;
/** Two behind the stand's ends, two out wide on the near side, clear of every way in. */
export const MASTS: readonly (readonly [number, number])[] = [
  [-28.5, -20.5],
  [28.5, -20.5],
  [-29.5, 21.5],
  [29.5, 21.5],
];

function haloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.3, 'rgba(255,255,255,0.4)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

export function buildFloodlights(b: Builder): void {
  const H = MAST_HEIGHT;
  const tilt = -0.44;
  const flare = b.rich
    ? b.own(
        new THREE.SpriteMaterial({
          map: b.own(haloTexture()),
          color: PALETTE.turf,
          opacity: 0.5,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      )
    : null;
  for (const [x, z] of MASTS) {
    // The lamps look at the centre spot.
    const yaw = Math.atan2(x, z);
    for (const part of [b.body, b.lamps]) part.push({ p: [x, 0, z], r: [0, yaw, 0] });
    const s = b.body;
    s.box(1.7, 0.5, 1.7, PALETTE.trim, { p: [0, 0.25, 0] });
    s.box(1.2, 0.3, 1.2, PALETTE.hull, { p: [0, 0.65, 0] });
    const shaft = H - 1.2;
    const radius = (y: number): number => 0.42 - 0.2 * ((y - 0.8) / shaft);
    s.cyl(radius(H - 0.4), radius(0.8), shaft, 8, PALETTE.hull, { p: [0, 0.8 + shaft / 2, 0] });
    s.cyl(radius(2.2) + 0.05, radius(1.7) + 0.05, 0.5, 8, PALETTE.turf, { p: [0, 1.95, 0] });
    for (const y of [5.4, 8.8, 12]) s.cyl(radius(y) + 0.05, radius(y) + 0.05, 0.18, 8, PALETTE.trim, { p: [0, y, 0] });
    s.cyl(0.95, 0.95, 0.1, 8, PALETTE.trim, { p: [0, H - 2.3, 0] });
    s.cyl(1, 1, 0.5, 8, PALETTE.trimLight, { p: [0, H - 2, 0] }, true);
    // The lamp bank, tipped down at the pitch and held out in front of the shaft on an arm.
    s.box(0.4, 0.4, 0.8, PALETTE.trimLight, { p: [0, H - 0.55, -0.25] });
    for (const part of [b.body, b.lamps]) part.push({ p: [0, H + 0.1, -HEAD_REACH], r: [tilt, 0, 0] });
    s.box(4.9, 3, 0.36, PALETTE.trim, { p: [0, 0, 0.1] });
    s.box(5.1, 0.2, 0.62, PALETTE.hull, { p: [0, 1.55, 0] });
    s.box(5.1, 0.2, 0.62, PALETTE.hull, { p: [0, -1.55, 0] });
    for (const e of [-1, 1]) s.box(0.2, 3.3, 0.62, PALETTE.hull, { p: [e * 2.55, 0, 0] });
    for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) b.lamps.box(0.94, 0.72, 0.08, '#ffffff', { p: [(c - 1.5) * 1.14, (r - 1) * 0.92, -0.1] });
    for (const part of [b.body, b.lamps]) part.pop().pop();

    b.post(x, z, H, 0.45);
    b.solid(x, 0.4, z, 0.85, 0.4, 0.85, { yaw });
    if (flare) {
      const sprite = new THREE.Sprite(flare);
      sprite.position.set(x - Math.sin(yaw) * (HEAD_REACH + 0.2), H + 0.1, z - Math.cos(yaw) * (HEAD_REACH + 0.2));
      sprite.scale.setScalar(9);
      b.root.add(sprite);
    }
  }

}

/* ---------------------------------------------------------------- dugouts */

/** Each one runs from a post of the players' entrance outwards: no pocket between the two to wedge in. */
const DUGOUT = { inner: GAPS.entrance[1] + 0.3, width: 7.4, depth: 2.3, height: 2.1 } as const;

/** Builds both dugouts and returns the seats on their benches (for the substitutes). */
export function buildDugouts(b: Builder): Seat[] {
  const seats: Seat[] = [];
  const s = b.body;
  const { width: w, depth, height: h } = DUGOUT;
  const X = DUGOUT.inner + w / 2;
  const z0 = PITCH.boardZ + BOARD.thick / 2 + 0.06;
  const z1 = z0 + depth;
  const zc = (z0 + z1) / 2;
  const names = ['HOME', 'VISITORS'];
  [-1, 1].forEach((e, i) => {
    const x = e * X;
    s.box(w - 0.2, 0.1, depth - 0.2, PALETTE.trim, { p: [x, 0.05, zc] });
    s.box(w, h, 0.18, PALETTE.hull, { p: [x, h / 2, z1 - 0.09] });
    for (const end of [-1, 1]) s.box(0.18, h, depth, PALETTE.hull, { p: [x + (end * w) / 2, h / 2, zc] });
    s.box(w + 0.5, 0.14, depth + 0.6, PALETTE.trim, { p: [x, h + 0.12, zc - 0.12], r: [0.1, 0, 0] });
    s.box(w - 0.9, 0.42, 0.55, PALETTE.trimLight, { p: [x, 0.31, z1 - 0.6] });
    s.box(w + 0.04, 0.3, 0.04, PALETTE.turf, { p: [x, h - 0.4, z1 + 0.01] });
    b.lamps.box(w - 0.5, 0.06, 0.06, '#ffffff', { p: [x, h - 0.12, z0 + 0.06] });
    b.solid(x, (h + 0.2) / 2, zc, w / 2 + 0.1, (h + 0.2) / 2, depth / 2 + 0.1);
    for (const k of [-2.2, -0.7, 0.8, 2.3]) seats.push({ x: x + k, y: 0.52, z: z1 - 0.6, heading: 0 });

    // The name on the back, towards whoever drives in.
    const label = b.own(makeLabel(names[i], { height: 0.5, weight: 700, plate: true, letterSpacing: 0.12, fontSize: 80 }));
    label.object.position.set(x, 1.0, z1 + 0.012);
    label.object.rotation.y = Math.PI;
    b.root.add(label.object);
  });
  return seats;
}

/* ----------------------------------------------------------------- trophy */

/** The cup on the podium in front of the stand. */
export function buildTrophy(b: Builder): void {
  const s = b.body;
  const z = STAND.front - STAND.podiumHalf;
  const y0 = STAND.podiumHeight + 0.14;
  const gold = PALETTE.foil;
  s.push({ p: [0, y0, z] });
  s.cyl(0.62, 0.74, 0.3, 8, PALETTE.trim, { p: [0, 0.15, 0] });
  s.cyl(0.44, 0.52, 0.16, 8, gold, { p: [0, 0.38, 0] });
  s.cyl(0.1, 0.2, 0.5, 8, gold, { p: [0, 0.7, 0] });
  s.cyl(0.2, 0.2, 0.08, 8, PALETTE.trim, { p: [0, 0.82, 0] });
  s.lathe([[0.12, 0.92], [0.46, 1.2], [0.64, 1.7], [0.7, 2.05]], 10, gold);
  s.cyl(0.74, 0.74, 0.07, 10, PALETTE.accent3, { p: [0, 2.06, 0] });
  for (const e of [-1, 1]) s.torus(0.27, 0.05, 5, 10, gold, { p: [e * 0.82, 1.62, 0] });
  s.pop();
  // Something bright in the cup, so it catches the eye from across the pitch.
  const orb = b.own(new THREE.IcosahedronGeometry(0.34, 0));
  const light = new THREE.Mesh(orb, glow(PALETTE.accent3, 1.7));
  light.name = 'stadium-trophy-light';
  light.position.set(0, y0 + 2.42, z);
  b.root.add(light);
}

/* ------------------------------------------------------------ corner flags */

export interface CornerFlags {
  /** @param x Rover position in the stadium frame; the flags lean out of its way. */
  update(dt: number, x: number, z: number): void;
  /** One per corner: a flag run down at speed is knocked out of the ground. */
  readonly handles: readonly BreakableHandle[];
  dispose(): void;
}

const FLAG_REACH = 2.3;
const FLAG_HEIGHT = 2.3;
/** Height above its foot of the middle of a flag that has been knocked out: where its falling body has its origin. */
const FLAG_MIDDLE = 1.2;

/**
 * Corner flags on sprung poles. They have no collider (a rigid pole a metre from the boards is
 * exactly the kind of gap a rover wedges in); they fold away from a rover that noses past, and
 * one that is run down at speed is knocked clean out of the ground: it flies off as a loose
 * pole, costs the rover next to nothing, and is planted again later (and before every shot of
 * a shoot-out).
 */
export function makeCornerFlags(b: Builder): CornerFlags {
  const s = new Sculpt();
  s.cyl(0.035, 0.05, 2.3, 6, PALETTE.hull, { p: [0, 1.15, 0] });
  s.cyl(0.11, 0.13, 0.08, 6, PALETTE.trim, { p: [0, 0.04, 0] });
  s.prism([[0, 0], [0.78, 0.24], [0, 0.48]], 0.03, PALETTE.accent, { p: [0.04, 1.8, 0] });
  const geometry = s.build();
  const mesh = new THREE.InstancedMesh(geometry, paintMaterial(), 4);
  mesh.name = 'stadium-corner-flags';
  mesh.castShadow = true;

  const corners: { x: number; z: number; yaw: number; tiltX: number; tiltZ: number }[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) corners.push({ x: sx * PITCH.halfLength, z: sz * PITCH.halfWidth, yaw: sx === 1 ? 0 : Math.PI, tiltX: 0, tiltZ: 0 });
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const write = (i: number): void => {
    const c = corners[i];
    const lean = Math.hypot(c.tiltX, c.tiltZ);
    turn.setFromAxisAngle(up, c.yaw);
    if (lean > 1e-4) q.setFromAxisAngle(axis.set(c.tiltZ / lean, 0, -c.tiltX / lean), lean).multiply(turn);
    else q.copy(turn);
    mesh.setMatrixAt(i, m.compose(p.set(c.x, 0, c.z), q, one));
  };
  for (let i = 0; i < 4; i++) write(i);
  mesh.computeBoundingSphere();
  b.root.add(mesh);

  // Knocked out: the instance is hidden and a copy of the flag, standing as that one leant, is
  // handed to the breakables service to fall.
  const ctx = b.ctx;
  const paint = paintMaterial();
  const down = [false, false, false, false];
  const rootTurn = new THREE.Quaternion();
  const handles = corners.map((c, i) =>
    ctx.breakables.add({
      // A sprung plastic pole, not a steel post: it goes with a pop and a few chips, like a cone.
      kind: 'cone',
      position: { x: worldX(c.x, c.z), y: 0, z: worldZ(c.x, c.z) },
      radius: 0.12,
      height: FLAG_HEIGHT,
      // Nothing solid stands for it: slower than this the rover only folds it over.
      colliders: [],
      speed: 5,
      carry: 0.97,
      shatter() {
        down[i] = true;
        // `q` as `write` left it for this corner: the lean the flag has at this moment.
        write(i);
        b.root.updateWorldMatrix(true, false);
        b.root.getWorldQuaternion(rootTurn);
        const holder = new THREE.Group();
        holder.name = 'corner-flag-falling';
        holder.quaternion.copy(rootTurn).multiply(q);
        holder.position.set(0, FLAG_MIDDLE, 0).applyQuaternion(holder.quaternion);
        holder.position.x += worldX(c.x, c.z);
        holder.position.z += worldZ(c.x, c.z);
        const copy = new THREE.Mesh(geometry, paint);
        copy.castShadow = true;
        copy.position.y = -FLAG_MIDDLE;
        holder.add(copy);
        mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        mesh.instanceMatrix.needsUpdate = true;
        const R = ctx.rapier;
        return [
          {
            object: holder,
            // The pole, and the pennant as a thin slab: it lands on its flat and stops the pole rolling.
            colliders: [
              R.ColliderDesc.cuboid(0.04, FLAG_HEIGHT / 2 - 0.05, 0.04).setTranslation(0, FLAG_HEIGHT / 2 - FLAG_MIDDLE, 0),
              R.ColliderDesc.cuboid(0.38, 0.23, 0.02).setTranslation(0.43, 2.04 - FLAG_MIDDLE, 0),
            ],
            mass: 3,
            impact: 'soft',
          },
        ];
      },
      restore() {
        down[i] = false;
        c.tiltX = c.tiltZ = 0;
        write(i);
        mesh.instanceMatrix.needsUpdate = true;
      },
    }),
  );

  return {
    handles,
    update(dt, x, z) {
      const k = 1 - Math.exp(-dt * 10);
      let changed = false;
      for (let i = 0; i < 4; i++) {
        if (down[i]) continue;
        const c = corners[i];
        const dx = c.x - x;
        const dz = c.z - z;
        const d = Math.hypot(dx, dz);
        // Lean directly away from the rover, further the closer it is.
        const lean = d < FLAG_REACH && d > 1e-3 ? (1 - d / FLAG_REACH) * 1.25 : 0;
        const tx = lean > 0 ? (dx / d) * lean : 0;
        const tz = lean > 0 ? (dz / d) * lean : 0;
        if (Math.abs(tx - c.tiltX) + Math.abs(tz - c.tiltZ) < 1e-3) continue;
        c.tiltX += (tx - c.tiltX) * k;
        c.tiltZ += (tz - c.tiltZ) * k;
        write(i);
        changed = true;
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const handle of handles) handle.remove();
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
    },
  };
}

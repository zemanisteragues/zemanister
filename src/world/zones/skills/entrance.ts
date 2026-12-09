/**
 * Entrance pieces of the Crystal Field: the name sign and the crystal gateposts.
 *
 * The usual gateway arch would put its header between an arriving visitor and the monolith, so
 * this zone marks its entrance with things that leave the middle of the view open: a pair of
 * tall crystals flanking the road and a low name slab beside it, the header of the kit's
 * gateway set down on the ground, with crystals that have since grown up through one end.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import type { ColliderSpec } from '../../props';
import { addPlate, type AtlasRegion, type PlateText, type TextAtlas } from './atlas';
import type { MeshBuilder } from './build';
import { addCrust, addCrystal, addPool, addRock, crystalCollider, leanQuaternion, type CrystalLayers, type CrystalPlacement, type Layers } from './parts';

export interface SignInput {
  layers: Layers;
  crystals: CrystalLayers;
  plates: MeshBuilder;
  atlas: TextAtlas;
  name: AtlasRegion;
  sub: AtlasRegion | null;
  color: string;
  rand: () => number;
}

export const SIGN_WIDTH = 5.2;
/** Where the gatepost crystal on the sign's side stands, in the sign's local space: [x, z]. */
export const SIGN_POST: readonly [number, number] = [-(SIGN_WIDTH / 2 + 1.25), 0.15];

/**
 * Build the name sign in the frame the builders are set to (front towards -Z). Returns its
 * colliders in that same local space.
 */
export function addSign(input: SignInput): ColliderSpec[] {
  const { layers, color, rand } = input;
  const { painted, lines } = layers;
  const colliders: ColliderSpec[] = [];
  const W = SIGN_WIDTH;
  const H = 1.5;
  const D = 0.46;
  const lift = 0.44;
  const cy = lift + H / 2;

  for (const sx of [-1, 1]) {
    painted.box(0.7, lift, 1.1, PALETTE.trim, { p: [sx * 1.75, lift / 2, 0] });
    painted.box(0.5, 0.07, 1.2, PALETTE.hullShade, { p: [sx * 1.75, 0.035, 0] });
  }
  painted.box(W, H, D, PALETTE.hull, { p: [0, cy, 0] });
  painted.box(W + 0.08, 0.15, D + 0.12, PALETTE.trim, { p: [0, lift + 0.075, 0] });
  painted.box(W + 0.08, 0.15, D + 0.12, PALETTE.trim, { p: [0, lift + H - 0.075, 0] });
  for (const sx of [-1, 1]) {
    painted.box(0.14, H - 0.3, D + 0.05, color, { p: [sx * (W / 2 - 0.19), cy, 0] });
    lines.box(0.26, 0.09, 0.26, color, { p: [sx * (W / 2 - 0.4), lift + H + 0.045, 0] }, 1.7);
  }
  for (const face of [-1, 1]) lines.box(W - 1.6, 0.05, 0.05, color, { p: [0, lift - 0.045, face * (D / 2 - 0.03)] }, 1.7);

  // The name, on a dark panel that runs right through the slab so both faces carry it.
  const panelWidth = W - 0.86;
  const panelHeight = H - 0.44;
  const room = panelWidth - 0.5;
  const nameHeight = input.sub ? 0.6 : 0.7;
  const nameFit = Math.min(1, room / (nameHeight * input.name.aspect));
  const texts: PlateText[] = [{ region: input.name, height: nameHeight * nameFit, y: input.sub ? 0.15 : 0 }];
  if (input.sub) {
    const subHeight = 0.27;
    texts.push({ region: input.sub, height: subHeight * Math.min(1, room / (subHeight * input.sub.aspect)), y: -0.33 });
  }
  addPlate(input.plates, input.atlas, texts, { at: [0, cy, 0], width: panelWidth, height: panelHeight, chamfer: 0.12, thickness: D + 0.08 });
  colliders.push({ shape: 'box', half: [W / 2 + 0.05, (lift + H) / 2, D / 2 + 0.08], at: [0, (lift + H) / 2, 0] });

  // Small crystals that came up against the reader's right-hand end (local -X); the tall
  // gatepost crystal stands just beyond them (see SIGN_POST).
  const end = -(W / 2 + 0.2);
  const cluster: CrystalPlacement[] = [
    { at: [end + 0.3, 0, -0.62], radius: 0.25, height: 1.55, q: leanQuaternion(-0.06, -0.3, rand() * 3), sink: 0.2 },
    { at: [end - 0.25, 0, -0.3], radius: 0.2, height: 1.05, q: leanQuaternion(0.3, -0.25, rand() * 3), sink: 0.2 },
    { at: [end + 0.2, 0, 0.6], radius: 0.23, height: 1.3, q: leanQuaternion(-0.12, 0.34, rand() * 3), sink: 0.2 },
  ];
  for (const crystal of cluster) {
    addCrystal(input.crystals, crystal);
    colliders.push(crystalCollider(crystal));
  }
  addRock(painted, colliders, 8, [end + 0.05, 0, -1.1], rand() * 6, 0.4);
  addRock(painted, null, 5, [end - 0.2, 0, 1.0], rand() * 6, 0.26);
  return colliders;
}

const _q = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);

/**
 * A tall crystal with two smaller ones at its foot, standing guard beside a road. Built in the
 * builders' current frame at (x, z); `turn` spins the group.
 */
export function addGatepost(layers: Layers, crystals: CrystalLayers, colliders: ColliderSpec[], rand: () => number, x: number, z: number, color: string, height: number, turn: number): void {
  const k = height / 4.6;
  const place = (dx: number, dz: number): [number, number, number] => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    return [x + (dx * c + dz * s) * k, 0, z + (-dx * s + dz * c) * k];
  };
  addCrust(layers.painted, [x, 0.02, z], 1.9 * k, 1.9 * k, rand);
  addPool(layers.fx, [x, 0.045, z], 4.6 * k, color, 0.7);
  const spin = _q.setFromAxisAngle(Y, turn).clone();
  const posts: CrystalPlacement[] = [
    { at: place(0, 0), radius: 0.6 * k, height, tip: [0.22, -0.1], q: spin.clone().multiply(leanQuaternion(0.03, 0.02, rand() * 3)), sink: 0.25 },
    { at: place(0.72, 0.3), radius: 0.36 * k, height: height * 0.52, q: spin.clone().multiply(leanQuaternion(-0.3, 0.1, rand() * 3)), sink: 0.25 },
    { at: place(-0.55, -0.5), radius: 0.3 * k, height: height * 0.34, q: spin.clone().multiply(leanQuaternion(0.36, -0.22, rand() * 3)), sink: 0.25 },
  ];
  for (const crystal of posts) {
    addCrystal(crystals, crystal);
    colliders.push(crystalCollider(crystal, 0.04));
  }
  const stones: [number, number, number][] = [[-0.95, 0.55, 0.62], [0.3, -1.0, 0.5], [1.15, -0.35, 0.42], [-0.2, 1.05, 0.36]];
  stones.forEach(([dx, dz, scale], i) => addRock(layers.painted, scale > 0.4 ? colliders : null, i + 2, place(dx, dz), rand() * 6, scale * k));
}

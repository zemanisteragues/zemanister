/**
 * The two service yards in the southern corners of Hangar Row, either side of the gate: a fuel
 * farm to the west and a power yard to the east. They are what the row runs on, they frame the
 * gate for someone driving up from the landing pad, and they keep the corners from being bare.
 *
 * The big pieces (a storage tank, a solar array) are kit props placed by the zone; everything
 * here is the hard standing, pipework and lighting around them, sculpted into the shared meshes.
 * Local frame: front (-Z) faces the plaza.
 */
import { C } from './tones';
import { HALF_PI, drum } from './sculpt';
import type { Stage } from './sculpt';

/** Where the kit props of each yard go, in the yard's local frame: [x, z]. */
export const YARD = {
  tank: [-1.9, 0.7],
  barrel: [-0.3, -2.7],
  solar: [0.3, 1],
} as const;

function hardStanding(stage: Stage, width: number, depth: number): void {
  const { paint: s } = stage;
  s.box(width, 0.06, depth, C.floor, { p: [0, 0.03, 0] });
  const tiles = Math.round(width / 0.8);
  const tile = width / tiles;
  for (let i = 0; i < tiles; i++) {
    s.box(tile, 0.07, 0.4, i % 2 === 0 ? C.teal : C.trim, { p: [-width / 2 + (i + 0.5) * tile, 0.035, -depth / 2 + 0.2] });
  }
}

/**
 * The work light of a yard: a slim mast with its lamp held out on an arm. Heights are above the
 * yard's ground; `head` is where the lamp housing hangs from the mast, in the yard's frame.
 */
export const WORK_LIGHT = { height: 5.4, foot: 0.24, top: 5.76, head: [0.95, 5.7, -0.55], headHalf: [0.35, 0.06, 0.22] } as const;

/** One work light as built: enough to cut it out of the merged meshes when the rover knocks it down. */
export interface WorkLight {
  /** Foot of the mast in the yard's frame. */
  x: number;
  z: number;
  /** Which way along the yard's X the lamp arm reaches: +1 or -1. */
  lean: number;
  /** Its collider's place in `stage.solids`. */
  solid: number;
}

/** A work light on a mast: glow only, like every lamp in the outpost. */
function lightMast(stage: Stage, x: number, z: number, lean: number): WorkLight {
  const { paint: s, glow: g } = stage;
  const { height: H, foot, head } = WORK_LIGHT;
  s.box(0.5, foot, 0.5, C.trim, { p: [x, foot / 2, z] });
  s.cyl(0.07, 0.1, H - foot, 6, C.trimLight, { p: [x, foot + (H - foot) / 2, z] });
  s.cyl(0.12, 0.12, 0.14, 6, C.teal, { p: [x, 1.3, z] });
  s.beam([x, H - 0.1, z], [x + lean * 0.9, H + 0.25, z - 0.5], 0.08, 0.08, C.trimLight);
  s.box(0.7, 0.12, 0.44, C.trim, { p: [x + lean * head[0], head[1], z + head[2]] });
  g.gain = 1.9;
  g.box(0.56, 0.05, 0.32, C.yellow, { p: [x + lean * head[0], head[1] - 0.08, z + head[2]] });
  g.gain = 1;
  return { x, z, lean, solid: drum(stage, [x, H / 2, z], H / 2, 0.13) };
}

/** West yard: a horizontal tank on saddles piped to a pump skid, beside the kit's storage tank. Returns its work light. */
export function buildFuelFarm(stage: Stage): WorkLight {
  const { paint: s, glow: g, solids } = stage;
  hardStanding(stage, 8, 6);

  // Horizontal tank, lying across the yard.
  const tx = 1.75;
  const tz = 0.9;
  const ty = 1.5;
  const lie = [0, 0, HALF_PI] as const;
  s.cyl(1, 1, 2.9, 10, C.hull, { p: [tx, ty, tz], r: lie });
  for (const end of [-1, 1]) {
    s.cyl(end === 1 ? 0.6 : 1, end === 1 ? 1 : 0.6, 0.4, 10, C.shade, { p: [tx + end * 1.65, ty, tz], r: lie });
    s.cyl(1.05, 1.05, 0.14, 10, C.trim, { p: [tx + end * 1.38, ty, tz], r: lie });
    s.box(0.5, ty - 0.5, 1.9, C.trim, { p: [tx + end * 0.85, (ty - 0.5) / 2, tz] });
  }
  s.cyl(1.03, 1.03, 0.5, 10, C.teal, { p: [tx - 0.4, ty, tz], r: lie });
  s.cyl(0.22, 0.26, 0.24, 6, C.trim, { p: [tx + 0.5, ty + 1.08, tz] });
  solids.push({ kind: 'hull', points: s.corners(3.7, 2.5, 2, { p: [tx, 1.25, tz] }) });

  // Pump skid in front, with a valve wheel and a lit gauge.
  const px = 1.5;
  const pz = -1.5;
  s.box(1.5, 0.16, 1, C.trim, { p: [px, 0.08, pz] });
  s.box(1.1, 0.8, 0.7, C.hull, { p: [px - 0.1, 0.56, pz] });
  s.box(1.16, 0.08, 0.76, C.trim, { p: [px - 0.1, 1, pz] });
  s.cyl(0.2, 0.2, 0.5, 8, C.foil, { p: [px + 0.55, 0.5, pz], r: [HALF_PI, 0, 0] });
  s.torus(0.2, 0.04, 4, 8, C.orange, { p: [px - 0.3, 0.62, pz - 0.44] });
  s.cyl(0.03, 0.03, 0.12, 4, C.trim, { p: [px - 0.3, 0.62, pz - 0.39], r: [HALF_PI, 0, 0] });
  g.gain = 1.6;
  g.box(0.3, 0.14, 0.04, C.teal, { p: [px + 0.15, 0.7, pz - 0.36] });
  g.gain = 1;
  solids.push({ kind: 'hull', points: s.corners(1.5, 1.04, 1, { p: [px, 0.52, pz] }) });

  // Pipe run: skid, up over the horizontal tank, across to where the storage tank stands.
  const pipe = C.trimLight;
  s.beam([px, 1, pz + 0.2], [px, 2.75, pz + 0.2], 0.12, 0.12, pipe);
  s.beam([px, 2.75, pz + 0.2], [px, 2.75, tz], 0.12, 0.12, pipe);
  s.beam([px, 2.75, tz], [-1.2, 2.75, tz], 0.12, 0.12, pipe);
  s.beam([-1.2, 2.75, tz], [-1.2, 2.2, tz - 0.1], 0.12, 0.12, pipe);
  s.box(0.24, 0.24, 0.24, C.orange, { p: [px, 2.75, pz + 0.2] });
  s.box(0.24, 0.24, 0.24, C.orange, { p: [px, 2.75, tz] });
  s.box(0.1, 0.5, 0.1, pipe, { p: [0.2, 2.5, tz] });

  return lightMast(stage, 3.5, -2.4, -1);
}

/** East yard: a battery container and inverter beside the kit's solar array. Returns its work light. */
export function buildPowerYard(stage: Stage): WorkLight {
  const { paint: s, glow: g, solids } = stage;
  hardStanding(stage, 8, 6);

  // Battery container on skids.
  const bx = -1.6;
  const bz = -1.3;
  s.box(3.3, 0.2, 1.5, C.trim, { p: [bx, 0.1, bz] });
  s.box(3.1, 1.6, 1.35, C.hull, { p: [bx, 1, bz] });
  s.box(3.16, 0.1, 1.41, C.trim, { p: [bx, 1.85, bz] });
  s.box(3.12, 0.3, 1.37, C.teal, { p: [bx, 1.45, bz] });
  for (const dx of [-1, 0, 1]) s.box(0.06, 1.1, 0.04, C.shade, { p: [bx + dx * 0.78, 0.8, bz - 0.69] });
  for (let i = 0; i < 4; i++) s.box(0.5, 0.2, 0.5, C.trimLight, { p: [bx - 1.05 + i * 0.7, 2, bz] });
  g.gain = 1.6;
  for (let i = 0; i < 5; i++) g.box(0.12, 0.07, 0.04, i < 4 ? C.teal : C.orange, { p: [bx + 1.1 - i * 0.22, 1.02, bz - 0.69] });
  g.gain = 1;
  solids.push({ kind: 'hull', points: s.corners(3.3, 2.1, 1.5, { p: [bx, 1.05, bz] }) });

  // Inverter cabinet wrapped in foil, cabled to the container.
  s.box(0.9, 1.2, 0.7, C.foil, { p: [1.1, 0.6, -1.5] });
  s.box(0.96, 0.08, 0.76, C.trim, { p: [1.1, 1.24, -1.5] });
  s.box(0.5, 0.36, 0.05, C.trim, { p: [1.1, 0.75, -1.87] });
  g.gain = 1.5;
  g.box(0.34, 0.1, 0.04, C.teal, { p: [1.1, 0.8, -1.9] });
  g.gain = 1;
  s.tube([[0.65, 0.3, -1.5], [0.35, 0.09, -1.45], [0.05, 0.09, -1.35]], 0.06, 5, C.trim);
  solids.push({ kind: 'hull', points: s.corners(0.96, 1.28, 0.76, { p: [1.1, 0.64, -1.5] }) });

  return lightMast(stage, -3.5, -2.4, 1);
}

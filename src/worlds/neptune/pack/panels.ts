/**
 * Windbreak panels: what the wall, the fins and the Whistle's shield are made of. One stretch
 * is a pale skin between two dark posts on a kerb, under a cap; many of them are sculpted
 * into one mesh, and each gets one box to stand for it.
 */
import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Sculpt } from '../../../world/props';
import type { GameContext } from '../../../types';
import { GATE, LEE, VILLAGE, WALL } from '../course';
import { TONE } from './tones';

export interface PanelSpot {
  /** Middle of its foot, scene coordinates. */
  x: number;
  z: number;
  /** Radians about +Y: 0 runs it along X, its face to +Z and -Z. */
  turn: number;
  width: number;
  height: number;
  /** Colour of the band along its top. Default the port's blue. */
  band?: string;
}

/** Thickness of the skin, of the kerb under it and of the box that stands for the stretch. */
const SKIN = 0.16;
const KERB = 0.56;
export const PANEL_THICK = 0.5;

/** Sculpt one stretch at its place. `s` is in scene coordinates. */
export function sculptPanel(s: Sculpt, spot: PanelSpot): void {
  const { width: w, height: h } = spot;
  s.push({ p: [spot.x, 0, spot.z], r: [0, spot.turn, 0] });
  s.box(w, 0.3, KERB, TONE.navy, { p: [0, 0.18, 0] });
  s.box(w - 0.1, h - 0.5, SKIN, TONE.ice, { p: [0, 0.3 + (h - 0.5) / 2, 0] });
  // A band of colour under the cap, on both faces.
  s.box(w - 0.1, 0.34, SKIN + 0.04, spot.band ?? TONE.blue, { p: [0, h - 0.62, 0] });
  s.box(w + 0.04, 0.2, 0.42, TONE.navy, { p: [0, h - 0.1, 0] });
  for (const end of [-1, 1]) s.box(0.22, h - 0.1, 0.4, TONE.steel, { p: [end * (w / 2 - 0.11), (h - 0.1) / 2 + 0.03, 0] });
  // One rib in the middle of a long stretch.
  if (w > 3.4) s.box(0.12, h - 0.4, SKIN + 0.12, TONE.frost, { p: [0, 0.3 + (h - 0.5) / 2, 0] });
  s.pop();
}

/** The box that stands for a stretch: from 3 cm up, so that nothing solid lies in the deck's floor. */
export function panelCollider(ctx: GameContext, spot: PanelSpot): RAPIER.Collider {
  return ctx.physics.addStaticBox(
    { x: spot.x, y: spot.height / 2 + 0.03, z: spot.z },
    { x: spot.width / 2, y: spot.height / 2 - 0.03, z: PANEL_THICK / 2 },
    spot.turn,
  );
}

/**
 * Stretches along an arc of `radius` round (cx, cz), between two bearings in degrees
 * clockwise from north, each about `step` metres long and tangent to the arc.
 */
export function arcPanels(cx: number, cz: number, radius: number, from: number, to: number, height: number, step = 4, band?: string): PanelSpot[] {
  const sweep = ((to - from) * Math.PI) / 180;
  const count = Math.max(1, Math.round((Math.abs(sweep) * radius) / step));
  const spots: PanelSpot[] = [];
  for (let i = 0; i < count; i++) {
    const bearing = (from * Math.PI) / 180 + (sweep * (i + 0.5)) / count;
    // The chord, a little long so that neighbours meet at their corners.
    const width = 2 * radius * Math.tan(Math.abs(sweep) / count / 2) + 0.06;
    spots.push({ x: cx + Math.sin(bearing) * radius, z: cz - Math.cos(bearing) * radius, turn: -bearing, width, height, band });
  }
  return spots;
}

const DEG = 180 / Math.PI;
/** Where the wall's arcs on the Lee's rim meet the gate's towers, degrees from north. */
const GATE_BEARING = Math.asin((GATE.half + 1.7) / WALL.radius) * DEG;
/** Where the Lee's eastern arc meets the village's own, degrees from north at the Lee's centre. */
export const WALL_EAST_END = 83;
/** The village deck's arc of wall: its radius, and the bearings (from the village's centre) it runs between. */
export const VILLAGE_WALL = { radius: VILLAGE.radius - 0.8, from: -60, to: 70 } as const;

/** Every stretch of the windbreak wall: east of the gate, west of it, and round the north of the village deck. */
export function wallStretches(): { east: PanelSpot[]; west: PanelSpot[]; village: PanelSpot[] } {
  return {
    east: arcPanels(LEE.x, LEE.z, WALL.radius, GATE_BEARING, WALL_EAST_END, WALL.height),
    west: arcPanels(LEE.x, LEE.z, WALL.radius, -GATE_BEARING, -WALL.sweep, WALL.height),
    village: arcPanels(VILLAGE.x, VILLAGE.z, VILLAGE_WALL.radius, VILLAGE_WALL.from, VILLAGE_WALL.to, WALL.height),
  };
}

/**
 * A thin tall prop (a wind sock) drawn without its shadow: the shadow is a hairline on the
 * deck, and it is a draw call for each of the prop's meshes on every tier that has shadows.
 */
export function unshadowed<T extends { object: THREE.Object3D }>(prop: T): T {
  prop.object.traverse((node) => {
    node.castShadow = false;
  });
  return prop;
}

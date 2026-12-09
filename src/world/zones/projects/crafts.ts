/**
 * What stands in each dock: eight small craft "in the works", one per bay (they repeat past the
 * eighth, in the next project's colour). Each is sculpted straight into the zone's shared
 * meshes, so a bay's exhibit costs no draw call.
 *
 * Every craft is built around the local origin on the dock floor, faces -Z (out of the dock),
 * fits a 3.4 m wide footprint and stays under 3.2 m, and reports the drum that collides for it.
 */
import { C } from './tones';
import { HALF_PI, TAU } from './sculpt';
import type { Sculpt, Stage } from './sculpt';

export interface CraftBounds {
  radius: number;
  height: number;
}

type Craft = (s: Sculpt, g: Sculpt, accent: string) => CraftBounds;

const LIE: readonly [number, number, number] = [HALF_PI, 0, 0];

/** Stubby delta-wing glider on three gear legs. */
const shuttle: Craft = (s, _g, accent) => {
  const y = 1.12;
  s.cyl(0.6, 0.6, 2.2, 6, C.hull, { p: [0, y, 0.25], r: LIE });
  s.cyl(0.16, 0.6, 1.05, 6, C.hull, { p: [0, y, -1.37], r: [-HALF_PI, 0, 0] });
  s.cyl(0.62, 0.62, 0.3, 6, accent, { p: [0, y, -0.55], r: LIE });
  s.cyl(0.4, 0.56, 0.36, 6, C.trim, { p: [0, y, 1.5], r: LIE });
  s.box(0.62, 0.3, 0.9, C.glass, { p: [0, y + 0.5, -0.78], r: [0.2, 0, 0] });
  for (const side of [-1, 1]) {
    s.slab([[side * 0.5, -0.5], [side * 1.7, 1.05], [side * 1.7, 1.5], [side * 0.5, 1.5]], y - 0.2, y - 0.08, C.hull);
    s.box(0.1, 0.5, 0.5, accent, { p: [side * 1.7, y + 0.1, 1.27] });
    s.box(0.07, 0.6, 0.07, C.trimLight, { p: [side * 0.62, 0.36, 0.9] });
    s.box(0.34, 0.07, 0.5, C.trim, { p: [side * 0.62, 0.035, 0.9] });
  }
  s.box(0.1, 1.0, 0.9, accent, { p: [0, y + 0.95, 1.05], r: [-0.45, 0, 0] });
  s.box(0.07, 0.6, 0.07, C.trimLight, { p: [0, 0.36, -1.05] });
  s.box(0.3, 0.07, 0.5, C.trim, { p: [0, 0.035, -1.05] });
  return { radius: 1.55, height: 2.5 };
};

/** Satellite on a test stand, solar wings folded out. */
const satellite: Craft = (s, g, accent) => {
  s.box(1.3, 0.12, 1.3, C.trim, { p: [0, 0.06, 0] });
  s.cyl(0.12, 0.18, 1.0, 6, C.trimLight, { p: [0, 0.62, 0] });
  s.box(1.0, 1.2, 1.0, C.foil, { p: [0, 1.75, 0] });
  s.box(1.05, 0.16, 1.05, C.trim, { p: [0, 1.75, 0] });
  for (const side of [-1, 1]) {
    s.box(0.3, 0.07, 0.07, C.trimLight, { p: [side * 0.65, 1.75, 0] });
    s.box(0.84, 1.8, 0.07, accent, { p: [side * 1.24, 1.75, 0] });
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        s.box(0.33, 0.5, 0.05, (row + col) % 2 === 0 ? C.trim : C.trimLight, {
          p: [side * (1.05 + col * 0.38), 1.19 + row * 0.56, -0.03],
        });
      }
    }
  }
  s.cyl(0.52, 0.12, 0.26, 8, C.hull, { p: [0, 2.5, 0] });
  s.cyl(0.02, 0.03, 0.5, 4, C.trim, { p: [0, 2.8, 0] });
  g.gain = 1.5;
  g.box(0.3, 0.12, 0.04, C.teal, { p: [0, 2.05, -0.52] });
  return { radius: 1.7, height: 3 };
};

/** Four-legged lander with a foil skirt. */
const lander: Craft = (s, _g, accent) => {
  s.cyl(0.32, 0.52, 0.5, 8, C.trim, { p: [0, 0.62, 0] });
  s.cyl(1.0, 1.0, 0.9, 8, C.foil, { p: [0, 1.32, 0] });
  s.cyl(1.03, 1.03, 0.18, 8, accent, { p: [0, 1.68, 0] });
  s.cyl(0.55, 1.0, 0.5, 8, C.hull, { p: [0, 2.02, 0] });
  s.cyl(0.3, 0.3, 0.18, 8, accent, { p: [0, 2.36, 0] });
  s.box(0.5, 0.3, 0.06, C.glass, { p: [0, 1.3, -0.94] });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * TAU) / 4;
    const cx = Math.sin(a);
    const cz = Math.cos(a);
    s.beam([cx * 0.85, 1.25, cz * 0.85], [cx * 1.5, 0.1, cz * 1.5], 0.1, 0.1, C.trimLight);
    s.beam([cx * 0.6, 0.75, cz * 0.6], [cx * 1.32, 0.42, cz * 1.32], 0.06, 0.06, C.trimLight);
    s.cyl(0.26, 0.3, 0.1, 6, C.trim, { p: [cx * 1.5, 0.05, cz * 1.5] });
  }
  s.cyl(0.015, 0.03, 0.9, 4, C.trim, { p: [0.42, 2.7, 0.3] });
  return { radius: 1.65, height: 2.6 };
};

/** Rocket engine hanging in a test frame. */
const engine: Craft = (s, g, accent) => {
  s.box(2.3, 0.14, 2.3, C.trim, { p: [0, 0.07, 0] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      s.box(0.14, 2.7, 0.14, C.trimLight, { p: [sx * 0.95, 1.45, sz * 0.95] });
      s.box(0.36, 0.12, 0.36, C.hull, { p: [sx * 0.95, 0.2, sz * 0.95] });
    }
    s.box(0.12, 0.12, 2.04, C.trimLight, { p: [sx * 0.95, 2.74, 0] });
    s.box(2.04, 0.12, 0.12, C.trimLight, { p: [0, 2.74, sx * 0.95] });
    s.beam([sx * 0.95, 0.3, 0.95], [sx * 0.95, 2.7, -0.95], 0.07, 0.07, C.trimLight);
  }
  s.box(0.8, 0.44, 0.8, C.shade, { p: [0, 2.46, 0] });
  s.cyl(0.34, 0.34, 0.5, 8, C.hull, { p: [0, 2.0, 0] });
  s.cyl(0.3, 0.78, 1.05, 10, accent, { p: [0, 1.24, 0] });
  s.cyl(0.82, 0.82, 0.1, 10, C.trim, { p: [0, 0.72, 0] });
  for (const sx of [-1, 1]) s.ball(0.3, 6, 4, C.foil, { p: [sx * 0.56, 2.3, 0.2] });
  g.gain = 1.5;
  g.cyl(0.5, 0.5, 0.03, 10, C.yellow, { p: [0, 0.8, 0] });
  return { radius: 1.45, height: 2.8 };
};

/** Open buggy up on a lift, side-on so its profile reads. */
const buggy: Craft = (s, g, accent) => {
  s.box(2.8, 0.12, 1.7, C.trim, { p: [0, 0.06, 0] });
  for (const sz of [-1, 1]) {
    s.beam([-1.1, 0.14, sz * 0.6], [1.1, 0.78, sz * 0.6], 0.09, 0.09, C.trimLight);
    s.beam([1.1, 0.14, sz * 0.6], [-1.1, 0.78, sz * 0.6], 0.09, 0.09, C.trimLight);
  }
  s.box(2.8, 0.1, 1.7, C.shade, { p: [0, 0.84, 0] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) s.cyl(0.4, 0.4, 0.32, 8, C.trim, { p: [sx * 0.82, 1.3, sz * 0.62], r: LIE });
    s.box(0.1, 0.1, 1.24, C.trimLight, { p: [sx * 0.82, 1.3, 0] });
  }
  s.box(2.2, 0.26, 0.86, accent, { p: [0, 1.5, 0] });
  s.box(0.7, 0.3, 0.8, C.hull, { p: [0.72, 1.74, 0] });
  s.box(0.5, 0.5, 0.56, C.trimLight, { p: [-0.25, 1.86, 0] });
  for (const sz of [-1, 1]) {
    s.beam([-0.7, 1.62, sz * 0.4], [-0.55, 2.5, sz * 0.4], 0.06, 0.06, C.trim);
    s.beam([-0.55, 2.5, sz * 0.4], [0.3, 2.5, sz * 0.4], 0.06, 0.06, C.trim);
    s.beam([0.3, 2.5, sz * 0.4], [0.5, 1.88, sz * 0.4], 0.06, 0.06, C.trim);
  }
  s.box(0.06, 0.06, 0.86, C.trim, { p: [-0.55, 2.5, 0] });
  s.cyl(0.015, 0.03, 0.8, 4, C.trim, { p: [-0.95, 2.02, 0.3] });
  g.gain = 1.6;
  for (const sz of [-1, 1]) g.box(0.05, 0.14, 0.2, C.yellow, { p: [1.11, 1.56, sz * 0.26] });
  return { radius: 1.6, height: 2.6 };
};

/** Round probe with swept whip aerials, resting in a cradle. */
const probe: Craft = (s, g, accent) => {
  s.box(1.5, 0.12, 1.5, C.trim, { p: [0, 0.06, 0] });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * TAU) / 4;
    s.beam([Math.sin(a) * 0.9, 0.12, Math.cos(a) * 0.9], [Math.sin(a) * 0.52, 1.0, Math.cos(a) * 0.52], 0.1, 0.1, C.trimLight);
  }
  s.torus(0.55, 0.06, 4, 8, C.trimLight, { p: [0, 1.0, 0], r: LIE });
  s.ball(0.82, 10, 6, C.hull, { p: [0, 1.68, 0] });
  s.cyl(0.84, 0.84, 0.16, 10, accent, { p: [0, 1.68, 0] });
  s.cyl(0.3, 0.3, 0.1, 8, C.trim, { p: [0, 1.68, -0.78], r: LIE });
  for (const sx of [-1, 1]) {
    s.beam([sx * 0.45, 2.1, 0.35], [sx * 1.55, 2.95, 1.45], 0.035, 0.035, C.trim);
    s.beam([sx * 0.5, 1.4, 0.4], [sx * 1.6, 1.05, 1.5], 0.035, 0.035, C.trim);
  }
  g.gain = 1.7;
  g.cyl(0.2, 0.2, 0.05, 8, accent, { p: [0, 1.68, -0.84], r: LIE });
  return { radius: 1.25, height: 2.6 };
};

/** Four-rotor survey drone on its stand. */
const drone: Craft = (s, g, accent) => {
  s.cyl(0.6, 0.72, 0.14, 6, C.trim, { p: [0, 0.07, 0] });
  s.cyl(0.08, 0.12, 1.5, 6, C.trimLight, { p: [0, 0.85, 0] });
  // Nose down a little, as if hovering towards the visitor: it shows the rotor discs.
  const hover = { p: [0, 1.75, 0], r: [-0.3, 0, 0], s: 1.25 } as const;
  s.push(hover);
  g.push(hover);
  s.box(0.95, 0.36, 0.95, C.hull, { r: [0, Math.PI / 4, 0] });
  s.box(0.6, 0.12, 0.6, accent, { p: [0, 0.22, 0], r: [0, Math.PI / 4, 0] });
  s.ball(0.22, 6, 4, C.glass, { p: [0, -0.22, -0.34] });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * TAU) / 4;
    const cx = Math.sin(a) * 1.1;
    const cz = Math.cos(a) * 1.1;
    s.beam([Math.sin(a) * 0.4, 0.06, Math.cos(a) * 0.4], [cx, 0.12, cz], 0.1, 0.12, C.trimLight);
    s.cyl(0.1, 0.12, 0.26, 6, accent, { p: [cx, 0.2, cz] });
    s.cyl(0.5, 0.5, 0.035, 10, C.trim, { p: [cx, 0.36, cz] });
    s.cyl(0.52, 0.52, 0.07, 10, C.hull, { p: [cx, 0.32, cz] }, true);
  }
  g.gain = 1.6;
  g.box(0.16, 0.08, 0.04, C.teal, { p: [0, 0.06, -0.68] });
  s.pop();
  g.pop();
  return { radius: 1.7, height: 2.5 };
};

/** Blunt re-entry capsule on its handling ring. */
const capsule: Craft = (s, _g, accent) => {
  s.cyl(1.2, 1.3, 0.3, 10, C.trim, { p: [0, 0.15, 0] });
  s.cyl(1.22, 0.92, 0.32, 10, C.trimLight, { p: [0, 0.48, 0] });
  s.cyl(0.46, 1.22, 1.75, 10, C.hull, { p: [0, 1.52, 0] });
  s.cyl(1.07, 1.19, 0.26, 10, accent, { p: [0, 0.86, 0] });
  s.cyl(0.3, 0.46, 0.28, 10, C.shade, { p: [0, 2.54, 0] });
  s.cyl(0.12, 0.12, 0.26, 6, accent, { p: [0, 2.8, 0] });
  s.box(0.36, 0.4, 0.07, C.glass, { p: [0, 1.62, -0.8], r: [-0.41, 0, 0] });
  s.box(0.5, 0.54, 0.05, C.trim, { p: [0, 1.62, -0.775], r: [-0.41, 0, 0] });
  for (const sx of [-1, 1]) s.box(0.1, 0.5, 0.07, C.trim, { p: [sx * 0.58, 1.3, -0.82], r: [-0.41, 0, sx * 0.2] });
  return { radius: 1.32, height: 2.95 };
};

const CRAFTS: readonly Craft[] = [shuttle, satellite, lander, engine, buggy, probe, capsule, drone];

/** Sculpt the craft of bay `index` at the current origin of the stage; returns its collision drum. */
export function buildCraft(stage: Stage, index: number, accent: string): CraftBounds {
  const bounds = CRAFTS[index % CRAFTS.length](stage.paint, stage.glow, accent);
  stage.glow.gain = 1;
  return bounds;
}

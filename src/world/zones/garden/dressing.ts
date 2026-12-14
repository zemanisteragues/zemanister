/**
 * What stands round the instruments: the name sign at the entrance, the control hut, lamps,
 * cable runs, resonator bowls turned towards the spire, tufts of light reeds, and the words
 * painted on the ground.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { makeLabel } from '../../text';
import { KIT_COLORS as C, Sculpt, headingTo, layFlat, makeHabitat, makeLampPost } from '../../props';
import type { PropRow, PropSet, Xf } from '../../props';
import { ECHO, HUT, REEDS, SIGN, SPIRE, VIOLET, ZONE, at, rng } from './layout';
import type { Garden } from './shared';

const HALF_PI = Math.PI / 2;

/** The entrance marker: a low board with the place's name on both faces, turned to the road in. */
function buildSign(g: Garden, props: PropSet): void {
  // Faces a point a little up the road, so it reads on the way in and from the spawn.
  const heading = headingTo(SIGN.x, SIGN.z, ZONE.spawn.x - 5, ZONE.spawn.z - 1);
  const xf: Xf = { p: [SIGN.x, g.y, SIGN.z], r: [0, heading, 0] };
  const w = 5.6;
  const s = g.statics.paint.push(xf);
  for (const side of [-1, 1]) {
    s.box(0.9, 0.34, 1.1, C.trim, { p: [side * 1.9, 0.17, 0] });
    s.box(0.34, 0.6, 0.34, C.hull, { p: [side * 1.9, 0.6, 0] });
    // A small tuning fork on each end of the board.
    s.box(0.5, 0.1, 0.12, VIOLET, { p: [side * (w / 2 - 0.5), 3.02, 0] });
    for (const tine of [-1, 1]) s.box(0.1, 0.62, 0.12, VIOLET, { p: [side * (w / 2 - 0.5) + tine * 0.2, 3.36, 0] });
  }
  s.box(w, 2.1, 0.36, C.hull, { p: [0, 1.9, 0] });
  s.box(w + 0.16, 0.14, 0.44, C.trim, { p: [0, 2.98, 0] });
  for (const face of [-1, 1]) s.box(w - 0.4, 1.7, 0.06, C.trim, { p: [0, 1.92, face * 0.19] });
  s.pop();
  g.lamps.add(
    new Sculpt()
      .push(xf)
      .box(w - 0.5, 0.07, 0.5, VIOLET, { p: [0, 0.82, 0] })
      .build(),
    1.5,
  );
  g.solidBox(SIGN.x, g.y + 1.5, SIGN.z, w / 2, 1.5, 0.55, heading);

  const holder = new THREE.Group();
  holder.position.set(SIGN.x, g.y, SIGN.z);
  holder.rotation.y = heading;
  g.group.add(holder);
  const name = props.add(makeLabel(ZONE.name.toUpperCase(), { height: 0.86, weight: 700, color: C.hull, letterSpacing: 0.06, fontSize: 128 }), holder);
  const sub = props.add(
    makeLabel(ZONE.subtitle.toUpperCase(), { height: 0.3, font: 'mono', weight: 600, color: VIOLET, letterSpacing: 0.16, intensity: 1.35, fontSize: 64 }),
    holder,
  );
  const fit = Math.min(1, (w - 0.9) / name.width);
  name.object.scale.setScalar(fit);
  name.object.position.set(0, 2.1, -0.226);
  sub.object.position.set(0, 1.42, -0.226);
  // The name again on the back, for whoever is on the way out.
  const nameBack = new THREE.Mesh(name.object.geometry, name.material);
  nameBack.scale.setScalar(fit);
  nameBack.position.set(0, 1.92, 0.226);
  nameBack.rotation.y = Math.PI;
  holder.add(nameBack);
}

/** A resonator: a shallow bowl on a stem, tilted up and turned towards the spire. */
function buildResonator(g: Garden, x: number, z: number, lights: Sculpt): void {
  const heading = headingTo(x, z, SPIRE.x, SPIRE.z);
  const xf: Xf = { p: [x, g.y, z], r: [0, heading, 0] };
  const sides = g.rich ? 12 : 8;
  const radius = 1.15;
  const depth = 0.42;
  const profile: [number, number][] = [];
  for (let i = 0; i <= 4; i++) {
    const r = Math.max(0.0005, (radius * i) / 4);
    profile.push([r, depth * (r / radius) ** 2]);
  }
  // The bowl opens along -Z (the front), leaning back to look up at the top of the spire.
  const tilt = -HALF_PI + 0.5;
  const s = g.statics.paint.push(xf);
  s.cyl(0.5, 0.62, 0.26, 8, C.trim, { p: [0, 0.13, 0] });
  s.cyl(0.11, 0.16, 1.3, 6, C.hull, { p: [0, 0.9, 0] });
  s.cyl(0.2, 0.2, 0.14, 6, VIOLET, { p: [0, 0.75, 0] });
  s.push({ p: [0, 1.75, 0], r: [tilt, 0, 0] });
  s.lathe(profile, sides, C.hull, { p: [0, -0.1, 0] });
  s.lathe(profile, sides, C.shade, { p: [0, -0.07, 0] }, true);
  s.torus(radius, 0.05, 4, sides, VIOLET, { p: [0, depth - 0.1, 0], r: [HALF_PI, 0, 0] });
  s.cyl(0.02, 0.03, 0.62, 4, C.trim, { p: [0, 0.2, 0] });
  s.pop().pop();
  lights.push(xf).push({ p: [0, 1.75, 0], r: [tilt, 0, 0] });
  lights.ball(0.1, 6, 4, PALETTE.glass, { p: [0, 0.56, 0] });
  lights.pop().pop();
  g.solidPost(x, g.y + 0.6, z, 0.6, 0.65);
  // The bowl overhangs its stem.
  g.solidPost(x, g.y + 1.8, z, 0.6, 1.05);
}

/** Tufts of thin stalks with a bead of light on each: the garden's planting. No colliders. */
function buildReeds(g: Garden): void {
  const random = rng(11);
  const tints = [VIOLET, PALETTE.accent2, PALETTE.glass];
  const beads = new Sculpt();
  const stalks = g.statics.flat;
  const every = g.rich ? 1 : 2;
  REEDS.forEach(([east, south], tuft) => {
    // The numbers are drawn whether or not the tuft is built, so every quality level agrees on the rest.
    const blades = 5 + Math.floor(random() * 3);
    const { x, z } = at(east, south);
    for (let i = 0; i < blades; i++) {
      const turn = random() * Math.PI * 2;
      const out = 0.15 + random() * 0.75;
      const height = 0.7 + random() * 1.5;
      const lean = 0.08 + random() * 0.2;
      if (tuft % every !== 0) continue;
      const xf: Xf = { p: [x + Math.cos(turn) * out, g.y, z + Math.sin(turn) * out], r: [Math.sin(turn) * lean, 0, -Math.cos(turn) * lean] };
      // A stalk has no ends: its foot is on the ground and its tip inside its bead, and neither is ever seen.
      stalks.push(xf).cyl(0.012, 0.04, height, 4, C.trimLight, { p: [0, height / 2, 0] }, true).pop();
      beads.push(xf).cyl(0.035, 0.055, 0.26, 4, tints[(tuft + i) % tints.length], { p: [0, height + 0.1, 0] }).pop();
    }
  });
  g.lamps.add(beads.build(), 1.45);
}

/** A word painted on the ground, stretched along the direction of travel like a road marking. */
function groundWord(g: Garden, props: PropSet, text: string, x: number, z: number, heading: number, size: number): void {
  const label = props.add(makeLabel(text, { height: size, weight: 700, color: C.trim, letterSpacing: 0.04, fontSize: 96 }));
  label.object.position.set(x, g.y + 0.04, z);
  layFlat(label.object, heading);
  label.object.scale.set(1, 1.7, 1);
}

/** What the dressing hands back: the lamps, each of which the rover can knock over. */
export interface Dressing {
  readonly lamps: PropRow;
  /** Where each lamp stands, in the order of `lamps.handles`. */
  readonly lampSpots: readonly { x: number; z: number }[];
}

export function buildDressing(g: Garden, props: PropSet): Dressing {
  buildSign(g, props);

  // The control hut, door towards the avenue.
  const hut = makeHabitat({ length: 6, radius: 1.5, windows: 2, color: VIOLET, label: 'ECHO 01' });
  props.place(hut, { x: HUT.x, z: HUT.z, heading: Math.PI });
  g.statics.bake(hut);

  // Lamps: by the hut door and by the loop ring. Street furniture: they are kit lamp posts left
  // live (not merged into the statics), drawn together as one row, and each snaps off its foot
  // and falls when the rover rams it.
  const lampSpots = ([[-6.4, -9.2], [-7.5, 14.6]] as const).map(([east, south]) => at(east, south));
  const lamps = props.row(() => makeLampPost({ color: VIOLET, height: 4.4 }), lampSpots);

  // Cables from the hut to the echo ring and to the north chime gate.
  const runs: (readonly [number, number])[][] = [
    [[-8.3, -12], [-2.5, -12.4], [2.6, -12.2], [8.3, -12.3]],
    [[-9.4, -16.4], [-4, -19.6], [0.6, -19.4]],
  ];
  for (const run of runs) {
    g.statics.bake(props.cable(run.map(([east, south]) => [at(east, south).x, at(east, south).z] as const), { radius: 0.05 }));
  }

  const lights = new Sculpt();
  buildResonator(g, at(-4.6, -17.2).x, at(-4.6, -17.2).z, lights);
  buildResonator(g, at(22.4, 10.4).x, at(22.4, 10.4).z, lights);
  buildResonator(g, at(-15, -16.5).x, at(-15, -16.5).z, lights);
  g.lamps.add(lights.build(), 1.6);

  buildReeds(g);

  groundWord(g, props, 'ECHO', ECHO.center.x - 9.4, ECHO.center.z + 0.6, -HALF_PI, 1);
  groundWord(g, props, 'LOOP', SPIRE.x - 11.6, SPIRE.z - 1.6, -HALF_PI, 1.1);

  return { lamps, lampSpots };
}

/**
 * The camp itself: what was unloaded and pitched round the pad.
 *
 *   habitat      an inflated barrel vault weighed down with sandbags, ending in a rigid airlock
 *                hub, with a tunnel on to the greenhouse dome (grow lights, beds, one small tree)
 *   fuel farm    two tanks on saddles and a tall one, a manifold, a pump and the hose to the pad
 *   comms mast   a banded lattice mast with its dishes, guys and cabinet
 *   cargo yard   two drop pods (one with its parachute still lying where it fell) and a stack
 *   solar field  three arrays facing the sun, and the battery shed they feed
 *
 * Everything here is solid and stays solid. Each function sculpts into the site's merged
 * meshes and adds the colliders that stand for what it drew.
 */
import * as THREE from 'three';
import { CONFIG, PALETTE } from '../../../config';
import { headingOf, KIT, PAD, spot, SPOTS } from './layout';
import { PAINT_OVER, PAINT_Y } from './pad';
import { HALF_PI, hdr, TAU, type V3 } from './sculpt';
import { boxForCap, frameAt, TEXT, type Frame } from './signage';
import type { Site } from './site';

const LIE: V3 = [HALF_PI, 0, 0];
const ALONG_X: V3 = [0, 0, HALF_PI];

const _from = new THREE.Color();
const _to = new THREE.Color();

/** Colour `a` with a share `t` of colour `b` mixed in, as a hex string. */
function blend(a: string, b: string, t: number): string {
  return `#${_from.set(a).lerp(_to.set(b), t).getHexString()}`;
}

/** Deterministic 0 … 1 from an integer, so the camp looks the same on every visit. */
function hash(n: number): number {
  const s = Math.sin(n * 91.7 + 47.3) * 24634.6345;
  return s - Math.floor(s);
}

/** A row of sandbags along a line in the current frame. */
function sandbags(site: Site, x0: number, z0: number, x1: number, z1: number, count: number, seed: number): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const turn = Math.atan2(x1 - x0, z1 - z0) + (hash(seed + i) - 0.5) * 0.5;
    site.solid.box(0.42, 0.24, 0.66, i % 3 === 1 ? KIT.shade : KIT.dust, {
      p: [x0 + (x1 - x0) * t, 0.12, z0 + (z1 - z0) * t],
      r: [0, turn, 0],
    });
  }
}

/** A stencil on an upright face: `face` -1 for the front (-Z side) of the frame, +1 for the back. */
function stencil(site: Site, frame: Frame, text: string, at: V3, cap: number, color: string, face: 1 | -1 = -1, maxWidth?: number): void {
  const entry = site.atlas.add(text, TEXT.display);
  site.signs.add(entry, {
    at: frame.point(at[0], at[1], at[2]),
    right: frame.dir(face, 0),
    up: [0, 1, 0],
    height: maxWidth ? Math.min(boxForCap(cap), maxWidth / entry.aspect) : boxForCap(cap),
    color,
  });
}

/* ---------------------------------------------------------------- habitat */

const HAB = { length: 9.4, radius: 2.3, base: 0.12 } as const;
const HUB = { radius: 1.9, height: 2.5 } as const;
export const DOME = { radius: 3.6, base: 0.45 } as const;

export function sculptHabitat(site: Site): void {
  const { solid, lamps, glass } = site;
  const hub = spot(SPOTS.hub.east, SPOTS.hub.south);
  const mid = spot(SPOTS.habitat.east, SPOTS.habitat.south);
  const dome = spot(SPOTS.dome.east, SPOTS.dome.south);
  const n = site.rich ? 10 : 8;

  /* The inflated vault. Its own space: -Z is the free end, +Z the end that meets the hub. */
  const habHeading = headingOf(mid.x - hub.x, mid.z - hub.z);
  const hab = frameAt(mid.x, mid.z, habHeading);
  const L = HAB.length;
  const r = HAB.radius;
  const y0 = HAB.base;
  const gap = Math.hypot(mid.x - hub.x, mid.z - hub.z) - L / 2 - HUB.radius;
  site.stand(mid.x, mid.z, habHeading, () => {
    solid.box(r * 2 + 0.7, y0, L + 2.4, KIT.darkLight, { p: [0, y0 / 2, -0.4] });
    solid.wall(r, L, n, KIT.white, HALF_PI, Math.PI, { p: [0, y0, 0], r: LIE });
    // Blunt, rounded ends: a quarter of a sphere, pressed flat.
    solid.dome(r, n, 3, KIT.shade, Math.PI, Math.PI, 0, HALF_PI, { p: [0, y0, -L / 2], s: [1, 1, 0.55] });
    solid.dome(r, n, 3, KIT.shade, 0, Math.PI, 0, HALF_PI, { p: [0, y0, L / 2], s: [1, 1, 0.3] });
    const ribs = site.rich ? 6 : 4;
    for (let i = 0; i < ribs; i++) {
      const z = -L / 2 + 0.45 + (i * (L - 0.9)) / (ribs - 1);
      solid.wall(r + 0.06, 0.28, n, KIT.amber, HALF_PI, Math.PI, { p: [0, y0, z], r: LIE });
    }
    // Ridge strap, a vent and a whip aerial.
    solid.box(0.42, 0.08, L * 0.82, KIT.shade, { p: [0, y0 + r + 0.01, 0] });
    solid.box(0.7, 0.34, 0.7, KIT.shade, { p: [0, y0 + r + 0.16, 1.6] });
    solid.box(0.82, 0.06, 0.82, KIT.dark, { p: [0, y0 + r + 0.36, 1.6] });
    solid.cyl(0.012, 0.03, 1.8, 4, KIT.dark, { p: [0, y0 + r + 0.9, -2.6] });
    // Portholes on the facet that looks up at 45 degrees, both flanks.
    const lean = Math.PI / 4;
    for (const side of [-1, 1]) {
      for (const z of site.rich ? [-2.9, 0, 2.9] : [-2.2, 2.2]) {
        const out = r * 0.985;
        const p: V3 = [side * Math.cos(lean) * out, y0 + Math.sin(lean) * out, z];
        const turn: V3 = [0, 0, -side * (HALF_PI - lean)];
        solid.cyl(0.44, 0.44, 0.12, 8, KIT.dark, { p, r: turn });
        lamps.cyl(0.31, 0.31, 0.16, 8, hdr(KIT.window, 1.45), { p, r: turn });
      }
      sandbags(site, side * (r + 0.24), -L / 2 + 0.3, side * (r + 0.24), L / 2 - 0.3, site.rich ? 11 : 7, side * 20 + 40);
    }
    // The collar that joins it to the hub.
    solid.wall(1.3, gap + 0.7, 8, KIT.shade, HALF_PI, Math.PI, { p: [0, y0, L / 2 + gap / 2], r: LIE });
    solid.wall(1.36, 0.22, 8, KIT.amber, HALF_PI, Math.PI, { p: [0, y0, L / 2 + gap / 2], r: LIE });
  });
  // Between the second and third ribs, whatever their number.
  const labelZ = -L / 2 + 0.45 + (1.5 * (L - 0.9)) / ((site.rich ? 6 : 4) - 1);
  for (const side of [-1, 1] as const) {
    // On the second facet up, which leans back 27 degrees: readable from the yard and from the rim.
    const facet = (27 * Math.PI) / 180;
    const out = r * 0.99 + 0.03;
    const entry = site.atlas.add('HAB 1', TEXT.display);
    const up = hab.dir(-side * Math.sin(facet), 0);
    site.signs.add(entry, {
      at: hab.point(side * Math.cos(facet) * out, y0 + Math.sin(facet) * out, labelZ),
      right: hab.dir(0, -side),
      up: [up[0], Math.cos(facet), up[2]],
      height: boxForCap(0.3),
      color: KIT.dark,
    });
  }
  // Sheer sides: a rover that meets the vault is stopped, never carried up it.
  site.box(hab.point(0, 0.8, -0.3), [r * 0.97, 0.8, L / 2 + 1.0], habHeading);
  site.box(hab.point(0, 1.98, -0.2), [r * 0.64, 0.44, L / 2 + 0.5], habHeading);
  site.box(hab.point(0, 0.7, L / 2 + gap / 2), [1.3, 0.7, gap / 2 + 0.3], habHeading);
  for (const z of [-4, -1.3, 1.4, 4]) {
    const p = hab.point(0, 0, z);
    site.claim('habitat', p[0], p[2], r + 0.5);
  }

  /* The airlock hub: a rigid drum with the only door, facing the yard. */
  const hubHeading = headingOf(1, -1);
  const hubFrame = frameAt(hub.x, hub.z, hubHeading);
  const R = HUB.radius;
  const H = HUB.height;
  const apothem = R * Math.cos(Math.PI / 8);
  site.stand(hub.x, hub.z, hubHeading, () => {
    solid.cyl(R + 0.14, R + 0.22, 0.3, 8, KIT.dark, { p: [0, 0.15, 0] });
    solid.cyl(R, R, H, 8, KIT.white, { p: [0, y0 + H / 2, 0] });
    solid.cyl(R + 0.03, R + 0.03, 0.32, 8, KIT.amber, { p: [0, y0 + H - 0.42, 0] });
    solid.cyl(0.62, R + 0.06, 0.62, 8, KIT.shade, { p: [0, y0 + H + 0.31, 0] });
    solid.cyl(0.55, 0.62, 0.16, 8, KIT.dark, { p: [0, y0 + H + 0.7, 0] });
    lamps.cyl(0.2, 0.26, 0.1, 6, hdr(KIT.window, 1.6), { p: [0, y0 + H + 0.83, 0] });
    solid.cyl(0.014, 0.03, 2.4, 4, KIT.dark, { p: [0.95, y0 + H + 1.5, 0.7] });
    // Door, its frame, a round window and the lamp over it.
    const zf = -apothem;
    solid.box(1.56, 1.92, 0.22, KIT.amber, { p: [0, y0 + 0.96, zf - 0.02] });
    solid.box(1.18, 1.62, 0.1, KIT.dark, { p: [0, y0 + 0.83, zf - 0.12] });
    solid.box(0.07, 0.34, 0.07, KIT.steel, { p: [-0.4, y0 + 0.85, zf - 0.19] });
    lamps.cyl(0.24, 0.24, 0.06, 8, hdr(KIT.window, 1.5), { p: [0, y0 + 1.26, zf - 0.17], r: LIE });
    lamps.box(0.7, 0.07, 0.08, hdr(KIT.window, 1.9), { p: [0, y0 + 1.78, zf - 0.15] });
    // Two steps and a rail either side.
    solid.box(1.9, 0.24, 1.0, KIT.dark, { p: [0, 0.12, zf - 0.62] });
    solid.box(1.7, 0.04, 0.86, KIT.steel, { p: [0, 0.26, zf - 0.62] });
    solid.box(1.9, 0.12, 0.5, KIT.dark, { p: [0, 0.06, zf - 1.36] });
    for (const side of [-1, 1]) {
      const x = side * 0.9;
      solid.beam([x, 0.24, zf - 0.2], [x, 1.2, zf - 0.2], 0.06, 0.06, KIT.steel);
      solid.beam([x, 1.2, zf - 0.2], [x, 1.05, zf - 1.1], 0.06, 0.06, KIT.steel);
      solid.beam([x, 0.24, zf - 1.1], [x, 1.05, zf - 1.1], 0.06, 0.06, KIT.steel);
    }
  });
  stencil(site, hubFrame, 'AIRLOCK', [0, y0 + H - 0.42, -apothem - 0.05], 0.15, KIT.dark, -1);
  site.drum([hub.x, 1.75, hub.z], 1.75, R + 0.05);
  const steps = hubFrame.point(0, 0.3, -apothem - 0.8);
  site.box(steps, [1.0, 0.6, 0.8], hubHeading);
  site.claim('airlock hub', hub.x, hub.z, R + 0.3);
  site.claim('airlock steps', steps[0], steps[2], 1.1);

  /* The tunnel from the hub to the greenhouse. */
  const dx = dome.x - hub.x;
  const dz = dome.z - hub.z;
  const span = Math.hypot(dx, dz);
  const from = R - 0.2;
  const to = span - DOME.radius + 0.3;
  const midway = (from + to) / 2;
  const tunnelHeading = headingOf(dx, dz);
  const tx = hub.x + (dx / span) * midway;
  const tz = hub.z + (dz / span) * midway;
  site.stand(tx, tz, tunnelHeading, () => {
    solid.wall(1.05, to - from, 8, KIT.shade, HALF_PI, Math.PI, { p: [0, y0, 0], r: LIE });
    for (const z of [-0.9, 0.9]) solid.wall(1.11, 0.2, 8, KIT.amber, HALF_PI, Math.PI, { p: [0, y0, z], r: LIE });
    solid.box(2.5, y0, to - from, KIT.darkLight, { p: [0, y0 / 2, 0] });
  });
  site.box([tx, 0.65, tz], [1.05, 0.65, (to - from) / 2], tunnelHeading);
  site.claim('tunnel', tx, tz, 1.4);

  /* The greenhouse. Its own space: -Z faces the tunnel. */
  const domeHeading = headingOf(-dx, -dz);
  const D = DOME.radius;
  const d0 = DOME.base;
  const ribs = site.rich ? 10 : 8;
  site.stand(dome.x, dome.z, domeHeading, () => {
    solid.cyl(D + 0.2, D + 0.34, d0, ribs, KIT.dark, { p: [0, d0 / 2, 0] });
    solid.cyl(D + 0.12, D + 0.12, 0.16, ribs, KIT.amber, { p: [0, d0 + 0.06, 0] });
    site.indoors(() => solid.cyl(D - 0.12, D - 0.12, 0.04, ribs, KIT.darkLight, { p: [0, d0 + 0.02, 0] }));
    // The frame: meridians and two hoops, on the corners of the panes.
    const at = (i: number, polar: number): V3 => {
      const a = (i / ribs) * TAU;
      return [Math.cos(a) * Math.sin(polar) * D, d0 + Math.cos(polar) * D, Math.sin(a) * Math.sin(polar) * D];
    };
    const rings = [HALF_PI, Math.PI / 3, Math.PI / 6, 0];
    for (let i = 0; i < ribs; i++) {
      for (let k = 0; k + 1 < rings.length; k++) solid.beam(at(i, rings[k]), at(i, rings[k + 1]), 0.08, 0.08, KIT.white);
      for (const polar of [Math.PI / 3, Math.PI / 6]) solid.beam(at(i, polar), at(i + 1, polar), 0.07, 0.07, KIT.white);
    }
    solid.cyl(0.34, 0.5, 0.24, 8, KIT.dark, { p: [0, d0 + D + 0.06, 0] });
    glass.dome(D - 0.02, ribs, 3, '#ffffff', 0, TAU, 0, HALF_PI, { p: [0, d0, 0] });
    // The vestibule the tunnel runs into.
    solid.box(2.5, 1.9, 0.9, KIT.white, { p: [0, 0.95, -D + 0.25] });
    solid.box(2.6, 0.16, 1.0, KIT.amber, { p: [0, 1.94, -D + 0.25] });

    // Inside, where no dust gets: beds round the edge, one small tree in the middle, grow lights over all of it.
    site.indoors(() => {
      const beds = site.rich ? 7 : 5;
      for (let i = 0; i < beds; i++) {
        // Leave the side that faces the tunnel open.
        const a = Math.PI / 2 + ((i + 1) / (beds + 1)) * TAU;
        const bx = Math.cos(a) * (D - 1.25);
        const bz = Math.sin(a) * (D - 1.25);
        const turn = -a + HALF_PI;
        solid.box(1.5, 0.36, 0.8, KIT.white, { p: [bx, d0 + 0.2, bz], r: [0, turn, 0] });
        solid.box(1.36, 0.06, 0.66, KIT.soil, { p: [bx, d0 + 0.39, bz], r: [0, turn, 0] });
        for (let k = -1; k <= 1; k++) {
          const px = bx + Math.cos(turn) * k * 0.44;
          const pz = bz - Math.sin(turn) * k * 0.44;
          const tall = 0.42 + hash(i * 7 + k + 3) * 0.5;
          if ((i + k) % 3 === 0) solid.ball(0.26, 6, 3, KIT.leafLight, { p: [px, d0 + 0.52, pz], s: [1, 0.7, 1] });
          else solid.cyl(0.02, 0.24, tall, 5, (i + k) % 2 === 0 ? KIT.leaf : KIT.leafLight, { p: [px, d0 + 0.42 + tall / 2, pz] });
        }
      }
      solid.cyl(0.6, 0.7, 0.34, 8, KIT.white, { p: [0, d0 + 0.19, 0] });
      solid.cyl(0.07, 0.12, 1.5, 5, '#7a5a3c', { p: [0, d0 + 1.05, 0] });
      solid.ball(0.62, 6, 4, KIT.leaf, { p: [0.06, d0 + 2.0, 0] });
      solid.ball(0.46, 6, 3, KIT.leafLight, { p: [-0.36, d0 + 1.7, 0.24] });
      solid.ball(0.4, 6, 3, KIT.leafLight, { p: [0.4, d0 + 1.62, -0.22] });
      const bars = site.rich ? 5 : 3;
      for (let i = 0; i < bars; i++) {
        const a = (i / bars) * TAU + 0.3;
        const lx = Math.cos(a) * 1.75;
        const lz = Math.sin(a) * 1.75;
        lamps.box(1.0, 0.07, 0.18, hdr(KIT.grow, 1.75), { p: [lx, d0 + 2.52, lz], r: [0, -a + HALF_PI, 0] });
        solid.box(1.08, 0.05, 0.26, KIT.dark, { p: [lx, d0 + 2.58, lz], r: [0, -a + HALF_PI, 0] });
        solid.beam([lx, d0 + 2.6, lz], [lx * 1.08, d0 + 3.02, lz * 1.08], 0.025, 0.025, KIT.dark);
      }
    });
  });
  const domeFrame = frameAt(dome.x, dome.z, domeHeading);
  stencil(site, domeFrame, 'GREENHOUSE', [0, 1.94, -D - 0.27], 0.09, KIT.dark, -1);
  site.drum([dome.x, (D + d0) / 2 + 0.2, dome.z], (D + d0) / 2 + 0.2, D + 0.28);
  site.claim('greenhouse', dome.x, dome.z, D + 0.4);
}

/* -------------------------------------------------------------- fuel farm */

export function sculptFuelFarm(site: Site): void {
  const { solid, lamps, paint } = site;
  const here = spot(SPOTS.fuel.east, SPOTS.fuel.south);
  // Its own space: -Z faces the pad, the tanks lie across it.
  const heading = headingOf(PAD.x - here.x, PAD.z - here.z);
  const f = frameAt(here.x, here.z, heading);
  const n = site.rich ? 12 : 8;
  const reach = Math.hypot(PAD.x - here.x, PAD.z - here.z);

  const bullet = (x: number, z: number, length: number, r: number, label: string): void => {
    const cy = r + 0.72;
    const apothem = r * Math.cos(Math.PI / n);
    for (const end of [-1, 1]) {
      solid.box(0.46, cy - 0.3, r * 1.72, KIT.dark, { p: [x + end * length * 0.3, (cy - 0.3) / 2, z] });
      solid.box(0.56, 0.1, r * 1.9, KIT.steel, { p: [x + end * length * 0.3, 0.05, z] });
      solid.ball(r, n, 4, KIT.shade, { p: [x + (end * length) / 2, cy, z], s: [0.42, 1, 1] });
      solid.cyl(r + 0.035, r + 0.035, 0.42, n, KIT.amber, { p: [x + end * length * 0.4, cy, z], r: ALONG_X });
    }
    solid.cyl(r, r, length, n, KIT.white, { p: [x, cy, z], r: ALONG_X });
    solid.cyl(r + 0.05, r + 0.05, 0.1, n, KIT.dark, { p: [x, cy, z], r: ALONG_X });
    // Relief valve and a lifting eye on top; a level gauge and the feed pipe on the pad side.
    solid.box(0.9, 0.1, 0.5, KIT.steel, { p: [x - 0.9, cy + r + 0.03, z] });
    solid.cyl(0.1, 0.14, 0.36, 6, KIT.amber, { p: [x - 0.9, cy + r + 0.24, z] });
    lamps.box(0.12, 0.62, 0.06, hdr(PALETTE.accent2, 1.5), { p: [x + length * 0.22, cy, z - apothem - 0.02] });
    solid.rod([x + 1.2, cy - r * 0.68, z - r * 0.68], [x + 1.2, 0.45, z - r * 0.68], 0.09, 6, KIT.steel);
    solid.rod([x + 1.2, 0.45, z - r * 0.68], [x + 1.2, 0.45, -1.7], 0.09, 6, KIT.steel);
    stencil(site, f, label, [x - 0.4, cy + 0.1, z - apothem - 0.03], 0.42, KIT.dark, -1);
    site.box(f.point(x, (cy + r) / 2, z), [length / 2 + r * 0.42, (cy + r) / 2, r], heading);
    for (const along of [-length * 0.34, 0, length * 0.34]) {
      const p = f.point(x + along, 0, z);
      site.claim(`fuel tank ${label}`, p[0], p[2], r + 0.2);
    }
  };

  site.stand(here.x, here.z, heading, () => {
    bullet(0.8, 0.5, 6.2, 1.25, 'FUEL 1');
    bullet(0.4, 3.8, 5.6, 1.25, 'FUEL 2');

    // The tall tank, with its ladder on the pad side.
    const tx = -4.7;
    const tz = 1.8;
    const tr = 1.35;
    const th = 4.2;
    solid.cyl(tr + 0.12, tr + 0.2, 0.4, n, KIT.dark, { p: [tx, 0.2, tz] });
    solid.cyl(tr, tr, th - 0.4, n, KIT.white, { p: [tx, 0.4 + (th - 0.4) / 2, tz] });
    solid.ball(tr, n, 3, KIT.shade, { p: [tx, th, tz], s: [1, 0.42, 1] }, 0, HALF_PI);
    solid.cyl(tr + 0.035, tr + 0.035, 0.5, n, KIT.amber, { p: [tx, th - 0.7, tz] });
    solid.cyl(tr + 0.05, tr + 0.05, 0.1, n, KIT.dark, { p: [tx, 1.5, tz] });
    solid.cyl(0.2, 0.26, 0.3, 6, KIT.steel, { p: [tx, th + tr * 0.42 + 0.1, tz] });
    const ladder = tz - tr * Math.cos(Math.PI / n) - 0.09;
    for (const side of [-1, 1]) solid.box(0.05, th - 0.5, 0.05, KIT.steel, { p: [tx + side * 0.24, 0.4 + (th - 0.5) / 2, ladder] });
    for (let y = 0.8; y < th - 0.2; y += 0.42) solid.box(0.48, 0.04, 0.04, KIT.steel, { p: [tx, y, ladder] });
    lamps.box(0.12, 1.5, 0.06, hdr(PALETTE.accent2, 1.5), { p: [tx + 0.75, 2.2, tz - tr * 0.86] });
    solid.rod([tx + 0.9, 0.45, tz - tr * 0.8], [tx + 0.9, 0.45, -1.7], 0.09, 6, KIT.steel);

    // The manifold along the front: header, supports, three valves.
    solid.rod([-4.2, 0.45, -1.7], [3.2, 0.45, -1.7], 0.13, 6, KIT.steel);
    for (const x of [-3.9, -1.6, 0.6, 2.9]) solid.box(0.24, 0.34, 0.34, KIT.dark, { p: [x, 0.17, -1.7] });
    for (const x of [-2.7, -0.4, 1.8]) {
      solid.cyl(0.035, 0.035, 0.42, 5, KIT.dark, { p: [x, 0.74, -1.7] });
      solid.torus(0.2, 0.045, 4, 8, KIT.amber, { p: [x, 0.96, -1.7], r: LIE });
    }
    // The pump: where the hose to the pad starts.
    solid.box(1.7, 0.2, 1.1, KIT.dark, { p: [3.3, 0.1, -2.5] });
    solid.box(1.4, 0.8, 0.84, KIT.white, { p: [3.3, 0.6, -2.5] });
    solid.box(1.44, 0.14, 0.88, KIT.amber, { p: [3.3, 0.82, -2.5] });
    solid.cyl(0.26, 0.26, 0.5, 8, KIT.steel, { p: [3.3, 1.2, -2.5] });
    lamps.box(0.12, 0.12, 0.05, hdr('#8dffb5', 1.5), { p: [2.95, 0.6, -2.94] });
    lamps.box(0.12, 0.12, 0.05, hdr(KIT.amber, 1.6), { p: [3.2, 0.6, -2.94] });

    // The hose: across the open ring to a coupling at the rim of the pad. It lies on the
    // ground and has no collider: drive over it.
    const end = -(reach - PAD.radius - 1.1);
    const path: readonly (readonly [number, number])[] = [
      [3.3, -3.0],
      [2.7, -4.6],
      [3.3, -6.6],
      [2.2, -8.6],
      [1.5, end + 1.6],
      [0.5, end],
    ];
    for (let i = 0; i + 1 < path.length; i++) {
      solid.rod([path[i][0], 0.07, path[i][1]], [path[i + 1][0], 0.07, path[i + 1][1]], 0.065, 5, KIT.dark);
      solid.ball(0.085, 5, 3, i % 2 === 0 ? KIT.amber : KIT.dark, { p: [path[i + 1][0], 0.075, path[i + 1][1]] });
    }
    solid.cyl(0.3, 0.36, 0.07, 8, KIT.dark, { p: [0.5, 0.035, end - 0.2] });
    solid.cyl(0.2, 0.2, 0.05, 8, KIT.amber, { p: [0.5, 0.08, end - 0.2] });
  });
  const pump = f.point(3.3, 0.5, -2.5);
  site.box(pump, [0.85, 0.75, 0.55], heading);
  site.claim('fuel pump', pump[0], pump[2], 1.0);
  site.drum(f.point(-4.7, 2.3, 1.8), 2.3, 1.5);
  const tall = f.point(-4.7, 0, 1.8);
  site.claim('tall tank', tall[0], tall[2], 1.6);
  site.box(f.point(-0.5, 0.35, -1.7), [3.8, 0.35, 0.26], heading);

  // Hazard border on the ground round the farm, and what it is.
  paint.pushAt(here.x, here.z, heading);
  const x0 = -6.7;
  const x1 = 4.7;
  const z0 = -3.6;
  const z1 = 5.7;
  const dash = (ax: number, az: number, bx: number, bz: number): void => {
    const length = Math.hypot(bx - ax, bz - az);
    const count = Math.max(2, Math.round(length / 1.1));
    for (let i = 0; i < count; i++) {
      paint.stripe(ax, az, (bx - ax) / length, (bz - az) / length, ((i + 0.5) * length) / count, (length / count) * 0.98, 0.3, i % 2 === 0 ? KIT.amber : KIT.dark, PAINT_Y);
    }
  };
  dash(x0, z0, x1, z0);
  dash(x1, z0, x1, z1);
  dash(x1, z1, x0, z1);
  dash(x0, z1, x0, z0);
  paint.pop();
  const word = site.atlas.add('FUEL', TEXT.display);
  site.words.add(word, { at: f.point(-1.6, PAINT_OVER, -4.7), right: f.dir(-1, 0), up: f.dir(0, 1), height: boxForCap(0.5), stretch: 1.7, color: KIT.white });
}

/* ------------------------------------------------------------------- mast */

export const MAST = { height: 14.4, beacon: 14.72 } as const;

/** Returns where the beacon sits (scene coordinates), for the instanced lights. */
export function sculptMast(site: Site): V3 {
  const { solid, lamps } = site;
  const here = spot(SPOTS.mast.east, SPOTS.mast.south);
  const f = frameAt(here.x, here.z, 0);
  const H = MAST.height;
  const foot = 0.4;
  const bays = site.rich ? 7 : 5;
  const bay = (H - foot) / bays;
  const halfAt = (y: number): number => 0.95 + ((0.2 - 0.95) * (y - foot)) / (H - foot);
  const corner = (i: number, y: number): V3 => {
    const a = (i / 3) * TAU + Math.PI / 6;
    return [Math.sin(a) * halfAt(y), y, -Math.cos(a) * halfAt(y)];
  };
  site.stand(here.x, here.z, 0, () => {
    solid.box(2.5, foot, 2.5, KIT.dark, { p: [0, foot / 2, 0] });
    for (let b = 0; b < bays; b++) {
      const ya = foot + b * bay;
      const yb = ya + bay;
      const tone = b % 2 === 0 ? KIT.amber : KIT.white;
      for (let i = 0; i < 3; i++) {
        solid.beam(corner(i, ya), corner(i, yb), 0.12, 0.12, tone);
        solid.beam(corner(i, yb), corner((i + 1) % 3, yb), 0.06, 0.06, KIT.shade);
        if (site.rich) solid.beam(corner(i, ya), corner((i + 1) % 3, yb), 0.05, 0.05, KIT.shade);
      }
    }
    solid.cyl(0.26, 0.3, 0.16, 6, KIT.dark, { p: [0, H + 0.08, 0] });
    solid.cyl(0.02, 0.05, 1.5, 5, KIT.dark, { p: [0.14, H + 0.9, 0] });
    // Two drum antennas and a dish, the way a relay carries them.
    solid.cyl(0.6, 0.6, 0.3, 10, KIT.white, { p: [0.72, 10.6, 0], r: ALONG_X });
    solid.cyl(0.64, 0.64, 0.08, 10, KIT.amber, { p: [0.9, 10.6, 0], r: ALONG_X });
    solid.cyl(0.5, 0.5, 0.28, 10, KIT.white, { p: [-0.3, 12.1, -0.62], r: [HALF_PI, 0, 0.5] });
    solid.cyl(0.54, 0.54, 0.08, 10, KIT.amber, { p: [-0.38, 12.1, -0.76], r: [HALF_PI, 0, 0.5] });
    solid.push({ p: [-0.5, 7.2, 0.9], r: [0.9, -0.5, 0] });
    solid.lathe(
      [
        [0.06, 0],
        [0.6, 0.1],
        [1.0, 0.34],
        [1.1, 0.48],
      ],
      10,
      KIT.white,
    );
    solid.lathe(
      [
        [1.1, 0.48],
        [0.98, 0.36],
        [0.58, 0.14],
        [0.06, 0.05],
      ],
      10,
      KIT.shade,
    );
    solid.cyl(0.03, 0.03, 0.8, 4, KIT.dark, { p: [0, 0.45, 0] });
    solid.ball(0.1, 5, 3, KIT.amber, { p: [0, 0.86, 0] });
    solid.pop();
    solid.beam([0, 7.0, 0.3], [-0.5, 7.2, 0.9], 0.08, 0.08, KIT.dark);
    // Guys, each to a weighted anchor.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + Math.PI / 6;
      const ax = Math.sin(a) * 4.3;
      const az = -Math.cos(a) * 4.3;
      solid.rod(corner(i, 9.4), [ax, 0.5, az], 0.022, 4, KIT.dark);
      solid.box(0.66, 0.5, 0.66, KIT.dark, { p: [ax, 0.25, az] });
      solid.box(0.7, 0.08, 0.7, KIT.amber, { p: [ax, 0.54, az] });
    }
    // The cabinet at its foot.
    solid.box(1.3, 1.5, 0.8, KIT.white, { p: [1.0, 0.75 + foot, -1.9] });
    solid.box(1.34, 0.16, 0.84, KIT.amber, { p: [1.0, 1.3 + foot, -1.9] });
    solid.box(1.4, 0.06, 0.9, KIT.dark, { p: [1.0, 1.53 + foot, -1.9] });
    for (let i = 0; i < 4; i++) solid.box(0.8, 0.04, 0.03, KIT.dark, { p: [1.0, 0.5 + foot + i * 0.12, -2.31] });
    lamps.box(0.1, 0.1, 0.04, hdr('#8dffb5', 1.5), { p: [1.45, 1.05 + foot, -2.31] });
    solid.box(1.7, foot, 1.2, KIT.dark, { p: [1.0, foot / 2, -1.9] });
  });
  stencil(site, f, 'COMMS', [1.0, 1.3 + foot, -2.33], 0.085, KIT.dark, -1);
  site.box([here.x, H / 2, here.z], [1.02, H / 2, 1.02]);
  site.claim('mast', here.x, here.z, 1.5);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 6;
    const p = f.point(Math.sin(a) * 4.3, 0.29, -Math.cos(a) * 4.3);
    site.box(p, [0.35, 0.29, 0.35]);
    site.claim('mast anchor', p[0], p[2], 0.45);
  }
  const cabinet = f.point(1.0, 1.0, -1.9);
  site.box(cabinet, [0.8, 1.0, 0.55]);
  site.claim('mast cabinet', cabinet[0], cabinet[2], 0.9);
  return [here.x, MAST.beacon, here.z];
}

/* ------------------------------------------------------------- cargo yard */

export interface CargoYard {
  /** Places for loose cargo on the open side of the yard: scene x, z and a heading. */
  loose: { x: number; z: number; heading: number }[];
}

export function sculptCargoYard(site: Site): CargoYard {
  const { solid, lamps, paint } = site;
  const here = spot(SPOTS.cargo.east, SPOTS.cargo.south);
  // Its own space: -Z faces the pad.
  const heading = headingOf(PAD.x - here.x, PAD.z - here.z);
  const f = frameAt(here.x, here.z, heading);
  const n = site.rich ? 10 : 8;

  const pod = (x: number, z: number, lean: V3, seed: number): void => {
    solid.push({ p: [x, 0, z], r: lean });
    // Heat shield (burnt), body, shoulder, docking ring.
    solid.lathe(
      [
        [0.02, 0.1],
        [1.02, 0.16],
        [1.32, 0.56],
      ],
      n,
      KIT.scorch,
    );
    solid.lathe(
      [
        [1.32, 0.56],
        [1.32, 1.72],
        [0.58, 2.46],
        [0.52, 2.7],
        [0.02, 2.7],
      ],
      n,
      KIT.white,
    );
    solid.cyl(1.35, 1.35, 0.3, n, KIT.amber, { p: [0, 1.5, 0] });
    solid.cyl(0.56, 0.56, 0.1, n, KIT.dark, { p: [0, 2.74, 0] });
    // Hatch on the front, with its status lamp.
    const turn = hash(seed) * TAU;
    solid.push({ r: [0, turn, 0] });
    solid.box(0.95, 0.96, 0.08, KIT.shade, { p: [0, 1.02, -1.3] });
    solid.box(0.06, 0.3, 0.06, KIT.dark, { p: [0.3, 1.02, -1.36] });
    lamps.push({ p: [x, 0, z], r: lean });
    lamps.push({ r: [0, turn, 0] });
    lamps.box(0.3, 0.07, 0.05, hdr(PALETTE.accent2, 1.5), { p: [0, 1.64, -1.3] });
    lamps.pop();
    lamps.pop();
    solid.pop();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + turn;
      solid.beam([Math.sin(a) * 1.1, 0.5, Math.cos(a) * 1.1], [Math.sin(a) * 1.75, 0.04, Math.cos(a) * 1.75], 0.1, 0.1, KIT.steel);
      solid.cyl(0.26, 0.3, 0.08, 6, KIT.dark, { p: [Math.sin(a) * 1.75, 0.04, Math.cos(a) * 1.75] });
    }
    solid.pop();
    const p = f.point(x, 1.4, z);
    site.drum(p, 1.4, 1.4);
    site.claim('cargo pod', p[0], p[2], 1.8);
  };

  const crate = (x: number, y: number, z: number, edge: number, face: string, strap: string, turn: number): void => {
    solid.push({ p: [x, y, z], r: [0, turn, 0] });
    solid.box(edge * 0.96, edge * 0.96, edge * 0.96, face, { p: [0, edge / 2, 0] });
    const t = edge * 0.1;
    const o = (edge - t) / 2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) solid.box(t, edge, t, KIT.dark, { p: [sx * o, edge / 2, sz * o] });
    solid.box(edge * 0.24, edge * 0.03, edge * 1.0, strap, { p: [0, edge * 0.985, 0] });
    for (const sz of [-1, 1]) solid.box(edge * 0.24, edge * 0.98, edge * 0.03, strap, { p: [0, edge / 2, sz * edge * 0.49] });
    solid.pop();
  };

  site.stand(here.x, here.z, heading, () => {
    pod(-3.1, 2.2, [0, 0, 0], 1);
    pod(3.2, 2.8, [0.13, 0, 0.07], 2);

    // The second pod's parachute, lying where it came down: gores fanned out on the ground.
    const gores = site.rich ? 9 : 6;
    const apex: V3 = [3.3, 0.42, 4.2];
    for (let i = 0; i < gores; i++) {
      const a0 = -0.85 + (i / gores) * 1.7;
      const a1 = -0.85 + ((i + 1) / gores) * 1.7;
      const r0 = 2.3 + hash(i + 60) * 0.7;
      const r1 = 2.3 + hash(i + 61) * 0.7;
      const p0: V3 = [apex[0] + Math.sin(a0) * r0, 0.1 + (i % 2) * 0.14, apex[2] + Math.cos(a0) * r0];
      const p1: V3 = [apex[0] + Math.sin(a1) * r1, 0.1 + ((i + 1) % 2) * 0.14, apex[2] + Math.cos(a1) * r1];
      solid.tri(apex, p0, p1, i % 2 === 0 ? KIT.amberDeep : KIT.white);
    }
    solid.rod([3.3, 2.5, 3.2], apex, 0.02, 4, KIT.dark);

    // What has been unloaded so far, strapped down under a sheet.
    crate(-0.2, 0, 3.9, 1.4, KIT.white, KIT.amber, 0.1);
    crate(-0.15, 1.4, 3.95, 1.0, KIT.amber, KIT.white, 0.5);
    crate(1.2, 0, 4.1, 1.0, KIT.darkLight, KIT.amber, -0.2);
    if (site.rich) {
      crate(-1.5, 0, 4.4, 1.0, KIT.shade, KIT.amber, 0.3);
      solid.box(1.2, 0.06, 1.25, KIT.amberDeep, { p: [1.2, 1.03, 4.1], r: [0, -0.2, 0] });
      solid.box(0.05, 0.7, 1.25, KIT.amberDeep, { p: [1.82, 0.7, 3.98], r: [0, -0.2, 0.12] });
    }
  });
  const stack = f.point(-0.1, 1.0, 4.1);
  site.box(stack, [1.9, 1.0, 0.9], heading);
  site.box(f.point(-0.15, 1.9, 3.95), [0.6, 0.5, 0.6], heading);
  for (const x of [-1.2, 0.9]) {
    const p = f.point(x, 0, 4.1);
    site.claim('cargo stack', p[0], p[2], 1.2);
  }

  // The drop zone, marked out on the ground.
  paint.pushAt(here.x, here.z, heading);
  const x0 = -5.4;
  const x1 = 5.6;
  const z0 = -2.4;
  const z1 = 5.4;
  const corner = (cx: number, cz: number, sx: number, sz: number): void => {
    paint.stripe(cx, cz, sx, 0, 0.9, 1.8, 0.26, KIT.white, PAINT_Y);
    paint.stripe(cx, cz, 0, sz, 0.9, 1.8, 0.26, KIT.white, PAINT_Y);
  };
  corner(x0, z0, 1, 1);
  corner(x1, z0, -1, 1);
  corner(x0, z1, 1, -1);
  corner(x1, z1, -1, -1);
  for (let x = x0 + 2.6; x < x1 - 2.6; x += 1.5) paint.stripe(x, z0, 1, 0, 0.4, 0.8, 0.2, KIT.amber, PAINT_Y);
  paint.pop();
  const word = site.atlas.add('CARGO', TEXT.display);
  site.words.add(word, { at: f.point(0, PAINT_OVER, -3.5), right: f.dir(-1, 0), up: f.dir(0, 1), height: boxForCap(0.5), stretch: 1.7, color: KIT.white });

  const put = (x: number, z: number, turn: number): { x: number; z: number; heading: number } => {
    const p = f.point(x, 0, z);
    return { x: p[0], z: p[2], heading: heading + turn };
  };
  return { loose: [put(-0.9, -0.6, 0.2), put(0.5, -1.2, -0.3), put(1.9, -0.4, 0.6), put(2.8, -1.5, 0), put(-2.4, -1.4, 0), put(0.4, 0.6, 0.1)] };
}

/* ------------------------------------------------------------ solar field */

export function sculptSolarField(site: Site): void {
  const { solid, lamps } = site;
  // Facing the sun: a prop's front is -Z, a bearing runs clockwise from north.
  const heading = (-CONFIG.sky.sunBearing * Math.PI) / 180;
  const tilt = 0.9;
  const shed = spot(SPOTS.shed.east, SPOTS.shed.south);
  const arrays = site.rich ? SPOTS.solar : SPOTS.solar.slice(0, 2);
  arrays.forEach((place, index) => {
    const here = spot(place.east, place.south);
    const f = frameAt(here.x, here.z, heading);
    site.stand(here.x, here.z, heading, () => {
      for (const side of [-1, 1]) {
        const x = side * 2.2;
        solid.beam([x, 0.06, -0.75], [x, 1.5, 0], 0.09, 0.09, KIT.steel);
        solid.beam([x, 0.06, 0.75], [x, 1.5, 0], 0.09, 0.09, KIT.steel);
        solid.box(0.5, 0.08, 0.5, KIT.dark, { p: [x, 0.04, -0.75] });
        solid.box(0.5, 0.08, 0.5, KIT.dark, { p: [x, 0.04, 0.75] });
        solid.box(0.42, 0.24, 0.66, KIT.dust, { p: [x + side * 0.1, 0.2, 0.8], r: [0, 0.3 * side, 0] });
      }
      solid.rod([-2.9, 1.5, 0], [2.9, 1.5, 0], 0.07, 6, KIT.steel);
      solid.push({ p: [0, 1.56, 0], r: [-tilt, 0, 0] });
      solid.box(6.1, 0.06, 2.24, KIT.white);
      // The cells keep their colour (the dust that settles on everything else would grey them
      // out), with a film of their own drifted against the lower edge.
      site.indoors(() => {
        const strip = 2.06 / 3;
        [0.36, 0.15, 0.04].forEach((film, k) => {
          solid.box(5.92, 0.07, strip, blend(KIT.panel, KIT.dust, film), { p: [0, 0.02, (k - 1) * strip] });
        });
        for (let i = 1; i < 6; i++) solid.box(0.045, 0.075, 2.06, blend(KIT.panelLight, KIT.dust, 0.12), { p: [-2.96 + i * (5.92 / 6), 0.022, 0] });
        solid.box(5.92, 0.075, 0.045, blend(KIT.panelLight, KIT.dust, 0.12), { p: [0, 0.022, 0] });
      });
      solid.pop();
      solid.box(0.4, 0.3, 0.3, KIT.dark, { p: [2.2, 1.3, 0.2] });
      lamps.box(0.08, 0.08, 0.04, hdr('#8dffb5', 1.5), { p: [2.2, 1.3, 0.37] });
    });
    site.box(f.point(0, 1.25, 0), [3.05, 1.25, 0.9], heading);
    for (const x of [-2.1, 0, 2.1]) {
      const p = f.point(x, 0, 0);
      site.claim('solar array', p[0], p[2], 1.2);
    }
    // Its cable to the shed, lying on the ground.
    const start = f.point(2.2, 0.05, 0.6);
    const bend: V3 = [(start[0] + shed.x) / 2 + (index - 1) * 0.5, 0.05, (start[2] + shed.z) / 2 + 0.8];
    solid.rod(start, bend, 0.045, 4, KIT.dark);
    solid.rod(bend, [shed.x + 0.9, 0.05, shed.z + (index - 1) * 0.3], 0.045, 4, KIT.dark);
  });

  // The battery shed: its door and lamps face the pad.
  const shedHeading = headingOf(PAD.x - shed.x, PAD.z + 6 - shed.z);
  const s = frameAt(shed.x, shed.z, shedHeading);
  site.stand(shed.x, shed.z, shedHeading, () => {
    solid.box(2.5, 0.16, 1.9, KIT.dark, { p: [0, 0.08, 0] });
    solid.box(2.2, 1.7, 1.6, KIT.white, { p: [0, 1.01, 0] });
    solid.box(2.24, 0.26, 1.64, KIT.amber, { p: [0, 1.5, 0] });
    solid.box(2.4, 0.08, 1.8, KIT.dark, { p: [0, 1.9, 0], r: [0.06, 0, 0] });
    solid.box(0.8, 1.14, 0.06, KIT.shade, { p: [-0.5, 0.75, -0.82] });
    for (let i = 0; i < 4; i++) solid.box(0.66, 0.05, 0.04, KIT.dark, { p: [0.55, 0.6 + i * 0.14, -0.83] });
    for (let i = 0; i < 3; i++) lamps.box(0.1, 0.1, 0.04, hdr(i === 2 ? KIT.amber : '#8dffb5', 1.5), { p: [0.3 + i * 0.22, 1.24, -0.83] });
    solid.box(0.42, 0.24, 0.66, KIT.dust, { p: [1.3, 0.12, 0.3], r: [0, 0.2, 0] });
  });
  stencil(site, s, 'POWER', [0, 1.5, -0.84], 0.13, KIT.dark, -1);
  site.box(s.point(0, 1.0, 0), [1.15, 1.0, 0.85], shedHeading);
  site.claim('battery shed', shed.x, shed.z, 1.45);
}

/**
 * Street furniture: the things that give way when the rover rams them.
 *
 * Work lamps, cones, rail fences and the weather station are sculpted into the camp's merged
 * meshes like everything else, so they cost no draw call of their own; each queues a `Carve`
 * that base.ts registers once the meshes exist (`carveBreakable`): rammed, its triangles are
 * lifted out into a twin that falls, and written back when it is put back. The postcard kiosk
 * is here too, but it is a fixture and stays solid.
 */
import * as THREE from 'three';
import { headingOf, KIT, spot, SPOTS } from './layout';
import { HALF_PI, hdr, Sculpt, type V3 } from './sculpt';
import { boxForCap, frameAt, TEXT } from './signage';
import type { Site } from './site';

/* ------------------------------------------------------------------- lamp */

const LAMP_H = 4;

/** A work lamp on a weighted foot. Its arm reaches out towards `heading`. */
export function sculptLamp(site: Site, x: number, z: number, heading: number): void {
  const { solid, lamps } = site;
  const f = frameAt(x, z, heading);
  const H = LAMP_H;
  site.stand(x, z, heading, () => {
    solid.box(0.5, 0.14, 0.5, KIT.dark, { p: [0, 0.07, 0] });
    solid.box(0.34, 0.2, 0.56, KIT.dust, { p: [0.17, 0.24, 0.05], r: [0, 0.4, 0.1] });
    solid.box(0.34, 0.2, 0.56, KIT.shade, { p: [-0.15, 0.24, -0.04], r: [0, -0.7, -0.08] });
    solid.cyl(0.05, 0.075, H - 0.14, 6, KIT.white, { p: [0, 0.14 + (H - 0.14) / 2, 0] });
    solid.cyl(0.1, 0.1, 0.16, 6, KIT.amber, { p: [0, 1.3, 0] });
    solid.beam([0, H - 0.12, 0], [0, H + 0.02, -0.62], 0.06, 0.06, KIT.white);
    // The head: a hooded panel that shines down, with a lit edge so it reads from far off.
    solid.box(0.62, 0.05, 0.46, KIT.white, { p: [0, H + 0.1, -0.82] });
    solid.box(0.58, 0.12, 0.42, KIT.dark, { p: [0, H + 0.02, -0.82] });
    lamps.box(0.48, 0.05, 0.32, hdr(KIT.window, 2), { p: [0, H - 0.06, -0.82] });
    lamps.box(0.6, 0.07, 0.035, hdr(KIT.window, 1.8), { p: [0, H + 0.02, -1.045] });
    for (const side of [-1, 1]) lamps.box(0.035, 0.07, 0.3, hdr(KIT.window, 1.8), { p: [side * 0.305, H + 0.02, -0.86] });
    // A small panel keeps it charged.
    solid.box(0.5, 0.03, 0.36, KIT.panel, { p: [0, H + 0.34, 0.1], r: [0.5, 0, 0] });
    solid.cyl(0.02, 0.02, 0.34, 4, KIT.dark, { p: [0, H + 0.16, 0.02] });
  });
  const pole = site.drum([x, H / 2, z], H / 2, 0.1);
  const foot = site.box([x, 0.09, z], [0.25, 0.09, 0.25], heading);
  const middle = f.point(0, 0, -0.38);
  site.claim('lamp', x, z, 0.3);
  site.carve({
    kind: 'post',
    lit: true,
    region: { x: middle[0], z: middle[2], halfX: 0.44, halfZ: 0.8, heading, y0: 0.01, y1: H + 0.7 },
    stumpTop: 0.42,
    colliders: [pole, foot],
    radius: 0.3,
    height: H,
    mass: 14,
  });
}

/* ------------------------------------------------------------------- cone */

/** A marker cone: anything faster than a crawl sends it flying. */
export function sculptCone(site: Site, x: number, z: number, heading = 0): void {
  const { solid } = site;
  site.stand(x, z, heading, () => {
    solid.box(0.52, 0.05, 0.52, KIT.dark, { p: [0, 0.025, 0] });
    solid.cyl(0.15, 0.2, 0.27, 6, KIT.amber, { p: [0, 0.185, 0] });
    solid.cyl(0.1, 0.15, 0.25, 6, KIT.white, { p: [0, 0.445, 0] });
    solid.cyl(0.055, 0.1, 0.25, 6, KIT.amber, { p: [0, 0.695, 0] });
    solid.cyl(0.065, 0.065, 0.04, 6, KIT.dark, { p: [0, 0.84, 0] });
  });
  const f = frameAt(x, z, heading);
  const points: V3[] = [];
  for (const y of [0, 0.06]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) points.push(f.point(sx * 0.26, y, sz * 0.26));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) points.push(f.point(sx * 0.05, 0.86, sz * 0.05));
  const hull = site.hull(points);
  if (!hull) return;
  site.carve({
    kind: 'cone',
    region: { x, z, halfX: 0.32, halfZ: 0.32, heading, y0: -0.02, y1: 0.95 },
    colliders: [hull],
    radius: 0.3,
    height: 0.86,
    mass: 2.5,
    impact: 'soft',
  });
}

/* ------------------------------------------------------------------- rail */

/** A light two-bar fence, `length` metres long, running across its heading. */
export function sculptRail(site: Site, x: number, z: number, heading: number, length = 3): void {
  const { solid } = site;
  site.stand(x, z, heading, () => {
    for (const end of [-1, 1]) {
      const px = end * (length / 2 - 0.1);
      solid.box(0.36, 0.05, 0.36, KIT.dark, { p: [px, 0.025, 0] });
      solid.box(0.12, 0.94, 0.12, KIT.dark, { p: [px, 0.5, 0] });
      solid.box(0.17, 0.07, 0.17, KIT.amber, { p: [px, 1.0, 0] });
    }
    solid.box(length - 0.22, 0.1, 0.07, KIT.white, { p: [0, 0.84, 0] });
    solid.box(length - 0.22, 0.1, 0.07, KIT.white, { p: [0, 0.44, 0] });
    solid.box(length * 0.34, 0.3, 0.05, KIT.amber, { p: [0, 0.64, 0] });
    for (const dx of [-1, 0, 1]) solid.box(0.09, 0.34, 0.06, KIT.dark, { p: [dx * length * 0.105, 0.64, 0], r: [0, 0, 0.6] });
  });
  const bar = site.box([x, 0.52, z], [length / 2, 0.52, 0.09], heading);
  site.claim('rail', x, z, 0.4);
  site.carve({
    kind: 'rail',
    region: { x, z, halfX: length / 2 + 0.06, halfZ: 0.24, heading, y0: -0.02, y1: 1.15 },
    colliders: [bar],
    mass: 5 * length,
  });
}

/* -------------------------------------------------------- weather station */

export interface WeatherStation {
  /** Geometry of the anemometer's rotor, about its own axis; the caller spins and disposes it. */
  rotor: THREE.BufferGeometry;
  /** Where the rotor's hub sits, scene coordinates. */
  hub: V3;
}

/**
 * A tripod with a vane, an instrument box and an anemometer. The rotor turns, so it is a mesh
 * of its own; `hooks` tell the caller when the station is knocked down and put back, to hide
 * and show it.
 */
export function sculptWeatherStation(site: Site, hooks: { onBreak(): void; onRestore(): void }): WeatherStation {
  const { solid, lamps } = site;
  const here = spot(SPOTS.weather.east, SPOTS.weather.south);
  const heading = 0.5;
  const f = frameAt(here.x, here.z, heading);
  const H = 3.3;
  site.stand(here.x, here.z, heading, () => {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      solid.beam([Math.sin(a) * 0.52, 0.03, Math.cos(a) * 0.52], [0, 1.1, 0], 0.05, 0.05, KIT.steel);
      solid.box(0.2, 0.05, 0.2, KIT.dark, { p: [Math.sin(a) * 0.52, 0.025, Math.cos(a) * 0.52] });
    }
    solid.cyl(0.035, 0.045, H - 1.0, 6, KIT.white, { p: [0, 1.0 + (H - 1.0) / 2, 0] });
    solid.box(1.5, 0.05, 0.05, KIT.white, { p: [0, H - 0.1, 0] });
    // Louvred instrument box, a small panel, and the vane.
    solid.box(0.36, 0.44, 0.3, KIT.white, { p: [0, 1.75, -0.16] });
    for (let i = 0; i < 4; i++) solid.box(0.4, 0.03, 0.34, KIT.shade, { p: [0, 1.6 + i * 0.1, -0.16] });
    solid.box(0.44, 0.03, 0.34, KIT.panel, { p: [0, 2.35, 0.14], r: [0.6, 0, 0] });
    lamps.box(0.06, 0.06, 0.03, hdr('#8dffb5', 1.5), { p: [0.1, 1.9, -0.32] });
    solid.cyl(0.02, 0.02, 0.3, 4, KIT.dark, { p: [-0.7, H + 0.05, 0] });
    solid.box(0.5, 0.2, 0.02, KIT.amber, { p: [-0.7, H + 0.24, 0.16], r: [0, 0.3, 0] });
    solid.cyl(0.02, 0.02, 0.26, 4, KIT.dark, { p: [0.7, H + 0.03, 0] });
  });
  const pole = site.drum([here.x, H / 2, here.z], H / 2, 0.12);
  const foot = site.box([here.x, 0.5, here.z], [0.4, 0.5, 0.4], heading);
  site.claim('weather station', here.x, here.z, 0.6);
  site.carve({
    kind: 'post',
    region: { x: here.x, z: here.z, halfX: 0.98, halfZ: 0.62, heading, y0: -0.02, y1: H + 0.7 },
    colliders: [pole, foot],
    radius: 0.5,
    height: H,
    mass: 12,
    onBreak: hooks.onBreak,
    onRestore: hooks.onRestore,
  });

  const rotor = new Sculpt();
  rotor.cyl(0.05, 0.05, 0.08, 6, KIT.dark);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    rotor.beam([0, 0, 0], [Math.sin(a) * 0.34, 0, Math.cos(a) * 0.34], 0.02, 0.02, KIT.dark);
    rotor.ball(0.085, 5, 3, i === 0 ? KIT.amber : KIT.white, { p: [Math.sin(a) * 0.34, 0, Math.cos(a) * 0.34], r: [0, a + HALF_PI, HALF_PI] }, 0, HALF_PI);
  }
  return { rotor: rotor.build(), hub: f.point(0.7, H + 0.2, 0) };
}

/* ------------------------------------------------------------------ kiosk */

/** A flat rectangle that carries part of the screens' texture: its corners as its reader sees them. */
export interface ScreenQuad {
  bottomLeft: V3;
  bottomRight: V3;
  topRight: V3;
  topLeft: V3;
}

export interface Kiosk {
  screen: ScreenQuad;
  /** Tip of its aerial, where its lamp sits. */
  lamp: V3;
}

/** The postcard terminal: a hooded screen on a pedestal, facing its pad. */
export function sculptKiosk(site: Site): Kiosk {
  const { solid } = site;
  const here = spot(SPOTS.kiosk.east, SPOTS.kiosk.south);
  const pad = spot(SPOTS.kioskPad.east, SPOTS.kioskPad.south);
  const heading = headingOf(pad.x - here.x, pad.z - here.z);
  const f = frameAt(here.x, here.z, heading);
  const lean = 0.2;
  const cy = 1.86;
  site.stand(here.x, here.z, heading, () => {
    solid.box(1.7, 0.16, 1.0, KIT.dark, { p: [0, 0.08, 0.05] });
    solid.box(1.1, 1.06, 0.5, KIT.white, { p: [0, 0.69, 0.1] });
    solid.box(1.14, 0.2, 0.54, KIT.amber, { p: [0, 1.02, 0.1] });
    solid.box(0.5, 0.06, 0.05, KIT.dark, { p: [0, 0.72, -0.16] });
    solid.push({ p: [0, cy, 0.08], r: [lean, 0, 0] });
    solid.box(1.86, 1.32, 0.14, KIT.dark);
    solid.box(1.96, 0.07, 0.5, KIT.white, { p: [0, 0.69, -0.16] });
    for (const side of [-1, 1]) solid.box(0.07, 1.32, 0.34, KIT.white, { p: [side * 0.96, 0, -0.08] });
    solid.pop();
    solid.cyl(0.018, 0.035, 1.5, 4, KIT.dark, { p: [0.8, 3.2, 0.2] });
    solid.box(0.42, 0.24, 0.66, KIT.dust, { p: [-0.6, 0.28, 0.34], r: [0, 0.3, 0] });
  });
  const entry = site.atlas.add('POSTCARDS', TEXT.display);
  site.signs.add(entry, { at: f.point(0, 1.02, -0.18), right: f.dir(-1, 0), up: [0, 1, 0], height: boxForCap(0.1), color: KIT.dark });
  site.box(f.point(0, 1.3, 0.08), [0.96, 1.3, 0.42], heading);
  site.claim('postcard kiosk', here.x, here.z, 1.05);

  // The screen's corners: on the housing's front, which leans back by `lean`.
  const corner = (u: number, v: number): V3 => {
    const z = -0.076;
    const y = cy + v * Math.cos(lean) - z * Math.sin(lean);
    const depth = 0.08 + v * Math.sin(lean) + z * Math.cos(lean);
    return f.point(-u, y, depth);
  };
  return {
    screen: { bottomLeft: corner(-0.84, -0.59), bottomRight: corner(0.84, -0.59), topRight: corner(0.84, 0.59), topLeft: corner(-0.84, 0.59) },
    lamp: f.point(0.8, 3.98, 0.2),
  };
}

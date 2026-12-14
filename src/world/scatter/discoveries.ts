/**
 * Eight things to find off the roads. Each has a beacon pad, a card and a small reaction to
 * the interact key, and each claims its ground so the boulders keep their distance.
 *
 *   1  an old probe, half buried beside the crater it bounced out of
 *   2  a lookout on the rise south of the landing pad, facing the home planet across the outpost
 *   3  a maker's mark: how this world was built
 *   4  a sun farm feeding the lamp posts
 *   5  a survey camp on the floor of the biggest crater
 *
 * and three in the outer land, each within sight of a ring road:
 *
 *   6  a cairn garden: stacks of balanced stones round the lip of a crater
 *   7  a sundial on high ground, for a sun that never moves
 *   8  a fresh arrival: a meteorite still warm in its own crater, in the field of boulders it threw
 *
 * Where they go is worked out from the zones, the roads, the craters and the sky, not written
 * down as coordinates, so they move with the map.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG, PALETTE, zoneById } from '../../config';
import {
  addStaticColliders,
  headingTo,
  makeBarrel,
  makeBillboard,
  makeCanister,
  makeCrate,
  makeFlag,
  makePylon,
  makeBall,
  makeRock,
  makeSolarArray,
  paintMaterial,
  type ColliderSpec,
  type PropMeta,
  type PropSet,
} from '../props';
import { holo } from '../materials';
import { makeLabel } from '../text';
import type { CardData, GameContext } from '../../types';
import type { Glints } from './glints';
import type { Stones } from './stones';
import { sampleTrack, type Wayfinding } from './wayfinding';
import { Bin, HALF_PI, Mold, TAU, ZONE_MARGIN, createRandom, groundQuaternion, hdrGain, instanced, levelSpot, meshesOf, range, type Site } from './shared';

/** Beacons and cards of the discoveries share this colour, apart from every zone's. */
const TINT = PALETTE.glass;
/** Beacon pads, loose props and cables are only drawn while the camera is this close: beyond it they are specks. */
const MINOR_RANGE = 130;

const C = {
  hull: PALETTE.hull,
  shade: PALETTE.hullShade,
  trim: PALETTE.trim,
  trimLight: PALETTE.trimLight,
  foil: PALETTE.foil,
  orange: PALETTE.accent,
  teal: PALETTE.accent2,
  yellow: PALETTE.accent3,
  floor: PALETTE.groundDark,
  rock: PALETTE.rock,
  rockDark: PALETTE.rockDark,
} as const;

type V3 = readonly [number, number, number];

/** A spot on the map with a facing, and the ground around it in its own coordinates (front is -Z). */
interface Frame {
  x: number;
  z: number;
  heading: number;
  /** World position of a local offset. */
  wx(lx: number, lz: number): number;
  wz(lx: number, lz: number): number;
  /** Ground height at a local offset, relative to the ground at the origin. */
  rise(lx: number, lz: number): number;
}

interface Part {
  update?(dt: number, elapsed: number): void;
}

export interface Discoveries {
  /** Where each one stands, for whoever wants to pass by (the patrol drone does). */
  readonly sites: readonly { x: number; z: number }[];
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export function createDiscoveries(
  ctx: GameContext,
  site: Site,
  stones: Stones,
  props: PropSet,
  glints: Glints,
  wayfinding: Wayfinding,
  parent: THREE.Object3D,
): Discoveries {
  const bin = new Bin();
  const colliders: RAPIER.Collider[] = [];
  const terrain = ctx.terrain;
  const still = ctx.reducedMotion;
  const paint = paintMaterial();
  // Vertex colours carry the brightness, so every light of every discovery shares one material.
  const lightMaterial = bin.own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));

  const frameAt = (x: number, z: number, heading: number): Frame => {
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const y = terrain.heightAt(x, z);
    const wx = (lx: number, lz: number): number => x + lx * cos + lz * sin;
    const wz = (lx: number, lz: number): number => z - lx * sin + lz * cos;
    return { x, z, heading, wx, wz, rise: (lx, lz) => terrain.heightAt(wx(lx, lz), wz(lx, lz)) - y };
  };

  /** A one-off prop the kit can place: painted and lit geometry plus colliders in kit form. */
  const assemble = (kind: string, body: Mold, lights: Mold | null, specs: ColliderSpec[]): THREE.Group => {
    const group = new THREE.Group();
    group.name = kind;
    const owned: { dispose(): void }[] = [];
    const geometry = body.build();
    const mesh = new THREE.Mesh(geometry, paint);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    owned.push(geometry);
    if (lights && !lights.empty) {
      const lit = lights.build();
      group.add(new THREE.Mesh(lit, lightMaterial));
      owned.push(lit);
    }
    group.userData.prop = { kind, colliders: specs, owned } satisfies PropMeta;
    return group;
  };

  const minors: { x: number; z: number; object: THREE.Object3D }[] = [];
  /** Small parts of a discovery at (x, z): hidden while the camera is far away. */
  const minor = (x: number, z: number, ...objects: THREE.Object3D[]): void => {
    for (const object of objects) minors.push({ x, z, object });
  };

  const box = (half: V3, at: V3, rot?: V3): ColliderSpec => ({ shape: 'box', half, at, rot });
  const drum = (halfHeight: number, radius: number, at: V3, rot?: V3): ColliderSpec => ({ shape: 'cylinder', halfHeight, radius, at, rot });

  /** A kit beacon pad lying on the ground (or at `y`), wired to a card and a reaction. */
  const beacon = (
    id: string,
    x: number,
    z: number,
    card: Omit<CardData, 'accent'>,
    prompt: string,
    react: () => void,
    opts: { y?: number; radius?: number; trail?: boolean } = {},
  ): void => {
    const shown: CardData = { ...card, accent: TINT };
    cards.push(shown);
    const pad = props.beacon(
      {
        id: `scatter-${id}`,
        position: new THREE.Vector3(x, opts.y ?? terrain.heightAt(x, z), z),
        radius: opts.radius ?? 3,
        prompt,
        card: shown,
        onActivate: () => {
          ctx.audio?.play('ping');
          react();
        },
      },
      { color: TINT, radius: 1.6 },
    );
    minor(x, z, pad.object);
    if (opts.trail ?? true) wayfinding.addTrail(x, z, TINT);
    if (opts.y !== undefined) pad.object.position.y = opts.y + 0.012;
    else {
      // On open ground the pad follows the slope, or one edge of it would be buried.
      groundQuaternion(terrain, x, z, 0, pad.object.quaternion);
      pad.object.position.y += 0.03;
    }
  };

  const parts: Part[] = [];
  /** The cards in the order they were placed; numbered "n of N" once N is known. */
  const cards: CardData[] = [];
  const sites: { x: number; z: number }[] = [];
  const home = wayfinding.hub.center;
  const toOutpost = (x: number, z: number): number => headingTo(x, z, home[0], home[1]);

  /* ============================================================ 1 · probe */
  {
    // The nearest mid-sized crater to the landing pad is "the one it bounced out of". The probe lies
    // on its apron, on the side people arrive from if that is free, else the next side round.
    const craters = terrain.craters
      .filter((crater) => crater.radius >= 5.5 && crater.radius <= 9.5)
      .sort((p, q) => Math.hypot(p.x - home[0], p.z - home[1]) - Math.hypot(q.x - home[0], q.z - home[1]));
    let found: { x: number; z: number; ux: number; uz: number } | null = null;
    for (const crater of craters) {
      const facing = Math.atan2(home[1] - crater.z, home[0] - crater.x);
      for (let k = 0; k < 8 && !found; k++) {
        const angle = facing + ((k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * TAU) / 8;
        const ux = Math.cos(angle);
        const uz = Math.sin(angle);
        const x = crater.x + ux * crater.radius * 1.42;
        const z = crater.z + uz * crater.radius * 1.42;
        const clear = (px: number, pz: number, room: number): boolean => site.zoneGap(px, pz) >= ZONE_MARGIN + room && site.roadGap(px, pz) >= room;
        if (clear(x, z, 6) && clear(x + ux * 4.4, z + uz * 4.4, 3) && site.claimGap(x, z, 6) >= 1) found = { x, z, ux, uz };
      }
      if (found) break;
    }
    if (found) {
      const { x, z, ux, uz } = found;
      const heading = toOutpost(x, z) + 0.55;
      site.claim(x, z, 9);
      sites.push({ x, z });

      const m = new Mold();
      const l = new Mold();
      // What it ploughed up when it came to rest.
      m.lathe([[2.5, -0.05], [1.9, 0.12], [1.0, 0.3], [0.01, 0.34]], 9, PALETTE.ground, { p: [0.25, 0, 0.35], s: [1, 1, 1.25] });
      const rubble: readonly (readonly [number, number, number, number])[] = [[1.9, 1.2, 0.5, 3], [-1.6, 1.5, 0.36, 6], [0.9, -1.9, 0.3, 9], [-2.1, -0.6, 0.42, 1], [2.3, -0.7, 0.24, 4]];
      for (const [rx, rz, size, seed] of rubble) {
        m.add(meshesOf(makeRock({ seed }))[0].geometry, null, { p: [rx, -0.04, rz], r: [0, seed * 1.3, 0], s: size }, 1, true);
      }
      // The craft itself, canted over and sunk to its belt.
      const cant: V3 = [0.36, 0, -0.3];
      m.push({ p: [0, 0.2, 0], r: cant });
      l.push({ p: [0, 0.2, 0], r: cant });
      m.cyl(0.98, 0.72, 0.24, 8, C.trim, { p: [0, -0.12, 0] });
      m.cyl(0.98, 0.98, 0.96, 8, C.hull, { p: [0, 0.48, 0] });
      m.cyl(1.02, 1.02, 0.36, 8, C.foil, { p: [0, 0.42, 0] });
      m.cyl(0.8, 0.98, 0.16, 8, C.trim, { p: [0, 1.04, 0] });
      m.cyl(0.62, 0.62, 0.06, 8, C.shade, { p: [0, 1.15, 0] });
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 8 + (i * TAU) / 4;
        m.box(0.3, 0.5, 0.05, C.shade, { p: [Math.sin(a) * 0.93, 0.74, Math.cos(a) * 0.93], r: [0, a, 0] });
      }
      // Camera head with a glass eye.
      m.box(0.52, 0.34, 0.34, C.shade, { p: [0.42, 1.36, -0.3] });
      m.box(0.6, 0.06, 0.4, C.trim, { p: [0.42, 1.56, -0.3] });
      m.cyl(0.08, 0.08, 0.34, 6, C.trimLight, { p: [0.42, 1.2, -0.3] });
      l.cyl(0.11, 0.11, 0.05, 8, PALETTE.glass, { p: [0.42, 1.36, -0.49], r: [HALF_PI, 0, 0] }, 1.3);
      // Dish on a short boom, knocked askew.
      m.cyl(0.06, 0.08, 0.62, 6, C.trimLight, { p: [-0.3, 1.46, 0.12] });
      m.push({ p: [-0.3, 1.86, 0.12], r: [-0.95, 0.5, 0.25] });
      const bowl: [number, number][] = [];
      for (let i = 0; i <= 4; i++) bowl.push([Math.max(0.001, (0.92 * i) / 4), 0.3 * (i / 4) ** 2]);
      m.lathe(bowl, 10, C.hull);
      m.lathe([...bowl].reverse(), 10, C.shade, { p: [0, 0.03, 0] });
      m.add(new THREE.TorusGeometry(0.92, 0.045, 4, 10), C.orange, { p: [0, 0.31, 0], r: [HALF_PI, 0, 0] });
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3;
        m.beam([Math.sin(a) * 0.8, 0.24, Math.cos(a) * 0.8], [0, 0.78, 0], 0.04, 0.04, C.trimLight);
      }
      m.cyl(0.07, 0.12, 0.2, 6, C.orange, { p: [0, 0.8, 0] });
      m.pop();
      // The wing that survived: an arm and a panel of cells, tilted at the sky.
      m.box(0.9, 0.08, 0.08, C.trimLight, { p: [1.4, 0.5, 0] });
      m.push({ p: [2.85, 0.5, 0], r: [0.5, 0, 0] });
      m.box(2.1, 0.07, 1.06, C.hull);
      for (let cx = 0; cx < 4; cx++) for (let cz = 0; cz < 2; cz++) m.box(0.44, 0.03, 0.44, (cx + cz) % 3 === 0 ? C.trimLight : C.trim, { p: [-0.75 + cx * 0.5, 0.045, -0.25 + cz * 0.5] });
      m.pop();
      // The stub of the one that did not.
      m.box(0.5, 0.08, 0.08, C.trimLight, { p: [-1.2, 0.5, 0] });
      m.box(0.1, 0.16, 0.16, C.orange, { p: [-1.46, 0.5, 0] });
      // One landing leg waving at the sky, the whip aerial and its lamp.
      m.beam([0.2, -0.05, 0.9], [0.55, 0.5, 1.75], 0.08, 0.08, C.trimLight);
      m.cyl(0.26, 0.26, 0.06, 8, C.trim, { p: [0.6, 0.56, 1.84], r: [0.9, 0, 0] });
      m.cyl(0.015, 0.035, 1.7, 4, C.trim, { p: [0.28, 1.95, 0.42] });
      l.box(0.13, 0.13, 0.13, C.orange, { p: [0.28, 2.84, 0.42] }, 2);
      m.pop();
      l.pop();
      // The other wing, where it came off.
      m.push({ p: [-3.3, 0.02, 1.3], r: [0.1, 0.8, 0.2] });
      m.box(2.1, 0.07, 1.06, C.hull);
      for (let cx = 0; cx < 4; cx++) for (let cz = 0; cz < 2; cz++) m.box(0.44, 0.03, 0.44, (cx * 2 + cz) % 3 === 0 ? C.trimLight : C.trim, { p: [-0.75 + cx * 0.5, 0.045, -0.25 + cz * 0.5] });
      m.pop();

      const probe = assemble('probe', m, l, [
        drum(0.62, 1.02, [0.1, 0.62, 0.12], cant),
        { shape: 'ball', radius: 0.8, at: [-0.5, 2.1, 0.9] },
        box([1.05, 0.35, 0.55], [2.75, 0.75, 0.2], [0.14, 0, -0.3]),
        box([1.05, 0.12, 0.55], [-3.3, 0.06, 1.3], [0, 0.8, 0]),
      ]);
      probe.scale.setScalar(1.4);
      props.place(probe, { x, z, heading });

      // The aerial lamp: a slow, patient blink, and a hurried one when pinged.
      const lampAt = new THREE.Vector3(0.28, 2.84, 0.42).applyEuler(new THREE.Euler(cant[0], cant[1], cant[2]));
      lampAt.y += 0.2;
      probe.localToWorld(lampAt);
      const lamp = glints.add(lampAt.x, lampAt.y, lampAt.z, 1.5, C.orange, 0.85, { period: 2.6, duty: 0.16, floor: 0.12 });
      let ping = 0;
      parts.push({
        update(dt, elapsed) {
          if (ping <= 0) return;
          ping = Math.max(0, ping - dt);
          // An excited flicker; with reduced motion it simply burns brighter for a moment.
          glints.dim(lamp, ping > 0 ? (still || Math.sin(elapsed * 30) > 0 ? 1 : 0.15) : 0.85);
        },
      });

      const bx = x + ux * 4.4;
      const bz = z + uz * 4.4;
      beacon(
        'probe',
        bx,
        bz,
        {
          kicker: 'Old probe',
          title: 'First one here',
          body: 'It touched down long before the outpost did, bounced twice and settled in for a nap. Still blinking, though. Whoever packed the batteries deserves a raise.',
          facts: [
            { label: 'Status', value: 'Dozing' },
            { label: 'Wheels', value: 'None. Bold choice' },
          ],
        },
        'Ping it',
        () => {
          ping = 2.4;
        },
      );
    }
  }

  /* ========================================================== 2 · lookout */
  {
    // Straight "down-sky" from the landing pad, so the view towards the planet runs across the outpost.
    const bearing = (CONFIG.sky.planetBearing * Math.PI) / 180;
    const px = Math.sin(bearing);
    const pz = -Math.cos(bearing);
    const hub = wayfinding.hub;
    const cx = hub.center[0] - px * (hub.radius + 60);
    const cz = hub.center[1] - pz * (hub.radius + 60);
    const heading = Math.atan2(-px, -pz);
    const W = 8;
    const D = 7;
    const RAMP_W = 5;
    const RAMP_L = 7.5;
    // The highest ground nearby that has room for the deck and its ramp.
    let best = { x: cx, z: cz };
    let bestScore = -Infinity;
    for (let dz = -16; dz <= 16; dz += 2) {
      for (let dx = -16; dx <= 16; dx += 2) {
        const x = cx + dx;
        const z = cz + dz;
        const footX = x - px * (D / 2 + RAMP_L);
        const footZ = z - pz * (D / 2 + RAMP_L);
        if (site.zoneGap(x, z) < 12 || site.zoneGap(footX, footZ) < 6) continue;
        if (site.roadGap(x, z) < 12 || site.roadGap(footX, footZ) < 5) continue;
        if (site.craterT(x, z) < 1.12 || site.craterT(footX, footZ) < 1.25) continue;
        if (site.claimGap(x, z, 9) < 2) continue;
        const score = terrain.heightAt(x, z) - Math.hypot(dx, dz) * 0.02;
        if (score > bestScore) {
          bestScore = score;
          best = { x, z };
        }
      }
    }
    if (bestScore > -Infinity) {
      const f = frameAt(best.x, best.z, heading);
      site.claim(f.x, f.z, 8);
      site.claim(f.wx(0, D / 2 + RAMP_L * 0.6), f.wz(0, D / 2 + RAMP_L * 0.6), 7);
      sites.push({ x: f.x, z: f.z });

      let lo = Infinity;
      let hi = -Infinity;
      for (let i = -2; i <= 2; i++) {
        for (let j = -2; j <= 2; j++) {
          const r = f.rise((i / 4) * W, (j / 4) * D);
          lo = Math.min(lo, r);
          hi = Math.max(hi, r);
        }
      }
      const top = hi + 0.95;
      const base = lo - 0.7;
      const z0 = D / 2;
      const z1 = D / 2 + RAMP_L;
      const foot = Math.min(f.rise(-RAMP_W / 2, z1), f.rise(0, z1), f.rise(RAMP_W / 2, z1)) - 0.04;
      const footBase = Math.min(base, foot - 0.7);

      const m = new Mold();
      const l = new Mold();
      // Plinth.
      m.box(W, top - base, D, C.hull, { p: [0, (top + base) / 2, 0] });
      m.box(W + 0.08, 0.2, D + 0.08, C.orange, { p: [0, top - 0.42, 0] });
      m.box(W + 0.22, 0.14, D + 0.22, C.trim, { p: [0, top - 0.07, 0] });
      m.box(W - 0.5, 0.04, D - 0.5, C.floor, { p: [0, top + 0.005, 0] });
      for (const side of [-1, 1]) m.box(0.5, top - base, 0.5, C.shade, { p: [side * (W / 2 - 0.2), (top + base) / 2, -D / 2 - 0.03] });
      // Painted chevrons past the pad, pointing where to look.
      const paintY = top + 0.03;
      for (const zc of [-1.95, -2.55]) {
        m.quad([-1.1, paintY, zc + 0.6], [-1.1, paintY, zc + 0.92], [0, paintY, zc + 0.32], [0, paintY, zc], C.hull);
        m.quad([1.1, paintY, zc + 0.92], [1.1, paintY, zc + 0.6], [0, paintY, zc], [0, paintY, zc + 0.32], C.hull);
      }
      // Hazard dashes along the open edges.
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) m.box(0.26, 0.02, 0.42, i % 2 === 0 ? C.orange : C.hull, { p: [side * (W / 2 - 0.42), paintY, 0.45 + i * 0.62] });
      }

      // Railing: all of the far edge, the far half of both sides, and the stubs beside the ramp.
      const rails: { ax: number; az: number; bx: number; bz: number }[] = [
        { ax: -W / 2 + 0.12, az: -D / 2 + 0.12, bx: W / 2 - 0.12, bz: -D / 2 + 0.12 },
        { ax: -W / 2 + 0.12, az: -D / 2 + 0.12, bx: -W / 2 + 0.12, bz: 0 },
        { ax: W / 2 - 0.12, az: -D / 2 + 0.12, bx: W / 2 - 0.12, bz: 0 },
        { ax: -W / 2 + 0.12, az: D / 2 - 0.12, bx: -RAMP_W / 2 - 0.1, bz: D / 2 - 0.12 },
        { ax: RAMP_W / 2 + 0.1, az: D / 2 - 0.12, bx: W / 2 - 0.12, bz: D / 2 - 0.12 },
      ];
      const specs: ColliderSpec[] = [box([W / 2, (top - base) / 2, D / 2], [0, (top + base) / 2, 0])];
      for (const rail of rails) {
        const length = Math.hypot(rail.bx - rail.ax, rail.bz - rail.az);
        const posts = Math.max(2, Math.round(length / 1.9) + 1);
        for (let i = 0; i < posts; i++) {
          const t = i / (posts - 1);
          const x = rail.ax + (rail.bx - rail.ax) * t;
          const z = rail.az + (rail.bz - rail.az) * t;
          m.box(0.14, 1.0, 0.14, C.trim, { p: [x, top + 0.5, z] });
          m.box(0.2, 0.07, 0.2, C.orange, { p: [x, top + 1.03, z] });
        }
        for (const y of [0.9, 0.48]) m.beam([rail.ax, top + y, rail.az], [rail.bx, top + y, rail.bz], 0.08, 0.11, C.hull);
        const alongX = Math.abs(rail.bx - rail.ax) > Math.abs(rail.bz - rail.az);
        specs.push(box(alongX ? [length / 2, 0.55, 0.09] : [0.09, 0.55, length / 2], [(rail.ax + rail.bx) / 2, top + 0.55, (rail.az + rail.bz) / 2]));
      }

      // Ramp up from the near side.
      const hw = RAMP_W / 2;
      const kerb = 0.34;
      m.quad([-hw + kerb, foot, z1], [hw - kerb, foot, z1], [hw - kerb, top, z0], [-hw + kerb, top, z0], C.hull);
      for (const side of [-1, 1]) {
        const xa = side === -1 ? -hw : hw - kerb;
        m.quad([xa, foot, z1], [xa + kerb, foot, z1], [xa + kerb, top, z0], [xa, top, z0], C.orange);
        if (side === -1) m.quad([-hw, footBase, z1], [-hw, foot, z1], [-hw, top, z0], [-hw, footBase, z0], C.trim);
        else m.quad([hw, footBase, z0], [hw, top, z0], [hw, foot, z1], [hw, footBase, z1], C.trim);
        const xl = side * (hw - kerb - 0.12);
        l.quad([xl - 0.04, foot + 0.025, z1], [xl + 0.04, foot + 0.025, z1], [xl + 0.04, top + 0.025, z0], [xl - 0.04, top + 0.025, z0], TINT, 1.5);
      }
      const slope = Math.hypot(RAMP_L, top - foot);
      const onRamp = (x: number, along: number, lift: number): V3 => {
        const t = Math.min(1, Math.max(0, along / slope));
        return [x, foot + (top - foot) * t + lift, z1 + (z0 - z1) * t];
      };
      for (let c = 0; c < 3; c++) {
        const a = slope * (0.14 + c * 0.27);
        m.quad(onRamp(-1.15, a, 0.015), onRamp(0, a + 0.6, 0.015), onRamp(0, a + 0.9, 0.015), onRamp(-1.15, a + 0.3, 0.015), C.orange);
        m.quad(onRamp(1.15, a, 0.015), onRamp(1.15, a + 0.3, 0.015), onRamp(0, a + 0.9, 0.015), onRamp(0, a + 0.6, 0.015), C.orange);
      }
      const wedge: number[] = [];
      for (const x of [-hw, hw]) wedge.push(x, top, z0 - 0.05, x, foot, z1, x, footBase, z0 - 0.05, x, footBase, z1);
      specs.push({ shape: 'hull', points: wedge, friction: 0.95 });

      // The viewer: binoculars on a post, already pointed at home.
      const elevation = (CONFIG.sky.planetElevation * Math.PI) / 180;
      m.cyl(0.2, 0.26, 0.12, 8, C.trim, { p: [2.3, top + 0.06, -D / 2 + 0.75] });
      m.cyl(0.07, 0.09, 1.05, 6, C.trimLight, { p: [2.3, top + 0.6, -D / 2 + 0.75] });
      m.push({ p: [2.3, top + 1.24, -D / 2 + 0.75], r: [elevation, 0, 0] });
      l.push({ p: [2.3, top + 1.24, -D / 2 + 0.75], r: [elevation, 0, 0] });
      m.box(0.5, 0.2, 0.3, C.orange, { p: [0, 0, 0.05] });
      for (const side of [-1, 1]) {
        m.cyl(0.11, 0.13, 0.6, 8, C.hull, { p: [side * 0.15, 0.04, -0.2], r: [HALF_PI, 0, 0] });
        m.cyl(0.135, 0.135, 0.08, 8, C.trim, { p: [side * 0.15, 0.04, -0.5], r: [HALF_PI, 0, 0] });
        l.cyl(0.09, 0.09, 0.03, 8, PALETTE.glass, { p: [side * 0.15, 0.04, -0.545], r: [HALF_PI, 0, 0] }, 1.25);
      }
      m.pop();
      l.pop();
      specs.push(drum(0.7, 0.3, [2.3, top + 0.7, -D / 2 + 0.75]));

      // Two pennant masts frame the view and mark the place from afar.
      const MAST = 6.2;
      const tips: number[] = [];
      for (const side of [-1, 1]) {
        const x = side * (W / 2 - 0.2);
        const z = -D / 2 - 0.03;
        m.cyl(0.05, 0.08, MAST, 6, C.trimLight, { p: [x, top + MAST / 2, z] });
        m.cyl(0.11, 0.11, 0.12, 6, C.orange, { p: [x, top + 1.6, z] });
        m.quad([x, top + MAST - 0.25, z], [x - side * 1.5, top + MAST - 0.62, z], [x, top + MAST - 1.0, z], [x, top + MAST - 1.0, z], C.orange);
        m.quad([x, top + MAST - 1.0, z], [x - side * 1.5, top + MAST - 0.62, z], [x, top + MAST - 0.25, z], [x, top + MAST - 0.25, z], C.orange);
        l.add(new THREE.OctahedronGeometry(0.16), TINT, { p: [x, top + MAST + 0.16, z] }, 1.5);
        specs.push(drum(MAST / 2, 0.1, [x, top + MAST / 2, z]));
        tips.push(x, top + MAST + 0.16, z);
      }
      // The posts the name board hangs from.
      const BOARD_X = -1.95;
      for (const side of [-1, 1]) m.box(0.09, 0.62, 0.09, C.trim, { p: [BOARD_X + side * 1.25, top + 1.3, -D / 2 + 0.12] });

      const deck = assemble('lookout', m, l, specs);
      props.place(deck, { x: f.x, z: f.z, heading });

      const board = makeLabel('HOME IS THAT WAY', { height: 0.5, weight: 700, plate: true, letterSpacing: 0.08, fontSize: 88, color: PALETTE.uiInk });
      // Off to one side: the middle of the rail is where the view is.
      board.object.position.set(BOARD_X, top + 1.55, -D / 2 + 0.2);
      // The reader stands on the deck, behind the board as the deck faces.
      board.object.rotation.y = Math.PI;
      board.object.scale.setScalar(Math.min(1, 3.4 / board.width));
      deck.add(board.object);
      bin.own(board);

      const tip = new THREE.Vector3();
      const tipGlints: number[] = [];
      for (let i = 0; i < tips.length; i += 3) {
        deck.localToWorld(tip.set(tips[i], tips[i + 1], tips[i + 2]));
        tipGlints.push(glints.add(tip.x, tip.y, tip.z, 1.8, TINT, 0.75, { period: 3.4, phase: i / 6, duty: 0.5, floor: 0.3 }));
      }
      let cheer = 0;
      parts.push({
        update(dt, elapsed) {
          if (cheer <= 0) return;
          cheer = Math.max(0, cheer - dt);
          for (let i = 0; i < tipGlints.length; i++) glints.dim(tipGlints[i], cheer > 0 ? (still ? 1 : 0.6 + 0.4 * Math.sin(elapsed * 9 + i * Math.PI)) : 0.75);
        },
      });

      const padY = terrain.heightAt(f.x, f.z) + top;
      beacon(
        'lookout',
        f.x,
        f.z,
        {
          kicker: 'Lookout',
          title: 'Best seat on the moon',
          body: 'Park up and look north. The whole outpost is laid out below, and that blue-green marble hanging over it is home. It never sets, so take your time.',
          facts: [
            { label: 'Facing', value: 'Home' },
            { label: 'Admission', value: 'Free' },
          ],
        },
        'Take it in',
        () => {
          cheer = 3;
        },
        { y: padY, radius: 3.2, trail: false },
      );
      // The way up is the ramp, so that is where the trail leads.
      wayfinding.addTrail(f.wx(0, z1 + 3.5), f.wz(0, z1 + 3.5), TINT);
    }
  }

  /* ===================================================== 3 · maker's mark */
  {
    const hub = wayfinding.hub;
    const a = zoneById('skills');
    const b = zoneById('playground');
    const spot = levelSpot(site, hub.center[0] * 0.3 + (a.center[0] + b.center[0]) * 0.35, hub.center[1] * 0.3 + (a.center[1] + b.center[1]) * 0.35, 18, 8);
    if (spot) {
      const f = frameAt(spot.x, spot.z, headingTo(spot.x, spot.z, hub.center[0], hub.center[1]));
      site.claim(f.x, f.z, 12);
      sites.push({ x: f.x, z: f.z });

      const card: CardData = {
        kicker: 'How this was built',
        title: 'No models. No textures. Just code.',
        body: 'Every shape out here is boxes, cones and a little noise, put together in your browser a moment ago.',
        tags: ['three.js', 'Rapier', 'Vite', 'TypeScript'],
        accent: TINT,
      };
      const board = makeBillboard({ width: 5.4, height: 3, clearance: 1.5, card, color: TINT });
      props.place(board, { x: f.wx(0, 3.4), z: f.wz(0, 3.4), heading: f.heading });

      // The emblem: one honest low-poly solid in a cage of its own edges, turning above a plinth.
      const ex = 4.6;
      const ez = 1.2;
      const m = new Mold();
      const l = new Mold();
      const ground = f.rise(ex, ez);
      m.cyl(1.25, 1.4, 0.3, 6, C.trim, { p: [ex, ground + 0.13, ez] });
      m.cyl(1.0, 1.1, 0.34, 6, C.hull, { p: [ex, ground + 0.45, ez] });
      m.cyl(1.03, 1.03, 0.1, 6, C.orange, { p: [ex, ground + 0.4, ez] });
      m.cyl(0.5, 0.62, 0.2, 6, C.trim, { p: [ex, ground + 0.72, ez] });
      l.cyl(0.36, 0.36, 0.03, 6, TINT, { p: [ex, ground + 0.835, ez] }, 1.45);
      // The workbench with the ingredients laid out: a box, a cone, a ball, and a spare wheel.
      const bx = -4.4;
      const bz = 1.6;
      const bench = f.rise(bx, bz);
      m.push({ p: [bx, bench, bz], r: [0, -0.35, 0] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(0.12, 0.9, 0.12, C.trim, { p: [sx * 1.1, 0.42, sz * 0.42] });
      m.box(2.6, 0.1, 1.1, C.hull, { p: [0, 0.92, 0] });
      m.box(2.4, 0.06, 0.9, C.shade, { p: [0, 0.3, 0] });
      m.box(0.46, 0.46, 0.46, C.orange, { p: [-0.8, 1.2, 0.02], r: [0, 0.4, 0] });
      m.cyl(0.001, 0.27, 0.56, 8, C.teal, { p: [0, 1.25, -0.05] });
      m.add(new THREE.IcosahedronGeometry(0.27, 0), C.yellow, { p: [0.8, 1.24, 0.05] });
      m.box(0.5, 0.05, 0.36, C.trim, { p: [-0.1, 0.36, 0.1] });
      m.cyl(0.45, 0.45, 0.3, 10, C.trim, { p: [1.62, 0.44, 0.1], r: [0, 0, HALF_PI + 0.22] });
      m.cyl(0.2, 0.2, 0.34, 8, C.orange, { p: [1.62, 0.44, 0.1], r: [0, 0, HALF_PI + 0.22] });
      m.pop();
      const stand = assemble('makers-mark', m, l, [drum(0.42, 1.3, [ex, ground + 0.4, ez]), box([1.55, 0.6, 0.6], [bx, bench + 0.6, bz], [0, -0.35, 0])]);
      props.place(stand, { x: f.x, z: f.z, heading: f.heading });

      const solid = new THREE.Mesh(bin.own(new Mold().add(new THREE.IcosahedronGeometry(0.78, 0), C.hull).build()), paint);
      solid.castShadow = true;
      const cageMold = new Mold();
      const edges = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.02, 0));
      const edge = edges.getAttribute('position');
      for (let i = 0; i < edge.count; i += 2) {
        cageMold.beam([edge.getX(i), edge.getY(i), edge.getZ(i)], [edge.getX(i + 1), edge.getY(i + 1), edge.getZ(i + 1)], 0.035, 0.035, TINT, 1.45);
      }
      edges.dispose();
      const cage = new THREE.Mesh(bin.own(cageMold.build()), lightMaterial);
      const emblem = new THREE.Group();
      emblem.add(solid, cage);
      emblem.position.set(ex, ground + 2.2, ez);
      emblem.rotation.set(0.5, 0.3, 0.2);
      stand.add(emblem);
      let whirl = 0;
      parts.push({
        update(dt, elapsed) {
          whirl = Math.max(0, whirl - dt);
          if (still && whirl <= 0) return;
          const speed = (still ? 0 : 0.35) + whirl * (still ? 0.6 : 2.6);
          solid.rotation.y += dt * speed;
          cage.rotation.y -= dt * speed * 0.6;
          cage.rotation.x += dt * speed * 0.25;
          if (!still) emblem.position.y = ground + 2.2 + Math.sin(elapsed * 0.9) * 0.12;
        },
      });

      // Loose bits to knock about, like any workshop floor.
      minor(
        f.x,
        f.z,
        props.spawn(makeCrate({ size: 'small', tone: 'teal' }), { x: f.wx(-6.2, -0.4), z: f.wz(-6.2, -0.4), heading: 0.5 }).object,
        props.spawn(makePylon(), { x: f.wx(-2.6, -0.2), z: f.wz(-2.6, -0.2) }).object,
        props.spawn(makeBall({ radius: 0.42, color: PALETTE.accent2 }), { x: f.wx(-5.8, 3.2), z: f.wz(-5.8, 3.2) }).object,
      );

      beacon(
        'makers-mark',
        f.wx(0, -1.4),
        f.wz(0, -1.4),
        {
          kicker: "Maker's mark",
          title: 'Built from scratch',
          body: 'No models, no textures, no downloads. Every shape out here is code: boxes, cones and a little noise, put together in your browser a moment ago.',
          facts: [
            { label: 'Rendering', value: 'three.js' },
            { label: 'Physics', value: 'Rapier' },
            { label: 'Tooling', value: 'Vite + TypeScript' },
          ],
          tags: ['Procedural', 'No asset files'],
        },
        'Give it a spin',
        () => {
          whirl = 3;
        },
      );
    }
  }

  /* ========================================================= 4 · sun farm */
  {
    const hub = wayfinding.hub;
    const a = zoneById('projects');
    const b = zoneById('skills');
    const spot = levelSpot(site, hub.center[0] * 0.25 + (a.center[0] + b.center[0]) * 0.375, hub.center[1] * 0.25 + (a.center[1] + b.center[1]) * 0.375, 8, 11);
    if (spot) {
      // The whole farm faces the sun.
      const sun = (CONFIG.sky.sunBearing * Math.PI) / 180;
      const f = frameAt(spot.x, spot.z, Math.atan2(-Math.sin(sun), Math.cos(sun)));
      site.claim(f.x, f.z, 15);
      sites.push({ x: f.x, z: f.z });

      const template = makeSolarArray({ panels: 3 });
      const [bodyPart, lampPart] = meshesOf(template);
      const rows: readonly (readonly [number, number])[] = [[-3.7, -3.2], [3.7, -3.2], [-3.7, 3.6], [3.7, 3.6]];
      const bodies = instanced(bodyPart.geometry, bodyPart.material as THREE.Material, rows.length, { cast: true, receive: true, name: 'scatter-sunfarm' });
      const lamps = instanced(lampPart.geometry, lampPart.material as THREE.Material, rows.length, { name: 'scatter-sunfarm-lamps' });
      rows.forEach(([lx, lz], i) => {
        const x = f.wx(lx, lz);
        const z = f.wz(lx, lz);
        template.position.set(x, terrain.heightAt(x, z) - 0.02, z);
        template.rotation.set(0, f.heading, 0);
        colliders.push(...addStaticColliders(ctx, template));
        bodies.setMatrixAt(i, template.matrixWorld);
        lamps.setMatrixAt(i, template.matrixWorld);
      });
      for (const mesh of [bodies, lamps]) {
        mesh.computeBoundingSphere();
        parent.add(bin.hold(mesh));
        bin.own(mesh);
      }

      // The battery house the cables run to, with a charge gauge, and a mast to find it by.
      const hx = -9.2;
      const hz = 0.4;
      const ground = f.rise(hx, hz);
      const m = new Mold();
      const l = new Mold();
      const bars = new Mold();
      m.push({ p: [hx, ground, hz], r: [0, HALF_PI, 0] });
      bars.push({ p: [hx, ground, hz], r: [0, HALF_PI, 0] });
      m.box(3.3, 0.24, 2.1, C.trim, { p: [0, 0.1, 0] });
      m.box(3.0, 1.5, 1.8, C.hull, { p: [0, 0.97, 0] });
      m.box(3.06, 0.22, 1.86, C.orange, { p: [0, 1.36, 0] });
      m.box(3.14, 0.12, 1.94, C.trim, { p: [0, 1.78, 0] });
      for (let i = 0; i < 5; i++) m.box(0.08, 0.32, 1.5, C.shade, { p: [-1.0 + i * 0.5, 2.0, 0] });
      m.box(1.9, 0.86, 0.06, C.trim, { p: [0, 0.86, -0.92] });
      for (let i = 0; i < 5; i++) bars.box(0.24, 0.56, 0.05, C.teal, { p: [-0.68 + i * 0.34, 0.86, -0.955] }, 1);
      m.box(0.5, 0.9, 0.5, C.shade, { p: [1.15, 0.67, 1.1] });
      m.pop();
      const MAST = 8.5;
      const mx = hx - 0.2;
      const mz = hz - 2.6;
      const mastGround = f.rise(mx, mz);
      m.box(0.6, 0.24, 0.6, C.trim, { p: [mx, mastGround + 0.1, mz] });
      m.cyl(0.07, 0.11, MAST, 6, C.trimLight, { p: [mx, mastGround + MAST / 2, mz] });
      m.cyl(0.14, 0.14, 0.16, 6, C.orange, { p: [mx, mastGround + 1.5, mz] });
      for (const y of [MAST - 0.5, MAST - 1.3]) m.box(1.3, 0.06, 0.06, C.trim, { p: [mx, mastGround + y, mz] });
      l.add(new THREE.OctahedronGeometry(0.2), C.teal, { p: [mx, mastGround + MAST + 0.2, mz] }, 1.9);
      const house = assemble('sun-farm', m, l, [box([1.05, 1.0, 1.65], [hx, ground + 1.0, hz]), drum(MAST / 2, 0.13, [mx, mastGround + MAST / 2, mz])]);
      props.place(house, { x: f.x, z: f.z, heading: f.heading });
      const tip = house.localToWorld(new THREE.Vector3(mx, mastGround + MAST + 0.2, mz));
      glints.add(tip.x, tip.y, tip.z, 2.2, C.teal, 0.8, { period: 2.2, duty: 0.5, floor: 0.25 });

      // The gauge is its own mesh so it can swell when someone checks the charge.
      const gaugeMaterial = bin.own(new THREE.MeshBasicMaterial({ color: C.teal, toneMapped: false }));
      const gaugeColor = new THREE.Color(C.teal);
      const gauge = new THREE.Mesh(bin.own(bars.build()), gaugeMaterial);
      house.add(gauge);
      let surge = 0;
      const setGauge = (level: number): void => {
        gaugeMaterial.color.copy(gaugeColor).multiplyScalar(level);
      };
      setGauge(1.6);
      parts.push({
        update(dt, elapsed) {
          if (surge <= 0) return;
          surge = Math.max(0, surge - dt);
          setGauge(surge > 0 ? 1.6 + (still ? 0.8 : 1.4 * (0.5 + 0.5 * Math.sin(elapsed * 14))) : 1.6);
        },
      });

      // One cable from array to array and home to the battery house.
      const upper = props.cable(
        [
          [f.wx(5.9, -3.5), f.wz(5.9, -3.5)],
          [f.wx(0, -1.9), f.wz(0, -1.9)],
          [f.wx(-6.2, -1.2), f.wz(-6.2, -1.2)],
          [f.wx(hx + 1.1, hz - 0.6), f.wz(hx + 1.1, hz - 0.6)],
        ],
        { radius: 0.07 },
      );
      const lower = props.cable(
        [
          [f.wx(5.9, 3.3), f.wz(5.9, 3.3)],
          [f.wx(0, 5.6), f.wz(0, 5.6)],
          [f.wx(-6.2, 4.4), f.wz(-6.2, 4.4)],
          [f.wx(hx + 1.1, hz + 0.6), f.wz(hx + 1.1, hz + 0.6)],
        ],
        { radius: 0.07 },
      );
      minor(f.x, f.z, upper, lower);

      beacon(
        'sun-farm',
        f.wx(hx - 3.6, hz),
        f.wz(hx - 3.6, hz),
        {
          kicker: 'Sun farm',
          title: 'Power for the lamp posts',
          body: 'Every light along the tracks sips from these panels. The sun never sets on this side of the moon, so the night shift is very quiet.',
          facts: [
            { label: 'Charge', value: 'Full, as usual' },
            { label: 'Cloud cover', value: '0 %, forever' },
          ],
        },
        'Check the charge',
        () => {
          surge = 2.2;
        },
      );
    }
  }

  /* ====================================================== 5 · survey camp */
  {
    const crater = terrain.craters[0];
    if (crater) {
      const f = frameAt(crater.x, crater.z, toOutpost(crater.x, crater.z));
      site.claim(crater.x, crater.z, 7.5);
      sites.push({ x: crater.x, z: crater.z });
      // How deep the camp sits: the lip all the way round against the floor.
      let lip = 0;
      for (let i = 0; i < 12; i++) lip += terrain.heightAt(crater.x + Math.cos((i / 12) * TAU) * crater.radius, crater.z + Math.sin((i / 12) * TAU) * crater.radius) / 12;
      const depth = lip - terrain.heightAt(crater.x, crater.z);

      const m = new Mold();
      const l = new Mold();
      // The drill rig, behind the pad as you come down the slope.
      const rx = 0.6;
      const rz = 4.4;
      const rig = f.rise(rx, rz);
      const APEX = 3.9;
      m.cyl(1.55, 1.7, 0.3, 6, C.trim, { p: [rx, rig + 0.1, rz] });
      m.cyl(1.2, 1.3, 0.12, 6, C.hull, { p: [rx, rig + 0.31, rz] });
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3 + 0.5;
        m.beam([rx + Math.sin(a) * 1.25, rig + 0.3, rz + Math.cos(a) * 1.25], [rx + Math.sin(a) * 0.2, rig + APEX, rz + Math.cos(a) * 0.2], 0.12, 0.12, C.hull);
        m.box(0.3, 0.14, 0.3, C.orange, { p: [rx + Math.sin(a) * 1.25, rig + 0.4, rz + Math.cos(a) * 1.25] });
      }
      m.cyl(0.36, 0.36, 0.2, 6, C.trim, { p: [rx, rig + APEX, rz] });
      m.box(0.7, 0.62, 0.7, C.orange, { p: [rx, rig + APEX - 0.75, rz] });
      m.box(0.78, 0.1, 0.78, C.trim, { p: [rx, rig + APEX - 0.4, rz] });
      m.cyl(0.42, 0.52, 0.34, 8, C.rockDark, { p: [rx + 0.1, rig + 0.5, rz - 0.05] });
      l.box(0.2, 0.2, 0.06, C.teal, { p: [rx, rig + APEX - 0.75, rz - 0.37] }, 1.8);
      // Core rack: what came up so far.
      const cx = 4.3;
      const cz = 1.2;
      const rack = f.rise(cx, cz);
      m.push({ p: [cx, rack, cz], r: [0, -0.5, 0] });
      l.push({ p: [cx, rack, cz], r: [0, -0.5, 0] });
      for (const sx of [-1, 1]) {
        m.box(0.1, 0.62, 1.2, C.trim, { p: [sx * 1.15, 0.28, 0] });
        m.box(2.5, 0.08, 0.1, C.trimLight, { p: [0, 0.5, sx * 0.5] });
      }
      const tones = [C.rock, C.rockDark, C.rock, PALETTE.groundLight, C.rockDark, C.rock];
      tones.forEach((tone, i) => {
        if (i === 3) l.cyl(0.13, 0.13, 1.3, 6, C.teal, { p: [-0.95 + i * 0.38, 0.66, 0], r: [HALF_PI, 0, 0] }, 1.35);
        else m.cyl(0.14, 0.14, 1.3, 6, tone, { p: [-0.95 + i * 0.38, 0.67, 0], r: [HALF_PI, 0, 0] });
      });
      m.pop();
      l.pop();
      // A two-person shelter with a lit window.
      const tx = -4.6;
      const tz = 1.8;
      const tent = f.rise(tx, tz);
      m.push({ p: [tx, tent - 0.06, tz], r: [0, 0.6, 0] });
      l.push({ p: [tx, tent - 0.06, tz], r: [0, 0.6, 0] });
      m.prism([[-1.3, 0], [1.3, 0], [1.3, 0.75], [0.7, 1.55], [-0.7, 1.55], [-1.3, 0.75]], 3.3, C.hull);
      for (const z of [-1.5, 0, 1.5]) m.prism([[-1.38, 0], [1.38, 0], [1.38, 0.78], [0.74, 1.63], [-0.74, 1.63], [-1.38, 0.78]], 0.2, C.trim, { p: [0, 0, z] });
      m.box(0.9, 1.15, 0.08, C.orange, { p: [0, 0.6, -1.67] });
      l.box(0.07, 0.36, 0.7, PALETTE.glass, { p: [-1.33, 0.9, 0.75] }, 1.25);
      l.box(0.07, 0.36, 0.7, PALETTE.glass, { p: [1.33, 0.9, -0.75] }, 1.25);
      m.pop();
      l.pop();
      // Two marker posts on the lip show the way down from the outpost side.
      const posts: number[] = [];
      for (const side of [-1, 1]) {
        const px = side * 3.6;
        const pz = -crater.radius * 1.02;
        const post = f.rise(px, pz);
        m.box(0.4, 0.2, 0.4, C.trim, { p: [px, post + 0.08, pz] });
        m.cyl(0.05, 0.07, 2.6, 6, C.trimLight, { p: [px, post + 1.4, pz] });
        m.cyl(0.1, 0.1, 0.14, 6, C.orange, { p: [px, post + 1.1, pz] });
        l.add(new THREE.OctahedronGeometry(0.15), C.teal, { p: [px, post + 2.85, pz] }, 1.8);
        posts.push(px, post + 2.85, pz);
      }
      const camp = assemble('survey-camp', m, l, [
        drum(0.25, 1.65, [rx, rig + 0.2, rz]),
        drum(APEX / 2, 0.7, [rx, rig + APEX / 2, rz]),
        box([1.3, 0.45, 0.7], [cx, rack + 0.4, cz], [0, -0.5, 0]),
        box([1.35, 0.8, 1.7], [tx, tent + 0.75, tz], [0, 0.6, 0]),
        drum(1.4, 0.1, [-3.6, f.rise(-3.6, -crater.radius * 1.02) + 1.4, -crater.radius * 1.02]),
        drum(1.4, 0.1, [3.6, f.rise(3.6, -crater.radius * 1.02) + 1.4, -crater.radius * 1.02]),
      ]);
      props.place(camp, { x: f.x, z: f.z, heading: f.heading });
      const at = new THREE.Vector3();
      for (let i = 0; i < posts.length; i += 3) {
        camp.localToWorld(at.set(posts[i], posts[i + 1], posts[i + 2]));
        glints.add(at.x, at.y, at.z, 1.6, C.teal, 0.8, { period: 1.8, phase: i / 6, duty: 0.5, floor: 0.2 });
      }

      // The drill string turns on its own, faster when asked.
      const stringMold = new Mold();
      stringMold.cyl(0.07, 0.07, APEX - 1.1, 6, C.trimLight, { p: [0, (APEX - 1.1) / 2, 0] });
      for (let i = 0; i < 7; i++) stringMold.box(0.44, 0.05, 0.12, C.trim, { p: [0, 0.3 + i * 0.36, 0], r: [0, i * 0.9, 0.35] });
      stringMold.cyl(0.02, 0.2, 0.3, 6, C.orange, { p: [0, 0.1, 0] });
      const drill = new THREE.Mesh(bin.own(stringMold.build()), paint);
      drill.position.set(rx, rig + 0.36, rz);
      drill.castShadow = true;
      camp.add(drill);
      let run = 0;
      parts.push({
        update(dt) {
          run = Math.max(0, run - dt);
          if (still && run <= 0) return;
          drill.rotation.y += dt * ((still ? 0 : 0.7) + Math.min(1, run) * (still ? 1.5 : 13));
        },
      });

      minor(
        f.x,
        f.z,
        props.place(makeFlag({ height: 4.6, color: PALETTE.accent }), { x: f.wx(-2.2, 5.4), z: f.wz(-2.2, 5.4), heading: f.heading + Math.PI }).object,
        props.spawn(makeCrate({ size: 'medium', tone: 'orange' }), { x: f.wx(3.4, 4.6), z: f.wz(3.4, 4.6), heading: 0.4 }).object,
        props.spawn(makeCrate({ size: 'small', tone: 'hull' }), { x: f.wx(4.6, 4.0), z: f.wz(4.6, 4.0), heading: 1.1 }).object,
        props.spawn(makeCanister(), { x: f.wx(-2.6, 3.4), z: f.wz(-2.6, 3.4) }).object,
        props.spawn(makeBarrel({ color: PALETTE.hull }), { x: f.wx(-1.4, 6.6), z: f.wz(-1.4, 6.6) }).object,
      );

      beacon(
        'camp',
        f.wx(0, -0.4),
        f.wz(0, -0.4),
        {
          kicker: 'Survey camp',
          title: 'What is this moon made of?',
          body: 'Somebody hauled a drill all the way down here to find out. Results so far: rock, with more rock underneath. The team remains optimistic.',
          facts: [
            { label: 'Depth', value: `${depth.toFixed(1)} m below the rim` },
            { label: 'Core samples', value: 'Six, mostly grey' },
          ],
        },
        'Run the drill',
        () => {
          run = 3.5;
        },
      );
    }
  }

  /* ------------------------------------------------- the outer land */

  // The ring roads: fast roads that run from one place to another.
  const rings = wayfinding.tracks.filter((track) => track.fast && track.ends[0] && track.ends[1]);
  /** The nearest point on a ring road, and how far its painted edge is. */
  const nearestRing = (x: number, z: number): { gap: number; x: number; z: number } => {
    const best = { gap: Infinity, x, z };
    for (const track of rings) {
      for (let d = 0; d <= track.length; d += 3) {
        const p = sampleTrack(track, d);
        const gap = Math.hypot(p.x - x, p.z - z) - track.path.width / 2;
        if (gap < best.gap) {
          best.gap = gap;
          best.x = p.x;
          best.z = p.z;
        }
      }
    }
    return best;
  };
  /** The middle of the ring road that lies furthest in the direction (dx, dz) from the hub. */
  const ringToward = (dx: number, dz: number): { x: number; z: number } | null => {
    let best: { x: number; z: number } | null = null;
    let bestScore = -Infinity;
    for (const track of rings) {
      const mid = sampleTrack(track, track.length / 2);
      const score = (mid.x - home[0]) * dx + (mid.z - home[1]) * dz;
      if (score > bestScore) {
        bestScore = score;
        best = { x: mid.x, z: mid.z };
      }
    }
    return best;
  };
  const rockShapes = [0, 5, 9].map((seed) => {
    const geometry = meshesOf(makeRock({ seed }))[0].geometry;
    geometry.computeBoundingBox();
    return { geometry, top: geometry.boundingBox?.max.y ?? 1 };
  });
  const chime = (degree: number, delay: number, voice: 'chime' | 'pluck' | 'bass' = 'chime'): void => {
    ctx.audio?.tone(degree, { voice, delay, volume: 0.5, duration: 0.9 });
  };

  /* ===================================================== 6 · cairn garden */
  {
    // A mid-sized crater in the outer land with a ring road passing within sight of its lip;
    // of those, the one furthest from the others' side of the map (west).
    const crater = terrain.craters
      .filter((candidate) => {
        if (candidate.radius < 5.5 || candidate.radius > 12) return false;
        const gap = nearestRing(candidate.x, candidate.z).gap - candidate.radius;
        return (
          gap > 12 &&
          gap < 50 &&
          site.zoneGap(candidate.x, candidate.z) > candidate.radius + 14 &&
          site.roadGap(candidate.x, candidate.z, 60) > candidate.radius + 10 &&
          site.claimGap(candidate.x, candidate.z, candidate.radius + 6) > 4 &&
          Math.hypot(candidate.x, candidate.z) + candidate.radius + 8 < terrain.radius
        );
      })
      .sort((p, q) => p.x - q.x)[0];
    if (crater) {
      const f = frameAt(crater.x, crater.z, 0);
      site.claim(crater.x, crater.z, crater.radius + 6);
      sites.push({ x: crater.x, z: crater.z });
      const rand = createRandom(6406);
      const towardHome = Math.atan2(home[1] - crater.z, home[0] - crater.x);

      const m = new Mold();
      const l = new Mold();
      const specs: ColliderSpec[] = [];
      const tops: V3[] = [];
      const CAIRNS = 7;
      for (let i = 0; i < CAIRNS; i++) {
        // Round the far side of the lip, tallest in the middle; the side facing the outpost stays open.
        const angle = towardHome + Math.PI + (i - (CAIRNS - 1) / 2) * 0.6;
        const lx = Math.cos(angle) * crater.radius * 1.07;
        const lz = Math.sin(angle) * crater.radius * 1.07;
        const count = 4 + (CAIRNS - 1) / 2 - Math.abs(i - (CAIRNS - 1) / 2);
        const ground = f.rise(lx, lz);
        let y = ground - 0.12;
        let size = 0.9 + count * 0.06;
        const foot = size;
        for (let k = 0; k < count; k++) {
          const shape = rockShapes[(i + k) % rockShapes.length];
          const squash = range(rand, 0.62, 0.8);
          m.add(shape.geometry, null, { p: [lx + range(rand, -0.07, 0.07) * k, y, lz + range(rand, -0.07, 0.07) * k], r: [0, rand() * TAU, 0], s: [size, size * squash, size] }, range(rand, 0.95, 1.12), true);
          y += shape.top * size * squash * 0.86;
          size *= 0.84;
        }
        // A pebble of light on the very top: every stack ends in one.
        l.add(new THREE.OctahedronGeometry(0.16), TINT, { p: [lx, y + 0.2, lz] }, hdrGain(TINT, 1.5));
        specs.push(drum((y - ground) / 2, foot * 0.8, [lx, ground + (y - ground) / 2, lz]));
        tops.push([lx, y + 0.2, lz]);
      }
      const garden = assemble('cairns', m, l, specs);
      props.place(garden, { x: f.x, z: f.z, heading: 0 });

      const at = new THREE.Vector3();
      const lights = tops.map(([lx, y, lz], i) => {
        garden.localToWorld(at.set(lx, y, lz));
        const tallest = i === (CAIRNS - 1) / 2;
        return glints.add(at.x, at.y, at.z, tallest ? 2.6 : 1.3, TINT, tallest ? 0.8 : 0.4, tallest ? { period: 3.2, duty: 0.5, floor: 0.35 } : undefined);
      });
      let ring = 0;
      parts.push({
        update(dt) {
          if (ring <= 0) return;
          ring = Math.max(0, ring - dt);
          // A wave of light runs round the stones and back to rest; with reduced motion they all simply glow.
          for (let i = 0; i < lights.length; i++) {
            const lit = ring > 0 && (still || Math.floor((2.8 - ring) / 0.32) === i);
            glints.dim(lights[i], lit ? 1 : i === (CAIRNS - 1) / 2 ? 0.8 : 0.4);
          }
        },
      });

      beacon(
        'cairns',
        crater.x + Math.cos(towardHome) * (crater.radius + 4),
        crater.z + Math.sin(towardHome) * (crater.radius + 4),
        {
          kicker: 'Cairn garden',
          title: 'Somebody has been stacking',
          body: 'In gravity this gentle a rock will balance on almost anything, so somebody kept going. Nobody at the outpost admits to it. The tall one has stood since before the roads.',
          facts: [
            { label: 'Tallest', value: `${4 + (CAIRNS - 1) / 2} stones` },
            { label: 'Glue', value: 'None' },
          ],
        },
        'Ring the stones',
        () => {
          ring = 2.8;
          for (let i = 0; i < CAIRNS; i++) chime(8 + i, i * 0.32, 'pluck');
        },
      );
    }
  }

  /* ========================================================== 7 · sundial */
  {
    // High, level ground a little inside the easternmost ring road: the low sun is behind you
    // there, and the outpost lies lit in front.
    const sun = (CONFIG.sky.sunBearing * Math.PI) / 180;
    const mid = ringToward(1, 0);
    const RADIUS = 7.2;
    let best: { x: number; z: number } | null = null;
    let bestScore = -Infinity;
    if (mid) {
      const toHub = Math.hypot(home[0] - mid.x, home[1] - mid.z) || 1;
      const cx = mid.x + ((home[0] - mid.x) / toHub) * 34;
      const cz = mid.z + ((home[1] - mid.z) / toHub) * 34;
      for (let dz = -22; dz <= 22; dz += 2) {
        for (let dx = -22; dx <= 22; dx += 2) {
          const x = cx + dx;
          const z = cz + dz;
          if (site.zoneGap(x, z) < RADIUS + 12 || site.roadGap(x, z) < RADIUS + 9 || site.craterT(x, z) < 1.7 || site.claimGap(x, z, RADIUS) < 4) continue;
          const { min, max } = site.relief(x, z, RADIUS);
          // High first, but not at the price of a dial that lies on a slope.
          const score = terrain.heightAt(x, z) - (max - min) * 2.5 - Math.hypot(dx, dz) * 0.01;
          if (score > bestScore) {
            bestScore = score;
            best = { x, z };
          }
        }
      }
    }
    if (best) {
      // Front is where the shadow falls: straight away from the sun.
      const f = frameAt(best.x, best.z, Math.atan2(Math.sin(sun), -Math.cos(sun)));
      site.claim(f.x, f.z, RADIUS + 5);
      sites.push({ x: f.x, z: f.z });

      const GNOMON = 3.9;
      const reach = GNOMON / Math.tan((CONFIG.sky.sunElevation * Math.PI) / 180);
      const m = new Mold();
      const l = new Mold();
      // The gnomon: a fin leaning back towards the sun, on a low plinth.
      const ground = f.rise(0, 2);
      m.box(1.5, 0.3, 5.6, C.trim, { p: [0, ground + 0.1, 2.2] });
      m.box(1.1, 0.16, 5.2, C.hull, { p: [0, ground + 0.32, 2.2] });
      m.prism([[0, 0], [4.4, 0], [0, GNOMON]], 0.42, C.hull, { p: [0, ground + 0.4, 0], r: [0, -HALF_PI, 0] });
      m.prism([[0, GNOMON - 0.7], [0.75, GNOMON - 0.7], [0, GNOMON]], 0.46, C.orange, { p: [0, ground + 0.4, 0], r: [0, -HALF_PI, 0] });
      l.box(0.1, 0.1, 0.1, C.orange, { p: [0, ground + GNOMON + 0.5, 0] }, hdrGain(C.orange, 1.8));
      // The dial: a ring of flat tiles, each lying on its own bit of ground, and twelve hour stones.
      const HOURS = 12;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TAU;
        const lx = Math.sin(a) * RADIUS;
        const lz = -Math.cos(a) * RADIUS;
        m.box(0.62, 0.05, 0.3, i % 4 === 0 ? C.trim : C.shade, { p: [lx, f.rise(lx, lz) + 0.03, lz], r: [0, -a, 0] });
      }
      const stones: V3[] = [];
      for (let i = 0; i < HOURS; i++) {
        const a = (i / HOURS) * TAU;
        const lx = Math.sin(a) * (RADIUS - 0.9);
        const lz = -Math.cos(a) * (RADIUS - 0.9);
        const y = f.rise(lx, lz);
        // Hour 0 is the one the shadow rests on, for ever.
        const now = i === 0;
        m.box(0.5, now ? 0.7 : 0.4, 0.9, now ? C.orange : C.hull, { p: [lx, y + (now ? 0.33 : 0.18), lz], r: [0, -a, 0] });
        m.box(0.56, 0.06, 0.96, C.trim, { p: [lx, y + (now ? 0.7 : 0.4), lz], r: [0, -a, 0] });
        l.box(0.18, 0.04, 0.5, now ? C.orange : TINT, { p: [lx, y + (now ? 0.75 : 0.45), lz], r: [0, -a, 0] }, hdrGain(now ? C.orange : TINT, now ? 1.7 : 1.35));
        stones.push([lx, y + (now ? 0.95 : 0.6), lz]);
      }
      // A line of studs from the foot of the gnomon to that stone: where the shadow lies.
      for (let d = 1.2; d < reach - 0.4; d += 1.1) l.box(0.1, 0.03, 0.5, C.orange, { p: [0, f.rise(0, -d) + 0.05, -d] }, hdrGain(C.orange, 1.4));
      const dial = assemble('sundial', m, l, [
        box([0.75, GNOMON / 2 + 0.2, 2.8], [0, ground + GNOMON / 2 + 0.2, 2.2]),
        ...stones.map(([lx, y, lz], i): ColliderSpec => box([0.3, 0.3, 0.5], [lx, y - 0.3, lz], [0, -(i / HOURS) * TAU, 0])),
      ]);
      props.place(dial, { x: f.x, z: f.z, heading: f.heading });

      const at = new THREE.Vector3();
      const marks = stones.map(([lx, y, lz], i) => {
        dial.localToWorld(at.set(lx, y, lz));
        return glints.add(at.x, at.y, at.z, i === 0 ? 2.2 : 1.2, i === 0 ? C.orange : TINT, i === 0 ? 0.8 : 0.3);
      });
      dial.localToWorld(at.set(0, ground + GNOMON + 0.5, 0));
      glints.add(at.x, at.y, at.z, 2.4, C.orange, 0.8, { period: 4, duty: 0.5, floor: 0.4 });
      let sweep = 0;
      parts.push({
        update(dt) {
          if (sweep <= 0) return;
          sweep = Math.max(0, sweep - dt);
          // The hours light up once round the dial and come to rest where they always were; with
          // reduced motion the whole dial glows instead.
          const hand = sweep > 0 ? Math.floor((3 - sweep) / 0.25) % HOURS : -1;
          for (let i = 0; i < marks.length; i++) glints.dim(marks[i], i === hand || (still && sweep > 0) ? 1 : i === 0 ? 0.8 : 0.3);
        },
      });

      beacon(
        'sundial',
        f.wx(3.4, -2.6),
        f.wz(3.4, -2.6),
        {
          kicker: 'Sundial',
          title: 'Always a quarter past',
          body: 'The sun never moves in this sky, so this clock has shown the same time since the day it was built. It has never once been wrong. While you are up here, turn around: the whole outpost is laid out below.',
          facts: [
            { label: 'Time', value: 'A quarter past' },
            { label: 'Accuracy', value: 'Perfect' },
          ],
        },
        'Check the time',
        () => {
          sweep = 3;
          for (let i = 0; i < HOURS; i++) chime(6 + (i % 5) + Math.floor(i / 5) * 5, i * 0.25);
        },
      );
    }
  }

  /* ==================================================== 8 · fresh arrival */
  {
    // Out beyond the south-western ring road, where there is room for what it threw about.
    const mid = ringToward(-Math.SQRT1_2, Math.SQRT1_2);
    const FIELD = 21;
    let spot: { x: number; z: number } | null = null;
    if (mid) {
      const out = Math.hypot(mid.x - home[0], mid.z - home[1]) || 1;
      // As far out as leaves the whole field inside the drivable ground.
      const push = Math.min(38, terrain.radius - FIELD - 6 - out);
      spot = levelSpot(site, mid.x + ((mid.x - home[0]) / out) * push, mid.z + ((mid.z - home[1]) / out) * push, 12, FIELD - 3);
    }
    if (spot && Math.hypot(spot.x, spot.z) + FIELD < terrain.radius - 4) {
      const f = frameAt(spot.x, spot.z, 0);
      site.claim(f.x, f.z, FIELD + 2);
      sites.push({ x: f.x, z: f.z });
      const rand = createRandom(8108);
      const road = nearestRing(f.x, f.z);
      const way = Math.atan2(road.z - f.z, road.x - f.x);

      // What it threw: six rays of boulders, bigger the further they flew, with the way in between two of them.
      const RAYS = 6;
      for (let r = 0; r < RAYS; r++) {
        const angle = way + ((r + 0.5) / RAYS) * TAU;
        for (let d = 7.5, k = 0; d < FIELD; d += range(rand, 3.4, 4.4), k++) {
          const turn = angle + range(rand, -0.09, 0.09);
          const size = 0.85 + (d / FIELD) * range(rand, 0.7, 1.1);
          stones.boulder(f.x + Math.cos(turn) * d, f.z + Math.sin(turn) * d, size, r + k, rand);
        }
      }

      const m = new Mold();
      const l = new Mold();
      // The crater it dug: a low scorched rim round a dark floor, and soot thrown out along the rays.
      m.lathe([[4.6, -0.06], [3.4, 0.34], [2.5, 0.2], [1.2, -0.02], [0.01, -0.05]], 12, C.rockDark);
      m.lathe([[4.6, -0.03], [3.7, 0.26], [4.7, -0.05]], 12, PALETTE.ground);
      for (let r = 0; r < RAYS * 2; r++) {
        const angle = way + (r / (RAYS * 2)) * TAU;
        const from = 4.4;
        const to = r % 2 === 1 ? 10.5 : 7;
        const ax = Math.cos(angle);
        const az = Math.sin(angle);
        const px = -az * 0.5;
        const pz = ax * 0.5;
        const y0 = f.rise(ax * from, az * from) + 0.04;
        const y1 = f.rise(ax * to, az * to) + 0.04;
        m.quad([ax * from - px, y0, az * from - pz], [ax * from + px, y0, az * from + pz], [ax * to, y1, az * to], [ax * to, y1, az * to], PALETTE.crater);
      }
      // The meteorite itself: dark, cracked, and glowing through the cracks.
      const core = rockShapes[1];
      m.add(core.geometry, null, { p: [0.1, -0.35, 0], r: [0.3, 0.8, 0.2], s: [1.5, 1.35, 1.5] }, 0.42, true);
      l.add(new THREE.IcosahedronGeometry(1.02, 0), C.orange, { p: [0.1, 0.35, 0], s: [1, 0.8, 1] }, hdrGain(C.orange, 1.45));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.4;
        l.add(new THREE.OctahedronGeometry(0.2), i % 2 === 0 ? C.orange : C.yellow, { p: [Math.cos(a) * 1.9, 0.12, Math.sin(a) * 1.9], s: [1, 0.5, 1] }, 1.6);
      }
      const rock = assemble('meteorite', m, l, [{ shape: 'ball', radius: 1.35, at: [0.1, 0.4, 0] }]);
      props.place(rock, { x: f.x, z: f.z, heading: 0 });

      // The heat above it: a faint column to find it by from the road.
      const heat = new Mold().add(new THREE.CylinderGeometry(0.15, 0.8, 14, 8, 1, true), '#ffffff', { p: [0, 7.6, 0] });
      heat.fade((_x, y) => Math.max(0, 1 - y / 14.6) ** 1.6);
      const columnMaterial = bin.own(holo(C.orange, 0.13).clone());
      columnMaterial.vertexColors = true;
      const column = new THREE.Mesh(bin.own(heat.build()), columnMaterial);
      rock.add(column);

      const y = terrain.heightAt(f.x, f.z);
      const ember = glints.add(f.x + 0.1, y + 1.3, f.z, 5.5, C.orange, 0.55, { period: 2.8, duty: 0.55, floor: 0.55 });
      let surge = 0;
      parts.push({
        update(dt, elapsed) {
          if (!still) column.scale.set(1 + Math.sin(elapsed * 1.7) * 0.08, 1, 1 + Math.cos(elapsed * 1.3) * 0.08);
          if (surge <= 0) return;
          surge = Math.max(0, surge - dt);
          glints.dim(ember, surge > 0 ? (still ? 1 : 0.75 + 0.25 * Math.sin(elapsed * 8)) : 0.55);
        },
      });

      beacon(
        'arrival',
        f.x + Math.cos(way) * 6.6,
        f.z + Math.sin(way) * 6.6,
        {
          kicker: 'Fresh arrival',
          title: 'Landed last week',
          body: 'This one came in fast, dug its own crater and threw boulders in every direction. It is still warm. The survey team has been told and is on its way, at survey-team speed.',
          facts: [
            { label: 'Temperature', value: 'Toasty' },
            { label: 'Came from', value: 'Up' },
          ],
        },
        'Warm your wheels',
        () => {
          surge = 3;
          chime(1, 0, 'bass');
          chime(3, 0.25, 'bass');
        },
      );
    }
  }

  // Some may not have found a place on a different map, so the count is only known now.
  cards.forEach((card, i) => {
    card.kicker = `Discovery ${i + 1} of ${cards.length} · ${card.kicker ?? ''}`;
  });

  // Zone discs are not ours: anything that strayed onto one (a moved zone, a new road) is a bug.
  if (ctx.debug) {
    for (const item of ctx.interactions.all) {
      if (item.id.startsWith('scatter-') && site.zoneGap(item.position.x, item.position.z) < ZONE_MARGIN) {
        console.warn(`[zemanister] discovery "${item.id}" sits on a zone disc`);
      }
    }
  }

  return {
    sites,
    update(dt, elapsed) {
      for (let i = 0; i < parts.length; i++) parts[i].update?.(dt, elapsed);
      const eye = ctx.camera.position;
      for (let i = 0; i < minors.length; i++) {
        const item = minors[i];
        item.object.visible = Math.hypot(eye.x - item.x, eye.z - item.z, eye.y) < MINOR_RANGE;
      }
    },
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      bin.dispose();
    },
  };
}

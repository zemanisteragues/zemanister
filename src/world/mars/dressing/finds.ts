/**
 * Three things to find off the roads of Mars. Each is a small set-piece with a beacon pad, a
 * card and a small reaction to the interact key, and each claims its ground so the rocks keep
 * their distance.
 *
 *   1  an old survey lander, half under the sand, on the apron of the biggest open crater
 *   2  a weather mast on the plain behind the base, its cups turning
 *   3  a boulder in the dry river bed, split open along the salts the water left in it
 *
 * Where they go is worked out from the craters, the roads, the base and the river bed, not
 * written down as coordinates: at least 40 m from every place and 15 m from every road, and
 * never on a place's own ground (the fence).
 */
import * as THREE from 'three';
import { PALETTE, WORLDS } from '../../../config';
import { makeRock, paintMaterial, type ColliderSpec, type PropMeta, type PropSet } from '../../props';
import type { CardData, GameContext } from '../../../types';
import type { Glints } from '../../scatter/glints';
import { Bin, HALF_PI, Mold, TAU, createRandom, groundQuaternion, hdrGain, meshesOf, range, type Site, type Xf } from '../../scatter/shared';
import type { Wayfinding } from '../../scatter/wayfinding';
import type { Fence } from './fence';

/** Beacons and cards of the finds share this colour: nothing else on Mars is this cold. */
const TINT = PALETTE.glass;
/** A find stands at least this far from the edge of every disc and of every road. */
const FROM_PLACES = 40;
const FROM_ROADS = 15;
/** A trail of studs is laid from the nearest dressed road when the find is no further from it than this. */
const TRAIL_REACH = 90;
/** A beacon pad is drawn out to this distance, and its flat parts (plate, ring, light column) only this near. */
const PAD_RANGE = 150;
const PAD_FLAT_RANGE = 55;

const GROUND = WORLDS.mars.ground;
const C = {
  hull: PALETTE.hull,
  shade: PALETTE.hullShade,
  trim: PALETTE.trim,
  trimLight: PALETTE.trimLight,
  foil: PALETTE.foil,
  orange: PALETTE.accent,
  yellow: PALETTE.accent3,
  teal: PALETTE.accent2,
  sand: GROUND.sand ?? GROUND.groundLight,
  dust: GROUND.groundLight,
} as const;

type V3 = readonly [number, number, number];

interface Part {
  update(dt: number, elapsed: number): void;
}

export interface Finds {
  /** Where each one stands, with the pad a visitor parks on. */
  readonly sites: readonly { id: string; x: number; z: number; pad: { x: number; z: number } }[];
  /** Let the weather mast report what the weather is doing. */
  setDevils(count: () => number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** `site` is the fenced site; its claims are everybody's. */
export function createFinds(ctx: GameContext, site: Site, fence: Fence, props: PropSet, glints: Glints, wayfinding: Wayfinding): Finds {
  const bin = new Bin();
  const terrain = ctx.terrain;
  const still = ctx.reducedMotion;
  const world = WORLDS.mars;
  const [cx, cz] = world.center;
  const hub = world.zones.find((zone) => zone.id === world.home) ?? world.zones[0];
  const paint = paintMaterial();
  // Vertex colours carry the brightness, so every light of every find shares one material.
  const lightMaterial = bin.own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));

  const discGap = (x: number, z: number): number => {
    let nearest = Infinity;
    for (const zone of world.zones) nearest = Math.min(nearest, Math.hypot(x - zone.center[0], z - zone.center[1]) - zone.radius);
    return nearest;
  };
  /** Room for something of `radius` at (x, z): far enough from places, roads, the fence and the rim. */
  const free = (x: number, z: number, radius: number): boolean =>
    discGap(x, z) >= FROM_PLACES + radius &&
    site.roadGap(x, z, FROM_ROADS + radius + 1) >= FROM_ROADS + radius &&
    fence.gap(x, z) >= radius + 2 &&
    site.clearGap(x, z) >= radius &&
    Math.hypot(x - cx, z - cz) + radius + 8 <= world.radius;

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
  const box = (half: V3, at: V3, rot?: V3): ColliderSpec => ({ shape: 'box', half, at, rot });
  const drum = (halfHeight: number, radius: number, at: V3, rot?: V3): ColliderSpec => ({ shape: 'cylinder', halfHeight, radius, at, rot });

  /**
   * A drift of sand of radius 1 by height 1 before `xf`: pale on its crown, the ground's own
   * colour at its skirt, and the skirt sunk into the ground so the slope it lies on draws its edge.
   */
  const drift = (into: Mold, radius: number, height: number, xf: Xf): void => {
    const s = xf.s === undefined ? [1, 1, 1] : typeof xf.s === 'number' ? [xf.s, xf.s, xf.s] : xf.s;
    const scaled: Xf = { ...xf, s: [s[0] * radius, s[1] * height, s[2] * radius] };
    into.lathe([[1, -0.5], [0.8, 0.12]], 12, GROUND.ground, scaled, 1.02);
    into.lathe([[0.8, 0.12], [0.5, 0.58]], 12, C.dust, scaled, 1.06);
    into.lathe([[0.5, 0.58], [0.22, 0.9], [0.01, 1]], 12, C.sand, scaled, 0.94);
  };

  const parts: Part[] = [];
  const pads: { x: number; z: number; object: THREE.Object3D; flat: THREE.Object3D | null }[] = [];
  const cards: CardData[] = [];
  const sites: { id: string; x: number; z: number; pad: { x: number; z: number } }[] = [];
  let devilCount: () => number = () => 0;

  const chime = (degree: number, delay: number, voice: 'chime' | 'pluck' | 'bass' = 'chime'): void => {
    ctx.audio?.tone(degree, { delay, voice, volume: 0.5 });
  };

  /** A kit beacon pad on the ground, wired to a card and a reaction; a trail of studs leads to it from a road that is near. */
  const beacon = (id: string, x: number, z: number, card: Omit<CardData, 'accent'>, prompt: string, react: () => void): void => {
    const shown: CardData = { ...card, accent: TINT };
    cards.push(shown);
    const pad = props.beacon(
      {
        id: `mars-find-${id}`,
        position: new THREE.Vector3(x, terrain.heightAt(x, z), z),
        radius: 3.2,
        prompt,
        card: shown,
        onActivate: () => {
          ctx.audio?.play('ping');
          react();
        },
      },
      { color: TINT, radius: 1.6 },
    );
    // The pad follows the slope, or one edge of it would be buried.
    groundQuaternion(terrain, x, z, 0, pad.object.quaternion);
    pad.object.position.y += 0.03;
    // The kit builds a pad as its flat parts in one group and the floating marker beside it.
    pads.push({ x, z, object: pad.object, flat: pad.object.children.length > 1 ? pad.object.children[0] : null });
    let nearest = Infinity;
    for (const track of wayfinding.tracks) {
      for (const [px, pz] of track.path.points) nearest = Math.min(nearest, Math.hypot(px - x, pz - z));
    }
    if (nearest <= TRAIL_REACH) wayfinding.addTrail(x, z, TINT);
  };

  /* ====================================================== 1 · survey lander */
  {
    // The biggest crater with free ground on its apron; the lander lies on the side people
    // arrive from if that is free, else the next side round.
    let found: { x: number; z: number; ux: number; uz: number } | null = null;
    for (const crater of site.ground.craters) {
      if (crater.radius < 6) break;
      const facing = Math.atan2(hub.center[1] - crater.z, hub.center[0] - crater.x);
      for (let k = 0; k < 8 && !found; k++) {
        const angle = facing + ((k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * TAU) / 8;
        const ux = Math.cos(angle);
        const uz = Math.sin(angle);
        const x = crater.x + ux * (crater.radius * 1.3 + 3.5);
        const z = crater.z + uz * (crater.radius * 1.3 + 3.5);
        if (free(x, z, 5) && free(x + ux * 6.2, z + uz * 6.2, 2) && site.claimGap(x, z, 6) >= 1 && site.craterT(x, z) >= 1.25) found = { x, z, ux, uz };
      }
      if (found) break;
    }
    if (found) {
      const { x, z, ux, uz } = found;
      const heading = Math.atan2(-ux, -uz) + 0.5;
      site.claim(x, z, 9);

      const m = new Mold();
      const l = new Mold();
      // The sand the storms have laid against it: a long drift on the windward side, a lobe in its lee.
      drift(m, 3.7, 0.74, { p: [-0.9, 0, -0.7], r: [0, 0.3, 0], s: [1.15, 1, 1.7] });
      drift(m, 2.1, 0.38, { p: [1.7, 0, 1.9], s: [1, 1, 1.5] });
      // The craft: a six-sided bus on three legs, canted over, one side under the drift.
      const cant: V3 = [0.15, 0.4, -0.21];
      const seat: V3 = [0, 0.86, 0];
      m.push({ p: seat, r: cant });
      l.push({ p: seat, r: cant });
      m.cyl(1.35, 1.35, 0.56, 6, C.hull);
      m.cyl(1.43, 1.43, 0.08, 6, C.trim, { p: [0, 0.3, 0] });
      m.cyl(1.38, 1.38, 0.12, 6, C.orange, { p: [0, -0.12, 0] });
      m.cyl(1.05, 0.72, 0.42, 6, C.foil, { p: [0, -0.48, 0] });
      m.cyl(0.3, 0.46, 0.3, 8, C.trim, { p: [0, -0.8, 0] });
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 6 + (i * TAU) / 3;
        const sx = Math.sin(a);
        const sz = Math.cos(a);
        m.beam([sx * 1.2, -0.1, sz * 1.2], [sx * 2.35, -0.98, sz * 2.35], 0.09, 0.09, C.trimLight);
        m.beam([sx * 0.8, -0.6, sz * 0.8], [sx * 2.35, -0.98, sz * 2.35], 0.06, 0.06, C.trimLight);
        m.cyl(0.34, 0.34, 0.07, 8, C.shade, { p: [sx * 2.35, -1.02, sz * 2.35] });
      }
      // On the deck: an instrument box, a tank, the camera mast and the dish.
      m.box(0.74, 0.4, 0.52, C.shade, { p: [-0.42, 0.54, 0.34] });
      m.box(0.78, 0.05, 0.56, C.trim, { p: [-0.42, 0.76, 0.34] });
      m.add(new THREE.IcosahedronGeometry(0.33, 1), C.foil, { p: [0.55, 0.62, 0.42] });
      m.cyl(0.05, 0.07, 1.5, 6, C.trimLight, { p: [0.3, 1.09, -0.52] });
      m.box(0.54, 0.27, 0.3, C.hull, { p: [0.3, 1.94, -0.52] });
      m.box(0.6, 0.05, 0.36, C.trim, { p: [0.3, 2.1, -0.52] });
      for (const side of [-1, 1]) l.cyl(0.075, 0.075, 0.04, 8, PALETTE.glass, { p: [0.3 + side * 0.13, 1.94, -0.68], r: [HALF_PI, 0, 0] }, 0.85);
      l.box(0.12, 0.12, 0.12, C.orange, { p: [0.3, 2.2, -0.52] }, hdrGain(C.orange, 1.7));
      m.cyl(0.05, 0.06, 0.5, 6, C.trimLight, { p: [-0.78, 0.59, -0.42] });
      m.push({ p: [-0.78, 0.92, -0.42], r: [-0.7, 0.4, 0.35] });
      const bowl: [number, number][] = [];
      for (let i = 0; i <= 4; i++) bowl.push([Math.max(0.001, (0.74 * i) / 4), 0.24 * (i / 4) ** 2]);
      m.lathe(bowl, 10, C.hull);
      m.lathe([...bowl].reverse(), 10, C.shade, { p: [0, 0.03, 0] });
      m.cyl(0.02, 0.02, 0.5, 4, C.trim, { p: [0, 0.25, 0] });
      m.pop();
      // Two round solar fans on short arms: one still tilted at the sun, one gone under the sand.
      const fan = (at: V3, rot: V3): void => {
        m.push({ p: at, r: rot });
        m.cyl(1.12, 1.12, 0.05, 10, C.trim);
        m.cyl(1.0, 1.0, 0.02, 10, C.trimLight, { p: [0, 0.035, 0] });
        for (let i = 0; i < 5; i++) m.box(2.0, 0.03, 0.04, C.shade, { p: [0, 0.05, 0], r: [0, (i * Math.PI) / 5, 0] });
        m.cyl(0.16, 0.16, 0.07, 8, C.orange, { p: [0, 0.05, 0] });
        m.pop();
      };
      m.box(0.9, 0.07, 0.07, C.trimLight, { p: [1.75, 0.2, 0] });
      fan([3.1, 0.34, 0], [0.12, 0, 0.2]);
      m.box(0.9, 0.07, 0.07, C.trimLight, { p: [-1.75, 0.2, 0] });
      fan([-3.0, 0.02, 0], [0.05, 0, -0.1]);
      m.pop();
      l.pop();

      const lander = assemble('survey-lander', m, l, [
        drum(0.95, 1.45, [0, 0.62, 0], cant),
        { shape: 'ball', radius: 0.55, at: [-0.9, 1.9, -0.2] },
        box([1.0, 0.4, 1.0], [2.9, 1.0, -1.2], [0, 0.4, 0]),
      ]);
      lander.scale.setScalar(1.2);
      props.place(lander, { x, z, heading });

      // The lamp on the camera head: a slow, patient blink, and a hurried one when woken.
      const lampAt = new THREE.Vector3(0.3, 2.2, -0.52).applyEuler(new THREE.Euler(cant[0], cant[1], cant[2])).add(new THREE.Vector3(seat[0], seat[1] + 0.16, seat[2]));
      lander.localToWorld(lampAt);
      const lamp = glints.add(lampAt.x, lampAt.y, lampAt.z, 1.6, C.orange, 0.85, { period: 3.1, duty: 0.14, floor: 0.1 });
      const steady = glints.level(lamp);
      let awake = 0;
      parts.push({
        update(dt, elapsed) {
          if (awake <= 0) return;
          awake = Math.max(0, awake - dt);
          // An excited flicker; with reduced motion it simply burns brighter for a moment.
          glints.dim(lamp, awake > 0 ? (still || Math.sin(elapsed * 26) > 0 ? 1 : 0.2) : steady);
        },
      });

      const pad = { x: x + ux * 6.2, z: z + uz * 6.2 };
      sites.push({ id: 'lander', x, z, pad });
      beacon(
        'lander',
        pad.x,
        pad.z,
        {
          kicker: 'Old survey lander',
          title: 'Half under the sand',
          body: 'A survey lander that set down here long before the base was built. The dust storms have buried one side of it. One lamp still blinks whenever the sun reaches the panel that is left.',
          facts: [
            { label: 'Status', value: 'Asleep' },
            { label: 'Landed', value: 'Before the base' },
          ],
        },
        'Wake it',
        () => {
          awake = 2.6;
          chime(9, 0, 'pluck');
          chime(12, 0.22, 'pluck');
        },
      );
    }
  }

  /* ====================================================== 2 · weather mast */
  {
    // Behind the base as seen from the middle of the map: the plain a new arrival has at its
    // back. The highest level ground there that has room.
    const away = Math.hypot(hub.center[0] - cx, hub.center[1] - cz);
    const dx0 = away > 1 ? (hub.center[0] - cx) / away : 0;
    const dz0 = away > 1 ? (hub.center[1] - cz) / away : 1;
    const ax = hub.center[0] + dx0 * (hub.radius + 52);
    const az = hub.center[1] + dz0 * (hub.radius + 52);
    const PAD_OUT = 7.5;
    let best: { x: number; z: number } | null = null;
    let bestScore = -Infinity;
    for (let dz = -30; dz <= 30; dz += 2) {
      for (let dx = -30; dx <= 30; dx += 2) {
        const x = ax + dx;
        const z = az + dz;
        // Out on the plain, not under the rim wall: the mast should stand against the sky.
        if (!free(x, z, 4) || site.craterT(x, z) < 1.6 || site.claimGap(x, z, 4) < 4 || Math.hypot(x - cx, z - cz) > world.radius - 30) continue;
        // The pad lies towards the base, and wants level ground of its own.
        const toHub = Math.hypot(hub.center[0] - x, hub.center[1] - z) || 1;
        const px = x + ((hub.center[0] - x) / toHub) * PAD_OUT;
        const pz = z + ((hub.center[1] - z) / toHub) * PAD_OUT;
        const apron = site.relief(px, pz, 2);
        if (!free(px, pz, 2) || site.craterT(px, pz) < 1.5 || apron.max - apron.min > 0.4) continue;
        const { min, max } = site.relief(x, z, 3);
        const score = terrain.heightAt(x, z) - (max - min) * 2 - Math.hypot(dx, dz) * 0.03;
        if (score > bestScore) {
          bestScore = score;
          best = { x, z };
        }
      }
    }
    if (best) {
      const { x, z } = best;
      // The cabinet door, and the pad in front of it, face the base.
      const heading = Math.atan2(-(hub.center[0] - x), -(hub.center[1] - z));
      const fx = -Math.sin(heading);
      const fz = -Math.cos(heading);
      site.claim(x, z, 7);

      const HEIGHT = 9;
      const m = new Mold();
      const l = new Mold();
      // A tripod foot, the pole, and a cross-arm for the instruments.
      m.cyl(0.42, 0.5, 0.2, 8, C.trim, { p: [0, 0.1, 0] });
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3 + Math.PI / 3;
        m.beam([Math.sin(a) * 1.25, 0.06, Math.cos(a) * 1.25], [0, 1.7, 0], 0.09, 0.09, C.trimLight);
        m.cyl(0.24, 0.28, 0.1, 6, C.trim, { p: [Math.sin(a) * 1.25, 0.05, Math.cos(a) * 1.25] });
      }
      m.cyl(0.05, 0.1, HEIGHT - 0.2, 6, C.hull, { p: [0, 0.2 + (HEIGHT - 0.2) / 2, 0] });
      for (const band of [0.32, 0.56, 0.8]) m.cyl(0.115, 0.125, 0.3, 6, C.orange, { p: [0, HEIGHT * band, 0] });
      m.box(2.5, 0.07, 0.07, C.trimLight, { p: [0, 6.3, 0] });
      // A louvred box for the thermometer on one end, the vane on the other.
      for (let i = 0; i < 4; i++) m.box(0.44, 0.05, 0.44, C.hull, { p: [-1.2, 6.42 + i * 0.11, 0] });
      m.cyl(0.02, 0.02, 0.5, 4, C.trim, { p: [1.2, 6.58, 0] });
      m.push({ p: [1.2, 6.86, 0], r: [0, 0.9, 0] });
      m.box(0.9, 0.03, 0.03, C.trim);
      m.box(0.3, 0.26, 0.02, C.orange, { p: [-0.42, 0, 0] });
      m.add(new THREE.ConeGeometry(0.06, 0.2, 5), C.trim, { p: [0.52, 0, 0], r: [0, 0, -HALF_PI] });
      m.pop();
      // The cabinet with the logger, and the panel that feeds it.
      m.box(0.72, 1.0, 0.5, C.hull, { p: [0, 1.5, -0.42] });
      m.box(0.76, 0.06, 0.54, C.trim, { p: [0, 2.03, -0.42] });
      m.box(0.74, 0.14, 0.52, C.orange, { p: [0, 1.12, -0.42] });
      l.box(0.4, 0.22, 0.02, C.teal, { p: [0, 1.66, -0.68] }, hdrGain(C.teal, 1.25));
      m.beam([0, 2.6, 0.1], [0, 3.0, 0.75], 0.05, 0.05, C.trimLight);
      m.push({ p: [0, 3.05, 0.8], r: [-0.62, 0, 0] });
      m.box(1.5, 0.05, 0.95, C.trim);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) m.box(0.44, 0.02, 0.4, (i + j) % 2 === 0 ? C.trimLight : '#3a3760', { p: [-0.48 + i * 0.48, 0.035, -0.22 + j * 0.44] });
      m.pop();
      l.add(new THREE.OctahedronGeometry(0.12), C.orange, { p: [0, HEIGHT + 0.42, 0] }, hdrGain(C.orange, 1.6));

      const mast = assemble('weather-mast', m, l, [drum(0.9, 1.3, [0, 0.9, 0]), box([0.4, 1.1, 0.3], [0, 1.1, -0.42]), drum(HEIGHT / 2, 0.14, [0, HEIGHT / 2, 0])]);
      props.place(mast, { x, z, heading });

      // The cups: the one part that turns.
      const cups = new Mold();
      cups.cyl(0.07, 0.07, 0.16, 6, C.trim);
      for (let i = 0; i < 3; i++) {
        const a = (i * TAU) / 3;
        cups.box(0.56, 0.03, 0.03, C.trim, { p: [Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3], r: [0, a + HALF_PI, 0] });
        cups.add(new THREE.SphereGeometry(0.13, 6, 4, 0, Math.PI), i === 0 ? C.orange : C.hull, { p: [Math.sin(a) * 0.6, 0, Math.cos(a) * 0.6], r: [0, a + HALF_PI, 0] });
      }
      const rotor = new THREE.Mesh(bin.own(cups.build()), paint);
      rotor.name = 'weather-mast-cups';
      rotor.position.set(0, HEIGHT + 0.14, 0);
      mast.add(rotor);

      const at = mast.localToWorld(new THREE.Vector3(0, HEIGHT + 0.42, 0));
      glints.add(at.x, at.y, at.z, 1.5, C.orange, 0.6);
      let gust = 0;
      parts.push({
        update(dt, elapsed) {
          gust = Math.max(0, gust - dt);
          if (still) return;
          // The wind is never quite steady; asked for a reading, the cups get a gust.
          rotor.rotation.y += dt * (2.6 + 1.1 * Math.sin(elapsed * 0.37) + 7 * Math.min(1, gust));
        },
      });

      const pad = { x: x + fx * PAD_OUT, z: z + fz * PAD_OUT };
      sites.push({ id: 'weather', x, z, pad });
      beacon(
        'weather',
        pad.x,
        pad.z,
        {
          kicker: 'Weather mast',
          title: 'Watching the wind',
          body: 'It logs wind, pressure and dust for the base, and sends a report every hour. The dust devils that wander the plain show up here first.',
          facts: [
            { label: 'Height', value: `${HEIGHT} m` },
            { label: 'Reports', value: 'Every hour' },
          ],
        },
        'Read the log',
        () => {
          gust = 2.5;
          chime(7, 0);
          chime(10, 0.18);
          const devils = devilCount();
          const dust = devils === 0 ? 'No dust devils on the plain.' : devils === 1 ? 'One dust devil on the plain.' : `${devils} dust devils on the plain.`;
          ctx.events.emit('ui:notice', { text: `Wind 6 m/s from the north. ${dust}` });
        },
      );
    }
  }

  /* ======================================================= 3 · split stone */
  {
    const channel = world.landforms.flatMap((landform) => (landform.kind === 'channel' ? [landform] : []))[0];
    // Half way down the river bed, on the lowest ground near its declared course (the bed as
    // built strays a few metres from it).
    let spot: { x: number; z: number; ux: number; uz: number } | null = null;
    if (channel) {
      const pts = channel.points;
      let length = 0;
      for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      let mid = pts[0];
      for (let i = 1, walked = 0; i < pts.length; i++) {
        const leg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (walked + leg >= length / 2) {
          const t = (length / 2 - walked) / (leg || 1);
          mid = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
          break;
        }
        walked += leg;
      }
      let low = Infinity;
      let bed: { x: number; z: number } | null = null;
      for (let dz = -12; dz <= 12; dz += 1) {
        for (let dx = -12; dx <= 12; dx += 1) {
          const x = mid[0] + dx;
          const z = mid[1] + dz;
          if (!free(x, z, 4)) continue;
          // Flat floor: the level of the ground round the point, so the middle of the bed wins.
          const { max } = site.relief(x, z, 2.5);
          const score = max + Math.hypot(dx, dz) * 0.01;
          if (score < low) {
            low = score;
            bed = { x, z };
          }
        }
      }
      if (bed && terrain.heightAt(bed.x, bed.z) < -channel.depth * 0.6) {
        // Which way the bed runs here: the lowest ground a few metres off, on the side of the base.
        let ux = 1;
        let uz = 0;
        let lowest = Infinity;
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * TAU;
          const px = bed.x + Math.cos(a) * 6.5;
          const pz = bed.z + Math.sin(a) * 6.5;
          const toHub = Math.hypot(hub.center[0] - px, hub.center[1] - pz);
          const score = site.relief(px, pz, 1.5).max + toHub * 0.002;
          if (free(px, pz, 2) && score < lowest) {
            lowest = score;
            ux = Math.cos(a);
            uz = Math.sin(a);
          }
        }
        if (lowest < Infinity) spot = { x: bed.x, z: bed.z, ux, uz };
      }
    }
    if (spot) {
      // The stone stands against the far bank, so the bed stays a way through; the pad lies up the bed from it.
      const side = (hub.center[0] - spot.x) * -spot.uz + (hub.center[1] - spot.z) * spot.ux > 0 ? -1 : 1;
      const x = spot.x + -spot.uz * side * 1.9;
      const z = spot.z + spot.ux * side * 1.9;
      const pad = { x: spot.x + spot.ux * 6.4, z: spot.z + spot.uz * 6.4 };
      // The split runs along the bed: from the pad you look straight into it.
      const heading = Math.atan2(-spot.ux, -spot.uz);
      site.claim(x, z, 6);
      const rand = createRandom(7391);

      /** One half of a kit rock: everything on the far side of the cut is pressed flat onto it, and the cut face is pale with salt. */
      const half = (keep: 1 | -1): { geometry: THREE.BufferGeometry; hull: Float32Array } => {
        const geometry = meshesOf(makeRock({ seed: 7, tones: { base: GROUND.rock, dark: GROUND.rockDark, dust: GROUND.groundLight } }))[0].geometry.clone();
        const position = geometry.getAttribute('position') as THREE.BufferAttribute;
        const color = geometry.getAttribute('color') as THREE.BufferAttribute;
        const salt = new THREE.Color('#ead8c8');
        const seen = new Map<string, number[]>();
        for (let i = 0; i < position.count; i++) {
          if (position.getX(i) * keep < 0) {
            position.setX(i, 0);
            const shade = 0.9 + 0.1 * Math.sin(position.getY(i) * 9 + position.getZ(i) * 7);
            color.setXYZ(i, salt.r * shade, salt.g * shade, salt.b * shade);
          }
          seen.set(`${Math.round(position.getX(i) * 500)},${Math.round(position.getY(i) * 500)},${Math.round(position.getZ(i) * 500)}`, [position.getX(i), position.getY(i), position.getZ(i)]);
        }
        geometry.computeVertexNormals();
        return { geometry, hull: new Float32Array([...seen.values()].flat()) };
      };
      const SIZE = 1.75;
      const GAP = 0.46;
      const LEAN = 0.17;
      const m = new Mold();
      const l = new Mold();
      const specs: ColliderSpec[] = [];
      for (const keep of [1, -1] as const) {
        const { geometry, hull } = half(keep);
        const at: V3 = [keep * GAP, -0.12, 0];
        const rot: V3 = [0, 0, -keep * LEAN];
        m.add(geometry, null, { p: at, r: rot, s: SIZE });
        specs.push({ shape: 'hull', points: Float32Array.from(hull, (v) => v * SIZE), at, rot });
        // Crystals standing out of the cut face, and a few fallen between the halves.
        l.push({ p: at, r: rot });
        for (let i = 0; i < 7; i++) {
          const y = range(rand, 0.16, 0.62) * SIZE;
          const zc = range(rand, -0.5, 0.5) * SIZE * (1 - y / (SIZE * 0.95));
          const long = range(rand, 0.22, 0.5);
          const tint = i % 3 === 0 ? C.teal : TINT;
          l.cyl(0.015, range(rand, 0.06, 0.1), long, 6, tint, { p: [-keep * long * 0.45, y, zc], r: [range(rand, -0.5, 0.5), 0, keep * (HALF_PI + range(rand, -0.35, 0.35))] }, hdrGain(tint, 1.35));
        }
        l.pop();
      }
      for (let i = 0; i < 6; i++) {
        const tint = i % 2 === 0 ? TINT : C.teal;
        const tall = range(rand, 0.16, 0.34);
        l.cyl(0.012, range(rand, 0.05, 0.08), tall, 6, tint, { p: [range(rand, -0.3, 0.3), tall / 2 - 0.04, range(rand, -1.3, 1.3)], r: [range(rand, -0.3, 0.3), 0, range(rand, -0.3, 0.3)] }, hdrGain(tint, 1.3));
      }
      // Salt left where the last water dried, on the floor of the bed between the halves.
      m.lathe([[1.5, 0.0], [0.9, 0.035], [0.01, 0.05]], 9, '#e2cdbb', { p: [0, -0.02, 0], s: [0.55, 1, 1.5] });

      const stone = assemble('split-stone', m, l, specs);
      props.place(stone, { x, z, heading });

      const at = stone.localToWorld(new THREE.Vector3(0, 0.9, 0));
      const glow = glints.add(at.x, at.y, at.z, 2.6, TINT, 0.3, { period: 3.6, duty: 0.5, floor: 0.6 });
      const rest = glints.level(glow);
      let shine = 0;
      parts.push({
        update(dt, elapsed) {
          if (shine <= 0) return;
          shine = Math.max(0, shine - dt);
          glints.dim(glow, shine > 0 ? (still ? 0.8 : 0.62 + 0.2 * Math.sin(elapsed * 7)) : rest);
        },
      });

      sites.push({ id: 'river', x, z, pad });
      beacon(
        'river',
        pad.x,
        pad.z,
        {
          kicker: 'Dry river bed',
          title: 'Water ran here once',
          body: 'This channel was cut by running water, a very long time ago. The water left salts in the cracks of this boulder, and one cold night it split along them. The crystals inside have not seen the sun before.',
          facts: [
            { label: 'Inside', value: 'Salt crystals' },
            { label: 'The bed', value: 'Dry ever since' },
          ],
        },
        'Look closer',
        () => {
          shine = 3;
          for (let i = 0; i < 4; i++) chime(11 + i * 2, i * 0.16);
        },
      );
    }
  }

  // Some may not have found a place on a changed map, so the count is only known now.
  cards.forEach((card, i) => {
    card.kicker = `Find ${i + 1} of ${cards.length} · ${card.kicker ?? ''}`;
  });

  return {
    sites,
    setDevils(count) {
      devilCount = count;
    },
    update(dt, elapsed) {
      for (let i = 0; i < parts.length; i++) parts[i].update(dt, elapsed);
      // From across the plain a pad is its marker and nothing else; further off, not even that.
      const eye = ctx.camera.position;
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        const distance = Math.hypot(eye.x - pad.x, eye.z - pad.z, eye.y);
        pad.object.visible = distance < PAD_RANGE;
        if (pad.flat) pad.flat.visible = distance < PAD_FLAT_RANGE;
      }
    },
    dispose() {
      bin.dispose();
      sites.length = 0;
    },
  };
}

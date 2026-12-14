/**
 * Review aid (`?gallery=1`): every prop of the kit laid out in captioned rows east of the
 * rover spawn. The rows run north-south and step back eastwards like bleachers: loose toys
 * nearest (x = 5), the big structures behind (out to x ≈ 56, z -30 … 20). Everything that needs
 * level ground is on the landing zone's level disc; the big structures further out stand on slabs.
 * Loose props are simulated, animated ones run, and two pads are real interactables, so
 * driving through the rows exercises the whole kit. Captions name the builder to call.
 *
 * Everything faces west, towards the spawn; driving features are entered travelling east.
 * The sun is in the east-south-east, so the fronts are in shade from the spawn: look from the
 * south or east (e.g. `__zemanister.look({x:30,y:14,z:34},{x:22,y:1,z:0})`) for the sunlit sides.
 *
 * THE SMASH LANE is a level deck south of the pad, beside the road to the circuit, with
 * everything in the kit that breaks standing in one line along it:
 *   const lane = __zemanister.systems.gallery.smash;
 *   __zemanister.teleport(lane.start); __zemanister.drive({ throttle: 1, boost: true });
 * `lane.items` names each prop, where it stands along the lane (z) and its handle.
 *
 * THE DRESS DECK (dress/gallery.ts) floats over the open ground to the south-east with the
 * dress kit on it: deck pieces, rocks in every world's tones, chapter boards, both ports.
 *   const deck = __zemanister.systems.gallery.dress;
 *   __zemanister.look(deck.views.pieces.from, deck.views.pieces.to);
 */
import * as THREE from 'three';
import { PALETTE, ZONES } from '../config';
import { carveBreakable } from './breakage';
import { createDressDeck, dressBareWorlds, type DressDeck } from './dress/gallery';
import { mat } from './materials';
import { makeLabel } from './text';
import {
  KIT_COLORS,
  Sculpt,
  breakHandle,
  createPropSet,
  headingTo,
  lit,
  makeBall,
  makeBankedCurve,
  makeBarrel,
  makeBarrier,
  makeBeaconPad,
  makeBillboard,
  makeBoulders,
  makeBumpStrip,
  makeCanister,
  makeCone,
  makeCrate,
  makeCrystal,
  makeCrystalCluster,
  makeDish,
  makeDome,
  makeDomino,
  makeFlag,
  makeGateway,
  makeHabitat,
  makeHalfPipe,
  makeHangar,
  makeHoloScreen,
  makeKicker,
  makeLampPost,
  makeLandingPad,
  makeLightStrip,
  makeMast,
  makePylon,
  makeRamp,
  makeRock,
  makeSignpost,
  makeSolarArray,
  makeSupplyPod,
  makeTank,
  makeTelescope,
  painted,
} from './props';
import type { Aimable, Placement, PropLike } from './props';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { BreakableHandle, CardData, GameContext, System, WorldId } from '../types';
import type { Dressing } from './dress/dress';

/** Props face the rover spawn (west). */
const FACE_WEST = Math.PI / 2;

/**
 * Position inside an exhibit, as the viewer sees it from the west: metres to the right of its
 * centre (south), metres behind the row line (east), and an extra turn on top of facing west.
 */
type Spot = (along?: number, back?: number, turn?: number) => Placement;

interface Exhibit {
  caption: string;
  /** Room it needs along the row (north-south), metres. */
  width: number;
  /** How far it reaches towards the viewer (west) from the row line; the caption goes just beyond. */
  front?: number;
  /** How far it reaches behind the row line. Giving this stands it on a level slab (for big things on uneven ground). */
  back?: number;
  /** Fixed centre along the row (world z) instead of the next free slot. */
  z?: number;
  build(spot: Spot): void;
}

/** The line of breakable props (see the header): where to put the rover, and what stands where. */
export interface SmashLane {
  /** For `__zemanister.teleport`: the south end of the deck, facing up the lane (north). */
  start: { x: number; z: number; heading: number; surfaceY: number };
  /** Height of the deck. */
  top: number;
  items: { name: string; z: number; handle: BreakableHandle | undefined }[];
}

/** Centre line of the smash lane (x), its two ends (z, south then north) and its width. */
const LANE = { x: 9, south: 115.5, north: 29.5, width: 7 } as const;

export function createPropGallery(ctx: GameContext): System & { smash: SmashLane; dress: DressDeck; dressed: Partial<Record<WorldId, Dressing>> } {
  const props = createPropSet(ctx, 'prop-gallery');
  const slabGeometry = new THREE.BoxGeometry(1, 1, 1);
  const slabColliders: RAPIER.Collider[] = [];
  const content = ctx.content;
  const project = content.projects[0];
  const card: CardData = {
    kicker: project.kicker,
    title: project.title,
    body: project.summary,
    tags: project.tags,
    accent: project.accent,
    links: project.links,
  };
  const about: CardData = {
    kicker: content.owner.role,
    title: content.owner.name,
    body: content.owner.tagline,
    facts: [
      { label: 'Based', value: content.owner.location },
      { label: 'Status', value: content.owner.status },
    ],
    tags: content.skills[0]?.items.slice(0, 3),
  };

  const ground = (x: number, z: number): number => ctx.terrain.heightAt(x, z);

  /** A plaque on the ground, tilted back like a museum label, facing west. */
  function plaque(text: string, x: number, z: number, opts: Parameters<typeof makeLabel>[1]): void {
    const label = makeLabel(text, { font: 'mono', weight: 600, plate: true, anchorY: 'bottom', fontSize: 56, letterSpacing: 0.02, ...opts });
    label.object.position.set(x, ground(x, z) + 0.03, z);
    label.object.rotation.set(0.95, FACE_WEST, 0, 'YXZ');
    props.add(label);
  }

  /** A level slab reaching down into the terrain; returns how far its top is above the ground at (x, z). */
  function slab(x: number, z: number, cx: number, depth: number, width: number): number {
    let top = -Infinity;
    for (const dx of [-0.5, 0, 0.5]) for (const dz of [-0.5, 0, 0.5]) top = Math.max(top, ground(cx + dx * depth, z + dz * width));
    top += 0.03;
    const mesh = new THREE.Mesh(slabGeometry, mat(PALETTE.groundDark));
    mesh.scale.set(depth, 3, width);
    mesh.position.set(cx, top - 1.5, z);
    mesh.receiveShadow = true;
    props.add(mesh);
    slabColliders.push(ctx.physics.addStaticBox({ x: cx, y: top - 1.5, z }, { x: depth / 2, y: 1.5, z: width / 2 }));
    return top - ground(x, z);
  }

  /** `start` is the north end of the row; by default the row is centred on z = 0. */
  function row(title: string, color: string, x: number, exhibits: Exhibit[], gap = 1.4, start?: number): void {
    const total = exhibits.reduce((sum, e) => sum + e.width, 0) + gap * (exhibits.length - 1);
    let cursor = start ?? -total / 2;
    let north = Infinity;
    for (const exhibit of exhibits) {
      const z = exhibit.z ?? cursor + exhibit.width / 2;
      cursor = Math.max(cursor, z + exhibit.width / 2 + gap);
      north = Math.min(north, z - exhibit.width / 2);
      const front = exhibit.front ?? 1;
      const lift = exhibit.back ? slab(x, z, x + (exhibit.back - front) / 2, front + exhibit.back + 0.6, exhibit.width + 0.6) : 0;
      exhibit.build((along = 0, back = 0, turn = 0) => ({
        x: x + back,
        z: z + along,
        heading: FACE_WEST + turn,
        // Lift is measured at the exhibit centre; correct for the ground under this very spot.
        y: lift > 0 ? lift + ground(x, z) - ground(x + back, z + along) : 0,
      }));
      plaque(exhibit.caption, x - front - 0.5, z, { height: 0.3 });
    }
    plaque(title, x - 0.4, north - 1.3, { height: 0.6, font: 'display', weight: 700, plate: color, color: PALETTE.trim, letterSpacing: 0.08, uppercase: true, anchorX: 'right', fontSize: 96 });
  }

  /* ------------------------------------------------------------ loose toys */
  row('Loose toys', PALETTE.accent, 5, [
    {
      caption: 'makeCrate  S / M / L',
      width: 4.4,
      build: (spot) => {
        props.spawn(makeCrate({ size: 'small', tone: 'orange' }), spot(-1.5, 0, 0.3));
        props.spawn(makeCrate({ size: 'medium' }), spot(-0.25, 0, -0.15));
        props.spawn(makeCrate({ size: 'large', tone: 'teal' }), spot(1.4));
      },
    },
    {
      caption: 'makeCrate  stacked',
      width: 2.5,
      build: (spot) => {
        props.spawn(makeCrate({ tone: 'dark' }), spot(-0.56));
        props.spawn(makeCrate({ tone: 'hull' }), spot(0.56));
        props.spawn(makeCrate({ tone: 'orange' }), { ...spot(0, 0, 0.2), y: 1.02 });
      },
    },
    {
      caption: 'makeBarrel',
      width: 2.3,
      build: (spot) => {
        props.spawn(makeBarrel(), spot(-0.6));
        props.spawn(makeBarrel({ color: PALETTE.hull }), spot(0.6, 0, 1));
      },
    },
    {
      caption: 'makeCanister',
      width: 1.8,
      build: (spot) => {
        props.spawn(makeCanister(), spot(-0.45));
        props.spawn(makeCanister({ color: PALETTE.accent3 }), spot(0.45, 0, 2));
      },
    },
    {
      caption: 'makePylon',
      width: 2.6,
      build: (spot) => {
        for (let i = -1; i <= 1; i++) props.spawn(makePylon(i === 0 ? { color: PALETTE.accent2 } : {}), spot(i * 0.85, Math.abs(i) * 0.3));
      },
    },
    {
      caption: 'makeBall',
      width: 2.6,
      build: (spot) => {
        props.spawn(makeBall(), spot(-0.6));
        props.spawn(makeBall({ radius: 0.38, color: PALETTE.accent2, color2: PALETTE.trimLight }), spot(0.7));
      },
    },
    {
      caption: 'makeDomino  (run)',
      width: 5.2,
      build: (spot) => {
        // Set to fall along the row, like a row of dominoes should.
        for (let i = 0; i < 6; i++) props.spawn(makeDomino({ pips: [(i % 6) + 1, 6 - (i % 6)] }), spot(-2 + i * 0.8, 0, Math.PI / 2));
      },
    },
    {
      caption: 'makeSupplyPod',
      width: 3,
      build: (spot) => {
        props.spawn(makeSupplyPod(), spot(-0.75));
        props.spawn(makeSupplyPod({ color: PALETTE.accent4 }), spot(0.75, 0, 0.6));
      },
    },
    {
      caption: 'makeRock  (loose)',
      width: 1.6,
      build: (spot) => {
        props.spawn(makeRock({ size: 'small', seed: 4 }), spot(-0.3));
        props.spawn(makeRock({ size: 0.3, seed: 7 }), spot(0.45, 0.3));
      },
    },
  ], 1.2);

  /* ---------------------------------------------------------------- nature */
  const liveCrystals: { setActive(on: boolean): void }[] = [];
  row('Nature', PALETTE.accent4, 9.8, [
    {
      caption: 'makeRock  small / medium / large',
      width: 7,
      front: 1.6,
      build: (spot) => {
        props.place(makeRock({ size: 'small', seed: 1 }), spot(-2.9, -0.4, 1));
        props.place(makeRock({ size: 'medium', seed: 2 }), spot(-1.4));
        props.place(makeRock({ size: 'large', seed: 3 }), spot(1.6, 0.6));
      },
    },
    { caption: 'makeBoulders', width: 5.6, front: 2.2, build: (spot) => void props.place(makeBoulders({ seed: 2 }), spot(0, 0.4)) },
    {
      caption: 'makeCrystal',
      width: 4.4,
      build: (spot) => {
        props.place(makeCrystal({ seed: 1 }), spot(-1.5));
        props.place(makeCrystal({ color: PALETTE.accent3, height: 1.5, seed: 2 }), spot(0, -0.2));
        props.place(makeCrystal({ color: PALETTE.accent4, height: 3, seed: 3 }), spot(1.5, 0.2));
      },
    },
    { caption: 'makeCrystalCluster', width: 3.6, front: 1.6, build: (spot) => void props.place(makeCrystalCluster({ seed: 1 }), spot()) },
    {
      caption: 'makeCrystalCluster  active',
      width: 3.6,
      front: 1.6,
      build: (spot) => {
        liveCrystals.push(props.place(makeCrystalCluster({ color: PALETTE.accent, seed: 4, height: 2.6 }), spot()));
      },
    },
  ], 1.6);

  /* --------------------------------------------------------- infrastructure */
  row('Infrastructure', PALETTE.accent3, 14.6, [
    {
      caption: 'makeLampPost',
      width: 3.2,
      build: (spot) => {
        props.place(makeLampPost(), spot(-0.8));
        props.place(makeLampPost({ height: 3.2, color: PALETTE.accent2 }), spot(0.9));
      },
    },
    {
      caption: 'makeLightStrip',
      width: 3.4,
      build: (spot) => {
        props.place(makeLightStrip(), spot(0, -0.4, Math.PI / 2));
        props.place(makeLightStrip({ color: PALETTE.accent, dashes: 6 }), spot(0, 0.4, Math.PI / 2));
      },
    },
    {
      caption: 'makeSignpost',
      width: 4.8,
      build: (spot) => {
        // Left unrotated so each board's direction is simply the heading to its zone.
        const at = { ...spot(), heading: 0 };
        const boards = ZONES.filter((zone) => zone.id === 'projects' || zone.id === 'about' || zone.id === 'playground').map((zone) => ({
          text: zone.name,
          direction: headingTo(at.x, at.z, zone.center[0], zone.center[1]),
          color: zone.id === 'about' ? undefined : zone.color,
        }));
        props.place(makeSignpost({ boards }), at);
      },
    },
    { caption: 'makeFlag', width: 2.8, build: (spot) => void props.place(makeFlag({ label: content.owner.initials }), spot(0.9)) },
    {
      caption: 'makeFlag  banner',
      width: 2,
      build: (spot) => void props.place(makeFlag({ style: 'banner', color: PALETTE.accent2, label: content.site.worldName.toUpperCase() }), spot(0.5)),
    },
    { caption: 'makeBarrier  block', width: 3.2, build: (spot) => void props.place(makeBarrier(), spot()) },
    { caption: 'makeBarrier  rail', width: 3.2, build: (spot) => void props.place(makeBarrier({ style: 'rail' }), spot()) },
    {
      caption: 'PropSet.cable',
      width: 5.4,
      build: (spot) => {
        const path = [spot(-2.5, -0.5), spot(-1.2, 0.5), spot(0.2, -0.3), spot(1.4, 0.6), spot(2.5, -0.2)];
        props.cable(path.map((p): [number, number] => [p.x, p.z]));
      },
    },
  ], 1.3);

  /* ----------------------------------------------------------- affordances */
  row('Affordances', PALETTE.accent2, 20.5, [
    {
      caption: 'makeBillboard',
      width: 6.8,
      z: -17.5,
      front: 1.4,
      build: (spot) => void props.place(makeBillboard({ card, index: 1, footer: 'Open ↗', color: project.accent }), spot()),
    },
    {
      caption: 'makeHoloScreen',
      width: 4.6,
      z: -11.5,
      front: 3.6,
      build: (spot) => {
        const screen = props.place(makeHoloScreen({ card: about }), spot());
        const pad = spot(0, -2.2);
        props.beacon(
          {
            id: 'gallery-holo',
            position: new THREE.Vector3(pad.x, 0, pad.z),
            radius: 2.6,
            prompt: 'Read',
            card: about,
            onFocus: () => screen.setActive(true),
            onBlur: () => screen.setActive(false),
          },
          { radius: 1.2, color: PALETTE.accent2, marker: false },
        );
      },
    },
    {
      caption: 'makeBeaconPad  idle (drive on)',
      width: 4,
      z: -2.5,
      front: 2.2,
      build: (spot) => {
        const at = spot();
        props.beacon({ id: 'gallery-pad', position: new THREE.Vector3(at.x, 0, at.z), radius: 2.6, prompt: 'Inspect', card }, { color: PALETTE.accent });
      },
    },
    {
      caption: 'makeBeaconPad  active',
      width: 4,
      z: 3,
      front: 2.2,
      build: (spot) => props.place(makeBeaconPad({ color: PALETTE.accent4 }), spot()).setActive(true),
    },
    {
      caption: 'makeGateway',
      width: 12.4,
      z: 14.5,
      front: 1.4,
      build: (spot) => void props.place(makeGateway({ label: ZONES[0].name, sublabel: ZONES[0].subtitle, color: ZONES[0].color, span: 9 }), spot()),
    },
  ]);

  /* --------------------------------------------------------------- driving */
  // Turned half round: entered travelling east, straight out of the aisle behind the affordances
  // (the beacon pads, the hologram and the gateway opening are the ways in).
  const east = Math.PI;
  row('Driving', PALETTE.danger, 30, [
    {
      caption: 'makeBankedCurve',
      width: 9,
      z: -11,
      front: 3.4,
      build: (spot) => void props.place(makeBankedCurve({ radius: 6.5, width: 4.5, angle: 1.4 }), spot(2.2, -2.6, east)),
    },
    {
      caption: 'makeHalfPipe',
      width: 10,
      z: -0.5,
      front: 3.2,
      build: (spot) => void props.place(makeHalfPipe({ width: 8, length: 5.4, height: 2.2 }), spot(0, 0, east)),
    },
    { caption: 'makeBumpStrip', width: 3.2, z: 6.6, front: 2.6, build: (spot) => void props.place(makeBumpStrip({ width: 3.2 }), spot(0, 0, east)) },
    { caption: 'makeKicker', width: 4.2, z: 12.3, front: 2, build: (spot) => void props.place(makeKicker(), spot(0, 0, east)) },
    { caption: 'makeRamp', width: 4.2, z: 16.8, front: 3.3, build: (spot) => void props.place(makeRamp(), spot(0, 0, east)) },
  ]);

  /* ------------------------------------------------------------ architecture */
  // Both rows stop short of z = 9: the strip behind the kicker and the ramp is where jumps land.
  const trackers: Aimable[] = [];
  row('Outpost', PALETTE.hull, 39.5, [
    {
      caption: 'makeHabitat',
      width: 4,
      front: 5.6,
      back: 3.6,
      build: (spot) => void props.place(makeHabitat({ length: 6.5, radius: 1.7, windows: 2, label: 'HAB 02' }), spot()),
    },
    { caption: 'makeTank', width: 3.6, front: 2, back: 2.2, build: (spot) => void props.place(makeTank(), spot()) },
    {
      caption: 'makeDish  idle sweep / aimAt(rover)',
      width: 6.6,
      front: 2.2,
      back: 2.2,
      build: (spot) => {
        props.place(makeDish(), spot(-1.3));
        trackers.push(props.place(makeDish({ diameter: 2.4, color: PALETTE.accent2 }), spot(2)));
      },
    },
    { caption: 'makeMast', width: 2.8, front: 1.6, back: 1.6, build: (spot) => void props.place(makeMast(), spot()) },
    { caption: 'makeSolarArray', width: 6.8, front: 2, back: 2.2, build: (spot) => void props.place(makeSolarArray(), spot()) },
    { caption: 'makeTelescope', width: 4, front: 2.6, back: 2.6, build: (spot) => void props.place(makeTelescope(), spot()) },
  ], 0.9, -23.8);

  row('Outpost · large', PALETTE.hull, 51, [
    {
      caption: 'makeHangar',
      width: 8.6,
      front: 3.6,
      back: 3.6,
      build: (spot) => void props.place(makeHangar({ width: 7, depth: 6.4, height: 4.4, label: 'Bay 01' }), spot()),
    },
    { caption: 'makeDome', width: 7.4, front: 5.6, back: 3.8, build: (spot) => void props.place(makeDome({ radius: 3.2 }), spot()) },
    {
      caption: 'makeDome  slit',
      width: 7.4,
      front: 5.6,
      back: 3.8,
      build: (spot) => void props.place(makeDome({ radius: 3.2, slit: true, color: PALETTE.accent4 }), spot()),
    },
    {
      caption: 'makeLandingPad',
      width: 10,
      front: 5.2,
      back: 5.1,
      build: (spot) => void props.place(makeLandingPad({ radius: 4.8, label: 'Pad 01' }), spot()),
    },
  ], 1.4, -28.8);

  for (const crystal of liveCrystals) crystal.setActive(true);

  /* -------------------------------------------------------------- smash lane */
  // One level deck, so that every run meets every prop at the same height and nothing but the
  // props changes the rover's speed.
  let top = -Infinity;
  for (let z = LANE.north; z <= LANE.south; z += 2) for (const dx of [-0.5, 0, 0.5]) top = Math.max(top, ground(LANE.x + dx * LANE.width, z));
  top += 0.05;
  const length = LANE.south - LANE.north;
  const middle = (LANE.south + LANE.north) / 2;
  const deck = new THREE.Mesh(slabGeometry, mat(PALETTE.groundDark));
  deck.scale.set(LANE.width, 3, length);
  deck.position.set(LANE.x, top - 1.5, middle);
  deck.receiveShadow = true;
  props.add(deck);
  slabColliders.push(ctx.physics.addStaticBox({ x: LANE.x, y: top - 1.5, z: middle }, { x: LANE.width / 2, y: 1.5, z: length / 2 }));

  const smash: SmashLane = { start: { x: LANE.x, z: LANE.south - 2.5, heading: 0, surfaceY: top }, top, items: [] };
  /** A spot on the deck: `z` along the lane, `dx` metres east of its centre line. */
  const onLane = (z: number, dx = 0, heading = 0): Placement => ({ x: LANE.x + dx, z, heading, y: top - ground(LANE.x + dx, z) });
  /** A caption on the deck's west edge, facing the rover as it comes up the lane. */
  const caption = (text: string, z: number, opts: Parameters<typeof makeLabel>[1] = {}): void => {
    const label = makeLabel(text, { font: 'mono', weight: 600, plate: true, anchorY: 'bottom', fontSize: 56, letterSpacing: 0.02, height: 0.26, ...opts });
    label.object.position.set(LANE.x - LANE.width / 2 + 1.1, top + 0.03, z + 0.4);
    label.object.rotation.set(0.95, Math.PI, 0, 'YXZ');
    props.add(label);
  };
  const stand = (name: string, prop: PropLike, z: number, dx = 0, heading = 0): void => {
    props.place(prop, onLane(z, dx, heading));
    smash.items.push({ name, z, handle: breakHandle(prop) });
  };
  caption('Smash lane', LANE.south - 6, { height: 0.6, font: 'display', weight: 700, plate: PALETTE.danger, color: PALETTE.trim, letterSpacing: 0.08, uppercase: true, fontSize: 96 });

  caption('makeLampPost', 89);
  stand('lamp', makeLampPost(), 89);
  stand('lamp-short', makeLampPost({ height: 3.2, color: PALETTE.accent2 }), 84.5);
  stand('lamp-violet', makeLampPost({ color: PALETTE.accent4 }), 80);
  caption('makeSignpost', 75);
  stand(
    'signpost',
    makeSignpost({
      boards: [
        { text: ZONES[1].name, direction: headingTo(LANE.x, 75, ZONES[1].center[0], ZONES[1].center[1]), color: ZONES[1].color },
        { text: ZONES[8].name, direction: headingTo(LANE.x, 75, ZONES[8].center[0], ZONES[8].center[1]) },
      ],
    }),
    75,
  );
  caption('makeFlag', 70);
  stand('flag', makeFlag({ label: content.owner.initials }), 70);
  caption('makeFlag  banner', 65.5);
  stand('banner', makeFlag({ style: 'banner', color: PALETTE.accent2, label: content.site.worldName.toUpperCase() }), 65.5);
  caption('makeCone', 61);
  stand('cone-left', makeCone(), 61, -0.8);
  stand('cone-right', makeCone({ color: PALETTE.accent2 }), 61, 0.8);
  caption('makeBarrier  rail', 56);
  stand('rail', makeBarrier({ style: 'rail' }), 56);

  // Four lamps as two instanced batches: each still breaks by itself.
  caption('PropSet.row', 51);
  const rowAt = [51, 47.5, 44, 40.5];
  const lamps = props.row(() => makeLampPost({ height: 4, color: PALETTE.accent, pool: false, halo: false }), rowAt.map((z) => onLane(z)));
  lamps.handles.forEach((handle, i) => smash.items.push({ name: `row-${i + 1}`, z: rowAt[i], handle }));

  // Two bollards and the strip between them, sculpted into one mesh as a place would: the one
  // in the lane is carved out of it when it is hit, the other stays.
  caption('carveBreakable', 36.5);
  const C = KIT_COLORS;
  const carvedZ = 36.5;
  const solid = new Sculpt();
  const lights = new Sculpt();
  for (const dx of [0, 2.9]) {
    solid.box(0.5, 0.16, 0.5, C.trim, { p: [dx, 0.08, 0] });
    solid.cyl(0.12, 0.16, 1.5, 8, C.hull, { p: [dx, 0.91, 0] });
    solid.cyl(0.17, 0.17, 0.06, 8, C.orange, { p: [dx, 1.3, 0] });
    solid.cyl(0.19, 0.19, 0.1, 8, C.trim, { p: [dx, 1.93, 0] });
    lights.cyl(0.15, 0.15, 0.22, 8, '#ffffff', { p: [dx, 1.77, 0] });
  }
  solid.box(3.3, 0.04, 0.3, C.trimLight, { p: [1.45, 0.02, 0] });
  const carvedGeometry = [solid.build(), lights.build()];
  const carvedMeshes = [painted(carvedGeometry[0]), lit(carvedGeometry[1], PALETTE.accent3, 1.8)];
  for (const mesh of carvedMeshes) {
    mesh.position.set(LANE.x, top, carvedZ);
    props.add(mesh);
  }
  const bollards = [0, 2.9].map((dx) => ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(0.99, 0.17), { position: { x: LANE.x + dx, y: top + 0.99, z: carvedZ } }));
  slabColliders.push(...bollards);
  const carved = carveBreakable(ctx, {
    kind: 'post',
    lit: true,
    meshes: carvedMeshes,
    region: { x: LANE.x, z: carvedZ, halfX: 0.4, halfZ: 0.4, y0: top + 0.05, y1: top + 2.1 },
    stumpTop: top + 0.17,
    colliders: [bollards[0]],
    mass: 9,
  });
  smash.items.push({ name: 'carved', z: carvedZ, handle: carved });

  // Last, because it takes the most speed: a block only gives way to a rover going flat out.
  caption('makeBarrier  block', 32.5);
  stand('block', makeBarrier(), 32.5);

  const dress = createDressDeck(ctx);
  // ?dress=1: every world without a pack is dressed as it loads (see dress/gallery.ts).
  const bare = ctx.params.has('dress') ? dressBareWorlds(ctx) : null;

  return {
    smash,
    dress,
    dressed: bare?.dressed ?? {},
    update(dt, elapsed) {
      for (let i = 0; i < trackers.length; i++) trackers[i].aimAt(ctx.rover.position);
      props.update(dt, elapsed);
      dress.update(dt, elapsed);
    },
    dispose() {
      bare?.dispose();
      dress.dispose();
      // Before its collider goes: a carved bollard lying broken is written back into its mesh.
      carved.remove();
      for (const collider of slabColliders) ctx.physics.removeStatic(collider);
      slabColliders.length = 0;
      slabGeometry.dispose();
      for (const geometry of carvedGeometry) geometry.dispose();
      props.dispose();
    },
  };
}

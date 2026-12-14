/**
 * FAR POST: the landing place in the notch of the heart.
 *
 *   the pad        the kit's standard port, its edge lights in lantern yellow (the site
 *                  stands it, and the chapter's boards, before this)
 *   the Far Post   a tall lantern on a cairn of ice, due south of the spawn: it is what a
 *                  rover coming down the ramp looks straight at, with the place's name on it
 *                  and two Lanternkeepers who mind its light
 *   the post house a low lodge of ice blocks west of the pad, lanterns under its eave, and
 *                  the stores stacked beside it (crates and a drum to shove about)
 *   the chapter    the kit's boards east of the lane: the chapter's words are the content's
 *   the way on     a fingerpost north of the pad for the plumes and the last post, one by
 *                  the western track for the village; the lamps along both tracks do the rest
 *
 * Everything draws with the kit's paint, glow and text.
 */
import * as THREE from 'three';
import type { Port } from '../../../world/dress';
import type { Band, Beings } from '../../../world/life';
import { Sculpt, StaticBatch, asProp, createPropSet, headingTo, lit, makeBarrel, makeCrate, makeSignpost, painted } from '../../../world/props';
import { makeLabel } from '../../../world/text';
import type { GameContext, System } from '../../../types';
import { FAR_POST, LAST_POST, START, VILLAGE_GATE } from './layout';
import { LANTERNKEEPER } from './people';
import { FROST, ICE, ICE_DEEP, ICE_SHADE, IRON, TIMBER, TIMBER_LIGHT, WARM } from './tones';

const TAU = Math.PI * 2;
/** How bright the lanterns of the port burn: one value, so that they merge into one mesh. */
const BURN = 1.6;

/** An iron-caged lantern with its top at (x, y, z). */
function lantern(paint: Sculpt, glass: Sculpt, x: number, y: number, z: number, size: number): void {
  paint.cyl(0.025 * size, 0.025 * size, 0.3 * size, 4, IRON, { p: [x, y - 0.15 * size, z] });
  paint.cyl(0.08 * size, 0.42 * size, 0.24 * size, 7, IRON, { p: [x, y - 0.42 * size, z] });
  glass.cyl(0.32 * size, 0.25 * size, 0.66 * size, 7, '#ffffff', { p: [x, y - 0.87 * size, z] });
  paint.cyl(0.36 * size, 0.36 * size, 0.06 * size, 7, IRON, { p: [x, y - 1.23 * size, z] });
}

/**
 * The Far Post: a mast of lashed timbers on a cairn of ice blocks, a yard across its top with
 * a great lantern hung from each end, and a board for the place's name under it. Front -Z.
 */
function makeFarPost(): { object: THREE.Group; boardY: number } {
  const H = 11;
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(1.3, 1.75, 0.7, 8, ICE_SHADE, { p: [0, 0.35, 0] });
  s.cyl(0.9, 1.25, 0.6, 8, ICE, { p: [0, 1.0, 0], r: [0, 0.4, 0] });
  s.cyl(0.55, 0.85, 0.5, 8, FROST, { p: [0, 1.55, 0] });
  s.cyl(0.13, 0.22, H, 7, TIMBER, { p: [0, 1.3 + H / 2, 0] });
  for (const t of [0.22, 0.48, 0.74]) s.cyl(0.21, 0.21, 0.16, 7, TIMBER_LIGHT, { p: [0, 1.3 + H * t, 0] });
  // The yard, and the stays that hold it level.
  const top = 1.3 + H;
  s.box(5.2, 0.16, 0.16, TIMBER, { p: [0, top - 0.5, 0] });
  for (const side of [-1, 1]) {
    s.beam([side * 2.4, top - 0.45, 0], [0, top + 0.5, 0], 0.05, 0.05, TIMBER_LIGHT);
    lantern(s, l, side * 2.35, top - 0.56, 0, 1.25);
  }
  s.cyl(0.02, 0.12, 0.7, 5, IRON, { p: [0, top + 0.5, 0] });
  // The name board hangs square to the pad.
  const boardY = 5.2;
  s.box(4.3, 1.15, 0.12, TIMBER, { p: [0, boardY, -0.2] });
  s.box(4.5, 0.1, 0.2, TIMBER_LIGHT, { p: [0, boardY + 0.62, -0.2] });
  s.box(4.5, 0.1, 0.2, TIMBER_LIGHT, { p: [0, boardY - 0.62, -0.2] });
  for (const side of [-1, 1]) s.beam([side * 1.9, boardY + 0.6, -0.2], [side * 0.15, boardY + 2.2, 0], 0.04, 0.04, IRON);
  const body = s.build();
  const glass = l.build();
  const object = new THREE.Group();
  object.add(painted(body), lit(glass, WARM, BURN));
  asProp(
    object,
    'far-post',
    [
      { shape: 'cylinder', halfHeight: 0.9, radius: 1.6, at: [0, 0.9, 0] },
      { shape: 'cylinder', halfHeight: H / 2, radius: 0.22, at: [0, 1.3 + H / 2, 0] },
    ],
    { owned: [body, glass] },
  );
  return { object, boardY };
}

/** The post house: three courses of ice block under a timber roof white with frost, a porch and a lit door at the front (-Z). */
function makePostHouse(): THREE.Group {
  const W = 5.4;
  const D = 3.4;
  const s = new Sculpt();
  const l = new Sculpt();
  const courses = [ICE_SHADE, ICE, ICE_SHADE] as const;
  courses.forEach((color, i) => s.box(W - i * 0.14, 0.76, D - i * 0.14, color, { p: [0, 0.38 + i * 0.76, 0] }));
  // The roof: its ridge runs the length of the house.
  s.prism([[-D / 2 - 0.5, 0], [D / 2 + 0.5, 0], [0, 1.25]], W + 0.7, TIMBER_LIGHT, { p: [0, 2.28, 0], r: [0, Math.PI / 2, 0] });
  s.box(W + 0.8, 0.1, 0.5, FROST, { p: [0, 3.5, 0] });
  for (const side of [-1, 1]) s.box(W + 0.78, 0.07, 1.25, FROST, { p: [0, 2.72, side * 1.42], r: [side * 0.56, 0, 0] });
  // The door, a window either side of it, and the porch.
  l.box(1.0, 1.5, 0.06, '#ffffff', { p: [0, 0.78, -D / 2 - 0.02] });
  s.box(1.3, 0.12, 0.2, TIMBER, { p: [0, 1.62, -D / 2 - 0.05] });
  for (const side of [-1, 1]) {
    l.box(0.7, 0.6, 0.06, '#ffffff', { p: [side * 1.65, 1.32, -D / 2 - 0.02] });
    s.box(0.86, 0.08, 0.14, ICE_DEEP, { p: [side * 1.65, 0.96, -D / 2 - 0.05] });
    s.cyl(0.07, 0.08, 2.1, 5, TIMBER, { p: [side * 1.05, 1.05, -D / 2 - 1.1] });
  }
  s.box(2.7, 0.1, 1.4, TIMBER_LIGHT, { p: [0, 2.15, -D / 2 - 0.62], r: [-0.16, 0, 0] });
  s.box(2.4, 0.06, 1.2, ICE_DEEP, { p: [0, 0.03, -D / 2 - 0.62] });
  for (const x of [-0.8, 0, 0.8]) {
    s.cyl(0.015, 0.015, 0.22, 4, IRON, { p: [x, 1.98, -D / 2 - 1.12] });
    l.cyl(0.11, 0.09, 0.22, 6, '#ffffff', { p: [x, 1.78, -D / 2 - 1.12] });
  }
  // A stove pipe at the back.
  s.cyl(0.13, 0.13, 1.3, 6, IRON, { p: [1.7, 3.5, 0.5] });
  s.cyl(0.2, 0.14, 0.14, 6, IRON, { p: [1.7, 4.2, 0.5] });
  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, WARM, BURN));
  return asProp(
    group,
    'post-house',
    [
      { shape: 'box', half: [W / 2, 1.2, D / 2], at: [0, 1.2, 0] },
      { shape: 'cylinder', halfHeight: 1.05, radius: 0.1, at: [-1.05, 1.05, -D / 2 - 1.1] },
      { shape: 'cylinder', halfHeight: 1.05, radius: 0.1, at: [1.05, 1.05, -D / 2 - 1.1] },
    ],
    { owned: [body, glass] },
  );
}

/** The Far Post itself, beyond the port's disc, where nothing of the pad's reaches. */
export function createFarPost(ctx: GameContext): System {
  const props = createPropSet(ctx, 'pluto-far-post');
  const batch = new StaticBatch(props.group, 'pluto-far-post');
  const post = makeFarPost();
  props.place(post.object, { x: FAR_POST.x, z: FAR_POST.z, heading: 0 }, { breakable: false });
  batch.bake(post.object);
  batch.build();
  const name = makeLabel('FAR POST', { height: 0.72, weight: 700, color: FROST, letterSpacing: 0.1, doubleSided: true });
  name.object.position.set(0, post.boardY, -0.275);
  post.object.add(name.object);

  return {
    dispose() {
      batch.dispose();
      name.dispose();
      props.dispose();
    },
  };
}

/** The post house west of the pad (the kit's port, `port`, says where there is room), and its stores. */
export function createPostHouse(ctx: GameContext, port: Port): System {
  const props = createPropSet(ctx, 'pluto-post-house');
  const batch = new StaticBatch(props.group, 'pluto-post-house');
  const west = port.spots.west;
  const why = port.blocked(west.x, west.z, 3.3);
  if (why) {
    console.warn(`[zemanister] Far Post: no room for the post house (${why})`);
  } else {
    const house = makePostHouse();
    props.place(house, { x: west.x, z: west.z, heading: west.heading }, { breakable: false });
    batch.bake(house);
    // The stores, south of it: light enough to shove about.
    const stores: readonly (readonly [number, number, 'crate' | 'drum'])[] = [[-1.2, 4.4, 'crate'], [0.2, 4.9, 'crate'], [-0.4, 5.9, 'drum']];
    for (const [east, south, kind] of stores) {
      const x = west.x + east;
      const z = west.z + south;
      if (port.blocked(x, z, 0.8) !== null) continue;
      props.spawn(kind === 'crate' ? makeCrate({ size: 'medium', tone: 'dark' }) : makeBarrel({ color: ICE_DEEP }), { x, z, heading: east });
    }
  }
  batch.build();

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      batch.dispose();
      props.dispose();
    },
  };
}

/**
 * The way on from the pad, and who is met there: the two fingerposts, and the Lanternkeepers
 * who mind the Far Post's light. (The port is built in five short pieces: see pack.ts.)
 */
export function createWayOn(ctx: GameContext, port: Port, folk: Beings | null): System {
  const props = createPropSet(ctx, 'pluto-way-on');
  const free = (x: number, z: number, radius: number, what: string): boolean => {
    const why = port.blocked(x, z, radius);
    if (why) console.warn(`[zemanister] Far Post: no room for the ${what} (${why})`);
    return why === null;
  };

  // The way on. Each arrow points at the place it names.
  const signs: readonly { x: number; z: number; boards: readonly { text: string; to: { x: number; z: number } }[] }[] = [
    { x: port.pad.x + 6.5, z: port.pad.z - 21, boards: [{ text: 'Hang time', to: START }, { text: 'Last post', to: LAST_POST }] },
    { x: port.pad.x - 20, z: port.pad.z + 13, boards: [{ text: 'Lanternkeepers', to: VILLAGE_GATE }] },
  ];
  for (const sign of signs) {
    if (!free(sign.x, sign.z, 0.4, 'fingerpost')) continue;
    props.place(makeSignpost({ boards: sign.boards.map((board) => ({ text: board.text, direction: headingTo(sign.x, sign.z, board.to.x, board.to.z), color: board.text === 'Lanternkeepers' ? WARM : undefined })) }), { x: sign.x, z: sign.z });
  }
  // Two Lanternkeepers mind the Far Post's light.
  let keepers: Band | null = null;
  if (folk) {
    const at = (bearing: number, reach: number): { x: number; z: number } => ({ x: FAR_POST.x + Math.sin(bearing) * reach, z: FAR_POST.z - Math.cos(bearing) * reach });
    try {
      keepers = folk.band({
        members: [{ species: LANTERNKEEPER, count: 2 }],
        center: [FAR_POST.x, FAR_POST.z],
        radius: 8,
        spots: [
          { ...at(-0.9, 4.4), kind: 'tend', faceAt: [FAR_POST.x, FAR_POST.z] },
          { ...at(0.8, 4.8), kind: 'gaze' },
          { ...at(TAU / 2, 4.6), kind: 'idle' },
          { ...at(2.2, 5.4), kind: 'rest' },
        ],
        seed: 4107,
      });
    } catch (err) {
      console.error('[zemanister] Far Post: its keepers could not be mustered', err);
    }
  }

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      keepers?.update(dt, elapsed);
    },
    dispose() {
      keepers?.dispose();
      keepers = null;
      props.dispose();
    },
  };
}

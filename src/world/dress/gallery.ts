/**
 * Review aid, part of `?gallery=1`: THE DRESS DECK. A level platform high over the open ground
 * south-east of the landing pad, with everything the dress kit hands out standing on it:
 *
 *   south edge   the ram lane: one of each deck piece that breaks, in a line, to drive through
 *   then         the deck pieces, captioned
 *   then         rocks, a pile and pebbles in the tones of all eleven worlds, side by side
 *   north-west   chapter boards: a chapter with cards, the moon's real chapter, a placeholder
 *                as a row of plinths, and the black hole's Now page
 *   north-east   the port in both variants, 'ground' and 'deck'
 *
 *   const deck = __zemanister.systems.gallery.dress;
 *   __zemanister.teleport(deck.start); __zemanister.drive({ throttle: 1, boost: true });   // down the ram lane
 *   __zemanister.look(deck.views.pieces.from, deck.views.pieces.to);                     // or .rocks, .boards, .ports
 *
 * It floats: nothing here is part of the moon, and the moon's own ground lies far below it.
 *
 * `?gallery=1&dress=1` also DRESSES EVERY WORLD WHOSE PACK HAS NOT DRESSED IT as it is loaded
 * (`dressWorld` with its defaults, and with a rock field on a world of decks), so that the
 * perf lap can be driven through the dressing before a pack lays its own:
 *   node scripts/perf.mjs --url "http://localhost:<port>/?bare=1&gallery=1&dress=1" --worlds mercury
 * The dressing of the world the rover is on is `__zemanister.systems.gallery.dressed.<id>`.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { HOME_WORLD, PALETTE, WORLDS, WORLD_IDS } from '../../config';
import { mat } from '../materials';
import {
  breakHandle,
  createPropSet,
  makeBoulders,
  makeRock,
  paintMaterial,
  pebbleGeometry,
  rockTones,
  type Placement,
  type PropLike,
  type PropSet,
} from '../props';
import { makeLabel } from '../text';
import type { BreakableHandle, CardData, GameContext, Vec3Like, WorldId } from '../../types';
import { dressWorld, type Dressing } from './dress';
import { makeCardBoards, makeChapterBoards, type CardBoards } from './boards';
import { makeBollard, makeDeckLamp, makeEdgeLight, makeGangway, makeKerb, makeMooringPost, makeRailing, makeTether, makeWindSock } from './deck';
import { makePort, type Port } from './port';

/** Centre of the deck, the height of its top and half its size east-west and north-south. */
const DECK = { x: 150, z: 140, top: 40, halfX: 80, halfZ: 60 } as const;

export interface DressDeck {
  /** For `__zemanister.teleport`: the west end of the ram lane, facing down it (east). */
  start: { x: number; z: number; heading: number; surfaceY: number };
  top: number;
  /** What stands in the ram lane, in the order it is met. */
  items: { name: string; x: number; handle: BreakableHandle | undefined }[];
  /** Camera positions for `__zemanister.look`. */
  views: Record<'lane' | 'pieces' | 'rocks' | 'boards' | 'placeholder' | 'ports' | 'ground' | 'deck', { from: Vec3Like; to: Vec3Like }>;
  /** The pads of the chapter boards, by set: where to put the rover to read one. */
  pads: Record<string, { x: number; z: number; id: string }[]>;
  ports: { ground: Port; deck: Port };
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export function createDressDeck(ctx: GameContext): DressDeck {
  const props: PropSet = createPropSet(ctx, 'dress-deck');
  const content = ctx.content;
  const colliders: RAPIER.Collider[] = [];
  const slabGeometry = new THREE.BoxGeometry(1, 1, 1);
  const slab = new THREE.Mesh(slabGeometry, mat(PALETTE.groundDark));
  slab.scale.set(DECK.halfX * 2, 2, DECK.halfZ * 2);
  slab.position.set(DECK.x, DECK.top - 1, DECK.z);
  slab.receiveShadow = true;
  props.add(slab);
  colliders.push(ctx.physics.addStaticBox({ x: DECK.x, y: DECK.top - 1, z: DECK.z }, { x: DECK.halfX, y: 1, z: DECK.halfZ }));

  /** A spot on the deck: metres east and south of its centre. Things face south (the viewer) unless turned. */
  const on = (east: number, south: number, heading = Math.PI): Placement => {
    const x = DECK.x + east;
    const z = DECK.z + south;
    return { x, z, heading, y: DECK.top - ctx.terrain.heightAt(x, z) };
  };
  const at = (east: number, y: number, south: number): Vec3Like => ({ x: DECK.x + east, y: DECK.top + y, z: DECK.z + south });

  /** A plaque lying on the deck, tilted back, read from the south. */
  const caption = (text: string, east: number, south: number, opts: Parameters<typeof makeLabel>[1] = {}): void => {
    const label = makeLabel(text, { font: 'mono', weight: 600, plate: true, anchorY: 'bottom', fontSize: 56, letterSpacing: 0.02, height: 0.34, ...opts });
    label.object.position.set(DECK.x + east, DECK.top + 0.03, DECK.z + south);
    label.object.rotation.set(0.95, Math.PI, 0, 'YXZ');
    props.add(label);
  };
  const title = (text: string, east: number, south: number, color: string): void =>
    caption(text, east, south, { height: 0.7, font: 'display', weight: 700, plate: color, color: PALETTE.trim, letterSpacing: 0.08, uppercase: true, fontSize: 96, anchorX: 'left' });

  /* ------------------------------------------------------------- ram lane */
  // Along the south edge, driven west to east: each piece stands across the line of travel.
  const items: DressDeck['items'] = [];
  const LANE = 52;
  const across = -Math.PI / 2;
  const ram = (name: string, prop: PropLike, east: number, heading = across): void => {
    props.place(prop, on(east, LANE, heading));
    items.push({ name, x: DECK.x + east, handle: breakHandle(prop) });
  };
  title('Ram lane', -72, LANE + 5.2, PALETTE.danger);
  ram('bollard', makeBollard(), -52);
  ram('deck-lamp', makeDeckLamp({ color: PALETTE.accent2 }), -44, Math.PI / 2);
  ram('railing', makeRailing({ length: 3 }), -36);
  ram('wind-sock', makeWindSock(), -28);
  ram('railing-2', makeRailing({ length: 3, color: PALETTE.accent2 }), -20);
  ram('bollard-2', makeBollard({ color: PALETTE.accent2 }), -12);
  // Last, because it takes the most speed: a kerb only gives way to a rover on boost.
  ram('kerb', makeKerb({ length: 3 }), -2);

  /* ----------------------------------------------------------- deck pieces */
  const PIECES = 36;
  title('Deck pieces', -72, PIECES + 5, PALETTE.accent2);
  let cursor = -66;
  const show = (text: string, width: number, build: (east: number) => void): void => {
    build(cursor + width / 2);
    caption(text, cursor + width / 2, PIECES + 3.4);
    cursor += width + 1.6;
  };
  show('makeRailing', 7, (x) => {
    props.place(makeRailing({ length: 3 }), on(x - 1.6, PIECES));
    props.place(makeRailing({ length: 3, color: PALETTE.accent2 }), on(x + 1.6, PIECES));
  });
  show('makeKerb', 7, (x) => {
    props.place(makeKerb({ length: 3 }), on(x - 1.6, PIECES));
    props.place(makeKerb({ length: 3, color: PALETTE.accent3, light: PALETTE.accent }), on(x + 1.6, PIECES));
  });
  show('makeDeckLamp', 6, (x) => {
    props.place(makeDeckLamp(), on(x - 1.5, PIECES));
    props.place(makeDeckLamp({ height: 2.8, color: PALETTE.accent }), on(x + 1.5, PIECES));
  });
  show('makeBollard', 4, (x) => {
    props.place(makeBollard(), on(x - 0.8, PIECES));
    props.place(makeBollard({ color: PALETTE.accent2 }), on(x + 0.8, PIECES));
  });
  show('makeGangway', 6, (x) => void props.place(makeGangway({ length: 7 }), on(x, PIECES - 2.5), { collide: true }));
  show('makeMooringPost · makeTether', 7, (x) => {
    props.place(makeMooringPost(), on(x - 2, PIECES));
    props.place(makeMooringPost({ color: PALETTE.accent }), on(x + 2, PIECES));
    props.add(makeTether(at(x - 2, 0.75, PIECES), at(x + 2, 0.75, PIECES)));
  });
  show('makeEdgeLight  (PropSet.row)', 8, (x) => {
    const spots = [-3, -1.5, 0, 1.5, 3].map((d) => on(x + d, PIECES, 0));
    props.row(() => makeEdgeLight({ color: PALETTE.accent2 }), spots, { collide: false });
  });
  show('makeWindSock', 5, (x) => {
    props.place(makeWindSock({ color: PALETTE.accent }), on(x, PIECES));
  });
  show('makeDeckLamp  (PropSet.row)', 12, (x) => {
    props.row(() => makeDeckLamp({ color: PALETTE.accent3, halo: false, pool: false }), [-4.5, -1.5, 1.5, 4.5].map((d) => on(x + d, PIECES)));
  });

  /* ---------------------------------------------------------------- tones */
  const ROCKS = 16;
  title('rockTones(world)', -72, ROCKS + 7.2, PALETTE.accent4);
  const pitch = 8.8;
  const pebbleMeshes: THREE.InstancedMesh[] = [];
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  WORLD_IDS.forEach((id, n) => {
    const tones = rockTones(id);
    const east = (n - (WORLD_IDS.length - 1) / 2) * pitch;
    props.place(makeRock({ size: 1.6, seed: 3, tones }), on(east - 2.1, ROCKS - 1.2, 0.6));
    props.place(makeRock({ size: 'medium', seed: 9, tones }), on(east + 0.4, ROCKS + 1.6, 2.1));
    props.place(makeRock({ size: 0.6, seed: 5, tones }), on(east - 1.2, ROCKS + 2.6, 4));
    props.place(makeBoulders({ seed: 1, size: 0.62, tones }), on(east + 1.9, ROCKS - 1.6, 1.3));
    // Pebbles as the rock field draws them: one instanced mesh of the pebble in this world's tones.
    const pebbles = new THREE.InstancedMesh(pebbleGeometry(1, tones), paintMaterial(), 14);
    for (let i = 0; i < 14; i++) {
      const size = 0.08 + ((i * 37) % 10) * 0.022;
      const px = DECK.x + east - 3 + ((i * 53) % 61) / 10.5;
      const pz = DECK.z + ROCKS + 3.4 + ((i * 29) % 17) / 10;
      pebbles.setMatrixAt(i, matrix.compose(new THREE.Vector3(px, DECK.top - size * 0.07, pz), quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, i * 1.7), new THREE.Vector3(size, size, size)));
      pebbles.setColorAt(i, new THREE.Color().setScalar(0.88 + ((i * 7) % 5) * 0.04));
    }
    pebbles.receiveShadow = true;
    pebbles.name = `dress-deck-pebbles-${id}`;
    props.add(pebbles);
    pebbleMeshes.push(pebbles);
    caption(WORLDS[id].name, east, ROCKS + 5.6, { height: 0.42 });
  });

  /* --------------------------------------------------------------- boards */
  title('Chapter boards', -72, -3, PALETTE.accent);
  const sets: Record<string, CardBoards> = {};
  // A chapter with cards: nothing about the owner but what the content already says of their work.
  const work: CardData[] = [
    { kicker: 'Chapter', title: content.chapters.moon.title, body: content.chapters.moon.intro },
    ...content.projects.slice(0, 4).map((project): CardData => ({ kicker: project.kicker, title: project.title, body: project.summary, links: project.links.slice(0, 1) })),
  ];
  sets.cards = makeCardBoards(ctx, work, { at: { x: DECK.x - 48, z: DECK.z - 8 }, heading: 0, id: 'gallery:cards', accent: WORLDS.moon.words.accent, y: DECK.top });
  caption('makeCardBoards  arc', -48, -5.4);
  sets.moon = makeChapterBoards(ctx, 'moon', { at: { x: DECK.x - 68, z: DECK.z - 30 }, heading: 0, id: 'gallery:moon', y: DECK.top });
  caption("makeChapterBoards('moon')", -68, -27.6);
  sets.placeholder = makeChapterBoards(ctx, 'jupiter', { at: { x: DECK.x - 16, z: DECK.z - 8 }, heading: 0, layout: 'row', style: 'plinth', id: 'gallery:placeholder', y: DECK.top });
  caption("makeChapterBoards('jupiter')  row · plinth · placeholder", -16, -5.4);
  sets.now = makeChapterBoards(ctx, 'blackhole', { at: { x: DECK.x - 22, z: DECK.z - 30 }, heading: 0, id: 'gallery:now', y: DECK.top });
  caption("makeChapterBoards('blackhole')  the Now page", -22, -27.6);

  /* ---------------------------------------------------------------- ports */
  title('makePort', 8, -3, PALETTE.hull);
  const ground = makePort(ctx, 'mercury', { variant: 'ground', at: { x: DECK.x + 30, z: DECK.z - 34 }, y: DECK.top, spawn: { x: DECK.x + 30, z: DECK.z - 8 } });
  caption("makePort('mercury')  ground", 30, -5.4);
  const deck = makePort(ctx, 'neptune', { variant: 'deck', marker: 'sock', at: { x: DECK.x + 62, z: DECK.z - 34 }, y: DECK.top, spawn: { x: DECK.x + 62, z: DECK.z - 8 } });
  caption("makePort('neptune')  deck · sock", 62, -5.4);

  const pads: DressDeck['pads'] = {};
  for (const [name, set] of Object.entries(sets)) pads[name] = set.spots.map((spot, i) => ({ x: spot.pad.x, z: spot.pad.z, id: set.ids[i] }));

  return {
    start: { x: DECK.x - 66, z: DECK.z + LANE, heading: -Math.PI / 2, surfaceY: DECK.top },
    top: DECK.top,
    items,
    views: {
      lane: { from: at(-70, 7, 59), to: at(-30, 0.5, 51) },
      pieces: { from: at(-36, 8, 58), to: at(-36, 1, 36) },
      rocks: { from: at(0, 34, 88), to: at(0, 0, 18) },
      boards: { from: at(-48, 7, 6), to: at(-48, 1.5, -18) },
      placeholder: { from: at(-16, 6, 4), to: at(-16, 1, -16) },
      ports: { from: at(46, 34, 30), to: at(46, 0, -30) },
      ground: { from: at(30, 7, 0), to: at(30, 1, -34) },
      deck: { from: at(62, 7, 0), to: at(62, 1, -34) },
    },
    pads,
    ports: { ground, deck },
    update(dt, elapsed) {
      props.update(dt, elapsed);
      for (const set of Object.values(sets)) set.update(dt, elapsed);
      ground.update(dt, elapsed);
      deck.update(dt, elapsed);
    },
    dispose() {
      for (const set of Object.values(sets)) set.dispose();
      ground.dispose();
      deck.dispose();
      for (const mesh of pebbleMeshes) mesh.dispose();
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      props.dispose();
      slabGeometry.dispose();
    },
  };
}

/** The test dressings of `?dress=1`, by world, and the aid's own clean-up. */
export interface BareDressings {
  readonly dressed: Partial<Record<WorldId, Dressing>>;
  dispose(): void;
}

/**
 * Test aid (`?dress=1`): dress every world whose pack did not dress it (no `dressWorld`), as
 * soon as it is loaded, and keep its dressing updated while it is shown. A real world's
 * dressing is installed by its pack and updated by the game; this stands in until then. Mars
 * has a dressing of its own under another name, and is left alone with the moon.
 */
export function dressBareWorlds(ctx: GameContext): BareDressings {
  const dressed: Partial<Record<WorldId, Dressing>> = {};
  const pending = new Set<WorldId>();
  let disposed = false;
  const off = ctx.events.on('world:load', ({ id, state }) => {
    // (A world whose pack is still an empty stub has an entry in WORLD_PACKS all the same: what
    // tells a dressed world is the dressing's own group under the world's.)
    if (state !== 'ready' || id === HOME_WORLD || id === 'mars' || dressed[id] || pending.has(id) || ctx.worlds.root(id).getObjectByName(`${id}-dressing`)) return;
    pending.add(id);
    // The world's group stands in for the scene, as it does for a pack's own systems.
    const own = Object.create(ctx, { scene: { value: ctx.worlds.root(id) } }) as GameContext;
    const decks = WORLDS[id].surface !== 'field';
    void dressWorld(own, id, decks ? { rocks: {} } : {})
      .then((dressing) => {
        if (disposed) dressing.dispose?.();
        else dressed[id] = dressing;
      })
      .catch((err) => console.error(`[zemanister] could not dress "${id}"`, err))
      .finally(() => pending.delete(id));
  });
  let elapsed = 0;
  let last = performance.now();
  let frame = requestAnimationFrame(function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    elapsed += dt;
    const shown = ctx.worlds.shown;
    if (shown) dressed[shown]?.update?.(dt, elapsed);
    frame = requestAnimationFrame(tick);
  });
  return {
    dressed,
    dispose() {
      disposed = true;
      off();
      cancelAnimationFrame(frame);
      for (const id of Object.keys(dressed) as WorldId[]) {
        dressed[id]?.dispose?.();
        delete dressed[id];
      }
    },
  };
}

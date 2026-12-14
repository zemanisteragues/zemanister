/**
 * Last Stable Orbit, the black hole's landing place: the station's deck and the pier that
 * leaves it for the disc. It is the owner's "Now" page, read by driving.
 *
 *   the pad        the kit's standard port, where WorldDef.pad says
 *   the chapter    the kit's chapter boards: the Now page as a title board and its cards
 *   the station    a rail round the deck's rim wherever nothing joins it, lamps, a habitat and
 *                  a tank and a dish in the yards, planters of glass reeds, two mooring posts
 *                  and the lines that hold the ship against the pull, a fingerpost, and a
 *                  board across the south end of the lane that turns an arriving rover round
 *   the gate       over the pier's mouth: the headline of the Now page in lights
 *   the pier       three panels of light, one per card, each shown on the HUD to whoever
 *                  drives past it (the last carries the one link), bollards down both edges,
 *                  and a fingerpost at its head: to the Watchers, back to the station, and to
 *                  the two dares on the Safe Line (the orbit's pad and the dive's)
 *
 * EVERY WORD about the owner comes from `ctx.content.now` (through the kit's boards and
 * `nowCards`). While that is a stand-in, the gate, the boards and the panels all say so.
 *
 * Built in four pieces inside the port's site, so before the curtain lifts.
 *
 * DEBUG: `__zemanister.systems['blackhole:pier'].debug.head`: where the fingerpost at the
 * pier's head stands (`x`, `z`) and the `boards` it carries, in the order they hang (two of
 * the four hang only while the world's data has a settlement and the orbit's activity).
 */
import * as THREE from 'three';
import { PLACEHOLDER_LABEL, WORLDS, nowCards } from '../../../config';
import { WORMHOLE, wormholePoint } from '../../../contract/wormhole';
import { chapterPrompt, deckRim, makeBollard, makeChapterBoards, makeDeckLamp, makeMooringPost, makePort, makeRailing, type Port } from '../../../world/dress';
import {
  KIT_COLORS as C,
  Sculpt,
  asProp,
  createPropSet,
  headingTo,
  makeDish,
  makeGateway,
  makeHabitat,
  makeBillboard,
  makeCableRun,
  makeHoloScreen,
  makeSignpost,
  makeTank,
  painted,
  type HoloScreen,
  type Placement,
  type SignBoard,
} from '../../../world/props';
import { makeTextPanelTexture, type PanelTexture } from '../../../world/text';
import type { FlightSystem, GameContext, Interactable, System, WorldHost } from '../../../types';
import { ACCENT, CX, DIVE, GATE, PANELS, PIER, PLANTERS, STATION, WORLD } from './layout';
import { ORBIT_ID, PAD as ORBIT_PAD } from './orbit/plan';

type Breath = () => Promise<void>;

/**
 * The ship's moorings: a post this far east and west of the pad and this far south of it,
 * and a line from each to the hull, made fast this far from the ship's axis at this height
 * (under the ship's middle seam; a hair inside the hull's skin, so that the line's end is
 * seen to enter it). `post` is the height a line leaves its post at. South of the pad, because
 * the hole is north: the lines hold the ship back against the pull. From the spawn the ship's
 * lean is along the line of sight and all but hidden; the two lines are what says it is held.
 * Reckoned, not driven: the Mars ship's skin is 5.95 m from its axis across a facet, its
 * middle seam 26 m up.
 */
const MOORING = { east: 25, south: 16, hull: 5.9, height: 25.6, post: 1.05 } as const;

/** A trough of deck plating for a clump of reeds: low enough to see over, solid enough to stop a rover. */
function makePlanter(): THREE.Group {
  const s = new Sculpt();
  s.box(2.7, 0.44, 1.0, C.trim, { p: [0, 0.25, 0] });
  s.box(2.82, 0.1, 1.12, C.hull, { p: [0, 0.5, 0] });
  s.box(2.4, 0.04, 0.7, '#1c1830', { p: [0, 0.54, 0] });
  s.box(2.84, 0.06, 0.1, ACCENT, { p: [0, 0.34, -0.52] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  // From 3 cm up: on a deck nothing solid lies in the floor. Up to a metre, through the reeds
  // that stand in it: at the trough's own height the wheels climbed it, and it stands at the
  // rail, so it was a ramp off the deck.
  return asProp(group, 'planter', [{ shape: 'box', half: [1.4, 0.5, 0.55], at: [0, 0.53, 0] }], { owned: [body] });
}

/** The pad: the kit's own, as on every world. */
function createPad(ctx: GameContext): System & { port: Port } {
  const port = makePort(ctx, WORLD);
  return {
    port,
    update(dt, elapsed) {
      port.update(dt, elapsed);
    },
    dispose() {
      port.dispose();
    },
  };
}

/** The chapter: the kit's boards with the Now page on them, where the port keeps room for them. */
function createChapter(ctx: GameContext, port: Port | null): System {
  // Without a port (its install failed) they stand where the port would have put them.
  const at = port?.spots.boards ?? { at: { x: STATION.x + 8.2, z: STATION.z + 15 }, heading: -Math.PI / 2 };
  const boards = makeChapterBoards(ctx, WORLD, at);
  return {
    update(dt, elapsed) {
      boards.update(dt, elapsed);
    },
    dispose() {
      boards.dispose();
    },
  };
}

/** What stands on the station's deck besides the pad. */
async function createStation(ctx: GameContext, port: Port | null, breath: Breath): Promise<System> {
  const props = createPropSet(ctx, 'blackhole-station');
  const center: readonly [number, number] = [STATION.x, STATION.z];
  const free = (x: number, z: number, radius: number): boolean => !port || port.blocked(x, z, radius) === null;

  // The rim: a rail wherever the deck ends in nothing (the disc joins it to the north), and lamps.
  props.row(() => makeRailing({ length: 3, color: ACCENT }), deckRim(ctx, center, STATION.radius, { spacing: 3.2 }));
  await breath();
  props.row(() => makeDeckLamp({ color: ACCENT, halo: false, pool: false }), deckRim(ctx, center, STATION.radius, { spacing: 15, inset: 1.7 }));
  await breath();

  // The yards east and west of the pad: where the station's crew would live and what it runs on.
  const west = { x: STATION.x - 24.6, z: STATION.z - 5 };
  if (free(west.x, west.z, 4.4)) props.place(makeHabitat({ length: 8, radius: 2.1, windows: 3, color: ACCENT }), { ...west, heading: Math.PI / 2 });
  const tank = { x: STATION.x + 22.5, z: STATION.z - 13 };
  if (free(tank.x, tank.z, 1.8)) props.place(makeTank({ radius: 1.5, height: 4, color: ACCENT }), tank);
  const dish = { x: STATION.x + 25.6, z: STATION.z - 4.4 };
  if (free(dish.x, dish.z, 1.6)) props.place(makeDish({ diameter: 3.2, color: ACCENT }), { ...dish, heading: headingTo(dish.x, dish.z, CX, STATION.z - 400) });

  await breath();

  // Planters for the reeds the plants stand in them (the plant kit grows nothing on a zone's disc by itself).
  const troughs: Placement[] = PLANTERS.map((at) => ({ x: at.x, z: at.z, heading: headingTo(at.x, at.z, STATION.x, STATION.z) }));
  props.row(makePlanter, troughs.filter((at) => free(at.x, at.z, 1.5)));

  // The ship is moored against the pull. The posts stand whether it is here or not (they
  // are the pad's); the lines are there only while it stands on the pad. Each post is turned
  // to the pad, so that its bar lies across its line.
  const pad = WORLDS[WORLD].pad;
  const bitts: Placement[] = [-MOORING.east, MOORING.east]
    .map((east) => ({ x: pad.x + east, z: pad.z + MOORING.south }))
    .filter((at) => free(at.x, at.z, 0.8))
    .map((at) => ({ ...at, heading: headingTo(at.x, at.z, pad.x, pad.z) }));
  if (bitts.length > 0) props.row(() => makeMooringPost({ color: ACCENT }), bitts);
  const moorings = new THREE.Group();
  moorings.name = 'rocket-moorings';
  for (const at of bitts) {
    const out = Math.hypot(at.x - pad.x, at.z - pad.z);
    const hull = { x: pad.x + ((at.x - pad.x) / out) * MOORING.hull, y: MOORING.height, z: pad.z + ((at.z - pad.z) / out) * MOORING.hull };
    moorings.add(makeCableRun([{ x: at.x, y: MOORING.post, z: at.z }, hull], { radius: 0.05, sag: 0.25, color: C.trimLight }));
  }
  props.add(moorings);
  /** The ship stands on this pad and nothing is about to fly: it is moored. Cast off from the moment the rover is on its lift or aboard (`busy`), and for a trip. */
  const moored = (): boolean => {
    const flight = ctx.flight as FlightSystem | undefined;
    return flight !== undefined && flight.built && flight.at === WORLD && !flight.busy;
  };
  moorings.visible = moored();

  // Whoever comes down the ramp comes down it facing south, with the hole behind them and
  // thirty metres of deck ahead. A board across the end of the lane says so, and stops a
  // rover that does not read it: the rails behind it would not.
  const stop = { x: STATION.x, z: STATION.z + 32.4 };
  props.place(
    makeBillboard({
      width: 9,
      height: 2.6,
      clearance: 1,
      color: ACCENT,
      card: {
        kicker: WORLDS[WORLD].zones[0].name,
        title: 'The hole is behind you',
        body: 'Turn round. The pier runs north from the pad, through the gate, to the Safe Line.',
        accent: ACCENT,
      },
    }),
    stop,
  );
  await breath();

  // The way on, west of the lane beside whoever arrives: to the dive, to the Watchers, across
  // the lane to the chapter (by its own title, from the content), and to the wormhole's far
  // mouth off the disc's rim, east of south (src/world/wormhole.ts).
  const settlement = WORLDS[WORLD].life.settlement;
  const post = { x: STATION.x - 7.4, z: STATION.z + 17.5 };
  const chapter = port?.spots.boards.at;
  const mouth = wormholePoint(WORLDS[WORLD].center, WORMHOLE.ends.blackhole.bearing, WORMHOLE.ends.blackhole.mouth.r);
  if (free(post.x, post.z, 0.5)) {
    props.place(
      makeSignpost({
        boards: [
          { text: WORLDS[WORLD].activities[0].title, direction: headingTo(post.x, post.z, DIVE.pad.x, DIVE.pad.z), color: ACCENT },
          ...(settlement ? [{ text: `The ${WORLDS[WORLD].life.people.name}`, direction: headingTo(post.x, post.z, settlement.center[0], settlement.center[1]) }] : []),
          ...(chapter ? [{ text: ctx.content.chapters.blackhole.title, direction: headingTo(post.x, post.z, chapter.x, chapter.z) }] : []),
          { text: 'Wormhole', direction: headingTo(post.x, post.z, mouth[0], mouth[1]) },
        ],
      }),
      post,
    );
  }

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      moorings.visible = moored();
    },
    dispose() {
      props.dispose();
    },
  };
}

/** The pier's system: `debug.head` is the fingerpost at its head, where it stands and the boards it carries. */
type Pier = System & { readonly debug: { readonly head: { readonly x: number; readonly z: number; readonly boards: readonly SignBoard[] } } };

/** The gate and the pier: the Now page on the way to the hole. */
async function createPier(ctx: GameContext, breath: Breath): Promise<Pier> {
  const props = createPropSet(ctx, 'blackhole-pier');
  const now = ctx.content.now;
  const chapter = ctx.content.chapters.blackhole.title;
  const cards = nowCards(ctx.content);

  // The gate: the headline, with the chapter's name under it, the stand-in's mark and the date it was written (if it has one).
  const under = [now.placeholder ? PLACEHOLDER_LABEL : '', chapter, now.updated ? `as of ${now.updated}` : ''].filter((part) => part !== '').join(' · ');
  props.place(makeGateway({ label: now.headline, sublabel: under, color: ACCENT, span: PIER.half * 2 + 1, height: 6.2 }), { x: GATE.x, z: GATE.z });

  // The panels: light over a projector at the pier's edge, turned a little to whoever comes
  // down the middle. Driving past one puts its card on the HUD; no need to stop or to aim.
  const screens: HoloScreen[] = [];
  const textures: PanelTexture[] = [];
  const ids: string[] = [];
  const width = 4.6;
  const height = 2.6;
  const shown = cards.slice(0, PANELS.length);
  for (let i = 0; i < shown.length; i++) {
    // Each panel draws a card to a texture: a piece of work of its own.
    await breath();
    const card = shown[i];
    const [east, z] = PANELS[i];
    const x = PIER.x + east;
    const texture = makeTextPanelTexture(
      { ...card, accent: ACCENT },
      { aspect: width / height, theme: 'holo', accent: ACCENT, index: i + 1, tag: now.placeholder ? PLACEHOLDER_LABEL : undefined, draft: now.placeholder },
    );
    textures.push(texture);
    const screen = makeHoloScreen({ width, height, elevation: 1.5, color: ACCENT, texture: texture.texture });
    // Its content reads from the south, where the reader comes from.
    props.place(screen, { x, z, heading: Math.PI - Math.sign(east) * 0.42 });
    screens.push(screen);
    const link = card.links?.[0];
    const item: Interactable = {
      id: `blackhole:now:${i}`,
      position: new THREE.Vector3(PIER.x, 0, z + 3.5),
      radius: PIER.half - 0.4,
      prompt: link ? link.label : chapterPrompt(ctx, WORLD),
      card: { ...card, accent: ACCENT },
      href: link?.href,
      // Without a link of its own a card leads to the written page, where the Now page heads everything.
      onActivate: link ? undefined : () => ctx.events.emit('ui:chapter', { world: WORLD }),
      onFocus: () => screen.setActive(true),
      onBlur: () => screen.setActive(false),
    };
    ctx.interactions.add(item);
    ids.push(item.id);
  }
  await breath();

  // Bollards down both edges, just off the plating: they give way to a rover that leaves the pier there.
  const posts: Placement[] = [];
  for (let z = PIER.from - 14; z > PIER.to + 2; z -= 9) {
    for (const side of [-1, 1]) posts.push({ x: PIER.x + side * (PIER.half + 0.5), z });
  }
  props.row(() => makeBollard({ color: ACCENT }), posts);

  // The pier's head: where the Watchers live, the way back, and the two dares on the Safe Line,
  // each by its own title from the world's data: the orbit's pad, 30 m to the east (it stands
  // no post of its own), and the dive's, straight ahead.
  const settlement = WORLDS[WORLD].life.settlement;
  const orbit = WORLDS[WORLD].activities.find((activity) => activity.id === ORBIT_ID);
  const head = { x: PIER.x + PIER.half + 1.6, z: PIER.to + 1.5 };
  const boards: SignBoard[] = [
    ...(settlement ? [{ text: `The ${WORLDS[WORLD].life.people.name}`, direction: headingTo(head.x, head.z, settlement.center[0], settlement.center[1]) }] : []),
    { text: WORLDS[WORLD].zones[0].name, direction: headingTo(head.x, head.z, STATION.x, STATION.z), color: ACCENT },
    ...(orbit ? [{ text: orbit.title, direction: headingTo(head.x, head.z, ORBIT_PAD.x, ORBIT_PAD.z), color: ACCENT }] : []),
    { text: WORLDS[WORLD].activities[0].title, direction: headingTo(head.x, head.z, DIVE.pad.x, DIVE.pad.z), color: ACCENT },
  ];
  props.place(makeSignpost({ boards }), head);

  return {
    debug: { head: { x: head.x, z: head.z, boards } },
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      for (const id of ids) ctx.interactions.remove(id);
      props.dispose();
      for (const texture of textures) texture.dispose();
    },
  };
}

/** Build the landing place: four installs, so four slices and four steps of the load. */
export async function buildPort(site: WorldHost): Promise<void> {
  const pad = await site.install('blackhole:port', 'Docking at Last Stable Orbit', createPad);
  await site.install('blackhole:chapter', 'Standing the Now page', (ctx) => createChapter(ctx, pad?.port ?? null));
  // The load is animated by a flight as often as it is hidden by a curtain: the two pieces
  // that are this pack's own take a breath between their parts (the site's, which is what the
  // loader times a place's stretches of work by).
  const breath: Breath = () => site.breath();
  await site.install('blackhole:station', 'Railing the deck', (ctx) => createStation(ctx, pad?.port ?? null, breath));
  await site.install('blackhole:pier', 'Lighting the pier', (ctx) => createPier(ctx, breath));
}

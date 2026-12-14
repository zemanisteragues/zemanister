/**
 * Home Shore: the landing place, and the beach it looks down to.
 *
 * THE PORT is the kit's pad with a wind sock, the chapter boards east of the lane, a row of
 * changing huts either side of the yard and a fingerpost where the road leaves north: to the
 * Round-up, the lighthouse, the village, the beach.
 *
 * THE BEACH lies due south, where the ramp points: past the spawn the walk runs down to the
 * sand, and there the Holiday-makers have their deck chairs and parasols, with the sea behind
 * them. It is built with the port (it is the first thing an arriving visitor looks at), and
 * the chairs and parasols fall over when driven into.
 *
 * THE BEACH AND THE BIG WAVE (pack/wave.ts). The two share one plain object, a `WaveShore`,
 * which the pack hands to both; neither calls the other. The beach puts into it its deck
 * chairs and parasols (the wave sends them over) and the way to send the Holiday-makers up
 * the sand to their refuge and back (`REFUGE` in layout.ts). And it builds the WAVE HORN: a
 * post where the walk meets the sand, with a pad that calls a wave in through `shore.horn`,
 * which the wave sets. Without a shore (or with no wave to answer the horn) the beach is the
 * beach it always was.
 *
 * DRAW CALLS. The view north from the spawn is the island's busiest (the pad, the boards, the
 * yard, and every place beyond them), so what stands here is drawn in as few pieces as it
 * takes: the huts are one mesh, each fingerpost is the kit's welded into two (`weldSignpost`
 * in things.ts: it was thirteen for the post of four boards), and the two faces of the notice
 * and of the pad's arrivals board are one mesh each (`foldBack`).
 *
 * DEBUG: `__zemanister.systems['earth:beach'].debug`: `census()` (where everyone is),
 * `sheltered` (all of them stand in the refuge), `furniture` (each chair and parasol, and
 * whether it lies broken), `horn` (the horn's pad, [x, z]; null where none was built).
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import type { CardData, GameContext, System } from '../../../types';
import { makeChapterBoards, makePort, type Port } from '../../../world/dress';
import { createKeepOff, type Band, type BandCensus, type Beings, type SpeciesDef, type SpotDef } from '../../../world/life';
import { makeFence } from '../../../world/life/fence';
import { StaticBatch, createPropSet, headingTo, makeBall, makeSignpost } from '../../../world/props';
import { makeTextPanel } from '../../../world/text';
import { BEACH, CX, CZ, HORN, REFUGE, SIGNS, START, at } from './layout';
import { BLUE, NOTICE, RED, YELLOW, createShapes, foldBack, makeBeachHut, makeBeachSet, makeDeckChair, makeNoticeBoard, makeParasol, weldSignpost } from './things';
import type { WaveShore } from './wave';

const WORLD = 'earth';
/**
 * How far beyond the beach's own disc the Holiday-makers are ever sent: to the furthest spot
 * of the refuge, and the 8 m more that one of them may step out of the rover's way by there.
 */
const REFUGE_REACH = Math.max(...REFUGE.map(([x, z]) => Math.hypot(x - BEACH.x, z - BEACH.z))) - BEACH.radius + 8;

/** What a test reads of the beach (see the header). */
export interface BeachDebug {
  census(): BandCensus[];
  readonly sheltered: boolean;
  readonly furniture: { x: number; z: number; broken: boolean }[];
  readonly horn: readonly [number, number] | null;
}

/** The pad: the kit's, in this world's colours, with a wind sock (there is air here). */
export function createPad(ctx: GameContext): System & { port: Port } {
  const port = makePort(ctx, WORLD, { marker: 'sock' });
  // The arrivals board's two faces as one mesh (`foldBack`): it stands in the view north from the spawn.
  const board = port.object.getObjectByName('text-panel');
  const faces = board instanceof THREE.Mesh ? foldBack(board) : null;
  return {
    port,
    update: (dt, elapsed) => port.update(dt, elapsed),
    dispose: () => {
      port.dispose();
      faces?.dispose();
    },
  };
}

/** The chapter boards, where the pad says they go: east of the lane. Their words are the content's. */
export function createBoards(ctx: GameContext, port: Port): System {
  const boards = makeChapterBoards(ctx, WORLD, port.spots.boards);
  return {
    update: (dt, elapsed) => boards.update(dt, elapsed),
    dispose: () => boards.dispose(),
  };
}

/** The yard round the pad: changing huts east and west, and the fingerposts. */
export function createYard(ctx: GameContext, port: Port | null): System {
  const shapes = createShapes();
  const props = createPropSet(ctx, 'earth-port');
  const batch = new StaticBatch(props.group, 'earth-port-static');
  const pad = WORLDS.earth.pad;

  // Changing huts along the west and the east of the yard, doors to the pad.
  const huts: readonly (readonly [number, number, string])[] = [
    [-23.5, 59.5, RED],
    [-24.6, 65.5, BLUE],
    [-23.8, 71.5, YELLOW],
    [24.4, 61, BLUE],
    [24.6, 67, RED],
  ];
  for (const [east, south, color] of huts) {
    const [x, z] = at(east, south);
    const why = port ? port.blocked(x, z, 1.7) : null;
    if (why) {
      console.warn(`[zemanister] earth: no room for a changing hut at (${east}, ${south}): ${why}`);
      continue;
    }
    batch.bake(props.place(makeBeachHut(shapes, color), { x, z, heading: headingTo(x, z, pad.x, pad.z) }));
  }
  batch.build();

  // Which way everything is, where the road leaves the port and again where it forks.
  const post = (where: readonly [number, number], targets: readonly (readonly [string, number, number, string?])[]): void => {
    const [x, z] = where;
    props.place(
      weldSignpost(makeSignpost({ boards: targets.map(([text, tx, tz, color]) => ({ text, direction: headingTo(x, z, tx, tz), color })) })),
      { x, z },
    );
  };
  const accent = '#bfe3ff';
  post(SIGNS.port, [
    ['ROUND-UP', START.x, START.z, accent],
    ['LIGHTHOUSE', CX + 26, CZ + 21],
    ['VILLAGE', CX - 30, CZ + 26],
    ['BEACH', BEACH.x, BEACH.z],
  ]);
  // The second post, at the fork, only at full detail: it stands in the busiest view, where the
  // lower tiers have no draw call to spare (welded, a fingerpost is still two, and one more of shadow).
  if (ctx.quality.settings.detail >= 0.9) {
    post(SIGNS.fork, [
      ['ROUND-UP', START.x, START.z, accent],
      ['LIGHTHOUSE', CX + 44, CZ + 9],
      ['VILLAGE', CX - 58, CZ + 14],
      ['SHIP', pad.x, pad.z],
    ]);
  }

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      batch.dispose();
      props.dispose();
      shapes.dispose();
    },
  };
}

/**
 * The notice board at the head of the beach walk. The ship's lift comes down facing the sea, and
 * the ship then stands between the visitor and everything else on the island: this says, in the
 * first view from the lift and again on the way back from the beach, which way the rest is.
 */
export function createWaySign(ctx: GameContext, port: Port | null): System {
  const [x, z] = SIGNS.lane;
  const why = port ? port.blocked(x, z, 1.5) : null;
  if (why) {
    console.warn(`[zemanister] earth: no room for the notice board at the beach walk: ${why}`);
    return {};
  }
  const zone = WORLDS.earth.zones[0];
  const shapes = createShapes();
  const props = createPropSet(ctx, 'earth-waysign');
  const board = makeNoticeBoard(shapes);
  // The headline is what reads from the lift; the rest is for whoever drives up to it.
  const card: CardData = {
    kicker: `${zone.name} · which way`,
    title: 'Round-up: north, past the ship',
    body: 'Lighthouse: north-east, up the hill. Fishing village: west, along the lane. Five-a-side: east, through the trees. Beach: south, straight on.',
    accent: zone.color,
  };
  const notice = makeTextPanel(card, { width: NOTICE.width, height: NOTICE.height, theme: 'light', accent: zone.color, doubleSided: true });
  // Both faces in one mesh: one draw call, not two.
  const faces = foldBack(notice.object);
  notice.object.position.set(0, NOTICE.centre, 0);
  board.add(notice.object);
  // Its face to the foot of the lift.
  props.place(board, { x, z, heading: headingTo(x, z, WORLDS.earth.pad.x, WORLDS.earth.pad.z + 10) });
  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      notice.object.removeFromParent();
      notice.dispose();
      faces?.dispose();
      props.dispose();
      shapes.dispose();
    },
  };
}

/**
 * The beach south of the port: chairs, parasols, what lies about, and who lies in them. With
 * a `shore` (see the header): what the big wave needs of the beach is put into it, and the
 * wave horn is built.
 */
export function createBeach(ctx: GameContext, beings: Beings | null, people: readonly SpeciesDef[], shore?: WaveShore): System & { debug: BeachDebug } {
  const shapes = createShapes();
  const props = createPropSet(ctx, 'earth-beach');
  const batch = new StaticBatch(props.group, 'earth-beach-static');
  const sea = Math.PI;
  /** A point well out to sea, due south: what the chairs, the gazers and the refuge look at. */
  const out: readonly [number, number] = [BEACH.x, BEACH.z + 60];

  // Chairs in two colours, all looking out to sea; each colour is one instanced batch.
  const red: readonly (readonly [number, number])[] = [at(-6.2, 127.6), at(8.6, 127.1), at(-12.6, 126.6)];
  const blue: readonly (readonly [number, number])[] = [at(-8.4, 127.3), at(6.2, 127.6), at(12.8, 126.7)];
  const facing = (list: readonly (readonly [number, number])[]): { x: number; z: number; heading: number }[] =>
    list.map(([x, z], i) => ({ x, z, heading: sea + (i - 1) * 0.12 }));
  const shade: readonly (readonly [number, number])[] = [at(-7.3, 128.5), at(7.4, 128.5), at(-13.6, 127.4)];
  const rows = [
    { at: red, row: props.row(() => makeDeckChair(shapes, RED), facing(red)) },
    { at: blue, row: props.row(() => makeDeckChair(shapes, BLUE), facing(blue)) },
    { at: shade, row: props.row(() => makeParasol(shapes, RED), shade.map(([x, z], i) => ({ x, z, heading: i * 1.3 }))) },
  ];
  // Every chair and parasol with the handle that sends it over: for the wave, and for a test.
  // (A row hands out one handle a spot, in order, when every spot got its colliders.)
  const furniture: WaveShore['furniture'] = [];
  for (const { at: spots, row } of rows) {
    if (row.handles.length !== spots.length) continue;
    spots.forEach(([x, z], i) => furniture.push({ x, z, handle: row.handles[i] }));
  }
  if (shore) shore.furniture.push(...furniture);

  // Towels, coolers and castles: nothing solid, one mesh.
  const sets: readonly (readonly [number, number, number])[] = [
    [-10.4, 130.6, 0.4],
    [10.2, 130.9, -0.5],
    [15.5, 128.8, 1.9],
  ];
  sets.forEach(([east, south, heading], i) => {
    const [x, z] = at(east, south);
    batch.bake(props.place(makeBeachSet(shapes, i), { x, z, heading }, { collide: false }));
  });
  batch.build();

  // Two beach balls to knock about. Never red over white: with the kit's dark band round the
  // middle that is the ball of a well-known game.
  props.spawn(makeBall({ radius: 0.5, color: '#ff9a3d', color2: '#2fb3a8' }), { x: CX + 4.6, z: CZ + 129.4 });
  props.spawn(makeBall({ radius: 0.42, color: YELLOW, color2: BLUE }), { x: CX - 4.2, z: CZ + 130.8 });

  // The wave horn: the kit's fingerpost with one board, pointing out to sea, and a pad on its
  // landward side. Using the pad asks the wave for one now; what comes of it (a wave, or a
  // word why not) is the wave's to say.
  const [hornX, hornZ] = at(HORN.east, HORN.south);
  const hornPad: readonly [number, number] | null = shore ? [hornX, hornZ - HORN.pad] : null;
  if (shore && hornPad) {
    const zone = WORLDS.earth.zones[0];
    props.place(weldSignpost(makeSignpost({ boards: [{ text: 'Wave horn', direction: headingTo(hornX, hornZ, out[0], out[1]) }] })), { x: hornX, z: hornZ });
    props.beacon(
      {
        id: HORN.id,
        position: new THREE.Vector3(hornPad[0], 0, hornPad[1]),
        radius: 3,
        prompt: 'Sound the horn',
        card: {
          kicker: zone.name,
          title: 'Wave horn',
          body: 'A big wave rolls in from the south every few minutes. Sound the horn to call one in now, then get up the sand, or paddle out and ride it.',
          accent: zone.color,
        },
        onActivate: () => shore.horn?.(),
      },
      { color: zone.color, radius: 1.6, focusGlow: 0.5 },
    );
  }

  // Who is here: resting by the chairs, looking at the water, standing about. The beach is
  // ground the fence keeps for this place, so they walk it by a fence of the world's data alone.
  let band: Band | null = null;
  if (beings && people.length > 0) {
    const ground = createKeepOff(makeFence(ctx, WORLD));
    for (const [x, z] of [...red, ...blue]) ground.claim(x, z, 0.7);
    for (const [x, z] of shade) ground.claim(x, z, 0.3);
    if (hornPad) ground.claim(hornX, hornZ, 0.5);
    const spots: SpotDef[] = [];
    for (const [x, z] of [...red, ...blue]) spots.push({ x: x + 1.15, z: z + 0.2, kind: 'rest', faceAt: out });
    for (const east of [-10, -3, 4.5, 11]) spots.push({ x: CX + east, z: CZ + 132.6, kind: 'gaze', faceAt: out });
    spots.push({ x: CX - 11.5, z: CZ + 129.6, kind: 'tend', faceAt: at(-11.7, 130.8) });
    spots.push({ x: CX + 2.5, z: CZ + 126.2, kind: 'idle' }, { x: CX - 2.8, z: CZ + 127.4, kind: 'idle' });
    // Shuffled a little by hand, so the first to muster are not all in chairs.
    const order = [0, 6, 3, 10, 1, 8, 11, 4, 7, 2, 9, 5, 12].filter((i) => i < spots.length).map((i) => spots[i]);
    try {
      band = beings.band({
        members: people.map((species) => ({ species, count: 1 })),
        keepOff: ground,
        center: [BEACH.x, BEACH.z],
        radius: BEACH.radius,
        spots: order,
        seed: 0xbeac4,
        wake: 150,
        // The refuge lies up the sand, outside the beach's own disc.
        reach: REFUGE_REACH,
      });
    } catch (err) {
      console.error('[zemanister] earth: the beach has nobody on it', err);
    }
  }

  // Up the sand when the wave's horn sounds, and back to their day when the sea is calm again:
  // the refuge's spots, either side of the head of the walk, looking out to sea.
  const refuge: readonly SpotDef[] = REFUGE.map(([x, z]) => ({ x, z, kind: 'gaze', faceAt: out }));
  if (shore) shore.shelter = (on) => band?.shelter(on ? refuge : null);

  return {
    debug: {
      census: () => band?.census() ?? [],
      get sheltered() {
        return band?.sheltered ?? false;
      },
      get furniture() {
        return furniture.map(({ x, z, handle }) => ({ x, z, broken: handle.broken }));
      },
      horn: hornPad,
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
      band?.update(dt, elapsed);
    },
    dispose() {
      // What the wave was handed goes first: it must not send over a chair, or send up the sand a band, that is gone.
      if (shore) {
        shore.furniture.length = 0;
        shore.shelter = undefined;
      }
      band?.dispose();
      batch.dispose();
      props.dispose();
      shapes.dispose();
    },
  };
}

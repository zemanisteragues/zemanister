/**
 * RINGSIDE: the raft the rocket lands on, moored across the three bands on the south side of
 * the planet. The port's site stands the kit's standard pad and the chapter boards; this is
 * what is built round them and makes it this place and no other:
 *
 *  - the deck: long dark planks laid east to west with a pale kerb, so the raft reads as
 *    something tied up on the ice and not as a patch of it (the terrain's plain disc is hidden;
 *    its collider is what carries the rover and bridges both gaps);
 *  - rails where the deck hangs over a gap, a ring of marker lights round its edge, four deck
 *    lamps, and mooring posts on the bands with lines to the raft;
 *  - the way on: a fingerpost beside the spawn and the lead-in of the groove, a lit line
 *    that starts by the spawn and runs off west to the start of "Play the ring";
 *  - the station log: a board beside the lead-in with the best of "Play the ring", its medal
 *    marks, and a stamp for every lap of the planet;
 *  - three Ringkeepers who sweep the deck either side of the lane and wave at whoever comes
 *    down the ramp.
 *
 * Everything draws with the kit's paint, glow and text.
 */
import * as THREE from 'three';
import { ROCKET, WORLDS } from '../../../config';
import { WORMHOLE } from '../../../contract/wormhole';
import { formatResult } from '../../../core/activities';
import type { CardData, GameContext, System } from '../../../types';
import { deckRim, makeDeckLamp, makeEdgeLight, makeMooringPost, makeRailing, makeTether, onDeck, type Port } from '../../../world/dress';
import type { Band, Beings, KeepOff } from '../../../world/life';
import type { Fence } from '../../../world/life/fence';
import { glow } from '../../../world/materials';
import { Sculpt, createPropSet, headingTo, makeBillboard, makeSignpost, paintMaterial, type Billboard, type Placement } from '../../../world/props';
import type { LapLog } from './extras';
import { GROOVE_START, leadIn } from './groove';
import { CAMP, ICE_WORKS, RAFT, TAU, polar } from './layout';
import { RINGKEEPER } from './people';
import { ribbon } from './shapes';

const RECORD_ID = 'saturn.record';

const DECK = { plank: '#4a4e68', plankAlt: '#414560', seam: '#2c2f44', kerb: '#e6d3a0', rim: '#34374e' } as const;
/** Width of a plank, metres. */
const PLANK = 2.5;

/** The raft's deck, in the raft's own space (its centre at the origin), a hair over the ice. */
function deckGeometry(radius: number): THREE.BufferGeometry {
  const s = new Sculpt();
  const inner = radius - 0.9;
  const flat = (points: readonly (readonly [number, number])[], color: string, y: number): void => {
    const geometry = new THREE.BufferGeometry();
    const positions: number[] = [];
    const normals: number[] = [];
    for (const [x, z] of points) {
      positions.push(x, y, z);
      normals.push(0, 1, 0);
    }
    const index: number[] = [];
    for (let i = 1; i + 1 < points.length; i++) index.push(0, i, i + 1);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(index);
    s.add(geometry, color);
  };
  // Planks: strips across the disc, their ends on the circle.
  const count = Math.ceil((inner * 2) / PLANK);
  for (let i = 0; i < count; i++) {
    const z0 = Math.max(-inner, -inner + i * PLANK);
    const z1 = Math.min(inner, z0 + PLANK - 0.06);
    const half = (z: number): number => Math.sqrt(Math.max(0, inner * inner - z * z));
    const middle = (z0 + z1) / 2;
    // Six corners: the plank's long edges and the bulge of the circle between them.
    flat(
      [
        [-half(z0), z0],
        [-half(middle), middle],
        [-half(z1), z1],
        [half(z1), z1],
        [half(middle), middle],
        [half(z0), z0],
      ],
      i % 2 === 0 ? DECK.plank : DECK.plankAlt,
      0,
    );
  }
  // The kerb: a pale band round the edge, and the raft's side under it.
  s.sector(inner - 0.02, radius, 0, TAU, DECK.kerb, 0.002);
  s.sector(inner - 0.5, inner - 0.02, 0, TAU, DECK.seam, 0.002);
  s.cyl(radius, radius, 0.8, 48, DECK.rim, { p: [0, -0.4, 0] }, true);
  return s.build();
}

export interface Raft extends System {
  readonly debug: { readonly blocked: readonly string[]; readonly signs: readonly { x: number; z: number }[]; readonly greeters: Band | null; readonly log: CardData };
}

export interface RaftParts {
  /** The pad as built (null if it failed: the raft then stands its things where they would have gone). */
  port: Port | null;
  /** The world's beings and its fence, for the greeters; null: nobody sweeps the deck. */
  folk: Beings | null;
  fence: Fence;
  /** Where the chapter boards stand, for the greeters to walk round. */
  boards: readonly { x: number; z: number }[];
  /** The lap count the station log stamps. */
  laps: LapLog | null;
  /** The site's slice point (`host.breath`): awaited between pieces. */
  breath(): Promise<void>;
}

/** Where the raft's deck is free for a being of `margin` to stand: on the planks, off the pad and its claims. */
function deckKeepOff(fence: Fence, pad: { x: number; z: number }): KeepOff {
  const claims: number[] = [];
  const claimGap = (x: number, z: number): number => {
    let nearest = Infinity;
    for (let i = 0; i < claims.length; i += 3) nearest = Math.min(nearest, Math.hypot(x - claims[i], z - claims[i + 1]) - claims[i + 2]);
    return nearest;
  };
  // The world's fence keeps all life off a zone's disc; these few belong on it. They keep off
  // the pad itself (the rocket stands there) and inside the kerb.
  const free = (x: number, z: number, margin = 0): boolean =>
    Math.hypot(x - RAFT.x, z - RAFT.z) + margin < RAFT.radius - 1.6 && Math.hypot(x - pad.x, z - pad.z) - margin > ROCKET.padRadius + 1.5;
  return {
    fence,
    free,
    open: (x, z, margin = 0) => claimGap(x, z) >= margin && free(x, z, margin),
    claimGap,
    claim(x, z, radius) {
      claims.push(x, z, radius);
    },
    claims,
  };
}

/** The raft round the kit's pad. Built in a few slices. */
export async function createRaft(ctx: GameContext, parts: RaftParts): Promise<Raft> {
  const { port, folk, laps, breath } = parts;
  const accent = WORLDS.saturn.words.accent;
  const pad = WORLDS.saturn.pad;
  const blocked: string[] = [];
  const taken = (x: number, z: number, radius: number): string | null => (port ? port.blocked(x, z, radius) : null);

  /* ------------------------------------------------------------- the deck */
  const group = new THREE.Group();
  group.name = 'saturn-raft';
  ctx.scene.add(group);
  // Pulled towards the eye as the terrain's own disc is, so it lies over the ice it is set in; the port's paint lies over it in turn.
  const deckMaterial = paintMaterial().clone();
  deckMaterial.polygonOffset = true;
  deckMaterial.polygonOffsetFactor = -2;
  deckMaterial.polygonOffsetUnits = -4;
  const deckShape = deckGeometry(RAFT.radius);
  const deck = new THREE.Mesh(deckShape, deckMaterial);
  deck.name = 'raft-deck';
  deck.position.set(RAFT.x, 0, RAFT.z);
  deck.receiveShadow = true;
  group.add(deck);
  const slab = ctx.terrain.of('saturn').object?.getObjectByName('zone:ringside') ?? null;
  if (slab) slab.visible = false;

  await breath();

  /* ------------------------------------------------------ rails and lights */
  const props = createPropSet(ctx, 'saturn-raft-props');
  const center: readonly [number, number] = [RAFT.x, RAFT.z];
  const rails = deckRim(ctx, center, RAFT.radius, { spacing: 3.2 });
  if (rails.length > 0) props.row(() => makeRailing({ length: 3 }), rails);

  // Marker lights all round the kerb: the raft's outline from across the ring.
  const studs: Placement[] = [];
  const studCount = 40;
  for (let i = 0; i < studCount; i++) {
    const a = ((i + 0.5) / studCount) * TAU;
    const x = RAFT.x + Math.sin(a) * (RAFT.radius - 0.45);
    const z = RAFT.z - Math.cos(a) * (RAFT.radius - 0.45);
    // Along the rim: a quarter turn from the spoke.
    studs.push({ x, z, heading: -a + Math.PI / 2 });
  }
  props.row(() => makeEdgeLight({ color: accent, length: 0.9 }), studs, { collide: false });

  const lamps: Placement[] = [];
  for (const [east, south] of [[-21, 15], [21, 15], [-23, -9], [23, -9]] as const) {
    const x = pad.x + east;
    const z = pad.z + south;
    const why = taken(x, z, 0.6);
    if (why) blocked.push(`lamp at ${east},${south}: ${why}`);
    else lamps.push({ x, z, heading: headingTo(x, z, pad.x, pad.z + 8) });
  }
  if (lamps.length > 0) props.row(() => makeDeckLamp({ color: accent, height: 4.2, halo: false, pool: false }), lamps);

  await breath();

  /* -------------------------------------------------------------- moorings */
  // Bitts on the ice just off the raft, each with a line to a cleat on the kerb. They stand
  // at the edges of the bands, never in a lane: a rover lapping the main band or the outer one
  // drives on to the raft between them. [bearing from the raft's middle, metres from it]
  for (const [bearing, reach] of [[66, 35.2], [106, 35.2], [254, 35.2], [294, 35.2], [167, 40.3], [193, 40.3]] as const) {
    const a = (bearing * Math.PI) / 180;
    const x = RAFT.x + Math.sin(a) * reach;
    const z = RAFT.z - Math.cos(a) * reach;
    if (!onDeck(ctx, x, z, 0.8)) {
      blocked.push(`mooring at ${bearing}: no ice`);
      continue;
    }
    props.place(makeMooringPost({ color: accent }), { x, z, heading: -a });
    const cleat = { x: RAFT.x + Math.sin(a) * (RAFT.radius - 0.5), y: 0.12, z: RAFT.z - Math.cos(a) * (RAFT.radius - 0.5) };
    props.add(makeTether({ x, y: 0.62, z }, cleat, { sag: 0.1 + (reach - RAFT.radius) * 0.05, color: '#d8cfb8' }));
  }

  await breath();

  const keepOff = deckKeepOff(parts.fence, pad);
  for (const board of parts.boards) keepOff.claim(board.x, board.z, 1.7);

  /* ---------------------------------------------------------------- signs */
  // One fingerpost beside the spawn, where the rover comes to rest: what there is on this
  // world, and which way round the ring it lies. It stands south of the spot the chapter's
  // reader takes, so it is not between the reader and the boards, and south of the flight's
  // boarding and countdown cameras (4 m east of the lane, 17 to 25 m from the pad): further
  // north its boards filled a third of both pictures.
  const signs: { x: number; z: number }[] = [];
  const signAt = { x: pad.x + 7.4, z: pad.z + 27.2 };
  const signWhy = taken(signAt.x, signAt.z, 0.5);
  if (signWhy) blocked.push(`sign: ${signWhy}`);
  else {
    const [campX, campZ] = polar(CAMP.signBearing, CAMP.radius);
    const [worksX, worksZ] = polar(ICE_WORKS.bearing, ICE_WORKS.radius);
    const [mouthX, mouthZ] = polar(WORMHOLE.ends.saturn.bearing, WORMHOLE.ends.saturn.mouth.r);
    const to = (x: number, z: number): number => headingTo(signAt.x, signAt.z, x, z);
    props.place(
      makeSignpost({
        boards: [
          // Plain like the others: this board points away from the sun, so both its faces are lit by the sky alone, and under that blue light the accent's tan went too dark to read.
          { text: 'Play the ring', direction: to(GROOVE_START.x, GROOVE_START.z) },
          { text: 'Ringkeepers', direction: to(campX, campZ) },
          { text: 'Ice works', direction: to(worksX, worksZ) },
          { text: 'Round the planet', direction: to(RAFT.x + 40, RAFT.z) },
          // The glass ball off the rings to the south-east (src/world/wormhole.ts): at right angles to the view a visitor arrives with.
          { text: 'Wormhole', direction: to(mouthX, mouthZ) },
        ],
      }),
      signAt,
    );
    signs.push(signAt);
    keepOff.claim(signAt.x, signAt.z, 0.6);
  }

  /* ------------------------------------------------------------ the lead-in */
  // The groove begins at the visitor's feet: a lit line from beside the spawn to the start.
  const leadGeometry = ribbon(leadIn(), 0.5, 0.03);
  const leadMaterial = glow(accent, 1.25).clone();
  leadMaterial.polygonOffset = true;
  leadMaterial.polygonOffsetFactor = -4;
  leadMaterial.polygonOffsetUnits = -8;
  const lead = new THREE.Mesh(leadGeometry, leadMaterial);
  lead.name = 'groove-lead-in';
  group.add(lead);

  await breath();

  /* ------------------------------------------------------- the station log */
  const def = ctx.activities.defs.find((item) => item.id === RECORD_ID);
  const logCard: CardData = { kicker: 'Ringside · station log', title: 'Play the ring', accent };
  const writeLog = (): void => {
    const record = ctx.activities.record(RECORD_ID);
    const count = laps?.laps ?? 0;
    logCard.body = !def || record.best === null ? 'Nobody has played it yet. The groove starts at the gate, just west of the raft.' : `Best so far: ${formatResult(def, record.best)} of 32${record.medal ? `, a ${record.medal} medal` : ''}.`;
    // A board draws three facts at most: the medal marks share one, so the laps are never the one left off.
    logCard.facts = [
      ...(def?.medals ? [{ label: 'Gold · silver · bronze', value: `${def.medals.join(' · ')} ${def.unit ?? ''}`.trim() }] : []),
      { label: 'Laps of the planet', value: count === 0 ? 'None yet' : String(count) },
    ];
  };
  writeLog();
  // West of the pad, north of the lead-in and clear of it, looking back at the lane's end:
  // whoever follows the lit line passes in front of it.
  const logAt = { x: pad.x - 22.5, z: pad.z - 2.5 };
  const logWhy = taken(logAt.x, logAt.z, 2.4);
  let logBoard: Billboard | null = null;
  if (logWhy) blocked.push(`station log: ${logWhy}`);
  else {
    logBoard = makeBillboard({ width: 4.6, height: 2.6, clearance: 1.5, color: accent });
    props.place(logBoard, { ...logAt, heading: headingTo(logAt.x, logAt.z, pad.x - 5, pad.z + 26) });
    logBoard.setCard(logCard);
    keepOff.claim(logAt.x, logAt.z, 2.6);
  }
  let logDirty = false;
  const offs = [
    ctx.events.on('activity:finish', ({ id }) => {
      if (id === RECORD_ID) logDirty = true;
    }),
    ctx.events.on('activity:records', () => {
      logDirty = true;
    }),
  ];
  const unwatch = laps?.watch(() => {
    logDirty = true;
  });

  await breath();

  /* ----------------------------------------------------------- the greeters */
  let greeters: Band | null = null;
  if (folk) {
    try {
      greeters = folk.band({
        members: [{ species: RINGKEEPER, count: ctx.quality.settings.detail < 0.5 ? 2 : 3 }],
        center: [pad.x, pad.z + 17.5],
        radius: 13,
        // Either side of the lane, where the ramp's foot and the waiting rover can see them.
        spots: [
          { x: pad.x - 9.2, z: pad.z + 13.2, kind: 'tend', faceAt: [pad.x, pad.z + 12] },
          { x: pad.x + 9.4, z: pad.z + 14.5, kind: 'idle', faceAt: [pad.x, pad.z + 14] },
          { x: pad.x - 10.5, z: pad.z + 19, kind: 'mend', faceAt: [pad.x - 6, pad.z + 24] },
          { x: pad.x + 12.5, z: pad.z + 28.5, kind: 'gaze', faceAt: [WORLDS.saturn.center[0], WORLDS.saturn.center[1]] },
          { x: pad.x - 13.5, z: pad.z + 23.5, kind: 'tend', faceAt: [pad.x - 20, pad.z + 30] },
        ],
        seed: 71,
        keepOff,
      });
    } catch (err) {
      console.error('[zemanister] saturn: the raft\'s greeters could not be mustered', err);
    }
  }

  return {
    debug: { blocked, signs, greeters, log: logCard },
    update(dt, elapsed) {
      props.update(dt, elapsed);
      greeters?.update(dt, elapsed);
      if (logDirty) {
        logDirty = false;
        writeLog();
        logBoard?.setCard(logCard);
      }
    },
    dispose() {
      for (const off of offs) off();
      unwatch?.();
      greeters?.dispose();
      props.dispose();
      if (slab) slab.visible = true;
      group.removeFromParent();
      deckShape.dispose();
      deckMaterial.dispose();
      leadGeometry.dispose();
      leadMaterial.dispose();
    },
  };
}

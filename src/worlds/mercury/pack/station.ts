/**
 * DAWNLINE STATION: Mercury's landing place, astride the dawn line.
 *
 * The line runs north and south through the pad: the Gnomon stands at its far end, the lane
 * and the spur lie along it, and the ground is lettered NIGHT to the west of it and DAY to
 * the east, so the first look round says where the visitor has come down. The station keeps
 * to that: its habitat and its water tank stand in the dark, its solar array and the chapter
 * boards in the light.
 *
 * South of the spawn the way out goes through the gate that names the Rim Run, to the pad
 * that wakes the dawn and the board with the record; a fingerpost by the lane points to the
 * caravan, the cold trap and the mirrors. The mark the run starts from is on the Rim Run a
 * little way west, between two banners.
 *
 * Built in slices (`breath` is the site's): this is the port, so it is built behind the
 * curtain, but the curtain may be a flight that is still being drawn.
 */
import * as THREE from 'three';
import type { CardData, GameContext } from '../../../types';
import type { ChapterSite } from '../../../world/dress/exhibit';
import { makeChapterBoards, makePort } from '../../../world/dress';
import { StaticBatch, createPropSet, headingTo, makeBillboard, makeFlag, makeGateway, makeHabitat, makeLightStrip, makeSignpost, makeSolarArray, makeTank } from '../../../world/props';
import { makeGroundText } from '../../../world/text';
import { LIFE } from '../life';
import type { DawnRecord, DawnRun } from './dawn';
import { AMBER, COLD_TRAP, CX, CZ, GATE, MIRROR_FIELD, RIM_RUN_RADIUS, SIGN, START, START_PAD, STATION } from './layout';

/** The sun stands on this bearing on every world: what a solar array here turns to. */
const SUN_BEARING = 115;

const medalWord = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' } as const;

function recordCard(record: DawnRecord): CardData {
  return {
    kicker: 'The Rim Run · Outrun the dawn',
    title: record.best === null ? 'No run yet' : `Best ${record.best}`,
    body: record.best === null ? 'Wake the dawn on the pad and stay ahead of its light.' : `${record.medal ? `${medalWord[record.medal]} medal. ` : ''}${record.target}.`,
    facts: [
      { label: 'Last run', value: record.last ?? 'none' },
      { label: 'Gold', value: record.marks[0] },
      { label: 'Silver', value: record.marks[1] },
      { label: 'Bronze', value: record.marks[2] },
    ],
    accent: AMBER,
  };
}

export async function createStation(ctx: GameContext, dawn: DawnRun | null, breath: () => Promise<void>): Promise<ChapterSite> {
  const port = makePort(ctx, 'mercury');
  await breath();
  const boards = makeChapterBoards(ctx, 'mercury', port.spots.boards);
  await breath();

  const props = createPropSet(ctx, 'mercury-station');
  const batch = new StaticBatch(props.group, 'mercury-station-static');
  /** Stand something of the station's own where the port has room for it; say so where it has not. */
  const free = (what: string, x: number, z: number, radius: number): boolean => {
    const why = port.blocked(x, z, radius);
    if (why) console.warn(`[zemanister] mercury: no room for the ${what} at the station (${why})`);
    return why === null;
  };

  // The night side: where the crew sleeps, and the water they brought.
  const west = port.spots.west;
  if (free('habitat', west.x - 1.5, west.z, 4.2)) {
    batch.bake(props.place(makeHabitat({ length: 6.2, radius: 1.8, windows: 2, color: AMBER, label: 'DAWNLINE' }), { x: west.x - 1.5, z: west.z, heading: west.heading }));
  }
  await breath();
  const northWest = port.spots.northWest;
  if (free('tank', northWest.x, northWest.z, 1.7)) batch.bake(props.place(makeTank({ radius: 1.3, height: 3 }), { x: northWest.x, z: northWest.z }));
  // The day side: the array faces the sun.
  const east = port.spots.east;
  if (free('solar array', east.x + 1, east.z - 1, 3.6)) {
    batch.bake(props.place(makeSolarArray({ panels: 3 }), { x: east.x + 1, z: east.z - 1, heading: (-SUN_BEARING * Math.PI) / 180 }));
  }
  await breath();

  // Which side of the line is which, lettered on the ground either side of the lane. Each
  // word is read looking away from the line, so it is sideways, never upside down, both to
  // whoever stands on the spawn and to whoever comes down the ramp.
  const letters = makeGroundText('#f4ead8', { name: 'mercury-station-letters' });
  const spawn = STATION.spawn;
  letters.add('NIGHT', { x: CX - 9.6, z: GATE.z - 8.4, heading: Math.PI / 2, length: 2.2 });
  letters.add('DAY', { x: CX + 9.6, z: GATE.z - 9.8, heading: -Math.PI / 2, length: 2.2 });
  letters.build(props.group);

  await breath();
  // The fingerpost: by the lane, ahead and to the right of whoever stands on the spawn.
  const post = { x: CX + 7.2, z: spawn.z - 4.6 };
  const caravan = LIFE.settlement;
  if (free('fingerpost', post.x, post.z, 0.4)) {
    props.place(
      makeSignpost({
        boards: [
          { text: 'Outrun the dawn', direction: headingTo(post.x, post.z, START_PAD.x, START_PAD.z), color: SIGN.run },
          ...(caravan ? [{ text: 'Sunchaser caravan', direction: headingTo(post.x, post.z, caravan.center[0], caravan.center[1]), color: SIGN.cold }] : []),
          { text: 'Cold trap', direction: headingTo(post.x, post.z, COLD_TRAP.center[0], COLD_TRAP.center[1]), color: SIGN.cold },
          { text: 'Mirror field', direction: headingTo(post.x, post.z, MIRROR_FIELD.center[0], MIRROR_FIELD.center[1]), color: SIGN.plain },
        ],
      }),
      post,
    );
  }

  await breath();
  // The gate: the way out to the Rim Run.
  if (free('gate', GATE.x - 5.2, GATE.z, 0.8) && free('gate', GATE.x + 5.2, GATE.z, 0.8)) {
    batch.bake(props.place(makeGateway({ label: 'RIM RUN', sublabel: 'Outrun the dawn', color: AMBER, span: 9, height: 5.2 }), { x: GATE.x, z: GATE.z }));
  }
  await breath();

  // The record, on a board beside the gate that faces whoever comes down the lane.
  const boardAt = { x: CX + 9.8, z: GATE.z - 4.4 };
  const board = makeBillboard({ width: 4, height: 2.3, clearance: 1.3, color: AMBER, theme: 'dark' });
  if (free('record board', boardAt.x, boardAt.z, 2.2)) props.place(board, { ...boardAt, heading: headingTo(boardAt.x, boardAt.z, CX, spawn.z + 4) });

  await breath();
  // The mark the run starts from: a lit strip across the Rim Run between two banners.
  const outward = { x: (START.x - CX) / RIM_RUN_RADIUS, z: (START.z - CZ) / RIM_RUN_RADIUS };
  for (const side of [-1, 1]) {
    props.place(makeFlag({ style: 'banner', label: 'START', color: AMBER }), { x: START.x + outward.x * side * 5.7, z: START.z + outward.z * side * 5.7, heading: START.heading });
  }
  props.place(makeLightStrip({ length: 8.4, color: AMBER, width: 0.3, dashes: 7 }), { x: START.x - Math.sin(START.heading) * 3.2, z: START.z - Math.cos(START.heading) * 3.2, heading: START.heading + Math.PI / 2 });

  await breath();
  // The pad that wakes the dawn, on the spur beyond the gate.
  const pad = dawn
    ? props.beacon(
        {
          id: 'mercury-dawn-start',
          position: new THREE.Vector3(START_PAD.x, ctx.terrain.heightAt(START_PAD.x, START_PAD.z), START_PAD.z),
          radius: 3.4,
          prompt: 'Wake the dawn',
          card: dawn.card,
          onActivate: () => dawn.start(),
        },
        { color: AMBER, radius: 1.8 },
      )
    : null;
  batch.build();
  if (dawn && pad) dawn.attach({ pad, show: (record) => board.setCard(recordCard(record)) });

  return {
    port,
    boards,
    update(dt, elapsed) {
      port.update(dt, elapsed);
      boards.update(dt, elapsed);
      props.update(dt, elapsed);
    },
    dispose() {
      dawn?.attach(null);
      letters.dispose();
      batch.dispose();
      props.dispose();
      boards.dispose();
      port.dispose();
    },
  };
}

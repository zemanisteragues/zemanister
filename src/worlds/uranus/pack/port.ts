/**
 * THE TILTYARD: the landing place, on its grip mat.
 *
 * The kit's pad and chapter boards, and round them the station as the ice has left it: the
 * hut tipped over on the east yard with its lights still on, the tilt gauge on the west yard
 * (a leaning mast with a plumb line), every sign bolted on sideways. Two sets of marks on the
 * mat lead off it: RINK and its chevrons north to the walkway and the long slide, SIDLERS
 * west-north-west to the lane of leaning lamps that runs out to the settlement.
 *
 * The mat itself is the ground's (the zone's disc, painted in the rubber's colour), and the
 * grip on it is the world's (pack/ice.ts). The lamps round it are the world's too: they show
 * from everywhere, so they are not this site's.
 */
import type { GameContext } from '../../../types';
import type { ChapterSite } from '../../../world/dress/exhibit';
import { makeChapterBoards, makePort } from '../../../world/dress';
import { createPropSet, lit } from '../../../world/props';
import { makeGroundText } from '../../../world/text';
import { URANUS } from '../def';
import { SHEET } from '../places';
import { MAT, VILLAGE_DIR, VILLAGE_HEADING, VILLAGE_RANGE } from './layout';
import { GroundPaint } from './paint';
import { createSideSigns, makePlumbMast, makeTippedHut, type SideSign } from './props';
import { CX, SIGNAL, TILT, WORLD, type Breath } from './tones';

const PAINT = '#dff8f4';

export async function createTiltyard(ctx: GameContext, breath: Breath): Promise<ChapterSite> {
  const port = makePort(ctx, WORLD);
  await breath('uranus:tiltyard boards');
  const boards = makeChapterBoards(ctx, WORLD, port.spots.boards);
  await breath('uranus:tiltyard station');
  const props = createPropSet(ctx, 'tiltyard');
  const free = (what: string, x: number, z: number, radius: number): boolean => {
    const why = port.blocked(x, z, radius);
    if (why) console.warn(`[zemanister] uranus: no room for the ${what} at the port (${why})`);
    return why === null;
  };

  // The hut on the east yard, facing the pad; the tilt gauge on the west yard, leaning with the world.
  const east = port.spots.east;
  if (free('hut', east.x + 1.2, east.z, 3.2)) props.place(makeTippedHut(), { x: east.x + 1.2, z: east.z, heading: east.heading });
  const west = port.spots.west;
  const mast = makePlumbMast({ still: ctx.reducedMotion });
  if (free('tilt gauge', west.x - 0.5, west.z, 1)) props.place(mast, { x: west.x - 0.5, z: west.z, heading: TILT });

  await breath('uranus:tiltyard signs');
  // Signs, sideways. Each stands where a way leaves the mat and faces whoever comes from the pad.
  const out = MAT.radius - 3.6;
  const slideSign = { x: port.pad.x - 9.8, z: port.pad.z + 29.4 };
  const signs: SideSign[] = [
    { x: CX - 6.4, z: MAT.z - out, heading: Math.PI, card: { kicker: 'Straight on', title: 'The long slide' }, long: 3.4, short: 1.15, both: true },
    {
      x: MAT.x + VILLAGE_DIR.x * out - VILLAGE_DIR.z * 5.2,
      z: MAT.z + VILLAGE_DIR.z * out + VILLAGE_DIR.x * 5.2,
      heading: VILLAGE_HEADING + Math.PI,
      card: { kicker: `Follow the lamps · ${Math.round((VILLAGE_RANGE - MAT.radius) / 10) * 10} m`, title: URANUS.life.people.name },
      long: 3.4,
      short: 1.15,
      both: true,
    },
    { x: east.x - 2.6, z: east.z + 3.4, heading: east.heading, card: { kicker: URANUS.name, title: 'Tiltyard station' }, long: 3, short: 1, light: true },
    // The first thing seen coming off the ship's lift: at the far end of the lane, beside it, facing
    // the ship. Far enough east to stand outside the first view from the spawn (nearer the
    // lane it filled that view's right edge) and beside the ship in that view, not on it.
    { x: port.pad.x + 10.6, z: port.pad.z + 29.6, heading: 0, card: { kicker: 'Welcome to', title: URANUS.name }, long: 3.4, short: 1.15, both: true },
    // Across the lane, clear of the chapter arc: the lift comes down facing south, and the ship hides the Rink.
    {
      x: slideSign.x,
      z: slideSign.z,
      heading: 0,
      card: { kicker: `Past the ship · ${Math.round(Math.hypot(slideSign.x - SHEET.x, slideSign.z - SHEET.start) / 10) * 10} m`, title: 'The long slide' },
      long: 3.4,
      short: 1.15,
      both: true,
      accent: SIGNAL,
    },
  ];
  const stood = createSideSigns(ctx, signs.filter((sign) => free('sign', sign.x, sign.z, 0.4)), 'tiltyard-signs');

  await breath('uranus:tiltyard marks');
  // Marks on the mat.
  const words = makeGroundText(PAINT);
  const marks = new GroundPaint((x, z) => ctx.terrain.heightAt(x, z), 0.035);
  words.add('RINK', { x: CX, z: MAT.z - 22.4, heading: 0, length: 2.4 });
  marks.chevrons(CX, MAT.z - 24.4, 0, 2, PAINT);
  const lead = 20.5;
  words.add(URANUS.life.people.name.toUpperCase(), { x: MAT.x + VILLAGE_DIR.x * lead, z: MAT.z + VILLAGE_DIR.z * lead, heading: VILLAGE_HEADING, length: 2 });
  marks.chevrons(MAT.x + VILLAGE_DIR.x * (lead + 2), MAT.z + VILLAGE_DIR.z * (lead + 2), VILLAGE_HEADING, 2, PAINT);
  words.build(props.group);
  const marksGeometry = marks.build();
  const marksMesh = lit(marksGeometry, PAINT, 0.92);
  marksMesh.name = 'tiltyard-marks';
  props.group.add(marksMesh);

  return {
    port,
    boards,
    update(dt, elapsed) {
      port.update(dt, elapsed);
      boards.update(dt, elapsed);
      props.update(dt, elapsed);
    },
    dispose() {
      marksMesh.removeFromParent();
      marksGeometry.dispose();
      words.dispose();
      stood.dispose();
      props.dispose();
      boards.dispose();
      port.dispose();
    },
  };
}

/**
 * The places of Mars: its four zones, its tracks, its bare ground (the strip rovers land on
 * and the colony row's disc), its pad and its challenges.
 * Moved here from config (MARS_ZONES, MARS_ROADS, MARS_CLEAR, ROCKET.pads.mars), from the UI
 * (blurbs, short labels) and from the places that used to declare their own activities.
 * Nothing about Mars changed in the move. Coordinates are scene coordinates: MARS_X plus the
 * offset from the centre of Mars.
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { PALETTE } from '../palette';

/** Scene x of the centre of Mars. Far enough that neither world is ever in the other's view. */
export const MARS_X = CENTERS.mars[0];

/**
 * The places on Mars. Their discs are level at y = 0 like the moon's; the courses of the three
 * activity places run out over the landforms (MARS_LANDFORMS).
 */
export const MARS_ZONES: readonly ZoneDef[] = [
  {
    id: 'base',
    world: 'mars',
    kind: 'port',
    name: 'Touchdown Base',
    subtitle: 'Arrivals',
    center: [MARS_X, 70],
    radius: 30,
    // South of the pad, facing the ship and the roads out.
    spawn: { x: MARS_X, z: 94, heading: 0 },
    color: PALETTE.accent,
    blurb: 'Where the Mars ship sets down, and where it waits to fly on to any other world. Tracks lead out to the canyon, the mesa and the dunes.',
    short: 'Base',
  },
  {
    id: 'canyon',
    world: 'mars',
    kind: 'activity',
    name: 'Split Canyon',
    subtitle: 'Canyon run',
    center: [MARS_X + 40, -135],
    radius: 16,
    // Facing west, into the mouth of the canyon.
    spawn: { x: MARS_X + 47, z: -135, heading: Math.PI / 2 },
    color: PALETTE.danger,
    blurb: 'A deep cut through the plain. Run its floor from mouth to mouth against the clock.',
    short: 'Canyon',
  },
  {
    id: 'mesa',
    world: 'mars',
    kind: 'activity',
    name: 'High Table',
    subtitle: 'Big air',
    center: [MARS_X + 105, 49],
    radius: 18,
    // Facing north, up the ramp.
    spawn: { x: MARS_X + 105, z: 58, heading: 0 },
    color: PALETTE.accent3,
    blurb: 'A table of rock with one ramp up. Take a run across the top and leap off the far lip.',
    short: 'Mesa',
  },
  {
    id: 'dunes',
    world: 'mars',
    kind: 'activity',
    name: 'Dune Sea',
    subtitle: 'Sample run',
    center: [MARS_X + 60, 125],
    radius: 16,
    // Facing east, out over the dunes.
    spawn: { x: MARS_X + 52, z: 123, heading: -Math.PI / 2 },
    color: PALETTE.accent2,
    blurb: 'Rolling sand east of the base. Gather the samples lying among the crests.',
    short: 'Dunes',
  },
];

/**
 * The tracks of Mars. `canyon-run` leaves Split Canyon's disc, drops into the canyon (its
 * control points 1 … 6 are the canyon's axis, see MARS_LANDFORMS), comes out in the west and
 * swings round to the base. `mesa-runway` climbs the ramp of High Table and crosses its top to
 * the north lip: it ends in the air.
 */
export const MARS_ROADS: readonly RoadDef[] = [
  { id: 'base-canyon', points: [[MARS_X + 2, 42], [MARS_X + 18, -20], [MARS_X + 34, -80], [MARS_X + 40, -121]], width: 6 },
  { id: 'base-mesa', points: [[MARS_X + 24, 53], [MARS_X + 60, 44], [MARS_X + 89, 49]], width: 6 },
  { id: 'base-dunes', points: [[MARS_X + 22, 89], [MARS_X + 36, 108], [MARS_X + 46, 120]], width: 6 },
  {
    id: 'canyon-run',
    points: [
      [MARS_X + 26, -135],
      [MARS_X + 10, -135],
      [MARS_X - 50, -135],
      [MARS_X - 85, -100],
      [MARS_X - 125, -100],
      [MARS_X - 150, -75],
      [MARS_X - 150, -25],
      [MARS_X - 135, 12],
      [MARS_X - 90, 46],
      [MARS_X - 45, 62],
      [MARS_X - 28, 67],
    ],
    width: 6,
  },
  { id: 'mesa-runway', points: [[MARS_X + 105, 33], [MARS_X + 105, 19], [MARS_X + 105, -25], [MARS_X + 105, -83]], width: 8 },
];

/**
 * The colony row's ground (world/mars/colony.ts): a disc of 22 m kept bare and level, in the
 * wedge north-east of the base between the roads to the canyon and to the mesa, 68 m from
 * the pad. The row is laid out round whatever centre is written here and turns to look at
 * the pad from it.
 *
 * WHY HERE. The row was meant for the plain south of the pad, at (MARS_X - 18, 138), in
 * view of the Mars ship's south windows. That ground is taken, twice over. The weather mast
 * (the second of the three finds, world/mars/dressing/finds.ts) looks for its place in a
 * window of about 80 points behind the base, every one of them within 30 m of that centre:
 * with a bare disc on it and the dressing's berth round the disc not one is left, and the
 * find would be gone. And a dust devil has its patch 39 m off, its foot wandering to within
 * 9 m of that centre. No other ground south of the pad holds a disc of this size either.
 * So the row stands on the second ground chosen for it: here the nearest find is 86 m from
 * the disc's edge, the nearest dust devil's wander 69 m, the road to the mesa 6 m and the
 * road to the canyon 10 m.
 *
 * WHAT IT COSTS. A `clear` strip is levelled by the terrain (as a square of its half
 * width), kept free of craters, and kept off by the dressing with 8 m to spare. So the
 * three small craters that lay on this ground are gone, and the sixteen placed after the
 * first of them are dealt again (one seeded stream places them all): fifteen keep their
 * places to within half a metre, each up to 0.2 m larger, one is lost, and four new ones of
 * 3 m lie elsewhere on the plain. And the two roads lose the lamps and the studs of their
 * verge where it runs inside the dressing's berth round the disc: about four lamps (two
 * on the north side of the mesa road, two on the east side of the canyon road), and about
 * 22 m of studs along the north edge of the mesa road.
 *
 * Reckoned, not driven: all of it from the data and the placing rules (the craters by the
 * terrain's own functions, run outside the game); none of it has been seen.
 */
export const MARS_COLONY: ClearStrip = { id: 'colony', from: [MARS_X + 45, 15], to: [MARS_X + 45, 15], halfWidth: 22 };

export const MARS_CLEAR: readonly ClearStrip[] = [
  // Where rovers that leap off the north lip of High Table come down.
  { id: 'leap-landing', from: [MARS_X + 105, -92], to: [MARS_X + 105, -152], halfWidth: 17 },
  // Where the colony row stands.
  MARS_COLONY,
];

/** Centre of the Mars ship's pad: on the ground (y = 0), inside the base's disc. Its lift comes down on the south side. */
export const MARS_PAD: PadDef = { x: MARS_X, z: 66 };

/**
 * The challenges of Mars, in the order its places used to register them, each exactly as its
 * place declared it (the medal marks were measured there).
 */
export const MARS_ACTIVITIES: readonly ActivityDef[] = [
  { id: 'canyon.run', zone: 'canyon', title: 'Canyon run', kind: 'time', medals: [28, 33, 55], roaming: true },
  { id: 'mesa.leap', zone: 'mesa', title: 'Big air', kind: 'score', unit: 'm', decimals: 1, medals: [40, 32, 20], roaming: true },
  { id: 'dunes.samples', zone: 'dunes', title: 'Sample run', kind: 'time', medals: [20.4, 28, 70], roaming: true, ghost: { course: 1 } },
];

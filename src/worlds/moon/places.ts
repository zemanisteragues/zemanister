/**
 * The moon's places: its twelve zones, its tracks, its pad and its challenges.
 * Moved here from config (ZONES, ROADS, ROCKET.pads.moon), from the UI (blurbs, short labels),
 * from the audio (the chimes the derivation does not give) and from the places that used to
 * declare their own activities. Nothing about the moon changed in the move.
 */
import type { ActivityDef } from '../../types';
import type { RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import type { PortfolioContent } from '../../content';
import { PALETTE } from '../palette';
import { ROCKET_STAGES } from '../rocket';

/** "A, B" up to `max` items, then "and N more". */
function list(items: readonly string[], max: number): string {
  if (items.length <= max) return items.join(', ');
  return `${items.slice(0, max).join(', ')} and ${items.length - max} more`;
}

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'landing',
    world: 'moon',
    kind: 'portfolio',
    name: 'Landing Pad',
    subtitle: 'Start here',
    center: [0, 0],
    radius: 24,
    spawn: { x: 0, z: 9, heading: 0 },
    color: PALETTE.accent,
    blurb: 'Where the rover touches down, with tracks leading to every part of the outpost.',
  },
  {
    id: 'projects',
    world: 'moon',
    kind: 'portfolio',
    name: 'Hangar Row',
    subtitle: 'Projects',
    center: [0, -100],
    radius: 36,
    spawn: { x: 0, z: -70, heading: 0 },
    color: PALETTE.accent2,
    blurb: (content: PortfolioContent) => {
      const count = content.projects.length;
      const titles = list(
        content.projects.map((project) => project.title),
        3,
      );
      return `${count} ${count === 1 ? 'project' : 'projects'}: ${titles}.`;
    },
  },
  {
    id: 'about',
    world: 'moon',
    kind: 'portfolio',
    name: 'Observatory',
    subtitle: 'About',
    center: [-92, -30],
    radius: 24,
    spawn: { x: -72, z: -28, heading: Math.PI / 2 },
    color: PALETTE.accent4,
    blurb: (content: PortfolioContent) => `${content.owner.name}, ${content.owner.role}: background and experience.`,
  },
  {
    id: 'skills',
    world: 'moon',
    kind: 'portfolio',
    name: 'Crystal Field',
    subtitle: 'Skills',
    center: [90, -36],
    radius: 26,
    spawn: { x: 68, z: -34, heading: -Math.PI / 2 },
    color: PALETTE.accent3,
    blurb: (content: PortfolioContent) =>
      `${list(
        content.skills.map((group) => group.title),
        5,
      )}.`,
  },
  {
    id: 'contact',
    world: 'moon',
    kind: 'portfolio',
    name: 'Comms Array',
    subtitle: 'Contact',
    center: [-70, 74],
    radius: 24,
    spawn: { x: -55, z: 59, heading: (Math.PI * 3) / 4 },
    color: PALETTE.accent,
    blurb: (content: PortfolioContent) =>
      `${list(
        content.contact.map((link) => link.label),
        5,
      )}.`,
  },
  {
    id: 'playground',
    world: 'moon',
    kind: 'portfolio',
    name: 'Crater Park',
    subtitle: 'Playground',
    center: [72, 80],
    radius: 40,
    spawn: { x: 48, z: 56, heading: (-Math.PI * 3) / 4 },
    color: PALETTE.danger,
    blurb: 'Open ground for hops, boosts and knocking things about. No purpose, just fun.',
  },
  // The activity places, on the outer ring. Each spawn sits on the road in, facing the centre.
  {
    id: 'stadium',
    world: 'moon',
    kind: 'activity',
    name: 'Low-G Stadium',
    subtitle: 'Football',
    center: [110, -158],
    radius: 42,
    spawn: { x: 89, z: -130, heading: -0.6435 },
    color: PALETTE.turf,
    blurb: 'A football pitch in low gravity. Take penalties against the keeper drone, or just kick the ball about.',
    chime: [13, 15, 15, 18], // a terrace chant: up, repeat, up
  },
  {
    id: 'lake',
    world: 'moon',
    kind: 'activity',
    name: 'Crater Lake',
    subtitle: 'Swimming',
    center: [-112, -158],
    radius: 42,
    spawn: { x: -90.5, z: -130, heading: 0.659 },
    color: PALETTE.water,
    blurb: 'A flooded crater where the rover floats. Swim a sprint down the lanes against the clock.',
    chime: [19, 17, 15, 13], // falling, like drops into water
  },
  {
    id: 'circuit',
    world: 'moon',
    kind: 'activity',
    name: 'Dust Circuit',
    subtitle: 'Racing',
    center: [-4, 176],
    radius: 60,
    spawn: { x: -3, z: 124, heading: Math.PI },
    color: PALETTE.race,
    blurb: 'A dirt race track. Set a lap time, then chase the ghost of your best lap.',
    chime: [16, 16, 18, 21], // two revs and away
  },
  {
    id: 'garden',
    world: 'moon',
    kind: 'activity',
    name: 'Echo Garden',
    subtitle: 'Music',
    center: [186, 40],
    radius: 28,
    spawn: { x: 164, z: 36.6, heading: -1.724 },
    color: PALETTE.accent4,
    blurb: 'Chimes and tone pads that ring as you drive over them. Play your own tune, or repeat the one the garden plays.',
    chime: [14, 17, 16, 19], // a little tune that leans upward
  },
  {
    id: 'gym',
    world: 'moon',
    kind: 'activity',
    name: 'The Gym',
    subtitle: 'Fitness',
    center: [-188, 34],
    radius: 28,
    spawn: { x: -166, z: 31.5, heading: 1.686 },
    color: PALETTE.accent3,
    blurb: 'A workout for the rover: push the sled and run the shuttles against the clock.',
    chime: [10, 13, 15], // a strong open fifth from low down
  },
  // Where the Moon lander is put together and flown from: a node on the north ring road, under
  // the home planet. The spawn faces the lander; the two ring roads come in either side.
  {
    id: 'launch',
    world: 'moon',
    kind: 'port',
    name: 'Launch Complex',
    subtitle: 'Lift-off', // short: it stands beside the name in the arrival banner on a phone
    center: [0, -216],
    radius: 30,
    spawn: { x: 0, z: -196, heading: 0 },
    color: PALETTE.accent,
    blurb: `Where the Moon lander is put together, and where it leaves for the ship above. Stack its ${ROCKET_STAGES.length} sections, then drive aboard and pick where to.`,
    short: 'Lander',
    chime: [10, 13, 15, 18], // open fifths stacked upward, like the lander's sections
  },
];

/** The moon's packed-regolith tracks. The terrain flattens and tints the ground along these. */
export const ROADS: readonly RoadDef[] = [
  { id: 'landing-projects', points: [[0, -20], [7, -42], [0, -66]], width: 7 },
  { id: 'landing-about', points: [[-20, -5], [-46, -22], [-70, -29]], width: 6 },
  { id: 'landing-skills', points: [[20, -7], [46, -27], [66, -35]], width: 6 },
  { id: 'landing-contact', points: [[-16, 17], [-36, 42], [-54, 59]], width: 6 },
  { id: 'landing-playground', points: [[17, 18], [36, 42], [47, 55]], width: 6 },
  { id: 'about-projects', points: [[-82, -52], [-56, -84], [-34, -98]], width: 5 },
  { id: 'skills-projects', points: [[80, -60], [56, -88], [34, -99]], width: 5 },
  // Out to the activity places: one spoke south, four links that fork off the inner roads.
  { id: 'landing-circuit', points: [[0, 21], [-3, 62], [-3, 119]], width: 7 },
  // The last stretch lies on the line through the stadium's spawn and gate (heading -0.6435).
  { id: 'link-stadium', points: [[57, -89], [72.8, -108.4], [86, -126]], width: 6 },
  { id: 'link-lake', points: [[-54, -86], [-71, -108], [-88, -127]], width: 6 },
  { id: 'link-garden', points: [[50, -28], [78, 2], [116, 28], [160, 36]], width: 6 },
  { id: 'link-gym', points: [[-50, -24], [-78, 6], [-120, 22], [-162, 31]], width: 6 },
  // The outer ring, joining the activity places to each other.
  // The north ring calls at the launch complex. The east half keeps the old name: the stadium
  // finds its western approach by it (its last point).
  { id: 'ring-north-west', points: [[-74, -172], [-38, -186], [-25, -204]], width: 6 },
  { id: 'ring-north', points: [[25, -204], [38, -186], [72, -172]], width: 6 },
  { id: 'ring-east', points: [[132, -124], [176, -62], [191, 14]], width: 6 },
  { id: 'ring-south-east', points: [[167, 59], [128, 110], [90, 142], [53, 165]], width: 6 },
  { id: 'ring-south-west', points: [[-61, 165], [-96, 142], [-132, 108], [-170, 54]], width: 6 },
  { id: 'ring-west', points: [[-191, 8], [-178, -62], [-140, -129]], width: 6 },
];

/** Centre of the lander's pad: on the ground (y = 0), inside the launch complex's disc. The ramp comes down to the south. */
export const PAD: PadDef = { x: 0, z: -226 };

/**
 * The moon's challenges, in the order its places used to register them, each exactly as its
 * place declared it (the medal marks were measured there: see the comments at each place).
 */
export const ACTIVITIES: readonly ActivityDef[] = [
  { id: 'stadium.penalties', zone: 'stadium', title: 'Penalty shoot-out', kind: 'score', unit: 'goals', unitOne: 'goal', medals: [5, 4, 3] },
  { id: 'lake.sprint', zone: 'lake', title: '50 m sprint', kind: 'time', medals: [11.5, 13.5, 22], ghost: { course: 1 } },
  { id: 'lake.dive', zone: 'lake', title: 'Long dive', kind: 'score', unit: 'm', decimals: 1, medals: [20.5, 17, 12] },
  { id: 'circuit.lap', zone: 'circuit', title: 'Hot lap', kind: 'time', medals: [30.5, 34, 45], runNoun: 'lap' },
  { id: 'garden.echo', zone: 'garden', title: 'Echo', kind: 'score', unit: 'notes', medals: [6, 5, 4] },
  { id: 'gym.sled', zone: 'gym', title: 'Sled push', kind: 'time', medals: [6.8, 9, 13] },
  { id: 'gym.shuttle', zone: 'gym', title: 'Shuttle run', kind: 'time', medals: [20, 28, 44], ghost: { course: 1 } },
  // Not a run: an untimed collection, reported bug by bug as they are filed (world/zones/bughunt).
  // Listed under Crater Park, where the bug board stands. Gold is every bug there is.
  { id: 'playground.bughunt', zone: 'playground', title: 'Bug hunt', kind: 'score', unit: 'bugs', unitOne: 'bug', medals: [10, 7, 4] },
];

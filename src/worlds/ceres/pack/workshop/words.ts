/**
 * The words of the workshop: one function per card, and the sentences it says.
 *
 * EVERY WORD HERE IS A FACT ABOUT THIS CODE, and every number in it is imported from the code
 * that holds it (the world's data, the contracts, the physics' step, the glow's threshold, the
 * budgets, the kit's rock shapes, the rover's wheels and, for one card, the colliders on the
 * rover's own body), so a number can never go stale: a card is made when its pad is armed,
 * from what the code says then. Nothing is said about the owner that src/content.ts does not
 * say: the gate board IS their own card of the project that this site is. Nothing here is a
 * placeholder, because nothing here is theirs to write.
 *
 * RULES IT KEEPS. No count of worlds is a written number (`WORLD_IDS.length`). A world's own
 * numbers are read through its definition, never copied. Where the code cannot say something
 * (no rover yet, a project the content no longer has) the sentence is left out, not made up.
 */
import { CONFIG, HOME_WORLD, WORLDS, WORLD_IDS, type FieldWorldDef } from '../../../../config';
import type { Project } from '../../../../content';
import { viewBudget } from '../../../../contract/budget';
import { EDGE } from '../../../../contract/edge';
import { STREAM } from '../../../../contract/stream';
import { WORKSHOP, type LeverId } from '../../../../contract/workshop';
import { BEND } from '../../../../render/bend';
import { GLOW } from '../../../../render/bloom';
import type { CardData, GameContext, QualityTier } from '../../../../types';
import { WHEELS } from '../../../../vehicle/tuning';
import { CERES_PLANTS } from '../../../../world/life/plants/worlds/ceres';
import { ROCK_VARIANTS } from '../../../../world/props';
import { COPPER, WORKSHOP_GROUND } from '../layout';
import { LEVERS, RULER, TRIES } from './plan';

const KICKER = 'Workshop';
const TIERS: readonly QualityTier[] = ['high', 'medium', 'low'];
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** Ceres as a field of heights: what four of the cards read their numbers from. */
function ceres(): FieldWorldDef | null {
  const world = WORLDS.ceres;
  return world.surface === 'field' ? world : null;
}

const whole = (value: number): string => Math.round(value).toLocaleString('en-US');
/** A count as the readout and the cards print it: thousands from ten thousand up. */
export const thousands = (value: number): string => (value >= 10_000 ? `${Math.round(value / 1000)}k` : String(Math.round(value)));
const counted = (count: number): string => NUMBERS[count] ?? String(count);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** "a, b and c". */
const listed = (items: readonly string[]): string => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** Which side of the pad the workshop stands on, from where it stands. */
const SIDE = WORKSHOP.at[0] >= 0 ? 'east' : 'west';
/** The one notice that names the place, once per browser. */
export const TELL = `${capital(SIDE)} of the pad: the Workshop shows how this site is built.`;
/** What is said on arrival to a visitor who asked for the workshop from another world. */
export const POINT = `The Workshop is ${SIDE} of the pad: look for the copper mast.`;
/** Why a lever, the dial or the rebuild is refused. (`building`: the stream has cells waiting. `rebuilt`: it has none, and the last rebuild is too fresh for another.) */
export const REFUSED = { run: 'Not during a run.', busy: 'Not now.', glow: 'No glow on this tier.', building: 'The land is still building.', rebuilt: 'The land was rebuilt a moment ago.' } as const;
export const PROMPT = { seed: 'Turn the seed dial', rebuild: 'Release and rebuild', breaker: 'Reset the workshop', read: 'Read the full story', noGlow: 'No glow on this tier' } as const;
export const ALL_BACK = 'Workshop: everything back to normal.';

/**
 * What a lever's pad reads while its part of the warm-up is still being made. No count before
 * there is one to give: until the picture has been walked the pieces to come are not known,
 * and "0 of 1" would stand on the HUD for the whole wait (a pad is shown as it read when the
 * rover came onto it).
 */
export function warmingPrompt(id: LeverId, done: number, total: number): string {
  return id === 'cells' ? `Laying cells ${done} of ${total}` : total <= 1 ? 'Warming' : `Warming ${done} of ${total}`;
}

/** What is said when the rover leaves the yard: what fell there, and what goes on with the rover (the meters, the cells). */
export function leavingNotice(fell: readonly LeverId[], carried: readonly LeverId[]): string {
  if (carried.length === 0) return ALL_BACK;
  return `Workshop: ${listed(fell.map((id) => LEVERS[id].noun))} back to normal. ${capital(listed(carried.map((id) => LEVERS[id].noun)))} stay on: Reset puts them back, or the breaker by the gate.`;
}

/** What "Release and rebuild" says when it has released the world's cells. */
export function rebuildNotice(cells: number): string {
  return `Released ${cells} cells. Rebuilding inside ${STREAM.budget} ms a frame.`;
}

/**
 * What it says once the stream has nothing more waiting: what was released, the cells that
 * stand again round the rover (fewer: what was only being kept behind it is not asked for
 * again) and the frames the stream worked on them. On Ceres that is a frame or two, too quick
 * to watch, so this sentence is how a visitor learns that it happened.
 */
export function rebuiltNotice(released: number, built: number, frames: number): string {
  return `Released ${released} cells; ${built} built again round the rover in ${counted(frames)} ${frames === 1 ? 'frame' : 'frames'}.`;
}

/** The colliders on the rover's own body, named: "one hull and one box". '' where there is no rover to ask. */
function roverShapes(ctx: GameContext): string {
  const body = ctx.rover?.body;
  if (!body) return '';
  const kinds = ctx.rapier.ShapeType;
  const names = new Map<string, number>();
  for (let i = 0; i < body.numColliders(); i++) {
    const type = body.collider(i).shapeType();
    const name =
      type === kinds.ConvexPolyhedron || type === kinds.RoundConvexPolyhedron ? 'hull' : type === kinds.Cuboid || type === kinds.RoundCuboid ? 'box' : type === kinds.Ball ? 'ball' : type === kinds.Capsule ? 'capsule' : 'shape';
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  return listed([...names].map(([name, count]) => `${counted(count)} ${count === 1 ? name : name === 'box' ? 'boxes' : `${name}s`}`));
}

export function wireCard(): CardData {
  const world = ceres();
  const facts: { label: string; value: string }[] = [];
  if (world) facts.push({ label: 'Ground grid', value: `${world.cells} x ${world.cells} cells of ${(world.size / world.cells).toFixed(2)} m (${whole(2 * world.cells * world.cells)} triangles)` });
  facts.push({ label: 'Asset files', value: 'none' });
  return {
    kicker: KICKER,
    title: 'Every triangle',
    body: 'No model file was loaded: every shape here is built in code and merged, so a whole stand is one draw call. Flat ground is drawn with as few triangles as it takes.',
    facts,
    accent: COPPER,
  };
}

/** `inReach`: colliders the lines were last gathered from; negative before they have been. */
export function shapesCard(ctx: GameContext, inReach: number): CardData {
  const shapes = roverShapes(ctx);
  const facts = [{ label: 'Steps', value: `${Math.round(1 / CONFIG.physics.fixedDt)} a second, at most ${CONFIG.physics.maxSubSteps} a frame` }];
  if (inReach >= 0) facts.push({ label: 'Shapes in reach', value: String(inReach) });
  return {
    kicker: KICKER,
    title: 'What the physics sees',
    body: `${shapes ? `The rover is ${shapes}. ` : ''}Its ${counted(WHEELS.length)} wheels are not solid: each is a ray cast down from the chassis. The ground is a height grid, every cell of it.`,
    facts,
    accent: COPPER,
  };
}

export function meterCard(tier: QualityTier): CardData {
  const facts = TIERS.map((each, i) => {
    const budget = viewBudget('ceres', each);
    return i === 0 ? { label: `Budget, ${each}`, value: `${budget.calls} calls, ${thousands(budget.triangles)} triangles` } : { label: capital(each), value: `${budget.calls}, ${thousands(budget.triangles)}` };
  });
  facts.push({ label: 'This tier', value: `${tier} (Graphics is in the pause menu)` });
  return {
    kicker: KICKER,
    title: 'What a frame costs',
    body: 'Draw calls and triangles of the whole frame, every pass, against the budget this world is held to on this graphics tier. The interval between frames is on the scope.',
    facts,
    accent: COPPER,
  };
}

export function bendCard(): CardData {
  const world = ceres();
  const facts: { label: string; value: string }[] = [{ label: 'Ruler', value: `a tick every ${RULER.tick} m, the wide one at the radius` }];
  let body = 'One number, read by every material, draws each point lower the further it lies past the radius. Only the picture bends: the physics and the shadows are flat.';
  if (world) {
    body = `This world is a flat disc of ground ${whole(2 * world.rimEnd)} m across, on a height grid ${whole(world.size)} m square. One number, read by every material, draws each point lower the further it lies past ${whole(world.radius)} m. Only the picture bends: the physics and the shadows are flat.`;
    facts.push({ label: 'With Wireframe', value: `the ${(world.size / world.cells).toFixed(2)} m grid past the radius rolls out flat` });
    if (world.rim.kind === 'curve') facts.push({ label: 'Drop', value: `${world.rim.fall} m at ${EDGE.fallRun} m past the radius` });
  }
  facts.push({ label: 'One uniform', value: `${BEND.length / 4} x 4 numbers` });
  return { kicker: KICKER, title: 'A flat world, bent', body, facts, accent: COPPER };
}

/** `reach`: metres from the world's centre at which the ribbons end. */
export function cellsCard(reach: number): CardData {
  return {
    kicker: KICKER,
    title: 'Built round the rover',
    body: 'Plants, rocks and pebbles are built by square cell as the rover comes near, a few milliseconds a frame, and released behind it.',
    facts: [
      { label: 'Cell', value: `${STREAM.cell} m` },
      { label: 'Budget', value: `${STREAM.budget} ms a frame, ${STREAM.curtainBudget} behind a curtain` },
      { label: 'Solid within', value: `${STREAM.touch} m` },
      { label: 'Reach by tier', value: STREAM.reach.join(', ') },
      { label: 'Ribbons', value: `out to ${whole(reach)} m (past it the ground is kept bare)` },
    ],
    accent: COPPER,
  };
}

export function rebuildCard(): CardData {
  return {
    kicker: KICKER,
    title: 'Release and rebuild',
    body: `Every cell of this world is released in one frame, as when the rover leaves a world, and built again round the rover: what is solid first, the nearest first, inside ${STREAM.budget} ms a frame.`,
    accent: COPPER,
  };
}

/** `available`: the last frame went through the chain, so there is a glow to stand aside. */
export function glowCard(available: boolean): CardData {
  const facts = [
    { label: 'Edges', value: 'by the chain when on, by the canvas when off' },
    { label: 'Bloom midpoint', value: String(GLOW.threshold) },
    { label: 'On the low tier', value: 'none' },
  ];
  if (!available) facts.push({ label: 'Here', value: 'no glow on this tier: nothing to switch off' });
  return {
    kicker: KICKER,
    title: 'The glow pass',
    body: 'The scene keeps light brighter than white. The brightest parts blur into a halo, then the colour grade cools the shadows and warms the highlights. Switch this off to see the scene without the glow or the grade. The canvas smooths the edges.',
    facts,
    accent: COPPER,
  };
}

/** What the dial has grown; null before anything was. */
export interface SeedFacts {
  seed: number;
  /** Which of the kit's rock shapes, counted from 1. */
  rock: number;
  rockFaces: number;
  plantTriangles: number;
}

export function seedCard(grown: Readonly<SeedFacts> | null): CardData {
  // The species the dial grows, by the name the world's own data gives it.
  const plant = CERES_PLANTS[0]?.name;
  const facts = grown
    ? [
        { label: 'Seed', value: String(grown.seed) },
        { label: 'Rock', value: `${grown.rock} of ${ROCK_VARIANTS}, ${grown.rockFaces} faces` },
        { label: 'Plant', value: `${grown.plantTriangles} triangles` },
      ]
    : [{ label: 'Rock shapes', value: String(ROCK_VARIANTS) }];
  return {
    kicker: KICKER,
    title: 'Grown from a number',
    body: `A rock is a 20-sided solid divided once, each corner pushed in or out by a number made from the seed.${plant ? ` The plant is one of this world's ${plant.toLowerCase()}, grown by the same function as all of them.` : ''}`,
    facts,
    accent: COPPER,
  };
}

/** What is said when the dial is turned: what was grown, counted from what was built. */
export function seedNotice(grown: Readonly<SeedFacts>): string {
  return `Seed ${grown.seed}: rock ${grown.rock} of ${ROCK_VARIANTS}, a plant of ${grown.plantTriangles} triangles.`;
}

/** One frame, in the order the game runs it (src/core/game.ts `frame`, src/render/postfx.ts). */
export function frameCard(ctx: GameContext): CardData {
  const steps = [
    `Background building, ${STREAM.budget} ms a frame`,
    `Physics, ${Math.round(1 / CONFIG.physics.fixedDt)} steps a second, at most ${CONFIG.physics.maxSubSteps} a frame`,
    "Every system's update",
    'The far-cull',
    'The shadow map',
    'The scene, bent in the vertex stage',
    'The glow',
    'The composite',
  ];
  return {
    kicker: KICKER,
    title: 'One frame, in order',
    body: steps.map((step, i) => `${i + 1} ${step}.`).join(' '),
    facts: [{ label: 'Worlds', value: `${WORLD_IDS.length}: ${WORLDS[HOME_WORLD].name} at the start, each other fetched on arrival` }],
    links: projectOf(ctx)?.links,
    accent: COPPER,
  };
}

export function breakerCard(tried: number): CardData {
  return {
    kicker: KICKER,
    title: 'Everything back',
    body: 'Wireframe, shapes, bend and glow go back when you leave the yard. The meters and the cells go with you until Reset, a run or a flight. This puts everything back now.',
    facts: [{ label: 'Tried', value: `${tried} of ${TRIES}` }],
    accent: COPPER,
  };
}

/** The content's own project that this site is; undefined if the content no longer has it. */
export function projectOf(ctx: GameContext): Project | undefined {
  return ctx.content.projects.find((project) => project.id === WORKSHOP.project);
}

/** The gate board: the owner's own card of this project, and the count under it. `count` false: the card alone (the count is then read on the breaker's card). */
export function gateCard(ctx: GameContext, tried: number, count = true): CardData {
  const project = projectOf(ctx);
  const facts = count ? [{ label: 'Tried', value: `${tried} of ${TRIES}` }] : undefined;
  if (!project) return { title: WORKSHOP_GROUND.name, facts, accent: COPPER };
  return { kicker: project.kicker, title: project.title, body: project.summary, tags: project.tags, facts, accent: COPPER };
}

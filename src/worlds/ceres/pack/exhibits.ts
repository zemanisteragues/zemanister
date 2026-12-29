/**
 * The three exhibits that are read: the hall of achievements, why this subject, and teams and
 * leadership.
 *
 * Each is one section of `content.college` stood as boards (`makeCardBoards`): a title board
 * of the exhibit's own and one board per entry, on an arc round the spot a visitor rolls onto
 * as the walk brings them in. Every word of an entry is the content's. A section its owner
 * has not written yet is a PLACEHOLDER and is marked as a chapter is (contract/words.ts): the
 * word leads every card's kicker and tags every board, which is drawn as a card set aside.
 * A board without a link of its own opens the written page at this world's chapter, the
 * application.
 *
 * So that the three tell apart from across the world, each is built round one piece and has
 * its own light:
 *
 *   the hall    plinths under a curved colonnade of salt, its cornice lit gold
 *   why         boards under the title sign ("Applying for …") with a telescope beside them
 *   teams       boards in front of a small dome
 *
 * and two Ushers keep each (ushers.ts). Everything stands inside the exhibit's own ground and
 * draws with the kit's paint, glow and text: the exhibits are built in the background.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { PLACEHOLDER_LABEL } from '../../../config';
import type { Entry, Section } from '../../../content';
import { CHECKLIST } from '../../../contract/checklist';
import type { CardData, GameContext, System } from '../../../types';
import { chapterPrompt, makeCardBoards, type CardBoards } from '../../../world/dress';
import type { Band, Beings, SpotDef } from '../../../world/life';
import { Sculpt, createPropSet, headingTo, kitSeg, lit, makeDome, makeTelescope, painted, type PropSet } from '../../../world/props';
import { EXHIBITS, SALT, SALT_SHADE, ringSpot, spotOf, type Exhibit } from './layout';
import { standUshers, type Footprint } from './ushers';

const WORLD = 'ceres';
/** The reader's spot lies this far short of an exhibit's middle, on the way in; the boards stand on an arc this far beyond it. */
const READER = 4;
const ARC = 7.5;
/** Metres between two boards, and the most of the arc a row of them may take, radians: a longer row stands closer. */
const SPACING = 4.3;
const SPAN = 3.5;
/**
 * More entries than this do not fit an exhibit's ground. The number lives in the reader's
 * checklist's agreement (contract/checklist.ts): what is counted there is what can be stood here.
 */
const MOST = CHECKLIST.shown.entries;
/** The title board stands this far behind the arc (the kit's own measure), and is this wide with its frame. */
const TITLE_BACK = 3.2;
const TITLE_HALF = 2.5;

/** What an exhibit says of itself: the title board's words, and the line over each entry's card. */
interface Head {
  kicker: string;
  title: string;
  body: string;
  /** The exhibit's name as it leads an entry's card. */
  name: string;
}

/** Where the boards of an exhibit came to stand. */
interface Row {
  /** Boards beside the title, and the angle between two of them as seen from the reader's spot. */
  count: number;
  step: number;
}

/** What an exhibit is built round: where it stands, and what else it brought. */
interface Piece {
  /** The round footprints of what was built, for the Ushers to walk round. */
  footprints: Footprint[];
  /** Somewhere beside it to stand and look it over, if there is such a place. */
  tend?: SpotDef;
  dispose?(): void;
}

/** An exhibit that is read. What a test reads of it (`window.__zemanister.systems['ceres:achievements']` and its two neighbours). */
export interface Reading extends System {
  /** Its boards: the cards shown, where each stands and where its pad lies, and the ids of the pads' interactables. */
  readonly boards: CardBoards;
  /** How many Ushers stand by it. */
  readonly ushers: number;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** `kicker`, led by the placeholder's mark where the section is one. */
const marked = (kicker: string, placeholder: boolean): string => (placeholder ? `${PLACEHOLDER_LABEL} · ${kicker}` : kicker);

/**
 * A section as the cards its boards show: the exhibit's own title card first, then one card
 * per entry, its date (as written) beside the exhibit's name and its link if it has one.
 */
function sectionCards(place: Exhibit, head: Head, section: Section<Entry>): CardData[] {
  if (section.items.length > MOST) console.warn(`[zemanister] ${place.site}: there is room for ${MOST} boards; ${section.items.length - MOST} entries are left out`);
  const cards: CardData[] = [{ kicker: marked(head.kicker, section.placeholder), title: head.title, body: head.body, accent: place.accent }];
  for (const entry of section.items.slice(0, MOST)) {
    cards.push({
      kicker: marked(entry.when ? `${head.name} · ${entry.when}` : head.name, section.placeholder),
      title: entry.title,
      body: entry.body,
      ...(entry.link ? { links: [{ label: entry.link.label, href: entry.link.href }] } : {}),
      accent: place.accent,
    });
  }
  return cards;
}

/** A point of an exhibit as the reader sees it: `radius` metres from their spot, `angle` radians to the right of straight on. */
const fromReader = (place: Exhibit, radius: number, angle: number): { x: number; z: number } => ringSpot(place, radius, angle, 0, -READER);

/**
 * One exhibit that is read: its boards, whatever `build` stands round them, and its Ushers.
 * `side` is the side of the title board the piece stands on (1: the reader's right); the
 * Usher who meets arrivals stands on the other side of the way in.
 */
function createReading(
  ctx: GameContext,
  folk: Beings | null,
  place: Exhibit,
  spec: {
    head: Head;
    section: Section<Entry>;
    style: 'board' | 'plinth';
    side: 1 | -1;
    seed: number;
    build(props: PropSet, row: Row): Piece;
  },
): Reading {
  const cards = sectionCards(place, spec.head, spec.section);
  const count = cards.length - 1;
  const spacing = Math.min(SPACING, (SPAN * ARC) / Math.max(1, count));
  const row: Row = { count, step: spacing / ARC };
  const reader = spotOf(place, 0, -READER);
  const boards = makeCardBoards(ctx, cards, {
    at: reader,
    heading: place.heading,
    layout: 'arc',
    radius: ARC,
    spacing,
    style: spec.style,
    accent: place.accent,
    id: place.site,
    placeholder: spec.section.placeholder ? PLACEHOLDER_LABEL : undefined,
    // The page prints the application under this world's chapter: that is where a board without a link leads.
    prompt: chapterPrompt(ctx, WORLD),
    chapter: WORLD,
  });
  const props = createPropSet(ctx, `${place.site}-piece`);
  const piece = spec.build(props, row);

  /* ------------------------------------------------------------ the Ushers */
  const footprints: Footprint[] = [...piece.footprints];
  boards.spots.forEach((spot, i) => footprints.push([spot.x, spot.z, i === 0 ? TITLE_HALF + 0.1 : 1.7]));
  const side = spec.side;
  const spots: SpotDef[] = [];
  // One beside the way in, to meet whoever arrives.
  spots.push({ ...spotOf(place, -side * 3.8, -9.6), kind: 'idle', faceAt: [place.gate.x, place.gate.z] });
  // One between two boards, as an usher stands between two pictures: the gap nearest the middle, away from the piece.
  if (count >= 2) spots.push({ ...fromReader(place, ARC + 0.5, count % 2 === 0 ? 0 : -side * 0.5 * row.step), kind: 'idle', faceAt: [reader.x, reader.z] });
  if (piece.tend) spots.push(piece.tend);
  // One past each end of the row: looking out at the sky on one side, sitting down on the other.
  const end = ((Math.max(1, count) - 1) / 2) * row.step + 2.7 / ARC;
  const out = fromReader(place, ARC + 12, -side * end);
  spots.push({ ...fromReader(place, ARC, -side * end), kind: 'gaze', faceAt: [out.x, out.z] });
  spots.push({ ...fromReader(place, ARC, side * end), kind: 'rest', faceAt: [reader.x, reader.z] });
  // And one by the title board, on the side the piece is not.
  spots.push({ ...fromReader(place, ARC + TITLE_BACK - 0.4, -side * ((TITLE_HALF + 0.9) / (ARC + TITLE_BACK))), kind: 'idle', faceAt: [reader.x, reader.z] });
  let band: Band | null = standUshers(ctx, folk, place, { spots, footprints, seed: spec.seed });

  return {
    boards,
    get ushers() {
      return band ? band.stats.members : 0;
    },
    update(dt, elapsed) {
      boards.update(dt, elapsed);
      props.update(dt, elapsed);
      band?.update(dt, elapsed);
    },
    dispose() {
      band?.dispose();
      band = null;
      piece.dispose?.();
      props.dispose();
      boards.dispose();
    },
  };
}

/* ------------------------------------------------- the hall of achievements */

/** The colonnade: how tall its columns stand, and how far behind the plinths. */
const COLUMN = { height: 5, back: 1.7, radius: 0.31 } as const;

/**
 * A curved colonnade behind the plinths: a column in every gap between two of them and one
 * past each end, none in the middle (the title board is seen through there), a lintel from
 * each to the next and a lit cornice along its inner face. One painted mesh and one lit one.
 */
function buildColonnade(ctx: GameContext, props: PropSet, place: Exhibit, row: Row): Piece {
  const reader = spotOf(place, 0, -READER);
  const stone = new Sculpt();
  const light = new Sculpt();
  const sides = kitSeg(12, 8);
  const ring = ARC + COLUMN.back;
  const bays = Math.max(1, row.count);
  const top = ctx.terrain.heightAt(place.x, place.z) + COLUMN.height;
  const colliders: RAPIER.Collider[] = [];
  const footprints: Footprint[] = [];
  const stood: { x: number; z: number }[] = [];
  for (let i = 0; i <= bays; i++) {
    const angle = (i - bays / 2) * row.step;
    if (Math.abs(angle) < row.step * 0.25) continue;
    const { x, z } = fromReader(place, ring, angle);
    const base = ctx.terrain.heightAt(x, z);
    const shaft = top - base - 0.72;
    stone.push({ p: [x, base, z], r: [0, headingTo(x, z, reader.x, reader.z), 0] });
    stone.box(0.92, 0.22, 0.92, SALT_SHADE, { p: [0, 0.11, 0] });
    stone.box(0.74, 0.14, 0.74, SALT, { p: [0, 0.29, 0] });
    stone.cyl(COLUMN.radius * 0.82, COLUMN.radius, shaft, sides, SALT, { p: [0, 0.36 + shaft / 2, 0] });
    stone.box(0.68, 0.14, 0.68, SALT, { p: [0, top - base - 0.29, 0] });
    stone.box(0.88, 0.22, 0.88, SALT_SHADE, { p: [0, top - base - 0.11, 0] });
    stone.pop();
    colliders.push(ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder((top - base) / 2, 0.42), { position: { x, y: base + (top - base) / 2, z } }));
    footprints.push([x, z, 0.65]);
    stood.push({ x, z });
  }
  // The lintels, each a little longer than its bay so that two meet over a column; the cornice is a line of light on the side the reader sees.
  for (let i = 0; i + 1 < stood.length; i++) {
    const a = stood[i];
    const b = stood[i + 1];
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
    const inward = Math.hypot(reader.x - mx, reader.z - mz) || 1;
    const nx = (reader.x - mx) / inward;
    const nz = (reader.z - mz) / inward;
    stone.box(length + 0.7, 0.44, 0.56, SALT, { p: [mx, top + 0.22, mz], r: [0, yaw, 0] });
    stone.box(length + 0.9, 0.12, 0.7, SALT_SHADE, { p: [mx, top + 0.5, mz], r: [0, yaw, 0] });
    light.box(length + 0.3, 0.07, 0.05, '#ffffff', { p: [mx + nx * 0.3, top + 0.2, mz + nz * 0.3], r: [0, yaw, 0] });
  }
  const stoneGeometry = stone.build();
  const lightGeometry = light.build();
  const columns = painted(stoneGeometry);
  columns.name = 'ceres-hall-colonnade';
  const cornice = lit(lightGeometry, place.accent, 1.5);
  cornice.name = 'ceres-hall-cornice';
  if (stood.length > 0) props.group.add(columns);
  if (stood.length > 1) props.group.add(cornice);
  return {
    footprints,
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      stoneGeometry.dispose();
      lightGeometry.dispose();
    },
  };
}

export function createHall(ctx: GameContext, folk: Beings | null): Reading {
  const place = EXHIBITS.achievements;
  const { college, experience } = ctx.content;
  return createReading(ctx, folk, place, {
    head: { kicker: 'Exhibit', title: 'Hall of achievements', body: 'Drive up to a plinth to read about the work and background.', name: 'Achievements' },
    section: college.achievements.items.length ? college.achievements : {
      placeholder: false,
      items: experience.map(job => ({ title: job.title, body: job.note, when: job.org })),
    },
    style: 'plinth',
    side: 1,
    seed: 6211,
    build: (props, row) => buildColonnade(ctx, props, place, row),
  });
}

/* -------------------------------------------------------- why this subject */

/**
 * A place beside an exhibit's title board for what it is built round: outside the arc of the
 * boards with a metre to spare behind their feet, and far enough round from the title to
 * clear it. `radius` is the footprint of the thing.
 */
function besideTitle(place: Exhibit, side: 1 | -1, radius: number): { x: number; z: number; tend: SpotDef } {
  const ring = ARC + 1.6 + radius;
  const angle = side * 0.6;
  const at = fromReader(place, ring, angle);
  // Whoever looks it over stands on its far side from the title, clear of the boards.
  const tend = fromReader(place, ring, angle + side * ((radius + 0.9) / ring));
  return { ...at, tend: { ...tend, kind: 'tend', faceAt: [at.x, at.z] } };
}

export function createWhy(ctx: GameContext, folk: Beings | null): Reading {
  const place = EXHIBITS.why;
  const college = ctx.content.college;
  return createReading(ctx, folk, place, {
    head: college.why.items.length && college.programme
      ? { kicker: 'Why this subject', title: `Applying for ${college.programme}`, body: 'Drive up to a board to read why.', name: 'Why this subject' }
      : { kicker: 'Exhibit', title: 'Engineering in practice', body: 'Explore the tools behind the projects.', name: 'Skills' },
    section: college.why.items.length ? college.why : {
      placeholder: false,
      items: ctx.content.skills.flatMap(skill => skill.example ? [{ title: skill.title, body: skill.example }] : []),
    },
    style: 'board',
    side: 1,
    seed: 6311,
    build(props) {
      // A telescope beside the boards, turning slowly after something only it can see.
      const at = besideTitle(place, 1, 2.2);
      props.place(makeTelescope({ length: 3.4, aperture: 0.9, color: place.accent }), { x: at.x, z: at.z, heading: place.heading });
      return { footprints: [[at.x, at.z, 1.8]], tend: at.tend };
    },
  });
}

/* ---------------------------------------------------- teams and leadership */

export function createTeams(ctx: GameContext, folk: Beings | null): Reading {
  const place = EXHIBITS.teams;
  const { college, projects } = ctx.content;
  return createReading(ctx, folk, place, {
    head: college.teams.items.length
      ? { kicker: 'Exhibit', title: 'Teams and leadership', body: 'Drive up to a board to read about one.', name: 'Teams and leadership' }
      : { kicker: 'Exhibit', title: 'Tools for teams', body: 'Explore how teams can plan, build and review work.', name: 'Tools for teams' },
    section: college.teams.items.length ? college.teams : {
      placeholder: false,
      items: projects.filter(project => ['platypus', 'relay', 'snake'].includes(project.id))
        .map(project => ({ title: project.title, body: project.summary, link: project.links[0] })),
    },
    style: 'board',
    side: -1,
    seed: 6411,
    build(props) {
      // A small dome behind the boards: somewhere a team would meet. No airlock: its door would open onto the back of a board.
      const at = besideTitle(place, -1, 2.9);
      props.place(makeDome({ radius: 2.6, color: place.accent, door: false }), { x: at.x, z: at.z, heading: headingTo(at.x, at.z, place.gate.x, place.gate.z) });
      return { footprints: [[at.x, at.z, 3.1]], tend: at.tend };
    },
  });
}

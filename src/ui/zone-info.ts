import { ROCKET, WORLDS, WORLD_LIST, type WorldDef, type ZoneDef } from '../config';
import { formatResult } from '../core/activities';
import type { PortfolioContent } from '../content';
import type { ActivitiesApi, Medal, WorldId, ZoneId } from '../types';

function list(items: string[], max: number): string {
  if (items.length <= max) return items.join(', ');
  return `${items.slice(0, max).join(', ')} and ${items.length - max} more`;
}

/** "A, B and C". */
export function sentenceList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** A world's name as it reads in the middle of a sentence: "the Moon", "Mars". */
export function worldInSentence(world: WorldDef): string {
  return world.name.replace(/^The /, 'the ');
}

/** A world's name without its article, for a button: "Moon", "Mars". */
export function worldShortName(world: WorldDef): string {
  return world.name.replace(/^The /, '');
}

/** The worlds a rocket leaves a world's port for: every other one. */
function otherWorlds(id: WorldId): string {
  return sentenceList(WORLD_LIST.filter((world) => world.id !== id).map(worldInSentence));
}

/** One line on what a zone holds, written from the content so it stays true when that changes. */
export function zoneBlurb(id: ZoneId, content: PortfolioContent): string {
  switch (id) {
    case 'landing':
      return 'Where the rover touches down, with tracks leading to every part of the outpost.';
    case 'projects': {
      const count = content.projects.length;
      const titles = list(
        content.projects.map((project) => project.title),
        3,
      );
      return `${count} ${count === 1 ? 'project' : 'projects'}: ${titles}.`;
    }
    case 'about':
      return `${content.owner.name}, ${content.owner.role}: background and experience.`;
    case 'skills':
      return `${list(
        content.skills.map((group) => group.title),
        5,
      )}.`;
    case 'contact':
      return `${list(
        content.contact.map((link) => link.label),
        5,
      )}.`;
    case 'playground':
      return 'Open ground for hops, boosts and knocking things about. No purpose, just fun.';
    case 'stadium':
      return 'A football pitch in low gravity. Take penalties against the keeper drone, or just kick the ball about.';
    case 'lake':
      return 'A flooded crater where the rover floats. Swim a sprint down the lanes against the clock.';
    case 'circuit':
      return 'A dirt race track. Set a lap time, then chase the ghost of your best lap.';
    case 'garden':
      return 'Chimes and tone pads that ring as you drive over them. Play your own tune, or repeat the one the garden plays.';
    case 'gym':
      return 'A workout for the rover: push the sled and run the shuttles against the clock.';
    case 'launch':
      return `Where the rocket to ${otherWorlds('moon')} is put together. Stack its ${ROCKET.stages.length} sections, then drive aboard.`;
    case 'base':
      return `Where the rocket sets down on Mars, and where it waits to fly back to ${otherWorlds('mars')}. Tracks lead out to the canyon, the mesa and the dunes.`;
    case 'canyon':
      return 'A deep cut through the plain. Run its floor from mouth to mouth against the clock.';
    case 'mesa':
      return 'A table of rock with one ramp up. Take a run across the top and leap off the far lip.';
    case 'dunes':
      return 'Rolling sand east of the base. Gather the samples lying among the crests.';
  }
}

/** Where the first word of the subtitle says too little ("To", "Big"). */
const SHORT_LABEL: Partial<Record<ZoneId, string>> = {
  launch: 'Rocket',
  base: 'Base',
  canyon: 'Canyon',
  mesa: 'Mesa',
  dunes: 'Dunes',
};

/** One word for small map labels. */
export function shortLabel(zone: ZoneDef): string {
  return SHORT_LABEL[zone.id] ?? zone.subtitle.split(' ')[0];
}

export interface ZoneGroup {
  id: 'portfolio' | 'activities';
  title: string;
  zones: readonly ZoneDef[];
}

const groupsByWorld = new Map<WorldId, readonly ZoneGroup[]>();

/**
 * A world's places in the families a visitor thinks in: the portfolio itself, and things to do.
 * Where the rocket stands (kind 'port') is something to do, so it sits with the activities: the
 * moon's two groups stay even grids, and Mars, which shows no work, is one group under its name.
 */
export function zoneGroups(world: WorldId): readonly ZoneGroup[] {
  let groups = groupsByWorld.get(world);
  if (!groups) {
    const def = WORLDS[world];
    const portfolio = def.zones.filter((zone) => zone.kind === 'portfolio');
    const rest = def.zones.filter((zone) => zone.kind !== 'portfolio');
    const built: ZoneGroup[] = [];
    if (portfolio.length > 0) built.push({ id: 'portfolio', title: 'Portfolio', zones: portfolio });
    if (rest.length > 0) built.push({ id: 'activities', title: portfolio.length > 0 ? 'Activities' : def.name, zones: rest });
    groups = built;
    groupsByWorld.set(world, groups);
  }
  return groups;
}

export const MEDAL_NAME: Record<Medal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
const MEDAL_RANK: Record<Medal, number> = { gold: 3, silver: 2, bronze: 1 };

export interface ZoneScore {
  /** "1:07.42", "7 goals", or "2 of 3" when the place has several activities. */
  text: string;
  /** What `text` leaves unsaid, for screen readers: " activities played". */
  unsaid: string;
  /** The best medal earned at the place. */
  medal: Medal | null;
}

/** What the visitor has achieved at a place, or null when there is nothing to show yet. */
export function zoneScore(id: ZoneId, activities: ActivitiesApi): ZoneScore | null {
  const defs = activities.defs.filter((def) => def.zone === id);
  let medal: Medal | null = null;
  let played = 0;
  let text = '';
  for (const def of defs) {
    const record = activities.record(def.id);
    if (record.best === null) continue;
    played++;
    text = formatResult(def, record.best);
    if (record.medal && (!medal || MEDAL_RANK[record.medal] > MEDAL_RANK[medal])) medal = record.medal;
  }
  if (played === 0) return null;
  if (defs.length > 1) return { text: `${played} of ${defs.length}`, unsaid: ' activities played', medal };
  return { text, unsaid: '', medal };
}

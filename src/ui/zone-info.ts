/**
 * What the interface says about a place or a world. Every word comes from the world's data
 * (`ZoneDef.blurb` and `short`, `WorldDef.words`) and from the content file, so a new world
 * needs no line here.
 */
import { PLACEHOLDER_LABEL, WORLDS, chapterOf, copyText, type WorldDef, type ZoneDef } from '../config';
import { formatResult } from '../core/activities';
import type { Chapter, PortfolioContent } from '../content';
import type { ActivitiesApi, Medal, WorldId, ZoneId } from '../types';

/** "A, B and C". */
export function sentenceList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** A world's name as it reads in the middle of a sentence: "the Moon", "Mars", "the black hole". */
export function worldInSentence(world: WorldDef): string {
  return world.words.inSentence;
}

/** A world's name for a button: "Moon", "Black hole". */
export function worldShortName(world: WorldDef): string {
  return world.words.short;
}

/** A world with its preposition: "on the Moon", "on Saturn's rings", "at the black hole". */
export function worldWhere(world: WorldDef): string {
  return world.words.where;
}

/** One line on the world itself. */
export function worldTagline(world: WorldDef, content: PortfolioContent): string {
  return copyText(world.words.tagline, content);
}

/**
 * Two lines that read the same, their case, spacing and closing full stop aside. Where a
 * world's line and its chapter's opening are the same words (the black hole's are both the
 * Now headline), a card that would print both prints one.
 */
export function sameLine(a: string, b: string): boolean {
  const plain = (text: string): string => text.trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '').toLowerCase();
  return plain(a) === plain(b);
}

/** A place by name, with its world when that is news: "Touchdown Base on Mars". */
export function placeName(zone: ZoneDef, withWorld: boolean): string {
  return withWorld ? `${zone.name} ${worldWhere(WORLDS[zone.world])}` : zone.name;
}

/** One line on what a zone holds, written from the content so it stays true when that changes. */
export function zoneBlurb(zone: ZoneDef, content: PortfolioContent): string {
  return copyText(zone.blurb, content);
}

/** One word for small map labels. */
export function shortLabel(zone: ZoneDef): string {
  return zone.short ?? zone.subtitle.split(' ')[0];
}

export interface ChapterLine {
  chapter: Chapter;
  title: string;
  /** PLACEHOLDER_LABEL while the owner has not written it; empty once they have. */
  tag: string;
}

/** A world's chapter as the picker and the page view name it. */
export function chapterLine(world: WorldId, content: PortfolioContent): ChapterLine {
  const chapter = chapterOf(content, world);
  return { chapter, title: chapter.title, tag: chapter.placeholder ? PLACEHOLDER_LABEL : '' };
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
 * moon's two groups stay even grids, and a world that shows no work is one group under its name.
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
export const MEDALS: readonly Medal[] = ['gold', 'silver', 'bronze'];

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

export interface WorldScore {
  /** Activities with a result, and activities there are. */
  played: number;
  total: number;
  medals: Record<Medal, number>;
}

/** What the visitor has achieved on a whole world. The activities are found by place, in no set order. */
export function worldScore(world: WorldDef, activities: ActivitiesApi): WorldScore {
  const score: WorldScore = { played: 0, total: 0, medals: { gold: 0, silver: 0, bronze: 0 } };
  for (const def of activities.defs) {
    if (!world.zones.some((zone) => zone.id === def.zone)) continue;
    score.total++;
    const record = activities.record(def.id);
    if (record.best === null) continue;
    score.played++;
    if (record.medal) score.medals[record.medal]++;
  }
  return score;
}

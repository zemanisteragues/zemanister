/**
 * THE READER'S CHECKLIST: what an admissions reader is counted through on Ceres, on the college
 * link (core/college.ts). The agreement between the content, the store (core/checklist.ts),
 * Ceres's pack (which stands the items and watches them being read) and the interface (the
 * HUD's marker, the pause menu's row, the page view's list).
 *
 *  - An ITEM is one card of the application as the content has it: each card of Ceres's
 *    chapter, each entry of `college.why`, `.achievements` and `.teams`, each project. The
 *    count is the content's and is never written by hand.
 *  - A group whose section is a PLACEHOLDER is listed, marked as one, and not counted.
 *  - An item is SEEN when its card has been up for `seconds` without a break (the HUD's card
 *    in the world, the card itself on the page), or when the reader marks it by hand.
 *  - What is kept is the item's MARK: its place and a hash of its words. A card that is
 *    rewritten is one nobody has seen yet.
 * Pure: type imports only. The numbers are reckoned, not driven.
 *
 * DEBUG: none of its own. The store that reads it has one (`window.__zemanister.checklist`),
 * and so has Ceres's watcher (`window.__zemanister.systems['ceres:checklist'].debug`).
 */
import type { PortfolioContent } from '../content';
import type { WorldId } from './ids';

/** The world the application stands on (the world of core/college.ts's COLLEGE_ZONE). */
export const CHECKLIST_WORLD: WorldId = 'ceres';

/** The groups, in reading order (the page view's: the chapter, why, the achievements, the teams, the projects). */
export type ChecklistGroupId = 'chapter' | 'why' | 'achievements' | 'teams' | 'projects';

export const CHECKLIST = {
  /** Words a second a card is read at. Ordinary silent reading is about four: the tick must not come after a brisk reader has gone. */
  rate: 5,
  /**
   * The least and the most a card has to be up, seconds. 2.5: a pad keeps the focus over at most
   * 2.12 times its radius (core/interactions.ts HYSTERESIS 1.12): 4.88 m for a board's 2.3 m
   * (world/dress/boards.ts), 4.66 m for a yard stand's 2.2 m (ceres/pack/yard.ts `reach`, up to
   * six stands; 2.67 m at twelve, where it is 1.26 m). That takes 2.5 s only under 1.95 m/s over
   * a board and 1.87 m/s over a stand (1.07 at twelve): a seventh of the rover's top speed, or
   * less. 20: a hundred words, more than a HUD card shows at once.
   */
  least: 2.5,
  most: 20,
  /** The most items of a group the world has room to stand: boards on an exhibit's arc, stands round the yard. */
  shown: { entries: 8, projects: 12 },
  /** Marks read back from storage, and the longest one: more, or longer, are not ours. */
  kept: 64,
  markChars: 96,
  /** The HUD's marker goes this long after it was last fed, seconds of running game time (the readout's). */
  unfed: 0.5,
  /**
   * The HUD's marker first comes on, and its first line is spoken, this long after its first
   * feed, seconds of running game time: after the rig's opening sweep (core/camera.ts
   * INTRO_SECONDS, 3.2) and after the place banner has come up (ui/index.ts onStart: 1.6 s after
   * the start), which then holds the slot until it goes.
   */
  settle: 3.5,
  /**
   * The pointer is worked out this often, seconds. Its distance is said to `metres` metres to a
   * group's middle and to `near` metres to one pad (on the group's own ground). Its arrow turns
   * in this many steps a turn.
   */
  pointEvery: 0.25,
  metres: 5,
  near: 1,
  turns: 16,
  /** The line on the HUD's card fills in this many steps: the page is written to once a step, never once a frame. */
  lineSteps: 32,
} as const;

export interface ChecklistItem {
  /** `<group>:<index>`: its place in the content. Unique. */
  readonly key: string;
  /** What is kept: `<group>:<index, or the project's id>:<hash of its words>`. */
  readonly mark: string;
  readonly group: ChecklistGroupId;
  readonly index: number;
  /** The card's title, as the content has it. */
  readonly title: string;
  /** How long its card has to be up to count as seen (`readSeconds` of its title and body). */
  readonly seconds: number;
}

export interface ChecklistGroup {
  readonly id: ChecklistGroupId;
  /** Its name in full and in a word: labels of the interface, not the owner's words (the chapter's is its own title). */
  readonly title: string;
  readonly short: string;
  /** Its section is still a placeholder: listed and marked, never counted (but for `?checklist=drafts`). */
  readonly placeholder: boolean;
  readonly items: readonly ChecklistItem[];
}

/** Where a group stands in the world and the colour it is lit in: told by the pack, drawn by the maps. */
export interface ChecklistPlace {
  group: ChecklistGroupId;
  x: number;
  z: number;
  /** The ground it has to itself, metres: the rover is "here" inside it. */
  radius: number;
  color: string;
}

/** Seconds a card of `words` words has to be up. */
export function readSeconds(words: number): number {
  return Math.min(CHECKLIST.most, Math.max(CHECKLIST.least, words / CHECKLIST.rate));
}

/** FNV-1a over the text, as eight hex digits: a mark, not a secret (the function of Mercury's trail store, written once here). */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The words of a text, split on white space. */
function wordsOf(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length;
}

/** One item: `name` is what its mark knows it by (its index, or a project's id), `parts` the words its hash is taken over. */
function itemOf(group: ChecklistGroupId, index: number, name: string, title: string, body: string, parts: readonly string[]): ChecklistItem {
  return {
    key: `${group}:${index}`,
    mark: `${group}:${name}:${hash(parts.join('\n'))}`,
    group,
    index,
    title,
    seconds: readSeconds(wordsOf(title) + wordsOf(body)),
  };
}

/** The three exhibits that are read: the section of `content.college`, its name in full and in a word. */
const SECTIONS: readonly (readonly ['why' | 'achievements' | 'teams', string, string])[] = [
  ['why', 'Why this subject', 'Why'],
  ['achievements', 'Hall of achievements', 'Achievements'],
  ['teams', 'Teams and leadership', 'Teams'],
];

/** The application on Ceres as groups of items, in reading order. A new array on every call; a group with no item is left out. */
export function checklistOf(content: PortfolioContent): ChecklistGroup[] {
  const groups: ChecklistGroup[] = [];
  const add = (id: ChecklistGroupId, title: string, short: string, placeholder: boolean, items: ChecklistItem[]): void => {
    if (items.length > 0) groups.push({ id, title, short, placeholder, items });
  };

  // The chapter: its title and intro first, then each of its cards, as `chapterCards` (contract/words.ts) stands them.
  // Named by its own title, in full and in a word.
  const chapter = content.chapters[CHECKLIST_WORLD];
  if (!chapter.guide) add('chapter', chapter.title, chapter.title, chapter.placeholder, [
    itemOf('chapter', 0, '0', chapter.title, chapter.intro, [chapter.title, chapter.intro, '']),
    ...chapter.cards.map((card, i) => itemOf('chapter', i + 1, String(i + 1), card.title, card.body, [card.title, card.body, card.link?.href ?? ''])),
  ]);

  // Why, the achievements, the teams: as many entries as an exhibit stands, marked as Mercury's trail marks a milestone.
  for (const [id, title, short] of SECTIONS) {
    const section = content.college[id];
    add(
      id,
      title,
      short,
      section.placeholder,
      section.items
        .slice(0, CHECKLIST.shown.entries)
        .map((entry, i) => itemOf(id, i, String(i), entry.title, entry.body, [entry.title, entry.body, entry.when ?? '', entry.link?.href ?? ''])),
    );
  }

  // The projects: marked by the project's own id, as the yard's store keeps them; never a placeholder.
  add(
    'projects',
    'Project yard',
    'Yard',
    false,
    content.projects
      .slice(0, CHECKLIST.shown.projects)
      .map((project, i) =>
        itemOf('projects', i, project.id, project.title, project.summary, [
          project.title,
          project.kicker,
          project.summary,
          project.year,
          ...project.tags,
          ...project.links.map((link) => link.href),
        ]),
      ),
  );

  return groups;
}

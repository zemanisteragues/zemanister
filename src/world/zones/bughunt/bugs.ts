/**
 * The bugs of the hunt, as data: ten classic programming bugs, each with the report that is
 * filed when it is caught.
 *
 * The reports are jokes about programming in general. None of them is about the owner or their
 * projects, and none may become so: nothing here reads the content file.
 *
 * Where each one hides, and the line the bug board gives on where to look, is in plan.ts.
 */
import { PALETTE } from '../../../config';
import type { CardData } from '../../../types';

/**
 * The hunt as an activity: an untimed collection, scored by bugs filed. It is declared with the
 * moon's other challenges (worlds/moon/places.ts), so it shows in the records before a bug is
 * caught; its gold mark there is the number of bugs below.
 */
export const HUNT_ACTIVITY = 'playground.bughunt';

/** A bug at large, and one that is filed: the colours of their lights and of their cards. */
export const WILD = PALETTE.danger;
export const FIXED = PALETTE.accent2;

export interface BugDef {
  /** Kept in the visitor's browser between visits: never rename one. */
  id: string;
  /** What the bug is, as its report is headed. */
  title: string;
  /** The report. */
  story: string;
  /** One line: how it is fixed. */
  fix: string;
  /** One more fact for the card. */
  fact: { label: string; value: string };
}

/** In the order the board lists them: roughly the order a visitor comes across them. */
export const BUGS: readonly BugDef[] = [
  {
    id: 'typo',
    title: 'Typo in a variable name',
    story: 'The total was kept in a variable called "totl". The rest of the code asked for "total", found nothing there, and carried on with nothing for a week.',
    fix: 'Rename it, then let the linter have its say.',
    fact: { label: 'Severity', value: 'Embarrassing' },
  },
  {
    id: 'float',
    title: 'Floating point drift',
    story: 'Somebody added 0.1 to 0.2 and expected 0.3. They got 0.30000000000000004, and the difference has been floating upwards ever since.',
    fix: 'Count in whole cents, and compare with a tolerance.',
    fact: { label: 'Severity', value: 'Small, then not small' },
  },
  {
    id: 'cache',
    title: 'Stale cache',
    story: 'The value changed an hour ago. The cache has not heard, and keeps handing out the old one with complete confidence.',
    fix: 'Invalidate on write, and give every entry an expiry.',
    fact: { label: 'Difficulty', value: 'One of the two hard problems' },
  },
  {
    id: 'loop',
    title: 'Infinite loop',
    story: 'The exit condition was true once, briefly, between two checks. It has been going round ever since, and reports excellent progress.',
    fix: 'Make the exit reachable, and cap the laps to be safe.',
    fact: { label: 'Laps', value: 'Still counting' },
  },
  {
    id: 'timezone',
    title: 'Timezone mix-up',
    story: 'The meeting was at nine. Nine where, nobody wrote down, and half the invitations arrived the day before.',
    fix: 'Store UTC. Convert at the edges and nowhere else.',
    fact: { label: 'Recurs', value: 'Twice a year, worse' },
  },
  {
    id: 'off-by-one',
    title: 'Off-by-one error',
    story: 'The loop counted from one to ten and the list from zero to nine. They missed each other by exactly one, the most common distance in software.',
    fix: 'Start at zero and stop before the length.',
    fact: { label: 'Bugs on the board', value: 'Ten. Or eleven' },
  },
  {
    id: 'my-machine',
    title: 'Works on my machine',
    story: 'It ran perfectly on the machine it was written on. That machine had a setting nobody remembers changing.',
    fix: 'Pin the versions and build it somewhere clean.',
    fact: { label: 'Reproduces', value: 'Everywhere else' },
  },
  {
    id: 'null',
    title: 'Null reference',
    story: 'The code asked for the thing. There was no thing. It went ahead and used it anyway.',
    fix: 'Check that it is there before leaning on it.',
    fact: { label: 'Found in', value: 'A hole where a value should be' },
  },
  {
    id: 'race',
    title: 'Race condition',
    story: 'Two tasks reached for the same value at once. Whichever got there second won, and which one that is changes with every run.',
    fix: 'Take a lock, or stop sharing the value.',
    fact: { label: 'Reproduces', value: 'Only when nobody is watching' },
  },
  {
    id: 'await',
    title: 'Missing await',
    story: 'The function promised an answer later. The caller did not wait, and carried on with the promise itself.',
    fix: 'One word: await.',
    fact: { label: 'Logged as', value: '[object Promise]' },
  },
];

/** A bug by its id. Throws for an id that is no bug: the plan is written against this list. */
export function bugById(id: string): { def: BugDef; index: number } {
  const index = BUGS.findIndex((bug) => bug.id === id);
  if (index < 0) throw new Error(`Unknown bug: ${id}`);
  return { def: BUGS[index], index };
}

/** What the visitor reads beside a bug that is still at large. `beyond`: it cannot be driven into. */
export function wildCard(beyond: boolean): CardData {
  return {
    kicker: 'Unfiled bug',
    title: 'Something here is glitching',
    body: beyond
      ? "A bug, loose from somebody's build and well out of reach of the wheels. File it from here."
      : "A bug, loose from somebody's build. Drive into it, or file it from here.",
    tags: ['Bug hunt'],
    accent: WILD,
  };
}

/**
 * The report a caught bug is filed with. The fix is part of the text, not only a fact: on a
 * small screen a card shows its text alone.
 */
export function reportCard(def: BugDef, index: number): CardData {
  return {
    kicker: `Bug ${index + 1} of ${BUGS.length} · Filed`,
    title: def.title,
    body: `${def.story} Fix: ${def.fix}`,
    facts: [{ label: 'Status', value: 'Fixed' }, def.fact],
    tags: ['Bug report'],
    accent: FIXED,
  };
}

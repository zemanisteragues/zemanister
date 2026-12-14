/**
 * The reader's checklist: which cards of the application an admissions reader has seen.
 *
 * WHAT. On the college link (core/college.ts) Ceres keeps count of the cards of the application
 * that the reader has had in front of them for as long as it takes to read them. What is
 * counted, and for how long a card has to be up, is the agreement in src/contract/checklist.ts.
 * This is the keeper: the list as the content has it, the marks of what was seen, and who is
 * told when that changes.
 *
 * ONE CHECKLIST, READ FROM FOUR SIDES: Ceres's pack (pack/checklist.ts: the watcher that marks a
 * card read on the HUD, and the board), the interface (ui/checklist.ts: the HUD's marker, the
 * pause menu's row, the page view's list and its buttons), the welcome (ui/college.ts) and the
 * debug API. The page view also stands where the 3D world could not start, so nothing here
 * needs a game: `checklist` reads the content and the browser's storage by itself, on first
 * use, so that importing this module touches nothing (the passport's way).
 *
 * WHAT IS KEPT. One entry of the browser's local storage, `zemanister.checklist.v1`, as
 * { "seen": [marks] }. A mark is an item's place and a hash of its words (the contract makes
 * it), so a card that is rewritten is one nobody has seen, and a mark the content no longer
 * holds is dropped at the next write. At most CHECKLIST.kept marks of at most
 * CHECKLIST.markChars characters are read back; the entry is removed when nothing is held.
 * Like a stamp of the passport it is a thing seen, not a result: clearing the records leaves
 * it, and its own "Start over" (the pause menu, the page) is the way to empty it. With storage
 * forbidden or full the count lasts for the visit.
 *
 * WHO SPEAKS. Every change says where it was made (`by`): 'world' for a card read on the HUD,
 * 'page' for the page view's reading head, 'hand' for a button or the debug handle. Only a
 * change made in the world sounds or is spoken in the HUD; the others are said where they were
 * made, by that place's own status line. This module says nothing itself.
 *
 * `?checklist=drafts` (read from the address on first use) counts the placeholders too: a review
 * aid, and the only way to exercise the three read exhibits while their sections are unwritten.
 * A mark made that way is kept like any other and is simply not counted on an ordinary visit.
 *
 * RULES IT KEEPS. No word about the owner is made here: titles are the content's, every other
 * word is a label of the interface. No count is written by hand. `left`, `has`, `counted`,
 * `total`, `seen` allocate nothing (the pointer asks four times a second); what is derived from
 * the marks is worked out again only after a change. A listener that throws is logged and the
 * others are still told.
 *
 * DEBUG: `window.__zemanister.checklist` (`checklistDebug`): `mark(key)`, `forget(key)`,
 * `reset()`, `state()`; and `state().checklist` (`checklistState`). Both work on any visit,
 * whether Ceres is loaded or not.
 */
import { WORLDS } from '../config';
import { CONTENT, type PortfolioContent } from '../content';
import { CHECKLIST, checklistOf, type ChecklistGroup, type ChecklistGroupId, type ChecklistItem } from '../contract/checklist';
import type { WorldId } from '../contract/ids';
import { radioProgress } from '../worlds/jupiter/pack/radio-store';
import { trailProgress } from '../worlds/mercury/pack/trail-store';
import { notesProgress } from '../worlds/saturn/pack/notes-store';

const STORE_KEY = 'zemanister.checklist.v1';
/** The address's `checklist=drafts`: placeholders count too. */
const PARAM = 'checklist';
const DRAFTS = 'drafts';

export interface ChecklistChange {
  kind: 'seen' | 'forgotten' | 'reset';
  /** The item, or null for a reset. */
  key: string | null;
  /**
   * Where the change was made. 'world': a card read on the HUD (Ceres's watcher). 'page': the page
   * view's reading head. 'hand': a button (the page's "Mark as seen" and its undoing, either
   * "Start over") or the debug handle. ONLY 'world' sounds or is spoken in the HUD: the others
   * are said where they were made, by that place's own status line.
   */
  by: 'world' | 'page' | 'hand';
}

export interface Checklist {
  /** The groups as the content has them now (`checklistOf`), made on first use. */
  readonly groups: readonly ChecklistGroup[];
  /** Placeholders are counted too (`?checklist=drafts`). */
  readonly drafts: boolean;
  /** A group's items count. */
  counted(group: ChecklistGroupId): boolean;
  /** Items that count, and how many of them are seen. */
  readonly total: number;
  readonly seen: number;
  /** Something counts and all of it is seen. */
  readonly complete: boolean;
  /** Groups listed as placeholders and not counted. */
  readonly waiting: number;
  has(key: string): boolean;
  /** Items of a group still unseen; 0 for a group that does not count. No allocation: the pointer asks four times a second. */
  left(group: ChecklistGroupId): number;
  item(key: string): ChecklistItem | null;
  /** Mark an item seen. False, and nothing happens, if it is unknown, not counted or seen already. */
  mark(key: string, by: ChecklistChange['by']): boolean;
  /** Take one item's mark away (`by: 'hand'`). */
  forget(key: string): boolean;
  /** Forget everything (`by: 'hand'`). */
  reset(): void;
  /** Called after every change. Returns its removal. */
  onChange(listener: (change: ChecklistChange) => void): () => void;
}

/** The list and the marks, as held for this page. */
interface Book {
  readonly groups: readonly ChecklistGroup[];
  readonly drafts: boolean;
  readonly byKey: ReadonlyMap<string, ChecklistItem>;
  readonly byGroup: ReadonlyMap<ChecklistGroupId, ChecklistGroup>;
  /** Every mark the content holds, counted or not: what a write keeps. */
  readonly current: ReadonlySet<string>;
  /** The marks held. */
  readonly marks: Set<string>;
  /** Items that count, and groups that wait as placeholders. */
  readonly total: number;
  readonly waiting: number;
  /** Worked out again after every change: the counted items seen, and those unseen group by group. */
  seen: number;
  readonly left: Map<ChecklistGroupId, number>;
}

/** The marks the browser kept: at most CHECKLIST.kept of at most CHECKLIST.markChars characters. More, or longer, are not ours. */
function readMarks(): Set<string> {
  const marks = new Set<string>();
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { seen?: unknown } | null) : null;
    if (stored && typeof stored === 'object' && Array.isArray(stored.seen)) {
      for (const mark of stored.seen) {
        if (marks.size >= CHECKLIST.kept) break;
        if (typeof mark === 'string' && mark.length <= CHECKLIST.markChars) marks.add(mark);
      }
    }
  } catch {
    // Private mode or a damaged entry: nothing seen yet.
  }
  return marks;
}

/** Keep the marks. Those the content no longer holds (a card rewritten, a section cut) are dropped here; an empty list takes the entry away. */
function write(book: Book): void {
  for (const mark of book.marks) if (!book.current.has(mark)) book.marks.delete(mark);
  try {
    if (book.marks.size === 0) window.localStorage.removeItem(STORE_KEY);
    else window.localStorage.setItem(STORE_KEY, JSON.stringify({ seen: [...book.marks] }));
  } catch {
    // Nothing to do: the count simply lasts for this visit.
  }
}

const countedIn = (book: Book, group: ChecklistGroup): boolean => book.drafts || !group.placeholder;

/** Count again what the marks say: after a change, never per frame. */
function recount(book: Book): void {
  let seen = 0;
  for (const group of book.groups) {
    let left = 0;
    if (countedIn(book, group)) {
      for (const item of group.items) {
        if (book.marks.has(item.mark)) seen++;
        else left++;
      }
    }
    book.left.set(group.id, left);
  }
  book.seen = seen;
}

function openBook(): Book {
  const groups = checklistOf(CONTENT);
  let drafts = false;
  try {
    drafts = new URLSearchParams(window.location.search).get(PARAM)?.toLowerCase() === DRAFTS;
  } catch {
    // No address to read: an ordinary count.
  }
  const byKey = new Map<string, ChecklistItem>();
  const byGroup = new Map<ChecklistGroupId, ChecklistGroup>();
  const current = new Set<string>();
  let total = 0;
  let waiting = 0;
  for (const group of groups) {
    byGroup.set(group.id, group);
    if (drafts || !group.placeholder) total += group.items.length;
    else waiting++;
    for (const item of group.items) {
      byKey.set(item.key, item);
      current.add(item.mark);
    }
  }
  const book: Book = { groups, drafts, byKey, byGroup, current, marks: readMarks(), total, waiting, seen: 0, left: new Map() };
  recount(book);
  return book;
}

/** Made on first use, so that importing this module touches nothing. */
let held: Book | null = null;
const kept = (): Book => (held ??= openBook());
const listeners = new Set<(change: ChecklistChange) => void>();

function changed(change: ChecklistChange): void {
  recount(kept());
  for (const listener of [...listeners]) {
    try {
      listener(change);
    } catch (err) {
      console.error('[zemanister] a checklist listener threw', err);
    }
  }
}

export const checklist: Checklist = {
  get groups() {
    return kept().groups;
  },
  get drafts() {
    return kept().drafts;
  },
  counted(group) {
    const b = kept();
    const found = b.byGroup.get(group);
    return found !== undefined && countedIn(b, found);
  },
  get total() {
    return kept().total;
  },
  get seen() {
    return kept().seen;
  },
  get complete() {
    const b = kept();
    return b.total > 0 && b.seen >= b.total;
  },
  get waiting() {
    return kept().waiting;
  },
  has(key) {
    const b = kept();
    const item = b.byKey.get(key);
    return item !== undefined && b.marks.has(item.mark);
  },
  left: (group) => kept().left.get(group) ?? 0,
  item: (key) => kept().byKey.get(key) ?? null,
  mark(key, by) {
    const b = kept();
    const item = b.byKey.get(key);
    if (!item || b.marks.has(item.mark)) return false;
    const group = b.byGroup.get(item.group);
    if (!group || !countedIn(b, group)) return false;
    b.marks.add(item.mark);
    write(b);
    changed({ kind: 'seen', key, by });
    return true;
  },
  forget(key) {
    const b = kept();
    const item = b.byKey.get(key);
    if (!item || !b.marks.delete(item.mark)) return false;
    write(b);
    changed({ kind: 'forgotten', key, by: 'hand' });
    return true;
  },
  reset() {
    const b = kept();
    if (b.marks.size === 0) return;
    b.marks.clear();
    write(b);
    changed({ kind: 'reset', key: null, by: 'hand' });
  },
  onChange(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/* ------------------------------------------------------------------ words */

const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five'] as const;

/**
 * The groups that wait as placeholders, as a sentence ("Four parts are still placeholders and
 * are not counted."); '' where none does. A label of the interface, said by the marker's first
 * line, the board and the page's list alike. Allocates: for a change, never per frame.
 */
export function waitingLine(): string {
  const waiting = checklist.waiting;
  if (waiting === 0) return '';
  if (waiting === 1) return 'One part is still a placeholder and is not counted.';
  return `${NUMBER[waiting] ?? String(waiting)} parts are still placeholders and are not counted.`;
}

/**
 * What is left, group by group in reading order ("Hall of achievements 2, Teams and leadership
 * 1"); '' where nothing is. Allocates: for a change, never per frame.
 */
export function leftLine(): string {
  const parts: string[] = [];
  for (const group of checklist.groups) {
    const left = checklist.left(group.id);
    if (left > 0) parts.push(`${group.title} ${left}`);
  }
  return parts.join(', ');
}

/* ------------------------------------------------------------- further out */

/**
 * The parts of the application that stand on other worlds and are written, each with its own
 * keeper's count: Mercury's memory trail, the notes on Saturn's rings, Jupiter's storm radio.
 * None is counted here or pointed at: each is won by playing something and keeps its own
 * marks. They are listed, once Ceres is all seen, by the board, the pause row and the page.
 * (Under `?checklist=drafts` a placeholder counts as written, as everywhere.)
 */
export function furtherOut(content: PortfolioContent): { world: WorldId; title: string; done: number; total: number }[] {
  const college = content.college;
  const drafts = checklist.drafts;
  const out: { world: WorldId; title: string; done: number; total: number }[] = [];
  if ((drafts || !college.milestones.placeholder) && college.milestones.items.length > 0) {
    const trail = trailProgress(content);
    out.push({ world: 'mercury', title: 'Memory trail', done: trail.visited, total: trail.total });
  }
  if ((drafts || !college.notes.placeholder) && college.notes.items.length > 0) {
    const notes = notesProgress(content);
    out.push({ world: 'saturn', title: 'Notes on the rings', done: notes.collected, total: notes.total });
  }
  if ((drafts || !college.tracks.placeholder) && college.tracks.items.length > 0) {
    const radio = radioProgress(content);
    out.push({ world: 'jupiter', title: 'Storm radio', done: radio.tuned, total: radio.total });
  }
  return out;
}

/** `furtherOut` in words, for a board, a row or a list ("Further out: Mercury, Memory trail 2/5; Saturn, Notes on the rings 0/4."); '' where none of it is written. Allocates. */
export function furtherLine(content: PortfolioContent): string {
  const parts = furtherOut(content);
  if (parts.length === 0) return '';
  return `Further out: ${parts.map((part) => `${WORLDS[part.world].words.short}, ${part.title} ${part.done}/${part.total}`).join('; ')}.`;
}

/* ------------------------------------------------------------------ debug */

/** What `state().checklist` reports: right whether Ceres is loaded or not. */
export function checklistState(): { seen: number; total: number; waiting: number; complete: boolean; drafts: boolean; groups: { id: string; seen: number; total: number; counted: boolean }[] } {
  return {
    seen: checklist.seen,
    total: checklist.total,
    waiting: checklist.waiting,
    complete: checklist.complete,
    drafts: checklist.drafts,
    groups: checklist.groups.map((group) => {
      const counted = checklist.counted(group.id);
      return { id: group.id, seen: counted ? group.items.length - checklist.left(group.id) : 0, total: counted ? group.items.length : 0, counted };
    }),
  };
}

/** DEBUG ONLY (`window.__zemanister.checklist`). `mark` marks by hand: silently. */
export const checklistDebug = {
  mark: (key: string): boolean => checklist.mark(key, 'hand'),
  forget: (key: string): boolean => checklist.forget(key),
  reset: (): void => checklist.reset(),
  state: checklistState,
};

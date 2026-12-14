/**
 * What the memory trail remembers between visits: which of its milestones were driven up to.
 *
 * Kept the way the records, the rocket and the unlocked worlds are: one entry of the browser's
 * local storage under the outpost's own prefix, as { read: string[] }. A milestone is known by
 * its mark: its place in the list and a hash of its words, so a stone stays lit for as long as
 * it says what it said, and a milestone that is rewritten (a placeholder that got its text) is
 * one nobody has read yet. Not cleared with the records: like a world landed on, a stone lit
 * is lit for good.
 *
 * Pure: no engine code. The trail's own system reads and writes through it, and the debug API
 * (`state().trail`) reads it for a world whose pack was never loaded.
 */
import type { Entry, PortfolioContent } from '../../../content';

const STORE_KEY = 'zemanister.trail.v1';

/** FNV-1a over the text, as eight hex digits: a mark, not a secret. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The mark of the milestone at `index`. */
export function milestoneMark(index: number, entry: Entry): string {
  return `${index}:${hash([entry.title, entry.body, entry.when ?? '', entry.link?.href ?? ''].join('\n'))}`;
}

/** The marks read so far: read from storage once, then kept here, so a visit with storage blocked still counts. */
let memory: Set<string> | null = null;

function marks(): Set<string> {
  if (memory) return memory;
  memory = new Set();
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { read?: unknown } | null) : null;
    if (stored && Array.isArray(stored.read)) {
      for (const mark of stored.read) if (typeof mark === 'string') memory.add(mark);
    }
  } catch {
    // Storage blocked or a damaged entry: the trail starts dark.
  }
  return memory;
}

function write(): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ read: [...marks()] }));
  } catch {
    // Nothing to do: the stones simply stay lit for this visit.
  }
}

/** Which milestones of the content were read, in the content's order. */
export function milestonesRead(content: PortfolioContent): boolean[] {
  const read = marks();
  return content.college.milestones.items.map((entry, index) => read.has(milestoneMark(index, entry)));
}

/** Remember that the milestone at `index` was read. Marks of milestones the content no longer holds are dropped. */
export function markMilestone(content: PortfolioContent, index: number): void {
  const items = content.college.milestones.items;
  const entry = items[index];
  if (!entry) return;
  const read = marks();
  read.add(milestoneMark(index, entry));
  const current = new Set(items.map((item, i) => milestoneMark(i, item)));
  for (const mark of read) if (!current.has(mark)) read.delete(mark);
  write();
}

/** Forget every milestone (the trail's own `debug.reset`, for checks). */
export function forgetMilestones(): void {
  marks().clear();
  write();
}

/** How much of the trail was read: what `state().trail` reports, loaded or not. */
export function trailProgress(content: PortfolioContent): { visited: number; total: number } {
  const read = milestonesRead(content);
  return { visited: read.filter(Boolean).length, total: read.length };
}

/**
 * What the rings remember between visits: which of the notes were collected.
 *
 * Kept the way the records, the rocket and the unlocked worlds are: one entry of the browser's
 * local storage under the outpost's own prefix, as { collected: string[] }. A note is known by
 * its mark: its place in the list and a hash of its words, so a note stays on the board for as
 * long as it says what it said and is signed as it was, and a note that is rewritten (a
 * placeholder that became someone's own words) floats over the rings again. Not cleared with
 * the records: like a world landed on, a note brought home is home for good.
 *
 * Pure: no engine code. The notes' own system reads and writes through it, and the debug API
 * (`state().notes`) reads it for a world whose pack was never loaded.
 */
import type { PortfolioContent } from '../../../content';

const STORE_KEY = 'zemanister.notes.v1';

/** FNV-1a over the text, as eight hex digits: a mark, not a secret. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The mark of the note at `index`. */
export function noteMark(index: number, note: { from: string; body: string }): string {
  return `${index}:${hash(`${note.from}\n${note.body}`)}`;
}

/** The marks collected so far: read from storage once, then kept here, so a visit with storage blocked still counts. */
let memory: Set<string> | null = null;

function marks(): Set<string> {
  if (memory) return memory;
  memory = new Set();
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { collected?: unknown } | null) : null;
    if (stored && Array.isArray(stored.collected)) {
      for (const mark of stored.collected) if (typeof mark === 'string') memory.add(mark);
    }
  } catch {
    // Storage blocked or a damaged entry: every note is out on the rings.
  }
  return memory;
}

function write(): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ collected: [...marks()] }));
  } catch {
    // Nothing to do: the notes simply stay on the board for this visit.
  }
}

/** Which notes of the content were collected, in the content's order. */
export function notesCollected(content: PortfolioContent): boolean[] {
  const collected = marks();
  return content.college.notes.items.map((note, index) => collected.has(noteMark(index, note)));
}

/** Remember that the note at `index` was collected. Marks of notes the content no longer holds are dropped. */
export function markNote(content: PortfolioContent, index: number): void {
  const items = content.college.notes.items;
  const note = items[index];
  if (!note) return;
  const collected = marks();
  collected.add(noteMark(index, note));
  const current = new Set(items.map((item, i) => noteMark(i, item)));
  for (const mark of collected) if (!current.has(mark)) collected.delete(mark);
  write();
}

/** Forget every note (the notes' own `debug.reset`, for checks). */
export function forgetNotes(): void {
  marks().clear();
  write();
}

/** How many notes were collected: what `state().notes` reports, loaded or not. */
export function notesProgress(content: PortfolioContent): { collected: number; total: number } {
  const collected = notesCollected(content);
  return { collected: collected.filter(Boolean).length, total: collected.length };
}

/**
 * What the loose shelf remembers between visits: how it was left.
 *
 * One entry of the browser's local storage, `zemanister.message.v1`:
 *
 *   { "v": 1, "word": "ZEMANISTER", "solved": false, "states": "012000000000000000000" }
 *
 *   word     the word the shelf was written with, in capitals. If the content's word changes,
 *            what is kept no longer matches and the shelf is whole again.
 *   solved   this browser has seen the word spelled (the window over the shelf stays lit from
 *            then on, also after the books are put back).
 *   states   one character a three, west to east: 0 whole, 1 a dot, 2 a dash.
 *
 * Kept the way the notes on Saturn's rings are (saturn/pack/notes-store.ts): read once, then
 * held in memory, so a visit with storage blocked still keeps the shelf for as long as the
 * page lives; a write that fails is swallowed. Written at every nudge, when the word is
 * spelled and when the books are put back, so a reload (or a phone that dropped the tab) finds
 * the shelf exactly as it was left. NOT cleared with the records: a shelf half written is the
 * visitor's own work, like a stamp.
 *
 * RULES IT KEEPS: an entry is taken whole or not at all (another version, another word, a
 * string of the wrong length or with any other character: the shelf is whole); nothing here
 * can throw; the key begins with "zemanister.".
 *
 * Pure: no engine code. DEBUG: `debug.message.stored` and `.kept` of the tesseract's system
 * read what is held here; `debug.message.reset({ forget: true })` calls `forgetMessage`.
 */

const STORE_KEY = 'zemanister.message.v1';

/** What is kept, as it is held in memory. */
interface Kept {
  word: string;
  solved: boolean;
  states: string;
}

/** Read from storage once; null: nothing is kept (or nothing that could be read). */
let memory: Kept | null = null;
let read = false;

function kept(): Kept | null {
  if (read) return memory;
  read = true;
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { v?: unknown; word?: unknown; solved?: unknown; states?: unknown } | null) : null;
    if (stored && stored.v === 1 && typeof stored.word === 'string' && typeof stored.solved === 'boolean' && typeof stored.states === 'string') {
      memory = { word: stored.word, solved: stored.solved, states: stored.states };
    }
  } catch {
    // Storage blocked or a damaged entry: the shelf is whole.
  }
  return memory;
}

/**
 * How the shelf was left, for the word `word` with `threes` threes: whether the word has been
 * spelled here, and the threes' states. Null unless what is kept is this word's and exactly
 * `threes` characters of 0, 1 and 2.
 */
export function readMessage(word: string, threes: number): { solved: boolean; states: string } | null {
  const held = kept();
  if (!held || held.word !== word || held.states.length !== threes || !/^[012]*$/.test(held.states)) return null;
  return { solved: held.solved, states: held.states };
}

/** Keep the shelf as it now stands. */
export function writeMessage(word: string, solved: boolean, states: string): void {
  memory = { word, solved, states };
  read = true;
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, word, solved, states }));
  } catch {
    // Nothing to do: the shelf lasts the visit.
  }
}

/** Forget the shelf (the message's own `debug.reset({ forget: true })`, for checks). */
export function forgetMessage(): void {
  memory = null;
  read = true;
  try {
    window.localStorage.removeItem(STORE_KEY);
  } catch {
    // Nothing to do.
  }
}

/**
 * What the storm radio remembers between visits: which of its stations are tuned in.
 *
 * A station is one of the owner's favourite tracks, in the order the content lists them
 * (`content.college.tracks`): a title and a name, and a link where they gave one. Nothing of a
 * track is ever played, drawn or quoted.
 *
 * Kept the way the records, the rocket and the unlocked worlds are: one entry of the browser's
 * local storage under the outpost's own prefix, as { tuned: string[] }. A station is known by
 * its mark: its place in the list and a hash of its words, so a station stays tuned in for as
 * long as it is the track it was, and a track that is rewritten (a placeholder that became a
 * favourite) is a station nobody has found yet. Not cleared with the records: like a note
 * brought home from Saturn's rings, a station tuned in is tuned in for good.
 *
 * Pure: no engine code. The radio's own system (radio.ts) reads and writes through it, and
 * the debug API (`state().radio`) reads it for a world whose pack was never loaded.
 */
import type { PortfolioContent } from '../../../content';

export type Track = PortfolioContent['college']['tracks']['items'][number];

const STORE_KEY = 'zemanister.radio.v1';
/** The listening deck has room for this many boards round its middle: a longer list is cut here. */
export const MAX_STATIONS = 12;

/** FNV-1a over the text, as eight hex digits: a mark, not a secret. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The tracks the dial holds, in the content's order. A new array on every call. */
export function radioStations(content: PortfolioContent): Track[] {
  return content.college.tracks.items.slice(0, MAX_STATIONS);
}

/** The mark of the station at `index`. */
export function stationMark(index: number, track: Track): string {
  return `${index}:${hash([track.title, track.by, track.link?.href ?? ''].join('\n'))}`;
}

/** The marks tuned in so far: read from storage once, then kept here, so a visit with storage blocked still counts. */
let memory: Set<string> | null = null;

function marks(): Set<string> {
  if (memory) return memory;
  memory = new Set();
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { tuned?: unknown } | null) : null;
    if (stored && Array.isArray(stored.tuned)) {
      for (const mark of stored.tuned) if (typeof mark === 'string') memory.add(mark);
    }
  } catch {
    // Storage blocked or a damaged entry: every station is still out in the storm.
  }
  return memory;
}

function write(): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ tuned: [...marks()] }));
  } catch {
    // Nothing to do: the stations simply stay tuned in for this visit.
  }
}

/** Which stations of the content are tuned in, in the content's order. */
export function stationsTuned(content: PortfolioContent): boolean[] {
  const tuned = marks();
  return radioStations(content).map((track, index) => tuned.has(stationMark(index, track)));
}

/** Remember that the station at `index` is tuned in. Marks of stations the content no longer holds are dropped. */
export function markStation(content: PortfolioContent, index: number): void {
  const stations = radioStations(content);
  const track = stations[index];
  if (!track) return;
  const tuned = marks();
  tuned.add(stationMark(index, track));
  const current = new Set(stations.map((item, i) => stationMark(i, item)));
  for (const mark of tuned) if (!current.has(mark)) tuned.delete(mark);
  write();
}

/** Forget every station (the radio's own `debug.reset`, for checks). */
export function forgetStations(): void {
  marks().clear();
  write();
}

/** How many stations are tuned in: what `state().radio` reports, loaded or not. */
export function radioProgress(content: PortfolioContent): { tuned: number; total: number } {
  const tuned = stationsTuned(content);
  return { tuned: tuned.filter(Boolean).length, total: tuned.length };
}

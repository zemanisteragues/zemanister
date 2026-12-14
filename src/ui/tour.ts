/**
 * The Grand Tour on the page: the strip at the head of the HUD's top-centre column, the panel
 * in the passport dialog and the card at the head of the records.
 *
 * WHAT. Three small pieces that read the one `tour` object (core/tour.ts) and follow its
 * events; none of them knows how a tour is driven.
 *  - THE STRIP (`createTourHud`), one row, for as long as a tour is armed, running or just
 *    finished. Armed: where the clock starts. Running, in every form: a dot, the clock in
 *    tenths, the count, and one cell that says where the race stands: for 8 s after a stop
 *    the gap to the best run at that stop, then the world the tour suggests ("Next: Earth",
 *    "Next: Saturn · wormhole"), which is what tells a phone which world to go for; and where
 *    the rover was put on or by the ring of a world still to tour (a reset, a fall, a recall),
 *    that it has to roll away and then onto it, in place of a "Next" that names the world it
 *    stands on. Where the column is at least 420 px wide, also two rows of pips, one a world in
 *    display order (the visitor's, each in its world's colour once toured, the suggested one
 *    outlined; under them the best run's, filled as the clock passes its stops); and from
 *    560 px, how far off the ring or the best run's ghost is (narrower, the range would
 *    squeeze the cell to a letter or two: styles/tour.css). Done: the time, whether it is a
 *    new best, the medal.
 *  - THE PANEL (`createTourPanel`) in the passport, under the stamps: what the tour is, the
 *    best time and its medal, the marks IN FORCE (they are longer under reduced motion, and it
 *    says so), one button (start, call off, end: the last asks first, in place), what is still
 *    to tour, and a table of the stops of this tour beside the best run's.
 *  - THE CARD (`createTourRecord`) in the records, in the classes of an ordinary record row.
 *
 * WHY THE WORDS. The thing on the ground is "the ring of lights", never "the dial": on Mercury
 * that is the Gnomon's sundial in the visitor's own cards. In the strip's small cell it is
 * "Tour ring", since a bare ring would be Saturn's or the Wheel's.
 *
 * RULES. The strip takes no pointer and no focus; what it has to say to a screen reader goes
 * through the interface's one live region (`announce`): armed, go, every stop, a penalty, a
 * ring to roll away from first, the clock held, the finish, an end. Per frame it compares
 * one whole number of tenths and one count; a text node is written only when its string
 * changes, and every string a frame may write comes from a table made once (the worlds'
 * lines, the counts, the metres; a minute past 59 is made once a minute). A stop, a penalty,
 * a sleeping ring and a finish make their own few strings: they are rare. No count of
 * worlds is written: `WORLD_IDS.length`, strings made at build. Reduced motion: nothing pulses
 * or flashes (`.is-reduced`). Every button is at least 44 px high. No word here is about the
 * owner.
 *
 * DEBUG: none of its own. What a check reads is on the page: `.tour.is-on` and its
 * `data-state`, `.tour-clock`, `.tour-count`, `.tour-cell` (`data-kind`: armed, gap, next,
 * penalty, asleep, held, done, ended), `.tour-mine i.is-on`, `.tour-ghost i.is-on`,
 * `.tour-far`; the panel's `.tp-go`, `.tp-confirm`, `.tp-marks`, `.tp-left`; the card's
 * `.rec-tour .rec-best`.
 */
import './styles/tour.css';
import { PALETTE, WORLD_IDS, WORLD_LIST, worldById, zoneById } from '../config';
import { TOUR } from '../contract/tour';
import { formatResult, medalFor } from '../core/activities';
import type { EventBus } from '../core/events';
import { tour, tourDef } from '../core/tour';
import type { GameEvents, WorldId } from '../types';
import { Disposer, h } from './dom';
import { MEDALS, MEDAL_NAME } from './zone-info';

const N = WORLD_IDS.length;
const INDEX = new Map<WorldId, number>(WORLD_IDS.map((id, index) => [id, index]));
/** Seconds of the tour's clock the gap at a stop has the cell before the suggestion takes it back, and a penalty has it. */
const GAP_SECONDS = 8;
const PENALTY_SECONDS = 4;
/** How long the line that says why a tour ended stays, as the run panel's does. */
const ENDED_MS = 2800;
/** The ring's and the ghost's range are rewritten this often, milliseconds. */
const FAR_MS = 250;
/**
 * How a sleeping ring is woken, in the cell and to a screen reader. True of a rover on the ring
 * and of one beside it (the Moon's ring lies south of the spawn a reset puts the rover on). 29
 * letters: running, the cell is one line with an ellipsis, and a phone's holds 28 to 30.
 * Reckoned, not driven.
 */
const ROLL_OFF = 'Roll away, then onto the ring';
/**
 * Seconds the ring of the rover's world has to have been asleep before that line is trusted: of
 * the tour's clock while it runs (the cell and the live region), of the page's while the tour is
 * only armed and no clock runs (the live region; the armed cell is written at once). Every
 * placement puts the ring asleep, and one made away from it (a ship's arrival, the wormhole's
 * far mouth) wakes in the next fixed step: the strip is written before the tour's own update,
 * and a short frame runs no fixed step, so without this the line would flash, and be spoken,
 * there.
 */
const PUT_SECONDS = 0.25;

const TENTHS: readonly string[] = Array.from({ length: 10 }, (_, i) => String(i));
const TWO_DIGITS: readonly string[] = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES: readonly string[] = Array.from({ length: 60 }, (_, i) => String(i));
const METRES: readonly string[] = Array.from({ length: 1000 }, (_, i) => `${i} m`);
const KILOMETRES: readonly string[] = Array.from({ length: 90 }, (_, i) => `${(1 + i / 10).toFixed(1)} km`);
/** The count as the strip writes it, stops made over worlds there are: made once, for every count there can be. */
const COUNTS: readonly string[] = Array.from({ length: N + 1 }, (_, i) => `${i}/${N}`);
/** The two numbers the panel's sentence says in words, as long as they are these: otherwise in figures. */
const NUMBER_WORDS: Readonly<Record<number, string>> = { 10: 'ten', 45: 'forty-five' };
const inWords = (value: number): string => NUMBER_WORDS[value] ?? String(value);

/** "142 m", "1.2 km": from the tables. */
function rangeText(metres: number): string {
  const whole = Math.max(0, Math.round(metres));
  return whole < 1000 ? METRES[whole] : KILOMETRES[Math.min(KILOMETRES.length - 1, Math.round(whole / 100) - 10)];
}

/** "3:12.4": a clock in tenths, as the strip writes it. */
function tenthsText(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds * 10 + 1e-6));
  const minutes = Math.floor(total / 600);
  return `${minutes}:${TWO_DIGITS[Math.floor(total / 10) % 60]}.${TENTHS[total % 10]}`;
}

/** "+0:07.2" behind, "−0:03.1" ahead. */
function gapText(delta: number): string {
  return `${delta > 0 ? '+' : '−'}${tenthsText(Math.abs(delta))}`;
}

/** "14:00": a medal mark, in whole seconds. */
function markText(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${TWO_DIGITS[whole % 60]}`;
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** "3 minutes 12 seconds"; with `fine`, "9 minutes 42.3 seconds". */
function spokenTime(seconds: number, fine = false): string {
  const total = Math.max(0, fine ? Math.floor(seconds * 10 + 1e-6) / 10 : Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  const tail = fine ? `${rest.toFixed(1)} seconds` : plural(rest, 'second', 'seconds');
  return minutes > 0 ? `${plural(minutes, 'minute', 'minutes')} ${tail}` : tail;
}

/** "7 seconds behind your best". */
function spokenGap(delta: number): string {
  if (Math.round(Math.abs(delta)) === 0) return 'Level with your best';
  return `${spokenTime(Math.abs(delta))} ${delta > 0 ? 'behind' : 'ahead of'} your best`;
}

/** A world as a sentence begins with it: "The Moon", "Mars", "The black hole". */
function sentenceStart(world: WorldId): string {
  const text = worldById(world).words.inSentence;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The marks in force, as the panel and the card print them: "Gold 14:00". */
function markLines(): string[] {
  const marks = tour.marks;
  return MEDALS.map((medal, i) => `${MEDAL_NAME[medal]} ${markText(marks[i])}`);
}

/** The marks are the longer ones of a visit with reduced motion. */
const marksCalm = (): boolean => tour.marks[0] !== TOUR.medals[0];

/* ------------------------------------------------------------------ strip */

export interface TourHud {
  /** The strip; heads the HUD stack. */
  readonly el: HTMLElement;
  /** Once per rendered frame while the game is unpaused. */
  tick(): void;
  dispose(): void;
}

export interface TourHudOptions {
  events: EventBus<GameEvents>;
  announce(text: string): void;
  reducedMotion: boolean;
}

type CellKind = 'armed' | 'gap' | 'next' | 'penalty' | 'asleep' | 'held' | 'done' | 'ended';

export function createTourHud(options: TourHudOptions): TourHud {
  const { events, announce } = options;
  const d = new Disposer();

  /** Every line a frame may write, made once: a world's suggestion flown and through the wormhole, where an armed clock starts, what holds the clock. */
  const nextFlown = new Map<WorldId, string>();
  const nextThrough = new Map<WorldId, string>();
  const armedAt = new Map<WorldId, string>();
  const heldBy = new Map<WorldId, string>();
  for (const world of WORLD_LIST) {
    nextFlown.set(world.id, `Next: ${world.words.short}`);
    nextThrough.set(world.id, `Next: ${world.words.short} · wormhole`);
    armedAt.set(world.id, `the clock starts on the ring of lights at ${zoneById(world.port).name}`);
    heldBy.set(world.id, `Clock held: ${world.words.short} builds`);
  }

  const minutesNode = document.createTextNode('0');
  const secondsNode = document.createTextNode('00');
  const tenthNode = document.createTextNode('0');
  const countNode = document.createTextNode(COUNTS[0]);
  const cellNode = document.createTextNode('');
  const farLabelNode = document.createTextNode('');
  const farValueNode = document.createTextNode('');

  // role="timer" is a live region that stays quiet: readable on demand, never announced per tick.
  const clock = h('span', { class: 'tour-clock', attrs: { role: 'timer', 'aria-label': 'Grand Tour clock' } }, minutesNode, ':', secondsNode, h('span', 'tour-tenth', '.', tenthNode));
  const cell = h('span', 'tour-cell', cellNode);
  const mine: HTMLElement[] = [];
  const theirs: HTMLElement[] = [];
  const mineRow = h('span', 'tour-mine');
  const ghostRow = h('span', 'tour-ghost');
  for (const world of WORLD_LIST) {
    const pip = h('i');
    pip.style.setProperty('--world', world.words.accent);
    mine.push(pip);
    mineRow.append(pip);
    const shade = h('i');
    theirs.push(shade);
    ghostRow.append(shade);
  }
  const strip = h(
    'div',
    'tour-strip glass',
    h('span', { class: 'tour-dot', attrs: { 'aria-hidden': true } }),
    h('span', { class: 'tour-name', text: 'Grand Tour' }),
    clock,
    h('span', 'tour-count', countNode),
    cell,
    h('span', { class: 'tour-pips', attrs: { 'aria-hidden': true } }, mineRow, ghostRow),
    h('span', 'tour-far', farLabelNode, farValueNode),
  );
  const el = h('section', { class: options.reducedMotion ? 'tour is-reduced' : 'tour', attrs: { 'aria-label': 'Grand Tour' } }, strip);

  let endedTimer = 0;
  /** What the strip holds, so that nothing is written twice. */
  let shownTenths = -1;
  let shownMinutes = -1;
  let cellText = '';
  let cellKind: CellKind | '' = '';
  let cellSign = '';
  let ghostShown = 0;
  let nextShown: WorldId | null | undefined;
  let viaShown = '';
  let farLabel = '';
  let farValue = '';
  let farAt = 0;
  /** Armed: the world and the sleep its line was written for. */
  let armedWorld: WorldId | null | undefined;
  let armedAsleep = false;
  /** Armed: when, by the page's clock, the ring was first seen asleep (below 0: it is not), and whether that has been said. */
  let armedPutAt = -1;
  let armedPutSaid = false;
  /** Running: what has the cell until the clock passes `noteUntil` (the gap at a stop, a penalty). */
  let noteKind: CellKind = 'gap';
  let noteText = '';
  let noteSign = 'none';
  let noteUntil = 0;
  /** Running: the clock at which the ring under the rover was first seen asleep on a world still to tour (below 0: it is not), and whether that has been said. */
  let putAt = -1;
  let putSaid = false;
  /** The world whose build holds the clock, as last seen. */
  let heldWorld: WorldId | null = null;
  /** The finish as 'tour:finish' told it, for the line that follows. */
  let doneText = '';
  let doneBest = false;

  const setCell = (kind: CellKind, text: string, sign = 'none'): void => {
    if (text !== cellText) {
      cellText = text;
      cellNode.data = text;
    }
    if (kind !== cellKind) {
      cellKind = kind;
      cell.dataset.kind = kind;
    }
    if (sign !== cellSign) {
      cellSign = sign;
      cell.dataset.sign = sign;
    }
  };

  const showClock = (seconds: number): void => {
    const total = Math.max(0, Math.floor(seconds * 10 + 1e-6));
    if (total === shownTenths) return;
    const minutes = Math.floor(total / 600);
    if (minutes !== shownMinutes) {
      shownMinutes = minutes;
      // Past 59 a minute's figures are made as it comes round: once a minute.
      minutesNode.data = minutes < MINUTES.length ? MINUTES[minutes] : String(minutes);
    }
    const secs = Math.floor(total / 10) % 60;
    if (shownTenths < 0 || secs !== Math.floor(shownTenths / 10) % 60) secondsNode.data = TWO_DIGITS[secs];
    tenthNode.data = TENTHS[total % 10];
    shownTenths = total;
  };

  /** The best run's pips: its first `count` worlds are filled. */
  const showGhost = (count: number): void => {
    const order = tour.best?.order;
    if (count < ghostShown || !order) {
      for (const pip of theirs) pip.classList.remove('is-on');
      ghostShown = 0;
    }
    if (!order) return;
    for (let stop = ghostShown; stop < count && stop < order.length; stop++) theirs[INDEX.get(order[stop]) ?? 0].classList.add('is-on');
    ghostShown = count;
  };

  /** The suggestion: the cell's line and the outlined pip. */
  const showNext = (): void => {
    const next = tour.next;
    const via = tour.via;
    if (next !== nextShown) {
      if (nextShown) mine[INDEX.get(nextShown) ?? 0].classList.remove('is-next');
      if (next) mine[INDEX.get(next) ?? 0].classList.add('is-next');
    }
    nextShown = next;
    viaShown = via;
    setCell('next', next ? ((via === 'wormhole' ? nextThrough : nextFlown).get(next) ?? '') : '');
  };

  const showFar = (): void => {
    const ghost = tour.ghostRange;
    const ring = tour.ringRange;
    const label = ghost >= 0 ? 'Ghost ' : ring >= 0 ? 'Tour ring ' : '';
    const value = ghost >= 0 ? rangeText(ghost) : ring >= 0 ? rangeText(ring) : '';
    if (label !== farLabel) {
      farLabel = label;
      farLabelNode.data = label;
    }
    if (value !== farValue) {
      farValue = value;
      farValueNode.data = value;
    }
  };

  const showArmed = (): void => {
    const world = tour.at;
    const asleep = tour.asleep;
    if (world === armedWorld && asleep === armedAsleep) return;
    armedWorld = world;
    armedAsleep = asleep;
    setCell('armed', asleep ? ROLL_OFF : world ? (armedAt.get(world) ?? '') : '');
  };

  const setState = (state: 'armed' | 'running' | 'done' | 'ended' | 'idle'): void => {
    el.dataset.state = state;
    el.classList.toggle('is-on', state !== 'idle');
  };

  const reset = (): void => {
    for (const pip of mine) pip.classList.remove('is-on', 'is-next');
    for (const pip of theirs) pip.classList.remove('is-on');
    ghostShown = 0;
    nextShown = undefined;
    viaShown = '';
    shownTenths = -1;
    shownMinutes = -1;
    noteUntil = 0;
    putAt = -1;
    putSaid = false;
    heldWorld = null;
    armedWorld = undefined;
    armedPutAt = -1;
    armedPutSaid = false;
    el.classList.remove('is-held', 'is-best');
    countNode.data = COUNTS[0];
    showClock(0);
    farAt = 0;
    showFar();
  };

  d.add(
    events.on('tour:phase', ({ phase, reason }) => {
      window.clearTimeout(endedTimer);
      if (phase === 'armed') {
        reset();
        setState('armed');
        showArmed();
        const world = tour.at;
        if (world) {
          const def = worldById(world);
          announce(
            `Grand Tour armed. Drive onto the ring of lights at the end of the landing lane at ${zoneById(def.port).name}, ${def.words.inSentence}: the clock starts there. Then reach the same ring on every other world, in any order. Quick trips are off while the clock runs.`,
          );
        }
        return;
      }
      if (phase === 'running') {
        reset();
        el.classList.toggle('no-best', tour.best === null);
        setState('running');
        showNext();
        return;
      }
      if (phase === 'done') {
        showClock(tour.time);
        el.classList.remove('is-held');
        el.classList.toggle('is-best', doneBest);
        setCell('done', doneText);
        setState('done');
        return;
      }
      if (!reason) {
        setState('idle');
        return;
      }
      // Why it ended, for as long as the run panel shows why a run ended.
      setCell('ended', `ended: ${reason}`);
      setState('ended');
      announce(`Grand Tour ended: ${reason}.`);
      endedTimer = window.setTimeout(() => setState('idle'), ENDED_MS);
    }),
  );

  d.add(
    events.on('tour:stop', ({ world, count, time, delta }) => {
      countNode.data = COUNTS[count];
      mine[INDEX.get(world) ?? 0].classList.add('is-on');
      // The gap is news for a while; with no best to race, the cell says at once what to go for.
      if (delta !== null && count > 1) {
        noteKind = 'gap';
        noteText = gapText(delta);
        noteSign = delta > 0 ? 'behind' : delta < 0 ? 'ahead' : 'none';
        noteUntil = time + GAP_SECONDS;
        setCell(noteKind, noteText, noteSign);
      } else {
        noteUntil = time;
        showNext();
      }
      // (The last stop is said by the finish, which follows in the same step.)
      if (count >= N) return;
      const next = tour.next;
      const nextSaid = next ? (tour.via === 'wormhole' ? ` Next: ${worldById(next).words.short}, by the wormhole.` : ` Next: ${worldById(next).words.short}.`) : '';
      if (count === 1) {
        announce(`Go. ${sentenceStart(world)} toured, ${count} of ${N}.${nextSaid}`);
        return;
      }
      announce(`${sentenceStart(world)} toured. ${count} of ${N}. ${spokenTime(time)}.${delta === null ? '' : ` ${spokenGap(delta)}.`}${nextSaid}`);
    }),
  );

  d.add(
    events.on('tour:penalty', ({ seconds }) => {
      noteKind = 'penalty';
      noteText = `Reset +${seconds} s`;
      noteSign = 'behind';
      noteUntil = tour.time + PENALTY_SECONDS;
      setCell(noteKind, noteText, noteSign);
      announce(`Reset: ${seconds} seconds added.`);
    }),
  );

  d.add(
    events.on('tour:finish', ({ value, previous, improved, medal }) => {
      const headline = previous === null ? 'First result' : improved ? 'New best' : `${gapText(value - previous)} on your best`;
      doneText = medal ? `${headline} · ${MEDAL_NAME[medal]}` : headline;
      doneBest = improved && (previous !== null || medal !== null);
      const verdict = previous === null ? 'A first result.' : improved ? 'A new best.' : `${spokenGap(value - previous)}.`;
      announce(`Grand Tour finished in ${spokenTime(value, true)}. ${verdict}${medal ? ` ${MEDAL_NAME[medal]} medal.` : ''}`);
    }),
  );

  d.add(() => {
    window.clearTimeout(endedTimer);
    el.remove();
  });

  el.dataset.state = 'idle';

  return {
    el,
    tick() {
      const phase = tour.phase;
      if (phase === 'armed') {
        // A ring that stays asleep has the rover on it or beside it: a screen reader is told what the cell says, once a sleep and once a world, after the armed line. (A placement made away from the ring wakes in the next fixed step and is not spoken of.)
        if (!tour.asleep || tour.at !== armedWorld) {
          armedPutAt = -1;
          armedPutSaid = false;
        }
        showArmed();
        if (!tour.asleep) return;
        if (armedPutAt < 0) armedPutAt = performance.now();
        else if (!armedPutSaid && performance.now() - armedPutAt >= PUT_SECONDS * 1000) {
          armedPutSaid = true;
          announce(`${ROLL_OFF}.`);
        }
        return;
      }
      if (phase !== 'running') return;
      const time = tour.time;
      showClock(time);
      // Put on or by the ring of a world still to tour, the rover has to roll away and then onto it before it counts: said once, and shown once the news of the moment (the penalty) has had the cell.
      const put = tour.asleep && tour.at !== null && !tour.has(tour.at);
      if (!put) {
        putAt = -1;
        putSaid = false;
      } else if (putAt < 0) putAt = time;
      const stuck = put && time - putAt >= PUT_SECONDS;
      if (stuck && !putSaid) {
        putSaid = true;
        announce(`${ROLL_OFF}.`);
      }
      const count = tour.ghostAt(time);
      if (count !== ghostShown) showGhost(count);
      const waiting = tour.waiting;
      if (waiting !== heldWorld) {
        heldWorld = waiting;
        el.classList.toggle('is-held', waiting !== null);
        if (waiting) announce(`Grand Tour: clock held while ${worldById(waiting).words.inSentence} builds.`);
      }
      if (waiting) setCell('held', heldBy.get(waiting) ?? '');
      else if (time < noteUntil) setCell(noteKind, noteText, noteSign);
      else if (stuck) setCell('asleep', ROLL_OFF);
      else if (cellKind !== 'next' || tour.next !== nextShown || tour.via !== viaShown) showNext();
      const now = performance.now();
      if (now - farAt < FAR_MS) return;
      farAt = now;
      showFar();
    },
    dispose() {
      d.dispose();
    },
  };
}

/* ------------------------------------------------------------------ panel */

export interface TourPanel {
  readonly el: HTMLElement;
  /** Show the tour as it stands. */
  refresh(): void;
  /** Put away the "End the tour?" question, if it is being asked. True when it was. */
  cancelAsk(): boolean;
}

export interface TourPanelOptions {
  /** The panel's button: arm, call off, end (the last after the visitor confirmed). */
  onOrder(order: 'arm' | 'disarm' | 'end'): void;
}

/** One row of the table: a stop of this tour beside the best run's stop of the same count. */
interface StopRow {
  mineWorld: HTMLElement;
  mineTime: HTMLElement;
  bestWorld: HTMLElement;
  bestTime: HTMLElement;
  gap: HTMLElement;
}

export function createTourPanel(options: TourPanelOptions): TourPanel {
  const about = h('p', {
    class: 'tp-about',
    text:
      'Every world on one clock. Start on the ring of lights at any landing place, then drive onto the ring on every other world, in any order. ' +
      `Fly there: quick trips are off while the clock runs. Reset costs ${inWords(TOUR.reset)} seconds, ${inWords(TOUR.resetAloft)} in flight. ` +
      'The tour lives in this tab: pause as long as you like, but closing or reloading the page ends it.',
    attrs: { id: 'tour-about' },
  });

  const bestTime = h('span', 'rec-best');
  const bestMedal = h('span', 'medal');
  const bestRuns = h('span', 'tp-runs');
  const bestNone = h('span', { class: 'rec-none', text: 'No tour finished yet' });
  const best = h('p', 'tp-best', h('span', { class: 'tp-label', text: 'Best' }), bestTime, bestMedal, bestRuns, bestNone);
  const marks = h('p', 'tp-marks');
  const left = h('p', 'tp-left');

  const go = h('button', { class: 'btn btn-primary tp-go', attrs: { type: 'button' } });
  const idle = h('div', 'tp-actions', go);
  const keep = h('button', { class: 'btn btn-ghost', text: 'Keep going', attrs: { type: 'button' } });
  const end = h('button', { class: 'btn btn-danger', text: 'End it', attrs: { type: 'button' } });
  const confirm = h(
    'div',
    { class: 'tp-actions tp-confirm', attrs: { role: 'group', 'aria-labelledby': 'tour-ask', hidden: true } },
    h('p', { class: 'tp-ask', text: 'End the tour? Its clock and its stops are lost.', attrs: { id: 'tour-ask' } }),
    keep,
    end,
  );

  const rows: StopRow[] = [];
  const body = h('tbody');
  for (let stop = 0; stop < N; stop++) {
    const row: StopRow = { mineWorld: h('td'), mineTime: h('td', 'tp-num'), bestWorld: h('td'), bestTime: h('td', 'tp-num'), gap: h('td', 'tp-num tp-gap') };
    rows.push(row);
    body.append(h('tr', null, h('th', { text: String(stop + 1), attrs: { scope: 'row' } }), row.mineWorld, row.mineTime, row.bestWorld, row.bestTime, row.gap));
  }
  const column = (text: string): HTMLElement => h('th', { text, attrs: { scope: 'col' } });
  const table = h(
    'table',
    'tp-table',
    h('caption', { class: 'sr-only', text: 'The stops of this tour beside the stops of your best run' }),
    h('thead', null, h('tr', null, column('Stop'), column('This tour'), column('Time'), column('Best run'), column('Time'), column('Gap'))),
    body,
  );
  const scroll = h('div', 'tp-scroll', table);

  const el = h(
    'section',
    { class: 'tp', attrs: { 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-about' } },
    h('h3', { class: 'modal-h', text: 'Grand Tour', attrs: { id: 'tour-title' } }),
    about,
    h('div', 'tp-status', best, marks),
    left,
    idle,
    confirm,
    scroll,
  );
  el.style.setProperty('--zone', PALETTE.accent2);

  const ask = (on: boolean): void => {
    idle.hidden = on;
    confirm.hidden = !on;
  };
  const keepGoing = (): void => {
    ask(false);
    go.focus({ preventScroll: true });
  };

  go.addEventListener('click', () => {
    const phase = tour.phase;
    if (phase === 'armed') {
      options.onOrder('disarm');
      return;
    }
    if (phase !== 'running') {
      // Idle, or a finished tour's result still up: that is put away and the next is armed.
      options.onOrder('arm');
      return;
    }
    ask(true);
    keep.focus({ preventScroll: true });
  });
  keep.addEventListener('click', keepGoing);
  end.addEventListener('click', () => {
    ask(false);
    options.onOrder('end');
    go.focus({ preventScroll: true });
  });

  const refresh = (): void => {
    const phase = tour.phase;
    go.textContent = phase === 'armed' ? 'Call it off' : phase === 'running' ? 'End the tour' : 'Start the Grand Tour';
    // With no system to drive it (the tour was left out) there is nothing to start.
    go.hidden = !tour.live;
    // A question left standing when the dialog was closed some other way than by Escape (its X, the backdrop, "Open map") is not asked again at the next opening: as the records' dialog does.
    ask(false);

    const kept = tour.best;
    const held = kept !== null;
    bestTime.hidden = !held;
    bestRuns.hidden = !held;
    bestNone.hidden = held;
    const medal = held ? medalFor(tourDef(), kept.time) : null;
    bestMedal.hidden = medal === null;
    if (held) {
      bestTime.textContent = formatResult(tourDef(), kept.time);
      bestRuns.textContent = `${plural(tour.runs, 'tour', 'tours')} finished`;
    }
    if (medal) {
      bestMedal.dataset.medal = medal;
      bestMedal.textContent = MEDAL_NAME[medal];
    }
    marks.textContent = `${markLines().join(' · ')}${marksCalm() ? ' (reduced motion)' : ''}`;

    const running = phase === 'running';
    left.hidden = !running;
    if (running) {
      const names = WORLD_LIST.filter((world) => !tour.has(world.id)).map((world) => world.words.short);
      left.textContent = `Still to tour: ${names.join(', ')}`;
    }

    const stops = phase === 'running' || phase === 'done' ? tour.stops : [];
    const splits = tour.splits;
    scroll.hidden = stops.length === 0 && !held;
    for (let stop = 0; stop < N; stop++) {
      const row = rows[stop];
      const made = stop < stops.length;
      row.mineWorld.textContent = made ? worldById(stops[stop]).words.short : '';
      row.mineTime.textContent = made ? tenthsText(splits[stop]) : '';
      row.bestWorld.textContent = held ? worldById(kept.order[stop]).words.short : '';
      row.bestTime.textContent = held ? tenthsText(kept.splits[stop]) : '';
      const delta = made && held && stop > 0 ? splits[stop] - kept.splits[stop] : null;
      row.gap.textContent = delta === null ? '' : gapText(delta);
      row.gap.dataset.sign = delta === null || delta === 0 ? 'none' : delta > 0 ? 'behind' : 'ahead';
    }
  };

  // Its phase, its stops and what is kept of it change while the dialog is open: it follows by itself.
  tour.onChange(refresh);
  refresh();

  return {
    el,
    refresh,
    cancelAsk() {
      if (confirm.hidden) return false;
      keepGoing();
      return true;
    },
  };
}

/* ------------------------------------------------------------------- card */

export interface TourRecord {
  readonly el: HTMLElement;
  /** Show what is kept. True when a best is kept and a system is there to forget it (there is something for "Clear records" to clear). */
  refresh(): boolean;
}

export function createTourRecord(): TourRecord {
  const plays = h('span', 'rec-plays');
  const bestTime = h('span', 'rec-best');
  const bestMedal = h('span', 'medal');
  const result = h('span', 'rec-result', bestMedal, bestTime);
  const none = h('span', { class: 'rec-none', text: 'No result yet' });
  const marks = h('span', 'rec-marks');
  const item = h('li', 'rec', h('span', 'rec-name', h('span', { class: 'rec-title', text: 'Grand Tour' }), plays), result, none, marks);
  const el = h(
    'section',
    { class: 'rec-group rec-tour', attrs: { 'aria-labelledby': 'records-tour' } },
    h(
      'h3',
      { class: 'rec-place', attrs: { id: 'records-tour' } },
      h('i', { class: 'travel-dot', attrs: { 'aria-hidden': true } }),
      h('span', { text: 'Grand Tour' }),
      h('span', { class: 'rec-sub', text: 'Every world, one clock' }),
    ),
    h('ul', { class: 'rec-list', attrs: { 'aria-labelledby': 'records-tour' } }, item),
  );
  el.style.setProperty('--zone', PALETTE.accent2);

  return {
    el,
    refresh() {
      const kept = tour.best;
      const held = kept !== null;
      const runs = tour.runs;
      plays.textContent = runs === 0 ? 'Not finished yet' : plural(runs, 'tour', 'tours');
      result.hidden = !held;
      none.hidden = held;
      const medal = held ? medalFor(tourDef(), kept.time) : null;
      bestMedal.hidden = medal === null;
      if (held) bestTime.textContent = formatResult(tourDef(), kept.time);
      if (medal) {
        bestMedal.dataset.medal = medal;
        bestMedal.textContent = MEDAL_NAME[medal];
      }
      // What each medal takes on this visit. Each mark stays whole when the line wraps.
      const lines = markLines();
      if (marksCalm()) lines.push('(reduced motion)');
      marks.replaceChildren(...lines.map((text) => h('span', { text })));
      // With no system to hear 'activity:records' (the tour was left out, or its factory failed) the best cannot be forgotten from here: it is not counted among what "Clear records" can clear.
      return held && tour.live;
    },
  };
}

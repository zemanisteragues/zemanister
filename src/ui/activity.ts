/**
 * The activity HUD: countdown numerals, the run panel (clock or score, status, splits) and
 * the result. It follows the `activity:*` events and reads `activities.current`; nothing here
 * knows what a particular activity is. A scored run whose definition says how long it lasts
 * (`ActivityDef.limit`) shows the time left, small, beside its score; every other run is as
 * it was.
 *
 * One panel serves every state (countdown, running, result, ended) so it changes in place
 * instead of one box leaving while another arrives. It takes no pointer input and no focus:
 * what it has to say to a screen reader goes through the shared live region.
 */
import { zoneById } from '../config';
import { formatResult } from '../core/activities';
import type { EventBus } from '../core/events';
import type { ActivitiesApi, ActivityDef, ActivityResult, GameEvents } from '../types';
import { Disposer, h } from './dom';
import { MEDAL_NAME } from './zone-info';

export interface ActivityHud {
  /** The run panel; lives in the HUD stack. */
  readonly el: HTMLElement;
  /** Full-screen layer for the countdown numerals. */
  readonly count: HTMLElement;
  /** A countdown or a run is on. */
  readonly active: boolean;
  /** The panel is showing something: a run, a result, or the line after a cancelled run. */
  readonly visible: boolean;
  /** Once per rendered frame while the game is unpaused. */
  tick(): void;
  dispose(): void;
}

export interface ActivityHudOptions {
  activities: ActivitiesApi;
  events: EventBus<GameEvents>;
  reducedMotion: boolean;
  announce(text: string): void;
  /** `active` or `visible` changed. */
  onChange(): void;
  /** What the panel shows for a run ended by going aboard a ship or by the rover lifting off (the reason itself, 'Boarded the rocket', is what eleven activities compare and stays). */
  boarded?(): string;
}

type State = 'idle' | 'countdown' | 'running' | 'result' | 'ended';
/** 'both': the status has the line back, with the split's gap to the best run kept beside it. */
type Line = 'status' | 'split' | 'both' | 'verdict' | 'last';

const RESULT_MS = 7000;
const ENDED_MS = 2800;
const SPLIT_MS = 2400;
/** How long the run before stays in the line when the next one began in the same step (lap after lap). */
const LAST_MS = 5000;
/** A status that ticks every second must not turn into a running commentary. */
const STATUS_ANNOUNCE_GAP_MS = 5000;
/** Units up to this long are taken for symbols ("m", "km") rather than words ("goals"). */
const UNIT_SYMBOL_MAX = 2;
/** A status at least this long may need a second line; shorter ones are not worth measuring. */
const MAYBE_TWO_LINES = 24;
/** Line height of the status, CSS px (see .run-line). */
const STATUS_LINE_PX = 18;
/**
 * Gap between the HUD stack and the top of the numeral, in ems of the numeral: the rim of
 * its halo then just meets the stack (see .count-num).
 */
const COUNT_CLEAR_EM = 0.1;
/** Room the numeral needs under its top edge, in ems: itself and the lower rim of its halo. */
const COUNT_ROOM_EM = 1.1;

const POP_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/** The numbers in a status, a clock time or a decimal as one. */
const NUMBERS = /\d+(?:[.,:]\d+)*/g;

/**
 * A status without its numbers: what it says, apart from what it counts. "Checkpoint 4 / 9"
 * and "Checkpoint 5 / 9" are one wording; "Fin 2 of 8 · clear: go" and "Fin 2 of 8 · GUST"
 * are two.
 */
function wording(text: string): string {
  return text.replace(NUMBERS, '0');
}

const TWO_DIGITS: string[] = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
const MAX_MINUTES = 99;
const MINUTES: string[] = Array.from({ length: MAX_MINUTES + 1 }, (_, i) => String(i));

/** Whole hundredths of a second, within what the clock can show. */
function toCentis(seconds: number): number {
  // The nudge keeps a sum of 60 Hz steps such as 0.999999 from showing as 0.99.
  return Math.min(Math.max(0, Math.floor(seconds * 100 + 1e-6)), MAX_MINUTES * 6000 + 5999);
}

/** "0:07.42": the live clock keeps its minutes so its width never jumps. */
function clockText(seconds: number): string {
  const total = toCentis(seconds);
  return `${MINUTES[Math.floor(total / 6000)]}:${TWO_DIGITS[Math.floor(total / 100) % 60]}.${TWO_DIGITS[total % 100]}`;
}

/** "+0.42" / "−0.31": seconds against the best run. */
function deltaText(delta: number): string {
  const size = Math.abs(delta);
  const body = size >= 60 ? clockText(size) : size.toFixed(2);
  return `${delta > 0 ? '+' : '−'}${body}`;
}

/** How far a result is from the best one, in the activity's own terms. */
function gapText(def: ActivityDef, value: number, best: number): string {
  const gap = Math.abs(value - best);
  if (def.kind === 'score') return `${formatResult(def, gap)} short of your best`;
  return gap < 60 ? `${gap.toFixed(2)} s off your best` : `${formatResult(def, gap)} off your best`;
}

/** Where the number ends and its unit begins in a formatted score ("21.6 m"); -1 when there is no unit. */
function unitAt(text: string): number {
  return text.indexOf(' ');
}

/** "+2" / "−1.4": a score against the best one. */
function scoreDeltaText(def: ActivityDef, delta: number): string {
  const text = formatResult(def, Math.abs(delta));
  const cut = unitAt(text);
  return `${delta > 0 ? '+' : '−'}${cut < 0 ? text : text.slice(0, cut)}`;
}

/** What one go at an activity is called: "lap" where its definition says so, otherwise "run". */
function runNoun(def: ActivityDef): string {
  // Read loosely, so a definition with or without the optional field is equally welcome.
  const noun = (def as { runNoun?: unknown }).runNoun;
  return typeof noun === 'string' && noun.length > 0 ? noun : 'run';
}

/** A first result is only worth celebrating when it earned a medal; later ones when they beat the best. */
function isCelebrated(result: ActivityResult): boolean {
  return result.improved && (result.previous !== null || result.medal !== null);
}

export function createActivityHud(options: ActivityHudOptions): ActivityHud {
  const { activities, events, announce } = options;
  const d = new Disposer();

  /* Run panel */
  const title = h('p', 'run-title');
  const minutesNode = document.createTextNode('0');
  const secondsNode = document.createTextNode('00');
  const centisNode = document.createTextNode('00');
  // role="timer" is a live region that stays quiet: readable on demand, never announced per tick.
  const clock = h(
    'span',
    { class: 'run-clock', attrs: { role: 'timer', 'aria-label': 'Time' } },
    minutesNode,
    ':',
    secondsNode,
    h('span', 'run-cs', '.', centisNode),
  );
  const figureNode = document.createTextNode('0');
  const figure = h('span', 'run-figure', figureNode);
  const unit = h('span', 'run-unit');
  // The time left of a scored run that its place ends on the clock (ActivityDef.limit): whole seconds, beside the figure.
  const leftMinutes = document.createTextNode('0');
  const leftSeconds = document.createTextNode('00');
  const left = h('span', { class: 'run-left', attrs: { role: 'timer', 'aria-label': 'Time left' } }, leftMinutes, ':', leftSeconds);
  const main = h('p', 'run-main', clock, figure, unit, left);

  const status = h('span', 'run-status');
  const splitLabel = h('span', 'split-label');
  const splitTime = h('span', 'split-time');
  const splitDelta = h('span', 'split-delta');
  const split = h('span', 'run-split', splitLabel, splitTime, splitDelta);
  const medal = h('span', 'medal');
  const verdictText = h('span', 'verdict-text');
  const verdictDetail = h('span', 'verdict-detail');
  const verdict = h('span', 'run-verdict', medal, verdictText, verdictDetail);
  // The run before, while the next one is already on the clock.
  const lastMedal = h('span', 'medal');
  const lastLabel = h('span', 'last-label');
  const lastValue = h('span', 'last-value');
  const lastDelta = h('span', 'split-delta');
  const last = h('span', 'run-last', lastMedal, lastLabel, lastValue, lastDelta);
  const line = h('p', 'run-line', status, split, verdict, last);

  const el = h('section', { class: 'run glass', attrs: { 'aria-label': 'Activity' } }, title, main, line);

  /* Countdown numerals */
  const numeral = h('span', 'count-num');
  const count = h('div', { class: 'count', attrs: { 'aria-hidden': true } }, numeral);

  let state: State = 'idle';
  let def: ActivityDef | null = null;
  let hideTimer = 0;
  /** Hands the line back to the status after a split or the last run has had its moment. */
  let lineTimer = 0;
  let pop: Animation | null = null;
  let stackWatch: ResizeObserver | null = null;
  let shownCentis = -1;
  let shownScore = Number.NaN;
  let shownLeft = -1;
  let shownUnit = '';
  let shownStatus: string | null = null;
  let statusSaidAt = -Infinity;
  /** What the line is showing. */
  let lineNow: Line = 'status';
  /**
   * The status a split is holding the line over, and its wording. Null until the first frame
   * after the split: the status its place set in the same step came with it and is no news.
   */
  let underText: string | null = null;
  let underWording = '';
  /** The line has grown to two rows for a long status, and stays so until this run (or chain of runs) is over. */
  let tall = false;
  // The run that ended in this turn of the event loop. A start of the same activity before
  // the turn is over is a chained run (lap after lap): the panel then keeps what just ended
  // readable beside the new clock instead of wiping it.
  let endedDef: ActivityDef | null = null;
  let endedResult: ActivityResult | null = null;
  let endedText = '';
  let endedSaid = '';
  let endedChained = false;
  /** End of the turn in which a run ended: say how it ended, once it is known whether the next has begun. */
  const sayEnded = (): void => {
    if (!endedDef) return;
    announce(endedChained ? `${endedSaid} Next ${runNoun(endedDef)} started.` : endedSaid);
    endedDef = null;
    endedResult = null;
    endedChained = false;
  };

  function setState(next: State): void {
    if (next === state) return;
    state = next;
    el.dataset.state = next;
    el.classList.toggle('is-on', next !== 'idle');
    options.onChange();
  }

  function setLine(next: Line): void {
    lineNow = next;
    el.dataset.line = next;
  }

  function hideLater(ms: number): void {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => setState('idle'), ms);
  }

  function showClock(seconds: number): void {
    const total = toCentis(seconds);
    if (total === shownCentis) return;
    const minutes = Math.floor(total / 6000);
    const secs = Math.floor(total / 100) % 60;
    if (shownCentis < 0 || minutes !== Math.floor(shownCentis / 6000)) minutesNode.data = MINUTES[minutes];
    if (shownCentis < 0 || secs !== Math.floor(shownCentis / 100) % 60) secondsNode.data = TWO_DIGITS[secs];
    centisNode.data = TWO_DIGITS[total % 100];
    shownCentis = total;
  }

  function showUnit(text: string): void {
    if (text === shownUnit) return;
    shownUnit = text;
    unit.textContent = text;
    // A unit symbol keeps its case: "M" is not metres.
    unit.classList.toggle('is-symbol', text.length > 0 && text.length <= UNIT_SYMBOL_MAX);
  }

  /** The big figure and its unit, as `formatResult` writes them: "21.6" and "m", "1" and "goal". */
  function showFigure(of: ActivityDef, value: number): void {
    const text = formatResult(of, value);
    const cut = of.kind === 'score' ? unitAt(text) : -1;
    const digits = cut < 0 ? text : text.slice(0, cut);
    if (digits !== figureNode.data) figureNode.data = digits;
    showUnit(cut < 0 ? '' : text.slice(cut + 1));
  }

  function showScore(score: number): void {
    if (score === shownScore || !def) return;
    shownScore = score;
    showFigure(def, score);
  }

  /** The time left, in whole seconds rounded up: written only when the second changes. */
  function showLeft(seconds: number): void {
    const whole = Math.min(Math.max(0, Math.ceil(seconds - 1e-6)), MAX_MINUTES * 60 + 59);
    if (whole === shownLeft) return;
    shownLeft = whole;
    leftMinutes.data = MINUTES[Math.floor(whole / 60)];
    leftSeconds.data = TWO_DIGITS[whole % 60];
    el.classList.toggle('is-ending', whole <= 10);
  }

  /**
   * The line grows to two rows the first time the status needs them and then stays that
   * tall: one step in a run, not a jump on every change.
   */
  function fitStatus(): void {
    if (tall || status.offsetHeight <= STATUS_LINE_PX * 1.5) return;
    tall = true;
    el.classList.add('is-tall');
  }

  function showStatus(text: string): void {
    if (text === shownStatus) return;
    shownStatus = text;
    status.textContent = text;
    if (text.length >= MAYBE_TWO_LINES) fitStatus();
  }

  /**
   * A split has the line for its moment, whatever a counter does under it. A status that says
   * something new meanwhile (a gust warning, "off the course") is not kept waiting: it takes
   * the line back at once, and the split keeps its gap to the best run beside it.
   */
  function watchSplit(text: string): void {
    if (text === underText) return;
    const now = wording(text);
    const news = underText !== null && now !== underWording;
    underText = text;
    underWording = now;
    if (!news) return;
    if (!splitDelta.textContent) {
      // Nothing to compare with yet: the split has nothing that must stay.
      setLine('status');
      return;
    }
    setLine('both');
    // Beside the split the status has less room than it was measured in.
    fitStatus();
  }

  /**
   * Set the panel up for a run of `next`, from whatever it was showing.
   * @param chained The run follows straight on from the one before: the panel keeps its height.
   */
  function enter(next: ActivityDef, chained = false): void {
    window.clearTimeout(hideTimer);
    window.clearTimeout(lineTimer);
    def = next;
    title.textContent = next.title;
    const { color } = zoneById(next.zone);
    el.style.setProperty('--zone', color);
    count.style.setProperty('--zone', color);
    el.dataset.show = next.kind === 'time' ? 'clock' : 'figure';
    const limit = next.kind === 'score' ? next.limit : undefined;
    if (limit !== undefined && limit > 0) {
      el.dataset.left = 'on';
      shownLeft = -1;
      showLeft(limit);
    } else {
      delete el.dataset.left;
      el.classList.remove('is-ending');
    }
    if (!chained) {
      tall = false;
      el.classList.remove('is-tall', 'is-best');
    }
    shownCentis = -1;
    shownScore = Number.NaN;
    shownStatus = null;
    statusSaidAt = -Infinity;
    showClock(0);
    if (next.kind === 'score') showScore(0);
    else showUnit('');
    setLine('status');
  }

  /** Give the line to something for a while, then back to the status. */
  function holdLine(next: Line, ms: number): void {
    setLine(next);
    window.clearTimeout(lineTimer);
    lineTimer = window.setTimeout(() => {
      if (state === 'running') setLine('status');
    }, ms);
  }

  /** The run that ended as this one began, in the line beside the new clock. */
  function showLast(of: ActivityDef): void {
    const result = endedResult;
    lastMedal.hidden = !result?.medal;
    if (result?.medal) {
      lastMedal.dataset.medal = result.medal;
      lastMedal.textContent = MEDAL_NAME[result.medal];
    }
    let sign = 'none';
    if (!result) {
      lastLabel.textContent = endedText;
      lastValue.textContent = '';
      lastDelta.textContent = '';
      el.classList.remove('is-best');
    } else {
      const { value, previous } = result;
      lastLabel.textContent = previous === null ? 'First result' : result.improved ? 'New best' : `Last ${runNoun(of)}`;
      lastValue.textContent = formatResult(of, value);
      if (previous === null || value === previous) {
        lastDelta.textContent = '';
      } else {
        lastDelta.textContent = of.kind === 'time' ? deltaText(value - previous) : scoreDeltaText(of, value - previous);
        sign = result.improved ? 'faster' : 'slower';
      }
    }
    lastDelta.dataset.sign = sign;
    holdLine('last', LAST_MS);
  }

  /** Lower edge of what the HUD stack (the column this panel heads) is showing, CSS px. */
  function stackBottom(): number {
    let bottom = 0;
    const stack = el.parentElement;
    if (!stack) return bottom;
    const top = stack.getBoundingClientRect().top;
    for (const child of stack.children) {
      if (!(child instanceof HTMLElement)) continue;
      // What is on its way out (a card fading as the countdown begins) is still laid out for
      // a moment: it must not push the first numeral down, only for the second to jump back up.
      const leaving = child.classList.contains('hud-hints') ? child.classList.contains('is-done') : !child.classList.contains('is-on');
      if (leaving) continue;
      const style = getComputedStyle(child);
      if (style.display === 'none' || style.visibility === 'hidden' || style.position === 'fixed') continue;
      // Where it is laid out, not where its entrance animation has it at this instant.
      bottom = Math.max(bottom, top + child.offsetTop + child.offsetHeight);
    }
    return bottom;
  }

  /** Hang the numerals under whatever the stack is showing, as far down as the screen allows. */
  function placeNumeral(): void {
    const em = Number.parseFloat(getComputedStyle(numeral).fontSize);
    const clear = Math.min(stackBottom() + em * COUNT_CLEAR_EM, window.innerHeight - em * COUNT_ROOM_EM);
    count.style.setProperty('--count-clear', `${Math.ceil(clear)}px`);
  }

  function popNumeral(text: string, go: boolean): void {
    numeral.textContent = text;
    numeral.classList.toggle('is-go', go);
    pop?.cancel();
    placeNumeral();
    // The stack may change under a numeral (the panel itself arrives with "GO" when there
    // was no countdown; a notice joins): follow it then, not a second later.
    if (!stackWatch && el.parentElement) {
      stackWatch = new ResizeObserver(() => {
        if (pop?.playState === 'running') placeNumeral();
      });
      stackWatch.observe(el.parentElement);
    }
    // Reduced motion: the numeral fades in place, once a second, with no zoom.
    // The easing sits on the keyframes: given as an option it would warp the whole timeline
    // and cut the hold short.
    const frames: Keyframe[] = options.reducedMotion
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
      : [
          { opacity: 0, transform: go ? 'scale(0.6)' : 'scale(1.5)', easing: POP_EASING },
          { opacity: 1, transform: 'scale(1)', offset: 0.16 },
          { opacity: 1, transform: 'scale(1)', offset: 0.68, easing: 'ease-in' },
          { opacity: 0, transform: go ? 'scale(1.3)' : 'scale(0.9)' },
        ];
    pop = numeral.animate(frames, { duration: go ? 1000 : 940 });
  }

  d.add(
    events.on('activity:countdown', ({ count: left }) => {
      const run = activities.current;
      if (!run) return;
      const chained = left === 0 && run.def === endedDef;
      if (state !== 'countdown' && state !== 'running') {
        enter(run.def, chained);
        if (left > 0) announce(`${run.def.title}. Starting in ${left}.`);
      } else if (run.def !== def) {
        enter(run.def);
      }
      if (left > 0) {
        setState('countdown');
        showStatus(run.status || 'Get ready');
        popNumeral(String(left), false);
      } else if (!chained) {
        // A chained run has its news in the panel (the lap just set); "GO" across the view
        // at every line crossing would only be in the way.
        popNumeral('GO', true);
      }
    }),
  );

  d.add(
    events.on('activity:start', () => {
      const run = activities.current;
      if (!run) return;
      const chained = run.def === endedDef;
      if (run.def !== def || (state !== 'countdown' && state !== 'running')) enter(run.def, chained);
      setState('running');
      showStatus(run.status);
      if (!chained) {
        announce(`${run.def.title}: go.`);
        return;
      }
      showLast(run.def);
      // No "go" of its own: the result is said with the news of the next run in the same
      // sentence, and the new run's first status waits its usual gap.
      endedChained = true;
      statusSaidAt = performance.now();
    }),
  );

  d.add(
    events.on('activity:split', ({ label, time, delta }) => {
      if (state !== 'running') return;
      splitLabel.textContent = label;
      splitTime.textContent = clockText(time);
      splitDelta.textContent = delta === null ? '' : deltaText(delta);
      splitDelta.dataset.sign = delta === null || delta === 0 ? 'none' : delta > 0 ? 'slower' : 'faster';
      holdLine('split', SPLIT_MS);
      underText = null;
      const versus =
        delta === null || delta === 0 ? '' : `, ${Math.abs(delta).toFixed(2)} seconds ${delta > 0 ? 'slower' : 'faster'}`;
      announce(`${label}: ${clockText(time)}${versus}.`);
    }),
  );

  d.add(
    events.on('activity:finish', (result: ActivityResult) => {
      const finished = def && def.id === result.id ? def : activities.defs.find((item) => item.id === result.id);
      if (!finished) return;
      if (finished !== def) enter(finished);
      window.clearTimeout(lineTimer);
      pop?.cancel();

      const value = formatResult(finished, result.value);
      // The result reuses the big figure: a time is shown the way the records list shows it.
      el.dataset.show = 'figure';
      // The result has the figure to itself.
      delete el.dataset.left;
      el.classList.remove('is-ending');
      shownScore = Number.NaN;
      showFigure(finished, result.value);
      // Under a minute a time is a bare number of seconds: say so.
      if (finished.kind === 'time') showUnit(result.value < 60 ? 'sec' : '');

      medal.hidden = !result.medal;
      if (result.medal) {
        medal.dataset.medal = result.medal;
        medal.textContent = MEDAL_NAME[result.medal];
      }
      let headline: string;
      let detail = '';
      if (result.previous === null) {
        headline = 'First result';
      } else if (result.improved) {
        headline = 'New best';
        detail = `was ${formatResult(finished, result.previous)}`;
      } else if (result.value === result.previous) {
        headline = 'Level with your best';
      } else {
        headline = gapText(finished, result.value, result.previous);
        detail = `best ${formatResult(finished, result.previous)}`;
      }
      const celebrated = isCelebrated(result);
      verdictText.textContent = headline;
      verdictText.classList.toggle('is-best', celebrated);
      verdictDetail.textContent = detail;
      el.classList.toggle('is-best', celebrated);

      setLine('verdict');
      setState('result');
      hideLater(RESULT_MS);
      const medalSaid = result.medal ? ` ${MEDAL_NAME[result.medal]} medal.` : '';
      endedDef = finished;
      endedResult = result;
      endedChained = false;
      endedSaid = `${finished.title} finished: ${value}.${medalSaid} ${headline}${detail ? `, ${detail}` : ''}.`;
      queueMicrotask(sayEnded);
    }),
  );

  d.add(
    events.on('activity:cancel', ({ reason, restart }) => {
      if (!def || (state !== 'countdown' && state !== 'running')) return;
      window.clearTimeout(lineTimer);
      pop?.cancel();
      const said = reason === 'Boarded the rocket' && options.boarded ? options.boarded() : reason;
      const text = said ? `Run ended: ${said}` : 'Run ended';
      shownStatus = null;
      showStatus(text);
      setLine('status');
      setState('ended');
      hideLater(ENDED_MS);
      // A restart cancels the old run in the same breath as it starts the new one: the
      // countdown event that follows takes the panel straight back, and says so itself.
      if (restart) return;
      endedDef = def;
      endedResult = null;
      endedChained = false;
      endedText = text;
      endedSaid = `${def.title}. ${text}.`;
      queueMicrotask(sayEnded);
    }),
  );

  d.add(() => {
    window.clearTimeout(hideTimer);
    window.clearTimeout(lineTimer);
    pop?.cancel();
    stackWatch?.disconnect();
    el.remove();
    count.remove();
  });

  el.dataset.state = state;

  return {
    el,
    count,
    get active() {
      return state === 'countdown' || state === 'running';
    },
    get visible() {
      return state !== 'idle';
    },
    tick() {
      if (state !== 'countdown' && state !== 'running') return;
      const run = activities.current;
      if (!run) return;
      const text = run.status || (state === 'countdown' ? 'Get ready' : '');
      if (text !== shownStatus) {
        showStatus(text);
        const now = performance.now();
        if (state === 'running' && text && now - statusSaidAt > STATUS_ANNOUNCE_GAP_MS) {
          statusSaidAt = now;
          announce(text);
        }
      }
      if (state !== 'running') return;
      if (lineNow === 'split') watchSplit(text);
      if (run.def.kind === 'time') showClock(run.time);
      else {
        showScore(run.score);
        const limit = run.def.limit;
        if (limit !== undefined && limit > 0) showLeft(limit - run.time);
      }
    },
    dispose() {
      d.dispose();
    },
  };
}

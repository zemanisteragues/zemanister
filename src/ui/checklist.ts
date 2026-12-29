/**
 * The reader's checklist on the page: the HUD's marker, the pause menu's row, and the page
 * view's list with its buttons and its reading head.
 *
 * WHAT. Three small pieces that read the one `checklist` store (core/checklist.ts) and refresh
 * themselves when it changes; none of them knows how a card comes to be seen in the world
 * (Ceres's pack does: worlds/ceres/pack/checklist.ts). The agreement they all keep is
 * src/contract/checklist.ts.
 *
 *  - THE MARKER (`createChecklistChip`): one line in the place banner's slot, under the
 *    identity chip: the count, the group that still holds something, how far it is and a small
 *    arrow ("Seen 4 of 13 · Hall of achievements · 60 m"); on that group's own ground the tail
 *    and the arrow go to the one card that is left ("3 left · 6 m"). It is FED, not switched:
 *    it shows what the last 'ui:checklist' said and goes CHECKLIST.unfed seconds of running
 *    game time after the last one, so a watcher that stopped cannot leave it on the screen.
 *    It first comes on, and its first line is spoken, CHECKLIST.settle seconds after its first
 *    feed: after the rig's opening sweep and after the banner has taken the slot, so it is
 *    never shown, covered and shown again, and its arrow never swings with the sweep. It
 *    writes two things on the HUD card's own element while one of the checklist's cards is up:
 *    `data-check` (the word READING, then SEEN) and `--check-read` (the line that fills), the
 *    latter in CHECKLIST.lineSteps steps from a table made once. NOTHING is written on the
 *    interface's root. The frame the feed stops, the signs come off the card. It hands the
 *    maps their marks (`setMapMarks`): a ring round a place that still holds something.
 *  - THE ROW (`checklistRow`) in the pause menu, on the college link only: the count as a
 *    status line, "Start over" (pressed twice), and one quiet line of what is left.
 *  - THE PAGE (`createPageChecklist`): under the welcome's words in the Application block, a
 *    list with the count as a status line, a line per group and "Start over"; a small "Mark as
 *    seen" button at the foot of every counted card of the page; and ONE reading head: a card
 *    that has been whole in view (the scroller less the bar that stays at its top; for a card
 *    taller than that, its foot) for its reading time is ticked, one card at a time in the
 *    page's order. It needs no game: this is also the page where the 3D world could not start.
 *
 * WHO SPEAKS. What must be heard goes through the interface's one live region (`announce`),
 * and only for what happened in the WORLD (`by: 'world'`): the marker's first showing, each
 * card read on the HUD, the end. A change made on the page or by a button is said where it was
 * made, by that place's own `role="status"` line: never twice, never over the page. The marker
 * itself is a labelled section that can be read on demand (the direction in words, in place
 * of the arrow); it is not a live region. The word on the card is decoration.
 *
 * RULES IT KEEPS. Nothing is built per feed: the handler compares seven numbers (the world,
 * the stamp, `next`, `here`, `metres`, `turn`, the step of `reading`) and writes to the page
 * only where one differs, every string from a table made once (the steps of the line, "n
 * left", the fives and the single metres, the ways). The count's words are written when the
 * store changes. A turn of the arrow writes one short number, four times a second at the most.
 * No pointer input, no focus and no key on the marker. No word here is about the owner: titles
 * are the content's, the rest are labels. No count is written by hand. Reduced motion: the
 * line on the card does not grow (checklist.css), the word stands. Reckoned, not driven: every
 * size and place in checklist.css.
 *
 * DEBUG: none of its own. What a check reads is on the page: `.check.is-on`,
 * `.check[data-marks]` (times the maps were asked to draw their marks again), `.check-count`,
 * `.check-next`, `.check-left`, `.check-far`, `.check-arrow`; `.card[data-check]` (`reading` |
 * `seen`) and `--check-read` on `.card`; `#set-checklist`, `.setting-check [role=status]`;
 * `.pg-check`, `.pg-check [role=status]`, `.pg-read[aria-pressed]`.
 */
import './styles/checklist.css';
import { PLACEHOLDER_LABEL } from '../config';
import type { PortfolioContent } from '../content';
import { visitPortfolio } from '../core/portfolio';
import { CHECKLIST, CHECKLIST_WORLD, type ChecklistGroup, type ChecklistGroupId, type ChecklistItem } from '../contract/checklist';
import { checklist, furtherLine, leftLine, waitingLine } from '../core/checklist';
import { isCollegeLink } from '../core/college';
import type { GameEvents, WorldId } from '../types';
import { h } from './dom';
import { setMapMarks, type MapMark } from './map';

const NAME = "Reader's checklist";
const START_OVER = 'Start over';
/** How long "Start over" waits for its second press, milliseconds. */
const SURE_MS = 4000;

/** The count in words: "4 of 13 seen", "All 13 seen", with `tail` after it. Allocates: for a change, never per feed. */
function countLine(tail = ''): string {
  const total = checklist.total;
  if (total === 0) return 'Nothing to count yet';
  return checklist.complete ? `All ${total} seen${tail}` : `${checklist.seen} of ${total} seen${tail}`;
}

/**
 * A "Start over" button, pressed twice: the first press asks ("Sure? Start over") for SURE_MS,
 * the second forgets everything. Whoever shows the count beside it says what happened.
 */
function startOver(className: string, describedBy?: string): HTMLButtonElement {
  const label = h('span', { text: START_OVER });
  const button = h('button', { class: className, attrs: { type: 'button', 'aria-describedby': describedBy } }, label);
  let timer = 0;
  let asked = false;
  const rest = (): void => {
    asked = false;
    label.textContent = START_OVER;
  };
  button.addEventListener('click', () => {
    window.clearTimeout(timer);
    if (!asked) {
      asked = true;
      label.textContent = `Sure? ${START_OVER}`;
      timer = window.setTimeout(rest, SURE_MS);
      return;
    }
    rest();
    checklist.reset();
  });
  return button;
}

/* ----------------------------------------------------------------- marker */

export interface ChecklistChip {
  /** The marker; stands right after the place banner, whose slot it shares. */
  readonly el: HTMLElement;
  /** One 'ui:checklist': show what it says. */
  feed(payload: GameEvents['ui:checklist']): void;
  /** Once per rendered frame while the game is unpaused: counts the first seconds, and takes the marker away when nobody feeds it any more. */
  tick(dt: number): void;
  /** Takes `data-check` and `--check-read` off the card, the marks off the map, and the marker out of the page. */
  dispose(): void;
}

export interface ChecklistChipOptions {
  /** The HUD card's element: it carries the word and the line while one of the checklist's cards is read. */
  card: HTMLElement;
  /** The interface's one live region. */
  announce(text: string): void;
  /** A ring on the maps changed (a place was told, a group was finished or begun again): draw them again. */
  onMarks(): void;
}

const LINE = CHECKLIST.lineSteps;
/** `--check-read` at each step of the line: 0, 1/32 … 1. */
const STEPS: readonly string[] = Array.from({ length: LINE + 1 }, (_, i) => String(i / LINE));
/** A group's distance, to the nearest five (61 of them: 0 … 300 m), and a pad's, to the metre (1 … 30). Shown, and said. */
const FAR: readonly string[] = Array.from({ length: 61 }, (_, i) => `${i * CHECKLIST.metres} m`);
const FAR_SAID: readonly string[] = Array.from({ length: 61 }, (_, i) => `${i * CHECKLIST.metres} metres`);
const NEAR: readonly string[] = Array.from({ length: 31 }, (_, i) => `${i} m`);
const NEAR_SAID: readonly string[] = Array.from({ length: 31 }, (_, i) => (i === 1 ? 'the nearest 1 metre' : `the nearest ${i} metres`));
/** Where the arrow points, in words, by sixteenths of a turn clockwise from straight ahead. */
const WAY: readonly string[] = [
  ' straight ahead',
  ' ahead on the right',
  ' ahead on the right',
  ' on the right',
  ' on the right',
  ' on the right',
  ' behind on the right',
  ' behind on the right',
  ' behind',
  ' behind on the left',
  ' behind on the left',
  ' on the left',
  ' on the left',
  ' on the left',
  ' ahead on the left',
  ' ahead on the left',
];
const ALL_SEEN = 'All seen';
/** Said once, when the last card is read in the world. */
const ALL_SAID = 'You have seen every item on the checklist. The ship on the pad takes you to the other worlds.';

/** One part of the marker's line: its element, its text node and what that holds. An empty part is hidden. */
interface Part {
  readonly el: HTMLElement;
  readonly node: Text;
  text: string;
}

function makePart(className: string, hidden = false): Part {
  const node = document.createTextNode('');
  const el = h('span', { class: className, attrs: { 'aria-hidden': hidden ? true : undefined } }, node);
  el.hidden = true;
  return { el, node, text: '' };
}

function put(part: Part, text: string): void {
  if (text === part.text) return;
  if ((text === '') !== (part.text === '')) part.el.hidden = text === '';
  part.text = text;
  part.node.data = text;
}

export function createChecklistChip(options: ChecklistChipOptions): ChecklistChip {
  const card = options.card;
  /** "n left", one for every size a group can be. */
  const most = checklist.groups.reduce((n, group) => Math.max(n, group.items.length), 0);
  const LEFT: readonly string[] = Array.from({ length: most + 1 }, (_, i) => `${i} left`);
  const groups = new Map<ChecklistGroupId, ChecklistGroup>(checklist.groups.map((group) => [group.id, group]));

  const count = makePart('check-count');
  const next = makePart('check-next');
  // The group's name in a word, for a phone held upright (checklist.css shows one of the two).
  const short = makePart('check-short');
  const left = makePart('check-left');
  const far = makePart('check-far', true);
  const arrow = h('span', { class: 'check-arrow', html: '<svg viewBox="0 0 12 12" focusable="false"><path d="M6 1.2 10.2 10 6 8 1.8 10z" fill="currentColor"/></svg>', attrs: { 'aria-hidden': true } });
  arrow.hidden = true;
  // The distance and the direction in words, for whoever reads the marker instead of seeing it.
  const saidNode = document.createTextNode('');
  const wayNode = document.createTextNode('');
  const el = h('section', { class: 'check glass', attrs: { 'aria-label': NAME } }, count.el, next.el, short.el, left.el, far.el, arrow, h('span', 'sr-only', saidNode, wayNode));

  let on = false;
  /** The first showing has been spoken. */
  let greeted = false;
  /** Seconds of running game time since the first feed (the marker is made at it), and since the last. */
  let age = 0;
  let unfed = 0;
  /** A feed came since the last tick. */
  let fed = false;
  /** What the last feed said: the seven numbers. `stale`: the store changed, so the words are due again whatever the numbers say. */
  let world: WorldId | null = null;
  let stamp = -1;
  let nextIndex = -2;
  let here = false;
  let metres = -2;
  let turn = -1;
  let stale = true;
  /** The step the card's line stands at (-1: no card of the checklist is up), and what `data-check` holds. */
  let readStep = -1;
  let cardState: '' | 'reading' | 'seen' = '';
  /** The marks handed to the maps, and whose each is; how often the maps were asked to draw them again. */
  let marks: MapMark[] = [];
  let markGroups: ChecklistGroupId[] = [];
  let asked = 0;
  /** The arrow's turn as it is drawn: it goes the short way round, so it may leave 0 … 15. */
  let spin = 0;
  /** The marker says so on itself while the pointer is on a group's own ground (`data-here`): a phone held upright then drops the name for the tail. */
  let grounded = false;

  const recount = (): void => {
    put(count, checklist.total === 0 ? '' : `Seen ${checklist.seen} of ${checklist.total}`);
  };
  recount();

  const redraw = (): void => {
    asked++;
    el.dataset.marks = String(asked);
    options.onMarks();
  };

  function clearCard(): void {
    if (cardState !== '') delete card.dataset.check;
    if (readStep >= 0) card.style.removeProperty('--check-read');
    cardState = '';
    readStep = -1;
  }

  function show(): void {
    on = true;
    el.classList.add('is-on');
    if (greeted) return;
    greeted = true;
    const waiting = waitingLine();
    options.announce(`${NAME}: ${countLine()}.${waiting ? ` ${waiting}` : ''}`);
  }

  function hide(): void {
    if (!on) return;
    on = false;
    el.classList.remove('is-on');
  }

  /** The marks, made again: a place was told or moved. */
  function remark(payload: GameEvents['ui:checklist']): void {
    if (world !== null && world !== payload.world) setMapMarks(world, null);
    world = payload.world;
    stamp = payload.stamp;
    markGroups = payload.places.map((place) => place.group);
    marks = payload.places.map((place) => ({
      x: place.x,
      z: place.z,
      radius: place.radius,
      color: place.color,
      done: checklist.left(place.group) === 0,
      // The chapter's lies inside its landing place's own disc, under that name: no label of its own.
      label: place.group === 'chapter' ? undefined : groups.get(place.group)?.title,
    }));
    setMapMarks(world, marks);
    redraw();
  }

  /** The name, the tail and the arrow, from what the feed points at. */
  function point(payload: GameEvents['ui:checklist']): void {
    nextIndex = payload.next;
    here = payload.here;
    metres = payload.metres;
    turn = payload.turn;
    stale = false;
    const place = nextIndex >= 0 ? payload.places[nextIndex] : undefined;
    const group = place ? groups.get(place.group) : undefined;
    put(next, group ? group.title : checklist.complete ? ALL_SEEN : '');
    put(short, group ? group.short : checklist.complete ? ALL_SEEN : '');
    put(left, group && here ? LEFT[Math.min(checklist.left(group.id), LEFT.length - 1)] : '');
    const ground = group !== undefined && here;
    if (ground !== grounded) {
      grounded = ground;
      if (ground) el.dataset.here = '';
      else delete el.dataset.here;
    }
    // A distance and its arrow only while there is one to say: not on the very pad, not past the world's edge.
    const pointing = group !== undefined && metres > 0;
    const index = !pointing ? 0 : here ? Math.min(Math.round(metres), NEAR.length - 1) : Math.min(Math.round(metres / CHECKLIST.metres), FAR.length - 1);
    put(far, !pointing ? '' : here ? NEAR[index] : FAR[index]);
    if (arrow.hidden === pointing) arrow.hidden = !pointing;
    const said = !pointing ? '' : here ? NEAR_SAID[index] : FAR_SAID[index];
    if (saidNode.data !== said) saidNode.data = said;
    const way = pointing ? WAY[turn] ?? '' : '';
    if (wayNode.data !== way) wayNode.data = way;
    if (!pointing) return;
    // The short way round from where the arrow stands: across "straight ahead" it must not sweep back through a whole turn.
    const delta = ((((turn - spin) % CHECKLIST.turns) + CHECKLIST.turns + CHECKLIST.turns / 2) % CHECKLIST.turns) - CHECKLIST.turns / 2;
    if (delta === 0) return;
    spin += delta;
    arrow.style.setProperty('--check-turn', String(spin));
  }

  const offChange = checklist.onChange((change) => {
    recount();
    stale = true;
    // A group finished, or begun again: its ring on the maps changes. Not for every card.
    let flipped = false;
    for (let i = 0; i < marks.length; i++) {
      const done = checklist.left(markGroups[i]) === 0;
      if (marks[i].done === done) continue;
      marks[i].done = done;
      flipped = true;
    }
    if (flipped) redraw();
    // Only what happened in the world is spoken here: the page and the buttons have their own status lines.
    if (change.by !== 'world' || change.kind !== 'seen' || change.key === null) return;
    const item = checklist.item(change.key);
    if (item) options.announce(`${item.title}: seen. ${checklist.seen} of ${checklist.total}.`);
    if (checklist.complete) options.announce(ALL_SAID);
  });

  return {
    el,
    feed(payload) {
      fed = true;
      unfed = 0;

      // The card's word and line: on the card itself, and never held back.
      const step = payload.reading < 0 ? -1 : Math.min(LINE, Math.floor(payload.reading * LINE));
      let fell = false;
      if (step !== readStep) {
        if (step < 0) {
          clearCard();
        } else {
          card.style.setProperty('--check-read', STEPS[step]);
          // Another card has come up: the signs come off for this feed, so that its line starts empty and does not sweep back.
          fell = step < readStep && cardState !== '';
          if (fell) {
            delete card.dataset.check;
            cardState = '';
          }
          readStep = step;
        }
      }
      if (step >= 0 && !fell) {
        const state = step >= LINE ? 'seen' : 'reading';
        if (state !== cardState) {
          card.dataset.check = state;
          cardState = state;
        }
      }

      if (payload.world !== world || payload.stamp !== stamp) remark(payload);
      if (stale || payload.next !== nextIndex || payload.here !== here || payload.metres !== metres || payload.turn !== turn) point(payload);
      // Not at the first feed: the opening sweep and the place banner come first (CHECKLIST.settle).
      if (!on && age >= CHECKLIST.settle) show();
    },
    tick(dt) {
      // A frame without a feed: the watcher has stopped, and the card on the HUD may be another's by now.
      if (!fed) clearCard();
      fed = false;
      if (age < CHECKLIST.settle) age += dt;
      if (!on) return;
      unfed += dt;
      if (unfed >= CHECKLIST.unfed) hide();
    },
    dispose() {
      offChange();
      clearCard();
      if (world !== null) setMapMarks(world, null);
      on = false;
      el.remove();
    },
  };
}

/* -------------------------------------------------------------- pause row */

/**
 * The pause menu's row, on the college link (null off it): the name, the count as a status
 * line, "Start over" and one quiet line of what is left. It refreshes itself when the store
 * changes; its status line is what says a reset made here.
 */
export function checklistRow(): HTMLElement | null {
  if (!isCollegeLink()) return null;
  const content = visitPortfolio(new URLSearchParams(window.location.search));
  const count = h('span', { class: 'setting-check-count', attrs: { role: 'status' } });
  const left = h('p', 'setting-check-left');
  const row = h(
    'div',
    'setting setting-check',
    h('span', { class: 'setting-label', text: NAME, attrs: { id: 'set-checklist' } }),
    count,
    startOver('college-copy', 'set-checklist'),
    left,
  );
  const refresh = (): void => {
    const line = countLine();
    if (count.textContent !== line) count.textContent = line;
    const rest = checklist.complete ? furtherLine(content) : checklist.total > 0 ? `Left: ${leftLine()}` : waitingLine();
    left.textContent = rest;
    left.hidden = rest === '';
  };
  refresh();
  // The menu lives as long as the interface: once the row has been in the page and is no longer, it stops listening.
  let placed = false;
  const off = checklist.onChange(() => {
    if (row.isConnected) placed = true;
    else if (placed) {
      off();
      return;
    }
    refresh();
  });
  return row;
}

/* -------------------------------------------------------------- page view */

export interface PageChecklist {
  /** The page view came up: the reading head watches what is in view. */
  open(): void;
  /** The page view went away: nothing is watched, no clock runs. */
  close(): void;
}

export interface PageChecklistParts {
  /** The page's `main`: where the project cards and Ceres's chapter cards are. */
  main: HTMLElement;
  /** The Application block: where the list goes, and where the application's cards are. */
  apply: HTMLElement;
  /** What scrolls: the root the reading head judges "in view" by, less the bar that stays at its top. */
  scroller: HTMLElement;
  /** The page's own in-page jump (it asks for reduced motion itself). */
  jump(event: MouseEvent, target: HTMLElement): void;
}

/** One counted card of the page. */
interface PageCard {
  readonly el: HTMLElement;
  readonly item: ChecklistItem;
  readonly button: HTMLButtonElement;
  readonly label: HTMLElement;
  /** Whole inside the view; its foot (the button) inside the view; taller than the view. */
  whole: boolean;
  foot: boolean;
  tall: boolean;
}

/** Where the page prints a group's cards, and the heading its line jumps to. Nothing in page.ts is tagged for this. */
function pageCards(group: ChecklistGroupId, parts: PageChecklistParts): { cards: HTMLElement[]; head: HTMLElement | null } {
  if (group === 'projects') {
    return { cards: [...parts.main.querySelectorAll<HTMLElement>('#pg-projects ul.pg-projects > li')], head: parts.main.querySelector<HTMLElement>('#pg-projects-title') };
  }
  if (group === 'chapter') {
    const name = `pg-world-${CHECKLIST_WORLD}`;
    return {
      cards: [...parts.main.querySelectorAll<HTMLElement>(`article[aria-labelledby="${name}"] ul.pg-chapter-cards > li`)],
      head: parts.main.querySelector<HTMLElement>(`[id="${name}"]`),
    };
  }
  const name = `pg-apply-${group}`;
  return {
    cards: [...parts.apply.querySelectorAll<HTMLElement>(`section[aria-labelledby="${name}"] > ul.pg-chapter-cards > li`)],
    head: parts.apply.querySelector<HTMLElement>(`[id="${name}"]`),
  };
}

export function createPageChecklist(content: PortfolioContent, parts: PageChecklistParts): PageChecklist {
  const { apply, scroller, jump } = parts;
  const cards: PageCard[] = [];
  /** A group's line in the list: its fraction, written again when the store changes. */
  const fractions: { group: ChecklistGroup; node: HTMLElement }[] = [];

  /* The list, under the welcome's words. */
  const status = h('p', { class: 'pg-check-count', attrs: { role: 'status' } });
  const list = h('ul', 'pg-check-groups');
  const more = h('p', 'pg-check-more');
  for (const group of checklist.groups) {
    const found = pageCards(group.id, parts);
    const head = found.head;
    // A link that scrolls to the group, where the page has a heading for it.
    const name: HTMLElement = head ? h('a', { class: 'pg-link', text: group.title, attrs: { href: `#${head.id}` } }) : h('span', { text: group.title });
    if (head) name.addEventListener('click', (event) => jump(event, head));
    if (!checklist.counted(group.id)) {
      // Listed, marked as what it is, and not counted: nothing to tick.
      list.append(h('li', 'pg-check-group', name, h('span', { class: 'tag-placeholder', text: PLACEHOLDER_LABEL })));
      continue;
    }
    const fraction = h('span', 'pg-check-n');
    fractions.push({ group, node: fraction });
    list.append(h('li', 'pg-check-group', name, fraction));
    // The page prints every entry and every project; the first of them, as many as the checklist has items, are its items by index.
    if (found.cards.length < group.items.length) {
      console.warn(`[zemanister] the page view prints ${found.cards.length} cards of "${group.id}" and the checklist counts ${group.items.length}: they get no buttons`);
      continue;
    }
    group.items.forEach((item, i) => {
      // A project's card is the article inside its list item; a story card is the item itself.
      const host = found.cards[i].querySelector<HTMLElement>(':scope > article') ?? found.cards[i];
      const label = h('span');
      const button = h('button', { class: 'pg-read', attrs: { type: 'button', 'aria-pressed': false } }, label);
      button.addEventListener('click', () => {
        // The sure way (a screen reader's place is not the scroll position), and its own undoing.
        if (checklist.has(item.key)) checklist.forget(item.key);
        else checklist.mark(item.key, 'hand');
      });
      host.append(button);
      cards.push({ el: host, item, button, label, whole: false, foot: false, tall: false });
    });
  }
  // In the page's order: of the unseen cards in view the first of these has the clock.
  cards.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const box = h(
    'section',
    { class: 'pg-check', attrs: { 'aria-labelledby': 'pg-check-title' } },
    h('h3', { class: 'pg-check-h', text: NAME, attrs: { id: 'pg-check-title' } }),
    status,
    list,
    more,
    startOver('pg-check-reset'),
  );
  const words = apply.querySelector('.pg-apply-words');
  if (words) words.after(box);
  else apply.append(box);

  function refresh(): void {
    // The one voice for whatever is ticked or started over on this page: written only when it changes.
    const line = countLine(' in this browser');
    if (status.textContent !== line) status.textContent = line;
    for (const { group, node } of fractions) node.textContent = `${group.items.length - checklist.left(group.id)}/${group.items.length}`;
    for (const card of cards) {
      const seen = checklist.has(card.item.key);
      card.button.setAttribute('aria-pressed', String(seen));
      card.label.textContent = seen ? 'Seen' : 'Mark as seen';
    }
    const rest = [waitingLine(), checklist.complete ? furtherLine(content) : ''].filter(Boolean).join(' ');
    more.textContent = rest;
    more.hidden = rest === '';
  }
  refresh();

  /* The reading head. */
  const byTarget = new Map<Element, PageCard>();
  for (const card of cards) {
    byTarget.set(card.el, card);
    byTarget.set(card.button, card);
  }
  let opened = false;
  let observer: IntersectionObserver | null = null;
  let sizer: ResizeObserver | null = null;
  /** The height of the bar the view was last measured without, px. */
  let bar = -1;
  /** The card that has the clock, when it took it (or took it back), and what it had before the tab was hidden; milliseconds. */
  let head: PageCard | null = null;
  let timer = 0;
  let since = 0;
  let spent = 0;

  const inView = (card: PageCard): boolean => card.whole || (card.tall && card.foot);

  function done(): void {
    const card = head;
    head = null;
    // (The store's change comes back here through `onChange`, which picks the next.)
    if (card) checklist.mark(card.item.key, 'page');
    pick();
  }

  /** Give the clock to the first unseen card in view, in the page's order; a card that keeps it keeps its time. */
  function pick(): void {
    let nextCard: PageCard | null = null;
    if (opened) {
      for (const card of cards) {
        if (!inView(card) || checklist.has(card.item.key)) continue;
        nextCard = card;
        break;
      }
    }
    if (nextCard === head) return;
    window.clearTimeout(timer);
    head = nextCard;
    spent = 0;
    if (!nextCard || document.hidden) return;
    since = performance.now();
    timer = window.setTimeout(done, nextCard.item.seconds * 1000);
  }

  /** The clock stops while the tab is hidden and goes on where it stood. */
  const onVisibility = (): void => {
    if (!head) return;
    window.clearTimeout(timer);
    if (document.hidden) {
      spent += performance.now() - since;
      return;
    }
    since = performance.now();
    timer = window.setTimeout(done, Math.max(0, head.item.seconds * 1000 - spent));
  };

  const barHeight = (): number => Math.round(scroller.querySelector('.pg-top')?.getBoundingClientRect().height ?? 0);

  /** Watch the cards against the scroller less the bar at its top: made in `open`, and again when the bar's height changes. */
  function watch(): void {
    observer?.disconnect();
    for (const card of cards) card.whole = card.foot = card.tall = false;
    bar = barHeight();
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const card = byTarget.get(entry.target);
          if (!card) continue;
          if (entry.target === card.el) {
            card.whole = entry.intersectionRatio >= 1;
            card.tall = entry.rootBounds !== null && entry.boundingClientRect.height > entry.rootBounds.height;
          } else {
            card.foot = entry.intersectionRatio >= 1;
          }
        }
        pick();
      },
      { root: scroller, rootMargin: `-${bar}px 0px 0px 0px`, threshold: [0, 1] },
    );
    for (const card of cards) {
      observer.observe(card.el);
      observer.observe(card.button);
    }
    pick();
  }

  // The page view lives as long as the interface: once it has been in the document and is no longer, it stops listening.
  let placed = false;
  const offChange = checklist.onChange(() => {
    if (scroller.isConnected) placed = true;
    else if (placed) {
      offChange();
      return;
    }
    refresh();
    pick();
  });

  return {
    open() {
      if (opened) return;
      opened = true;
      refresh();
      // Buttons only where the browser cannot watch what is in view, or there is nothing to watch.
      if (cards.length === 0 || typeof IntersectionObserver === 'undefined') return;
      document.addEventListener('visibilitychange', onVisibility);
      watch();
      const top = scroller.querySelector('.pg-top');
      if (top && typeof ResizeObserver !== 'undefined') {
        sizer = new ResizeObserver(() => {
          if (barHeight() !== bar) watch();
        });
        sizer.observe(top);
      }
    },
    close() {
      if (!opened) return;
      opened = false;
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
      observer = null;
      sizer?.disconnect();
      sizer = null;
      for (const card of cards) card.whole = card.foot = card.tall = false;
      pick();
    },
  };
}

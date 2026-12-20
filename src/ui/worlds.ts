/**
 * The world picker: every world as a bead on one string, outward from the sun, the black hole
 * last. One component for the three places a world is chosen: the flight's destination
 * chooser, the map dialog's picker and the pause menu's Worlds button (which opens the map's).
 *
 * Each bead says its world's name, its tagline, the title of its chapter and where the world
 * stands for the visitor (here, visited, new, out of reach and why, loading, failed). On a
 * wide screen the string runs across and the lines that do not fit under a bead are read from
 * the detail panel beside it; on a phone held upright the string runs down and every bead
 * carries all of its lines. Which of the two is in force is the stylesheet's decision
 * (`--wp-axis`), and the arrow keys and the pad follow it.
 *
 * A radio group with one tab stop: the arrows move the selection and the focus together,
 * Enter or Space commits. Nothing here knows what committing means.
 */
import { WORLDS, WORLD_LIST, type WorldDef } from '../config';
import type { PortfolioContent } from '../content';
import type { WorldId } from '../types';
import { h } from './dom';
import { ICONS } from './icons';
import { planetSvg } from './planet';
import { chapterLine, sameLine, worldTagline } from './zone-info';

export type BeadState = 'here' | 'visited' | 'new' | 'locked' | 'loading' | 'failed';

export interface BeadInfo {
  state: BeadState;
  /** A few words on why, for 'locked' and 'failed'. */
  why?: string;
  /** Not something to commit to here (the chooser's own world, a world out of reach). */
  disabled?: boolean;
}

const STATE_WORD: Record<BeadState, string> = {
  here: 'Here',
  visited: 'Visited',
  new: 'New',
  locked: 'Out of reach',
  loading: 'Loading',
  failed: 'Failed',
};

const STATE_ICON: Record<BeadState, string> = {
  here: '',
  visited: ICONS.check,
  new: '',
  locked: ICONS.lock,
  loading: '',
  failed: ICONS.alert,
};

/** The state as a sentence, for the detail panel and for screen readers. */
export function stateSentence(info: BeadInfo): string {
  switch (info.state) {
    case 'here':
      return 'You are here';
    case 'visited':
      return 'Visited';
    case 'new':
      return 'New';
    case 'locked':
      return info.why ? `Out of reach: ${info.why}` : 'Out of reach for now';
    case 'loading':
      return 'Loading';
    case 'failed':
      return info.why ?? 'Could not be fetched. Pick it again to retry.';
  }
}

/** How asking for a world's code went: fetched, not written yet (no pack to fetch), or the fetch failed. */
export type CodeState = 'ok' | 'missing' | 'failed';
/** Fetch a world's code without building it. */
export type CodeFetch = (id: WorldId) => Promise<CodeState>;

/** A fetch that takes longer than this shows on its bead; a quick one never flickers there. */
const FETCH_SHOWN_MS = 250;

export interface CodeWatch {
  /** What is known of a world's code: nothing yet, being fetched ('slow' once that shows), or how it went. */
  state(id: WorldId): 'pending' | 'slow' | CodeState | undefined;
  /** Have a world's code fetched, unless that is under way or done. `onChange` is told as it goes. */
  ask(id: WorldId, fetch: CodeFetch): void;
  /** Ask again next time for every world whose fetch failed. */
  retry(id?: WorldId): void;
}

/**
 * Remembers how the fetch of each world's code went, for a picker that marks it on the beads:
 * the world in focus is asked for, so a fetch that fails shows before anything depends on it.
 */
export function createCodeWatch(onChange: (id: WorldId) => void): CodeWatch {
  const known = new Map<WorldId, 'pending' | 'slow' | CodeState>();
  return {
    state: (id) => known.get(id),
    ask(id, fetch) {
      if (known.has(id) && known.get(id) !== 'failed') return;
      known.set(id, 'pending');
      onChange(id);
      const slow = window.setTimeout(() => {
        if (known.get(id) !== 'pending') return;
        known.set(id, 'slow');
        onChange(id);
      }, FETCH_SHOWN_MS);
      void fetch(id)
        .catch((): CodeState => 'failed')
        .then((state) => {
          window.clearTimeout(slow);
          known.set(id, state);
          onChange(id);
        });
    },
    retry(id) {
      if (id !== undefined) {
        if (known.get(id) === 'failed') known.delete(id);
        return;
      }
      for (const [world, state] of known) if (state === 'failed') known.delete(world);
    },
  };
}

/** What a bead says when its world's code is not there: a world that is still to be written, or a fetch that failed. */
export function codeTrouble(state: 'pending' | 'slow' | CodeState | undefined): BeadInfo | null {
  if (state === 'slow') return { state: 'loading' };
  if (state === 'missing') return { state: 'locked', why: 'Not built yet', disabled: true };
  if (state === 'failed') return { state: 'failed', why: 'Its code could not be fetched. Check the connection and pick it again.' };
  return null;
}

/** A keyboard commit this soon after the picker opened is the press that opened it. */
const ARM_MS = 300;

export interface WorldPicker {
  readonly el: HTMLElement;
  readonly selected: WorldId;
  /** Ask every bead's state again. */
  sync(info: (id: WorldId) => BeadInfo): void;
  /** One bead's state (a fetch came back). */
  set(id: WorldId, info: BeadInfo): void;
  info(id: WorldId): BeadInfo;
  /** `focus` also moves the keyboard focus there; `quiet` does not report it as a selection. */
  select(id: WorldId, opts?: { focus?: boolean; quiet?: boolean }): void;
  /**
   * A step from the pad or the arrow keys. True when the picker took it: the focus is on a
   * bead and the step runs along the string (it stops at both ends, still taken).
   */
  nav(dx: number, dy: number): boolean;
  /** The pad's A: commit the bead that has the focus. False when the focus is not on a bead. */
  accept(): boolean;
  /** Focus the selected bead. */
  focus(): void;
  /** The picker has just come on screen: scroll the selection into view and ignore the key press that opened it. */
  arm(): void;
}

export interface WorldPickerOptions {
  /** Accessible name of the group: "Fly to", "Show the map of". */
  label: string;
  content: PortfolioContent;
  /** The selection moved (also by focus). */
  onSelect(id: WorldId): void;
  /** Enter, Space, the pad's A or a double click on a bead that is not disabled. */
  onCommit(id: WorldId): void;
  /** A single click or tap commits too (where committing is cheap: turning a map). Default false. */
  commitOnClick?: boolean;
}

interface Bead {
  world: WorldDef;
  button: HTMLButtonElement;
  mark: HTMLElement;
  word: HTMLElement;
  why: HTMLElement;
  info: BeadInfo;
  label: string;
}

export function createWorldPicker(options: WorldPickerOptions): WorldPicker {
  const { content } = options;
  const beads = new Map<WorldId, Bead>();
  const order: WorldId[] = WORLD_LIST.map((world) => world.id);
  let selected: WorldId = order[0];
  let armedAt = -Infinity;

  const el = h(
    'div',
    { class: 'wp', attrs: { role: 'radiogroup', 'aria-label': options.label } },
    h('span', { class: 'wp-sun', attrs: { 'aria-hidden': true } }),
  );
  el.style.setProperty('--wp-count', String(order.length));

  function describe(bead: Bead): void {
    const { world, info } = bead;
    const chapter = chapterLine(world.id, content);
    bead.button.dataset.state = info.state;
    bead.mark.innerHTML = STATE_ICON[info.state];
    bead.word.textContent = STATE_WORD[info.state];
    bead.why.textContent = info.state === 'locked' || info.state === 'failed' ? (info.why ?? '') : '';
    if (info.disabled) bead.button.setAttribute('aria-disabled', 'true');
    else bead.button.removeAttribute('aria-disabled');
    // One sentence per line a sighted visitor gets, in the order they are read.
    const label = [
      world.name,
      world.words.badge,
      stateSentence(info),
      worldTagline(world, content),
      `Chapter: ${chapter.title}${chapter.tag ? ` (${chapter.tag})` : ''}`,
    ]
      .filter((part): part is string => Boolean(part))
      .map((part) => part.replace(/[.\s]+$/, ''))
      .join('. ');
    if (label !== bead.label) {
      bead.label = label;
      bead.button.setAttribute('aria-label', label);
    }
  }

  function select(id: WorldId, opts: { focus?: boolean; quiet?: boolean } = {}): void {
    const changed = id !== selected;
    selected = id;
    for (const [world, bead] of beads) {
      const on = world === id;
      bead.button.setAttribute('aria-checked', String(on));
      bead.button.tabIndex = on ? 0 : -1;
    }
    const bead = beads.get(id);
    if (opts.focus && bead) {
      bead.button.focus({ preventScroll: true });
      bead.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    if (changed && !opts.quiet) options.onSelect(id);
  }

  function commit(id: WorldId): void {
    const bead = beads.get(id);
    if (!bead || bead.info.disabled) return;
    options.onCommit(id);
  }

  function step(by: number): void {
    const index = Math.min(Math.max(order.indexOf(selected) + by, 0), order.length - 1);
    select(order[index], { focus: true });
  }

  for (const world of WORLD_LIST) {
    const chapter = chapterLine(world.id, content);
    const mark = h('span', { class: 'wp-mark ico', attrs: { 'aria-hidden': true } });
    const word = h('span', 'wp-word');
    const why = h('span', 'wp-why');
    const button = h(
      'button',
      { class: 'wp-bead', attrs: { type: 'button', role: 'radio', 'aria-checked': false, tabindex: -1, 'data-world': world.id } },
      h('span', { class: 'wp-glyph', html: planetSvg(world.words.glyph) }),
      h(
        'span',
        'wp-text',
        h(
          'span',
          'wp-head',
          h('span', { class: 'wp-name', text: world.words.short }),
          world.words.badge ? h('span', { class: 'wp-badge', text: world.words.badge }) : null,
          h('span', 'wp-state', mark, word),
        ),
        why,
        h('span', { class: 'wp-tagline', text: worldTagline(world, content) }),
        h(
          'span',
          'wp-chapter',
          h('span', { class: 'wp-chapter-title', text: chapter.title }),
          chapter.tag ? h('span', { class: 'tag-placeholder', text: chapter.tag }) : null,
        ),
      ),
    );
    button.style.setProperty('--world', world.words.accent);
    const bead: Bead = { world, button, mark, word, why, info: { state: 'new' }, label: '' };
    describe(bead);
    beads.set(world.id, bead);

    button.addEventListener('focus', () => select(world.id));
    button.addEventListener('click', (event) => {
      // A click made by the keyboard is the Enter or Space handled below.
      if (event.detail === 0) return;
      select(world.id, { focus: true });
      if (options.commitOnClick) commit(world.id);
    });
    button.addEventListener('dblclick', () => {
      if (!options.commitOnClick) commit(world.id);
    });
    el.append(button);
  }

  el.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.code;
    if (code === 'ArrowLeft' || code === 'ArrowUp') step(-1);
    else if (code === 'ArrowRight' || code === 'ArrowDown') step(1);
    else if (code === 'Home') select(order[0], { focus: true });
    else if (code === 'End') select(order[order.length - 1], { focus: true });
    else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      // A key still held from before the picker opened (the Enter that boarded) commits nothing.
      if (!event.repeat && performance.now() - armedAt > ARM_MS) commit(selected);
    } else return;
    event.preventDefault();
  });

  return {
    el,
    get selected() {
      return selected;
    },
    sync(info) {
      for (const [id, bead] of beads) {
        bead.info = info(id);
        describe(bead);
      }
    },
    set(id, info) {
      const bead = beads.get(id);
      if (!bead) return;
      bead.info = info;
      describe(bead);
      // A line of "why" makes the bead taller: the one in focus must not grow out of sight
      // (under the panel at the foot of a phone's list).
      if (document.activeElement === bead.button) bead.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
    info(id) {
      return beads.get(id)?.info ?? { state: 'new' };
    },
    select,
    nav(dx, dy) {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !el.contains(active)) return false;
      const down = getComputedStyle(el).getPropertyValue('--wp-axis').trim() === 'y';
      const by = down ? dy : dx;
      if (by === 0) return false;
      step(by);
      return true;
    },
    accept() {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !el.contains(active)) return false;
      commit(selected);
      return true;
    },
    focus() {
      beads.get(selected)?.button.focus({ preventScroll: true });
    },
    arm() {
      armedAt = performance.now();
      beads.get(selected)?.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
  };
}

export interface WorldDetail {
  readonly el: HTMLElement;
  /** Where the owner puts its buttons. */
  readonly actions: HTMLElement;
  show(id: WorldId, info: BeadInfo): void;
}

/**
 * The lines of the bead in focus, at reading size, with room for what can be done about it.
 * Not a live region: the bead itself says all of this when it takes the focus.
 */
export function createWorldDetail(content: PortfolioContent, id: string): WorldDetail {
  const glyph = h('span', { class: 'wd-glyph', attrs: { 'aria-hidden': true } });
  // In full where there is room; as one word where every bead already carries the sentence.
  const stateLong = h('span', 'wd-state-long');
  const stateShort = h('span', { class: 'wd-state-short', attrs: { 'aria-hidden': true } });
  const state = h('p', 'wd-state', stateLong, stateShort);
  const name = h('h3', { class: 'wd-name', attrs: { id: `${id}-name` } });
  const badge = h('span', 'wp-badge');
  const tagline = h('p', 'wd-tagline');
  const chapterTitle = h('span', 'wd-chapter-title');
  const chapterTag = h('span', 'tag-placeholder');
  const chapterIntro = h('p', 'wd-chapter-intro');
  const actions = h('div', 'wd-actions');
  const el = h(
    'div',
    { class: 'wd', attrs: { role: 'group', 'aria-labelledby': `${id}-name` } },
    glyph,
    h(
      'div',
      'wd-text',
      state,
      h('div', 'wd-head', name, badge),
      tagline,
      h('p', 'wd-chapter', h('span', { class: 'wd-chapter-k', text: 'Chapter' }), chapterTitle, chapterTag),
      chapterIntro,
    ),
    actions,
  );
  let shown: WorldId | null = null;

  return {
    el,
    actions,
    show(worldId, info) {
      const world = WORLDS[worldId];
      if (shown !== worldId) {
        shown = worldId;
        const chapter = chapterLine(worldId, content);
        glyph.innerHTML = planetSvg(world.words.glyph);
        name.textContent = world.name;
        badge.textContent = world.words.badge ?? '';
        badge.hidden = !world.words.badge;
        const line = worldTagline(world, content);
        const intro = chapter.chapter.intro;
        tagline.textContent = line;
        chapterTitle.textContent = chapter.title;
        chapterTag.textContent = chapter.tag;
        chapterTag.hidden = !chapter.tag;
        chapterIntro.textContent = intro;
        // A chapter may open with the world's own line (the black hole's are both the Now
        // headline): the panel says it once.
        chapterIntro.hidden = sameLine(intro, line);
        el.style.setProperty('--world', world.words.accent);
      }
      stateLong.textContent = stateSentence(info);
      stateShort.textContent = STATE_WORD[info.state];
      el.dataset.state = info.state;
    },
  };
}

/**
 * The pad's step up out of the panel's buttons: back to the bead they act on. A step by
 * geometry would land on whichever bead happens to stand above the button, and select it.
 */
export function stepToPicker(picker: WorldPicker, detail: WorldDetail, dy: number): boolean {
  const active = document.activeElement;
  if (dy >= 0 || !(active instanceof HTMLElement) || !detail.el.contains(active)) return false;
  picker.select(picker.selected, { focus: true });
  return true;
}

/** The worlds either side of one on the string, wrapping at its ends. */
export function neighbours(id: WorldId): { previous: WorldDef; next: WorldDef } {
  const index = WORLD_LIST.findIndex((world) => world.id === id);
  const count = WORLD_LIST.length;
  return { previous: WORLD_LIST[(index + count - 1) % count], next: WORLD_LIST[(index + 1) % count] };
}

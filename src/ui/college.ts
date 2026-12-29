/**
 * The college link's own pieces of the interface (core/college.ts says what the link is).
 *
 *  - The welcome. Once the world is built the loading card makes way for it, where an ordinary
 *    visit gets the Start button: a dialog with `content.college.welcome`, what is applied for,
 *    whose site this is and the few controls, and the Start button under them. It is shown
 *    once, and starting is the way out of it. It only reports (`onStart`, `onPage`): who owns
 *    the screen, the keys and the pad are the interface's (index.ts). Where the reader's
 *    checklist has something to count (core/checklist.ts) one more line says what the small
 *    marker in the HUD is: a label of the interface, not the owner's words.
 *  - The Application block that heads the page view on that link.
 *  - The row in the pause overlay that copies the link.
 *
 * Every word about the owner comes from the content file. What they have not written yet is shown
 * as what it is, marked with PLACEHOLDER_LABEL, as on the chapter boards.
 */
import { PLACEHOLDER_LABEL, WORLDS, zoneById } from '../config';
import type { Entry, PortfolioContent } from '../content';
import { checklist } from '../core/checklist';
import { COLLEGE_ZONE, collegeUrl } from '../core/college';
import type { CardData } from '../types';
import { DEVICES, ESSENTIALS, bindingList } from './controls';
import { focusMove, h } from './dom';
import { ICONS } from './icons';
import { createModal } from './modal';
import { planetSvg } from './planet';

/** The mark of words the owner has not written yet (the page view's chapters carry the same). */
function placeholderTag(): HTMLElement {
  return h('span', { class: 'tag-placeholder', text: PLACEHOLDER_LABEL });
}

/* --------------------------------------------------------------- welcome */

export interface CollegeWelcome {
  readonly el: HTMLElement;
  /** On show: from `show` until `leave`. */
  readonly open: boolean;
  /**
   * The world is built: come up where the loading card stood. `note`: one more line, for
   * when the visit could not start where the welcome says it does.
   */
  show(note?: string): void;
  focusStart(): void;
  /** Call for Tab key presses while open: wraps the focus at both ends. */
  trapTab(event: KeyboardEvent): void;
  /** A direction from the pad or the keyboard: move the focus between its controls. */
  nav(dx: number, dy: number): void;
  /** The pad's A: press the control that has the focus. False if none of its controls has it. */
  accept(): boolean;
  /** The visit has started: fade out, for good. */
  leave(): void;
  dispose(): void;
}

export interface WelcomeOptions {
  content: PortfolioContent;
  pageHref: string;
  onStart(): void;
  onPage(): void;
}

export function createCollegeWelcome(options: WelcomeOptions): CollegeWelcome {
  const { content } = options;
  const { college, owner } = content;
  const modal = createModal({ id: 'college', kicker: `${content.site.worldName} / ${college.programme ? 'application' : 'portfolio'}`, title: college.welcome.title });
  let open = false;
  /** It has been shown and left: once is all. */
  let gone = false;

  const words = h(
    'p',
    { class: 'college-words', attrs: { id: 'college-words' } },
    college.welcome.placeholder && placeholderTag(),
    h('span', { text: college.welcome.body }),
  );
  modal.el.setAttribute('aria-describedby', 'college-words');
  const note = h('p', { class: 'college-note', attrs: { hidden: true } });
  // What the small marker in the HUD is, said once. Not the owner's words: a label of the interface.
  const hint = h('p', { class: 'college-note', text: 'A small marker keeps count of what you have seen here. Nothing is locked.' });
  hint.hidden = checklist.total === 0;
  // The hint the start screen gives, for whichever device is in hand.
  const cheats = h('div', 'college-cheats');
  for (const device of DEVICES) cheats.append(bindingList(ESSENTIALS[device], `cheats for-${device}`));
  modal.body.append(
    college.programme && h('p', { class: 'college-for', text: `Applying for ${college.programme}` }),
    words,
    h(
      'div',
      'college-owner',
      h('span', { class: 'badge', text: owner.initials, attrs: { 'aria-hidden': true } }),
      h('span', 'college-who', h('span', { class: 'college-name', text: owner.name }), h('span', { class: 'college-role', text: owner.role })),
    ),
    note,
    hint,
    cheats,
  );

  // The start screen's own button, in a dialog's dress: Enter and Space press it from anywhere, as there.
  const start = h(
    'button',
    { class: 'btn btn-primary', attrs: { type: 'button', id: 'college-start', 'data-autofocus': true } },
    h('span', { class: 'ico', html: ICONS.play }),
    h('span', { text: 'Start driving' }),
    h('kbd', { class: 'kbd kbd-dark for-keyboard', text: 'Enter', attrs: { 'aria-hidden': true } }),
    h('kbd', { class: 'kbd kbd-dark for-gamepad', text: 'A', attrs: { 'aria-hidden': true } }),
  );
  start.addEventListener('click', options.onStart);
  const page = h(
    'a',
    { class: 'btn btn-ghost', attrs: { href: options.pageHref } },
    h('span', { class: 'ico', html: ICONS.page }),
    h('span', { text: 'View as a simple page' }),
  );
  page.addEventListener('click', (event) => {
    // A plain click switches in place; modified clicks keep opening a new tab or window.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    options.onPage();
  });
  modal.foot.append(start, page);

  const el = h('div', { class: 'college', attrs: { id: 'college-welcome' } }, modal.el);
  el.inert = true;

  return {
    el,
    get open() {
      return open;
    },
    show(text) {
      if (open || gone) return;
      open = true;
      if (text) {
        note.textContent = text;
        note.hidden = false;
      }
      el.inert = false;
      modal.show();
      el.classList.add('is-on');
    },
    focusStart() {
      if (open && el.isConnected) start.focus({ preventScroll: true });
    },
    trapTab(event) {
      if (open) modal.trapTab(event);
    },
    nav(dx, dy) {
      if (open) focusMove(modal.el, dx, dy);
    },
    accept() {
      const active = document.activeElement;
      if (!open || !(active instanceof HTMLElement) || active === modal.el || !modal.el.contains(active)) return false;
      active.click();
      return true;
    },
    leave() {
      if (!open) return;
      open = false;
      gone = true;
      el.inert = true;
      // The layer fades with the dialog still in it; hidden, it holds nothing the focus can reach.
      el.classList.remove('is-on');
    },
    dispose() {
      open = false;
      gone = true;
      el.remove();
    },
  };
}

/* ------------------------------------------------------------- page view */

/** How the page view prints one card of a story (page.ts: `storyCard`). */
export type CardPrinter = (card: CardData, heading: 'h3' | 'h4', className: string) => HTMLElement;

/** The sections of the application an admissions reader is given to read, in reading order. */
const PARTS: readonly { id: 'why' | 'achievements' | 'teams'; title: string }[] = [
  { id: 'why', title: 'Why this subject' },
  { id: 'achievements', title: 'Achievements' },
  { id: 'teams', title: 'Teams and leadership' },
];

/**
 * An entry as a story card. A placeholder's small line leads with PLACEHOLDER_LABEL, as a
 * chapter card's does: the page view prints that word as its tag, and the date after it.
 */
function entryCard(entry: Entry, placeholder: boolean): CardData {
  return {
    kicker: placeholder ? `${PLACEHOLDER_LABEL} · ${entry.when ?? ''}` : entry.when,
    title: entry.title,
    body: entry.body,
    ...(entry.link ? { links: [{ label: entry.link.label, href: entry.link.href }] } : {}),
  };
}

/**
 * The Application block: what the college link's page view leads with. The welcome, what is
 * applied for, then why, the achievements and the teams as cards, each section the owner has
 * still to write framed and marked as the chapters are.
 */
export function applicationBlock(content: PortfolioContent, print: CardPrinter): HTMLElement {
  const { college } = content;
  const world = WORLDS[zoneById(COLLEGE_ZONE).world];
  const parts = h('div', 'pg-apply-parts');
  for (const part of PARTS) {
    const section = college[part.id];
    if (section.items.length === 0) continue;
    const headId = `pg-apply-${part.id}`;
    const cards = h('ul', 'pg-chapter-cards');
    for (const entry of section.items) cards.append(print(entryCard(entry, section.placeholder), 'h4', 'pg-chapter-card'));
    const group = h(
      'section',
      { class: 'pg-chapter pg-apply-part', attrs: { 'aria-labelledby': headId } },
      // The reader's checklist links to this heading (checklist.ts): it takes the focus, as every heading a link jumps to.
      h('h3', { class: 'pg-h3', text: part.title, attrs: { id: headId, tabindex: -1 } }),
      cards,
    );
    if (section.placeholder) group.classList.add('is-placeholder');
    parts.append(group);
  }
  return h(
    'section',
    { class: 'pg-apply', attrs: { id: 'pg-apply', 'aria-labelledby': 'pg-apply-title' } },
    h(
      'p',
      'pg-apply-kicker',
      h('span', { class: 'pg-apply-glyph', html: planetSvg(world.words.glyph), attrs: { 'aria-hidden': true } }),
      h('span', { text: college.programme ? 'Application' : 'Portfolio' }),
    ),
    h('h2', { class: 'pg-apply-h', text: college.welcome.title, attrs: { id: 'pg-apply-title', tabindex: -1 } }),
    college.programme && h('p', { class: 'pg-apply-for', text: `Applying for ${college.programme}` }),
    h('p', 'pg-apply-words', college.welcome.placeholder && placeholderTag(), h('span', { text: college.welcome.body })),
    parts.childElementCount > 0 && parts,
  );
}

/* ----------------------------------------------------------- pause overlay */

/** How long the button says it has copied, milliseconds. */
const COPIED_MS = 1800;

/** Put `text` on the clipboard. False where the browser will not have it: no permission, no gesture, a plain http page. */
async function copy(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused: the older way below may still be allowed.
  }
  const field = h('textarea', { attrs: { readonly: true, tabindex: -1, 'aria-hidden': true } });
  field.value = text;
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';
  document.body.append(field);
  const active = document.activeElement;
  field.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  field.remove();
  // Selecting took the focus: it goes back to the button that asked.
  if (active instanceof HTMLElement) active.focus({ preventScroll: true });
  return ok;
}

/**
 * The pause overlay's "College link" row, in the shape of its settings rows: a name, and one
 * small button that copies the link. Not a setting: nothing is switched, the link is the mode.
 */
export function collegeLinkRow(): HTMLElement {
  const url = collegeUrl();
  const name = h('span', { class: 'setting-label', text: 'College link', attrs: { id: 'set-college' } });
  const label = h('span', { text: 'Copy', attrs: { id: 'set-college-copy' } });
  const said = h('span', { class: 'sr-only', attrs: { role: 'status' } });
  const button = h('button', { class: 'college-copy', attrs: { type: 'button', title: url, 'aria-labelledby': 'set-college set-college-copy' } }, label);
  let timer = 0;
  button.addEventListener('click', () => {
    void copy(url).then((ok) => {
      window.clearTimeout(timer);
      if (ok) {
        label.textContent = 'Copied';
        said.textContent = 'College link copied';
        timer = window.setTimeout(() => {
          label.textContent = 'Copy';
          said.textContent = '';
        }, COPIED_MS);
        return;
      }
      // The browser would not: the link is written out in the row instead, to be selected by hand.
      name.textContent = url;
      name.classList.add('is-link');
      said.textContent = 'Could not copy. The college link is written out instead.';
    });
  });
  return h('div', 'setting setting-link', name, button, said);
}

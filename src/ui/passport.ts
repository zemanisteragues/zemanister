/**
 * The passport: a page of stamps, one per world, in the worlds' own order (outward from the
 * sun, the black hole last). A stamp that is held is inked in its world's colour round the
 * world's small picture, a little askew as a hand would leave it, with the date it was earned;
 * one that is not is a faint outline with the world's name and where it is earned.
 *
 * An ordinary dialog: the interface (index.ts) opens it, pauses the game behind it, keeps the
 * focus inside and closes it by Escape, the pad's B or the backdrop, as it does the map. The
 * stamps are not controls, so Tab passes them by; the arrow keys and a pad's d-pad step from
 * one to the next (which is also what scrolls them into view on a small screen).
 *
 * Under the stamps stand three panels, each a file of its own and refreshed with the stamps:
 * the Grand Tour (./tour.ts: the one clock over every landing place, its button and, while it
 * asks "End the tour?", a question Escape puts away first: `cancelAsk`); the Rover panel
 * (./outfit.ts: what the stamps have earned the rover and what the visitor has it wear, which
 * also refreshes itself when a choice is made in it); and Planted (./mark.ts: what the visitor
 * has planted on the worlds, read-only).
 */
import { HOME_WORLD, WORLDS, WORLD_LIST, zoneById, type WorldDef } from '../config';
import type { PortfolioContent } from '../content';
import { FINALE_WORLD, passport } from '../core/passport';
import { h } from './dom';
import { ICONS } from './icons';
import { createPlantedPanel } from './mark';
import { createModal, type Modal } from './modal';
import { createOutfitPanel } from './outfit';
import { planetSvg } from './planet';
import { createTourPanel } from './tour';
import { worldShortName, worldWhere } from './zone-info';

export interface PassportDialog {
  readonly modal: Modal;
  /** Show the stamps as they are held now. */
  refresh(): void;
  /** Put away a question the dialog asks in place (the tour's "End the tour?"); false if none was up. */
  cancelAsk(): boolean;
}

export interface PassportDialogOptions {
  content: PortfolioContent;
  onClose(): void;
  onMap(): void;
  /** The Grand Tour panel's button: arm, call off, end. */
  onTour?(order: 'arm' | 'disarm' | 'end'): void;
}

const svg = (body: string): string => `<svg viewBox="-50 -50 100 100" aria-hidden="true" focusable="false">${body}</svg>`;

/**
 * What a stamp leaves on the page: a ring, and a ring of dots inside it. Drawn in the current
 * text colour, so the ink is whatever colour the stamp is given. Static, trusted markup.
 */
const INKED = svg(
  '<circle r="46.4" fill="none" stroke="currentColor" stroke-width="2.6"/>' +
    '<circle r="40.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-dasharray="0.1 5.188"/>',
);
/** Where a stamp is still to land: the same ring as dashes, and the outline of a world in the middle. */
const BLANK = svg(
  '<circle r="46.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4.4 4.71"/>' +
    '<circle r="16.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2.4 2.784"/>',
);
/** Degrees each stamp sits askew, by its place on the page: a hand never stamps square. */
const TILT: readonly number[] = [-7, 5, -3, 8, -5, 3, -8, 6, -2, 7, -6, 4];

/** "10 Dec 2026", in the visitor's own language. */
const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

interface StampView {
  world: WorldDef;
  el: HTMLElement;
  ring: HTMLElement;
  glyph: HTMLElement;
  /** Said to a screen reader between the name and the line under it. */
  said: HTMLElement;
  line: HTMLElement;
  /** What it shows: undefined until the first refresh. */
  earned: number | null | undefined;
}

export function createPassportDialog(options: PassportDialogOptions): PassportDialog {
  const modal = createModal({ id: 'passport', kicker: `${options.content.site.worldName} / worlds visited`, title: 'Passport' });

  const close = h('button', {
    class: 'icon-btn',
    html: `<span class="ico">${ICONS.close}</span>`,
    attrs: { type: 'button', 'aria-label': 'Close passport' },
  });
  close.addEventListener('click', options.onClose);
  modal.headAction.append(close);

  const count = h('p', { class: 'pp-count', attrs: { id: 'passport-count' } });
  const status = h('p', 'pp-status');
  const note = h('p', {
    class: 'pp-note',
    text: 'One stamp for each world, earned at its landing place. Each is also a paint for the rover. They are kept in this browser.',
    attrs: { id: 'passport-note' },
  });
  const head = h('div', 'pp-head', h('div', 'pp-tally', count, status), note);

  const views: StampView[] = [];
  const grid = h('ul', { class: 'pp-grid', attrs: { 'aria-label': 'Stamps' } });
  WORLD_LIST.forEach((world, index) => {
    const ring = h('span', 'pp-ring');
    const glyph = h('span', { class: 'pp-glyph', html: planetSvg(world.words.glyph) });
    const said = h('span', 'sr-only');
    const line = h('span', 'pp-line');
    const el = h(
      'li',
      // Not a control, but a place the arrow keys and the pad can step to (see dom.ts, `focusMove`).
      { class: 'pp-stamp', attrs: { tabindex: -1, 'data-world': world.id } },
      h('span', { class: 'pp-art', attrs: { 'aria-hidden': true } }, ring, glyph),
      h('span', { class: 'pp-name', text: worldShortName(world) }),
      said,
      line,
    );
    el.style.setProperty('--world', world.words.accent);
    el.style.setProperty('--tilt', `${TILT[index % TILT.length]}deg`);
    grid.append(el);
    views.push({ world, el, ring, glyph, said, line, earned: undefined });
  });

  // What the stamps have earned the rover, and what it wears of it.
  const rover = createOutfitPanel();
  // The Grand Tour between the stamps and the rover; what the visitor planted, last.
  const tourPanel = createTourPanel({ onOrder: (order) => options.onTour?.(order) });
  const planted = createPlantedPanel();
  modal.body.append(head, grid, tourPanel.el, rover.el, planted.el);
  modal.el.setAttribute('aria-describedby', 'passport-note');

  const map = h(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.map }),
    h('span', { text: 'Open map' }),
  );
  map.addEventListener('click', options.onMap);
  modal.foot.append(map);

  const finaleWhere = worldWhere(WORLDS[FINALE_WORLD]);

  return {
    modal,
    refresh() {
      planted.refresh();
      for (const view of views) {
        const earned = passport.earned(view.world.id);
        if (earned === view.earned) continue;
        view.earned = earned;
        const held = earned !== null;
        view.el.classList.toggle('is-earned', held);
        view.el.dataset.earned = held ? 'true' : 'false';
        view.ring.innerHTML = held ? INKED : BLANK;
        view.glyph.hidden = !held;
        // Held: the day it landed. Not held: where it waits (the home world's lands as a visit starts).
        const home = view.world.id === HOME_WORLD;
        view.said.textContent = held ? ', stamped ' : home ? ', not stamped yet. Earned ' : ', not stamped yet. Earned at ';
        view.line.textContent = held ? DATE.format(earned) : home ? 'On starting out' : zoneById(view.world.port).name;
      }

      count.textContent = `${passport.count} of ${passport.total}`;
      const missing = passport.missing;
      if (missing > 0) {
        status.textContent = `${missing} more ${missing === 1 ? 'world' : 'worlds'} to stamp before the finale ${finaleWhere}.`;
      } else if (!passport.finalePlayed) {
        status.textContent = `Every other world is stamped. The finale waits ${finaleWhere}.`;
      } else {
        status.textContent = `Every world visited. The finale can be played again ${finaleWhere}.`;
      }

      rover.refresh();
      tourPanel.refresh();
    },
    cancelAsk: () => tourPanel.cancelAsk(),
  };
}

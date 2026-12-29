/**
 * Loading screen that turns into the start screen. index.html ships the static shell
 * (`#boot`) so something paints before the bundle arrives; this adopts and completes it.
 */
import type { PortfolioContent } from '../content';
import { ESSENTIALS, bindingList } from './controls';
import { h } from './dom';
import { ICONS } from './icons';

export interface StartScreen {
  readonly el: HTMLElement;
  setProgress(progress: number, label: string): void;
  /** The world is built: reveal it behind the panel and offer the Start button. */
  setReady(): void;
  focusStart(): void;
  /** Fade out and remove. */
  leave(): void;
  dispose(): void;
}

export interface StartOptions {
  content: PortfolioContent;
  isTouch: boolean;
  tourFirst: boolean;
  reducedMotion: boolean;
  pageHref: string;
  onStart(): void;
  onPage?(): void;
  onTour(): void;
}

const LEAVE_MS = 650;

/** The same shell index.html ships, for the case where the page was served without it. */
function buildShell(): HTMLElement {
  return h(
    'main',
    { class: 'boot', attrs: { id: 'boot', 'data-state': 'loading' } },
    h('div', { class: 'boot-veil', attrs: { 'aria-hidden': true } }),
    h('div', { class: 'boot-frame', attrs: { 'aria-hidden': true } }),
    h(
      'div',
      'boot-panel',
      h(
        'header',
        'boot-head',
        h('p', { class: 'boot-kicker', html: `${ICONS.mark}<span id="boot-kicker">A drivable portfolio</span>` }),
        h(
          'h1',
          'boot-title',
          h('span', { attrs: { id: 'boot-world' } }),
          h('i', { class: 'boot-beacon', attrs: { 'aria-hidden': true } }),
        ),
        h('div', { class: 'boot-owner', attrs: { id: 'boot-owner' } }),
        h('p', { class: 'boot-tagline', attrs: { id: 'boot-tagline' } }),
      ),
      h(
        'div',
        'boot-foot',
        h(
          'div',
          { class: 'boot-action', attrs: { id: 'boot-action' } },
          h(
            'div',
            {
              class: 'boot-load',
              attrs: {
                id: 'boot-load',
                role: 'progressbar',
                'aria-label': 'Loading the world',
                'aria-valuemin': 0,
                'aria-valuemax': 100,
                'aria-valuenow': 0,
              },
            },
            h('div', 'boot-bar', h('i', { attrs: { id: 'boot-fill' } })),
            h(
              'div',
              'boot-meta',
              h('span', { text: 'Waking the outpost', attrs: { id: 'boot-label' } }),
              h('span', { text: '0%', attrs: { id: 'boot-pct' } }),
            ),
          ),
        ),
        h('div', { class: 'boot-cheats', attrs: { id: 'boot-cheats' } }),
        h('a', { class: 'boot-link', text: 'View as a simple page', attrs: { id: 'boot-page-link', href: '?view=page' } }),
      ),
    ),
  );
}

export function createStartScreen(options: StartOptions): StartScreen {
  const { content } = options;
  const shell = document.getElementById('boot');
  const el = shell?.querySelector('#boot-owner') ? shell : buildShell();
  if (el !== shell) shell?.replaceWith(el);
  const part = <T extends HTMLElement = HTMLElement>(id: string): T | null => el.querySelector<T>(`#${id}`);

  const fill = part('boot-fill');
  const label = part('boot-label');
  const pct = part('boot-pct');
  const load = part('boot-load');
  const action = part('boot-action');
  const link = part<HTMLAnchorElement>('boot-page-link');
  let leaveTimer = 0;
  let shownPct = -1;

  const world = part('boot-world');
  if (world && world.textContent !== content.site.worldName) world.textContent = content.site.worldName;

  const owner = part('boot-owner');
  if (owner && !owner.childElementCount) owner.replaceChildren(
    h('span', { class: 'badge', text: content.owner.initials, attrs: { 'aria-hidden': true } }),
    h(
      'span',
      'boot-who',
      h('span', { class: 'boot-name', text: content.owner.name }),
      h('span', { class: 'boot-role', text: content.owner.role }),
    ),
  );
  const tagline = part('boot-tagline');
  if (tagline && !tagline.textContent) tagline.textContent = content.owner.tagline;

  part('boot-cheats')?.replaceChildren(bindingList(ESSENTIALS[options.isTouch ? 'touch' : 'keyboard'], 'cheats'));

  const startButton = h(
    'button',
    { class: 'boot-start', attrs: { type: 'button', id: 'boot-start', hidden: true } },
    h('span', { class: 'ico', html: ICONS.play }),
    h('span', { class: 'boot-start-label', text: options.tourFirst ? 'Start 90-second tour' : 'Start driving' }),
    !options.isTouch && h('kbd', { class: 'kbd kbd-dark', text: 'Enter', attrs: { 'aria-hidden': true } }),
  );
  startButton.addEventListener('click', options.onStart);
  action?.append(startButton);

  const tour = h('button', { text: '90-second tour', attrs: { type: 'button', id: 'boot-tour', hidden: true } });
  tour.onclick = options.onTour;
  if (link) {
    const routes = h('div', 'boot-routes');
    link.before(routes);
    routes.append(tour, link);
    link.href = options.pageHref;
    const onPage = options.onPage;
    if (onPage) link.addEventListener('click', (event) => {
      // A plain click switches in place; modified clicks keep opening a new tab or window.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      onPage();
    });
  }

  return {
    el,
    setProgress(progress, text) {
      const value = Math.round(Math.min(Math.max(progress, 0), 1) * 100);
      if (label && text) label.textContent = text;
      if (value === shownPct) return;
      shownPct = value;
      // Never quite empty: a sliver of bar reads as "working" from the first frame.
      if (fill) fill.style.transform = `scaleX(${Math.max(value / 100, 0.02)})`;
      if (pct) pct.textContent = `${value}%`;
      load?.setAttribute('aria-valuenow', String(value));
    },
    setReady() {
      if (el.dataset.state !== 'loading') return;
      el.dataset.state = 'ready';
      load?.setAttribute('aria-hidden', 'true');
      startButton.hidden = false;
      tour.hidden = options.tourFirst;
    },
    focusStart() {
      if (!startButton.hidden && el.isConnected) startButton.focus({ preventScroll: true });
    },
    leave() {
      if (el.dataset.state === 'leaving') return;
      el.dataset.state = 'leaving';
      el.inert = true;
      leaveTimer = window.setTimeout(() => el.remove(), options.reducedMotion ? 0 : LEAVE_MS);
    },
    dispose() {
      window.clearTimeout(leaveTimer);
      el.remove();
    },
  };
}

/**
 * The page view: everything in the content file as an ordinary, semantic, scrollable page.
 * It is the accessible alternative to driving and the fallback when WebGL is unavailable,
 * so it depends on nothing but the content and the list of places.
 */
import { WORLD_LIST, zoneById, type ZoneDef } from '../config';
import type { ContactIcon, PortfolioContent, Project } from '../content';
import { h } from './dom';
import { ICONS } from './icons';
import { sentenceList, worldInSentence, zoneBlurb } from './zone-info';

export interface PageView {
  readonly el: HTMLElement;
  /** `fromWorld`: the visitor came here out of the running 3D world, so the way out is a way back. */
  open(fromWorld?: boolean): void;
  close(): void;
}

export interface PageOptions {
  /** Shown at the top, e.g. that the 3D world is not available. */
  notice?: string;
  /** Small print under the notice: the technical reason. */
  noticeDetail?: string;
  /** When given, the page offers a way (back) into the 3D world. */
  onEnterWorld?: () => void;
  reducedMotion?: boolean;
}

const HEX = /^#[0-9a-f]{3,8}$/i;

const ENTER_WORLD = 'Enter the 3D world';
const BACK_TO_WORLD = 'Back to the world';

const CONTACT_GLYPH: Record<ContactIcon, string> = {
  mail: '@',
  github: 'GH',
  linkedin: 'in',
  x: 'X',
  web: 'www',
  resume: 'CV',
};

function isExternal(href: string): boolean {
  return !/^(mailto|tel):/i.test(href);
}

function externalAttrs(href: string): Record<string, string | null> {
  return { href, target: isExternal(href) ? '_blank' : null, rel: 'noopener noreferrer' };
}

function newTabNote(href: string): HTMLElement | false {
  return isExternal(href) && h('span', { class: 'sr-only', text: ' (opens in a new tab)' });
}

function sectionHead(index: number, id: string, title: string): HTMLElement {
  return h(
    'h2',
    { class: 'pg-h2', attrs: { id: `${id}-title`, tabindex: -1 } },
    h('span', { class: 'pg-index', text: String(index).padStart(2, '0'), attrs: { 'aria-hidden': true } }),
    h('span', { text: title }),
  );
}

function projectCard(project: Project): HTMLElement {
  const links = h('p', 'pg-links');
  for (const item of project.links) {
    links.append(
      h(
        'a',
        { class: 'pg-link', attrs: externalAttrs(item.href) },
        h('span', { text: item.label }),
        h('span', { class: 'ico', html: ICONS.external }),
        newTabNote(item.href),
      ),
    );
  }
  const tags = h('ul', { class: 'pg-tags', attrs: { 'aria-label': 'Technologies' } });
  for (const tag of project.tags) tags.append(h('li', { text: tag }));

  const card = h(
    'article',
    'pg-project',
    h(
      'p',
      'pg-project-meta',
      h('span', { text: project.kicker }),
      h('span', { class: 'pg-year', text: project.year }),
    ),
    h('h3', { class: 'pg-h3', text: project.title }),
    h('p', { class: 'pg-summary', text: project.summary }),
    project.tags.length > 0 && tags,
    project.links.length > 0 && links,
  );
  if (HEX.test(project.accent)) card.style.setProperty('--accent-here', project.accent);
  return card;
}

export function createPageView(content: PortfolioContent, options: PageOptions = {}): PageView {
  const { owner } = content;
  const sections: { id: string; title: string; node: HTMLElement }[] = [];

  /* About */
  const hero = h(
    'section',
    { class: 'pg-hero', attrs: { 'aria-labelledby': 'pg-name' } },
    h('p', { class: 'pg-kicker', text: [owner.role, owner.location].filter(Boolean).join(' / ') }),
    h('h1', { class: 'pg-h1', text: owner.name, attrs: { id: 'pg-name', tabindex: -1 } }),
    h('p', { class: 'pg-tagline', text: owner.tagline }),
    owner.status && h('p', 'pg-status', h('i', { attrs: { 'aria-hidden': true } }), h('span', { text: owner.status })),
  );
  const bio = h('div', 'pg-bio');
  for (const paragraph of owner.bio) bio.append(h('p', { text: paragraph }));
  hero.append(bio);

  /* Projects */
  if (content.projects.length > 0) {
    const list = h('ul', 'pg-projects');
    for (const project of content.projects) list.append(h('li', null, projectCard(project)));
    sections.push({ id: 'projects', title: 'Projects', node: list });
  }

  /* Skills */
  if (content.skills.length > 0) {
    const grid = h('div', 'pg-skills');
    for (const group of content.skills) {
      const items = h('ul', 'pg-skill-list');
      for (const item of group.items) items.append(h('li', { text: item }));
      grid.append(h('div', 'pg-skill', h('h3', { class: 'pg-h3', text: group.title }), items));
    }
    sections.push({ id: 'skills', title: 'Skills', node: grid });
  }

  /* Experience */
  if (content.experience.length > 0) {
    const list = h('ol', 'pg-timeline');
    for (const job of content.experience) {
      list.append(
        h(
          'li',
          'pg-job',
          h('p', { class: 'pg-period', text: job.period }),
          h(
            'div',
            'pg-job-body',
            h(
              'h3',
              'pg-h3',
              h('span', { text: job.title }),
              h('span', { class: 'sr-only', text: ', ' }),
              h('span', { class: 'pg-org', text: job.org }),
            ),
            h('p', { class: 'pg-summary', text: job.note }),
          ),
        ),
      );
    }
    sections.push({ id: 'experience', title: 'Experience', node: list });
  }

  /* Off duty: the places to play at, so the page tells the same story as the world. */
  const placeList = (zones: readonly ZoneDef[], heading: 'h3' | 'h4'): HTMLElement => {
    const list = h('ul', 'pg-places');
    for (const zone of zones) {
      const item = h(
        'li',
        'pg-place',
        h('p', { class: 'pg-place-kind', text: zone.subtitle }),
        h(heading, { class: 'pg-h3', text: zone.name }),
        h('p', { class: 'pg-summary', text: zoneBlurb(zone.id, content) }),
      );
      item.style.setProperty('--accent-here', zone.color);
      list.append(item);
    }
    return list;
  };
  // Every visit starts on the first world; the others are a rocket flight away.
  const [homeWorld, ...farWorlds] = WORLD_LIST;
  const playgrounds = homeWorld.zones.filter((zone) => zone.kind === 'activity');
  if (playgrounds.length > 0) {
    const offduty = h(
      'div',
      'pg-offduty',
      h('p', {
        class: 'pg-lede',
        text: `${content.site.worldName} is not all work. Around its edge are places to play, each with a short challenge and a best result to beat in the 3D world.`,
      }),
      placeList(playgrounds, 'h3'),
    );
    // Further out: where the rocket is built, and the places it flies to.
    const port = zoneById(homeWorld.port);
    const beyond = farWorlds.flatMap((world) => world.zones);
    if (beyond.length > 0) {
      const names = sentenceList(farWorlds.map(worldInSentence));
      offduty.append(
        h('h3', { class: 'pg-h3 pg-further', text: 'Further out' }),
        h('p', {
          class: 'pg-lede',
          text: `And ${worldInSentence(homeWorld)} is not the end of the road. At the ${port.name} a rocket waits to be stacked, section by section; it flies to ${names}, where there is more ground to cover.`,
        }),
        placeList([port, ...beyond], 'h4'),
      );
    }
    sections.push({ id: 'offduty', title: 'Off duty', node: offduty });
  }

  /* Contact */
  if (content.contact.length > 0) {
    const list = h('ul', 'pg-contact');
    for (const item of content.contact) {
      list.append(
        h(
          'li',
          null,
          h(
            'a',
            { class: 'pg-contact-link', attrs: externalAttrs(item.href) },
            h('span', { class: 'pg-glyph', text: CONTACT_GLYPH[item.icon] ?? '', attrs: { 'aria-hidden': true } }),
            h(
              'span',
              'pg-contact-text',
              h('span', { class: 'pg-contact-label', text: item.label }),
              h('span', { class: 'pg-contact-handle', text: item.handle }),
            ),
            h('span', { class: 'ico', html: isExternal(item.href) ? ICONS.external : ICONS.arrow }),
            newTabNote(item.href),
          ),
        ),
      );
    }
    sections.push({ id: 'contact', title: 'Contact', node: list });
  }

  const scroller = h('div', { class: 'page', attrs: { id: 'page', tabindex: -1 } });
  const smooth = !options.reducedMotion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** In-page navigation scrolls the page view itself and never touches the URL. */
  function jump(event: MouseEvent, target: HTMLElement): void {
    event.preventDefault();
    target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    target.focus({ preventScroll: true });
  }

  const enterLabels: HTMLElement[] = [];
  const enterButton = (className: string): HTMLButtonElement | false => {
    if (!options.onEnterWorld) return false;
    const label = h('span', { text: ENTER_WORLD });
    enterLabels.push(label);
    const button = h(
      'button',
      { class: className, attrs: { type: 'button' } },
      h('span', { class: 'ico', html: ICONS.world }),
      label,
    );
    button.addEventListener('click', options.onEnterWorld);
    return button;
  };

  const nav = h('nav', { class: 'pg-nav', attrs: { 'aria-label': 'Sections' } });
  const main = h('main', { class: 'pg-main', attrs: { id: 'page-main', tabindex: -1 } });
  if (options.notice) {
    main.append(
      h(
        'div',
        { class: 'pg-notice', attrs: { role: 'status' } },
        h('p', { text: options.notice }),
        options.noticeDetail && h('p', { class: 'pg-notice-detail', text: options.noticeDetail }),
      ),
    );
  }
  main.append(hero);

  sections.forEach((section, i) => {
    const head = sectionHead(i + 1, `pg-${section.id}`, section.title);
    main.append(
      h(
        'section',
        { class: `pg-section pg-section-${section.id}`, attrs: { id: `pg-${section.id}`, 'aria-labelledby': head.id } },
        head,
        section.node,
      ),
    );
    const anchor = h('a', { text: section.title, attrs: { href: `#pg-${section.id}` } });
    anchor.addEventListener('click', (event) => jump(event, head));
    nav.append(anchor);
  });

  const skip = h('a', { class: 'pg-skip', text: 'Skip to content', attrs: { href: '#page-main' } });
  skip.addEventListener('click', (event) => jump(event, main));

  const footEnter = enterButton('btn btn-primary');
  scroller.append(
    skip,
    h(
      'header',
      'pg-top',
      h(
        'div',
        'pg-top-inner',
        h(
          'p',
          'pg-brand',
          h('span', { class: 'ico', html: ICONS.mark }),
          h('span', { class: 'pg-brand-name', text: content.site.worldName }),
          h('span', { class: 'pg-brand-sub', text: 'Page view' }),
        ),
        nav,
        enterButton('btn btn-primary btn-small'),
      ),
    ),
    main,
    h(
      'footer',
      'pg-foot',
      h(
        'div',
        'pg-foot-inner',
        h(
          'p',
          'pg-foot-text',
          h('strong', { text: content.site.worldName }),
          h('span', {
            text: options.onEnterWorld
              ? ' is also a small moon you can drive around: the same content, laid out as places. To try an activity there, drive onto its start pad and press Enter (or tap Use).'
              : ` is ${owner.name}'s portfolio. ${content.site.description}`,
          }),
        ),
        footEnter,
      ),
    ),
  );

  return {
    el: scroller,
    open(fromWorld = false) {
      for (const label of enterLabels) label.textContent = fromWorld ? BACK_TO_WORLD : ENTER_WORLD;
      scroller.classList.add('is-on');
      scroller.scrollTop = 0;
      // Start at the top like any freshly loaded page: the first Tab reaches the skip link.
      scroller.focus({ preventScroll: true });
    },
    close() {
      scroller.classList.remove('is-on');
    },
  };
}

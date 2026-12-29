/**
 * The page view: everything in the content file as an ordinary, semantic, scrollable page.
 * It is the accessible alternative to driving and the fallback when WebGL is unavailable,
 * so it depends on nothing but the content and the worlds' data.
 *
 * It is headed by the Now block (what has all of the owner's time: the black hole, read
 * without driving), and after the work itself it goes through the worlds outward from the sun:
 * each published chapter about the owner beside what its places hold. Unfinished chapters
 * have a game guide in their place. The development draft preview keeps the labels.
 *
 * On the college link it leads with the application (college.ts), and what is read here counts
 * on the reader's checklist too (checklist.ts: a list under the welcome's words, a "Mark as
 * seen" button on every counted card, one reading head). That piece finds its cards by what
 * this page already names; nothing here is tagged for it, and it is told only when the page
 * comes up and goes away.
 */
import {
  HOME_WORLD,
  PLACEHOLDER_LABEL,
  WORLDS,
  WORLD_LIST,
  chapterCards,
  chapterOf,
  nowCards,
  zoneById,
  type WorldDef,
  type ZoneDef,
} from '../config';
import type { ContactIcon, PortfolioContent, Project } from '../content';
import { passport } from '../core/passport';
import type { CardData, WorldId } from '../types';
import { createPageChecklist } from './checklist';
import { applicationBlock } from './college';
import { h } from './dom';
import { ICONS } from './icons';
import { planetSvg } from './planet';
import { sameLine, worldInSentence, worldTagline, zoneBlurb } from './zone-info';

/** The world whose chapter is the Now page (see "chapters" in contract/words.ts). */
const NOW_WORLD: WorldId = 'blackhole';

export interface PageView {
  readonly el: HTMLElement;
  /**
   * `fromWorld`: the visitor came here out of the running 3D world, so the way out is a way back.
   * `chapter`: open at that world's chapter (the black hole's is the Now block) instead of at the top.
   */
  open(fromWorld?: boolean, chapter?: WorldId): void;
  /** Bring a world's chapter to the top of the open page and put the focus on its heading. False if the page has none for it. */
  showChapter(world: WorldId): boolean;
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
  /** The college link: the page leads with the application, before everything else (college.ts). */
  college?: boolean;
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
  links.append(h('a', {
    class: 'pg-link',
    text: 'Case study',
    attrs: { href: `./projects/${encodeURIComponent(project.id)}/`, 'aria-label': `Case study for ${project.title}` },
  }));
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
    { class: 'pg-project', attrs: { id: `pg-project-${project.id}`, tabindex: -1 } },
    h(
      'p',
      'pg-project-meta',
      h('span', { text: project.kicker }),
      h('span', { class: 'pg-year', text: project.year }),
    ),
    h('h3', { class: 'pg-h3', text: project.title }),
    h('p', { class: 'pg-summary', text: project.summary }),
    project.tags.length > 0 && tags,
    links,
  );
  if (HEX.test(project.accent)) card.style.setProperty('--accent-here', project.accent);
  return card;
}

/** The mark of a chapter or a Now page the owner has not written yet. */
function placeholderTag(): HTMLElement {
  return h('span', { class: 'tag-placeholder', text: PLACEHOLDER_LABEL });
}

/**
 * A card's small line. A placeholder's begins with PLACEHOLDER_LABEL (the shared helpers put
 * it there, as in the world): that word is printed as the tag and the rest as the line.
 */
function kickerLine(kicker: string | undefined, className: string): HTMLElement | false {
  if (!kicker) return false;
  const lead = `${PLACEHOLDER_LABEL} · `;
  if (!kicker.startsWith(lead)) return h('p', { class: className, text: kicker });
  return h('p', className, placeholderTag(), h('span', { text: kicker.slice(lead.length) }));
}

/** One card of a chapter or of the Now page, as the world shows it on a board. */
function storyCard(card: CardData, heading: 'h3' | 'h4', className: string): HTMLElement {
  const links = h('p', 'pg-links');
  for (const item of card.links ?? []) {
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
  return h(
    'li',
    className,
    kickerLine(card.kicker, 'pg-story-kicker'),
    h(heading, { class: 'pg-story-title', text: card.title }),
    card.body ? h('p', { class: 'pg-summary', text: card.body }) : false,
    links.childElementCount > 0 && links,
  );
}

/** What has all of the owner's time, at the head of the page. */
function nowBlock(content: PortfolioContent): HTMLElement {
  const now = content.now;
  const cards = h('ul', 'pg-now-cards');
  for (const card of nowCards(content)) cards.append(storyCard(card, 'h3', 'pg-now-card'));
  const block = h(
    'section',
    { class: 'pg-now', attrs: { id: 'pg-now', 'aria-labelledby': 'pg-now-title' } },
    h(
      'p',
      'pg-now-kicker',
      h('span', { class: 'pg-now-glyph', html: planetSvg(WORLDS[NOW_WORLD].words.glyph), attrs: { 'aria-hidden': true } }),
      h('span', { text: 'Now' }),
      now.placeholder && placeholderTag(),
    ),
    h('h2', { class: 'pg-now-h', text: now.headline, attrs: { id: 'pg-now-title', tabindex: -1 } }),
    now.summary ? h('p', { class: 'pg-now-summary', text: now.summary }) : false,
    // Dated only once the owner has dated it.
    now.updated ? h('p', { class: 'pg-now-asof', text: `As of ${now.updated}` }) : false,
    now.cards.length > 0 && cards,
  );
  if (now.placeholder) block.classList.add('is-placeholder');
  return block;
}

export function createPageView(content: PortfolioContent, options: PageOptions = {}): PageView {
  const { owner } = content;
  const sections: { id: string; title: string; node: HTMLElement }[] = [];
  /** Where each world's chapter is: what goes to the top of the view, and the heading that takes the focus. */
  const chapters = new Map<WorldId, { top: HTMLElement; head: HTMLElement }>();

  /* About, with the Now block beside it at the head of the page. */
  const bio = h('div', 'pg-bio');
  for (const paragraph of owner.bio) bio.append(h('p', { text: paragraph }));
  const shortcuts = h('div', { class: 'pg-links pg-shortcuts', attrs: { role: 'group', 'aria-label': 'Contact and résumé' } });
  for (const item of content.contact) {
    if (item.icon !== 'mail' && item.icon !== 'linkedin' && item.icon !== 'github') continue;
    shortcuts.append(h('a', { class: 'pg-link', attrs: externalAttrs(item.href) }, item.label, newTabNote(item.href)));
  }
  shortcuts.append(h('a', { class: 'pg-link', text: 'Résumé', attrs: { href: './resume/' } }));
  const hero = h(
    'section',
    { class: 'pg-hero', attrs: { 'aria-labelledby': 'pg-name' } },
    h(
      'div',
      'pg-hero-id',
      h('p', { class: 'pg-kicker', text: [owner.role, owner.location].filter(Boolean).join(' / ') }),
      h('h1', { class: 'pg-h1', text: owner.name, attrs: { id: 'pg-name', tabindex: -1 } }),
      h('p', { class: 'pg-tagline', text: owner.tagline }),
      shortcuts,
      // The status line says what the Now block's headline says, unless the owner made them differ.
      owner.status &&
        owner.status !== content.now.headline &&
        h('p', 'pg-status', h('i', { attrs: { 'aria-hidden': true } }), h('span', { text: owner.status })),
    ),
    nowBlock(content),
    bio,
  );
  {
    // The black hole's chapter is the Now block: its headline is that chapter's heading.
    const block = hero.querySelector<HTMLElement>('#pg-now');
    const head = hero.querySelector<HTMLElement>('#pg-now-title');
    if (block && head) chapters.set(NOW_WORLD, { top: block, head });
  }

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
      const skill = h('div', 'pg-skill', h('h3', { class: 'pg-h3', text: group.title }), items);
      if (group.example) skill.append(h('p', { class: 'pg-summary', text: group.example }));
      grid.append(skill);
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

  /* The worlds, outward from the sun: each one's chapter beside what its places hold. */
  const placeList = (zones: readonly ZoneDef[]): HTMLElement => {
    const list = h('ul', 'pg-places');
    for (const zone of zones) {
      const item = h(
        'li',
        'pg-place',
        h('p', { class: 'pg-place-kind', text: zone.subtitle }),
        h('h4', { class: 'pg-place-name', text: zone.name }),
        h('p', { class: 'pg-summary', text: zoneBlurb(zone, content) }),
      );
      item.style.setProperty('--accent-here', zone.color);
      list.append(item);
    }
    return list;
  };

  const worldBlock = (world: WorldDef): HTMLElement => {
    const chapter = chapterOf(content, world.id);
    const tagline = worldTagline(world, content);
    const cards = h('ul', 'pg-chapter-cards');
    chapterCards(content, world.id).forEach((card, index) => {
      // The chapter's opening may be the world's own line, printed just above it: once is enough.
      const said = index === 0 && card.body !== undefined && sameLine(card.body, tagline);
      cards.append(storyCard(said ? { ...card, body: undefined } : card, 'h4', 'pg-chapter-card'));
    });
    const story = h(
      'div',
      { class: 'pg-chapter', attrs: { role: 'group', 'aria-label': `${chapter.guide ? 'Guide' : 'Chapter'}: ${chapter.title}` } },
      cards,
    );
    if (chapter.placeholder) story.classList.add('is-placeholder');
    if (world.id === NOW_WORLD) {
      // This chapter is the Now page, which heads this page: point there, do not print it twice.
      const up = h('a', { class: 'pg-link', attrs: { href: '#pg-now' } }, h('span', { text: 'Read it at the top of this page' }));
      up.addEventListener('click', (event) => {
        const target = document.getElementById('pg-now-title');
        if (target) jump(event, target, 'pg-now');
      });
      story.append(h('p', 'pg-links', up));
    }
    const life = world.life;
    const name = h(
      'h3',
      { class: 'pg-h3', attrs: { id: `pg-world-${world.id}`, tabindex: -1 } },
      h('span', { text: world.name }),
      world.words.badge ? h('span', { class: 'pg-world-badge', text: world.words.badge }) : false,
    );
    const block = h(
      'article',
      { class: 'pg-world', attrs: { 'aria-labelledby': `pg-world-${world.id}` } },
      h(
        'header',
        'pg-world-head',
        h('span', { class: 'pg-world-glyph', html: planetSvg(world.words.glyph), attrs: { 'aria-hidden': true } }),
        h('div', 'pg-world-titles', name, h('p', { class: 'pg-world-tagline', text: tagline })),
      ),
      h(
        'div',
        'pg-world-body',
        story,
        h(
          'div',
          'pg-world-places',
          placeList(world.zones),
          h(
            'p',
            'pg-world-life',
            h('span', { class: 'pg-world-life-k', text: 'Lives here' }),
            h('span', { text: life.people.name }),
            life.plants.length > 0 && h('span', { class: 'pg-world-life-k', text: 'Grows here' }),
            // Commas only: a species' own name may hold an "and" ("Oaks and pines").
            life.plants.length > 0 && h('span', { text: life.plants.map((plant) => plant.name).join(', ') }),
          ),
        ),
      ),
    );
    block.style.setProperty('--accent-here', world.words.accent);
    // A world's chapter is read in its block, under the world's name. (The black hole's is the Now block.)
    if (world.id !== NOW_WORLD) chapters.set(world.id, { top: block, head: name });
    return block;
  };

  /** How many worlds' landing places the visitor has stood at (core/passport.ts): written each time the page opens. */
  const passportLine = h('p', 'pg-passport');
  {
    const home = WORLDS[HOME_WORLD];
    const port = zoneById(home.port);
    const further = WORLD_LIST.length - 1;
    const list = h('ol', 'pg-worlds');
    for (const world of WORLD_LIST) list.append(h('li', null, worldBlock(world)));
    const worlds = h(
      'div',
      'pg-worlds-wrap',
      h('p', {
        class: 'pg-lede',
        text: `${content.site.worldName} is not all work. It stands on ${worldInSentence(home)}, and at the ${port.name} a lander waits to be stacked, section by section; it meets the ship that flies to ${further} more worlds. Each world has a landing place, something to play at with a best result to beat in the 3D world, and one chapter of the story. Here they are in order, outward from the sun.`,
      }),
      passportLine,
      list,
    );
    sections.push({ id: 'worlds', title: 'Worlds', node: worlds });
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

  /** Replace the current entry so a link can be shared and Back still closes the page in one step. */
  function jump(event: MouseEvent, target: HTMLElement, fragment?: string): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (fragment) {
      const url = new URL(window.location.href);
      if (options.college) url.searchParams.set('for', 'college');
      url.searchParams.set('view', 'page');
      url.hash = fragment;
      try {
        window.history.replaceState(window.history.state, '', url);
      } catch {
        // Sandboxed frames may disallow URL changes. Navigation still works.
      }
    }
    target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    target.focus({ preventScroll: true });
  }

  /**
   * A world's chapter at the top of the view, under the bar that stays there, with the focus
   * on its heading. `glide`: the page was already being read, so it scrolls there (where
   * motion is welcome); a page that is only now coming up is simply shown at that place.
   */
  function showChapter(world: WorldId, glide: boolean): boolean {
    const place = chapters.get(world);
    if (!place) return false;
    place.top.scrollIntoView({ behavior: glide && smooth ? 'smooth' : 'instant', block: 'start' });
    place.head.focus({ preventScroll: true });
    return true;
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
  const apply = options.college ? applicationBlock(content, storyCard) : null;
  if (apply) main.append(apply);
  main.append(hero);

  {
    const anchor = h('a', { text: 'Now', attrs: { href: '#pg-now' } });
    anchor.addEventListener('click', (event) => {
      const target = hero.querySelector<HTMLElement>('#pg-now-title');
      if (target) jump(event, target, 'pg-now');
    });
    nav.append(anchor);
  }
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
    anchor.addEventListener('click', (event) => jump(event, head, `pg-${section.id}`));
    nav.append(anchor);
  });

  // The college link: what is read on this page counts on the reader's checklist too (checklist.ts).
  const reading = apply ? createPageChecklist(content, { main, apply, scroller, jump }) : null;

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
              ? ' is also a small solar system you can drive around: the same content, laid out as places. To try an activity there, drive onto its start pad and press Enter (or tap Use).'
              : ` is ${owner.name}'s portfolio. ${content.site.description}`,
          }),
        ),
        footEnter,
      ),
    ),
  );

  return {
    el: scroller,
    open(fromWorld = false, chapter) {
      for (const label of enterLabels) label.textContent = fromWorld ? BACK_TO_WORLD : ENTER_WORLD;
      scroller.classList.add('is-on');
      reading?.open();
      // Nothing to count where the world was never driven (this page is also the fallback without it).
      passportLine.hidden = passport.count === 0;
      passportLine.textContent = `Passport: ${passport.count} of ${passport.total} worlds stamped in this browser.`;
      // The page is created after browser fragment navigation. Resolve both portfolio
      // and in-game section IDs once the scroller and its headings are visible.
      const fragment = window.location.hash.replace(/^#(?:pg-)?/, '').replace(/^stories$/, 'worlds');
      if (fragment) {
        const id = 'pg-' + fragment;
        const target = document.getElementById(id + '-title') ?? document.getElementById(id);
        if (target && main.contains(target) && target.hasAttribute('tabindex')) {
          target.scrollIntoView({ behavior: 'instant', block: 'start' });
          target.focus({ preventScroll: true });
          return;
        }
      }
      // Asked for a chapter: the page comes up at it, as a link to a heading would.
      if (chapter && showChapter(chapter, false)) return;
      scroller.scrollTop = 0;
      // Start at the top like any freshly loaded page: the first Tab reaches the skip link.
      scroller.focus({ preventScroll: true });
    },
    showChapter: (world) => showChapter(world, true),
    close() {
      reading?.close();
      scroller.classList.remove('is-on');
    },
  };
}

/**
 * What the rover is next to: a full card when the interactable carries one, otherwise
 * just a prompt chip. The prompt is a real button that goes through the same activate
 * path as the interact key, so mouse, touch and switch users are not left out.
 */
import type { CardData, Interactable } from '../types';
import { DEVICES, INTERACT_CAP } from './controls';
import { h, releasePointerFocus } from './dom';
import { ICONS } from './icons';

export interface CardView {
  readonly el: HTMLElement;
  show(item: Interactable): void;
  /** Hide; when `item` is given, only if it is the one on show. */
  hide(item?: Interactable): void;
  /** Show only the prompt, whatever the item carries (small screens during a run). */
  setCompact(compact: boolean): void;
  /** What is on show: a full card, just the prompt, or nothing. */
  readonly kind: 'card' | 'chip' | null;
}

const HEX = /^#[0-9a-f]{3,8}$/i;

function link(label: string, href: string): HTMLAnchorElement {
  // mailto: and tel: hand over to another app; a blank tab would only get in the way.
  const external = !/^(mailto|tel):/i.test(href);
  const anchor = h(
    'a',
    { class: 'card-link', attrs: { href, target: external ? '_blank' : null, rel: 'noopener noreferrer' } },
    h('span', { text: label }),
    h('span', { class: 'ico', html: external ? ICONS.external : ICONS.arrow }),
  );
  if (external) anchor.append(h('span', { class: 'sr-only', text: ' (opens in a new tab)' }));
  return anchor;
}

export function createCard(onActivate: () => void): CardView {
  const kicker = h('p', 'card-kicker');
  const title = h('h2', { class: 'card-title', attrs: { id: 'card-title' } });
  const text = h('p', 'card-text');
  const facts = h('dl', 'card-facts');
  const tags = h('ul', { class: 'card-tags', attrs: { 'aria-label': 'Tags' } });
  const body = h('div', 'card-body', kicker, title, text, facts, tags);

  const cap = h('span', { class: 'card-cap', attrs: { 'aria-hidden': true } });
  for (const device of DEVICES) cap.append(h('kbd', { class: `kbd for-${device}`, text: INTERACT_CAP[device] }));
  const promptText = h('span', 'card-go-label');
  const go = h('button', { class: 'card-go', attrs: { type: 'button' } }, cap, promptText);
  go.addEventListener('click', () => {
    onActivate();
    releasePointerFocus(go);
  });
  const links = h('nav', { class: 'card-links', attrs: { 'aria-label': 'Links' } });
  const extra = h('button', { class: 'card-secondary', attrs: { type: 'button', hidden: true } });
  extra.onclick = () => current?.secondary?.activate();
  const foot = h('div', 'card-foot', go, extra, links);

  const el = h('aside', { class: 'card glass', attrs: { 'aria-label': 'Nearby' } }, body, foot);
  let current: Interactable | null = null;

  function fill(card: CardData): void {
    kicker.textContent = card.kicker ?? '';
    kicker.hidden = !card.kicker;
    title.textContent = card.title;
    text.textContent = card.body ?? '';
    text.hidden = !card.body;

    facts.replaceChildren();
    for (const fact of card.facts ?? []) {
      facts.append(h('div', 'card-fact', h('dt', { text: fact.label }), h('dd', { text: fact.value })));
    }
    facts.hidden = facts.childElementCount === 0;

    tags.replaceChildren();
    for (const tag of card.tags ?? []) tags.append(h('li', { text: tag }));
    tags.hidden = tags.childElementCount === 0;

    links.replaceChildren();
    for (const item of card.links ?? []) links.append(link(item.label, item.href));
    links.hidden = links.childElementCount === 0;
  }

  let compact = false;

  function render(): void {
    if (!current) return;
    const card = compact ? undefined : current.card;
    el.dataset.kind = card ? 'card' : 'chip';
    body.hidden = !card;
    if (card) {
      fill(card);
      el.setAttribute('aria-labelledby', 'card-title');
    } else {
      links.replaceChildren();
      links.hidden = true;
      el.removeAttribute('aria-labelledby');
    }
    // Only a well-formed hex colour may reach the style attribute.
    const accent = current.card?.accent;
    if (accent && HEX.test(accent)) el.style.setProperty('--card-accent', accent);
    else el.style.removeProperty('--card-accent');
    extra.hidden = !current.secondary || compact;
    extra.textContent = current.secondary?.label ?? '';
    promptText.textContent = current.prompt || 'Use';
    text.scrollTop = 0;
    // Long text scrolls inside its own box; only then does it take the wheel and the finger.
    text.classList.toggle('is-long', !text.hidden && text.scrollHeight > text.clientHeight + 1);
  }

  return {
    el,
    get kind() {
      if (!current) return null;
      return current.card && !compact ? 'card' : 'chip';
    },
    show(item) {
      current = item;
      el.classList.add('is-on');
      render();
    },
    hide(item) {
      if (item && item !== current) return;
      current = null;
      el.classList.remove('is-on');
    },
    setCompact(next) {
      if (next === compact) return;
      compact = next;
      render();
    },
  };
}

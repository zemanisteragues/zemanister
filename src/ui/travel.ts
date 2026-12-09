/**
 * Fast travel: the places of one world as short groups of tiles ("Portfolio", "Activities"), so
 * a dozen destinations stay scannable on a phone. Used by the pause overlay and the map dialog.
 * Every world's groups are built once; `sync` shows the ones of the world asked for.
 */
import { WORLD_LIST, zoneById, type WorldDef, type ZoneDef } from '../config';
import type { ActivitiesApi, WorldId, ZoneId } from '../types';
import { h } from './dom';
import { ICONS } from './icons';
import { MEDAL_NAME, zoneGroups, zoneScore, type ZoneScore } from './zone-info';

export interface TravelState {
  /** The place the rover is in. */
  zone: ZoneId | null;
  /** The world whose places are listed. */
  world: WorldId;
  /** The visitor has landed there: only such worlds get a button of their own (see `otherWorlds`). */
  unlocked(id: WorldId): boolean;
}

export interface TravelList {
  readonly el: HTMLElement;
  /**
   * With `otherWorlds`: a row of small buttons, one per other world the visitor has landed on,
   * each going to that world's home. Not part of `el`: the owner places it (beside its heading).
   */
  readonly others: HTMLElement | null;
  /** Show one world's places, mark where the rover is and what the visitor has achieved at each. */
  sync(state: TravelState, activities: ActivitiesApi): void;
}

export interface TravelOptions {
  /** Makes the element ids unique per dialog. */
  prefix: string;
  onTravel(id: ZoneId): void;
  /** A line about each place, read out after its name by screen readers. */
  blurb?(zone: ZoneDef): string;
  /** The pointer or the keyboard focus is on a place (null: it left). */
  onPeek?(zone: ZoneDef | null): void;
  /** Also offer the other worlds the visitor has landed on: see `TravelList.others`. */
  otherWorlds?: boolean;
}

export interface TravelTile {
  button: HTMLButtonElement;
  score: HTMLElement;
  medal: HTMLElement;
  medalName: HTMLElement;
  scoreText: HTMLElement;
}

/** One place as a button that travels there. */
export function travelTile(zone: ZoneDef, options: Pick<TravelOptions, 'onTravel' | 'onPeek'>): TravelTile {
  const medal = h('i', { class: 'medal-dot', attrs: { 'aria-hidden': true } });
  const scoreText = h('span');
  const medalName = h('span', 'sr-only');
  const score = h('span', { class: 'travel-score', attrs: { hidden: true } }, medal, scoreText, medalName);
  const button = h(
    'button',
    { class: 'travel', attrs: { type: 'button', 'data-zone': zone.id } },
    h('i', { class: 'travel-dot', attrs: { 'aria-hidden': true } }),
    h(
      'span',
      'travel-row',
      h('span', { class: 'travel-name', text: zone.name }),
      h('span', 'travel-here', h('span', { class: 'sr-only', text: 'You are ' }), 'here'),
    ),
    h('span', 'travel-row', h('span', { class: 'travel-sub', text: zone.subtitle }), score),
  );
  button.style.setProperty('--zone', zone.color);
  button.addEventListener('click', () => options.onTravel(zone.id));
  if (options.onPeek) {
    const peek = options.onPeek;
    // A finger "enters" only as it taps, and the tap travels: peeking is for pointers that hover.
    button.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') peek(zone);
    });
    button.addEventListener('pointerleave', () => peek(null));
    button.addEventListener('focus', () => peek(zone));
    button.addEventListener('blur', () => peek(null));
  }
  return { button, score, medal, medalName, scoreText };
}

/** A whole world as one destination, small enough to sit beside a heading: it goes to the world's home. */
function worldButton(world: WorldDef, options: TravelOptions): HTMLButtonElement {
  const home = zoneById(world.home);
  const button = h(
    'button',
    { class: 'travel-world', attrs: { type: 'button', 'data-world': world.id } },
    h('i', { class: 'travel-dot', attrs: { 'aria-hidden': true } }),
    h('span', { text: world.name }),
    h('span', { class: 'sr-only', text: `: travel to ${home.name}` }),
    h('span', { class: 'ico', html: ICONS.arrow }),
  );
  button.style.setProperty('--zone', world.ground.groundLight);
  button.addEventListener('click', () => options.onTravel(home.id));
  return button;
}

function showScore(target: TravelTile, score: ZoneScore | null): void {
  target.score.hidden = !score;
  if (!score) return;
  target.scoreText.textContent = score.text;
  target.medal.hidden = !score.medal;
  target.medalName.textContent = `${score.unsaid}${score.medal ? `, ${MEDAL_NAME[score.medal]} medal` : ''}`;
  if (score.medal) target.medal.dataset.medal = score.medal;
}

export function travelList(options: TravelOptions): TravelList {
  const tiles = new Map<ZoneId, TravelTile>();
  const groups: { world: WorldId; el: HTMLElement }[] = [];
  const worldButtons: { world: WorldId; button: HTMLElement }[] = [];
  const el = h('div', 'travel-groups');

  for (const world of WORLD_LIST) {
    for (const group of zoneGroups(world.id)) {
      // Two worlds can both have "activities": the world is part of the id.
      const labelId = `${options.prefix}-${world.id}-${group.id}`;
      const list = h('ul', { class: 'travel-list', attrs: { 'aria-labelledby': labelId } });
      for (const zone of group.zones) {
        const item = travelTile(zone, options);
        tiles.set(zone.id, item);
        const entry = h('li', null, item.button);
        if (options.blurb) {
          const descId = `${options.prefix}-about-${zone.id}`;
          // Hidden text still serves as an accessible description.
          entry.append(h('span', { text: options.blurb(zone), attrs: { id: descId, hidden: true } }));
          item.button.setAttribute('aria-describedby', descId);
        }
        list.append(entry);
      }
      const section = h(
        'div',
        { class: 'travel-group', attrs: { 'data-world': world.id } },
        h('p', { class: 'travel-h', text: group.title, attrs: { id: labelId } }),
        list,
      );
      groups.push({ world: world.id, el: section });
      el.append(section);
    }
  }

  let others: HTMLElement | null = null;
  if (options.otherWorlds) {
    others = h('div', { class: 'travel-worlds', attrs: { role: 'group', 'aria-label': 'Other worlds', hidden: true } });
    for (const world of WORLD_LIST) {
      const button = worldButton(world, options);
      worldButtons.push({ world: world.id, button });
      others.append(button);
    }
  }

  return {
    el,
    others,
    sync(state, activities) {
      for (const group of groups) group.el.hidden = group.world !== state.world;
      for (const [id, item] of tiles) {
        const here = id === state.zone;
        item.button.classList.toggle('is-here', here);
        if (here) item.button.setAttribute('aria-current', 'location');
        else item.button.removeAttribute('aria-current');
        showScore(item, zoneScore(id, activities));
      }
      let offered = 0;
      for (const other of worldButtons) {
        const offer = other.world !== state.world && state.unlocked(other.world);
        other.button.hidden = !offer;
        if (offer) offered++;
      }
      if (others) others.hidden = offered === 0;
    },
  };
}

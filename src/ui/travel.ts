/**
 * Fast travel: the places of one world as short groups of tiles ("Portfolio", "Activities"), so
 * a dozen destinations stay scannable on a phone. Used by the pause overlay and the map dialog.
 * A world's groups are built the first time it is shown; `sync` shows the ones of the world
 * asked for. Other worlds are not listed here: one "Worlds" button leads to the world picker.
 */
import { WORLDS, type ZoneDef } from '../config';
import type { ActivitiesApi, WorldId, ZoneId } from '../types';
import { h } from './dom';
import { ICONS } from './icons';
import { MEDAL_NAME, zoneGroups, zoneScore, type ZoneScore } from './zone-info';

export interface TravelState {
  /** The place the rover is in. */
  zone: ZoneId | null;
  /** The world whose places are listed. */
  world: WorldId;
  /** Places of that world that are not built yet: marked, quietly, as still waking. */
  waking?: ReadonlySet<string>;
}

export interface TravelList {
  readonly el: HTMLElement;
  /**
   * With `onWorlds`: one small button that opens the world picker. Not part of `el`: the owner
   * places it (beside its heading).
   */
  readonly worlds: HTMLButtonElement | null;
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
  /** Also offer the way to the other worlds: see `TravelList.worlds`. */
  onWorlds?(): void;
}

export interface TravelTile {
  button: HTMLButtonElement;
  score: HTMLElement;
  medal: HTMLElement;
  medalName: HTMLElement;
  scoreText: HTMLElement;
  waking: HTMLElement;
}

/** One place as a button that travels there. */
export function travelTile(zone: ZoneDef, options: Pick<TravelOptions, 'onTravel' | 'onPeek'>): TravelTile {
  const medal = h('i', { class: 'medal-dot', attrs: { 'aria-hidden': true } });
  const scoreText = h('span');
  const medalName = h('span', 'sr-only');
  const score = h('span', { class: 'travel-score', attrs: { hidden: true } }, medal, scoreText, medalName);
  const waking = h('span', { class: 'travel-waking', attrs: { hidden: true } }, h('span', { class: 'sr-only', text: ', ' }), 'Waking');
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
    h('span', 'travel-row', h('span', { class: 'travel-sub', text: zone.subtitle }), waking, score),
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
  return { button, score, medal, medalName, scoreText, waking };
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
  const built = new Set<WorldId>();
  const el = h('div', 'travel-groups');

  /** A world's groups of tiles, made when the world is first listed. */
  function build(world: WorldId): void {
    if (built.has(world)) return;
    built.add(world);
    for (const group of zoneGroups(world)) {
      // Two worlds can both have "activities": the world is part of the id.
      const labelId = `${options.prefix}-${world}-${group.id}`;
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
        { class: 'travel-group', attrs: { 'data-world': world } },
        h('p', { class: 'travel-h', text: group.title, attrs: { id: labelId } }),
        list,
      );
      groups.push({ world, el: section });
      el.append(section);
    }
  }

  let worlds: HTMLButtonElement | null = null;
  if (options.onWorlds) {
    worlds = h(
      'button',
      { class: 'travel-world', attrs: { type: 'button', 'aria-label': 'Worlds: every world, and the way to each' } },
      h('span', { class: 'ico', html: ICONS.worlds }),
      h('span', { text: 'Worlds' }),
    );
    worlds.addEventListener('click', options.onWorlds);
  }

  return {
    el,
    worlds,
    sync(state, activities) {
      build(state.world);
      for (const group of groups) group.el.hidden = group.world !== state.world;
      for (const zone of WORLDS[state.world].zones) {
        const item = tiles.get(zone.id);
        if (!item) continue;
        const here = zone.id === state.zone;
        item.button.classList.toggle('is-here', here);
        if (here) item.button.setAttribute('aria-current', 'location');
        else item.button.removeAttribute('aria-current');
        item.waking.hidden = !state.waking?.has(zone.id);
        showScore(item, zoneScore(zone.id, activities));
      }
    },
  };
}

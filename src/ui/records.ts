/**
 * Records: every registered activity, grouped by world and then by place, with the visitor's
 * best result, and a last line for the props knocked over along the way. Only worlds the
 * visitor has landed on are listed. Activities register while the world loads, after the
 * interface exists, so the list is built each time the dialog opens (and again when a result,
 * a clear or a toppled prop comes in).
 */
import { PALETTE, WORLD_LIST, type WorldDef, type ZoneDef } from '../config';
import { formatResult } from '../core/activities';
import type { ActivitiesApi, ActivityDef, BreakablesApi, WorldId } from '../types';
import { h } from './dom';
import { ICONS } from './icons';
import { createModal, type Modal } from './modal';
import { MEDAL_NAME } from './zone-info';

export interface RecordsDialog {
  readonly modal: Modal;
  refresh(): void;
  /** Answer the "clear everything?" question with no, if it is being asked. True when it was. */
  cancelAsk(): boolean;
}

export interface RecordsOptions {
  worldName: string;
  activities: ActivitiesApi;
  /** For the count of props knocked over. */
  breakables: BreakablesApi;
  /** The visitor has landed there: only such worlds are listed. */
  unlocked(id: WorldId): boolean;
  onClose(): void;
  onMap(): void;
  /** Records were cleared (after the visitor confirmed). */
  onCleared(): void;
}

const MEDALS = ['gold', 'silver', 'bronze'] as const;

/** A medal mark written like a result but without its unit: "0:55.00", "8", "24.0". */
function markText(def: ActivityDef, mark: number): string {
  const text = formatResult(def, mark);
  const unitAt = def.kind === 'score' ? text.indexOf(' ') : -1;
  return unitAt < 0 ? text : text.slice(0, unitAt);
}

function row(def: ActivityDef, activities: ActivitiesApi): HTMLElement {
  const record = activities.record(def.id);
  const plays = record.plays === 0 ? 'Not played' : `${record.plays} ${record.plays === 1 ? 'run' : 'runs'}`;
  const item = h(
    'li',
    'rec',
    h('span', 'rec-name', h('span', { class: 'rec-title', text: def.title }), h('span', { class: 'rec-plays', text: plays })),
  );
  if (record.best === null) {
    item.append(h('span', { class: 'rec-none', text: 'No result yet' }));
  } else {
    item.append(
      h(
        'span',
        'rec-result',
        record.medal &&
          h('span', { class: 'medal', text: MEDAL_NAME[record.medal], attrs: { 'data-medal': record.medal } }),
        h('span', { class: 'rec-best', text: formatResult(def, record.best) }),
      ),
    );
  }
  if (def.medals) {
    // What each medal takes. Each mark stays whole when the line wraps.
    const marks = h('span', 'rec-marks');
    MEDALS.forEach((medal, i) => {
      marks.append(h('span', { text: `${MEDAL_NAME[medal]} ${markText(def, (def.medals as readonly number[])[i])}` }));
    });
    item.append(marks);
  }
  return item;
}

interface PlaceRecords {
  zone: ZoneDef;
  defs: ActivityDef[];
}

/** The places of one world that have activities, with theirs. */
function placesOf(world: WorldDef, activities: ActivitiesApi): PlaceRecords[] {
  const places: PlaceRecords[] = [];
  for (const zone of world.zones) {
    const defs = activities.defs.filter((def) => def.zone === zone.id);
    if (defs.length > 0) places.push({ zone, defs });
  }
  return places;
}

/** One card per place. `heading` is the level under whatever the cards sit in. */
function placeCards(places: readonly PlaceRecords[], activities: ActivitiesApi, heading: 'h3' | 'h4'): HTMLElement[] {
  const groups: HTMLElement[] = [];
  for (const { zone, defs: mine } of places) {
    const headId = `records-${zone.id}`;
    const list = h('ul', { class: 'rec-list', attrs: { 'aria-labelledby': headId } });
    for (const def of mine) list.append(row(def, activities));
    const group = h(
      'section',
      'rec-group',
      h(
        heading,
        { class: 'rec-place', attrs: { id: headId } },
        h('i', { class: 'travel-dot', attrs: { 'aria-hidden': true } }),
        h('span', { text: zone.name }),
        h('span', { class: 'rec-sub', text: zone.subtitle }),
      ),
      list,
    );
    group.style.setProperty('--zone', zone.color);
    groups.push(group);
  }
  return groups;
}

export function createRecordsDialog(options: RecordsOptions): RecordsDialog {
  const { activities, breakables } = options;
  const modal = createModal({ id: 'records', kicker: `${options.worldName} / activities`, title: 'Records' });

  const close = h('button', {
    class: 'icon-btn',
    html: `<span class="ico">${ICONS.close}</span>`,
    attrs: { type: 'button', 'aria-label': 'Close records' },
  });
  close.addEventListener('click', options.onClose);
  modal.headAction.append(close);

  const note = h('p', {
    class: 'rec-note',
    text: 'Start an activity by driving onto its start pad. Your best results are kept in this browser.',
    attrs: { id: 'records-note' },
  });
  const worlds = h('div', 'rec-worlds');

  /* The tally: not an activity, so it has no best and no medal, only a count that grows. */
  const tallyCount = h('span', 'rec-best');
  const tallyNone = h('span', { class: 'rec-none', text: 'None yet' });
  const tally = h(
    'section',
    { class: 'rec-group rec-tally', attrs: { 'aria-labelledby': 'records-tally' } },
    h(
      'h3',
      { class: 'rec-place', attrs: { id: 'records-tally' } },
      h('i', { class: 'travel-dot', attrs: { 'aria-hidden': true } }),
      h('span', { text: 'Props knocked over' }),
      h('span', { class: 'rec-sub', text: 'Along the way' }),
    ),
    h('p', 'rec-result', tallyCount, tallyNone),
  );
  tally.style.setProperty('--zone', PALETTE.accent);

  modal.body.append(note, worlds, tally);
  modal.el.setAttribute('aria-describedby', 'records-note');

  /* Footer: clearing asks first, in place. */
  const clear = h('button', { class: 'btn btn-ghost', text: 'Clear records', attrs: { type: 'button' } });
  const map = h(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.map }),
    h('span', { text: 'Open map' }),
  );
  map.addEventListener('click', options.onMap);
  const idle = h('div', 'rec-actions', map, clear);

  const yes = h('button', { class: 'btn btn-danger', text: 'Clear them', attrs: { type: 'button' } });
  const no = h('button', { class: 'btn btn-ghost', text: 'Keep them', attrs: { type: 'button' } });
  const confirm = h(
    'div',
    { class: 'rec-actions rec-confirm', attrs: { role: 'group', 'aria-labelledby': 'records-ask', hidden: true } },
    h('p', { class: 'rec-ask', text: 'Clear every result, medal and count?', attrs: { id: 'records-ask' } }),
    no,
    yes,
  );
  modal.foot.append(idle, confirm);

  function ask(on: boolean): void {
    idle.hidden = on;
    confirm.hidden = !on;
  }

  clear.addEventListener('click', () => {
    ask(true);
    no.focus({ preventScroll: true });
  });
  function keep(): void {
    ask(false);
    clear.focus({ preventScroll: true });
  }
  no.addEventListener('click', keep);
  yes.addEventListener('click', () => {
    ask(false);
    activities.clearRecords();
    options.onCleared();
    // The button it would return to is disabled now that nothing is left to clear.
    close.focus({ preventScroll: true });
  });

  return {
    modal,
    cancelAsk() {
      if (confirm.hidden) return false;
      keep();
      return true;
    },
    refresh() {
      const listed: { world: WorldDef; places: PlaceRecords[] }[] = [];
      for (const world of WORLD_LIST) {
        if (!options.unlocked(world.id)) continue;
        const places = placesOf(world, activities);
        if (places.length > 0) listed.push({ world, places });
      }

      let results = 0;
      worlds.replaceChildren();
      for (const { world, places } of listed) {
        for (const place of places) {
          for (const def of place.defs) if (activities.record(def.id).best !== null) results++;
        }
        // One world needs no heading: the dialog reads as it did before there was a second.
        if (listed.length === 1) {
          worlds.append(h('div', 'rec-world', h('div', 'rec-groups', ...placeCards(places, activities, 'h3'))));
          continue;
        }
        const headId = `records-world-${world.id}`;
        worlds.append(
          h(
            'section',
            { class: 'rec-world', attrs: { 'aria-labelledby': headId } },
            h('h3', { class: 'rec-world-h', text: world.name, attrs: { id: headId } }),
            h('div', 'rec-groups', ...placeCards(places, activities, 'h4')),
          ),
        );
      }
      if (listed.length === 0) {
        worlds.append(h('p', { class: 'rec-empty', text: 'There are no activities to keep records for yet.' }));
      }

      const knocked = breakables.total;
      tallyCount.textContent = String(knocked);
      tallyCount.hidden = knocked === 0;
      tallyNone.hidden = knocked > 0;

      clear.disabled = results === 0 && knocked === 0;
      ask(false);
    },
  };
}

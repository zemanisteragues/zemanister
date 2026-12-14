/**
 * Records: every activity, grouped by world and then by place, with the visitor's best result,
 * and a last line for the props knocked over along the way. Only worlds the visitor may travel
 * to are listed (those landed on, and the black hole, which is open from the start). Every
 * world's activities are registered at boot from its data, in no order this dialog relies on:
 * the list is built from the worlds' own order each time the dialog opens (and again when a
 * result, a clear or a toppled prop comes in).
 *
 * One world needs no heading. Several are an accordion, the rover's world open: every world's
 * worth of cards would otherwise be screens of scrolling.
 *
 * At the head of the list stands the Grand Tour's card (./tour.ts): it belongs to no world and
 * is no activity of the service's, so it is asked for by itself, and "Clear records" counts it
 * among what there is to clear (the tour's system forgets its best on 'activity:records').
 * Kept craters (world/terrain/fresh.ts: `freshKept`) are counted among what there is to clear
 * too: the terrain forgets them on 'activity:records'.
 */
import { PALETTE, WORLD_LIST, type WorldDef, type ZoneDef } from '../config';
import { formatResult } from '../core/activities';
import type { ActivitiesApi, ActivityDef, BreakablesApi, WorldId } from '../types';
import { freshKept } from '../world/terrain/fresh';
import { h } from './dom';
import { ICONS } from './icons';
import { createModal, type Modal } from './modal';
import { planetSvg } from './planet';
import { createTourRecord } from './tour';
import { MEDALS, MEDAL_NAME, worldScore } from './zone-info';

export interface RecordsDialog {
  readonly modal: Modal;
  /** `opening`: the dialog has just opened, so the rover's world is the one unfolded. */
  refresh(opening?: boolean): void;
  /** Answer the "clear everything?" question with no, if it is being asked. True when it was. */
  cancelAsk(): boolean;
}

export interface RecordsOptions {
  worldName: string;
  activities: ActivitiesApi;
  /** For the count of props knocked over. */
  breakables: BreakablesApi;
  /** The visitor may travel there: only such worlds are listed. */
  unlocked(id: WorldId): boolean;
  /** The world the rover is on. */
  current(): WorldId;
  onClose(): void;
  onMap(): void;
  /** Records were cleared (after the visitor confirmed). */
  onCleared(): void;
}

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
    text: 'Start an activity by driving onto its start pad. Your best results, and a ghost of your best run in the races, are kept in this browser.',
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

  // The Grand Tour: every world on one clock, so it stands over the worlds.
  const tourRecord = createTourRecord();
  modal.body.append(note, tourRecord.el, worlds, tally);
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
    // Ghosts too: one with no result behind it is dropped by whoever keeps it (core/ghosts.ts, the circuit, the canyon).
    h('p', { class: 'rec-ask', text: 'Clear every result, medal, ghost and count?', attrs: { id: 'records-ask' } }),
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
    // Whoever forgets on 'activity:records' may hear it after this dialog's own refresh (the terrain is installed after the interface): nothing is left to clear, whatever that refresh found.
    clear.disabled = true;
    options.onCleared();
    // The button it would return to is disabled now that nothing is left to clear.
    close.focus({ preventScroll: true });
  });

  /** The world whose section is unfolded. */
  let unfolded: WorldId | null = null;

  /** One world as a section that folds: its picture, its name, how much of it is played, and its places inside. */
  function worldSection(world: WorldDef, places: readonly PlaceRecords[]): HTMLElement {
    const score = worldScore(world, activities);
    const medals = h('span', { class: 'rec-world-medals', attrs: { 'aria-hidden': true } });
    const earned: string[] = [];
    for (const medal of MEDALS) {
      const count = score.medals[medal];
      if (count === 0) continue;
      earned.push(`${count} ${MEDAL_NAME[medal].toLowerCase()}`);
      for (let i = 0; i < count; i++) medals.append(h('i', { class: 'medal-dot', attrs: { 'data-medal': medal } }));
    }
    const summary = h(
      'summary',
      'rec-world-h',
      h('span', { class: 'rec-world-glyph', html: planetSvg(world.words.glyph), attrs: { 'aria-hidden': true } }),
      h('h3', { class: 'rec-world-name', text: world.name }),
      medals,
      h(
        'span',
        'rec-world-count',
        `${score.played} / ${score.total}`,
        h('span', { class: 'sr-only', text: ` activities played${earned.length > 0 ? `, ${earned.join(', ')}` : ''}` }),
      ),
      h('span', { class: 'ico rec-world-fold', html: ICONS.next, attrs: { 'aria-hidden': true } }),
    );
    const section = h(
      'details',
      { class: 'rec-world', attrs: { name: 'zemanister-records-world', open: world.id === unfolded, 'data-world': world.id } },
      summary,
      h('div', 'rec-groups', ...placeCards(places, activities, 'h4')),
    );
    section.style.setProperty('--world', world.words.accent);
    section.addEventListener('toggle', () => {
      if (section.open) unfolded = world.id;
    });
    return section;
  }

  return {
    modal,
    cancelAsk() {
      if (confirm.hidden) return false;
      keep();
      return true;
    },
    refresh(opening = false) {
      const listed: { world: WorldDef; places: PlaceRecords[] }[] = [];
      for (const world of WORLD_LIST) {
        if (!options.unlocked(world.id)) continue;
        const places = placesOf(world, activities);
        if (places.length > 0) listed.push({ world, places });
      }
      // The rover's world is unfolded on opening; after that the visitor's own choice stands.
      if (opening || !listed.some((entry) => entry.world.id === unfolded)) {
        const here = options.current();
        unfolded = listed.some((entry) => entry.world.id === here) ? here : (listed[0]?.world.id ?? null);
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
        worlds.append(worldSection(world, places));
      }
      if (listed.length === 0) {
        worlds.append(h('p', { class: 'rec-empty', text: 'There are no activities to keep records for yet.' }));
      }

      const knocked = breakables.total;
      tallyCount.textContent = String(knocked);
      tallyCount.hidden = knocked === 0;
      tallyNone.hidden = knocked > 0;

      const toured = tourRecord.refresh();
      clear.disabled = results === 0 && knocked === 0 && !toured && !freshKept();
      ask(false);
    },
  };
}

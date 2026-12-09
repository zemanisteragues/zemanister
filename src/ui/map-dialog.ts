/**
 * Map and fast travel: a large map for the eyes, a list of places for keyboard and screen
 * readers, one world at a time. A switch above the map turns to another world. A world the
 * visitor has not landed on yet is shown all the same, dimmed and locked, with the way there.
 */
import { ROCKET, WORLDS, WORLD_LIST, zoneById, type ZoneDef } from '../config';
import type { PortfolioContent } from '../content';
import type { ActivitiesApi, Interactable, WorldId, ZoneId } from '../types';
import { h } from './dom';
import { ICONS } from './icons';
import { MapCanvas } from './map';
import { createModal, type Modal } from './modal';
import { travelList, travelTile } from './travel';
import { sentenceList, worldInSentence, worldShortName, zoneBlurb } from './zone-info';

export interface MapDialogState {
  /** The place the rover is in. */
  zone: ZoneId | null;
  /** The world the rover is on. */
  world: WorldId;
  /** The visitor has landed there, so its places are fast-travel stops. */
  unlocked(id: WorldId): boolean;
  x: number;
  z: number;
  heading: number;
  interactables: readonly Interactable[];
  /** The dialog has just opened, or the rover changed worlds: turn to the rover's world. */
  opening?: boolean;
}

export interface MapDialog {
  readonly modal: Modal;
  /** Redraw for the current state. Call after `modal.show()`: the canvas is measured. */
  refresh(state: MapDialogState): void;
}

export interface MapDialogOptions {
  content: PortfolioContent;
  activities: ActivitiesApi;
  onTravel(id: ZoneId): void;
  onClose(): void;
  onRecords(): void;
}

const NOTE = 'Pick a place to move the rover there.';

export function createMapDialog(options: MapDialogOptions): MapDialog {
  const modal = createModal({ id: 'map', kicker: `${options.content.site.worldName} / fast travel`, title: 'Map' });

  const close = h('button', {
    class: 'icon-btn',
    html: `<span class="ico">${ICONS.close}</span>`,
    attrs: { type: 'button', 'aria-label': 'Close map' },
  });
  close.addEventListener('click', options.onClose);
  modal.headAction.append(close);

  /** The world on show: the rover's own when the dialog opens, then whatever the switch says. */
  let shown: WorldId = WORLD_LIST[0].id;
  let last: MapDialogState | null = null;
  const canTravel = (): boolean => last !== null && last.unlocked(shown);

  // A dozen blurbs would be a wall of text, so the one line under the heading speaks for
  // whichever place the pointer or the keyboard focus is on.
  const noteName = h('strong');
  const noteText = h('span', { text: NOTE });
  const note = h('p', { class: 'map-note', attrs: { 'aria-hidden': true } }, noteName, noteText);
  let peeked: ZoneDef | null = null;
  function peek(zone: ZoneDef | null): void {
    if (zone === peeked) return;
    peeked = zone;
    noteName.textContent = zone ? `${zone.name}. ` : '';
    noteText.textContent = zone ? zoneBlurb(zone.id, options.content) : NOTE;
    note.style.setProperty('--zone', zone ? zone.color : '');
  }

  /* Which world: one option each, a padlock on those not reached yet. */
  const radios = new Map<WorldId, HTMLInputElement>();
  const padlocks = new Map<WorldId, HTMLElement>();
  const worlds = h('div', { class: 'seg map-worlds', attrs: { role: 'radiogroup', 'aria-label': 'Show the map of' } });
  for (const world of WORLD_LIST) {
    const input = h('input', { attrs: { type: 'radio', name: 'outpost-map-world', value: world.id } });
    input.addEventListener('change', () => {
      if (!input.checked) return;
      shown = world.id;
      render();
    });
    const padlock = h(
      'span',
      { class: 'seg-lock', attrs: { hidden: true } },
      h('span', { class: 'ico', html: ICONS.lock }),
      h('span', { class: 'sr-only', text: ' (locked)' }),
    );
    radios.set(world.id, input);
    padlocks.set(world.id, padlock);
    worlds.append(h('label', 'seg-item', input, h('span', null, worldShortName(world), padlock)));
  }

  const map = new MapCanvas('map-canvas');
  const lockBadge = h(
    'p',
    { class: 'map-lock', attrs: { hidden: true, 'aria-hidden': true } },
    h('span', { class: 'ico', html: ICONS.lock }),
    h('span', { text: 'Locked' }),
  );
  const figure = h('div', 'map-figure', map.canvas, lockBadge);
  map.canvas.addEventListener('click', (event) => {
    if (!canTravel()) return;
    const zone = map.zoneAt(event.offsetX, event.offsetY);
    if (zone) options.onTravel(zone);
  });
  map.canvas.addEventListener('pointermove', (event) => {
    const zone = canTravel() ? map.zoneAt(event.offsetX, event.offsetY) : null;
    map.canvas.style.cursor = zone ? 'pointer' : '';
    if (event.pointerType === 'mouse') peek(zone ? zoneById(zone) : null);
  });
  map.canvas.addEventListener('pointerleave', () => peek(null));

  const places = travelList({
    prefix: 'map',
    onTravel: options.onTravel,
    blurb: (zone) => zoneBlurb(zone.id, options.content),
    onPeek: peek,
  });

  /* A world not reached yet: what it takes, and a tile for where that starts. Every visit
     starts on the first world, so its port is where the rocket is built. */
  const port = zoneById(WORLD_LIST[0].port);
  const lockedTitle = h('span');
  const lockedText = h('p', 'map-locked-text');
  const lockedPlaces = h('p', 'map-locked-places');
  const portTile = travelTile(port, { onTravel: options.onTravel });
  portTile.button.setAttribute('aria-describedby', 'map-locked-text');
  lockedText.id = 'map-locked-text';
  const locked = h(
    'div',
    { class: 'map-locked', attrs: { hidden: true } },
    h('p', 'map-locked-h', h('span', { class: 'ico', html: ICONS.lock }), lockedTitle),
    lockedText,
    lockedPlaces,
    h('p', { class: 'travel-h', text: 'The way there', attrs: { id: 'map-locked-way' } }),
    h('ul', { class: 'travel-list', attrs: { 'aria-labelledby': 'map-locked-way' } }, h('li', null, portTile.button)),
  );

  const records = h(
    'button',
    { class: 'btn btn-ghost btn-small map-records', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.medal }),
    h('span', { text: 'Records' }),
  );
  records.addEventListener('click', options.onRecords);

  // The visible note changes under the pointer; this one is the dialog's steady description.
  const describe = h('p', { class: 'sr-only', text: NOTE, attrs: { id: 'map-note' } });
  modal.body.append(h('div', 'map-main', worlds, figure), h('div', 'map-side', note, places.el, locked, records), describe);
  modal.el.setAttribute('aria-describedby', 'map-note');
  modal.foot.hidden = true;

  function render(): void {
    const state = last;
    if (!state) return;
    const world = WORLDS[shown];
    const open = state.unlocked(shown);
    peek(null);
    modal.setTitle(`Map of ${worldInSentence(world)}`);
    for (const [id, radio] of radios) radio.checked = id === shown;
    for (const [id, padlock] of padlocks) padlock.hidden = state.unlocked(id);

    note.hidden = !open;
    places.el.hidden = !open;
    locked.hidden = open;
    lockBadge.hidden = open;
    figure.classList.toggle('is-locked', !open);
    if (open) {
      places.sync({ zone: state.zone, world: shown, unlocked: state.unlocked }, options.activities);
      describe.textContent = NOTE;
    } else {
      const title = `${world.name} is out of reach for now`;
      lockedTitle.textContent = title;
      lockedText.textContent = `Build the rocket at the ${port.name}: stack its ${ROCKET.stages.length} sections, then drive aboard. Once you have landed, every place on ${worldInSentence(world)} is a fast-travel stop.`;
      lockedPlaces.textContent = `Waiting there: ${sentenceList(world.zones.map((zone) => zone.name))}.`;
      const here = state.zone === port.id;
      portTile.button.classList.toggle('is-here', here);
      if (here) portTile.button.setAttribute('aria-current', 'location');
      else portTile.button.removeAttribute('aria-current');
      describe.textContent = `${title}.`;
    }

    const size = figure.clientWidth;
    if (size > 0) {
      map.render(size, {
        world,
        labels: size >= 300 ? 'full' : 'short',
        interactables: open ? state.interactables : undefined,
        currentZone: state.zone,
      });
      map.draw(state.x, state.z, state.heading, shown === state.world);
    }
  }

  return {
    modal,
    refresh(state) {
      if (state.opening) shown = state.world;
      last = state;
      render();
    },
  };
}

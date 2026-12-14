/**
 * Map and fast travel: a large map for the eyes, a list of places for keyboard and screen
 * readers, one world at a time. A bar above the map steps to the world before or after on the
 * string and opens the world picker, where all of them are laid out. Any world's map is drawn
 * from its data, so a world the visitor has not landed on yet is shown all the same, dimmed
 * and locked, with the way there.
 */
import { HOME_WORLD, ROCKET, WORLDS, zoneById, type ZoneDef } from '../config';
import type { PortfolioContent } from '../content';
import type { ActivitiesApi, Interactable, WorldId, WorldLoadState, ZoneId } from '../types';
import { h } from './dom';
import { ICONS } from './icons';
import { MapCanvas } from './map';
import { createModal, type Modal } from './modal';
import { planetSvg } from './planet';
import { travelList, travelTile, type TravelTile } from './travel';
import {
  codeTrouble,
  createCodeWatch,
  createWorldDetail,
  createWorldPicker,
  neighbours,
  stepToPicker,
  type BeadInfo,
  type CodeFetch,
} from './worlds';
import { sentenceList, worldInSentence, worldShortName, worldWhere, zoneBlurb } from './zone-info';

export interface MapDialogState {
  /** The place the rover is in. */
  zone: ZoneId | null;
  /** The world the rover is on. */
  world: WorldId;
  /** Its places are fast-travel stops: the visitor has landed there, or the world is open to all. */
  unlocked(id: WorldId): boolean;
  /** The visitor has stood on it. */
  visited(id: WorldId): boolean;
  /** The ships, where the game has them: whether the Moon lander is complete (then they fly) and which world's pad one stands on for the rover. (The rover needs neither to fly itself from a launch plate.) */
  rocket: { built: boolean; at: WorldId } | null;
  /** Where a world's code stands, where the game can say. */
  loadState(id: WorldId): WorldLoadState | null;
  /** There is nothing to load that world from yet (it has no pack): known at once, with no fetch. */
  unbuilt?(id: WorldId): boolean;
  /** Fetch a world's code without building it; null where the game cannot do that yet. */
  prefetch: CodeFetch | null;
  /** The places of a loaded world that are not built yet. */
  waking(id: WorldId): ReadonlySet<string> | undefined;
  x: number;
  z: number;
  heading: number;
  interactables: readonly Interactable[];
  /** The dialog has just opened, or the rover changed worlds: turn to the rover's world. */
  opening?: boolean;
  /** Open at the world picker (the pause menu's Worlds button), not at the map. */
  picker?: boolean;
}

export interface MapDialog {
  readonly modal: Modal;
  /** Redraw for the current state. Call after `modal.show()`: the canvas is measured. */
  refresh(state: MapDialogState): void;
  /** Step back inside the dialog: out of the picker, to the map. False when there is nothing to leave. */
  back(): boolean;
  /** A step from the pad. True when the picker took it. */
  nav(dx: number, dy: number): boolean;
  /** The pad's A on a bead of the picker. True when the picker took it. */
  accept(): boolean;
  /** Turn the map to the world before (-1) or after (1) the one on show. */
  step(by: -1 | 1): void;
  /** Where the focus belongs when the dialog opens. */
  focus(): void;
}

export interface MapDialogOptions {
  content: PortfolioContent;
  activities: ActivitiesApi;
  onTravel(id: ZoneId): void;
  onClose(): void;
  onRecords(): void;
}

const NOTE = 'Pick a place to move the rover there.';
const PICKER_NOTE = 'Every world, outward from the sun. Pick one to see its map.';

export function createMapDialog(options: MapDialogOptions): MapDialog {
  const kicker = `${options.content.site.worldName} / fast travel`;
  const modal = createModal({ id: 'map', kicker, title: 'Map' });

  const close = h('button', {
    class: 'icon-btn',
    html: `<span class="ico">${ICONS.close}</span>`,
    attrs: { type: 'button', 'aria-label': 'Close map' },
  });
  close.addEventListener('click', options.onClose);
  modal.headAction.append(close);

  /** The world on show: the rover's own when the dialog opens, then whatever the bar says. */
  let shown: WorldId = HOME_WORLD;
  let last: MapDialogState | null = null;
  /** The body shows the world picker instead of the map. */
  let picking = false;
  /** The picker was opened from outside the dialog: stepping back leaves the dialog, not just the picker. */
  let pickerDirect = false;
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
    noteText.textContent = zone ? zoneBlurb(zone, options.content) : NOTE;
    note.style.setProperty('--zone', zone ? zone.color : '');
  }

  /* Which world: the one before, the one on show, the one after, and the way to all of them. */
  const previousName = h('span', 'wbar-step-name');
  const previous = h(
    'button',
    { class: 'wbar-step', attrs: { type: 'button', 'aria-keyshortcuts': '[' } },
    h('span', { class: 'ico', html: ICONS.previous }),
    previousName,
  );
  const nextName = h('span', 'wbar-step-name');
  const next = h(
    'button',
    { class: 'wbar-step', attrs: { type: 'button', 'aria-keyshortcuts': ']' } },
    nextName,
    h('span', { class: 'ico', html: ICONS.next }),
  );
  const nowGlyph = h('span', { class: 'wbar-glyph', attrs: { 'aria-hidden': true } });
  const nowName = h('span', 'wbar-name');
  const nowLock = h(
    'span',
    { class: 'wbar-lock', attrs: { hidden: true } },
    h('span', { class: 'ico', html: ICONS.lock }),
    h('span', { class: 'sr-only', text: ' (locked)' }),
  );
  // Polite: stepping along the string says which world the map has turned to.
  const now = h('p', { class: 'wbar-now', attrs: { 'aria-live': 'polite' } }, nowGlyph, nowName, nowLock);
  const all = h(
    'button',
    { class: 'wbar-all', attrs: { type: 'button', 'aria-label': 'All worlds' } },
    h('span', { class: 'ico', html: ICONS.worlds }),
    h('span', { class: 'wbar-all-label', text: 'Worlds', attrs: { 'aria-hidden': true } }),
  );
  const bar = h('div', { class: 'wbar', attrs: { role: 'group', 'aria-label': 'World on the map' } }, previous, now, next, all);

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
    blurb: (zone) => zoneBlurb(zone, options.content),
    onPeek: peek,
  });

  /* A world not reached yet: what it takes, and a tile for where that starts. */
  const lockedTitle = h('span');
  const lockedText = h('p', { class: 'map-locked-text', attrs: { id: 'map-locked-text' } });
  const lockedPlaces = h('p', 'map-locked-places');
  const wayItem = h('li');
  const wayTiles = new Map<ZoneId, TravelTile>();
  const locked = h(
    'div',
    { class: 'map-locked', attrs: { hidden: true } },
    h('p', 'map-locked-h', h('span', { class: 'ico', html: ICONS.lock }), lockedTitle),
    lockedText,
    lockedPlaces,
    h('p', { class: 'travel-h', text: 'The way there', attrs: { id: 'map-locked-way' } }),
    h('ul', { class: 'travel-list', attrs: { 'aria-labelledby': 'map-locked-way' } }, wayItem),
  );

  /** The tile for where the way to a locked world starts: the port a ship stands at, or, while the lander is still to be stacked, the port the rover is at (its launch plate is there). */
  function wayTile(port: ZoneDef): TravelTile {
    let tile = wayTiles.get(port.id);
    if (!tile) {
      tile = travelTile(port, { onTravel: options.onTravel });
      tile.button.setAttribute('aria-describedby', 'map-locked-text');
      wayTiles.set(port.id, tile);
    }
    if (wayItem.firstChild !== tile.button) wayItem.replaceChildren(tile.button);
    return tile;
  }

  const records = h(
    'button',
    { class: 'btn btn-ghost btn-small map-records', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.medal }),
    h('span', { text: 'Records' }),
  );
  records.addEventListener('click', options.onRecords);

  /* The world picker, in place of the map. */
  const picker = createWorldPicker({
    label: 'Show the map of',
    content: options.content,
    onSelect: (id) => {
      fetchCode(id);
      showDetail();
    },
    onCommit: (id) => showMap(id),
  });
  /** Where the code of the worlds a quick trip could go to stands, as far as the picker has asked. */
  const code = createCodeWatch((id) => {
    if (!picking) return;
    picker.set(id, beadInfo(id));
    if (picker.selected === id) showDetail();
  });

  /** A world the visitor may travel to and that is not loaded: is there code to load? */
  function fetchCode(id: WorldId): void {
    const state = last;
    if (!state || !state.prefetch || id === state.world || !state.unlocked(id) || state.loadState(id) === 'ready' || state.unbuilt?.(id)) return;
    code.ask(id, state.prefetch);
  }
  const detail = createWorldDetail(options.content, 'map-detail');
  const see = h(
    'button',
    { class: 'btn btn-primary', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.map }),
    h('span', { text: 'Show its map' }),
  );
  see.addEventListener('click', () => showMap(picker.selected));
  const goLabel = h('span');
  const go = h('button', { class: 'btn btn-ghost', attrs: { type: 'button' } }, h('span', { class: 'ico', html: ICONS.travel }), goLabel);
  go.addEventListener('click', () => options.onTravel(WORLDS[picker.selected].home));
  detail.actions.append(see, go);

  // The visible note changes under the pointer; this one is the dialog's steady description.
  const describe = h('p', { class: 'sr-only', text: NOTE, attrs: { id: 'map-note' } });
  const mapView = [h('div', 'map-main', bar, figure), h('div', 'map-side', note, places.el, locked, records)];
  const pickerView = h('div', { class: 'map-worlds', attrs: { hidden: true } }, picker.el, detail.el);
  modal.body.append(...mapView, pickerView, describe);
  modal.el.setAttribute('aria-describedby', 'map-note');
  modal.foot.hidden = true;

  function beadInfo(id: WorldId): BeadInfo {
    const state = last;
    if (!state) return { state: 'new' };
    if (id === state.world) return { state: 'here' };
    const load = state.loadState(id);
    if (load === 'loading') return { state: 'loading' };
    if (state.unlocked(id)) {
      if (state.unbuilt?.(id)) return { state: 'locked', why: 'Not built yet' };
      const trouble = load === 'ready' ? null : codeTrouble(code.state(id));
      if (trouble) return { ...trouble, disabled: false };
      return { state: state.visited(id) ? 'visited' : 'new' };
    }
    return { state: 'locked', why: state.rocket?.built ? 'Go there first, by ship or flying the rover' : 'Go there first: fly the rover, or build the lander' };
  }

  function showDetail(): void {
    const state = last;
    if (!state) return;
    const id = picker.selected;
    detail.show(id, picker.info(id));
    // A quick trip goes to a world's home: only to one the visitor may travel to that has code to
    // load, and not to where they are.
    const reachable = id !== state.world && state.unlocked(id) && code.state(id) !== 'missing' && !state.unbuilt?.(id);
    go.hidden = !reachable;
    goLabel.textContent = 'Go there';
    go.setAttribute('aria-label', `Go to ${worldInSentence(WORLDS[id])}`);
  }

  function setPicking(on: boolean, direct = false): void {
    picking = on;
    pickerDirect = on && direct;
    for (const part of mapView) part.hidden = on;
    pickerView.hidden = !on;
    modal.el.dataset.mode = on ? 'worlds' : 'map';
    if (on) {
      code.retry();
      picker.sync(beadInfo);
      picker.select(shown, { quiet: true });
      picker.arm();
      fetchCode(shown);
      showDetail();
    }
    render();
  }

  function showMap(id: WorldId): void {
    shown = id;
    setPicking(false);
    all.focus({ preventScroll: true });
  }

  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  all.addEventListener('click', () => {
    setPicking(true);
    picker.focus();
  });

  function step(by: -1 | 1): void {
    if (picking) return;
    const beside = neighbours(shown);
    shown = (by < 0 ? beside.previous : beside.next).id;
    render();
  }

  function renderLocked(state: MapDialogState): void {
    const world = WORLDS[shown];
    const title = `${world.name} is out of reach for now`;
    lockedTitle.textContent = title;
    const rocket = state.rocket;
    const after = `Once you have landed, every place ${worldWhere(world)} is a fast-travel stop.`;
    let port: ZoneDef;
    if (rocket?.built) {
      // The ships fly: the way starts wherever one stands, and the rover's launch plate lies beside that pad.
      port = zoneById(WORLDS[rocket.at].port);
      const where = rocket.at === state.world ? '' : ` ${worldWhere(WORLDS[rocket.at])}`;
      lockedText.textContent = `A ship stands at ${port.name}${where}. Go aboard and pick ${worldInSentence(world)} at its helm, or fly the rover there from the launch plate beside the pad. ${after}`;
    } else {
      // The lander is still to be stacked, at the home world's port. The rover needs no ship: it
      // flies itself from the launch plate at the port of whichever world it is on, so the way starts there.
      port = zoneById(WORLDS[state.world].port);
      const yard = zoneById(WORLDS[HOME_WORLD].port);
      const yardWhere = state.world === HOME_WORLD ? '' : ` ${worldWhere(WORLDS[HOME_WORLD])}`;
      lockedText.textContent = `Fly the rover there from the launch plate at ${port.name}, beside the pad. Or build the Moon lander at the ${yard.name}${yardWhere}: stack its ${ROCKET.stages.length} sections, then drive aboard and pick ${worldInSentence(world)} at its helm. ${after}`;
    }
    lockedPlaces.textContent = `Waiting there: ${sentenceList(world.zones.map((zone) => zone.name))}.`;
    const tile = wayTile(port);
    const here = state.zone === port.id;
    tile.button.classList.toggle('is-here', here);
    if (here) tile.button.setAttribute('aria-current', 'location');
    else tile.button.removeAttribute('aria-current');
    describe.textContent = `${title}.`;
  }

  function render(): void {
    const state = last;
    if (!state) return;
    if (picking) {
      modal.setTitle('Worlds');
      describe.textContent = PICKER_NOTE;
      return;
    }
    const world = WORLDS[shown];
    const open = state.unlocked(shown);
    peek(null);
    modal.setTitle(`Map of ${worldInSentence(world)}`);

    const beside = neighbours(shown);
    previousName.textContent = worldShortName(beside.previous);
    previous.setAttribute('aria-label', `Previous world: ${beside.previous.name}`);
    nextName.textContent = worldShortName(beside.next);
    next.setAttribute('aria-label', `Next world: ${beside.next.name}`);
    if (nowName.textContent !== worldShortName(world)) {
      nowName.textContent = worldShortName(world);
      nowGlyph.innerHTML = planetSvg(world.words.glyph);
    }
    nowLock.hidden = open;

    note.hidden = !open;
    places.el.hidden = !open;
    locked.hidden = open;
    lockBadge.hidden = open;
    figure.classList.toggle('is-locked', !open);
    const waking = open ? state.waking(shown) : undefined;
    if (open) {
      places.sync({ zone: state.zone, world: shown, waking }, options.activities);
      describe.textContent = NOTE;
    } else {
      renderLocked(state);
    }

    const size = figure.clientWidth;
    if (size > 0) {
      map.render(size, {
        world,
        labels: size >= 300 ? 'full' : 'short',
        interactables: open ? state.interactables : undefined,
        currentZone: state.zone,
        waking,
      });
      map.draw(state.x, state.z, state.heading, shown === state.world);
    }
  }

  return {
    modal,
    refresh(state) {
      last = state;
      if (state.opening) {
        shown = state.world;
        setPicking(state.picker === true, true);
        return;
      }
      if (picking) {
        picker.sync(beadInfo);
        showDetail();
      }
      render();
    },
    back() {
      if (!picking) return false;
      // Opened straight at the picker: there is no map to step back to.
      const direct = pickerDirect;
      setPicking(false);
      if (direct) return false;
      all.focus({ preventScroll: true });
      return true;
    },
    nav: (dx, dy) => picking && (picker.nav(dx, dy) || stepToPicker(picker, detail, dy)),
    accept: () => picking && picker.accept(),
    step,
    focus() {
      if (picking) picker.focus();
      else modal.focusInitial();
    },
  };
}

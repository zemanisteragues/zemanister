/**
 * The destination chooser: "Where to?", asked before anything of a trip has begun. Two things
 * ask it ('flight:choose'), and the line over the question says which: a pad aboard a ship
 * ("By ship"), and the launch plate, for the rover's own flight ("Flying the rover"). An
 * ordinary dialog: the game is paused while it is open.
 *
 * It offers every world a trip made that way could go to right now (`canFly(id, way)`: the
 * ships wait for the lander to be complete, the rover's own flight does not); the world being
 * left is shown as "here" and is no destination. The world in focus has its code fetched at
 * once, so a fetch that fails (offline, a chunk a new deploy renamed) shows on its bead before
 * any countdown.
 *
 * By ship there is one thing more to choose, under the picker: "The long way round", on which
 * every other world passes the windows once. It is a switch, and it is off each time the
 * dialog opens: a visitor who touches nothing arrives on time. The rover's own flight has no
 * such switch (it passes what lies on its way, and may go where it likes).
 *
 * While a Grand Tour's clock runs (core/tour.ts) the interface tells it two things more: the
 * world the tour would fly to next, which the picker then opens on, and which worlds are
 * toured in this run. A bead then says that ("Visited": toured; "New": still to tour) in place
 * of where the visitor has ever been, which is "Visited" on every bead for whoever holds the
 * stamps; the line over the question, the group's name and the note for a screen reader say
 * that this is so and how many worlds are left.
 *
 * It only reports: `onLaunch` with the world picked and whether the long way round was asked
 * for, `onCancel` for the two buttons that back out. Sending the flight its one answer,
 * whichever way the dialog closes, is the interface's (index.ts).
 *
 * Nothing here runs per frame and nothing is kept between visits. What a check reads is on
 * the page: the kicker (`#chooser .modal-kicker`), the go button's words (`.chooser-go`), the
 * long way round's row (`.chooser-tour`, hidden but by ship) and its switch's `aria-checked`.
 */
import { WORLDS, WORLD_LIST } from '../config';
import type { PortfolioContent } from '../content';
import type { FlightWay, WorldId } from '../types';
import { h } from './dom';
import { ICONS } from './icons';
import { createModal, type Modal } from './modal';
import { codeTrouble, createCodeWatch, createWorldDetail, createWorldPicker, stepToPicker, type BeadInfo, type CodeFetch } from './worlds';
import { worldShortName, worldWhere } from './zone-info';

export interface ChooserState {
  /** The world being left: shown, and not a destination. */
  from: WorldId;
  /** How the trip asked about is made: by ship (the default), or the rover flying itself. */
  way?: FlightWay;
  /** The world a Grand Tour suggests flying to next: the picker opens on it. Null or left out: no tour's clock is running. */
  suggest?: WorldId | null;
  /** Given while a Grand Tour's clock runs: is this world toured in this run? A bead then says that ('visited': toured; 'new': still to tour) in place of where the visitor has ever been. */
  toured?(id: WorldId): boolean;
  /** The visitor has been there. */
  visited(id: WorldId): boolean;
  /** A trip there could begin right now, made that way (`FlightApi.canFly`). The dialog always says which way it asks for. */
  canFly(id: WorldId, way?: FlightWay): boolean;
  /** There is nothing to load that world from yet (it has no pack): known at once, with no fetch. */
  unbuilt?(id: WorldId): boolean;
  /** Fetch a world's code without building it; null where the game cannot do that yet. */
  prefetch: CodeFetch | null;
  /** The dialog has just opened: pick the default destination and take the focus. */
  opening?: boolean;
}

export interface ChooserDialog {
  readonly modal: Modal;
  refresh(state: ChooserState): void;
  /** A step from the pad. True when the picker took it. */
  nav(dx: number, dy: number): boolean;
  /** The pad's A on a bead. True when the picker took it. */
  accept(): boolean;
  /** Put the focus on the destination in the picker. */
  focus(): void;
}

export interface ChooserOptions {
  content: PortfolioContent;
  /** `tour`: by ship, the long way round was asked for (always false for the rover's own flight). */
  onLaunch(to: WorldId, tour: boolean): void;
  onCancel(): void;
}

/** The go button ignores a press this soon after opening: the key that asked (at the pad, at the plate) may still be down. */
const ARM_MS = 300;

/** The line over the question, by who asked. */
const KICKER: Record<FlightWay, string> = { ship: 'By ship', rover: 'Flying the rover' };
/** The go button's verb, before the world's short name. */
const GO: Record<FlightWay, string> = { ship: 'Launch for', rover: 'Fly to' };
/** Its sign: the rover's own flight is the one made without a rocket. */
const GO_ICON: Record<FlightWay, string> = { ship: ICONS.rocket, rover: ICONS.arrow };
/** What a screen reader is told of the dialog as a whole. */
const NOTE: Record<FlightWay, string> = {
  ship: 'Pick a world with the arrow keys, then press Enter to launch. The long way round is a switch under the worlds. Escape stays here.',
  rover: 'Pick a world with the arrow keys, then press Enter to fly there. Escape stays here.',
};
const TOUR_LABEL = 'The long way round: every world passes the windows (about a minute longer)';
/** What the note gains while a Grand Tour's clock runs: the beads' two words mean something else then. */
const GRAND_TOUR_NOTE = 'In a Grand Tour, Visited marks the worlds already toured and New the ones still to tour.';

export function createChooserDialog(options: ChooserOptions): ChooserDialog {
  const modal = createModal({ id: 'chooser', kicker: KICKER.ship, title: 'Where to?' });

  const close = h('button', {
    class: 'icon-btn',
    html: `<span class="ico">${ICONS.close}</span>`,
    attrs: { type: 'button', 'aria-label': 'Stay here' },
  });
  close.addEventListener('click', options.onCancel);
  modal.headAction.append(close);

  let last: ChooserState | null = null;
  /** How the trip asked about is made, as the last `refresh` said. */
  let way: FlightWay = 'ship';
  /** By ship: the long way round is asked for. */
  let tour = false;
  /** The destination picked last time, offered again. */
  let lastPicked: WorldId | null = null;
  let openedAt = -Infinity;
  /** Where each world's code stands, as far as this dialog has asked. */
  const code = createCodeWatch((id) => {
    picker.set(id, infoFor(id));
    if (picker.selected === id) showDetail();
  });

  function infoFor(id: WorldId): BeadInfo {
    const state = last;
    if (!state) return { state: 'new' };
    if (id === state.from) return { state: 'here', disabled: true };
    if (!state.canFly(id, way)) return { state: 'locked', why: 'No trip there now', disabled: true };
    if (state.unbuilt?.(id)) return { state: 'locked', why: 'Not built yet', disabled: true };
    return codeTrouble(code.state(id)) ?? { state: (state.toured ? state.toured(id) : state.visited(id)) ? 'visited' : 'new' };
  }

  const picker = createWorldPicker({
    label: 'Fly to',
    content: options.content,
    onSelect: (id) => {
      fetchCode(id);
      showDetail();
    },
    onCommit: (id) => launch(id),
  });
  const detail = createWorldDetail(options.content, 'chooser-detail');

  // The long way round (by ship only): a row of the pause menu's settings, with their switch.
  const tourState = h('span', { class: 'switch-text', text: 'Off' });
  const tourSwitch = h(
    'button',
    { class: 'switch', attrs: { type: 'button', role: 'switch', 'aria-checked': false, 'aria-labelledby': 'chooser-tour' } },
    h('span', 'switch-track', h('span', 'switch-knob')),
    tourState,
  );
  tourSwitch.addEventListener('click', () => setTour(!tour));
  const tourRow = h('div', 'setting chooser-tour', h('span', { class: 'setting-label', text: TOUR_LABEL, attrs: { id: 'chooser-tour' } }), tourSwitch);

  function setTour(on: boolean): void {
    tour = on;
    tourSwitch.setAttribute('aria-checked', String(on));
    tourState.textContent = on ? 'On' : 'Off';
  }

  const goIcon = h('span', { class: 'ico', html: GO_ICON.ship });
  const launchLabel = h('span');
  const go = h(
    'button',
    { class: 'btn btn-primary chooser-go', attrs: { type: 'button' } },
    goIcon,
    launchLabel,
    h('kbd', { class: 'kbd kbd-dark for-keyboard', text: 'Enter', attrs: { 'aria-hidden': true } }),
    h('kbd', { class: 'kbd kbd-dark for-gamepad', text: 'A', attrs: { 'aria-hidden': true } }),
  );
  go.addEventListener('click', () => {
    if (performance.now() - openedAt > ARM_MS) launch(picker.selected);
  });
  const stayLabel = h('span', { text: 'Stay here' });
  const stay = h('button', { class: 'btn btn-ghost chooser-stay', attrs: { type: 'button' } }, stayLabel);
  stay.addEventListener('click', options.onCancel);
  detail.actions.append(go, stay);

  const describe = h('p', { class: 'sr-only', text: NOTE.ship, attrs: { id: 'chooser-note' } });
  modal.body.append(picker.el, tourRow, detail.el, describe);
  modal.el.setAttribute('aria-describedby', 'chooser-note');
  modal.foot.hidden = true;

  /** The dialog asks for another way than it last did: its words and its one switch follow. */
  function showWay(next: FlightWay): void {
    way = next;
    modal.setKicker(KICKER[way]);
    goIcon.innerHTML = GO_ICON[way];
    describe.textContent = NOTE[way];
    tourRow.hidden = way !== 'ship';
  }

  function showDetail(): void {
    const id = picker.selected;
    const info = picker.info(id);
    detail.show(id, info);
    const short = worldShortName(WORLDS[id]);
    launchLabel.textContent = info.state === 'failed' ? 'Try again' : `${GO[way]} ${short}`;
    go.disabled = info.disabled === true;
  }

  /** Have the code of the world in focus fetched; how that went shows on its bead. */
  function fetchCode(id: WorldId): void {
    const state = last;
    if (!state || !state.prefetch || id === state.from || !state.canFly(id, way) || state.unbuilt?.(id)) return;
    code.ask(id, state.prefetch);
  }

  function launch(id: WorldId): void {
    const info = picker.info(id);
    if (info.disabled) return;
    if (info.state === 'failed') {
      // Not into a countdown with no code to arrive on: ask for it again first.
      code.retry(id);
      fetchCode(id);
      return;
    }
    lastPicked = id;
    options.onLaunch(id, way === 'ship' && tour);
  }

  /** Where the picker opens: what a running Grand Tour suggests, else the last choice, else the nearest new world further out, else the nearest of any. */
  function defaultDestination(state: ChooserState): WorldId {
    const open = (id: WorldId): boolean => id !== state.from && state.canFly(id, way) && !state.unbuilt?.(id);
    if (state.suggest && open(state.suggest)) return state.suggest;
    if (lastPicked && open(lastPicked)) return lastPicked;
    const ids = WORLD_LIST.map((world) => world.id);
    const start = ids.indexOf(state.from);
    const outward = ids.map((_, i) => ids[(start + 1 + i) % ids.length]).filter(open);
    return outward.find((id) => !state.visited(id)) ?? outward[0] ?? state.from;
  }

  return {
    modal,
    refresh(state) {
      last = state;
      const asked = state.way ?? 'ship';
      if (asked !== way) showWay(asked);
      // A Grand Tour's clock runs: the line over the question, the group's name and the note say what the beads then mean and how many worlds are left.
      const left = state.toured ? WORLD_LIST.reduce((count, world) => count + (state.toured?.(world.id) ? 0 : 1), 0) : -1;
      modal.setKicker(left >= 0 ? `${KICKER[way]} · Grand Tour, ${left} left` : KICKER[way]);
      picker.el.setAttribute('aria-label', left >= 0 ? `Fly to · Grand Tour, ${left} left` : 'Fly to');
      describe.textContent = left >= 0 ? `${NOTE[way]} ${GRAND_TOUR_NOTE}` : NOTE[way];
      const stayText = `Stay ${worldWhere(WORLDS[state.from])}`;
      close.setAttribute('aria-label', stayText);
      stayLabel.textContent = stayText;
      if (state.opening) {
        openedAt = performance.now();
        // The long way round is asked for afresh each time: left alone, the trip is the short one.
        setTour(false);
        // A fetch that failed last time is tried again when its bead is next in focus.
        code.retry();
      }
      picker.sync(infoFor);
      if (state.opening) {
        const first = defaultDestination(state);
        picker.select(first, { quiet: true });
        picker.arm();
        fetchCode(first);
      }
      showDetail();
    },
    nav(dx, dy) {
      if (picker.nav(dx, dy)) return true;
      const active = document.activeElement;
      if (dy > 0 && way === 'ship' && active instanceof HTMLElement && picker.el.contains(active)) {
        // Down from a bead, by ship, where the string runs across (where it runs down, the
        // picker has taken the step already): the switch is next. A step by geometry passes
        // it, small at the far end of its row, and lands on the panel's buttons.
        tourSwitch.focus({ preventScroll: true });
        tourSwitch.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return true;
      }
      if (dy < 0 && active === tourSwitch) {
        // Up from the switch: to the bead that holds the picker's place, wherever on the string
        // that is (a step by geometry finds the close button, which stands straight above).
        picker.select(picker.selected, { focus: true });
        return true;
      }
      if (dy < 0 && way === 'ship' && active instanceof HTMLElement && detail.el.contains(active)) {
        // Up from the panel's buttons, by ship: the switch stands between them and the string.
        tourSwitch.focus({ preventScroll: true });
        tourSwitch.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return true;
      }
      return stepToPicker(picker, detail, dy);
    },
    accept: () => picker.accept(),
    focus: () => picker.focus(),
  };
}

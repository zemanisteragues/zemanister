/**
 * Pause / help overlay: controls for every device, settings, fast travel, the page view.
 *
 * The settings include Sound, Music, Graphics, Sharpness, View, Companion, Ghost runs, the college
 * link, the reader's checklist. Music, View, Companion and Ghost runs are each offered only once
 * `sync` has been told how they stand (their systems speak first); the checklist's row is its
 * own (checklist.ts) and is there only on the college link.
 */
import type { ActivitiesApi, CameraView, InputDevice, MusicLevel, QualityTier, Sharpness, WorldId, ZoneId } from '../types';
import { checklistRow } from './checklist';
import { collegeLinkRow } from './college';
import { CONTROLS, DEVICES, DEVICE_LABEL, INTERACT_CONTROL, bindingList } from './controls';
import { h } from './dom';
import { ICONS } from './icons';
import { createModal, type Modal } from './modal';
import { travelList } from './travel';

export interface PauseMenu {
  readonly modal: Modal;
  /**
   * `device` picks which controls reference is on show; omit it to leave the visitor's choice
   * alone. The travel list shows the places of `world` (the one the rover is on); the other
   * worlds are one button away, in the world picker.
   */
  sync(state: {
    muted: boolean;
    /** The score's level; left out or null: there is no score to set, and no control is offered. */
    music?: MusicLevel | null;
    /** The view of the rover that is chosen; left out or null: the rig has not said, and no control is offered. */
    view?: CameraView | null;
    tier: QualityTier;
    sharpness: Sharpness | null;
    adaptive: boolean;
    stats: boolean;
    zone: ZoneId | null;
    world: WorldId;
    /** Places of `world` that are not built yet. */
    waking?: ReadonlySet<string>;
    device?: InputDevice;
    /** The companion travels with the rover (true) or was sent home. Left out or null: there is none, and no switch is offered. */
    companion?: boolean | null;
    /** The ghosts of the visitor's best runs are drawn (true) or not, as 'ghost:change' last said. Left out or null: no ghost system has spoken, and no switch is offered. */
    ghosts?: boolean | null;
  }): void;
}

export interface PauseOptions {
  worldName: string;
  pageHref: string;
  activities: ActivitiesApi;
  onResume(): void;
  onMute(): void;
  /** Set the score's level (the Music control). Left out: no control is offered. */
  onMusic?(level: MusicLevel): void;
  /** Choose the view of the rover (the View control). Left out: no control is offered. */
  onView?(view: CameraView): void;
  /** Throw the companion's switch. */
  onCompanion(): void;
  /** Throw the "Ghost runs" switch. Left out, the row is still drawn once `sync` is told of ghosts, and does nothing. */
  onGhosts?(): void;
  onQuality(tier: QualityTier): void;
  onSharpness(level: Sharpness): void;
  onAdaptive(on: boolean): void;
  onStats(on: boolean): void;
  onTravel(id: ZoneId): void;
  onRecall(): void;
  onMap(): void;
  /** Open the world picker. */
  onWorlds(): void;
  onTools(): void;
  onRecords(): void;
  /** Open the passport: the way to it for a pad, which cannot reach the HUD's toolbar. */
  onPassport(): void;
  onPage(): void;
}

/** How an activity is started, in the words of whichever device is in use. */
function activityTip(): HTMLElement {
  const key = h('span', { attrs: { 'aria-hidden': true } });
  for (const device of DEVICES) key.append(h('kbd', { class: `kbd for-${device}`, text: INTERACT_CONTROL[device] }));
  return h(
    'p',
    'ctl-tip',
    h('strong', { text: 'Activities: ' }),
    'drive onto a start pad and press ',
    key,
    h('span', { class: 'sr-only', text: 'the interact control' }),
    ' to begin. Your best results are kept under Records.',
  );
}

const TIERS: readonly { tier: QualityTier; label: string }[] = [
  { tier: 'low', label: 'Low' },
  { tier: 'medium', label: 'Medium' },
  { tier: 'high', label: 'High' },
];

const MUSIC_LEVELS: readonly { level: MusicLevel; label: string }[] = [
  { level: 0, label: 'Off' },
  { level: 1, label: 'Low' },
  { level: 2, label: 'Mid' },
  { level: 3, label: 'High' },
];

const VIEWS: readonly { view: CameraView; label: string }[] = [
  { view: 'chase', label: 'Chase' },
  { view: 'cockpit', label: 'Cockpit' },
];

export function createPauseMenu(options: PauseOptions): PauseMenu {
  const modal = createModal({ id: 'pause', kicker: `${options.worldName} / help`, title: 'Paused' });

  const resume = h(
    'button',
    { class: 'btn btn-primary', attrs: { type: 'button', 'data-autofocus': true } },
    h('span', { class: 'ico', html: ICONS.play }),
    h('span', { text: 'Resume' }),
    h('kbd', { class: 'kbd kbd-dark for-keyboard', text: 'Esc', attrs: { 'aria-hidden': true } }),
  );
  resume.addEventListener('click', options.onResume);
  modal.headAction.append(resume);

  /* Controls: one reference per device, switched with a segmented control. */
  const deviceRadios = new Map<InputDevice, HTMLInputElement>();
  const deviceLists = new Map<InputDevice, HTMLElement>();
  const deviceSwitch = h('div', { class: 'seg seg-wide', attrs: { role: 'radiogroup', 'aria-label': 'Show controls for' } });
  const lists = h('div', 'ctl-lists');
  const showDevice = (device: InputDevice): void => {
    for (const [name, list] of deviceLists) list.hidden = name !== device;
    const radio = deviceRadios.get(device);
    if (radio) radio.checked = true;
  };
  for (const device of DEVICES) {
    const input = h('input', { attrs: { type: 'radio', name: 'zemanister-controls', value: device } });
    input.addEventListener('change', () => {
      if (input.checked) showDevice(device);
    });
    deviceRadios.set(device, input);
    deviceSwitch.append(h('label', 'seg-item', input, h('span', { text: DEVICE_LABEL[device] })));
    const list = bindingList(CONTROLS[device], 'binds');
    list.setAttribute('aria-label', `${DEVICE_LABEL[device]} controls`);
    deviceLists.set(device, list);
    lists.append(list);
  }
  const controls = h(
    'section',
    { class: 'pause-controls', attrs: { 'aria-labelledby': 'pause-controls-title' } },
    h('h3', { class: 'modal-h', text: 'Controls', attrs: { id: 'pause-controls-title' } }),
    deviceSwitch,
    lists,
    activityTip(),
  );

  /* Settings */
  const soundState = h('span', { class: 'switch-text', text: 'On' });
  const sound = h(
    'button',
    { class: 'switch', attrs: { type: 'button', role: 'switch', 'aria-checked': true, 'aria-labelledby': 'set-sound' } },
    h('span', 'switch-track', h('span', 'switch-knob')),
    soundState,
  );
  sound.addEventListener('click', options.onMute);

  const radios = new Map<QualityTier, HTMLInputElement>();
  const segments = h('div', 'seg');
  for (const { tier, label } of TIERS) {
    const input = h('input', { attrs: { type: 'radio', name: 'zemanister-quality', value: tier } });
    input.addEventListener('change', () => {
      if (input.checked) options.onQuality(tier);
    });
    radios.set(tier, input);
    segments.append(h('label', 'seg-item', input, h('span', { text: label })));
  }

  const settings = h(
    'section',
    { class: 'pause-settings', attrs: { 'aria-labelledby': 'pause-settings-title' } },
    h('h3', { class: 'modal-h', text: 'Settings', attrs: { id: 'pause-settings-title' } }),
    h('div', 'setting', h('span', { class: 'setting-label', text: 'Sound', attrs: { id: 'set-sound' } }), sound),
    h(
      'div',
      { class: 'setting', attrs: { role: 'radiogroup', 'aria-labelledby': 'set-quality' } },
      h('span', { class: 'setting-label', text: 'Graphics', attrs: { id: 'set-quality' } }),
      segments,
    ),
  );
  const detail = h('div', 'seg');
  const sharpnessRadios = ([0, 1, 2] as const).map(level => {
    const input = h('input', { attrs: { type: 'radio', name: 'zemanister-sharpness', value: String(level) } });
    input.addEventListener('change', () => {
      if (input.checked) options.onSharpness(level);
    });
    detail.append(h('label', 'seg-item', input, h('span', { text: ['Off', 'Mid', 'High'][level] })));
    return input;
  });
  const sharpnessRow = h('div', { class: 'setting', attrs: { role: 'radiogroup', 'aria-labelledby': 'set-sharpness' } },
    h('span', { class: 'setting-label', text: 'Sharpness', attrs: { id: 'set-sharpness' } }), detail);
  settings.append(sharpnessRow);
  function switchSetting(id: string, label: string, change: (on: boolean) => void) {
    const state = h('span', 'switch-text');
    const button = h(
      'button',
      { class: 'switch', attrs: { type: 'button', role: 'switch', 'aria-checked': false, 'aria-labelledby': id } },
      h('span', 'switch-track', h('span', 'switch-knob')),
      state,
    );
    function show(on: boolean) {
      button.setAttribute('aria-checked', String(on));
      state.textContent = on ? 'On' : 'Off';
    }
    button.addEventListener('click', () => {
      const on = button.getAttribute('aria-checked') !== 'true';
      show(on);
      change(on);
    });
    settings.append(h('div', 'setting', h('span', { class: 'setting-label', text: label, attrs: { id } }), button));
    return show;
  }
  const showAdaptive = switchSetting('set-adaptive', 'Adaptive graphics', options.onAdaptive);
  const showStats = switchSetting('set-stats', 'Performance stats', options.onStats);
  // The score's own level, apart from Sound: offered once `sync` has been told there is one.
  const musicRadios = new Map<MusicLevel, HTMLInputElement>();
  const musicSegments = h('div', 'seg');
  for (const { level, label } of MUSIC_LEVELS) {
    const input = h('input', { attrs: { type: 'radio', name: 'zemanister-music', value: String(level) } });
    input.addEventListener('change', () => {
      if (input.checked) options.onMusic?.(level);
    });
    musicRadios.set(level, input);
    musicSegments.append(h('label', 'seg-item', input, h('span', { text: label })));
  }
  const musicRow = h(
    'div',
    { class: 'setting', attrs: { role: 'radiogroup', 'aria-labelledby': 'set-music' } },
    h('span', { class: 'setting-label', text: 'Music', attrs: { id: 'set-music' } }),
    musicSegments,
  );
  musicRow.hidden = true;
  // Directly under Sound, above Graphics.
  sound.closest('.setting')?.after(musicRow);
  // The view of the rover (core/camera/seat.ts): offered once `sync` has been told which it is.
  const viewRadios = new Map<CameraView, HTMLInputElement>();
  const viewSegments = h('div', 'seg');
  for (const { view, label } of VIEWS) {
    const input = h('input', { attrs: { type: 'radio', name: 'zemanister-view', value: view } });
    input.addEventListener('change', () => {
      if (input.checked) options.onView?.(view);
    });
    viewRadios.set(view, input);
    viewSegments.append(h('label', 'seg-item', input, h('span', { text: label })));
  }
  const viewRow = h(
    'div',
    { class: 'setting', attrs: { role: 'radiogroup', 'aria-labelledby': 'set-view' } },
    h('span', { class: 'setting-label', text: 'View', attrs: { id: 'set-view' } }),
    viewSegments,
  );
  viewRow.hidden = true;
  // Directly under Graphics.
  segments.closest('.setting')?.after(viewRow);
  // The creature that travels with the rover: on unless the visitor sends it home. The row is
  // offered once `sync` has been told there is a companion to switch.
  const companionState = h('span', { class: 'switch-text', text: 'On' });
  const companion = h(
    'button',
    { class: 'switch', attrs: { type: 'button', role: 'switch', 'aria-checked': true, 'aria-labelledby': 'set-companion' } },
    h('span', 'switch-track', h('span', 'switch-knob')),
    companionState,
  );
  companion.addEventListener('click', options.onCompanion);
  const companionRow = h('div', 'setting', h('span', { class: 'setting-label', text: 'Companion', attrs: { id: 'set-companion' } }), companion);
  companionRow.hidden = true;
  settings.append(companionRow);
  // The ghosts of the visitor's best runs in the races (core/ghosts.ts): drawn unless the visitor
  // turns them off, and recorded either way. The row is offered once `sync` has been told how the
  // switch stands, which is when the ghost system has said so.
  const ghostsState = h('span', { class: 'switch-text', text: 'On' });
  const ghosts = h(
    'button',
    { class: 'switch', attrs: { type: 'button', role: 'switch', 'aria-checked': true, 'aria-labelledby': 'set-ghosts' } },
    h('span', 'switch-track', h('span', 'switch-knob')),
    ghostsState,
  );
  ghosts.addEventListener('click', () => options.onGhosts?.());
  const ghostsRow = h('div', 'setting', h('span', { class: 'setting-label', text: 'Ghost runs', attrs: { id: 'set-ghosts' } }), ghosts);
  ghostsRow.hidden = true;
  settings.append(ghostsRow);
  // Under them, in a row of the same shape, the college link to copy. Not a setting: it switches nothing.
  settings.append(collegeLinkRow());
  // On that link, under it: how much of the application has been seen, and the way to start over (checklist.ts).
  const seenRow = checklistRow();
  if (seenRow) settings.append(seenRow);

  /* Fast travel */
  const places = travelList({ prefix: 'pause', onTravel: options.onTravel, onWorlds: options.onWorlds });
  places.el.classList.add('travel-compact');
  const travel = h(
    'section',
    { class: 'pause-travel', attrs: { 'aria-labelledby': 'pause-travel-title' } },
    // The way to the other worlds sits beside the heading: they would not all fit the column.
    h('div', 'pause-travel-head', h('h3', { class: 'modal-h', text: 'Fast travel', attrs: { id: 'pause-travel-title' } }), places.worlds),
    places.el,
  );

  modal.body.append(controls, h('div', 'pause-side', settings, travel));

  /* Footer */
  // "Reset", as the notice and a run that ends with it say: a recall is what fetches a lost rover.
  const recall = h(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.recall }),
    h('span', { text: 'Reset rover' }),
  );
  recall.addEventListener('click', options.onRecall);
  const map = h(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.map }),
    h('span', { text: 'Open map' }),
  );
  map.addEventListener('click', options.onMap);
  const records = h(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.medal }),
    h('span', { text: 'Records' }),
  );
  records.addEventListener('click', options.onRecords);
  const passport = h(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.passport }),
    h('span', { text: 'Passport' }),
  );
  passport.addEventListener('click', options.onPassport);
  const page = h(
    'a',
    { class: 'btn btn-ghost', attrs: { href: options.pageHref } },
    h('span', { class: 'ico', html: ICONS.page }),
    h('span', { text: 'View as a simple page' }),
  );
  page.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    options.onPage();
  });
  const tools = h('button', { class: 'btn btn-ghost', attrs: { type: 'button', id: 'open-tools', 'aria-keyshortcuts': 'T' } },
    h('span', { class: 'ico', html: ICONS.world }), 'Tools', h('kbd', { class: 'kbd for-keyboard', text: 'T' }));
  tools.onclick = options.onTools;
  modal.foot.append(tools, recall, map, records, passport, page);

  return {
    modal,
    sync({ muted, music, view, tier, sharpness, adaptive, stats, zone, world, waking, device, companion: along, ghosts: drawn }) {
      if (device) showDevice(device);
      sharpnessRow.hidden = sharpness === null;
      if (sharpness !== null) sharpnessRadios[sharpness].checked = true;
      showAdaptive(adaptive);
      showStats(stats);
      sound.setAttribute('aria-checked', String(!muted));
      soundState.textContent = muted ? 'Off' : 'On';
      musicRow.hidden = music === undefined || music === null || options.onMusic === undefined;
      const musicRadio = music === undefined || music === null ? undefined : musicRadios.get(music);
      if (musicRadio) musicRadio.checked = true;
      viewRow.hidden = view === undefined || view === null || options.onView === undefined;
      const viewRadio = view ? viewRadios.get(view) : undefined;
      if (viewRadio) viewRadio.checked = true;
      companionRow.hidden = along === undefined || along === null;
      companion.setAttribute('aria-checked', String(along === true));
      companionState.textContent = along === true ? 'On' : 'Off';
      ghostsRow.hidden = drawn === undefined || drawn === null;
      ghosts.setAttribute('aria-checked', String(drawn === true));
      ghostsState.textContent = drawn === true ? 'On' : 'Off';
      const radio = radios.get(tier);
      if (radio) radio.checked = true;
      places.sync({ zone, world, waking }, options.activities);
    },
  };
}

/** Pause / help overlay: controls for every device, settings, fast travel, the page view. */
import type { ActivitiesApi, InputDevice, QualityTier, WorldId, ZoneId } from '../types';
import { CONTROLS, DEVICES, DEVICE_LABEL, INTERACT_CONTROL, bindingList } from './controls';
import { h } from './dom';
import { ICONS } from './icons';
import { createModal, type Modal } from './modal';
import { travelList } from './travel';

export interface PauseMenu {
  readonly modal: Modal;
  /**
   * `device` picks which controls reference is on show; omit it to leave the visitor's choice
   * alone. The travel list shows the places of `world` (the one the rover is on) and one
   * button for each other world the visitor has landed on.
   */
  sync(state: {
    muted: boolean;
    tier: QualityTier;
    zone: ZoneId | null;
    world: WorldId;
    unlocked(id: WorldId): boolean;
    device?: InputDevice;
  }): void;
}

export interface PauseOptions {
  worldName: string;
  pageHref: string;
  activities: ActivitiesApi;
  onResume(): void;
  onMute(): void;
  onQuality(tier: QualityTier): void;
  onTravel(id: ZoneId): void;
  onRecall(): void;
  onMap(): void;
  onRecords(): void;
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
    const input = h('input', { attrs: { type: 'radio', name: 'outpost-controls', value: device } });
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
    const input = h('input', { attrs: { type: 'radio', name: 'outpost-quality', value: tier } });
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

  /* Fast travel */
  const places = travelList({ prefix: 'pause', onTravel: options.onTravel, otherWorlds: true });
  places.el.classList.add('travel-compact');
  const travel = h(
    'section',
    { class: 'pause-travel', attrs: { 'aria-labelledby': 'pause-travel-title' } },
    // The other worlds sit beside the heading: a third group of tiles would not fit the column.
    h('div', 'pause-travel-head', h('h3', { class: 'modal-h', text: 'Fast travel', attrs: { id: 'pause-travel-title' } }), places.others),
    places.el,
  );

  modal.body.append(controls, h('div', 'pause-side', settings, travel));

  /* Footer */
  const recall = h(
    'button',
    { class: 'btn btn-ghost', attrs: { type: 'button' } },
    h('span', { class: 'ico', html: ICONS.recall }),
    h('span', { text: 'Recall rover' }),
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
  modal.foot.append(recall, map, records, page);

  return {
    modal,
    sync({ muted, tier, zone, world, unlocked, device }) {
      if (device) showDevice(device);
      sound.setAttribute('aria-checked', String(!muted));
      soundState.textContent = muted ? 'Off' : 'On';
      const radio = radios.get(tier);
      if (radio) radio.checked = true;
      places.sync({ zone, world, unlocked }, options.activities);
    },
  };
}

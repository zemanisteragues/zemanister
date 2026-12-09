/**
 * What the controls are called on each device. Mirrors the bindings in src/input
 * (keyboard.ts, gamepad.ts, touch.ts) and the orbit camera (drag / wheel / pinch).
 */
import type { InputDevice } from '../types';
import { h } from './dom';

export interface Binding {
  /** Key caps / button names shown side by side. */
  caps: readonly string[];
  /** An alternative set, shown after "or". */
  alt?: readonly string[];
  action: string;
}

export const DEVICE_LABEL: Record<InputDevice, string> = {
  keyboard: 'Keyboard',
  gamepad: 'Gamepad',
  touch: 'Touch',
};

export const DEVICES: readonly InputDevice[] = ['keyboard', 'gamepad', 'touch'];

/** The full reference shown in the pause overlay. */
export const CONTROLS: Record<InputDevice, readonly Binding[]> = {
  keyboard: [
    { caps: ['W', 'A', 'S', 'D'], alt: ['Arrows'], action: 'Drive and steer' },
    { caps: ['Space'], action: 'Hop' },
    { caps: ['Shift'], action: 'Boost (hold)' },
    { caps: ['X'], alt: ['B'], action: 'Handbrake (hold)' },
    { caps: ['Enter'], alt: ['E'], action: 'Interact' },
    { caps: ['R'], action: 'Recall the rover' },
    { caps: ['H'], action: 'Ping' },
    { caps: ['M'], action: 'Map and fast travel' },
    { caps: ['N'], action: 'Mute' },
    { caps: ['Esc'], alt: ['P'], action: 'Pause and help' },
    { caps: ['Drag'], action: 'Look around' },
    { caps: ['Scroll'], action: 'Zoom' },
  ],
  gamepad: [
    { caps: ['L stick'], action: 'Steer' },
    { caps: ['RT'], action: 'Drive' },
    { caps: ['LT'], action: 'Reverse' },
    { caps: ['A'], action: 'Hop' },
    { caps: ['RB'], action: 'Boost (hold)' },
    { caps: ['B'], action: 'Handbrake (hold)' },
    { caps: ['X'], action: 'Interact' },
    { caps: ['Y'], action: 'Recall the rover' },
    { caps: ['LB'], action: 'Ping' },
    { caps: ['Back'], action: 'Mute' },
    { caps: ['Start'], action: 'Pause and help' },
  ],
  touch: [
    { caps: ['Stick'], action: 'Drive and steer' },
    { caps: ['Hop'], action: 'Hop' },
    { caps: ['Boost'], action: 'Boost (hold)' },
    { caps: ['Brake'], action: 'Handbrake (hold)' },
    { caps: ['Use'], action: 'Interact' },
    { caps: ['Drag'], action: 'Look around' },
    { caps: ['Pinch'], action: 'Zoom' },
  ],
};

/** The few that matter in the first ten seconds: start screen and the fading HUD hints. */
export const ESSENTIALS: Record<InputDevice, readonly Binding[]> = {
  keyboard: [
    { caps: ['W', 'A', 'S', 'D'], action: 'Drive' },
    { caps: ['Space'], action: 'Hop' },
    { caps: ['Shift'], action: 'Boost' },
    { caps: ['Enter'], action: 'Use' },
    { caps: ['Drag'], action: 'Look' },
  ],
  gamepad: [
    { caps: ['L stick'], action: 'Steer' },
    { caps: ['RT'], action: 'Drive' },
    { caps: ['A'], action: 'Hop' },
    { caps: ['RB'], action: 'Boost' },
    { caps: ['X'], action: 'Use' },
  ],
  touch: [
    { caps: ['Stick'], action: 'Drive' },
    { caps: ['Buttons'], action: 'Hop, boost' },
    { caps: ['Drag'], action: 'Look' },
  ],
};

/** The fading HUD hints. On touch the stick and buttons label themselves, so less is said. */
export const HINTS: Record<InputDevice, readonly Binding[]> = {
  keyboard: ESSENTIALS.keyboard,
  gamepad: ESSENTIALS.gamepad,
  touch: [
    { caps: ['Stick'], action: 'Drive' },
    { caps: ['Drag'], action: 'Look around' },
  ],
};

/** What triggers the interact action, per device (the prompt on cards and chips). */
export const INTERACT_CAP: Record<InputDevice, string> = {
  keyboard: 'Enter',
  gamepad: 'X',
  touch: 'Tap',
};

/** What skips a cinematic, per device (the cap on its Skip button; the button itself takes the tap). */
export const SKIP_CAP: Record<InputDevice, string> = {
  keyboard: 'Enter',
  gamepad: 'A',
  touch: 'Tap',
};

/** The control that carries out the interact action, as the full reference names it. */
export const INTERACT_CONTROL: Record<InputDevice, string> = {
  keyboard: 'Enter',
  gamepad: 'X',
  touch: 'Use',
};

function caps(names: readonly string[]): HTMLElement {
  const group = h('span', 'keys');
  for (const name of names) group.append(h('kbd', { class: 'kbd', text: name }));
  return group;
}

/** `<li>` with key caps and what they do. */
export function bindingItem(binding: Binding): HTMLLIElement {
  const keys = h('span', 'bind-keys', caps(binding.caps));
  if (binding.alt) keys.append(h('span', { class: 'bind-or', text: 'or' }), caps(binding.alt));
  return h('li', 'bind', keys, h('span', { class: 'bind-action', text: binding.action }));
}

export function bindingList(bindings: readonly Binding[], className: string): HTMLUListElement {
  const list = h('ul', className);
  for (const binding of bindings) list.append(bindingItem(binding));
  return list;
}

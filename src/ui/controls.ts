/**
 * What the controls are called on each device. Mirrors the bindings in src/input
 * (keyboard.ts, gamepad.ts, touch.ts), the orbit camera (drag / wheel / pinch) and the view
 * from the rover's own eye (core/camera/seat.ts: the view key, the look keys, the glance).
 */
import type { GameEvents, InputDevice } from '../types';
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
    { caps: ['R'], action: 'Reset the rover' },
    { caps: ['H'], action: 'Ping' },
    { caps: ['M'], action: 'Map and fast travel' },
    { caps: ['N'], action: 'Mute' },
    { caps: ['C'], action: 'Photo mode' },
    { caps: ['V'], action: 'Cockpit view' },
    { caps: ['I', 'J', 'K', 'L'], action: 'Look round (cockpit view)' },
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
    { caps: ['Y'], action: 'Reset the rover' },
    { caps: ['LB'], action: 'Ping' },
    { caps: ['Back'], action: 'Mute' },
    { caps: ['D-pad up'], action: 'Cockpit view' },
    { caps: ['R stick'], action: 'Glance round (cockpit view)' },
    { caps: ['R stick'], action: 'Photo mode (press it)' },
    { caps: ['Start'], action: 'Pause and help' },
    { caps: ['D-pad'], alt: ['A', 'B'], action: 'Menus: move, choose, back' },
  ],
  touch: [
    { caps: ['Stick'], action: 'Drive and steer' },
    { caps: ['Hop'], action: 'Hop' },
    { caps: ['Boost'], action: 'Boost (hold)' },
    { caps: ['Brake'], action: 'Handbrake (hold)' },
    { caps: ['Use'], action: 'Interact' },
    { caps: ['Drag'], action: 'Look around' },
    { caps: ['Pinch'], action: 'Zoom' },
    { caps: ['Camera'], action: 'Photo mode (top bar)' },
    { caps: ['View'], action: 'Cockpit view (top bar)' },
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

/**
 * The fading HUD hints while the rover is weightless (`RoverApi.setWeightless`: inside the
 * black hole's tesseract, aboard a ship whose engines have cut, on its own flight between
 * worlds), in place of HINTS. The controls are the ones the visitor has in hand, but there
 * they thrust and turn, hop and boost are held to rise and to sink, and a pad's right stick
 * looks around as a drag does. On touch the two buttons rename themselves (input/touch.ts),
 * so less is said.
 */
export const DRIFT_HINTS: Record<InputDevice, readonly Binding[]> = {
  keyboard: [
    { caps: ['W', 'S'], action: 'Thrust' },
    { caps: ['A', 'D'], action: 'Turn' },
    { caps: ['Space'], action: 'Rise' },
    { caps: ['Shift'], action: 'Sink' },
    { caps: ['Drag'], action: 'Look' },
  ],
  gamepad: [
    { caps: ['RT', 'LT'], action: 'Thrust' },
    { caps: ['L stick'], action: 'Turn' },
    { caps: ['A'], action: 'Rise' },
    { caps: ['RB'], action: 'Sink' },
    { caps: ['R stick'], action: 'Look' },
  ],
  touch: [
    { caps: ['Stick'], action: 'Thrust and turn' },
    { caps: ['Drag'], action: 'Look around' },
  ],
};

/** The part of a ship's trip its helm is held in, as 'flight:helm' names it: going up, in open space, coming down. */
export type HelmLeg = GameEvents['flight:helm']['leg'];

/** What the helm has on every leg, after that leg's own lines: the view is the visitor's, and the way out is the pad. */
const HELM_KEYS: readonly Binding[] = [
  { caps: ['Drag'], action: 'Look' },
  // Zoomed all the way in the view is the bridge, through the glass nose; out, the ship from outside. The key that
  // hops goes from the one to the other (the rover is held and does not hop): for a keyboard with no wheel. And
  // so does the view key: at a helm it is the helm's switch and leaves the choice of view alone (core/camera.ts).
  { caps: ['Scroll'], alt: ['Space', 'V'], action: 'Bridge or outside' },
  { caps: ['Enter'], action: 'Leave the helm' },
];
const HELM_PAD: readonly Binding[] = [
  { caps: ['R stick'], action: 'Look' },
  // A pad has no zoom: the button that hops is its way between the two views (world/flight/helm.ts), and so is
  // its view button (the d-pad's up).
  { caps: ['A'], alt: ['D-pad up'], action: 'Bridge or outside' },
  { caps: ['X'], action: 'Leave the helm' },
];
const HELM_TOUCH: Binding = { caps: ['Drag'], action: 'Look around' };

/**
 * The HUD hints while the visitor has a ship's controls ('flight:helm'), in place of HINTS and
 * of DRIFT_HINTS, leg by leg. The controls are the ones in hand, and thrust hurries on every
 * leg as it does everywhere in this game; what each is CALLED follows what it does to the ship
 * there. Going up, thrust burns harder and its opposite eases off; coming down, thrust drops
 * the ship faster and its opposite brakes harder; in open space they are faster and slower,
 * and there is nothing to steer (the drift a helm steers against blows only over a world). On
 * touch the stick, Hop and the two buttons rename themselves (input/touch.ts), so less is said.
 */
export const FLIGHT_HINTS: Record<HelmLeg, Record<InputDevice, readonly Binding[]>> = {
  up: {
    keyboard: [
      { caps: ['A', 'D'], action: 'Steer' },
      { caps: ['W'], alt: ['Shift'], action: 'Burn harder' },
      { caps: ['S'], action: 'Ease off' },
      ...HELM_KEYS,
    ],
    gamepad: [
      { caps: ['L stick'], action: 'Steer' },
      { caps: ['RT'], alt: ['RB'], action: 'Burn harder' },
      { caps: ['LT'], action: 'Ease off' },
      ...HELM_PAD,
    ],
    touch: [{ caps: ['Stick'], action: 'Steer, burn, ease' }, HELM_TOUCH],
  },
  down: {
    keyboard: [
      { caps: ['A', 'D'], action: 'Steer' },
      { caps: ['W'], alt: ['Shift'], action: 'Drop faster' },
      { caps: ['S'], action: 'Brake harder' },
      ...HELM_KEYS,
    ],
    gamepad: [
      { caps: ['L stick'], action: 'Steer' },
      { caps: ['RT'], alt: ['RB'], action: 'Drop faster' },
      { caps: ['LT'], action: 'Brake harder' },
      ...HELM_PAD,
    ],
    touch: [{ caps: ['Stick'], action: 'Steer, drop, brake' }, HELM_TOUCH],
  },
  space: {
    keyboard: [{ caps: ['W'], alt: ['Shift'], action: 'Faster' }, { caps: ['S'], action: 'Slower' }, ...HELM_KEYS],
    gamepad: [{ caps: ['RT'], alt: ['RB'], action: 'Faster' }, { caps: ['LT'], action: 'Slower' }, ...HELM_PAD],
    touch: [{ caps: ['Stick'], action: 'Faster, slower' }, HELM_TOUCH],
  },
};

/**
 * Photo mode's own few, shown along its top edge while it is on (ui/photo.ts). There the
 * camera is a free orbit round the rover: the arrows turn it where there is no pointer to drag
 * with, a pad's right stick and triggers do what a drag and the wheel do.
 */
export const PHOTO_HINTS: Record<InputDevice, readonly Binding[]> = {
  keyboard: [
    { caps: ['Drag'], alt: ['Arrows'], action: 'Look around' },
    { caps: ['Scroll'], action: 'Zoom' },
    { caps: ['Esc'], alt: ['C'], action: 'Close' },
  ],
  gamepad: [
    { caps: ['R stick'], action: 'Look around' },
    { caps: ['LT', 'RT'], action: 'Zoom' },
    { caps: ['D-pad'], alt: ['A'], action: 'Settings' },
    { caps: ['B'], action: 'Close' },
  ],
  touch: [
    { caps: ['Drag'], action: 'Look around' },
    { caps: ['Pinch'], action: 'Zoom' },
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

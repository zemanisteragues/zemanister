import type { ControlState } from '../types';
import { NAV_DELAY, NAV_REPEAT, approach, clearAxes, neutralAxes, type ActionName, type InputHost } from './shared';

type Hold = 'forward' | 'reverse' | 'left' | 'right' | 'boost' | 'brake' | 'hop' | 'lookUp' | 'lookDown' | 'lookLeft' | 'lookRight';

// Physical key positions (event.code), so WASD sits under the same fingers on AZERTY, Dvorak …
const HOLD_KEYS: ReadonlyMap<string, Hold> = new Map<string, Hold>([
  ['KeyW', 'forward'],
  ['ArrowUp', 'forward'],
  ['KeyS', 'reverse'],
  ['ArrowDown', 'reverse'],
  ['KeyA', 'left'],
  ['ArrowLeft', 'left'],
  ['KeyD', 'right'],
  ['ArrowRight', 'right'],
  ['ShiftLeft', 'boost'],
  ['ShiftRight', 'boost'],
  ['KeyX', 'brake'],
  ['KeyB', 'brake'],
  // Also an action (below): the hop is sent once per press, the hold is for a weightless rover.
  ['Space', 'hop'],
  // The look keys (`KeyboardDevice.look`): they turn a view that is steered directly, not the rover.
  ['KeyI', 'lookUp'],
  ['KeyK', 'lookDown'],
  ['KeyJ', 'lookLeft'],
  ['KeyL', 'lookRight'],
]);

const ACTION_KEYS: ReadonlyMap<string, ActionName> = new Map<string, ActionName>([
  ['Space', 'hop'],
  ['KeyR', 'reset'],
  ['Enter', 'interact'],
  ['NumpadEnter', 'interact'],
  ['KeyE', 'interact'],
  ['KeyH', 'ping'],
  ['KeyN', 'mute'],
  ['KeyC', 'photo'],
  ['KeyV', 'view'],
  ['Escape', 'pause'],
  ['KeyP', 'pause'],
]);

/** Holds that mean "I am driving" (Shift is left out: Shift+Tab is focus navigation). */
const DRIVE_HOLDS: ReadonlySet<Hold> = new Set<Hold>(['forward', 'reverse', 'left', 'right']);

/** The same four in a dialog: which way they move the focus, as [dx, dy] on the screen. */
const NAV: Readonly<Record<Hold, readonly [number, number] | null>> = {
  forward: [0, -1],
  reverse: [0, 1],
  left: [-1, 0],
  right: [1, 0],
  boost: null,
  brake: null,
  hop: null,
  lookUp: null,
  lookDown: null,
  lookLeft: null,
  lookRight: null,
};

/** Keys whose default action scrolls the page. */
const SCROLL_KEYS: ReadonlySet<string> = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
/** Keys that natively activate a focused button or link. */
const ACTIVATION_KEYS: ReadonlySet<string> = new Set(['Space', 'Enter', 'NumpadEnter']);

const TYPING_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), ' +
  '[role="textbox"], [role="searchbox"], [role="combobox"], [role="listbox"], [role="slider"], [role="spinbutton"]';
const ACTIVATABLE_SELECTOR =
  'button, a[href], summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], ' +
  '[role="switch"], [role="checkbox"], [role="radio"], [role="option"]';

// Axis ramps in units per second: a tap gives a nudge, a hold reaches full lock in ~0.14 s.
const STEER_ATTACK = 7;
const STEER_RELEASE = 11;
const THROTTLE_ATTACK = 9;
const THROTTLE_RELEASE = 14;

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches(TYPING_SELECTOR));
}

function isActivatable(target: EventTarget | null): boolean {
  return target instanceof Element && target.matches(ACTIVATABLE_SELECTOR);
}

function ramp(value: number, target: number, attack: number, release: number, dt: number): number {
  // Reversing passes through centre at the release rate first, so a flick from full left
  // to full right is not slower than letting go and pressing again.
  if (value * target < 0) return approach(value, 0, release * dt);
  return approach(value, target, (target === 0 ? release : attack) * dt);
}

export interface KeyboardDevice {
  readonly axes: Readonly<ControlState>;
  /**
   * The look keys (I up, K down, J left, L right) as a pad's right stick reads: x +1 is right,
   * y +1 is down. Ramped like the steering (a held key is all or nothing, full in 0.14 s) and
   * zero while driving input is not live. One object, written by `update` (`InputApi.look.keys`).
   */
  readonly look: Readonly<{ x: number; y: number }>;
  update(dt: number, live: boolean): void;
  dispose(): void;
}

export function createKeyboard(host: InputHost): KeyboardDevice {
  const axes = neutralAxes();
  const look = { x: 0, y: 0 };
  const held = new Set<string>();
  const count: Record<Hold, number> = { forward: 0, reverse: 0, left: 0, right: 0, boost: 0, brake: 0, hop: 0, lookUp: 0, lookDown: 0, lookLeft: 0, lookRight: 0 };
  /** Order of the latest press per direction: with opposite keys held, the newer one wins. */
  const stamp: Record<Hold, number> = { forward: 0, reverse: 0, left: 0, right: 0, boost: 0, brake: 0, hop: 0, lookUp: 0, lookDown: 0, lookLeft: 0, lookRight: 0 };
  let sequence = 0;
  /** Codes whose keydown we cancelled; their keyup is cancelled too. */
  const claimed = new Set<string>();
  /** The visitor is moving focus with Tab (as opposed to having clicked something). */
  let keyboardNav = false;
  /**
   * In a dialog: the direction key that was pressed there (a key already held when the dialog
   * opened belongs to the driving), when it went down and when it last moved the focus (milliseconds).
   */
  let navCode = '';
  let navSince = 0;
  let navLast = 0;

  function releaseAll(): void {
    held.clear();
    claimed.clear();
    count.forward = count.reverse = count.left = count.right = count.boost = count.brake = count.hop = 0;
    count.lookUp = count.lookDown = count.lookLeft = count.lookRight = 0;
  }

  function axisTarget(positive: Hold, negative: Hold): number {
    const p = count[positive] > 0;
    const n = count[negative] > 0;
    if (p && n) return stamp[positive] > stamp[negative] ? 1 : -1;
    return p ? 1 : n ? -1 : 0;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) return;
    const code = event.code;
    if (code === 'Tab') {
      keyboardNav = true;
      return;
    }
    if (event.metaKey) {
      // macOS sends no keyup for keys released while Cmd is down; holding on to them would
      // leave the rover driving by itself after a Cmd shortcut.
      releaseAll();
      return;
    }
    if (event.ctrlKey || event.altKey) return;

    const hold = HOLD_KEYS.get(code);
    const action = ACTION_KEYS.get(code);
    if (!hold && !action) return;

    const target = event.target;
    if (isTyping(target)) {
      // Escape is not text: it may still close whatever dialog holds the field.
      if (code === 'Escape' && !event.repeat) host.action('pause', 'keyboard');
      return;
    }

    // In a dialog the direction keys move the focus. (A press the UI has dealt with itself was
    // cancelled and never gets here; Enter, Space and Escape keep their own ways in a dialog.)
    const nav = hold ? NAV[hold] : null;
    if (nav && host.inMenu()) {
      const now = performance.now();
      if (!event.repeat) {
        navCode = code;
        navSince = now;
        navLast = now;
        host.menu('nav', 'keyboard', nav[0], nav[1]);
      } else if (code === navCode && now - navSince >= NAV_DELAY && now - navLast >= NAV_REPEAT) {
        // The keyboard's own repeat is several times too quick for a menu: thin it out.
        navLast = now;
        host.menu('nav', 'keyboard', nav[0], nav[1]);
      }
    } else if (nav) {
      navCode = '';
    }

    const live = host.isLive();
    const onControl = ACTIVATION_KEYS.has(code) && isActivatable(target);
    // A control reached with Tab, or any control while a dialog or menu is up, keeps its own
    // Enter/Space. One that merely kept focus after a mouse click must not eat the hop key.
    if (onControl && (!live || keyboardNav)) return;

    if (live && (onControl || SCROLL_KEYS.has(code))) {
      event.preventDefault();
      claimed.add(code);
    }

    if (hold) {
      if (!held.has(code)) {
        held.add(code);
        if (count[hold]++ === 0) stamp[hold] = ++sequence;
        host.used('keyboard');
      }
      // Steering away hands the keyboard back to the game: without this, a keyboard-only
      // visitor who Tabbed to a HUD button could never hop again, Space would keep pressing it.
      if (live && DRIVE_HOLDS.has(hold) && target instanceof HTMLElement && isActivatable(target)) {
        keyboardNav = false;
        target.blur();
      }
    }
    // Not `else`: Space is a hold and an action at once. It is tracked as held above and
    // still sends its hop here, once per press.
    if (action && !event.repeat) host.action(action, 'keyboard');
  }

  function onKeyUp(event: KeyboardEvent): void {
    const code = event.code;
    // Space presses a focused button on keyup; cancel that half too rather than trust every
    // browser to tie it to the keydown we cancelled.
    if (claimed.delete(code)) event.preventDefault();
    if (!held.delete(code)) return;
    const hold = HOLD_KEYS.get(code);
    if (hold && count[hold] > 0) count[hold]--;
  }

  function onPointerDown(): void {
    keyboardNav = false;
  }

  function onVisibility(): void {
    if (document.hidden) releaseAll();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    axes,
    look,
    update(dt, live) {
      if (!live) {
        // Keys stay tracked (holding W through a pause resumes driving) but the ramp restarts.
        clearAxes(axes);
        look.x = look.y = 0;
        return;
      }
      axes.throttle = ramp(axes.throttle, axisTarget('forward', 'reverse'), THROTTLE_ATTACK, THROTTLE_RELEASE, dt);
      axes.steer = ramp(axes.steer, axisTarget('left', 'right'), STEER_ATTACK, STEER_RELEASE, dt);
      axes.brake = count.brake > 0;
      axes.boost = count.boost > 0;
      axes.hop = count.hop > 0;
      // The look keys, with the signs of a pad's right stick: right and down are +1.
      look.x = ramp(look.x, axisTarget('lookRight', 'lookLeft'), STEER_ATTACK, STEER_RELEASE, dt);
      look.y = ramp(look.y, axisTarget('lookDown', 'lookUp'), STEER_ATTACK, STEER_RELEASE, dt);
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAll);
      window.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('visibilitychange', onVisibility);
      releaseAll();
      clearAxes(axes);
      look.x = look.y = 0;
    },
  };
}

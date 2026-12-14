import type { ControlState } from '../types';
import {
  NAV_DELAY,
  NAV_REPEAT,
  clampUnit,
  clearAxes,
  deadZone,
  neutralAxes,
  shapeStick,
  type ActionName,
  type InputHost,
} from './shared';

/** The parts of a `Gamepad` the mapping reads: small enough to fake in a test. */
export interface GamepadLike {
  readonly connected: boolean;
  readonly mapping: string;
  readonly axes: ArrayLike<number>;
  readonly buttons: ArrayLike<{ readonly pressed: boolean; readonly value: number }>;
}

export interface PadFrame extends ControlState {
  /** Bit i is set while the button of `PAD_ACTIONS[i]` is down. */
  actions: number;
  /** In a dialog: MENU_ACCEPT while A is down, MENU_BACK while B is. */
  menu: number;
  /** In a dialog: where the d-pad (or, failing that, the left stick past half way) points. +1 is right and down. */
  navX: -1 | 0 | 1;
  navY: -1 | 0 | 1;
  /** The right stick, for a view that is steered directly (photo mode): +1 is right and down. */
  lookX: number;
  lookY: number;
}

export const MENU_ACCEPT = 1;
export const MENU_BACK = 2;

// Button and axis indices of the W3C "standard" gamepad layout.
const A = 0;
const B = 1;
const X = 2;
const Y = 3;
const LEFT_BUMPER = 4;
const RIGHT_BUMPER = 5;
const LEFT_TRIGGER = 6;
const RIGHT_TRIGGER = 7;
const BACK = 8;
const START = 9;
const RIGHT_STICK_PRESS = 11;
const DPAD_UP = 12;
const DPAD_DOWN = 13;
const DPAD_LEFT = 14;
const DPAD_RIGHT = 15;
const LEFT_STICK_X = 0;
const LEFT_STICK_Y = 1;
const RIGHT_STICK_X = 2;
const RIGHT_STICK_Y = 3;

/** Buttons that fire a discrete action on the way down. */
export const PAD_ACTIONS: readonly { readonly button: number; readonly action: ActionName }[] = [
  { button: A, action: 'hop' },
  { button: X, action: 'interact' },
  { button: Y, action: 'reset' },
  { button: START, action: 'pause' },
  { button: LEFT_BUMPER, action: 'ping' },
  { button: BACK, action: 'mute' },
  // The stick that turns the camera in photo mode is the one that is pressed to get there.
  { button: RIGHT_STICK_PRESS, action: 'photo' },
  // The view of the rover (not the left stick's press: that stick steers, and a hard turn must
  // not flip the view). Dropped in a dialog, where the d-pad moves the focus (the action is not live there).
  { button: DPAD_UP, action: 'view' },
];

const STICK_DEAD_ZONE = 0.18;
/** Worn sticks rarely reach ±1, so treat this much deflection as full lock. */
const STICK_FULL = 0.96;
const TRIGGER_DEAD_ZONE = 0.06;
/** Analogue buttons report a value before `pressed` flips on some pads. */
const PRESS_THRESHOLD = 0.5;

/** Axis movement that counts as "the visitor is using the gamepad". */
const ACTIVITY = 0.2;
/** How far the left stick must be pushed to move the focus in a dialog. */
const NAV_STICK = 0.5;

const sign = (value: number): -1 | 0 | 1 => (value > 0 ? 1 : value < 0 ? -1 : 0);

function down(pad: GamepadLike, index: number): boolean {
  const button = pad.buttons[index];
  return button !== undefined && (button.pressed || button.value > PRESS_THRESHOLD);
}

function trigger(pad: GamepadLike, index: number): number {
  const button = pad.buttons[index];
  if (button === undefined) return 0;
  // Digital triggers only report `pressed`.
  return deadZone(Math.max(button.value, button.pressed ? 1 : 0), TRIGGER_DEAD_ZONE);
}

/**
 * Pure mapping from one pad to driving axes and held action buttons, written into `out`.
 * Pads without the standard layout map to neutral: their button order is anybody's guess,
 * and devices that are not controllers at all sometimes turn up in the list.
 */
export function mapGamepad(pad: GamepadLike, out: PadFrame): PadFrame {
  clearAxes(out);
  out.actions = 0;
  out.menu = 0;
  out.navX = 0;
  out.navY = 0;
  out.lookX = 0;
  out.lookY = 0;
  if (!pad.connected || pad.mapping !== 'standard') return out;

  // Stick right is +X; steer is +1 to the left.
  out.steer = -shapeStick(deadZone(pad.axes[LEFT_STICK_X] ?? 0, STICK_DEAD_ZONE, STICK_FULL));
  out.throttle = trigger(pad, RIGHT_TRIGGER) - trigger(pad, LEFT_TRIGGER);
  out.brake = down(pad, B);
  out.boost = down(pad, RIGHT_BUMPER);
  // The button that hops (an action, below), as a hold: a weightless rover rises on it.
  out.hop = down(pad, A);
  for (let i = 0; i < PAD_ACTIONS.length; i++) {
    if (down(pad, PAD_ACTIONS[i].button)) out.actions |= 1 << i;
  }
  out.lookX = shapeStick(deadZone(pad.axes[RIGHT_STICK_X] ?? 0, STICK_DEAD_ZONE, STICK_FULL));
  out.lookY = shapeStick(deadZone(pad.axes[RIGHT_STICK_Y] ?? 0, STICK_DEAD_ZONE, STICK_FULL));

  // The same pad in a dialog: A chooses, B steps back, the d-pad or the stick moves the focus.
  if (down(pad, A)) out.menu |= MENU_ACCEPT;
  if (out.brake) out.menu |= MENU_BACK;
  out.navX = sign((down(pad, DPAD_RIGHT) ? 1 : 0) - (down(pad, DPAD_LEFT) ? 1 : 0));
  out.navY = sign((down(pad, DPAD_DOWN) ? 1 : 0) - (down(pad, DPAD_UP) ? 1 : 0));
  if (out.navX === 0 && out.navY === 0) {
    const x = pad.axes[LEFT_STICK_X] ?? 0;
    const y = pad.axes[LEFT_STICK_Y] ?? 0;
    // One axis at a time: the one the stick leans to most.
    if (Math.abs(x) >= Math.abs(y)) out.navX = Math.abs(x) > NAV_STICK ? sign(x) : 0;
    else out.navY = Math.abs(y) > NAV_STICK ? sign(y) : 0;
  }
  return out;
}

export interface GamepadDevice {
  readonly axes: Readonly<ControlState>;
  /**
   * The right stick and the triggers of every pad together, for a view that is steered
   * directly (`InputApi.look`): refreshed by every poll, all zero without a pad.
   */
  readonly look: Readonly<{ x: number; y: number; zoom: number }>;
  /** Read every connected pad: refreshes `axes` and fires actions for newly pressed buttons. */
  poll(): void;
  dispose(): void;
}

export function createGamepads(host: InputHost): GamepadDevice {
  const axes = neutralAxes();
  const look = { x: 0, y: 0, zoom: 0 };
  const frame: PadFrame = { throttle: 0, steer: 0, brake: false, boost: false, hop: false, actions: 0, menu: 0, navX: 0, navY: 0, lookX: 0, lookY: 0 };
  /** Action bits seen on the previous poll, per pad slot; and the same for the dialog buttons. */
  const previous: number[] = [];
  const previousMenu: number[] = [];
  let connected = 0;
  /** The direction held now, when it was first seen and when it last moved the focus (milliseconds). */
  let navX = 0;
  let navY = 0;
  let navSince = 0;
  let navLast = 0;
  /** A direction that was already held when the dialog opened belongs to the driving: it must be let go first. */
  let navArmed = false;
  /** B closed a dialog and is still down: it is not the handbrake until it has been let go. */
  let swallowBrake = false;

  /** Steer an open dialog with what the pads hold: a direction (with its repeat) and fresh presses of A and B. */
  function steerMenu(dx: number, dy: number, pressed: number): void {
    const open = host.inMenu();
    // The d-pad can hold two directions at once: keep to the axis already in use.
    if (dx !== 0 && dy !== 0) {
      if (navX !== 0) dy = 0;
      else dx = 0;
    }
    const now = performance.now();
    if (dx !== navX || dy !== navY) {
      navX = dx;
      navY = dy;
      navSince = now;
      navLast = now;
      navArmed = open;
      if (open && (dx !== 0 || dy !== 0)) host.menu('nav', 'gamepad', dx, dy);
    } else if (open && navArmed && (dx !== 0 || dy !== 0) && now - navSince >= NAV_DELAY && now - navLast >= NAV_REPEAT) {
      navLast = now;
      host.menu('nav', 'gamepad', dx, dy);
    }
    if (!open) return;
    if (pressed & MENU_ACCEPT) host.menu('accept', 'gamepad');
    // (Accepting may have closed the dialog: `menu` checks again.)
    if (pressed & MENU_BACK) {
      swallowBrake = true;
      host.menu('back', 'gamepad');
    }
  }

  /** Usable pads only: one we cannot map is not worth a snapshot every frame. */
  function countPads(): void {
    connected = 0;
    if (typeof navigator.getGamepads !== 'function') return;
    try {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (pad && pad.connected && pad.mapping === 'standard') connected++;
      }
    } catch {
      // Blocked by a permissions policy (embedded frame): carry on without gamepads.
    }
  }

  function onConnect(event: GamepadEvent): void {
    // Browsers reveal a pad on its first button press. Mark everything as already down so
    // that wake-up press does not also hop or pause.
    previous[event.gamepad.index] = -1;
    previousMenu[event.gamepad.index] = -1;
    countPads();
  }

  function onDisconnect(event: GamepadEvent): void {
    previous[event.gamepad.index] = 0;
    previousMenu[event.gamepad.index] = 0;
    countPads();
  }

  window.addEventListener('gamepadconnected', onConnect);
  window.addEventListener('gamepaddisconnected', onDisconnect);
  countPads();

  return {
    axes,
    look,
    poll() {
      clearAxes(axes);
      look.x = look.y = look.zoom = 0;
      // getGamepads() builds a fresh snapshot per call, so skip it entirely without a pad.
      if (connected === 0) return;
      let pads: (Gamepad | null)[];
      try {
        pads = navigator.getGamepads();
      } catch {
        connected = 0;
        return;
      }

      let throttle = 0;
      let steer = 0;
      let lookX = 0;
      let lookY = 0;
      let dx = 0;
      let dy = 0;
      let menuPressed = 0;
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (!pad) continue;
        mapGamepad(pad, frame);

        // The driving actions first: in a dialog they are dropped, and a press that closes
        // the dialog (below) must not hop or brake in the game it returns to.
        const pressed = frame.actions & ~(previous[i] ?? 0);
        previous[i] = frame.actions;
        for (let bit = 0; pressed >> bit !== 0; bit++) {
          if (pressed & (1 << bit)) host.action(PAD_ACTIONS[bit].action, 'gamepad');
        }
        menuPressed |= frame.menu & ~(previousMenu[i] ?? 0);
        previousMenu[i] = frame.menu;
        if (dx === 0 && dy === 0) {
          dx = frame.navX;
          dy = frame.navY;
        }

        throttle += frame.throttle;
        steer += frame.steer;
        lookX += frame.lookX;
        lookY += frame.lookY;
        if (frame.brake) axes.brake = true;
        if (frame.boost) axes.boost = true;
        if (frame.hop) axes.hop = true;
        if (
          frame.brake ||
          frame.boost ||
          Math.abs(frame.throttle) > ACTIVITY ||
          Math.abs(frame.steer) > ACTIVITY ||
          Math.abs(frame.lookX) > ACTIVITY ||
          Math.abs(frame.lookY) > ACTIVITY
        ) {
          host.used('gamepad');
        }
      }
      axes.throttle = clampUnit(throttle);
      axes.steer = clampUnit(steer);
      // The triggers that drive are the ones that move a steered view in and out.
      look.x = clampUnit(lookX);
      look.y = clampUnit(lookY);
      look.zoom = axes.throttle;
      steerMenu(dx, dy, menuPressed);
      if (swallowBrake) {
        if (axes.brake) axes.brake = false;
        else swallowBrake = false;
      }
    },
    dispose() {
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
      clearAxes(axes);
    },
  };
}

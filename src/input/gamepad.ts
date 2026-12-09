import type { ControlState } from '../types';
import { clampUnit, clearAxes, deadZone, neutralAxes, shapeStick, type ActionName, type InputHost } from './shared';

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
}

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
const LEFT_STICK_X = 0;

/** Buttons that fire a discrete action on the way down. */
export const PAD_ACTIONS: readonly { readonly button: number; readonly action: ActionName }[] = [
  { button: A, action: 'hop' },
  { button: X, action: 'interact' },
  { button: Y, action: 'reset' },
  { button: START, action: 'pause' },
  { button: LEFT_BUMPER, action: 'ping' },
  { button: BACK, action: 'mute' },
];

const STICK_DEAD_ZONE = 0.18;
/** Worn sticks rarely reach ±1, so treat this much deflection as full lock. */
const STICK_FULL = 0.96;
const TRIGGER_DEAD_ZONE = 0.06;
/** Analogue buttons report a value before `pressed` flips on some pads. */
const PRESS_THRESHOLD = 0.5;

/** Axis movement that counts as "the visitor is using the gamepad". */
const ACTIVITY = 0.2;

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
  if (!pad.connected || pad.mapping !== 'standard') return out;

  // Stick right is +X; steer is +1 to the left.
  out.steer = -shapeStick(deadZone(pad.axes[LEFT_STICK_X] ?? 0, STICK_DEAD_ZONE, STICK_FULL));
  out.throttle = trigger(pad, RIGHT_TRIGGER) - trigger(pad, LEFT_TRIGGER);
  out.brake = down(pad, B);
  out.boost = down(pad, RIGHT_BUMPER);
  for (let i = 0; i < PAD_ACTIONS.length; i++) {
    if (down(pad, PAD_ACTIONS[i].button)) out.actions |= 1 << i;
  }
  return out;
}

export interface GamepadDevice {
  readonly axes: Readonly<ControlState>;
  /** Read every connected pad: refreshes `axes` and fires actions for newly pressed buttons. */
  poll(): void;
  dispose(): void;
}

export function createGamepads(host: InputHost): GamepadDevice {
  const axes = neutralAxes();
  const frame: PadFrame = { throttle: 0, steer: 0, brake: false, boost: false, actions: 0 };
  /** Action bits seen on the previous poll, per pad slot. */
  const previous: number[] = [];
  let connected = 0;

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
    countPads();
  }

  function onDisconnect(event: GamepadEvent): void {
    previous[event.gamepad.index] = 0;
    countPads();
  }

  window.addEventListener('gamepadconnected', onConnect);
  window.addEventListener('gamepaddisconnected', onDisconnect);
  countPads();

  return {
    axes,
    poll() {
      clearAxes(axes);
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
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (!pad) continue;
        mapGamepad(pad, frame);

        const pressed = frame.actions & ~(previous[i] ?? 0);
        previous[i] = frame.actions;
        for (let bit = 0; pressed >> bit !== 0; bit++) {
          if (pressed & (1 << bit)) host.action(PAD_ACTIONS[bit].action, 'gamepad');
        }

        throttle += frame.throttle;
        steer += frame.steer;
        if (frame.brake) axes.brake = true;
        if (frame.boost) axes.boost = true;
        if (frame.brake || frame.boost || Math.abs(frame.throttle) > ACTIVITY || Math.abs(frame.steer) > ACTIVITY) {
          host.used('gamepad');
        }
      }
      axes.throttle = clampUnit(throttle);
      axes.steer = clampUnit(steer);
    },
    dispose() {
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
      clearAxes(axes);
    },
  };
}

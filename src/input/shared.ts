import type { ControlState, InputDevice } from '../types';

export type ActionName = 'hop' | 'reset' | 'interact' | 'ping' | 'mute' | 'pause' | 'photo' | 'view';

/** What a device can ask of an open dialog: move the focus, press what has it, step back. */
export type MenuAction = 'nav' | 'accept' | 'back';

/**
 * A direction held in a dialog moves the focus at once, again after NAV_DELAY milliseconds and
 * then every NAV_REPEAT (see 'ui:nav' in types.ts).
 */
export const NAV_DELAY = 380;
export const NAV_REPEAT = 130;

/** What each device (keyboard, gamepad, touch) needs from the input system that owns it. */
export interface InputHost {
  /** Driving input is accepted right now: started, not paused, not locked by a dialog or a cinematic. */
  isLive(): boolean;
  lastDevice(): InputDevice;
  /** Record real activity on `device`. */
  used(device: InputDevice): void;
  /**
   * Record activity on `device` and emit `action:<name>` synchronously, if it is allowed right now.
   * Devices call this straight from their DOM event handler so a link opened by the action
   * still counts as user-initiated. During a cinematic hop, interact and pause send 'cine:skip'
   * instead, and everything but mute is otherwise dropped. Pause, mute and photo are sent
   * whatever owns the screen: the UI decides what they mean there. (The view key is not one of
   * those: in a dialog, in photo mode or behind a curtain it is dropped like the rest.)
   */
  action(name: ActionName, device: InputDevice): void;
  /** A dialog owns the input (`ctx.state.inputLocked`): directions steer it, not the rover. */
  inMenu(): boolean;
  /**
   * Steer the open dialog: emits 'ui:nav' { dx, dy } (dx +1 is right, dy +1 is down, as on the
   * screen), 'ui:accept' or 'ui:back', and records activity on `device`. Nothing is emitted
   * unless a dialog is open.
   */
  menu(kind: MenuAction, device: InputDevice, dx?: number, dy?: number): void;
}

export function neutralAxes(): ControlState {
  return { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
}

export function clearAxes(axes: ControlState): void {
  axes.throttle = 0;
  axes.steer = 0;
  axes.brake = false;
  axes.boost = false;
  axes.hop = false;
}

export function clampUnit(value: number): number {
  return value > 1 ? 1 : value < -1 ? -1 : value;
}

/** Move `value` towards `target` by at most `maxDelta`. */
export function approach(value: number, target: number, maxDelta: number): number {
  return value < target ? Math.min(value + maxDelta, target) : Math.max(value - maxDelta, target);
}

/**
 * Signed dead zone: nothing below `zone`, full output from `full` upwards, and the travel in
 * between rescaled so the output starts from zero instead of jumping at the edge of the zone.
 */
export function deadZone(value: number, zone: number, full = 1): number {
  const magnitude = Math.abs(value);
  if (!(magnitude > zone)) return 0; // also swallows NaN from a misbehaving device
  const scaled = Math.min((magnitude - zone) / (full - zone), 1);
  return value < 0 ? -scaled : scaled;
}

/** Softer response around the centre for sticks, keeping full output at full deflection. */
export function shapeStick(value: number): number {
  return value * (0.6 + 0.4 * Math.abs(value));
}

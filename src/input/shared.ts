import type { ControlState, InputDevice } from '../types';

export type ActionName = 'hop' | 'reset' | 'interact' | 'ping' | 'mute' | 'pause';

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
   * instead, and everything but mute is otherwise dropped.
   */
  action(name: ActionName, device: InputDevice): void;
}

export function neutralAxes(): ControlState {
  return { throttle: 0, steer: 0, brake: false, boost: false };
}

export function clearAxes(axes: ControlState): void {
  axes.throttle = 0;
  axes.steer = 0;
  axes.brake = false;
  axes.boost = false;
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

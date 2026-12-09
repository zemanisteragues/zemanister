/**
 * Trauma-based screen shake: hits add trauma, trauma decays linearly, and the visible shake is
 * trauma squared — so small bumps barely register while big ones still settle quickly.
 */

const DEG = Math.PI / 180;

/** Seconds for full trauma to drain. */
const DECAY_SECONDS = 0.75;
/** Peak angular offsets at full trauma, radians. */
const MAX_YAW = 1.1 * DEG;
const MAX_PITCH = 1 * DEG;
const MAX_ROLL = 1.8 * DEG;

export interface Shake {
  /** Current angular offsets in radians. All zero when nothing is shaking. */
  readonly yaw: number;
  readonly pitch: number;
  readonly roll: number;
  readonly active: boolean;
  add(amount: number): void;
  update(dt: number): void;
  clear(): void;
}

export function createShake(enabled: boolean): Shake {
  let trauma = 0;
  let time = 0;

  const shake = {
    yaw: 0,
    pitch: 0,
    roll: 0,
    active: false,

    add(amount: number): void {
      if (!enabled || !(amount > 0)) return;
      trauma = Math.min(1, trauma + amount);
    },

    update(dt: number): void {
      if (trauma <= 0) {
        if (shake.active) shake.clear();
        return;
      }
      time += dt;
      trauma = Math.max(0, trauma - dt / DECAY_SECONDS);
      const power = trauma * trauma;
      // Two detuned sines per axis: smooth, never repeats visibly within one shake, costs nothing.
      shake.yaw = power * MAX_YAW * (0.62 * Math.sin(time * 47.3 + 1.7) + 0.38 * Math.sin(time * 71.9 + 0.3));
      shake.pitch = power * MAX_PITCH * (0.62 * Math.sin(time * 53.1 + 4.2) + 0.38 * Math.sin(time * 83.7 + 2.9));
      shake.roll = power * MAX_ROLL * (0.62 * Math.sin(time * 41.7 + 5.5) + 0.38 * Math.sin(time * 67.3 + 1.1));
      shake.active = true;
    },

    clear(): void {
      trauma = 0;
      shake.yaw = 0;
      shake.pitch = 0;
      shake.roll = 0;
      shake.active = false;
    },
  };
  return shake;
}

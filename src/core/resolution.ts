/**
 * Adaptive rendering only changes the number of pixels the canvas draws. The DOM,
 * camera aspect, quality tier and physics keep their dimensions and rates. Step
 * down quickly under sustained load and probe upwards slowly, backing off if a
 * probe was too ambitious. One isolated hitch must never reallocate the buffers.
 */
import type { QualityTier } from '../types';

export const TARGET_MS = 1000 / 60;
const PIXELS = { high: 2_300_000, medium: 1_500_000, low: 900_000 };
const STEPS = [1, 0.88, 0.76, 0.65] as const;
// One optional step above the starting budget. A 16% increase per axis
// costs at most 35% more pixels, and never exceeds the display's resolution.
const MAX_DETAIL = 1.16;
export const MAX_ADAPTIVE_PIXELS = Math.ceil(PIXELS.high * MAX_DETAIL ** 2);

export function cappedRatio(width: number, height: number, native: number, tier: QualityTier): number {
  return Math.min(native, Math.sqrt(PIXELS[tier] / Math.max(1, width * height)));
}

export class Resolution {
  private step = 0;
  private ceiling = 1;
  private spare = 0;
  private retry = 0;
  private elapsed = 0;
  private count = 0;
  private over = 0;
  private halfRateFrames = 0;
  private halfRateSeconds = 0;
  private steady30 = false;
  private cpu = 0;
  private slow = 0;
  private easy = 0;
  private cooldown = 0;
  private recovery = 9;
  private sinceUp = Infinity;
  pressure = false;

  get scale(): number { return this.step < 0 ? this.ceiling : STEPS[this.step]; }
  /** Called at resize. Avoid a whole buffer reallocation for a tiny difference. */
  viewport(native: number, base: number): void {
    this.ceiling = native >= base * 1.05 ? Math.min(MAX_DETAIL, native / base) : 1;
    if (this.ceiling === 1 && this.step < 0) this.step = 0;
  }
  /** Evidence of a stable browser cadence after a resolution probe. */
  get limitedByClock(): boolean { return this.steady30; }

  /** Discard partial samples after a pause, load or tab switch. Keep an
   * established clock until the first full window rechecks it, so opening
   * the map doesn't cause another series of resolution changes. */
  interrupt(): void {
    this.elapsed = this.count = this.over = this.cpu = this.slow = this.easy = 0;
    this.halfRateFrames = this.halfRateSeconds = this.spare = 0;
    this.pressure = false;
  }

  reset(): void {
    this.interrupt();
    this.steady30 = false;
    this.step = this.cooldown = this.retry = 0;
    this.sinceUp = Infinity;
    this.recovery = 9;
  }

  /** Milliseconds from the actual animation clock, before any simulation clamp. */
  observe(ms: number, cpuMs: number, gpuMs: number | null): boolean {
    if (!(ms > 0) || ms > 250) return false;
    this.count++;
    this.elapsed += ms;
    if (ms > 1.23 * TARGET_MS) this.over++;
    if (Math.abs(ms - 2 * TARGET_MS) < 1) this.halfRateFrames++;
    this.cpu += cpuMs;
    if (this.elapsed < 1000) return false;

    const average = this.elapsed / this.count;
    const cpu = this.cpu / this.count;
    const late = this.over / this.count;
    // A browser can present exactly 30 frames/s regardless of the work in a
    // frame. Try reducing load first. If the same cadence persists with CPU
    // and GPU time to spare, restore pixels instead of stepping down forever.
    // Without a GPU timer require another full window of matching intervals.
    // Once confirmed, a single hitch can skew the mean by several ms. Keep
    // counting matching intervals so that outlier alone won't force a resize.
    const steady = this.halfRateFrames >= 0.95 * this.count &&
      (this.steady30 || Math.abs(average - 2 * TARGET_MS) < 1);
    this.halfRateSeconds = steady ? this.halfRateSeconds + 1 : 0;
    this.halfRateFrames = 0;
    if (this.steady30) {
      this.steady30 = steady && cpu < 20 && (gpuMs === null || gpuMs < 26);
    } else if (this.step > 0 && this.halfRateSeconds >= (gpuMs === null ? 4 : 3)) {
      this.steady30 = cpu < 12 && (gpuMs === null || gpuMs < 14);
    }
    this.elapsed = this.count = this.over = this.cpu = 0;
    this.sinceUp++;
    if (this.retry > 0) this.retry--;
    this.pressure = !this.steady30 && average > 19.2 && late >= 0.12;
    if (this.cooldown > 0) {
      this.cooldown--;
      return false;
    }
    // If game logic is filling the frame, shrinking the picture is unlikely to help.
    const cpuLimited = cpu > 0.8 * TARGET_MS && cpu > average * 0.66 && (gpuMs === null || gpuMs < cpu);
    // The timer is a moving average. Give it time to shed expensive startup
    // frames after the first probe, but keep cutting if the GPU is saturated.
    const probing = this.step > 0 && steady && this.halfRateSeconds < 6 && (gpuMs === null || gpuMs < 26);
    // Give up optional detail before a saturated GPU has to miss whole frames.
    const overBudget = this.step < 0 && gpuMs !== null && gpuMs > (this.steady30 ? 23 : 15.5);
    const down = overBudget || (this.pressure && !cpuLimited && !probing);
    const up = this.steady30
      ? cpu < 14 && (gpuMs === null || gpuMs < 18)
      : average < 17.8 && late < 0.045 && cpu < 12 && (gpuMs === null || gpuMs < 12.5);
    this.slow = down ? this.slow + 1 : 0;
    this.easy = up ? this.easy + 1 : 0;
    // Require measured GPU headroom as well as good presentation timing.
    // A fast processor alone tells us little about the cost of extra pixels.
    const room = this.step === 0 && this.ceiling > 1 && this.retry === 0 && up && cpu < 11 &&
      gpuMs !== null && gpuMs < (this.steady30 ? 15 : 10.5);
    this.spare = room ? this.spare + 1 : 0;
    if (this.slow >= (average >= 26 ? 1 : 2) && this.step < STEPS.length - 1) {
      if (this.step < 0) this.retry = 45;
      else if (this.sinceUp <= 6) this.recovery = Math.min(90, this.recovery * 2);
      this.step++;
    } else if (this.spare >= 5) {
      this.step = -1;
    } else if (this.step > 0 && this.easy >= (this.steady30 ? 3 : this.recovery)) {
      this.step--;
      this.sinceUp = 0;
    } else return false;
    this.cooldown = 1;
    this.slow = this.easy = this.spare = 0;
    return true;
  }
}

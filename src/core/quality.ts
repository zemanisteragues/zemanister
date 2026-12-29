import { STREAM } from '../contract/stream';
import { cappedRatio, Resolution } from './resolution';
import type { EventBus } from './events';
import type { GameEvents, QualityApi, QualitySettings, QualityTier, Sharpness } from '../types';

const STORAGE_KEY = 'zemanister.quality';
const ADAPTIVE_KEY = 'zemanister.adaptive';
const SHARPNESS_KEY = 'zemanister.sharpness';
const SHADOW_SIZE = { high: 2048, medium: 1536, low: 1024 };

const TIERS: Record<QualityTier, Omit<QualitySettings, 'tier' | 'pixelRatio'> & { maxPixelRatio: number }> = {
  low: { maxPixelRatio: 1, shadows: false, shadowMapSize: 1024, bloom: false, detail: 0.35 },
  medium: { maxPixelRatio: 1.5, shadows: true, shadowMapSize: 2048, bloom: true, detail: 0.7 },
  high: { maxPixelRatio: 2, shadows: true, shadowMapSize: 4096, bloom: true, detail: 1 },
};

const ORDER: QualityTier[] = ['low', 'medium', 'high'];

/** The watchdog takes the stream's reach down in this many steps before it gives up a tier. */
const REACH_STEPS = 2;
/**
 * The reach comes back one step after this many seconds of easy frames in a row, and three
 * times as slowly (up to the limit) after every return that did not last: a machine that
 * cannot hold the fuller reach is asked less and less often, so the two never chase each other.
 */
const CALM_SECONDS = 20;
const CALM_BACKOFF = 3;
const CALM_LIMIT = 600;
/** A return did not last when the watchdog steps down again within this many seconds of it. */
const RELAPSE_SECONDS = 30;
/**
 * Frames per second that count as easy: well clear of the lines below which the game steps
 * down (45 on the top tier, 27 otherwise; SLOW_FPS in core/game.ts).
 */
const EASY_FPS_TOP = 54;
const EASY_FPS = 36;
/** A frame longer than this says nothing about the machine (a tab switch, a load), seconds. */
const HITCH = 0.25;

function isTier(value: unknown): value is QualityTier {
  return value === 'low' || value === 'medium' || value === 'high';
}

function resolve(tier: QualityTier, adaptive: boolean): QualitySettings {
  const { maxPixelRatio, ...rest } = TIERS[tier];
  if (adaptive) rest.shadowMapSize = SHADOW_SIZE[tier];
  return { tier, pixelRatio: Math.min(window.devicePixelRatio || 1, maxPixelRatio), ...rest };
}

export class Quality implements QualityApi {
  readonly settings: QualitySettings;
  pinned = false;
  adaptive = true;
  sharpness: Sharpness = 2;
  readonly resolution = new Resolution();
  get scale(): number { return this.adaptive ? this.resolution.scale : 1; }
  get pressure(): boolean { return this.adaptive && this.resolution.pressure; }

  /** Steps the watchdog has taken off the stream's reach on this tier: 0 … REACH_STEPS. */
  private level = 0;
  private hold = CALM_SECONDS;
  private calm = 0;
  private sinceReturn = Infinity;
  private frames = 0;
  private time = 0;
  /** Asked before the reach is shortened: would the reach at this share take away anything worth the step? */
  private shrinkable: ((share: number) => boolean) | null = null;

  constructor(
    private readonly events: EventBus<GameEvents>,
    params: URLSearchParams,
    isTouch: boolean,
  ) {
    const fromUrl = params.get('q');
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
      this.adaptive = localStorage.getItem(ADAPTIVE_KEY) !== '0';
      const value = localStorage.getItem(SHARPNESS_KEY);
      if (value === '0' || value === '1') this.sharpness = value === '0' ? 0 : 1;
    } catch {
      /* storage unavailable */
    }
    let tier: QualityTier = isTouch ? 'medium' : 'high';
    if (isTier(fromUrl)) {
      tier = fromUrl;
      this.pinned = true;
    } else if (isTier(stored)) {
      tier = stored;
      this.pinned = true;
    }
    if (params.has('adaptive')) this.adaptive = params.get('adaptive') !== '0';
    this.settings = resolve(tier, this.adaptive);
  }

  setAdaptive(on: boolean): void {
    if (this.adaptive === on) return;
    this.adaptive = on;
    try {
      localStorage.setItem(ADAPTIVE_KEY, on ? '1' : '0');
    } catch { /* storage unavailable */ }
    this.set(this.settings.tier, false);
  }

  /** The display filter reads this directly. No tier event or world rebuild. */
  setSharpness(value: Sharpness): void {
    this.sharpness = value;
    try {
      localStorage.setItem(SHARPNESS_KEY, String(value));
    } catch { /* storage unavailable */ }
  }

  /** Only a true tier change rebuilds world detail. Resolution steps resize buffers alone. */
  viewport(width: number, height: number): number {
    const tier = this.settings.tier;
    const native = Math.min(window.devicePixelRatio || 1, TIERS[tier].maxPixelRatio);
    const base = this.adaptive ? cappedRatio(width, height, native, tier) : native;
    this.resolution.viewport(native, base);
    const ratio = Math.min(native, base * this.scale);
    return this.settings.pixelRatio = ratio;
  }

  /**
   * What the frame watchdog leaves of the stream's reach: 1, then down to STREAM.minReach in
   * equal steps. The stream multiplies it with the tier's own reach and reads it every frame
   * (no event: nothing else changes with it).
   */
  get reach(): number {
    return this.reachAt(this.level);
  }

  private reachAt(level: number): number {
    return 1 - (level * (1 - STREAM.minReach)) / REACH_STEPS;
  }

  /**
   * The stream says whether the reach at a smaller share would give anything up right now.
   * Where it would not (a world with nothing planted, ?stream=0, radii already down at the
   * touch ring), `stepDown` goes straight to the tier, as it did before there was a reach.
   */
  follow(shrinkable: (share: number) => boolean): void {
    this.shrinkable = shrinkable;
  }

  set(tier: QualityTier, pinned = true): void {
    this.resolution.reset();
    Object.assign(this.settings, resolve(tier, this.adaptive));
    // Every tier starts at its full reach: what it costs is not what the last one cost.
    this.level = 0;
    this.calm = 0;
    this.sinceReturn = Infinity;
    if (pinned) {
      this.pinned = true;
      try {
        localStorage.setItem(STORAGE_KEY, tier);
      } catch {
        /* storage unavailable */
      }
    }
    this.events.emit('quality:change', { settings: this.settings });
  }

  /**
   * Give something up because frames are slow (auto-tuning): first the stream's reach, in up
   * to two steps, since what is planted far away is the cheapest thing to lose; only then one
   * tier. A step of the reach that would take nothing worth it away (nothing is planted, or
   * the radii stand at the touch ring already) is skipped. Returns false when nothing is left
   * to give.
   */
  stepDown(): boolean {
    if (this.sinceReturn < RELAPSE_SECONDS) this.hold = Math.min(this.hold * CALM_BACKOFF, CALM_LIMIT);
    this.sinceReturn = Infinity;
    this.calm = 0;
    if (this.level < REACH_STEPS && this.shrinkable?.(this.reachAt(this.level + 1)) === true) {
      this.level++;
      return true;
    }
    const i = ORDER.indexOf(this.settings.tier);
    if (i <= 0) return false;
    this.set(ORDER[i - 1], false);
    return true;
  }

  /**
   * One driven frame of `dt` seconds (the stream calls it on every frame it gives the driving
   * budget: never while paused, behind a curtain, on the loading card or the start screen. A
   * world that loads during a played trip is observed like any driven frame, and a slow frame
   * there only puts the return off). This is how the reach comes back: one step after `hold`
   * seconds of easy frames in a row. A tier, once given up, does not come back by itself.
   */
  observe(dt: number): void {
    if (dt > HITCH) {
      this.frames = 0;
      this.time = 0;
      return;
    }
    this.frames++;
    this.time += dt;
    if (this.time < 1) return;
    const fps = this.frames / this.time;
    this.sinceReturn += this.time;
    this.frames = 0;
    this.time = 0;
    if (this.level === 0) return;
    this.calm = fps >= (this.settings.tier === 'high' ? EASY_FPS_TOP : EASY_FPS) ? this.calm + 1 : 0;
    if (this.calm < this.hold) return;
    this.level--;
    this.calm = 0;
    this.sinceReturn = 0;
  }
}

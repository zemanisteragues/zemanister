import type { EventBus } from './events';
import type { GameEvents, QualityApi, QualitySettings, QualityTier } from '../types';

const STORAGE_KEY = 'outpost.quality';

const TIERS: Record<QualityTier, Omit<QualitySettings, 'tier' | 'pixelRatio'> & { maxPixelRatio: number }> = {
  low: { maxPixelRatio: 1, shadows: false, shadowMapSize: 1024, bloom: false, detail: 0.35 },
  medium: { maxPixelRatio: 1.5, shadows: true, shadowMapSize: 2048, bloom: true, detail: 0.7 },
  high: { maxPixelRatio: 2, shadows: true, shadowMapSize: 4096, bloom: true, detail: 1 },
};

const ORDER: QualityTier[] = ['low', 'medium', 'high'];

function isTier(value: unknown): value is QualityTier {
  return value === 'low' || value === 'medium' || value === 'high';
}

function resolve(tier: QualityTier): QualitySettings {
  const { maxPixelRatio, ...rest } = TIERS[tier];
  return { tier, pixelRatio: Math.min(window.devicePixelRatio || 1, maxPixelRatio), ...rest };
}

export class Quality implements QualityApi {
  readonly settings: QualitySettings;
  pinned = false;

  constructor(
    private readonly events: EventBus<GameEvents>,
    params: URLSearchParams,
    isTouch: boolean,
  ) {
    const fromUrl = params.get('q');
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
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
    this.settings = resolve(tier);
  }

  set(tier: QualityTier, pinned = true): void {
    Object.assign(this.settings, resolve(tier));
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

  /** Drop one tier (auto-tuning). Returns false when already at the lowest. */
  stepDown(): boolean {
    const i = ORDER.indexOf(this.settings.tier);
    if (i <= 0) return false;
    this.set(ORDER[i - 1], false);
    return true;
  }
}

/**
 * A sampled page visit sends one summary. Read the existing rolling frame history
 * outside the game loop. The timer also captures load time for a visitor who
 * stays on the landing screen without starting a drive.
 */
import type { GameContext } from '../types';

const REPORT_AFTER_MS = 20_000;
const EARLY_FRAMES = 30;

export function optedOut(): boolean {
  const nav = window.navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1' || nav.doNotTrack === 'yes';
}

function rounded(value: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value * 10) / 10)) : 0;
}

export function sampleVitals(ctx: GameContext, rate: number): void {
  if (!(rate > 0 && rate <= 1) || optedOut() || Math.random() >= rate) return;

  // Pad activations from the keyboard, gamepad and HUD do not click an anchor.
  ctx.events.on('interact:activate', ({ item }) => {
    const name = item.id.startsWith('projects-') ? 'project' : item.id.startsWith('contact-') ? 'contact' : '';
    if (name && !optedOut()) void postVitals({ section: 'world', name, value: 1 });
  });

  ctx.events.once('ready', () => {
    // The window performance clock starts at navigation, before JS and physics load.
    const readyMs = Math.max(1, Math.round(window.performance.now()));
    if (readyMs > 3_600_000) return;

    let sent = false;
    const timer = window.setTimeout(() => report(false), REPORT_AFTER_MS);
    const leave = () => report(true);
    const visibility = () => { if (document.hidden) leave(); };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', visibility);

    async function report(early: boolean): Promise<void> {
      if (sent) return;
      const { samples, fps, low1, p95Ms } = ctx.performance.read();
      if (early && samples < EARLY_FRAMES) return;
      sent = true;
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', visibility);
      if (optedOut()) return;
      // Explicit allowlist. No location, browser details, identifiers or progress.
      await postVitals({
        readyMs, samples, tier: ctx.quality.settings.tier,
        fps: samples ? rounded(fps, 1000) : 0,
        low1: samples ? rounded(low1, 1000) : 0,
        p95Ms: samples ? rounded(p95Ms, 60_000) : 0,
      });
    }
  });
}

export async function postVitals(summary: Record<string, string | number>): Promise<void> {
  try {
    await window.fetch('/api/vitals', {
      method: 'POST', body: JSON.stringify(summary), headers: { 'Content-Type': 'application/json' },
      mode: 'same-origin', credentials: 'omit', referrer: '', referrerPolicy: 'strict-origin',
      redirect: 'error', keepalive: true,
    });
  } catch {
    // No retries. Offline play and blocked requests need no UI.
  }
}

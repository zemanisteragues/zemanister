/** Transient messages: the zone banner, the weak-signal warning and short notices. */
import type { ZoneDef } from '../config';
import { h } from './dom';
import { ICONS } from './icons';

export interface Toasts {
  readonly zone: HTMLElement;
  readonly signal: HTMLElement;
  readonly notice: HTMLElement;
  /** `world`: the arrival crossed worlds, so the banner names the world before what the place holds. */
  showZone(zone: ZoneDef, world?: string): void;
  /** `amount` 0 hides the warning; towards 1 the rover is about to be recalled. */
  setSignal(amount: number): void;
  /**
   * A short line for a few seconds. `icon` is trusted markup from ICONS. A notice replaces the
   * one on show, except one marked `keep`: that one is read to its end first, and the latest
   * to arrive meanwhile follows it.
   */
  showNotice(text: string, icon?: string, keep?: boolean): void;
  dispose(): void;
}

/** Long enough to read two words at a glance. */
const ZONE_MS = 3000;
const NOTICE_MS = 2600;
/** Longer notices stay a little longer: about this many milliseconds per character past a short line. */
const NOTICE_MS_PER_EXTRA_CHAR = 45;
const NOTICE_SHORT = 24;
const NOTICE_MAX_MS = 6000;
const SIGNAL_BARS = 5;
const LEVELS: string[] = Array.from({ length: SIGNAL_BARS + 1 }, (_, i) => String(i));

export function createToasts(): Toasts {
  const zoneKicker = h('span', 'toast-kicker');
  const zoneName = h('span', 'toast-name');
  // Seen, not spoken: arrivals are announced through the interface's one live region, so
  // a fast travel is not read out twice.
  const zone = h('div', { class: 'toast glass', attrs: { 'aria-hidden': true } }, zoneKicker, zoneName);

  const meter = h('span', { class: 'sig-meter', attrs: { 'aria-hidden': true } });
  for (let i = 0; i < SIGNAL_BARS; i++) meter.append(h('i'));
  const signal = h(
    'div',
    { class: 'sig glass', attrs: { role: 'alert' } },
    h('span', { class: 'ico', html: ICONS.signal }),
    h('span', 'sig-text', h('strong', { text: 'Signal weak' }), h('span', { text: 'Turn back' })),
    meter,
  );

  const noticeText = h('span', 'notice-text');
  const noticeIcon = h('span', 'ico');
  const notice = h(
    'div',
    { class: 'notice glass', attrs: { role: 'status', 'aria-live': 'polite' } },
    noticeIcon,
    noticeText,
  );

  /** The banner is too narrow for the place's name as things stand. (Measured: only as a place is announced.) */
  const nameCut = (): boolean => zoneName.scrollWidth > zoneName.clientWidth + 1;

  let zoneTimer = 0;
  let noticeTimer = 0;
  /** Until when the notice on show may not be replaced, and what waits behind it. */
  let keptUntil = 0;
  let waitingText = '';
  let waitingIcon = '';
  let signalOn = false;
  let level = -1;

  function showNotice(text: string, icon: string = ICONS.info, keep = false): void {
    const now = performance.now();
    if (!keep && now < keptUntil) {
      waitingText = text;
      waitingIcon = icon;
      return;
    }
    noticeText.textContent = text;
    noticeIcon.innerHTML = icon;
    notice.classList.add('is-on');
    window.clearTimeout(noticeTimer);
    const extra = Math.max(0, text.length - NOTICE_SHORT) * NOTICE_MS_PER_EXTRA_CHAR;
    const ms = Math.min(NOTICE_MS + extra, NOTICE_MAX_MS);
    keptUntil = keep ? now + ms : 0;
    noticeTimer = window.setTimeout(() => {
      keptUntil = 0;
      if (waitingText) {
        const next = waitingText;
        waitingText = '';
        showNotice(next, waitingIcon);
      } else {
        notice.classList.remove('is-on');
      }
    }, ms);
  }

  return {
    zone,
    signal,
    notice,
    showZone(def, world) {
      zoneKicker.textContent = world ? `${world} / ${def.subtitle}` : def.subtitle;
      zoneName.textContent = def.name;
      zone.style.setProperty('--zone', def.color);
      zone.classList.add('is-on');
      // The place's name comes first. Where the banner is narrow (a phone) and the line before
      // it leaves the name no room, that line is cut down: to the world alone on a crossing,
      // and to nothing if the name is still cut short.
      zoneKicker.hidden = false;
      if (world && nameCut()) zoneKicker.textContent = world;
      if (nameCut()) zoneKicker.hidden = true;
      window.clearTimeout(zoneTimer);
      zoneTimer = window.setTimeout(() => zone.classList.remove('is-on'), ZONE_MS);
    },
    setSignal(amount) {
      const on = amount > 0;
      if (on !== signalOn) {
        signalOn = on;
        signal.classList.toggle('is-on', on);
      }
      if (!on) return;
      // Strength falls as the rover drives further out; the last bar goes just before the recall.
      const bars = Math.max(0, Math.min(SIGNAL_BARS, Math.ceil((1 - amount) * SIGNAL_BARS)));
      if (bars !== level) {
        level = bars;
        meter.dataset.level = LEVELS[bars];
      }
    },
    showNotice,
    dispose() {
      window.clearTimeout(zoneTimer);
      window.clearTimeout(noticeTimer);
    },
  };
}

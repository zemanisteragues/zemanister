/**
 * The cinematic layer: letterbox bars, one caption line under the picture, a Skip button, a
 * sound button (the HUD's is hidden with the HUD), and a full-screen curtain for fades. The
 * curtain can carry a card of its own ("Approaching Mars", with the load's progress): it is
 * part of the curtain, so it is only ever seen as far as the curtain is drawn.
 *
 * It only draws. Whoever directs a cinematic keeps the clock and sends 'cine:*' events; the
 * interface (index.ts) passes them on to this layer. Nothing here waits on a transition to
 * end: every wait is a timer, so reduced motion (where the bars and the fades are cuts) and a
 * background tab cannot leave it half way.
 */
import { DEVICES, SKIP_CAP } from './controls';
import { h, releasePointerFocus } from './dom';
import { ICONS } from './icons';

export type CurtainColor = 'black' | 'white';

export interface CinematicLayer {
  readonly el: HTMLElement;
  /** Bars are on: between `begin` and `end`. */
  readonly active: boolean;
  /** The cinematic on show may be skipped. */
  readonly skippable: boolean;
  /** Opacity the curtain is at, or on its way to. */
  readonly curtain: number;
  /** Bars in, caption cleared, Skip offered when `skippable`. */
  begin(skippable: boolean): void;
  /** Set the line under the picture; an empty text clears it. */
  caption(text: string, kicker?: string): void;
  /**
   * Bring the curtain to `opacity` (0 … 1) over `seconds` (0 cuts). Works outside a cinematic
   * too. The colour is taken up at once, so change it while the curtain is clear.
   */
  fade(opacity: number, seconds: number, color?: CurtainColor): void;
  /** Bars out, caption and Skip gone. A curtain still drawn is lifted over a moment, not cut. */
  end(): void;
  /**
   * Words on the curtain while a world loads; null takes them away. `glyph` is trusted markup
   * (the world's small picture). The card shows only where the curtain is drawn.
   */
  transit(card: { kicker: string; title: string; glyph?: string } | null): void;
  /** The load's progress (0 … 1) and its step, under the card's title. */
  transitProgress(progress: number, label: string): void;
  setMuted(muted: boolean): void;
  /** No sound system: there is nothing to mute. */
  setAudio(available: boolean): void;
  dispose(): void;
}

export interface CinematicOptions {
  reducedMotion: boolean;
  onSkip(): void;
  onMute(): void;
}

/** A curtain left drawn when the cinematic ends lifts over this long. */
const END_FADE_SECONDS = 0.45;
/** The caption's own cross-fade; the old line is kept until it has faded out. */
const CAPTION_OUT_MS = 260;
/** After the bars have slid away (0.6 s in the stylesheet) the layer stops taking part in layout. */
const BARS_OUT_MS = 650;

export function createCinematicLayer(options: CinematicOptions): CinematicLayer {
  const transitGlyph = h('span', 'cine-transit-glyph');
  const transitKicker = h('span', 'cine-kicker');
  const transitTitle = h('span', 'cine-transit-title');
  const transitFill = h('i');
  const transitLabel = h('span', 'cine-transit-label');
  // Seen, not spoken here: the interface says it once through its live region.
  const transitCard = h(
    'div',
    { class: 'cine-transit', attrs: { hidden: true, 'aria-hidden': true } },
    transitGlyph,
    transitKicker,
    transitTitle,
    h('span', 'cine-transit-bar', transitFill),
    transitLabel,
  );
  const curtain = h('div', { class: 'cine-fade', attrs: { hidden: true, 'data-color': 'black' } }, transitCard);

  const kicker = h('span', 'cine-kicker');
  const text = h('span', 'cine-text');
  // Seen, not spoken here: the interface reads captions out through its one live region.
  const caption = h('p', { class: 'cine-caption', attrs: { 'aria-hidden': true } }, kicker, text);

  const cap = h('span', { class: 'cine-cap', attrs: { 'aria-hidden': true } });
  for (const device of DEVICES) cap.append(h('kbd', { class: `kbd for-${device}`, text: SKIP_CAP[device] }));
  const skip = h(
    'button',
    { class: 'cine-skip', attrs: { type: 'button', hidden: true } },
    cap,
    h('span', { text: 'Skip' }),
    h('span', { class: 'ico', html: ICONS.skip }),
  );
  skip.addEventListener('click', () => {
    options.onSkip();
    releasePointerFocus(skip);
  });

  const sound = h('button', {
    class: 'icon-btn cine-sound',
    html: `<span class="ico ico-on">${ICONS.soundOn}</span><span class="ico ico-off">${ICONS.soundOff}</span>`,
    attrs: { type: 'button', 'aria-label': 'Mute sound' },
  });
  sound.addEventListener('click', () => {
    options.onMute();
    releasePointerFocus(sound);
  });

  const top = h('div', 'cine-bar cine-top');
  const bottom = h('div', 'cine-bar cine-bottom', sound, caption, skip);
  const el = h('div', { class: 'cine', attrs: { hidden: true } }, curtain, top, bottom);
  el.inert = true;

  let active = false;
  let skippable = false;
  /** The bars are on the screen, or still sliding off it. */
  let barsShown = false;
  let fadeTarget = 0;
  let fadeTimer = 0;
  let captionTimer = 0;
  let barsTimer = 0;

  /** The layer is laid out only while it has something to show. */
  function settle(): void {
    if (!barsShown && curtain.hidden) el.hidden = true;
  }

  function fade(opacity: number, seconds: number, color: CurtainColor = 'black'): void {
    const target = Math.min(Math.max(Number.isFinite(opacity) ? opacity : 0, 0), 1);
    const time = options.reducedMotion || !Number.isFinite(seconds) ? 0 : Math.max(0, seconds);
    window.clearTimeout(fadeTimer);
    el.hidden = false;
    curtain.hidden = false;
    curtain.dataset.color = color;
    curtain.style.transitionDuration = `${time}s`;
    // Read the layout, so the fade starts from what is on the screen now (a curtain that was
    // hidden a moment ago would otherwise jump straight to its target).
    void curtain.offsetWidth;
    curtain.style.opacity = String(target);
    fadeTarget = target;
    if (target === 0) {
      fadeTimer = window.setTimeout(
        () => {
          curtain.hidden = true;
          settle();
        },
        time * 1000 + 60,
      );
    }
  }

  function setCaption(line: string, label: string): void {
    window.clearTimeout(captionTimer);
    if (!line) {
      // The words stay while they fade out.
      caption.classList.remove('is-on');
      return;
    }
    const write = (): void => {
      kicker.textContent = label;
      kicker.hidden = !label;
      text.textContent = line;
      caption.classList.add('is-on');
    };
    if (caption.classList.contains('is-on') && !options.reducedMotion) {
      // One line gives way to the next.
      caption.classList.remove('is-on');
      captionTimer = window.setTimeout(write, CAPTION_OUT_MS);
    } else {
      write();
    }
  }

  return {
    el,
    get active() {
      return active;
    },
    get skippable() {
      return skippable;
    },
    get curtain() {
      return fadeTarget;
    },
    begin(canSkip) {
      window.clearTimeout(barsTimer);
      window.clearTimeout(captionTimer);
      active = true;
      barsShown = true;
      skippable = canSkip;
      skip.hidden = !canSkip;
      caption.classList.remove('is-on');
      kicker.textContent = '';
      text.textContent = '';
      el.hidden = false;
      el.inert = false;
      // As for the curtain: the bars slide in from where they are, not from nowhere.
      void el.offsetWidth;
      el.classList.add('is-on');
    },
    caption(line, label = '') {
      setCaption(line.trim(), label.trim());
    },
    fade,
    end() {
      if (!active) return;
      active = false;
      skippable = false;
      window.clearTimeout(captionTimer);
      caption.classList.remove('is-on');
      el.classList.remove('is-on');
      el.inert = true;
      if (document.activeElement instanceof HTMLElement && el.contains(document.activeElement)) document.activeElement.blur();
      if (fadeTarget !== 0) fade(0, END_FADE_SECONDS, (curtain.dataset.color as CurtainColor | undefined) ?? 'black');
      window.clearTimeout(barsTimer);
      barsTimer = window.setTimeout(
        () => {
          barsShown = false;
          skip.hidden = true;
          settle();
        },
        options.reducedMotion ? 0 : BARS_OUT_MS,
      );
    },
    transit(card) {
      transitCard.hidden = card === null;
      if (!card) return;
      transitKicker.textContent = card.kicker;
      transitTitle.textContent = card.title;
      transitGlyph.innerHTML = card.glyph ?? '';
      transitGlyph.hidden = !card.glyph;
      transitFill.style.transform = 'scaleX(0.02)';
      transitLabel.textContent = '';
    },
    transitProgress(progress, label) {
      // Never quite empty: a sliver of bar reads as "working" from the first frame.
      const share = Math.min(Math.max(Number.isFinite(progress) ? progress : 0, 0.02), 1);
      transitFill.style.transform = `scaleX(${Math.round(share * 100) / 100})`;
      if (label) transitLabel.textContent = label;
    },
    setMuted(muted) {
      sound.classList.toggle('is-muted', muted);
      sound.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    },
    setAudio(available) {
      sound.hidden = !available;
    },
    dispose() {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(captionTimer);
      window.clearTimeout(barsTimer);
      el.remove();
    },
  };
}

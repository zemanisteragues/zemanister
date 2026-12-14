/** Tiny DOM helpers: the interface is plain elements, no framework. */

export type Child = Node | string | null | undefined | false;

export interface Props {
  class?: string;
  /** Set as textContent, so content strings can never inject markup. */
  text?: string;
  /** Trusted, static markup only (the inline icons). */
  html?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | string | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (typeof props === 'string') {
    el.className = props;
  } else if (props) {
    if (props.class) el.className = props.class;
    if (props.text !== undefined) el.textContent = props.text;
    if (props.html !== undefined) el.innerHTML = props.html;
    if (props.attrs) {
      for (const name in props.attrs) {
        const value = props.attrs[name];
        if (value === null || value === undefined) continue;
        // ARIA states are spelled out ("true"/"false"); other booleans are presence attributes.
        if (typeof value === 'boolean' && !name.startsWith('aria-')) {
          if (value) el.setAttribute(name, '');
          continue;
        }
        el.setAttribute(name, String(value));
      }
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child);
  }
  return el;
}

/** Collects teardown callbacks so a module can undo everything it wired up. */
export class Disposer {
  private readonly callbacks: (() => void)[] = [];

  add(callback: () => void): void {
    this.callbacks.push(callback);
  }

  listen<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    handler: (event: WindowEventMap[K]) => void,
    options?: AddEventListenerOptions | boolean,
  ): void;
  listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions | boolean,
  ): void;
  listen(
    target: EventTarget,
    type: string,
    handler: (event: never) => void,
    options?: AddEventListenerOptions | boolean,
  ): void {
    target.addEventListener(type, handler as EventListener, options);
    this.callbacks.push(() => target.removeEventListener(type, handler as EventListener, options));
  }

  /** A timeout that is cancelled on dispose. */
  timeout(callback: () => void, ms: number): number {
    const id = window.setTimeout(callback, ms);
    this.callbacks.push(() => window.clearTimeout(id));
    return id;
  }

  dispose(): void {
    for (const callback of this.callbacks.splice(0).reverse()) callback();
  }
}

const INTERACTIVE = 'a[href], button, input, select, textarea, summary, [contenteditable="true"]';

/** True when a key press on `target` already means something to the element itself. */
export function isInteractive(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE) !== null;
}

/**
 * A button reached with the mouse or a finger gives its focus back afterwards, so the next
 * key press drives the rover instead of pressing the button again. Keyboard focus stays put.
 */
export function releasePointerFocus(control: HTMLElement): void {
  if (!control.matches(':focus-visible')) control.blur();
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Elements Tab can reach inside `container`, in order. */
export function tabbable(container: HTMLElement): HTMLElement[] {
  const result: HTMLElement[] = [];
  for (const el of container.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (el.getClientRects().length === 0) continue;
    // A roving group (the world picker) takes every stop but one out of the Tab order.
    if (el.tabIndex < 0) continue;
    // Only the checked radio of a group is a tab stop.
    if (el instanceof HTMLInputElement && el.type === 'radio' && !el.checked) continue;
    result.push(el);
  }
  return result;
}

/** Everything in `container` that the pad may step to: every control, and a roving group as its one tab stop. */
function focusable(container: HTMLElement): HTMLElement[] {
  const result: HTMLElement[] = [];
  for (const el of container.querySelectorAll<HTMLElement>(`${FOCUSABLE}, [tabindex="-1"]`)) {
    if (el === container || el.getClientRects().length === 0 || el.closest('[inert]')) continue;
    if (el.getAttribute('aria-hidden') === 'true') continue;
    // From outside, a roving group is one stop: the member that holds its place. Landing on
    // another would select it (the picker's beads follow the focus).
    if (el.tabIndex < 0 && el.getAttribute('role') === 'radio') continue;
    result.push(el);
  }
  return result;
}

/**
 * Move the focus inside `container` one step in a direction, for a pad's d-pad: to the nearest
 * control whose middle lies that way, preferring one in line with where the focus is. With
 * nothing focused inside, the first control takes it. False if there is nowhere to go.
 */
export function focusMove(container: HTMLElement, dx: number, dy: number): boolean {
  const stops = focusable(container);
  if (stops.length === 0) return false;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !container.contains(active) || active === container) {
    stops[0].focus();
    return true;
  }
  const from = active.getBoundingClientRect();
  const fx = from.left + from.width / 2;
  const fy = from.top + from.height / 2;
  let best: HTMLElement | null = null;
  let bestCost = Infinity;
  for (const stop of stops) {
    if (stop === active) continue;
    const rect = stop.getBoundingClientRect();
    const along = dx !== 0 ? (rect.left + rect.width / 2 - fx) * dx : (rect.top + rect.height / 2 - fy) * dy;
    if (along < 4) continue;
    // Distance off the line of travel: none while the two overlap on the other axis.
    const off =
      dx !== 0
        ? Math.max(0, rect.top - from.bottom, from.top - rect.bottom)
        : Math.max(0, rect.left - from.right, from.left - rect.right);
    const cost = along + off * 3;
    if (cost < bestCost) {
      bestCost = cost;
      best = stop;
    }
  }
  if (!best) return false;
  best.focus();
  best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}

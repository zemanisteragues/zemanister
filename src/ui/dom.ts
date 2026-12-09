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
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Elements Tab can reach inside `container`, in order. */
export function tabbable(container: HTMLElement): HTMLElement[] {
  const result: HTMLElement[] = [];
  for (const el of container.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (el.getClientRects().length === 0) continue;
    // Only the checked radio of a group is a tab stop.
    if (el instanceof HTMLInputElement && el.type === 'radio' && !el.checked) continue;
    result.push(el);
  }
  return result;
}

/** A modal dialog shell: labelled, focus kept inside, closed by its owner. */
import { h, tabbable } from './dom';

export interface Modal {
  readonly el: HTMLElement;
  /** Right side of the header, for a primary action or a close button. */
  readonly headAction: HTMLElement;
  readonly body: HTMLElement;
  readonly foot: HTMLElement;
  readonly open: boolean;
  /** Change the heading (the dialog's accessible name follows). */
  setTitle(title: string): void;
  /** Change the small line above the heading. */
  setKicker(kicker: string): void;
  show(): void;
  hide(): void;
  /** Move focus to the element marked `data-autofocus`, or to the dialog itself. */
  focusInitial(): void;
  /** Call for Tab key presses while open: wraps focus at both ends. */
  trapTab(event: KeyboardEvent): void;
}

export interface ModalOptions {
  id: string;
  kicker: string;
  title: string;
}

export function createModal(options: ModalOptions): Modal {
  const titleId = `${options.id}-title`;
  const headAction = h('div', 'modal-action');
  const body = h('div', 'modal-body');
  const foot = h('div', 'modal-foot');
  const title = h('h2', { class: 'modal-title', text: options.title, attrs: { id: titleId } });
  const kicker = h('p', { class: 'modal-kicker', text: options.kicker });
  const el = h(
    'section',
    {
      class: `modal modal-${options.id}`,
      attrs: { id: options.id, role: 'dialog', 'aria-modal': true, 'aria-labelledby': titleId, tabindex: -1 },
    },
    h('div', 'modal-head', h('div', 'modal-titles', kicker, title), headAction),
    body,
    foot,
  );
  let open = false;

  return {
    el,
    headAction,
    body,
    foot,
    get open() {
      return open;
    },
    setTitle(text) {
      if (title.textContent !== text) title.textContent = text;
    },
    setKicker(text) {
      if (kicker.textContent !== text) kicker.textContent = text;
    },
    show() {
      open = true;
      el.classList.add('is-on');
      body.scrollTop = 0;
    },
    hide() {
      open = false;
      el.classList.remove('is-on');
    },
    focusInitial() {
      const target = el.querySelector<HTMLElement>('[data-autofocus]') ?? el;
      target.focus({ preventScroll: true });
    },
    trapTab(event) {
      const stops = tabbable(el);
      if (stops.length === 0) {
        event.preventDefault();
        el.focus({ preventScroll: true });
        return;
      }
      const first = stops[0];
      const last = stops[stops.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && el.contains(active) && active !== el;
      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    },
  };
}

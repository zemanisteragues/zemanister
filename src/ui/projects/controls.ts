/** Shared DOM controls and line drawings for the small experiments at Hangar Row.
 * Each setting has discrete stops so a visitor with a pad can make every choice.
 */
import { h } from '../dom';

export function button(text: string, click: () => void, style = '') {
  const el = h('button', { class: 'pd-btn ' + style, text, attrs: { type: 'button' } });
  el.onclick = click;
  return el;
}

export function choice<T extends string | number>(title: string, values: readonly T[], current: T, change: (value: T) => void, label: (value: T) => string = String) {
  const el = h('div', { class: 'pd-choice', attrs: { role: 'group', 'aria-label': title } });
  const buttons = values.map((value) => {
    const item = button(label(value), () => {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === item));
      change(value);
    });
    item.setAttribute('aria-pressed', String(current === value));
    return item;
  });
  el.append(...buttons);
  return h('div', 'pd-setting', h('p', { class: 'pd-label', text: title }), el);
}

export function readout() {
  return h('p', { class: 'pd-readout', attrs: { role: 'status', 'aria-atomic': true } });
}

export function art<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const key in attrs) el.setAttribute(key, String(attrs[key]));
  return el;
}

import { h } from '../../ui/dom';

export function button(label: string, run: () => void, action = '') {
  const b = h('button', { class: 'btn btn-ghost', text: label, attrs: { type: 'button', 'data-archive-action': action || null } });
  b.onclick = run;
  return b;
}

export function external(label: string, href: string) {
  return h('a', { class: 'btn btn-ghost', text: label, attrs: { href, target: '_blank', rel: 'noopener noreferrer' } });
}

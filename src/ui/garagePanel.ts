import type { GameContext, RoverSetup } from '../types';
import { STANDARD } from '../vehicle/garage';
import { h } from './dom';
import { MENU, PARTS, type Part, type View } from './garage';
import { garagePreview } from './garagePreview';
import type { ToolOptions } from './tools';
import './garage.css';

export function mountGarage(
  ctx: GameContext,
  body: HTMLElement,
  { close, announce }: ToolOptions,
  state: { setup: RoverSetup; stored: boolean },
  apply: (next: RoverSetup) => void,
) {
  const canvas = h('canvas', { class: 'garage-rover' });
  const render = garagePreview(canvas, ctx.rover.group);
  // Illustrate the choice in the same visor and compass trim the driver sees.
  const cab = h('div', 'garage-visor',
    h('div', 'seat-brim'), h('div', 'seat-cheek is-left'), h('div', 'seat-cheek is-right'),
    h('div', 'seat-level', h('i'), h('i')),
    h('div', 'seat-tape', h('div', 'seat-window', 'NW  ·  N  ·  NE'), h('i', { class: 'seat-nose', attrs: { 'data-side': 'on' } })),
  );
  const stage = h('div', { class: 'garage-stage', attrs: { 'aria-hidden': true } }, canvas, cab);
  const summary = h('p', 'garage-summary');
  const views = h('div', { class: 'garage-views', attrs: { role: 'group', 'aria-label': 'Preview angle' } });
  const controls = h('div', 'garage-controls');
  const reset = h('button', { class: 'btn btn-ghost', text: 'Restore defaults', attrs: { type: 'button', 'data-garage-reset': '' } });
  const drive = h('button', { class: 'btn btn-primary', text: 'Drive', attrs: { type: 'button', 'data-garage-done': '' } });
  const storage = h('small', 'garage-storage');

  function show(view: View) {
    stage.dataset.view = view;
    canvas.hidden = view === 'cab';
    cab.hidden = view !== 'cab';
    cab.dataset.cabin = state.setup.cabin;
    if (!canvas.hidden) render(state.setup, view === 'rear');
    for (const button of views.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.angle === view));
  }
  for (const [view, text] of [['front', 'Front'], ['rear', 'Rear'], ['cab', 'Cockpit']] as const) {
    const button = h('button', { text, attrs: { type: 'button', 'data-angle': view } });
    button.onclick = () => show(view);
    views.append(button);
  }

  function refresh() {
    for (const choice of controls.querySelectorAll('button')) {
      const key = choice.dataset.part as Part;
      choice.setAttribute('aria-pressed', String(state.setup[key] === choice.dataset.choice));
    }
    storage.textContent = state.stored ? 'Changes save on this device.' : 'Storage unavailable. Changes last for this visit.';
  }
  function choose(next: RoverSetup, view: View, help: string) {
    apply(next);
    summary.textContent = help;
    announce(state.stored ? help : help + ' Changes last for this visit.');
    show(view);
    refresh();
  }

  for (const part of PARTS) {
    const { title, choices, view } = MENU[part];
    const id = 'garage-' + part;
    const label = h('h3', { text: title, attrs: { id } });
    const row = h('div', { class: 'garage-options', attrs: { role: 'group', 'aria-labelledby': id } });
    for (const [key, [text, explanation, swatch]] of Object.entries(choices)) {
      const button = h('button', { attrs: { type: 'button', 'data-part': part, 'data-choice': key } });
      if (part === 'wheels' && state.setup.wheels === key) button.dataset.autofocus = '';
      if (swatch) {
        const dot = h('i', { attrs: { 'aria-hidden': true } });
        dot.style.background = swatch;
        button.append(dot);
      }
      button.append(text);
      const hint = part === 'exhaust' && ctx.reducedMotion ? explanation + ' Reduced motion keeps the jets and hides the ribbons.' : explanation;
      button.title = hint;
      button.onclick = () => choose({ ...state.setup, [part]: key }, view, hint);
      row.append(button);
    }
    controls.append(h('div', null, label, row));
  }
  reset.onclick = () => choose({ ...STANDARD }, 'front', 'Factory parts restored. Your passport paint and accessories are unchanged.');
  drive.onclick = close;
  const inCab = h('button', { class: 'btn btn-ghost', text: 'Drive in cockpit', attrs: { type: 'button', 'data-garage-seat': '' } });
  inCab.onclick = () => {
    close();
    ctx.events.emit('view:set', { view: 'cockpit' });
  };
  const preview = h('div', 'garage-preview', stage, views, summary);
  const footer = h('div', 'garage-foot', storage, reset, inCab, drive);
  body.append(h('div', 'garage', preview, controls), footer);
  summary.textContent = 'Changes fit immediately. Paint and accessories come from your passport.';
  refresh();
  show('front');
}

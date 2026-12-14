/**
 * The Dust Circuit pit and the tool menu open the same garage. Choices go straight to
 * the fitted rover and to this browser. The preview is drawn only while the panel is up.
 * Earned paint and accessories stay under the passport's control.
 */
import type { GameContext, RoverSetup, System } from '../types';
import { EXHAUST, HEADLIGHTS, STANDARD } from '../vehicle/garage';
import { h } from './dom';
import { garagePreview } from './garagePreview';
import { registerTool } from './tools';
import './garage.css';

const KEY = 'zemanister.garage.v1';
type Part = keyof RoverSetup;
type View = 'front' | 'rear' | 'cab';
type Menu = { [P in Part]: {
  title: string;
  view: View;
  choices: Record<RoverSetup[P], [name: string, help: string, swatch?: string]>;
} };

const MENU: Menu = {
  wheels: {
    title: 'Wheels', view: 'front',
    choices: {
      classic: ['Classic', 'Five dark spokes with alternating tread blocks.'],
      vanes: ['Vanes', 'Swept spokes and narrow, full-width tread bars.'],
      rally: ['Rally', 'Gold spokes and broad, staggered tread blocks.'],
    },
  },
  suspension: {
    title: 'Suspension', view: 'front',
    choices: {
      soft: ['Soft', '30% softer springs let the chassis move further over bumps.'],
      balanced: ['Balanced', 'Standard springs and damping, tuned for each world.'],
      firm: ['Firm', '60% firmer springs and stronger damping settle the rover faster.'],
    },
  },
  exhaust: {
    title: 'Boost trail', view: 'rear',
    choices: {
      ion: ['Ion', 'Twin teal ribbons behind the boost jets.', EXHAUST.ion.colour],
      ember: ['Ember', 'Wide orange trails with a golden core.', EXHAUST.ember.colour],
      violet: ['Violet', 'Violet trails with white-hot centres.', EXHAUST.violet.colour],
    },
  },
  headlights: {
    title: 'Headlights', view: 'front',
    choices: {
      warm: ['Warm', 'The original yellow pair on the nose.', HEADLIGHTS.warm],
      ice: ['Ice', 'Cool blue lenses on the nose.', HEADLIGHTS.ice],
      mint: ['Mint', 'Turquoise lenses on the nose.', HEADLIGHTS.mint],
    },
  },
  cabin: {
    title: 'Cockpit', view: 'cab',
    choices: {
      standard: ['Standard', 'Open visor with a white compass and an orange caret.'],
      survey: ['Survey', 'A lined canopy, turquoise trim and a boxed compass.'],
      night: ['Night', 'An amber reticle and a dark wraparound visor.'],
    },
  },
};

const PARTS = Object.keys(MENU) as Part[];

/** Read each slot against the catalogue so a stale or damaged name never reaches the rig. */
function load(): RoverSetup {
  const result = { ...STANDARD };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    for (const key of PARTS) {
      const value = saved?.[key];
      if (typeof value === 'string' && Object.hasOwn(MENU[key].choices, value)) Object.assign(result, { [key]: value });
    }
  } catch {
    // With no storage the garage still works for the rest of this visit.
  }
  return result;
}

export function createGarage(ctx: GameContext) {
  let setup = load();
  let stored = true;
  let visible = false;
  const marks = document.querySelector<HTMLElement>('.seat-marks');
  function fit() {
    ctx.rover.setGarage(setup);
    if (marks) marks.dataset.cabin = setup.cabin;
  }
  fit();

  const remove = registerTool(ctx, {
    id: 'garage', title: 'Rover garage', kicker: 'Pit lane',
    description: 'Fit wheels, tune springs and customise the lights, boost jets and cockpit.',
    mount(body, { close, announce }) {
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
        cab.dataset.cabin = setup.cabin;
        if (!canvas.hidden) render(setup, view === 'rear');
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
          choice.setAttribute('aria-pressed', String(setup[key] === choice.dataset.choice));
        }
        storage.textContent = stored ? 'Changes save on this device.' : 'Storage unavailable. Changes last for this visit.';
      }
      function choose(next: RoverSetup, view: View, help: string) {
        setup = next;
        fit();
        try {
          localStorage.setItem(KEY, JSON.stringify(setup));
          stored = true;
        } catch {
          stored = false;
        }
        summary.textContent = help;
        announce(stored ? help : help + ' Changes last for this visit.');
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
          if (part === 'wheels' && setup.wheels === key) button.dataset.autofocus = '';
          if (swatch) {
            const dot = h('i', { attrs: { 'aria-hidden': true } });
            dot.style.background = swatch;
            button.append(dot);
          }
          button.append(text);
          const hint = part === 'exhaust' && ctx.reducedMotion ? explanation + ' Reduced motion keeps the jets and hides the ribbons.' : explanation;
          button.title = hint;
          button.onclick = () => choose({ ...setup, [part]: key }, view, hint);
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
      visible = true;
      return () => { visible = false; };
    },
  });

  const debug = {
    get open() { return visible; },
    get setup() { return { ...setup }; },
    get stored() { return stored; },
    get springRate() { return ctx.rover.springRate; },
  };
  return {
    debug,
    dispose() {
      remove();
      if (marks) delete marks.dataset.cabin;
      ctx.rover.setGarage(STANDARD);
    },
  } satisfies System & { debug: typeof debug };
}

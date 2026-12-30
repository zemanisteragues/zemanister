/**
 * The Dust Circuit pit and the tool menu open the same garage. Choices go straight to
 * the fitted rover and to this browser. The preview is drawn only while the panel is up.
 * Earned paint and accessories stay under the passport's control.
 */
import type { GameContext, RoverSetup, System } from '../types';
import { EXHAUST, HEADLIGHTS, STANDARD } from '../vehicle/garage';
import { registerTool } from './tools';

const KEY = 'zemanister.garage.v1';
export type Part = keyof RoverSetup;
export type View = 'front' | 'rear' | 'cab';
type Menu = { [P in Part]: {
  title: string;
  view: View;
  choices: Record<RoverSetup[P], [name: string, help: string, swatch?: string]>;
} };

export const MENU: Menu = {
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

export const PARTS = Object.keys(MENU) as Part[];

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
  const state = { setup: load(), stored: true };
  let visible = false;
  const marks = document.querySelector<HTMLElement>('.seat-marks');
  function fit() {
    ctx.rover.setGarage(state.setup);
    if (marks) marks.dataset.cabin = state.setup.cabin;
  }
  fit();
  function apply(next: RoverSetup) {
    state.setup = next;
    fit();
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      state.stored = true;
    } catch {
      state.stored = false;
    }
  }

  const remove = registerTool(ctx, {
    id: 'garage', title: 'Rover garage', kicker: 'Pit lane',
    description: 'Fit wheels, tune springs and customise the lights, boost jets and cockpit.',
    mount(body, options) {
      visible = true;
      const cleanup = options.load(import('./garagePanel'), ({ mountGarage }) => mountGarage(ctx, body, options, state, apply));
      return () => {
        visible = false;
        cleanup();
      };
    },
  });

  const debug = {
    get open() { return visible; },
    get setup() { return { ...state.setup }; },
    get stored() { return state.stored; },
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

/**
 * An optional sequence hidden in the landing exhibits. A clue counts only when the
 * ordinary Inspect action fires on the matching object. The five recovered letters
 * open a trip to the Moon's prototype bay, through the usual world loading curtain.
 */
import { WORLDS } from '../config';
import { tour } from '../core/tour';
import type { GameContext, InspectSound, WorldId } from '../types';
import { h } from './dom';
import { registerTool } from './tools';

const KEY = 'zemanister.orbit.v1';
const CODE = 'ORBIT';
const CLUES: readonly [WorldId, InspectSound, string][] = [
  ['mercury', 'camera', 'Start nearest the Sun. Three feet keep my one eye steady while I record.'],
  ['wheel', 'loop', 'On the world that curves back on itself, four arrows show the way home.'],
  ['mars', 'guitar', 'Six strings wait in the red dust. Find the one thing at the base that can play a chord.'],
  ['jupiter', 'turntable', 'Follow the storm to a tiny black world. Its moon is a needle that circles a groove.'],
  ['pluto', 'lantern', 'On the farthest little world, find the light you can carry on an evening walk.'],
];

export function createHunt(ctx: GameContext) {
  const debug = { found: 0, waiting: false };
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && CODE.startsWith(saved)) debug.found = saved.length;
  } catch {
    /* Progress lasts for the visit. */
  }
  let note = '';
  const activated = ctx.events.on('interact:activate', ({ item }) => {
    const clue = CLUES[debug.found];
    if (!clue || ctx.worlds.current.id !== clue[0] || item.inspectSound !== clue[1]) return;
    debug.found++;
    try {
      localStorage.setItem(KEY, CODE.slice(0, debug.found));
    } catch {
      /* Session only. */
    }
    note =
      debug.found === CODE.length
        ? 'ORBIT complete · Open Tools to visit the hidden bay.'
        : 'Signal ' + debug.found + '/5 recovered · ' + CODE[debug.found - 1] + ' · Next clue in Tools → Signal hunt.';
  });
  const travel = ctx.events.on('ui:transit', ({ active, arrived }) => {
    if (!active && !arrived) debug.waiting = false;
  });
  const remove = registerTool(ctx, {
    id: 'hunt',
    title: 'Signal hunt',
    kicker: 'Five fragments · One hidden bay',
    description: 'Solve clues across five worlds to find the developer room.',
    mount(body, options) {
      const row = h('div', { class: 'orbit-key', attrs: { 'aria-label': debug.found + ' of five fragments recovered' } });
      for (let i = 0; i < CODE.length; i++) row.append(h('b', { text: i < debug.found ? CODE[i] : '·' }));
      const clue = CLUES[debug.found];
      body.append(
        row,
        h('h3', { text: clue ? 'Signal ' + (debug.found + 1) + ' / 5' : 'Developer room unlocked' }),
        h('p', {
          class: 'orbit-riddle',
          text: clue
            ? clue[2]
            : 'A workshop above the Moon. Drive up to the three test benches and try the experiments. The orange end of the bay leads home.',
        }),
      );
      const go = h('button', { class: 'btn btn-primary', attrs: { type: 'button', 'data-autofocus': true, id: 'hunt-go' } });
      if (clue) {
        const world = WORLDS[clue[0]];
        body.append(
          h('p', {
            text: 'Inspect the right object beside the chapter boards to save a letter. Return here after reading the chapter.',
          }),
        );
        go.textContent = 'Reveal destination';
        go.onclick = () => {
          if (!ctx.worlds.canQuickTravel(clue[0]) || ctx.flight?.busy) {
            const text =
              world.name + ' · Use the launch plate beside the landing pad to fly there. Quick trips unlock after your first visit.';
            body.append(h('p', { class: 'hunt-hint', text }));
            go.textContent = 'Back to the rover';
            go.onclick = options.close;
            options.announce(text);
          } else {
            go.textContent = 'Visit ' + world.name;
            options.announce(go.textContent);
            go.onclick = () => ctx.events.emit('ui:travel', { id: world.port });
          }
        };
      } else {
        go.textContent = 'Enter developer room';
        go.onclick = () => {
          if (tour.on || ctx.flight?.busy || ctx.activities.current) {
            const text = 'End the current trip, activity or Grand Tour before entering.';
            go.textContent = text;
            options.announce(text);
            return;
          }
          options.close();
          note = '';
          debug.waiting = true;
          if (ctx.worlds.current.id !== 'moon') ctx.events.emit('ui:travel', { id: 'landing' });
        };
      }
      body.append(h('div', 'route-actions', go));
    },
  });
  return {
    debug,
    update() {
      if (!ctx.state.started || ctx.state.inputLocked || ctx.state.transit || ctx.state.paused) return;
      if (debug.waiting) {
        debug.waiting = false;
        if (ctx.worlds.current.id === 'moon' && !ctx.flight?.busy && !tour.on) ctx.events.emit('lab:enter');
      }
      if (note) {
        ctx.events.emit('ui:notice', { text: note });
        note = '';
      }
    },
    dispose() {
      remove();
      activated();
      travel();
    },
  };
}

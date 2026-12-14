/**
 * The standing readout: a small panel at the head of the HUD's top-centre column with a
 * title, one or two labelled values and a line under them ('ui:readout' in types.ts). It
 * knows nothing of what it shows: whoever wants it up sends the event every frame, and it
 * shows what the last one said.
 *
 * It is fed, not switched: unfed for UNFED seconds it goes by itself, so a system that stops
 * (it threw, its world was unloaded) cannot leave its numbers on the screen. That clock is the
 * game's, counted in `tick`, which no paused frame calls: a readout does not time out behind
 * the pause menu.
 *
 * A value may change every frame, so nothing is built per feed: each string has a text node
 * of its own, written only where the string differs from the one it holds. It takes no
 * pointer input and no focus; what it has to say to a screen reader goes through the shared
 * live region, and only when the feeder's `say` changes. (An empty `say` forgets what was last
 * spoken, so the same line is spoken again when it comes back.)
 */
import type { GameEvents } from '../types';
import { h } from './dom';

export interface Readout {
  /** The panel; heads the HUD stack. */
  readonly el: HTMLElement;
  /** One 'ui:readout': show what it says. `cells: []` takes the panel away at once. */
  feed(payload: GameEvents['ui:readout']): void;
  /** Once per rendered frame while the game is unpaused: takes the panel away when nobody feeds it any more. */
  tick(dt: number): void;
  dispose(): void;
}

/** The most cells a readout has: more than two values side by side do not fit a phone. */
const CELLS = 2;
/** Seconds of running game time without a feed after which the panel goes. */
const UNFED = 0.5;

interface Cell {
  readonly el: HTMLElement;
  readonly value: HTMLElement;
  readonly tail: HTMLElement;
  readonly labelNode: Text;
  readonly valueNode: Text;
  readonly fineNode: Text;
  /** What the three nodes hold, and whether the cell is in use. */
  label: string;
  text: string;
  fine: string;
  used: boolean;
}

function makeCell(): Cell {
  const labelNode = document.createTextNode('');
  const valueNode = document.createTextNode('');
  const fineNode = document.createTextNode('');
  // A value with no tail keeps no room for one.
  const tail = h('span', 'readout-fine', fineNode);
  tail.hidden = true;
  // role="timer" is a live region that stays quiet: readable on demand, never announced per tick.
  const value = h('span', { class: 'readout-value', attrs: { role: 'timer' } }, valueNode, tail);
  // The label is the value's name to a screen reader (below), so it is not read a second time.
  const el = h('span', 'readout-cell', h('span', { class: 'readout-label', attrs: { 'aria-hidden': true } }, labelNode), value);
  el.hidden = true;
  return { el, value, tail, labelNode, valueNode, fineNode, label: '', text: '', fine: '', used: false };
}

export function createReadout(announce: (text: string) => void): Readout {
  const titleNode = document.createTextNode('');
  const noteNode = document.createTextNode('');
  const cells: Cell[] = [];
  for (let i = 0; i < CELLS; i++) cells.push(makeCell());
  const row = h('div', 'readout-cells');
  for (const cell of cells) row.append(cell.el);
  const note = h('p', 'readout-note', noteNode);
  note.hidden = true;
  const el = h('section', { class: 'readout glass', attrs: { 'aria-label': 'Readout' } }, h('p', 'run-title', titleNode), row, note);

  let on = false;
  /** Which readout is up, and what the panel holds of it. */
  let id = '';
  let title = '';
  let noted = '';
  /** What was last handed to the screen reader for this showing. */
  let said = '';
  /** Seconds of running game time since the last feed. */
  let unfed = 0;

  function hide(): void {
    if (!on) return;
    on = false;
    el.classList.remove('is-on');
  }

  return {
    el,
    feed(payload) {
      const count = Math.min(payload.cells.length, CELLS);
      if (count === 0) {
        hide();
        return;
      }
      // Another readout takes the panel: to a screen reader that is a first showing too.
      const fresh = !on || payload.id !== id;
      id = payload.id;
      if (payload.title !== title) {
        title = payload.title;
        titleNode.data = title;
        el.setAttribute('aria-label', title || 'Readout');
      }
      for (let i = 0; i < CELLS; i++) {
        const cell = cells[i];
        const used = i < count;
        if (used !== cell.used) {
          cell.used = used;
          cell.el.hidden = !used;
        }
        if (!used) continue;
        const from = payload.cells[i];
        if (from.label !== cell.label) {
          cell.label = from.label;
          cell.labelNode.data = from.label;
          cell.value.setAttribute('aria-label', from.label);
        }
        if (from.value !== cell.text) {
          cell.text = from.value;
          cell.valueNode.data = from.value;
        }
        const fine = from.fine ?? '';
        if (fine !== cell.fine) {
          if ((fine === '') !== (cell.fine === '')) cell.tail.hidden = fine === '';
          cell.fine = fine;
          cell.fineNode.data = fine;
        }
      }
      const line = payload.note ?? '';
      if (line !== noted) {
        if ((line === '') !== (noted === '')) note.hidden = line === '';
        noted = line;
        noteNode.data = line;
      }
      unfed = 0;
      if (!on) {
        on = true;
        el.classList.add('is-on');
      }
      const say = payload.say;
      // A feed with nothing to say forgets what was said: the same line is spoken when it comes back.
      if (!say) said = '';
      if (say && (fresh || say !== said)) {
        said = say;
        announce(say);
      }
    },
    tick(dt) {
      if (!on) return;
      unfed += dt;
      if (unfed >= UNFED) hide();
    },
    dispose() {
      on = false;
      el.remove();
    },
  };
}

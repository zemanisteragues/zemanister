/**
 * The Planted panel: under the Rover panel in the passport dialog, what the visitor has planted
 * on the worlds (src/core/marks.ts keeps it; src/world/mark.ts offers the seeds and grows them).
 *
 *  - The count: "7 planted on 4 worlds", or, with nothing planted, how a seed is come by.
 *  - A note on where they are kept: in this browser, growing while the visitor is away (or,
 *    where the browser refuses storage, that they last for this visit only: the note says what
 *    is true).
 *  - A line a plant, by world in the worlds' own order, the oldest first on each: "Venus ·
 *    Ember tree · 5 days old · 5.9 m" (`markLine`; "resting" for the height of one whose spot
 *    was built over), with a dot in its world's accent.
 *
 * RULES IT KEEPS. Read-only: it holds no control, so Tab passes it, and digging up is done in
 * the world, at the plant. The heights are worked out from the ages when it is refreshed, by
 * the law of src/contract/mark.ts: it needs no game, and stands where the 3D world could not
 * start. It refreshes itself while it is on the page (it listens to the keeper) and when the
 * dialog that holds it does; it brings its own stylesheet, so nothing else in the interface
 * knows of it but that dialog. No count of worlds is written here. Every word is the site's
 * own: none is about the owner.
 *
 * DEBUG: none of its own: what it shows is `marks`, which
 * `window.__zemanister.systems.mark.debug.list('all')` lists.
 */
import { WORLDS } from '../config';
import { markLine, marks } from '../core/marks';
import { h } from './dom';
import './styles/mark.css';

export interface PlantedPanel {
  readonly el: HTMLElement;
  /** Show what is planted now, at the heights of this moment. */
  refresh(): void;
}

export function createPlantedPanel(): PlantedPanel {
  const count = h('p', 'pl-count');
  const note = h('p', 'pl-note');
  const list = h('ul', 'pl-list');
  const el = h('section', { class: 'pl', attrs: { 'aria-labelledby': 'planted-title' } }, h('h3', { class: 'modal-h', text: 'Planted', attrs: { id: 'planted-title' } }), count, note, list);

  function refresh(): void {
    const total = marks.total;
    const worlds = marks.worlds.length;
    count.textContent =
      total === 0 ? 'Nothing planted yet. Stop on open ground on any world and wait a moment: you are offered a seed.' : `${total} planted on ${worlds} ${worlds === 1 ? 'world' : 'worlds'}`;
    note.textContent = marks.storage === 'ok' ? 'Kept in this browser. They grow while you are away.' : 'This browser is not keeping them: they last for this visit only.';
    const now = Date.now();
    list.replaceChildren(
      ...marks.all.map((mark) => {
        const line = h('li', { class: 'pl-item', text: markLine(mark, now) });
        line.style.setProperty('--pl-accent', WORLDS[mark.world].words.accent);
        return line;
      }),
    );
    list.hidden = total === 0;
  }

  // A planting, a digging-up or a plant gone to rest while the dialog is up (or the page view shows it).
  marks.onChange(() => {
    if (el.isConnected) refresh();
  });
  refresh();
  return { el, refresh };
}

/**
 * The Rover panel: under the stamps in the passport dialog, what the stamps have earned the
 * rover and what the visitor has it wear (src/core/outfit.ts holds the choice against the
 * passport; src/contract/outfit.ts is the table).
 *
 *  - A small side view of the rover, drawn in the paint it wears (three custom properties,
 *    `--rv-hull`, `--rv-shade`, `--rv-accent`, fill it), with the pennant's bands, the light
 *    bar and the ring of lights where they are worn. It is a picture of what the line beside
 *    it says, so it is hidden from a screen reader.
 *  - That line, a `role="status"`: "Wearing Mars paint, pennant with 3 bands, bright lamps".
 *    It is written only when it changes, so it is spoken once for each change.
 *  - The paints: a group of native radios, "Newest" (the latest stamp's paint, which is what
 *    a new stamp does by itself) and then every world in the worlds' own order, each a chip
 *    of at least 44 px with the paint's three colours and the world's short name. A paint that
 *    is not earned is disabled and says why: "not earned: stamp Mars".
 *  - Three switches: Pennant, Bright lamps, A light for every world (the ring of lights; it is
 *    named without a number, so that a world more needs no new word). One that is not earned
 *    is disabled and reads how far off it is: "2 more stamps".
 *
 * WHY NATIVE CONTROLS. Radios and buttons bring the keyboard with them (Tab to the group, the
 * arrows inside it, Space), a pad steps to every one of them and presses it ('ui:nav',
 * 'ui:accept': src/ui/index.ts moves the focus over whatever can take it), and a finger gets
 * the whole chip. No binding of its own is added.
 *
 * A choice is applied at once: the game is paused behind the dialog, so the rover behind it
 * is repainted in one cut. The panel refreshes itself: it listens to the outfit (which also
 * hears the passport), and brings its own stylesheet, so nothing else in the interface knows
 * of it but the passport dialog that holds it.
 *
 * Every word here is the site's own: none is about the owner.
 */
import { WORLDS, WORLD_LIST } from '../config';
import { LIVERIES, OUTFIT, type Fitting } from '../contract/outfit';
import { newestPaint, outfit, outfitFor, outfitLine } from '../core/outfit';
import type { WorldId } from '../types';
import { h } from './dom';
import { worldShortName } from './zone-info';
import './styles/outfit.css';

export interface OutfitPanel {
  readonly el: HTMLElement;
  /** Show what is held, wanted and worn now. */
  refresh(): void;
}

const SPANS = OUTFIT.pennant.spans;
const LIGHTS = OUTFIT.lights.count;
const round = (n: number): number => Math.round(n * 10) / 10;

/**
 * The pennant in the picture: a band for each of the rover's spans (one per world), 3 wide each
 * from the whip at x = 218, tapering and drooping a little as they go. The picture is 260 wide:
 * there is room for fourteen.
 */
const BANDS = Array.from({ length: SPANS }, (_, k) => {
  const at = (j: number): [number, number, number] => [218 + j * 3, 25 + j * 0.4, 9 - (7.4 * j) / SPANS];
  const [x0, y0, h0] = at(k);
  const [x1, y1, h1] = at(k + 1);
  return `<polygon class="rv-band" points="${round(x0)},${round(y0 - h0)} ${round(x1)},${round(y1 - h1)} ${round(x1)},${round(y1 + h1)} ${round(x0)},${round(y0 + h0)}"/>`;
}).join('');
/** The ring in the picture: a light for every world round the beacon, seen from the side as a flat oval. */
const RING = Array.from({ length: LIGHTS }, (_, i) => {
  const angle = (i / LIGHTS) * Math.PI * 2;
  return `<circle class="rv-light" cx="${round(218 + Math.cos(angle) * 16)}" cy="${round(11 + Math.sin(angle) * 4.2)}" r="1.9"/>`;
}).join('');

/**
 * The rover from its left side, nose to the left. Static, trusted markup; the classes say
 * which of the three paints fills a part (`rv-p-*` fills, `rv-s-*` strokes), and the panel's
 * `data-*` attributes show the three fittings.
 */
const FIGURE =
  '<svg viewBox="0 0 260 130" aria-hidden="true" focusable="false">' +
  // The whip, its pennant, its beacon and the ring round it.
  '<path class="rv-s-shade" stroke-width="1.6" d="M214 62 L218 13"/>' +
  `<g class="rv-pennant">${BANDS}</g>` +
  '<circle class="rv-p-accent" cx="218" cy="11" r="3.2"/>' +
  `<g class="rv-ring">${RING}</g>` +
  // The solar deck on its legs, and the light bar across its rear edge.
  '<path class="rv-s-trim" stroke-width="3" d="M170 62 L172 51 M203 62 L205 43"/>' +
  '<polygon class="rv-p-trim" points="158,52 208,40 209,44 159,56"/>' +
  '<path class="rv-s-shade" stroke-width="1.6" d="M158 52 L208 40"/>' +
  '<rect class="rv-bar" x="207.5" y="37" width="4" height="9" rx="1.2" transform="rotate(-13 209.5 41.5)"/>' +
  // The foil box, the mast and the head.
  '<rect class="rv-foil" x="100" y="46" width="34" height="16" rx="2"/>' +
  '<rect class="rv-p-shade" x="84" y="30" width="4" height="32"/>' +
  '<rect class="rv-p-hull" x="68" y="14" width="36" height="17" rx="4"/>' +
  '<rect class="rv-p-accent" x="82" y="18" width="9" height="9" rx="1.5"/>' +
  '<rect class="rv-p-trim" x="65" y="14" width="24" height="3.4" rx="1"/>' +
  '<circle class="rv-eye" cx="69.5" cy="23.5" r="2.4"/>' +
  // The hull: dark lower flank, the stripe, the upper flank, the deck.
  '<path class="rv-p-trim" d="M40 92 L46 102 L214 102 L222 90 Z"/>' +
  '<path class="rv-p-accent" d="M36 84 L40 92 L222 90 L225 83 Z"/>' +
  '<path class="rv-p-hull" d="M36 84 L44 66 Q46 63 50 63 L212 63 Q217 63 219 67 L225 83 Z"/>' +
  '<rect class="rv-p-shade" x="50" y="59.6" width="162" height="3.4" rx="1"/>' +
  '<rect class="rv-sill" x="118" y="74" width="20" height="2.6" rx="1.3"/>' +
  '<rect class="rv-strip" x="104" y="73.6" width="50" height="3.4" rx="1.7"/>' +
  '<circle class="rv-lamp" cx="39" cy="79" r="3"/>' +
  '<rect class="rv-tail" x="221.5" y="73" width="3.4" height="6" rx="1"/>' +
  '<rect class="rv-p-trim" x="29" y="97" width="13" height="5" rx="1.5"/>' +
  '<rect class="rv-p-trim" x="218" y="96" width="13" height="5" rx="1.5"/>' +
  // The shocks, the wheels and the fenders over them.
  '<path class="rv-s-accent" stroke-width="3.6" d="M70 86 L73 100 M184 86 L181 100"/>' +
  [72, 182]
    .map(
      (x) =>
        `<circle class="rv-p-trim" cx="${x}" cy="106" r="20"/>` +
        `<circle class="rv-p-shade" cx="${x}" cy="106" r="12.5"/>` +
        `<circle class="rv-p-hull" cx="${x}" cy="106" r="9.5"/>` +
        `<circle class="rv-p-accent" cx="${x}" cy="106" r="5"/>` +
        `<path class="rv-s-hull" stroke-width="4.6" d="M${x - 23} 96 A25 25 0 0 1 ${x + 23} 96"/>` +
        `<path class="rv-s-accent" stroke-width="5" d="M${x - 23} 96 l-1 4 M${x + 23} 96 l1 4"/>`,
    )
    .join('') +
  '</svg>';

const FITTINGS: readonly { fitting: Fitting; label: string }[] = [
  { fitting: 'pennant', label: 'Pennant' },
  { fitting: 'lamps', label: 'Bright lamps' },
  { fitting: 'lights', label: 'A light for every world' },
];

interface ChipView {
  value: 'newest' | WorldId;
  input: HTMLInputElement;
  swatch: HTMLElement;
  why: HTMLElement;
  /** The world whose three colours the swatch shows; undefined until the first refresh. */
  shown: WorldId | undefined;
}

interface SwitchView {
  fitting: Fitting;
  button: HTMLButtonElement;
  text: HTMLElement;
}

export function createOutfitPanel(): OutfitPanel {
  const figure = h('div', { class: 'rv-fig', html: FIGURE, attrs: { 'aria-hidden': true } });
  const bands = [...figure.querySelectorAll<SVGElement>('.rv-band')];
  const lights = [...figure.querySelectorAll<SVGElement>('.rv-light')];
  const status = h('p', { class: 'rv-status', attrs: { role: 'status' } });

  /* The paints. */
  const chips: ChipView[] = [];
  const paints = h('div', { class: 'rv-paints', attrs: { role: 'radiogroup', 'aria-labelledby': 'rover-paint' } });
  const addChip = (value: 'newest' | WorldId, name: string): void => {
    const input = h('input', { attrs: { type: 'radio', name: 'zemanister-paint', value } });
    input.addEventListener('change', () => {
      if (input.checked) outfit.setPaint(value);
    });
    const swatch = h('span', { class: 'rv-swatch', attrs: { 'aria-hidden': true } });
    const why = h('span', 'rv-why');
    paints.append(h('label', 'rv-chip', input, h('span', 'rv-chip-face', swatch, h('span', 'rv-chip-words', h('span', { class: 'rv-name', text: name }), why))));
    chips.push({ value, input, swatch, why, shown: undefined });
  };
  addChip('newest', 'Newest');
  for (const world of WORLD_LIST) addChip(world.id, worldShortName(world));

  /* The fittings. */
  const switches: SwitchView[] = [];
  const fittings = h('div', 'rv-fittings');
  for (const { fitting, label } of FITTINGS) {
    const text = h('span', { class: 'switch-text', attrs: { id: `rover-${fitting}-state` } });
    const button = h(
      'button',
      {
        class: 'switch',
        attrs: { type: 'button', role: 'switch', 'aria-checked': false, 'aria-labelledby': `rover-${fitting}`, 'aria-describedby': `rover-${fitting}-state` },
      },
      h('span', 'switch-track', h('span', 'switch-knob')),
      text,
    );
    button.addEventListener('click', () => outfit.setFitting(fitting, !outfit.choice[fitting]));
    fittings.append(h('div', 'setting', h('span', { class: 'setting-label', text: label, attrs: { id: `rover-${fitting}` } }), button));
    switches.push({ fitting, button, text });
  }

  const el = h(
    'section',
    { class: 'rv', attrs: { 'aria-labelledby': 'rover-title' } },
    h('h3', { class: 'modal-h', text: 'Rover', attrs: { id: 'rover-title' } }),
    h('div', 'rv-head', figure, status),
    h('p', { class: 'rv-label', text: 'Paint', attrs: { id: 'rover-paint' } }),
    paints,
    fittings,
  );

  function refresh(): void {
    const worn = outfit.worn;
    const dressed = outfitFor(worn);
    const choice = outfit.choice;

    // The picture: the paint, and what is fitted.
    el.style.setProperty('--rv-hull', dressed.livery.hull);
    el.style.setProperty('--rv-shade', dressed.livery.shade);
    el.style.setProperty('--rv-accent', dressed.livery.accent);
    el.dataset.pennant = String(dressed.pennant !== null);
    el.dataset.lamps = String(dressed.lamps);
    el.dataset.lights = String(dressed.lights !== null);
    if (dressed.pennant) {
      // As on the rover: the bands shared out over the spans, hoist first.
      for (let k = 0; k < bands.length; k++) bands[k].style.fill = dressed.pennant[Math.floor((k * dressed.pennant.length) / bands.length)];
    }
    if (dressed.lights) for (let i = 0; i < lights.length; i++) lights[i].style.fill = dressed.lights[i];

    const line = outfitLine(worn, dressed);
    if (status.textContent !== line) status.textContent = line;

    const newest = newestPaint();
    for (const chip of chips) {
      const world = chip.value === 'newest' ? newest : chip.value;
      if (chip.shown !== world) {
        chip.shown = world;
        const { hull, shade, accent } = LIVERIES[world];
        chip.swatch.style.background = `linear-gradient(135deg, ${hull} 0 56%, ${shade} 56% 78%, ${accent} 78%)`;
      }
      const held = chip.value === 'newest' || outfit.held(chip.value);
      chip.input.disabled = !held;
      chip.input.checked = held && choice.paint === chip.value;
      const why = held ? '' : `not earned: stamp ${worldShortName(WORLDS[world])}`;
      if (chip.why.textContent !== why) chip.why.textContent = why;
    }

    for (const view of switches) {
      const held = outfit.held(view.fitting);
      const on = held && choice[view.fitting];
      const needs = outfit.needs(view.fitting);
      view.button.disabled = !held;
      view.button.setAttribute('aria-checked', String(on));
      const text = held ? (on ? 'On' : 'Off') : `${needs} more ${needs === 1 ? 'stamp' : 'stamps'}`;
      if (view.text.textContent !== text) view.text.textContent = text;
    }
  }

  // A stamp or a choice while the dialog is up shows at once; while it is not, the dialog refreshes it on opening.
  outfit.onChange(() => {
    if (el.isConnected) refresh();
  });

  return { el, refresh };
}

/**
 * The always-on layer once the visitor is driving: identity, toolbar, telemetry, minimap
 * and the control hints. Per-frame work is integer compares; the DOM is only written
 * when a displayed value actually changes, and only with strings built ahead of time.
 */
import { worldAt, zoneById, type WorldDef } from '../config';
import type { PortfolioContent } from '../content';
import type { Interactable, QualityTier, RoverApi } from '../types';
import { DEVICES, HINTS, bindingList } from './controls';
import { h, releasePointerFocus } from './dom';
import { ICONS } from './icons';
import { MapCanvas } from './map';

export interface Hud {
  readonly el: HTMLElement;
  /** Column that holds the run panel, the card, warnings and hints. */
  readonly stack: HTMLElement;
  show(): void;
  setMuted(muted: boolean): void;
  setQuality(tier: QualityTier): void;
  setBoosting(active: boolean): void;
  /**
   * Resize and redraw the minimap's static layer for `world` (the one the rover is on). Pass
   * the rover when there is one: after a change of worlds the minimap must not wait for its
   * next tick to learn where the rover now stands.
   */
  layoutMap(size: number, interactables: readonly Interactable[], world: WorldDef, rover?: RoverApi): void;
  /** The things to drive up to changed: redraw the minimap's ticks, where it is big enough to have any. */
  refreshMap(interactables: readonly Interactable[], world: WorldDef): void;
  tick(dt: number, rover: RoverApi): void;
}

export interface HudOptions {
  content: PortfolioContent;
  onMute(): void;
  onQuality(): void;
  onMap(): void;
  onHelp(): void;
}

const TIER_SHORT: Record<QualityTier, string> = { low: 'LO', medium: 'MED', high: 'HI' };
const TIER_NAME: Record<QualityTier, string> = { low: 'Low', medium: 'Medium', high: 'High' };

const SPEED_INTERVAL = 0.1;
const MAX_SPEED_SHOWN = 240;
const SPEED_TEXT: string[] = Array.from({ length: MAX_SPEED_SHOWN + 1 }, (_, i) => String(i));
const BOOST_STEPS = 50;
const BOOST_TRANSFORM: string[] = Array.from({ length: BOOST_STEPS + 1 }, (_, i) => `scaleX(${i / BOOST_STEPS})`);
const BOOST_LOW = 0.18;

const MAP_INTERVAL = 1 / 15;
/**
 * Metres from the rover to the edge of the minimap. From the landing pad this takes in the
 * five portfolio places around it; the activity places further out show as pips on the rim.
 */
const MAP_VIEW_RADIUS = 150;
/** Below this the disc is too small for words. */
const MAP_LABEL_MIN_SIZE = 124;
const MAP_MOVE = 0.4;
const MAP_TURN = 0.03;
/** Metres driven before the control hints bow out. */
const HINT_DISTANCE = 45;

function iconButton(label: string, tip: string, markup: string, onClick: () => void): HTMLButtonElement {
  const button = h('button', {
    class: 'icon-btn glass',
    html: markup,
    attrs: { type: 'button', 'aria-label': label, 'data-tip': tip },
  });
  button.addEventListener('click', () => {
    onClick();
    releasePointerFocus(button);
  });
  return button;
}

export function createHud(options: HudOptions): Hud {
  const { owner } = options.content;

  const identity = h(
    'div',
    'hud-id glass',
    h('span', { class: 'badge', text: owner.initials, attrs: { 'aria-hidden': true } }),
    h('span', 'hud-who', h('span', { class: 'hud-name', text: owner.name }), h('span', { class: 'hud-role', text: owner.role })),
  );

  const sound = iconButton(
    'Mute sound',
    'Sound',
    `<span class="ico ico-on">${ICONS.soundOn}</span><span class="ico ico-off">${ICONS.soundOff}</span>`,
    options.onMute,
  );
  sound.classList.add('hud-sound');
  const tierText = h('span', { class: 'q-tier', text: TIER_SHORT.high });
  const quality = iconButton('Graphics quality', 'Graphics', '', options.onQuality);
  quality.classList.add('hud-quality');
  quality.append(tierText, h('span', { class: 'q-pips', attrs: { 'aria-hidden': true } }, h('i'), h('i'), h('i')));
  const map = iconButton('Map and fast travel', 'Map (M)', `<span class="ico">${ICONS.map}</span>`, options.onMap);
  map.setAttribute('aria-keyshortcuts', 'M');
  const help = iconButton('Help and pause', 'Help', `<span class="ico">${ICONS.help}</span>`, options.onHelp);
  const actions = h(
    'div',
    // A plain group, not a toolbar: a toolbar promises arrow-key navigation, and the arrows drive.
    { class: 'hud-actions', attrs: { role: 'group', 'aria-label': 'Sound, graphics, map and help' } },
    sound,
    quality,
    map,
    help,
  );

  const speedNode = document.createTextNode('0');
  const boostFill = h('i');
  const telemetry = h(
    'div',
    { class: 'hud-tel glass', attrs: { 'aria-hidden': true } },
    h('div', 'tel-speed', h('span', 'tel-value', speedNode), h('span', { class: 'tel-unit', text: 'km/h' })),
    h('div', 'tel-boost', h('span', { class: 'tel-label', text: 'Boost' }), h('span', 'tel-bar', boostFill)),
  );

  const minimap = new MapCanvas('hud-map-canvas');
  // The toolbar's map button is the keyboard and screen-reader route; this is the pointer shortcut.
  const mapButton = h(
    'button',
    { class: 'hud-map', attrs: { type: 'button', tabindex: -1, 'aria-hidden': true, title: 'Open the map' } },
    minimap.canvas,
  );
  mapButton.addEventListener('click', () => {
    options.onMap();
    mapButton.blur();
  });

  const hints = h('div', { class: 'hud-hints glass', attrs: { 'aria-hidden': true } });
  for (const device of DEVICES) hints.append(bindingList(HINTS[device], `cheats for-${device}`));

  // The hints live in the stack so that, on layouts where the stack flows down from the top,
  // they queue up under the card and the toasts instead of colliding with them.
  const stack = h('div', 'hud-stack', hints);
  const el = h('div', 'hud', identity, actions, telemetry, mapButton, stack);

  let speedClock = SPEED_INTERVAL;
  let shownSpeed = 0;
  let shownBoost = -1;
  let shownLow = false;
  let driven = 0;
  let hintsDone = false;
  let mapClock = MAP_INTERVAL;
  let mapSize = 0;
  let mapDirty = true;
  let mapX = 0;
  let mapZ = 0;
  let mapHeading = 0;

  return {
    el,
    stack,
    show() {
      el.classList.add('is-on');
    },
    setMuted(muted) {
      sound.classList.toggle('is-muted', muted);
      sound.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
      sound.dataset.tip = muted ? 'Sound off' : 'Sound on';
    },
    setQuality(tier) {
      tierText.textContent = TIER_SHORT[tier];
      quality.dataset.tier = tier;
      quality.setAttribute('aria-label', `Graphics quality: ${TIER_NAME[tier]}. Activate to change`);
      quality.dataset.tip = `Graphics: ${TIER_NAME[tier]}`;
    },
    setBoosting(active) {
      telemetry.classList.toggle('is-boosting', active);
    },
    layoutMap(size, interactables, world, rover) {
      mapSize = size;
      mapButton.style.width = mapButton.style.height = `${size}px`;
      if (rover) {
        mapX = rover.position.x;
        mapZ = rover.position.z;
        mapHeading = rover.heading;
      }
      if (worldAt(mapX, mapZ) !== world) {
        // No rover yet, or it has not been moved yet: show where it will arrive.
        const { spawn } = zoneById(world.home);
        mapX = spawn.x;
        mapZ = spawn.z;
        mapHeading = spawn.heading;
      }
      const roomy = size >= MAP_LABEL_MIN_SIZE;
      minimap.render(size, {
        world,
        labels: roomy ? 'short' : 'none',
        interactables: roomy ? interactables : undefined,
        viewRadius: MAP_VIEW_RADIUS,
      });
      mapDirty = true;
      minimap.draw(mapX, mapZ, mapHeading);
    },
    refreshMap(interactables, world) {
      if (mapSize >= MAP_LABEL_MIN_SIZE) this.layoutMap(mapSize, interactables, world);
    },
    tick(dt, rover) {
      const speed = Number.isFinite(rover.speed) ? Math.abs(rover.speed) : 0;

      speedClock += dt;
      if (speedClock >= SPEED_INTERVAL) {
        speedClock = 0;
        const kmh = Math.min(Math.round(speed * 3.6), MAX_SPEED_SHOWN);
        if (kmh !== shownSpeed) {
          shownSpeed = kmh;
          speedNode.data = SPEED_TEXT[kmh];
        }
      }

      const energy = Math.min(Math.max(rover.boostEnergy, 0), 1);
      const boost = Math.round(energy * BOOST_STEPS);
      if (boost !== shownBoost) {
        shownBoost = boost;
        boostFill.style.transform = BOOST_TRANSFORM[boost];
        const low = energy < BOOST_LOW;
        if (low !== shownLow) {
          shownLow = low;
          telemetry.classList.toggle('is-low', low);
        }
      }

      if (!hintsDone) {
        driven += speed * dt;
        if (driven > HINT_DISTANCE) {
          hintsDone = true;
          hints.classList.add('is-done');
        }
      }

      mapClock += dt;
      if (mapClock >= MAP_INTERVAL) {
        mapClock = 0;
        const { x, z } = rover.position;
        const heading = rover.heading;
        if (
          mapDirty ||
          Math.abs(x - mapX) > MAP_MOVE ||
          Math.abs(z - mapZ) > MAP_MOVE ||
          Math.abs(heading - mapHeading) > MAP_TURN
        ) {
          mapDirty = false;
          mapX = x;
          mapZ = z;
          mapHeading = heading;
          minimap.draw(x, z, heading);
        }
      }
    },
  };
}

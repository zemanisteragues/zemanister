/**
 * The always-on layer once the visitor is driving: identity, toolbar, telemetry, minimap
 * and the control hints. Per-frame work is integer compares; the DOM is only written
 * when a displayed value actually changes, and only with strings built ahead of time.
 *
 * The minimap follows the rover. Where the rover is carried round a world that ends in its own
 * curve (src/contract/edge.ts) the world's edge and every pip would change sides in one redraw
 * and give the carry away, so the map's ground and its pips fade out with the bend
 * (`edge.weight`): gone from where the weight is 1, well before the carry, and back as the
 * weight falls on the way in. The rover's arrow and the north mark stay. In open space, where
 * no world is on show (`setSpace`), the map stands at that same blank step and says so.
 *
 * A trip between worlds is played with this layer up, and three things here are for it:
 *  - THE HELM'S HINTS (`setFlight`). While the visitor has a ship's controls the hints box
 *    shows what they do on that leg (FLIGHT_HINTS), over whichever hints were there, and
 *    gives those back as they were left.
 *  - THE MARK (`setMark`, 'ui:mark'): a bracket on something far off, the world a rover that
 *    flies itself is bound for, with its name and its range; an arrow at the picture's edge,
 *    on the way to it, when it is out of the picture. It is fed, not switched, as the
 *    standing readout is: unfed for MARK_UNFED seconds of running game time it goes. It is
 *    moved by a transform, written only when it has moved a whole pixel, with strings that
 *    are kept (a pixel it has stood on before costs none); it takes no pointer and no focus,
 *    and it is not read out: the readout's `say` and its note name the side in words.
 *  - OPEN SPACE (`setSpace`): the minimap blank, with those two words where the ground was.
 * None of the three moves by itself: reduced motion sees what everyone sees.
 *
 * THE VIEW BUTTON (`HudOptions.onView`, `setView`): a seventh button, after Photo, for the
 * view from the rover's own eye (core/camera/seat.ts). It is built only where the interface
 * asks for it, and it says which view is chosen (`aria-pressed`). Seven are shown only where
 * the top row has room for seven; everywhere else Graphics steps back to its row in the pause
 * menu and the row stays the six every breakpoint was reckoned for (styles/seat.css: the
 * count written into --hud-tools here is always that of the buttons built).
 *
 * DEBUG: `debug`, for the interface to carry on its own system's: which hints the box holds
 * and whether they have bowed out, the mark (shown, bracket or arrow, where on the page, how
 * often it was written), and whether the minimap reads open space. The page says the same
 * to a check that has only the page: `.hud-hints[data-hints]`, `.hud-mark[data-mode]` (with
 * `hidden` while it is away) and `.hud-map[data-space]`.
 */
import { worldAt, zoneById, type WorldDef } from '../config';
import type { PortfolioContent } from '../content';
import { edge } from '../core/edge';
import type { CameraView, GameEvents, Interactable, QualityTier, RoverApi } from '../types';
import { DEVICES, DRIFT_HINTS, FLIGHT_HINTS, HINTS, bindingList, type HelmLeg } from './controls';
import { h, releasePointerFocus } from './dom';
import { ICONS } from './icons';
import { MapCanvas } from './map';

export interface Hud {
  readonly el: HTMLElement;
  /** Column that holds the run panel, the card, warnings and hints. */
  readonly stack: HTMLElement;
  /** The toolbar's camera button: where the focus goes back to when photo mode closes. */
  readonly photo: HTMLElement;
  show(): void;
  setMuted(muted: boolean): void;
  setQuality(tier: QualityTier): void;
  /** Which view of the rover is chosen ('view:change'): the view button is pressed while it is the cockpit's. Nothing where the button was not built. */
  setView(view: CameraView): void;
  setBoosting(active: boolean): void;
  /**
   * The rover is weightless, or no longer ('rover:weightless'): the hints box shows what the
   * controls do there (DRIFT_HINTS) and counts its metres afresh, so they are seen however far
   * the visitor had driven before; switched back, the ordinary hints are as they were left,
   * bowed out or not.
   */
  setDrift(active: boolean): void;
  /**
   * The visitor has a ship's controls, or has let go ('flight:helm'): the hints box shows what
   * the controls do on that `leg` (FLIGHT_HINTS; 'space' where none is given), in place of
   * whichever hints were there, and changes with the leg. They stay for as long as the helm
   * is held: the rover is held on its pad there, so no metre is driven for them to bow out
   * by, and the way to leave is one of them. Let go, the box holds what it held before, bowed
   * out or not, also where the rover became weightless meanwhile or stopped being.
   */
  setFlight(active: boolean, leg?: HelmLeg): void;
  /**
   * One 'ui:mark': show the bracket where it says, or the arrow at the picture's edge on the
   * way to it. In the picture `x`, `y` are the picture's own, -1 … 1 with y up. Out of it
   * they are the way to it from the middle as the screen has it, right and up in equal
   * measure (not the picture's -1 … 1, which its shape stretches), of any length (none at
   * all: dead astern, and the arrow points down). Fed every frame it follows; unfed it goes
   * (`tick`).
   */
  setMark(mark: GameEvents['ui:mark']): void;
  /**
   * No world is on show (open space), or one is again: the minimap stands at its blank step
   * (the one it has past a world's edge) with "Open space" where the ground was, and is the
   * map again at once. Cheap to call every frame: it acts on a change only.
   */
  setSpace(open: boolean): void;
  /**
   * Resize and redraw the minimap's static layer for `world` (the one the rover is on). Pass
   * the rover when there is one: after a change of worlds the minimap must not wait for its
   * next tick to learn where the rover now stands.
   */
  layoutMap(size: number, interactables: readonly Interactable[], world: WorldDef, rover?: RoverApi): void;
  /** The things to drive up to changed: redraw the minimap's ticks, where it is big enough to have any. */
  refreshMap(interactables: readonly Interactable[], world: WorldDef): void;
  /** Once per rendered frame while the game is unpaused. It also takes the mark away when nobody feeds it any more. */
  tick(dt: number, rover: RoverApi): void;
  /** Lets go of the one thing that outlives the element: the watch on the picture's size. */
  dispose(): void;
  readonly debug: HudDebug;
}

/** What a check reads of the HUD's part in a trip (see the header). Live: every field is read when asked. */
export interface HudDebug {
  /** Which hints the box holds: the ordinary ones, the weightless ones, or at a ship's helm the leg. */
  readonly hints: 'drive' | 'drift' | HelmLeg;
  /** Those hints have bowed out (never at a helm). */
  readonly hintsDone: boolean;
  /**
   * The mark: on the page or not; as the bracket (`inside`) or as the arrow at the edge;
   * where it stands, CSS px from the picture's top left; which way the arrow points, degrees
   * clockwise from screen right; and how many times its place has been written to the page.
   */
  readonly mark: { readonly shown: boolean; readonly inside: boolean; readonly x: number; readonly y: number; readonly turn: number; readonly writes: number };
  /** The minimap is blank and reads "Open space". */
  readonly space: boolean;
}

export interface HudOptions {
  content: PortfolioContent;
  onMute(): void;
  onQuality(): void;
  onPhoto(): void;
  /** The view button was pressed: go to the other view of the rover. Left out: no button is built. */
  onView?(): void;
  onMap(): void;
  onPassport(): void;
  onHelp(): void;
}

const TIER_SHORT: Record<QualityTier, string> = { low: 'LO', medium: 'MED', high: 'HI' };
const TIER_NAME: Record<QualityTier, string> = { low: 'Low', medium: 'Medium', high: 'High' };

const SPEED_INTERVAL = 0.1;
/**
 * The most the telemetry shows, km/h, one kept string for each. Over the fastest the rover
 * goes anywhere, which is its own flight in open space: 140 m/s, 504 km/h (SOLO.space in
 * world/flight/solo/plan.ts), so that the number beside the readout's "Closing" is a true
 * one for the whole crossing. Still three digits wide.
 */
const MAX_SPEED_SHOWN = 520;
const SPEED_TEXT: string[] = Array.from({ length: MAX_SPEED_SHOWN + 1 }, (_, i) => String(i));
const BOOST_STEPS = 50;
const BOOST_TRANSFORM: string[] = Array.from({ length: BOOST_STEPS + 1 }, (_, i) => `scaleX(${i / BOOST_STEPS})`);
const BOOST_LOW = 0.18;

const MAP_INTERVAL = 1 / 15;
/**
 * Metres from the rover to the edge of the minimap unless a world supplies its own radius.
 */
const MAP_VIEW_RADIUS = 150;
/** Below this the disc is too small for words. */
const MAP_LABEL_MIN_SIZE = 124;
const MAP_MOVE = 0.4;
const MAP_TURN = 0.03;
/**
 * The minimap fades with the bend in this many steps, so that a redraw is owed when the step
 * changes and not for every breath of a parked rover. Step 0 (a weight under 1/128) is the
 * map as it always was; the last step (a weight of 1, and the hair under it) is blank.
 */
const MAP_FADE_STEPS = 64;
/** How far the minimap is faded right now, in steps: by last frame's weight, which is as good (see core/edge). */
const mapFadeStep = (): number => Math.round(Math.min(Math.max(edge.weight, 0), 1) * MAP_FADE_STEPS);
/** Metres driven before the control hints bow out. */
const HINT_DISTANCE = 45;
/**
 * And metres drifted before the weightless ones do. Longer: there are two new things to find
 * out (up and down), and the first stretch is one straight corridor that asks for neither.
 */
const DRIFT_HINT_DISTANCE = 120;

/** Seconds of running game time without a 'ui:mark' after which the mark goes: the standing readout's own. */
const MARK_UNFED = 0.5;
/** The bracket's side, and the arrow's, CSS px. */
const MARK_SIZE = 56;
const MARK_ARROW = 24;
/**
 * The arrow does not ride the picture's very edge, where the HUD's own furniture stands, but
 * an ellipse inside it: MARK_INSET px in from each side, and never more than MARK_INSET_SHARE
 * of the picture's shorter side. 128 px puts the arrow's top 116 px down, just under the
 * standing readout (whose foot is about 115 px down on a desktop), and its words 83 px up
 * from the bottom, over the hints (62 px); the four corners, where the chip, the toolbar,
 * the telemetry and the minimap are, an ellipse never reaches. On a phone held upright
 * (390 px across: 117 px in, an ellipse 156 px wide) the arrow at the top stands between
 * the telemetry and the minimap, and its words may run under them: the mark is drawn below
 * everything else of the HUD, so nothing of that is hidden by it. (Reckoned, not driven.)
 */
const MARK_INSET = 128;
const MARK_INSET_SHARE = 0.3;
/** The arrow turns in steps of this many degrees. */
const MARK_TURN = 2;
/**
 * The mark's transforms, kept: `translateX` and `translateY` by whole pixel, `rotate` by step.
 * Each is built the first time the mark stands there and never again, so a mark that follows
 * a globe across the picture builds no string where it has been before.
 */
const MARK_X: string[] = [];
const MARK_Y: string[] = [];
const MARK_ROTATE: string[] = [];
/** Four corner ticks, each leg 13 of the square's 56 units, a line of 2: drawn to fill the bracket's box. */
const MARK_CORNERS =
  '<svg viewBox="0 0 56 56" width="100%" height="100%" style="display:block" aria-hidden="true" focusable="false">' +
  '<path d="M1 14V1h13M42 1h13v13M55 42v13H42M14 55H1V42" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
/** An arrowhead that points to screen right, drawn to fill the arrow's box: turned by `rotate`. */
const MARK_POINTER =
  '<svg viewBox="0 0 24 24" width="100%" height="100%" style="display:block" aria-hidden="true" focusable="false">' +
  '<path d="M5 3.5 20 12 5 20.5 9 12z" fill="currentColor"/></svg>';
/**
 * The mark's look, and the minimap caption's. They are set here, on the few elements
 * themselves: nothing of them answers to the layout (they are the same in both arrangements
 * and on every screen), and the mark's numbers are the ones its arithmetic above uses. The
 * mark is two nested boxes of no size at the picture's top left, the outer moved across and
 * the inner down, with everything hung round that point: the bracket and the arrow centred
 * on it, the words under them. A dark halo keeps the lines and the words legible over a
 * bright globe.
 */
const MARK_STYLE = 'position:absolute;top:0;left:0;width:0;height:0;pointer-events:none;will-change:transform;color:var(--accent-2);';
const MARK_RISE_STYLE = 'position:absolute;top:0;left:0;width:0;height:0;will-change:transform;';
const MARK_HALO = 'filter:drop-shadow(0 0 2px rgb(0 0 0 / 0.85));';
const MARK_BOX_STYLE = `position:absolute;top:${-MARK_SIZE / 2}px;left:${-MARK_SIZE / 2}px;width:${MARK_SIZE}px;height:${MARK_SIZE}px;${MARK_HALO}`;
const MARK_ARROW_STYLE = `position:absolute;top:${-MARK_ARROW / 2}px;left:${-MARK_ARROW / 2}px;width:${MARK_ARROW}px;height:${MARK_ARROW}px;${MARK_HALO}`;
const MARK_TEXT_STYLE =
  'position:absolute;left:0;display:grid;justify-items:center;gap:4px;transform:translateX(-50%);white-space:nowrap;text-shadow:0 1px 3px rgb(0 0 0 / 0.85);';
/** Where the words begin under the point: 8 px under the bracket, and under the arrow. */
const MARK_TEXT_UNDER_BOX = `${MARK_SIZE / 2 + 8}px`;
const MARK_TEXT_UNDER_ARROW = `${MARK_ARROW / 2 + 8}px`;
const MARK_LABEL_STYLE = 'color:var(--ink);font:600 11px/1 var(--font-mono);letter-spacing:0.14em;text-transform:uppercase;';
const MARK_FINE_STYLE = 'color:var(--ink-soft);font:500 10px/1 var(--font-mono);font-variant-numeric:tabular-nums;letter-spacing:0.06em;';
/**
 * "Open space" on the blank minimap: under the rover's arrow (whose halo ends 10.4 px under
 * the middle of the largest disc and 8 px under that of the smallest), in the middle 64% of
 * the disc. Ten capitals with their spacing are 67 px at 9 px, one line on the two larger
 * discs (105 and 84 px of room); at 7.5 px they are 56 px, one line on the 92 px disc (59 px)
 * and two on the 64 px one (41 px), each inside the disc's chord there. (Reckoned, not driven.)
 */
const SPACE_CAPTION_STYLE =
  'position:absolute;top:64%;left:50%;width:64%;transform:translateX(-50%);pointer-events:none;' +
  'color:var(--muted);font:600 9px/1.2 var(--font-mono);letter-spacing:0.14em;text-align:center;text-transform:uppercase;';
const SPACE_CAPTION_SIZE = '9px';
const SPACE_CAPTION_SIZE_SMALL = '7.5px';

/**
 * Keep `size` equal to the box of `target`, from now until the watch is disconnected. Made
 * out here so that the watch's callback holds the two numbers and nothing else: one that
 * held the HUD's own scope would keep the whole HUD alive for as long as it watched.
 */
function watchBox(target: HTMLElement, size: { width: number; height: number }): ResizeObserver {
  const watch = new ResizeObserver((entries) => {
    const box = entries[entries.length - 1].contentRect;
    // (A box of nothing is the HUD not laid out, hidden behind the start screen: no news.)
    if (box.width > 0 && box.height > 0) {
      size.width = box.width;
      size.height = box.height;
    }
  });
  watch.observe(target);
  return watch;
}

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
  const photo = iconButton('Photo mode', 'Photo (C)', `<span class="ico">${ICONS.camera}</span>`, options.onPhoto);
  photo.classList.add('hud-photo');
  photo.setAttribute('aria-keyshortcuts', 'C');
  // The view of the rover (see the header): only where the interface asks for it.
  const viewButton = options.onView ? iconButton('Cockpit view', 'View (V)', `<span class="ico">${ICONS.view}</span>`, options.onView) : null;
  if (viewButton) {
    viewButton.classList.add('hud-view');
    viewButton.setAttribute('aria-keyshortcuts', 'V');
    viewButton.setAttribute('aria-pressed', 'false');
  }
  const map = iconButton('Map and fast travel', 'Map (M)', `<span class="ico">${ICONS.map}</span>`, options.onMap);
  map.setAttribute('aria-keyshortcuts', 'M');
  const passport = iconButton('Passport', 'Passport', `<span class="ico">${ICONS.passport}</span>`, options.onPassport);
  passport.classList.add('hud-passport');
  const help = iconButton('Help and pause', 'Help', `<span class="ico">${ICONS.help}</span>`, options.onHelp);
  const actions = h(
    'div',
    // A plain group, not a toolbar: a toolbar promises arrow-key navigation, and the arrows drive.
    { class: 'hud-actions', attrs: { role: 'group', 'aria-label': viewButton ? 'Sound, graphics, photo mode, view, map, passport and help' : 'Sound, graphics, photo mode, map, passport and help' } },
    sound,
    quality,
    photo,
    map,
    passport,
    help,
  );
  if (viewButton) photo.after(viewButton);

  const speedNode = document.createTextNode('0');
  const boostFill = h('i');
  const telemetry = h(
    'div',
    { class: 'hud-tel glass', attrs: { 'aria-hidden': true } },
    h('div', 'tel-speed', h('span', 'tel-value', speedNode), h('span', { class: 'tel-unit', text: 'km/h' })),
    h('div', 'tel-boost', h('span', { class: 'tel-label', text: 'Boost' }), h('span', 'tel-bar', boostFill)),
  );

  const minimap = new MapCanvas('hud-map-canvas');
  // What the blank disc says where no world is on show (`setSpace`).
  const spaceCaption = h('span', { class: 'hud-map-space', text: 'Open space' });
  spaceCaption.style.cssText = SPACE_CAPTION_STYLE;
  spaceCaption.hidden = true;
  // The toolbar's map button is the keyboard and screen-reader route; this is the pointer shortcut.
  const mapButton = h(
    'button',
    { class: 'hud-map', attrs: { type: 'button', tabindex: -1, 'aria-hidden': true, title: 'Open the map' } },
    minimap.canvas,
    spaceCaption,
  );
  mapButton.addEventListener('click', () => {
    options.onMap();
    mapButton.blur();
  });

  const hints = h('div', { class: 'hud-hints glass', attrs: { 'aria-hidden': true, 'data-hints': 'drive' } });
  const driveHints = DEVICES.map((device) => bindingList(HINTS[device], `cheats for-${device}`));
  hints.append(...driveHints);
  /** The same three lists for a weightless rover (see `setDrift`): made the first time they are wanted. */
  let driftHints: HTMLUListElement[] | null = null;
  /** And for each leg at a ship's helm (see `setFlight`): each made the first time it is wanted. */
  const flightHints: Partial<Record<HelmLeg, HTMLUListElement[]>> = {};

  // The mark (`setMark`): the bracket or the arrow, and under either the name and the range.
  const markBox = h('span', { class: 'hud-mark-box', html: MARK_CORNERS });
  markBox.style.cssText = MARK_BOX_STYLE;
  const markArrow = h('span', { class: 'hud-mark-arrow', html: MARK_POINTER });
  markArrow.style.cssText = MARK_ARROW_STYLE;
  markArrow.hidden = true;
  const markLabelNode = document.createTextNode('');
  const markFineNode = document.createTextNode('');
  const markLabelEl = h('span', 'hud-mark-label', markLabelNode);
  markLabelEl.style.cssText = MARK_LABEL_STYLE;
  const markFineEl = h('span', 'hud-mark-fine', markFineNode);
  markFineEl.style.cssText = MARK_FINE_STYLE;
  // (A range of no words keeps no row for one.)
  markFineEl.hidden = true;
  const markText = h('span', 'hud-mark-text', markLabelEl, markFineEl);
  markText.style.cssText = MARK_TEXT_STYLE;
  markText.style.top = MARK_TEXT_UNDER_BOX;
  const markRise = h('div', null, markBox, markArrow, markText);
  markRise.style.cssText = MARK_RISE_STYLE;
  const mark = h('div', { class: 'hud-mark', attrs: { 'aria-hidden': true, 'data-mode': 'bracket' } }, markRise);
  mark.style.cssText = MARK_STYLE;
  mark.hidden = true;

  // The hints live in the stack so that, on layouts where the stack flows down from the top,
  // they queue up under the card and the toasts instead of colliding with them.
  const stack = h('div', 'hud-stack', hints);
  // (The mark goes first: it is drawn under the rest, wherever in the picture it stands.)
  const el = h('div', 'hud', mark, identity, actions, telemetry, mapButton, stack);
  // What keeps clear of the toolbar reads its width from the style sheet, by this count.
  el.style.setProperty('--hud-tools', String(actions.childElementCount));

  let speedClock = SPEED_INTERVAL;
  let shownSpeed = 0;
  let shownBoost = -1;
  let shownLow = false;
  let driven = 0;
  let hintsDone = false;
  /** The rover is weightless (the hints are the weightless ones); and how the ordinary ones stood when it became so. */
  let drifting = false;
  let drivenBefore = 0;
  let doneBefore = false;
  /** The visitor has a ship's controls, on this leg: the box holds the helm's hints over the others. */
  let helm: HelmLeg | null = null;
  let mapClock = MAP_INTERVAL;
  let mapSize = 0;
  let mapDirty = true;
  let mapX = 0;
  let mapZ = 0;
  let mapHeading = 0;
  /** The fade the minimap was last drawn with, in steps of MAP_FADE_STEPS. */
  let mapFade = 0;
  /** No world is on show: the minimap is blank whatever the bend says. */
  let space = false;
  /** The size the caption was last given: SPACE_CAPTION_SIZE, as its style has it, or the small one. */
  let captionSmall = false;

  /** The mark is on the page; seconds of running game time since it was last fed; and what the page holds of it. */
  let markOn = false;
  let markUnfed = 0;
  let markInside = true;
  let markX = -1;
  let markY = -1;
  let markTurn = -1;
  let markLabel = '';
  let markFine = '';
  let markWrites = 0;
  /** The picture's size, CSS px (the HUD covers it), kept by a watch from the first mark on: no feed measures the page. */
  const view = { width: 0, height: 0 };
  let viewWatch: ResizeObserver | null = null;

  /** Put into the box the hints that belong there now: the helm's over the weightless ones over the ordinary ones. */
  function showHints(): void {
    let lists = driveHints;
    if (helm) {
      const leg = helm;
      lists = flightHints[leg] ??= DEVICES.map((device) => bindingList(FLIGHT_HINTS[leg][device], `cheats for-${device}`));
    } else if (drifting) {
      lists = driftHints ??= DEVICES.map((device) => bindingList(DRIFT_HINTS[device], `cheats for-${device}`));
    }
    hints.replaceChildren(...lists);
    hints.dataset.hints = helm ?? (drifting ? 'drift' : 'drive');
    // At a helm they stay (see `setFlight`); what had bowed out before is bowed out again after.
    hints.classList.toggle('is-done', helm === null && hintsDone);
  }

  /** The step the minimap is to be drawn at now. */
  const fadeStep = (): number => (space ? MAP_FADE_STEPS : mapFadeStep());

  const debugMark = {
    get shown() {
      return markOn;
    },
    get inside() {
      return markInside;
    },
    get x() {
      return markX;
    },
    get y() {
      return markY;
    },
    get turn() {
      return markInside ? 0 : markTurn * MARK_TURN;
    },
    get writes() {
      return markWrites;
    },
  };
  const debug: HudDebug = {
    get hints() {
      return helm ?? (drifting ? 'drift' : 'drive');
    },
    get hintsDone() {
      return helm === null && hintsDone;
    },
    mark: debugMark,
    get space() {
      return space;
    },
  };

  return {
    el,
    stack,
    photo,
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
    setView(chosen) {
      if (!viewButton) return;
      const pressed = chosen === 'cockpit';
      viewButton.setAttribute('aria-pressed', String(pressed));
      // The tip names what a press goes to.
      viewButton.dataset.tip = pressed ? 'Chase view (V)' : 'View (V)';
    },
    setBoosting(active) {
      telemetry.classList.toggle('is-boosting', active);
    },
    setDrift(active) {
      if (active === drifting) return;
      drifting = active;
      if (active) {
        drivenBefore = driven;
        doneBefore = hintsDone;
        driven = 0;
        hintsDone = false;
      } else {
        driven = drivenBefore;
        hintsDone = doneBefore;
      }
      // (At a helm the box keeps the helm's hints: what changed here shows when it is let go.)
      showHints();
    },
    setFlight(active, leg = 'space') {
      const next = active ? leg : null;
      if (next === helm) return;
      helm = next;
      el.classList.toggle('has-helm', helm !== null);
      showHints();
    },
    setMark(feed) {
      const { x, y } = feed;
      // A place that is no number (the globe is at the lens) is no place: the last one stands until it goes unfed.
      if (!Number.isFinite(x + y)) return;
      if (!viewWatch) {
        // The one time the page is measured: from here the watch keeps the size.
        view.width = el.clientWidth || window.innerWidth;
        view.height = el.clientHeight || window.innerHeight;
        viewWatch = watchBox(el, view);
      }
      const { width, height } = view;
      if (!(width > 0 && height > 0)) return;
      const inside = feed.inside;
      let px: number;
      let py: number;
      let turn = markTurn;
      if (inside) {
        px = (0.5 + x * 0.5) * width;
        py = (0.5 - y * 0.5) * height;
      } else {
        // The way to it as the screen has it, right and down here, in equal measure. It is not
        // scaled by the picture's shape: that would lay the arrow flatter than the way truly
        // is on a wide picture and steeper on a tall one.
        let dx = x;
        let dy = -y;
        if (Math.abs(dx) + Math.abs(dy) < 1e-6) {
          dx = 0;
          dy = 1;
        }
        // Where that way meets the ellipse the arrow rides (see MARK_INSET).
        const inset = Math.min(MARK_INSET, Math.min(width, height) * MARK_INSET_SHARE);
        const reach = 1 / Math.hypot(dx / (width / 2 - inset), dy / (height / 2 - inset));
        px = width / 2 + dx * reach;
        py = height / 2 + dy * reach;
        const steps = 360 / MARK_TURN;
        turn = (Math.round((Math.atan2(dy, dx) * 180) / Math.PI / MARK_TURN) + steps) % steps;
      }
      // Whole pixels, inside the picture: they are also where the kept strings are looked up.
      px = Math.min(Math.max(Math.round(px), 0), Math.ceil(width));
      py = Math.min(Math.max(Math.round(py), 0), Math.ceil(height));

      if (inside !== markInside) {
        markInside = inside;
        markBox.hidden = !inside;
        markArrow.hidden = inside;
        markText.style.top = inside ? MARK_TEXT_UNDER_BOX : MARK_TEXT_UNDER_ARROW;
        mark.dataset.mode = inside ? 'bracket' : 'arrow';
      }
      if (px !== markX) {
        markX = px;
        mark.style.transform = MARK_X[px] ??= `translateX(${px}px)`;
        markWrites++;
      }
      if (py !== markY) {
        markY = py;
        markRise.style.transform = MARK_Y[py] ??= `translateY(${py}px)`;
        markWrites++;
      }
      if (!inside && turn !== markTurn) {
        markTurn = turn;
        markArrow.style.transform = MARK_ROTATE[turn] ??= `rotate(${turn * MARK_TURN}deg)`;
      }
      if (feed.label !== markLabel) {
        markLabel = feed.label;
        markLabelNode.data = markLabel;
      }
      if (feed.fine !== markFine) {
        if ((feed.fine === '') !== (markFine === '')) markFineEl.hidden = feed.fine === '';
        markFine = feed.fine;
        markFineNode.data = markFine;
      }
      markUnfed = 0;
      if (!markOn) {
        markOn = true;
        mark.hidden = false;
      }
    },
    setSpace(open) {
      if (open === space) return;
      space = open;
      spaceCaption.hidden = !open;
      if (open) mapButton.dataset.space = 'on';
      else delete mapButton.dataset.space;
      // At once, both ways, and not at the minimap's next turn: the ground goes from the map in
      // the frame it goes from the picture, and is back in the frame the world is.
      if (mapSize > 0) {
        mapFade = fadeStep();
        minimap.draw(mapX, mapZ, mapHeading, true, mapFade / MAP_FADE_STEPS);
      }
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
      if (captionSmall === roomy) {
        // The two smaller discs take the caption in the smaller size.
        captionSmall = !roomy;
        spaceCaption.style.fontSize = captionSmall ? SPACE_CAPTION_SIZE_SMALL : SPACE_CAPTION_SIZE;
      }
      // The button's one-pixel border on each side is inside its declared size.
      // Match the canvas content box so the browser never shrinks the map labels.
      minimap.render(size - 2, {
        world,
        labels: roomy ? 'short' : 'none',
        interactables: roomy ? interactables : undefined,
        viewRadius: world.map?.viewRadius ?? MAP_VIEW_RADIUS,
      });
      mapDirty = true;
      // Faded as the tick would fade it: a layer redrawn while the rover is out past the edge
      // (a place on the far side was just built), or in open space, must not flash the world
      // back for a tick.
      mapFade = fadeStep();
      minimap.draw(mapX, mapZ, mapHeading, true, mapFade / MAP_FADE_STEPS);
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

      // (At a helm the rover is held and the helm's hints stay: nothing is counted there.)
      if (!hintsDone && helm === null) {
        // (Weightless, up and down count as much as ahead, and the speed along the nose misses them.)
        const pace = drifting ? rover.velocity.length() : speed;
        driven += (Number.isFinite(pace) ? pace : 0) * dt;
        if (driven > (drifting ? DRIFT_HINT_DISTANCE : HINT_DISTANCE)) {
          hintsDone = true;
          hints.classList.add('is-done');
        }
      }

      mapClock += dt;
      if (mapClock >= MAP_INTERVAL) {
        mapClock = 0;
        const { x, z } = rover.position;
        const heading = rover.heading;
        const fade = fadeStep();
        if (
          mapDirty ||
          fade !== mapFade ||
          Math.abs(x - mapX) > MAP_MOVE ||
          Math.abs(z - mapZ) > MAP_MOVE ||
          Math.abs(heading - mapHeading) > MAP_TURN
        ) {
          mapDirty = false;
          mapX = x;
          mapZ = z;
          mapHeading = heading;
          mapFade = fade;
          minimap.draw(x, z, heading, true, fade / MAP_FADE_STEPS);
        }
      }

      // The mark is fed, not switched: whoever fed it has stopped (the flight is over, or it fell over).
      if (markOn) {
        markUnfed += dt;
        if (markUnfed >= MARK_UNFED) {
          markOn = false;
          mark.hidden = true;
        }
      }
    },
    dispose() {
      viewWatch?.disconnect();
      viewWatch = null;
    },
    debug,
  };
}

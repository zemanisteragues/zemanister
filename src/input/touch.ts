import './touch.css';
import { FONTS, PALETTE } from '../config';
import type { ControlState, GameContext, GameEvents, RoverSystem } from '../types';
import { clearAxes, deadZone, neutralAxes, shapeStick, type InputHost } from './shared';

/** Knob travel from the centre of the base at full deflection, CSS px. */
const THROW = 50;
/** Per-axis dead zone: a cross-shaped neutral area, so driving straight tolerates a wobbly thumb. */
const STICK_DEAD_ZONE = 0.14;
/** Full output slightly before the rim, so a diagonal push still reaches ~0.8 on both axes. */
const STICK_FULL = 0.88;
/** Keep the base this far inside the screen edges. */
const EDGE_MARGIN = 6;
/** A click this soon after a pointer release belongs to that pointer, not to a keyboard or switch device. */
const CLICK_AFTER_POINTER_MS = 700;
/** The boost ring redraws only when the reserve moves by one of this many steps. */
const ENERGY_STEPS = 48;

/** What the stick reads, and what a screen reader is told of it, while the rover is the visitor's to drive. */
const STICK_LABEL = 'Drive';
const STICK_ARIA = 'Joystick: drag sideways to steer, up to drive, down to reverse';

const STICK_MARKUP =
  '<div class="touch-stick-base"><svg viewBox="0 0 132 132">' +
  '<path d="M59 21l7-7 7 7M59 111l7 7 7-7M21 59l-7 7 7 7M111 59l7 7-7 7"/></svg></div>' +
  `<span class="touch-stick-label">${STICK_LABEL}</span>`;

/** The part of a ship's trip its helm is held in, as 'flight:helm' names it. */
type HelmLeg = GameEvents['flight:helm']['leg'];

/**
 * What the stick, Boost and Brake read while the visitor has a ship's controls ('flight:helm'),
 * leg by leg. The controls are the ones in hand and thrust hurries on every leg; what each is
 * CALLED follows what it does to the ship there (the keyboard's and the pad's words for the
 * same are FLIGHT_HINTS in ui/controls.ts). Going up, the ship is steered against its drift,
 * Boost burns harder and Brake eases off; coming down, Boost drops it faster and Brake brakes
 * harder; in open space there is nothing to steer against, and the stick, like the two
 * buttons, only makes the trip faster or slower. The longest of these words on the smallest
 * button ("Slower" on Brake's 56 px: six capitals of 5.4 px and their spacing, 39 px) is
 * inside the 43 px that button has within its border at the foot of its label. (Reckoned,
 * not driven.)
 */
const HELM: Record<HelmLeg, { stick: string; stickAria: string; boost: string; boostAria: string; brake: string; brakeAria: string }> = {
  up: {
    stick: 'Steer',
    stickAria: 'Joystick: drag sideways to steer the ship, up to burn harder, down to ease off',
    boost: 'Burn',
    boostAria: 'Burn harder (hold)',
    brake: 'Ease',
    brakeAria: 'Ease off (hold)',
  },
  down: {
    stick: 'Steer',
    stickAria: 'Joystick: drag sideways to steer the ship, up to drop faster, down to brake harder',
    boost: 'Drop',
    boostAria: 'Drop faster (hold)',
    brake: 'Brake',
    brakeAria: 'Brake harder (hold)',
  },
  space: {
    stick: 'Speed',
    stickAria: 'Joystick: drag up to go faster, down to go slower',
    boost: 'Faster',
    boostAria: 'Faster (hold)',
    brake: 'Slower',
    brakeAria: 'Slower (hold)',
  },
};

const svg = (body: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const ICON = {
  hop: svg('<path d="M12 17V4.5M6.5 10 12 4.5 17.5 10M7 21h10"/>'),
  boost: svg('<path d="M13.5 2.5 5.5 13.5h6l-1 8 8-11h-6z"/>'),
  brake: svg(
    '<circle cx="12" cy="12" r="6.5"/>' +
      '<path d="M12 8.8v3.6M12 15.2v.1M4.2 6.5a9.6 9.6 0 0 0 0 11M19.8 6.5a9.6 9.6 0 0 1 0 11"/>',
  ),
  interact: svg('<circle cx="12" cy="12" r="8"/><circle class="touch-fill" cx="12" cy="12" r="2.8"/>'),
} as const;

/** "#rrggbb" → "r g b", so the stylesheet can apply its own alpha per rule. */
function channels(hex: string): string {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return `${n >> 16} ${(n >> 8) & 255} ${n & 255}`;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function capture(target: HTMLElement, pointerId: number): void {
  try {
    target.setPointerCapture(pointerId);
  } catch {
    // The pointer is already gone (synthetic or cancelled events): nothing to hold on to.
  }
}

function uncapture(target: HTMLElement, pointerId: number): void {
  try {
    if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
  } catch {
    // Same as above.
  }
}

function isPrimary(event: PointerEvent): boolean {
  return event.pointerType !== 'mouse' || event.button === 0;
}

/* ---------------------------------------------------------------- joystick */

interface Stick {
  readonly zone: HTMLElement;
  /** The viewport changed under a held stick: refresh the bounds it is clamped to. */
  measure(): void;
  release(): void;
  /** Change the word over the base and what a screen reader is told the stick does. */
  relabel(label: string, ariaLabel: string): void;
}

/**
 * Floating joystick: the base jumps to wherever the thumb lands inside the zone, deflection is
 * measured from that landing point, and the base trails a thumb that pushes past the rim.
 */
function createStick(root: HTMLElement, axes: ControlState): Stick {
  const zone = element('div', 'touch-stick-zone');
  zone.setAttribute('role', 'group');
  zone.setAttribute('aria-label', STICK_ARIA);
  const stick = element('div', 'touch-stick');
  stick.setAttribute('aria-hidden', 'true');
  stick.innerHTML = STICK_MARKUP;
  const text = stick.querySelector<HTMLElement>('.touch-stick-label');
  const knob = element('div', 'touch-stick-knob');
  stick.append(knob);
  zone.append(stick);

  let pointer = -1;
  let originX = 0;
  let originY = 0;
  let deflectX = 0;
  let deflectY = 0;
  // Resting centre of the base and the box its centre may move in, client px.
  let restX = 0;
  let restY = 0;
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;

  function measure(): void {
    const rect = zone.getBoundingClientRect();
    const safe = getComputedStyle(root);
    const half = stick.offsetWidth / 2;
    // offsetLeft/Top ignore the transform, so this stays the resting centre while the base is moved.
    restX = rect.left + stick.offsetLeft + half;
    restY = rect.top + stick.offsetTop + half;
    minX = rect.left + (Number.parseFloat(safe.paddingLeft) || 0) + half + EDGE_MARGIN;
    maxX = Math.max(minX, rect.right - half);
    maxY = rect.bottom - (Number.parseFloat(safe.paddingBottom) || 0) - half - EDGE_MARGIN;
    minY = Math.min(maxY, rect.top);
  }

  function render(): void {
    const baseX = Math.min(Math.max(originX, minX), maxX);
    const baseY = Math.min(Math.max(originY, minY), maxY);
    stick.style.transform = `translate3d(${(baseX - restX).toFixed(1)}px,${(baseY - restY).toFixed(1)}px,0)`;
    knob.style.transform = `translate3d(${deflectX.toFixed(1)}px,${deflectY.toFixed(1)}px,0)`;
  }

  function release(): void {
    if (pointer === -1) return;
    uncapture(zone, pointer);
    pointer = -1;
    deflectX = deflectY = 0;
    axes.steer = 0;
    axes.throttle = 0;
    stick.classList.remove('touch-stick--active');
    stick.style.transform = '';
    knob.style.transform = '';
  }

  function onDown(event: PointerEvent): void {
    if (pointer !== -1 || !isPrimary(event)) return;
    pointer = event.pointerId;
    capture(zone, pointer);
    // Keeps the long-press magnifier, text selection and emulated mouse events away.
    event.preventDefault();
    measure();
    originX = event.clientX;
    originY = event.clientY;
    deflectX = deflectY = 0;
    stick.classList.add('touch-stick--active');
    render();
  }

  function onMove(event: PointerEvent): void {
    if (event.pointerId !== pointer) return;
    let dx = event.clientX - originX;
    let dy = event.clientY - originY;
    const distance = Math.hypot(dx, dy);
    if (distance > THROW) {
      // Drag the origin along, so reversing never needs a long trip back to where the thumb landed.
      const excess = (distance - THROW) / distance;
      originX += dx * excess;
      originY += dy * excess;
      dx -= dx * excess;
      dy -= dy * excess;
    }
    deflectX = dx;
    deflectY = dy;
    // Screen right is steer right (-1); screen up is forward (+1).
    axes.steer = -shapeStick(deadZone(dx / THROW, STICK_DEAD_ZONE, STICK_FULL));
    axes.throttle = -deadZone(dy / THROW, STICK_DEAD_ZONE, STICK_FULL);
    render();
  }

  function onEnd(event: PointerEvent): void {
    if (event.pointerId === pointer) release();
  }

  zone.addEventListener('pointerdown', onDown);
  zone.addEventListener('pointermove', onMove);
  zone.addEventListener('pointerup', onEnd);
  zone.addEventListener('pointercancel', onEnd);
  zone.addEventListener('lostpointercapture', onEnd);

  return {
    zone,
    measure() {
      if (pointer !== -1) {
        measure();
        render();
      }
    },
    release,
    relabel(label, ariaLabel) {
      if (text) text.textContent = label;
      zone.setAttribute('aria-label', ariaLabel);
    },
  };
}

/* ----------------------------------------------------------------- buttons */

/**
 * press:   fires as the finger lands (hop wants no latency).
 * release: fires when the finger lifts inside the button. Touch `pointerdown` does not count as
 *          user activation but `pointerup` does, and Interact may open a link in a new tab.
 * hold:    reports `held` while a finger is on it.
 */
type ButtonMode = 'press' | 'release' | 'hold';

interface PadButton {
  readonly node: HTMLButtonElement;
  readonly held: boolean;
  release(): void;
  /**
   * Change the word under the icon and what a screen reader is told. `latch`: a press button
   * is meanwhile toggled by a click as a hold button is (the press itself is not sent), for
   * the time its press means a hold to the game.
   */
  relabel(label: string, ariaLabel: string, latch?: boolean): void;
}

function createButton(
  kind: keyof typeof ICON,
  label: string,
  ariaLabel: string,
  mode: ButtonMode,
  feedback: () => void,
  fire?: () => void,
): PadButton {
  const node = element('button', `touch-btn touch-btn--${kind}`);
  node.type = 'button';
  node.setAttribute('aria-label', ariaLabel);
  node.innerHTML = `${ICON[kind]}<span class="touch-btn-label">${label}</span>`;
  const text = node.querySelector<HTMLElement>('.touch-btn-label');
  if (mode === 'hold') node.setAttribute('aria-pressed', 'false');

  let pointer = -1;
  /** Hold buttons can be toggled on by a keyboard or switch device, which cannot hold. */
  let latched = false;
  /** A click toggles the button: always for a hold button, for another only while `relabel` asks. */
  let latches = mode === 'hold';
  let lastPointerEnd = -Infinity;

  function paint(): void {
    const down = pointer !== -1 || latched;
    node.classList.toggle('touch-btn--down', down);
    if (latches) node.setAttribute('aria-pressed', String(down));
  }

  function release(): void {
    if (pointer !== -1) {
      uncapture(node, pointer);
      // The finger is still down; the click it may produce on lifting is not a new press.
      lastPointerEnd = performance.now();
    }
    pointer = -1;
    latched = false;
    paint();
  }

  node.addEventListener('pointerdown', (event) => {
    if (pointer !== -1 || !isPrimary(event)) return;
    pointer = event.pointerId;
    capture(node, pointer);
    latched = false;
    paint();
    feedback();
    if (mode === 'press') fire?.();
  });

  const onEnd = (event: PointerEvent): void => {
    if (event.pointerId !== pointer) return;
    pointer = -1;
    lastPointerEnd = event.timeStamp;
    paint();
    if (mode === 'release' && event.type === 'pointerup') {
      // Sliding off before lifting cancels, like any button.
      const rect = node.getBoundingClientRect();
      const slack = 14;
      const inside =
        event.clientX >= rect.left - slack &&
        event.clientX <= rect.right + slack &&
        event.clientY >= rect.top - slack &&
        event.clientY <= rect.bottom + slack;
      if (inside) fire?.();
    }
  };
  node.addEventListener('pointerup', onEnd);
  node.addEventListener('pointercancel', onEnd);
  node.addEventListener('lostpointercapture', onEnd);

  node.addEventListener('click', (event) => {
    // Pointer taps were handled above; what is left is Enter/Space or assistive technology.
    if (event.timeStamp - lastPointerEnd < CLICK_AFTER_POINTER_MS) return;
    if (latches) {
      latched = !latched;
      paint();
    } else {
      fire?.();
    }
  });

  return {
    node,
    get held() {
      return pointer !== -1 || latched;
    },
    release,
    relabel(nextLabel, nextAria, latch = false) {
      if (text) text.textContent = nextLabel;
      node.setAttribute('aria-label', nextAria);
      const next = mode === 'hold' || latch;
      if (next === latches) return;
      latches = next;
      latched = false;
      if (latches) node.setAttribute('aria-pressed', 'false');
      else node.removeAttribute('aria-pressed');
      paint();
    },
  };
}

/* ------------------------------------------------------------------ device */

export interface TouchDevice {
  readonly axes: Readonly<ControlState>;
  /** Read the held buttons before physics. */
  sample(): void;
  /** Show the remaining boost after the rover has used or recovered it. */
  updateEnergy(): void;
  /** Re-evaluate visibility now (for changes that happen while the frame loop is paused). */
  sync(): void;
  dispose(): void;
}

interface Controls {
  readonly root: HTMLElement;
  readonly stick: Stick;
  readonly hop: PadButton;
  readonly boost: PadButton;
  readonly brake: PadButton;
  readonly interact: PadButton;
}

export function createTouchControls(ctx: GameContext, host: InputHost): TouchDevice {
  const axes = neutralAxes();
  let controls: Controls | null = null;
  let visible = false;
  let energyStep = -1;
  /** The rover is weightless ('rover:weightless'): Hop and Boost are Rise and Sink meanwhile. */
  let afloat = false;
  /** The visitor has a ship's controls ('flight:helm'), on this leg: the stick, Hop, Boost and Brake are the helm's meanwhile. */
  let helm: HelmLeg | null = null;

  /**
   * What the stick and the buttons read. A weightless rover rises while Hop is held and sinks
   * while Boost is (`RoverApi.setWeightless`), and neither hops nor boosts, so the buttons say
   * what they do there. Hop also latches on a click then, as Boost always does: a switch or a
   * keyboard cannot hold a button down. At a ship's helm the stick, Boost and Brake read what
   * they do to the ship on that leg (HELM), over whatever they read before, and are put back
   * when the helm is let go; Hop reads "View" there, afloat or not: the held rover neither hops
   * nor rises, and a press of it goes between the bridge and the outside view
   * (world/flight/helm.ts). It is a press again and no latch: a click sends it as a tap does.
   * `#touch-controls[data-helm]` says the leg to a check.
   */
  function nameButtons(): void {
    if (!controls) return;
    if (helm) controls.hop.relabel('View', 'Bridge or outside view');
    else if (afloat) controls.hop.relabel('Rise', 'Rise (hold)', true);
    else controls.hop.relabel('Hop', 'Hop');
    if (helm) {
      const at = HELM[helm];
      controls.stick.relabel(at.stick, at.stickAria);
      controls.boost.relabel(at.boost, at.boostAria);
      controls.brake.relabel(at.brake, at.brakeAria);
      controls.root.dataset.helm = helm;
    } else {
      controls.stick.relabel(STICK_LABEL, STICK_ARIA);
      if (afloat) controls.boost.relabel('Sink', 'Sink (hold)');
      else controls.boost.relabel('Boost', 'Boost (hold)');
      controls.brake.relabel('Brake', 'Handbrake (hold)');
      delete controls.root.dataset.helm;
    }
  }

  function haptic(): void {
    // Without a prior tap Chrome blocks vibrate() and logs a warning, so ask first.
    if (ctx.reducedMotion || typeof navigator.vibrate !== 'function') return;
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate(8);
  }

  function showInteract(prompt: string | null): void {
    if (!controls) return;
    const { interact } = controls;
    interact.node.classList.toggle('touch-btn--hidden', prompt === null);
    if (prompt === null) interact.release();
    else interact.node.setAttribute('aria-label', prompt);
  }

  function mount(): void {
    const root = element('div', 'touch-root');
    root.id = 'touch-controls';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'Driving controls');
    root.inert = true;
    root.style.setProperty('--touch-ink', channels(PALETTE.uiInk));
    root.style.setProperty('--touch-glass', channels(PALETTE.uiBg));
    root.style.setProperty('--touch-accent', channels(PALETTE.accent));
    root.style.setProperty('--touch-teal', channels(PALETTE.accent2));
    root.style.setProperty('--touch-font', FONTS.mono);
    if (ctx.reducedMotion) root.classList.add('touch-reduced');
    // Android turns a long press into a context menu, which would cancel a held button.
    root.addEventListener('contextmenu', (event) => event.preventDefault());

    const stick = createStick(root, axes);
    const cluster = element('div', 'touch-cluster');
    const hop = createButton('hop', 'Hop', 'Hop', 'press', haptic, () => host.action('hop', 'touch'));
    const boost = createButton('boost', 'Boost', 'Boost (hold)', 'hold', haptic);
    const brake = createButton('brake', 'Brake', 'Handbrake (hold)', 'hold', haptic);
    const interact = createButton('interact', 'Use', 'Interact', 'release', haptic, () => host.action('interact', 'touch'));
    cluster.append(interact.node, hop.node, brake.node, boost.node);
    root.append(stick.zone, cluster);
    document.body.append(root);

    controls = { root, stick, hop, boost, brake, interact };
    showInteract(ctx.interactions.focused?.prompt ?? null);
    // Mounted on the first touch, which may come while the rover is already weightless, or at a helm.
    if (afloat || helm) nameButtons();
  }

  function releaseAll(): void {
    if (controls) {
      controls.stick.release();
      controls.hop.release();
      controls.boost.release();
      controls.brake.release();
      controls.interact.release();
    }
    clearAxes(axes);
  }

  function sync(): void {
    if (!controls) return;
    const show = host.isLive() && host.lastDevice() === 'touch';
    if (show === visible) return;
    visible = show;
    controls.root.classList.toggle('touch-on', show);
    // Hidden controls must not be reachable by Tab or a screen reader either.
    controls.root.inert = !show;
    if (!show) releaseAll();
  }

  function onTouch(): void {
    host.used('touch');
    if (!controls) mount();
    sync();
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'touch' || event.pointerType === 'pen') onTouch();
  }

  // Capture phase: the canvas and other layers may stop propagation of their own touches.
  const listen: AddEventListenerOptions = { capture: true, passive: true };
  window.addEventListener('touchstart', onTouch, listen);
  window.addEventListener('pointerdown', onPointerDown, listen);

  const unsubscribe = [
    ctx.events.on('start', sync),
    ctx.events.on('pause', sync),
    ctx.events.on('resize', () => controls?.stick.measure()),
    ctx.events.on('interact:focus', ({ item }) => showInteract(item.prompt)),
    ctx.events.on('interact:blur', () => showInteract(null)),
    ctx.events.on('rover:weightless', ({ active }) => {
      afloat = active;
      nameButtons();
    }),
    ctx.events.on('flight:helm', ({ active, leg }) => {
      helm = active ? leg : null;
      nameButtons();
    }),
  ];

  if (ctx.isTouch) mount();

  return {
    axes,
    sync,
    sample() {
      sync();
      if (!controls || !visible) return;
      axes.brake = controls.brake.held;
      axes.boost = controls.boost.held;
      // The hop itself went out as the finger landed; this is the finger still being there.
      axes.hop = controls.hop.held;
    },
    updateEnergy() {
      if (!controls || !visible) return;
      const rover = ctx.rover as RoverSystem | undefined;
      if (rover) {
        const step = Math.round(Math.min(Math.max(rover.boostEnergy, 0), 1) * ENERGY_STEPS);
        if (step !== energyStep) {
          energyStep = step;
          controls.boost.node.style.setProperty('--touch-energy', (step / ENERGY_STEPS).toFixed(3));
        }
      }
    },
    dispose() {
      window.removeEventListener('touchstart', onTouch, listen);
      window.removeEventListener('pointerdown', onPointerDown, listen);
      for (const off of unsubscribe) off();
      releaseAll();
      controls?.root.remove();
      controls = null;
    },
  };
}

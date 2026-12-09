import './touch.css';
import { FONTS, PALETTE } from '../config';
import type { ControlState, GameContext, RoverSystem } from '../types';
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

const STICK_MARKUP =
  '<div class="touch-stick-base"><svg viewBox="0 0 132 132">' +
  '<path d="M59 21l7-7 7 7M59 111l7 7 7-7M21 59l-7 7 7 7M111 59l7 7-7 7"/></svg></div>' +
  '<span class="touch-stick-label">Drive</span>';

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
}

/**
 * Floating joystick: the base jumps to wherever the thumb lands inside the zone, deflection is
 * measured from that landing point, and the base trails a thumb that pushes past the rim.
 */
function createStick(root: HTMLElement, axes: ControlState): Stick {
  const zone = element('div', 'touch-stick-zone');
  zone.setAttribute('role', 'group');
  zone.setAttribute('aria-label', 'Joystick: drag sideways to steer, up to drive, down to reverse');
  const stick = element('div', 'touch-stick');
  stick.setAttribute('aria-hidden', 'true');
  stick.innerHTML = STICK_MARKUP;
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
  if (mode === 'hold') node.setAttribute('aria-pressed', 'false');

  let pointer = -1;
  /** Hold buttons can be toggled on by a keyboard or switch device, which cannot hold. */
  let latched = false;
  let lastPointerEnd = -Infinity;

  function paint(): void {
    const down = pointer !== -1 || latched;
    node.classList.toggle('touch-btn--down', down);
    if (mode === 'hold') node.setAttribute('aria-pressed', String(down));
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
    if (mode === 'hold') {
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
  };
}

/* ------------------------------------------------------------------ device */

export interface TouchDevice {
  readonly axes: Readonly<ControlState>;
  /** Per frame: keeps visibility, held buttons and the boost ring in step with the game. */
  update(): void;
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
  ];

  if (ctx.isTouch) mount();

  return {
    axes,
    sync,
    update() {
      sync();
      if (!controls || !visible) return;
      axes.brake = controls.brake.held;
      axes.boost = controls.boost.held;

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

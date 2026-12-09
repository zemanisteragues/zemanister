/**
 * Pointer input for the camera: one-finger / mouse drag orbits, the wheel and a two-finger
 * pinch zoom. Listens on the canvas only, so HUD buttons and the touch driving controls
 * (which sit above the canvas) never move the camera.
 */

/** Pixels a pointer must travel before it counts as a drag rather than a click or tap. */
const DRAG_SLOP = 5;
/** Radians of orbit for dragging across the short side of the viewport. */
const ORBIT_PER_SCREEN = 3.2;
const WHEEL_ZOOM = 0.0012;
/** Trackpad pinches arrive as ctrl+wheel with much smaller deltas. */
const TRACKPAD_PINCH_ZOOM = 0.01;

export interface OrbitDelta {
  /** Radians to add to the view yaw. */
  yaw: number;
  /** Radians to add to the view pitch. */
  pitch: number;
  /** Factor to multiply the zoom (distance) by. */
  zoom: number;
}

export interface OrbitInput {
  /** A drag is in progress. */
  readonly dragging: boolean;
  /** Move everything gathered since the last call into `out`. Returns true if there was an orbit drag. */
  take(out: OrbitDelta): boolean;
  dispose(): void;
}

export function createOrbitInput(canvas: HTMLCanvasElement, enabled: () => boolean): OrbitInput {
  // Two pointer slots are all a pinch needs; fixed arrays keep the handlers allocation-free.
  const ids = [-1, -1];
  const xs = [0, 0];
  const ys = [0, 0];
  let count = 0;
  let travel = 0;
  let engaged = false;
  let pinch = 0;
  /** A pinch happened during this gesture: the finger left behind must not start orbiting. */
  let pinched = false;

  let yaw = 0;
  let pitch = 0;
  let zoom = 1;
  let orbited = false;
  let cursorBefore: string | null = null;

  const slotOf = (id: number): number => (ids[0] === id ? 0 : ids[1] === id ? 1 : -1);

  function setGrabbing(on: boolean): void {
    if (on && cursorBefore === null) {
      cursorBefore = canvas.style.cursor;
      canvas.style.cursor = 'grabbing';
    } else if (!on && cursorBefore !== null) {
      canvas.style.cursor = cursorBefore;
      cursorBefore = null;
    }
  }

  function release(id: number): void {
    const slot = slotOf(id);
    if (slot < 0) return;
    ids[slot] = -1;
    count--;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    if (count === 0) {
      engaged = false;
      pinched = false;
      setGrabbing(false);
    }
  }

  function onDown(event: PointerEvent): void {
    if (!enabled() || count >= 2) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const slot = ids[0] === -1 ? 0 : 1;
    ids[slot] = event.pointerId;
    xs[slot] = event.clientX;
    ys[slot] = event.clientY;
    count++;
    try {
      // Keep receiving the drag when it wanders over the HUD or off the window.
      canvas.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointers cannot be captured; the drag still works while it stays on the canvas */
    }
    if (count === 1) {
      travel = 0;
      engaged = false;
    } else {
      pinched = true;
      engaged = false;
      setGrabbing(false);
      pinch = Math.hypot(xs[0] - xs[1], ys[0] - ys[1]);
    }
  }

  function onMove(event: PointerEvent): void {
    const slot = slotOf(event.pointerId);
    if (slot < 0) return;
    const dx = event.clientX - xs[slot];
    const dy = event.clientY - ys[slot];
    xs[slot] = event.clientX;
    ys[slot] = event.clientY;
    if (!enabled()) return;

    if (count === 2) {
      const spread = Math.hypot(xs[0] - xs[1], ys[0] - ys[1]);
      if (pinch > 1 && spread > 1) zoom *= pinch / spread;
      pinch = spread;
      return;
    }
    if (pinched) return;
    if (!engaged) {
      travel += Math.abs(dx) + Math.abs(dy);
      if (travel < DRAG_SLOP) return;
      engaged = true;
      setGrabbing(true);
    }
    const perPixel = ORBIT_PER_SCREEN / Math.max(320, Math.min(canvas.clientWidth, canvas.clientHeight));
    // "Grab the world": dragging right swings the camera left, dragging down lifts it.
    yaw -= dx * perPixel;
    pitch += dy * perPixel;
    orbited = true;
  }

  function onUp(event: PointerEvent): void {
    release(event.pointerId);
  }

  function onWheel(event: WheelEvent): void {
    if (!enabled()) return;
    event.preventDefault();
    let delta = event.deltaY;
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16;
    else if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= 400;
    delta = Math.max(-400, Math.min(400, delta));
    zoom *= Math.exp(delta * (event.ctrlKey ? TRACKPAD_PINCH_ZOOM : WHEEL_ZOOM));
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('lostpointercapture', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  return {
    get dragging() {
      return engaged && count === 1;
    },
    take(out) {
      const had = orbited;
      out.yaw = yaw;
      out.pitch = pitch;
      out.zoom = zoom;
      yaw = 0;
      pitch = 0;
      zoom = 1;
      orbited = false;
      return had;
    },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('lostpointercapture', onUp);
      canvas.removeEventListener('wheel', onWheel);
      for (let slot = 0; slot < 2; slot++) if (ids[slot] !== -1) release(ids[slot]);
      setGrabbing(false);
    },
  };
}

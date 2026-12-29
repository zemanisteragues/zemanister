/**
 * Keyboard, gamepad and touch folded into one `ControlState`.
 *
 * Continuous axes are sampled once per frame in `sample`, before physics. Discrete actions are emitted on
 * `ctx.events` straight from the DOM event that caused them (the gamepad, which has no
 * events, from its poll), so a handler may open a link without tripping the pop-up blocker.
 * The hop control is both: 'action:hop' once per press, and `state.hop` for as long as it is
 * held down, which only a weightless rover reads (it rises).
 *
 * While a dialog owns the input (`ctx.state.inputLocked`) nothing reaches the rover: the axes
 * are neutral, every action but pause, mute and photo is dropped, and directions steer the
 * dialog instead ('ui:nav', and from the pad 'ui:accept' and 'ui:back').
 *
 * What steers a VIEW directly is kept apart from the driving (`look`, `InputApi.look`): the
 * pads' right stick and triggers, copied after every poll (also while paused: photo mode reads
 * them then), and the keyboard's look keys (I J K L), which are zero while the driving is not
 * live. The two are apart because from the rover's seat they mean different things: the stick
 * is a place to look and springs back, a key turns the gaze and leaves it (core/camera/seat.ts).
 */
import type { ControlState, GameContext, GameEvents, InputDevice, InputSystem } from '../types';
import { createGamepads } from './gamepad';
import { createKeyboard } from './keyboard';
import { clampUnit, clearAxes, neutralAxes, type ActionName, type InputHost } from './shared';
import { createTouchControls } from './touch';

const ACTION_EVENT = {
  hop: 'action:hop',
  reset: 'action:reset',
  interact: 'action:interact',
  ping: 'action:ping',
  mute: 'action:mute',
  pause: 'action:pause',
  photo: 'action:photo',
  view: 'action:view',
} as const satisfies Record<ActionName, keyof GameEvents>;

/** The actions that skip a cinematic while one runs, instead of doing what they normally do. */
const SKIP_ACTIONS: ReadonlySet<ActionName> = new Set<ActionName>(['hop', 'interact', 'pause']);
/**
 * One press, one skip, and nothing else. The UI turns Enter, Space and Escape into a skip
 * itself, from a listener that runs before the devices'; a press that arrives here within this
 * many milliseconds of a skip (sent by anyone) is that same press. It is spent: it must not
 * skip twice, nor hop or pause in the game the skip has just returned to.
 */
const SKIP_REPEAT_MS = 120;

export function createInput(ctx: GameContext): InputSystem {
  const state = neutralAxes();
  let override: Partial<ControlState> | null = null;
  let lastDevice: InputDevice = ctx.isTouch ? 'touch' : 'keyboard';
  let pausedPoll = 0;
  let skippedAt = -Infinity;

  /** Driving input is accepted: started, not paused, no dialog, no cinematic. */
  const isLive = (): boolean =>
    ctx.state.started && !ctx.state.paused && !ctx.state.inputLocked && !ctx.state.cinematic;
  /** A cinematic is on the screen (and no dialog over it): presses skip it. */
  const inCinematic = (): boolean =>
    ctx.state.cinematic && ctx.state.started && !ctx.state.paused && !ctx.state.inputLocked;

  const host: InputHost = {
    isLive,
    lastDevice: () => lastDevice,
    used(device) {
      lastDevice = device;
    },
    action(name, device) {
      lastDevice = device;
      if (SKIP_ACTIONS.has(name)) {
        if (performance.now() - skippedAt <= SKIP_REPEAT_MS) return;
        if (inCinematic()) {
          ctx.events.emit('cine:skip');
          return;
        }
      }
      // Pause and mute always get through: pause is also how a dialog gets closed. (A cinematic
      // is not live, so reset and ping are dropped during one; mute still works.) So does photo:
      // it is also how photo mode, which pauses the game, is left. The UI refuses it elsewhere.
      if (name !== 'pause' && name !== 'mute' && name !== 'photo' && !isLive()) return;
      ctx.events.emit(ACTION_EVENT[name]);
    },
    inMenu: () => ctx.state.inputLocked,
    menu(kind, device, dx = 0, dy = 0) {
      // Only a dialog is steered. (During a cinematic there is none: its presses are skips.)
      if (!ctx.state.inputLocked) return;
      lastDevice = device;
      if (kind === 'nav') ctx.events.emit('ui:nav', { dx: dx > 0 ? 1 : dx < 0 ? -1 : 0, dy: dy > 0 ? 1 : dy < 0 ? -1 : 0 });
      else ctx.events.emit(kind === 'accept' ? 'ui:accept' : 'ui:back');
    },
  };

  const keyboard = createKeyboard(host);
  const gamepads = createGamepads(host);
  const touch = createTouchControls(ctx, host);
  /** What steers a view directly (see the header): the pads' values, copied after every poll, and the keyboard's own object. */
  const look = { x: 0, y: 0, zoom: 0, keys: keyboard.look };

  /** Read the pads (their actions go out from here), and take their stick and triggers for `look`. */
  function pollPads(): void {
    gamepads.poll();
    look.x = gamepads.look.x;
    look.y = gamepads.look.y;
    look.zoom = gamepads.look.zoom;
  }

  /** Device axes → `state`: neutral unless live, then whatever the override pins. */
  function compose(): void {
    if (isLive()) {
      state.throttle = clampUnit(keyboard.axes.throttle + gamepads.axes.throttle + touch.axes.throttle);
      state.steer = clampUnit(keyboard.axes.steer + gamepads.axes.steer + touch.axes.steer);
      state.brake = keyboard.axes.brake || gamepads.axes.brake || touch.axes.brake;
      state.boost = keyboard.axes.boost || gamepads.axes.boost || touch.axes.boost;
      state.hop = keyboard.axes.hop || gamepads.axes.hop || touch.axes.hop;
    } else {
      clearAxes(state);
    }
    if (override) {
      if (override.throttle !== undefined) state.throttle = override.throttle;
      if (override.steer !== undefined) state.steer = override.steer;
      if (override.brake !== undefined) state.brake = override.brake;
      if (override.boost !== undefined) state.boost = override.boost;
      if (override.hop !== undefined) state.hop = override.hop;
    }
  }

  // The frame loop skips `sample` while paused, but Start on a gamepad must still be able
  // to resume, so the pads get their own poll for as long as the pause lasts.
  function pollWhilePaused(): void {
    pausedPoll = 0;
    if (!ctx.state.paused) return;
    pollPads();
    pausedPoll = requestAnimationFrame(pollWhilePaused);
  }

  /** Bring the axes and the touch pad in line with `isLive` now, without waiting for a frame. */
  function settle(): void {
    keyboard.update(0, isLive());
    touch.sync();
    compose();
  }

  const unsubscribe = [
    ctx.events.on('pause', ({ paused }) => {
      // No `sample` will run to do this: without it a key released during the pause would
      // resume with its ramp where it froze, nudging the rover.
      settle();
      if (paused && pausedPoll === 0) pausedPoll = requestAnimationFrame(pollWhilePaused);
    }),
    // The director sets `state.cinematic` just before it announces the cinematic, and clears it
    // just before it announces the end: the throttle held at that moment must not carry across.
    ctx.events.on('cine:begin', settle),
    ctx.events.on('cine:end', settle),
    ctx.events.on('cine:skip', () => {
      skippedAt = performance.now();
    }),
  ];

  return {
    state,
    get lastDevice() {
      return lastDevice;
    },
    look,
    setOverride(next) {
      override = next;
      compose();
    },
    // Runs before the rover's fixed step: a dialog that locked input since the last frame
    // must not get one more step of the old throttle.
    fixedUpdate() {
      if (!isLive()) compose();
    },
    sample(dt) {
      keyboard.update(dt, isLive());
      pollPads();
      touch.sample();
      compose();
    },
    update: touch.updateEnergy,
    dispose() {
      for (const off of unsubscribe) off();
      if (pausedPoll !== 0) cancelAnimationFrame(pausedPoll);
      pausedPoll = 0;
      keyboard.dispose();
      gamepads.dispose();
      touch.dispose();
      override = null;
      clearAxes(state);
    },
  };
}

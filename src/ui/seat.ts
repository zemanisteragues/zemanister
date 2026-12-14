/**
 * The inside of the rover's head: what the HUD draws while the picture is from the rover's own
 * eye (core/camera/seat.ts: the cockpit view), and the words the interface says about that
 * view.
 *
 * WHY. From the mast camera nothing of the rover is in a level picture (the nose is 72 degrees
 * below the eye), so nothing in the SCENE says "you are in the rover". The HUD says it, with a
 * few boxes over the picture and no draw call:
 *  - THE BRIM: the visor from inside, a dark arch along the top edge, lowest at the corners.
 *    An arch and not a bar: it meets the cheeks and the bottom of the picture is open.
 *  - TWO CHEEKS: the ear plates, soft dark shapes down the upper part of each side.
 *  - THE LEVEL LINE: two thin strokes either side of the middle, the rover's own axle. It
 *    tilts by the roll the view does not take, so the angle between it and the land's horizon
 *    is the chassis's true roll. Away while the gaze is LEVEL_OFF degrees or more off the nose
 *    (the axle is not across the picture there).
 *  - THE BEARING TAPE: TAPE_SPAN degrees of compass, a tick every 15 and the eight letters,
 *    sliding with the bearing the eye looks along (north is -Z, as on the minimap). Under it a
 *    caret where the NOSE points; further off the gaze than the tape reaches it stands at the
 *    tape's end as an arrow. A visitor with no rover in the picture needs that before driving on.
 *
 * RULES. The layer is the HUD's first child (every panel is drawn over it), `aria-hidden`, and
 * takes no pointer: it is shown by `.ui[data-seat]` (styles/seat.css), which the interface sets
 * from 'view:change', and goes with the HUD in a cinematic and in photo mode. No number is on
 * any of it and nothing is invented: the roll, the heading and the gaze are the rover's own.
 * `tick` runs once a frame while the picture is the seat's: three whole numbers are compared
 * and a style is written only when one has stepped (the tape and the caret by whole degrees,
 * the line by half degrees), from strings made once, the first time it runs. Nothing moves by
 * itself: reduced motion sees the same marks (the fade of the layer is the stylesheet's, and
 * base.css takes it away).
 *
 * DEBUG: `debug` (`SeatMarksDebug`), for the interface to carry on its own system's: the
 * bearing shown, where the caret stands, the line's tilt and whether it is shown, and how
 * often a style was written. The page says the rest to a check that has only the page:
 * `.seat-marks` and its `.seat-strip`, `.seat-nose[data-side]` and `.seat-level`.
 */
import type { GameContext, InputDevice } from '../types';
import { h } from './dom';
import './styles/seat.css';

/**
 * Said the first time in a visit that the picture is from the seat: how to look and how to get
 * back, in the words of the device in hand.
 */
export const SEAT_WORDS: Record<InputDevice, string> = {
  keyboard: 'Cockpit view. Drag or I J K L to look, V to step back out.',
  gamepad: 'Cockpit view. The right stick looks, d-pad up steps back out.',
  touch: 'Cockpit view. Drag to look. The view button steps back out.',
};

/** Said when the cockpit view is chosen while something else has the picture (a ship's helm seen from outside, a place's own shot). */
export const SEAT_WAITS = 'Cockpit view, once the rover has the picture.';

/** What a check reads of the marks (see the header). Live: every field is read when asked. */
export interface SeatMarksDebug {
  /** The bearing the tape is slid to, whole degrees clockwise from north; -1 before the first tick. */
  readonly bearing: number;
  /** Where the caret stands, whole degrees right of the tape's middle (-TAPE_SPAN / 2 … TAPE_SPAN / 2), and whether it is the arrow at an end. */
  readonly nose: number;
  readonly off: boolean;
  /** The level line: its tilt, degrees anticlockwise as the screen has it, and whether it is shown. */
  readonly level: number;
  readonly levelShown: boolean;
  /** Styles written since the page was opened. */
  readonly writes: number;
}

export interface SeatMarks {
  /** The layer: the HUD's first child. */
  readonly el: HTMLElement;
  /** Once per rendered frame while the picture is from the seat. */
  tick(): void;
  readonly debug: SeatMarksDebug;
}

const RAD_TO_DEG = 180 / Math.PI;
/** The tape shows this many degrees, and is TAPE_EM em wide (styles/seat.css: `.seat-tape`): a quarter of an em to the degree. */
const TAPE_SPAN = 80;
const TAPE_EM = 20;
const EM_PER_DEGREE = TAPE_EM / TAPE_SPAN;
/** The strip begins this many degrees before north and runs as far past it again, so that the window never shows its end; a letter stands every LETTER_EVERY. */
const STRIP_LEAD = 45;
const LETTER_EVERY = 45;
const LETTERS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
/** The level line is away while the gaze is this far off the nose, degrees; it tilts by half degrees up to LEVEL_MOST either way. */
const LEVEL_OFF = 45;
const LEVEL_MOST = 60;

/**
 * The transforms, kept: the strip by whole degree of bearing; the caret by whole degree across
 * the tape, and last its two ends as arrows (left, right); the line by half degree. Made by
 * the first tick and never again.
 */
let STRIP: string[] | null = null;
let NOSE: string[] = [];
let LEVEL: string[] = [];

function makeStrings(): string[] {
  const half = TAPE_SPAN / 2;
  const strip: string[] = [];
  // The window's left edge shows the bearing less half the span; the strip's own left edge is STRIP_LEAD before north.
  for (let bearing = 0; bearing < 360; bearing++) strip.push(`translateX(${-(bearing - half + STRIP_LEAD) * EM_PER_DEGREE}em)`);
  NOSE = [];
  for (let off = -half; off <= half; off++) NOSE.push(`translateX(${off * EM_PER_DEGREE}em)`);
  NOSE.push(`translateX(${-half * EM_PER_DEGREE}em) rotate(-90deg)`, `translateX(${half * EM_PER_DEGREE}em) rotate(90deg)`);
  LEVEL = [];
  // (The screen's own turn runs clockwise: a line that tilts anticlockwise is turned by the negative.)
  for (let step = -LEVEL_MOST * 2; step <= LEVEL_MOST * 2; step++) LEVEL.push(`rotate(${-step / 2}deg)`);
  return strip;
}

export function createSeatMarks(ctx: GameContext): SeatMarks {
  const brim = h('div', 'seat-brim');
  const level = h('div', 'seat-level', h('i'), h('i'));
  // The strip: its ticks are its background (styles/seat.css); the letters stand on it where they fall.
  const strip = h('div', 'seat-strip');
  for (let degrees = -STRIP_LEAD; degrees <= 360 + STRIP_LEAD; degrees += LETTER_EVERY) {
    const letter = h('span', { text: LETTERS[(((degrees / LETTER_EVERY) % LETTERS.length) + LETTERS.length) % LETTERS.length] });
    letter.style.left = `${(degrees + STRIP_LEAD) * EM_PER_DEGREE}em`;
    strip.append(letter);
  }
  const nose = h('i', { class: 'seat-nose', attrs: { 'data-side': 'on' } });
  const tape = h('div', 'seat-tape', h('div', 'seat-window', strip), nose);
  const el = h('div', { class: 'seat-marks', attrs: { 'aria-hidden': true } }, brim, h('div', 'seat-cheek is-left'), h('div', 'seat-cheek is-right'), level, tape);

  /** What the page holds: the bearing, the caret's step (its index in NOSE), the line's half degrees and whether it is shown. */
  let shownBearing = -1;
  let shownNose = -1;
  let shownLevel = 0;
  let levelShown = true;
  let writes = 0;
  const half = TAPE_SPAN / 2;

  const debug: SeatMarksDebug = {
    get bearing() {
      return shownBearing;
    },
    get nose() {
      return shownNose < 0 ? 0 : shownNose > TAPE_SPAN ? (shownNose === TAPE_SPAN + 1 ? -half : half) : shownNose - half;
    },
    get off() {
      return shownNose > TAPE_SPAN;
    },
    get level() {
      return shownLevel / 2;
    },
    get levelShown() {
      return levelShown;
    },
    get writes() {
      return writes;
    },
  };

  return {
    el,
    debug,
    tick() {
      const rig = ctx.cameraRig;
      const rover = ctx.rover;
      if (!rig || !rover) return;
      const yaw = rig.yaw;
      if (!Number.isFinite(yaw + rover.heading)) return;
      const strings = (STRIP ??= makeStrings());

      // The bearing the eye looks along: clockwise from north, where a heading runs the other way.
      const bearing = ((Math.round(-yaw * RAD_TO_DEG) % 360) + 360) % 360;
      if (bearing !== shownBearing) {
        shownBearing = bearing;
        strip.style.transform = strings[bearing];
        writes++;
      }

      // The nose from the gaze, degrees to the right: on the tape, or as an arrow at the end it lies beyond.
      let off = Math.round((yaw - rover.heading) * RAD_TO_DEG) % 360;
      if (off > 180) off -= 360;
      else if (off < -180) off += 360;
      const step = off < -half ? TAPE_SPAN + 1 : off > half ? TAPE_SPAN + 2 : off + half;
      if (step !== shownNose) {
        // (Only a change between the caret and one of the arrows changes how it is drawn.)
        const side = step === TAPE_SPAN + 1 ? 'left' : step === TAPE_SPAN + 2 ? 'right' : 'on';
        if (nose.dataset.side !== side) nose.dataset.side = side;
        shownNose = step;
        nose.style.transform = NOSE[step];
        writes++;
      }

      // The rover's axle as the picture has it: its right-hand end against the camera's right and up.
      const shown = Math.abs(off) < LEVEL_OFF;
      if (shown !== levelShown) {
        levelShown = shown;
        level.hidden = !shown;
        writes++;
      }
      if (shown) {
        const e = ctx.camera.matrixWorld.elements;
        // (The chassis's own right, turned by its quaternion: written out, so that nothing is made for it.)
        const q = rover.quaternion;
        const ax = 1 - 2 * (q.y * q.y + q.z * q.z);
        const ay = 2 * (q.x * q.y + q.w * q.z);
        const az = 2 * (q.x * q.z - q.w * q.y);
        const across = ax * e[0] + ay * e[1] + az * e[2];
        const up = ax * e[4] + ay * e[5] + az * e[6];
        const tilt = Math.min(Math.max(Math.round(Math.atan2(up, across) * RAD_TO_DEG * 2), -LEVEL_MOST * 2), LEVEL_MOST * 2);
        if (tilt !== shownLevel) {
          shownLevel = tilt;
          level.style.transform = LEVEL[tilt + LEVEL_MOST * 2];
          writes++;
        }
      }
    },
  };
}

/**
 * THE LOOSE SHELF: a message through the bookshelves. One wall of one side corridor of the
 * tesseract keeps a low shelf of books at its foot (place.ts `MESSAGE`, `LEDGE`: one row north
 * of the lane, on the lane's own level), and two pale strands of light along the floor lead to
 * it from the lane. Some of its books are loose: pale, a hand proud of the rest, in threes. A
 * rover that noses into a three, or presses Use beside it, sends its middle book through into
 * the room beyond: a narrow slit, and a narrow bar of the room's light on the floor behind the
 * rover: a DOT. Again: its two neighbours go, a wide slit and a wide bar: a DASH. Once more
 * and the three are back. Brass plates over the shelf carry the letters of one word, a chart
 * of dots and dashes hangs in the dim window over the shelf, the HUD names the letter the nose
 * is at with its code, and each letter locks in gold when its slits are right. When the whole
 * word is written the shelf reads it back in light and tone, the window lights, and the
 * owner's own line is shown in it. How the shelf stands is kept in the browser, nudge by nudge.
 *
 * WHOSE WORDS. The word is `content.site.worldName`, the name the owner gave the site, and no
 * other string is ever tried (message/code.ts `spell` says why not their name or their initials).
 * What the window shows when it opens is three fields of the content as they are written: their
 * name, the site's name, their tagline. Every other word here (the card, the notices, the lines
 * of the readout, the chart's title) is the site's copy about a shelf; none of it is about
 * them. NOTHING OF THE FILM'S is used: not its word, its second code, a watch, a name, initials
 * or dust (tesseract.ts keeps that list). The one plaque of the place already says what the
 * place is after.
 *
 * WHAT IT IS MADE OF
 *   message/code.ts     the alphabet in dots and dashes, the one word, a code in words
 *   message/layout.ts   where every book, three, letter and post stands; the two strands
 *   message/shelf.ts    what is drawn and moved: wood, books, its own light
 *   message/chart.ts    what is printed: the chart, the owner's card, the plates
 *   message/store.ts    what the browser keeps: `zemanister.message.v1`
 *   this file           the play: the touch, the states, the read-back, the window, the
 *                       prompt and its cards, the readout's line, the sounds, the debug
 *
 * TWO WAYS TO NUDGE, ONE RULE OF THE TOUCH. A book goes only on a fixed step on which the hull
 * is AT it (the gap from the hull's leading corner to the face of the wall at or under
 * `BUMP.gap`), and what goes is the three aimed on that step.
 *   a bump   the hull comes to the shelf at `BUMP.speed` or more (the larger of this step's
 *            and the last step's closing speed: at full thrust the hull crosses more than the
 *            gap in one step, and has bounced by the next). Once an approach: it does not
 *            fire again until the hull has drawn `BUMP.rearm` off, so a rover that leans on
 *            the shelf nudges once.
 *   Use      a press with a three aimed ASKS one nudge (two may stand asked). While one is
 *            asked and the hull is not yet at the shelf, this part's push drives the rover at
 *            the wall, along the wall's normal: a lunge. The nudge is given on the first step
 *            the hull is there; two asked are given `LUNGE.apart` apart; one that finds no
 *            touch in `LUNGE.drop` seconds, or loses its aim, is dropped.
 * Besides, a rover let go at the shelf is drawn along it to the middle of the three it is
 * nearest (the notch): a small spring, critically damped against the float's own drag.
 *
 * WHY NO BOOK IS A BODY. The bookcase stands INSIDE a solid box (place.ts `solids`: a rover
 * meets the face of the wall, never a book), so a book that was a rigid body would sit inside
 * a collider and be thrown out of it; a check could not say where one would end up; and a
 * weightless rover that lost a book into the corridor would have a body to herd. As instances
 * moved along a written path they are the same on every run, and the rover still meets
 * something real: the wall's own face, with its bounce.
 *
 * THE FIVE RULES OF THIS PART (stated here and nowhere else)
 *   1. `step` reads the BODY (`rover.body.translation()`, `rotation()`, `linvel()`), never
 *      `rover.position`, `velocity`, `forward` or `heading`: those are a frame old, and at
 *      four steps a frame the gap and the closing speed would be seen once in half a metre.
 *   2. Its ways in are total: `step`, `update`, `away` and the prompt's `onActivate` each run
 *      inside one guard. A throw is caught, logged once and sets the JAM: the shelf does
 *      nothing and says nothing until the next arrival (`away(true)`). `away` and `jam`
 *      cannot throw, so tesseract.ts's `tidy` can end on `away` unguarded. For `step` and
 *      `update` the guard is written out, so that no function is made for the call.
 *   3. The card is "The loose shelf" with the prompt "Nudge a book" until the read-back has
 *      ended AND the window stands open: never at the moment the word is spelled, so the
 *      second press of the last nudge meets a set letter and its dull note. From then the
 *      card is the owner's and Use reads the full story. "Put the books back" is offered only
 *      with the nose at the shelf (a three's place aimed for `OFFER.take` seconds), and only
 *      once the rover has been out of the prompt's reach since the word was last spelled: the
 *      written shelf is never wiped by habit. When the card or the prompt changes while the
 *      item is in focus, it is taken off the list and put back, so that the HUD draws it and
 *      a screen reader hears it.
 *   4. One push (`RoverPush`, this world's), added at the first `step` and removed in
 *      `dispose`: the lunge or the notch, from what the last `step` left and the position and
 *      velocity it is given. Nothing while neither is on.
 *   5. Notes are asked when they sound: a nudge's tone at the nudge, a letter's code in the
 *      frame the letter sets, the read-back a letter at a time as that letter's first slit
 *      flares. Never the whole word ahead: a pause or a hidden tab drops what is scheduled.
 *      The nudge that sets a letter sounds the letter's code and no tone of its own: the two
 *      would start together at one pitch.
 *
 * WHAT THE VISITOR IS GIVEN TO WATCH. Nose-on to a wall, the book it pushes is mostly behind
 * the rover (a third of it shows at best, with the mast across it). So what answers a nudge is
 * where the chase view looks: the bar of light on the floor behind the rover (narrow for a
 * dot, wide for a dash), the lit edge of the shelf over the three that is aimed, and the
 * readout's line. While the rover is near the shelf the view rests at `REST.pitch` (written
 * every frame it holds and given back once, as every hint of the rest is): from there the lit
 * edge is clear of the rover's camera head. A drag wins as always. Nothing is scripted, no
 * bars, nothing locked: the read-back is watched from wherever the visitor is.
 *
 * EVERYONE CAN PLAY. Nothing new is bound: thrust, turn, Sink, and Use (E, Enter, a pad's X,
 * the touch pad's Use button). Nothing is timed: a dash is a second press, not a long one. No
 * aim is asked finer than two thirds of a metre. The code of the letter at the nose is on the
 * HUD (a phone has the chart out of its picture), and what the shelf has to say to a screen
 * reader (the letter, its code, which three, how it stands) goes through the readout's `say`.
 * REDUCED MOTION: a book turns to the room's light where it stands (no slide, no tip), no
 * flare runs along the shelf at the end (the tones still play), the window is lit as a cut;
 * the world's figure waits for the tones to end, as it does with motion. The lunge and the
 * notch are kept: they are the rover moving on a press, not the camera.
 *
 * IF IT CANNOT. `makeMessage` never throws. A word that cannot be spelled, `?message=0`, a
 * canvas that is not to be had, or anything else that fails gives the INERT shelf: plain books
 * in the slot, a dark room, no plates, no chart, no prompt, no strands (`debug.why` says
 * which). So the two patterns that leave the slot empty are never seen with a hole.
 *
 * COST: five draw calls (wood, pages, covers, faces, light) and some 1,100 triangles, only
 * while a rover is in the tesseract; no body, no collider, no program of its own. With the
 * rover further than `LIT_WITHIN` metres from the shelf a frame costs one distance test.
 *
 * DEBUG: `__zemanister.systems['blackhole:tesseract'].debug.message` (`MessageDebug` below):
 * the word and where it is from, `why`, the letters and the threes as they stand, what is
 * aimed and what the body was to the shelf on the last step (`reach`), the prompt, the line
 * and what was said, `solved`, `kept`, `stored`, `window`, `offer`, `jammed`, the counts of
 * nudges, bumps and uses, `frame` (is the answer in the picture), `counts`, `spots` to
 * teleport to, and the hands: `nudge(i)`, `solve()`, `reset()`, `settle()`, `trip(where)`.
 */
import * as THREE from 'three';
import { WORLDS, arrivalFigure } from '../../../../config';
import type { AudioSystem, CameraSystem, CardData, GameContext, GameEvents, Interactable, RoverPush, RoverSystem, Vec3Like } from '../../../../types';
import { FOOTPRINT, TUNING } from '../../../../vehicle/tuning';
import { WORLD } from '../layout';
import { makeChart, type Chart } from './message/chart';
import { PAUSE, drawn, said, spell, unitsOf } from './message/code';
import { layoutOf, plainLayout, type ShelfLayout } from './message/layout';
import { makeShelf, type Shelf } from './message/shelf';
import { forgetMessage, readMessage, writeMessage } from './message/store';
import { CASE, HEIGHT, LANE, LEDGE, MESSAGE, START, smooth, storeyOf } from './place';
import { READ_PROMPT, SPILL_LIFT, THREAD } from './windows';

const DEG = Math.PI / 180;
/*
 * THE NUMBERS. Each is worked out from numbers the code already has: the float's own drag
 * (1.6 /s) and thrust (8 m/s), the hull's belt (1.30 by 0.93 m), a fixed step (1/60 s), the
 * rig's arm (13 m) and what stands on the rover's deck. Reckoned, not driven: nobody has
 * nosed a rover into this shelf yet. scripts/message.mjs checks the ones a script can.
 */
/** Where the chase view rests while the rover is near the shelf: the lit edge clears the rover's camera head from 29 degrees up. */
const REST = { pitch: 40 * DEG } as const;
/** NEAR: the front of the hull within `gap` metres of the face and turned to it within 55 degrees of square. The aim point goes from the nose's middle to the hull's leading corner over the first 15 degrees of slant. */
const NEAR = { gap: 4, facing: Math.cos(55 * DEG), slant: Math.sin(15 * DEG) } as const;
/** AIMED: besides, within `gap` of the face with the rover's centre `band` metres over the floor (settled on its tyres it is 0.91; the slot's top is 1.93); the three aimed is the nearest whose middle is `within` metres of the aim point (half the widest step between two threes' middles). */
const AIM = { gap: 1.2, band: [0.8, 1.95], within: 0.67 } as const;
/** The notch: within `gap` of the face with the hands off, `spring` /s² on the offset along the wall, `damp` /s on the speed along it (critical with the float's own 1.6 /s), `most` m/s² at the most. `hands`: a control under this counts as let go. */
const NOTCH = { gap: 0.3, spring: 9, damp: 4.4, most: 2, hands: 0.05 } as const;
/** A bump: the hull at or under `gap` metres from the face, closing at `speed` m/s or more; armed again once it has drawn `rearm` metres off: over the 0.16 m a thrust held from across the corridor bounces back, so a rover that leans nudges once; under the 0.43 m a lunge's bounce drifts (it is past `rearm` 0.8 s after the knock), so a nose-in after a press is a new approach. Reckoned, not driven. */
const BUMP = { gap: 0.12, speed: 0.35, rearm: 0.3 } as const;
/** The lunge: `push` m/s² along the wall's normal while closing under `speed` m/s; an asked nudge is dropped after `drop` seconds without a touch; two are given `apart` seconds apart; `most` may stand asked. */
const LUNGE = { push: 12, speed: 2.5, drop: 0.8, apart: 0.15, most: 2 } as const;
/** How long a book takes to go, to come back, to do either with reduced motion, and to draw back when its letter is set: seconds. */
const MOVE = { out: 0.9, back: 0.6, calm: 0.25, draw: 0.4 } as const;
/** The code's tones, on the held voice: the degree of the first letter (each next one a step up), how loud, a dot and a dash at a nudge, and the unit of a letter's code and of the read-back. Seconds. */
const TONE = { degree: 10, volume: 0.5, dot: 0.14, dash: 0.42, unit: 0.1 } as const;
/** The plucks: a three put back (two, falling), a locked letter (one dull low note), a press with nothing aimed. Degrees. */
const PLUCK = { back: [8, 5], locked: 8, none: 5 } as const;
/** A book landing in the room beyond: a staged soft impact of this many newtons (half way up its range). */
const THUMP = 300;
/** The read-back: it begins this long after the last letter sets (with reduced motion, when the window is lit); the room comes up over `rise` seconds; a slit and its bar flare `flare` times in their turn. */
const READ = { lead: 0.6, calm: 0.4, rise: 1.2, flare: 2.2 } as const;
/** The prompt: how far it reaches from the middle of the run, and the slack core/interactions.ts gives the item in focus: beyond both the rover has been out of reach. */
const REACH = { radius: 13.5, out: 1.12 } as const;
/** "Put the books back": offered after a three's place has been aimed this long, withdrawn after this long with none aimed. Seconds. */
const OFFER = { take: 0.3, drop: 1 } as const;
/** The aim must rest this long on a three before its line is shown and said. Seconds. */
const SPOKEN = 0.3;
/** The shelf is lit again from the rover every frame only within this of it, metres: the lantern is black at 34. */
const LIT_WITHIN = 40;
/** The hull's belt, half its length and half its width (what meets a wall), and how high over a floor a rover's wheels hang when it has settled. */
const HULL = { length: FOOTPRINT.halfLength, width: FOOTPRINT.halfWidth, clear: TUNING.weightless.clear } as const;

const ITEM_ID = 'blackhole:tesseract:message';
const PROMPT = { nudge: 'Nudge a book', back: 'Put the books back' } as const;
/** How a three stands, in words: by its state. */
const HOW = ['whole', 'a dot', 'a dash'] as const;
/** The lines that are not a three's or a letter's: what the readout shows and what is said when the rover is too high, and why a press found nothing. */
const LINE = {
  lower: 'Shelf: lower, to the bottom shelf',
  lowerSaid: 'The shelf is lower. Come down to the bottom shelf.',
  turn: 'Shelf: turn to the shelf',
  nose: 'Shelf: nose up to a pale book',
} as const;

/** Somewhere to put the rover with `__zemanister.teleport`. */
export interface MessageSpot {
  x: number;
  z: number;
  heading: number;
  surfaceY: number;
}

export interface MessageDebug {
  /** The word in capitals, or null: the shelf is inert. And which string of the content it is (one is ever tried). */
  readonly word: string | null;
  readonly from: 'site.worldName' | null;
  readonly why: 'ok' | 'param' | 'no-word' | 'print' | 'error';
  /** A book's width, metres. */
  readonly unit: number;
  readonly letters: readonly { letter: string; code: string; set: boolean; x: number }[];
  readonly threes: readonly { letter: number; want: 1 | 2; state: 0 | 1 | 2; x: number; moving: boolean }[];
  /** The three aimed, or -1; and what the rover's BODY was to the shelf on the last fixed step (`facing`: degrees off square). */
  readonly aim: number;
  readonly reach: { gap: number; closing: number; height: number; facing: number; inBand: boolean; near: boolean; armed: boolean; asked: number } | null;
  readonly focused: boolean;
  /** The item's prompt as it stands, the readout's line, and what was last handed to the screen reader. */
  readonly prompt: string | null;
  readonly line: string | null;
  readonly say: string | null;
  /** The shelf spells the word now; this browser has seen it spelled; the states as the browser holds them. */
  readonly solved: boolean;
  readonly kept: boolean;
  readonly stored: string | null;
  /** 'opening' from the last letter's setting until the read-back has ended and the room is up. */
  readonly window: 'chart' | 'opening' | 'open';
  /** "Put the books back" is on offer. */
  readonly offer: boolean;
  readonly jammed: boolean;
  readonly nudges: number;
  readonly bumps: number;
  readonly uses: number;
  /** Through the live camera, now: does the lit edge over the aimed three, a point of its bar on the floor behind the rover's tail, the first metre of the west strand project inside the picture. */
  readonly frame: { edge: boolean; floor: boolean; lure: boolean };
  readonly counts: { drawCalls: number; triangles: number; books: number; loose: number };
  /** For `__zemanister.teleport`: the middle of the run; before the chart; and 0.8 m short of three `i`, settled on the floor, nose to the shelf. */
  readonly spots: { run: MessageSpot; chart: MessageSpot; three(i: number): MessageSpot };
  /** As a nudge on three `i` does (stored too). Returns its new state, or -1 if its letter is locked or the shelf inert. */
  nudge(i: number): 0 | 1 | 2 | -1;
  /** Nudge every three to what the word wants, west to east (without the nudges' own sounds: there are too many for one frame). */
  solve(): boolean;
  /** Put the books back; `forget`: also drop what the browser keeps, and put the window back to the chart. */
  reset(opts?: { forget?: boolean }): void;
  /** Finish every move and the read-back now. */
  settle(): void;
  /** Make the next call of that way in throw inside its guard (a check of the jam). */
  trip(where: 'step' | 'update' | 'away' | 'use'): void;
}

export interface Message {
  /** Everything of it that is drawn. The caller adds it to the group it shows and hides. */
  readonly object: THREE.Group;
  /**
   * The prompt of its run, or null for an inert shelf. NOT listed here: whoever owns the place
   * lists it while the rover is on `level`. Its card and its prompt change as rule 3 says;
   * when either changes while it is in focus, the message takes it off the list and puts it
   * back, so that the HUD draws it and a screen reader hears it.
   */
  readonly item: Interactable | null;
  readonly level: number;
  /** The readout's last line while the rover is NEAR the shelf, null anywhere else: there the way back stands. Strings made at build and when a letter sets, never per frame. */
  readonly line: string | null;
  /** What a screen reader is told at the shelf (the three aimed and how it stands; that the shelf is lower), or null. Whoever feeds the readout hands it on as `say` when it changes. */
  readonly say: string | null;
  /** It threw somewhere and does nothing until the next arrival. */
  readonly jammed: boolean;
  /** Make it so, and log it once: for a caller that caught a throw from `step` or `update`. Cannot throw. */
  jam(err: unknown): void;
  /** Once a fixed step with a rover inside that is not being sent home: near, what is aimed, a bump, what is asked, the notch. Allocates nothing. */
  step(dt: number, rover: RoverSystem): void;
  /** Once a frame with a rover inside: books in motion, the lantern, the read-back, the window, the rest hint, the offer. Allocates nothing. */
  update(dt: number, rover: RoverSystem): void;
  /**
   * The rover was placed or is gone: nothing near, aimed or asked, the push at rest, the rest
   * hint given back, every book where it was going, a read-back finished and the window open.
   * `arrival`: a rover has just been put in, and a jam is lifted. CANNOT THROW.
   */
  away(arrival?: boolean): void;
  readonly debug: MessageDebug;
  dispose(): void;
}

/** A spot afloat over the shelf's floor as the place's own spots are, and one settled on it. */
const afloat = (x: number, z: number, heading: number): MessageSpot => ({ x, z, heading, surfaceY: LEDGE.y + START.lift });
/** The heading that looks square at the shelf's wall (0 looks north). */
const SQUARE = LEDGE.side < 0 ? 0 : Math.PI;
const RUN_X = (LEDGE.x0 + LEDGE.x1) / 2;

/** What hangs under `group` and would be drawn with a rover inside: draw calls and triangles. */
function tally(group: THREE.Object3D): { drawCalls: number; triangles: number } {
  let drawCalls = 0;
  let triangles = 0;
  group.traverse((object) => {
    const drawn = object as THREE.Mesh;
    if (!drawn.isMesh || !object.visible) return;
    const geometry = drawn.geometry;
    const corners = geometry.index ? geometry.index.count : (geometry.getAttribute('position')?.count ?? 0);
    const copies = (object as THREE.InstancedMesh).isInstancedMesh ? (object as THREE.InstancedMesh).count : 1;
    drawCalls++;
    triangles += (corners / 3) * copies;
  });
  return { drawCalls, triangles: Math.round(triangles) };
}

/** Is the rover (scene coordinates) within the lantern's reach of the shelf: by its distance to the run, end to end. */
function withinLight(p: Readonly<Vec3Like>): boolean {
  const along = Math.max(0, Math.abs(p.x - RUN_X) - (LEDGE.x1 - LEDGE.x0) / 2);
  const up = p.y - LEDGE.y;
  const across = p.z - LEDGE.z;
  return along * along + up * up + across * across < LIT_WITHIN * LIT_WITHIN;
}

/**
 * The shelf with nothing to play: plain books lit by the lantern (or, if even those could not
 * be made, nothing at all). No prompt, no line, no push: every way in is a no-op.
 */
function inert(group: THREE.Group, shelf: Shelf | null, why: MessageDebug['why']): Message {
  /** The lantern is kept only while the rover is in its reach, and once more as it leaves. */
  let lit = false;
  let jammed = false;
  const far = { x: RUN_X, y: LEDGE.y + 4 * LIT_WITHIN, z: LEDGE.z };
  if (shelf) {
    try {
      shelf.relight(far);
    } catch {
      jammed = true;
    }
  }
  const spots = { run: afloat(RUN_X, LEDGE.mid, START.heading), chart: afloat(LEDGE.niche.x, LEDGE.mid, SQUARE), three: () => afloat(RUN_X, LEDGE.mid, START.heading) };
  return {
    object: group,
    item: null,
    level: MESSAGE.level,
    line: null,
    say: null,
    get jammed() {
      return jammed;
    },
    jam() {
      jammed = true;
    },
    step() {},
    update(_dt, rover) {
      if (jammed || !shelf) return;
      try {
        const near = withinLight(rover.position);
        if (near || lit) shelf.relight(rover.position);
        lit = near;
      } catch {
        jammed = true;
      }
    },
    away(arrival) {
      if (arrival) jammed = false;
    },
    debug: {
      word: null,
      from: null,
      why,
      unit: 0,
      letters: [],
      threes: [],
      aim: -1,
      reach: null,
      focused: false,
      prompt: null,
      line: null,
      say: null,
      solved: false,
      kept: false,
      stored: null,
      window: 'chart',
      offer: false,
      get jammed() {
        return jammed;
      },
      nudges: 0,
      bumps: 0,
      uses: 0,
      frame: { edge: false, floor: false, lure: false },
      get counts() {
        return { ...tally(group), books: 0, loose: 0 };
      },
      spots,
      nudge: () => -1,
      solve: () => false,
      reset() {},
      settle() {},
      trip() {},
    },
    dispose() {
      shelf?.dispose();
      group.removeFromParent();
    },
  };
}

/** The shelf with `layout`'s word on it, to be played. `reward`: the owner's card, what the window shows once the word is spelled. */
function live(ctx: GameContext, group: THREE.Group, layout: ShelfLayout, shelf: Shelf, chart: Chart, reward: CardData): Message {
  const still = ctx.reducedMotion;
  const side = LEDGE.side;
  const word = layout.word;
  const B = layout.books;
  const threes = layout.threes;
  const letters = layout.letters;
  const T = threes.length;
  const N = letters.length;
  const unit = layout.unit;
  const audioOf = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const rigOf = (): CameraSystem | undefined => ctx.cameraRig as CameraSystem | undefined;
  /** The middle of every three along the shelf, scene x. */
  const mids = new Float64Array(T);
  for (let k = 0; k < T; k++) mids[k] = (threes[k].x0 + threes[k].x1) / 2;

  /* ------------------------------------------------- every string, made once */
  const lines: string[][] = threes.map((three) => HOW.map((how) => `Shelf: ${letters[three.letter].letter}  ${drawn(letters[three.letter].code, three.nth)}  now ${how}`));
  const says: string[][] = threes.map((three) => HOW.map((how) => `${letters[three.letter].letter}: ${said(letters[three.letter].code)}. Three ${three.nth + 1} of ${three.of}, now ${how}.`));
  const setLines: string[] = letters.map((letter) => `Shelf: ${letter.letter} is set`);
  const setSays: string[] = letters.map((letter) => `${letter.letter} is set: ${said(letter.code)}.`);
  const answer = `The shelf answers: ${reward.body ?? reward.title}`;

  /* -------------------------------------------------------------- the state */
  /** How each three stands: 0 whole, 1 a dot, 2 a dash. And which letters are set, and how many. */
  const state = new Uint8Array(T);
  const set: boolean[] = letters.map(() => false);
  let count = 0;
  /** The shelf spells the word now; this browser has seen it spelled; the window is lit and shows the owner's card; a read-back is on its way to opening it. */
  let solved = false;
  let kept = false;
  let lit = false;
  let opening = false;
  /** The rover has been out of the prompt's reach since the word was last spelled. */
  let beenAway = true;
  /** "Put the books back" is on offer; how long a three's place has been aimed, and how long none has. */
  let offer = false;
  let offerClock = 0;
  let lost = 0;
  /** The line of progress: remade when a letter sets or the books are put back. */
  let progress = '';
  const remark = (): void => {
    progress = `Shelf: ${letters.map((letter, i) => (set[i] ? letter.letter : '_')).join(' ')}`;
  };

  /** Every book: how far it has gone (0 at home … 1 through) and drawn back (0 proud … 1 among the others), and where each is going. */
  const gone = new Float32Array(B.count);
  const goneTo = new Uint8Array(B.count);
  const back = new Float32Array(B.count);
  const backTo = new Uint8Array(B.count);
  /** A three whose books are on their way. */
  const busy = new Uint8Array(T);
  /** A three whose slit and bar flare now (the read-back). */
  const flared = new Uint8Array(T);
  /** Something that is drawn has changed since the shelf was last lit. */
  let dirty = true;

  /** The read-back: when each three sounds and for how long, when each letter begins, and how long the word is, in units of the code's time. */
  const startAt = new Float32Array(T);
  const lengthOf = new Float32Array(T);
  const letterAt = new Float32Array(N);
  let units = 0;
  letters.forEach((letter, i) => {
    if (i > 0) units += PAUSE.letter;
    letterAt[i] = units;
    for (let n = 0; n < letter.code.length; n++) {
      if (n > 0) units += PAUSE.element;
      startAt[letter.three + n] = units;
      lengthOf[letter.three + n] = unitsOf(letter.code[n]);
      units += lengthOf[letter.three + n];
    }
  });
  /** A read-back is running; its clock, seconds (it begins under zero: the lead); the next letter whose notes are to be asked; and how far the room has come up (under zero: it is not rising). */
  let reading = false;
  let clock = 0;
  let nextLetter = 0;
  let rise = -1;
  /** The world's own figure is owed to this spelling: it sounds when the read-back has ended, never over the code. */
  let owed = false;

  /* ------------------------------------------------- what the last step left */
  /** Scratch: the body's place, turn and velocity. */
  const at = { x: 0, y: 0, z: 0 };
  const turn = { x: 0, y: 0, z: 0, w: 1 };
  const vel = { x: 0, y: 0, z: 0 };
  /** What the body was to the shelf: `cos` of its angle off square. `reached`: a step has run since the rover was last placed. */
  const reach = { gap: 0, closing: 0, height: 0, cos: 1, inBand: false };
  let reached = false;
  let near = false;
  let facing = false;
  let high = false;
  let aim = -1;
  /** The bump may fire; the closing speed of the step before. */
  let armed = true;
  let closingLast = 0;
  /** Nudges asked by Use; how long the oldest has waited; how long since one was given. */
  let asked = 0;
  let askedFor = 0;
  let sinceGiven: number = LUNGE.apart;
  /** The push: which of the two is on, and what it works from (the hull's reach along the wall's normal, the aim point's place against the body's, the middle it is drawn to). */
  let lunge = false;
  let notch = false;
  let hullReach = 0;
  let noseOff = 0;
  let target = 0;
  let handle: { remove(): void } | null = null;

  /* ---------------------------------------------- what the last frame left */
  /** The three whose books and edge are marked as aimed; the three the aim rests on and for how long; the three whose line is shown. */
  let marked = -1;
  let restedOn = -1;
  let rested = 0;
  let shown = -1;
  let line: string | null = null;
  let say: string | null = null;
  /** What was last handed to the screen reader. */
  let spoken: string | null = null;
  /** The rest hint is this part's now; the shelf was within the lantern's reach last frame. */
  let resting = false;
  let wasLit = false;
  let nudges = 0;
  let bumps = 0;
  let uses = 0;

  /* ----------------------------------------------------- the jam (rule 2) */
  let jammed = false;
  let tripped: 'step' | 'update' | 'away' | 'use' | null = null;
  const jam = (err: unknown, where: string): void => {
    if (!jammed) {
      jammed = true;
      try {
        console.error(`[zemanister] the tesseract's loose shelf gave up in ${where}`, err);
      } catch {
        // Not even that: the jam stands all the same.
      }
    }
    near = high = lunge = notch = false;
    aim = -1;
    asked = 0;
    shown = -1;
    line = say = null;
    try {
      if (resting) {
        resting = false;
        rigOf()?.setRest(null);
      }
    } catch {
      // The rig clears a hint by itself whenever the rover is placed.
    }
  };
  /** `debug.trip`: the way in that was asked to throws, once, inside its guard. */
  const spring = (where: 'step' | 'update' | 'away' | 'use'): void => {
    if (tripped !== where) return;
    tripped = null;
    throw new Error(`tripped in ${where} by debug.message.trip`);
  };
  /** One way in: run it, and jam on a throw. (`step` and `update` write the same guard out: rule 2.) */
  const guard = (where: 'step' | 'update' | 'away' | 'use', run: () => void): void => {
    try {
      spring(where);
      run();
    } catch (err) {
      jam(err, where);
    }
  };

  /* --------------------------------------------------------------- sounds */
  const note = (degree: number, voice: 'pad' | 'pluck' | 'bass', duration: number, volume: number, delay = 0): void => {
    audioOf()?.tone(degree, { voice, duration, volume, delay });
  };
  /** A letter's code on the held voice, laid out from now: rule 5. */
  const sound = (i: number): void => {
    const letter = letters[i];
    for (let n = 0; n < letter.code.length; n++) {
      const k = letter.three + n;
      note(TONE.degree + i, 'pad', lengthOf[k] * TONE.unit, TONE.volume, (startAt[k] - letterAt[i]) * TONE.unit);
    }
  };
  /** A book landing in the room beyond three `k`: one object, reused. */
  const thump = { kind: 'soft', other: 'ground', force: THUMP, position: new THREE.Vector3() } satisfies GameEvents['physics:impact'];

  /* ---------------------------------------------------------- the books */
  /** Draw three `k` as its books now stand: the three books, the gold in its slit, its bar on the floor. */
  const draw = (k: number): void => {
    const b = threes[k].book;
    for (let n = 0; n < 3; n++) shelf.place(b + n, gone[b + n], back[b + n]);
    // The slit is as wide as what has gone: the middle book, and its two neighbours with it for a dash.
    const half = (0.5 + Math.min(gone[b], gone[b + 2])) * unit;
    const level = gone[b + 1] * (flared[k] ? READ.flare : 1);
    const locked = set[threes[k].letter];
    shelf.gold(k, half, locked ? level : 0);
    shelf.floor(k, half, level, locked);
    dirty = true;
  };
  /** Where the books of three `k` are to go, by its state and whether its letter is set. */
  const send = (k: number): void => {
    const b = threes[k].book;
    const locked = set[threes[k].letter] ? 1 : 0;
    goneTo[b] = goneTo[b + 2] = state[k] === 2 ? 1 : 0;
    goneTo[b + 1] = state[k] >= 1 ? 1 : 0;
    backTo[b] = backTo[b + 1] = backTo[b + 2] = locked;
    busy[k] = 1;
  };
  /** Put the books of three `k` where they are going, now. */
  const snap = (k: number): void => {
    const b = threes[k].book;
    for (let n = 0; n < 3; n++) {
      gone[b + n] = goneTo[b + n];
      back[b + n] = backTo[b + n];
    }
    busy[k] = 0;
    draw(k);
  };
  /** Move the books that are on their way by `dt`. A book that lands in the room is heard. */
  const advance = (dt: number): void => {
    for (let k = 0; k < T; k++) {
      if (!busy[k]) continue;
      const b = threes[k].book;
      let moving = false;
      let landed = false;
      for (let n = 0; n < 3; n++) {
        const i = b + n;
        if (gone[i] !== goneTo[i]) {
          const pace = dt / (still ? MOVE.calm : goneTo[i] ? MOVE.out : MOVE.back);
          const next = goneTo[i] ? Math.min(1, gone[i] + pace) : Math.max(0, gone[i] - pace);
          if (next >= 1 && gone[i] < 1) landed = true;
          gone[i] = next;
          if (next !== goneTo[i]) moving = true;
        }
        if (back[i] !== backTo[i]) {
          const pace = still ? 1 : dt / MOVE.draw;
          back[i] = backTo[i] ? Math.min(1, back[i] + pace) : Math.max(0, back[i] - pace);
          if (back[i] !== backTo[i]) moving = true;
        }
      }
      if (!moving) busy[k] = 0;
      draw(k);
      if (landed) {
        thump.position.set(mids[k], LEDGE.y + LEDGE.slot[0], LEDGE.z + side * CASE.depth);
        ctx.events.emit('physics:impact', thump);
      }
    }
  };

  /* ------------------------------------------------------------ the item */
  const first: CardData = {
    kicker: 'The loose shelf',
    title: 'A message through the bookshelves',
    body: 'The pale books on the bottom shelf are loose. Nose into one, or press Use and the rover knocks it: it falls through and leaves a dot. Again: a dash. Once more puts them back. The chart is in the window. Slide along the shelf between them.',
    tags: [`${N} letters`],
    accent: THREAD,
  };
  const item: Interactable = {
    id: ITEM_ID,
    // In the middle of the run, in the middle of its corridor: it covers the run and stops at the crossings' faces.
    position: new THREE.Vector3(RUN_X, LEDGE.y, LEDGE.mid),
    radius: REACH.radius,
    prompt: PROMPT.nudge,
    card: first,
    onActivate: () => use(),
  };
  /** The card and the prompt as rule 3 has them; listed again if either changed while the item is in focus. */
  const dress = (): void => {
    const won = solved && !opening;
    const prompt = won ? (offer ? PROMPT.back : READ_PROMPT) : PROMPT.nudge;
    const card = won ? reward : first;
    if (item.prompt === prompt && item.card === card) return;
    item.prompt = prompt;
    item.card = card;
    if (ctx.interactions.focused === item) {
      ctx.interactions.remove(item.id);
      ctx.interactions.add(item);
    }
  };

  /* ----------------------------------------------------- nudging, setting */
  const save = (): void => {
    let states = '';
    for (let k = 0; k < T; k++) states += state[k];
    writeMessage(word, kept, states);
  };

  /** The last letter has set: the word is written. Kept at once; the read-back and the window follow in `update`. */
  const spelled = (): void => {
    solved = true;
    kept = true;
    opening = true;
    beenAway = false;
    offer = false;
    offerClock = lost = 0;
    reading = true;
    owed = true;
    clock = -(still ? READ.calm : READ.lead);
    nextLetter = 0;
    rise = -1;
  };

  /** Letter `i` shows what the chart says: locked, in gold, its plate lit. */
  const lock = (i: number, quiet: boolean): void => {
    set[i] = true;
    count++;
    for (let n = 0; n < letters[i].threes; n++) {
      send(letters[i].three + n);
      draw(letters[i].three + n);
    }
    chart.dress(lit, set);
    remark();
    if (!quiet) sound(i);
    ctx.events.emit('ui:notice', { text: `${setSays[i].slice(0, -1)}. ${count} of ${N}.` });
    if (count === N) spelled();
  };

  /** Nudge three `k`: a dot, a dash, back. -1: its letter is locked. `quiet`: without its sound. */
  const nudge = (k: number, quiet: boolean): 0 | 1 | 2 | -1 => {
    const three = threes[k];
    if (set[three.letter]) return -1;
    // A three still on its way finishes its move first: two quick presses are a dash.
    if (busy[k]) snap(k);
    const next = ((state[k] + 1) % 3) as 0 | 1 | 2;
    state[k] = next;
    send(k);
    nudges++;
    // Does this nudge set its letter? Then the letter's code is its sound, and it has no tone of its own (rule 5).
    let sets = next === three.want;
    if (sets) {
      const letter = letters[three.letter];
      for (let n = 0; n < letter.threes; n++) sets = sets && state[letter.three + n] === threes[letter.three + n].want;
    }
    if (!quiet && !sets) {
      if (next === 0) {
        note(PLUCK.back[0], 'pluck', 0.6, 0.4);
        note(PLUCK.back[1], 'pluck', 0.7, 0.4, 0.14);
      } else {
        note(TONE.degree + three.letter, 'pad', next === 1 ? TONE.dot : TONE.dash, TONE.volume);
      }
    }
    if (sets) lock(three.letter, quiet);
    save();
    dirty = true;
    return next;
  };

  /** The hull is at three `k`, by a bump or a press: a nudge, or on a locked letter a dull low note and nothing else. */
  const touch = (k: number): void => {
    if (nudge(k, false) < 0) note(PLUCK.locked, 'bass', 0.3, 0.4);
  };

  /** Stop the read-back's flares where they are. */
  const unflare = (): void => {
    for (let k = 0; k < T; k++) {
      if (!flared[k]) continue;
      flared[k] = 0;
      draw(k);
    }
  };

  /** The window opens: the room lit, the owner's card in the large panel, the chart over it. `cut`: at once. */
  const open = (cut: boolean): void => {
    if (!lit) {
      lit = true;
      chart.dress(true, set);
      rise = cut ? -1 : 0;
      if (cut) shelf.room(1);
    }
    if (rise < 0) opening = false;
  };

  /** Every move finished, the read-back over and the window open: as it would have ended. */
  const finish = (): void => {
    for (let k = 0; k < T; k++) if (busy[k]) snap(k);
    reading = false;
    owed = false;
    unflare();
    if (rise >= 0) {
      rise = -1;
      shelf.room(1);
    }
    if (opening) open(true);
    opening = false;
    dress();
  };

  /** Put every book back: a whole shelf, the window as it was. `quiet`: without its sound. */
  const putBack = (quiet: boolean): void => {
    for (let k = 0; k < T; k++) state[k] = 0;
    for (let i = 0; i < N; i++) set[i] = false;
    count = 0;
    solved = false;
    reading = false;
    // (With reduced motion the window is open, and the books can be put back, while the read-back still runs.)
    owed = false;
    unflare();
    for (let k = 0; k < T; k++) {
      send(k);
      draw(k);
    }
    chart.dress(lit, set);
    remark();
    offer = false;
    offerClock = lost = 0;
    if (!quiet) {
      note(PLUCK.back[0], 'pluck', 0.6, 0.4);
      note(PLUCK.back[1], 'pluck', 0.7, 0.4, 0.14);
    }
    save();
    dress();
  };

  /** Use, with the item in focus (rule 3). */
  const use = (): void => {
    if (jammed) return;
    guard('use', () => {
      if (solved && !opening) {
        if (offer) putBack(false);
        else ctx.events.emit('ui:page');
        return;
      }
      if (aim >= 0) {
        // One nudge asked; a third is dropped. The lunge and the touch are `step`'s.
        if (asked === 0) askedFor = 0;
        if (asked < LUNGE.most) asked++;
        return;
      }
      // Nothing aimed: until the window has opened, say why.
      if (lit) return;
      ctx.events.emit('ui:notice', { text: reached && !facing ? LINE.turn : high ? LINE.lower : LINE.nose });
      note(PLUCK.none, 'pluck', 0.5, 0.3);
    });
  };

  /* ------------------------------------------------------ the push (rule 4) */
  const push: RoverPush = {
    world: WORLD,
    sample(position, velocity, out) {
      if (lunge) {
        // Along the wall's normal, not along the nose: an oblique rover would walk off the three it aimed.
        if ((position.z - LEDGE.z) * -side - hullReach > BUMP.gap && velocity.z * side < LUNGE.speed) out.z += side * LUNGE.push;
      } else if (notch) {
        const pull = NOTCH.spring * (target - position.x - noseOff) - NOTCH.damp * velocity.x;
        out.x += Math.min(NOTCH.most, Math.max(-NOTCH.most, pull));
      }
    },
  };

  /* ------------------------------------------------------------ as it was left */
  const was = readMessage(word, T);
  if (was) {
    kept = was.solved;
    for (let k = 0; k < T; k++) state[k] = Number(was.states[k]);
  }
  for (let i = 0; i < N; i++) {
    let right = true;
    for (let n = 0; n < letters[i].threes; n++) right = right && state[letters[i].three + n] === threes[letters[i].three + n].want;
    set[i] = right;
    if (right) count++;
  }
  solved = count === N;
  // A shelf that spells the word has been seen spelled; a window once opened stays lit.
  if (solved) kept = true;
  lit = kept;
  for (let k = 0; k < T; k++) {
    send(k);
    snap(k);
  }
  shelf.room(lit ? 1 : 0);
  chart.dress(lit, set);
  remark();
  dress();
  // Black until a rover comes with its lantern.
  shelf.relight({ x: RUN_X, y: LEDGE.y + 4 * LIT_WITHIN, z: LEDGE.z });
  dirty = false;

  /* -------------------------------------------------------------- the part */
  const scratch = new THREE.Vector3();
  /** Does a point of the scene project inside the picture, through the camera as it stands. */
  const inPicture = (x: number, y: number, z: number): boolean => {
    scratch.set(x, y, z).project(ctx.camera);
    return scratch.z > -1 && scratch.z < 1 && Math.abs(scratch.x) <= 1 && Math.abs(scratch.y) <= 1;
  };
  const loose = T * 3;

  return {
    object: group,
    item,
    level: MESSAGE.level,
    get line() {
      return jammed ? null : line;
    },
    get say() {
      return jammed ? null : say;
    },
    get jammed() {
      return jammed;
    },
    jam: (err) => jam(err, "the tesseract's own loop"),

    step(dt, rover) {
      if (jammed) return;
      try {
        spring('step');
        handle ??= rover.addPush(push);
        // The body, not the drawn rover: rule 1.
        rover.body.translation(at);
        rover.body.rotation(turn);
        rover.body.linvel(vel);
        // Where the nose points along the floor (a weightless rover is level): east, and south.
        let fx = -2 * (turn.x * turn.z + turn.w * turn.y);
        let fz = -(1 - 2 * (turn.x * turn.x + turn.y * turn.y));
        const flat = Math.hypot(fx, fz) || 1;
        fx /= flat;
        fz /= flat;
        /** 1 square to the wall; and how far the nose slants along it. */
        const cos = fz * side;
        const slant = Math.abs(fx);
        const height = at.y - LEDGE.y;
        /** The body's distance from the face, and the gap left by the hull's leading corner. */
        const distance = (at.z - LEDGE.z) * -side;
        const hull = HULL.length * Math.max(0, cos) + HULL.width * slant;
        const gap = distance - hull;
        const closing = vel.z * side;
        // The aim point along the shelf: the nose's middle, going over to the leading corner as the nose slants.
        const lead = Math.min(1, Math.max(-1, fx / NEAR.slant));
        const nose = at.x + HULL.length * fx - lead * HULL.width * Math.max(0, cos);
        const inRun = distance > 0 && distance < 2 * LANE.half && height > 0 && height < HEIGHT && nose >= LEDGE.x0 && nose <= LEDGE.x1;
        facing = cos >= NEAR.facing;
        near = inRun && facing && gap < NEAR.gap;
        high = inRun && height > AIM.band[1];
        const inBand = height >= AIM.band[0] && height <= AIM.band[1];
        let found = -1;
        if (near && gap < AIM.gap && inBand) {
          let best: number = AIM.within;
          for (let k = 0; k < T; k++) {
            const off = Math.abs(mids[k] - nose);
            if (off <= best) {
              best = off;
              found = k;
            }
          }
        }
        aim = found;
        reach.gap = gap;
        reach.closing = closing;
        reach.height = height;
        reach.cos = cos;
        reach.inBand = inBand;
        reached = true;

        // The touch: only with the hull at the shelf, and not for a rover that is held.
        if (gap >= BUMP.rearm) armed = true;
        const touching = near && gap <= BUMP.gap && !rover.held;
        sinceGiven = Math.min(sinceGiven + dt, LUNGE.apart);
        if (asked > 0) {
          if (aim < 0) {
            asked = 0;
          } else if (touching && sinceGiven >= LUNGE.apart) {
            asked--;
            askedFor = 0;
            sinceGiven = 0;
            // A nudge given to a press disarms the bump of the same contact.
            armed = false;
            uses++;
            touch(aim);
          } else {
            askedFor += dt;
            // (A hair under: forty-eight sixtieths of a second do not quite add up to 0.8.)
            if (askedFor >= LUNGE.drop - 1e-6) asked = 0;
          }
        } else if (touching && armed && Math.max(closing, closingLast) >= BUMP.speed) {
          // One bump an approach, whatever it met.
          armed = false;
          if (aim >= 0) {
            bumps++;
            touch(aim);
          }
        }
        closingLast = closing;

        // What the push works from on the next step.
        lunge = asked > 0 && aim >= 0;
        const input = ctx.input.state;
        notch = !lunge && aim >= 0 && !set[threes[aim].letter] && gap < NOTCH.gap && Math.abs(input.throttle) < NOTCH.hands && Math.abs(input.steer) < NOTCH.hands;
        hullReach = hull;
        noseOff = nose - at.x;
        if (aim >= 0) target = mids[aim];
      } catch (err) {
        jam(err, 'step');
      }
    },

    update(dt, rover) {
      if (jammed) return;
      try {
        spring('update');
        advance(dt);

        // The read-back: each slit and its bar flare in their turn, each letter's notes are asked as its first slit flares.
        if (reading) {
          clock += dt;
          if (nextLetter < N && clock >= letterAt[nextLetter] * TONE.unit) sound(nextLetter++);
          if (!still) {
            for (let k = 0; k < T; k++) {
              const on = clock >= startAt[k] * TONE.unit && clock < (startAt[k] + lengthOf[k]) * TONE.unit ? 1 : 0;
              if (on === flared[k]) continue;
              flared[k] = on;
              draw(k);
            }
          }
          if (clock >= units * TONE.unit) {
            reading = false;
            unflare();
          }
        }
        // The window: when the read-back has ended (with reduced motion: when it begins, as a cut).
        if (opening && rise < 0 && (still ? clock >= 0 : !reading)) {
          ctx.events.emit('ui:notice', { text: answer });
          open(still);
        }
        // The world's own figure, when the read-back has ended, with motion and without: never over the code.
        if (owed && !reading) {
          owed = false;
          const figure = arrivalFigure(WORLDS[WORLD].sound).notes;
          for (let i = 0; i < figure.length; i++) note(figure[i], 'pad', 2.6, 0.3, i * 0.34);
        }
        if (rise >= 0) {
          rise += dt / READ.rise;
          shelf.room(smooth(rise));
          if (rise >= 1) {
            rise = -1;
            opening = false;
          }
        }

        // What is aimed: its books brighten, and the edge of the shelf over it is lit.
        if (aim !== marked) {
          marked = aim;
          shelf.aim(aim);
          dirty = true;
        }
        // The lantern: every frame the rover is in its reach, once more as it leaves, and whenever something changed.
        const p = rover.position;
        const inLight = withinLight(p);
        if (inLight || wasLit || dirty) shelf.relight(p);
        wasLit = inLight;
        dirty = false;

        // The line and what is said: the three the aim has rested on.
        if (aim !== restedOn) {
          restedOn = aim;
          rested = 0;
        } else if (aim >= 0 && rested < SPOKEN) {
          rested += dt;
        }
        shown = aim >= 0 && rested >= SPOKEN ? aim : -1;
        if (!near) {
          line = say = null;
        } else if (high) {
          line = LINE.lower;
          say = LINE.lowerSaid;
        } else if (shown >= 0) {
          const i = threes[shown].letter;
          line = set[i] ? setLines[i] : lines[shown][state[shown]];
          say = set[i] ? setSays[i] : says[shown][state[shown]];
        } else {
          line = progress;
          say = null;
        }
        if (say) spoken = say;

        // Where the view rests: written every frame the rover is near, given back once.
        if (near) {
          rigOf()?.setRest(REST);
          resting = true;
        } else if (resting) {
          resting = false;
          rigOf()?.setRest(null);
        }

        // Out of the prompt's reach since the word was spelled; and the offer to put the books back.
        if (solved && !beenAway && (Math.hypot(p.x - item.position.x, p.z - item.position.z) > REACH.radius * REACH.out || storeyOf(p.y) !== MESSAGE.level)) beenAway = true;
        if (solved && !opening && beenAway) {
          if (aim >= 0) {
            lost = 0;
            offerClock = Math.min(OFFER.take, offerClock + dt);
            if (offerClock >= OFFER.take) offer = true;
          } else {
            offerClock = 0;
            lost = Math.min(OFFER.drop, lost + dt);
            if (lost >= OFFER.drop) offer = false;
          }
        } else {
          offer = false;
          offerClock = lost = 0;
        }
        dress();
      } catch (err) {
        jam(err, 'update');
      }
    },

    away(arrival) {
      if (arrival) jammed = false;
      // Its plain state, to rest: nothing here can throw.
      near = facing = high = lunge = notch = reached = false;
      aim = restedOn = shown = -1;
      armed = true;
      asked = 0;
      askedFor = closingLast = rested = offerClock = lost = 0;
      sinceGiven = LUNGE.apart;
      offer = false;
      line = say = null;
      if (jammed) return;
      guard('away', () => {
        if (resting) {
          resting = false;
          rigOf()?.setRest(null);
        }
        marked = -1;
        shelf.aim(-1);
        finish();
        dirty = true;
      });
    },

    debug: {
      word,
      from: 'site.worldName',
      why: 'ok',
      unit,
      get letters() {
        return letters.map((letter, i) => ({ letter: letter.letter, code: letter.code, set: set[i], x: letter.plate }));
      },
      get threes() {
        return threes.map((three, k) => ({ letter: three.letter, want: three.want, state: state[k] as 0 | 1 | 2, x: mids[k], moving: busy[k] === 1 }));
      },
      get aim() {
        return aim;
      },
      get reach() {
        if (!reached) return null;
        return { gap: reach.gap, closing: reach.closing, height: reach.height, facing: Math.acos(Math.min(1, Math.max(-1, reach.cos))) / DEG, inBand: reach.inBand, near, armed, asked };
      },
      get focused() {
        return ctx.interactions.focused === item;
      },
      get prompt() {
        return item.prompt;
      },
      get line() {
        return jammed ? null : line;
      },
      get say() {
        return spoken;
      },
      get solved() {
        return solved;
      },
      get kept() {
        return kept;
      },
      get stored() {
        return readMessage(word, T)?.states ?? null;
      },
      get window() {
        return opening ? 'opening' : lit ? 'open' : 'chart';
      },
      get offer() {
        return offer;
      },
      get jammed() {
        return jammed;
      },
      get nudges() {
        return nudges;
      },
      get bumps() {
        return bumps;
      },
      get uses() {
        return uses;
      },
      get frame() {
        const lure = layout.lures[0];
        const along = lure ? Math.sign(lure.z1 - lure.z0) : 0;
        return {
          edge: aim >= 0 && inPicture(mids[aim], LEDGE.y + LEDGE.slot[1] + CASE.board / 2, LEDGE.z),
          // Past the rover's tail: a hull's length from the face, and a metre more.
          floor: aim >= 0 && state[aim] > 0 && inPicture(mids[aim], LEDGE.y + SPILL_LIFT, LEDGE.z - side * (2 * HULL.length + 1)),
          lure: lure !== undefined && inPicture(lure.x, LEDGE.y, lure.z0) && inPicture(lure.x, LEDGE.y, lure.z0 + along),
        };
      },
      get counts() {
        return { ...tally(group), books: B.count, loose };
      },
      spots: {
        run: afloat(RUN_X, LEDGE.mid, START.heading),
        chart: afloat(LEDGE.niche.x, LEDGE.mid, SQUARE),
        three(i: number): MessageSpot {
          const k = Math.min(T - 1, Math.max(0, Math.round(Number.isFinite(i) ? i : 0)));
          return { x: mids[k], z: LEDGE.z - side * (0.8 + HULL.length), heading: SQUARE, surfaceY: LEDGE.y + HULL.clear };
        },
      },
      nudge(i) {
        if (jammed || !Number.isInteger(i) || i < 0 || i >= T) return -1;
        let got: 0 | 1 | 2 | -1 = -1;
        guard('use', () => {
          got = nudge(i, false);
        });
        return got;
      },
      solve() {
        if (jammed) return false;
        guard('use', () => {
          for (let k = 0; k < T; k++) {
            // At most two nudges take a three to what the word wants; a letter that sets on the way is locked.
            for (let n = 0; n < 2 && state[k] !== threes[k].want && !set[threes[k].letter]; n++) nudge(k, true);
          }
        });
        return solved;
      },
      reset(opts) {
        if (jammed) return;
        guard('use', () => {
          putBack(true);
          finish();
          if (!opts?.forget) return;
          forgetMessage();
          kept = lit = opening = false;
          beenAway = true;
          shelf.room(0);
          chart.dress(false, set);
          dress();
        });
      },
      settle() {
        if (jammed) return;
        guard('use', finish);
      },
      trip(where) {
        tripped = where;
      },
    },

    dispose() {
      handle?.remove();
      handle = null;
      try {
        if (resting) rigOf()?.setRest(null);
      } catch {
        // The rig is going too.
      }
      resting = false;
      ctx.interactions.remove(item.id);
      chart.dispose();
      shelf.dispose();
      group.removeFromParent();
    },
  };
}

/**
 * The loose shelf, hidden with the place it is added to. `light`: the lattice's additive
 * material, which the shelf's own light is drawn with and does not own. Never throws: a shelf
 * that cannot be made whole is made inert.
 */
export function makeMessage(ctx: GameContext, light: THREE.Material): Message {
  const group = new THREE.Group();
  group.name = 'tesseract-loose-shelf';
  let why: MessageDebug['why'] = 'ok';
  /** What has been made of a shelf to be played: given back if it is not played after all. */
  const made: { dispose(): void }[] = [];
  try {
    if (ctx.params.get('message') === '0') {
      why = 'param';
    } else {
      const got = spell(ctx.content, (word) => layoutOf(word) !== null);
      const layout = got.word === null ? null : layoutOf(got.word);
      if (got.word === null || !layout) {
        why = 'no-word';
        console.warn(`[zemanister] the tesseract's loose shelf is plain books: site.worldName cannot be spelled on it (${got.word === null ? got.reason : 'does not fit the shelf'})`);
      } else {
        // What the window shows once the word is spelled: three fields of the content, as they are written.
        const owner = ctx.content.owner;
        const reward: CardData = { kicker: owner.name, title: ctx.content.site.worldName, body: owner.tagline, accent: THREAD };
        const shelf = makeShelf(layout, light, ctx.reducedMotion);
        made.push(shelf);
        let chart: Chart | null = null;
        try {
          chart = makeChart(ctx, layout, reward);
          made.push(chart);
        } catch (err) {
          why = 'print';
          console.error("[zemanister] the tesseract's loose shelf could not be printed", err);
        }
        if (chart) {
          group.add(shelf.object, chart.object);
          return live(ctx, group, layout, shelf, chart, reward);
        }
      }
    }
  } catch (err) {
    why = 'error';
    console.error("[zemanister] the tesseract's loose shelf could not be made", err);
  }
  // Not to be played. What was made for that is given back, and the slot is stocked as any
  // shelf, so that its wall has no hole in it.
  for (const part of made) {
    try {
      part.dispose();
    } catch {
      // What is left of it is hidden with the place.
    }
  }
  group.clear();
  let plain: Shelf | null = null;
  try {
    plain = makeShelf(plainLayout(), null, ctx.reducedMotion);
    group.add(plain.object);
  } catch (err) {
    why = 'error';
    console.error("[zemanister] the tesseract's loose shelf could not be stocked at all", err);
  }
  return inert(group, plain, why);
}

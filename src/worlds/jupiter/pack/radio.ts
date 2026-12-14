/**
 * STORM RADIO ('jupiter.radio', a score, roaming): a puzzle for the ear, on the listening
 * deck west of the port. Its reward is the owner's favourite tracks, as titles and names
 * with their links: one for every station tuned in.
 *
 * WHY A DIAL AND NOT PADS. The Moon's garden already has "repeat the melody on the pads"
 * (garden.echo). This is the other thing music asks of an ear: to tune. Nothing has to be
 * remembered; something has to be heard.
 *
 * THE DIAL is an arc of 136 degrees round the middle of the deck, 32 m long, read clockwise
 * from low to high like the scale of an old set. It holds one octave of the outpost's own
 * scale, D4 to D5: six notes, each with a lit bar across the lane and its letter beside it.
 * The rover is the needle: only its bearing from the deck's middle counts, so it may wander
 * across the lane as it likes.
 *
 * A NOTE. A station calls on one note at a time, a steady tone (the 'carrier' loop). On the
 * dial the set answers with a tone of its own that slides with the rover (the 'dial' loop).
 * Where the two come close they beat against each other, slower the closer they are; within
 * a semitone the station pulls the set in, so that the beat is slow enough to follow over the
 * last metre and comes all but to rest on the note. Hold still there for a second and the
 * note is locked: it chimes, and its bar stays lit.
 *
 * A STATION is a call sign of three notes; the next one of a run has four, every one after
 * that five. Lock them all and the station is tuned in: the call sign is played back, the
 * next track of the list is revealed on the board (and kept: see radio-store.ts), and the
 * next station calls. While a note is looked for the signal fades: 45 s for each note of a
 * run's first station, then 26, 16 and 12 (it does not fade under a rover that is holding
 * still on the note). When it is gone the run is over, and so it is when the rover leaves
 * the deck: what is scored is the stations tuned in a row. A fall over the kerb costs its
 * two seconds and no more. The reset key, a quick trip and the rocket stop a run without a
 * score. Whatever was tuned in stays tuned in.
 *
 * WITH THE SOUND OFF it is the same game by eye, and no easier: the needle on the dial shows
 * where the rover is, and the ring of light round the rover is the beat. It is brighter the
 * nearer the note, all along the dial; it throbs with the beat once that is slow enough to
 * see (under three a second, so nothing ever flickers); and it closes while the rover holds
 * still. A locked note lights its bar and a column over it and puts its letter on the HUD's
 * line; the call sign played back lights the same bars in turn. Nothing shows where a note
 * lies before it is found: the eye is given what the ear is, how near and how slow. (With
 * reduced motion the ring does not throb: its brightness alone says how near.)
 *
 * WHEN EVERY STATION IS TUNED IN the board gives way to the playlist: a board for every
 * track round the middle of the deck (the kit's card boards), each with its pad, where Use
 * follows the track's link. The dial stays: a station tuned in again lights its board.
 *
 * Outside a run the dial is a toy: rolling over a note's bar plucks it.
 *
 * THE MARKS (gold 3, silver 2, bronze 1 stations in a row, in the world's data) are REASONED,
 * NOT MEASURED. Nobody has played this, by hand or by script, and nobody has heard the two
 * tones. The reasoning: a semitone is 2.15 m of the dial. The rover reaches 12 m/s here and
 * stops from that in under 5 m, but a note is only heard arriving at a crawl, so the dial is
 * swept at 3 to 4 m/s: about ten seconds from end to end. A note is then a sweep, a step back
 * and the second it is held: 12 to 20 s for whoever has to look for it, 6 to 9 s for whoever
 * hears from the two tones which way to go, or has learnt where each note lies (they never
 * move).
 *   station 1   3 notes, 45 s each   four sweeps for every note: whoever keeps at it gets
 *                                    there, and bronze is for that
 *   station 2   4 notes, 26 s each   two sweeps and the hold: silver is for wasting neither
 *   station 3   5 notes, 16 s each   one sweep and no more, so the way to go must be heard: gold
 *   later       5 notes, 12 s each   for whoever knows the dial
 * A run for gold is twelve notes, about a minute and a half. Play it, then move the marks.
 */
import * as THREE from 'three';
import { degreeToHz, tunerTone } from '../../../audio/shared';
import { PLACEHOLDER_LABEL } from '../../../config';
import { formatResult } from '../../../core/activities';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable, RoverSystem, System } from '../../../types';
import { makeCardBoards, type CardBoards } from '../../../world/dress';
import { glow, holo } from '../../../world/materials';
import { Sculpt, asProp, createPropSet, headingTo, lit, makeBeaconPad, paintMaterial, painted } from '../../../world/props';
import { makeGroundText, makeTextPanel } from '../../../world/text';
import { RADIO_DECK, ZONES } from '../places';
import type { PlaceOptions } from './extras';
import { deckKeepOff, muster } from './folk';
import { STORM, TONE, WORLD } from './layout';
import { forgetStations, markStation, radioStations, stationsTuned } from './radio-store';
import { PLANTER, planterSpots } from './rims';

const ACTIVITY = 'jupiter.radio';
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/** The listening deck: its middle and its radius. */
export const RADIO = { x: RADIO_DECK.center[0], z: RADIO_DECK.center[1], radius: RADIO_DECK.radius } as const;

/** The light of the set: the green of a tuning eye, and what it burns to on the note. */
export const SIGNAL = '#a6f08a';
const HOT = '#f3ffe8';

/** Bearings are radians clockwise from north. The way in, from the port; the boards stand opposite. */
const FRONT = Math.atan2(ZONES[0].center[0] - RADIO.x, RADIO.z - ZONES[0].center[1]);
const BACK = FRONT + Math.PI;

/**
 * The dial: an arc round the deck's middle, its own middle towards the way in. `half` is half
 * the painted lane; the set reads the rover anywhere between `inner` and `outer` from the
 * middle and `over` beyond either end, where it stays on the end's own pitch.
 */
const SPAN = 136 * DEG;
const DIAL = { radius: 13.6, half: 2.3, from: FRONT - SPAN / 2, inner: 9.4, outer: 17.8, over: 6 * DEG } as const;

/** The notes on the dial: one octave of the scale every sound here is in (contract/sound.ts), D4 to D5. */
const DEGREES = [10, 11, 12, 13, 14, 15] as const;
const NAMES = ['D', 'E', 'F#', 'A', 'B', 'D'] as const;
const NOTES = DEGREES.length;
const HZ = DEGREES.map((degree) => degreeToHz(degree));
/** Each note in semitones above the lowest, and as the pitch the carrier is steered to. */
const SEMIS = HZ.map((hz) => 12 * Math.log2(hz / HZ[0]));
const CARRIER = HZ.map((hz) => tunerTone(hz));
/** The dial's two ends, in the same semitones: a tone and a half to spare below the first note and above the last. */
const LOW = -1.5;
const HIGH = SEMIS[NOTES - 1] + 1.5;

/** Notes in the call sign of a run's first, second and every later station. */
const LENGTHS = [3, 4, 5] as const;
/** Seconds the signal holds while one note is looked for, by station of the run; the last for every one after. */
const PATIENCE = [45, 26, 16, 12] as const;
/** A note is locked within this many semitones of it (1.3 m of the dial either way), held for this long. */
const LOCK = 0.6;
const HOLD = 1;
/** "Still": slower than this, m/s. A rover creeping to its place is not yet there. */
const STILL = 0.8;
/** Within this many semitones the station pulls the set in: the beat falls away faster than the pitch alone would let it. */
const PULL = 1;
/** Hertz between the two tones on the note itself: a slow swell. At nothing at all the two could stand still against each other, and cancel. */
const REST_BEAT = 0.35;
/** Seconds of quiet after a note is locked, before the next is called. */
const PAUSE = 0.8;
/** The call sign played back: seconds before its first note, between two notes, and after the last before the next station calls. */
const JINGLE = { lead: 0.7, step: 0.26, tail: 1.5 } as const;
/** A flash of a bar and its column fades at this rate, a second. */
const FADE = 1.3;
/** The run is over when the rover is this far from the deck's middle, metres. */
const LEAVE = RADIO.radius + 10;
/** "Again", where a run ended: how long it is offered and how near the rover has to be to the prompt that rides with it. */
const AGAIN = { seconds: 25, radius: 4.5 } as const;
/** Reasons a run ends with which the rover has left: no retry is offered then. */
const LEAVING: readonly string[] = ['Fast travel', 'Left for another world', 'Boarded the rocket', 'Left the listening deck', 'Fell off another deck'];
/** Metres between the middles of two of the playlist's boards. */
const SPACING = 3.1;

/** The lights: a bar for each note, the needle, and the ring round the rover in segments. */
const NEEDLE = NOTES;
const RING = NOTES + 1;
const SEGMENTS = 24;
const RING_RADIUS = 2.7;
/** Columns of light: one over each note, and one for the board that has news. */
const NEWS = NOTES;

type Mode = 'idle' | 'countdown' | 'seek' | 'pause' | 'jingle';

/** Scene coordinates of the point `r` metres from the deck's middle on bearing `b`. */
function polar(r: number, b: number): { x: number; z: number } {
  return { x: RADIO.x + Math.sin(b) * r, z: RADIO.z - Math.cos(b) * r };
}

/** The bearing at which the dial reads `semi` semitones above its lowest note. */
function bearingOf(semi: number): number {
  return DIAL.from + ((semi - LOW) / (HIGH - LOW)) * SPAN;
}

/** The heading of a rover that drives up the dial (clockwise) at bearing `b`. */
function upDial(b: number): number {
  return Math.atan2(-Math.cos(b), -Math.sin(b));
}

/** Where a run starts: at the low end of the dial, facing up it. */
const MARK = { ...polar(DIAL.radius, DIAL.from + 0.045), heading: upDial(DIAL.from + 0.045) } as const;

/** The aerial: a braced mast with three crossarms and a loop, a bead of light on every tip. Front -Z. */
function makeAerial(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  const steel = '#4a5466';
  const H = 10.4;
  s.box(1.3, 0.14, 1.3, '#2a2f3a', { p: [0, 0.1, 0] });
  s.box(0.7, 0.5, 0.7, '#3d4658', { p: [0, 0.42, 0] });
  s.cyl(0.07, 0.15, H - 0.6, 6, steel, { p: [0, 0.6 + (H - 0.6) / 2, 0] });
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) s.beam([sx * 0.58, 0.17, sz * 0.58], [0, 3.4, 0], 0.07, 0.07, TONE.brass);
  // The loop, and over it the crossarms: shorter towards the top.
  s.torus(0.62, 0.035, 4, 12, TONE.brass, { p: [0, 4.3, 0] });
  for (const [y, half] of [[5.6, 1.7], [7.2, 1.3], [8.8, 0.9]] as const) {
    s.box(half * 2, 0.07, 0.07, TONE.canvas, { p: [0, y, 0] });
    for (const side of [-1, 1]) {
      s.box(0.07, 0.5, 0.07, TONE.suit, { p: [side * half, y, 0] });
      l.ball(0.07, 5, 3, '#ffffff', { p: [side * half, y + 0.32, 0] });
    }
  }
  l.ball(0.15, 6, 4, '#ffffff', { p: [0, H + 0.12, 0] });
  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.name = 'jupiter-aerial';
  group.add(painted(body), lit(glass, SIGNAL, 1.6));
  // From 3 cm up, like everything solid that stands on a deck.
  return asProp(group, 'jupiter-aerial', [{ shape: 'box', half: [0.5, 2, 0.5], at: [0, 2.03, 0] }], { owned: [body, glass] });
}

export interface RadioDebug {
  readonly mode: Mode;
  /** Stations tuned in so far (kept between visits), and how many the dial holds. */
  readonly tuned: number;
  readonly total: number;
  /** Stations tuned in this run. */
  readonly score: number;
  /** The call sign being tuned, as numbers of the notes (0 the lowest), and how many of them are locked. */
  readonly phrase: readonly number[];
  readonly progress: number;
  /** Seconds the signal still holds, and seconds the rover has held still on the note. */
  readonly left: number;
  readonly held: number;
  /** The playlist stands (every station is tuned in). */
  readonly playlist: boolean;
  /** Where each note lies on the dial. */
  readonly notes: readonly { name: string; x: number; z: number }[];
  /** Where to stand, and which way to face, to lock the note being looked for; null while none is. */
  target(): { x: number; z: number; heading: number } | null;
  start(): void;
  /** For checks: forget every station, and put the one board back where the playlist stood. */
  reset(): void;
}

export async function createRadio(ctx: GameContext, opts: PlaceOptions): Promise<System & { debug: RadioDebug }> {
  const found = ctx.activities.defs.find((candidate) => candidate.id === ACTIVITY);
  if (!found) throw new Error(`[zemanister] ${ACTIVITY} is not in the world's data`);
  const def: ActivityDef = found;
  const still = ctx.reducedMotion;
  const detail = ctx.quality.settings.detail;
  const props = createPropSet(ctx, 'jupiter-radio');

  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;

  /* --------------------------------------------------------- the stations */
  // The owner's tracks, as the content has them. A list they have not written yet is shown as
  // one: the word leads every kicker and tags every board.
  const section = ctx.content.college.tracks;
  const stations = radioStations(ctx.content);
  const total = stations.length;
  const placeholder = section.placeholder;
  const marked = (kicker: string): string => (placeholder ? `${PLACEHOLDER_LABEL} · ${kicker}` : kicker);
  const trackCards: CardData[] = stations.map((track, index) => ({
    kicker: marked(`Station ${index + 1} of ${total}`),
    title: track.title,
    body: track.by,
    ...(track.link ? { links: [{ label: track.link.label, href: track.link.href }] } : {}),
    accent: SIGNAL,
  }));
  /** Which stations are tuned in (kept between visits), and how many that is. The next to be found is the first that is not. */
  const isTuned = stationsTuned(ctx.content);
  let tuned = isTuned.filter(Boolean).length;
  /** Stations tuned in again since the list was complete: which board the next one lights. */
  let retuned = 0;
  /** The track the board shows: the one tuned in last, or -1 before the first. */
  let latest = isTuned.lastIndexOf(true);

  /* ------------------------------------------------------------ the paint */
  // Drawn only: the deck's own slab is what is driven on.
  const paint = new Sculpt();
  paint.push({ p: [RADIO.x, 0, RADIO.z] });
  // The lane's two rails, in short pieces so that they are round at every level of detail.
  // (The sculptor's angles run from east towards north; these bearings from north towards east.)
  const pieces = 17;
  for (let i = 0; i < pieces; i++) {
    const a = DIAL.from + (SPAN * i) / pieces;
    const b = DIAL.from + (SPAN * (i + 1)) / pieces;
    for (const r of [DIAL.radius - DIAL.half, DIAL.radius + DIAL.half]) paint.sector(r - 0.07, r + 0.07, Math.PI / 2 - b, Math.PI / 2 - a, TONE.markPale, 0);
  }
  const radial = (b: number, r: number, wide: number, long: number, tone: string): void => {
    paint.box(wide, 0.004, long, tone, { p: [Math.sin(b) * r, 0, -Math.cos(b) * r], r: [0, -b, 0] });
  };
  // A tick for every semitone along the inner rail, a dark seat under each note's bar, a stop at both ends.
  for (let semi = Math.ceil(LOW); semi <= Math.floor(HIGH); semi++) radial(bearingOf(semi), DIAL.radius - DIAL.half + 0.45, 0.1, 0.9, TONE.mark);
  for (let i = 0; i < NOTES; i++) radial(bearingOf(SEMIS[i]), DIAL.radius, 0.62, DIAL.half * 2 - 0.2, '#2a2f3a');
  for (const b of [DIAL.from, DIAL.from + SPAN]) radial(b, DIAL.radius, 0.22, DIAL.half * 2 + 0.5, TONE.mark);
  // A faint ring between the pads and the boards: the middle of the deck reads as a room.
  paint.sector(8.55, 8.65, 0, TAU, '#6f7f9c', 0);
  paint.pop();
  // A ring round the mark.
  paint.push({ p: [MARK.x, 0, MARK.z] });
  paint.sector(1.55, 1.75, 0, TAU, TONE.markPale, 0);
  paint.pop();
  await opts.breath();
  const paintGeometry = paint.build();
  // The kit's paint, pulled towards the eye as the port's and the stomp's markings are, or it
  // would flicker against the slab it lies on.
  const paintFlat = paintMaterial().clone();
  paintFlat.polygonOffset = true;
  paintFlat.polygonOffsetFactor = -3;
  paintFlat.polygonOffsetUnits = -6;
  const markings = new THREE.Mesh(paintGeometry, paintFlat);
  markings.name = 'jupiter-radio-dial';
  markings.position.y = 0.016;
  markings.receiveShadow = true;
  props.group.add(markings);
  await opts.breath();

  /** Where each note lies: its bearing, and the middle of its bar. */
  const noteAt = SEMIS.map((semi, i) => {
    const bearing = bearingOf(semi);
    return { name: NAMES[i], bearing, ...polar(DIAL.radius, bearing) };
  });

  // The name across the way in, and each note's letter inside the rail, read by whoever drives up the dial.
  const lettering = makeGroundText(TONE.markPale, { lift: 0.03, name: 'jupiter-radio-lettering' });
  const sign = polar(18.1, FRONT);
  lettering.add('STORM RADIO', { x: sign.x, z: sign.z, heading: headingTo(sign.x, sign.z, RADIO.x, RADIO.z), length: 1.2 });
  for (const note of noteAt) {
    const at = polar(DIAL.radius - DIAL.half - 1, note.bearing);
    lettering.add(note.name, { x: at.x, z: at.z, heading: upDial(note.bearing), length: 0.9 });
  }
  lettering.build(props.group);
  await opts.breath();

  /* ----------------------------------------------------------- the lights */
  // One instanced mesh of bars for every light that lies on the deck and one of columns, drawn
  // with the kit's glow and its additive light (programs the world has compiled already).
  // Nothing here allocates once it is built.
  const barGeometry = new Sculpt().box(1, 1, 1, '#ffffff').build();
  const column = new Sculpt();
  column.cyl(1, 1, 1, 12, '#ffffff', { p: [0, 0.5, 0] }, true);
  column.fade((_x, y) => (1 - y) * (1 - y));
  const columnGeometry = column.build();
  const lightMaterial = glow('#ffffff', 1).clone();
  lightMaterial.polygonOffset = true;
  lightMaterial.polygonOffsetFactor = -4;
  lightMaterial.polygonOffsetUnits = -8;
  const columnMaterial = holo('#ffffff', 0.34).clone();
  columnMaterial.vertexColors = true;
  const lights = new THREE.InstancedMesh(barGeometry, lightMaterial, RING + SEGMENTS);
  lights.name = 'jupiter-radio-lights';
  const columns = new THREE.InstancedMesh(columnGeometry, columnMaterial, NEWS + 1);
  columns.name = 'jupiter-radio-columns';
  // The needle and the ring go where the rover goes: bounds worked out once would be wrong the next second.
  lights.frustumCulled = columns.frustumCulled = false;
  props.group.add(lights, columns);

  const matrix = new THREE.Matrix4();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  const cool = new THREE.Color(SIGNAL);
  const hot = new THREE.Color(HOT);
  /** A bar lying on the deck at (x, z), its length across bearing `b` (along the radius there). */
  const setBar = (index: number, x: number, z: number, b: number, wide: number, long: number, high: number): void => {
    quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -b);
    lights.setMatrixAt(index, matrix.compose(position.set(x, 0.03 + high / 2, z), quaternion, scale.set(wide, high, long)));
  };
  for (let i = 0; i < RING + SEGMENTS; i++) {
    lights.setMatrixAt(i, zero);
    lights.setColorAt(i, cool);
  }
  for (let i = 0; i <= NEWS; i++) {
    columns.setMatrixAt(i, zero);
    columns.setColorAt(i, cool);
  }
  for (let i = 0; i < NOTES; i++) setBar(i, noteAt[i].x, noteAt[i].z, noteAt[i].bearing, 0.36, DIAL.half * 2 - 0.4, 0.05);
  /** The ring's segments: where each lies from the rover, and the turn that lays it along the ring. */
  const ringX = new Float32Array(SEGMENTS);
  const ringZ = new Float32Array(SEGMENTS);
  const ringTurn: THREE.Quaternion[] = [];
  for (let k = 0; k < SEGMENTS; k++) {
    const a = (k / SEGMENTS) * TAU;
    ringX[k] = Math.sin(a) * RING_RADIUS;
    ringZ[k] = -Math.cos(a) * RING_RADIUS;
    ringTurn.push(new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -a));
  }
  await opts.breath();

  /* ------------------------------------------------- the aerial and the folk */
  const keepOff = deckKeepOff(ctx, opts.fence);
  const aerialAt = polar(15.6, BACK);
  props.place(makeAerial(), { x: aerialAt.x, z: aerialAt.z, heading: headingTo(aerialAt.x, aerialAt.z, RADIO.x, RADIO.z) });
  keepOff.claim(aerialAt.x, aerialAt.z, 1.3);
  // Nobody stands on the dial, on the pads, in the middle, or in a planter.
  for (let b = DIAL.from - 0.1; b <= DIAL.from + SPAN + 0.1; b += 0.16) {
    const at = polar(DIAL.radius, b);
    keepOff.claim(at.x, at.z, DIAL.half + 0.6);
  }
  keepOff.claim(RADIO.x, RADIO.z, 8.6);
  for (const planter of planterSpots()) if (planter.deck === 'radio-deck') keepOff.claim(planter.x, planter.z, PLANTER.halfLength + 0.3);
  await opts.breath();

  /* ------------------------------------------------------------ the cards */
  const marks = def.medals ? (def.medals.map((mark) => formatResult(def, mark)) as [string, string, string]) : null;
  const factsFor = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(ACTIVITY);
    const facts = [{ label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (marks) facts.push({ label: 'Gold', value: marks[0] }, { label: 'Silver', value: marks[1] }, { label: 'Bronze', value: marks[2] });
    if (total > 0) facts.push({ label: 'Tuned in', value: `${tuned} of ${total}` });
    return facts;
  };
  const card: CardData = {
    kicker: 'Stormwatch Deck · Listening deck',
    title: def.title,
    body: 'A station calls on one note at a time. Drive along the dial: your own tone slides with you, and near the note the two beat against each other, slower the closer you are. Hold still where the beat comes to rest to lock it. With the sound off, the ring of light round the rover beats and closes the same way.',
    facts: factsFor(),
    tags: ['Score', 'By ear', 'Or by eye'],
    accent: SIGNAL,
  };
  const introCard: CardData = {
    kicker: 'Storm radio',
    title: 'Nothing tuned in yet',
    body:
      total === 0
        ? 'Tune the dial to hear what the storm lets through.'
        : `${total === 1 ? 'One station is' : `${total} stations are`} out there in the storm. Tune the dial to bring ${total === 1 ? 'it' : 'them'} in.`,
    accent: SIGNAL,
  };
  /** The call sign as far as it is locked: 'D F# – ', each letter followed by a space. */
  let callSign = '';
  /** The board shows the call sign in the making (from its first locked note until the station is tuned in), not the last track. */
  let showSign = false;
  const signCard: CardData = { kicker: 'On the air', title: '', body: 'Hold still where the two tones stop beating to lock the next note.', accent: SIGNAL };

  /* ------------------------------------------------------------ the board */
  // One board until every station is tuned in: it stands where the playlist's title will,
  // across the deck from the way in, and shows the station tuned in last.
  const BOARD = { ...polar(10.5, BACK), width: 3.6, height: 1.9, middle: 2.2 } as const;
  const boardHeading = headingTo(BOARD.x, BOARD.z, RADIO.x, RADIO.z);
  const panel = makeTextPanel(latest >= 0 ? trackCards[latest] : introCard, {
    width: BOARD.width,
    height: BOARD.height,
    theme: 'dark',
    accent: SIGNAL,
    resolution: detail >= 0.9 ? 768 : 512,
    tag: placeholder ? PLACEHOLDER_LABEL : undefined,
    draft: placeholder,
  });
  const stand = new Sculpt();
  stand.box(1.1, 0.12, 0.6, '#2a2f3a', { p: [0, 0.09, 0.1] });
  stand.box(0.16, BOARD.middle - 0.9, 0.16, '#2a2f3a', { p: [0, (BOARD.middle - 0.9) / 2 + 0.15, 0.1] });
  stand.box(BOARD.width + 0.24, BOARD.height + 0.24, 0.1, '#3d4658', { p: [0, BOARD.middle, 0.06] });
  const standGeometry = stand.build();
  const boardGroup = new THREE.Group();
  boardGroup.name = 'jupiter-radio-board';
  panel.object.position.set(0, BOARD.middle, 0);
  boardGroup.add(painted(standGeometry), panel.object);
  boardGroup.position.set(BOARD.x, 0, BOARD.z);
  boardGroup.rotation.y = boardHeading;
  props.group.add(boardGroup);
  const boardPadAt = polar(7.6, BACK);
  const boardPad = makeBeaconPad({ radius: 1.4, color: SIGNAL, marker: false, focusGlow: 0.5 });
  props.place(boardPad, { x: boardPadAt.x, z: boardPadAt.z }, { collide: false });
  // Out of sight until `showBoard` says otherwise: where the playlist stands, it never shows.
  boardGroup.visible = boardPad.object.visible = false;
  // Its own interactable, kept by this file: what Use does there changes with what the board shows.
  const boardItem: Interactable = {
    id: 'jupiter:radio-board',
    position: new THREE.Vector3(boardPadAt.x, 0, boardPadAt.z),
    radius: 2.6,
    prompt: '',
    card: introCard,
    onFocus: () => boardPad.setActive(true),
    onBlur: () => boardPad.setActive(false),
  };
  let boardCollider: ReturnType<GameContext['physics']['addStaticBox']> | null = null;
  let boardOn = false;
  const showBoard = (on: boolean): void => {
    if (on === boardOn) return;
    boardOn = on;
    boardGroup.visible = on;
    boardPad.object.visible = on;
    if (on) {
      // From 3 cm up, like everything solid that stands on a deck.
      boardCollider = ctx.physics.addStaticBox({ x: BOARD.x, y: 1.68, z: BOARD.z }, { x: BOARD.width / 2 + 0.12, y: 1.65, z: 0.14 }, boardHeading);
      ctx.interactions.add(boardItem);
    } else {
      if (boardCollider) ctx.physics.removeStatic(boardCollider);
      boardCollider = null;
      ctx.interactions.remove(boardItem.id);
      boardPad.setActive(false);
    }
  };
  let boardDirty = false;
  /**
   * Bring what Use does at the board's pad in line with what the board shows: the link of the
   * track tuned in last, or, where there is none to follow, a run.
   */
  const syncBoard = (): void => {
    const link = latest >= 0 ? stations[latest].link : undefined;
    boardItem.card = latest >= 0 ? trackCards[latest] : introCard;
    boardItem.href = link?.href;
    boardItem.prompt = link ? link.label : tuned < total ? 'Tune in the next station' : 'Tune the storm radio';
    boardItem.onActivate = link ? undefined : startRun;
  };
  /** Print the board again. Not where the playlist stands in its place. */
  const printBoard = (): void => {
    syncBoard();
    if (boardOn) panel.setCard(showSign ? signCard : latest >= 0 ? trackCards[latest] : introCard);
  };
  syncBoard();
  keepOff.claim(BOARD.x, BOARD.z, 2.4);
  await opts.breath();

  /* --------------------------------------------------------- the playlist */
  let playlist: CardBoards | null = null;
  const standPlaylist = (): void => {
    if (playlist || total === 0) return;
    const title: CardData = {
      kicker: marked('Storm radio'),
      title: 'The playlist',
      body: `${total === 1 ? 'The one station' : `All ${total} stations`} on the dial, tuned in.`,
      accent: SIGNAL,
    };
    // Round the middle of the deck, across from the way in. Twelve boards still leave the
    // dial's two ends free: the arc is let grow, never the angle.
    playlist = makeCardBoards(ctx, [title, ...trackCards], {
      at: { x: RADIO.x, z: RADIO.z },
      heading: -BACK,
      layout: 'arc',
      radius: Math.max(9, ((total - 1) * SPACING) / 3.3),
      spacing: SPACING,
      accent: SIGNAL,
      id: 'jupiter:playlist',
      placeholder: placeholder ? PLACEHOLDER_LABEL : undefined,
      prompt: 'Open the written page',
    });
    showBoard(false);
    for (const spot of playlist.spots) keepOff.claim(spot.x, spot.z, 1.8);
  };
  const dropPlaylist = (): void => {
    playlist?.dispose();
    playlist = null;
  };
  if (total > 0 && tuned >= total) {
    standPlaylist();
  } else {
    showBoard(true);
  }
  await opts.breath();

  /* -------------------------------------------------------------- the run */
  let mode: Mode = 'idle';
  let holding = false;
  let score = 0;
  const phrase: number[] = [];
  let progress = 0;
  /** The notes of this call sign that are locked, one bit each: their bars stay lit. */
  let locked = 0;
  /** Seconds the signal still holds for this note, and what it started with. */
  let left = 0;
  let patience: number = PATIENCE[0];
  /** Seconds the rover has held still on the note. */
  let held = 0;
  /** Clock of a pause or of a call sign being played back, and how many of its notes have sounded. */
  let clock = 0;
  let sounded = 0;
  let cheered = false;
  /** The rover was put somewhere since the last step, by a recall after a fall. */
  let respawned = false;
  /** What the status line last said, as one number. */
  let said = -1;

  // Where the rover is on the dial, written by `locate`; what that sounds and looks like, by `tune`.
  let away = Infinity;
  let onDial = false;
  let bearing = DIAL.from;
  let semi = LOW;
  let offset = 0;
  let beat = 0;
  let dialHz = HZ[0];
  let near = 0;
  /** Where the visible beat is in its swing, 0 … 1. */
  let phase = 0;
  /** The dial as free play last read it: a note is plucked when the rover crosses it. */
  let lastSemi = Number.NaN;
  /** How bright each note's bar and column flash (and the board's column), and the ring after a lock. */
  const flash = new Float32Array(NEWS + 1);
  let ringFlash = 0;
  let lightsDirty = true;
  let needleOn = false;
  let ringOn = false;
  // Handed to the audio every frame: made once.
  const carrierOpts = { tone: 0 };
  const dialOpts = { tone: 0 };

  const locate = (x: number, z: number): void => {
    const dx = x - RADIO.x;
    const dz = z - RADIO.z;
    away = Math.hypot(dx, dz);
    const turn = Math.atan2(dx, -dz) - FRONT;
    const rel = Math.atan2(Math.sin(turn), Math.cos(turn));
    onDial = away >= DIAL.inner && away <= DIAL.outer && Math.abs(rel) <= SPAN / 2 + DIAL.over;
    const along = Math.min(1, Math.max(0, rel / SPAN + 0.5));
    bearing = DIAL.from + along * SPAN;
    semi = LOW + along * (HIGH - LOW);
  };

  /** How far the dial is from the note being looked for, and the two tones that makes. */
  const tune = (): void => {
    const note = phrase[progress];
    offset = semi - SEMIS[note];
    const size = Math.abs(offset);
    const carrier = HZ[note];
    if (size >= PULL) {
      beat = Math.abs(HZ[0] * 2 ** (semi / 12) - carrier);
    } else {
      // Pulled in: from what the pitch alone gives at the window's edge down to a slow swell on the note.
      const edge = Math.abs(carrier * 2 ** ((offset < 0 ? -PULL : PULL) / 12) - carrier);
      beat = REST_BEAT + (edge - REST_BEAT) * (size / PULL) ** 3;
    }
    dialHz = carrier + (offset < 0 ? -beat : beat);
    // Across the whole dial there is something to follow, and most of it near the note.
    near = (1 - Math.min(1, size / (HIGH - LOW))) ** 2.2;
  };

  const hold = (on: boolean): void => {
    const rover = roverOf();
    if (!rover) return;
    if (on) {
      rover.setHeld(true);
      holding = true;
    } else if (holding) {
      rover.setHeld(false);
      holding = false;
    }
  };

  /** Sound a note of the dial and light its bar: never one without the other. */
  const sound = (note: number, voice: 'chime' | 'pluck', volume: number, duration: number): void => {
    flash[note] = 1;
    lightsDirty = true;
    audio()?.tone(DEGREES[note], { voice, volume, duration });
  };

  const writeSign = (): void => {
    callSign = '';
    for (let i = 0; i < phrase.length; i++) callSign += i < progress ? `${NAMES[phrase[i]]} ` : '– ';
    signCard.kicker = `On the air · station ${score + 1} of this run`;
    signCard.title = callSign.trim().replaceAll(' ', ' · ');
  };

  const refreshFacts = (): void => {
    card.facts = factsFor();
  };

  /** The next station of the run calls. `avoid` is the note the rover stands on: never the first one asked for. */
  const beginStation = (avoid: number): void => {
    patience = PATIENCE[Math.min(score, PATIENCE.length - 1)];
    const length = LENGTHS[Math.min(score, LENGTHS.length - 1)];
    phrase.length = 0;
    let last = avoid;
    for (let i = 0; i < length; i++) {
      // Never the same note twice running: the rover has to move to find the next.
      let next = Math.floor(Math.random() * (last < 0 ? NOTES : NOTES - 1));
      if (last >= 0 && next >= last) next++;
      phrase.push(next);
      last = next;
    }
    progress = 0;
    locked = 0;
    held = 0;
    left = patience;
    phase = 0;
    said = -1;
    mode = 'seek';
    lightsDirty = true;
    writeSign();
  };

  /** A station is tuned in: the next track of the list, or, once the list is complete, one of them again. */
  const reveal = (): void => {
    if (total === 0) return;
    const next = isTuned.indexOf(false);
    if (next >= 0) {
      isTuned[next] = true;
      markStation(ctx.content, next);
      tuned++;
      latest = next;
      ctx.events.emit('ui:notice', { text: tuned === total ? `Station ${next + 1} tuned in. The playlist is complete` : `Station ${next + 1} tuned in: ${tuned} of ${total}` });
    } else {
      latest = retuned % total;
      retuned++;
    }
    refreshFacts();
    if (tuned >= total) standPlaylist();
    // A column of light where the news is: over that station's pad, or the board's.
    const spot = playlist ? playlist.spots[latest + 1]?.pad : boardPadAt;
    if (spot) {
      matrix.makeScale(1.1, 4.4, 1.1).setPosition(spot.x, 0.05, spot.z);
      columns.setMatrixAt(NEWS, matrix);
      flash[NEWS] = 1;
    }
    lightsDirty = true;
  };

  /** A note is locked. */
  const lock = (): void => {
    const note = phrase[progress];
    locked |= 1 << note;
    sound(note, 'chime', 0.9, 1.8);
    ringFlash = 1;
    progress++;
    held = 0;
    clock = 0;
    said = -1;
    writeSign();
    if (progress < phrase.length) {
      mode = 'pause';
      showSign = true;
      ctx.activities.setStatus(`Station ${score + 1} · ${callSign}· ${NAMES[note]} locked`);
    } else {
      score++;
      ctx.activities.setScore(score);
      mode = 'jingle';
      sounded = 0;
      cheered = false;
      showSign = false;
      reveal();
      ctx.activities.setStatus(`Station ${score} tuned in · ${callSign.trim()}`);
    }
    boardDirty = true;
  };

  /** The run is over by the rover's own doing: with what it has tuned in, if anything. */
  const stop = (reason: string): void => {
    if (score > 0) ctx.activities.finish(score);
    else ctx.activities.cancel(reason);
  };

  /** The line on the HUD while a note is looked for: written again only when it would read differently. */
  const say = (): void => {
    const state = !onDial ? 0 : held > 0 ? 3 : Math.abs(offset) <= LOCK ? 2 : 1;
    const bars = state === 1 ? Math.round(near * 5) : 0;
    const seconds = left <= 10 ? Math.max(0, Math.ceil(left)) : 0;
    const key = state * 1000 + bars * 100 + seconds;
    if (key === said) return;
    said = key;
    const tail = state === 0 ? 'drive onto the dial' : state === 3 ? 'locking' : state === 2 ? 'hold still' : `signal ${bars}/5`;
    ctx.activities.setStatus(`Station ${score + 1} · ${callSign}· ${tail}${seconds > 0 ? ` · ${seconds} s` : ''}`);
  };

  /** A run of ours is over, however it ended. */
  const endRun = (): void => {
    if (mode === 'idle') return;
    mode = 'idle';
    hold(false);
    held = 0;
    locked = 0;
    ringFlash = 0;
    lastSemi = Number.NaN;
    showSign = false;
    boardDirty = true;
    lightsDirty = true;
    startPad.setListed(true);
  };

  /** Everything a run starts from. */
  const arm = (): void => {
    mode = 'countdown';
    score = 0;
    phrase.length = 0;
    progress = 0;
    locked = 0;
    held = 0;
    respawned = false;
    showSign = false;
    callSign = '';
    boardDirty = true;
    lightsDirty = true;
    startPad.setListed(false);
  };

  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === ACTIVITY && run.phase === 'countdown';
  };

  /* --------------------------------------------------------------- again */
  // One key away from wherever a run ended on the deck: a prompt that rides with the rover
  // for a while, and stands back for whatever else it drives up to (as the stomp's does).
  const again: Interactable = { id: 'jupiter:radio-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Tune again', yields: true, onActivate: () => startRun() };
  let againFor = 0;
  let againListed = false;
  const listAgain = (on: boolean): void => {
    if (on === againListed) return;
    againListed = on;
    if (on) ctx.interactions.add(again);
    else ctx.interactions.remove(again.id);
  };
  const dropAgain = (): void => {
    againFor = 0;
    listAgain(false);
  };
  /** The rover stands within reach of something else to use. */
  const elsewhere = (x: number, z: number): boolean => {
    // Asked every frame while the offer rides: an indexed walk, so no iterator is made.
    const items = ctx.interactions.all;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item !== again && Math.hypot(item.position.x - x, item.position.z - z) <= item.radius) return true;
    }
    return false;
  };
  const offerAgain = (prompt: string): void => {
    const rover = roverOf();
    if (!rover || ctx.worlds.current.id !== WORLD) return;
    if (Math.hypot(rover.position.x - RADIO.x, rover.position.z - RADIO.z) > RADIO.radius + 2) return;
    again.prompt = prompt;
    again.position.copy(rover.position);
    againFor = AGAIN.seconds;
    listAgain(!elsewhere(rover.position.x, rover.position.z));
  };
  const followAgain = (dt: number): void => {
    if (againFor <= 0) return;
    const rover = roverOf();
    if (!rover) return;
    const p = rover.position;
    // It goes when its time is up or the rover has left the deck behind.
    if (againFor <= dt || Math.hypot(p.x - RADIO.x, p.z - RADIO.z) > LEAVE) {
      dropAgain();
      return;
    }
    againFor -= dt;
    again.position.copy(p);
    listAgain(!elsewhere(p.x, p.z));
  };

  function startRun(): void {
    const rover = roverOf();
    if (!rover || counting() || ctx.state.cinematic || ctx.flight?.busy) return;
    dropAgain();
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(ACTIVITY);
    rover.teleport(MARK.x, MARK.z, MARK.heading);
    hold(true);
    arm();
    ctx.activities.setStatus('Two tones. Drive up the dial until they stop beating');
  }

  /* ------------------------------------------------------------- the pads */
  // Just inside the way in: the first thing on the deck that a rover coming from the port reaches.
  const startAt = polar(6, FRONT);
  const startPad = props.beacon(
    { id: 'jupiter:radio-start', position: new THREE.Vector3(startAt.x, 0, startAt.z), radius: 3, prompt: 'Tune the storm radio', card, onFocus: refreshFacts, onActivate: startRun },
    { color: SIGNAL, radius: 1.8, focusGlow: 0.6 },
  );
  await opts.breath();

  // Two who listen: one by the aerial, one who looks at the storm the signal has to cross.
  const post = polar(15.6, BACK + 0.16);
  const crew = muster(ctx, opts.folk, {
    count: 2,
    center: [RADIO.x, RADIO.z],
    radius: RADIO.radius - 1.6,
    seed: 5521,
    keepOff,
    spots: [
      { ...post, kind: 'tend', faceAt: [aerialAt.x, aerialAt.z] },
      { ...polar(16.2, BACK - 0.7), kind: 'gaze', faceAt: [STORM.x, STORM.z] },
      { ...polar(16.2, BACK + 0.85), kind: 'rest', faceAt: [RADIO.x, RADIO.z] },
      { ...polar(16.4, FRONT + 1.5), kind: 'idle', faceAt: [RADIO.x, RADIO.z] },
      { ...polar(16.4, FRONT - 1.5), kind: 'gaze', faceAt: [STORM.x, STORM.z] },
    ],
    faceAt: [RADIO.x, RADIO.z],
  });

  /* --------------------------------------------------------------- events */
  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id === ACTIVITY) hold(false);
    }),
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== ACTIVITY) return;
      endRun();
      refreshFacts();
      offerAgain('Tune again');
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ACTIVITY) return;
      endRun();
      refreshFacts();
      if (!restart && !LEAVING.includes(reason)) offerAgain('Try again');
    }),
    // The best run goes with the records. The stations do not: what is tuned in is kept, as
    // the notes brought home from Saturn's rings are.
    ctx.events.on('activity:records', refreshFacts),
    // The reset key stops a run. A fall does not, if the rover is put back on this deck: at
    // this weight it is over in two seconds, and the signal faded meanwhile.
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (mode === 'idle') return;
      if (cause === 'reset') ctx.activities.cancel('Rover reset');
      else respawned = true;
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', dropAgain),
  ];

  /* --------------------------------------------------------------- lights */
  const drawNotes = (): void => {
    for (let i = 0; i < NOTES; i++) {
      const level = flash[i];
      const rest = (locked >> i) & 1 ? 1.35 : 0.55;
      lights.setColorAt(i, color.copy(cool).lerp(hot, level).multiplyScalar(rest + 1.7 * level));
      if (level > 0.02) {
        // With reduced motion the column does not grow and shrink: it only brightens and dims.
        matrix.makeScale(0.85, still ? 3.2 : 1 + 3.8 * level, 0.85).setPosition(noteAt[i].x, 0.05, noteAt[i].z);
        columns.setMatrixAt(i, matrix);
        columns.setColorAt(i, color.copy(cool).multiplyScalar(level));
      } else {
        columns.setMatrixAt(i, zero);
      }
    }
    if (flash[NEWS] > 0.02) columns.setColorAt(NEWS, color.copy(cool).multiplyScalar(flash[NEWS]));
    else columns.setMatrixAt(NEWS, zero);
    columns.instanceMatrix.needsUpdate = true;
    if (columns.instanceColor) columns.instanceColor.needsUpdate = true;
  };

  const debug: RadioDebug = {
    get mode() {
      return mode;
    },
    get tuned() {
      return tuned;
    },
    total,
    get score() {
      return score;
    },
    get phrase() {
      return phrase;
    },
    get progress() {
      return progress;
    },
    get left() {
      return left;
    },
    get held() {
      return held;
    },
    get playlist() {
      return playlist !== null;
    },
    notes: noteAt.map((note) => ({ name: note.name, x: note.x, z: note.z })),
    target() {
      if (mode !== 'seek') return null;
      const note = noteAt[phrase[progress]];
      return { x: note.x, z: note.z, heading: upDial(note.bearing) };
    },
    start: startRun,
    reset() {
      forgetStations();
      isTuned.fill(false);
      tuned = 0;
      retuned = 0;
      latest = -1;
      refreshFacts();
      dropPlaylist();
      showBoard(true);
      boardDirty = true;
    },
  };

  return {
    debug,

    fixedUpdate(dt) {
      const rover = roverOf();
      if (!rover) return;
      const moved = respawned;
      respawned = false;
      locate(rover.position.x, rover.position.z);
      const run = ctx.activities.current;
      if (!run || run.def.id !== ACTIVITY) {
        // Ended without telling us (should not happen: the events above cover it).
        if (mode !== 'idle') endRun();
        // Free play, while nothing at all is being played: a note is plucked as the rover rolls over it.
        if (run !== null || !onDial) {
          lastSemi = Number.NaN;
        } else if (Number.isNaN(lastSemi)) {
          lastSemi = semi;
        } else if (Math.abs(semi - lastSemi) >= 0.02) {
          for (let i = 0; i < NOTES; i++) if ((lastSemi - SEMIS[i]) * (semi - SEMIS[i]) < 0) sound(i, 'pluck', 0.7, 0.9);
          lastSemi = semi;
        }
        return;
      }
      if (run.phase !== 'running') return;
      if (mode === 'idle' || mode === 'countdown') {
        // "GO": the first station calls. (A run that somebody else started is armed here.)
        if (mode === 'idle') arm();
        hold(false);
        beginStation(-1);
      }
      if (away > LEAVE) {
        stop(moved ? 'Fell off another deck' : 'Left the listening deck');
        return;
      }

      if (mode === 'seek') {
        tune();
        const v = rover.velocity;
        if (onDial && Math.abs(offset) <= LOCK && v.x * v.x + v.z * v.z < STILL * STILL) held += dt;
        else if (held > 0) held = Math.max(0, held - 2 * dt);
        if (held >= HOLD) {
          lock();
          return;
        }
        // The signal does not fade under a rover that is holding still on the note.
        if (held <= 0) left -= dt;
        if (left <= 0) {
          stop('Signal lost');
          return;
        }
        say();
        return;
      }

      clock += dt;
      if (mode === 'pause') {
        if (clock < PAUSE) return;
        mode = 'seek';
        left = patience;
        held = 0;
        phase = 0;
        return;
      }
      // The call sign played back, each note with its light, then the next station.
      while (sounded < phrase.length && clock >= JINGLE.lead + sounded * JINGLE.step) {
        sound(phrase[sounded], 'chime', 0.8, 1.4);
        sounded++;
      }
      const end = JINGLE.lead + phrase.length * JINGLE.step;
      if (!cheered && clock >= end + 0.1) {
        cheered = true;
        audio()?.play('score', { volume: 0.6 });
      }
      if (clock >= end + JINGLE.tail) beginStation(phrase[phrase.length - 1]);
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      crew?.update(dt, elapsed);
      playlist?.update(dt, elapsed);
      followAgain(dt);
      if (boardDirty) {
        boardDirty = false;
        printBoard();
      }
      const rover = roverOf();
      if (!rover) return;
      const p = rover.position;
      locate(p.x, p.z);
      const seeking = mode === 'seek';
      if (seeking) {
        tune();
        // The two tones. Off the dial the set is silent and the station calls on, a little further off.
        const out = audio();
        if (out) {
          carrierOpts.tone = CARRIER[phrase[progress]];
          out.loop('carrier', onDial ? 0.9 : 0.55, carrierOpts);
          if (onDial) {
            dialOpts.tone = tunerTone(dialHz);
            out.loop('dial', 0.9, dialOpts);
          }
        }
        phase = (phase + beat * dt) % 1;
      } else if ((mode === 'pause' || mode === 'jingle') && clock < 0.3) {
        // A note is locked: both tones are cut at once, so that the chime rings by itself. (Left
        // unfed they would hang on for a quarter of a second, still beating, under it.)
        const out = audio();
        if (out) {
          out.loop('carrier', 0, carrierOpts);
          out.loop('dial', 0, dialOpts);
        }
      }

      let dirty = lightsDirty;
      lightsDirty = false;
      for (let i = 0; i <= NEWS; i++) {
        if (flash[i] <= 0) continue;
        flash[i] = Math.max(0, flash[i] - dt * (i === NEWS ? 0.45 : FADE));
        dirty = true;
      }
      if (dirty) drawNotes();

      // The needle: where the rover is on the dial, and brighter the nearer the note.
      if (onDial) {
        setBar(NEEDLE, RADIO.x + Math.sin(bearing) * DIAL.radius, RADIO.z - Math.cos(bearing) * DIAL.radius, bearing, 0.16, DIAL.half * 2 + 0.5, 0.08);
        if (seeking) lights.setColorAt(NEEDLE, color.copy(cool).lerp(hot, near).multiplyScalar(1.1 + 1.1 * near));
        else lights.setColorAt(NEEDLE, color.copy(cool).multiplyScalar(1.3));
        needleOn = dirty = true;
      } else if (needleOn) {
        lights.setMatrixAt(NEEDLE, zero);
        needleOn = false;
        dirty = true;
      }

      // The ring round the rover: the beat, for the eye. Brighter the nearer the note, all along
      // the dial. It throbs only where the beat is slow: not at all at three a second and
      // faster (nothing here ever flickers), fully from one and a half down, which is roughly
      // the inner half of the ground a note is locked on. It closes while the rover holds still.
      if (ringFlash > 0) ringFlash = Math.max(0, ringFlash - dt * 2.2);
      if ((seeking && onDial) || ringFlash > 0) {
        const closed = seeking ? Math.ceil((held / HOLD) * SEGMENTS - 1e-6) : SEGMENTS;
        const depth = still ? 0 : 0.5 * Math.min(1, Math.max(0, (3 - beat) / 1.5));
        const open = seeking ? (0.6 + near) * (1 - depth * (0.5 - 0.5 * Math.cos(TAU * phase))) : 0;
        const shut = seeking ? 2 : 2 * ringFlash;
        for (let k = 0; k < SEGMENTS; k++) {
          lights.setMatrixAt(RING + k, matrix.compose(position.set(p.x + ringX[k], 0.05, p.z + ringZ[k]), ringTurn[k], scale.set(0.5, 0.04, 0.15)));
          if (k < closed) lights.setColorAt(RING + k, color.copy(hot).multiplyScalar(shut));
          else lights.setColorAt(RING + k, color.copy(cool).multiplyScalar(open));
        }
        ringOn = dirty = true;
      } else if (ringOn) {
        for (let k = 0; k < SEGMENTS; k++) lights.setMatrixAt(RING + k, zero);
        ringOn = false;
        dirty = true;
      }

      if (dirty) {
        lights.instanceMatrix.needsUpdate = true;
        if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
      }
    },

    dispose() {
      if (mode !== 'idle') ctx.activities.cancel('The deck closed');
      hold(false);
      dropAgain();
      for (const off of offs) off();
      crew?.dispose();
      dropPlaylist();
      showBoard(false);
      boardGroup.removeFromParent();
      panel.dispose();
      standGeometry.dispose();
      lettering.dispose();
      markings.removeFromParent();
      paintGeometry.dispose();
      paintFlat.dispose();
      lights.removeFromParent();
      columns.removeFromParent();
      lights.dispose();
      columns.dispose();
      barGeometry.dispose();
      columnGeometry.dispose();
      lightMaterial.dispose();
      columnMaterial.dispose();
      props.dispose();
    },
  };
}

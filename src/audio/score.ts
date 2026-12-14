/**
 * The SCORE: generated music under a world's bed. One object plays whatever world it is
 * handed, from that world's data (`WorldSoundDef.score`, contract/score.ts), on persistent
 * voices (score/voices.ts), composed bar by bar inside rules (score/compose.ts) and opened and
 * closed by what the visitor is doing (score/mood.ts).
 *
 * WORDS. In this folder `music` is the bus of the notes the VISITOR plays (`tone`), "the
 * soundtrack" in older comments is the bed, and an activity has a `score` of its own. Here
 * "score" is this. The visitor's word for it is Music (the pause menu's control, 'music:set',
 * `?music=`).
 *
 * WHY. The bed is the world's stillness and stays what it is; the score is what answers the
 * visitor. Held notes are always there; a steady drive brings a bass, a fast one a moving
 * figure, a fast cruise a second melody that walks along the world's own landing figure.
 *
 * RULES IT KEEPS.
 *  - NO MELODY, FIGURE OR RHYTHM OF ANY EXISTING WORK IS PLAYED: everything is drawn by rule
 *    (score/compose.ts), and a world's data has no field that could hold a sequence.
 *  - Nothing is ever signalled by the score alone: every cue it follows is on screen already.
 *  - It never reads the clock: `now` is handed in, so the same code renders on an
 *    OfflineAudioContext (`renderScore`).
 *  - It cannot leave anything running. There are no note-offs (every note dies away by
 *    itself); a pause, a mute and a hidden tab are the audio's own paths (`silence`); and the
 *    DEAD-MAN: every eighth control tick its level is set again with a fade to nothing two
 *    seconds on (`AudioGraph.setScoreLevel`), so unfed for two seconds the whole bus fades by
 *    itself. Not on every tick: a still world schedules nothing here.
 *  - THE GRID is the audio clock's. Every tick the steps that fall within the next quarter of
 *    a second are placed, eight at the most; a step nearer than 20 ms (or past) is passed over
 *    and counted (`late`), never bunched up: after a hitch the music is a beat short, not a
 *    burst. The grid RESTARTS (step 0 a twentieth of a second on, a fresh bar, nothing counted
 *    late) on `downbeat` (a resume, the sound's return, GO, a lift-off) and whenever it has
 *    fallen more than a bar behind: the audio clock runs on through a pause and the
 *    scheduler does not, and ten minutes in the page view must not be worked off step by step.
 *  - Built when first needed (the pipes when the hold is first let sound, a sequenced voice at
 *    its first note) and released when unused: a sequenced voice twenty seconds after its last
 *    note, everything three seconds after the music is switched off.
 *  - No allocation after a voice is built; a value is sent only when it moved.
 *  - The pipes under degree 10 double the bed's own low notes: they change only when the bed's
 *    chord has (`setWorld`'s `low`, `settleLow`), never one world's low pipes over another's bed.
 *  - Reduced motion narrows the stereo (score/voices.ts) and changes nothing else.
 *
 * WHAT HEARS WHAT. The pipes re-voice one at a time, 0.7 s apart, when the bass moves to
 * another station, and one upper pipe drifts a scale step every so often, keeping clear of
 * the pad's voices (`taken`) and never more than two degrees from its place in the station's
 * voicing (on a world with one station nothing else would bring it home); the pad keeps clear
 * of the low pipes in turn (`lowPipes`). The second melody takes the turn from the bells:
 * while its stem is open the bells are rested ahead (`restBells`) and its phrases begin once
 * the last bell is past its body (`quietAt`).
 *
 * Reckoned, not driven: nobody has heard any of it.
 *
 * DEBUG: `window.__zemanister.systems.audio.debug.score` reads `snapshot` and `mood` here and
 * calls `pin`, `seed`, `stall` and `only`; its `render` is `renderScore`.
 */
import type { WorldId } from '../types';
import { AudioGraph } from './graph';
import { createComposer, goHome, planBar, reseed, REST, STEM_SILENT, type Bar, type ComposeState } from './score/compose';
import { createInputs, createMood, goMood, stepMood, TUNER_NONE, type Mood, type MoodInputs } from './score/mood';
import { MAX_PIPES, MUDDY, type ResolvedHold, type ResolvedScore, type ResolvedVoice } from './score/resolve';
import { HoldVoices, LEVEL, MonoVoice, type Tally } from './score/voices';
import { clamp, degreeToHz, rand, smoothstep } from './shared';

/** How far ahead of the clock steps are placed: the longest control step (audio.ts). */
const LOOKAHEAD = 0.25;
/** Steps placed in one tick at the most. */
const MOST_STEPS = 8;
/** A step nearer than this is passed over. */
const LATE = 0.02;
/** A grid that starts again has its first step this far on. */
const START_IN = 0.05;
/** The dead-man is re-armed on every this-many-th tick: about four times a second. */
const ARM_EVERY = 8;
/** A sequenced voice is released this long after its last note; everything this long after the music is switched off. */
const MONO_IDLE = 20;
const OFF_IDLE = 3;
/** Pipes that change note together do so this far apart. */
const STAGGER = 0.7;
/** Seconds a hold takes to come in when it is built, where nothing says otherwise. */
const HOLD_RISE = 0.5;
/** Under this the hold is not let sound: pipes are not built for it. */
const HOLD_SILENT = 0.001;
/** A bass that opens in the middle of a bar starts the bar again from this stem on. */
const ENTRY = 0.05;
/** From this stem on the second melody has the turn, and the bells are rested this far ahead at the least. */
const LEAD_TURN = 0.1;
const BELLS_AHEAD = 4;
/** Seconds the rhythm takes to come back after a fanfare, and everything after an arrival. */
const REST_RISE = 0.5;
const ARRIVAL_RISE = 4;
/** What the pedal of a hold that swells in stops keeps at rest: a third of itself. It never closes. */
const PEDAL_REST = 0.32;
/** A fed tuning tone closes every pipe from this degree up (the dial is the octave from D4). */
const TUNER_FROM = 9;
/**
 * Where the hold swells in stops, a fed tuning tone closes a pipe that has a rank within this
 * many hertz of it. Nearer than that the two beat at a rate the tuning games are read by (the
 * dock's dial beats against its carrier at up to 14 Hz, the orbit's at up to 6:
 * worlds/blackhole/pack/dock/plan.ts TONES, pack/orbit/plan.ts ORBIT.beat), and the visitor
 * would be tuning to the organ; further off there is no beat to mistake. The dock's carrier
 * stands on D4 and its dial up to 14 Hz over it: the D3 pipe goes (its octave stop IS D4) and
 * the E4 pipe, 22 Hz clear of the dial at its highest, stays. By the scale's nearest note and
 * a step either side of it, which is how this was first reckoned, the E4 went too and the
 * organ stood on its two low pipes through the whole docking. Reckoned, heard by nobody.
 */
const TUNER_REACH = 16;
/** The highest degree a pipe may drift to. */
const HIGHEST = 30;
/** A drifting pipe stays within this many degrees of its place in the station's voicing: on a world with one station nothing else brings it home. */
const DRIFT_REACH = 2;
/** How hard the notes after a bar's first are struck: the bass, and the figure off the beat. */
const PULSE_SOFT = 0.85;
const ARP_SOFT = 0.8;
/** The control tick an offline render steps by. */
const RENDER_TICK = 1 / 30;

/** The four stems, in the order they are indexed here. */
export type StemName = 'hold' | 'pulse' | 'arp' | 'lead';
const STEMS: readonly StemName[] = ['hold', 'pulse', 'arp', 'lead'];

const NO_DEGREES: readonly number[] = [];

/** What the debug object shows of the score: filled again at the end of every tick. */
export interface ScoreSnapshot {
  /** Its nodes exist. */
  built: boolean;
  world: WorldId | 'none';
  bpm: number;
  bar: number;
  step: number;
  /** The bass's offset from the root. */
  station: number;
  /** The gain of the pipes as last sent. */
  holdGain: number;
  /** Degree and level of every pipe (0 … 1: how far it is open). */
  pipes: { degree: number; level: number }[];
  /** The widest pan of a pipe and the widest step of a sequenced voice, as in force. */
  pans: { hold: number; swing: number };
  /** Oscillators running, by stem, and their sum. */
  voices: { hold: number; pulse: number; arp: number; lead: number };
  sources: number;
  /** Notes placed since it was built. */
  notes: { pulse: number; arp: number; lead: number };
  /** Steps passed over for being late; restarts of the grid; bars that had to stand although they repeat; times the melody took the turn from the bells. */
  late: number;
  restarts: number;
  repeats: number;
  rested: number;
  /** Audio-clock times: the last note placed, the next step. */
  lastNoteAt: number;
  nextStepAt: number;
  /** Calls made to AudioParams since it was built. */
  sent: number;
}

/** A sequenced voice of a world that was left: it rings out, then goes. */
interface Retired {
  voice: MonoVoice;
  stem: number;
  until: number;
}

/** Pipes of a hold another hold has taken over from: they fade, then go. */
interface Leaving {
  voices: HoldVoices;
  until: number;
}

/** Two holds are built alike: the pipes can move from one world's notes to the other's. */
function alike(a: ResolvedHold, b: ResolvedHold): boolean {
  return a.kind === b.kind && a.ranks.length === b.ranks.length && a.voicings[0].length === b.voicings[0].length;
}

export class Score {
  /** The energy, the gates, the stems and the room, as the last tick left them. */
  readonly mood: Mood = createMood();
  readonly snapshot: ScoreSnapshot = {
    built: false,
    world: 'none',
    bpm: 0,
    bar: 0,
    step: 0,
    station: 0,
    holdGain: 0,
    pipes: [],
    pans: { hold: 0, swing: 0 },
    voices: { hold: 0, pulse: 0, arp: 0, lead: 0 },
    sources: 0,
    notes: { pulse: 0, arp: 0, lead: 0 },
    late: 0,
    restarts: 0,
    repeats: 0,
    rested: 0,
    lastNoteAt: 0,
    nextStepAt: 0,
    sent: 0,
  };

  private readonly tally: Tally = { sent: 0 };
  private readonly composer: ComposeState = createComposer((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
  private readonly pipePool = Array.from({ length: MAX_PIPES }, () => ({ degree: 0, level: 0 }));
  /** A pipe under degree 10 that waits, closed, for the bed's chord to change to its world's. */
  private readonly held = new Uint8Array(MAX_PIPES);
  /** The degrees of the pipes under degree 10: one array, filled again whenever it is asked for. */
  private readonly low: number[] = [];
  /** Each stem is let sound (the desk's solo and off). */
  private readonly sounding = [true, true, true, true];
  private readonly mono: (MonoVoice | null)[] = [null, null, null];
  private readonly retired: Retired[] = [];
  private readonly leaving: Leaving[] = [];

  private world: ResolvedScore | null = null;
  private inputs: MoodInputs = createInputs();
  private hold: HoldVoices | null = null;
  private holdRise = HOLD_RISE;
  private padHolds: readonly number[] = NO_DEGREES;
  /** The visitor's Music level as a gain; 0 is off. */
  private gain = 0;
  private offAt = -1;
  private armIn = 0;
  private stalled = false;

  private bar: Bar | null = null;
  private step = 0;
  private nextStepAt = 0;
  private restartDue = true;
  /** The station the pipes stand on (an index into the score's stations). */
  private station = 0;
  private lowWaiting = false;
  private nextDrift = 0;
  private restUntil = 0;
  private restAll = false;
  /** Audio-clock time before which the second melody waits: the visitor is playing, a place has chimed. */
  private leadFrom = 0;
  private bells = 0;
  /** The stems are sent at once on the next tick: the bar that starts on GO. */
  private quick = false;
  /** Notes placed between these two audio-clock times are counted (a render's onsets). */
  private countFrom = Infinity;
  private countTo = Infinity;
  private counted = 0;

  /**
   * @param offline It renders ahead of time: nothing is released and no pipe drifts, so that
   *   what is measured is what the data says.
   */
  constructor(
    private readonly graph: AudioGraph,
    private readonly reducedMotion: boolean,
    private readonly offline = false,
  ) {}

  /** What the pad and the engine bus are asked to keep, 0.5 … 1 each. */
  get room(): Readonly<{ pad: number; engine: number }> {
    return this.mood.room;
  }

  /** Seconds the bells should be rested ahead from now; 0 while the second melody is shut. */
  get restBells(): number {
    return this.bells;
  }

  /** The degrees of the pipes under degree 10, for the pad to keep a step clear of. The same array every call. */
  get lowPipes(): readonly number[] {
    const low = this.low;
    low.length = 0;
    const hold = this.hold;
    if (hold) {
      for (let i = 0; i < hold.count; i++) {
        if (hold.degrees[i] < MUDDY) low.push(hold.degrees[i]);
      }
    }
    return low;
  }

  /** The pad voices' degrees: a drifting pipe counts them as taken. The array is kept, not copied. */
  taken(degrees: readonly number[]): void {
    this.padHolds = degrees;
  }

  /** The visitor's Music level as a gain (score/store.ts MUSIC_GAIN); 0 switches it off. */
  setLevel(gain: number, now: number): void {
    if (gain === this.gain) return;
    const was = this.gain;
    this.gain = gain;
    this.tally.sent += this.graph.setScoreLevel(gain, now);
    this.armIn = ARM_EVERY;
    if (gain > 0) {
      this.offAt = -1;
      // Switched on: no tick stepped the mood while it was off, so its gates are set afresh, not eased.
      if (was <= 0) this.mood.fresh = true;
    } else {
      this.offAt = now;
      // What comes back later comes back on a fresh bar.
      this.restartDue = true;
      const mood = this.mood;
      mood.room.pad = 1;
      mood.room.engine = 1;
      mood.stems.hold = mood.stems.pulse = mood.stems.arp = mood.stems.lead = 0;
    }
  }

  /**
   * Play another world's score. The upper pipes move onto its stack one at a time (or, where
   * the two holds are built differently, the old pipes fade over about `seconds` and the new
   * come in); the sequenced voices of the world left ring out. With `snap` everything changes
   * at once: for a change nobody can hear (behind a curtain). With `low` false the pipes under
   * degree 10 wait for `settleLow`: the bed still holds the other world's chord.
   */
  setWorld(score: ResolvedScore, now: number, seconds: number, snap = false, low = true): void {
    if (score === this.world) {
      if (low) this.settleLow(now);
      return;
    }
    const first = this.world === null;
    this.world = score;
    this.lowWaiting = !low;
    this.held.fill(0);
    this.station = 0;
    goHome(this.composer, score);
    this.restartDue = true;
    for (let i = 0; i < this.mono.length; i++) this.retire(i, now, snap);

    const hold = this.hold;
    if (hold && alike(hold.hold, score.hold)) {
      hold.adopt(score.hold);
      const stack = score.hold.voicings[0];
      let moved = 0;
      for (let i = 0; i < hold.count; i++) {
        const from = hold.degrees[i];
        if (stack[i] === from) continue;
        // A low pipe, or one that is to become one, stays where it is until the bed has changed.
        if (!low && (from < MUDDY || stack[i] < MUDDY)) continue;
        hold.move(i, stack[i], snap ? now : now + moved++ * STAGGER, snap);
      }
    } else if (hold) {
      this.hold = null;
      this.snapshot.pipes.length = 0;
      if (snap) {
        hold.dispose();
      } else {
        hold.leave(now, seconds);
        this.leaving.push({ voices: hold, until: now + seconds + 1 });
      }
      this.holdRise = snap ? HOLD_RISE : seconds;
    } else if (!first) {
      this.holdRise = snap ? HOLD_RISE : seconds;
    }
  }

  /** The bed's chord is this world's now: the pipes under degree 10 take their notes. */
  settleLow(now: number): void {
    if (!this.lowWaiting) return;
    this.lowWaiting = false;
    this.held.fill(0);
    const hold = this.hold;
    const world = this.world;
    if (!hold || !world) return;
    const stack = world.hold.voicings[this.station] ?? world.hold.voicings[0];
    let moved = 0;
    for (let i = 0; i < hold.count; i++) {
      if (stack[i] !== hold.degrees[i]) hold.move(i, stack[i], now + moved++ * STAGGER, false);
    }
  }

  /** What the visitor is doing, as audio.ts fills it every tick. The object is kept and read in `update`. */
  steer(inputs: MoodInputs): void {
    this.inputs = inputs;
  }

  /** The grid starts again on the next tick, and the level is armed again with it (the dead-man has let go by then): a resume, the sound's return. */
  downbeat(): void {
    this.restartDue = true;
    this.armIn = 0;
  }

  /** GO of a run, a ship's lift-off: the bar starts again with the rhythm in at once, and the energy jumps. */
  go(): void {
    goMood(this.mood);
    this.restartDue = true;
    this.quick = true;
  }

  /**
   * Stand back for `seconds` from `now`: the rhythm alone (a fanfare: the bass goes home, the
   * pipes with it), or with `all` the held notes too (an arrival: the landing figure stands
   * alone). With `all`, pipes of a world just left that are still fading go at once (a
   * wormhole's exit has no curtain to have silenced them). `rise`: seconds it takes to come
   * back afterwards.
   */
  rest(now: number, seconds: number, all: boolean, rise?: number): void {
    if (all) for (const leaving of this.leaving) leaving.voices.leave(now, REST_RISE);
    const resting = now < this.restUntil;
    this.restUntil = Math.max(this.restUntil, now + seconds);
    this.restAll = all || (resting && this.restAll);
    this.mood.gates.rest = 0;
    this.mood.restRise = rise ?? (this.restAll ? ARRIVAL_RISE : REST_RISE);
    const world = this.world;
    if (!all && world && this.station !== 0) {
      goHome(this.composer, world);
      this.station = 0;
      if (this.hold) this.revoice(world, this.hold, now);
    }
  }

  /** The second melody waits at least `seconds` from `now`: the visitor is playing, a place has chimed. */
  holdLead(now: number, seconds: number): void {
    if (now + seconds > this.leadFrom) this.leadFrom = now + seconds;
  }

  /**
   * A quick trip's curtain. Falling, the gate is SET shut and everything is silenced at once:
   * the pause's duck has the world by then and no tick comes until the rover has been moved.
   * Lifting needs nothing here: the ticks open the gate again, or an arrival's rest takes over.
   */
  curtain(on: boolean, now: number): void {
    if (!on) return;
    this.mood.gates.curtain = 0;
    this.silence(now);
  }

  /**
   * Silent at once and nothing placed ahead sounds later; the grid starts again when it is next
   * fed, and the mood's gates are then set to what they find (no tick comes through a mute, a
   * hidden tab or a curtain: unmuted in a trip's open space, no rhythm is played first).
   */
  silence(now: number): void {
    for (const voice of this.mono) voice?.cut(now);
    for (const retired of this.retired) retired.voice.cut(now);
    this.hold?.cut(now);
    for (const leaving of this.leaving) leaving.voices.cut(now);
    this.restartDue = true;
    this.armIn = 0;
    this.mood.fresh = true;
  }

  /** Hold the energy by hand, 0 … 1; null: follow the game. */
  pin(energy: number | null): void {
    this.mood.pin = energy === null || Number.isNaN(energy) ? -1 : clamp(energy, 0, 1);
  }

  /** Restart the generator: the same seed draws the same bars. */
  seed(value: number): void {
    reseed(this.composer, value);
    this.restartDue = true;
  }

  /** Stop being fed, to see the dead-man work. */
  stall(on: boolean): void {
    this.stalled = on;
    if (!on) this.armIn = 0;
  }

  /** Let one stem alone sound, or (null) all of them again. */
  only(stem: StemName | null): void {
    for (let i = 0; i < STEMS.length; i++) this.sounding[i] = stem === null || STEMS[i] === stem;
  }

  /** Switch one stem off or on. */
  sound(stem: StemName, on: boolean): void {
    this.sounding[STEMS.indexOf(stem)] = on;
  }

  /** Count the notes placed from audio-clock time `from` up to `to` (a render's onsets); what was counted so far. */
  countNotes(from: number, to: number): number {
    const counted = this.counted;
    this.countFrom = from;
    this.countTo = to;
    this.counted = 0;
    return counted;
  }

  /**
   * One control tick at audio-clock time `now`, `dt` seconds after the last. `quietAt`: when
   * the bed's last bell is past its body (`Ambience.quietAt`). Nothing here throws: every
   * number it sends was resolved or clamped.
   */
  update(now: number, dt: number, quietAt: number): void {
    const world = this.world;
    if (!world || this.stalled) return;
    if (this.gain <= 0) {
      // Off: whatever was built is released a little later; the bus, its level and its sends remain.
      if (this.offAt >= 0 && now - this.offAt > OFF_IDLE) {
        this.offAt = -1;
        this.releaseAll();
      }
      this.bells = 0;
      this.fill(world);
      return;
    }
    const mood = this.mood;
    mood.resting = now < this.restUntil ? (this.restAll ? 2 : 1) : 0;
    stepMood(mood, this.inputs, world, dt, this.gain);

    if (--this.armIn <= 0) {
      this.armIn = ARM_EVERY;
      this.tally.sent += this.graph.setScoreLevel(this.gain, now);
    }

    this.steerHold(world, now);
    const quick = this.quick;
    this.quick = false;
    const stems = mood.stems;
    if (world.pulse) this.mono[0]?.steer(this.sounding[1] ? stems.pulse * world.pulse.level * LEVEL.pulse : 0, now, quick);
    if (world.arp) this.mono[1]?.steer(this.sounding[2] ? stems.arp * world.arp.level * LEVEL.arp : 0, now, quick);
    if (world.lead) this.mono[2]?.steer(this.sounding[3] ? stems.lead * world.lead.level * LEVEL.lead : 0, now, quick);

    this.runGrid(world, now, quietAt);

    // The second melody takes the turn from the bells: two bars or four seconds ahead, the longer.
    const turn = stems.lead >= LEAD_TURN && this.sounding[3];
    if (turn && this.bells === 0) this.snapshot.rested++;
    this.bells = turn ? Math.max(2 * world.steps * world.step, BELLS_AHEAD) : 0;

    if (!this.offline) this.release(now);
    this.fill(world);
  }

  dispose(): void {
    this.releaseAll();
    this.world = null;
  }

  /* ---------------------------------------------------------------- the pipes */

  private steerHold(world: ResolvedScore, now: number): void {
    const mood = this.mood;
    const spec = world.hold;
    let hold = this.hold;
    if (!hold) {
      // Nothing to hear yet (the start, an arrival, a curtain): the pipes are built when the hold is first let sound.
      if (mood.holdGate <= HOLD_SILENT) return;
      hold = this.hold = new HoldVoices(this.graph, spec, spec.voicings[this.station] ?? spec.voicings[0], this.reducedMotion, this.tally, now, this.holdRise);
      this.holdRise = HOLD_RISE;
      if (this.lowWaiting) {
        for (let i = 0; i < hold.count; i++) this.held[i] = hold.degrees[i] < MUDDY ? 1 : 0;
      }
      this.nextDrift = now + rand(spec.drift[0], spec.drift[1]);
      const pipes = this.snapshot.pipes;
      pipes.length = 0;
      for (let i = 0; i < hold.count; i++) pipes.push(this.pipePool[i]);
    }

    const way = mood.energy ** 1.5;
    // The gain goes from rest to full on the curve the low-pass opens on; where the hold swells in stops the pipes do it.
    const swell = spec.stops ? spec.full : spec.rest > 0 ? spec.rest * (spec.full / spec.rest) ** way : spec.full * way;
    const gain = this.sounding[0] ? swell * mood.holdGate : 0;
    hold.steerOut(gain, now);
    hold.steerCutoff(spec.cutoff[0] + (spec.cutoff[1] - spec.cutoff[0]) * way, now);
    this.snapshot.holdGain = gain;

    const gates = mood.gates;
    for (let i = 0; i < hold.count; i++) {
      let open = 1;
      const stop = spec.stops?.[i];
      if (stop) {
        open = smoothstep(stop[0], stop[1], mood.energy);
        if (i === 0) open = PEDAL_REST + (1 - PEDAL_REST) * open;
      }
      // A breath is the pedal alone.
      if (i > 0) open *= gates.breath;
      if (gates.tuner < 1 && this.beats(world, hold.degrees[i])) open *= gates.tuner;
      if (this.held[i] === 1) open = 0;
      hold.steerPipe(i, open, now);
    }

    if (!this.offline && now >= this.nextDrift) {
      this.nextDrift = now + rand(spec.drift[0], spec.drift[1]);
      this.drift(world, hold, now);
    }
  }

  /**
   * A pipe on `degree` could beat with a fed tuning tone. Where the hold swells in stops: one
   * of its ranks (its note, its octave stop, its twelfth: as many as the tier has) sounds
   * within TUNER_REACH hertz of a fed tone. Anywhere else: every pipe from degree 9 up (the
   * dial is one octave, and a held pipe inside it would falsify the game).
   */
  private beats(world: ResolvedScore, degree: number): boolean {
    if (!world.stops) return degree >= TUNER_FROM;
    const { dial, carrier } = this.inputs;
    const ranks = world.hold.ranks;
    const hz = degreeToHz(degree);
    for (let i = 0; i < ranks.length; i++) {
      const sounds = hz * ranks[i].ratio;
      if (dial !== TUNER_NONE && Math.abs(sounds - dial) <= TUNER_REACH) return true;
      if (carrier !== TUNER_NONE && Math.abs(sounds - carrier) <= TUNER_REACH) return true;
    }
    return false;
  }

  /**
   * One upper pipe steps to a free neighbouring degree and stays: the colour changes, no line
   * is played. Never further than DRIFT_REACH from its place in the station's voicing.
   */
  private drift(world: ResolvedScore, hold: HoldVoices, now: number): void {
    let upper = 0;
    for (let i = 0; i < hold.count; i++) {
      if (hold.degrees[i] >= MUDDY && this.held[i] === 0) upper++;
    }
    if (upper === 0) return;
    let pick = Math.floor(Math.random() * upper);
    for (let i = 0; i < hold.count; i++) {
      if (hold.degrees[i] < MUDDY || this.held[i] === 1) continue;
      if (pick-- > 0) continue;
      const from = hold.degrees[i];
      const home = (world.hold.voicings[this.station] ?? world.hold.voicings[0])[i];
      const first = Math.random() < 0.5 ? 1 : -1;
      const one = from + first;
      const other = from - first;
      if (Math.abs(one - home) <= DRIFT_REACH && this.free(hold, i, one)) hold.move(i, one, now, false);
      else if (Math.abs(other - home) <= DRIFT_REACH && this.free(hold, i, other)) hold.move(i, other, now, false);
      return;
    }
  }

  /** By the pad's own rule: no other pipe and no pad voice holds the note, nor sits a step from it down in the muddy register. */
  private free(hold: HoldVoices, index: number, candidate: number): boolean {
    if (candidate < MUDDY || candidate > HIGHEST) return false;
    for (let i = 0; i < hold.count; i++) {
      if (i === index) continue;
      const gap = Math.abs(hold.degrees[i] - candidate);
      if (gap === 0 || (gap === 1 && Math.min(hold.degrees[i], candidate) < MUDDY)) return false;
    }
    const taken = this.padHolds;
    for (let i = 0; i < taken.length; i++) {
      const gap = Math.abs(taken[i] - candidate);
      if (gap === 0 || (gap === 1 && Math.min(taken[i], candidate) < MUDDY)) return false;
    }
    return true;
  }

  /** The bass stands on another station: the upper pipes move, one at a time, onto that station's notes. */
  private revoice(world: ResolvedScore, hold: HoldVoices, at: number): void {
    const stack = world.hold.voicings[this.station] ?? world.hold.voicings[0];
    let moved = 0;
    for (let i = 0; i < hold.count; i++) {
      if (stack[i] < MUDDY || this.held[i] === 1 || stack[i] === hold.degrees[i]) continue;
      // (A low pipe that is waiting for the bed is not a pipe of this stack yet.)
      if (this.lowWaiting && hold.degrees[i] < MUDDY) continue;
      hold.move(i, stack[i], at + moved++ * STAGGER, false);
    }
  }

  /* ----------------------------------------------------------------- the grid */

  private runGrid(world: ResolvedScore, now: number, quietAt: number): void {
    if (this.restartDue || now - this.nextStepAt > world.steps * world.step) {
      this.restartDue = false;
      this.nextStepAt = now + START_IN;
      this.step = 0;
      this.snapshot.restarts++;
      // A note placed for the old grid must not bend one placed for the new.
      for (const voice of this.mono) voice?.clear(this.nextStepAt);
    }
    const stems = this.mood.stems;
    for (let placed = 0; placed < MOST_STEPS && this.nextStepAt < now + LOOKAHEAD; placed++) {
      const at = this.nextStepAt;
      // A bass that opens in the middle of a bar that was drawn without it comes in on a bar's first step.
      if (this.step !== 0 && this.bar && !this.bar.pulsed && world.pulse && this.sounding[1] && stems.pulse >= ENTRY) this.step = 0;
      if (this.step === 0 || !this.bar) {
        this.step = 0;
        const bar = planBar(
          this.composer,
          world,
          this.sounding[1] ? stems.pulse : 0,
          this.sounding[2] ? stems.arp : 0,
          this.sounding[3] ? stems.lead : 0,
          at >= quietAt && at >= this.leadFrom,
        );
        this.bar = bar;
        this.snapshot.bar++;
        this.snapshot.repeats = this.composer.repeats;
        if (bar.station !== this.station) {
          this.station = bar.station;
          if (this.hold) this.revoice(world, this.hold, at);
        }
      }
      const bar = this.bar;
      if (at < now + LATE) {
        this.snapshot.late++;
      } else {
        const step = this.step;
        if (world.pulse && stems.pulse >= STEM_SILENT) this.strike(0, world.pulse.voice, bar.pulse[step], at, step === 0 ? 1 : PULSE_SOFT, now);
        if (world.arp && stems.arp >= STEM_SILENT) this.strike(1, world.arp.voice, bar.arp[step], at, step % world.div === 0 ? 1 : ARP_SOFT, now);
        if (world.lead && stems.lead >= STEM_SILENT) this.strike(2, world.lead.voice, bar.lead[step], at, 1, now);
      }
      this.nextStepAt = at + world.step;
      this.step = (this.step + 1) % world.steps;
    }
  }

  /** One note of a sequenced voice; the voice is built at its first. */
  private strike(index: number, spec: ResolvedVoice, degree: number, at: number, velocity: number, now: number): void {
    if (degree === REST || !this.sounding[index + 1]) return;
    let voice = this.mono[index];
    if (!voice) {
      // Only the second melody feeds the reverb (it has the bells' turn).
      voice = this.mono[index] = new MonoVoice(this.graph, spec, this.reducedMotion, this.tally, index === 2);
      // Its stem starts from nothing: bring it to where the tick has the stem, at once.
      const world = this.world;
      const stems = this.mood.stems;
      if (world) {
        const level =
          index === 0 ? stems.pulse * (world.pulse?.level ?? 1) * LEVEL.pulse : index === 1 ? stems.arp * (world.arp?.level ?? 1) * LEVEL.arp : stems.lead * (world.lead?.level ?? 1) * LEVEL.lead;
        voice.steer(level, now, true);
      }
    }
    voice.note(at, degree, velocity);
    const notes = this.snapshot.notes;
    if (index === 0) notes.pulse++;
    else if (index === 1) notes.arp++;
    else notes.lead++;
    this.snapshot.lastNoteAt = at;
    if (at >= this.countFrom && at < this.countTo) this.counted++;
  }

  /* -------------------------------------------------------- building and going */

  /** A sequenced voice of the world that was left: no more notes; it rings out and is released. */
  private retire(index: number, now: number, snap: boolean): void {
    const voice = this.mono[index];
    if (!voice) return;
    this.mono[index] = null;
    if (snap || this.offline) {
      voice.dispose();
      return;
    }
    this.retired.push({ voice, stem: index, until: now + voice.voice.attack + 4 * voice.voice.decay + 0.5 });
  }

  private release(now: number): void {
    for (let i = 0; i < this.mono.length; i++) {
      const voice = this.mono[i];
      if (voice && now - voice.lastNote > MONO_IDLE) {
        voice.dispose();
        this.mono[i] = null;
      }
    }
    for (let i = this.retired.length - 1; i >= 0; i--) {
      if (now < this.retired[i].until) continue;
      this.retired[i].voice.dispose();
      this.retired.splice(i, 1);
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      if (now < this.leaving[i].until) continue;
      this.leaving[i].voices.dispose();
      this.leaving.splice(i, 1);
    }
  }

  private releaseAll(): void {
    for (let i = 0; i < this.mono.length; i++) {
      this.mono[i]?.dispose();
      this.mono[i] = null;
    }
    for (const retired of this.retired) retired.voice.dispose();
    this.retired.length = 0;
    for (const leaving of this.leaving) leaving.voices.dispose();
    this.leaving.length = 0;
    this.hold?.dispose();
    this.hold = null;
    this.holdRise = HOLD_RISE;
    this.snapshot.pipes.length = 0;
    this.snapshot.holdGain = 0;
  }

  /** The snapshot the debug object reads. */
  private fill(world: ResolvedScore): void {
    const snapshot = this.snapshot;
    const hold = this.hold;
    snapshot.world = world.world;
    snapshot.bpm = world.bpm;
    snapshot.step = this.step;
    snapshot.station = world.stations[this.station] ?? 0;
    snapshot.nextStepAt = this.nextStepAt;
    snapshot.sent = this.tally.sent;
    const voices = snapshot.voices;
    // (Counted loops: this runs on every tick.) What is fading out or ringing out still runs, and is counted.
    voices.hold = hold ? hold.oscillators : 0;
    for (let i = 0; i < this.leaving.length; i++) voices.hold += this.leaving[i].voices.oscillators;
    voices.pulse = this.mono[0]?.oscillators ?? 0;
    voices.arp = this.mono[1]?.oscillators ?? 0;
    voices.lead = this.mono[2]?.oscillators ?? 0;
    for (let i = 0; i < this.retired.length; i++) {
      const retired = this.retired[i];
      if (retired.stem === 0) voices.pulse += retired.voice.oscillators;
      else if (retired.stem === 1) voices.arp += retired.voice.oscillators;
      else voices.lead += retired.voice.oscillators;
    }
    snapshot.sources = voices.hold + voices.pulse + voices.arp + voices.lead;
    snapshot.built = snapshot.sources > 0;
    snapshot.pans.hold = hold ? hold.pan : 0;
    let swing = 0;
    for (let i = 0; i < this.mono.length; i++) {
      const voice = this.mono[i];
      if (voice && voice.swing > swing) swing = voice.swing;
    }
    snapshot.pans.swing = swing;
    if (hold) {
      for (let i = 0; i < hold.count; i++) {
        snapshot.pipes[i].degree = hold.degrees[i];
        snapshot.pipes[i].level = hold.levelOf(i);
      }
    }
  }
}

/* ------------------------------------------------------------- for the checks */

/** What a rendered stretch of sound measures. */
export interface Measured {
  /** Of the sum of left and right, halved: as the meters read a bus. */
  rms: number;
  peak: number;
  /** Notes a second (a score's are counted where they were placed, not found in the sound). */
  onsets: number;
  /** The spectrum's centre, hertz. */
  centroid: number;
  /** The share of the power under 200 Hz, and at or above 250 Hz (what a small speaker plays). */
  low: number;
  high: number;
}

/** Size of the windows the spectrum is taken over, and how many at the most. */
const SPECTRUM = 8192;
const WINDOWS = 16;

/** In place, radix 2: `re` and `im` are as long as a power of two. */
function transform(re: Float32Array, im: Float32Array): void {
  const size = re.length;
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const real = re[i];
      re[i] = re[j];
      re[j] = real;
      const imaginary = im[i];
      im[i] = im[j];
      im[j] = imaginary;
    }
  }
  for (let span = 2; span <= size; span <<= 1) {
    const angle = (-2 * Math.PI) / span;
    const stepRe = Math.cos(angle);
    const stepIm = Math.sin(angle);
    for (let start = 0; start < size; start += span) {
      let turnRe = 1;
      let turnIm = 0;
      for (let k = 0; k < span / 2; k++) {
        const a = start + k;
        const b = a + span / 2;
        const real = re[b] * turnRe - im[b] * turnIm;
        const imaginary = re[b] * turnIm + im[b] * turnRe;
        re[b] = re[a] - real;
        im[b] = im[a] - imaginary;
        re[a] += real;
        im[a] += imaginary;
        const next = turnRe * stepRe - turnIm * stepIm;
        turnIm = turnRe * stepIm + turnIm * stepRe;
        turnRe = next;
      }
    }
  }
}

/** FOR CHECKS (allocates): what `buffer` measures between `from` and `to` seconds. `onsets` is left 0. */
export function measure(buffer: AudioBuffer, from: number, to: number): Measured {
  const rate = buffer.sampleRate;
  const start = Math.max(0, Math.floor(from * rate));
  const end = Math.min(buffer.length, Math.floor(to * rate));
  const length = Math.max(0, end - start);
  const mono = new Float32Array(length);
  const channels = buffer.numberOfChannels;
  for (let channel = 0; channel < channels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) mono[i] += data[start + i] / channels;
  }
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const sample = mono[i];
    sum += sample * sample;
    const magnitude = sample < 0 ? -sample : sample;
    // (A sample that is no number makes the whole sum none: the caller sees it.)
    if (magnitude > peak) peak = magnitude;
  }
  const measured: Measured = { rms: length > 0 ? Math.sqrt(sum / length) : 0, peak, onsets: 0, centroid: 0, low: 0, high: 0 };
  if (length < SPECTRUM) return measured;

  // Hann windows spread evenly over the stretch, their power added up bin by bin.
  const count = Math.min(WINDOWS, Math.floor(length / SPECTRUM));
  const hop = count > 1 ? Math.floor((length - SPECTRUM) / (count - 1)) : 0;
  const power = new Float64Array(SPECTRUM / 2);
  const re = new Float32Array(SPECTRUM);
  const im = new Float32Array(SPECTRUM);
  for (let w = 0; w < count; w++) {
    for (let i = 0; i < SPECTRUM; i++) {
      re[i] = mono[w * hop + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (SPECTRUM - 1)));
      im[i] = 0;
    }
    transform(re, im);
    for (let bin = 1; bin < SPECTRUM / 2; bin++) power[bin] += re[bin] * re[bin] + im[bin] * im[bin];
  }
  let total = 0;
  let weighted = 0;
  let low = 0;
  let high = 0;
  for (let bin = 1; bin < SPECTRUM / 2; bin++) {
    const hz = (bin * rate) / SPECTRUM;
    total += power[bin];
    weighted += power[bin] * hz;
    if (hz < 200) low += power[bin];
    if (hz >= 250) high += power[bin];
  }
  if (total > 0) {
    measured.centroid = weighted / total;
    measured.low = low / total;
    measured.high = high / total;
  }
  return measured;
}

/**
 * FOR CHECKS (allocates): a world's score alone (or one stem of it), `seconds` long at an
 * energy held still, rendered on an OfflineAudioContext at Music Mid and measured over its
 * last third, at its own bus (the mix's trim on it, MIX.score, is in what is measured; dry:
 * the echo and the reverb are not). No gate is shut and no pipe drifts: what is measured is
 * what the data and the levels say.
 */
export async function renderScore(
  score: ResolvedScore,
  detail: number,
  reducedMotion: boolean,
  energy: number,
  seconds: number,
  seed: number,
  only: StemName | null,
  rate: number,
): Promise<Measured> {
  const length = Math.max(1, Math.min(seconds, 120));
  const offline = new OfflineAudioContext(2, Math.ceil(length * rate), rate);
  const graph = new AudioGraph(offline, detail);
  graph.scoreBus.connect(offline.destination);
  const player = new Score(graph, reducedMotion, true);
  player.setLevel(1, 0);
  player.seed(seed);
  player.pin(energy);
  player.only(only);
  player.setWorld(score, 0, 0, true);
  const from = (length * 2) / 3;
  player.countNotes(from, length);
  for (let now = 0; now < length; now += RENDER_TICK) player.update(now, RENDER_TICK, 0);
  const notes = player.countNotes(Infinity, Infinity);
  const buffer = await offline.startRendering();
  player.dispose();
  graph.dispose();
  const measured = measure(buffer, from, length);
  measured.onsets = notes / (length - from);
  return measured;
}

/**
 * The garden's note clock. The audio system drops every note that was scheduled ahead when the
 * game pauses or the tab is hidden, so nothing here is handed to it more than a moment before
 * it sounds. A note with a delay waits in this queue, on a clock that only runs while the game
 * does, and goes to `audio.tone` with what is left of its delay once it is within HAND_OVER of
 * sounding: the audio clock still places it exactly, and a pause in the middle of a figure
 * loses nothing. The few notes that were handed over and then dropped are handed over again.
 *
 * The clock is the sum of the frame times, but it is read off the wall clock: a frame's code
 * runs anything up to ten milliseconds after the instant the frame is stamped with, and the
 * audio system times a note from the moment it is asked for. Measured against the frame stamp
 * a steady beat came out up to 10 ms uneven; read this way it is within 3 ms, which is how
 * finely the audio system's own clock can be read.
 */
import type { AudioSystem } from '../../../types';
import type { NoteOptions, Voice } from './shared';

/** Seconds before it sounds that a note goes to the audio system: a few frames. */
export const HAND_OVER = 0.09;
/** Notes waiting at once: the demo run, a chime gate and a step of the loop together. */
const SIZE = 48;
/** The wall clock and the sum of the frame times may drift this far apart before the clock is set again. */
const SLIP = 0.04;
const VOICES: readonly Voice[] = ['chime', 'pluck', 'pad', 'bass'];

const wall = (): number => performance.now() / 1000;

export class NoteQueue {
  /** Sum of the frame times, and what to take off the wall clock to read it between frames. */
  private frames = 0;
  private skew = wall();
  private waiting = 0;
  /** Clock time at which each slot sounds; negative when the slot is free. */
  private readonly due = new Float64Array(SIZE).fill(-1);
  private readonly degree = new Int16Array(SIZE);
  private readonly voice = new Uint8Array(SIZE);
  private readonly volume = new Float32Array(SIZE);
  private readonly duration = new Float32Array(SIZE);
  private readonly sent = new Uint8Array(SIZE);
  private readonly onVisibility = (): void => {
    if (document.hidden) this.interrupted();
    else this.resumed();
  };

  /** The audio system is installed after the zones, and may have failed to start. */
  constructor(private readonly audio: () => AudioSystem | undefined) {
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Seconds on the garden's clock, now. Time spent paused does not count. */
  now(): number {
    return wall() - this.skew;
  }

  play(degree: number, voice: Voice, opts?: NoteOptions): void {
    const delay = opts?.delay ?? 0;
    const volume = opts?.volume ?? 1;
    const duration = opts?.duration ?? 0;
    let slot = -1;
    if (delay > 0) slot = this.due.indexOf(-1);
    if (slot < 0) {
      this.audio()?.tone(degree, { voice, volume, duration: duration > 0 ? duration : undefined, delay });
      return;
    }
    this.due[slot] = this.now() + delay;
    this.degree[slot] = degree;
    this.voice[slot] = VOICES.indexOf(voice);
    this.volume[slot] = volume;
    this.duration[slot] = duration;
    this.sent[slot] = 0;
    this.waiting++;
    if (delay <= HAND_OVER) this.send(slot, delay);
  }

  /** Once a frame. */
  update(dt: number): void {
    this.frames += dt;
    // A long frame is cut short by the game loop: follow it instead of running ahead of it.
    if (Math.abs(this.now() - this.frames) > SLIP) this.resumed();
    if (this.waiting === 0) return;
    const now = this.now();
    for (let slot = 0; slot < SIZE; slot++) {
      const due = this.due[slot];
      if (due < 0) continue;
      const left = due - now;
      if (!this.sent[slot] && left <= HAND_OVER) this.send(slot, Math.max(0, left));
      if (left <= 0) {
        this.due[slot] = -1;
        this.waiting--;
      }
    }
  }

  /** The audio system has just dropped what it was holding: hand those notes over again. */
  interrupted(): void {
    this.sent.fill(0);
  }

  /**
   * Forget every note that is still waiting. For when nobody is left to hear the rest of a
   * figure (the rover has gone to another world, where this clock does not run): the notes
   * would otherwise sound, out of nowhere, on the first frame after the visitor's return.
   */
  clear(): void {
    this.due.fill(-1);
    this.sent.fill(0);
    this.waiting = 0;
  }

  /** The game runs again: the clock picks up where the frames left it. */
  resumed(): void {
    this.skew = wall() - this.frames;
  }

  dispose(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.due.fill(-1);
    this.waiting = 0;
  }

  private send(slot: number, delay: number): void {
    this.sent[slot] = 1;
    const duration = this.duration[slot];
    this.audio()?.tone(this.degree[slot], {
      voice: VOICES[this.voice[slot]],
      volume: this.volume[slot],
      duration: duration > 0 ? duration : undefined,
      delay,
    });
  }
}

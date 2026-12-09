/** What the garden hands to each of its instruments. */
import type * as THREE from 'three';
import type { GameContext, RoverApi } from '../../../types';
import type { LightField } from './field';
import type { Statics } from './statics';

export type Voice = 'chime' | 'pluck' | 'pad' | 'bass';

export interface NoteOptions {
  volume?: number;
  duration?: number;
  delay?: number;
}

export interface Garden {
  readonly ctx: GameContext;
  /** Everything the garden draws hangs off this group. */
  readonly group: THREE.Group;
  /** Height of the level ground. */
  readonly y: number;
  readonly statics: Statics;
  /** Opaque lights that change (plates, strings, buds). */
  readonly glow: LightField;
  /** Opaque lights that never change (beads, strips): kept apart so they are uploaded once. */
  readonly lamps: LightField;
  /** Additive lights (columns). */
  readonly beams: LightField;
  /** Optional detail is built (medium quality and up). */
  readonly rich: boolean;
  /** Reduced motion. */
  readonly still: boolean;
  /** Play one note of the scale and light its string on the spire. */
  note(degree: number, voice: Voice, opts?: NoteOptions): void;
  /** Seconds on the clock the notes are timed by. Time spent paused does not count. */
  now(): number;
  /** A static box collider, removed with the garden. Centre in world space. */
  solidBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, heading?: number): void;
  /** A static upright cylinder collider, removed with the garden. */
  solidPost(x: number, y: number, z: number, halfHeight: number, radius: number): void;
}

export interface Instrument {
  /** Once per physics step, while the rover is in or near the garden. */
  fixedUpdate?(dt: number, rover: RoverApi): void;
  update?(dt: number, elapsed: number): void;
  dispose?(): void;
}

/**
 * The glow as a world's ground and its globe change places: the interface's curtain
 * ('cine:fade', which works outside a cinematic), white, to SPACE.veil over 0.12 s and off
 * again over 0.5 s. With reduced motion there is no white: a dip to SPACE.dip dark, half a
 * second down and half a second up, as the fall into the black hole has.
 *
 * WHY. At the swap height the ground's rim and the globe's limb agree (contract/space.ts,
 * `globeRadius`), but the ground is a few thousand things and the globe is one painted disc:
 * the change from one to the other is a change of picture however well the outlines fit. A
 * breath of light over it reads as the hand-over it is, where a bare swap would read as a pop.
 * It covers nothing: at its most, seven tenths of the picture still show through.
 *
 * In the manner of src/worlds/blackhole/pack/fall/curtain.ts, of which this is a cut-down
 * copy (the shared module imports no pack): it is ONE curtain and others use it. A quick trip
 * from the map draws it and lifts it itself, and a cinematic's director has it: while either
 * does (`state.transit`, `state.cinematic`) nothing is said to the interface from here, and
 * whoever has it lifts it. The same holds for anybody who draws it while a glow is up (a trip
 * that is cut short goes through a curtain of its own): an order that is not this module's
 * is heard (`heard`), and from then the glow's own lifting is not sent.
 *
 * RULES. Never drawn to 0.99 or more (the interface takes that for a curtain fully drawn and
 * writes "Approaching" on it): whatever the table says, 0.9 is the most. One order object,
 * written to and sent: nothing is allocated per call. The interface fades by the wall clock
 * and the trip runs on the game's, so a glow that is up when the game is paused is let go at
 * once (world/space does that: a lit picture behind the pause menu helps nobody). A table
 * entry of 0 draws nothing at all. The levels and the times are the plan's; reckoned, not
 * driven.
 *
 * DEBUG: `level`, as `window.__zemanister.systems.flight.debug.space.veil`. What it sends is
 * heard as 'cine:fade'.
 */
import { SPACE } from '../../contract/space';
import type { GameContext, GameEvents } from '../../types';

/** Seconds the white glow takes to come up and to go; the same for the dark dip of reduced motion. */
const GLOW = { rise: 0.12, fall: 0.5 } as const;
const DIP = { rise: 0.5, fall: 0.5 } as const;
/** However the table is set, never a curtain the interface would take for one fully drawn. */
const MOST = 0.9;
/** Seconds over which what is left of it is taken away when the trip ends under it. */
const LET_GO = 0.15;

export interface Veil {
  /** How much of it is up now, 0 … SPACE.veil (SPACE.dip with reduced motion): reckoned from its own clock, as the interface fades it. */
  readonly level: number;
  /** One is drawn, and not yet at its most: a ground that comes back waits for that (handover.ts). */
  readonly rising: boolean;
  /** Seconds it takes to come up: draw it this long before the change it is for. */
  readonly lead: number;
  /** Draw it once: up, and off again by itself. Nothing happens while one is up. */
  pulse(): void;
  update(dt: number): void;
  /** Take away what is up, now (the trip is over, or the game is paused). */
  lift(): void;
  /** A 'cine:fade' was sent. One that is not this module's own means the curtain is somebody else's from here on (a trip that is cut short draws it): what they drew is theirs to lift. */
  heard(sent: GameEvents['cine:fade']): void;
}

export function makeVeil(ctx: GameContext): Veil {
  const calm = ctx.reducedMotion;
  const times = calm ? DIP : GLOW;
  const peak = Math.min(MOST, Math.max(0, calm ? SPACE.dip : SPACE.veil));
  /** One order, written to and sent: the interface reads it there and then. */
  const order: GameEvents['cine:fade'] = { opacity: 0, seconds: 0, color: calm ? 'black' : 'white' };
  /** Seconds since it was drawn; below zero: none is up. */
  let age = -1;
  /** The interface has an order of ours above nothing. */
  let drawn = false;

  /** Somebody else has the curtain now, and lifts it themselves. */
  const taken = (): boolean => ctx.state.cinematic || ctx.state.transit;

  const send = (opacity: number, seconds: number): void => {
    order.opacity = opacity;
    order.seconds = seconds;
    ctx.events.emit('cine:fade', order);
  };

  return {
    get level() {
      if (age < 0) return 0;
      if (age < times.rise) return (peak * age) / times.rise;
      return peak * Math.max(0, 1 - (age - times.rise) / times.fall);
    },
    get rising() {
      return age >= 0 && age < times.rise;
    },
    lead: times.rise,
    pulse() {
      if (age >= 0 || !(peak > 0)) return;
      age = 0;
      if (taken()) return;
      drawn = true;
      send(peak, times.rise);
    },
    update(dt) {
      if (age < 0) return;
      const before = age;
      age += dt;
      // At its most: off again. (Not ours to lift if somebody took the curtain meanwhile.)
      if (before < times.rise && age >= times.rise && drawn) {
        drawn = false;
        if (!taken()) send(0, times.fall);
      }
      if (age >= times.rise + times.fall) age = -1;
    },
    lift() {
      age = -1;
      if (!drawn) return;
      drawn = false;
      if (!taken()) send(0, LET_GO);
    },
    heard(sent) {
      if (sent !== order) drawn = false;
    },
  };
}

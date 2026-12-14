/**
 * The wormhole between Saturn and the black hole, as data: its two mouths, where each hangs
 * off its world, how hard it pulls, where a rover comes out of it and where its throat is
 * staged.
 *
 * WHY. One shared module (src/world/wormhole.ts) is installed by Saturn's pack and by the
 * black hole's, each with its own end of this table, and each world's ground data, its
 * fingerpost and src/worlds/check.ts read the same numbers: an end is moved here and nowhere
 * else, and neither world's code is needed to read the other's end.
 *
 * RULES. A leaf module: type imports only. Everything of an end lies on its bearing. The two
 * functions return a new array or object: they are for building, not for a frame. The numbers
 * are reckoned, not driven.
 *
 * DEBUG: none of its own. The two ends that read it have one each
 * (`window.__zemanister.systems['saturn:wormhole'].debug`, `['blackhole:wormhole'].debug`).
 */
import type { SurfaceKind } from './ground';
import type { WorldId } from './ids';

/**
 * One mouth of the wormhole and what stands by it (src/world/wormhole.ts). Bearings in degrees
 * clockwise from north (-Z); r in metres from the world's centre; everything of an end lies on
 * its bearing: the deck's edge, the lip that pokes into the glass, the mouth beyond it.
 */
export interface WormholeEnd {
  /** The world this mouth hangs by, and the world its far side is. */
  world: WorldId;
  to: WorldId;
  bearing: number;
  /** The ball: r of its middle, its height, its radius. */
  mouth: { r: number; y: number; radius: number };
  /** The deck that pokes into the glass, a disc of the world's ground data: `color` is what the map draws it in, `paint` what the pack draws it in. */
  lip: { id: string; r: number; radius: number; surface: SurfaceKind; color: string; paint: string };
  /** The rover is taken when its centre is within this of the mouth's middle, metres. */
  capture: number;
  /** Where a rover stands that comes out of this mouth (from the far side, or turned back): it faces the world's centre. */
  out: { r: number };
  /** No parked brake holds from here outward: where the amber lights stand. From here outward the mouth also eases the tyres' grip while it pulls (src/world/wormhole/plan.ts, `PULL.tyres`): a rover that stands across the pull is taken as one that faces it is. */
  amber: number;
  /** The pull towards the mouth's middle, m/s², d metres from it: far × (1 − smooth((d − 25) / 21)) + grip × (1 − smooth((d − 15) / 8)) + core × (1 − smooth((d − 11) / 5)). */
  pull: { far: number; grip: number; core: number };
  /** The staged throat: offset of its hang point from the world's centre, its height, the heading the rover hangs at, the shell's radius, and how far the rover may stray. */
  throat: { dx: number; dz: number; y: number; heading: number; shell: number; reach: number };
  /** The mouth sleeps until its far world has been visited (`ctx.worlds.unlocked(to)`). */
  gated: boolean;
}

export const WORMHOLE: { rest: number; ends: { saturn: WormholeEnd; blackhole: WormholeEnd } } = {
  /** Seconds a mouth takes nobody, and does not pull, after the rover was placed on its world. */
  rest: 4,
  ends: {
    // Off the outer band (207 to 225 m), south-east of the planet. Parked brakes hold 4.8 m/s² here.
    saturn: {
      world: 'saturn',
      to: 'blackhole',
      bearing: 148,
      mouth: { r: 240.9, y: 4, radius: 12 },
      lip: { id: 'wormhole-lip', r: 226, radius: 5.9, surface: 'ice', color: '#7fd6ff', paint: '#d9d2c0' },
      capture: 10.5,
      out: { r: 217 },
      amber: 222,
      pull: { far: 2.4, grip: 5.2, core: 22.4 },
      throat: { dx: 395, dz: 0, y: 24, heading: 0, shell: 100, reach: 22 },
      gated: false,
    },
    // Off the rim of the accretion disc (190 m), east of south: nearer than the hole from the station and the
    // pier. Parked brakes hold 8 m/s² here and the hole pulls 2.5 the other way, so there is no `far` and more `grip`.
    blackhole: {
      world: 'blackhole',
      to: 'saturn',
      bearing: 160,
      mouth: { r: 205.9, y: 4, radius: 12 },
      lip: { id: 'wormhole-far-lip', r: 191, radius: 5.9, surface: 'deck', color: '#7fd6ff', paint: '#57527c' },
      capture: 10.5,
      out: { r: 182 },
      amber: 188.5,
      pull: { far: 0, grip: 13, core: 22.4 },
      throat: { dx: -395, dz: 0, y: 24, heading: 0, shell: 100, reach: 22 },
      gated: true,
    },
  },
};
export type WormholeEndId = keyof typeof WORMHOLE.ends;

/** The point at `bearing` and `r` from `center`: [x, z]. */
export function wormholePoint(center: readonly [number, number], bearing: number, r: number): [number, number] {
  const a = (bearing * Math.PI) / 180;
  return [center[0] + Math.sin(a) * r, center[1] - Math.cos(a) * r];
}

/** Where a rover comes out of `end`, and the heading (types.ts: 0 faces -Z, left is positive) that faces the world's centre from there. */
export function wormholeOut(center: readonly [number, number], end: WormholeEnd): { x: number; z: number; heading: number } {
  const [x, z] = wormholePoint(center, end.bearing, end.out.r);
  return { x, z, heading: Math.PI - (end.bearing * Math.PI) / 180 };
}

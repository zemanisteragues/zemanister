/**
 * The Moon lander's own measures (the file and the ROCKET_ names are kept: the launch complex,
 * the ports and the checks are cut to them), shared so the flight, the launch complex and
 * every port agree to the centimetre. A leaf module; config's ROCKET is built from it and from
 * the worlds' pads, and config re-exports LANDER. The Mars ship's measures: src/worlds/liner.ts.
 */

/** Radius of the round pad the rocket stands on. The places keep this disc clear. */
export const ROCKET_PAD_RADIUS = 10;
/** Radius of the hull. */
export const ROCKET_RADIUS = 3.1;
/** Radius of level, solid ground a port keeps round its pad centre (the whole of it on a world of decks). */
export const ROCKET_APRON = 26;
/** The sections the visitor stacks on the moon pad, bottom first, with their heights. */
export const ROCKET_STAGES = [
  { id: 'bay', name: 'Crew cabin and engines', height: 5.2 },
  { id: 'tanks', name: 'Tank section', height: 7 },
  { id: 'nose', name: 'Tank dome and top deck', height: 3.8 },
] as const;

/** The Moon lander's own measures, metres, in its own space (origin: the pad's centre on the ground; ramp towards +Z). */
export const LANDER = {
  floor: 1.1, ceiling: 4.4, inner: 2.9, portal: 3.35,
  door: { halfWidth: 1.6, top: 3.8 }, mate: { halfWidth: 1.8, top: 3.9 },
  /** The glass in each door (the raised ramp and the mating shutter): half its width, and from how far above the cabin floor to how far. */
  pane: { halfWidth: 1.6, from: 0.2, to: 2.6 },
  /** The four side windows. */
  window: { width: 1.5, sill: 0.5, head: 2.4 },
  ramp: { length: 4, halfWidth: 1.6, foot: 7.2 }, approach: 10.6,
  helm: { x: 0, z: 0, radius: 1.2 }, feet: 5, footPad: 0.55,
  /** The chase view's rest in the cabin: parked, and in flight (level along the cabin, the forward pane in the middle). */
  view: { distance: 3.4, fov: 64, pitch: 0.49 }, flightView: { distance: 2.6, fov: 72, pitch: 0.1 },
  subject: { middle: 8, distance: 34 },
} as const;

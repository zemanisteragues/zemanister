/**
 * The Mars ship's own measures, shared so that its builder (world/liner), the trips
 * (world/flight), the ports it stands on and the checks agree to the centimetre: the hull, its
 * three decks, the two lifts, the three pads, where the lander docks, and the chase view's
 * rest in each room.
 *
 * WHY. The ship is built in pieces that never read each other's files (hull, rooms, solids,
 * lifts), a trip docks the Moon lander against it, and the flight clears a pad for its
 * footprint before it stands there: one table, so a door, a deck and a lift's foot are the
 * same number wherever they are used. The Moon lander's own measures are LANDER in
 * src/worlds/rocket.ts.
 *
 * RULES. A leaf module: it imports nothing; config re-exports LINER. Metres, in the ship's own
 * space (origin: the pad's centre on the ground; +Y up; lift and door towards +Z). The id is
 * 'liner' and the visitor reads "the Mars ship": no maker or vehicle is named here. The numbers
 * are reckoned, not driven.
 *
 * DEBUG: none of its own. The ship that is built from it has one, under the flight's
 * (`window.__zemanister.systems.flight.debug.ships.liner`).
 */

/** The Mars ship's measures, metres, in its own space (origin: the pad's centre on the ground; lift and door towards +Z). */
export const LINER = {
  radius: 6, sides: 24, inner: 5.7, height: 68, skirt: 2, feet: 7.4,
  decks: [40.4, 45.2, 50], names: ['Cargo bay', 'Crew deck', 'Bridge'], clear: 4.4, slab: 0.4, bulkhead: 64.4,
  door: { halfWidth: 1.8, top: 43.2, z: 5.6 }, portal: 6.35,
  /** The outer lift: its platform, its lip on the ground, its speed (twice that with Rise or Sink held), and the gate its lip makes off the ground. */
  lift: { halfWidth: 2, from: 6.35, to: 10.15, lip: 11.15, speed: 5, hurry: 2, gate: 0.9 }, approach: 14.5,
  /** The freight lift's shaft, on the ship's axis. */
  well: { x: 0, z: 0, half: 2, platform: 1.95, speed: 2.4, hurry: 2 },
  /** Three pads: the helm (bridge), the berth (cargo bay: park here for a trip; the second place to choose where to), the viewing pad (crew deck, by the south glass: the hold). */
  helm: { x: 0, z: 3.6, radius: 1.4 }, berth: { x: 0, z: -3.85, radius: 1.2 }, watch: { x: 0, z: 4.3, radius: 1.2 },
  /** Docked: the lander's axis this far towards +Z of the liner's, its base this high above the liner's. */
  dock: { z: 13.5, y: 39.3 },
  /** The chase view's rest on each deck, parked and in flight (the bridge looks level in flight: the destination hangs 24° up), and on the outer lift. */
  view: [{ distance: 7, fov: 54 }, { distance: 7, fov: 54 }, { distance: 8.5, fov: 56 }],
  flightView: [{ distance: 7, fov: 54 }, { distance: 7, fov: 54 }, { distance: 8.5, fov: 56, pitch: 0.03 }],
  liftView: { distance: 9, fov: 60, pitch: 0.6 },
  /** Leave space below the hull for the engine plume and the flight controls. */
  subject: { middle: 32, distance: 124 },
  /** How the steel half is drawn: flat paint in ring bands, or a material of its own that reads a generated gradient (world/liner/steel.ts builds both; this picks one). */
  steel: 'paint' as 'paint' | 'sheen',
} as const;

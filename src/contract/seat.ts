/**
 * The seat: the rover's own eye, as numbers. The cockpit view is the picture from the stereo
 * camera on the rover's mast, and these are the places it is made from: where the head turns,
 * where the eye is from there, what of the rover the lens must stay out of, and the runs that
 * are played at the bumper and so are shown from behind.
 *
 * WHY. The camera rig's seat (src/core/camera/seat.ts), the rover's model (src/vehicle/mesh.ts)
 * and the checks must agree on where the mast stands and how high the eyes are: mesh.ts builds
 * the mast and the eyes from `pivot` and `up`, and the seat puts the lens there, so the two
 * cannot drift. types.ts re-exports `CameraView`.
 *
 * WHERE THE EYE IS, AND WHY NOTHING OF THE HEAD IS IN ITS PICTURE. The head turns on the mast's
 * top (`pivot`, chassis frame). The eye is `up` over that point, the height mesh.ts sets the
 * eyes at, and `ahead` of it along the gaze: 4 cm ahead of the eyes' own glass and ahead of
 * every other part of the head. The head is turned where the visitor looks
 * (`RoverApi.setGaze`), so all of it stays behind the lens, and the eye swings on that arm as
 * a head on a neck does. Level, nothing of the rover is in the picture either: the nose is 72
 * degrees below the eye and the front wheels 49. They come into view on looking down and back,
 * where `gear` and `mast` are what the near plane is kept out of.
 *
 * RULES. A leaf module: it imports nothing. `gear` and `mast` are BOXES round what mesh.ts
 * builds on the deck (the foil box with its straps and instrument; the mast's pole and cap),
 * each with 3 cm round it: whoever moves those parts in mesh.ts moves the boxes, and the seat's
 * check on the real geometry (`debug.selfInView`) is what holds the two together. The numbers
 * are reckoned from the model's own, not driven.
 *
 * DEBUG: none of its own. The rig that reads it has one
 * (`window.__zemanister.systems.camera.debug`).
 */

/** The visitor's view of the rover: from behind it, or from its own eye. */
export type CameraView = 'chase' | 'cockpit';

export const SEAT = {
  /** The mast's top, where the head turns (chassis frame, metres). mesh.ts stands the mast here. */
  pivot: { x: 0, y: 0.94, z: -0.7 },
  /** The eye from the pivot, in the head's own frame: the eyes' height (mesh.ts sets them there), and ahead of their glass. */
  up: 0.135,
  ahead: 0.24,
  /** No part of the head is further than this from the mast's axis, in plan. */
  skull: 0.356,
  /** Where the neck's sweep begins: over the foil box, behind the mast (body frame). */
  roof: { x: 0, y: 1, z: -0.34 },
  /** The least radius of the swept ball; the rig grows it with the picture's shape. */
  ball: 0.3,
  /** How far over the eye the lens comes in and goes out, along the head's own up. */
  crest: 0.45,
  /** What the near plane stays out of with the gaze down: the deck gear behind the mast, and the mast, each with 3 cm round it (centre and half extents, body frame). */
  gear: { x: 0, y: 0.41, z: -0.09, hx: 0.37, hy: 0.31, hz: 0.39 },
  mast: { x: 0, y: 0.6, z: -0.7, hx: 0.1, hy: 0.4, hz: 0.1 },
  /** Runs that are played at the bumper or under the wheels: the seat stands down for them (the visitor's key puts it back). */
  outside: ['stadium.penalties', 'earth.dribble', 'blackhole.dock', 'ceres.hop'] as readonly string[],
} as const;

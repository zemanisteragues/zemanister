/**
 * The way out of the Commons: two fingerposts where the walks leave, naming the four exhibits
 * and pointing at each. (The road signs of the dressing name places, and an exhibit is not
 * one: without these the four walks would be told apart by driving down them.) The east post
 * carries three boards: its third, in copper, points at the workshop, whose short walk leaves
 * the Commons on that side.
 */
import type { GameContext, System } from '../../../types';
import type { Port } from '../../../world/dress';
import { createPropSet, headingTo, makeSignpost } from '../../../world/props';
import { EXHIBITS, WORKSHOP_GROUND, type Ground } from './layout';

/** Each post, as metres east and south of the pad: between the heads of the two exhibits' walks it names. Tried in turn until one is free. */
const POSTS: readonly { to: readonly Ground[]; at: readonly (readonly [number, number])[] }[] = [
  { to: [EXHIBITS.projects, EXHIBITS.achievements], at: [[-13, -18], [-15.5, -15.5], [-10, -20.5]] },
  { to: [EXHIBITS.why, EXHIBITS.teams, WORKSHOP_GROUND], at: [[13, -18], [15.5, -15.5], [10, -20.5]] },
];

export function createWayOut(ctx: GameContext, port: Port): System {
  const props = createPropSet(ctx, 'ceres-way-out');
  for (const post of POSTS) {
    const free = post.at.map(([east, south]) => ({ x: port.pad.x + east, z: port.pad.z + south })).find((spot) => port.blocked(spot.x, spot.z, 0.5) === null);
    if (!free) {
      console.warn(`[zemanister] the Commons: no room for the fingerpost to ${post.to.map((place) => place.name).join(' and ')}`);
      continue;
    }
    props.place(makeSignpost({ boards: post.to.map((place) => ({ text: place.name, direction: headingTo(free.x, free.z, place.x, place.z), color: place.accent })) }), free);
  }
  return {
    update: (dt, elapsed) => props.update(dt, elapsed),
    dispose: () => props.dispose(),
  };
}

/** Who lives on Ceres and what grows there. (Claude's designs: the owner has not commented on them.) */
import type { WorldLifeDef } from '../../contract/life';

export const LIFE: WorldLifeDef = {
  people: {
    name: 'Ushers',
    about: 'Small pale beings with a lit page for a badge, who walk visitors between the exhibits.',
  },
  plants: [
    { name: 'Salt lanterns', about: 'Thin stalks that hold up a pale glowing bulb, in stands between the roads.' },
    { name: 'Brine moss', about: 'Low blue-white cushions that grow where the salt is.' },
  ],
  // No settlement: the Ushers live where they work. Two keep each exhibit and a handful the
  // open ground between the four (see pack.ts), so no disc of free ground is set aside.
};

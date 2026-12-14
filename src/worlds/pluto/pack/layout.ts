/** Where the pack's own places stand, in scene coordinates. */
import { CENTERS } from '../../layout';

const [CX, CZ] = CENTERS.pluto;

/** Hang time: the start mark at the head of the track, the board beside it, and the circle round both. */
export const START = { x: CX, z: CZ + 55, heading: 0 } as const;
export const HANG_BOARD = { x: CX - 8.5, z: CZ + 49 } as const;
export const HANG_SITE = { center: [CX, CZ + 50] as const, radius: 14 } as const;
export const HANG_ID = 'pluto.hang';

/**
 * The Far Post itself: the great lantern south of the spawn, in front of whoever comes down
 * the ramp, and a rover's width and more to one side of the line the ramp sets it on (a rover
 * that simply drove on from the ramp ran into its cairn).
 */
export const FAR_POST = { x: CX - 6, z: CZ + 124 } as const;

/** The last post: at the far rim, as far from the pad as the ground goes. */
export const LAST_POST = { x: CX + 96, z: CZ - 98 } as const;
export const LAST_POST_SITE = { center: [LAST_POST.x, LAST_POST.z] as const, radius: 9 } as const;

/** Where the village's track ends. */
export const VILLAGE_GATE = { x: CX - 101, z: CZ + 73 } as const;

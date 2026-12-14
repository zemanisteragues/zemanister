/**
 * Where everything the Earth pack builds stands, as plain numbers: one place to look when a
 * road or a landform moves in the world's data. Scene coordinates (the island's centre is
 * CENTERS.earth); north is -Z.
 *
 * Pure data: the fence is made from it before anything is built, so that rocks, plants and
 * beings keep off ground a place will only fill later.
 */
import { CENTERS } from '../../layout';

export const [CX, CZ] = CENTERS.earth;

/** A point given as metres east and south of the island's centre. */
export const at = (east: number, south: number): readonly [number, number] => [CX + east, CZ + south];

/** The meadow (the 'meadow' plain of the ground data): where the sheep graze. */
export const MEADOW = { x: CX, z: CZ - 25, radius: 38 } as const;

/**
 * The pasture: as far from the meadow's middle as a sheep ever goes. No tree, rock or wall
 * stands inside it, so a flock that bolts can always be fetched.
 */
export const PASTURE = 50;

/** Trees and rocks begin this far from the meadow's middle: a rover's length beyond the pasture. */
export const WOODS_FROM = PASTURE + 4;

/**
 * The stone pen on the meadow's west side: a round fold of `radius`, open to the east over
 * `mouth` degrees either side of due east, with a short wing running out from each end of
 * the wall to a post. Between the two posts is the gate. Round on purpose: there is no deep
 * corner outside it for a sheep to be pressed into, so whichever side a stray is driven
 * along, it comes round to the gate.
 */
export const PEN = (() => {
  const radius = 8;
  const mouth = 50;
  const open = (mouth * Math.PI) / 180;
  const wing = 3.5;
  const flare = (10 * Math.PI) / 180;
  return {
    x: CX - 28,
    z: CZ - 27,
    radius,
    mouth,
    /** From the middle to the line where the wall ends, and half the width of the opening there. */
    half: radius * Math.cos(open),
    gate: radius * Math.sin(open),
    /** How far the wings run east of that line, and how far each spreads to its side. */
    wingOut: wing * Math.cos(flare),
    wingSide: wing * Math.sin(flare),
    /** Height and thickness of the wall. */
    height: 1.05,
    thick: 0.7,
  } as const;
})();

/** Where a run starts: the pad just inside the meadow's gate, facing the flock. */
export const START = { x: CX, z: CZ + 11.5, heading: 0 } as const;
/** The arch over the road at the meadow's gate. */
export const ARCH = { x: CX, z: CZ + 19.5 } as const;

/** Where each sheep grazes when a run begins (and goes back to afterwards): a loose flock east of the meadow's middle. */
export const GRAZING: readonly (readonly [number, number])[] = [at(4, -34), at(11, -26), at(1, -26), at(9, -38), at(15, -32), at(6, -30)];

/** The lighthouse hill (the 'lighthouse-hill' mesa of the ground data). */
export const HILL = { x: CX + 60, z: CZ - 50, top: 12, foot: 27 } as const;
/** Where the ramp meets the hill's top, and its foot. */
export const RAMP = { top: at(57.9, -38.2), foot: at(53, -10.6), halfWidth: 4 } as const;
export const LIGHTHOUSE = { x: CX + 55.5, z: CZ - 54.5, radius: 2.5 } as const;
/** The lookout: the east rim of the hill's top, looking out to sea. */
export const LOOKOUT = { x: CX + 68, z: CZ - 51.5 } as const;

/** The south beach, where the holiday-makers lie: the middle of their patch of sand. */
export const BEACH = { x: CX, z: CZ + 128, radius: 15 } as const;

/** The jetty of the fishing village: straight on from the village's street, from the top of the west beach out over the water. */
export const JETTY = { from: at(-121.5, -4), to: at(-149.5, -4), width: 3.4, deck: 0.42 } as const;

/** Dry-stone field walls, as the lines they run along. All outside the pasture. */
export const WALLS: readonly (readonly (readonly [number, number])[])[] = [
  // North of the village lane, where it leaves the woods.
  [at(-34, 19.5), at(-46, 16), at(-57, 9.5)],
  // South of the lookout track.
  [at(31, 27), at(45, 17.5), at(55, 5)],
  // The wood's edge north of the meadow.
  [at(-21, -80), at(0, -84), at(21, -80)],
];

/**
 * Signs. The fingerposts stand where the roads leave the port to the north. The notice board
 * stands by the head of the beach walk, on the port's level ground and clear of the lane the
 * rocket's cameras need (5 m either side of the pad's line): whoever lands comes down the
 * ramp looking at the sea, with the rocket between them and the fingerposts.
 */
export const SIGNS = {
  port: at(6.5, 43),
  fork: at(7.5, 32),
  lane: at(-7.4, 95.6),
} as const;

/**
 * The wave horn (pack/wave.ts): a post where the beach walk meets the sand, just east of the
 * walk, as metres east and south of the island's centre. Its pad (the interactable `id`) lies
 * `pad` metres north of it, on the side the visitor comes from. The big wave is still over
 * five metres tall here (it is spent 12 m further up, at 109 m); the post is not one of the
 * things it knocks over.
 */
export const HORN = { east: 3.6, south: 121, pad: 1.8, id: 'earth:wave-horn' } as const;

/**
 * Where the Holiday-makers stand while the big wave comes in: three spots either side of the
 * head of the beach walk, 6.8 to 9.2 m from its middle and 105.4 to 107 m south of the
 * island's centre, looking out to sea. At most 107.3 m from the centre: the wave reaches no
 * further than 109 m (`WAVE.runup` in pack/wave/form.ts), so they keep their feet dry.
 */
export const REFUGE: readonly (readonly [number, number])[] = [at(-6.8, 107), at(-8, 106.2), at(-9.2, 105.4), at(6.8, 107), at(8, 106.2), at(9.2, 105.4)];

/** The swimmable sea ends here: the buoys ride this circle, and the current takes whatever passes it. */
export const BUOY_RING = 196;

/** Distance of a point from the meadow's middle. */
export function fromMeadow(x: number, z: number): number {
  return Math.hypot(x - MEADOW.x, z - MEADOW.z);
}

/** Distance of a point from the island's centre. */
export function fromCentre(x: number, z: number): number {
  return Math.hypot(x - CX, z - CZ);
}

/** The ground the pack's own places stand on: nothing of the dressing or of the world's life may take it. */
export const KEEP = {
  discs: [
    { center: [PEN.x + 2, PEN.z] as const, radius: PEN.radius + 7 },
    { center: [START.x, START.z + 3] as const, radius: 9 },
    { center: [HILL.x, HILL.z] as const, radius: HILL.top + 1.5 },
    { center: [BEACH.x, BEACH.z] as const, radius: BEACH.radius },
    { center: SIGNS.port, radius: 2.5 },
    { center: SIGNS.fork, radius: 2.5 },
    { center: SIGNS.lane, radius: 2.5 },
    // The wave horn's post, and the two patches the Holiday-makers shelter on (each holds its three spots, 1.44 m apart, with room to stand).
    { center: at(HORN.east, HORN.south), radius: 1.6 },
    { center: REFUGE[1], radius: 2.6 },
    { center: REFUGE[4], radius: 2.6 },
  ],
  strips: [
    { from: RAMP.top, to: RAMP.foot, halfWidth: RAMP.halfWidth + 1 },
    // The jetty and the sand in front of it, from the edge of the village's own ground.
    { from: at(-123.5, -4), to: JETTY.to, halfWidth: 4 },
    ...WALLS.flatMap((line) => line.slice(1).map((point, i) => ({ from: line[i], to: point, halfWidth: 1.6 }))),
  ],
};

/** A wall of the pen, as the line its middle runs along. */
export interface WallLine {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
}

/** The pen's wall, as straight lengths: round the fold from one end to the other, then the two wings. */
export const PEN_WALLS: readonly WallLine[] = (() => {
  const lengths = 9;
  const from = (PEN.mouth * Math.PI) / 180;
  const sweep = Math.PI * 2 - from * 2;
  const corner = (i: number): readonly [number, number] => {
    const angle = from + (sweep * i) / lengths;
    return [PEN.x + Math.cos(angle) * PEN.radius, PEN.z + Math.sin(angle) * PEN.radius];
  };
  const walls: WallLine[] = [];
  for (let i = 0; i < lengths; i++) {
    const [ax, az] = corner(i);
    const [bx, bz] = corner(i + 1);
    walls.push({ ax, az, bx, bz });
  }
  for (const side of [1, -1]) {
    const ax = PEN.x + PEN.half;
    const az = PEN.z + side * PEN.gate;
    walls.push({ ax, az, bx: ax + PEN.wingOut, bz: az + side * PEN.wingSide });
  }
  return walls;
})();

/** The two posts of the gate: the outer ends of the wings. */
export const GATE_POSTS: readonly (readonly [number, number])[] = PEN_WALLS.slice(-2).map((wing) => [wing.bx, wing.bz] as const);

/** Is (x, z) inside the pen, past the line of the gate? */
export function inPen(x: number, z: number): boolean {
  return x < PEN.x + PEN.half - 0.9 && Math.hypot(x - PEN.x, z - PEN.z) < PEN.radius;
}

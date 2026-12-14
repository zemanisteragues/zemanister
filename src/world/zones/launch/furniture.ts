/**
 * The street furniture of the launch complex: lamp posts, cones, rail barriers and small
 * hazard signs. All of it is the kit's and all of it breaks when the rover rams it (the tower,
 * the crane, the cradles and the sections do not). Each kind is one instanced row, so the lot
 * costs a handful of draw calls.
 *
 * Nothing here stands on the pad, in the lane to the ramp (the launch plate of a rover that
 * flies itself lies in it, 16.6 m south of the pad: the nearest cone is 5.7 m from its centre)
 * or in the through lane, and nothing taller than the rover stands under a path the crane
 * carries a section along.
 */
import * as THREE from 'three';
import { KIT_COLORS as C, Sculpt, asProp, breakable, makeBarrier, makeLampPost, makePylon, painted, type Placement, type PropSet } from '../../props';
import { BERTHS, PAD } from './layout';

/**
 * Lamp posts, most wanted first: low detail keeps the first four. None in the east yard: a post
 * there stands in front of the camera of whoever is parked on a plate, and the crane lights it.
 */
const LAMPS: readonly (readonly [number, number])[] = [
  [-10.5, 27.4],
  [10.5, 27.4],
  [-26.5, 7.5],
  [6.6, -15.2],
  [-21, 27.8],
  [21, 27.8],
  [-3.2, -15],
  [-16, -6.5],
];

/** Rail barriers: [x, z, heading]. The yard's fence along the through lane, and two by the crane's plinth. */
const RAILS: readonly (readonly [number, number, number])[] = [
  [-26, 16.5, 0],
  [-22.8, 16.5, 0],
  [-19.6, 16.5, 0],
  [13.2, 3.6, 0],
  [13.2, -3.6, 0],
];

/**
 * Hazard signs: [x, z, heading]. Low, and facing whoever drives up. None south-west of the pad:
 * the lander is looked up at from there by whoever drives to its ramp.
 */
const SIGNS: readonly (readonly [number, number, number])[] = [
  [16.3, 3.6, Math.PI],
  [10.4, -4.2, Math.PI * 0.75],
  [7.2, 16.3, Math.PI],
  [-8.2, -8.6, Math.PI * 0.8],
];

/** A cone either side of the way onto each cradle's apron, and four along the lane to the ramp. */
function coneSpots(detail: number): Placement[] {
  const spots: Placement[] = [];
  for (const b of BERTHS) {
    const towards = Math.atan2(b.plate.z - b.z, b.plate.x - b.x);
    for (const side of [-1, 1]) {
      const a = towards + side * 0.66;
      spots.push({ x: b.x + Math.cos(a) * (b.keep + 0.45), z: b.z + Math.sin(a) * (b.keep + 0.45), heading: a });
    }
  }
  const lane: readonly (readonly [number, number])[] = detail >= 0.6 ? [[5.7, 15.8], [-5.7, 15.8], [5.7, 12.6], [-5.7, 12.6]] : [[5.7, 15.8], [-5.7, 15.8]];
  for (const [x, z] of lane) spots.push({ x: PAD.x + x, z: PAD.z + z });
  return spots;
}

interface SignParts {
  body: THREE.BufferGeometry;
}

function sculptSign(): SignParts {
  const s = new Sculpt();
  s.box(0.4, 0.07, 0.4, C.trim, { p: [0, 0.035, 0] });
  s.box(0.09, 1.3, 0.09, C.trimLight, { p: [0, 0.72, 0] });
  // A yellow diamond with a dark edge and an exclamation mark, the same on both faces.
  s.box(0.74, 0.74, 0.04, C.trim, { p: [0, 1.62, 0], r: [0, 0, Math.PI / 4] });
  for (const face of [-1, 1]) {
    s.box(0.62, 0.62, 0.02, C.yellow, { p: [0, 1.62, face * 0.022], r: [0, 0, Math.PI / 4] });
    s.box(0.09, 0.3, 0.02, C.trim, { p: [0, 1.7, face * 0.034] });
    s.box(0.09, 0.09, 0.02, C.trim, { p: [0, 1.44, face * 0.034] });
  }
  return { body: s.build() };
}

export interface Furniture {
  /** How many of each stand. */
  readonly counts: { lamps: number; cones: number; rails: number; signs: number };
  dispose(): void;
}

export function placeFurniture(props: PropSet, detail: number): Furniture {
  const rich = detail >= 0.6;
  const full = detail >= 0.9;
  const at = ([x, z, heading]: readonly [number, number, number?]): Placement => ({ x: PAD.x + x, z: PAD.z + z, heading });

  const lamps = LAMPS.slice(0, full ? LAMPS.length : rich ? 6 : 4).map((spot) => at(spot));
  props.row(() => makeLampPost({ pool: false, halo: false }), lamps);

  const cones = coneSpots(detail);
  props.row(() => makePylon(), cones);

  const rails = (rich ? RAILS : RAILS.slice(0, 3)).map((spot) => at(spot));
  props.row(() => makeBarrier({ length: 3, style: 'rail' }), rails);

  // The sign is this place's own: one shared geometry, made a prop of the kit so that it breaks like one.
  const sign = sculptSign();
  const signs = (rich ? SIGNS : SIGNS.slice(0, 2)).map((spot) => at(spot));
  props.row(() => {
    const object = new THREE.Group();
    object.add(painted(sign.body));
    asProp(object, 'hazard-sign', [
      { shape: 'box', half: [0.07, 0.68, 0.07], at: [0, 0.68, 0] },
      { shape: 'box', half: [0.38, 0.38, 0.04], at: [0, 1.62, 0] },
    ]);
    object.name = 'hazard-sign';
    return breakable(object, { kind: 'sign', mass: 9 });
  }, signs);

  return {
    counts: { lamps: lamps.length, cones: cones.length, rails: rails.length, signs: signs.length },
    dispose() {
      sign.body.dispose();
    },
  };
}

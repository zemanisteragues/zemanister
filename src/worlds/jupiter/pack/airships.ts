/**
 * The Gasfarers' airships: small, striped, slow. One is made fast to the mooring mast on the
 * east deck, one rides at a line off the port's kerb (to the left of the lane as the ramp
 * comes down), one off the west deck, and one is under way: it circles the decks in a few
 * minutes.
 *
 * World level: they are seen from every deck, and the one under way must keep going while the
 * places sleep. All of them are two instanced meshes (paint and lit windows). With reduced
 * motion nothing sways and the fourth stays where it lies.
 */
import * as THREE from 'three';
import type { GameContext, System } from '../../../types';
import { makeMooringPost, makeTether } from '../../../world/dress';
import { glow } from '../../../world/materials';
import { Sculpt, createPropSet, headingTo, paintMaterial } from '../../../world/props';
import { TENDERS, TONE, at, tenderHeading } from './layout';
import { MAST_HEIGHT } from './people';

const TAU = Math.PI * 2;
/** Length of the envelope, nose to tail, metres at scale 1. */
const LENGTH = 9.3;

/** Where the mooring mast stands on the east deck, and the way its ring looks. */
export const MAST = { ...at(101, -29), heading: -0.72 } as const;

interface Ship {
  /** Where its nose is held, and the heading its nose points along. */
  x: number;
  y: number;
  z: number;
  heading: number;
  scale: number;
  /** How far it swings on its line, radians, and rises and falls, metres. */
  swing: number;
  bob: number;
}

/** The hull, nose at the origin and tail towards +Z, and what of it is lit. */
function shipGeometry(): { body: THREE.BufferGeometry; lamps: THREE.BufferGeometry } {
  const s = new Sculpt();
  const l = new Sculpt();
  const lie = { r: [Math.PI / 2, 0, 0] } as const;
  const profile: readonly (readonly [number, number])[] = [
    [0.02, 0],
    [0.78, 0.5],
    [1.36, 1.5],
    [1.7, 3.0],
    [1.76, 4.6],
    [1.6, 6.4],
    [1.15, 8.0],
    [0.55, 9.0],
    [0.02, LENGTH],
  ];
  // The envelope in four gores along its length: orange nose, canvas, an orange band, canvas tail.
  const cuts: readonly (readonly [number, number, string])[] = [
    [0, 2, TONE.suit],
    [2, 4, TONE.canvas],
    [4, 5, TONE.suit],
    [5, 8, TONE.canvas],
  ];
  for (const [from, to, tone] of cuts) s.lathe(profile.slice(from, to + 1), 8, tone, lie);
  // Fins: one up, two down and out.
  for (const roll of [0, 2.2, -2.2]) {
    s.push({ p: [0, 0, 8.1], r: [0, 0, roll] });
    s.box(0.08, 1.5, 1.7, TONE.suit, { p: [0, 1.25, 0], r: [-0.18, 0, 0] });
    s.pop();
  }
  // The gondola under the belly, on four struts.
  s.box(1.0, 0.7, 2.5, TONE.hullDark, { p: [0, -2.3, 4.3] });
  s.box(1.1, 0.08, 2.6, TONE.brass, { p: [0, -1.93, 4.3] });
  for (const x of [-0.42, 0.42]) for (const z of [3.3, 5.3]) s.beam([x, -1.9, z], [x * 0.6, -1.45, z], 0.06, 0.06, TONE.hullDark);
  l.box(1.02, 0.22, 1.9, '#ffffff', { p: [0, -2.2, 4.3] });
  // A pusher screw behind it, and the eye in the nose a mooring line is made fast to.
  s.cyl(0.1, 0.1, 0.5, 5, TONE.hullDark, { p: [0, -2.3, 5.75], r: [Math.PI / 2, 0, 0] });
  s.box(1.3, 0.12, 0.05, TONE.canvas, { p: [0, -2.3, 6.0], r: [0, 0, 0.5] });
  s.torus(0.16, 0.04, 4, 6, TONE.brass, { p: [0, 0, -0.1] });
  l.ball(0.12, 6, 4, '#ffffff', { p: [0, -0.5, 0.5] });
  return { body: s.build(), lamps: l.build() };
}

export interface Airships extends System {
  /** For checks: how many are drawn, and where the one under way is. */
  readonly count: number;
  readonly cruiser: { x: number; y: number; z: number };
}

export function createAirships(ctx: GameContext): Airships {
  const still = ctx.reducedMotion;
  const props = createPropSet(ctx, 'jupiter-airships');
  const geometry = shipGeometry();

  // The mast's ring is 0.36 m in front of its axis.
  const mastFront = { x: -Math.sin(MAST.heading), z: -Math.cos(MAST.heading) };
  const ships: Ship[] = [
    // Made fast to the mast: its nose in the ring, its tail swinging a little.
    { x: MAST.x + mastFront.x * 0.5, y: MAST_HEIGHT, z: MAST.z + mastFront.z * 0.5, heading: MAST.heading + Math.PI, scale: 1, swing: 0.05, bob: 0 },
    // The two at a line, held by the nose and lying along the kerb.
    ...TENDERS.map((tender) => ({ x: tender.nose.x, y: tender.nose.y, z: tender.nose.z, heading: tenderHeading(tender), scale: tender.scale, swing: 0.07, bob: 0.14 })),
    // Under way (placed each frame).
    { x: 0, y: 0, z: 0, heading: 0, scale: 1.25, swing: 0, bob: 0 },
  ];
  const CRUISER = ships.length - 1;

  for (const tender of TENDERS) {
    props.place(makeMooringPost({ color: TONE.lamp }), { x: tender.post.x, z: tender.post.z, heading: headingTo(tender.post.x, tender.post.z, tender.nose.x, tender.nose.z) });
    props.add(makeTether({ x: tender.post.x, y: 1.0, z: tender.post.z }, tender.nose, { color: TONE.canvasShade }), props.group);
  }

  const hulls = new THREE.InstancedMesh(geometry.body, paintMaterial(), ships.length);
  hulls.name = 'jupiter-airships';
  hulls.castShadow = true;
  const lamps = new THREE.InstancedMesh(geometry.lamps, glow(TONE.lamp, 1.6), ships.length);
  lamps.name = 'jupiter-airship-lamps';
  // They are spread over the whole world and one of them moves: never culled as one small thing.
  hulls.frustumCulled = false;
  lamps.frustumCulled = false;
  props.group.add(hulls, lamps);

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const cruiser = { x: 0, y: 0, z: 0 };
  /** The round the fourth flies: its centre, its radius, its height and the seconds one round takes. */
  const ROUND = { ...at(-6, -22), radius: 142, y: 24, seconds: 300 } as const;

  const place = (i: number, elapsed: number): void => {
    const ship = ships[i];
    const phase = i * 1.7;
    const yaw = ship.heading + (still ? 0 : ship.swing * Math.sin(elapsed * 0.31 + phase));
    position.set(ship.x, ship.y + (still ? 0 : ship.bob * Math.sin(elapsed * 0.52 + phase)), ship.z);
    quaternion.setFromAxisAngle(UP, yaw);
    matrix.compose(position, quaternion, scale.setScalar(ship.scale));
    hulls.setMatrixAt(i, matrix);
    lamps.setMatrixAt(i, matrix);
  };

  const fly = (elapsed: number): void => {
    // Clockwise seen from above, starting south-west of the decks, where it lies when nothing moves.
    const a = 3.9 + (still ? 0 : (elapsed / ROUND.seconds) * TAU);
    const ship = ships[CRUISER];
    ship.x = ROUND.x + Math.sin(a) * ROUND.radius;
    ship.z = ROUND.z - Math.cos(a) * ROUND.radius;
    ship.y = ROUND.y + (still ? 0 : 2.5 * Math.sin(elapsed * 0.11));
    // Its nose points along the round.
    ship.heading = -a - Math.PI / 2;
    cruiser.x = ship.x;
    cruiser.y = ship.y;
    cruiser.z = ship.z;
  };

  fly(0);
  for (let i = 0; i < ships.length; i++) place(i, 0);
  hulls.instanceMatrix.needsUpdate = true;
  lamps.instanceMatrix.needsUpdate = true;

  return {
    count: ships.length,
    cruiser,
    update(dt, elapsed) {
      props.update(dt, elapsed);
      if (still) return;
      fly(elapsed);
      for (let i = 0; i < ships.length; i++) place(i, elapsed);
      hulls.instanceMatrix.needsUpdate = true;
      lamps.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      hulls.removeFromParent();
      lamps.removeFromParent();
      hulls.dispose();
      lamps.dispose();
      geometry.body.dispose();
      geometry.lamps.dispose();
      props.dispose();
    },
  };
}

/**
 * The Roundhouse's own things, beside the pad and the chapter boards: the Weigh pad and the
 * one board of the Wheel's own, on how the Wheel makes weight.
 *
 * THE WEIGH PAD is a scale plate let into the north-west yard. It does nothing itself: the
 * spin's readout (pack/spin.ts) comes up for a rover that stands on it and says what the
 * rover weighs at rest, which is the measure every other reading on the Wheel is a share of.
 * THE BOARD stands in the west yard and faces the pad: one card, about the WORLD. Not a word
 * of it is about the owner; its numbers are worked out from the ring's own (contract/ring.ts),
 * so they stay true if those change.
 *
 * RULES IT KEEPS. Both stand on the port's level ground, clear of the ring a rover drives
 * round the ship and of the lane (`port.blocked` is asked, and says so in the console if a
 * spot is not free). The plate lies a hand over the ground and has no collider; the board is
 * the kit's (dress/boards.ts: its stand is solid, its pad opens the written page). The kit's
 * programs only. `dispose` takes all of it. Reckoned, not seen.
 *
 * DEBUG: `window.__zemanister.systems['wheel:roundhouse'].debug`: `weigh` and `board` (where
 * each stands) and `blocked` (what a spot that was not free ran into; empty when both are).
 */
import * as THREE from 'three';
import { RING } from '../../../contract/ring';
import { makeCardBoards, type Port } from '../../../world/dress';
import { Sculpt, paintMaterial } from '../../../world/props';
import { makeGroundText } from '../../../world/text';
import type { CardData, GameContext, System } from '../../../types';
import { BOARD, CX, CZ, LIGHT, TONES, WEIGH } from './layout';

export interface Roundhouse extends System {
  readonly debug: {
    readonly weigh: { readonly x: number; readonly z: number; readonly radius: number };
    readonly board: { readonly x: number; readonly z: number };
    readonly blocked: readonly string[];
  };
}

/** Seconds to a turn, metres across, and how fast the floor goes round, for the board. */
const TURN_SECONDS = Math.round((2 * Math.PI) / RING.spin);
const ACROSS = Math.round(2 * RING.radius);
const RIM_KMH = Math.round(RING.spin * RING.radius * 3.6);

const CARD: CardData = {
  kicker: 'The Wheel',
  title: 'How the Wheel makes weight',
  body:
    `The Wheel turns once in ${TURN_SECONDS} seconds, and the turning presses everything on its floor outward, into the floor: that is all the weight there is here. ` +
    'Drive north, with the turn, and the rover goes round faster and weighs more; drive south, against it, and it weighs less, until a hop is a long float. ' +
    "Hop on the spot and the rover, a little nearer the Wheel's axis while it is in the air, goes round faster than the floor: it comes down a little north of where it left.",
  facts: [
    { label: 'One turn', value: `${TURN_SECONDS} s` },
    { label: 'Across', value: `${ACROSS} m` },
    { label: 'The floor goes round at', value: `${RIM_KMH} km/h` },
  ],
  tags: ['The Weigh pad is north of here'],
  accent: LIGHT,
};

export function createRoundhouse(ctx: GameContext, port: Port): Roundhouse {
  const blocked: string[] = [];
  const weighX = CX + WEIGH.east;
  const weighZ = CZ + WEIGH.south;
  const boardX = CX + BOARD.east - Math.sin(BOARD.heading) * BOARD.out;
  const boardZ = CZ + BOARD.south - Math.cos(BOARD.heading) * BOARD.out;
  for (const [what, x, z, room] of [['the Weigh pad', weighX, weighZ, WEIGH.radius], ['the board', boardX, boardZ, 2.4]] as const) {
    const why = port.blocked(x, z, room);
    if (why === null) continue;
    blocked.push(`${what}: ${why}`);
    console.warn(`[zemanister] the Roundhouse: ${what} stands on the ${why}`);
  }

  /* ---------------------------------------------------------- the Weigh pad */
  const plate = new Sculpt();
  plate.cyl(WEIGH.radius, WEIGH.radius, 0.02, 24, TONES.dark, { p: [0, 0.01, 0] });
  plate.sector(WEIGH.radius - 0.28, WEIGH.radius - 0.08, 0, Math.PI * 2, LIGHT, 0.024);
  // A tick every thirty degrees, as on a dial, and the plate's middle.
  for (let n = 0; n < 12; n++) {
    const angle = (n / 12) * Math.PI * 2;
    plate.box(0.08, 0.004, 0.34, TONES.hull, { p: [Math.sin(angle) * (WEIGH.radius - 0.6), 0.024, Math.cos(angle) * (WEIGH.radius - 0.6)], r: [0, angle, 0] });
  }
  plate.sector(0, 0.22, 0, Math.PI * 2, TONES.hull, 0.024);
  const plateGeometry = plate.build();
  // Pulled towards the eye, as the port's own paint is: seen from low and far it lies a hair over the floor.
  const plateMaterial = paintMaterial().clone();
  plateMaterial.polygonOffset = true;
  plateMaterial.polygonOffsetFactor = -3;
  plateMaterial.polygonOffsetUnits = -6;
  const plateMesh = new THREE.Mesh(plateGeometry, plateMaterial);
  plateMesh.name = 'wheel-weigh-pad';
  plateMesh.position.set(weighX, 0, weighZ);
  plateMesh.receiveShadow = true;
  ctx.scene.add(plateMesh);
  // Its name on the floor beside it, read by whoever comes up from the south.
  const letters = makeGroundText(TONES.hull, { name: 'wheel-weigh-letters' });
  letters.add('WEIGH', { x: weighX, z: weighZ + WEIGH.radius + 1.3, heading: 0, length: 1 });
  letters.build(ctx.scene);

  /* -------------------------------------------------------------- the board */
  const boards = makeCardBoards(ctx, [CARD], {
    at: { x: CX + BOARD.east, z: CZ + BOARD.south },
    heading: BOARD.heading,
    layout: 'row',
    radius: BOARD.out,
    accent: LIGHT,
    id: 'wheel:how',
    prompt: 'Open the written page',
  });

  return {
    update: (dt, elapsed) => boards.update(dt, elapsed),
    dispose() {
      boards.dispose();
      letters.dispose();
      plateMesh.removeFromParent();
      plateGeometry.dispose();
      plateMaterial.dispose();
    },
    debug: { weigh: { x: weighX, z: weighZ, radius: WEIGH.radius }, board: { x: boardX, z: boardZ }, blocked },
  };
}

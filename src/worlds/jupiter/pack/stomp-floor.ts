/**
 * What the Spark stomp leaves on the decks when nobody is playing: the outline of its floor
 * painted on the main deck, its name in front of the mark, and at the port a small board with
 * the best so far and the three marks.
 *
 * All of it is drawn only (the deck's own slab is what is driven on), except the board's
 * stand, which is solid.
 */
import * as THREE from 'three';
import type { CardData, GameContext } from '../../../types';
import { Sculpt, paintMaterial } from '../../../world/props';
import { makeGroundText, makeTextPanel } from '../../../world/text';
import { FLOOR, MARK, PAD_KEEP, TONE, at } from './layout';

const TAU = Math.PI * 2;

/** Where the stomp's second start pad lies, at the port; the board stands beside it. */
export const PORT_PAD = at(-15.5, 65);

export interface StompFloor {
  /** Print the board again (a new best). */
  show(card: CardData): void;
  dispose(): void;
}

/** `breath` is the site's slice point: the paint is sculpted in pieces. */
export async function createStompFloor(ctx: GameContext, parent: THREE.Object3D, breath: () => Promise<void>): Promise<StompFloor> {
  // The outline: dashes round the floor's circle where it is the edge, and along the arc the
  // pad's ground cuts out of it.
  const paint = new Sculpt();
  const dash = (cx: number, cz: number, radius: number): void => {
    const step = 4 / radius;
    for (let a = 0; a < TAU; a += step) {
      const mid = a + step * 0.3;
      const x = cx + Math.sin(mid) * radius;
      const z = cz - Math.cos(mid) * radius;
      // Only where this circle is the floor's edge: not the floor's circle inside the pad's
      // ground, nor the pad's circle outside the floor.
      if (Math.hypot(x - FLOOR.x, z - FLOOR.z) > FLOOR.radius + 0.7) continue;
      if (Math.hypot(x - PAD_KEEP.x, z - PAD_KEEP.z) < PAD_KEEP.radius - 0.7) continue;
      // The sculptor's angles run from east towards north; these bearings run from north towards east.
      paint.sector(radius - 0.13, radius + 0.13, Math.PI / 2 - (a + step * 0.6), Math.PI / 2 - a, TONE.mark, 0);
    }
  };
  paint.push({ p: [FLOOR.x, 0, FLOOR.z] });
  dash(FLOOR.x, FLOOR.z, FLOOR.radius);
  // Two faint rings inside it: the floor reads as a target.
  for (const r of [12, 24]) paint.sector(r - 0.05, r + 0.05, 0, TAU, '#6f7f9c', 0);
  paint.pop();
  await breath();
  paint.push({ p: [PAD_KEEP.x, 0, PAD_KEEP.z] });
  dash(PAD_KEEP.x, PAD_KEEP.z, PAD_KEEP.radius);
  paint.pop();
  // A ring and four ticks round the mark.
  paint.push({ p: [MARK.x, 0, MARK.z] });
  paint.sector(3.0, 3.25, 0, TAU, TONE.markPale, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4;
    paint.box(0.22, 0.004, 1.6, TONE.markPale, { p: [Math.sin(a) * 4.4, 0, -Math.cos(a) * 4.4], r: [0, -a, 0] });
  }
  paint.pop();
  await breath();
  const paintGeometry = paint.build();
  // The kit's paint, pulled towards the eye as the port's own markings are, or it would
  // flicker against the slab it lies on.
  const paintFlat = paintMaterial().clone();
  paintFlat.polygonOffset = true;
  paintFlat.polygonOffsetFactor = -3;
  paintFlat.polygonOffsetUnits = -6;
  const markings = new THREE.Mesh(paintGeometry, paintFlat);
  markings.name = 'jupiter-stomp-floor';
  markings.position.y = 0.016;
  markings.receiveShadow = true;
  parent.add(markings);
  await breath();

  const lettering = makeGroundText(TONE.markPale, { lift: 0.03, name: 'jupiter-stomp-lettering' });
  // Read by whoever drives up from the port, and from the mark itself.
  lettering.add('SPARK STOMP', { x: MARK.x, z: MARK.z + 8.6, heading: 0, length: 1.5 });
  lettering.build(parent);
  await breath();

  // The board: west of the port's pad, facing east, read from the pad and from the lane.
  const board = makeTextPanel({ title: 'Spark stomp' }, { width: 3.2, height: 1.5, theme: 'dark', accent: TONE.spark, resolution: ctx.quality.settings.detail >= 0.9 ? 640 : 448 });
  const stand = new Sculpt();
  stand.box(0.9, 0.12, 0.6, '#2a2f3a', { p: [0, 0.09, 0.1] });
  stand.box(0.14, 1.1, 0.14, '#2a2f3a', { p: [0, 0.68, 0.1] });
  stand.box(3.44, 1.74, 0.1, '#3d4658', { p: [0, 1.95, 0.06] });
  const standGeometry = stand.build();
  const standMesh = new THREE.Mesh(standGeometry, paintMaterial());
  standMesh.castShadow = true;
  const boardGroup = new THREE.Group();
  boardGroup.name = 'jupiter-stomp-board';
  board.object.position.set(0, 1.95, 0);
  boardGroup.add(standMesh, board.object);
  boardGroup.position.set(PORT_PAD.x - 3.6, 0, PORT_PAD.z);
  boardGroup.rotation.y = -Math.PI / 2;
  parent.add(boardGroup);
  // From 3 cm up, like everything solid that stands on a deck.
  const collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cuboid(0.12, 1.3, 1.72), { position: { x: PORT_PAD.x - 3.66, y: 1.36, z: PORT_PAD.z } });

  return {
    show: (card) => board.setCard(card),
    dispose() {
      ctx.physics.removeStatic(collider);
      markings.removeFromParent();
      boardGroup.removeFromParent();
      lettering.dispose();
      board.dispose();
      standGeometry.dispose();
      paintGeometry.dispose();
      paintFlat.dispose();
    },
  };
}

/**
 * THE LEE: Neptune's landing place, the yard behind the windbreak wall.
 *
 * The ramp comes down to the south of the pad into still air. Ahead, past the rocket, the
 * wall curves round the whole north of the yard, and the one gap in it is the Gale Gate: two
 * towers, a gantry that names the Gust dash, two wind socks standing straight out above the
 * wall's top, and the pier beyond running dead upwind to the Whistle. East, through the gap
 * between the decks, stand the Kitefolk's windmill houses; west, the Streamer Grove. A
 * fingerpost by the lane points at all three, and the chapter's boards stand east of the lane.
 *
 * The yard's own rim is a low solid parapet; the two side decks have rails that break.
 *
 * Built in slices inside the port's site: the pad and the boards (the kit's), then the wall,
 * the rails, and the small things.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS } from '../../../config';
import { deckRim, makeChapterBoards, makeDeckLamp, makePort, makeRailing, makeWindSock, onDeck } from '../../../world/dress';
import { Sculpt, createPropSet, headingTo, lit, makeSignpost, painted, type Placement } from '../../../world/props';
import { makeGroundText, makeLabel } from '../../../world/text';
import type { GameContext } from '../../../types';
import type { ChapterSite } from '../../../world/dress/exhibit';
import { DASH, GATE, GROVE, LEE, VILLAGE, WALL } from '../course';
import { NEPTUNE_WIND } from '../../../world/life/plants/worlds/neptune';
import { stripe } from './paint';
import { VILLAGE_WALL, arcPanels, panelCollider, sculptPanel, unshadowed, wallStretches } from './panels';
import { TONE } from './tones';

/** The parapet round the yard's south: between the bearings (from the Lee's centre) at which the village and the grove join, and its height. */
const PARAPET = { from: 113, to: 246, height: 1.05 } as const;
/** Bearings (from the Lee's centre) of the two socks at the south rim: either side of the lane, between the lamps. */
const SOUTH_SOCKS = [163, 204] as const;

export async function createLee(ctx: GameContext, deckPaint: THREE.Material, breath: (label?: string) => Promise<void>): Promise<ChapterSite> {
  const accent = WORLDS.neptune.words.accent;
  const undo: (() => void)[] = [];
  const updates: ((dt: number, elapsed: number) => void)[] = [];
  const colliders: RAPIER.Collider[] = [];
  undo.push(() => {
    for (const collider of colliders) ctx.physics.removeStatic(collider);
    colliders.length = 0;
  });

  try {
    // No marker from the kit: its sock cannot be told which way this wind blows. The pack's own stand at the gate.
    const port = makePort(ctx, 'neptune', { marker: false });
    undo.push(() => port.dispose());
    updates.push((dt, t) => port.update(dt, t));
    await breath('neptune:lee boards');

    const boards = makeChapterBoards(ctx, 'neptune', port.spots.boards);
    undo.push(() => boards.dispose());
    updates.push((dt, t) => boards.update(dt, t));
    await breath('neptune:lee wall');

    const props = createPropSet(ctx, 'neptune-lee');
    undo.push(() => props.dispose());
    updates.push((dt, t) => props.update(dt, t));

    /* ------------------------------------------------------------ the wall */
    const s = new Sculpt();
    const l = new Sculpt();
    const stretches = wallStretches();
    for (const spot of [...stretches.east, ...stretches.west, ...stretches.village]) {
      sculptPanel(s, spot);
      colliders.push(panelCollider(ctx, spot));
    }
    // The gate: a tower either side, a gantry between them. Tall enough that the gantry and
    // its name are over the chase camera's view when the rover stands on the start mark beyond.
    const towerH = WALL.height + 3.6;
    const towerX = GATE.half + 0.9;
    for (const side of [-1, 1]) {
      const x = GATE.x + side * towerX;
      s.box(2.1, 0.5, 2.1, TONE.navy, { p: [x, 0.28, GATE.z] });
      s.box(1.6, towerH - 0.5, 1.6, TONE.ice, { p: [x, 0.5 + (towerH - 0.5) / 2, GATE.z] });
      s.box(1.66, 0.5, 1.66, TONE.blue, { p: [x, towerH - 1.5, GATE.z] });
      s.box(1.9, 0.3, 1.9, TONE.navy, { p: [x, towerH + 0.15, GATE.z] });
      l.box(1.1, 0.34, 1.1, TONE.white, { p: [x, towerH + 0.47, GATE.z] });
      // A lit strip down the inner corner: the gate reads from the pad as two bright lines.
      l.box(0.1, towerH - 1.2, 0.1, TONE.white, { p: [x - side * 0.82, 0.6 + (towerH - 1.2) / 2, GATE.z + 0.82] });
      colliders.push(ctx.physics.addStaticBox({ x, y: towerH / 2 + 0.03, z: GATE.z }, { x: 0.9, y: towerH / 2 - 0.03, z: 0.9 }));
    }
    s.box(towerX * 2, 0.34, 0.5, TONE.navy, { p: [GATE.x, towerH - 0.3, GATE.z] });
    s.box(towerX * 2, 0.1, 0.62, TONE.blue, { p: [GATE.x, towerH - 0.08, GATE.z] });
    // The yard's own rim is a low solid parapet: the ramp points straight at it, and a first
    // push on the throttle should not end over the edge. It is open where the two side decks join.
    for (const spot of arcPanels(LEE.x, LEE.z, LEE.radius - 0.6, PARAPET.from, PARAPET.to, PARAPET.height, 4.2)) {
      sculptPanel(s, spot);
      colliders.push(panelCollider(ctx, spot));
    }
    const wallGeometry = s.build();
    const lampGeometry = l.build();
    const wall = painted(wallGeometry);
    wall.name = 'neptune-wall';
    props.group.add(wall, lit(lampGeometry, TONE.signal, 1.6));
    undo.push(() => {
      wallGeometry.dispose();
      lampGeometry.dispose();
    });
    // The name of what lies beyond, hung under the gantry and read from both sides.
    const banner = makeLabel('GUST DASH', { height: 0.8, plate: TONE.navy, color: TONE.ice, weight: 700, letterSpacing: 0.08, doubleSided: true, fontSize: 80 });
    banner.object.position.set(GATE.x, towerH - 1.0, GATE.z);
    props.group.add(banner.object);
    undo.push(() => banner.dispose());
    await breath('neptune:lee rails');

    /* ------------------------------------------------------------ the rails */
    // Rails that break when rammed round the open rims of the two side decks; the kit leaves
    // the edge open where two decks join.
    const rails: Placement[] = [
      ...deckRim(ctx, [VILLAGE.x, VILLAGE.z], VILLAGE.radius, { from: VILLAGE_WALL.to + 6, to: 360 + VILLAGE_WALL.from - 4 }),
      ...deckRim(ctx, [GROVE.x, GROVE.z], GROVE.radius),
    ];
    if (rails.length > 0) props.row(() => makeRailing({ length: 3, color: accent }), rails);
    await breath('neptune:lee lamps');

    // Lamps round the yard, their arms in over the deck.
    const lamps = deckRim(ctx, [LEE.x, LEE.z], LEE.radius, { from: 110, to: 262, spacing: 19, inset: 1.7 });
    if (lamps.length > 0) props.row(() => makeDeckLamp({ color: TONE.signal, halo: false, pool: false }), lamps);

    /* ------------------------------------------------------- the small things */
    // Two socks outside the gate, tall enough to fly over the wall: straight out, always.
    for (const side of [-1, 1]) {
      const x = GATE.x + side * (towerX + 1.6);
      const z = GATE.z - 2.2;
      if (!onDeck(ctx, x, z, 0.5)) continue;
      props.place(unshadowed(makeWindSock({ height: 10.6, color: TONE.amber, heading: NEPTUNE_WIND, strength: 1 })), { x, z });
    }
    // And one in the yard, where it hangs: this is the Lee.
    const limp = { x: LEE.x - 20.5, z: LEE.z - 15 };
    if (port.blocked(limp.x, limp.z, 0.8) === null) props.place(unshadowed(makeWindSock({ height: 5.2, color: TONE.amber, heading: NEPTUNE_WIND, strength: 0.12 })), limp);
    // And two on tall poles at the yard's south rim, up in the gale that passes over the wall.
    // The ramp comes down facing them: the wall, the gate and the pier are behind the rocket.
    for (const bearing of SOUTH_SOCKS) {
      const a = (bearing * Math.PI) / 180;
      const x = LEE.x + Math.sin(a) * (LEE.radius - 2.6);
      const z = LEE.z - Math.cos(a) * (LEE.radius - 2.6);
      if (port.blocked(x, z, 0.8) !== null || !onDeck(ctx, x, z, 0.5)) continue;
      props.place(unshadowed(makeWindSock({ height: 7.8, color: TONE.amber, heading: NEPTUNE_WIND, strength: 1 })), { x, z });
    }

    // The fingerpost by the lane.
    const post = { x: LEE.x + 8.6, z: LEE.z + 11.6 };
    if (port.blocked(post.x, post.z, 0.6) === null) {
      props.place(
        makeSignpost({
          boards: [
            { text: 'Gust dash', direction: headingTo(post.x, post.z, GATE.x, GATE.z), color: accent },
            { text: 'Kitefolk village', direction: headingTo(post.x, post.z, VILLAGE.x, VILLAGE.z) },
            { text: 'Streamer grove', direction: headingTo(post.x, post.z, GROVE.x, GROVE.z) },
          ],
        }),
        post,
      );
    }

    // Paint on the deck: the way to the gate, and the names of the two side decks where they join.
    const paint = new Sculpt();
    for (let i = 0; i < 3; i++) {
      // Chevrons pointing at the gate.
      const z = DASH.pad.z + 5.5 + i * 2.6;
      stripe(paint, GATE.x - 1.5, z + 0.4, GATE.x, z - 0.25, 0.55, TONE.frost, 0.024);
      stripe(paint, GATE.x + 1.5, z + 0.4, GATE.x, z - 0.25, 0.55, TONE.frost, 0.024);
    }
    const paintGeometry = paint.build();
    const painting = new THREE.Mesh(paintGeometry, deckPaint);
    painting.name = 'neptune-lee-paint';
    painting.receiveShadow = true;
    props.group.add(painting);
    undo.push(() => paintGeometry.dispose());

    const words = makeGroundText(TONE.ice, { name: 'neptune-lee-words' });
    words.add('VILLAGE', { x: LEE.x + 25.5, z: VILLAGE.z, heading: -Math.PI / 2, length: 1.3 });
    words.add('GROVE', { x: LEE.x - 25.5, z: GROVE.z, heading: Math.PI / 2, length: 1.3 });
    words.build(props.group);
    undo.push(() => words.dispose());

    return {
      port,
      boards,
      update(dt, elapsed) {
        for (let i = 0; i < updates.length; i++) updates[i](dt, elapsed);
      },
      dispose() {
        for (let i = undo.length - 1; i >= 0; i--) undo[i]();
        undo.length = 0;
      },
    };
  } catch (err) {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
    throw err;
  }
}

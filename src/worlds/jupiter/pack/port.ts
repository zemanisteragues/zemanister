/**
 * Stormwatch Deck, the landing place: the kit's pad and chapter board, and round them what
 * makes it this world's.
 *
 *   the watch      a lookout on four legs east of the pad, with a lit cabin, a spinning
 *                  wind gauge and a lightning rod: the thing the deck is named for.
 *   the way        a fingerpost at the end of the lane, and a trail of chevrons painted on
 *                  the plating from there round the west of the pad to the floor of the
 *                  Spark stomp on the main deck (its second start pad lies beside the trail).
 *   cargo          a few crates to shove about; over the kerb they are gone for a while.
 *   ground crew    two Gasfarers who keep to the east yard and watch the rover go by.
 *
 * What stands out past the kerb (the kelp, the airship at its line) belongs to the world.
 */
import * as THREE from 'three';
import type { GameContext } from '../../../types';
import type { ChapterSite } from '../../../world/dress/exhibit';
import { makeChapterBoards, makePort, onDeck } from '../../../world/dress';
import type { Beings } from '../../../world/life';
import type { Fence } from '../../../world/life/fence';
import { Sculpt, asProp, createPropSet, headingTo, keepLive, lit, makeCrate, makeSignpost, paintMaterial, painted } from '../../../world/props';
import { deckKeepOff, muster } from './folk';
import { EAST, EYE, MARK, TONE, WORLD, at } from './layout';
import { RADIO, SIGNAL } from './radio';

const TAU = Math.PI * 2;

/** The lookout: legs, a deck with a rail, a round cabin with a band of lit windows, a pointed roof and its instruments. */
function makeWatch(still: boolean): { object: THREE.Group; update(dt: number): void; dispose(): void } {
  const s = new Sculpt();
  const l = new Sculpt();
  const steel = '#4a5466';
  const DECK = 4.1;
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    s.box(0.5, 0.14, 0.5, '#2a2f3a', { p: [sx * 1.15, 0.1, sz * 1.15] });
    s.beam([sx * 1.15, 0.16, sz * 1.15], [sx * 0.72, DECK, sz * 0.72], 0.16, 0.16, steel);
  }
  // Braces between the legs, crossed.
  for (let i = 0; i < 4; i++) {
    const a = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i];
    const b = [[-1, -1], [1, -1], [1, 1], [-1, 1]][(i + 1) % 4];
    s.beam([a[0] * 1.08, 0.8, a[1] * 1.08], [b[0] * 0.82, 3.2, b[1] * 0.82], 0.07, 0.07, TONE.brass);
    s.beam([b[0] * 1.08, 0.8, b[1] * 1.08], [a[0] * 0.82, 3.2, a[1] * 0.82], 0.07, 0.07, TONE.brass);
  }
  // The deck and its rail.
  s.cyl(1.75, 1.75, 0.16, 8, '#3d4658', { p: [0, DECK + 0.08, 0] });
  s.torus(1.68, 0.04, 4, 8, TONE.canvas, { p: [0, DECK + 0.95, 0], r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    s.box(0.06, 0.8, 0.06, TONE.canvas, { p: [Math.sin(a) * 1.62, DECK + 0.56, Math.cos(a) * 1.62] });
  }
  // The cabin: canvas below the windows, orange above, under a pointed roof.
  s.lathe([[1.12, DECK + 0.16], [1.18, DECK + 0.72]], 8, TONE.canvas);
  l.cyl(1.19, 1.19, 0.46, 8, '#ffffff', { p: [0, DECK + 0.95, 0] }, true);
  s.lathe([[1.18, DECK + 1.18], [1.12, DECK + 1.5]], 8, TONE.suit);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    s.box(0.1, 0.5, 0.1, '#3d4658', { p: [Math.sin(a) * 1.2, DECK + 0.95, Math.cos(a) * 1.2], r: [0, a, 0] });
  }
  s.lathe([[1.5, DECK + 1.46], [0.9, DECK + 2.0], [0.1, DECK + 2.55]], 8, TONE.suit);
  s.lathe([[1.5, DECK + 1.46], [1.55, DECK + 1.4], [1.12, DECK + 1.5]], 8, TONE.brass);
  // The mast: a lightning rod with a lit ball, and under it the bearing of the wind gauge.
  const TOP = DECK + 4.6;
  s.cyl(0.035, 0.06, TOP - DECK - 2.5, 5, steel, { p: [0, (TOP + DECK + 2.5) / 2, 0] });
  l.ball(0.13, 6, 4, '#ffffff', { p: [0, TOP + 0.1, 0] });
  // A ladder up one face.
  for (let y = 0.5; y < DECK; y += 0.42) {
    const k = y / DECK;
    s.box(0.5, 0.04, 0.04, TONE.canvas, { p: [0, y, -(1.15 - 0.43 * k) - 0.1] });
  }
  for (const x of [-0.27, 0.27]) s.beam([x, 0.2, -1.25], [x, DECK, -0.82], 0.05, 0.05, TONE.canvas);

  // The wind gauge: three cups on arms, turning.
  const g = new Sculpt();
  g.cyl(0.07, 0.07, 0.16, 6, TONE.brass);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    g.beam([0, 0, 0], [Math.sin(a) * 0.62, 0, Math.cos(a) * 0.62], 0.035, 0.035, steel);
    g.ball(0.14, 6, 4, TONE.suit, { p: [Math.sin(a) * 0.62, 0, Math.cos(a) * 0.62], r: [0, a + Math.PI / 2, Math.PI / 2] }, 0, Math.PI / 2);
  }

  const body = s.build();
  const glass = l.build();
  const cups = g.build();
  const group = new THREE.Group();
  group.name = 'jupiter-watch';
  const gauge = keepLive(painted(cups));
  gauge.position.y = DECK + 3.5;
  group.add(painted(body), lit(glass, TONE.lamp, 1.5), gauge);
  // The legs as one block the rover is turned aside by, from 3 cm up.
  asProp(group, 'jupiter-watch', [{ shape: 'box', half: [1.4, DECK / 2 - 0.02, 1.4], at: [0, DECK / 2 + 0.02, 0] }]);
  return {
    object: group,
    update(dt) {
      if (!still) gauge.rotation.y += dt * 2.6;
    },
    dispose() {
      body.dispose();
      glass.dispose();
      cups.dispose();
    },
  };
}

/** Chevrons painted along a line of points, each pointing the way the line runs. */
function paintTrail(s: Sculpt, points: readonly (readonly [number, number])[], pitch: number, tone: string): void {
  let carry = pitch * 0.5;
  for (let i = 0; i + 1 < points.length; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const length = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / length;
    const uz = (bz - az) / length;
    for (; carry < length; carry += pitch) {
      const x = ax + ux * carry;
      const z = az + uz * carry;
      // Two short bars that meet at the tip.
      for (const side of [-1, 1]) {
        const ox = -uz * side;
        const oz = ux * side;
        const tip = [x + ux * 0.55, 0, z + uz * 0.55] as const;
        const heel = [x + ux * 0.2, 0, z + uz * 0.2] as const;
        const outHeel = [x + ox * 0.62 - ux * 0.5, 0, z + oz * 0.62 - uz * 0.5] as const;
        const outTip = [x + ox * 0.62 - ux * 0.15, 0, z + oz * 0.62 - uz * 0.15] as const;
        // Wound so that both bars face up.
        if (side > 0) s.quad(tip, heel, outHeel, outTip, tone);
        else s.quad(outTip, outHeel, heel, tip, tone);
      }
    }
    carry -= length;
  }
}

export interface PortOptions {
  folk: Beings | null;
  fence: Fence;
  /** The site's own slice point (`host.breath`): the pieces between two of them are what its build is measured in. */
  breath(): Promise<void>;
}

export async function createPort(ctx: GameContext, opts: PortOptions): Promise<ChapterSite> {
  const still = ctx.reducedMotion;
  // A world with air: a wind sock stands where the beacon would.
  const port = makePort(ctx, WORLD, { marker: 'sock' });
  await opts.breath();
  const boards = makeChapterBoards(ctx, WORLD, port.spots.boards);
  await opts.breath();

  const props = createPropSet(ctx, 'jupiter-port-own');
  const keepOff = deckKeepOff(ctx, opts.fence, (x, z, margin) => port.blocked(x, z, margin) !== null);

  // The watch stands in the east yard, turned so its ladder faces the pad.
  const yard = port.spots.east.room >= 2.4 ? port.spots.east : port.spots.northEast;
  const watch = makeWatch(still);
  props.place(watch, { x: yard.x, z: yard.z, heading: headingTo(yard.x, yard.z, port.pad.x, port.pad.z) });
  keepOff.claim(yard.x, yard.z, 2.4);
  await opts.breath();

  // The fingerpost: west of the lane's end, ahead and to the right of whoever comes down the
  // ramp, and out of the way of the view north from the spawn.
  const post = at(-10.6, 70.4);
  const settlement = at(107, -20);
  if (port.blocked(post.x, post.z, 0.5) === null) {
    props.place(
      makeSignpost({
        boards: [
          { text: 'Spark stomp', direction: headingTo(post.x, post.z, MARK.x, MARK.z), color: TONE.spark },
          { text: 'Storm radio', direction: headingTo(post.x, post.z, RADIO.x, RADIO.z), color: SIGNAL },
          { text: 'Eye Balcony', direction: headingTo(post.x, post.z, EYE.x, EYE.z) },
          { text: 'Moorings', direction: headingTo(post.x, post.z, settlement.x, settlement.z), color: TONE.lamp },
        ],
      }),
      { x: post.x, z: post.z },
    );
    keepOff.claim(post.x, post.z, 0.8);
  }

  // The trail: from the lane's end, past the stomp's pad at the port, round the west of the
  // pad's ring and up onto the main deck. Drawn only, a hair over the plating.
  const trail = new Sculpt();
  const way: (readonly [number, number])[] = [[-6.2, 69.2], [-11.6, 67.2], [-21, 58.5], [-24, 46], [-22.5, 33], [-16.5, 22.5], [-8, 12.5], [-1.2, 5.2]];
  paintTrail(
    trail,
    way.map(([east, south]) => {
      const p = at(east, south);
      return [p.x, p.z] as const;
    }),
    2.6,
    TONE.spark,
  );
  await opts.breath();
  const trailGeometry = trail.build();
  const paintFlat = paintMaterial().clone();
  paintFlat.polygonOffset = true;
  paintFlat.polygonOffsetFactor = -3;
  paintFlat.polygonOffsetUnits = -6;
  const trailMesh = new THREE.Mesh(trailGeometry, paintFlat);
  trailMesh.name = 'jupiter-port-trail';
  trailMesh.position.y = 0.018;
  props.group.add(trailMesh);
  await opts.breath();

  // Cargo by the watch: loose, and heavy to shove.
  const cargo: readonly (readonly [number, number, 'small' | 'medium' | 'large', 'orange' | 'hull' | 'dark'])[] = [
    [3.6, 3.2, 'medium', 'orange'],
    [4.9, 2.4, 'small', 'hull'],
    [3.9, 4.6, 'large', 'dark'],
    [5.4, 3.9, 'small', 'orange'],
  ];
  for (const [east, south, size, tone] of cargo) {
    const x = yard.x + east;
    const z = yard.z + south;
    if (port.blocked(x, z, 0.9) !== null || !onDeck(ctx, x, z, 1.2)) continue;
    props.spawn(makeCrate({ size, tone }), { x, z, heading: (east * 1.3) % TAU });
    keepOff.claim(x, z, 0.9);
  }

  await opts.breath();

  // The ground crew: at the foot of the watch, by the cargo, and looking out over the kerb.
  const crew = muster(ctx, opts.folk, {
    count: 2,
    center: [yard.x + 1.5, yard.z + 2],
    radius: 9,
    seed: 4107,
    keepOff,
    spots: [
      { x: yard.x - 2.6, z: yard.z + 2.6, kind: 'mend', faceAt: [yard.x, yard.z] },
      { x: yard.x + 2.6, z: yard.z + 5.6, kind: 'carry', faceAt: [yard.x + 4.4, yard.z + 3.4] },
      { x: yard.x + 7, z: yard.z - 1, kind: 'gaze', faceAt: [EAST.x, EAST.z] },
      { x: yard.x + 1, z: yard.z - 4.4, kind: 'idle', faceAt: [port.pad.x, port.pad.z] },
      { x: yard.x + 6.2, z: yard.z + 6.4, kind: 'rest', faceAt: [port.pad.x, port.pad.z] },
    ],
    faceAt: [port.pad.x, port.pad.z],
  });

  return {
    port,
    boards,
    update(dt, elapsed) {
      port.update(dt, elapsed);
      boards.update(dt, elapsed);
      props.update(dt, elapsed);
      crew?.update(dt, elapsed);
    },
    dispose() {
      crew?.dispose();
      trailMesh.removeFromParent();
      trailGeometry.dispose();
      paintFlat.dispose();
      props.dispose();
      boards.dispose();
      port.dispose();
    },
  };
}

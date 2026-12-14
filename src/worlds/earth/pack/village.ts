/**
 * The fishing village at the top of the west beach, and its jetty.
 *
 * The lane from the port ends at the village's edge; a street runs on through it, huts on
 * both sides, down to the sand and out along the jetty over the water. The Holiday-makers who
 * like it quiet have taken the huts: they mend nets, turn the catch on the racks, sit by the
 * boats. The settlement itself is the life kit's (its site, its beings, its lamps); what is
 * here is what it is made of.
 *
 * The jetty is a place of its own: a plank deck the rover can drive out on, two boats riding
 * the swell beside it, and nothing at its end but the sea. Not on the way to anything.
 */
import * as THREE from 'three';
import type { GameContext, System, WorldHost } from '../../../types';
import { declareSettlement, type Beings, type Settlement, type SpeciesDef } from '../../../world/life';
import { Sculpt, disposeProp, makeLampPost, painted } from '../../../world/props';
import { JETTY } from './layout';
import { BLUE, RED, WARM, WOOD, WOOD_DARK, WOOD_PALE, makeBoat, makeDryingRack, makeFisherHut, makeNetFrame, makePots, makeSignalMast, type Shapes } from './things';

export function declareVillage(host: WorldHost, beings: Beings | null, people: readonly SpeciesDef[], shapes: Shapes): Settlement {
  return declareSettlement(host, {
    beings,
    id: 'earth:village',
    label: 'Airing the fishing huts',
    // A street from the lane's end to the beach, huts either side of it.
    layout: { kind: 'row', bearing: 90, facing: 180 },
    // Four huts and two sheds: more than one side of the street holds, so they face each other across it.
    dwellings: [
      { make: (i) => makeFisherHut(shapes, i), count: 4, radius: 2.5, door: 3.5 },
      { make: (i) => makeFisherHut(shapes, i + 1), count: 2, radius: 2.3, door: 3.3 },
    ],
    // All of it beside the huts or out at the rim: the street stays clear to drive down to the jetty.
    furniture: [
      { make: () => makeBoat(shapes, BLUE), count: 1, radius: 1.5, spot: 'mend', where: 'rim' },
      { make: () => makeDryingRack(shapes), count: 2, radius: 1.3, spot: 'tend', where: 'doors' },
      { make: () => makeNetFrame(shapes), count: 1, radius: 1.1, spot: 'mend', where: 'doors' },
      { make: (i) => makePots(shapes, i), count: 1, radius: 0.75, spot: 'carry', where: 'doors' },
    ],
    lights: { color: WARM, count: 4, height: 1.6 },
    // Two of each of the first two peoples, one of each of the rest: the kit thins the counts as detail falls.
    people: people.map((species, i) => ({ species, count: i < 2 ? 2 : 1 })),
    skyline: [{ make: () => makeSignalMast(shapes), radius: 0.8, offset: [-10.5, 5.5] }],
  });
}

/** Build what the village is made of ahead of its place: called piece by piece while the world loads. */
export function shapeVillage(shapes: Shapes): (() => void)[] {
  return [
    () => [0, 1, 2].forEach((variant) => makeFisherHut(shapes, variant)),
    () => {
      makeBoat(shapes, BLUE);
      makeBoat(shapes, BLUE, true);
      makeBoat(shapes, RED, true);
    },
    () => {
      makeDryingRack(shapes);
      makeNetFrame(shapes);
      makePots(shapes, 0);
      makePots(shapes, 1);
      makeSignalMast(shapes);
    },
  ];
}

/** The jetty, as a site: built when the rover comes near the village. */
export function declareJetty(host: WorldHost, shapes: Shapes): void {
  const [x0, z0] = JETTY.from;
  const [x1, z1] = JETTY.to;
  host.site({ id: 'earth:jetty', center: [(x0 + x1) / 2, (z0 + z1) / 2], radius: 18, label: 'Planking the jetty' }, async (site) => {
    await site.install('earth:jetty', 'Planking the jetty', (ctx) => createJetty(ctx, shapes));
  });
}

function createJetty(ctx: GameContext, shapes: Shapes): System {
  const [x0, z0] = JETTY.from;
  const [x1, z1] = JETTY.to;
  const length = Math.hypot(x1 - x0, z1 - z0);
  const ux = (x1 - x0) / length;
  const uz = (z1 - z0) / length;
  // Along its own X from the land end; turned so that X runs out to sea.
  const turn = Math.atan2(-uz, ux);
  const half = JETTY.width / 2;
  const sea = ctx.water.bodyAt(x1, z1);
  const level = sea ? sea.level : -0.6;
  // The first stretch climbs from the sand to the deck's height; the rest is level.
  const landY = ctx.terrain.heightAt(x0, z0) + 0.04;
  const ramp = 6;
  const deck = JETTY.deck;

  const root = new THREE.Group();
  root.name = 'earth-jetty';
  root.position.set(x0, 0, z0);
  root.rotation.y = turn;
  ctx.scene.add(root);

  const s = new Sculpt();
  const boards = Math.round(length / 0.5);
  for (let i = 0; i < boards; i++) {
    const x = (i + 0.5) * (length / boards);
    const y = x < ramp ? landY + ((deck - landY) * x) / ramp : deck;
    s.box(length / boards - 0.04, 0.08, JETTY.width, i % 3 === 0 ? WOOD_PALE : WOOD, { p: [x, y - 0.04, 0], r: [0, 0, x < ramp ? Math.atan2(deck - landY, ramp) : 0] });
  }
  // Stringers, a kerb each side, and a pile every four metres down to the bed.
  for (const side of [-1, 1]) {
    s.box(length - ramp, 0.16, 0.16, WOOD_DARK, { p: [ramp + (length - ramp) / 2, deck - 0.16, side * (half - 0.25)] });
    s.box(length - ramp, 0.14, 0.14, WOOD_DARK, { p: [ramp + (length - ramp) / 2, deck + 0.07, side * (half - 0.07)] });
    for (let x = ramp; x <= length + 0.01; x += 4) {
      const wx = x0 + ux * x - uz * side * half;
      const wz = z0 + uz * x + ux * side * half;
      const bed = Math.min(ctx.terrain.heightAt(wx, wz), deck - 0.3);
      const tall = deck + 0.55 - bed;
      s.cyl(0.13, 0.15, tall, 6, WOOD_DARK, { p: [x, bed + tall / 2, side * half] });
      s.cyl(0.16, 0.16, 0.08, 6, WOOD_PALE, { p: [x, deck + 0.57, side * half] });
    }
  }
  // The end: a cross rail to stop nobody, and a ladder down to the water.
  s.box(0.14, 0.14, JETTY.width, WOOD_DARK, { p: [length - 0.07, deck + 0.07, 0] });
  for (const dz of [-0.25, 0.25]) s.box(0.07, 1.6, 0.07, WOOD_DARK, { p: [length + 0.1, deck - 0.6, half - 0.8 + dz] });
  for (let i = 0; i < 4; i++) s.box(0.06, 0.05, 0.5, WOOD, { p: [length + 0.1, deck - 0.2 - i * 0.35, half - 0.8] });
  const planks = s.build();
  root.add(painted(planks));

  // Solid: the level deck and the ramp up to it, as two slabs.
  const colliders = [
    ctx.physics.addStaticBox({ x: x0 + ux * (ramp + (length - ramp) / 2), y: deck - 0.15, z: z0 + uz * (ramp + (length - ramp) / 2) }, { x: (length - ramp) / 2, y: 0.15, z: half }, turn),
  ];
  const slope = Math.atan2(deck - landY, ramp);
  const rampLength = Math.hypot(ramp, deck - landY);
  const rampTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, slope, 'YXZ'));
  const offX = (ramp / 2) + Math.sin(slope) * 0.15;
  colliders.push(
    ctx.physics.addStatic(ctx.rapier.ColliderDesc.cuboid(rampLength / 2 + 0.05, 0.15, half), {
      position: { x: x0 + ux * offX, y: (landY + deck) / 2 - 0.15 * Math.cos(slope), z: z0 + uz * offX },
      rotation: { x: rampTurn.x, y: rampTurn.y, z: rampTurn.z, w: rampTurn.w },
    }),
  );

  // A lamp at the far end, standing on the deck (the kit stands things on the terrain: here that is the sea bed).
  const lampX = x0 + ux * (length - 1.2) - uz * (half - 0.45);
  const lampZ = z0 + uz * (length - 1.2) + ux * (half - 0.45);
  const lamp = makeLampPost({ height: 2.6, color: WARM, pool: false });
  lamp.position.set(lampX, deck, lampZ);
  ctx.scene.add(lamp);
  colliders.push(ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(1.3, 0.1), { position: { x: lampX, y: deck + 1.3, z: lampZ } }));

  // Two boats tied up beside it, riding the swell.
  const boats = [
    { object: makeBoat(shapes, BLUE, true), along: length * 0.62, side: 1, turn: 0.2 },
    { object: makeBoat(shapes, RED, true), along: length * 0.84, side: -1, turn: -0.3 },
  ].map((boat) => {
    const x = x0 + ux * boat.along - uz * boat.side * (half + 1.2);
    const z = z0 + uz * boat.along + ux * boat.side * (half + 1.2);
    boat.object.position.set(x, level, z);
    boat.object.rotation.y = turn + Math.PI / 2 + boat.turn;
    ctx.scene.add(boat.object);
    return { object: boat.object, x, z, heading: boat.object.rotation.y };
  });
  const calm = ctx.reducedMotion ? 0.3 : 1;

  return {
    update(_dt, elapsed) {
      for (let i = 0; i < boats.length; i++) {
        const boat = boats[i];
        boat.object.position.y = level + ctx.water.swellAt(boat.x, boat.z) + 0.05;
        boat.object.rotation.set(Math.sin(elapsed * 0.8 + i * 2) * 0.05 * calm, boat.heading, Math.sin(elapsed * 1.1 + i) * 0.07 * calm);
      }
    },
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      root.removeFromParent();
      lamp.removeFromParent();
      disposeProp(lamp);
      for (const boat of boats) boat.object.removeFromParent();
      planks.dispose();
    },
  };
}

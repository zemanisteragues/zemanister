/**
 * A stand-in pack for any world: its own people on its own `life.settlement` ground, in a
 * handful of plain huts. The life lab (`lab.visit(world)`) lends it to a world that has no
 * pack yet, so that the kit is tried through the real loader on that world's data: the site
 * is declared with `host.site`, built in the background, and sleeps as any place does.
 *
 * It is also the shortest whole example of what a world's pack does for its life:
 *
 *   const fence = makeFence(host.ctx, world);                       // one per world, shared with the plants
 *   const beings = await host.install(..., (ctx) => createBeings(ctx, world, { fence, species }));
 *   declareSettlement(host, { beings, layout, dwellings, people, roam: true });
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import type { System, WorldId, WorldPack } from '../../../types';
import { Sculpt, asProp, lit, painted } from '../../props';
import { makeFence } from '../fence';
import { declareSettlement, type Settlement, type SettlementLayout } from '../settlement';
import { createBeings, type Beings, type SpeciesEntry } from './beings';
import { HOLIDAY_MAKERS, PEOPLES } from './peoples';

/** What the sample pack built on a world, for the lab to find. */
export interface Sample {
  beings: Beings | null;
  settlement: Settlement;
  /** Called once a frame while that world is shown: the lab's log. */
  onFrame: (() => void) | null;
}

export const SAMPLES = new Map<WorldId, Sample>();

/** A plain round hut in a world's own colours. */
export function makeSampleHut(world: WorldId, radius: number, variant: number): THREE.Group {
  const palette = WORLDS[world].ground;
  const s = new Sculpt();
  const l = new Sculpt();
  const h = radius * (0.9 + 0.12 * (variant % 3));
  s.cyl(radius * 0.92, radius, h, 8, palette.groundLight, { p: [0, h / 2, 0] });
  s.cyl(0.05, radius * 1.12, radius * 0.75, 8, palette.rock, { p: [0, h + radius * 0.37, 0] });
  s.box(radius * 0.62, h * 0.74, 0.12, palette.groundDark, { p: [0, h * 0.37, -radius * 0.96] });
  l.box(radius * 0.44, h * 0.56, 0.06, '#ffffff', { p: [0, h * 0.34, -radius * 1.02] });
  const body = s.build();
  const door = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(door, '#ffd166', 1.4));
  return asProp(group, 'sample-hut', [{ shape: 'cylinder', halfHeight: h / 2, radius, at: [0, h / 2, 0] }], { owned: [body, door] });
}

const pack: WorldPack = {
  // The beings and the lab's watch; the settlement is a site and builds afterwards.
  steps: 2,
  async build(host) {
    const def = host.world;
    const world = def.id;
    const fence = makeFence(host.ctx, world);
    const visitors = world === 'earth';
    const species: SpeciesEntry[] = visitors ? HOLIDAY_MAKERS.map((visitor) => ({ def: visitor, capacity: 4, merged: true })) : [{ def: PEOPLES[world], capacity: 24 }];
    const beings = await host.install(`${world}:beings`, `Waking the ${def.life.people.name}`, (ctx) => createBeings(ctx, world, { fence, species }));

    const ground = def.life.settlement ?? { center: def.center, radius: 14 };
    const hut = Math.min(2.2, Math.max(1.1, ground.radius * 0.15));
    const count = Math.min(7, Math.max(3, Math.round(ground.radius / 2.4)));
    // On open ground the huts ring a yard that opens towards the middle of the world; on a
    // deck they keep to the far rim and leave the rest to drive on.
    const inward = (Math.atan2(def.center[0] - ground.center[0], -(def.center[1] - ground.center[1])) * 180) / Math.PI;
    const layout: SettlementLayout = def.surface === 'field' ? { kind: 'ring', open: { bearing: inward, width: 80 } } : { kind: 'edge', bearing: inward + 180, arc: 200 };
    const settlement = declareSettlement(host, {
      beings,
      layout,
      dwellings: [{ make: (i) => makeSampleHut(world, hut, i), count, radius: hut + 0.25 }],
      lights: { color: '#ffd166', count: 3 },
      people: visitors ? HOLIDAY_MAKERS.map((visitor) => ({ species: visitor, count: 1 })) : [{ species: PEOPLES[world], count: Math.min(14, Math.max(6, Math.round(ground.radius * 0.8))) }],
      rooted: world === 'blackhole',
      faceAt: world === 'blackhole' ? def.center : undefined,
      roam: visitors ? undefined : true,
    });

    const sample: Sample = { beings, settlement, onFrame: null };
    SAMPLES.set(world, sample);
    await host.install(`${world}:watch`, 'Setting the watch', (): System => ({
      update() {
        sample.onFrame?.();
      },
      dispose() {
        if (SAMPLES.get(world) === sample) SAMPLES.delete(world);
      },
    }));
  },
};

export default pack;

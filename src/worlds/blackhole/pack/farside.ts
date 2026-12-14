/**
 * The far side: a small lookout near the disc's northern rim, straight across the hole from
 * the station and on the way to nothing. A spyglass that keeps its eye on the hole, two
 * mooring posts with a line between them, a lamp, and a pad that says how far it is back.
 *
 * Built in the background (a site of its own), from kit pieces only.
 */
import * as THREE from 'three';
import { makeDeckLamp, makeMooringPost, makeTether } from '../../../world/dress';
import { createPropSet, headingTo, makeTelescope } from '../../../world/props';
import type { AudioSystem, CardData, GameContext, System, WorldHost } from '../../../types';
import { ACCENT, CX, CZ, FAR_SIDE, STATION, radiusAt } from './layout';

async function createFarSide(ctx: GameContext, breath: () => Promise<void>): Promise<System> {
  const props = createPropSet(ctx, 'blackhole-far-side');
  const { x, z } = FAR_SIDE;
  const across = Math.round(Math.hypot(STATION.x - x, STATION.z - z));
  // The way back: half a turn round the hole at this distance from it, then out to the station.
  const out = radiusAt(x, z);
  const round = Math.round((Math.PI * out + Math.abs(radiusAt(STATION.x, STATION.z) - out)) / 10) * 10;

  const glass = makeTelescope({ length: 3.4, aperture: 0.9, color: ACCENT, idle: false });
  props.place(glass, { x: x + 3.6, z: z - 1.2, heading: headingTo(x + 3.6, z - 1.2, CX, CZ) });
  glass.aimAt({ x: CX, y: 14, z: CZ });
  // Built while the visitor drives: a breath between pieces.
  await breath();
  props.place(makeDeckLamp({ color: ACCENT, halo: false, pool: false }), { x: x - 4.2, z: z - 2.6, heading: headingTo(x - 4.2, z - 2.6, x, z) });
  const posts = [-3.2, 3.2].map((east) => ({ x: x + east, z: z - 6.4 }));
  for (const at of posts) props.place(makeMooringPost({ color: ACCENT }), at);
  props.add(makeTether({ x: posts[0].x, y: 1.05, z: posts[0].z }, { x: posts[1].x, y: 1.05, z: posts[1].z }, { sag: 0.35 }));

  await breath();

  const card: CardData = {
    kicker: 'Lookout',
    title: 'The far side',
    body: 'The station is straight across the hole from here, and the hole is in the way. What shows over the top of it is the light of the disc behind, bent round on its way to you.',
    facts: [
      { label: 'Straight across', value: `${across} m, through the hole` },
      { label: 'The way back', value: `about ${round} m, round the hole` },
    ],
    tags: ['Viewpoint'],
    accent: ACCENT,
  };
  props.beacon(
    {
      id: 'blackhole:far-side',
      position: new THREE.Vector3(x, 0, z),
      radius: 2.8,
      prompt: 'Sound the horn across',
      card,
      onActivate: () => {
        (ctx.audio as AudioSystem | undefined)?.play('ping', { volume: 0.6, rate: 0.7 });
        ctx.events.emit('ui:notice', { text: `Nothing comes back. The station is ${across} m away, behind the hole.` });
      },
    },
    { color: ACCENT, radius: 1.7, focusGlow: 0.5 },
  );

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      props.dispose();
    },
  };
}

export async function buildFarSide(site: WorldHost): Promise<void> {
  await site.install('blackhole:far-side', 'Mooring the far side', (ctx) => createFarSide(ctx, () => site.breath()));
}

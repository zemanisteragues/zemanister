/**
 * THE LAST POST: a lone lantern at the far rim, as far from the pad as the ground goes. It is
 * on the way to nothing. Whoever drives out to it may light it; from then on its glow shows
 * right across the heart for a while, and from the top of a plume's throw.
 */
import * as THREE from 'three';
import { glow } from '../../../world/materials';
import { Sculpt, asProp, createPropSet, headingTo, painted } from '../../../world/props';
import { makeLabel } from '../../../world/text';
import type { CardData, GameContext, System } from '../../../types';
import { PAD } from '../places';
import { LAST_POST } from './layout';
import { FROST, ICE, ICE_SHADE, IRON, TIMBER, TIMBER_LIGHT, WARM } from './tones';

const WORLD = 'pluto';
/** Seconds the lantern burns bright after it was lit, and how bright it is before and then. */
const LIT_FOR = 90;
const DIM = 0.55;
const BRIGHT = 2.1;

export function createLastPost(ctx: GameContext): System {
  const props = createPropSet(ctx, 'pluto-last-post');
  const { x, z } = LAST_POST;
  // It faces the way a visitor comes: from the pad.
  const heading = headingTo(x, z, PAD.x, PAD.z);

  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(0.6, 0.9, 0.45, 7, ICE_SHADE, { p: [0, 0.22, 0] });
  s.cyl(0.38, 0.6, 0.36, 7, ICE, { p: [0, 0.62, 0] });
  // The post leans, as a thing does that has stood alone in the cold for long.
  s.beam([0, 0.6, 0], [0.35, 5.6, 0.1], 0.16, 0.16, TIMBER);
  s.beam([0.33, 5.3, 0.1], [0.2, 5.75, -1.25], 0.08, 0.08, TIMBER);
  s.cyl(0.02, 0.02, 0.26, 4, IRON, { p: [0.2, 5.6, -1.2] });
  s.cyl(0.07, 0.34, 0.2, 7, IRON, { p: [0.2, 5.4, -1.2] });
  l.cyl(0.26, 0.2, 0.56, 7, '#ffffff', { p: [0.2, 5.02, -1.2] });
  s.cyl(0.3, 0.3, 0.05, 7, IRON, { p: [0.2, 4.71, -1.2] });
  // Its board, nailed on a little askew.
  s.box(2.5, 0.72, 0.09, TIMBER, { p: [0.16, 2.9, -0.14], r: [0, 0, 0.05] });
  // A block to sit on and look back the way one came.
  s.cyl(0.5, 0.6, 0.34, 7, ICE_SHADE, { p: [-1.7, 0.17, -0.6], s: [1, 1, 0.8] });
  s.cyl(0.4, 0.5, 0.06, 7, FROST, { p: [-1.7, 0.37, -0.6], s: [1, 1, 0.8] });
  const body = s.build();
  const glass = l.build();
  // Its own copy of the glow, since this one lantern changes brightness.
  const flame = glow(WARM, 1).clone();
  const tint = new THREE.Color(WARM);
  flame.color.copy(tint).multiplyScalar(DIM);
  const lamp = new THREE.Mesh(glass, flame);
  const group = new THREE.Group();
  group.add(painted(body), lamp);
  asProp(
    group,
    'last-post',
    [
      { shape: 'cylinder', halfHeight: 0.4, radius: 0.85, at: [0, 0.4, 0] },
      { shape: 'cylinder', halfHeight: 2.5, radius: 0.2, at: [0.18, 3.1, 0.05] },
      { shape: 'cylinder', halfHeight: 0.2, radius: 0.55, at: [-1.7, 0.2, -0.6] },
    ],
    { owned: [body, glass, flame] },
  );
  props.place(group, { x, z, heading }, { breakable: false });
  const label = makeLabel('LAST POST', { height: 0.44, weight: 700, color: FROST, letterSpacing: 0.08 });
  label.object.position.set(0.16, 2.9, -0.19);
  label.object.rotation.z = 0.05;
  group.add(label.object);

  let burning = 0;
  let shown = DIM;
  const card: CardData = {
    kicker: 'Pluto · The far rim',
    title: 'The last post',
    body: 'The furthest place from home on the map. Past this lantern there is only the rim and the stars. Light it, and it shows across the whole heart.',
    tags: ['Viewpoint'],
    accent: WARM,
  };
  // The pad lies in front of the post, on the side the visitor arrives from.
  const padAt = new THREE.Vector3(x - Math.sin(heading) * 3.4, 0, z - Math.cos(heading) * 3.4);
  props.beacons(
    [
      {
        id: 'pluto-last-post',
        position: padAt,
        radius: 3,
        prompt: 'Light the lantern',
        card,
        onActivate: () => {
          const fresh = burning <= 0;
          burning = LIT_FOR;
          ctx.audio?.tone(21, { voice: 'chime', volume: 0.8, duration: 3 });
          ctx.audio?.tone(16, { voice: 'chime', volume: 0.6, delay: 0.3, duration: 3 });
          if (fresh) ctx.events.emit('ui:notice', { text: 'The last post is lit' });
        },
      },
    ],
    { color: WARM, radius: 1.6 },
  );

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      if (burning > 0 && ctx.worlds.current.id === WORLD) burning -= dt;
      // It comes up quickly and dies down over its last seconds.
      const want = burning > 0 ? DIM + (BRIGHT - DIM) * Math.min(1, burning / 8) : DIM;
      if (Math.abs(want - shown) > 0.002) {
        shown += (want - shown) * Math.min(1, dt * 3);
        flame.color.copy(tint).multiplyScalar(shown);
      }
    },
    dispose() {
      label.dispose();
      props.dispose();
    },
  };
}

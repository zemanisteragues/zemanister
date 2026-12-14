/**
 * CINDER REST: the landing place of Venus, a rest stop on the basalt beside the lava lake.
 *
 * Round the standard pad (the kit's `makePort`, with a wind sock: there is air here) stands
 * what a stop on a hot world needs: two tall radiators whose fins glow as they shed heat, a
 * small habitat and its coolant tanks in the west yard, and a heat-shield canopy to park
 * under by the lane. The chapter's boards stand east of the lane, where the kit puts them.
 *
 * WAYS OUT. A fingerpost beside the foot of the lane names the crossing (east, down the lit
 * road), the Drifters' kilns (south-west, along a row of lanterns), the volcano (north) and
 * the arch. The lanterns are the settlement's own colour, so the row reads as theirs.
 *
 * Everything stands on ground the port calls free (`port.blocked`); what does not find room
 * is left out and named in `skipped`.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import type { GameContext, System } from '../../../types';
import { makeChapterBoards, makePort, parkKit, type CardBoards, type Port } from '../../../world/dress';
import { Sculpt, StaticBatch, asProp, createPropSet, lit, makeHabitat, makeLampPost, makeSignpost, makeTank, painted, type Placement, type PropLike } from '../../../world/props';
import { ARCH, CONE, START, TONE, VILLAGE_SIGN, WORLD, facing, scene } from './layout';

/** The lantern row from the edge of the disc towards the kilns, metres east and south of the world's centre. */
const LANTERNS: readonly (readonly [number, number])[] = [[-35.2, 87.6], [-43.4, 90.6], [-51.6, 93.6]];

/** Ground of the station that lies outside the port's disc (the lantern row), for the world's fence. */
export const STATION_KEEP = LANTERNS.map(([east, south]) => ({ center: [scene(east, south).x, scene(east, south).z] as const, radius: 1.6 }));

/** What stands round them. */
export interface Station extends System {
  /** What found no free ground and was left out. */
  readonly skipped: readonly string[];
  /** How many buildings and signs it stood up. */
  readonly placed: number;
}

/**
 * A radiator: a mast of stacked fins that shed the station's heat. The fins' edges glow, the
 * core at the top glows hotter. Tall enough to find the station by through the haze.
 */
export function makeRadiator(opts: { height?: number } = {}): THREE.Group {
  const H = opts.height ?? 8;
  const s = new Sculpt();
  const l = new Sculpt();
  s.box(1.7, 0.5, 1.7, TONE.basaltDark, { p: [0, 0.25, 0] });
  s.box(1.3, 0.3, 1.3, TONE.creamShade, { p: [0, 0.65, 0] });
  s.cyl(0.2, 0.28, H - 0.8, 6, TONE.cream, { p: [0, 0.8 + (H - 0.8) / 2, 0] });
  const fins = Math.max(4, Math.round((H - 2.2) / 0.62));
  for (let i = 0; i < fins; i++) {
    const t = i / (fins - 1);
    const y = 1.7 + t * (H - 2.6);
    const r = 1.15 - 0.45 * t;
    s.cyl(r, r, 0.07, 8, i % 2 === 0 ? TONE.cream : TONE.creamShade, { p: [0, y, 0] });
    l.torus(r, 0.035, 3, 8, '#ffffff', { p: [0, y, 0], r: [Math.PI / 2, 0, Math.PI / 8] });
  }
  s.cyl(0.34, 0.3, 0.3, 6, TONE.signal, { p: [0, H - 0.55, 0] });
  l.cyl(0.22, 0.26, 0.5, 6, '#ffffff', { p: [0, H - 0.15, 0] });
  const body = s.build();
  const hot = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(hot, TONE.ember, 1.5));
  return asProp(
    group,
    'radiator',
    [
      { shape: 'box', half: [0.85, 0.4, 0.85], at: [0, 0.4, 0] },
      { shape: 'cylinder', halfHeight: H / 2 - 0.4, radius: 0.75, at: [0, H / 2 + 0.4, 0] },
    ],
    { owned: [body, hot] },
  );
}

/** The heat shield: a cream canopy on four legs over a parking mark, its underside lit. */
export function makeHeatShield(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  const half = 2.5;
  const top = 3.9;
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      s.box(0.5, 0.16, 0.5, TONE.basaltDark, { p: [x * half, 0.08, z * half] });
      s.box(0.16, top, 0.16, TONE.creamShade, { p: [x * half, top / 2, z * half] });
    }
  }
  // The shield: a shallow four-sided hat, paler on top, with a signal-orange edge.
  s.cyl(0.6, half * 1.62, 0.7, 4, TONE.cream, { p: [0, top + 0.35, 0] });
  s.cyl(half * 1.62, half * 1.62, 0.1, 4, TONE.signal, { p: [0, top - 0.02, 0] });
  s.cyl(0.6, 0.6, 0.12, 4, TONE.creamShade, { p: [0, top + 0.76, 0] });
  l.box(half * 1.5, 0.05, 0.12, '#ffffff', { p: [0, top - 0.1, -half * 0.5] });
  l.box(half * 1.5, 0.05, 0.12, '#ffffff', { p: [0, top - 0.1, half * 0.5] });
  // The parking mark under it.
  for (const x of [-1, 1]) l.box(0.1, 0.03, half * 1.5, '#ffffff', { p: [x * 1.5, 0.03, 0] });
  const body = s.build();
  const lamp = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(lamp, TONE.lantern, 1.3));
  const legs = [-1, 1].flatMap((x) => [-1, 1].map((z) => ({ shape: 'box' as const, half: [0.1, top / 2, 0.1] as const, at: [x * half, top / 2, z * half] as const })));
  return asProp(group, 'heat-shield', legs, { owned: [body, lamp] });
}

/** The pad, as a system of the port's site. */
export interface Pad extends System {
  readonly port: Port;
}

/** The standard pad, with a wind sock: there is air here. */
export function createPad(ctx: GameContext): Pad {
  const port = makePort(ctx, WORLD, { marker: 'sock' });
  return {
    port,
    update: (dt, elapsed) => port.update(dt, elapsed),
    dispose() {
      port.dispose();
      // The port parks the kit's programs under this site and leaves them there: asked again
      // for the same place, the kit answers with that swatch, and here it is let go.
      parkKit(ctx).dispose();
    },
  };
}

/** The chapter's boards, where the kit puts them: east of the lane. */
export function createChapter(ctx: GameContext, port: Port): CardBoards {
  return makeChapterBoards(ctx, WORLD, port.spots.boards);
}

/** The station round the pad. `breath` is the site's slice point, awaited between buildings. */
export async function createStation(ctx: GameContext, port: Port, breath: () => Promise<void>): Promise<Station> {
  const def = WORLDS[WORLD];
  const zone = def.zones[0];
  const props = createPropSet(ctx, 'venus-station');
  const batch = new StaticBatch(props.group, 'venus-station');
  const skipped: string[] = [];
  let placed = 0;

  /** Stand a building on the port's free ground and merge what of it stands still. */
  const stand = (name: string, prop: PropLike, at: Placement, radius: number): void => {
    const why = port.blocked(at.x, at.z, radius);
    if (why !== null) {
      skipped.push(`${name}: ${why}`);
      return;
    }
    batch.bake(props.place(prop, at));
    placed++;
  };

  const pad = port.pad;
  const nw = port.spots.northWest;
  const ne = port.spots.northEast;
  stand('radiator north-west', makeRadiator({ height: 9 }), { x: nw.x, z: nw.z }, 1.3);
  stand('radiator north-east', makeRadiator({ height: 7.4 }), { x: ne.x, z: ne.z }, 1.3);
  await breath();
  const hab = scene(-33.4, 63.4);
  stand('habitat', makeHabitat({ length: 6.4, radius: 1.85, windows: 2, color: TONE.signal, label: 'CINDER REST' }), { x: hab.x, z: hab.z, heading: -Math.PI / 2 }, 3.5);
  await breath();
  const tankA = scene(-32.4, 70.6);
  const tankB = scene(-30.2, 73.2);
  stand('tank', makeTank({ radius: 1.05, height: 3.1, color: TONE.signal }), tankA, 1.2);
  stand('tank', makeTank({ radius: 0.85, height: 2.5, color: TONE.cream }), tankB, 1);
  const shade = scene(-24.4, 88.4);
  stand('heat shield', makeHeatShield(), { x: shade.x, z: shade.z, heading: facing(shade.x, shade.z, pad.x, pad.z + 24) }, 3.3);
  await breath();
  batch.build();
  await breath();

  // The fingerpost: east of the foot of the lane, in view both from the ramp and from the spawn.
  const post = scene(-3.6, 91);
  if (port.blocked(post.x, post.z, 0.6) === null) {
    const to = (x: number, z: number): number => facing(post.x, post.z, x, z);
    props.place(
      makeSignpost({
        boards: [
          { text: 'Crust crossing', direction: to(START.pad.x, START.pad.z), color: zone.color },
          { text: 'Drifter kilns', direction: to(VILLAGE_SIGN.x, VILLAGE_SIGN.z), color: TONE.lantern },
          { text: 'Volcano', direction: to(CONE.x, CONE.z) },
          { text: 'Basalt arch', direction: to(ARCH.x, ARCH.z) },
        ],
      }),
      post,
    );
    placed++;
  } else {
    skipped.push('fingerpost');
  }
  await breath();

  // Lanterns from the edge of the disc to the kilns: the settlement's own light, leading there.
  const trail: Placement[] = [];
  for (const [east, south] of LANTERNS) {
    const at = scene(east, south);
    if (ctx.terrain.surfaceAt(at.x, at.z) !== 'lava') trail.push(at);
  }
  if (trail.length > 0) props.row(() => makeLampPost({ height: 2.5, color: TONE.lantern, halo: false, pool: false }), trail);

  return {
    skipped,
    get placed() {
      return placed;
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      batch.dispose();
      props.dispose();
    },
  };
}

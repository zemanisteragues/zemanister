/**
 * Two things on Venus that are on the way to nothing, and the way to them.
 *
 * THE ARCH. A bridge of basalt over the west lava channel, half way down its length: one
 * humped span of rough rock, wide enough to drive over, with a cairn and a lantern at each
 * end so that it can be found in the haze. The channel can be hopped anywhere; the arch is
 * for the pleasure of driving over lava. Beyond it lie the two big craters of the west plain.
 *
 * THE LOOKOUT. On the volcano's south flank just under the lip of its crater, where the climb
 * from the port ends: a cairn, a scope and a pad (laid to the slope). Below it the crater holds a pond of lava (the pond itself is the
 * world's, see lava.ts). The scope swings round to each place of the world in turn and says
 * how far off it lies.
 *
 * And the cairns that lead to them: a lantern on a stack of stones every sixteen metres from
 * the port north to the cone, and west from that trail to the arch.
 *
 * All are small, are built in the background, and draw with the kit's programs.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import type { CardData, GameContext, System } from '../../../types';
import { Sculpt, asProp, createPropSet, headingTo, lit, makeTelescope, painted, type ColliderSpec } from '../../../world/props';
import { ARCH, FINISH, LAKE, LOOKOUT, START, TONE, TRAIL_CAIRNS, VILLAGE_SIGN, WORLD, scene } from './layout';

const _up = new THREE.Vector3(0, 1, 0);
const _normal = new THREE.Vector3();

/** A cairn: three stones stacked, a lantern on top. `tall` raises it for the lookout. */
export function makeCairn(opts: { tall?: boolean; color?: string } = {}): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  const k = opts.tall ? 1.5 : 1;
  s.cyl(0.5 * k, 0.62 * k, 0.42 * k, 6, TONE.basaltDark, { p: [0, 0.21 * k, 0], r: [0, 0.3, 0] });
  s.cyl(0.36 * k, 0.46 * k, 0.36 * k, 6, TONE.basalt, { p: [0.04, 0.6 * k, -0.02], r: [0, 1.1, 0] });
  s.cyl(0.24 * k, 0.32 * k, 0.3 * k, 5, TONE.basaltLight, { p: [-0.03, 0.93 * k, 0.02], r: [0, 0.6, 0] });
  l.cyl(0.13, 0.1, 0.26, 5, '#ffffff', { p: [-0.03, 1.08 * k + 0.16, 0.02] });
  const body = s.build();
  const lamp = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(lamp, opts.color ?? TONE.lantern, 1.4));
  return asProp(group, 'cairn', [{ shape: 'cylinder', halfHeight: 0.55 * k, radius: 0.5 * k, at: [0, 0.55 * k, 0] }], { owned: [body, lamp] });
}

/**
 * The span, running along local Z (driven along -Z), its two feet at y = 0 and its deck
 * humped by `rise` in the middle. `drop` is how far the rock goes on down below the feet, to
 * stand in the channel whatever its banks do.
 */
export function makeArch(opts: { length: number; width: number; rise: number; drop: number }): THREE.Group {
  const { length: L, width: W, rise, drop } = opts;
  const half = L / 2;
  const s = new Sculpt();
  // The deck's height along the span: a flattened hump, level with the ground at both feet.
  const deck = (z: number): number => rise * (1 - (z / half) ** 2) ** 0.8;
  const STEPS = 10;
  // The opening underneath: a low arch over the middle of the span.
  const open = half - 3.4;
  const soffit = (z: number): number => (Math.abs(z) >= open ? -drop : -drop + (deck(0) - 0.75 + drop) * Math.sqrt(Math.max(0, 1 - (z / open) ** 2)));
  // The side profile as [along, up] points, counter-clockwise seen from +X: under the span from foot to foot, then back over the top.
  const outline: [number, number][] = [];
  for (let i = 0; i <= STEPS * 2; i++) {
    const z = -half + (L * i) / (STEPS * 2);
    outline.push([z, soffit(z)]);
  }
  for (let i = STEPS; i >= 0; i--) {
    const z = -half + (L * i) / STEPS;
    outline.push([z, deck(z)]);
  }
  // `prism` extrudes along its own Z: stand the profile up across the width, then turn it to run along Z.
  s.push({ r: [0, -Math.PI / 2, 0] });
  s.prism(outline, W, TONE.basalt);
  s.pop();
  // A paler tread where the wheels go, and rough kerb stones along both edges.
  const colliders: ColliderSpec[] = [];
  for (let i = 0; i < STEPS; i++) {
    const z0 = -half + (L * i) / STEPS;
    const z1 = z0 + L / STEPS;
    const y0 = deck(z0);
    const y1 = deck(z1);
    const run = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);
    const mid: [number, number, number] = [0, (y0 + y1) / 2, (z0 + z1) / 2];
    s.box(W * 0.62, 0.04, run, TONE.basaltLight, { p: [mid[0], mid[1] + 0.02, mid[2]], r: [-pitch, 0, 0] });
    for (const side of [-1, 1]) {
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) s.box(0.5, 0.34, run * 0.7, TONE.basaltDark, { p: [side * (W / 2 - 0.25), mid[1] + 0.15, mid[2]], r: [-pitch, 0.1 * side, 0] });
    }
    // The deck itself, as a plank under each stretch: its top on the curve.
    colliders.push({ shape: 'box', half: [W / 2, 0.3, run / 2 + 0.04], at: [0, mid[1] - 0.3 * Math.cos(pitch), mid[2] + 0.3 * Math.sin(pitch)], rot: [-pitch, 0, 0] });
    for (const side of [-1, 1]) {
      colliders.push({ shape: 'box', half: [0.22, 0.3, run / 2], at: [side * (W / 2 - 0.22), mid[1] + 0.2, mid[2]], rot: [-pitch, 0, 0] });
    }
  }
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'basalt-arch', colliders, { owned: [body] });
}

/** Build the arch where layout.ts puts it, its feet on the banks. */
export async function createArch(ctx: GameContext, breath: () => Promise<void>): Promise<System> {
  const props = createPropSet(ctx, 'venus-arch');
  // Along the span: -Z of the prop is the way `heading` looks.
  const fx = -Math.sin(ARCH.heading);
  const fz = -Math.cos(ARCH.heading);
  const half = ARCH.length / 2;
  const footA = ctx.terrain.heightAt(ARCH.x + fx * half, ARCH.z + fz * half);
  const footB = ctx.terrain.heightAt(ARCH.x - fx * half, ARCH.z - fz * half);
  const feet = Math.min(footA, footB) - 0.05;
  const floor = ctx.terrain.heightAt(ARCH.x, ARCH.z);
  props.place(makeArch({ length: ARCH.length, width: ARCH.width, rise: ARCH.rise, drop: Math.max(1.2, feet - floor + 0.6) }), {
    x: ARCH.x,
    z: ARCH.z,
    y: feet - floor,
    heading: ARCH.heading,
  });
  await breath();
  // A cairn at each corner of the approaches.
  const sx = -fz;
  const sz = fx;
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) {
      props.place(makeCairn(), { x: ARCH.x + fx * end * (half + 2.2) + sx * side * (ARCH.width / 2 + 1.1), z: ARCH.z + fz * end * (half + 2.2) + sz * side * (ARCH.width / 2 + 1.1) });
    }
  }
  return { update: (dt, elapsed) => props.update(dt, elapsed), dispose: () => props.dispose() };
}

/** The cairns along the trails to the volcano and to the arch: one instanced row. */
export function createTrailMarks(ctx: GameContext): System {
  const props = createPropSet(ctx, 'venus-trails');
  const spots = TRAIL_CAIRNS.map(([east, south]) => scene(east, south)).filter((at) => ctx.terrain.surfaceAt(at.x, at.z) === 'regolith');
  if (spots.length > 0) props.row(() => makeCairn(), spots);
  return { dispose: () => props.dispose() };
}

const SIGHTS: readonly { name: string; x: number; z: number }[] = [
  { name: 'Cinder Rest', x: WORLDS[WORLD].zones[0].center[0], z: WORLDS[WORLD].zones[0].center[1] },
  { name: 'The lava lake', x: LAKE.x, z: LAKE.z },
  { name: 'The start of the crossing', x: START.pad.x, z: START.pad.z },
  { name: 'The far shore', x: FINISH.x, z: FINISH.z },
  { name: 'The Drifters\' kilns', x: VILLAGE_SIGN.x, z: VILLAGE_SIGN.z },
  { name: 'The basalt arch', x: ARCH.x, z: ARCH.z },
];

/** "south-west" and the like, for a direction on the ground. */
function compass(dx: number, dz: number): string {
  const names = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const bearing = Math.atan2(dx, -dz);
  return names[((Math.round(bearing / (Math.PI / 4)) % 8) + 8) % 8];
}

/** The lookout on the crater's lip. */
export async function createLookout(ctx: GameContext, breath: () => Promise<void>): Promise<System> {
  const props = createPropSet(ctx, 'venus-lookout');
  const zone = WORLDS[WORLD].zones[0];
  const lipY = ctx.terrain.heightAt(LOOKOUT.x, LOOKOUT.z);
  const scopeAt = { x: LOOKOUT.x + 2.6, z: LOOKOUT.z + 0.4 };
  const scope = props.place(makeTelescope({ length: 1.5, aperture: 0.34, height: 1.5, color: TONE.signal, idle: false }), { x: scopeAt.x, z: scopeAt.z });
  props.place(makeCairn({ tall: true }), { x: LOOKOUT.x - 2.8, z: LOOKOUT.z + 0.6 });
  await breath();

  const card: CardData = {
    kicker: `${zone.name} · Lookout`,
    title: 'The cinder cone',
    body: 'The lip of the volcano is the highest ground a rover can reach here. Over it the crater holds a pond of lava; back down the slope lie the station, the lake and the kilns, when the haze lets them show.',
    facts: [{ label: 'Height', value: `${Math.round(lipY)} m` }],
    tags: ['Viewpoint'],
    accent: TONE.lantern,
  };
  let sight = -1;
  let yaw = headingTo(scopeAt.x, scopeAt.z, SIGHTS[0].x, SIGHTS[0].z);
  scope.aim(yaw, -0.08);
  const swing = (): void => {
    sight = (sight + 1) % SIGHTS.length;
    const target = SIGHTS[sight];
    const dx = target.x - scopeAt.x;
    const dz = target.z - scopeAt.z;
    yaw = headingTo(scopeAt.x, scopeAt.z, target.x, target.z);
    scope.aim(yaw, -0.08);
    ctx.audio?.play('ping', { volume: 0.5 });
    ctx.events.emit('ui:notice', { text: `${target.name}: ${Math.round(Math.hypot(dx, dz) / 5) * 5} m to the ${compass(dx, dz)}` });
  };
  const pad = props.beacon(
    { id: 'venus-lookout', position: new THREE.Vector3(LOOKOUT.x, lipY, LOOKOUT.z), radius: 2.8, prompt: 'Swing the scope round', card, onActivate: swing },
    { color: TONE.lantern, radius: 1.5, focusGlow: 0.5 },
  );
  // The flank is a slope of one in three: the pad lies on it, not level in it.
  ctx.terrain.normalAt(LOOKOUT.x, LOOKOUT.z, _normal);
  pad.object.quaternion.setFromUnitVectors(_up, _normal);
  pad.object.position.y += 0.06;
  return { update: (dt, elapsed) => props.update(dt, elapsed), dispose: () => props.dispose() };
}

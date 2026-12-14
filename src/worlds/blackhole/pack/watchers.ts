/**
 * The Watchers: tall still figures of light who keep the time at the edge of the hole.
 *
 * They are columns of pale light in four stacked segments, one small eye near the top, a ring
 * of light over the head, one at the waist and one at the foot, and a little dial worn on the
 * chest. They do not walk: they glide a hand's breadth over the deck.
 *
 *   the settlement   on the disc just outside the Safe Line, south-east of the hole: a row of
 *                    watch-houses with their backs to the rim and their doors to the hole,
 *                    standing clocks in the yard that the Watchers go between, benches, and
 *                    one tall gnomon whose ring shows from the station
 *   the posts        five places round the Safe Line where two Watchers stand beside a clock
 *                    and do nothing but face the hole; they turn to a rover and step aside
 *   the roamers      two who drift about the outer disc
 *
 * The people here is this world's own copy (the shared table of peoples is read by all eleven
 * worlds): change it here.
 */
import * as THREE from 'three';
import { Sculpt, asProp, breakable, createPropSet, headingTo, lit, painted, type Placement } from '../../../world/props';
import { createBeings, declareSettlement, type Band, type Beings, type Settlement, type SpeciesDef } from '../../../world/life';
import type { Fence } from '../../../world/life/fence';
import type { GameContext, System, WorldHost } from '../../../types';
import { ACCENT, CENTER, SAFE_LINE, WATCH_POSTS, WORLD, onBearing } from './layout';

const TAU = Math.PI * 2;
/** What the Watchers build with: pale stone of light, a dark violet for what is solid, their warm glow. */
const PALE = '#fff0d8';
const BONE = '#d9c8b4';
const DARK = '#2c2350';
const DUSK = '#46357a';
const WARM = '#ffb86a';

export const WATCHER: SpeciesDef = {
  id: 'blackhole:watcher',
  name: 'Watchers',
  size: 2.2,
  body: { shape: 'segmented', segments: 4, width: 0.32, patch: 0 },
  // A cool white: the disc lights everything from below in orange, and they are to read as pale.
  colors: { skin: '#eef4ff', belly: '#ffffff', accent: ACCENT, glow: WARM, limb: '#c9a070' },
  eyes: { count: 1, size: 0.048, height: 0.9, glow: true },
  limbs: { kind: 'none' },
  ornament: { kind: 'none' },
  gait: { kind: 'glide', hover: 0.2, speed: 0.7 },
  manner: { react: 'still', notice: 34 },
  extra(paint, glow, kit) {
    const { h, w } = kit;
    // Rings of light: over the head and at the foot.
    glow.torus(w * 0.66, h * 0.013, 4, 12, WARM, { p: [0, h * 1.09, 0], r: [Math.PI / 2, 0, 0] });
    glow.torus(w * 0.74, h * 0.011, 4, 12, WARM, { p: [0, h * 0.02, 0], r: [Math.PI / 2, 0, 0] });
    // And a collar of it wherever the body narrows between two segments: the light shows through the joints.
    let last = kit.radiusAt(0.1);
    let falling = false;
    for (let t = 0.12; t < 0.9; t += 0.02) {
      const r = kit.radiusAt(t);
      if (falling && r > last + 1e-4) glow.cyl(last * 1.1, last * 1.1, h * 0.03, 8, WARM, { p: [0, h * (t - 0.02), 0] });
      falling = r < last - 1e-4;
      last = r;
    }
    // The dial it wears: a dark face with a lit rim, on the front.
    paint.cyl(w * 0.2, w * 0.2, 0.03, 8, DARK, { p: [0, h * 0.68, -w * 0.5], r: [Math.PI / 2, 0, 0] });
    glow.torus(w * 0.2, h * 0.006, 4, 8, WARM, { p: [0, h * 0.68, -w * 0.52] });
  },
};

/** A dial facing -Z at the origin: a dark face, a lit rim, twelve ticks and two hands. */
function dial(paint: Sculpt, glow: Sculpt, radius: number, hour: number): void {
  paint.cyl(radius, radius, 0.08, 12, DARK, { r: [Math.PI / 2, 0, 0] });
  glow.torus(radius, radius * 0.07, 4, 16, WARM, { p: [0, 0, -0.03] });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    glow.box(radius * 0.06, radius * (i % 3 === 0 ? 0.24 : 0.12), 0.03, WARM, { p: [Math.sin(a) * radius * 0.78, Math.cos(a) * radius * 0.78, -0.05], r: [0, 0, -a] });
  }
  const hand = (turn: number, length: number, width: number): void => {
    const a = turn * TAU;
    // Seen from the front (-Z) a clock runs the other way round the Z axis.
    glow.box(width, length, 0.03, '#ffffff', { p: [-Math.sin(a) * length * 0.42, Math.cos(a) * length * 0.42, -0.07], r: [0, 0, a] });
  };
  hand(hour / 12, radius * 0.5, radius * 0.1);
  hand((hour * 5.3) % 1, radius * 0.78, radius * 0.07);
}

/**
 * A watch-house: a round room under a low roof, ribs of light leaning in over it to a ring,
 * a lit doorway at the front (-Z) and a dial over the door. No two show the same time.
 */
export function makeWatchHouse(opts: { radius?: number; variant?: number } = {}): THREE.Group {
  const R = opts.radius ?? 1.9;
  const variant = opts.variant ?? 0;
  const H = R * 1.75;
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(R, R * 1.07, 0.26, 10, DARK, { p: [0, 0.13, 0] });
  s.cyl(R * 0.74, R * 0.84, H * 0.62, 8, DUSK, { p: [0, 0.26 + H * 0.31, 0] });
  s.lathe([[R * 1.02, H * 0.66], [R * 0.72, H * 0.86], [R * 0.3, H * 0.98], [0, H]], 10, DARK);
  l.torus(R * 0.99, 0.05, 4, 20, WARM, { p: [0, H * 0.665, 0], r: [Math.PI / 2, 0, 0] });
  // Ribs: from the plinth's rim up over the roof to a small ring.
  const ribs = 5;
  for (let i = 0; i < ribs; i++) {
    const a = ((i + 0.5) / ribs) * TAU;
    s.beam([Math.sin(a) * R * 0.98, 0.26, Math.cos(a) * R * 0.98], [Math.sin(a) * R * 0.34, H * 1.2, Math.cos(a) * R * 0.34], 0.11, 0.11, PALE);
  }
  l.torus(R * 0.36, 0.05, 4, 12, WARM, { p: [0, H * 1.2, 0], r: [Math.PI / 2, 0, 0] });
  // The door, and the light of the room behind it.
  s.box(R * 0.62, H * 0.5, 0.14, BONE, { p: [0, 0.26 + H * 0.25, -R * 0.8] });
  l.box(R * 0.42, H * 0.42, 0.06, WARM, { p: [0, 0.26 + H * 0.22, -R * 0.84] });
  s.box(R * 0.8, 0.08, R * 0.5, BONE, { p: [0, 0.3, -R * 1.02] });
  // Its own time, over the door.
  s.push({ p: [0, H * 0.78, -R * 0.83], r: [-0.42, 0, 0] });
  l.push({ p: [0, H * 0.78, -R * 0.83], r: [-0.42, 0, 0] });
  dial(s, l, R * 0.2, 1 + ((variant * 5) % 11));
  s.pop();
  l.pop();
  const body = s.build();
  const light = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(light, WARM, 1.5));
  // From 3 cm up: on a deck nothing solid lies in the floor.
  return asProp(group, 'watch-house', [{ shape: 'cylinder', halfHeight: H * 0.48, radius: R * 1.02, at: [0, H * 0.48 + 0.03, 0] }], { owned: [body, light] });
}

/** A standing clock: a slim post with a dial on both faces. What a Watcher tends. */
export function makePostClock(opts: { height?: number; hour?: number } = {}): THREE.Group {
  const H = opts.height ?? 1.9;
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(0.26, 0.32, 0.12, 8, DARK, { p: [0, 0.09, 0] });
  s.cyl(0.05, 0.07, H - 0.5, 6, BONE, { p: [0, 0.15 + (H - 0.5) / 2, 0] });
  for (const face of [0, Math.PI]) {
    s.push({ p: [0, H, 0], r: [0, face, 0] });
    l.push({ p: [0, H, 0], r: [0, face, 0] });
    dial(s, l, 0.4, opts.hour ?? 4);
    s.pop();
    l.pop();
  }
  const body = s.build();
  const light = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(light, WARM, 1.6));
  return asProp(group, 'post-clock', [{ shape: 'cylinder', halfHeight: H / 2, radius: 0.24, at: [0, H / 2 + 0.03, 0] }], { owned: [body, light] });
}

/** A low curved bench of pale stone. */
function makeBench(): THREE.Group {
  const s = new Sculpt();
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.3;
    s.box(0.62, 0.14, 0.5, BONE, { p: [Math.sin(a) * 1.8, 0.42, 1.8 - Math.cos(a) * 1.8], r: [0, -a, 0] });
  }
  for (const a of [-0.6, 0, 0.6]) s.box(0.2, 0.36, 0.36, DARK, { p: [Math.sin(a) * 1.8, 0.21, 1.8 - Math.cos(a) * 1.8], r: [0, -a, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'watch-bench', [{ shape: 'box', half: [1.2, 0.22, 0.32], at: [0, 0.27, 0.12] }], { owned: [body] });
}

/**
 * The gnomon: a needle on three legs with a great ring of light near its top, tilted to face
 * the hole. It is what shows of the settlement from the station and from the pier.
 */
export function makeGnomon(opts: { height?: number } = {}): THREE.Group {
  const H = opts.height ?? 11;
  const s = new Sculpt();
  const l = new Sculpt();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    s.beam([Math.sin(a) * 1.1, 0.03, Math.cos(a) * 1.1], [0, H * 0.3, 0], 0.14, 0.14, DARK);
    s.box(0.4, 0.1, 0.4, DARK, { p: [Math.sin(a) * 1.1, 0.08, Math.cos(a) * 1.1] });
  }
  s.cyl(0.03, 0.12, H * 0.74, 6, PALE, { p: [0, H * 0.3 + H * 0.37, 0] });
  // The ring faces -Z (the prop's front): the settlement turns it to the hole.
  l.torus(1.5, 0.07, 5, 28, WARM, { p: [0, H * 0.8, 0], r: [0.22, 0, 0] });
  l.torus(0.5, 0.04, 4, 14, WARM, { p: [0, H * 0.8, 0], r: [0.22, 0, 0] });
  l.ball(0.14, 8, 6, WARM, { p: [0, H * 1.045, 0] });
  const body = s.build();
  const light = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(light, WARM, 1.8));
  return asProp(
    group,
    'gnomon',
    [
      { shape: 'cylinder', halfHeight: H * 0.15, radius: 0.9, at: [0, H * 0.15 + 0.03, 0] },
      { shape: 'cylinder', halfHeight: H * 0.35, radius: 0.14, at: [0, H * 0.65, 0] },
    ],
    { owned: [body, light] },
  );
}

/**
 * The beings and their settlement: two world-level installs (the herd, the gnomon) and the
 * site 'blackhole:settlement'. Call from the pack's build, before the plants are created.
 */
export async function declareWatchers(host: WorldHost, fence: Fence): Promise<{ beings: Beings | null; settlement: Settlement }> {
  const beings = await host.install('blackhole:beings', 'Waking the Watchers', (ctx) => createBeings(ctx, WORLD, { fence, species: [{ def: WATCHER, capacity: 26 }] }));
  const place = host.world.life.settlement;
  // The houses stand along the settlement's far side from the hole, so every door and every yard looks at it.
  const outward = place ? (Math.atan2(place.center[0] - CENTER[0], -(place.center[1] - CENTER[1])) * 180) / Math.PI : 150;
  const settlement = declareSettlement(host, {
    beings,
    fence,
    label: 'Winding the clocks',
    layout: { kind: 'edge', bearing: outward, arc: 190 },
    dwellings: [
      { make: (i) => makeWatchHouse({ radius: 1.9, variant: i }), count: 3, radius: 2.2, door: 2.9 },
      { make: (i) => makeWatchHouse({ radius: 1.5, variant: i + 3 }), count: 2, radius: 1.8, door: 2.4 },
    ],
    furniture: [
      { make: (i) => makePostClock({ hour: 2 + i * 3 }), count: 3, radius: 0.6, spot: 'tend' },
      { make: () => makeBench(), count: 2, radius: 1.3, spot: 'rest', where: 'rim' },
    ],
    lights: { color: WARM, count: 4, height: 1.4 },
    people: [{ species: WATCHER, count: 8 }],
    faceAt: CENTER,
    roam: { species: WATCHER, around: CENTER, inner: SAFE_LINE + 12, outer: 176, count: 2 },
    skyline: [{ make: () => makeGnomon(), radius: 1.3, heading: place ? headingTo(place.center[0], place.center[1], CENTER[0], CENTER[1]) : 0 }],
  });
  await host.install('blackhole:gnomon', 'Raising the gnomon', settlement.skyline);
  return { beings, settlement };
}

/**
 * The posts along the Safe Line: at each a clock and two Watchers who face the hole. One band
 * per post (a band lives on one small disc of ground), stepped from here. The clocks give way
 * to a rover that comes out over the line at speed.
 */
export function createWatchPosts(ctx: GameContext, beings: Beings | null): System {
  const props = createPropSet(ctx, 'blackhole-watch-posts');
  const clocks: Placement[] = [];
  const bands: Band[] = [];
  WATCH_POSTS.forEach((bearing, i) => {
    const at = onBearing(bearing, SAFE_LINE + 5.2);
    const facing = headingTo(at.x, at.z, CENTER[0], CENTER[1]);
    clocks.push({ x: at.x, z: at.z, heading: facing });
    if (!beings) return;
    // Either side of the clock, a step nearer the line.
    const along = (bearing * Math.PI) / 180;
    const tx = Math.cos(along);
    const tz = Math.sin(along);
    const stand = onBearing(bearing, SAFE_LINE + 4);
    bands.push(
      beings.band({
        members: [{ species: WATCHER, count: 2 }],
        center: [at.x, at.z],
        radius: 5,
        spots: [
          { x: stand.x + tx * 2.3, z: stand.z + tz * 2.3, kind: 'gaze' },
          { x: stand.x - tx * 2.3, z: stand.z - tz * 2.3, kind: 'gaze' },
        ],
        seed: 4100 + i,
        rooted: true,
        faceAt: CENTER,
        wake: 190,
      }),
    );
  });
  props.row(() => breakable(makePostClock({ height: 2.2, hour: 7 }), { kind: 'post' }), clocks);

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      for (const band of bands) band.update(dt, elapsed);
    },
    dispose() {
      for (const band of bands) band.dispose();
      bands.length = 0;
      props.dispose();
    },
  };
}

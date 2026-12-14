/**
 * Two things worth driving to that are on the way to nothing.
 *
 * THE EYE BALCONY, at the far end of the pier: the one place from which the Red Storm is seen
 * whole. From behind the rover the deck's own edge hides the near half of it, so while the
 * rover stands on the pad the view is lifted over the rail to look down into the eye (a cut
 * with reduced motion), and handed back when it drives off. A bell hangs there. Ring it and
 * the storm answers with a stroke of lightning (with reduced motion: a slow glow in its eye)
 * and, a moment later, its thunder. Two Gasfarers stand at the rail and look at it all day.
 *
 * THE WEIGH STATION, on the west deck: a plate to drive onto and a dial that swings over to
 * say how much more the same rover weighs here than on the Moon. The number comes from the
 * two worlds' data. Ballast is weighed here: a heap of it lies by, and some of it is loose.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import type { AudioSystem, CameraShot, CameraSystem, CardData, GameContext, System } from '../../../types';
import { rockTones } from '../../../world/dress';
import type { Beings } from '../../../world/life';
import type { Fence } from '../../../world/life/fence';
import { Sculpt, StaticBatch, asProp, createPropSet, keepLive, lit, makeBoulders, makeRock, painted } from '../../../world/props';
import { deckKeepOff, muster } from './folk';
import { EYE, MAIN, SEA_Y, STORM, TONE, WEST, WORLD, at } from './layout';

const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ the Eye */

/** The storm bell: a brass bell under a braced frame, with a pull. Front -Z. The bell itself swings. */
function makeStormBell(): { object: THREE.Group; bell: THREE.Object3D; dispose(): void } {
  const s = new Sculpt();
  const steel = '#4a5466';
  s.box(2.2, 0.14, 0.9, '#2a2f3a', { p: [0, 0.1, 0] });
  for (const x of [-0.9, 0.9]) {
    s.box(0.14, 2.6, 0.14, steel, { p: [x, 1.45, 0] });
    s.beam([x, 0.2, 0.36], [x, 1.5, 0], 0.07, 0.07, TONE.brass);
    s.beam([x, 0.2, -0.36], [x, 1.5, 0], 0.07, 0.07, TONE.brass);
  }
  s.box(2.1, 0.16, 0.18, steel, { p: [0, 2.78, 0] });
  s.box(0.5, 0.1, 0.3, TONE.suit, { p: [0, 2.92, 0] });
  const b = new Sculpt();
  // Hung from the beam: its own origin is the pin it swings on.
  b.cyl(0.05, 0.05, 0.3, 5, steel, { p: [0, -0.15, 0] });
  b.lathe([[0.1, -0.3], [0.3, -0.42], [0.42, -0.8], [0.5, -1.12], [0.62, -1.22]], 8, TONE.brass);
  b.lathe([[0.62, -1.22], [0.5, -1.16], [0.38, -0.8]], 8, '#8a6a2c', undefined, true);
  b.ball(0.11, 6, 4, steel, { p: [0, -1.2, 0] });
  b.box(0.04, 0.9, 0.04, TONE.canvasShade, { p: [0, -1.7, 0] });
  const frame = s.build();
  const hung = b.build();
  const group = new THREE.Group();
  group.name = 'jupiter-storm-bell';
  const bell = keepLive(painted(hung));
  bell.position.y = 2.7;
  group.add(painted(frame), bell);
  asProp(group, 'jupiter-storm-bell', [
    { shape: 'box', half: [1.1, 0.06, 0.45], at: [0, 0.1, 0] },
    { shape: 'box', half: [0.08, 1.3, 0.08], at: [-0.9, 1.45, 0] },
    { shape: 'box', half: [0.08, 1.3, 0.08], at: [0.9, 1.45, 0] },
  ]);
  return {
    object: group,
    bell,
    dispose() {
      frame.dispose();
      hung.dispose();
    },
  };
}

/** A spyglass on a post, pointed down at the storm. Front -Z. */
function makeSpyglass(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(0.26, 0.3, 0.1, 8, '#2a2f3a', { p: [0, 0.08, 0] });
  s.cyl(0.06, 0.08, 1.25, 6, '#4a5466', { p: [0, 0.74, 0] });
  s.push({ p: [0, 1.5, 0], r: [-0.22, 0, 0] });
  s.cyl(0.13, 0.17, 0.9, 8, TONE.brass, { r: [Math.PI / 2, 0, 0] });
  s.cyl(0.18, 0.18, 0.08, 8, TONE.suit, { p: [0, 0, -0.45], r: [Math.PI / 2, 0, 0] });
  l.cyl(0.1, 0.1, 0.02, 8, '#ffffff', { p: [0, 1.5 + 0.45 * Math.sin(0.22), -0.47 * Math.cos(0.22)], r: [Math.PI / 2 - 0.22, 0, 0] });
  s.pop();
  const body = s.build();
  const lens = l.build();
  const group = new THREE.Group();
  group.name = 'jupiter-spyglass';
  group.add(painted(body), lit(lens, TONE.spark, 1.2));
  return asProp(group, 'jupiter-spyglass', [{ shape: 'cylinder', halfHeight: 0.8, radius: 0.2, at: [0, 0.84, 0] }], { owned: [body, lens] });
}

export interface PlaceOptions {
  folk: Beings | null;
  fence: Fence;
  /** The site's own slice point (`host.breath`). */
  breath(): Promise<void>;
}

export interface EyeOptions extends PlaceOptions {
  /** Ask the storm for a stroke (the weather's). Answers whether it struck. */
  call(): boolean;
  /** Seconds the storm takes to turn once, for the card. */
  turn: number;
}

export async function createEye(ctx: GameContext, opts: EyeOptions): Promise<System> {
  const still = ctx.reducedMotion;
  const props = createPropSet(ctx, 'jupiter-eye');
  const batch = new StaticBatch(props.group, 'jupiter-eye-static');
  const keepOff = deckKeepOff(ctx, opts.fence);
  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;

  // The bell stands to the east of the pad; the rover parks on the pad with the storm ahead.
  const pad = { x: EYE.x, z: EYE.z - 6.2 };
  const bellAt = { x: EYE.x + 4.6, z: EYE.z - 6.6 };
  const hung = makeStormBell();
  props.place(hung, { x: bellAt.x, z: bellAt.z, heading: 0.5 });
  batch.bake(hung);
  keepOff.claim(bellAt.x, bellAt.z, 1.5);
  keepOff.claim(pad.x, pad.z, 2.2);
  await opts.breath();
  for (const east of [-5.2, 8.2]) {
    const spot = { x: EYE.x + east, z: EYE.z - Math.sqrt(Math.max(0, (EYE.radius - 1.3) ** 2 - east * east)) };
    batch.bake(props.place(makeSpyglass(), { x: spot.x, z: spot.z, heading: Math.atan2(-(STORM.x - spot.x), -(STORM.z - spot.z)) }));
    keepOff.claim(spot.x, spot.z, 0.7);
  }
  batch.build();
  await opts.breath();

  const minutes = Math.floor(opts.turn / 60);
  const card: CardData = {
    kicker: 'Eye Balcony',
    title: 'The Red Storm',
    body: 'One slow spiral, wound round an eye that never closes. The Gasfarers built their decks beside it, not away from it, and hung a bell here to greet it. Ring it: the storm answers.',
    facts: [
      { label: 'Across', value: `${STORM.radius * 2} m` },
      { label: 'One turn', value: `${minutes} min ${Math.round(opts.turn - minutes * 60)} s` },
    ],
    tags: ['Lightning', 'Thunder'],
    accent: TONE.lamp,
  };
  /** How hard the bell swings, 0 … 1, and where it is in its swing. */
  let swing = 0;
  let phase = 0;

  // The view from the pad: from over the rover, down into the eye. The controls stay live.
  const shot: CameraShot = { position: { x: pad.x, y: 13, z: pad.z + 6.5 }, target: { x: STORM.x, y: SEA_Y + 18, z: STORM.z } };
  let looking = false;
  const look = (on: boolean, blend: number): void => {
    const rig = ctx.cameraRig as CameraSystem | undefined;
    if (!rig || on === looking) return;
    // Never over somebody else's view: a flight's, a cut-scene's.
    if (on && (rig.scripted || ctx.state.cinematic || ctx.flight?.busy)) return;
    looking = on;
    rig.setScripted(on ? shot : null, { blend });
  };
  const offs = [
    // Moved away by something other than its own wheels: the view goes with it at once.
    ctx.events.on('rover:teleport', () => look(false, 0)),
    ctx.events.on('world:change', () => look(false, 0)),
    ctx.events.on('cine:begin', () => look(false, 0)),
  ];

  props.beacon(
    {
      id: 'jupiter:eye-bell',
      position: new THREE.Vector3(pad.x, 0, pad.z),
      radius: 3,
      prompt: 'Ring the storm bell',
      card,
      onFocus: () => look(true, 1.4),
      onBlur: () => look(false, 1.1),
      onActivate: () => {
        swing = 1;
        phase = 0;
        // A low bell, in the bed's own key; the storm answers unless it has just done so.
        audio()?.tone(8, { voice: 'chime', volume: 0.75, duration: 3.2 });
        audio()?.tone(3, { voice: 'chime', volume: 0.5, duration: 3.6, delay: 0.04 });
        opts.call();
      },
    },
    { color: TONE.lamp, radius: 1.6, focusGlow: 0.35 },
  );

  await opts.breath();

  // Two who stand at the rail and look.
  const watchers = muster(ctx, opts.folk, {
    count: 2,
    center: [EYE.x, EYE.z],
    radius: EYE.radius - 1,
    seed: 2203,
    keepOff,
    spots: [
      { x: EYE.x - 2.6, z: EYE.z - 9.4, kind: 'gaze', faceAt: [STORM.x, STORM.z] },
      { x: EYE.x + 2.4, z: EYE.z - 9.8, kind: 'gaze', faceAt: [STORM.x, STORM.z] },
      { x: EYE.x - 7.4, z: EYE.z - 3.2, kind: 'gaze', faceAt: [STORM.x, STORM.z] },
      { x: EYE.x + 6.2, z: EYE.z - 2.2, kind: 'idle', faceAt: [bellAt.x, bellAt.z] },
      { x: EYE.x - 6.5, z: EYE.z + 3.4, kind: 'rest', faceAt: [STORM.x, STORM.z] },
    ],
    faceAt: [STORM.x, STORM.z],
  });

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      watchers?.update(dt, elapsed);
      if (swing > 0) {
        swing = Math.max(0, swing - dt * 0.45);
        phase += dt * 5.4;
        // With reduced motion the bell sounds and hangs still.
        hung.bell.rotation.z = still ? 0 : 0.32 * swing * Math.sin(phase);
      }
    },
    dispose() {
      look(false, 0);
      for (const off of offs) off();
      watchers?.dispose();
      batch.dispose();
      props.dispose();
    },
  };
}

/* ---------------------------------------------------------- the weigh station */

/** Where the plate lies on the west deck, where its dial stands, and the heap of ballast. */
export const WEIGH = {
  plate: at(-103.5, -37.5),
  dial: at(-103.5, -42.6),
  heap: at(-93.5, -45.5),
} as const;

/** Ground the weigh station takes: the fence keeps moss and bystanders off it. */
export const WEIGH_KEEP: readonly { center: readonly [number, number]; radius: number }[] = [
  { center: [WEIGH.plate.x, WEIGH.plate.z - 2], radius: 5.6 },
  { center: [WEIGH.heap.x, WEIGH.heap.z], radius: 3.2 },
];

const PLATE_RADIUS = 2.6;
/** The needle's rest and its swing at full weight, radians from straight up (clockwise seen from the front). */
const NEEDLE = [-2.0, 1.25] as const;

export async function createWeigh(ctx: GameContext, opts: PlaceOptions): Promise<System> {
  const still = ctx.reducedMotion;
  const props = createPropSet(ctx, 'jupiter-weigh');
  const keepOff = deckKeepOff(ctx, opts.fence);
  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const ratio = Math.abs(WORLDS[WORLD].gravity) / Math.abs(WORLDS.moon.gravity);
  const times = ratio.toFixed(1);

  // The plate: drawn on the deck, a few centimetres proud, nothing solid (the deck carries the rover).
  const s = new Sculpt();
  s.cyl(PLATE_RADIUS, PLATE_RADIUS + 0.12, 0.05, 16, '#2a2f3a', { p: [0, 0.03, 0] });
  s.sector(0, PLATE_RADIUS - 0.25, 0, TAU, '#6f7f9c', 0.058);
  s.sector(PLATE_RADIUS - 0.25, PLATE_RADIUS - 0.1, 0, TAU, TONE.mark, 0.06);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    s.box(0.12, 0.004, 0.5, i % 3 === 0 ? TONE.markPale : '#3d4658', { p: [Math.sin(a) * (PLATE_RADIUS - 0.7), 0.062, Math.cos(a) * (PLATE_RADIUS - 0.7)], r: [0, a, 0] });
  }
  const plateGeometry = s.build();
  const plate = painted(plateGeometry);
  plate.castShadow = false;
  plate.name = 'jupiter-weigh-plate';
  plate.position.set(WEIGH.plate.x, 0, WEIGH.plate.z);
  props.group.add(plate);

  // The dial: a post north of the plate with a round face turned to whoever is on it.
  const d = new Sculpt();
  const l = new Sculpt();
  const FACE = 3.1;
  d.box(1.0, 0.14, 0.8, '#2a2f3a', { p: [0, 0.1, 0] });
  d.box(0.26, FACE - 1.0, 0.26, '#4a5466', { p: [0, (FACE - 1.0) / 2 + 0.16, 0] });
  d.cyl(1.12, 1.12, 0.2, 16, '#3d4658', { p: [0, FACE, 0], r: [Math.PI / 2, 0, 0] });
  d.cyl(1.0, 1.0, 0.04, 16, TONE.canvas, { p: [0, FACE, -0.1], r: [Math.PI / 2, 0, 0] });
  d.torus(1.1, 0.06, 4, 16, TONE.brass, { p: [0, FACE, -0.1] });
  // Ticks round the face from rest to full; the last, where the needle comes to here, in orange.
  for (let i = 0; i <= 6; i++) {
    const a = NEEDLE[0] + ((NEEDLE[1] - NEEDLE[0]) * i) / 6;
    d.box(0.07, 0.24, 0.03, i === 6 ? TONE.suit : '#3d4658', { p: [-Math.sin(a) * 0.8, FACE + Math.cos(a) * 0.8, -0.13], r: [0, 0, a] });
  }
  d.cyl(0.1, 0.1, 0.1, 8, TONE.brass, { p: [0, FACE, -0.16], r: [Math.PI / 2, 0, 0] });
  l.box(0.07, 0.82, 0.03, '#ffffff', { p: [0, 0.36, 0] });
  const dialGeometry = d.build();
  const needleGeometry = l.build();
  const dial = new THREE.Group();
  dial.name = 'jupiter-weigh-dial';
  const needle = keepLive(lit(needleGeometry, TONE.lamp, 1.5));
  needle.position.set(0, FACE, -0.17);
  needle.rotation.z = NEEDLE[0];
  dial.add(painted(dialGeometry), needle);
  asProp(dial, 'jupiter-weigh-dial', [
    { shape: 'box', half: [0.5, 0.06, 0.4], at: [0, 0.1, 0] },
    { shape: 'box', half: [0.13, FACE / 2, 0.13], at: [0, FACE / 2 + 0.05, 0] },
  ]);
  // Its face (-Z) towards the plate, which lies south of it.
  props.place(dial, { x: WEIGH.dial.x, z: WEIGH.dial.z, heading: Math.PI });
  keepOff.claim(WEIGH.dial.x, WEIGH.dial.z, 1.2);
  keepOff.claim(WEIGH.plate.x, WEIGH.plate.z, PLATE_RADIUS + 0.4);
  await opts.breath();

  // Ballast: a heap in this world's stone, and a few stones of it loose on the plating.
  const tones = rockTones(WORLD);
  props.place(makeBoulders({ seed: 2, size: 0.5, tones }), { x: WEIGH.heap.x, z: WEIGH.heap.z, heading: 0.7 });
  keepOff.claim(WEIGH.heap.x, WEIGH.heap.z, 2.2);
  await opts.breath();
  for (const [east, south, seed] of [[-3.4, 1.2, 3], [-2.4, 2.9, 5], [-4.3, 2.6, 8]] as const) {
    props.spawn(makeRock({ size: 0.42, seed, tones }), { x: WEIGH.heap.x + east, z: WEIGH.heap.z + south, heading: seed });
    await opts.breath();
  }

  const card: CardData = {
    kicker: 'West deck',
    title: 'Weigh station',
    body: `Drive onto the plate. The rover has not grown: it is the same rover that hopped over craters on the Moon. Here it is pulled down ${times} times as hard.`,
    facts: [
      { label: 'On the Moon', value: '1.0 ×' },
      { label: 'On this deck', value: `${times} ×` },
    ],
    tags: ['Heavy', 'Very'],
    accent: TONE.lamp,
  };
  props.beacon(
    {
      id: 'jupiter:weigh',
      position: new THREE.Vector3(WEIGH.plate.x, 0.06, WEIGH.plate.z),
      radius: PLATE_RADIUS + 0.4,
      prompt: 'Weigh the rover',
      card,
      onActivate: () => {
        audio()?.play('latch', { volume: 0.7 });
        ctx.events.emit('ui:notice', { text: `The rover weighs ${times} times its Moon weight here` });
        kick = 1;
      },
    },
    { color: TONE.lamp, radius: 1.5, marker: false, focusGlow: 0.35 },
  );

  await opts.breath();

  // Three who weigh ballast: at the dial, at the heap, and one looking back at the main deck.
  const crew = muster(ctx, opts.folk, {
    count: 3,
    center: [WEST.x, WEST.z],
    radius: WEST.radius - 2,
    seed: 3301,
    keepOff,
    spots: [
      { x: WEIGH.dial.x + 2.4, z: WEIGH.dial.z + 0.6, kind: 'tend', faceAt: [WEIGH.dial.x, WEIGH.dial.z] },
      { x: WEIGH.heap.x - 2.2, z: WEIGH.heap.z + 2.6, kind: 'carry', faceAt: [WEIGH.heap.x, WEIGH.heap.z] },
      { x: WEST.x + 9.5, z: WEST.z + 8.5, kind: 'gaze', faceAt: [MAIN.x, MAIN.z] },
      { x: WEST.x + 2.5, z: WEST.z + 11, kind: 'rest', faceAt: [WEST.x, WEST.z] },
      { x: WEST.x - 9.5, z: WEST.z + 3, kind: 'idle', faceAt: [WEIGH.plate.x, WEIGH.plate.z] },
      { x: WEST.x + 6.5, z: WEST.z - 1.5, kind: 'idle', faceAt: [WEIGH.plate.x, WEIGH.plate.z] },
    ],
  });

  /** The needle: where it is (0 rest … 1 full), how fast it moves, and a kick when the rover is weighed. */
  let shown = 0;
  let speed = 0;
  let kick = 0;

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      crew?.update(dt, elapsed);
      const rover = ctx.rover;
      const on = rover ? Math.hypot(rover.position.x - WEIGH.plate.x, rover.position.z - WEIGH.plate.z) < PLATE_RADIUS && rover.grounded : false;
      const target = on ? 1 : 0;
      if (still) {
        shown = target;
      } else {
        // A sprung needle: it overshoots a little and settles.
        speed += ((target - shown) * 60 - speed * 7) * dt + kick * 2.2;
        kick = 0;
        shown += speed * dt;
      }
      needle.rotation.z = NEEDLE[0] + (NEEDLE[1] - NEEDLE[0]) * shown;
    },
    dispose() {
      crew?.dispose();
      plate.removeFromParent();
      plateGeometry.dispose();
      dialGeometry.dispose();
      needleGeometry.dispose();
      props.dispose();
    },
  };
}

/**
 * The wormhole between Saturn and the black hole: one END of it. Off the edge of its world's
 * deck hangs a ball of glass with the far world's sky inside it (wormhole/mouth.ts). It pulls,
 * and the pull is seen: grains stream off the deck into the glass (wormhole/grains.ts). Past
 * the amber lights there is no stopping: the rover is taken, flies a passage that is played
 * (wormhole/throat.ts, wormhole/plan.ts) while the far world is built, and comes out of the
 * OTHER mouth, on the deck in front of it, the ball behind it, facing that world's middle.
 *
 * WHY IT IS SHARED. Each world's pack installs this one factory with its own row of the table
 * (src/contract/wormhole.ts), so the two mouths are the same thing and neither pack carries
 * the other's. It imports no pack and nothing of either world but its data: everything of an
 * end comes from `WORMHOLE.ends[id]`, the worlds' definitions and `ctx`. It is in neither
 * world's chunk at boot.
 *
 * THE PULL. One push on the rover, towards the mouth's middle, on the level (`pullAt` in
 * wormhole/plan.ts; the strengths are the end's own). Reckoned, not driven: on Saturn 2.4 m/s²
 * on the outer band's lane (a coasting rover curves in, a parked one holds), 5.1 at the amber
 * line, where the parking brake's 4.8 lets go, 10.4 on the middle of the lip and 30 where the
 * rover is taken; at the black hole nothing beyond 23 m of the glass (the hole's own pull is
 * what it was, to the digit), 10.2 against the hole's 2.5 at the amber line, where the parking
 * brake's 8 lets go a pace further out, and 35.4 where the rover is taken.
 * PAST THE AMBER LINE THE TYRES LET GO AS WELL (`PULL.tyres` in wormhole/plan.ts, which has the
 * numbers): a rover parked across the pull stood on its tyres' sideways grip, which is more
 * than the pull for some metres past the line, and was not taken. So for as long as the mouth
 * pulls, a rover nearer its middle than the amber line is has its tyres left a quarter of
 * their grip (`RoverApi.setGrip`), and goes in whichever way it faces; the step it is back
 * outside the line, or the mouth no longer pulls, they are its own again. Taken, it goes on
 * into the glass on the eased tyres, and has them back as it floats in the throat.
 * A rover is TAKEN when its middle is within `capture` of the mouth's middle: its wheels are
 * still on the lip then.
 * OFF, and nobody is taken: while the mouth is not open (its far side gated, or out of reach);
 * for `WORMHOLE.rest` seconds after the rover was last placed on this world (an arrival through
 * the wormhole, a rover turned back, a quick trip, a reset); while a passage plays; while a
 * flight, a quick trip or a cinematic has the rover; while it is put away or weightless by
 * somebody else. A mouth that is not open is SOLID glass (a ball collider of its size): dark,
 * it stops a rover, as it looks it would. The ball is off again the moment the mouth opens and
 * while a passage plays, and it turns solid only once the rover is `MOUTH.clear` outside it.
 * `?wormhole=0` builds nothing of it at all (for a comparison, and for the performance laps):
 * the lip is then a bare tongue of deck.
 *
 * THE PASSAGE IS PLAYED. No cinematic, no bars, nothing to skip: the rover is the visitor's
 * own with every control live, the view theirs, the HUD up with a readout.
 *   mouth    taken. A run in progress is cancelled, the readout starts and the far world's
 *            build is asked for (`ctx.worlds.load`). The rover rolls on into the glass.
 *   flood    0.6 s later, or 4 m inside the glass: the seam's light fills the ball and the
 *            interface's curtain goes WHITE. Behind it the rover is put into the throat, far
 *            off this world's decks, weightless; two frames later the white lifts onto the
 *            throat's own glare. Light to light: there is no black frame in it.
 *   throat   the beats of wormhole/plan.ts. Thrust, steer, rise and sink all move the rover,
 *            and none gets it anywhere: the hold (a second push) has it back, harder with
 *            every metre. Sink held, or thrust ahead, hurries the clock up to 2.2 times; a
 *            control still down from driving in counts once it has been let go. The exit is
 *            DUE when the far world is built and the cruise has had its five seconds. Only
 *            then is the ground round the far `out` point warmed (`ctx.stream.warm` keeps a
 *            point for three seconds: warmed any earlier, the rover would arrive on a bare
 *            deck), and the exit begins when that has resolved. At its end, behind a white
 *            flash, THE HAND-OVER: the rover is set down 0.3 m over the far deck at the far
 *            `out` point (the teleport changes world: sky, sound, map, camera and a built
 *            rocket follow 'world:change' by themselves), its boost is refilled, the passage
 *            is put away, the curtain lifts and one notice says where it is. If the warm is
 *            older than 2.5 s by then, the white is held and the ground warmed again first.
 *   turn     the far world could not be built, or `patience` seconds have passed: the far end
 *            closes and the rover is stood at this end's own `out` (the interface has said
 *            why a load failed; one that never ends gets one notice from here).
 *   dark     the program did not link: nothing can be shown, so the map's quick trip is asked
 *            for (`'ui:travel'` to the far world's port) and does the rest.
 * The passage's clock goes by time, never by frames, and a game frame held to its longest is
 * measured by the wall clock: a long frame while the far world builds is a dropped frame, not
 * a slower passage. With reduced motion: three stills, black curtains that cut, no hurry.
 *
 * THIS SYSTEM OWNS THE BOUNDS IN THE THROAT (a weightless rover is exempt from every limit of
 * its world): on every fixed step a rover further than `throat.reach` from the hang point is
 * stood at this end's `out`, and one that has lost the float is given it back.
 *
 * EVERY WAY OUT PUTS THE PASSAGE AWAY (`settle`: the shell hidden, the view's hint and the
 * readout gone, its own curtain lifted, the float given back only where nobody else placed the
 * rover): its own hand-over or turn; a placement by somebody else (the reset key, a recall, a
 * quick trip, a test's teleport); another world; a rover put away by somebody else or taken
 * for a flight; the world unloaded. A quick trip behind its curtain holds the passage; should
 * the trip fail, the passage's own curtain is put back. A stale answer does nothing: every
 * passage has a serial number, and a load or a warm that comes back for an older one is
 * dropped.
 *
 * WHAT STANDS BY THE MOUTH (the kit only): the lip drawn as painted deck with a kerb in the
 * colour the map draws it in (the terrain's plain slab is hidden); an amber bar across the
 * deck on the amber line; four edge lights; a pad with a card and "Ping the far side"; a
 * fingerpost. The lip, the bar, the lights' seats, the post and the pad's plate are one
 * merged mesh; the pad's lights and the post's words are drawn only while the rover is within
 * 70 m of the mouth, and so are the grains and the four lights, which also go dark with a
 * mouth that sleeps. Reckoned, not driven: one draw call more than `?wormhole=0` from across
 * the world, ten more standing at the lip's foot on high.
 *
 * RULES. No word here is about the owner. Nothing is allocated per frame or per fixed step
 * (the readout, the picture's frame and the sound's options are written in place). Nothing in
 * `update` or `fixedUpdate` throws: what could is caught, and the passage turns back. No
 * curtain of this module reaches 0.99, so "Approaching" never shows. No stamp is granted and
 * no 'rover:travel' is sent: the stamp lands by the passport's own rule, at the landing place.
 *
 * DEBUG: `__zemanister.systems['saturn:wormhole'].debug` and `['blackhole:wormhole'].debug`:
 * `end` (its row of the table), `mouth`, `out`, `far` (where a rover that goes in comes out),
 * `throat`; `open` and `why`; `armed`; `pull(distance)` and `weight` (what it pulls the rover
 * by now); `tyres` (the share of their grip it leaves the rover's tyres now); `grains`; `pass`
 * (`playing`, `phase`, `beat`, `t`, `rate`, `load`, `due`, `warmedAgo`, `still`); `passes`,
 * `turned`; `play()` (puts the rover on the lip 3 m short of the glass, nose in, and lets the
 * mouth take it); `patience` and `deny` (settable).
 */
import * as THREE from 'three';
import { WORMHOLE, wormholePoint, type WormholeEnd, type WormholeEndId } from '../contract/wormhole';
import { worldById } from '../config';
import type { AudioSystem, CameraSystem, CardData, GameContext, GameEvents, RoverSystem, System } from '../types';
import { KIT_COLORS as C, StaticBatch, createPropSet, headingTo, makeSignpost, paintMaterial } from './props';
import { makeCurtain, type CurtainColor } from './wormhole/curtain';
import { makeGrains, type GrainLamp } from './wormhole/grains';
import { makeMouth } from './wormhole/mouth';
import {
  DEG,
  DRESS,
  FLOAT,
  FOUND,
  GRAINS,
  HOLD,
  LOOK,
  MOUTH,
  PASS,
  PULL,
  RIDE,
  STILLS,
  TAU,
  clamp01,
  layoutOf,
  lerp,
  pullAt,
  smooth,
  tierOf,
  type Beat,
  type Layout,
  type Phase,
  type Spot,
} from './wormhole/plan';
import { wormholeLinked } from './wormhole/shader';
import { makeThroat, type ThroatFrame } from './wormhole/throat';

/** The words of it: the site's own copy, none about the owner. */
const TITLE = 'Wormhole';
const PROMPT = 'Ping the far side';
const HINT = 'Hold thrust ahead to go faster';
const CANCEL = 'Into the wormhole';
const CARD_OPEN = 'A way through, off the edge. Past the amber lights there is no stopping.';
const CARD_OFFLINE = 'The far side cannot be reached just now.';
const ANSWERS = 'The far side answers.';
const SILENT = 'No answer from the far side.';
const OPEN = 'Open';
/** How fast the passage runs, in words, for every tenth from 1 to `PASS.pace`; and the far side's progress, for every hundredth. Made once: a passage makes no string. */
const PACES: readonly string[] = Array.from({ length: Math.round((PASS.pace - 1) * 10) + 1 }, (_pace, tenth) => `×${(1 + tenth / 10).toFixed(1)}`);
const PERCENTS: readonly string[] = Array.from({ length: 101 }, (_share, percent) => `${percent}%`);

/** The sound of a passage: when the four pad notes sound, seconds of its clock; a plucked tick this often; the ticks' degrees. */
const PAD_AT: readonly number[] = [0.8, 2.6, 4.4, 6.2];
const TICK_EVERY = 0.42;
const TICKS: readonly number[] = [18, 21, 19, 23, 20, 22, 17];

export type WormholeWhy = 'open' | 'offline' | 'param' | 'gated';

export interface WormholeDebug {
  /** This end's row of the table (src/contract/wormhole.ts). */
  readonly end: WormholeEnd;
  /** The ball: its middle and its radius, in the scene. */
  readonly mouth: { readonly x: number; readonly y: number; readonly z: number; readonly radius: number };
  /** Where a rover comes out of this mouth, and where one that goes into it comes out. */
  readonly out: Readonly<Spot>;
  readonly far: Readonly<Spot>;
  /** The throat: its hang point, the heading the rover hangs at, the shell's radius. */
  readonly throat: { readonly x: number; readonly y: number; readonly z: number; readonly heading: number; readonly shell: number };
  /** The mouth is open, and if not, why not: 'offline' its far side cannot be reached, 'param' `?wormhole=0`, 'gated' its far world has not been visited. */
  readonly open: boolean;
  readonly why: WormholeWhy;
  /** It pulls, and would take a rover that came within reach, on this fixed step. */
  readonly armed: boolean;
  /** The pull `distance` metres from the mouth's middle on the level, m/s² (the law, whether it is armed or not). */
  pull(distance: number): number;
  /** What it pulls the rover by now, m/s²; 0 while it is not armed. */
  readonly weight: number;
  /** The share of their grip this end leaves the rover's tyres now: `PULL.tyres` past the amber line while it pulls (and on into the glass), else 1. */
  readonly tyres: number;
  /** The grains: slivers in the mesh, and how many are drawn now. */
  readonly grains: { readonly count: number; readonly live: number };
  /**
   * The passage: whether one is on, where it is, which beat plays in the throat (null outside
   * it), seconds on its own clock, how fast that runs (1 … 2.2), how far the far world's build
   * has got (0 … 1), whether the exit is due, seconds of the wall clock since the far ground
   * was warmed (-1: it has not been), and whether the calm stills play.
   */
  readonly pass: {
    readonly playing: boolean;
    readonly phase: Phase;
    readonly beat: Beat | null;
    readonly t: number;
    readonly rate: number;
    readonly load: number;
    readonly due: boolean;
    readonly warmedAgo: number;
    readonly still: boolean;
  };
  /** Rovers handed to the far world, and rovers stood back at this end's `out`, since it was built. */
  readonly passes: number;
  readonly turned: number;
  /**
   * Put the rover on the lip, 3 m short of the glass, nose in: the mouth takes it from there.
   * False if something else has the rover or the view, or the mouth is not open.
   */
  play(): boolean;
  /** Seconds a passage waits for its far world before it turns back. */
  patience: number;
  /** The next passage treats its far world as one that could not be built. */
  deny: boolean;
}

export type WormholeSystem = System & { readonly debug: WormholeDebug };

/** Bare ground for an end's dressing: a disc round the point just inside the deck's edge, on the bearing. */
export function wormholeKeep(id: WormholeEndId): { center: [number, number]; radius: number } {
  const end = WORMHOLE.ends[id];
  return { center: wormholePoint(worldById(end.world).center, end.bearing, end.lip.r - DRESS.keep.inside), radius: DRESS.keep.radius };
}

/** An end that does nothing: `?wormhole=0`, or a world whose ground has no lip for it yet. */
function inert(layout: Layout, why: WormholeWhy, still: boolean): WormholeSystem {
  const { end, mouth, hang } = layout;
  return {
    debug: {
      end,
      mouth,
      out: layout.out,
      far: layout.far,
      throat: { x: hang.x, y: hang.y, z: hang.z, heading: hang.heading, shell: end.throat.shell },
      open: false,
      why,
      armed: false,
      pull: (distance) => pullAt(end, distance),
      weight: 0,
      tyres: 1,
      grains: { count: 0, live: 0 },
      pass: { playing: false, phase: 'idle', beat: null, t: 0, rate: 1, load: 0, due: false, warmedAgo: -1, still },
      passes: 0,
      turned: 0,
      play: () => false,
      patience: PASS.patience,
      deny: false,
    },
  };
}

/** The one line about the wormhole need not be said: it has been, or the visitor has been through it from either end (kept between visits; where this browser keeps nothing, it is said once a visit). */
function wasTold(): boolean {
  try {
    const kept = window.localStorage.getItem(FOUND.key);
    return kept !== null && (JSON.parse(kept) as { told?: unknown }).told === true;
  } catch {
    return false;
  }
}

function keepTold(): void {
  try {
    window.localStorage.setItem(FOUND.key, '{"told":true}');
  } catch {
    // Storage is full or forbidden: the line is said again on the next visit.
  }
}

export function createWormholeEnd(ctx: GameContext, id: WormholeEndId, opts?: { elsewhere?(test: () => boolean): () => void }): WormholeSystem {
  const L = layoutOf(id);
  const { end, world, there, farEnd } = L;
  const still = ctx.reducedMotion;
  if (ctx.params.get('wormhole') === '0') return inert(L, 'param', still);
  if (world.surface !== 'platforms' || !world.shapes.some((shape) => shape.id === end.lip.id) || !farEnd) {
    console.warn(`[zemanister] the wormhole at ${world.name} is not built: ${farEnd ? `the ground has no deck "${end.lip.id}" for its lip` : 'the table names no far end for it'}`);
    return inert(L, 'offline', still);
  }

  const M = L.mouth;
  const H = L.hang;
  const tier = tierOf(ctx.quality.settings.detail);
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const audioOf = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const rigOf = (): CameraSystem | undefined => ctx.cameraRig as CameraSystem | undefined;
  const sentence = there.words.inSentence;
  const AHEAD = `Ahead: ${sentence}`;
  const THROUGH = `Through the wormhole to ${sentence}.`;
  const SAID = `${THROUGH} ${HINT}.`;
  const LATE = `${there.name} is taking too long. Try again in a moment.`;
  const CARD_GATED = `It opens once you have been to ${sentence}.`;
  const GATED_ANSWER = `No answer. ${CARD_GATED}`;
  /** The colour this module's curtain is drawn in: white, and black where motion is reduced (a white cut is a flash). */
  const TINT: CurtainColor = still ? 'black' : 'white';

  /* ---------------------------------------------------------- the pictures */
  const mouth = makeMouth(L, tier);
  ctx.scene.add(mouth.mesh);
  const throat = makeThroat(L, tier);
  ctx.scene.add(throat.mesh);

  /* ----------------------------------------------------------- at the mouth */
  const props = createPropSet(ctx, `${end.world}-wormhole`);
  const batch = new StaticBatch(props.group, `${end.world}-wormhole-deck`);
  // One mesh for everything painted here. It casts, for the post's sake; what lies flat in it throws no shadow anyone could see.
  const paint = batch.sculpt(paintMaterial());
  const shade = `#${new THREE.Color(end.lip.paint).multiplyScalar(0.55).getHexString()}`;

  // The lip, drawn as the deck it is: its paint, a kerb in the colour the map draws it in, and its side under that.
  paint.push({ p: [L.lip[0], 0, L.lip[1]] });
  paint.sector(0, end.lip.radius - DRESS.kerb, 0, TAU, end.lip.paint, DRESS.lift);
  paint.sector(end.lip.radius - DRESS.kerb, end.lip.radius, 0, TAU, end.lip.color, DRESS.lift);
  paint.cyl(end.lip.radius, end.lip.radius, world.thickness, 40, shade, { p: [0, DRESS.lift - world.thickness / 2, 0] }, true);
  paint.pop();
  const slab = ctx.terrain.of(end.world).object?.getObjectByName(end.lip.id) ?? null;
  if (slab) slab.visible = false;

  // The amber bar, across the deck on the amber line.
  const [amberX, amberZ] = L.at(end.amber);
  paint.push({ p: [amberX, 0, amberZ], r: [0, L.inward, 0] });
  paint.box(DRESS.bar.half * 2, 0.012, DRESS.bar.width, DRESS.amber, { p: [0, DRESS.lift + 0.006, 0] });
  paint.pop();

  // Four edge lights: two where the lip leaves the deck's edge, pointing in; two on the ends of the amber bar, along it.
  // Their seats are painted here, as the kit's edge light has them; their bars ride with the grains.
  const lamps: GrainLamp[] = [];
  for (const side of [-1, 1]) {
    const [footX, footZ] = L.at(end.lip.r - DRESS.light.foot, side * (end.lip.radius - DRESS.light.inset));
    lamps.push({ x: footX, y: DRESS.lift + 0.085, z: footZ, heading: L.inward, color: end.lip.color });
    const [barX, barZ] = L.at(end.amber, side * DRESS.light.amberAt);
    lamps.push({ x: barX, y: DRESS.lift + 0.085, z: barZ, heading: L.inward + Math.PI / 2, color: DRESS.amber });
  }
  for (const lamp of lamps) {
    paint.push({ p: [lamp.x, 0, lamp.z], r: [0, lamp.heading, 0] });
    paint.box(0.26, 0.07, DRESS.light.length, C.trim, { p: [0, DRESS.lift + 0.035, 0] });
    for (const tip of [-1, 1]) paint.box(0.3, 0.085, 0.1, C.hull, { p: [0, DRESS.lift + 0.0425, tip * (DRESS.light.length / 2 - 0.05)] });
    paint.pop();
  }

  // The fingerpost, on the amber line to the side away from the port: the way back to the landing place, and the way in.
  const port = world.zones.find((zone) => zone.id === world.port) ?? world.zones[0];
  const [postX, postZ] = L.post;
  const post = props.place(
    makeSignpost({
      boards: [
        { text: port.name, direction: headingTo(postX, postZ, port.center[0], port.center[1]) },
        { text: TITLE, direction: headingTo(postX, postZ, M.x, M.z) },
      ],
    }),
    { x: postX, z: postZ },
    // Merged below, it has nothing left to topple: it stands.
    { breakable: false },
  );
  batch.bake(post);

  /* ----------------------------------------------------------- open or shut */
  /** The far side's code: not asked for yet, asked for, in hand, or out of reach. */
  let fetched: 'none' | 'asking' | 'ok' | 'failed' = 'none';
  let why: WormholeWhy = end.gated && !ctx.worlds.unlocked(end.to) ? 'gated' : 'open';
  let open = why === 'open';
  /** How open the glass is drawn, and how much of the grains shows: each eased. */
  let openLevel = open ? 1 : 0;
  let grainShow = 0;
  /** The rover is by the mouth (`MOUTH.near`), as the last frame had it. */
  let wasNear = false;
  let disposed = false;
  /** Shut, the glass is solid: a ball of its size in the physics. Off while the mouth is open (the pull takes a rover before it could touch) and while a passage plays. */
  const glass = ctx.physics.addStatic(ctx.rapier.ColliderDesc.ball(M.radius), { position: { x: M.x, y: M.y, z: M.z } });
  let solid = !open;
  glass.setEnabled(solid);

  const card: CardData = { kicker: TITLE, title: `To ${sentence}`, body: open ? CARD_OPEN : CARD_GATED, accent: end.lip.color };
  const notice: GameEvents['ui:notice'] = { text: '' };
  const say = (text: string): void => {
    notice.text = text;
    ctx.events.emit('ui:notice', notice);
  };
  /** The pad's use: a ping, and whether the far side answers it. */
  const ping = (): void => {
    audioOf()?.play('ping');
    if (why === 'gated') {
      say(GATED_ANSWER);
      return;
    }
    ctx.worlds.prefetch(end.to).then((ok) => {
      if (disposed) return;
      fetched = ok ? 'ok' : 'failed';
      say(ok ? ANSWERS : SILENT);
    });
  };
  // The pad: flush with the deck, to the port's side of the bearing and inside the amber line, so that a rover parked on it holds.
  const [padX, padZ] = L.pad;
  const pad = props.beacon(
    { id: `${end.world}:wormhole`, position: new THREE.Vector3(padX, 0, padZ), radius: DRESS.pad.reach, prompt: PROMPT, card, onActivate: ping },
    { color: end.lip.color, radius: DRESS.pad.radius, marker: false, focusGlow: 0.5 },
  );
  // Its plate goes into the one painted mesh with the rest (and so casts, as the rest does: it is 5 cm tall).
  const kitPaint = paintMaterial();
  pad.object.traverse((node) => {
    if (node instanceof THREE.Mesh && node.material === kitPaint) node.castShadow = true;
  });
  batch.bake(pad.object);
  batch.build();
  // What is small here is drawn only while the rover is by the mouth (see `look`).
  post.visible = false;
  pad.object.visible = false;

  const grains = makeGrains({
    x: M.x,
    y: M.y,
    z: M.z,
    radius: M.radius,
    count: still ? Math.round(GRAINS.counts[tier] * GRAINS.calmShare) : GRAINS.counts[tier],
    pace: still ? GRAINS.calmPace : 1,
    tints: LOOK[id].grains,
    lamps,
    pull: (d) => pullAt(end, d),
    deck: (x, z) => ctx.terrain.surfaceAt(x, z) !== 'void',
    seed: world.seed + end.bearing,
  });
  grains.mesh.visible = false;
  ctx.scene.add(grains.mesh);

  /* ------------------------------------------------------------ the passage */
  let playing = false;
  let phase: Phase = 'idle';
  /** One more for every passage begun or put away: a load or a warm that answers an older number is dropped. */
  let serial = 0;
  /** This system is moving the rover: the placement that follows is its own. */
  let moving = false;
  /** `debug.play` is placing the rover: that placement does not rest the mouth. */
  let staging = false;
  /** This system has set the rover afloat, and nothing has placed it since. */
  let floated = false;
  /** A rover of this end is in the throat (said from before it is put there until it is put elsewhere). */
  let inThroat = false;
  /** A quick trip had its curtain down over the passage; the game was paused over this module's curtain. */
  let held = false;
  let lulled = false;
  /** The passage wants its curtain up just now. */
  let white = false;
  /** Seconds the mouth still rests after the rover was placed on this world. */
  let rest = 0;
  let armed = false;
  let weight = 0;
  /** This end has the rover's tyres eased (see `loosen`). */
  let loosened = false;
  /** In the glass: seconds since the rover was taken; the flood, 0 … 1; seconds until the curtain is down; frames until it lifts in the throat; seconds since it lifted. */
  let mouthTime = 0;
  let flood = 0;
  let downLeft = 0;
  let liftIn = 0;
  let sinceLift = 0;
  /** Seconds of the game's clock since the rover was taken; the passage's own clock, and how fast it runs. */
  let waited = 0;
  let clock = 0;
  let pace = 1;
  /** Thrust ahead and sink were down as the rover arrived in the throat: each counts towards the pace once it has been let go. */
  let carriedAhead = false;
  let carriedSink = false;
  /** The far world's build: how far it has got, 0 … 1; it is built; it could not be. */
  let share = 0;
  let loaded = false;
  let failed = false;
  /** The far ground: asked to be warm (the exit is due), warm, when it became so (wall clock, ms), and being warmed a second time behind the white. */
  let warming = false;
  let warmed = false;
  let warmedAt = 0;
  let rewarming = false;
  /** When the exit, or the turn, began on the passage's clock; -1: it has not. */
  let exitAt = -1;
  let turnAt = -1;
  /** The turn is for a far world that never answered, not one that failed: it is said so. */
  let late = false;
  /** The last curtain has been drawn; seconds of it left. */
  let flashed = false;
  let flashLeft = 0;
  /** Dark: the quick trip has been asked for, and the seconds it still has to take the rover. */
  let darkAsked = false;
  let darkLeft = 0;
  /** The far end's radius as it is drawn, degrees; what it was, and the far body in it, when the exit or the turn began. */
  let aheadNow: number = PASS.ahead[0];
  let aheadFrom: number = PASS.ahead[0];
  let bodyFrom = 0;
  /** Reduced motion: which of the three stills is up, and seconds into it. */
  let which = 0;
  let into = 0;
  /** Cues: pad notes sounded, the clock at the last tick, ticks sounded. The rig's shake as this system reckons it. The wall clock at the last frame of a passage (0: none yet). */
  let notes = 0;
  let tickAt = 0;
  let ticks = 0;
  let trauma = 0;
  let stamp = 0;
  /** Counts for a test. */
  let passes = 0;
  let turned = 0;
  let patience: number = PASS.patience;
  let deny = false;

  const curtain = makeCurtain(ctx);
  /** The far body: its share of the far end's window, and its radius as it is seen from the far `out` point, degrees. */
  const far = there.sky.space;
  const bodyShare = far.family === 'hole' ? PASS.body.hole : PASS.body.gas;
  const bodyAt = there.map?.body;
  const arrival = bodyAt ? Math.asin(Math.min(1, bodyAt.radius / farEnd.out.r)) / DEG : STILLS.ahead;
  /** The picture's frame, written in place and handed to the shell every frame of the throat. */
  const view: ThroatFrame = { clock: 0, flow: 0, bend: 1, ahead: PASS.ahead[0], body: 0, arrive: 0, astern: PASS.astern[0], asternShow: 1, glare: 1, show: 1, deck: 0, deckY: 0, tint: 0 };
  const REST = { pitch: PASS.rest } as const;

  /** The readout, fed to the HUD every frame of a passage: one object and two cells, written to in place. */
  const speed: { label: string; value: string } = { label: 'Speed', value: PACES[0] };
  const farSide: { label: string; value: string } = { label: 'Far side', value: PERCENTS[0] };
  const readout: GameEvents['ui:readout'] & { note: string; say: string } = { id: `${end.world}:wormhole`, title: TITLE, cells: [speed, farSide], note: HINT, say: SAID };
  /** What takes the readout away at once. */
  const none: GameEvents['ui:readout'] = { id: readout.id, title: TITLE, cells: [] };

  /** The sound: a bass note on entering, pad notes stepping from this world's chord to the far one's, ticks with the flow, three chimes rising at the exit. Options written to instead of made anew. */
  const nearChord = world.sound.bed.pad.chord;
  const farChord = there.sound.bed.pad.chord;
  const padDegrees: readonly number[] = [nearChord[0], nearChord[2], farChord[2], farChord[0]];
  const bassNote = { voice: 'bass' as const, volume: 0.5, duration: 2.4 };
  const padNote = { voice: 'pad' as const, volume: 0.26, duration: 3 };
  const tickNote = { voice: 'pluck' as const, volume: 0.08, duration: 0.09 };
  const chime = { voice: 'chime' as const, volume: 0.3, duration: 2.6, delay: 0 };

  /* ---------------------------------------------------------------- pushes */
  const pull = roverOf()?.addPush({
    world: end.world,
    grounded: PULL.grounded,
    lever: PULL.lever,
    steer: PULL.steer,
    whip: PULL.whip,
    sample(p, _v, out) {
      if (!armed) return;
      const dx = M.x - p.x;
      const dz = M.z - p.z;
      const d = Math.hypot(dx, dz);
      const a = pullAt(end, d);
      if (a <= 0 || d < 1e-3) return;
      out.x = (dx / d) * a;
      out.z = (dz / d) * a;
    },
  });

  /** The amber line as the pull has it: metres from the mouth's middle, on the level. Nearer than this no parked brake holds. */
  const AMBER = end.mouth.r - end.amber;
  /**
   * Past the amber line there is no stopping, whichever way the rover faces (`PULL.tyres`): a
   * rover across the pull stands on its tyres' sideways grip, which is more than the pull for
   * some metres on. So while the mouth pulls, a rover past the line has its tyres eased
   * (`RoverApi.setGrip` only stores a number: said on every fixed step it holds), and they are
   * its own again on the first step that it does not: said once, so that nobody else's grip
   * on this world is written over.
   */
  const loosen = (rover: RoverSystem, on: boolean): void => {
    if (on) {
      rover.setGrip(PULL.tyres);
      loosened = true;
    } else if (loosened) {
      rover.setGrip(1);
      loosened = false;
    }
  };

  /** The throat's hold (see `HOLD`): back to the hang point, harder with every metre. Nothing outside the throat. */
  const hold = roverOf()?.addPush({
    world: end.world,
    sample(p, _v, out) {
      if (!inThroat || phase !== 'throat') return;
      const dx = H.x - p.x;
      const dy = H.y - p.y;
      const dz = H.z - p.z;
      const off = Math.hypot(dx, dy, dz);
      if (off < 1e-3) return;
      const a = Math.min(HOLD.most, HOLD.pull * off * (1 + (off / HOLD.firm) * (off / HOLD.firm)));
      out.x = (dx / off) * a;
      out.y = (dy / off) * a;
      out.z = (dz / off) * a;
    },
  });

  /** A rover of this end is in the throat: asked by the black hole's tide, every frame and every fixed step. By where the rover stands, which is true from the instant it is put there. */
  const unhook = opts?.elsewhere?.(() => {
    if (!inThroat) return false;
    const rover = roverOf();
    if (!rover) return false;
    const p = rover.position;
    return Math.hypot(p.x - H.x, p.z - H.z) < end.throat.shell;
  });

  /* ------------------------------------------------------------- the ways out */
  /**
   * Put the passage away: nothing of it is shown, said or held any more, and no curtain of its
   * own is left drawn. The rover is not moved. `release`: it is left where it is (somebody else
   * has it, or the world is going), so the weight this system took from it is given back;
   * otherwise whoever placed it has done that already.
   */
  const settle = (release: boolean): void => {
    const afloat = floated;
    playing = false;
    phase = 'idle';
    serial++;
    floated = inThroat = held = lulled = white = rewarming = false;
    liftIn = 0;
    flood = 0;
    stamp = 0;
    throat.hide();
    mouth.set(openLevel, 0);
    rigOf()?.setRest(null);
    if (release && afloat) roverOf()?.setWeightless(null);
    ctx.events.emit('ui:readout', none);
    // (A quick trip, a cinematic or a flight that has begun meanwhile has the curtain now, and lifts it itself.)
    curtain.lift(still ? 0 : PASS.lift);
  };

  /** The passage ends where it began: the rover is stood at this end's own `out`, and the mouth rests. */
  const turnBack = (words: string | null): void => {
    const rover = roverOf();
    inThroat = false;
    if (rover) {
      moving = true;
      try {
        rover.teleport(L.out.x, L.out.z, L.out.heading, PASS.set);
      } finally {
        moving = false;
      }
      rover.refillBoost();
    }
    turned++;
    rest = WORMHOLE.rest;
    settle(false);
    if (words) say(words);
  };

  /**
   * The hand-over: the rover out of the throat and onto the far deck, the passage put away
   * behind it. False: not yet (the far ground is being warmed again, behind the curtain).
   */
  const handOver = (rover: RoverSystem): boolean => {
    if (rewarming) return false;
    if (performance.now() - warmedAt > PASS.stale * 1000) {
      // The stream has let the warmed ground go meanwhile (a pause, a hidden tab, a slow passage): once more, with the curtain held.
      rewarming = true;
      if (!curtain.drawn) {
        white = true;
        curtain.draw(PASS.opacity, 0, TINT);
      }
      const mine = serial;
      ctx.stream.warm({ world: end.to, x: L.far.x, z: L.far.z }).then(() => {
        if (serial !== mine) return;
        rewarming = false;
        warmedAt = performance.now();
      });
      return false;
    }
    inThroat = false;
    let arrived = false;
    moving = true;
    try {
      // A little over the deck: it comes down onto its wheels as the curtain lifts, and is seen to settle, not to appear.
      rover.teleport(L.far.x, L.far.z, L.far.heading, PASS.set);
      arrived = ctx.worlds.current.id === end.to;
    } finally {
      moving = false;
    }
    if (!arrived) {
      // Refused (the far world is not there after all): the passage turns back.
      turnBack(null);
      return true;
    }
    rover.refillBoost();
    passes++;
    settle(false);
    say(THROUGH);
    return true;
  };

  /** Straight to the dark: nothing can be shown, so the map's quick trip is asked to take the rover (on the next frame: a rover is taken inside a fixed step), and given a moment to. */
  const darken = (): void => {
    phase = 'dark';
    darkAsked = false;
    darkLeft = PASS.dark;
    console.warn('[zemanister] the wormhole cannot show its passage (its program did not link): a quick trip takes the rover instead');
  };

  /* ------------------------------------------------------------- the passage */
  /** A rover is taken. From here on the passage has it, however it ends. */
  const begin = (): void => {
    playing = true;
    phase = 'mouth';
    serial++;
    const mine = serial;
    armed = false;
    weight = 0;
    floated = inThroat = held = lulled = white = rewarming = false;
    mouthTime = flood = downLeft = sinceLift = waited = clock = 0;
    liftIn = 0;
    pace = 1;
    share = 0;
    loaded = failed = warming = warmed = late = flashed = false;
    warmedAt = flashLeft = darkLeft = 0;
    exitAt = turnAt = -1;
    aheadNow = aheadFrom = PASS.ahead[0];
    bodyFrom = 0;
    which = into = notes = tickAt = ticks = trauma = stamp = 0;
    // A run that ends here is void, and its panel says so.
    if (ctx.activities.current) ctx.activities.cancel(CANCEL);
    // Whoever has been through it need not be told that it is there (from either end: the far one writes the key Saturn's end reads).
    if (!told || found === null) {
      told = true;
      keepTold();
    }
    speed.value = PACES[0];
    farSide.value = PERCENTS[0];
    readout.note = still ? AHEAD : HINT;
    readout.say = still ? THROUGH : SAID;
    if (!wormholeLinked(ctx.renderer)) {
      darken();
      return;
    }
    if (deny) {
      deny = false;
      failed = true;
      return;
    }
    ctx.worlds
      .load(end.to, {
        onProgress: (progress) => {
          if (serial === mine && progress > share) share = Math.min(1, progress);
        },
      })
      .then((ok) => {
        if (serial !== mine) return;
        if (ok) {
          loaded = true;
          share = 1;
        } else failed = true;
      });
  };

  /** Ask for the ground round the far `out` point: the exit is due. `warmed` comes back by itself. */
  const warm = (): void => {
    warming = true;
    warmed = false;
    const mine = serial;
    ctx.stream.warm({ world: end.to, x: L.far.x, z: L.far.z }).then(() => {
      if (serial !== mine) return;
      warmed = true;
      warmedAt = performance.now();
    });
  };

  const beginExit = (): void => {
    exitAt = clock;
    flashed = false;
    flashLeft = 0;
    aheadFrom = aheadNow;
    bodyFrom = aheadNow * bodyShare;
    readout.note = AHEAD;
    const audio = audioOf();
    for (let i = 0; i < 3; i++) {
      chime.delay = 0.2 + i * 0.35;
      audio?.tone(farChord[i + 1] + 5, chime);
    }
  };

  const beginTurn = (never: boolean): void => {
    turnAt = clock;
    flashed = false;
    flashLeft = 0;
    late = never;
    aheadFrom = aheadNow;
    // Back to this end's own deck, which the stream let go when the rover left: warmed now, so that it stands there when the rover does.
    void ctx.stream.warm({ world: end.world, x: L.out.x, z: L.out.z });
  };

  /** Seconds this frame took: the game's own, unless the game held it to its longest: then the wall clock's. */
  const lapseOf = (dt: number): number => {
    const now = performance.now();
    const wall = stamp > 0 ? (now - stamp) / 1000 : dt;
    stamp = now;
    // (A game stepped by hand is paused, and its steps are as long as they say.)
    return dt < PASS.frame - 1e-4 || ctx.state.paused ? dt : Math.min(PASS.longest, Math.max(dt, wall));
  };

  /** Ask the rig for this much shake, against what is left of the last. */
  const shake = (dt: number, wanted: number): void => {
    trauma = Math.max(0, trauma - dt / PASS.shakeDrain);
    if (wanted <= trauma) return;
    rigOf()?.shake(wanted - trauma);
    trauma = wanted;
  };

  /** Behind the curtain: the rover into the throat, turned the way the throat runs, afloat. Both moves are this system's own. */
  const enterThroat = (rover: RoverSystem): void => {
    inThroat = true;
    moving = true;
    try {
      rover.teleport(H.x, H.z, H.heading, H.y - RIDE);
      rover.setWeightless(FLOAT);
    } finally {
      moving = false;
    }
    floated = true;
    phase = 'throat';
    clock = into = sinceLift = 0;
    which = 0;
    pace = 1;
    // (Each is cleared by the first frame that finds its control up.)
    carriedAhead = carriedSink = true;
    liftIn = PASS.flood.frames;
    flood = 0;
    aheadNow = PASS.ahead[0];
    throat.show();
    // The first frame, before the clock has moved: the light is there when the curtain lifts.
    picture(rover, 0);
    // (The rig forgot whatever it was asked when the rover was moved here.)
    rigOf()?.setRest(REST);
    audioOf()?.tone(nearChord[0] + 5, bassNote);
  };

  /** Write the frame of the throat's picture for this moment, and hand it to the shell. `lapse`: seconds since the last. */
  const picture = (rover: RoverSystem, lapse: number): void => {
    const wheels = rover.position.y - RIDE;
    if (still) {
      // Three stills, each up out of the dark and back into it: the tube, the far end, the arrival.
      const whole = STILLS.each - STILLS.fade;
      view.clock = 0;
      view.flow = 1;
      view.bend = 0;
      view.glare = 0;
      view.show = smooth(into / STILLS.fade) * (1 - smooth((into - whole) / STILLS.fade));
      view.ahead = which === 0 ? PASS.ahead[0] : which === 1 ? STILLS.ahead : PASS.around;
      view.body = which === 2 ? arrival : view.ahead * bodyShare;
      view.arrive = which === 2 ? 1 : 0;
      view.astern = PASS.astern[1];
      view.asternShow = which === 2 ? 0 : 1;
      view.deck = which === 2 ? 1 : 0;
      view.deckY = wheels;
      view.tint = which * 0.5;
      throat.frame(view);
      return;
    }
    /** Seconds into the exit, or into the turn; -1: not in it. */
    const e = exitAt >= 0 ? clock - exitAt : -1;
    const u = turnAt >= 0 ? clock - turnAt : -1;
    view.clock = clock;
    view.flow = smooth(clock / PASS.flowUp);
    view.bend = 1;
    view.show = 1;
    // The far end: a point through the entry, growing through the cruise no further than the load has got; in the exit it opens until it is all round, in a turn it closes.
    if (e >= 0) aheadNow = lerp(aheadFrom, PASS.around, Math.pow(e / PASS.exit, 2.2));
    else if (u >= 0) aheadNow = aheadFrom * (1 - smooth(u / (PASS.turn - 2 * PASS.flash)));
    else {
      const want = lerp(PASS.ahead[0], PASS.ahead[1], Math.min(smooth((clock - PASS.entry) / PASS.cruise), share));
      aheadNow += (want - aheadNow) * (1 - Math.exp(-PASS.aheadEase * lapse));
    }
    view.ahead = aheadNow;
    // The far body: a share of the window, and in the exit the size and the lie it has from the far `out` point.
    view.body = e >= 0 ? lerp(bodyFrom, arrival, smooth(e / PASS.exit)) : aheadNow * bodyShare;
    view.arrive = e >= 0 ? smooth(e / PASS.exit) : 0;
    // The world left behind shrinks astern through the entry, and goes as the far end opens over it.
    view.astern = lerp(PASS.astern[0], PASS.astern[1], smooth(clock / PASS.entry));
    view.asternShow = e >= 0 ? 1 - smooth(e / 0.8) : 1;
    // The far deck comes up under the wheels.
    const up = e >= PASS.deckFrom ? smooth((e - PASS.deckFrom) / (PASS.exit - PASS.deckFrom - 0.1)) : 0;
    view.deck = e >= PASS.deckFrom ? smooth((e - PASS.deckFrom) / 0.3) : 0;
    view.deckY = wheels - PASS.deckDrop * (1 - up);
    view.tint = clamp01(clock / (PASS.entry + PASS.cruise + PASS.exit));
    // The light the rover came in by falls away once the curtain has lifted; the last of the beat comes up to meet the white.
    const last = e >= 0 ? e - (PASS.exit - 0.4) : u >= 0 ? u - (PASS.turn - 0.4) : -1;
    view.glare = Math.max(liftIn > 0 ? 1 : 1 - clamp01(sinceLift / PASS.flood.glare), last > 0 ? 0.6 * smooth(last / 0.4) : 0);
    throat.frame(view);
  };

  /** The throat with motion: the pace, the clock, the sound, and how it ends. True: the passage is over. */
  const flyMoving = (dt: number, lapse: number, rover: RoverSystem): boolean => {
    const audio = audioOf();
    // Sink held, or thrust ahead, hurries the clock; one still held from driving in counts once it has been let go.
    const input = ctx.input?.state;
    const ahead = input ? clamp01(input.throttle) : 0;
    const sink = input ? input.boost : false;
    if (ahead === 0) carriedAhead = false;
    if (!sink) carriedSink = false;
    const asked = Math.max(sink && !carriedSink ? 1 : 0, carriedAhead ? 0 : ahead);
    pace += (1 + (PASS.pace - 1) * asked - pace) * (1 - Math.exp(-PASS.paceEase * dt));
    /** When the beat that ends the passage is over, on its clock. */
    const ending = exitAt >= 0 ? exitAt + PASS.exit : turnAt >= 0 ? turnAt + PASS.turn : Infinity;
    clock = Math.min(clock + lapse * pace, ending);
    shake(dt, PASS.shake * clamp01((pace - 1) / (PASS.pace - 1)));

    if (notes < PAD_AT.length && clock >= PAD_AT[notes]) audio?.tone(padDegrees[notes++], padNote);
    if (clock - tickAt >= TICK_EVERY) {
      tickAt = clock;
      audio?.tone(TICKS[ticks++ % TICKS.length], tickNote);
    }

    if (exitAt < 0 && turnAt < 0) {
      if (clock >= PASS.entry) {
        if (failed || (!loaded && waited >= patience)) beginTurn(!failed);
        else if (loaded && clock >= PASS.entry + PASS.cruise) {
          // The exit is due. Its ground is warmed now, and not before; it begins when that is done.
          if (!warming) warm();
          else if (warmed) beginExit();
        }
      }
      return false;
    }
    // The last curtain: white over the last moment, as the wall clock has it (the interface fades by that one).
    if (!flashed && (ending - clock) / pace <= PASS.flash) {
      flashed = true;
      white = true;
      flashLeft = PASS.flash;
      curtain.draw(PASS.opacity, PASS.flash, 'white');
    }
    if (flashed) flashLeft -= dt;
    if (clock < ending || flashLeft > 0) return false;
    if (exitAt >= 0) return handOver(rover);
    turnBack(late ? LATE : null);
    return true;
  };

  /** The throat with reduced motion: three stills, no hurry. True: the passage is over. */
  const flyStill = (lapse: number, rover: RoverSystem): boolean => {
    const audio = audioOf();
    const whole = STILLS.each - STILLS.fade;
    into += lapse;
    if (which === 1 && exitAt < 0 && turnAt < 0 && into >= whole) {
      if (failed || (!loaded && waited >= patience)) beginTurn(!failed);
      else if (loaded) {
        if (!warming) warm();
        else if (warmed) beginExit();
      }
      // The second still holds, whole, until it is known how the passage ends.
      if (exitAt < 0 && turnAt < 0) into = whole;
    }
    if (into >= STILLS.each) {
      if (which === 0) {
        which = 1;
        into = 0;
        audio?.tone(padDegrees[1], padNote);
      } else if (which === 1 && exitAt >= 0) {
        which = 2;
        into = 0;
      } else {
        // The still has gone dark by itself: the move is made behind a curtain that cuts.
        into = STILLS.each;
        if (!curtain.drawn) {
          white = true;
          curtain.draw(PASS.opacity, 0, TINT);
        }
        if (which === 2) return handOver(rover);
        turnBack(late ? LATE : null);
        return true;
      }
    }
    clock = which * STILLS.each + into;
    return false;
  };

  /** One frame in the throat. */
  const fly = (dt: number, rover: RoverSystem): void => {
    const lapse = lapseOf(dt);
    // The curtain of the move lifts once the view has cut to the rover.
    if (liftIn > 0) {
      if (--liftIn === 0) {
        white = false;
        curtain.lift(still ? 0 : PASS.flood.up);
      }
    } else sinceLift += dt;
    if (still ? flyStill(lapse, rover) : flyMoving(dt, lapse, rover)) return;
    picture(rover, lapse);
  };

  /** Feed the readout: how fast the passage runs, and how far the far side has got. No string is made here. */
  const tell = (): void => {
    speed.value = PACES[Math.min(PACES.length - 1, Math.max(0, Math.round((pace - 1) * 10)))];
    farSide.value = loaded ? OPEN : PERCENTS[Math.min(100, Math.max(0, Math.round(share * 100)))];
    ctx.events.emit('ui:readout', readout);
  };

  /** One frame of a passage. */
  const advance = (dt: number, rover: RoverSystem): void => {
    // A quick trip is behind its curtain. The game runs under it for a moment (before the rover
    // is moved; or, should the trip fail, before its curtain lifts on the passage again): the
    // passage waits, and puts back afterwards whatever curtain it had drawn itself.
    if (ctx.state.transit) {
      held = true;
      return;
    }
    if (held) {
      held = false;
      curtain.redraw();
    }
    // The game was paused over this module's curtain, which was let go: back up, if it is still wanted.
    if (lulled) {
      lulled = false;
      if (white) curtain.draw(PASS.opacity, 0, TINT);
    }
    // Somebody else has put the rover away, or a flight has taken it: it is theirs.
    if (rover.stowed || ctx.flight?.busy) {
      settle(true);
      return;
    }
    waited += dt;
    tell();

    if (phase === 'dark') {
      if (!darkAsked) {
        darkAsked = true;
        ctx.events.emit('ui:travel', { id: there.port });
        return;
      }
      darkLeft -= dt;
      // No quick trip came for it (travel is refused just now): it is stood at this end's `out` after all.
      if (darkLeft <= 0) turnBack(null);
      return;
    }
    if (phase === 'mouth') {
      // Rolling on into the glass, out of sight.
      mouthTime += dt;
      const p = rover.position;
      const inside = M.radius - Math.hypot(p.x - M.x, p.y - M.y, p.z - M.z);
      if (mouthTime < PASS.mouth.seconds && inside < PASS.mouth.inside) return;
      // The way in: the seam's light floods the ball, and the curtain goes to light with it.
      phase = 'flood';
      white = true;
      downLeft = still ? 0 : PASS.flood.down + PASS.flood.slack;
      curtain.draw(PASS.opacity, still ? 0 : PASS.flood.down, TINT);
      return;
    }
    if (phase === 'flood') {
      if (!still) flood = Math.min(1, flood + dt / PASS.flood.fill);
      downLeft -= dt;
      if (downLeft > 0) return;
      try {
        enterThroat(rover);
        if (Math.hypot(rover.position.x - H.x, rover.position.z - H.z) > 1) throw new Error('the rover was not put into the throat');
      } catch (err) {
        console.error('[zemanister] the wormhole could not stage its throat: the passage turns back', err);
        turnBack(null);
      }
      return;
    }
    try {
      fly(dt, rover);
    } catch (err) {
      console.error('[zemanister] the wormhole lost its passage: it turns back', err);
      turnBack(null);
    }
  };

  /* ------------------------------------------------------- found, and looked at */
  /** The one line said on the first arrival at the port after this was built (Saturn's end alone has one). */
  const found = LOOK[id].found;
  let told = found === null || wasTold();
  /** Seconds until it is said; -1: it is not waiting to be. */
  let tellIn = -1;

  /** Say it, once it is due and nothing else has the screen. */
  const heed = (dt: number): void => {
    if (tellIn < 0) return;
    if (told || found === null) {
      tellIn = -1;
      return;
    }
    // A visit that begins here (a link to this place): the wait runs from the start, when there is a HUD to say it on.
    if (!ctx.state.started) return;
    tellIn = Math.max(0, tellIn - dt);
    if (tellIn > 0 || playing || ctx.state.cinematic || ctx.state.transit || ctx.flight?.busy) return;
    told = true;
    tellIn = -1;
    // Gone through from the far side meanwhile: it need not be said.
    if (wasTold()) return;
    keepTold();
    say(found);
  };

  /** Open or shut, by the mouth or far from it: what follows from those two, once a frame. */
  const look = (dt: number): void => {
    const rover = roverOf();
    // Round the rover; round the camera while the rover is put away.
    const eye = rover && !rover.stowed ? rover.position : ctx.camera.position;
    const off = Math.hypot(eye.x - M.x, eye.z - M.z);
    const near = off <= MOUTH.near;

    const gated = end.gated && !ctx.worlds.unlocked(end.to);
    if (!gated && near && fetched === 'none') {
      // The first time by an open mouth: is the far side's code to be had? (It builds nothing.)
      fetched = 'asking';
      ctx.worlds.prefetch(end.to).then((ok) => {
        if (!disposed) fetched = ok ? 'ok' : 'failed';
      });
    } else if (fetched === 'failed' && off > MOUTH.again) {
      // Out of reach when it was asked: asked again at the next approach.
      fetched = 'none';
    }
    const now: WormholeWhy = gated ? 'gated' : fetched === 'failed' ? 'offline' : 'open';
    if (now !== why) {
      why = now;
      open = why === 'open';
      card.body = why === 'open' ? CARD_OPEN : why === 'gated' ? CARD_GATED : CARD_OFFLINE;
    }
    // It turns solid only with the rover clear of it: a ball that closed round a rover would throw it out.
    const shut = !open && !playing;
    if (shut !== solid && (!shut || off > M.radius + MOUTH.clear)) {
      solid = shut;
      glass.setEnabled(shut);
    }

    // The glass opens and shuts over a moment (at once where motion is reduced).
    const target = open ? 1 : 0;
    if (openLevel !== target) openLevel = still ? target : openLevel + Math.sign(target - openLevel) * Math.min(Math.abs(target - openLevel), MOUTH.ease * dt);
    mouth.set(openLevel, flood);

    // The grains and the four lights: while the mouth pulls and the rover is by it.
    if (open && near) {
      grains.mesh.visible = true;
      grainShow = Math.min(1, grainShow + MOUTH.ease * dt);
      grains.step(dt, grainShow);
    } else if (grains.mesh.visible) {
      grains.mesh.visible = false;
      grainShow = 0;
    }
    // The pad's lights and the post's words: while the rover is by the mouth.
    if (near !== wasNear) {
      wasNear = near;
      post.visible = near;
      pad.object.visible = near;
    }
  };

  /* ---------------------------------------------------------------- events */
  /** The rover was placed: on this world the mouth rests; in the middle of a passage, by somebody else, the passage is over where the rover now stands. */
  const placed = (): void => {
    if (ctx.worlds.current.id === end.world && !staging) rest = WORMHOLE.rest;
    if (playing && !moving) settle(false);
  };
  const offs = [
    ctx.events.on('rover:teleport', placed),
    ctx.events.on('rover:respawn', placed),
    // Taken to another world in the middle of it (a quick trip): the passage is over, and nothing is said here.
    ctx.events.on('world:change', ({ from }) => {
      if (from !== end.world) return;
      tellIn = -1;
      // (The rover takes its tyres back by itself as it changes world: nothing of this end's is on them there.)
      loosened = false;
      if (playing && !moving) settle(false);
    }),
    // The passage's clock stops with the game's, and the interface's curtain does not: it is let go, and drawn again when the game runs.
    ctx.events.on('pause', ({ paused }) => {
      stamp = 0;
      if (!paused || !playing || !curtain.drawn) return;
      curtain.lift(PASS.lull);
      lulled = true;
    }),
    ctx.events.on('zone:enter', ({ id: zone }) => {
      if (!told && zone === world.port && ctx.worlds.current.id === end.world) tellIn = FOUND.after;
    }),
  ];

  const pass = {
    get playing(): boolean {
      return playing;
    },
    get phase(): Phase {
      return phase;
    },
    get beat(): Beat | null {
      if (!playing || phase !== 'throat') return null;
      if (turnAt >= 0) return 'turn';
      if (exitAt >= 0) return 'exit';
      if (still) return which === 0 ? 'entry' : 'cruise';
      return clock < PASS.entry ? 'entry' : 'cruise';
    },
    get t(): number {
      return playing ? clock : 0;
    },
    get rate(): number {
      return playing && phase === 'throat' ? pace : 1;
    },
    get load(): number {
      return playing ? share : 0;
    },
    get due(): boolean {
      return playing && warming;
    },
    get warmedAgo(): number {
      return playing && warmed ? (performance.now() - warmedAt) / 1000 : -1;
    },
    still,
  };

  return {
    fixedUpdate(dt) {
      const rover = roverOf();
      if (!rover) return;
      if (rest > 0) rest -= dt;
      if (playing) {
        armed = false;
        weight = 0;
        // Taken, it goes on into the glass on the tyres the mouth left it (one that slid in is not checked by tyres that bite again); afloat it stands on none, and they are its own again.
        if (rover.weightless) loosen(rover, false);
        if (phase !== 'throat' || moving || rover.stowed) return;
        // The net (a weightless rover has no other): out of the throat's reach, by whatever way, it is stood at this end's `out`.
        const p = rover.position;
        if (Math.hypot(p.x - H.x, p.y - H.y, p.z - H.z) > end.throat.reach) {
          turnBack(null);
          return;
        }
        // In the throat without the float (nothing should end it and leave the rover here): afloat again.
        if (!rover.weightless) rover.setWeightless(FLOAT);
        return;
      }
      armed = open && rest <= 0 && !ctx.flight?.busy && !ctx.state.transit && !ctx.state.cinematic && !rover.stowed && !rover.weightless;
      if (!armed) {
        weight = 0;
        loosen(rover, false);
        return;
      }
      const p = rover.position;
      const level = Math.hypot(p.x - M.x, p.z - M.z);
      weight = pullAt(end, level);
      // Past the amber line the tyres let go as the parking brake does: across the pull or along it, the rover goes in.
      loosen(rover, level <= AMBER);
      // Within reach of the mouth's middle: taken. (Its wheels are still on the lip: there is nothing to hop.)
      if (Math.hypot(p.x - M.x, p.y - M.y, p.z - M.z) <= end.capture) begin();
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      heed(dt);
      look(dt);
      const rover = roverOf();
      if (playing && rover) advance(dt, rover);
    },

    dispose() {
      disposed = true;
      if (playing) settle(true);
      // Tyres this end eased are given back, if the rover still stands on this world (on another, its grip is that world's).
      const rover = roverOf();
      if (rover && ctx.worlds.current.id === end.world) loosen(rover, false);
      unhook?.();
      for (const off of offs) off();
      pull?.remove();
      hold?.remove();
      ctx.physics.removeStatic(glass);
      grains.dispose();
      batch.dispose();
      props.dispose();
      mouth.dispose();
      throat.dispose();
      if (slab) slab.visible = true;
    },

    debug: {
      end,
      mouth: M,
      out: L.out,
      far: L.far,
      throat: { x: H.x, y: H.y, z: H.z, heading: H.heading, shell: end.throat.shell },
      get open(): boolean {
        return open;
      },
      get why(): WormholeWhy {
        return why;
      },
      get armed(): boolean {
        return armed;
      },
      pull: (distance) => pullAt(end, distance),
      get weight(): number {
        return weight;
      },
      get tyres(): number {
        return loosened ? PULL.tyres : 1;
      },
      grains: {
        count: grains.count,
        get live(): number {
          return grains.mesh.visible ? grains.live : 0;
        },
      },
      pass,
      get passes(): number {
        return passes;
      },
      get turned(): number {
        return turned;
      },
      play(): boolean {
        const rover = roverOf();
        if (!rover || playing || !open || rover.stowed || rover.weightless) return false;
        if (ctx.worlds.current.id !== end.world || ctx.state.cinematic || ctx.state.transit || ctx.flight?.busy) return false;
        staging = true;
        try {
          rover.teleport(L.play.x, L.play.z, L.play.heading);
        } finally {
          staging = false;
        }
        // On the lip, inside the pull's core: it lets the brakes go and the mouth has it within a second.
        rest = 0;
        return true;
      },
      get patience(): number {
        return patience;
      },
      set patience(seconds: number) {
        patience = Number.isFinite(seconds) && seconds > 0 ? seconds : PASS.patience;
      },
      get deny(): boolean {
        return deny;
      },
      set deny(on: boolean) {
        deny = on === true;
      },
    },
  };
}

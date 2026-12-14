/**
 * THE TESSERACT: where a fall into the hole arrives. A place where time is laid out as space:
 * a lattice of corridors walled with bookcases seen from behind, every shelf drawn out into
 * strands of light, one lane through it from then to now, and the whole of it to drift in.
 *
 * THE LOOK FOLLOWS THE FILM'S: the tesseract of Interstellar, built here in the kit's own low
 * poly from a description of it. It is a homage, and says so on a plaque at the start of the
 * lane; that plaque's card is the one place a visitor reads the film's name. What stays out,
 * whatever else is changed here: any image, frame, poster or logo of the film, its music and
 * its sound, any line of its dialogue, any character's name or likeness, and any prop that
 * belongs to one (no watch, no lander, no initials on a shelf), and no word, line or code of
 * the film's. There is one message in these shelves, the loose shelf of tesseract/message.ts:
 * it spells one word of the owner's own content, the site's name, and nothing else, and
 * nothing is ever spelled in dust. A bookcase is a bookcase, and the room beyond it is only
 * light. The clocks in here are a readout and a printed board for that reason: nothing has a
 * dial or a hand.
 *
 *   the way in    the fall itself (hole.ts). Its curtain comes down over the owner's one line
 *                 as it always did, and lifts in here: the rover hangs over the glass near the
 *                 lane's west end, nose to the east, at the mouth of a crossing, the lane's
 *                 first stretch behind it. A dive in progress has been cancelled by the fall,
 *                 as before; nothing about the dive or its score changes. Every visit is the
 *                 same, and starts at 0:00, but for the loose shelf, which stays as it was left.
 *   the place     a lattice north of the hole, from below the disc's level upward (place.ts
 *                 says why there, and how it is laid out): six crossings long, four rows of
 *                 corridors going north, three storeys going up. Black; corridors of one
 *                 section crossing at right angles in three directions; their walls the backs
 *                 of bookcases, pale page edges and slits of warm light from a room beyond;
 *                 strands of amber and gold along every shelf line; slow dust. The lane is its
 *                 lowest, southernmost corridor, the one that is always lit, with glass under
 *                 it. Everywhere else the bookcases are stocked round the rover as it comes
 *                 and lit by it as by a lantern; further off there are strands alone
 *                 (tesseract/build.ts builds all of it and says how).
 *   the float     in here the rover is weightless (`rover.setWeightless`, types.ts): it
 *                 thrusts and turns as it drives, rises while hop is held and sinks while
 *                 boost is, and drifts to rest when let go. Every corridor and shaft is open
 *                 to it. The walls give a soft bounce.
 *   the windows   one per world along the lane, in the worlds' own order: a gap in the
 *                 shelves, and in it the room at that moment. Lit and warm if the passport
 *                 holds the world's stamp, a dark room and "Not yet visited" if not (the
 *                 passport is only read). Drifting past one puts its card on the HUD.
 *   the gallery   fourteen more gaps, deeper in: the owner's experience in the corridor
 *                 straight over the lane, the skills two rows north on the lane's level, the
 *                 projects in the far top row. Every word in them is the content's
 *                 (tesseract/windows.ts has both, and says what each shows and does).
 *   the message   one row north of the lane, on the lane's level, between its third and its
 *                 fourth crossing: the north wall keeps a low shelf of loose books at its
 *                 foot, and two pale strands along the floor lead to it from the lane. Nosed
 *                 into, or knocked with Use, its books fall through in dots and dashes; set
 *                 right, they spell the site's name, and the window over the shelf opens on
 *                 the owner's own line. It keeps how it was left, in the browser
 *                 (tesseract/message.ts is the part, and says all of it).
 *   the present  the wall across the lane's east end, its opening the brightest: the headline
 *                 of the Now page and the owner's line for the middle of the hole, before it
 *                 a pad, "Back to now", and over the pad the board that counts the years.
 *   the way out   the pad: the curtain of the fall is drawn again for a moment, and the rover
 *                 is back on the station where a fall has always ended, told how long it was
 *                 gone, with the sound of a rover put back. The reset key and a quick trip
 *                 lead out too, and so does anything else that moves the rover out of the
 *                 lattice: whoever takes it away, the place is put away behind it.
 *
 * THE TWO CLOCKS. Inside the horizon one second is one year outside (`INSIDE_RATE`, layout.ts:
 * the last rung of the ladder the disc already has), and a visitor can check it, because both
 * are shown ticking together:
 *   the readout   on the HUD for as long as a rover is inside ('ui:readout', fed every frame):
 *                 "In here" a stopwatch, "Outside" the years gone by out there with the day of
 *                 the year running beside them, and under the two the way back (below).
 *   the board     in the world, over the pad of the present: "Outside" and the years, printed
 *                 again as each year passes (tesseract/counter.ts).
 *   the line      on the station afterwards, the hole says what the readout last showed: "You
 *                 were gone 1 min 12 s. Out here: 72 years." (hole.ts `back`, time.ts). The
 *                 count stops when the pad is used, so the number told is the number seen.
 * Nothing is kept between visits: no total, no record (the loose shelf keeps one thing, how
 * it was left: message/store.ts).
 *
 * THE WAY BACK is always shown. Arrowheads of light run to now from everywhere (down every
 * shaft, south along the lowest cross corridors, east along the lane: strands.ts), and the
 * readout's last line says the same in words for where the rover is: "Way back: 2 down ·
 * 1 south · then east", or "The lane · east is now". (With the nose within four metres of the
 * loose shelf that line is the shelf's; a turn away gives it back.)
 *
 * THIS SYSTEM OWNS THE BOUNDS. A weightless rover is exempt from every limit of its world
 * (the fall, the radius and its signal, being stranded: types.ts says which), so the net is
 * here: on every fixed step a rover inside that is not within `inVolume` is stood back on the
 * station. What is solid should never let it get there. The float ends by itself whenever
 * anything places the rover; if it is still in the lattice then (a test's teleport) it is set
 * afloat again where it is, and if it is not, the place is put away behind it. A rover inside
 * that has somehow lost the float is given it back on the next step. And because a system
 * that throws three times is left out, which in here would leave a rover adrift with no net,
 * nothing in `update` or `fixedUpdate` is let throw: the windows' reprint, the board's, the
 * restocking of the bookcases and the loose shelf each give up quietly instead (until the next
 * arrival).
 *
 * THE CAMERA KEEPS TO THE CORRIDORS. A bookcase is not seen through from behind (the tops of
 * its shelves and of its books lie across the picture), and the chase camera's arm is longer
 * than a corridor is wide. So everything that is not corridor is solid for the length of a
 * visit, to the camera as to the rover (place.ts `solids`: a shell round the lattice, the
 * blocks between its corridors, the wall of the present; none too thin for the rig to count),
 * and the lens can only ever be where a rover can. There are no rails any more, and nothing
 * to look through. Photo mode's orbit is its own and knows no walls: it can stand behind a
 * bookcase and look in past the shelves; the rooms behind the windows, seen from behind, are
 * not there.
 *
 * PROMPTS GO BY STOREY. A prompt reaches in plan only (core/interactions.ts), and the storeys
 * lie over one another: the corridor over the lane has gaps of its own straight above the
 * lane's. So only the prompts of the storey the rover is on are listed, and none while it is
 * in a shaft between two; they change a little outside a storey's floor and ceiling, not at
 * them, so that a rover hanging at a ceiling does not flicker between the two.
 *
 * NOTHING IS BUILT until the first fall: then in slices (`ctx.stream.breath` between them, as a
 * site's build takes its breaths) while the fall is shown, which keeps its curtain drawn until
 * the place is there. It draws with programs the kit has parked on this world: no shader of its
 * own. Once built it stays, hidden: it is drawn and stepped only while a rover is in it, and
 * its walls and its prompts exist only then (a rover that leaves the disc's north rim at
 * speed passes through where it lies). It is not a zone and not a site; on the map it shows
 * only as the ticks of its prompts, while a rover is in it.
 *
 * IF IT CANNOT. The printing (the windows' first print, the gallery's, the board's), the one
 * kind of work here that can be refused (a canvas that is not to be had), is part of the
 * build. A build that throws is given up for good, and every fall ends on the station as it
 * did before there was a tesseract. So does a single arrival that fails (`admit`): what it had
 * put out is taken back, and the next fall tries again.
 *
 * REDUCED MOTION: the dust hangs still; the day beside the years is left out (the years still
 * count); no light here pulses in any case; the kit's pad does not pulse; the curtain of the
 * way out is a cut, as every fade of the interface then is.
 *
 * DEBUG: `__zemanister.systems['blackhole:tesseract'].debug`: `look` ('lattice': this version),
 * `built`, `inside`, `float` (the rover is weightless), `windows` (ids and lit flags),
 * `gallery` (what hangs where, each a spot to teleport to), `stay` and `years` (the two
 * clocks), `level` (the storey whose prompts are listed), `home` (the way back in numbers),
 * `counts` (what is drawn, what is solid, what the lattice holds), `message` (the loose
 * shelf: its word, its books, what is aimed, and the hands to play it with), `enter()` (builds
 * it if need be and puts the rover in; a promise of whether it went), `leave()` (at once,
 * without the curtain), and `spots` to teleport to, `spots.node(node, row, level)` among them.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS, WORLD_IDS, arrivalFigure } from '../../../config';
import { passport } from '../../../core/passport';
import { createPropSet, type PlacedBeacon, type PropSet } from '../../../world/props';
import type { AudioSystem, GameContext, GameEvents, RoverSystem, System, WeightlessSpec, WorldId } from '../../../types';
import type { Hole, Landing } from './hole';
import { ACCENT, SPAWN, WORLD } from './layout';
import { buildLattice, type LatticeCounts, type LatticeParts } from './tesseract/build';
import { makeCounter, type Counter } from './tesseract/counter';
import { makeMessage, type Message, type MessageDebug } from './tesseract/message';
import { LANE, LEVELS, NODES, PAD, PLAQUE, ROWS, START, crossingAt, inVolume, nearestLevel, nearestRow, sceneX, sceneZ, solids, storeyOf } from './tesseract/place';
import { PLAQUE_ID, makeGallery, makeWindows, type Gallery, type Windows } from './tesseract/windows';
import { dayOutside, minuteLine, stopwatch, yearsLong, yearsOutside, yearsShort } from './time';

const PAD_ID = 'blackhole:tesseract:now';
/** The way out: the curtain falls for this long, stays down for a moment, and lifts over this long once the rover is back. Seconds. */
const LEAVE = { fall: 0.35, dark: 0.12, lift: 0.5 } as const;
/** How much of the bed's drone is heard in here, and how far its pitch sags. */
const DRONE = { level: 0.55, tone: 0.8 } as const;
/**
 * How the rover floats in here: metres a second ahead, astern and up or down, radians a
 * second round, and how quickly it comes to what is asked (let go at full speed it drifts
 * some five metres). The rover's own defaults, written out: this place was laid out for them.
 */
const FLOAT: WeightlessSpec = { speed: 8, reverse: 5, climb: 6, turn: 1.4, response: 1.6 };
/** What the walls give a rover that touches them: a soft bounce, and next to no grip to catch a hull on at a seam between two boxes. */
const WALLS = { restitution: 0.3, friction: 0.05 } as const;
/** Said once the curtain has lifted on an arrival. */
const GREETING = 'Inside, time is a place. Drift anywhere in it: the arrows run back to now.';
/** Which build of the place this is: the whole lattice, afloat. For a test to tell it from the ones before ('shelves': the lane alone, driven). */
const LOOK = 'lattice';
/** A storey's prompts stay listed this far under its floor and over its ceiling, and are first listed this far: metres. */
const STOREY = { keep: 2.5, take: 1 } as const;

/** The readout: its id, its title (`INSIDE_RATE` in words) and what a screen reader hears of it first. */
const READOUT_ID = 'blackhole:tesseract';
const RULE = '1 second in here · 1 year outside';
const RULE_SAID = 'In here, one second is one year outside.';
/**
 * The readout's last line, for every storey and row a rover can be nearest to: how many
 * storeys down and rows south the lane is, the way the arrows run. Made once: a rover that
 * drifts from one to the next makes no string.
 */
const WAY: readonly (readonly string[])[] = Array.from({ length: LEVELS }, (_level, down) =>
  Array.from({ length: ROWS }, (_row, south) => {
    if (down === 0 && south === 0) return 'The lane · east is now';
    const steps: string[] = [];
    if (down > 0) steps.push(`${down} down`);
    if (south > 0) steps.push(`${south} south`);
    steps.push('then east');
    return `Way back: ${steps.join(' · ')}`;
  }),
);

/** Everything of the place that is built on demand. */
interface Place {
  group: THREE.Group;
  lattice: LatticeParts;
  windows: Windows;
  gallery: Gallery;
  message: Message;
  counter: Counter;
  props: PropSet;
  pad: PlacedBeacon;
}

/** What the place costs and holds, once it is built. */
export interface TesseractCounts {
  /** What is drawn while a rover is inside, the pad of the present included: draw calls and triangles, as things stand now. */
  drawCalls: number;
  triangles: number;
  /** Solid boxes in the physics now: all of place.ts's `solids()` while a rover is inside, none otherwise. */
  solids: number;
  /** What the lattice is made of, and what of it is stocked round the rover now (tesseract/build.ts). */
  lattice: LatticeCounts;
}

/** Somewhere to put the rover with `__zemanister.teleport`, afloat over the floor there. */
interface Spot {
  x: number;
  z: number;
  heading: number;
  surfaceY: number;
}

export interface TesseractSystem extends System {
  readonly debug: {
    /** Which build this is: 'lattice', the whole lattice, afloat. */
    readonly look: typeof LOOK;
    /** The place exists (it is built at the first fall, or by `enter`). */
    readonly built: boolean;
    /** A rover is in it. */
    readonly inside: boolean;
    /** The rover is weightless (`rover.weightless`): true for as long as it is inside. */
    readonly float: boolean;
    /** The windows in the worlds' order, and whether each is lit: as the passport stands, which is how they are drawn whenever a rover is inside. */
    readonly windows: { id: WorldId; lit: boolean }[];
    /** What hangs in the gallery, in its own order (experience, skills, projects): the prompt's id, and where the rover reads it. Empty until the place is built. */
    readonly gallery: (Spot & { id: string; kind: 'experience' | 'skill' | 'project'; index: number; level: number })[];
    /** Seconds the rover has been inside this visit (or was, the last one), and the whole years that is outside. */
    readonly stay: number;
    readonly years: number;
    /** The storey whose prompts are listed: 0 the lane's, or -1 when none are (in a shaft between two, or nobody inside). */
    readonly level: number;
    /** How far the lane is from where the rover is: storeys down and rows south. Null when no rover is inside. */
    readonly home: { down: number; south: number } | null;
    /** What was built; null until it is. */
    readonly counts: TesseractCounts | null;
    /** The loose shelf (tesseract/message.ts): its word, its books, what is aimed, and the hands to play it with. Null until the place is built. */
    readonly message: MessageDebug | null;
    /** Build it if need be and put the rover in, as a fall does but without the fall. False if it could not (another world, a cinematic, a quick trip). */
    enter(): Promise<boolean>;
    /** Send the rover back to the station at once (the pad without its curtain). False if no rover was inside. */
    leave(): boolean;
    /**
     * Where things are, for `__zemanister.teleport` while a rover is inside: the arrival spot, the
     * pad, the plaque, the middle of the lane abeam of each window (of two windows that face
     * each other across the lane: where each one's own card comes up, off that middle towards
     * its wall), and the middle of any crossing (`node` 0 … 5 going east, `row` 0 … 3 going
     * north, `level` 0 … 2 going up). The loose shelf's own are `message.spots`.
     */
    readonly spots: {
      start: Spot;
      pad: Spot & { id: string };
      plaque: Spot & { id: string };
      windows: (Spot & { id: WorldId; item: string; side: 'north' | 'south' })[];
      node(node: number, row: number, level: number): Spot;
    };
  };
}

export function createTesseract(ctx: GameContext, hole: Hole | null): TesseractSystem {
  const still = ctx.reducedMotion;
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const audioOf = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;

  let place: Place | null = null;
  let building: Promise<boolean> | null = null;
  /** The build threw: there is nothing to wait for, and falls end on the station as they did. */
  let failed = false;
  let disposed = false;
  /** A rover is in the lattice: the place is shown, solid and stepped. */
  let inside = false;
  /** This system is moving the rover: the 'rover:teleport' that follows is its own. */
  let moving = false;
  /** Seconds into the way out; negative when nobody is leaving. */
  let leaving = -1;
  /** This system holds the rover, and has the interface's curtain drawn. */
  let holding = false;
  let curtain = false;
  /** The passport has changed since the windows were printed (or they never were). */
  let stale = true;
  /** A print failed with a rover inside: the windows stay as they were, and it is tried again at the next arrival or the next change, not at every frame. */
  let balked = false;
  /** The restocking of the bookcases threw, or the board's print did: each is left alone until the next arrival, not tried again at every frame. */
  let seized = false;
  let blank = false;
  /** The line for the HUD once the bars of the fall have gone (a notice sent during a cinematic is dropped). */
  let greeting: string | null = null;
  /** The storey whose prompts are listed, or -1: none are. */
  let level = -1;
  /** Seconds the rover has been inside: the stopwatch, and by the rule the years outside. */
  let stay = 0;
  /** What the readout last put into words, so that a string is made only when one of these changes. -1: nothing yet; `line` and `say` are the loose shelf's, as last handed on (undefined: nothing yet). */
  const told = { second: -1, tenth: -1, minute: 0, down: -1, south: -1, line: undefined as string | null | undefined, say: undefined as string | null | undefined };
  const colliders: RAPIER.Collider[] = [];
  /** The drone's options, written to every frame instead of made anew. */
  const drone = { tone: DRONE.tone };
  /** The readout, fed to the HUD every frame a rover is inside: one object and two cells, written to in place. */
  const inHere: { label: string; value: string } = { label: 'In here', value: stopwatch(0) };
  const outside: { label: string; value: string; fine?: string } = { label: 'Outside', value: yearsShort(0) };
  const readout: GameEvents['ui:readout'] & { note: string; say: string } = { id: READOUT_ID, title: RULE, cells: [inHere, outside], note: WAY[0][0], say: RULE_SAID };
  /** What takes the readout away at once. */
  const gone: GameEvents['ui:readout'] = { id: READOUT_ID, title: RULE, cells: [] };

  /* ------------------------------------------------------------ building */
  const release = (made: Place): void => {
    made.group.removeFromParent();
    made.props.dispose();
    made.counter.dispose();
    made.message.dispose();
    made.gallery.dispose();
    made.windows.dispose();
    // Last: the windows, the gallery and the loose shelf draw their light with the lattice's own material.
    made.lattice.dispose();
  };

  /** Build the place, hidden, a slice at a time. */
  const build = async (): Promise<Place> => {
    const breath = (label: string): Promise<void> => ctx.stream.breath(`blackhole:tesseract ${label}`);
    const group = new THREE.Group();
    group.name = 'blackhole-tesseract';
    group.visible = false;
    // Shown and hidden as a whole by this system: not the far-cull's to judge.
    group.userData.selfCulled = true;
    let lattice: LatticeParts | null = null;
    let windows: Windows | null = null;
    let gallery: Gallery | null = null;
    let message: Message | null = null;
    let counter: Counter | null = null;
    let props: PropSet | null = null;
    try {
      // The dark, the lane's bookcases, the strands and the glass, the stacks that follow the
      // rover, the dust: the lattice's own slices, some two dozen of them.
      lattice = await buildLattice({ detail: ctx.quality.settings.detail, still, breath });
      group.add(lattice.object);

      // The windows, and their first print: the one long piece of work of the place, done here
      // behind the fall as a slice of its own, where a canvas that cannot be had fails the
      // build (and the fall ends on the station) instead of the hand-over. What they say is
      // the passport's: an arrival prints them again only if it has changed since.
      await breath('windows');
      windows = makeWindows(ctx, lattice.light);
      group.add(windows.object);
      await breath('print');
      windows.dress();
      stale = false;

      // The gallery is printed once, here: what it says does not change.
      await breath('gallery');
      gallery = makeGallery(ctx, lattice.light);
      group.add(gallery.object);

      // The loose shelf. It cannot fail the build: what of it cannot be made is left inert.
      await breath('message');
      message = makeMessage(ctx, lattice.light);
      group.add(message.object);

      await breath('counter');
      counter = makeCounter();
      group.add(counter.object);

      // The pad of the present: the kit's, under this place's group and out of play until a rover is in.
      await breath('pad');
      props = createPropSet(ctx, 'blackhole-tesseract-pad');
      group.add(props.group);
      const pad = props.beacon(
        { id: PAD_ID, position: new THREE.Vector3(PAD.x, LANE.y, PAD.z), radius: 3, prompt: 'Back to now', card: windows.now, onActivate: () => depart(false) },
        { color: ACCENT, radius: 1.9, focusGlow: 0.5 },
      );
      // The kit stands a pad on the terrain, and here there is none: onto the glass.
      pad.object.position.set(PAD.x, LANE.y, PAD.z);
      pad.setListed(false);

      ctx.scene.add(group);
      return { group, lattice, windows, gallery, message, counter, props, pad };
    } catch (err) {
      props?.dispose();
      counter?.dispose();
      message?.dispose();
      gallery?.dispose();
      windows?.dispose();
      lattice?.dispose();
      throw err;
    }
  };

  /** True once the place exists; false if it cannot be built. One build, however many ask. */
  const ensure = (): Promise<boolean> => {
    if (place) return Promise.resolve(true);
    if (failed || disposed) return Promise.resolve(false);
    building ??= build()
      .then(
        (made) => {
          if (disposed) {
            release(made);
            return false;
          }
          place = made;
          return true;
        },
        (err: unknown) => {
          console.error('[zemanister] the tesseract could not be built', err);
          failed = true;
          return false;
        },
      )
      .finally(() => {
        building = null;
      });
    return building;
  };

  /* ------------------------------------------------------------- prompts */
  /**
   * List the prompts of storey `next` and no others; -1: none at all. The lane's storey has
   * its windows (one per world), the plaque and the pad besides its niches and the loose
   * shelf's prompt; the others their niches.
   */
  const relist = (next: number): void => {
    if (next === level) return;
    const here = place;
    if (!here) {
      level = -1;
      return;
    }
    const was = level;
    level = next;
    if (was === 0) {
      for (const item of here.windows.items) ctx.interactions.remove(item.id);
      ctx.interactions.remove(here.windows.plaque.id);
      here.pad.setListed(false);
      // Only its prompt goes: the pad is still seen from the shaft over it. (The kit hides a
      // pad it unlists; the place's own group hides it when nobody is inside.)
      here.pad.object.visible = true;
    }
    for (const entry of here.gallery.items) {
      if (entry.level === was) ctx.interactions.remove(entry.item.id);
    }
    // The loose shelf's prompt, on its own storey. (An inert shelf has none.)
    const shelf = here.message.item;
    if (shelf && was === here.message.level) ctx.interactions.remove(shelf.id);
    if (shelf && next === here.message.level) ctx.interactions.add(shelf);
    if (next === 0) {
      for (const item of here.windows.items) ctx.interactions.add(item);
      ctx.interactions.add(here.windows.plaque);
      here.pad.setListed(true);
    }
    for (const entry of here.gallery.items) {
      if (entry.level === next) ctx.interactions.add(entry.item);
    }
  };

  /* -------------------------------------------------------------- clocks */
  /** Start the clocks again: a visit begins at 0:00, and in year 0. */
  const rewind = (here: Place): void => {
    stay = 0;
    told.second = told.tenth = told.down = told.south = -1;
    told.minute = 0;
    told.line = told.say = undefined;
    inHere.value = stopwatch(0);
    outside.value = yearsShort(0);
    if (!still) outside.fine = dayOutside(0);
    readout.note = WAY[0][0];
    readout.say = RULE_SAID;
    here.counter.set(yearsLong(0));
  };

  /**
   * Feed the readout, and keep the board over the pad to the year. Called every frame a rover
   * is inside; a string is made only when the second, the tenth of a second or the nearest
   * storey and row have changed since the last one was.
   */
  const tell = (here: Place, rover: RoverSystem): void => {
    const second = Math.floor(stay);
    if (second !== told.second) {
      told.second = second;
      const years = yearsOutside(second);
      inHere.value = stopwatch(second);
      outside.value = yearsShort(years);
      // What a screen reader hears: the rule at first, then the count once a minute.
      const minute = Math.floor(second / 60);
      if (minute !== told.minute) {
        told.minute = minute;
        readout.say = minute > 0 ? minuteLine(minute) : RULE_SAID;
      }
      // The board in the world. A print that throws is not tried again this visit.
      if (!blank) {
        try {
          here.counter.set(yearsLong(years));
        } catch (err) {
          blank = true;
          console.error('[zemanister] the tesseract could not print its year board again', err);
        }
      }
    }
    // The day of the year outside, ten times a second: often enough to be seen running, and
    // not a write to the page at every frame. That is 36 or 37 days at a step: "0 d", "36 d",
    // "73 d" … "328 d", and round again with the next year (reckoned, not driven). Left out
    // where motion is reduced.
    if (!still) {
      const tenth = Math.floor(stay * 10);
      if (tenth !== told.tenth) {
        told.tenth = tenth;
        outside.fine = dayOutside(tenth / 10);
      }
    }
    const p = rover.position;
    const down = nearestLevel(p.y);
    const south = nearestRow(p.z);
    // The way back, always; but with the nose at the loose shelf, the shelf's own line.
    const line = here.message.line;
    if (down !== told.down || south !== told.south || line !== told.line) {
      told.down = down;
      told.south = south;
      told.line = line;
      readout.note = line ?? WAY[down]?.[south] ?? WAY[0][0];
    }
    // What the shelf has to say to a screen reader (the three aimed, how it stands): through the
    // readout's `say`, as the minute is. A line of the shelf's that no longer holds is taken off
    // the readout, but only if it is still the line the readout holds (never the rule or the
    // minute), so that the same three is spoken when the aim comes back. Nothing is said on
    // leaving: an empty `say` speaks nothing.
    const say = here.message.say;
    if (say !== told.say) {
      if (say) readout.say = say;
      else if (readout.say === told.say) readout.say = '';
      told.say = say;
    }
    ctx.events.emit('ui:readout', readout);
  };

  /* ------------------------------------------------------- in and out */
  const hold = (on: boolean): void => {
    if (on === holding) return;
    const rover = roverOf();
    if (!rover) return;
    rover.setHeld(on);
    holding = on;
  };

  /**
   * Put the rover in: the place shown, solid and prompting, the rover afloat at the lane's
   * west end. False: it could not, and nothing of the place is left out. That holds for a
   * throw too (windows that cannot be printed again, a collider that cannot be made): it is
   * caught here, whatever was put out is taken back, and whoever asked stands the rover where
   * it belongs.
   */
  const admit = (rover: RoverSystem): boolean => {
    const here = place;
    if (!here || inside || disposed || ctx.worlds.current.id !== WORLD) return false;
    try {
      // The passport has changed since the last print. `stale` goes only once the print is
      // done: one that throws is tried again at the next arrival.
      if (stale) {
        here.windows.dress();
        stale = false;
      }
      balked = seized = blank = false;
      // In play from here on: whatever fails below, `tidy` takes back what was put out.
      inside = true;
      leaving = -1;
      rewind(here);
      const { ColliderDesc, CoefficientCombineRule } = ctx.rapier;
      for (const solid of solids()) {
        colliders.push(
          ctx.physics.addStatic(
            // The bounce is the wall's whatever the hull's own is: the larger of the two counts.
            ColliderDesc.cuboid(solid.half[0], solid.half[1], solid.half[2]).setRestitution(WALLS.restitution).setRestitutionCombineRule(CoefficientCombineRule.Max).setFriction(WALLS.friction),
            { position: { x: solid.at[0], y: solid.at[1], z: solid.at[2] } },
          ),
        );
      }
      here.group.visible = true;
      // Afloat over the glass. The float is set after the move, which would end it, and both
      // are this system's own: `moved` does not answer them.
      moving = true;
      rover.teleport(START.x, START.z, START.heading, LANE.y + START.lift);
      rover.setWeightless(FLOAT);
      moving = false;
      // Everything due round the arrival spot at once: the curtain is still down.
      here.lattice.settle(rover.position);
      // The loose shelf, at rest for an arrival: whatever jammed it on the last visit is forgotten.
      here.message.away(true);
      relist(storeyOf(rover.position.y, STOREY.take));
      greeting = GREETING;
      // The world's own figure for falling in, slower than an arrival plays it.
      const audio = audioOf();
      if (audio) {
        const figure = arrivalFigure(WORLDS[WORLD].sound).notes;
        for (let i = 0; i < figure.length; i++) audio.tone(figure[i], { voice: 'pad', volume: 0.3, duration: 2.6, delay: 0.3 + i * 0.34 });
      }
      return true;
    } catch (err) {
      console.error('[zemanister] the tesseract could not take the rover', err);
      moving = false;
      tidy();
      return false;
    }
  };

  /**
   * Put the place away: no walls, no prompts, no readout, nothing drawn, and the rover's
   * weight back. The rover is not moved.
   */
  const tidy = (): void => {
    if (!inside) return;
    inside = false;
    leaving = -1;
    greeting = null;
    hold(false);
    // (Whatever placed the rover has ended the float already; the pad and the bounds have not.)
    roverOf()?.setWeightless(null);
    for (const collider of colliders) ctx.physics.removeStatic(collider);
    colliders.length = 0;
    relist(-1);
    if (place) place.group.visible = false;
    ctx.events.emit('ui:readout', gone);
    if (curtain) {
      curtain = false;
      // (A cinematic or a quick trip that has begun meanwhile has the curtain now, and lifts it itself.)
      if (!ctx.state.cinematic && !ctx.state.transit) ctx.events.emit('cine:fade', { opacity: 0, seconds: LEAVE.lift });
    }
    // Last, the loose shelf: nothing aimed or asked, its push at rest, its hint of the view
    // given back, its books where they were going. It cannot throw, and if it could, all of
    // the place would be put away by now.
    place?.message.away();
  };

  /**
   * The rover leaves. `fetch`: this system sends it (the pad, a rover outside the lattice), so
   * it is stood on the station as a fall always ended; false when something else has moved it
   * already. Either way the hole says there how long it was gone: the whole seconds the
   * readout last showed, and as many years.
   */
  const leave = (fetch: boolean): void => {
    if (!inside) return;
    const shown = Math.floor(stay);
    tidy();
    if (ctx.worlds.current.id !== WORLD) return;
    if (hole) hole.back(fetch, shown);
    else if (fetch) roverOf()?.teleport(SPAWN.x, SPAWN.z, SPAWN.heading);
    // The sound of a rover put back, as a recall makes it (a reset or a recall has made it already).
    if (fetch) audioOf()?.play('respawn');
  };

  /** The pad: the rover is held (afloat, it comes to rest), the curtain, then the station. `now`: no curtain. */
  function depart(now: boolean): boolean {
    if (!inside) return false;
    if (now) {
      leave(true);
      return true;
    }
    if (leaving >= 0) return true;
    leaving = 0;
    hold(true);
    curtain = true;
    ctx.events.emit('cine:fade', { opacity: 1, seconds: LEAVE.fall });
    return true;
  }

  const landing: Landing = {
    prepare() {
      void ensure();
    },
    get ready() {
      return place !== null || failed;
    },
    receive: admit,
    get holding() {
      return inside;
    },
  };
  hole?.setLanding(landing);

  /**
   * The rover was placed by somebody else, which has ended its float. Still in the lattice (a
   * test's teleport from one corridor to another): afloat again where it is, with everything
   * due round it stocked at once. Out of it: the place goes away behind it.
   */
  const moved = (): void => {
    if (!inside || moving) return;
    const rover = roverOf();
    const here = place;
    if (!rover || !here || !inVolume(rover.position.x, rover.position.y, rover.position.z)) {
      leave(false);
      return;
    }
    // The loose shelf lets go of a rover that was put somewhere else (it cannot throw).
    here.message.away();
    rover.setWeightless(FLOAT);
    if (!seized) {
      try {
        here.lattice.settle(rover.position);
      } catch (err) {
        seized = true;
        console.error('[zemanister] the tesseract could not stock its bookcases', err);
      }
    }
    relist(storeyOf(rover.position.y, STOREY.take));
  };

  const offs = [
    ctx.events.on('rover:teleport', moved),
    // The reset key, or a recall: the rover stands on the station already.
    ctx.events.on('rover:respawn', moved),
    // Off to another world (a quick trip, the rocket): nothing is said or done on the station.
    ctx.events.on('world:change', ({ from }) => {
      if (from === WORLD) tidy();
    }),
    passport.onChange(() => {
      stale = true;
      balked = false;
    }),
  ];

  /** A spot over the floor at `floorY`: where a teleport puts a rover that is then afloat. */
  const spot = (x: number, z: number, floorY: number = LANE.y): Spot => ({ x, z, heading: START.heading, surfaceY: floorY + START.lift });
  const whole = (value: number, most: number): number => Math.min(most, Math.max(0, Math.round(Number.isFinite(value) ? value : 0)));

  return {
    fixedUpdate(dt) {
      if (!inside || leaving >= 0) return;
      const rover = roverOf();
      if (!rover || rover.stowed) return;
      // Outside the lattice, by whatever way: stood back on the station. Nothing else would
      // fetch it: afloat, the rover is exempt from every limit of its world.
      if (!inVolume(rover.position.x, rover.position.y, rover.position.z)) {
        leave(true);
        return;
      }
      // Inside without the float (nothing should end it and leave the rover here): afloat again.
      if (!rover.weightless) rover.setWeightless(FLOAT);
      // The loose shelf: what the rover's body is to it on this step. It guards itself; a throw
      // that got past that is caught here and jams it the same way (until the next arrival).
      const here = place;
      if (here && !here.message.jammed) {
        try {
          here.message.step(dt, rover);
        } catch (err) {
          here.message.jam(err);
        }
      }
    },

    update(dt, elapsed) {
      const here = place;
      if (!inside || !here) return;
      if (greeting && !ctx.state.cinematic) {
        ctx.events.emit('ui:notice', { text: greeting });
        greeting = null;
      }
      // A stamp landed while the rover is in here (only the debug API's can): the windows follow.
      // A print that throws is caught here and not repeated every frame: thrown on, three of
      // them would have the game leave this system out, with a rover still afloat in here.
      if (stale && !balked) {
        try {
          here.windows.dress();
          stale = false;
        } catch (err) {
          balked = true;
          console.error('[zemanister] the tesseract could not print its windows again', err);
        }
      }
      // The stay stops with the pad: the number told on the station is the number last seen here.
      if (leaving < 0) stay += dt;
      const rover = roverOf();
      if (rover) {
        const p = rover.position;
        // The bookcases round the rover, the lantern, the dust. Guarded as the print is.
        if (!seized) {
          try {
            here.lattice.update(dt, p);
          } catch (err) {
            seized = true;
            console.error('[zemanister] the tesseract could not restock its bookcases', err);
          }
        }
        // The loose shelf: its books in motion, its lantern, its read-back. Guarded as its step is.
        if (!here.message.jammed) {
          try {
            here.message.update(dt, rover);
          } catch (err) {
            here.message.jam(err);
          }
        }
        if (storeyOf(p.y, STOREY.keep) !== level) relist(storeyOf(p.y, STOREY.take));
        tell(here, rover);
      }
      here.props.update(dt, elapsed);
      // Far from the disc the hole lets the drone go: in here it is held, low.
      audioOf()?.loop('drone', DRONE.level, drone);

      if (leaving < 0) return;
      leaving += dt;
      if (leaving >= LEAVE.fall + LEAVE.dark) leave(true);
    },

    dispose() {
      disposed = true;
      tidy();
      hole?.setLanding(null);
      for (const off of offs) off();
      if (place) release(place);
      place = null;
    },

    debug: {
      look: LOOK,
      get built(): boolean {
        return place !== null;
      },
      get inside(): boolean {
        return inside;
      },
      get float(): boolean {
        return roverOf()?.weightless === true;
      },
      get windows(): { id: WorldId; lit: boolean }[] {
        return WORLD_IDS.map((id) => ({ id, lit: passport.has(id) }));
      },
      get gallery() {
        return (place?.gallery.items ?? []).map(({ kind, index, level: storey, item }) => ({ ...spot(item.position.x, item.position.z, item.position.y), id: item.id, kind, index, level: storey }));
      },
      get stay(): number {
        return stay;
      },
      get years(): number {
        return yearsOutside(stay);
      },
      get level(): number {
        return level;
      },
      get home(): { down: number; south: number } | null {
        const rover = roverOf();
        return inside && rover ? { down: nearestLevel(rover.position.y), south: nearestRow(rover.position.z) } : null;
      },
      get counts(): TesseractCounts | null {
        const made = place;
        if (!made) return null;
        // What is under the place's group and would be drawn with a rover inside (the group itself is hidden without one).
        let drawCalls = 0;
        let triangles = 0;
        const tally = (object: THREE.Object3D): void => {
          if (!object.visible) return;
          const drawn = object as THREE.Mesh;
          if (drawn.isMesh || (object as THREE.Sprite).isSprite) {
            const geometry = drawn.geometry;
            const corners = geometry.index ? geometry.index.count : (geometry.getAttribute('position')?.count ?? 0);
            const copies = (object as THREE.InstancedMesh).isInstancedMesh ? (object as THREE.InstancedMesh).count : 1;
            drawCalls++;
            triangles += (corners / 3) * copies;
          }
          for (const child of object.children) tally(child);
        };
        for (const child of made.group.children) tally(child);
        return { drawCalls, triangles: Math.round(triangles), solids: colliders.length, lattice: made.lattice.counts };
      },
      get message(): MessageDebug | null {
        return place?.message.debug ?? null;
      },
      async enter(): Promise<boolean> {
        if (inside) return true;
        const free = (): boolean => !disposed && ctx.worlds.current.id === WORLD && !hole?.falling && !ctx.state.cinematic && !ctx.state.transit && !ctx.flight?.busy;
        if (!free() || !(await ensure())) return false;
        const rover = roverOf();
        if (inside) return true;
        if (!rover || rover.stowed || !free()) return false;
        // As a fall does: a run in progress ends here.
        if (ctx.activities.current) ctx.activities.cancel('Crossed the horizon');
        return admit(rover);
      },
      leave: () => depart(true),
      get spots() {
        const windows = place?.windows.spots ?? [];
        return {
          start: spot(START.x, START.z),
          pad: { ...spot(PAD.x, PAD.z), id: PAD_ID },
          // On the lane's side of the plate, where its card comes up.
          plaque: { ...spot(sceneX(PLAQUE.s), sceneZ(PLAQUE.u - 2.4)), id: PLAQUE_ID },
          windows: windows.map(({ id, x, z, side }) => ({ ...spot(x, z), id, item: `blackhole:tesseract:${id}`, side })),
          node(node: number, row: number, storey: number): Spot {
            const at = crossingAt(whole(node, NODES.length - 1), whole(row, ROWS - 1), whole(storey, LEVELS - 1));
            return spot(at.x, at.z, at.y);
          },
        };
      },
    },
  };
}

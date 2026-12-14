/**
 * THE FINALE: what the passport is for (core/passport.ts keeps the stamps).
 *
 *   the sign     a small board in the station's north-west yard, on the left of whoever
 *                drives from the pad to the pier. While stamps are missing it says how many
 *                (and which, once few are left); when none is, it carries the closing card.
 *   the pad      in front of the sign, there from the moment no stamp is missing: it plays
 *                the finale (again). While the lights are up it lets them go instead, and
 *                its prompt says so.
 *   the finale   a light per world, in the worlds' own order, its accent at the
 *                heart and its picture's colour round it. They rise out of the deck one
 *                after another, each on its own note, circle, and leave, while the closing
 *                card is read line by line: "Every world visited", the owner's name, and
 *                last the headline of the Now page, which is the line this world stands for.
 *
 * IT IS PLAYED, NOT SHOWN, like the fall into the hole. Nothing is taken from the visitor:
 * no cinematic, no bars, nothing to skip, nobody held. The HUD is up, the rover drives and
 * the view is the visitor's own.
 *   the lights   rise ROUND THE ROVER. The ring's middle is where the rover is when the
 *                show begins and goes after it (`ROUND.follow`), over the station and down
 *                the pier. Twelve metres out and seven and a half up, the ring passes over
 *                the chase view's lens and is seen ahead and to the sides; a light that
 *                comes by the lens shrinks to nothing (`ROUND.lens`), so none flares in it.
 *   the view     is given a rest only (`CameraApi.setRest`, a little under its own, so that
 *                it looks up at the ring). A drag wins, as ever.
 *   the words    are the closing card on the HUD's readout, as the fall reads its line
 *                ('ui:readout'): the title, the passport's count, then the site's name over
 *                the owner's, then the headline under them. A screen reader hears one line
 *                when the readout comes up and the card when all of it is there. (On a
 *                narrow phone, or one held sideways, the HUD shows a readout without its
 *                title: there the card begins at the count.)
 *   hurrying it  is driving on. The lights are let go, and leave at three times their pace,
 *                when the rover is more than `REACH.leave` metres from the station's middle,
 *                when the pad is used again, when a run starts, a ship is boarded, or the
 *                rover is weightless, stowed or placed by somebody else. On another world
 *                they are gone at once.
 *   the score    rises with the lights (`AudioApi.swell`, fed on every frame of the played
 *                show with the share of the lights that have sounded, and let go by itself
 *                half a second after the last frame): the organ opens as the ring fills.
 *
 * `?finale=directed` KEEPS THE FINALE AS IT WAS FIRST BUILT, until the owner has seen the
 * played one: a short cinematic of its own ('cine:*'). The HUD is away, the bars are in, the
 * rover is held, it can be skipped; the ring hangs over the pier and is seen through the gate
 * from one shot that drifts in, and the card is read under the picture. Read once, when this
 * is built. The lights, the notes, the show's times, the sign and the pad are the same.
 *
 * It plays BY ITSELF ONCE: when the rover has stood on the station for a few seconds with
 * every other world's stamp in the passport (the black hole's own lands there), and nobody
 * else has the camera or the rover (a flight's view from the bay, a countdown, a dive, a
 * rover adrift). Never on top of an arrival: not until `ARRIVAL.rest` seconds after the
 * rover was last placed on this world, and then only once it has driven `ARRIVAL.moved`
 * metres from there or `ARRIVAL.latest` seconds have gone. After that only the pad plays it.
 * And never while a Grand Tour is armed or its clock runs (core/tour.ts, `tour.on`): a
 * once-only show is not started on a visitor who is racing off the station, and the pad says
 * why it waits.
 *
 * EVERY WORD about the owner is the content's: their name (`content.owner.name`) and
 * `content.now.headline`, which carries PLACEHOLDER_LABEL while the Now page is a stand-in,
 * as the gate over the pier does. The rest is generic.
 *
 * REDUCED MOTION: a still version. The lights come on where they stand, one by one, in a
 * ring round the place the rover was, and go out at the end (or as soon as they are let
 * go). Nothing follows, rises, turns, bobs or leaves; the words are the same. (Directed: the
 * view cuts to one fixed shot and stays there.)
 *
 * Built in the background (a site of its own, awake while the rover is at the station), with
 * programs the kit has parked: the hearts are one instanced mesh of `glow` with a colour each,
 * the light round each is the lamp's halo, the sign is the kit's billboard, the pad its beacon.
 * Played or directed it draws the same things (with every light in view, one draw call for
 * the hearts and one for each light's halo), and nothing is allocated per frame.
 *
 * Reckoned, not driven: the played finale's numbers (`ROUND`, `REACH`, `ARRIVAL`). Nobody has
 * yet seen the ring over a rover that is being driven.
 *
 * DEBUG: `__zemanister.systems['blackhole:finale'].debug`: `play()` (as the pad does),
 * `playing`, `clock`, `sign`; `mode` ('played' or 'directed'); `ring` (its middle and radius
 * as last placed); `lines` (how many of the card's three are up); `leave()` (let the lights
 * go, as the pad does while they are up); `notes` (lights sounded); `lights` (where each was
 * last placed and how large it is drawn); `rest` (the pitch asked of the view, or null);
 * `pad` (where to stand to use it); `placed` (seconds since the rover was last placed here).
 */
import * as THREE from 'three';
import { PLACEHOLDER_LABEL, WORLDS, WORLD_IDS } from '../../../config';
import { FINALE_WORLD, passport } from '../../../core/passport';
import { tour } from '../../../core/tour';
import { glow } from '../../../world/materials';
import { createPropSet, headingTo, makeBillboard, makeHalo } from '../../../world/props';
import type { AudioSystem, CameraShot, CameraSystem, CardData, GameContext, GameEvents, RoverSystem, System, WorldHost } from '../../../types';
import { ACCENT, GATE, STATION, WORLD } from './layout';

const TAU = Math.PI * 2;
const FINALE_ID = 'blackhole:finale';
const ZONE = WORLDS[WORLD].port;
const COUNT = WORLD_IDS.length;

/**
 * The sign, in the yard the port keeps free north-west of the pad, clear of the ring a rover
 * drives round the ship; it faces the way from the pad to the pier. The pad lies in front.
 */
const SIGN = { x: STATION.x - 15.5, z: STATION.z - 23.5, faces: { x: STATION.x - 3, z: STATION.z - 6 }, pad: 4.4 } as const;
/** The site: the station's deck, and how far beyond it its systems stay awake. */
export const FINALE_SITE = { center: [STATION.x, STATION.z] as const, radius: STATION.radius, wake: 40 } as const;

/**
 * The ring of lights. `radius`, `low` (under the deck) and `wave` are every finale's. Where it
 * hangs (`x`, `z`: over the pier, its near side just beyond the gate) and `high` are the
 * directed one's: `high` and `wave` keep every light over the pier's panels (4.1 m) and, seen
 * from the station, under the gate's header (6.2 m), so the ring shows whole through the gate.
 */
const RING = { x: GATE.x, z: GATE.z - 15, radius: 12, low: -2.4, high: 5.2, wave: 0.9 } as const;
/** The played finale's ring, which hangs round the rover. Reckoned, not driven. */
const ROUND = {
  /** Metres up (± `RING.wave`): with `RING.radius`, over the chase view's lens, which sits inside the ring. */
  high: 7.5,
  /** How fast the ring's middle goes after the rover, 1/s: a rover at 14 m/s leads it by 7 m. */
  follow: 2,
  /** A light this near the lens is not drawn, and it is whole from this far, metres. */
  lens: [2, 6],
  /** Where the view rests while the lights are up (`CameraApi.setRest`), radians above the rover: under the rig's own 0.3, looking up at the ring. */
  rest: 0.1,
  /** Lights that are let go leave at this many times their pace: in 0.6 s. */
  hurry: 3,
} as const;
/**
 * How far the lights go with the rover, metres from the station's middle. Past `leave` they
 * are let go. This place wakes `FINALE_SITE.wake` beyond the deck (74 m out); once awake it
 * is stepped a little further out than that (`WAKE_SLACK` in core/worlds.ts) and then sleeps,
 * and a place asleep steps nothing. So what is still up at `asleep` is put out there and then,
 * short of that line on purpose: no frame of driving carries a rover past it with lights
 * still up. (On boost, 22 m/s, the hurried leave is 13 m of driving: its last quarter is cut.)
 */
const REACH = { leave: 64, asleep: FINALE_SITE.radius + FINALE_SITE.wake } as const;
/**
 * Not on top of an arrival: the finale does not start by itself until `rest` seconds after
 * the rover was last placed on this world (a landing, a quick trip, the reset key), and then
 * only once it has driven `moved` metres from where it was put, or `latest` seconds have gone.
 */
const ARRIVAL = { rest: 6, moved: 3, latest: 10 } as const;
/** The show, in seconds from its start. */
const SHOW = {
  /** The first light leaves the deck; the next ones follow this far apart; each takes this long to its height. */
  first: 0.7,
  stagger: 0.26,
  rise: 2.1,
  /** The ring turns at this rate once it is up to speed, radians a second. */
  spin: 0.42,
  /** The lights start to leave (directed: and the bars go). */
  leave: 12.4,
  end: 14.2,
  /** Directed: a skip is not heard before this: the press that started it from the pad is not a skip. */
  deaf: 0.8,
} as const;
/** When the last light is at its height. */
const ALL_UP = SHOW.first + (COUNT - 1) * SHOW.stagger + SHOW.rise;
/** When each line of the closing card comes up. */
const LINE_AT: readonly number[] = [1, ALL_UP + 0.3, ALL_UP + 3.5];
/**
 * Seconds the rover has to have stood on the station, free, before the finale starts by
 * itself. The black hole's own stamp lands a second after the arrival and its toast stays for
 * a little over three: the lights come up when it has been read.
 */
const LEAD = 4.6;
/** The pad's prompt, and what it reads while the played finale's lights are up (using it then lets them go). */
const PROMPT = { play: 'Play the finale', leave: 'Let the lights go' } as const;
/** What a screen reader hears as the readout comes up. */
const SAID = 'Every world visited. A light rises round the rover for each world.';
/** What the pad says when it is used while a Grand Tour is armed or running: why it waits. */
const WAITS = 'The finale waits for the Grand Tour to end.';
/** The directed finale's shot: from the deck north of the pad, through the gate, at the ring and the hole behind it. It drifts in a little. */
const VIEW = {
  from: new THREE.Vector3(STATION.x + 2.6, 2.7, STATION.z - 26),
  to: new THREE.Vector3(STATION.x - 1.4, 4.3, STATION.z - 30.5),
  target: new THREE.Vector3(RING.x, RING.high + 0.6, RING.z),
  /** Tangent of the half-angle the ring needs across the picture, with a margin: a narrow screen widens the lens for it. */
  half: 0.53,
  widest: 74,
} as const;
const UP = new THREE.Vector3(0, 1, 0);

const ease = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

/** "A, B and C". */
function listed(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export interface FinaleSystem extends System {
  readonly debug: {
    /** Play it now, as the pad does. False if something else has the camera or the rover. */
    play(): boolean;
    readonly playing: boolean;
    /** Seconds into the show; 0 when it is not playing. */
    readonly clock: number;
    /** The title the sign carries right now: '3 stamps missing', or the closing card's. */
    readonly sign: string;
    /** How it is shown: played, with the controls live, or directed as a cinematic (`?finale=directed`). */
    readonly mode: 'played' | 'directed';
    /** The ring of lights as it was last placed: its middle and its radius, scene axes. One live object. */
    readonly ring: { readonly x: number; readonly z: number; readonly radius: number };
    /** How many of the closing card's three lines are up; 0 when it is not playing. */
    readonly lines: number;
    /** Let the lights go now, as the pad does while they are up. Nothing unless the played finale is playing. */
    leave(): void;
    /** Lights that have sounded their note, in this show or the last. */
    readonly notes: number;
    /** Every light as it was last placed, in the worlds' order: where it is and how large it is drawn (1 whole, 0 not at all). Live objects. */
    readonly lights: readonly { readonly x: number; readonly y: number; readonly z: number; readonly scale: number }[];
    /** The pitch the played finale has asked the chase view to rest at, radians; null while it asks for none. */
    readonly rest: number | null;
    /** The pad: where to stand the rover to use it. */
    readonly pad: { readonly x: number; readonly z: number };
    /** Seconds since the rover was last placed on this world, as the finale counts them (see `ARRIVAL`). */
    readonly placed: number;
  };
}

function createFinale(ctx: GameContext): FinaleSystem {
  const still = ctx.reducedMotion;
  /** As a cinematic, the way it was first built (the header says what that keeps). Chosen once. */
  const directed = ctx.params.get('finale') === 'directed';
  const content = ctx.content;
  const now = content.now;
  const props = createPropSet(ctx, 'blackhole-finale');
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const rigOf = (): CameraSystem | undefined => ctx.cameraRig as CameraSystem | undefined;
  const audioOf = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;

  /* ------------------------------------------------------------ the cards */
  const tally = (): string => `Passport · ${passport.count} of ${passport.total}`;
  /** The last line's label: the chapter's name, marked while the Now page is a stand-in. */
  const nowLabel = now.placeholder ? `${PLACEHOLDER_LABEL} · ${content.chapters[WORLD].title}` : content.chapters[WORLD].title;
  /** The closing card: on the sign once no stamp is missing, and on the HUD at the pad. */
  const closing: CardData = {
    kicker: tally(),
    title: 'Every world visited',
    body: content.owner.name,
    facts: [{ label: nowLabel, value: now.headline }],
    accent: ACCENT,
  };
  /** What the sign says while stamps are missing. */
  const waiting = (missing: number): CardData => {
    const left = WORLD_IDS.filter((id) => id !== FINALE_WORLD && !passport.has(id)).map((id) => WORLDS[id].words.inSentence);
    return {
      kicker: tally(),
      title: missing === 1 ? '1 stamp missing' : `${missing} stamps missing`,
      body:
        missing <= 4
          ? `Still to visit: ${listed(left)}. Then the finale plays here.`
          : 'A stamp lands at the landing place of each world. Visit them all, then come back: the finale plays here.',
      accent: ACCENT,
    };
  };

  /* ------------------------------------------------------ the sign and pad */
  const heading = headingTo(SIGN.x, SIGN.z, SIGN.faces.x, SIGN.faces.z);
  const board = makeBillboard({ width: 3.6, height: 2, clearance: 1.15, color: ACCENT });
  props.place(board, { x: SIGN.x, z: SIGN.z, heading });
  const padAt = new THREE.Vector3(SIGN.x - Math.sin(heading) * SIGN.pad, 0, SIGN.z - Math.cos(heading) * SIGN.pad);
  const pad = props.beacon(
    {
      id: FINALE_ID,
      position: padAt,
      radius: 3,
      prompt: PROMPT.play,
      card: closing,
      onActivate: () => {
        // While the lights are up the pad lets them go. (Directed, nothing is used during the show.)
        if (playing) {
          leave();
          return;
        }
        // During a Grand Tour it starts nothing (`free`), and says why.
        if (tour.on) {
          ctx.events.emit('ui:notice', { text: WAITS });
          return;
        }
        play();
      },
    },
    { color: ACCENT, radius: 1.8, focusGlow: 0.5 },
  );
  /** The pad as the interactions hold it (the kit registers a copy of what it is handed): its prompt is written there. */
  const padItem = ctx.interactions.all.find((item) => item.id === FINALE_ID) ?? null;
  /** Have the pad's prompt read `text`. The card on screen is the old one: it is shown again, as it reads now. */
  const prompt = (text: string): void => {
    if (!padItem || padItem.prompt === text) return;
    padItem.prompt = text;
    if (ctx.interactions.focused === padItem) ctx.events.emit('interact:focus', { item: padItem });
  };

  /** What the sign shows, as a key: it is redrawn only when that changes. And its title, for checks. */
  let shown = '';
  let signed = '';
  /** The passport changed (on any world): the sign follows the next time this place is stepped. */
  let stale = true;
  const sync = (): void => {
    stale = false;
    const missing = passport.missing;
    pad.setListed(missing === 0);
    closing.kicker = tally();
    const key = `${missing}|${passport.count}`;
    if (key === shown) return;
    shown = key;
    const card = missing === 0 ? closing : waiting(missing);
    signed = card.title;
    board.setCard(card);
  };
  sync();

  /* ------------------------------------------------------------ the lights */
  const lights = new THREE.Group();
  // (scripts/finale.mjs finds the group by this name and hides it for a moment, to read what the lights cost.)
  lights.name = 'finale-lights';
  lights.visible = false;
  // They move every frame and are few: neither the far-cull's to judge nor worth a culling test.
  lights.userData.selfCulled = true;
  ctx.scene.add(lights);
  const heart = new THREE.OctahedronGeometry(0.42, 1);
  const hearts = new THREE.InstancedMesh(heart, glow('#ffffff', 1), COUNT);
  hearts.name = 'finale-hearts';
  hearts.frustumCulled = false;
  lights.add(hearts);
  const halos: THREE.Sprite[] = [];
  /** How large a light's halo is at full size, metres across. */
  const HALO = 3.4;
  /** Each light's height in the ring: no two neighbours level. */
  const heights: number[] = [];
  {
    const tint = new THREE.Color();
    WORLD_IDS.forEach((id, i) => {
      const words = WORLDS[id].words;
      // The heart in the world's accent, bright enough to bloom; round it the colour of its small picture.
      hearts.setColorAt(i, tint.set(words.accent).multiplyScalar(2.3));
      const halo = makeHalo(words.glyph.hole?.glow ?? words.glyph.base, HALO, 0.5);
      halo.visible = false;
      lights.add(halo);
      halos.push(halo);
      heights.push((directed ? RING.high : ROUND.high) + Math.sin(i * 2.4) * RING.wave);
    });
    if (hearts.instanceColor) hearts.instanceColor.needsUpdate = true;
  }

  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const turned = new THREE.Quaternion();
  const size = new THREE.Vector3();
  /** How far the ring has turned, radians. */
  let turn = 0;
  /** The ring as it was last placed: its middle (directed, it never moves) and its radius. */
  const ring: { x: number; z: number; radius: number } = { x: RING.x, z: RING.z, radius: RING.radius };
  /** How far the lights have left, 0 … 1: by the show's clock, or faster once they are let go. */
  let gone = 0;
  /** Every light as it was last placed, for whoever checks the show. Written in place. */
  const spots = WORLD_IDS.map(() => ({ x: 0, y: 0, z: 0, scale: 0 }));

  /** Put every light where it is `clock` seconds into the show, as far gone as `gone` says. */
  const place = (clock: number): void => {
    const out = still ? 0 : ease(gone);
    const lens = ctx.camera.position;
    ring.radius = RING.radius * (1 - 0.4 * out);
    for (let i = 0; i < COUNT; i++) {
      const since = clock - (SHOW.first + i * SHOW.stagger);
      const up = still ? 1 : ease(clamp01(since / SHOW.rise));
      const angle = turn + (i / COUNT) * TAU;
      const bob = still ? 0 : Math.sin(clock * 1.3 + i * 1.7) * 0.3 * up;
      at.set(ring.x + Math.sin(angle) * ring.radius, RING.low + (heights[i] - RING.low) * up + bob + out * 9, ring.z - Math.cos(angle) * ring.radius);
      // Still: it is simply on from its moment. Moving: it grows as it leaves the deck, and goes as it leaves for good.
      let scale = since < 0 ? 0 : still ? 1 : Math.min(1, since / 0.5) * (1 - out);
      // Played, the lens is inside the ring: a light that comes by it shrinks to nothing instead of flaring in it.
      if (!directed) scale *= THREE.MathUtils.smoothstep(at.distanceTo(lens), ROUND.lens[0], ROUND.lens[1]);
      turned.setFromAxisAngle(UP, still ? i : clock * 1.1 + i);
      hearts.setMatrixAt(i, matrix.compose(at, turned, size.setScalar(scale)));
      const halo = halos[i];
      halo.visible = scale > 0.01;
      halo.position.copy(at);
      halo.scale.setScalar(HALO * scale);
      const spot = spots[i];
      spot.x = at.x;
      spot.y = at.y;
      spot.z = at.z;
      spot.scale = scale;
    }
    hearts.instanceMatrix.needsUpdate = true;
  };

  /* -------------------------------------------------------------- the show */
  const lines: readonly { kicker: string; text: string }[] = [
    { kicker: 'Passport', text: closing.title },
    { kicker: content.site.worldName, text: content.owner.name },
    { kicker: nowLabel, text: now.headline },
  ];
  /** The directed finale's view. */
  const shot: CameraShot = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: ctx.camera.fov, roll: 0 };
  /** One note's options, written to instead of made anew for each light. */
  const note = { voice: 'chime' as const, volume: 0.34, duration: 2.4 };
  /**
   * The played finale's words: the closing card on the HUD's readout. One cell with the
   * passport's count as it stands, then a second with the site's name over the owner's, then
   * the headline under them (marked while the Now page is a stand-in), and what a screen
   * reader hears once all of it is there. One object, fed every frame and written in place.
   */
  const stamps = { label: lines[0].kicker, value: '' };
  const cells: readonly (readonly { label: string; value: string }[])[] = [[stamps], [stamps, { label: lines[1].kicker, value: lines[1].text }]];
  const HEADLINE = now.placeholder ? `${PLACEHOLDER_LABEL} · ${now.headline}` : now.headline;
  const SAID_CARD = `${closing.title}. ${content.owner.name}. ${nowLabel}: ${now.headline}`;
  const readout: GameEvents['ui:readout'] & { note: string; say: string } = { id: FINALE_ID, title: closing.title, cells: cells[0], note: '', say: SAID };
  /** What takes the readout away at once. */
  const none: GameEvents['ui:readout'] = { id: FINALE_ID, title: closing.title, cells: [] };
  /** Where the played finale has the chase view rest. */
  const low = { pitch: ROUND.rest };

  let playing = false;
  let clock = 0;
  /** Lines of the card said, lights sounded, and whether the chord for the whole ring has been. */
  let said = 0;
  let sounded = 0;
  let chord = false;
  /** Directed: this system holds the rover. */
  let holding = false;
  /** Played: the lights have been let go, and leave at `ROUND.hurry` times their pace. */
  let hurried = false;
  /** Played: the chase view has been asked to rest at `ROUND.rest`, and that has not been given back. */
  let rested = false;
  /** Seconds the rover has stood on the station with nothing in the finale's way. */
  let lead = 0;
  /**
   * Seconds since the rover was last placed on this world, as this place counts them (it
   * sleeps while the rover is far, and counts from its waking then: later, never sooner);
   * where the rover stood then, noted on the next frame; and whether it has driven
   * `ARRIVAL.moved` metres from there since.
   */
  let here = 0;
  const put = { x: 0, z: 0 };
  let noted = false;
  let roamed = false;
  /** A line for the HUD once the show is over (directed: a notice sent during a cinematic is dropped). */
  let pending: string | null = null;

  /** Nothing else has the rover or the camera, and the rover stands on the station. */
  const free = (): boolean => {
    const rover = roverOf();
    return (
      rover !== undefined &&
      !rover.stowed &&
      !rover.held &&
      // (Adrift after a docking, in the well, in a throat: not free.)
      !rover.weightless &&
      ctx.state.started &&
      !ctx.state.cinematic &&
      !ctx.state.transit &&
      !ctx.worlds.travelling &&
      !ctx.flight?.busy &&
      // A once-only show is not started on a visitor who is racing off the station.
      !tour.on &&
      !rigOf()?.scripted &&
      ctx.activities.current === null &&
      ctx.worlds.current.id === WORLD &&
      ctx.state.zone === ZONE
    );
  };

  /** Played: somebody else has the rover or the picture (a run, a ship, a float, a cinematic of theirs). */
  const taken = (rover: RoverSystem): boolean =>
    rover.stowed || rover.weightless || ctx.flight?.busy === true || ctx.activities.current !== null || ctx.state.cinematic || ctx.worlds.travelling;

  /** Played: have the chase view rest low, looking up at the ring, or give that back. Said when it changes. */
  const rest = (on: boolean): void => {
    if (on === rested) return;
    rested = on;
    rigOf()?.setRest(on ? low : null);
  };

  const begin = (): void => {
    const first = !passport.finalePlayed;
    playing = true;
    clock = 0;
    said = sounded = 0;
    chord = false;
    turn = 0;
    lead = 0;
    gone = 0;
    hurried = false;
    // Marked as shown from its first frame: however it ends, it does not start by itself again.
    passport.markFinale();
    pending = first ? 'The finale plays again from the pad by the sign, left of the pier.' : null;
    const rover = roverOf();
    if (directed) {
      if (rover) {
        rover.setHeld(true);
        holding = true;
      }
      (shot.position as THREE.Vector3).copy(VIEW.from);
      (shot.target as THREE.Vector3).copy(VIEW.target);
      // The whole ring across the picture: an upright phone needs a wider lens for it.
      const needed = THREE.MathUtils.radToDeg(2 * Math.atan(VIEW.half / Math.max(0.3, ctx.camera.aspect)));
      shot.fov = Math.min(VIEW.widest, Math.max(ctx.camera.fov, needed));
      place(0);
      lights.visible = true;
      ctx.state.cinematic = true;
      ctx.events.emit('cine:begin', { id: FINALE_ID, skippable: true });
      rigOf()?.setScripted(shot, { blend: still ? 0 : 0.9 });
      return;
    }
    // Played: nothing is taken from the visitor. The ring begins round the rover where it is.
    if (rover) {
      ring.x = rover.position.x;
      ring.z = rover.position.z;
    }
    // The count as it stands (every world's stamp, bar one taken away by hand). One string a show.
    stamps.value = `${passport.count} of ${passport.total}`;
    readout.cells = cells[0];
    readout.note = '';
    readout.say = SAID;
    place(0);
    lights.visible = true;
    rest(true);
    prompt(PROMPT.leave);
  };

  /**
   * The show is over, however it ends. Directed: `skipped` is what the interface is told, and
   * with `handBack` the camera goes back behind the rover over a moment (not when the rover
   * was taken elsewhere). Played: there is nothing to hand back but the view's rest and the
   * pad's prompt, and the readout goes.
   */
  const end = (skipped: boolean, handBack: boolean): void => {
    if (!playing) return;
    /** Played: a line of the card is up, so the readout on show is this finale's to take away. */
    const fed = said > 0;
    playing = false;
    clock = 0;
    said = 0;
    gone = 0;
    hurried = false;
    lights.visible = false;
    for (let i = 0; i < COUNT; i++) spots[i].scale = 0;
    if (directed) {
      rigOf()?.setScripted(null, { blend: handBack && !still ? 0.9 : 0 });
      if (holding) {
        roverOf()?.setHeld(false);
        holding = false;
      }
      ctx.events.emit('cine:caption', { text: '' });
      ctx.state.cinematic = false;
      ctx.events.emit('cine:end', { id: FINALE_ID, skipped });
      return;
    }
    // (The empty form takes away whatever readout is up: it is sent only for one of its own.)
    if (fed) ctx.events.emit('ui:readout', none);
    rest(false);
    prompt(PROMPT.play);
  };

  function play(): boolean {
    if (playing || passport.missing > 0 || !free()) return false;
    begin();
    return true;
  }

  /**
   * Played: let the lights go now. They leave at `ROUND.hurry` times their pace from wherever
   * they are, and the ring no longer follows. With reduced motion nothing leaves: they go out.
   */
  function leave(): void {
    if (!playing || directed || hurried) return;
    if (still) {
      end(true, false);
      return;
    }
    hurried = true;
    // The view is the visitor's again from here: its rest is given back as the lights go, not after.
    rest(false);
  }

  /**
   * The rover was put somewhere on this world by somebody (a landing, a quick trip, the reset
   * key, a recall, a run's mark, a test): the finale does not start by itself on top of that
   * (`ARRIVAL`), and lights that are up are let go where they are.
   */
  const placed = (): void => {
    if (ctx.worlds.current.id !== WORLD) return;
    here = 0;
    noted = roamed = false;
    if (!playing || directed) return;
    // The rig drops a rest by itself whenever the rover is placed, and whoever placed it may
    // ask for one of its own next: there is nothing of this finale's left to give back.
    rested = false;
    const rover = roverOf();
    // Put at or beyond `REACH.asleep`, where this place may sleep: nothing would step the lights away, so they are out now.
    if (!rover || Math.hypot(rover.position.x - STATION.x, rover.position.z - STATION.z) >= REACH.asleep) end(true, false);
    else leave();
  };

  const offs = [
    passport.onChange(() => {
      stale = true;
    }),
    ctx.events.on('cine:skip', () => {
      if (directed && playing && clock >= SHOW.deaf) end(true, true);
    }),
    ctx.events.on('rover:teleport', () => {
      // Directed: taken away in the middle of it (nothing should, with the rover held; a script
      // can): this place may sleep from here on, so the show ends now.
      if (directed && playing) end(true, false);
      placed();
    }),
    ctx.events.on('rover:respawn', placed),
    ctx.events.on('world:change', ({ from, to }) => {
      if (to === WORLD) placed();
      if (from !== WORLD) return;
      // What was to be said on the station is not said on another world.
      pending = null;
      if (playing) end(true, false);
    }),
  ];

  const step = (dt: number): void => {
    clock += dt;
    // Lights that have been let go sound no more, and no further line comes up.
    if (!hurried) {
      // Each light on its own note, up the scale; then one chord for the ring.
      while (sounded < COUNT && clock >= SHOW.first + sounded * SHOW.stagger) {
        audioOf()?.tone(10 + sounded, note);
        sounded++;
      }
      if (!chord && clock >= ALL_UP) {
        chord = true;
        audioOf()?.play('score', { volume: 0.8 });
      }
      while (said < lines.length && clock >= LINE_AT[said]) {
        // Directed: under the picture. The first line carries the count as it stands (every world's stamp, bar one taken away by hand).
        if (directed) ctx.events.emit('cine:caption', { text: lines[said].text, kicker: said === 0 ? tally() : lines[said].kicker });
        said++;
      }
    }
    if (directed) {
      if (!still) {
        // The ring gathers speed as the lights come up, and the view drifts in towards the gate.
        turn += dt * SHOW.spin * ease(clamp01(clock / 4));
        (shot.position as THREE.Vector3).lerpVectors(VIEW.from, VIEW.to, ease(clamp01(clock / SHOW.end)));
      }
      gone = clamp01((clock - SHOW.leave) / (SHOW.end - SHOW.leave));
      place(clock);
      if (clock >= SHOW.end) end(false, true);
      return;
    }

    // Played. The score rises with the lights that have sounded (fed every frame of the show; unfed, it is let go by itself).
    audioOf()?.swell(sounded / COUNT);
    // The lights go with the rover, and are let go when it drives on or is taken.
    const rover = roverOf();
    if (rover) {
      const far = Math.hypot(rover.position.x - STATION.x, rover.position.z - STATION.z);
      if (far >= REACH.asleep) {
        // This place is about to sleep, and nothing would step them away: they are out now.
        end(true, false);
        return;
      }
      if (far > REACH.leave || taken(rover)) leave();
      if (!playing) return;
      if (!still && !hurried) {
        const share = 1 - Math.exp(-ROUND.follow * dt);
        ring.x += (rover.position.x - ring.x) * share;
        ring.z += (rover.position.z - ring.z) * share;
      }
    }
    // The ring gathers speed as the lights come up.
    if (!still) turn += dt * SHOW.spin * ease(clamp01(clock / 4));
    gone = hurried ? Math.min(1, gone + (dt * ROUND.hurry) / (SHOW.end - SHOW.leave)) : clamp01((clock - SHOW.leave) / (SHOW.end - SHOW.leave));
    // The card, as far as it has come up. (Before its first line there is nothing to show.)
    if (said > 0) {
      const whole = said >= lines.length;
      readout.cells = cells[Math.min(said, cells.length) - 1];
      readout.note = whole ? HEADLINE : '';
      readout.say = whole ? SAID_CARD : SAID;
      ctx.events.emit('ui:readout', readout);
    }
    place(clock);
    if (hurried ? gone >= 1 : clock >= SHOW.end) end(false, true);
  };

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      if (stale) sync();
      if (pending && !playing && !ctx.state.cinematic) {
        ctx.events.emit('ui:notice', { text: pending });
        pending = null;
      }
      // How long the rover has been where it was put, and whether it has driven off the spot.
      here += dt;
      const rover = roverOf();
      if (rover && !roamed) {
        if (noted) {
          roamed = Math.hypot(rover.position.x - put.x, rover.position.z - put.z) >= ARRIVAL.moved;
        } else {
          noted = true;
          put.x = rover.position.x;
          put.z = rover.position.z;
        }
      }
      if (playing) {
        step(dt);
        return;
      }
      // By itself, once: every other world is stamped and the rover has stood here, free, for a
      // moment. And not on top of an arrival: it has been here a while, and has driven or waited.
      if (passport.finalePlayed || passport.missing > 0 || !free()) {
        lead = 0;
        return;
      }
      lead += dt;
      if (lead >= LEAD && here >= ARRIVAL.rest && (roamed || here >= ARRIVAL.latest)) begin();
    },

    dispose() {
      end(true, false);
      for (const off of offs) off();
      lights.removeFromParent();
      hearts.dispose();
      heart.dispose();
      halos.length = 0;
      props.dispose();
    },

    debug: {
      play,
      get playing(): boolean {
        return playing;
      },
      get clock(): number {
        return clock;
      },
      get sign(): string {
        return signed;
      },
      mode: directed ? 'directed' : 'played',
      ring,
      get lines(): number {
        return said;
      },
      leave,
      get notes(): number {
        return sounded;
      },
      lights: spots,
      get rest(): number | null {
        return rested ? ROUND.rest : null;
      },
      pad: { x: padAt.x, z: padAt.z },
      get placed(): number {
        return here;
      },
    },
  };
}

/** Build the finale: one install inside its own site. */
export async function buildFinale(site: WorldHost): Promise<void> {
  await site.install(FINALE_ID, 'Lighting the finale', createFinale);
}

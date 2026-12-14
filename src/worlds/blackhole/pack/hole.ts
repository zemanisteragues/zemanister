/**
 * What the hole does: it pulls, it hums, and it takes whoever drives over its edge.
 *
 * THE PULL is a push on the rover towards the centre, inverse square (see `pullAt`), acting a
 * little ahead of the centre of mass so that the nose wants to turn inward. It is the whole
 * difference between this world's driving and any other's.
 *
 * THE HUM is the bed's drone, fed by how deep the rover is: next to nothing on the rim, half
 * way up at the Safe Line's inside, all of it only at the edge and in the fall.
 *
 * FALLING IN is not a punishment, and it is not a film: the visitor plays it. Inside the
 * disc's inner edge there is no floor, and a rover that goes over it falls: the rover itself,
 * with every control live, the view the visitor's and the HUD up. There are no bars and there
 * is nothing to skip. A dive in progress is void: the run is cancelled as the rover goes over.
 *   at the lip    real: the pull drags the rover down the gap and into the hole's black
 *                 sphere. Once it is out of sight the interface's curtain is black for a
 *                 moment, and behind it the rover is put into THE WELL, weightless
 *                 (fall/plan.ts says where the well is, and why there)
 *   in the well   twelve seconds: the light closing to a ring and a point overhead, a storm
 *                 of sparks in the black, a quiet in which one line of the owner's
 *                 (`content.now.center`) is read on the HUD, and a lattice of amber coming up
 *                 from below (five seconds of the same, calm, with reduced motion). The rover
 *                 hangs about the well's axis and all of it goes past: what plays when is
 *                 fall/plan.ts, the pieces and their sound are fall/descent.ts
 *
 * ALL THE CONTROL, NONE OF THE POWER. Nothing locks the input and nothing holds the rover.
 * In the well:
 *   steer          turns it, and the view follows the nose as ever
 *   thrust ahead   the flame, and under four metres of way before the fall has it back; and
 *                  the fall runs faster (a dive, below)
 *   thrust astern  the same, three metres, and no faster
 *   rise (hop)     the flame, and under a metre: the fall wins
 *   sink (boost)   two metres down, and a DIVE: for as long as it is held, or the thrust is
 *                  ahead, the fall's clock runs up to 2.2 times as fast. That is the
 *                  visitor's way to hurry it, so it is asked for in the well: thrust or
 *                  sink still down from the lip (the visitor drove in, or was fighting the
 *                  pull) moves the rover at once, and counts towards a dive only once it
 *                  has been let go
 *   brake          it stops straining, and hangs
 *   reset          the rover's own: home to the station, and the fall is over
 *   the view       the chase view, drag and right stick live. The fall only says where it
 *                  rests: looking up past the rover at the ring, down past it at the lattice
 * What beats the thrusters is the well's own pull (a second push, `HOLD`): back to the axis
 * and to the height the rover hangs at, stronger with every metre, and harder upward than
 * down. Let go, and the rover is drawn back. The hole's own pull does not reach into the
 * well; the storm knocks the rover about a little, through the same push.
 *
 * THIS SYSTEM OWNS THE BOUNDS THERE. A weightless rover is exempt from every limit of its
 * world (types.ts), so the net is here: on every fixed step a rover in the well that is not
 * within it (`WELL.reach`, `WELL.span`) is stood on the station, and one that has lost the
 * float is given it back.
 *
 * WHERE THE FALL ARRIVES. On the station, told how long it was gone, unless somebody has
 * offered to receive the rover (a `Landing`: the tesseract, see tesseract.ts). Then the fall
 * tells it as the rover goes over and hands it the rover at its end, in a flash of light: the
 * lattice it fell into is the place it stands in. A landing that is not ready by then is
 * waited for behind a black curtain, for a while. What is said and done on the station (the
 * line about how long it was gone, the `onReturn` listeners) waits until the rover is back
 * there (`back`). Without a landing, or with one that cannot take the rover, the fall ends
 * on the station as it always did.
 *
 * EVERY WAY OUT PUTS THE FALL AWAY (`settle`: the pieces, the hint to the view, the readout,
 * whatever curtain is drawn). Its own end, above. The reset key, a recall, a quick trip within
 * this world, a test's teleport: the rover was placed by somebody else, the fall is over
 * where it now stands, and the line is said. Another world: nothing is said. A rocket boarded
 * by a script: the rover is theirs. The world unloaded. A pause, a dialog and photo mode stop
 * the fall's clock with the game's; a quick trip behind its curtain holds it.
 *
 * IF IT CANNOT BE SHOWN (the well could not be built, or its pictures threw) the fall goes
 * dark, as it always did: the curtain is drawn at once, the rover is put away behind it
 * (before the world's own recall could fetch it) and the fall ends as soon as its landing is
 * ready.
 *
 * WHAT IT IS TOLD THERE. One line: how long it was gone by its own clock, and how long that
 * was out here, a year for every second (`INSIDE_RATE` in layout.ts; the words are time.ts's).
 * A landing counts its own stay and hands the number to `back`. With no landing, or from a
 * landing that hands none, the number is the seconds the rover had spent inside the Safe
 * Line when it went over the edge.
 *
 * DEBUG: `__zemanister.systems['blackhole:hole'].debug`: `fall` (`playing`, `beat`, `t`), `rate`
 * (how fast the fall's clock runs: 1 … 2.2), `well` (where the rover hangs in it) and
 * `play()`, which puts the rover over the south edge of the disc wherever it stands on this
 * world, so that it falls without being driven in.
 */
import * as THREE from 'three';
import { PLACEHOLDER_LABEL } from '../../../config';
import type { AudioSystem, GameContext, GameEvents, RoverSystem, System, WeightlessSpec } from '../../../types';
import { TUNING } from '../../../vehicle/tuning';
import { ACTIVITIES } from '../places';
import { makeCurtain } from './fall/curtain';
import { createDescent } from './fall/descent';
import { DIVE_RATE, WELL, type Beat } from './fall/plan';
import { CX, CZ, DISC, HOLE_RADIUS, SAFE_LINE, SPAWN, WORLD, pullAt, radiusAt } from './layout';
import { returnLine } from './time';

const DIVE_ID = ACTIVITIES[0].id;
const RIDE = TUNING.rideHeight;
/**
 * The fall's own side of its end, in seconds of the wall clock: the interface fades by that
 * one, whatever the fall's clock is doing in a dive (what is shown when is fall/plan.ts).
 */
const FALL = {
  /** This long before its end it is settled how the fall ends: in the light of a place that is ready, or in the dark. In the dark, the curtain falls over this long. */
  dark: 0.5,
  /** In the light: the curtain goes white over this long, just before the rover is handed on. */
  flash: 0.14,
  /** Whatever curtain the fall ends behind lifts over this long, once the rover stands where it arrives. */
  lift: 0.45,
  /** How long the curtain stays drawn for a landing that is not ready, before the fall ends on the station after all. */
  patience: 6,
} as const;
/** How white the last curtain goes: just short of what the interface takes for a curtain fully drawn. */
const FLASH_OPACITY = 0.96;
/**
 * At the lip. The rover falls by itself until it is out of sight: this deep inside the hole's
 * sphere (metres under its surface), or this far under the disc, or after this long at the
 * latest (a rover hung up on the lip, or one that came in so fast that it missed the
 * sphere). Then the curtain comes down over `down` seconds (and `slack` more, to be sure of
 * it), the rover is moved behind it, and `frames` frames later, the view having cut to it,
 * the curtain lifts over `up`. The rover is recalled at y = -30: it is moved long before.
 */
const LIP = { deep: 2.5, under: -7, latest: 1.2, down: 0.16, slack: 0.05, frames: 2, up: 0.35 } as const;
/** Where `debug.play` has the rover go over: the south edge, nose to the hole, standing at the deck's level with nothing under its front wheels. */
const STAGED = { out: DISC.inner - 0.8, heading: 0 } as const;
/**
 * How the rover floats in the well: metres a second ahead, astern and up or down, radians a
 * second round, and how quickly it comes to what is asked. Less than the rover's own: against
 * `HOLD` these are how far it gets.
 */
const FLOAT: WeightlessSpec = { speed: 6, reverse: 4, climb: 3, turn: 1.4, response: 1.6 };
/**
 * The well's hold on the rover, m/s² for every metre it is off the axis (`pull`), over the
 * height it hangs at (`rise`) and under it (`sink`), each growing with the cube of the
 * distance from `firm` metres aside and `deep` metres up or down, and none more than `most`.
 * The thrusters ask for a speed and come to it at `FLOAT.response`, so a thrust of v m/s is
 * beaten where the hold is v x response: 3.7 m ahead, 3.1 m astern, 0.8 m up and 1.8 m down.
 * Let go there, the rover swings back in about two seconds and does not overshoot by much.
 */
const HOLD = { pull: 1.2, rise: 5, sink: 1.5, firm: 3.5, deep: 2, most: 30 } as const;

/** The readout: its id, its title, what stands under the speed while there is no line to read, and what a screen reader hears of it. */
const READOUT_ID = 'blackhole:fall';
const TITLE = 'Falling in';
const HINT = 'Hold sink or thrust ahead to dive faster';
const SAID = 'Falling into the hole.';
const SAID_WELL = 'Falling in. Hold sink or thrust ahead to dive faster.';
/** How fast the fall runs, in words, for every tenth from 1 to `DIVE_RATE`. Made once: a dive makes no string. */
const PACES: readonly string[] = Array.from({ length: Math.round((DIVE_RATE - 1) * 10) + 1 }, (_pace, tenth) => `×${(1 + tenth / 10).toFixed(1)}`);

/**
 * Where a fall is. 'lip': over the edge, falling by itself. 'blackout': the curtain is coming
 * down over that, or is down. 'well': in the well. 'dark': nothing more is shown, the rover is
 * put away and only the landing is waited for.
 */
type Phase = 'none' | 'lip' | 'blackout' | 'well' | 'dark';

/** Somewhere a fall arrives that is not the station. The hole asks; whoever offers it answers. */
export interface Landing {
  /** A fall has begun: make ready to receive the rover (build whatever is missing). */
  prepare(): void;
  /** There is nothing left to wait for: it can take the rover, or it knows that it cannot. */
  readonly ready: boolean;
  /**
   * The fall is over: stand the rover where it arrives (it is in the fall's well until then,
   * weightless, or put away if the fall went dark). False: it could not, and the fall ends on
   * the station. So it does if this throws; whoever answers false or throws must not be left
   * `holding`.
   */
  receive(rover: RoverSystem): boolean;
  /**
   * The rover is with it now. The hole does not pull meanwhile. How long the rover stays is
   * the landing's to count: it says so when it gives the rover back (`Hole.back`).
   */
  readonly holding: boolean;
}

export interface Hole extends System {
  /** A rover is falling in: true from the moment it is over the lip until it is handed on (or the fall ends some other way). */
  readonly falling: boolean;
  /** Seconds the rover has been inside the Safe Line without a break; 0 outside it. */
  readonly inside: number;
  /** The rover is where a fall took it (see `Landing`): neither on the disc nor on the station. */
  readonly away: boolean;
  /** Called once the rover stands on the station again after a fall. Returns its removal. */
  onReturn(listener: () => void): () => void;
  /** Give the falls somewhere to arrive; null: the station again. */
  setLanding(landing: Landing | null): void;
  /**
   * The rover has left where the landing had it. `fetch`: stand it on the station first, as a
   * fall has always ended; false when something else has already put it there. `stay`: the
   * seconds the landing counted, which is what the line said on the station then tells
   * (left out: the seconds inside the Safe Line before the edge, as after a fall with no
   * landing). Then the `onReturn` listeners are called.
   */
  back(fetch: boolean, stay?: number): void;
  readonly debug: {
    /** The fall: whether one is on, which of its beats (fall/plan.ts; null when none is on), and how many seconds in by its own clock. */
    readonly fall: { readonly playing: boolean; readonly beat: Beat | null; readonly t: number };
    /** How fast the fall's clock runs: 1, and up to 2.2 in a dive (sink held, or thrust ahead; one still down from the lip counts once it has been let go). 1 when no fall is on. */
    readonly rate: number;
    /** The well: its axis and the height the rover hangs at, in the scene. */
    readonly well: { readonly x: number; readonly y: number; readonly z: number };
    /**
     * Play the fall now: the rover is put over the south edge of the disc, wherever it stands
     * on this world, and falls. False if something else has the rover or the view (a
     * cinematic, a quick trip, a flight, the tesseract).
     */
    play(): boolean;
  };
}

export function createHole(ctx: GameContext): Hole {
  const still = ctx.reducedMotion;
  const now = ctx.content.now;
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const listeners = new Set<() => void>();
  /** Where a fall arrives, if not on the station. */
  let landing: Landing | null = null;

  /* ---------------------------------------------------------------- fall */
  let falling = false;
  let phase: Phase = 'none';
  /** The rover is put away (the fall went dark): this system did it, and brings it back. */
  let stowed = false;
  /** This system is moving the rover, or having it moved: the 'rover:teleport' that follows is its own. */
  let moving = false;
  /** This system has set the rover afloat (in the well), and nothing has placed it since. */
  let floated = false;
  /** The fall has its pictures to show: false once they could not be begun. */
  let shown = true;
  /** The last curtain has been drawn, or it is settled that none is. */
  let curtained = false;
  /** A quick trip had its curtain down over the fall: what the fall had drawn is put back once it has gone. */
  let held = false;
  /** Seconds since the rover went over the lip; seconds until the curtain is down over it; frames until it lifts in the well; seconds until the last curtain is drawn. */
  let lipTime = 0;
  let blackLeft = 0;
  let liftIn = 0;
  let lastLeft = 0;
  let inside = 0;
  /** Seconds inside the line when the rover went over the edge: what the line on the station tells of, unless a landing has counted a stay of its own. */
  let gone = 0;
  /** Seconds the fall has waited, at its end or in the dark, for a landing that is not ready. */
  let waited = 0;
  /** The line to say on the station, at the next frame that is no cinematic's (a notice sent during one is dropped). */
  let pending: string | null = null;
  /** The interface's curtain, as the fall and its pictures share it. */
  const curtain = makeCurtain(ctx);
  /** The well and what plays in it. Nothing of it is built before the first fall. */
  const descent = createDescent(ctx, curtain);

  /** The owner's line, as the HUD shows it and as a screen reader hears it: marked while it is a stand-in. */
  const chapter = ctx.content.chapters.blackhole.title;
  const LINE = now.placeholder ? `${PLACEHOLDER_LABEL} · ${now.center}` : now.center;
  const LINE_SAID = `${now.placeholder ? `${PLACEHOLDER_LABEL} · ${chapter}` : chapter}. ${now.center}`;
  /** The readout, fed to the HUD every frame of a fall: one object and one cell, written to in place. */
  const speed: { label: string; value: string } = { label: 'Speed', value: PACES[0] };
  const readout: GameEvents['ui:readout'] & { note: string; say: string } = { id: READOUT_ID, title: TITLE, cells: [speed], note: '', say: SAID };
  /** What takes the readout away at once. */
  const none: GameEvents['ui:readout'] = { id: READOUT_ID, title: TITLE, cells: [] };

  /* ---------------------------------------------------------------- pull */
  const pull = roverOf()?.addPush({
    world: WORLD,
    lever: 0.2,
    sample(p, _v, out) {
      // Where a fall has taken the rover is not on the disc: nothing of the hole pulls there. (The well has a hold of its own.)
      if (phase === 'well' || landing?.holding) return;
      const dx = CX - p.x;
      const dz = CZ - p.z;
      const r = Math.max(8, Math.hypot(dx, dz));
      const a = pullAt(r);
      out.x = (dx / r) * a;
      out.z = (dz / r) * a;
    },
  });

  /** The well's hold (see `HOLD`), and what the storm knocks the rover about with. Nothing outside the well. */
  const hold = roverOf()?.addPush({
    world: WORLD,
    sample(p, _v, out) {
      if (phase !== 'well') return;
      const dx = WELL.x - p.x;
      const dz = WELL.z - p.z;
      const aside = Math.hypot(dx, dz);
      if (aside > 1e-3) {
        const a = Math.min(HOLD.most, HOLD.pull * aside * (1 + (aside / HOLD.firm) * (aside / HOLD.firm)));
        out.x = (dx / aside) * a;
        out.z = (dz / aside) * a;
      }
      // Up or down: above the height it hangs at, the fall has it back the harder.
      const dy = WELL.y - p.y;
      const lift = (dy < 0 ? HOLD.rise : HOLD.sink) * dy * (1 + (dy / HOLD.deep) * (dy / HOLD.deep));
      out.y = Math.min(HOLD.most, Math.max(-HOLD.most, lift));
      const knock = descent.buffet;
      out.x += knock.x;
      out.y += knock.y;
      out.z += knock.z;
    },
  });

  /**
   * Back on the station: the rover is told how long it was gone and how long that was out
   * here, and whoever waited for it hears. `stay`: the seconds a landing counted; without it,
   * those inside the line before the edge.
   */
  const arrived = (stay?: number): void => {
    pending = returnLine(stay ?? gone);
    gone = 0;
    for (const listener of listeners) listener();
  };

  /**
   * Put the fall away: nothing of it is shown, heard or said any more, and no curtain of its
   * own is left drawn. The rover is not moved. `release`: it is left where it is (somebody
   * else has it, or the world is going), so the weight this system took from it is given back;
   * otherwise whoever placed it has done that already.
   */
  const settle = (release: boolean): void => {
    const afloat = floated;
    falling = false;
    phase = 'none';
    floated = curtained = held = false;
    lipTime = blackLeft = lastLeft = waited = 0;
    liftIn = 0;
    descent.stop();
    if (release && afloat) roverOf()?.setWeightless(null);
    ctx.events.emit('ui:readout', none);
    // (A quick trip that has begun meanwhile has the curtain now, and lifts it itself.)
    curtain.lift(FALL.lift);
  };

  /**
   * Hand the rover to the landing, if there is one and it is ready. A landing that throws has
   * not taken it: the fall must still end, so it ends on the station.
   */
  const handOver = (rover: RoverSystem): boolean => {
    if (!landing || !landing.ready) return false;
    try {
      return landing.receive(rover);
    } catch (err) {
      console.error('[zemanister] the fall could not be handed to its landing: it ends on the station', err);
      return false;
    }
  };

  /**
   * The fall is over: the rover goes to its landing, or to the station, and the fall is put
   * away behind it. `hand` false: to the station whatever the landing says (a rover found
   * outside the well), with the sound of a rover put back.
   */
  const finish = (hand: boolean): void => {
    if (!falling) return;
    const rover = roverOf();
    /** The landing has the rover: the station, and what is said there, wait for `back`. */
    let taken = false;
    if (rover) {
      moving = true;
      try {
        taken = hand && handOver(rover);
        if (!taken) rover.teleport(SPAWN.x, SPAWN.z, SPAWN.heading);
      } finally {
        moving = false;
      }
      if (stowed) rover.setStowed(false);
      rover.refillBoost();
    }
    stowed = false;
    settle(false);
    inside = 0;
    if (taken) return;
    arrived();
    if (!hand) (ctx.audio as AudioSystem | undefined)?.play('respawn');
  };

  /**
   * The rover was placed by somebody else (the reset key, a recall, a quick trip within this
   * world, a test's teleport): the fall is over where it now stands, and on this world it is
   * told how long it was gone.
   */
  const leave = (): void => {
    if (!falling || moving) return;
    // (Put away in the dark, it comes back where it was put.)
    if (stowed) roverOf()?.setStowed(false);
    stowed = false;
    settle(false);
    inside = 0;
    if (ctx.worlds.current.id === WORLD) arrived();
  };

  /**
   * Straight to the dark: nothing more is shown or said, the rover is put away where it is
   * (before the world's own recall could fetch it), and `update` ends the fall as soon as its
   * landing is ready.
   */
  const darken = (): void => {
    phase = 'dark';
    curtained = true;
    waited = 0;
    lastLeft = 0;
    liftIn = 0;
    descent.stop();
    ctx.events.emit('ui:readout', none);
    const rover = roverOf();
    if (rover && !stowed) {
      rover.setStowed(true);
      stowed = true;
    }
    curtain.draw(1, 0);
  };

  /** A rover is over the lip. From here on the fall has it, however it ends. */
  const begin = (): void => {
    falling = true;
    phase = 'lip';
    stowed = floated = curtained = held = false;
    lipTime = blackLeft = lastLeft = waited = 0;
    liftIn = 0;
    gone = Math.max(1, Math.round(inside));
    // A dive that ends here is void, and its panel says so.
    if (ctx.activities.current?.def.id === DIVE_ID) ctx.activities.cancel('Crossed the horizon');
    speed.value = PACES[0];
    readout.note = '';
    readout.say = SAID;
    shown = true;
    try {
      descent.begin(landing !== null);
    } catch (err) {
      console.error('[zemanister] the fall could not show its pictures: it goes dark', err);
      shown = false;
    }
    // Whoever receives the rover at the end has the length of the fall to get ready in. (Asked
    // after the fall's own pieces: the well is wanted a second from now, the landing in twelve.)
    landing?.prepare();
  };

  /**
   * Behind the curtain: the rover into the well, facing as it faced, afloat. The float is set
   * after the move, which would end it; both are this system's own, and `leave` does not
   * answer them.
   */
  const enterWell = (rover: RoverSystem): void => {
    const heading = rover.heading;
    moving = true;
    try {
      rover.teleport(WELL.x, WELL.z, heading, WELL.y - RIDE);
      rover.setWeightless(FLOAT);
    } finally {
      moving = false;
    }
    floated = true;
    phase = 'well';
    liftIn = LIP.frames;
    descent.arrive(rover, heading);
  };

  /** One frame of the pictures and their sound. False: they threw, and the fall goes dark. */
  const play = (dt: number, rover: RoverSystem): boolean => {
    try {
      descent.step(dt, rover);
      return true;
    } catch (err) {
      console.error('[zemanister] the fall lost its pictures: it goes dark', err);
      return false;
    }
  };

  /** Feed the readout: how fast the fall runs, and under it the owner's line once the quiet has come. No string is made here. */
  const tell = (): void => {
    speed.value = PACES[Math.min(PACES.length - 1, Math.max(0, Math.round((descent.rate - 1) * 10)))];
    if (descent.staged) {
      const lined = descent.clock >= descent.line;
      readout.note = lined ? LINE : HINT;
      readout.say = lined ? LINE_SAID : SAID_WELL;
    }
    ctx.events.emit('ui:readout', readout);
  };

  const offs = [
    // Placed by somebody else in the middle of it.
    ctx.events.on('rover:teleport', leave),
    ctx.events.on('rover:respawn', leave),
    // Taken to another world in the middle of it (a quick trip): nothing is said or done on the station.
    ctx.events.on('world:change', ({ from: left }) => {
      if (left !== WORLD) return;
      inside = 0;
      // What was to be said on the station is not said on another world, nor on the next visit.
      pending = null;
      gone = 0;
      if (!falling) return;
      if (stowed) roverOf()?.setStowed(false);
      stowed = false;
      settle(false);
    }),
    // The fall's clock stops with the game's, and the interface's curtain does not: a flash is let go.
    ctx.events.on('pause', ({ paused }) => {
      if (paused && falling) descent.lull();
    }),
  ];

  /** The drone's options, written to every frame instead of made anew. */
  const drone = { tone: 0 };

  return {
    get falling() {
      return falling;
    },
    get inside() {
      return inside;
    },
    get away() {
      return landing !== null && landing.holding;
    },
    onReturn(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setLanding(next) {
      landing = next;
    },
    back(fetch, stay) {
      const rover = roverOf();
      if (fetch && rover) {
        // At the spawn, tank full.
        rover.teleport(SPAWN.x, SPAWN.z, SPAWN.heading);
        rover.refillBoost();
      }
      inside = 0;
      arrived(stay);
    },

    fixedUpdate(dt) {
      const rover = roverOf();
      if (!rover) return;
      if (falling) {
        if (phase !== 'well' || moving || rover.stowed) return;
        // The net (a weightless rover has no other): outside the well, by whatever way, it is
        // stood on the station. What holds it should never let it get there.
        const p = rover.position;
        if (Math.hypot(p.x - WELL.x, p.z - WELL.z) > WELL.reach || Math.abs(p.y - WELL.y) > WELL.span) {
          finish(false);
          return;
        }
        // In the well without the float (nothing should end it and leave the rover here): afloat again.
        if (!rover.weightless) rover.setWeightless(FLOAT);
        return;
      }
      const p = rover.position;
      const r = radiusAt(p.x, p.z);
      inside = r < SAFE_LINE && !rover.stowed ? inside + dt : 0;
      // Over the inner edge: the hole has it. Not while someone else directs. (As soon as its
      // middle is past the edge, however high it still stands: there is no floor from there on
      // and no drive that beats the pull, so nothing comes back.)
      if (r < DISC.inner - 0.4 && !rover.stowed && !ctx.state.cinematic && !ctx.state.transit && !ctx.flight?.busy) begin();
    },

    update(dt) {
      const rover = roverOf();
      if (pending && !ctx.state.cinematic) {
        ctx.events.emit('ui:notice', { text: pending });
        pending = null;
      }

      // The drone deepens with the pull. All of it only at the very edge. (While a fall is
      // played its pictures steer the drone themselves; a fall gone dark hums as it did.)
      if (!falling || phase === 'dark') {
        const r = rover && !rover.stowed ? radiusAt(rover.position.x, rover.position.z) : DISC.outer;
        const depth = THREE.MathUtils.clamp((DISC.outer - r) / (DISC.outer - DISC.inner), 0, 1);
        const hum = falling ? 1 : Math.min(0.6, 0.6 * depth * depth) + (r < 46 ? ((46 - r) / 12) * 0.4 : 0);
        drone.tone = Math.min(1, depth * depth + (falling ? 0.4 : 0));
        (ctx.audio as AudioSystem | undefined)?.loop('drone', Math.min(1, hum), drone);
      }

      if (!falling || !rover) return;
      // A quick trip is behind its curtain. The game runs under it for a moment (before the
      // rover is moved; or, should the trip fail, before the curtain lifts on the fall again):
      // the fall waits, and puts back afterwards whatever curtain it had drawn itself.
      if (ctx.state.transit) {
        held = true;
        return;
      }
      if (held) {
        held = false;
        curtain.redraw();
      }
      // Somebody else has put the rover away (a rocket boarded by a script): it is theirs.
      if ((rover.stowed && !stowed) || ctx.flight?.busy) {
        stowed = false;
        gone = 0;
        settle(true);
        inside = 0;
        return;
      }

      if (phase === 'dark') {
        // Nothing more to show: only the landing is waited for, and not for ever.
        waited += dt;
        if (landing && !landing.ready && waited < FALL.patience) return;
        finish(true);
        return;
      }

      if (phase === 'lip' || phase === 'blackout') {
        // Falling by itself. (All the pictures have to do meanwhile is the drone.)
        if (shown && !play(dt, rover)) shown = false;
        tell();
        if (phase === 'lip') {
          lipTime += dt;
          const p = rover.position;
          const deep = HOLE_RADIUS - Math.hypot(p.x - CX, p.y, p.z - CZ);
          if (deep < LIP.deep && p.y > LIP.under && lipTime < LIP.latest) return;
          // Out of sight: the curtain, and behind it the well.
          phase = 'blackout';
          blackLeft = LIP.down + LIP.slack;
          curtain.draw(1, LIP.down);
          return;
        }
        blackLeft -= dt;
        if (blackLeft > 0) return;
        if (!shown || descent.blind) {
          darken();
          return;
        }
        try {
          enterWell(rover);
        } catch (err) {
          console.error('[zemanister] the fall could not show its well: it goes dark', err);
          darken();
        }
        return;
      }

      // In the well. The curtain of the move lifts once the view has cut to the rover.
      if (liftIn > 0 && --liftIn === 0) curtain.lift(LIP.up);
      if (descent.clock < descent.end) {
        if (!play(dt, rover)) {
          darken();
          return;
        }
        tell();
      }
      // The last curtain. Half a second from the end, as the fall is running, it is settled how it ends.
      const left = (descent.end - descent.clock) / descent.rate;
      if (!curtained && left <= FALL.dark) {
        if (landing === null || !landing.ready) {
          // Not in a place that is ready: in the dark, then (and no flash of light before it).
          curtained = true;
          descent.flash = false;
          lastLeft = FALL.dark;
          curtain.draw(1, FALL.dark);
        } else if (still) {
          // The lattice has gone dark by itself, and the interface's curtain could only cut: the hand-over is a cut as it is.
          curtained = true;
        } else if (left <= FALL.flash) {
          // Into the lattice: white, on top of the pictures' own flash of amber.
          curtained = true;
          lastLeft = FALL.flash;
          curtain.draw(FLASH_OPACITY, FALL.flash, 'white');
        }
      }
      if (lastLeft > 0) lastLeft -= dt;
      if (descent.clock < descent.end || lastLeft > 0) return;
      // A landing that is still being built: the curtain stays drawn for it, but not for ever.
      if (landing && !landing.ready) {
        waited += dt;
        if (waited < FALL.patience) return;
      }
      finish(true);
    },

    dispose() {
      if (falling) {
        if (stowed) roverOf()?.setStowed(false);
        stowed = false;
        settle(true);
      }
      descent.dispose();
      for (const off of offs) off();
      pull?.remove();
      hold?.remove();
      listeners.clear();
      landing = null;
    },

    debug: {
      fall: {
        get playing(): boolean {
          return falling;
        },
        get beat(): Beat | null {
          return descent.beat;
        },
        get t(): number {
          return falling ? descent.clock : 0;
        },
      },
      get rate(): number {
        return falling ? descent.rate : 1;
      },
      well: { x: WELL.x, y: WELL.y, z: WELL.z },
      play(): boolean {
        const rover = roverOf();
        if (!rover || falling || rover.stowed || landing?.holding) return false;
        if (ctx.worlds.current.id !== WORLD || ctx.state.cinematic || ctx.state.transit || ctx.flight?.busy) return false;
        // Over the lip: the pull and the drop do the rest, as for a rover that drove there.
        rover.teleport(CX, CZ + STAGED.out, STAGED.heading, 0);
        begin();
        return true;
      },
    },
  };
}

/**
 * The fall into the hole as it is played in the well: the director of everything round the
 * rover. hole.ts decides when a fall begins and where it ends, moves the rover (into the well
 * and on from it), holds it there and keeps the HUD's side of it; this builds the well, moves
 * its pieces past a rover that hangs where it is, and makes the sound. What plays when, and
 * where the well lies, is written down in plan.ts.
 *
 * THE ROVER IS THE VISITOR'S, AND SO IS THE VIEW. Nothing here places either. To the eye the
 * rover falls because everything else goes: the ring of light is carried away overhead, the
 * storm streams upward past it, the lattice comes up from below. All this asks of the view is
 * where it RESTS (`CameraApi.setRest`): under the rover while the ring closes, looking up
 * past it, and tipped down over it while the lattice comes. A drag of the visitor's wins over
 * both, and for the storm and the quiet the view is the rig's own.
 *
 * WHAT IT IS MADE OF, all under one group that is shown only while a rover is in the well:
 *   the dark      dark.ts      the black the well is made of                     1 draw call
 *   the horizon   horizon.ts   the ring of light that closes overhead            1
 *   the storm     storm.ts     streaks, fines, dust, sparks and the motes        1
 *   the lattice   lattice.ts   the tesseract, seen from above and coming up      1
 *   the veil      here         a sheet of amber over the view: the last flash    1
 * Never more than three of those draw calls at once (the dark, the last of the motes and the
 * lattice; or the dark, the lattice and the veil), and at its busiest (the storm, on the
 * highest detail) some 20,000 triangles. The rover in the picture is the rover: the stand-in
 * the fall used to show in its place is gone, and its thirteen draw calls with it.
 * Everything is drawn with programs the kit has parked on this world: no shader of its own,
 * nothing compiled when a fall first plays. (A program is the parked one only for a geometry
 * that has normals, as the parked one has: so every geometry here carries them, also the two
 * that are made by hand, the dark and the horizon.)
 *
 * NOTHING IS BUILT until the first fall. Then, at the lip, the dark and the horizon at once
 * (the rover is in the well a second later, and those two are what it finds there), and the
 * rest a slice at a time (`ctx.stream.breath`) behind them. A piece that is not there yet when
 * its beat comes is simply not shown. Once built it all stays, hidden, for the next fall, and
 * goes with the world. Nothing is shown before the rover is in the well (the decks are still
 * in the picture until then) or after it has left, and while no fall plays nothing here is
 * stepped or drawn.
 *
 * THE CLOCK is the fall's own. At the lip it waits short of the well's first beat; in the well
 * it runs with the game's, and up to `DIVE_RATE` times as fast while the visitor holds sink or
 * thrusts ahead (`rate`), and the storm goes by as much faster. A dive is asked for in the
 * well: a control that is still down from the lip (the visitor drove in, or was fighting the
 * pull) counts only once it has been let go. It is game time: a pause, a dialog and photo mode
 * stop it, and the sound with it (a loop that is not fed fades, a note is not sounded). A
 * flash that is on the interface's curtain just then is let go (`lull`).
 *
 * NO ALLOCATION while it plays: the pieces write into buffers that are there from the start,
 * and what is said to the interface or the sound (a flash, a note) is said at its moment, not
 * every frame.
 *
 * REDUCED MOTION: `stepStill` instead of `stepMoving`: the ring hangs still and half closed,
 * then a few motes drift, then the lattice hangs still below, each lit up out of the dark and
 * let go into it again by the brightness of its own pieces. No shake, no flash, no strike,
 * nothing rushing. The view rests under the rover for the ring and comes back at the rig's
 * own pace.
 *
 * SOUND, with what there is (`audio.tone`, `audio.play`, the bed's own layers): the drone
 * sagging and five low notes falling into the plunge; the bed's rumble pushed up with the
 * storm, a tick for what strikes the rover and a clap with each flash; nothing in the quiet;
 * five soft notes rising at the lattice. The sound system refuses all of it while muted.
 */
import * as THREE from 'three';
import type { AudioSystem, CameraSystem, GameContext, RoverSystem } from '../../../../types';
import { FOOTPRINT, TUNING } from '../../../../vehicle/tuning';
import type { Curtain } from './curtain';
import { makeDark } from './dark';
import { makeHorizon, type Horizon } from './horizon';
import { makeLattice, type Lattice } from './lattice';
import { AMBER, BEATS, DIVE_RATE, NO_ARRIVAL, RING, STILLS, WELL, beatAt, clamp01, lerp, lightMaterial, rng, smooth, type Beat } from './plan';
import { makeStorm, type Storm } from './storm';

const DEG = Math.PI / 180;
const RIDE = TUNING.rideHeight;
/**
 * Where the view rests (`CameraApi.setRest`). While the ring closes: under the rover and
 * behind it, looking up past it, which is where the ring is carried (plan.ts `RING`). While
 * the lattice comes: over the rover, tipped down some forty degrees at what is coming up.
 */
const REST_UP = { pitch: -56 * DEG } as const;
const REST_DOWN = { pitch: 40 * DEG } as const;
/**
 * When the view is let go of the ring (it is all but a point by then), when it is tipped down
 * for the lattice (there by the time the first lines show) and when it is let go again, to
 * come level behind the rover as the grid closes round it. Seconds of the fall's clock.
 */
const VIEW = { release: 4, down: 10.8, level: 12.8 } as const;
/** At the lip the clock stops this far short of the well's first beat. */
const SHORT = 0.01;
/** How quickly the clock comes to the pace the visitor asks for, 1/s. */
const PACE_EASE = 3;
/**
 * The flashes of the plunge, seconds into the fall (the last as the storm begins to thin; no
 * two nearer than the sound allows two claps); how white, how fast up, how long there, how
 * slowly gone, and how quickly gone when the game is paused under one. The last four are
 * seconds of the wall clock, as the interface fades: a dive does not shorten a flash.
 */
const FLASHES: readonly number[] = [5.9, 7.45, 9];
const FLASH = { opacity: 0.82, rise: 0.05, hold: 0.09, fall: 0.4, lull: 0.2 } as const;
/**
 * What a strike does to the rover: m/s² at once, any way but mostly up (it is struck from
 * below), fading at this rate (1/s), and never more than this in all. A shudder in the thick
 * of the storm, a knock of half a metre from a flash; the well's own pull has it back.
 */
const KNOCK = { push: 3.2, fade: 7, most: 14 } as const;
/** The low notes falling into the plunge (the bass voice sounds an octave under the degree), and the notes rising at the lattice: the world's own figure for falling in, turned round. */
const FALLING: readonly number[] = [10, 7, 5, 2, 0];
const RISING: readonly number[] = [0, 5, 9, 12, 15];
/** How far under the rover the lattice is when it first shows, metres; and where it hangs with reduced motion. */
const DEPTH = 170;
const STILL_DEPTH = 22;
/** For every so many metres the lattice is under the rover its threads are drawn their own thickness thicker: its first lines, 170 m down, are still a pixel and more wide. */
const SWELL = 30;
/** How far closed the ring hangs with reduced motion: all of it in the picture, over the rover. */
const STILL_RING = 0.6;
/** The rig's screen shake drains in this long (core/camera/shake.ts): what is asked for here is topped up against it. */
const SHAKE_DRAIN = 0.75;

export interface Descent {
  readonly playing: boolean;
  /** The rover is in the well, and the well is on show round it. */
  readonly staged: boolean;
  /** Seconds into the fall, by its own clock. */
  readonly clock: number;
  /** When it is over, on that clock: the rover is handed on then. */
  readonly end: number;
  /** How fast the clock runs now: 1, and up to `DIVE_RATE` in a dive. */
  readonly rate: number;
  /** The beat on show; null when none plays. */
  readonly beat: Beat | null;
  /** From when the owner's line belongs on the HUD, on that clock. */
  readonly line: number;
  /** It has no well to show (it could not be built): whoever plays the fall keeps it in the dark. */
  readonly blind: boolean;
  /**
   * The fall ends in a flash of amber light. Set at every `begin` (a fall that arrives
   * somewhere does); hole.ts clears it when the fall is to end in the dark after all.
   */
  flash: boolean;
  /** What knocks the rover about just now, m/s² in scene axes: hole.ts adds it to the well's own pull. */
  readonly buffet: Readonly<THREE.Vector3>;
  /** A rover is over the lip: build what is missing, and start the clock. Nothing is shown yet. `arriving`: the fall has somewhere to arrive (the lattice is shown); without, it ends in the dark after the quiet. */
  begin(arriving: boolean): void;
  /** The rover has been put into the well, facing `heading`: show the well round it and play. */
  arrive(rover: RoverSystem, heading: number): void;
  step(dt: number, rover: RoverSystem): void;
  /** The game was paused: a flash on the interface's curtain is let go, not held until it runs again. */
  lull(): void;
  /** Put everything away, and let the view rest where the rig rests it. */
  stop(): void;
  dispose(): void;
}

interface Veil {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  dispose(): void;
}

/** A sheet of amber light held in front of the view: the flash the fall ends in. */
function makeVeil(): Veil {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const tint = new THREE.Color(AMBER).multiplyScalar(1.7);
  const colors = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  const material = lightMaterial();
  // Over everything, the rover included.
  material.depthTest = false;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'fall-veil';
  mesh.renderOrder = 20;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.scale.setScalar(40);
  return {
    mesh,
    material,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** `curtain`: the interface's, as the fall shares it (curtain.ts): the storm's flashes go over it. */
export function createDescent(ctx: GameContext, curtain: Curtain): Descent {
  const still = ctx.reducedMotion;
  const audioOf = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const rigOf = (): CameraSystem | undefined => ctx.cameraRig as CameraSystem | undefined;

  /* -------------------------------------------------------------- pieces */
  let group: THREE.Group | null = null;
  let dark: { mesh: THREE.Mesh; dispose(): void } | null = null;
  let horizon: Horizon | null = null;
  let storm: Storm | null = null;
  let lattice: Lattice | null = null;
  let veil: Veil | null = null;
  let disposed = false;
  /** The dark could not be built: there is no well to show, now or later. */
  let blind = false;

  /** The rest of the pieces, a slice each, while the first beats play. */
  const furnish = async (into: THREE.Group): Promise<void> => {
    const breath = (label: string): Promise<void> => ctx.stream.breath(`blackhole:fall ${label}`);
    try {
      await breath('storm');
      if (disposed) return;
      storm = makeStorm(ctx.quality.settings.detail);
      into.add(storm.mesh);
      await breath('lattice');
      if (disposed) return;
      lattice = makeLattice();
      into.add(lattice.mesh);
      await breath('veil');
      if (disposed) return;
      veil = makeVeil();
      into.add(veil.mesh);
    } catch (err) {
      console.error('[zemanister] the fall could not build all of its pictures: it plays without the rest', err);
    }
  };

  /** Build what the well's first frame shows, and start on the rest. Once. */
  const raise = (): void => {
    if (group || blind) return;
    try {
      const made = new THREE.Group();
      made.name = 'blackhole-fall';
      made.visible = false;
      // Shown and hidden as a whole by this director: not the far-cull's to judge.
      made.userData.selfCulled = true;
      dark = makeDark();
      made.add(dark.mesh);
      ctx.scene.add(made);
      group = made;
    } catch (err) {
      console.error('[zemanister] the fall could not build its well: it plays in the dark', err);
      dark?.dispose();
      dark = null;
      blind = true;
      return;
    }
    // The ring is the first thing seen in the well: with the dark, not a slice later. (Without
    // it the fall still plays: the well is black until the storm.)
    try {
      horizon = makeHorizon();
      group.add(horizon.mesh);
    } catch (err) {
      console.error('[zemanister] the fall could not build its ring: it plays without', err);
    }
    void furnish(group);
  };

  /* --------------------------------------------------------------- state */
  let playing = false;
  let staged = false;
  let clock = 0;
  let endAt = 0;
  let lineFrom = 0;
  let pace = 1;
  /**
   * Thrust ahead and sink were already down as the rover arrived: the visitor was driving in,
   * or fighting the pull, and has not asked to hurry. Each counts towards a dive once it has
   * been let go in the well. (What they do to the rover is the rover's own, live from the
   * first frame.)
   */
  let carriedAhead = false;
  let carriedSink = false;
  let arriving = true;
  let flashing = true;
  /** The way the rover faced as it arrived, on the level: the ring is carried off that way (plan.ts `RING`). */
  let aheadX = 0;
  let aheadZ = -1;
  /** The lattice has been turned to the way the rover faces (once, as it first shows). */
  let turned = false;
  /** Where the view was last asked to rest; null: nowhere. */
  let rested: { readonly pitch: number } | null = null;

  /** Cues: notes sounded, flashes shown, seconds until the curtain of a flash lifts (negative: none is up), when the next strike is due, when the last tick was. */
  let fell = 0;
  let rose = 0;
  let flashed = 0;
  let liftIn = -1;
  let strikeIn = 0;
  let tickAt = -1;
  /** The rig's shake as this director reckons it. */
  let trauma = 0;
  const buffet = new THREE.Vector3();
  const chance = rng(120109);

  const _v = new THREE.Vector3();
  /** Options written to instead of made anew. */
  const droneOpts = { tone: 0 };
  const stormOpts = { tone: 0.7 };
  const lowNote = { voice: 'bass' as const, volume: 0.5, duration: 2.4 };
  const softNote = { voice: 'pad' as const, volume: 0.27, duration: 3.2 };
  const tick = { voice: 'pluck' as const, volume: 0.12, duration: 0.09 };

  /** Ask the view to rest there (null: where the rig rests it). Said when it changes, not every frame. */
  const rest = (to: { readonly pitch: number } | null): void => {
    if (to === rested) return;
    rested = to;
    rigOf()?.setRest(to);
  };

  /**
   * How far over the rover the ring is `t` seconds in: going fast as the view first looks up,
   * slowing all the way, and at rest by the plunge. (The curve the rover's stand-in once fell
   * by, under a ring that hung still.)
   */
  const ringLift = (t: number): number => {
    const span = BEATS.plunge - BEATS.horizon;
    const s = clamp01((t - BEATS.horizon) / span);
    const s2 = s * s;
    const s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * RING.near + (s3 - 2 * s2 + s) * span * RING.speed + (3 * s2 - 2 * s3) * RING.far;
  };

  /** Something struck the rover: sparks off the hull, a knock, a tick. */
  const strike = (rover: RoverSystem, t: number, sparks: number, hard: number): void => {
    // A point on the hull's box: mostly on its underside, the way it is falling.
    const pick = chance();
    const x = (chance() * 2 - 1) * FOOTPRINT.halfWidth;
    const y = FOOTPRINT.bottom - RIDE + chance() * (FOOTPRINT.top - FOOTPRINT.bottom);
    const z = (chance() * 2 - 1) * FOOTPRINT.halfLength;
    if (pick < 0.5) _v.set(x, FOOTPRINT.bottom - RIDE, z);
    else if (pick < 0.75) _v.set(chance() < 0.5 ? -FOOTPRINT.halfWidth : FOOTPRINT.halfWidth, y, z);
    else _v.set(x, y, chance() < 0.5 ? -FOOTPRINT.halfLength : FOOTPRINT.halfLength);
    _v.applyQuaternion(rover.quaternion).add(rover.position);
    storm?.strike(_v.x, _v.y, _v.z, sparks);
    buffet.x += (chance() * 2 - 1) * KNOCK.push * hard;
    buffet.y += (0.2 + chance() * 0.6) * KNOCK.push * hard;
    buffet.z += (chance() * 2 - 1) * KNOCK.push * hard;
    if (buffet.lengthSq() > KNOCK.most * KNOCK.most) buffet.setLength(KNOCK.most);
    // A rattle, not a roll: no two ticks nearer than this.
    if (t - tickAt > 0.06) {
      tickAt = t;
      tick.volume = 0.09 + chance() * 0.08;
      audioOf()?.tone(19 + Math.floor(chance() * 9), tick);
    }
  };

  /** Ask the rig for this much shake, against what is left of the last. */
  const shake = (dt: number, wanted: number): void => {
    trauma = Math.max(0, trauma - dt / SHAKE_DRAIN);
    if (wanted <= trauma) return;
    rigOf()?.shake(wanted - trauma);
    trauma = wanted;
  };

  /**
   * Show the pieces that belong to this moment, where they belong; the rest are let go.
   * `lapse`: seconds of the fall's clock since the last frame; `time`: that clock, for the
   * motes' drift; `wave`: the same for the ring's wavering (held still with reduced motion);
   * `lift`: how far over the rover the ring is; `drop`: how far under it the lattice.
   */
  const dress = (rover: RoverSystem, lapse: number, time: number, wave: number, ring: number, ringGain: number, lift: number, stormLevel: number, wind: number, motes: number, particles: number, grid: number, gridGain: number, drop: number, flash: number): void => {
    if (horizon) {
      // Carried off upward, and ahead as it goes (plan.ts `RING`).
      horizon.mesh.position.set(WELL.x + aheadX * RING.ahead * lift, WELL.y + lift, WELL.z + aheadZ * RING.ahead * lift);
      horizon.set(ring, ringGain, wave);
    }
    // About the well's axis, not the rover: thrusting, it is seen to move among the streaks.
    storm?.step(lapse, time, WELL.x, WELL.y, WELL.z, stormLevel, wind, motes, particles);
    if (lattice) {
      // Far below, its threads are drawn thicker than they are, or they would be lost.
      lattice.set(grid, gridGain, 1 + drop / SWELL);
      if (lattice.mesh.visible) {
        if (!turned) {
          // Its lane runs the way the rover faces as it first shows (the nose points along
          // (-sin, -cos) of the heading, the lane along the mesh's own x): whichever way the
          // visitor has turned by then, the grid is seen down its length, and a rover that
          // holds its heading arrives nose down the lane.
          turned = true;
          lattice.mesh.rotation.y = rover.heading + Math.PI / 2;
        }
        lattice.mesh.position.set(WELL.x, WELL.y - RIDE - drop, WELL.z);
      }
    }
    if (veil) {
      veil.mesh.visible = flash > 0.004;
      if (veil.mesh.visible) {
        veil.material.opacity = clamp01(flash);
        // Two metres in front of the view, square to it. (The view is the rig's, placed after
        // this: it moves little in a frame, and last frame's will do.)
        const camera = ctx.camera;
        _v.set(0, 0, -1).applyQuaternion(camera.quaternion);
        veil.mesh.position.copy(camera.position).addScaledVector(_v, 2);
        veil.mesh.quaternion.copy(camera.quaternion);
      }
    }
  };

  /* -------------------------------------------------------------- moving */
  /** `dt`: seconds of the game's clock; `lapse`: of the fall's own, which a dive quickens. */
  const stepMoving = (dt: number, lapse: number, rover: RoverSystem): void => {
    const t = clock;
    const audio = audioOf();
    const u5 = clamp01((t - BEATS.lattice) / (BEATS.end - BEATS.lattice));
    // How much of the storm there is: thin, then all of it, then thinning into the quiet.
    const storming = t < BEATS.plunge ? 0 : Math.max(0, 0.16 * smooth((t - BEATS.plunge) / 0.8) + 0.84 * smooth((t - 5.4) / 1.3) - smooth((t - 8.7) / 1.2));

    /* What strikes the rover, and lets go of it again. */
    buffet.multiplyScalar(Math.exp(-KNOCK.fade * dt));
    if (storming > 0.05) {
      strikeIn -= lapse * (1.5 + 15 * storming);
      for (let n = 0; n < 3 && strikeIn <= 0; n++) {
        strikeIn += 0.5 + chance();
        strike(rover, t, 5 + Math.floor(chance() * 5), 0.5 + 0.5 * storming);
      }
    }

    /* The flashes. */
    if (flashed < FLASHES.length && t >= FLASHES[flashed]) {
      flashed++;
      curtain.draw(FLASH.opacity, FLASH.rise, 'white');
      liftIn = FLASH.rise + FLASH.hold;
      strike(rover, t, 14, 1.6);
      strike(rover, t, 14, 1.6);
      audio?.play('thunder', { volume: 0.42, rate: 0.75 });
      shake(0, 1);
    }
    if (liftIn >= 0) {
      liftIn -= dt;
      if (liftIn < 0) curtain.lift(FLASH.fall);
    }
    shake(dt, storming > 0.02 ? 0.25 + 0.6 * storming : 0);

    /* Where the view rests. (A fall with no lattice to show stays on the rover.) */
    rest(t < VIEW.release ? REST_UP : arriving && t >= VIEW.down && t < VIEW.level ? REST_DOWN : null);

    /* The pieces. */
    const closing = (t - BEATS.horizon) / (BEATS.plunge - BEATS.horizon - 0.15);
    const ringGain = (0.8 + 0.2 * smooth(closing / 0.5)) * (1 - smooth((closing - 0.9) / 0.1));
    const wind = t < BEATS.quiet ? 0.5 + 0.5 * storming : Math.max(0.03, storming);
    const motes = smooth((t - 9.2) / 1) * (1 - smooth((t - 11.3) / 1.1));
    // The lattice is whole by the middle of its beat (lattice.ts: all of it at 0.7), while it is
    // still some 50 m under the rover: a grid in three directions, seen from above. From then on
    // it only comes up, slower the nearer, and has all but stopped when the flash takes it.
    const grid = arriving ? u5 / 0.7 : 0;
    // Dimmer than the storm on purpose: these are 760 threads laid over each other and drawn by
    // adding light, and at full gain the picture was one sheet of yellow with the rover lost in
    // it (seen in the first run in a browser). At this they read as lines, and the grid as a grid.
    const gridGain = arriving ? smooth(u5 / 0.16) * (0.3 + 0.14 * smooth((u5 - 0.25) / 0.5)) : 0;
    const drop = DEPTH * Math.pow(1 - clamp01(u5 / 0.94), 1.7);
    const flash = arriving && flashing ? smooth((t - (BEATS.end - 0.5)) / 0.45) : 0;
    dress(rover, lapse, t, t, closing, ringGain, ringLift(t), storming, wind, motes, 1, grid, gridGain, drop, flash);

    /* The sound. */
    if (fell < FALLING.length && t >= BEATS.horizon + 0.15 + fell * 0.45) audio?.tone(FALLING[fell++], lowNote);
    if (arriving && rose < RISING.length && t >= BEATS.lattice + 0.15 + rose * 0.32) audio?.tone(RISING[rose++], softNote);
    // The drone sags as the ring closes, is held through the plunge, lets go in the quiet, and comes back low over the lattice.
    const hum = t < BEATS.quiet ? 1 : arriving && t >= BEATS.lattice ? 0.5 * smooth(u5 / 0.5) : 1 - smooth((t - BEATS.quiet) / 0.6);
    droneOpts.tone = t < BEATS.plunge ? lerp(0.4, 1, clamp01(closing)) : t < BEATS.lattice ? 1 : 0.8;
    if (hum > 0.01) audio?.loop('drone', hum, droneOpts);
    if (storming > 0.01) audio?.loop('storm', storming, stormOpts);
  };

  /* --------------------------------------------------------------- still */
  const stepStill = (lapse: number, rover: RoverSystem): void => {
    const t = clock;
    const audio = audioOf();
    const which = t < STILLS.dark ? 0 : t < STILLS.lattice ? 1 : 2;
    const began = which === 0 ? STILLS.ring : which === 1 ? STILLS.dark : STILLS.lattice;
    const ends = which === 0 ? STILLS.dark : which === 1 ? STILLS.lattice : STILLS.end;
    // Up out of the dark, and back into it.
    const show = smooth((t - began) / STILLS.fade) * (1 - smooth((t - (ends - STILLS.fade)) / STILLS.fade));
    // Under the rover for the ring; for the motes and the lattice, where the rig rests it.
    rest(which === 0 ? REST_UP : null);
    const shown = which === 2 && !arriving ? 0 : show;
    // The ring where it has come to rest, half closed and not wavering; the motes alone, adrift; the lattice whole, a little way below.
    dress(rover, lapse, t, 0, STILL_RING, which === 0 ? shown : 0, RING.far, 0, 0, which === 1 ? 1 : 0, which === 1 ? shown : 0, which === 2 ? 1 : 0, which === 2 ? shown : 0, STILL_DEPTH, 0);
    // Two low notes at the ring, nothing in the dark, three rising at the lattice.
    if (fell < 2 && t >= 0.25 + fell * 0.7) audio?.tone(FALLING[fell++ === 0 ? 2 : 4], lowNote);
    if (arriving && rose < 3 && t >= STILLS.lattice + 0.25 + rose * 0.32) audio?.tone(RISING[rose++], softNote);
    droneOpts.tone = 0.8;
    if (which !== 1) audio?.loop('drone', which === 0 ? 1 : 0.5, droneOpts);
  };

  /** Everything out of the picture. */
  const hide = (): void => {
    if (group) group.visible = false;
    if (horizon) horizon.mesh.visible = false;
    if (storm) storm.mesh.visible = false;
    if (lattice) lattice.mesh.visible = false;
    if (veil) veil.mesh.visible = false;
  };

  return {
    buffet,
    get playing() {
      return playing;
    },
    get staged() {
      return staged;
    },
    get clock() {
      return clock;
    },
    get end() {
      return endAt;
    },
    get rate() {
      return staged ? pace : 1;
    },
    get beat() {
      return !playing ? null : staged ? beatAt(clock, still) : 'edge';
    },
    get line() {
      return lineFrom;
    },
    get blind() {
      return blind;
    },
    get flash() {
      return flashing;
    },
    set flash(on) {
      flashing = on;
    },

    begin(arrives) {
      raise();
      playing = true;
      staged = false;
      clock = 0;
      pace = 1;
      arriving = arrives;
      flashing = arrives;
      fell = rose = flashed = 0;
      liftIn = -1;
      strikeIn = 0.4;
      tickAt = -1;
      trauma = 0;
      turned = false;
      rested = null;
      buffet.set(0, 0, 0);
      if (still) {
        endAt = arrives ? STILLS.end : STILLS.lattice;
        // The line comes with the motes and stays into the lattice: long enough to be read.
        lineFrom = STILLS.dark + 0.1;
      } else {
        endAt = arrives ? BEATS.end : BEATS.lattice + NO_ARRIVAL;
        // The line comes with the quiet and stays over the lattice: long enough to be read.
        lineFrom = BEATS.quiet + 0.2;
      }
    },

    arrive(rover, heading) {
      if (!playing || blind || !group) return;
      staged = true;
      // (Each is cleared by the first step that finds its control up.)
      carriedAhead = carriedSink = true;
      clock = still ? STILLS.ring : BEATS.horizon;
      aheadX = -Math.sin(heading);
      aheadZ = -Math.cos(heading);
      // (The rig forgot whatever it was asked when the rover was moved here.)
      rested = null;
      storm?.reset();
      group.visible = true;
      // The first frame, before the clock has moved: the ring is there when the curtain lifts.
      if (still) stepStill(0, rover);
      else stepMoving(0, 0, rover);
    },

    step(dt, rover) {
      if (!playing) return;
      if (!staged) {
        // At the lip: the rover is falling by itself, and all there is to do is the drone, sagging.
        if (!still) clock = Math.min(clock + dt, BEATS.horizon - SHORT);
        droneOpts.tone = 0.4;
        audioOf()?.loop('drone', 1, droneOpts);
        return;
      }
      // A dive: sink held, or thrust ahead, but not one that is still held from the lip
      // (`carriedAhead`, `carriedSink`). The clock comes to its pace, and goes back, over a moment.
      const input = ctx.input?.state;
      const ahead = input ? clamp01(input.throttle) : 0;
      const sink = input ? input.boost : false;
      if (ahead === 0) carriedAhead = false;
      if (!sink) carriedSink = false;
      const asked = Math.max(sink && !carriedSink ? 1 : 0, carriedAhead ? 0 : ahead);
      pace += (1 + (DIVE_RATE - 1) * asked - pace) * (1 - Math.exp(-PACE_EASE * dt));
      const lapse = dt * pace;
      clock += lapse;
      if (still) stepStill(lapse, rover);
      else stepMoving(dt, lapse, rover);
    },

    lull() {
      if (liftIn < 0) return;
      liftIn = -1;
      curtain.lift(FLASH.lull);
    },

    stop() {
      playing = false;
      staged = false;
      liftIn = -1;
      buffet.set(0, 0, 0);
      // Said whatever was asked last: the rig may have let go by itself (the rover was moved), and must not be left with a hint.
      rested = null;
      rigOf()?.setRest(null);
      hide();
    },

    dispose() {
      disposed = true;
      playing = false;
      staged = false;
      rested = null;
      rigOf()?.setRest(null);
      horizon?.dispose();
      storm?.dispose();
      lattice?.dispose();
      veil?.dispose();
      if (dark) {
        dark.mesh.removeFromParent();
        dark.dispose();
      }
      group?.removeFromParent();
      horizon = null;
      storm = null;
      lattice = null;
      veil = null;
      dark = null;
      group = null;
    },
  };
}

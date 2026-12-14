/**
 * ECHO GARDEN: a place to play music by driving. Quiet until touched.
 *
 *   the avenue    ten tone pads from the entrance to the gong: drive it and it plays a rising run
 *   chime gates   one across every way in; brush through and the tubes swing and ring
 *   the gong      at the end of the avenue; bump it
 *   the loop      four rows of eight plates round the spire: lit plates are played, round and
 *                 round, by a sweeping beam of light (a step sequencer to compose on by driving)
 *   the spire     the landmark: a harp tower whose strings light with every note played here
 *   Echo          the challenge: repeat a growing melody on five pads (see garden/echo.ts)
 *
 * Voices and registers (scale degrees, 13 = A4): tone pads pluck 10-19 · chime gates chime 19-27 ·
 * gong bass 0 and 5, with 10 and 15 quietly on top for small speakers, over a soft pad 10 ·
 * loop rows bass 5-8, pad 10-13, pluck 15-19, chime 18-25 · Echo pads chime 12-16.
 *
 * Levels were set by measuring: with every plate of the loop lit, the avenue driven at boost
 * speed through its chime gate and into the gong, the output peaks under its soft knee.
 *
 * Every note goes through garden/notes.ts, which keeps notes that are due later on a clock of
 * its own, so a pause in the middle of a figure loses none of it.
 *
 * Draw calls are kept down by merging: all static paint is two meshes (garden/statics.ts) and
 * every light that changes is a cell of one of two meshes (garden/field.ts).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { AudioSystem, CardData, GameContext, RoverApi, SfxName, System } from '../../types';
import { createPropSet } from '../props';
import { buildChimeGates } from './garden/chimes';
import { buildDressing } from './garden/dressing';
import { ECHO_ID, buildEcho } from './garden/echo';
import { LightField, beamMaterial, glowMaterial } from './garden/field';
import { buildGong } from './garden/gong';
import { ABOUT, CX, CZ, GATES, LOOP, VIOLET, ZONE } from './garden/layout';
import { NoteQueue } from './garden/notes';
import { buildTonePads } from './garden/pads';
import { buildSequencer } from './garden/sequencer';
import type { Garden } from './garden/shared';
import { buildSpire, type Spire } from './garden/spire';
import { Statics } from './garden/statics';

/** The instruments only watch the rover while it is this close to the garden. */
const NEAR = ZONE.radius + 6;
/** Beyond this the garden is too far away to see its lights move: nothing is animated. */
const IN_SIGHT = ZONE.radius + 90;

export function createGardenZone(ctx: GameContext): System {
  const props = createPropSet(ctx, 'garden');
  const still = ctx.reducedMotion;
  const statics = new Statics(props.group);
  const glow = new LightField(glowMaterial(), still);
  const lamps = new LightField(glowMaterial(), still);
  const beams = new LightField(beamMaterial(), still);
  const colliders: RAPIER.Collider[] = [];
  let spire: Spire | null = null;

  // The audio system is installed after the zones, and may have failed to start.
  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const play = (name: SfxName): void => audio()?.play(name);
  const notes = new NoteQueue(audio);
  const offPause = ctx.events.on('pause', ({ paused }) => {
    if (paused) notes.interrupted();
    else notes.resumed();
  });

  const garden: Garden = {
    ctx,
    group: props.group,
    y: ctx.terrain ? ctx.terrain.heightAt(CX, CZ) : 0,
    statics,
    glow,
    lamps,
    beams,
    rich: ctx.quality.settings.detail >= 0.6,
    still,
    note(degree, voice, opts) {
      notes.play(degree, voice, opts);
      spire?.ping(degree, opts?.delay);
    },
    now: () => notes.now(),
    solidBox(x, y, z, hx, hy, hz, heading = 0) {
      colliders.push(ctx.physics.addStaticBox({ x, y, z }, { x: hx, y: hy, z: hz }, heading));
    },
    solidPost(x, y, z, halfHeight, radius) {
      colliders.push(ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(halfHeight, radius), { position: { x, y, z }, friction: 0.8 }));
    },
  };

  spire = buildSpire(garden);
  const pads = buildTonePads(garden);
  const chimes = buildChimeGates(garden);
  const gong = buildGong(garden);
  const sequencer = buildSequencer(garden, (text) => ctx.events.emit('ui:notice', { text }));
  const echo = buildEcho(garden, props, play);
  const dressing = buildDressing(garden, props);

  /* ------------------------------------------------------- about beacon */

  /** Seconds until the gong answers the demo run; 0 when none is playing. */
  let gongIn = 0;
  const about: CardData = {
    kicker: `${ZONE.name} · ${ZONE.subtitle}`,
    title: 'About the garden',
    body: 'Everything here is an instrument and the rover plays it. Roll down the avenue for a run of notes, brush through the chime gates, bump the gong. On the loop ring round the spire, drive over plates to switch them on: they play round and round in time, and the red plate clears them.',
    tags: ['Tone pads', 'Chimes', 'Gong', 'Loop ring', 'Echo'],
    accent: VIOLET,
  };
  const aboutPad = props.beacon(
    {
      id: 'garden-about',
      position: new THREE.Vector3(ABOUT.x, garden.y, ABOUT.z),
      // Short of the line a rover keeps when it comes in by the west road without steering.
      radius: 2.4,
      prompt: 'Hear the garden',
      card: about,
      onActivate: () => {
        if (gongIn > 0) return;
        gongIn = pads.demo() + 0.2;
      },
    },
    { color: VIOLET, radius: 1.6 },
  );
  statics.bake(aboutPad.object, true);

  statics.build();
  glow.build(props.group);
  lamps.build(props.group);
  beams.build(props.group);

  // Leaving for another world. The garden is not updated until the rover is back, so whatever
  // is waiting to sound or to light up is dropped now: the rest of a half-played figure must not
  // ring out, minutes later, on the visitor's return. (A run of Echo has been cancelled by the
  // activity service by now, and the Echo pads follow that by themselves.)
  const offWorld = ctx.events.on('world:change', () => {
    notes.clear();
    spire?.hush();
    pads.hush();
    gongIn = 0;
  });
  // A run of Echo begins with both lamps standing, from the first second of its count-in: the
  // service puts broken props back at "GO", and the first melody is played before that.
  const offCount = ctx.events.on('activity:countdown', ({ id }) => {
    if (id !== ECHO_ID) return;
    const rover = ctx.rover as RoverApi | undefined;
    dressing.lampSpots.forEach((spot, i) => {
      // Never onto a rover that is standing where the lamp belongs.
      if (rover && (rover.position.x - spot.x) ** 2 + (rover.position.z - spot.z) ** 2 < 16) return;
      dressing.lamps.handles[i]?.restore();
    });
  });

  // For tests and the console: `scene.getObjectByName('garden').userData.debug`.
  props.group.userData.debug = {
    /** The lamps: where each stands, and its break handle. */
    lamps: dressing.lampSpots.map((spot, i) => ({ x: spot.x, z: spot.z, handle: dressing.lamps.handles[i] })),
    notes,
    echo,
    sequencer,
    gong,
    chimes,
    tonePads: pads.spots,
    gates: GATES.map((gate) => gate.center),
    clear: LOOP.clear,
    about: ABOUT,
  };

  return {
    fixedUpdate(dt) {
      const rover = ctx.rover as RoverApi | undefined;
      if (!rover) return;
      // These two go on wherever the rover is: the loop goes back to sleep when it leaves, and
      // a run that was cancelled from outside has to be noticed.
      sequencer.setMuted(echo.busy);
      sequencer.fixedUpdate?.(dt, rover);
      echo.fixedUpdate?.(dt, rover);
      const p = rover.position;
      if ((p.x - CX) ** 2 + (p.z - CZ) ** 2 > NEAR * NEAR) return;
      pads.fixedUpdate?.(dt, rover);
      chimes.fixedUpdate?.(dt, rover);
      gong.fixedUpdate?.(dt, rover);
    },

    update(dt, elapsed) {
      // The clocks run wherever the rover is: notes that are waiting, and the loop's beat.
      notes.update(dt);
      sequencer.update?.(dt, elapsed);
      if (gongIn > 0) {
        gongIn -= dt;
        if (gongIn <= 0) gong.ring(0.5);
      }
      const rover = ctx.rover as RoverApi | undefined;
      if (rover && (rover.position.x - CX) ** 2 + (rover.position.z - CZ) ** 2 > IN_SIGHT * IN_SIGHT) return;
      props.update(dt, elapsed);
      pads.update?.(dt, elapsed);
      chimes.update?.(dt, elapsed);
      gong.update?.(dt, elapsed);
      spire?.update(dt);
      glow.update(dt);
      beams.update(dt);
    },

    dispose() {
      delete props.group.userData.debug;
      offPause();
      offWorld();
      offCount();
      notes.dispose();
      echo.dispose?.();
      sequencer.dispose?.();
      gong.dispose?.();
      chimes.dispose?.();
      spire?.dispose();
      glow.dispose();
      lamps.dispose();
      beams.dispose();
      statics.dispose();
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      props.dispose();
    },
  };
}

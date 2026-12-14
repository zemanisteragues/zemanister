/**
 * PLAY THE RING ('saturn.record', a score in notes, roaming).
 *
 * The rings are a record and the rover is the needle. A lit groove runs 480 m along the main
 * band from the raft, with thirty notes hung over it and two gaps to hop. The pad at the start
 * puts the rover on its mark; after the countdown a playhead (a white ring under a column of
 * light) sets off down the groove, slowly at first and then at 12 m/s rising to 15. A note
 * sounds, and counts, only if the rover drives through it while the playhead is near: far
 * ahead of the music, or more than a second behind it, the note stays silent. The two hops
 * are the bass notes: they are played by coming down inside the ring on the far side of the
 * gap. The song lasts 37.5 seconds and the score is the notes played, of 32.
 *
 * HOW A RUN ENDS
 *  - the playhead reaches the double bar: the run is finished and the score recorded (a run
 *    in which nothing at all was played is called off instead: there is nothing to record);
 *  - the needle leaves the groove (more than LOST.metres from the playhead for LOST.seconds):
 *    the run ends there with the notes played so far as its score;
 *  - the reset key (the rover is back on the raft), a quick trip, the rocket, another world.
 * Wherever a run ends, "Play again" is one key away for a while and puts the rover back on
 * its mark (not when the rover is leaving: a quick trip, the rocket).
 *
 * CHANGED FROM THE BRIEF, and why
 *  - The playhead spins up from rest over three seconds before it runs at 12 m/s: at 12 m/s
 *    from the first instant no rover could be with it for the first notes. So the song is
 *    37.5 s, not 36.
 *  - A fall into a gap does not end the run and does not leave the rover where the world
 *    puts a fallen rover (where it last stood: at rest, a few metres short of the edge, with
 *    no run-up to hop from and the music gone). The needle is set back in the groove a little
 *    ahead of the playhead (`setBack`) and plays on, at the cost of the notes that went by.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { formatResult } from '../../../core/activities';
import type { ActivityDef, CardData, GameContext, Interactable, System } from '../../../types';
import { createPropSet, makeGateway } from '../../../world/props';
import { SONG_SECONDS, groove, playheadAt } from './groove';
import { createRecordLook, type NoteState } from './record-look';

export const RECORD_ID = 'saturn.record';

/**
 * A note is live while the playhead is within this of it, metres: from a little before it
 * reaches the note (a needle ahead of the music plays nothing) until well past it (a needle a
 * second behind still does).
 */
const LIVE = { before: 8, after: 14 } as const;
/** Notes this far ahead of the playhead brighten: the next few to aim at. */
const COMING = 60;
/** A note is taken when the rover's middle passes this near it, metres: the hull touches the ring under the bead. */
const REACH = 2.5;
/** A landing counts inside this radius of the landing ring's middle, metres. */
const LANDING = 6.5;
/** The needle has left the groove: this far from the playhead for this long. */
const LOST = { metres: 110, seconds: 6 } as const;
/** After a fall the rover is set back in the groove this far ahead of the playhead, metres: time to see the light coming and get under way. */
const SET_AHEAD = 30;
/** A rover at rest needs this much groove before a take-off bar to reach hopping speed, metres. */
const RUN_UP_ROOM = 24;
/** "Play again", wherever a run ended: how long it is offered and how near the prompt that rides with the rover is. */
const AGAIN = { seconds: 30, radius: 4.5 } as const;

/** Reasons a run ends with that mean the rover is on its way elsewhere: no "Try again" then. */
const LEAVING: readonly string[] = ['Fast travel', 'Left for another world', 'Boarded the rocket'];

type Mode = 'idle' | 'countdown' | 'playing';

export interface RecordDebug {
  readonly mode: Mode;
  readonly played: number;
  readonly total: number;
  /** Metres the playhead has run; -1 when no run is on. */
  readonly playhead: number;
  /** Seconds "Play again" still stands; 0 when it is not offered. */
  readonly again: number;
  /** Which notes the last run (or this one) played. */
  readonly notes: readonly boolean[];
  start(): void;
}

/** `breath` is the site's slice point (`host.breath`): the place is built in pieces of a few milliseconds. */
export async function createRecord(ctx: GameContext, breath: () => Promise<void>): Promise<System & { debug: RecordDebug }> {
  const course = groove();
  const beads = course.beads;
  const total = beads.length;
  const def: ActivityDef | undefined = ctx.activities.defs.find((item) => item.id === RECORD_ID);
  if (!def) throw new Error(`${RECORD_ID} is not in the world's data`);
  const zone = WORLDS.saturn.zones[0];
  const accent = WORLDS.saturn.words.accent;

  const look = await createRecordLook(ctx, breath, course);
  await breath();

  /* ------------------------------------------------- the start: gate and pad */
  const props = createPropSet(ctx, 'saturn-record-props');
  const gateAt = course.points[9];
  props.place(makeGateway({ label: 'Play the ring', sublabel: 'Follow the light · hop the gaps', color: accent, span: 11, height: 5.6 }), { x: gateAt.x, z: gateAt.z, heading: course.start.heading });
  await breath();

  const marks = def.medals ? (def.medals.map((mark) => formatResult(def, mark)) as [string, string, string]) : null;
  const factsFor = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(RECORD_ID);
    const facts = [{ label: 'Your best', value: record.best === null ? 'Not played yet' : `${formatResult(def, record.best)} of ${total}` }];
    if (marks) facts.push({ label: 'Gold', value: marks[0] }, { label: 'Silver', value: marks[1] }, { label: 'Bronze', value: marks[2] });
    return facts;
  };
  const card: CardData = {
    kicker: `${zone.name} · ${zone.subtitle}`,
    title: def.title,
    body: 'The rings are a record and your rover is the needle. A light sets off down the groove: stay with it and drive through each note as the light reaches it. Hop the two gaps at the bars and come down in the ring beyond: that plays the bass.',
    facts: factsFor(),
    tags: [`${total} notes`, 'Two hops', 'About 40 seconds'],
    accent,
  };

  /* ---------------------------------------------------------------- the run */
  let mode: Mode = 'idle';
  let holding = false;
  let played = 0;
  /** State of each note in this run. */
  const done: NoteState[] = beads.map(() => 'waiting');
  const heard = beads.map(() => false);
  /** Notes before this index are settled (played or missed): the live window starts here. */
  let cursor = 0;
  let playhead = -1;
  let lostFor = 0;
  let lostShown = -1;
  let landed = false;
  /** The rover fell and was recalled: on the next step the needle is set back in the groove. */
  let reseat = false;
  /** The hop whose take-off bar the playhead is nearing, shown in the status once. */
  let hinted = -1;

  const spacing = course.length / (course.points.length - 1);
  const statusAt: string[] = [];
  for (let i = 0; i <= total; i++) statusAt.push(`${i} of ${total} notes`);
  const HINT_HOP = ['Hop at the bar: the inner band is across the gap', 'Hop at the bar: back to the bright ice'];
  const lostAt: string[] = [];
  for (let i = 0; i <= LOST.seconds; i++) lostAt.push(`The music is leaving you behind: ${i} s to catch it up`);

  const hold = (on: boolean): void => {
    if (on) {
      ctx.rover.setHeld(true);
      holding = true;
    } else if (holding) {
      ctx.rover.setHeld(false);
      holding = false;
    }
  };

  const endRun = (): void => {
    if (mode === 'idle') return;
    mode = 'idle';
    hold(false);
    playhead = -1;
    look.rest();
    pad.setListed(true);
  };

  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === RECORD_ID && run.phase === 'countdown';
  };

  /* "Play again": a prompt without a pad that rides along with the rover for a while. */
  const again: Interactable = { id: 'saturn-record-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Play again', yields: true, onActivate: () => startRun() };
  let againFor = 0;
  let offered = false;
  /** The prompt is among the interactables: not while another prompt has the rover in its reach. */
  let listed = false;
  const list = (on: boolean): void => {
    if (on === listed) return;
    listed = on;
    if (on) ctx.interactions.add(again);
    else ctx.interactions.remove(again.id);
  };
  const dropAgain = (): void => {
    againFor = 0;
    offered = false;
    list(false);
  };
  const offerAgain = (prompt: string): void => {
    if (ctx.worlds.current.id !== 'saturn') return;
    again.prompt = prompt;
    again.position.copy(ctx.rover.position);
    offered = true;
    list(true);
    againFor = AGAIN.seconds;
  };
  /**
   * Another prompt has the rover in its reach: the rocket's bay, a chapter board, the start
   * pad. The prompt that rides with the rover is always the nearest, so it steps back there:
   * a reset puts the rover on the raft, a few metres from all of them.
   */
  const elsewhere = (): boolean => {
    const p = ctx.rover.position;
    const items = ctx.interactions.all;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item === again) continue;
      const dx = item.position.x - p.x;
      const dz = item.position.z - p.z;
      if (dx * dx + dz * dz <= item.radius * item.radius) return true;
    }
    return false;
  };

  const startRun = (): void => {
    if (counting() || ctx.state.cinematic || ctx.flight?.busy) return;
    dropAgain();
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(RECORD_ID);
    ctx.rover.teleport(course.start.x, course.start.z, course.start.heading);
    ctx.rover.refillBoost();
    hold(true);
    mode = 'countdown';
    played = 0;
    cursor = 0;
    playhead = 0;
    lostFor = 0;
    lostShown = -1;
    hinted = -1;
    landed = false;
    reseat = false;
    for (let i = 0; i < total; i++) {
      done[i] = 'waiting';
      heard[i] = false;
    }
    look.rest();
    look.arm();
    pad.setListed(false);
    ctx.activities.setStatus('Wait for the light, then stay with it');
  };

  /**
   * The needle skipped: the rover fell into a gap and the world put it back where it last
   * stood, at rest, often a few metres short of the very edge it went over, with the music
   * long gone. Like a needle lifted and put down again, it is set back in the groove a little
   * ahead of the playhead, where it can get under way as the light comes up behind it; never
   * where there is no run-up left to a hop (then just beyond that gap).
   */
  const setBack = (): void => {
    let s = Math.min(course.length - 6, playhead + SET_AHEAD);
    for (const hop of course.hops) {
      if (s > hop.takeoff.s - RUN_UP_ROOM && s < hop.landing.s + 3) s = hop.landing.s + 3;
    }
    const i = Math.min(course.points.length - 3, Math.round(s / spacing));
    const a = course.points[i];
    const b = course.points[i + 2];
    ctx.rover.teleport(a.x, a.z, Math.atan2(-(b.x - a.x), -(b.z - a.z)));
    ctx.rover.refillBoost();
    landed = false;
    ctx.activities.setStatus('The needle is back in the groove: go as the light reaches you');
  };

  const set = (index: number, state: NoteState): void => {
    if (done[index] === state) return;
    done[index] = state;
    look.setNote(index, state);
  };

  const play = (index: number): void => {
    const bead = beads[index];
    heard[index] = true;
    played++;
    set(index, 'played');
    if (bead.kind === 'bass') ctx.audio?.tone(bead.degree, { voice: 'bass', volume: 0.95, duration: 2.2 });
    else ctx.audio?.tone(bead.degree, { voice: 'chime', volume: 0.8, duration: 1.5 });
    ctx.activities.setScore(played);
    if (lostFor <= 0) ctx.activities.setStatus(statusAt[played]);
  };

  const pad = props.beacon(
    {
      id: 'saturn-record-start',
      position: new THREE.Vector3(course.start.x, 0, course.start.z),
      radius: 3.6,
      prompt: 'Play the ring',
      card,
      onActivate: startRun,
    },
    { color: accent, radius: 2 },
  );

  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== RECORD_ID) return;
      hold(false);
      if (mode === 'countdown') mode = 'playing';
      ctx.activities.setStatus(statusAt[0]);
    }),
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== RECORD_ID) return;
      endRun();
      card.facts = factsFor();
      offerAgain('Play again');
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== RECORD_ID) return;
      endRun();
      card.facts = factsFor();
      // Wherever the run was stopped, the next one is a key press away (unless the rover has left).
      if (!restart && !LEAVING.includes(reason)) offerAgain('Try again');
    }),
    ctx.events.on('activity:records', () => {
      card.facts = factsFor();
    }),
    ctx.events.on('rover:respawn', ({ cause }) => {
      // Back on the raft's spawn (the reset key, or a recall that found nowhere better): that
      // run is over. A fall that ends where the rover last stood is not the end.
      if (mode === 'idle' || ctx.worlds.current.id !== 'saturn') return;
      const at = ctx.rover.body.translation();
      if (Math.hypot(at.x - zone.spawn.x, at.z - zone.spawn.z) < 3) ctx.activities.cancel(cause === 'reset' ? 'Rover reset' : 'Rover recalled');
      else if (mode === 'playing') reseat = true;
    }),
    ctx.events.on('rover:land', () => {
      if (mode === 'playing') landed = true;
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', dropAgain),
  ];

  const REACH2 = REACH * REACH;
  const LANDING2 = LANDING * LANDING;

  const debug: RecordDebug = {
    get mode() {
      return mode;
    },
    get played() {
      return played;
    },
    total,
    get playhead() {
      return playhead;
    },
    get again() {
      return againFor;
    },
    notes: heard,
    start: startRun,
  };

  return {
    debug,

    fixedUpdate(dt) {
      if (mode === 'idle') return;
      const run = ctx.activities.current;
      if (!run || run.def.id !== RECORD_ID) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      if (run.phase !== 'running') return;
      if (ctx.state.cinematic || ctx.flight?.busy) {
        ctx.activities.cancel('Boarded the rocket');
        return;
      }
      if (mode === 'countdown') {
        mode = 'playing';
        hold(false);
      }

      playhead = playheadAt(run.time);
      if (reseat) {
        reseat = false;
        setBack();
        return;
      }
      const p = ctx.rover.position;

      // The notes the playhead has left behind are settled; those it is near are live.
      while (cursor < total && beads[cursor].s < playhead - LIVE.after) {
        if (done[cursor] !== 'played') set(cursor, 'missed');
        cursor++;
      }
      for (let i = cursor; i < total; i++) {
        const bead = beads[i];
        const ahead = bead.s - playhead;
        if (ahead > COMING) break;
        if (done[i] === 'played') continue;
        if (ahead > LIVE.before) {
          set(i, 'coming');
          continue;
        }
        set(i, 'live');
        const dx = p.x - bead.x;
        const dz = p.z - bead.z;
        const d2 = dx * dx + dz * dz;
        if (bead.kind === 'bass') {
          if (landed && d2 < LANDING2) play(i);
        } else if (d2 < REACH2 && p.y > -1) play(i); // not from under the band: a fallen rover passes beneath
      }
      landed = false;

      // A word before each hop, while the bar is a few seconds off.
      for (let h = 0; h < course.hops.length; h++) {
        const to = course.hops[h].takeoff.s - playhead;
        if (h > hinted && to < 45 && to > 0) {
          hinted = h;
          if (lostFor <= 0) ctx.activities.setStatus(HINT_HOP[h]);
        }
      }

      // The needle has left the groove.
      const at = Math.min(course.points.length - 1, Math.max(0, Math.round(playhead / spacing)));
      const head = course.points[at];
      if (Math.hypot(p.x - head.x, p.z - head.z) > LOST.metres) {
        lostFor += dt;
        if (lostFor > LOST.seconds) {
          // The song goes on without the needle: what was played so far is the score.
          if (played === 0) ctx.activities.cancel('The needle left the groove');
          else ctx.activities.finish(played);
          return;
        }
        const left = Math.ceil(LOST.seconds - lostFor);
        if (left !== lostShown) {
          lostShown = left;
          ctx.activities.setStatus(lostAt[left]);
        }
      } else if (lostFor > 0) {
        lostFor = 0;
        lostShown = -1;
        ctx.activities.setStatus(statusAt[played]);
      }

      // The double bar, and a moment for the last note to ring.
      if (run.time >= SONG_SECONDS + LIVE.after / 15) {
        if (played === 0) ctx.activities.cancel('Not a note was played');
        else ctx.activities.finish(played);
      }
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      if (mode !== 'idle' && playhead >= 0) look.setPlayhead(playhead);
      look.update(dt, elapsed);
      if (offered) {
        againFor -= dt;
        if (againFor <= 0 || ctx.worlds.current.id !== 'saturn') dropAgain();
        else if (elsewhere()) list(false);
        else {
          again.position.copy(ctx.rover.position);
          list(true);
        }
      }
    },

    dispose() {
      if (mode !== 'idle') ctx.activities.cancel('The ring fell silent');
      hold(false);
      dropAgain();
      for (const off of offs) off();
      props.dispose();
      look.dispose();
    },
  };
}

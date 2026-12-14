/**
 * GHOSTS: the visitor's best run of a race, kept in the browser and driven again beside them.
 *
 * WHAT. One game-level system. It follows the activities service ('activity:*' and
 * `ctx.activities.current`), records every run of an activity whose DATA says `ghost`
 * (`ActivityDef.ghost`, src/contract/ghost.ts), keeps the best one per activity and replays
 * it as the rover's own translucent copy: standing on its mark through the countdown, away
 * with the visitor on GO, and never in the way (ghosts/replay.ts). Which activities have one
 * is read from `ALL_ACTIVITIES` by id, never from `run.def`: the Moon's and Mars's places
 * still register definition objects of their own, which carry no `ghost`.
 *
 * WHY ONE SYSTEM. The circuit and the canyon each brought a recorder, a store and a ghost of
 * their own, and they keep them: they work, and moving them blind would risk both. Six more
 * races wanted the same, and six more copies was not the answer. The two old ghosts obey the
 * same switch through one line each (`ghostsShown`, ghosts/store.ts).
 *
 * HOW A RUN BECOMES THE GHOST.
 *  - RECORDED in `fixedUpdate`, after the rover's own: the body's pose as it stands, keyed to
 *    the run's clock (ghosts/recorder.ts). This system is installed after the rover and the
 *    activities service is the first of all, so the pose read here is the pose AT the clock.
 *  - KEPT on 'activity:finish' when the result is a new best (`improved`), or no ghost is kept,
 *    or it beats the kept ghost's own result; an equal result keeps the older. A best run too
 *    long to record (over 300 s) leaves none, and the older ghost goes: it is no longer the
 *    best run.
 *  - STORED after the frame (ghosts/store.ts, ghosts/codec.ts), and read back when its place
 *    is entered or its first countdown begins.
 *  - DROPPED, key and all, never with a throw: whatever the codec refuses; a ghost whose
 *    first pose is over 15 m from where the next run's clock starts (the start was moved);
 *    a ghost whose activity holds no result (and every one of them when the records are
 *    cleared); a carry round the world ('rover:shift', `by: 'edge'`), which drops the recording.
 *
 * WHEN THE GHOST IS BUILT. Nothing is built at start for a world that is not shown: the one
 * ghost object is made at boot only if the index keeps a ghost of an activity on the world
 * shown at boot; otherwise on 'world:change' to a world that has one kept, or at the first
 * countdown of a ghosted activity. Hidden, it costs no draw call.
 *
 * WHAT IS SAID. Once per browser, when the first run is kept: "Your run is kept as a ghost.
 * Race it next time." Once per activity per visit, as its ghost takes its mark: "Ghost on the
 * course: your run of 14.20" (the result as the HUD writes it). Once a visit if the browser
 * has no room: "This browser's storage is full: the ghost lasts for this visit only." All
 * through 'ui:notice', which the interface also speaks. No word here is about the owner.
 *
 * THE SWITCH. "Ghost runs" in the pause menu sends 'ghost:show'; this system keeps the choice
 * and answers 'ghost:change' (once when built, and after every change). `?ghost=0` hides the
 * ghosts for one visit. Off means not drawn: runs are still recorded and kept.
 *
 * RULES KEPT. No cut-scene: the ghost is a thing on the course, the HUD is up and the rover is
 * the visitor's throughout. It has no body: it costs no speed and no impact. Hidden at once on
 * 'world:change', 'rover:travel' and a carry round the world, with the switch off, during a cinematic and
 * while the rover is stowed. Nothing is allocated in `update` or `fixedUpdate`, and neither
 * throws. Every device: there is nothing to press but the switch, which is a button. Reduced
 * motion: see ghosts/replay.ts. `dispose` writes what waits and removes the ghost.
 *
 * DEBUG (`window.__zemanister.systems.ghosts.debug`):
 *   ids                     the activities that have a ghost
 *   shown, show(on)         the switch; `show` sends 'ghost:show'
 *   storage                 'ok' | 'full' | 'blocked'
 *   reads                   times `ghostsShown` read storage: 1
 *   built, object           the ghost object exists; the object
 *   kept(id)                { value, samples, rate, seconds, course, chars } of the kept ghost,
 *                           read from storage if this visit has not yet; null if none
 *   chars                   characters held in storage: the index and every run
 *   recording               { id, samples, clock, overflow } while a run is recorded
 *   replay                  what is on the course (ghosts/replay.ts `ReplayView`), or null
 *   poseAt(id, t)           { position, quaternion } of the kept ghost at clock t
 *   plant(id, points, seconds, value?)
 *                           keep a ghost made by hand: `points` are [x, z] (at the rover's own
 *                           height) or [x, y, z], spread evenly over `seconds`, nose along the
 *                           way; worth `value` (default: `seconds`). False if it cannot be kept
 *   clear(id?)              forget one ghost or all: memory, key and index; storage is read
 *                           afresh the next time it is wanted
 *   flush()                 write what waits, now
 *   failWrites(count)       the next `count` writes are refused as a full store refuses them
 *   counts                  { recorded, kept, loaded, dropped, writes, failedWrites, passes,
 *                           notices }
 *   start(id)               start a run of a ghosted activity where the rover stands, with the
 *                           usual countdown (the place's own pad does more: it puts the rover
 *                           on its mark and holds it). False for an activity with no ghost, on
 *                           another world, or with the rover stowed
 */
import * as THREE from 'three';
import { ALL_ACTIVITIES, CONFIG, worldById, zoneById } from '../config';
import { GHOST } from '../contract/ghost';
import type { ActivityDef, ActivityRun, GameContext, RoverSystem, System, WorldId } from '../types';
import { formatResult, isBetter } from './activities';
import { STRIDE, decodeGhost, encodeGhost, type GhostRun } from './ghosts/codec';
import { GhostRecorder } from './ghosts/recorder';
import { GhostReplay, poseRun, type ReplayView } from './ghosts/replay';
import { ghostKept, ghostStore, ghostsShown, type GhostStorage } from './ghosts/store';

const KEPT_TEXT = 'Your run is kept as a ghost. Race it next time.';
const FULL_TEXT = "This browser's storage is full: the ghost lasts for this visit only.";

/** An activity that has a ghost, with what a kept run of it is measured against. */
interface Course {
  def: ActivityDef;
  /** Its course stamp (`ActivityDef.ghost.course`): a stored run of another stamp is dropped. */
  course: number;
  world: WorldId;
  /** The centre of its world: what a stored run counts its centimetres from. */
  cx: number;
  cz: number;
  /** The colour of its place: the ghost's. */
  color: string;
}

export interface GhostsDebug {
  readonly ids: readonly string[];
  readonly shown: boolean;
  show(on: boolean): void;
  readonly storage: GhostStorage;
  readonly reads: number;
  readonly built: boolean;
  readonly object: THREE.Object3D | null;
  kept(id: string): { value: number; samples: number; rate: number; seconds: number; course: number; chars: number } | null;
  readonly chars: number;
  readonly recording: { id: string; samples: number; clock: number; overflow: boolean } | null;
  readonly replay: ReplayView | null;
  poseAt(id: string, t: number): { position: [number, number, number]; quaternion: [number, number, number, number] } | null;
  plant(id: string, points: readonly (readonly number[])[], seconds: number, value?: number): boolean;
  clear(id?: string): void;
  flush(): void;
  failWrites(count: number): void;
  readonly counts: {
    recorded: number;
    kept: number;
    loaded: number;
    dropped: number;
    writes: number;
    failedWrites: number;
    passes: number;
    notices: number;
  };
  start(id: string): boolean;
}

export interface Ghosts extends System {
  readonly debug: GhostsDebug;
}

export function createGhosts(ctx: GameContext): Ghosts {
  const { events } = ctx;
  // Installed before this system; but a factory that failed leaves its slot empty, and then nothing is recorded or replayed.
  const rover = ctx.rover as RoverSystem | undefined;

  const courses = new Map<string, Course>();
  for (const def of ALL_ACTIVITIES) {
    const course = def.ghost?.course;
    // (src/worlds/check.ts says so aloud where somebody is looking.)
    if (course === undefined || !Number.isInteger(course) || course < 1) continue;
    const zone = zoneById(def.zone);
    const [cx, cz] = worldById(zone.world).center;
    courses.set(def.id, { def, course, world: zone.world, cx, cz, color: zone.color });
  }
  const ids: readonly string[] = [...courses.keys()];

  /** The ghosts in hand, by activity id, and the ids whose stored run has been asked for this visit. */
  const runs = new Map<string, GhostRun>();
  const read = new Set<string>();
  /** Activities whose ghost has been announced on its course this visit. */
  const told = new Set<string>();
  const recorder = new GhostRecorder();
  const replay = new GhostReplay(ctx);

  /** The run being followed (of an activity that has a ghost), its course, and whether it is past GO. */
  let tracked: Readonly<ActivityRun> | null = null;
  let course: Course | null = null;
  let recording = false;
  /** The start of this run has been held against the kept ghost's. */
  let judged = false;

  const counts = { recorded: 0, kept: 0, loaded: 0, dropped: 0, notices: 0 };
  /** The body's pose, read in place. */
  const at = { x: 0, y: 0, z: 0 };
  const turn = { x: 0, y: 0, z: 0, w: 1 };
  /** `poseAt`'s answer before it is copied out. */
  const posed = new THREE.Vector3();
  const turned = new THREE.Quaternion();

  const say = (text: string): void => {
    counts.notices++;
    events.emit('ui:notice', { text });
  };

  /** Forget an activity's ghost: in hand, in storage and in the index. */
  const drop = (spec: Course): void => {
    const id = spec.def.id;
    const held = runs.delete(id);
    const stored = ghostStore.drop(id);
    read.add(id);
    if (held || stored) counts.dropped++;
    if (replay.showing === id) replay.stop();
  };

  /** An activity's ghost: the one in hand, or what storage holds, read once a visit. Null if none is usable. */
  const load = (spec: Course): GhostRun | null => {
    const id = spec.def.id;
    const held = runs.get(id);
    if (held) return held;
    if (read.has(id)) return null;
    read.add(id);
    const raw = ghostStore.read(id);
    const run = raw === null ? null : decodeGhost(raw, spec.course, spec.cx, spec.cz);
    // A ghost with no result behind it: the records were cleared where this system did not hear it.
    if (!run || ctx.activities.record(id).best === null) {
      if (raw !== null || ghostKept(id) !== null) {
        ghostStore.drop(id);
        counts.dropped++;
      }
      return null;
    }
    runs.set(id, run);
    counts.loaded++;
    ghostStore.note(id, run.value);
    return run;
  };

  const keep = (spec: Course, run: GhostRun): void => {
    const id = spec.def.id;
    runs.set(id, run);
    read.add(id);
    counts.kept++;
    ghostStore.write(id, run.value, () => encodeGhost(run, spec.cx, spec.cz));
  };

  /** The index keeps a ghost of some activity on this world. */
  const keptOn = (world: WorldId): boolean => {
    for (const spec of courses.values()) if (spec.world === world && ghostKept(spec.def.id) !== null) return true;
    return false;
  };

  const untrack = (): void => {
    tracked = null;
    course = null;
    recording = false;
    recorder.drop();
  };

  const flush = (): void => ghostStore.flush();

  const offs = [
    // Every start comes through here first, with a countdown or without (the service sends count 0 before 'activity:start').
    events.on('activity:countdown', ({ id }) => {
      const run = ctx.activities.current;
      if (!run || run === tracked) return;
      untrack();
      const spec = courses.get(id);
      if (!spec || run.def.id !== id || !rover) return;
      tracked = run;
      course = spec;
      judged = false;
      recorder.begin();
      const kept = load(spec);
      // Built now if it never was: by the next run there is a ghost, and its program is linked.
      if (!replay.build() || !kept) return;
      replay.place(id, kept, spec.color, spec.world);
      if (!ghostsShown() || told.has(id)) return;
      told.add(id);
      say(`Ghost on the course: your run of ${formatResult(spec.def, kept.value)}`);
    }),
    events.on('activity:start', ({ id }) => {
      if (!tracked || tracked.def.id !== id || ctx.activities.current !== tracked) return;
      recorder.begin();
      recording = true;
      if (replay.showing === id) replay.go();
    }),
    events.on('activity:finish', (outcome) => {
      const run = tracked;
      const spec = course;
      const recorded = recording;
      if (!run || !spec || spec.def.id !== outcome.id) return;
      // The step that ended it has not been sampled: the pose now is the run's last.
      if (recorded && rover) {
        const p = rover.body.translation(at);
        const q = rover.body.rotation(turn);
        recorder.step(run.time, CONFIG.physics.fixedDt, p.x, p.y, p.z, q.x, q.y, q.z, q.w);
      }
      const result = recorded ? recorder.toRun(outcome.value, spec.course) : null;
      untrack();
      if (replay.showing === outcome.id) replay.leave();
      if (!recorded) return;
      counts.recorded++;
      const kept = load(spec);
      if (!(outcome.improved || !kept || isBetter(spec.def, outcome.value, kept.value))) return;
      if (!result) {
        // Too long to record: it leaves no ghost, and the older one is no longer the best run.
        if (kept) drop(spec);
        return;
      }
      keep(spec, result);
      if (ghostStore.met) return;
      ghostStore.setMet();
      say(KEPT_TEXT);
    }),
    events.on('activity:cancel', ({ id }) => {
      if (!tracked || tracked.def.id !== id) return;
      untrack();
      if (replay.showing === id) replay.leave();
    }),
    events.on('activity:records', () => {
      for (const spec of courses.values()) if (ctx.activities.record(spec.def.id).best === null) drop(spec);
    }),
    events.on('zone:enter', ({ id }) => {
      for (const spec of courses.values()) if (spec.def.zone === id) load(spec);
    }),
    events.on('world:change', ({ to }) => {
      replay.stop();
      if (keptOn(to)) replay.build();
    }),
    events.on('rover:travel', () => replay.stop()),
    // Carried round the world: half a world from the course, with a run that has just ended.
    // (A lift under the wheels, or a ship moved with the rover in it, is no carry round the world: the recording goes on.)
    events.on('rover:shift', ({ by }) => {
      if (by !== 'edge') return;
      replay.stop();
      recording = false;
      recorder.drop();
    }),
    events.on('ghost:show', ({ shown }) => {
      if (shown === ghostsShown()) return;
      ghostStore.setShown(shown);
      // Thrown in the pause menu, where no frame is stepped: gone at once, back with the next frame.
      if (!shown) replay.hide();
      events.emit('ghost:change', { shown });
    }),
  ];
  window.addEventListener('pagehide', flush);
  ghostStore.onFull(() => say(FULL_TEXT));

  if (rover && keptOn(ctx.worlds.shown ?? ctx.worlds.current.id)) replay.build();
  // The switch in the pause menu shows what this says: once now, and after every change.
  events.emit('ghost:change', { shown: ghostsShown() });

  const debug: GhostsDebug = {
    ids,
    get shown() {
      return ghostsShown();
    },
    show(on) {
      events.emit('ghost:show', { shown: on });
    },
    get storage() {
      return ghostStore.storage;
    },
    get reads() {
      return ghostStore.reads;
    },
    get built() {
      return replay.built;
    },
    get object() {
      return replay.object;
    },
    kept(id) {
      const spec = courses.get(id);
      const run = spec ? load(spec) : null;
      if (!run) return null;
      return { value: run.value, samples: run.count, rate: run.rate, seconds: (run.count - 1) / run.rate, course: run.course, chars: ghostStore.size(id) };
    },
    get chars() {
      return ghostStore.chars;
    },
    get recording() {
      return tracked && recording ? { id: tracked.def.id, samples: recorder.samples, clock: recorder.time, overflow: recorder.overflow } : null;
    },
    get replay() {
      return replay.describe();
    },
    poseAt(id, t) {
      const spec = courses.get(id);
      const run = spec ? load(spec) : null;
      if (!run) return null;
      poseRun(run, t, posed, turned);
      return { position: [posed.x, posed.y, posed.z], quaternion: [turned.x, turned.y, turned.z, turned.w] };
    },
    plant(id, points, seconds, value) {
      const spec = courses.get(id);
      if (!spec || !rover || points.length === 0 || !(seconds > 0 && seconds <= GHOST.seconds)) return false;
      const whole = Math.max(2, Math.round(seconds * GHOST.rate) + 1);
      const skip = Math.ceil(whole / GHOST.stored);
      const count = Math.floor((whole - 1) / skip) + 1;
      const data = new Float32Array(count * STRIDE);
      const level = rover.position.y;
      let heading = rover.heading;
      for (let i = 0; i < count; i++) {
        const u = (i / (count - 1)) * (points.length - 1);
        const a = Math.min(points.length - 1, Math.floor(u));
        const from = points[a];
        const to = points[Math.min(points.length - 1, a + 1)];
        const t = u - a;
        const k = i * STRIDE;
        data[k] = from[0] + (to[0] - from[0]) * t;
        data[k + 1] = from.length > 2 && to.length > 2 ? from[1] + (to[1] - from[1]) * t : level;
        const fz = from[from.length > 2 ? 2 : 1];
        data[k + 2] = fz + (to[to.length > 2 ? 2 : 1] - fz) * t;
      }
      for (let i = 0; i < count; i++) {
        // Nose along the way to the next point; where it stands still, as it last was.
        const k = i * STRIDE;
        const n = Math.min(count - 1, i + 1) * STRIDE;
        const dx = data[n] - data[k];
        const dz = data[n + 2] - data[k + 2];
        if (Math.hypot(dx, dz) > 1e-3) heading = Math.atan2(-dx, -dz);
        data[k + 4] = Math.sin(heading / 2);
        data[k + 6] = Math.cos(heading / 2);
      }
      for (let i = 0; i < data.length; i++) if (!Number.isFinite(data[i])) return false;
      const worth = value ?? seconds;
      const run: GhostRun = { value: worth, course: spec.course, rate: GHOST.rate / skip, count, data };
      // As a finished run's is kept: it must fit the format it will be stored in.
      if (!Number.isFinite(worth) || encodeGhost(run, spec.cx, spec.cz) === null) return false;
      if (replay.showing === id) replay.stop();
      keep(spec, run);
      return true;
    },
    clear(id) {
      for (const spec of courses.values()) {
        if (id !== undefined && spec.def.id !== id) continue;
        drop(spec);
        read.delete(spec.def.id);
      }
    },
    flush,
    failWrites(count) {
      ghostStore.failWrites(count);
    },
    get counts() {
      return { ...counts, writes: ghostStore.writes, failedWrites: ghostStore.failedWrites, passes: replay.passes };
    },
    start(id) {
      const spec = courses.get(id);
      if (!spec || !rover || rover.stowed || ctx.worlds.current.id !== spec.world) return false;
      ctx.activities.start(id);
      return ctx.activities.current?.def.id === id;
    },
  };

  return {
    debug,

    fixedUpdate(dt) {
      const run = tracked;
      if (!run || !course || !recording || !rover) return;
      if (ctx.activities.current !== run || run.phase !== 'running') return;
      const p = rover.body.translation(at);
      const q = rover.body.rotation(turn);
      recorder.step(run.time, dt, p.x, p.y, p.z, q.x, q.y, q.z, q.w);
      if (judged || run.time < dt) return;
      // The clock has left its start: a kept ghost that began somewhere else is of another course.
      judged = true;
      const kept = runs.get(course.def.id);
      if (kept && recorder.startTo(kept.data[0], kept.data[1], kept.data[2]) > GHOST.startSlack) drop(course);
    },

    update(dt) {
      // Just built: drawn tiny beside the rover for a few frames, so that its program is linked before its first run.
      if (replay.warm()) return;
      const run = tracked;
      const clock = run && ctx.activities.current === run && run.phase === 'running' ? run.time : null;
      replay.update(dt, clock, ghostsShown() && !ctx.state.cinematic && rover?.stowed !== true);
    },

    dispose() {
      for (const off of offs) off();
      window.removeEventListener('pagehide', flush);
      ghostStore.onFull(null);
      ghostStore.flush();
      untrack();
      replay.dispose();
    },
  };
}

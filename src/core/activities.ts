/**
 * Timed and scored challenges ("activities").
 *
 * One small service: the places register their challenges and start / finish runs on it, it
 * keeps the clock, the countdown and the personal bests (in localStorage), and it announces
 * everything through `activity:*` events. The HUD draws from those events and from `current`;
 * the audio plays from them. Nothing here touches the DOM or the scene.
 */
import { EDGE } from '../contract/edge';
import { edge } from './edge';
import type { EventBus } from './events';
import type {
  ActivitiesApi,
  ActivityDef,
  ActivityRecord,
  ActivityResult,
  ActivityRun,
  GameEvents,
  Medal,
  System,
} from '../types';

const STORAGE_KEY = 'zemanister.records.v1';
const DEFAULT_COUNTDOWN = 3;
const MEDALS: readonly Medal[] = ['gold', 'silver', 'bronze'];
/** Reason given when `start` replaces a run in progress (the cancel event also says `restart: true`). */
export const RESTARTED = 'Restarted';

interface Stored {
  best: number | null;
  last: number | null;
  plays: number;
}

const EMPTY: Readonly<ActivityRecord> = Object.freeze({ best: null, last: null, plays: 0, medal: null });

function readStore(): Record<string, Stored> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, Stored> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const { best, last, plays } = value as Partial<Stored>;
      out[id] = {
        best: typeof best === 'number' && Number.isFinite(best) ? best : null,
        last: typeof last === 'number' && Number.isFinite(last) ? last : null,
        plays: typeof plays === 'number' && Number.isFinite(plays) ? Math.max(0, Math.floor(plays)) : 0,
      };
    }
    return out;
  } catch {
    // Private browsing, a full disk, corrupt JSON: play on without stored records.
    return {};
  }
}

function writeStore(store: Record<string, Stored>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* see readStore */
  }
}

/** Is result `a` better than result `b` for this kind of activity? */
export function isBetter(def: ActivityDef, a: number, b: number): boolean {
  return def.kind === 'time' ? a < b : a > b;
}

export function medalFor(def: ActivityDef, value: number | null): Medal | null {
  if (value === null || !def.medals) return null;
  for (let i = 0; i < MEDALS.length; i++) {
    const mark = def.medals[i];
    if (value === mark || isBetter(def, value, mark)) return MEDALS[i];
  }
  return null;
}

/** "1:07.42" for times, "7 goals" or "21.6 m" for scores. Shared by the HUD, the records list and in-world boards. */
export function formatResult(def: ActivityDef, value: number): string {
  if (def.kind === 'score') {
    const decimals = Math.max(0, Math.floor(def.decimals ?? 0));
    const text = value.toFixed(decimals);
    const unit = Number(text) === 1 ? (def.unitOne ?? def.unit) : def.unit;
    return unit ? `${text} ${unit}` : text;
  }
  // Round before splitting so a finish at 59.995 carries into the next minute.
  const hundredths = Math.round(Math.max(0, value) * 100);
  const minutes = Math.floor(hundredths / 6000);
  const seconds = ((hundredths % 6000) / 100).toFixed(2);
  return minutes > 0 ? `${minutes}:${seconds.padStart(5, '0')}` : seconds;
}

export type ActivitiesSystem = System & ActivitiesApi;

export function createActivities(events: EventBus<GameEvents>): ActivitiesSystem {
  const defs: ActivityDef[] = [];
  const byId = new Map<string, ActivityDef>();
  let store = readStore();
  let current: ActivityRun | null = null;
  /** Last whole second announced during the countdown. */
  let announced = 0;

  function need(id: string): ActivityDef {
    const def = byId.get(id);
    if (!def) throw new Error(`Unknown activity: ${id}`);
    return def;
  }

  function begin(run: ActivityRun): void {
    run.phase = 'running';
    run.countdown = 0;
    run.time = 0;
    events.emit('activity:countdown', { id: run.def.id, count: 0 });
    events.emit('activity:start', { id: run.def.id });
  }

  function end(reason: string, restart: boolean): void {
    if (!current) return;
    const id = current.def.id;
    current = null;
    events.emit('activity:cancel', { id, reason, restart });
  }

  function cancel(reason = ''): void {
    end(reason, false);
  }

  const api: ActivitiesSystem = {
    register(def) {
      const existing = byId.get(def.id);
      if (existing) defs.splice(defs.indexOf(existing), 1, def);
      else defs.push(def);
      byId.set(def.id, def);
    },
    get defs() {
      return defs;
    },
    record(id) {
      const def = byId.get(id);
      const stored = store[id];
      if (!stored) return EMPTY;
      return { ...stored, medal: def ? medalFor(def, stored.best) : null };
    },
    get current() {
      return current;
    },
    start(id, opts) {
      const def = need(id);
      if (current) end(RESTARTED, true);
      const countdown = Math.max(0, opts?.countdown ?? DEFAULT_COUNTDOWN);
      current = { def, phase: 'countdown', countdown, time: 0, score: 0, status: '' };
      announced = Math.ceil(countdown);
      if (countdown <= 0) begin(current);
      else events.emit('activity:countdown', { id, count: announced });
    },
    setStatus(text) {
      if (current) current.status = text;
    },
    setScore(score) {
      if (current) current.score = score;
    },
    addTime(seconds) {
      if (current && current.phase === 'running') current.time = Math.max(0, current.time + seconds);
    },
    split(label, delta) {
      if (!current || current.phase !== 'running') return;
      events.emit('activity:split', { id: current.def.id, label, time: current.time, delta: delta ?? null });
    },
    finish(value) {
      const run = current;
      if (!run || run.phase !== 'running') return null;
      current = null;
      const def = run.def;
      const result = value ?? (def.kind === 'time' ? run.time : run.score);
      const before = store[def.id] ?? { best: null, last: null, plays: 0 };
      const improved = before.best === null || isBetter(def, result, before.best);
      store[def.id] = { best: improved ? result : before.best, last: result, plays: before.plays + 1 };
      writeStore(store);
      const outcome: ActivityResult = {
        id: def.id,
        value: result,
        previous: before.best,
        improved,
        medal: medalFor(def, result),
      };
      events.emit('activity:finish', outcome);
      return outcome;
    },
    cancel,
    report(id, value) {
      // Kept exactly as `finish` keeps a run's result, and announced to nobody (see ActivitiesApi).
      const def = need(id);
      const before = store[id] ?? { best: null, last: null, plays: 0 };
      const improved = before.best === null || isBetter(def, value, before.best);
      store[id] = { best: improved ? value : before.best, last: value, plays: before.plays + 1 };
      writeStore(store);
      return { id, value, previous: before.best, improved, medal: medalFor(def, value) };
    },
    clearRecords() {
      store = {};
      writeStore(store);
      events.emit('activity:records');
    },
    fixedUpdate(dt) {
      const run = current;
      if (!run) return;
      if (run.phase === 'running') {
        // Out over the horizon of a world that ends in its own curve, a run ends where the
        // plain has sunk behind the rover, well short of where it is carried round: the line
        // that says so is then not timed to the carry, which nothing may mark. Only while
        // running: `edge` is last frame's, and a run started again from out there is counting
        // down on its mark by now.
        if (edge.past > EDGE.ramp) {
          cancel('Left the area');
          return;
        }
        run.time += dt;
        return;
      }
      run.countdown -= dt;
      if (run.countdown <= 0) {
        begin(run);
        return;
      }
      const whole = Math.ceil(run.countdown);
      if (whole !== announced) {
        announced = whole;
        events.emit('activity:countdown', { id: run.def.id, count: whole });
      }
    },
  };

  // Every activity belongs to a place: driving (or being carried) out of it abandons the run.
  events.on('zone:leave', ({ id }) => {
    if (current && current.def.zone === id && !current.def.roaming) cancel('Left the area');
  });
  // Fast travel ends a run too, even to the place it belongs to: that never changes the zone.
  events.on('rover:travel', () => {
    if (current) cancel('Fast travel');
  });
  // So does leaving for another world, however the rover got there.
  events.on('world:change', () => {
    if (current) cancel('Left for another world');
  });
  // And being carried round a world that ends in its own curve (src/contract/edge.ts): the
  // rover drove over the horizon and is half a world from where it was, with its speed. A run
  // that roams must not gain that (the dawn of Mercury is led by a bearing, which turns half
  // round; a sample run would cross the dune sea in 50 m). A run on its way out there has
  // already ended, 15 m past the radius (see `fixedUpdate`); this is the net under that.
  // Only that carry (`by: 'edge'`): the same event comes from a lift's platform under the
  // wheels, sixty times a second, and from a ship put somewhere else with the rover inside
  // (`by: 'carry'`, RoverApi.shift), and neither takes the rover out of anything.
  events.on('rover:shift', ({ by }) => {
    if (by === 'edge' && current) cancel('Left the area');
  });

  return api;
}

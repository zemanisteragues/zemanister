/**
 * HIGH TABLE and its leap: a 15 m mesa with one way up and one fast way down.
 *
 *   the foot     the start pad on the disc, the arch that names the place, lights up the ramp
 *   the top      a refill gate for the boost, a painted run-up, hop marks, and the sheer north lip;
 *                on the south-west corner a lookout with a rail and a scope
 *   the strip    below the lip: a line every five metres, lamps down both sides, a mark where
 *                the last leap came down and one at the best, a sand trap that stops a rover
 *                still rolling, and a board across the far end
 *   the way back cones and chevrons round the west side of the mesa to the foot
 *
 * BIG AIR ('mesa.leap'). The start pad puts the rover on its mark with a full boost and counts
 * down. The run is up the ramp, across the top and off the lip; the score is how far north of
 * the lip line (z = -85.94) the rover is when its first wheel touches the ground, to a tenth of
 * a metre, provided it comes down within the strip's width.
 *
 * Measured with the rover as tuned for Mars (14 m/s flat out, 21.9 with boost, hop apex 1.5 m):
 *   flat out, no boost                      13.9 m/s at the lip   22.2 m
 *   no boost, hop at the lip                13.9 m/s              29.7 m
 *   boost from the gate                     21.9 m/s              35.0 m   (34.3 m boosting 26 m late)
 *   boost, hop 16 m early / 10 m early      21.5 / 21.7 m/s       31.7 / 38.1 m
 *   boost, hop 8 m early                    21.7 m/s              39.9 m
 *   boost, hop 6 m early (the first mark)   21.8 m/s              41.8 to 42.1 m
 *   boost, hop on the lip                   21.9 m/s              46.9 to 47.3 m
 *   boost, hop as late as it still fires    21.9 m/s              49.1 to 49.4 m   (2.5 m past the lip line)
 * A hop too early costs air: the rover is back on its wheels before the lip, or crosses it
 * already falling. Boost held all the way from the start runs dry on the ramp: hence the gate.
 * Its refill re-arms the reserve, so a boost key that is still held comes back on there by
 * itself (35.3 m, as for boost from the gate).
 * So the medals: bronze 20 m for any clean leap flat out, silver 32 m for a boosted one, gold
 * 40 m for boost and a hop anywhere from the first painted mark to the lip (half a second at
 * that speed). The longest leap lands 49.4 m out: 3 m short of the sand trap, 14.7 m short of
 * the end of the level strip and 22.7 m short of the rim wall.
 *
 * There is no kicker at the lip, by measurement. A hop sets the rover's upward speed outright,
 * so a kicker adds nothing to a hopped leap and only lifts the plain ones towards it: it would
 * take the skill out of gold and bring every landing nearer the wall.
 */
import * as THREE from 'three';
import { MARS_ZONES, PALETTE } from '../../config';
import { formatResult } from '../../core/activities';
import { createPropSet, headingTo } from '../props';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable, Medal, RoverSystem, SfxName, System } from '../../types';
import { makeLeapBoard, type LeapBoardData } from './mesa/board';
import { buildDressing } from './mesa/dressing';
import { GATE, LEAP_ID, LIP_Z, LOOKOUT, MESA_X, MESA_Z, RAMP_FOOT_Z, RAMP_HEAD_Z, START, STRIP, TOP_Y, TRAP, X0, ZONE, stripZ } from './mesa/layout';
import { makeMarkers, type Mark } from './mesa/markers';

/** [gold, silver, bronze], metres: see the measurements above. */
const MEDALS: readonly [number, number, number] = [40, 32, 20];
const STORAGE_KEY = 'zemanister.mesa.v1';

/** The run is abandoned when the rover has stood still this long, or has taken this long over it. Seconds. */
const STILL_LIMIT = 6;
const RUN_LIMIT = 75;
/** A rover this far below the runway beside it has left the course. Metres. */
const FALL = 2.2;
/** Chassis height above the ground on its wheels (for "is it back down"). */
const RIDE = 0.87;
/** "Again", where a run ended: how long it is offered and how near the rover has to be. */
const AGAIN = { seconds: 45, radius: 4.5 } as const;
/**
 * The sand trap's drag on a rover rolling north through it, per second: it grows with the
 * metres already ploughed, so the rover is taken in gently and stopped firmly. Without it a
 * rover that lands a boosted leap and is left to roll reaches the board and the rim wall behind
 * it, beyond the drivable radius. Measured with nobody on the controls: after the longest leap
 * it comes in at 17.4 m/s and is at rest 7.4 m in; after a plain boosted leap, 14.8 m/s and
 * 6.4 m; both 7 m and more short of the board. A leap without boost rolls out before the trap.
 */
const SAND = { base: 0.8, gain: 0.25, most: 3.6 } as const;
/** How long the gate's line stays in the status. Seconds. */
const GATE_HINT = 1.6;
/** How long the board shows the leap just made before it goes back to the record. Seconds. */
const NEWS_SECONDS = 9;

const SPEED_TEXT: readonly string[] = Array.from({ length: 141 }, (_, kmh) => `Speed ${kmh} km/h`);
const AIR_TEXT: readonly string[] = Array.from({ length: 100 }, (_, m) => `Airborne · ${m} m`);
const MEDAL_ORDER: readonly Medal[] = ['gold', 'silver', 'bronze'];

type Phase = 'idle' | 'countdown' | 'run' | 'air';
type Glow = 'idle' | 'ready' | 'chase' | 'off';

interface Stored {
  /** Scene x of where the best and the last leap came down; the distances are the activity's records. */
  bestX: number | null;
  lastX: number | null;
}

function readStored(): Stored {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      const { bestX, lastX } = parsed as Partial<Stored>;
      const valid = (x: unknown): number | null => (typeof x === 'number' && Math.abs(x - X0) <= STRIP.half ? x : null);
      return { bestX: valid(bestX), lastX: valid(lastX) };
    }
  } catch {
    // Storage blocked or corrupt: the marks are simply painted on the centre line.
  }
  return { bestX: null, lastX: null };
}

function writeStored(stored: Stored): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    /* see readStored */
  }
}

/** "south-west" and the like, for a direction on the ground. */
function compass(dx: number, dz: number): string {
  const names = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const bearing = Math.atan2(dx, -dz);
  return names[((Math.round(bearing / (Math.PI / 4)) % 8) + 8) % 8];
}

export function createMesa(ctx: GameContext): System {
  const color = ZONE.color;
  const still = ctx.reducedMotion;
  const props = createPropSet(ctx, 'mesa');
  const board = makeLeapBoard(color);
  const dressing = buildDressing(ctx, props, board);
  const lights = dressing.lights;
  const markers = makeMarkers((x, z) => ctx.terrain.heightAt(x, z));
  props.group.add(markers.object);

  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const play = (name: SfxName, opts?: { volume?: number; rate?: number }): void => {
    // The audio system is installed after the places, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };
  const notice = (text: string): void => ctx.events.emit('ui:notice', { text });

  /* ------------------------------------------------------------ records */

  const def: ActivityDef = { id: LEAP_ID, zone: 'mesa', title: 'Big air', kind: 'score', unit: 'm', decimals: 1, medals: MEDALS, roaming: true };
  ctx.activities.register(def);

  const stored = readStored();
  let news: LeapBoardData['news'] = null;
  let newsFor = 0;
  let boardDirty = true;

  const showRecords = (): void => {
    const record = ctx.activities.record(LEAP_ID);
    const held = record.medal ? MEDAL_ORDER.indexOf(record.medal) : MEDAL_ORDER.length;
    const next = held > 0 ? MEDAL_ORDER[held - 1] : null;
    board.show({
      best: record.best === null ? null : formatResult(def, record.best),
      last: record.last === null ? null : formatResult(def, record.last),
      medal: record.medal,
      target: next ? { medal: next, mark: formatResult(def, MEDALS[MEDAL_ORDER.indexOf(next)]) } : null,
      news,
    });
    const mark = (value: number | null, x: number | null): Mark | null =>
      value === null || value <= 0 ? null : { distance: value, x: x ?? X0, label: formatResult(def, value) };
    markers.show(mark(record.best, stored.bestX), mark(record.last, stored.lastX));
  };

  /* -------------------------------------------------------------- cards */

  const kicker = `${ZONE.name} · ${ZONE.subtitle}`;
  const leapFacts = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(LEAP_ID);
    return [
      { label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) },
      { label: 'Gold', value: formatResult(def, MEDALS[0]) },
      { label: 'Silver', value: formatResult(def, MEDALS[1]) },
      { label: 'Bronze', value: formatResult(def, MEDALS[2]) },
    ];
  };
  const leapCard: CardData = {
    kicker,
    title: def.title,
    body: 'Charge up the ramp, across the top and off the north lip. The gate on top refills the boost, and a hop on the yellow marks buys more air. The score is how far from the lip the rover comes down on the strip.',
    facts: leapFacts(),
    tags: ['Scored', 'Distance'],
    accent: color,
  };
  const viewFacts = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(LEAP_ID);
    return [
      { label: 'Height', value: `${TOP_Y} m` },
      { label: 'Best leap from here', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) },
    ];
  };
  /** The lookout's words. The ship is named only while one stands on Mars's pad: a rover that flew itself here before the lander was whole finds the pad empty. */
  const viewBody = (): string =>
    `The top of High Table is the highest ground a rover can drive to out here. ${ctx.flight?.at === 'mars' ? 'Touchdown Base and the ship stand' : 'Touchdown Base stands'} to the south-west, the Dune Sea lies due south, and Split Canyon cuts the plain to the north-west.`;
  const viewCard: CardData = {
    kicker: `${ZONE.name} · Lookout`,
    title: 'Mars from 15 metres up',
    body: viewBody(),
    facts: viewFacts(),
    tags: ['Viewpoint'],
    accent: PALETTE.accent2,
  };
  const refreshRecords = (): void => {
    leapCard.facts = leapFacts();
    viewCard.facts = viewFacts();
    boardDirty = true;
  };

  /* -------------------------------------------------------------- lights */

  const tint = new THREE.Color(color);
  const gateTint = new THREE.Color(PALETTE.accent2);
  const landTint = new THREE.Color(PALETTE.accent2);
  let glow: Glow = 'off';
  let gateGlow = 0;
  /** Seconds the strip's studs stay lit out to the last landing. */
  let stripLit = 0;

  const setRunway = (intensity: number): void => {
    for (const [left, right] of dressing.runway) {
      lights.set(left, tint, intensity);
      lights.set(right, tint, intensity);
    }
  };
  const setGlow = (next: Glow): void => {
    if (next === glow) return;
    glow = next;
    if (next === 'idle') setRunway(0.75);
    else if (next === 'ready' || next === 'chase') setRunway(1.7);
  };
  const setStrip = (reached: number): void => {
    for (const { distance, studs } of dressing.strip) {
      const lit = distance <= reached;
      lights.set(studs[0], lit ? landTint : tint, lit ? 2 : 0.75);
      lights.set(studs[1], lit ? landTint : tint, lit ? 2 : 0.75);
    }
  };
  const setGate = (level: number): void => {
    for (let i = 0; i < dressing.gate.length; i++) lights.set(dressing.gate[i], gateTint, 1.25 + 1.6 * level);
    dressing.curtain.opacity = 0.14 + 0.5 * level;
  };
  setGlow('idle');
  setStrip(0);
  setGate(0);
  lights.flush();

  /* ------------------------------------------------------------- the run */

  let phase: Phase = 'idle';
  let holding = false;
  const run = {
    /** Seconds since the start, and seconds the rover has stood still. */
    clock: 0,
    still: 0,
    /** Seconds in the air beyond the lip. */
    air: 0,
    /** What the status line last showed: whole km/h, whole metres. */
    kmh: -1,
    metres: -1,
    /** Seconds the gate's line stays in the status. */
    hint: 0,
    lipSpeed: 0,
  };
  /** Why the run in progress is about to be cancelled, when the reason is a foul of ours. */
  let foulReason: string | null = null;
  /** Where the leap that is about to be recorded came down. */
  let landedX = X0;
  /** The rover's z a step ago, for the gate. */
  let lastZ = Number.NaN;
  const sandDrag = { x: 0, y: 0, z: 0 };

  const hold = (on: boolean): void => {
    const rover = roverOf();
    if (!rover) return;
    if (on) {
      rover.setHeld(true);
      holding = true;
    } else if (holding) {
      rover.setHeld(false);
      holding = false;
    }
  };

  const restoreBreaks = (): void => {
    for (const handle of dressing.breaks) if (handle.broken) handle.restore();
  };

  /** A run of ours is over, however it ended. */
  const endRun = (): void => {
    if (phase === 'idle') return;
    phase = 'idle';
    hold(false);
    setGlow('idle');
  };

  /** Is the leap counting down already? Then pressing its start again changes nothing. */
  const counting = (): boolean => {
    const current = ctx.activities.current;
    return current !== null && current.def.id === LEAP_ID && current.phase === 'countdown';
  };

  const startLeap = (): void => {
    const rover = roverOf();
    if (!rover || counting()) return;
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(LEAP_ID);
    again.withdraw();
    restoreBreaks();
    rover.teleport(START.x, START.z, START.heading);
    rover.refillBoost();
    hold(true);
    phase = 'countdown';
    run.clock = run.still = run.air = run.hint = 0;
    run.kmh = run.metres = -1;
    foulReason = null;
    lastZ = Number.NaN;
    news = null;
    newsFor = 0;
    boardDirty = true;
    stripLit = 0;
    setStrip(0);
    setGlow('ready');
    ctx.activities.setStatus('Up the ramp, through the gate, off the lip');
  };

  const foul = (reason: string): void => {
    foulReason = reason;
    ctx.activities.cancel(reason);
  };

  /** The rover is down at (x, z): a leap if that is on the strip, a foul beside it. */
  const touchdown = (x: number, z: number): void => {
    if (phase !== 'air') return;
    if (Math.abs(x - X0) > STRIP.half) {
      foul('Landed wide of the strip');
      return;
    }
    const distance = Math.max(0, Math.round((LIP_Z - z) * 10) / 10);
    landedX = x;
    ctx.activities.setScore(distance);
    ctx.activities.finish(distance);
  };

  const passGate = (rover: RoverSystem): void => {
    rover.refillBoost();
    gateGlow = 1;
    play('collect', { rate: 1.2 });
    if (phase === 'run') {
      ctx.activities.setStatus('Boost refilled');
      run.hint = GATE_HINT;
      run.kmh = -1;
    }
  };

  /* --------------------------------------------------------------- again */

  /**
   * "Again", one key away from wherever a run ended: a prompt without a pad that rides along
   * with the rover, so it is there the moment the wheels are down and still there when the
   * rover has rolled to a stop. It goes when its time is up, and before that when the rover
   * nears a pad of ours, leaves the place or drives into another: riding with the rover it is
   * always the nearest prompt, and Split Canyon's start pad lies 70 m west of the strip.
   */
  const againItem: Interactable = { id: 'mesa-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Leap again', yields: true, onActivate: () => startLeap() };
  let againLeft = 0;
  const nearPad = (x: number, z: number): boolean => (x - START.x) ** 2 + (z - START.z) ** 2 < 49 || (x - LOOKOUT.x) ** 2 + (z - LOOKOUT.z) ** 2 < 49;
  const inPlace = (x: number, z: number): boolean =>
    Math.abs(x - X0) < 75 && z > stripZ(STRIP.last) - 25 && z < START.z + 30 && (ctx.state.zone === null || ctx.state.zone === ZONE.id);
  const again = {
    offer(): void {
      const rover = roverOf();
      if (!rover || ctx.worlds.current.id !== 'mars') return;
      const p = rover.position;
      if (!inPlace(p.x, p.z) || nearPad(p.x, p.z)) return;
      againItem.position.set(p.x, p.y, p.z);
      if (againLeft <= 0) ctx.interactions.add(againItem);
      againLeft = AGAIN.seconds;
    },
    withdraw(): void {
      if (againLeft <= 0) return;
      againLeft = 0;
      ctx.interactions.remove(againItem.id);
    },
    update(dt: number, rover: RoverSystem): void {
      if (againLeft <= 0) return;
      const p = rover.position;
      if (!inPlace(p.x, p.z) || nearPad(p.x, p.z)) {
        again.withdraw();
        return;
      }
      againItem.position.set(p.x, p.y, p.z);
      againLeft -= dt;
      // (Riding with the rover it is in focus all the while: waiting for it to lose the focus would keep it for good.)
      if (againLeft <= 0) ctx.interactions.remove(againItem.id);
    },
  };

  /* ------------------------------------------------------------- lookout */

  const sights = [
    ...MARS_ZONES.filter((zone) => zone.id !== 'mesa').map((zone) => ({ name: zone.name, x: zone.center[0], z: zone.center[1] })),
    { name: 'The landing strip', x: X0, z: stripZ(30) },
  ];
  let sight = -1;
  let scopeYaw = headingTo(dressing.scopeAt.x, dressing.scopeAt.z, sights[0].x, sights[0].z);
  dressing.scope.rotation.y = scopeYaw;
  const swingScope = (): void => {
    sight = (sight + 1) % sights.length;
    const target = sights[sight];
    const dx = target.x - dressing.scopeAt.x;
    const dz = target.z - dressing.scopeAt.z;
    scopeYaw = headingTo(dressing.scopeAt.x, dressing.scopeAt.z, target.x, target.z);
    if (still) dressing.scope.rotation.y = scopeYaw;
    play('ping', { volume: 0.5 });
    notice(`${target.name}: ${Math.round(Math.hypot(dx, dz) / 5) * 5} m to the ${compass(dx, dz)}`);
  };

  /* --------------------------------------------------------------- pads */

  const pads = props.beacons(
    [
      { id: 'mesa-leap', position: new THREE.Vector3(START.x, 0, START.z), radius: 3, prompt: 'Start the leap', card: leapCard, onActivate: startLeap },
      { id: 'mesa-lookout', position: new THREE.Vector3(LOOKOUT.x, TOP_Y, LOOKOUT.z), radius: 2.8, prompt: 'Swing the scope round', card: viewCard, onActivate: swingScope },
    ],
    { color, radius: 1.8 },
  );

  /* -------------------------------------------------------------- events */

  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== LEAP_ID) return;
      hold(false);
      if (phase !== 'countdown') return;
      phase = 'run';
      run.clock = run.still = 0;
      // Whatever was knocked over since the countdown began stands again for the run.
      restoreBreaks();
      setGlow('chase');
    }),
    ctx.events.on('activity:finish', (result) => {
      if (result.id !== LEAP_ID) return;
      endRun();
      stored.lastX = landedX;
      if (result.improved) stored.bestX = landedX;
      writeStored(stored);
      const gap = result.previous === null ? 0 : Math.abs(result.value - result.previous);
      news = {
        kind: 'leap',
        value: formatResult(def, result.value),
        medal: result.medal,
        record: result.improved && result.previous !== null,
        headline: result.previous === null ? 'First leap' : result.improved ? 'New best' : 'Last leap',
        detail:
          result.previous === null
            ? `${Math.round(run.lipSpeed * 3.6)} km/h at the lip`
            : result.improved
              ? `${formatResult(def, gap)} further than before`
              : gap === 0
                ? 'Level with your best'
                : `${formatResult(def, gap)} short of your best`,
      };
      newsFor = NEWS_SECONDS;
      stripLit = NEWS_SECONDS;
      setStrip(result.value);
      refreshRecords();
      again.offer();
    }),
    ctx.events.on('activity:cancel', ({ id, restart }) => {
      if (id !== LEAP_ID) return;
      const wasRunning = phase === 'run' || phase === 'air';
      endRun();
      if (foulReason && wasRunning) {
        news = { kind: 'foul', reason: foulReason };
        newsFor = NEWS_SECONDS;
        boardDirty = true;
      }
      foulReason = null;
      // Replaced by a fresh start: that one is already on its way.
      if (!restart) again.offer();
    }),
    ctx.events.on('activity:records', () => {
      // Cleared: the marks go with the records.
      if (ctx.activities.record(LEAP_ID).best === null) {
        stored.bestX = stored.lastX = null;
        writeStored(stored);
      }
      refreshRecords();
    }),
    // First wheel contact after the lip: the touchdown, taken where the body is at that step.
    ctx.events.on('rover:land', () => {
      if (phase !== 'air') return;
      const rover = roverOf();
      if (!rover) return;
      const at = rover.body.translation();
      // Brushing the cliff on the way down is not a landing.
      if (at.y - ctx.terrain.heightAt(at.x, at.z) > RIDE + 1.6) return;
      touchdown(at.x, at.z);
    }),
    // The reset key or a recall puts the rover back at the foot: that run is over.
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (phase !== 'idle') foul(cause === 'reset' ? 'Rover reset' : cause === 'range' ? 'Rover recalled from the rim' : 'Rover recalled');
      again.withdraw();
    }),
    ctx.events.on('world:change', () => again.withdraw()),
    ctx.events.on('rover:travel', () => again.withdraw()),
    // A ship has come to stand on a pad (the flight says so whenever that changes): the lookout names the ship only while it is Mars's.
    ctx.events.on('rocket:pad', () => {
      viewCard.body = viewBody();
    }),
  ];

  /* ---------------------------------------------------------------- loop */

  const stepRun = (dt: number, rover: RoverSystem): void => {
    const p = rover.position;
    const speed = Math.abs(rover.speed);
    run.clock += dt;

    if (phase === 'air') {
      run.air += dt;
      const metres = THREE.MathUtils.clamp(Math.floor(LIP_Z - p.z), 0, AIR_TEXT.length - 1);
      if (metres !== run.metres) {
        run.metres = metres;
        ctx.activities.setStatus(AIR_TEXT[metres]);
      }
      ctx.activities.setScore(Math.max(0, Math.round((LIP_Z - p.z) * 10) / 10));
      // Down without the jolt of a landing (it slid down the face), or never seen to land.
      if ((rover.grounded && run.air > 0.3 && p.y - ctx.terrain.heightAt(p.x, p.z) < RIDE + 1) || run.air > 8) touchdown(p.x, p.z);
      return;
    }

    // The status line: the gate's word for a moment, otherwise the speed.
    if (run.hint > 0) {
      run.hint -= dt;
    } else {
      const kmh = Math.min(SPEED_TEXT.length - 1, Math.round(speed * 3.6));
      if (kmh !== run.kmh) {
        run.kmh = kmh;
        ctx.activities.setStatus(SPEED_TEXT[kmh]);
      }
    }

    if (p.z < LIP_Z - 0.3) {
      // Past the lip line: in the air once the wheels have let go.
      if (!rover.grounded) {
        phase = 'air';
        run.air = 0;
        run.metres = -1;
        run.lipSpeed = Math.hypot(rover.velocity.x, rover.velocity.z);
        ctx.activities.setStatus(AIR_TEXT[0]);
        setGlow('ready');
        return;
      }
      if (p.y < 4) {
        // It crept over and rolled down the face on its wheels.
        phase = 'air';
        run.lipSpeed = speed;
        touchdown(p.x, p.z);
        return;
      }
      // Still on its wheels up here, it hangs on the lip (a crawl braked at the edge ends so,
      // nose down with the back wheels on top): the two clocks below end that as they end any stop.
    } else if (p.z < RAMP_FOOT_Z - 3 && p.y < ctx.terrain.heightAt(X0, p.z) + RIDE - FALL) {
      // Off the side: well below the runway beside it.
      foul(p.z < RAMP_HEAD_Z ? 'Fell off the side of the mesa' : 'Left the ramp');
      return;
    }
    if (p.z > START.z + 26 || (p.z > RAMP_FOOT_Z - 3 && Math.abs(p.x - X0) > 26)) {
      foul('Left the course');
      return;
    }
    run.still = speed < 0.8 ? run.still + dt : 0;
    if (run.still > STILL_LIMIT) {
      foul(p.y > TOP_Y - 2 ? 'Stopped on top for too long' : 'Stopped for too long');
      return;
    }
    if (run.clock > RUN_LIMIT) foul('Out of time');
  };

  const system: System & { debug: unknown } = {
    fixedUpdate(dt) {
      const rover = roverOf();
      if (!rover) return;

      // The refill gate works for anyone who drives north through it, run or no run.
      const z = rover.position.z;
      if (lastZ > GATE.z && z <= GATE.z && lastZ - z < 3 && Math.abs(rover.position.x - X0) <= GATE.half && rover.position.y > TOP_Y - 1) passGate(rover);
      lastZ = z;

      // The sand trap: soft ground takes the way off a rover rolling north across the far end
      // of the strip, run or no run. Driving out of it again is free.
      const depth = stripZ(TRAP.from) - z;
      if (depth > 0 && depth < TRAP.to - TRAP.from && rover.grounded && rover.velocity.z < -0.3 && Math.abs(rover.position.x - X0) < STRIP.half + 8 && rover.position.y < 3) {
        const drag = Math.min(SAND.most, SAND.base + SAND.gain * depth) * dt * rover.body.mass();
        sandDrag.x = -rover.velocity.x * drag;
        sandDrag.z = -rover.velocity.z * drag;
        rover.body.applyImpulse(sandDrag, true);
      }

      if (phase === 'idle') return;
      const current = ctx.activities.current;
      if (!current || current.def.id !== LEAP_ID) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      if (current.phase !== 'running') return;
      hold(false);
      stepRun(dt, rover);
    },

    update(dt, elapsed) {
      const rover = roverOf();
      props.update(dt, elapsed);
      if (rover) again.update(dt, rover);

      // Runway lights: a pulse runs up to the lip during a run.
      if (glow === 'chase' && !still) {
        const rows = dressing.runway.length;
        const headAt = (elapsed * 16) % rows;
        for (let i = 0; i < rows; i++) {
          let gap = headAt - i;
          if (gap < 0) gap += rows;
          const level = 0.9 + 1.5 * Math.max(0, 1 - gap / 5);
          lights.set(dressing.runway[i][0], tint, level);
          lights.set(dressing.runway[i][1], tint, level);
        }
      }
      if (gateGlow > 0) {
        gateGlow = Math.max(0, gateGlow - dt / (still ? 0.6 : 1.4));
        setGate(gateGlow);
      }
      if (stripLit > 0) {
        stripLit -= dt;
        if (stripLit <= 0) setStrip(0);
      }
      lights.flush();

      // The scope swings round to what it was last pointed at.
      const scope = dressing.scope;
      const off = Math.atan2(Math.sin(scopeYaw - scope.rotation.y), Math.cos(scopeYaw - scope.rotation.y));
      if (Math.abs(off) > 1e-3) scope.rotation.y += off * (1 - Math.exp(-dt * 4));

      // The board: the leap just made for a while, then the record. Redrawn only on a change.
      if (newsFor > 0) {
        newsFor -= dt;
        if (newsFor <= 0) {
          news = null;
          boardDirty = true;
        }
      }
      if (boardDirty) {
        boardDirty = false;
        showRecords();
      }
    },

    dispose() {
      if (phase !== 'idle') ctx.activities.cancel('High Table closed');
      hold(false);
      again.withdraw();
      for (const off of offs) off();
      markers.dispose();
      dressing.dispose();
      board.dispose();
      props.dispose();
    },

    debug: {
      medals: MEDALS,
      lip: LIP_Z,
      start: startLeap,
      pads,
      get phase(): Phase {
        return phase;
      },
      get again(): boolean {
        return againLeft > 0;
      },
      get breaks(): number {
        return dressing.breaks.length;
      },
      breakables: dressing.breaks,
      center: { x: MESA_X, z: MESA_Z },
    },
  };
  return system;
}

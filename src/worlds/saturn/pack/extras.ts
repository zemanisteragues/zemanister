/**
 * The two things on the ring that are on the way to nothing.
 *
 * A LAP OF THE PLANET. Whoever drives right round the planet, either way, on any band, is
 * told so, and the lap is stamped on the station's log (the board on the raft). The count is
 * kept between visits. A lap is driven: being carried (a quick trip, the reset key, the start
 * of "Play the ring", a recall to the raft) starts the count of degrees again.
 *
 * THE ICE WORKS. On the main band east of the planet the Ringkeepers cut ice: a saw frame, a
 * sled, a stack of cut blocks and a few more standing about. The blocks are loose: in this gravity a
 * rover at speed punts one a long way, off the ring if it is aimed well. A block that goes
 * over the edge is back on its stack after a while (the physics fetches it home).
 */
import * as THREE from 'three';
import type { GameContext, System } from '../../../types';
import { Sculpt, asProp, createPropSet, makeSignpost, painted, type PropSet } from '../../../world/props';
import { ICE_WORKS, RAD, bearingOf, clockwise, polar, radiusOf } from './layout';
import { makeIceSled } from './people';
import { BANDS } from '../ground';

/* -------------------------------------------------------------------- laps */

const STORE_KEY = 'zemanister.saturn.v1';

function readLaps(): number {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return 0;
    const laps = (JSON.parse(raw) as { laps?: unknown } | null)?.laps;
    return typeof laps === 'number' && Number.isFinite(laps) && laps > 0 ? Math.floor(laps) : 0;
  } catch {
    // Storage blocked or damaged: the count starts again.
    return 0;
  }
}

function writeLaps(laps: number): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ laps }));
  } catch {
    /* see readLaps */
  }
}

/** The lap count, shared by the system that counts and the board that shows it. */
export interface LapLog {
  readonly laps: number;
  /** Called with the new count whenever a lap is stamped. Returns its removal. */
  watch(listener: (laps: number) => void): () => void;
}

export interface Laps extends System, LapLog {
  /** Degrees driven round the planet since the count last began, signed (clockwise positive). */
  readonly turned: number;
}

/** A jump of more than this many degrees between two frames is not driving. */
const CARRIED = 12;

export function createLaps(ctx: GameContext): Laps {
  let laps = readLaps();
  let turned = 0;
  let last = Number.NaN;
  const listeners = new Set<(laps: number) => void>();
  const offs = [
    ctx.events.on('world:change', () => {
      turned = 0;
      last = Number.NaN;
    }),
    // The records were cleared: so is the log.
    ctx.events.on('activity:records', () => {
      if (ctx.activities.record('saturn.record').plays > 0 || laps === 0) return;
      laps = 0;
      writeLaps(0);
      for (const listener of listeners) listener(laps);
    }),
  ];

  return {
    get laps() {
      return laps;
    },
    get turned() {
      return turned;
    },
    watch(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update() {
      // (A rover that circles over the bands on its own flight, or rides a ship off the raft, drives no lap.)
      if (ctx.worlds.current.id !== 'saturn' || ctx.rover.stowed || ctx.state.cinematic || ctx.flight?.busy) {
        last = Number.NaN;
        return;
      }
      const p = ctx.rover.position;
      const r = radiusOf(p.x, p.z);
      // Only on (or hopping over) the ring: a fall, and the way back from it, do not count.
      if (r < BANDS.inner[0] - 6 || r > BANDS.outer[1] + 6 || p.y < -1) {
        last = Number.NaN;
        return;
      }
      const bearing = bearingOf(p.x, p.z);
      if (Number.isNaN(last)) {
        last = bearing;
        return;
      }
      let step = bearing - last;
      if (step > 180) step -= 360;
      else if (step < -180) step += 360;
      last = bearing;
      if (Math.abs(step) > CARRIED) {
        turned = 0;
        return;
      }
      turned += step;
      if (Math.abs(turned) >= 360) {
        turned -= Math.sign(turned) * 360;
        laps++;
        writeLaps(laps);
        ctx.events.emit('ui:notice', { text: laps === 1 ? 'A full lap of Saturn. Stamped on the station log.' : `Lap ${laps} of Saturn. Stamped on the station log.` });
        ctx.audio?.tone(13, { voice: 'pluck', volume: 0.6 });
        ctx.audio?.tone(18, { voice: 'pluck', volume: 0.6, delay: 0.16 });
        for (const listener of listeners) listener(laps);
      }
    },
    dispose() {
      for (const off of offs) off();
      listeners.clear();
    },
  };
}

/* ----------------------------------------------------------- the ice works */

const ICE = '#d6e8f6';
const ICE_DARK = '#9fbbd6';
const TIMBER = '#5b4a3c';
const DARK = '#2b2a33';
/** Edge of a cut block, metres, and its mass: light enough for the rover to punt. */
const BLOCK = { edge: 0.9, mass: 7 } as const;

function blockGeometry(): THREE.BufferGeometry {
  const e = BLOCK.edge;
  const s = new Sculpt();
  s.box(e, e, e, ICE, { p: [0, e / 2, 0] });
  // Saw marks: a darker band round the middle and a pale lid.
  s.box(e * 1.004, e * 0.1, e * 1.004, ICE_DARK, { p: [0, e * 0.36, 0] });
  s.box(e * 0.9, e * 0.02, e * 0.9, '#ffffff', { p: [0, e * 1.005, 0] });
  return s.build();
}

/** The saw frame: two trestles and a long two-handled saw across a half-cut block. */
function makeSawFrame(): THREE.Group {
  const s = new Sculpt();
  for (const x of [-1.3, 1.3]) {
    s.beam([x, 0, -0.5], [x, 1.1, 0], 0.09, 0.09, TIMBER);
    s.beam([x, 0, 0.5], [x, 1.1, 0], 0.09, 0.09, TIMBER);
  }
  s.box(3.0, 0.1, 0.16, TIMBER, { p: [0, 1.12, 0] });
  s.box(1.5, 0.7, 0.7, ICE, { p: [0, 0.35, 0] });
  s.box(1.51, 0.08, 0.71, ICE_DARK, { p: [0, 0.28, 0] });
  s.box(2.4, 0.16, 0.03, '#c9d2dc', { p: [0.2, 0.86, 0], r: [0, 0, 0.12] });
  for (const x of [-1.05, 1.45]) s.box(0.08, 0.34, 0.08, DARK, { p: [x, 0.98 + x * 0.12, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'saw-frame', [{ shape: 'box', half: [1.45, 0.6, 0.5], at: [0, 0.63, 0] }], { owned: [body] });
}

export interface IceWorks extends System {
  /** How many loose blocks there are, and how many of them are further than 30 m from the works now. */
  readonly debug: { readonly blocks: number; punted(): number };
}

export async function createIceWorks(ctx: GameContext, breath: () => Promise<void>): Promise<IceWorks> {
  const props: PropSet = createPropSet(ctx, 'saturn-ice-works');
  const [cx, cz] = polar(ICE_WORKS.bearing, ICE_WORKS.radius);
  const along = clockwise(ICE_WORKS.bearing);
  // Local axes of the works: `t` along the band (clockwise), `o` outward from the planet.
  const a = ICE_WORKS.bearing * RAD;
  const at = (t: number, o: number): { x: number; z: number } => ({ x: cx + Math.cos(a) * t + Math.sin(a) * o, z: cz + Math.sin(a) * t - Math.cos(a) * o });

  props.place(makeSawFrame(), { ...at(-4.6, 2.4), heading: along + 0.3 });
  // The sled the cut blocks leave on, beside the saw.
  props.place(makeIceSled(), { ...at(-8.4, 0.4), heading: along + 0.2 });
  props.place(makeSignpost({ boards: [{ text: 'Ice works' }, { text: 'Blocks to punt', color: '#e6d3a0' }], height: 3.2 }), { ...at(-8, 4.6), heading: along + Math.PI / 2 });
  await breath();

  // One shape for every block: each is its own mesh (it moves by itself) on the kit's paint.
  const shape = blockGeometry();
  const e = BLOCK.edge;
  const spots: { t: number; o: number; y: number; turn: number }[] = [];
  // The stack: three, two and one, across the lane, so a rover that keeps to the lane meets it.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 3 - row; i++) spots.push({ t: 0, o: (i - (2 - row) / 2) * (e + 0.06) - 4, y: row * (e + 0.01), turn: 0.04 * (i - row) });
  }
  // And a few standing about, as they were left.
  spots.push({ t: 5.5, o: -1.4, y: 0, turn: 0.5 }, { t: 7.2, o: 1.6, y: 0, turn: 1.1 }, { t: -2.6, o: -7.2, y: 0, turn: 0.2 }, { t: 3.2, o: 3.4, y: 0, turn: 0.8 });
  const blocks: THREE.Object3D[] = [];
  const home: { x: number; z: number }[] = [];
  for (const spot of spots) {
    const group = new THREE.Group();
    group.add(painted(shape));
    const block = asProp(group, 'ice-block', [{ shape: 'box', half: [e / 2, e / 2, e / 2], at: [0, e / 2, 0] }], {
      body: { mass: BLOCK.mass, friction: 0.25, restitution: 0.2, impact: 'rock' },
    });
    const where = at(spot.t, spot.o);
    props.spawn(block, { ...where, y: spot.y, heading: along + spot.turn });
    blocks.push(block);
    home.push(where);
  }

  return {
    debug: {
      blocks: blocks.length,
      punted: () => blocks.filter((block, i) => Math.hypot(block.position.x - home[i].x, block.position.z - home[i].z) > 30).length,
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      props.dispose();
      shape.dispose();
    },
  };
}

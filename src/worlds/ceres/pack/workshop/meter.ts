/**
 * METERS: what a frame costs, on the HUD and on the bench.
 *
 * READ, NOT RECKONED. The game resets the renderer's counters once a frame, just before the
 * one draw (src/core/game.ts), so inside a system's `update` `renderer.info.render` holds the
 * WHOLE frame before this one, every pass: its draw calls, its triangles and, where the world
 * is drawn in wireframe, its lines. Those, the interval between two frames and what the
 * background spent are all this reads. It is not GPU time, which a browser will not give: the
 * card says "interval between frames".
 *
 * ON THE HUD: the one standing readout ('ui:readout'), fed every frame with ONE reused
 * payload whose strings are rebuilt four times a second at the most, and only where a number
 * changed: the costliest frame of each quarter second against the budget this world is held
 * to on the tier in force (`viewBudget`, src/contract/budget.ts: the numbers a performance lap
 * fails on). `say` is spoken when it first shows and when a budget is crossed, never per tick.
 * THE HUD HAS ONE READOUT, and this lever goes with the rover anywhere on the world: so the
 * meters YIELD. They listen to 'ui:readout' and feed nothing for METER.yield seconds after
 * any other feeder has (the HUD's own timeout is half a second).
 *
 * ON THE BENCH: two bar gauges (value over budget, full scale METER.scale of it, a tick at
 * the budget; teal, yellow from METER.warn, red over) and a scope: METER.bars bars, one
 * written per frame at a sweep cursor (nothing scrolls), METER.full milliseconds at full
 * height, a line at a sixtieth and at a thirtieth of a second. One mesh in the workshop's
 * self-lit material; dark until the lever is thrown, still drawn. Per frame two heights and
 * four colours are written; the gauges with the readout. With reduced motion the scope takes
 * METER.calm samples a second (the mean of the frames between).
 *
 * RULES IT KEEPS. No allocation per frame, no string per frame. Nothing but the readout and
 * its own mesh is touched: thrown or not, it says nothing false about the machine and changes
 * nothing shared.
 */
import * as THREE from 'three';
import { viewBudget } from '../../../../contract/budget';
import { STREAM } from '../../../../contract/stream';
import type { GameContext } from '../../../../types';
import { KIT_COLORS as C } from '../../../../world/props';
import { hdrGain } from '../../../../world/scatter/shared';
import { COPPER } from '../layout';
import { METER } from './plan';
import { thousands } from './words';

const WORLD = 'ceres';
const ID = 'ceres:workshop';

/** The instruments on the bench's backboard, in the bench's own space (its front is -Z; the visitor's left is +X). */
const FACE = 0.585;
const SCOPE = { left: 1.2, base: 2.45, height: 0.5, pitch: 2.4 / METER.bars, bar: 0.016 } as const;
const GAUGE = { left: [1.15, -0.1], length: 1.05, base: 2.1, height: 0.16 } as const;

const DARK = new THREE.Color('#141a26');
const TRACK = new THREE.Color('#2a3344');
const TEAL = new THREE.Color(C.teal).multiplyScalar(hdrGain(C.teal, 1.2));
const YELLOW = new THREE.Color(C.yellow).multiplyScalar(hdrGain(C.yellow, 1.2));
const RED = new THREE.Color(C.danger).multiplyScalar(hdrGain(C.danger, 1.3));
const MARK = new THREE.Color(COPPER).multiplyScalar(hdrGain(COPPER, 1.1));

const _v = new THREE.Vector3();

const spoken = (value: number): string => (value >= 10_000 ? `${Math.round(value / 1000)} thousand` : String(Math.round(value)));

export interface MeterStats {
  calls: number;
  triangles: number;
  lines: number;
  budget: { calls: number; triangles: number };
  tier: string;
  frameMs: number;
  worstMs: number;
  fed: number;
  yielding: boolean;
}

export interface Meter {
  set(on: boolean): void;
  /** Every frame, thrown or not: the sampling; thrown, the readout and the bench. */
  update(dt: number): void;
  readonly stats: Readonly<MeterStats>;
  dispose(): void;
}

/**
 * `parent`: the furniture's group. `material`: the workshop's self-lit material. `bench`:
 * where the meters' bench stands (its matrix). `wired`: the world is drawn in lines now.
 * `glowOff`: the post chain stands aside now.
 */
export function createMeter(ctx: GameContext, parent: THREE.Object3D, material: THREE.Material, bench: THREE.Matrix4, wired: () => boolean, glowOff: () => boolean): Meter {
  const still = ctx.reducedMotion;
  const info = ctx.renderer.info.render;

  /* ------------------------------------------------------------ the mesh */
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const normal = new THREE.Vector3(0, 0, -1).transformDirection(bench);
  /** A quad on the backboard: its left edge (as the visitor sees it) at `x`, `width` to the right, from `y` up `height`. Returns its first vertex. */
  const quad = (x: number, y: number, width: number, height: number, color: THREE.Color, lift = 0): number => {
    const first = positions.length / 3;
    for (const [dx, dy] of [[0, 0], [-width, 0], [-width, height], [0, height]] as const) {
      _v.set(x + dx, y + dy, FACE - lift).applyMatrix4(bench);
      positions.push(_v.x, _v.y, _v.z);
      normals.push(normal.x, normal.y, normal.z);
      colors.push(color.r, color.g, color.b);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    return first;
  };
  // The scope's bars first (so bar i is vertices 4 i … 4 i + 3), then the two gauges' bars, then what never moves.
  for (let i = 0; i < METER.bars; i++) quad(SCOPE.left - i * SCOPE.pitch - (SCOPE.pitch - SCOPE.bar) / 2, SCOPE.base, SCOPE.bar, 0, DARK, 0.004);
  const gaugeFirst = [quad(GAUGE.left[0], GAUGE.base, 0, GAUGE.height, DARK, 0.004), quad(GAUGE.left[1], GAUGE.base, 0, GAUGE.height, DARK, 0.004)];
  const fixedFirst = positions.length / 3;
  for (const left of GAUGE.left) {
    quad(left, GAUGE.base, GAUGE.length, GAUGE.height, TRACK);
    // The tick at the budget: full scale is METER.scale of it.
    quad(left - GAUGE.length / METER.scale + 0.01, GAUGE.base - 0.04, 0.02, GAUGE.height + 0.08, MARK, 0.008);
  }
  quad(SCOPE.left, SCOPE.base - 0.02, 2.4, 0.012, TRACK);
  for (const line of METER.lines) quad(SCOPE.left, SCOPE.base + (SCOPE.height * line) / METER.full, 2.4, 0.006, TRACK, 0.002);

  const geometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const colorAttribute = new THREE.Float32BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', colorAttribute);
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  // Bars grow: the bounds are those of the whole board.
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 0.6;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'ceres-workshop-instruments';
  parent.add(mesh);
  /** What never moves is painted in its own colours while thrown and dark otherwise. */
  const fixedColors = Float32Array.from(colors.slice(fixedFirst * 3));

  /** Set a bar's height (the scope's) or length (a gauge's) and its colour. */
  const bar = (first: number, x: number, y: number, width: number, height: number, color: THREE.Color): void => {
    _v.set(x - width, y, FACE - 0.004).applyMatrix4(bench);
    positionAttribute.setXYZ(first + 1, _v.x, _v.y, _v.z);
    _v.set(x - width, y + height, FACE - 0.004).applyMatrix4(bench);
    positionAttribute.setXYZ(first + 2, _v.x, _v.y, _v.z);
    _v.set(x, y + height, FACE - 0.004).applyMatrix4(bench);
    positionAttribute.setXYZ(first + 3, _v.x, _v.y, _v.z);
    for (let v = first; v < first + 4; v++) colorAttribute.setXYZ(v, color.r, color.g, color.b);
  };
  const scopeBar = (index: number, share: number, color: THREE.Color): void =>
    bar(index * 4, SCOPE.left - index * SCOPE.pitch - (SCOPE.pitch - SCOPE.bar) / 2, SCOPE.base, SCOPE.bar, SCOPE.height * Math.min(1, Math.max(0, share)), color);
  const gaugeBar = (which: 0 | 1, share: number): void => {
    const filled = Math.min(1, Math.max(0, share / METER.scale));
    bar(gaugeFirst[which], GAUGE.left[which], GAUGE.base, GAUGE.length * filled, GAUGE.height, share > 1 ? RED : share >= METER.warn ? YELLOW : TEAL);
  };
  /** The whole board dark (put away), or what never moves in its own colours (thrown). */
  const light = (on: boolean): void => {
    for (let i = 0; i < fixedColors.length; i += 3) {
      const v = fixedFirst + i / 3;
      if (on) colorAttribute.setXYZ(v, fixedColors[i], fixedColors[i + 1], fixedColors[i + 2]);
      else colorAttribute.setXYZ(v, DARK.r, DARK.g, DARK.b);
    }
    if (!on) {
      for (let i = 0; i < METER.bars; i++) scopeBar(i, 0, DARK);
      gaugeBar(0, 0);
      gaugeBar(1, 0);
      for (let v = gaugeFirst[0]; v < gaugeFirst[0] + 8; v++) colorAttribute.setXYZ(v, DARK.r, DARK.g, DARK.b);
    }
    positionAttribute.needsUpdate = true;
    colorAttribute.needsUpdate = true;
  };
  light(false);

  /* ------------------------------------------------------- the readout */
  const callsCell = { label: 'Draw calls', value: '', fine: '' };
  const countCell = { label: 'Triangles', value: '', fine: '' };
  const payload = { id: ID, title: 'Frame cost', cells: [callsCell, countCell], note: '', say: '' };
  const stats: MeterStats = { calls: 0, triangles: 0, lines: 0, budget: { calls: 0, triangles: 0 }, tier: '', frameMs: 0, worstMs: 0, fed: 0, yielding: false };

  let on = false;
  let clock: number = METER.write;
  /** The costliest frame since the readout was last written. */
  let peakCalls = 0;
  let peakTriangles = 0;
  let peakLines = 0;
  let peakFrame = 0;
  let peakBackground = 0;
  /** What the strings were last made from: they are made again only where one of these differs. */
  let shownCalls = -1;
  let shownCount = -1;
  let shownFrame = -1;
  let shownCells = -1;
  let shownWaiting = -1;
  let shownBackground = -1;
  let shownWired: boolean | null = null;
  let shownGlow: boolean | null = null;
  let shownTier = '';
  /** Which side of each budget the last spoken sentence was on. */
  let saidOver = -1;
  let yieldFor = 0;
  let cursor = 0;
  /** With reduced motion: the frames since the scope's last sample, and their sum. */
  let calmFrames = 0;
  let calmSum = 0;
  let calmClock = 0;

  const off = ctx.events.on('ui:readout', (fed) => {
    if (fed.id !== ID) yieldFor = METER.yield;
  });

  /** The readout's strings and the two gauges, from the costliest frame of the interval. */
  function write(): void {
    const tier = ctx.quality.settings.tier;
    const budget = viewBudget(WORLD, tier);
    const lined = wired();
    const glow = glowOff();
    const count = lined ? peakLines : peakTriangles;
    const now = ctx.stream.stats();
    const frame = Math.round(peakFrame * 10);
    const background = Math.round(peakBackground * 10);
    stats.budget.calls = budget.calls;
    stats.budget.triangles = budget.triangles;
    stats.tier = tier;
    stats.worstMs = peakFrame;
    if (peakCalls !== shownCalls || tier !== shownTier) {
      callsCell.value = String(peakCalls);
      callsCell.fine = `/ ${budget.calls}`;
    }
    if (count !== shownCount || lined !== shownWired || tier !== shownTier) {
      countCell.label = lined ? 'Lines' : 'Triangles';
      countCell.value = thousands(count);
      countCell.fine = lined ? 'wireframe' : `/ ${thousands(budget.triangles)}`;
    }
    if (frame !== shownFrame || now.cells !== shownCells || now.waiting !== shownWaiting || background !== shownBackground || glow !== shownGlow) {
      payload.note = `Frame ${(frame / 10).toFixed(1)} ms · ${glow ? 'Glow off: the canvas smooths the edges' : `cells ${now.cells} +${now.waiting}`} · background ${(background / 10).toFixed(1)} of ${STREAM.budget} ms`;
    }
    // Spoken when it first shows, when a budget is crossed and when triangles become lines: never per tick.
    const over = (peakCalls > budget.calls ? 1 : 0) + (!lined && peakTriangles > budget.triangles ? 2 : 0) + (lined ? 4 : 0);
    if (over !== saidOver) {
      saidOver = over;
      payload.say = `Frame cost. ${peakCalls} draw calls of a budget of ${budget.calls}. ${lined ? `${spoken(peakLines)} lines, in wireframe.` : `${spoken(peakTriangles)} triangles of ${spoken(budget.triangles)}.`}`;
    }
    shownCalls = peakCalls;
    shownCount = count;
    shownFrame = frame;
    shownCells = now.cells;
    shownWaiting = now.waiting;
    shownBackground = background;
    shownWired = lined;
    shownGlow = glow;
    shownTier = tier;
    gaugeBar(0, peakCalls / budget.calls);
    gaugeBar(1, peakTriangles / budget.triangles);
    positionAttribute.needsUpdate = true;
    colorAttribute.needsUpdate = true;
  }

  /** One sample on the scope, at the cursor; the bar after it is put out, so the cursor shows. */
  function sweep(ms: number): void {
    scopeBar(cursor, ms / METER.full, ms > METER.lines[1] ? RED : ms > METER.lines[0] * 1.25 ? YELLOW : TEAL);
    cursor = (cursor + 1) % METER.bars;
    scopeBar(cursor, 0, DARK);
    positionAttribute.needsUpdate = true;
    colorAttribute.needsUpdate = true;
  }

  return {
    set(next) {
      if (next === on) return;
      on = next;
      light(on);
      if (on) {
        // Written on the first frame it is thrown, and spoken then.
        clock = METER.write;
        saidOver = -1;
        shownCalls = shownCount = shownFrame = -1;
        cursor = 0;
        calmFrames = calmSum = calmClock = 0;
      } else if (yieldFor <= 0) {
        // Taken away at once; not while another feeder has the slot (it is theirs to keep).
        ctx.events.emit('ui:readout', { id: ID, title: payload.title, cells: [] });
      }
    },
    update(dt) {
      const ms = dt * 1000;
      stats.calls = info.calls;
      stats.triangles = info.triangles;
      stats.lines = info.lines;
      stats.frameMs = ms;
      if (yieldFor > 0) yieldFor = Math.max(0, yieldFor - dt);
      stats.yielding = on && yieldFor > 0;
      if (!on) return;
      if (info.calls > peakCalls) peakCalls = info.calls;
      if (info.triangles > peakTriangles) peakTriangles = info.triangles;
      if (info.lines > peakLines) peakLines = info.lines;
      if (ms > peakFrame) peakFrame = ms;
      const background = ctx.stream.stats().ms;
      if (background > peakBackground) peakBackground = background;
      clock += dt;
      if (clock >= METER.write) {
        clock = 0;
        write();
        peakCalls = peakTriangles = peakLines = 0;
        peakFrame = peakBackground = 0;
      }
      if (still) {
        calmFrames++;
        calmSum += ms;
        calmClock += dt;
        if (calmClock >= 1 / METER.calm) {
          sweep(calmSum / calmFrames);
          calmFrames = calmSum = calmClock = 0;
        }
      } else {
        sweep(ms);
      }
      if (yieldFor > 0) return;
      ctx.events.emit('ui:readout', payload);
      stats.fed++;
    },
    stats,
    dispose() {
      off();
      mesh.removeFromParent();
      geometry.dispose();
    },
  };
}

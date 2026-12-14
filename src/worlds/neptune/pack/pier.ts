/**
 * THE PIER, as built: 260 m of deck dead upwind from the Gale Gate to the Whistle.
 *
 * Eight windbreak fins stand across it, left and right in turn, 28 m apart, leaving a narrow
 * way down the middle. Behind each, downwind, its calm wedge is painted on the deck with the
 * fin's number in it, and a lamp along the fin's top says what the air is doing: blue while
 * the gale is steady, amber from the Whistle's call until the front arrives, white while the
 * gust blows. The Whistle's own shield has the same lamp and the same paint.
 *
 * Along both sides run rails that break when rammed, open for a few metres opposite every
 * fin (a rover that a gust catches askew there goes over the edge), lamps, and three wind
 * socks standing straight out. A chequered line before the Whistle's head is the finish. On
 * the wall beside the gate hang two boards: the dash's times, and the fastest ride home.
 *
 * Everything that stands still is one painted mesh and one lit mesh; the rails and the lamps
 * are instanced rows. Built in slices, for the pier's site.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS } from '../../../config';
import { deckRim, makeDeckLamp, makeRailing, makeWindSock, onDeck } from '../../../world/dress';
import { glow } from '../../../world/materials';
import { Sculpt, createPropSet, headingTo, lit, painted, type Placement, type PropSet } from '../../../world/props';
import { makeGroundText, makeTextPanel, type TextPanel } from '../../../world/text';
import { NEPTUNE_WIND } from '../../../world/life/plants/worlds/neptune';
import type { CardData, GameContext } from '../../../types';
import { DASH, FIN, FINS, GUST, HEAD, LEE, PIER, WHISTLE } from '../course';
import { shieldHalf, sinceFront, type GustClock } from './air';
import { flat, stripe } from './paint';
import { panelCollider, sculptPanel, unshadowed, wallStretches, type PanelSpot } from './panels';
import { TONE } from './tones';

export interface PierParts {
  readonly props: PropSet;
  /** The two boards on the wall beside the gate. */
  readonly records: TextPanel;
  readonly speed: TextPanel;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** The pier's edges, and how far inside them the rails stand. */
const EDGE = PIER.width / 2;
const RAIL_INSET = 0.45;
/** Half the length of the gap left in the rails opposite a fin, metres. */
const GAP = 4.9;
/** The calm wedges' paint: paler than the pier, so each reads as a place to be. */
const WEDGE = '#8ea6d2';
/** The fins' lamps: steady gale, the Whistle has called, the gust is here. */
const LAMP = { idle: new THREE.Color('#3f74ff').multiplyScalar(0.9), warned: new THREE.Color(TONE.amber), gust: new THREE.Color('#ffffff').multiplyScalar(1.7) } as const;

/** A fin: two halves that meet a little upwind of its line, so it sheds the wind to both sides. */
function finStretches(fin: { x: number; z: number }): PanelSpot[] {
  const rake = 0.11;
  const half = FIN.half / Math.cos(rake);
  return [-1, 1].map((side) => ({
    x: fin.x + (side * FIN.half) / 2,
    z: fin.z - 0.3 + (Math.tan(rake) * FIN.half) / 2,
    turn: side * rake,
    width: half + 0.1,
    height: FIN.height,
    band: TONE.flag,
  }));
}

export async function buildPier(
  ctx: GameContext,
  deckPaint: THREE.Material,
  clock: GustClock,
  cards: { records: CardData; speed: CardData },
  breath: (label?: string) => Promise<void>,
): Promise<PierParts> {
  const accent = WORLDS.neptune.words.accent;
  const undo: (() => void)[] = [];
  const props = createPropSet(ctx, 'neptune-pier');
  undo.push(() => props.dispose());
  const colliders: RAPIER.Collider[] = [];
  undo.push(() => {
    for (const collider of colliders) ctx.physics.removeStatic(collider);
    colliders.length = 0;
  });
  const dispose = (): void => {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
    undo.length = 0;
  };

  try {
    /* ------------------------------------------------------------ the fins */
    const s = new Sculpt();
    const l = new Sculpt();
    for (const fin of FINS) {
      for (const spot of finStretches(fin)) {
        sculptPanel(s, spot);
        colliders.push(panelCollider(ctx, spot));
      }
      // A stub at the fin's outer end, so the gap to the rail reads as closed.
      s.box(0.5, FIN.height * 0.6, 0.5, TONE.navy, { p: [fin.x + fin.side * (FIN.half + 0.15), FIN.height * 0.3 + 0.03, fin.z] });
    }
    // The finish: a post either side of the line.
    for (const side of [-1, 1]) {
      const x = PIER.from[0] + side * (EDGE - 0.9);
      s.box(0.7, 0.3, 0.7, TONE.navy, { p: [x, 0.18, DASH.finishZ] });
      s.box(0.42, 4.2, 0.42, TONE.ice, { p: [x, 2.13, DASH.finishZ] });
      s.box(0.46, 0.5, 0.46, TONE.blue, { p: [x, 3.3, DASH.finishZ] });
      l.box(0.3, 0.5, 0.3, TONE.white, { p: [x, 4.5, DASH.finishZ] });
      colliders.push(ctx.physics.addStaticBox({ x, y: 2.15, z: DASH.finishZ }, { x: 0.24, y: 2.1, z: 0.24 }));
    }
    await breath('neptune:pier paint');

    /* ---------------------------------------------------- paint on the deck */
    const paint = new Sculpt();
    const Y = 0.022;
    for (const fin of FINS) {
      const z0 = fin.z + 0.5;
      const tip = fin.z + FIN.wedge;
      // The wedge itself, pale, and a brighter line down each of its sides.
      flat(paint, [[fin.x - FIN.half, z0], [fin.x + FIN.half, z0], [fin.tipX, tip]], WEDGE, Y);
      stripe(paint, fin.x - FIN.half + 0.16, z0, fin.tipX, tip, 0.32, TONE.ice, Y + 0.004);
      stripe(paint, fin.x + FIN.half - 0.16, z0, fin.tipX, tip, 0.32, TONE.ice, Y + 0.004);
    }
    // The Whistle's own calm, behind its shield: where a finished run rolls to a stop.
    {
      const half = shieldHalf();
      const z0 = HEAD.z + WHISTLE.calm;
      const tip = HEAD.z + WHISTLE.wedge;
      flat(paint, [[HEAD.x - half, z0], [HEAD.x + half, z0], [HEAD.x, tip]], WEDGE, Y);
      stripe(paint, HEAD.x - half + 0.16, z0, HEAD.x, tip, 0.32, TONE.ice, Y + 0.004);
      stripe(paint, HEAD.x + half - 0.16, z0, HEAD.x, tip, 0.32, TONE.ice, Y + 0.004);
    }
    // The start mark, and the finish line: two rows of squares across the pier.
    const mark = DASH.start;
    for (const side of [-1, 1]) stripe(paint, mark.x + side * 2.2, mark.z - 2.6, mark.x + side * 2.2, mark.z + 2.6, 0.3, TONE.ice, Y);
    stripe(paint, mark.x - 2.35, mark.z - 2.6, mark.x + 2.35, mark.z - 2.6, 0.3, TONE.ice, Y);
    const squares = 13;
    const pitch = PIER.width / squares;
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < squares; i++) {
        if ((i + row) % 2 !== 0) continue;
        const x = PIER.from[0] - EDGE + (i + 0.5) * pitch;
        stripe(paint, x, DASH.finishZ - 1 + row, x, DASH.finishZ + row, pitch, TONE.ice, Y);
      }
    }
    const paintGeometry = paint.build();
    const painting = new THREE.Mesh(paintGeometry, deckPaint);
    painting.name = 'neptune-pier-paint';
    painting.receiveShadow = true;
    props.group.add(painting);
    undo.push(() => paintGeometry.dispose());

    const words = makeGroundText(TONE.ice, { name: 'neptune-pier-words', lift: 0.08 });
    FINS.forEach((fin, i) => words.add(String(i + 1), { x: fin.x - fin.side * 0.9, z: fin.z + 4.4, heading: 0, length: 2.4, squeeze: 0.8 }));
    words.add('START', { x: mark.x, z: mark.z + 3.6, heading: 0, length: 1.1 });
    words.add('WHISTLE', { x: PIER.from[0], z: DASH.finishZ + 3.4, heading: 0, length: 1.3 });
    await breath('neptune:pier words');
    words.build(props.group);
    undo.push(() => words.dispose());
    await breath('neptune:pier boards');

    /* ---------------------------------------------------------- the boards */
    const wall = wallStretches();
    const board = (panel: PanelSpot, card: CardData): TextPanel => {
      const inX = (LEE.x - panel.x) / Math.hypot(LEE.x - panel.x, LEE.z - panel.z);
      const inZ = (LEE.z - panel.z) / Math.hypot(LEE.x - panel.x, LEE.z - panel.z);
      const turn = Math.PI + panel.turn;
      const text = makeTextPanel(card, { width: 3.4, height: 2, theme: 'dark', accent, resolution: ctx.quality.settings.detail >= 0.9 ? 768 : 512 });
      text.object.position.set(panel.x + inX * 0.42, 2.7, panel.z + inZ * 0.42);
      text.object.rotation.y = turn;
      props.group.add(text.object);
      undo.push(() => text.dispose());
      s.box(3.64, 2.24, 0.12, TONE.navy, { p: [panel.x + inX * 0.33, 2.7, panel.z + inZ * 0.33], r: [0, turn, 0] });
      l.box(3.5, 0.05, 0.05, TONE.white, { p: [panel.x + inX * 0.42, 1.52, panel.z + inZ * 0.42], r: [0, turn, 0] });
      return text;
    };
    // (A card is a canvas drawn with type: each is a slice of its own.)
    const records = board(wall.east[0], cards.records);
    await breath('neptune:pier speed board');
    const speed = board(wall.west[0], cards.speed);
    await breath('neptune:pier fins mesh');

    const bodyGeometry = s.build();
    const lampGeometry = l.build();
    const body = painted(bodyGeometry);
    body.name = 'neptune-fins';
    props.group.add(body, lit(lampGeometry, TONE.signal, 1.6));
    undo.push(() => {
      bodyGeometry.dispose();
      lampGeometry.dispose();
    });

    // The fins' lamps, and the shield's: one bar each, coloured by what the air does there.
    const barGeometry = new THREE.BoxGeometry(1, 1, 1);
    const bars = new THREE.InstancedMesh(barGeometry, glow('#ffffff', 1), FINS.length + 1);
    bars.name = 'neptune-fin-lamps';
    bars.userData.selfCulled = true;
    bars.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    const barZ: number[] = [];
    FINS.forEach((fin, i) => {
      matrix.makeScale(FIN.half * 2 - 0.6, 0.14, 0.12);
      matrix.setPosition(fin.x, FIN.height - 0.36, fin.z + 0.12);
      bars.setMatrixAt(i, matrix);
      bars.setColorAt(i, LAMP.idle);
      barZ.push(fin.z);
    });
    const shieldZ = HEAD.z - WHISTLE.shield.radius + 0.4;
    matrix.makeScale(6, 0.14, 0.12);
    matrix.setPosition(HEAD.x, WHISTLE.shield.height - 0.36, shieldZ);
    bars.setMatrixAt(FINS.length, matrix);
    bars.setColorAt(FINS.length, LAMP.idle);
    barZ.push(shieldZ);
    props.group.add(bars);
    undo.push(() => {
      bars.removeFromParent();
      bars.dispose();
      barGeometry.dispose();
    });
    const barState = barZ.map(() => 0);
    const tint = new THREE.Color();
    const still = ctx.reducedMotion;
    await breath('neptune:pier rails west');

    /* ----------------------------------------------------------- the rails */
    for (const side of [-1, 1]) {
      const x = PIER.from[0] + side * (EDGE - RAIL_INSET);
      const spots: Placement[] = [];
      for (let z = PIER.to[1] + 1.6; z < PIER.from[1]; z += 3.2) {
        // Only where the deck ends: the head and the Lee carry on past the pier's sides.
        if (ctx.terrain.surfaceAt(x + side * 2, z) !== 'void' || !onDeck(ctx, x, z, 0.25)) continue;
        if (FINS.some((fin) => fin.side === -side && Math.abs(z - fin.z) < GAP)) continue;
        spots.push({ x, z, heading: headingTo(x, z, x - side, z) });
      }
      if (spots.length > 0) props.row(() => makeRailing({ length: 3, color: accent }), spots);
      await breath(side < 0 ? 'neptune:pier rails east' : 'neptune:pier lamps');
    }

    /* ------------------------------------------------- lamps, socks, the head */
    const lamps: Placement[] = FINS.map((fin) => {
      const x = PIER.from[0] + fin.side * (EDGE - 1.7);
      return { x, z: fin.z + FIN.wedge + 1, heading: headingTo(x, fin.z, PIER.from[0], fin.z) };
    });
    props.row(() => makeDeckLamp({ color: TONE.signal, halo: false, pool: false }), lamps);
    for (const [side, z] of [[-1, FINS[0].z - 14], [1, FINS[3].z - 14], [-1, FINS[6].z - 14]] as const) {
      const x = PIER.from[0] + side * (EDGE - 0.95);
      if (onDeck(ctx, x, z, 0.5)) props.place(unshadowed(makeWindSock({ height: 5.6, color: TONE.amber, heading: NEPTUNE_WIND, strength: 1 })), { x, z });
    }
    await breath('neptune:pier head');
    const rim = deckRim(ctx, [HEAD.x, HEAD.z], HEAD.radius, { spacing: 3.2 });
    if (rim.length > 0) props.row(() => makeRailing({ length: 3, color: accent }), rim);

    return {
      props,
      records,
      speed,
      update(dt, elapsed) {
        props.update(dt, elapsed);
        // The lamps: only what changed is written.
        let changed = false;
        for (let i = 0; i < barZ.length; i++) {
          const t = sinceFront(clock, barZ[i]);
          const state = t < 0 ? 1 : t < GUST.length ? 2 : 0;
          if (state === 1 && !still) {
            // Quicker as the front comes nearer.
            const beat = 0.5 + 0.5 * Math.sin(elapsed * (10 + 14 / Math.max(0.3, -t)));
            bars.setColorAt(i, tint.copy(LAMP.warned).multiplyScalar(0.7 + 1.1 * beat));
            changed = true;
          } else if (state !== barState[i]) {
            bars.setColorAt(i, state === 2 ? LAMP.gust : state === 1 ? tint.copy(LAMP.warned).multiplyScalar(1.5) : LAMP.idle);
            changed = true;
          }
          barState[i] = state;
        }
        if (changed && bars.instanceColor) bars.instanceColor.needsUpdate = true;
      },
      dispose,
    };
  } catch (err) {
    dispose();
    throw err;
  }
}

/** Where the Kitefolk of the pier hang on their tethers: at the rail, downwind of a lamp, off the driving line. */
export const PIER_TETHERS: readonly { x: number; z: number }[] = [1, 2, 4, 5, 7].map((k) => {
  const fin = FINS[k];
  return { x: PIER.from[0] + fin.side * (EDGE - 1.5), z: fin.z + FIN.wedge + 4.5 };
});

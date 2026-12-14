/**
 * NOTES FROM THE CIRCLE: the notes of the content (`college.notes`), collected on the rings.
 * An exploration: no clock, no score.
 *
 * Each note is a small lit capsule with a slip of paper hung under it, floating over the ice
 * in a lane of one of the bands, under a thin column of light that shows from across the ring
 * (where they float is pack/notes-layout.ts: round the whole planet, off the groove of "Play
 * the ring", off the raft, the camp and the ice works). Driving through one collects it: it
 * chimes, flies off towards the raft, and its words ride along with the rover as a card for a
 * while, or until the visitor puts it away. Nothing is collected while a run is on.
 *
 * The notes come home to the note board: a row of the kit's card boards on the main band
 * just east of the raft, with one board per note collected and, on the title board, how many
 * of them are home. The board is stood again when a note has come home and the rover is near
 * enough to see it. What was collected is kept between visits (pack/notes-store.ts).
 *
 * THE WORDS are other people's: a note's `body` and its `from` are shown exactly as the
 * content has them, on the card and on the board, never shortened or reworded here. While the
 * section is a placeholder every card says so (PLACEHOLDER_LABEL leads its kicker, and tags
 * the boards).
 *
 * COST. The capsules are three instanced meshes (frames, lights, columns) with the kit's own
 * programs, the board is the kit's (about eight draw calls). A frame writes one matrix per
 * note still out, and nothing at all when the visitor asked for reduced motion.
 */
import * as THREE from 'three';
import { PLACEHOLDER_LABEL } from '../../../config';
import type { AudioSystem, CardData, GameContext, Interactable, RoverSystem, System } from '../../../types';
import { chapterPrompt, makeCardBoards, onDeck, type CardBoards } from '../../../world/dress';
import { holo } from '../../../world/materials';
import { Sculpt, paintMaterial } from '../../../world/props';
import { noteBoardPlace, noteSpots, type NoteSpot } from './notes-layout';
import { forgetNotes, markNote, notesCollected } from './notes-store';

const WORLD = 'saturn';
/** The notes' own light: a rose that is neither the groove's amber, the hops' teal nor the frost's blue-white. */
const GLOW = '#ff9ec8';
const FRAME = '#3a3350';
const PAPER = '#fff3dc';
const INK = '#6a5f86';

/** Height of a capsule's middle above the ice, metres: the rover's hull drives through the slip under it. */
const FLOAT = 1.35;
/** A note is collected when the rover's middle passes this near it, and no higher than this (a hop clean over one takes nothing). */
const REACH = 1.9;
const REACH_UP = 2.7;
/** How bright the light of a capsule and its column are (the column is additive: a little goes a long way). */
const CORE = 1.55;
const COLUMN = 0.3;
/** Height of the column of light over a note, metres. */
const COLUMN_HEIGHT = 12;
/** Seconds a collected capsule takes to fly off. */
const FLY = 1.5;
/** The card rides with the rover for this long at least and at most, seconds: longer for a longer note. */
const RIDE = { least: 14, most: 45, perSecond: 13 } as const;
/** The board is stood again only when the rover is this near it, metres: nearer than that it can be seen. */
const BOARD_NEAR = 150;

/** The frame of a capsule round its own middle: two collars, three ribs, a finial, and the slip of paper on its thread. */
function capsuleFrame(): THREE.BufferGeometry {
  const s = new Sculpt();
  for (const end of [-1, 1]) s.cyl(0.2, 0.2, 0.07, 6, FRAME, { p: [0, end * 0.31, 0] });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    s.box(0.025, 0.62, 0.025, FRAME, { p: [Math.sin(a) * 0.19, 0, Math.cos(a) * 0.19], r: [0, a, 0] });
  }
  s.cyl(0.03, 0.07, 0.1, 5, FRAME, { p: [0, 0.52, 0] });
  s.box(0.012, 0.2, 0.012, FRAME, { p: [0, -0.57, 0] });
  // The note itself: a slip with three written lines, a little askew.
  s.push({ p: [0, -0.79, 0], r: [0, 0, 0.12] });
  s.box(0.22, 0.27, 0.012, PAPER);
  for (let k = -1; k <= 1; k++) s.box(0.15 - Math.abs(k) * 0.02, 0.014, 0.018, INK, { p: [k === 1 ? -0.015 : 0, -k * 0.06, 0] });
  s.pop();
  return s.build();
}

/** The light of a capsule: a rounded bar inside the frame. */
function capsuleCore(): THREE.BufferGeometry {
  const l = new Sculpt();
  l.cyl(0.17, 0.17, 0.6, 6, '#ffffff');
  l.ball(0.17, 6, 3, '#ffffff', { p: [0, 0.3, 0] }, 0, Math.PI / 2);
  l.ball(0.17, 6, 3, '#ffffff', { p: [0, -0.3, 0] }, Math.PI / 2, Math.PI / 2);
  return l.build();
}

/** The column over a note, one metre tall (stretched when it is placed), fading out towards its top. */
function columnGeometry(): THREE.BufferGeometry {
  const c = new Sculpt();
  c.cyl(0.26, 0.44, 1, 8, '#ffffff', { p: [0, 0.5, 0] }, true);
  c.fade((_x, y) => (1 - y) ** 2);
  return c.build();
}

export interface NotesDebug {
  readonly total: number;
  /** Notes collected. */
  readonly collected: number;
  /** Which notes are collected, in the content's order. */
  readonly list: readonly boolean[];
  /** Where each note floats: for a teleport (driving on from there is what collects it). */
  readonly spots: readonly { x: number; z: number; band: string; bearing: number }[];
  /** The note board: where its reader stands, the pad of its title board, and how many boards are up. */
  readonly board: { x: number; z: number; pad: { x: number; z: number } | null; boards: number };
  /** The note that rides with the rover right now, as its card; null when none does. */
  readonly riding: CardData | null;
  /** Collect a note as driving through it does. */
  collect(index: number): void;
  /** Every note out on the rings again, and forgotten. */
  reset(): void;
}

export interface Notes extends System {
  readonly debug: NotesDebug;
}

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** `breath` is the site's slice point (`host.breath`). */
export async function createNotes(ctx: GameContext, breath: () => Promise<void>): Promise<Notes> {
  const section = ctx.content.college.notes;
  const items = section.items;
  const total = items.length;
  const spots: NoteSpot[] = noteSpots(total);
  const collected = notesCollected(ctx.content);
  const still = ctx.reducedMotion;
  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const tint = new THREE.Color(GLOW);
  const countHome = (): number => collected.reduce((sum, on) => sum + (on ? 1 : 0), 0);

  // A note over a gap could never be collected: the layout keeps to the lanes, and says so if it ever does not.
  spots.forEach((spot, i) => {
    if (!onDeck(ctx, spot.x, spot.z, 1.5)) console.warn(`[zemanister] saturn: note ${i + 1} floats over no deck at (${spot.x.toFixed(1)}, ${spot.z.toFixed(1)})`);
  });

  /** Each note as its card: the sender over it, the words as they were written. */
  const cards: CardData[] = items.map((note, i) => {
    const kicker = `A note from ${note.from}`;
    return { kicker: section.placeholder ? `${PLACEHOLDER_LABEL} · ${kicker}` : kicker, title: `Note ${i + 1} of ${total}`, body: note.body, accent: GLOW };
  });

  /* ------------------------------------------------------------- capsules */
  const group = new THREE.Group();
  group.name = 'saturn-notes';
  // Meant to be seen from across the ring, like the groove: not the far-cull's to hide.
  group.userData.selfCulled = true;
  ctx.scene.add(group);
  const frameGeometry = capsuleFrame();
  const coreGeometry = capsuleCore();
  const beamGeometry = columnGeometry();
  // White, with a colour per instance; the column additive, its fade in its vertex colours.
  const coreMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const beamMaterial = holo('#ffffff', 1).clone();
  beamMaterial.vertexColors = true;
  const count = Math.max(1, total);
  const frames = new THREE.InstancedMesh(frameGeometry, paintMaterial(), count);
  const cores = new THREE.InstancedMesh(coreGeometry, coreMaterial, count);
  const beams = new THREE.InstancedMesh(beamGeometry, beamMaterial, count);
  frames.name = 'note-frames';
  cores.name = 'note-lights';
  beams.name = 'note-columns';
  frames.castShadow = true;
  frames.count = cores.count = beams.count = total;
  // One batch spread round the whole ring, and a capsule that flies off leaves where it was
  // measured: always drawn (three draw calls) and never judged by its bounds.
  frames.frustumCulled = cores.frustumCulled = beams.frustumCulled = false;

  /** Seconds since each note was collected while it flies off; negative when it is not flying. */
  const flying = new Float32Array(total).fill(-1);
  const phase = new Float32Array(total);
  /** Unit vector from each note towards the board: the way it flies. */
  const home = noteBoardPlace(0, total).at;
  const toward = new Float32Array(total * 2);
  spots.forEach((spot, i) => {
    phase[i] = (i * 2.399) % (Math.PI * 2);
    const d = Math.hypot(home.x - spot.x, home.z - spot.z) || 1;
    toward[i * 2] = (home.x - spot.x) / d;
    toward[i * 2 + 1] = (home.z - spot.z) / d;
  });

  /** Stand capsule `i` at a height, a turn and a size, `along` metres towards the board. */
  const place = (i: number, y: number, yaw: number, size: number, along = 0): void => {
    const spot = spots[i];
    _quaternion.setFromAxisAngle(UP, yaw);
    _matrix.compose(_position.set(spot.x + toward[i * 2] * along, y, spot.z + toward[i * 2 + 1] * along), _quaternion, _scale.setScalar(size));
    frames.setMatrixAt(i, _matrix);
    cores.setMatrixAt(i, _matrix);
  };
  const light = (i: number, core: number, column: number): void => {
    cores.setColorAt(i, _color.copy(tint).multiplyScalar(core));
    beams.setColorAt(i, _color.copy(tint).multiplyScalar(column));
  };
  spots.forEach((spot, i) => {
    place(i, FLOAT, phase[i], collected[i] ? 0 : 1);
    light(i, collected[i] ? 0 : CORE, collected[i] ? 0 : COLUMN);
    beams.setMatrixAt(i, _matrix.makeScale(1, COLUMN_HEIGHT, 1).setPosition(spot.x, 0.04, spot.z));
  });
  const flush = (): void => {
    frames.instanceMatrix.needsUpdate = true;
    cores.instanceMatrix.needsUpdate = true;
    if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
    if (beams.instanceColor) beams.instanceColor.needsUpdate = true;
  };
  if (total > 0) {
    flush();
    beams.instanceMatrix.needsUpdate = true;
    group.add(frames, cores, beams);
  }
  await breath();

  /* ------------------------------------------------------------ the board */
  const boardPrompt = chapterPrompt(ctx, WORLD);
  let board: CardBoards | null = null;
  let boardDirty = false;
  /** Seconds until a note that was just collected has flown: its board goes up when it lands, not before. */
  let boardWait = 0;
  const standBoard = (): void => {
    board?.dispose();
    const homeCount = countHome();
    const title: CardData = {
      kicker: 'Ringside · notes from the circle',
      title: `${homeCount} of ${total} collected`,
      body:
        total === 0
          ? 'No notes are out on the rings yet.'
          : homeCount < total
            ? 'Notes float over the ice, all round the rings. Drive through one and it flies home to this board.'
            : 'Every note is home.',
      accent: GLOW,
    };
    const shown = cards.filter((_card, i) => collected[i]);
    const at = noteBoardPlace(shown.length, total);
    board = makeCardBoards(ctx, [title, ...shown], {
      at: at.at,
      heading: at.heading,
      layout: 'row',
      radius: at.radius,
      spacing: at.spacing,
      accent: GLOW,
      id: 'saturn:notes',
      placeholder: section.placeholder ? PLACEHOLDER_LABEL : undefined,
      // A note has no link of its own: its pad leads to the written page, at this world's chapter.
      prompt: boardPrompt,
      chapter: WORLD,
    });
    boardDirty = false;
  };
  standBoard();

  /* ------------------------------------------------- the card that rides */
  const rider: Interactable = { id: 'saturn-note-card', position: new THREE.Vector3(), radius: 4.5, prompt: 'Put the note away', yields: true, onActivate: () => putAway() };
  let riding = 0;
  let ridden = false;
  const putAway = (): void => {
    riding = 0;
    if (!ridden) return;
    ridden = false;
    ctx.interactions.remove(rider.id);
  };
  const ride = (index: number): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover) return;
    // Taken off and put back: the card on show is then drawn again with the new note.
    if (ridden) ctx.interactions.remove(rider.id);
    rider.card = cards[index];
    rider.position.copy(rover.position);
    ctx.interactions.add(rider);
    ridden = true;
    riding = Math.min(RIDE.most, Math.max(RIDE.least, 8 + items[index].body.length / RIDE.perSecond));
  };

  const collect = (index: number): void => {
    if (index < 0 || index >= total || collected[index]) return;
    collected[index] = true;
    markNote(ctx.content, index);
    const homeCount = countHome();
    if (still) {
      // No flight: it is simply gone from the ring, and on the board.
      place(index, FLOAT, phase[index], 0);
      light(index, 0, 0);
    } else {
      flying[index] = 0;
      light(index, CORE * 1.6, 0);
    }
    flush();
    // The existing chime, a step higher with every note brought home.
    audio()?.play('collect', { rate: 0.8 + 0.5 * (homeCount / Math.max(1, total)), volume: 0.8 });
    ride(index);
    boardDirty = true;
    boardWait = still ? 0 : FLY;
    if (homeCount === total) {
      ctx.events.emit('ui:notice', { text: total === 1 ? 'The note is home on the board at Ringside.' : `All ${total} notes are home on the board at Ringside.` });
      audio()?.tone(18, { voice: 'chime', volume: 0.6, delay: 0.35, duration: 3 });
      audio()?.tone(23, { voice: 'chime', volume: 0.5, delay: 0.6, duration: 3.5 });
    } else {
      ctx.events.emit('ui:notice', { text: `Note ${homeCount} of ${total} collected. It flies home to the board at Ringside.` });
    }
  };

  return {
    debug: {
      total,
      get collected() {
        return countHome();
      },
      get list() {
        return collected.slice();
      },
      spots: spots.map((spot) => ({ x: spot.x, z: spot.z, band: spot.band, bearing: spot.bearing })),
      get board() {
        return { x: home.x, z: home.z, pad: board?.spots[0]?.pad ?? null, boards: board?.cards.length ?? 0 };
      },
      get riding() {
        return ridden ? (rider.card ?? null) : null;
      },
      collect,
      reset() {
        forgetNotes();
        putAway();
        collected.fill(false);
        flying.fill(-1);
        for (let i = 0; i < total; i++) {
          place(i, FLOAT, phase[i], 1);
          light(i, CORE, COLUMN);
        }
        flush();
        standBoard();
      },
    },
    update(dt, elapsed) {
      board?.update(dt, elapsed);
      const rover = ctx.rover as RoverSystem | undefined;
      const here = rover !== undefined && !rover.stowed && !ctx.state.cinematic && ctx.worlds.current.id === WORLD;
      // A rover in the middle of a run has not come for the post.
      const free = here && ctx.activities.current === null;

      if (ridden) {
        riding -= dt;
        if (!rover || !free || riding <= 0) putAway();
        else rider.position.copy(rover.position);
      }

      if (rover && free) {
        const p = rover.position;
        // (And not from under the rings: a fallen rover is swept in beneath them.)
        if (p.y < REACH_UP && p.y > -1) {
          for (let i = 0; i < total; i++) {
            if (collected[i]) continue;
            const dx = spots[i].x - p.x;
            const dz = spots[i].z - p.z;
            if (dx * dx + dz * dz < REACH * REACH) collect(i);
          }
        }
        // A note came home: the board is stood again once the note has flown and the rover is near enough to see it.
        if (boardDirty) {
          boardWait -= dt;
          if (boardWait <= 0 && (home.x - p.x) ** 2 + (home.z - p.z) ** 2 < BOARD_NEAR * BOARD_NEAR) standBoard();
        }
      }

      if (still) return;
      let moved = false;
      for (let i = 0; i < total; i++) {
        if (flying[i] >= 0) {
          // Up and away towards the raft, shrinking as it goes.
          flying[i] += dt;
          const t = Math.min(1, flying[i] / FLY);
          if (t >= 1) {
            flying[i] = -1;
            place(i, FLOAT, 0, 0);
            cores.setColorAt(i, _color.setScalar(0));
            if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
          } else {
            place(i, FLOAT + 7 * t * (2 - t), phase[i] + elapsed * 0.6 + t * 9, 1 - t * t, 30 * t * t);
          }
          moved = true;
        } else if (!collected[i]) {
          // Still out: it bobs and turns slowly where it floats.
          place(i, FLOAT + Math.sin(elapsed * 1.3 + phase[i]) * 0.1, phase[i] + elapsed * 0.6, 1);
          moved = true;
        }
      }
      if (moved) {
        frames.instanceMatrix.needsUpdate = true;
        cores.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      putAway();
      board?.dispose();
      board = null;
      group.removeFromParent();
      frames.dispose();
      cores.dispose();
      beams.dispose();
      frameGeometry.dispose();
      coreGeometry.dispose();
      beamGeometry.dispose();
      coreMaterial.dispose();
      beamMaterial.dispose();
    },
  };
}

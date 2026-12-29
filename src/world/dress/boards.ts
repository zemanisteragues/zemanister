/**
 * Chapter boards: where a world's chapter about the owner is read (decision 10).
 *
 * Every world's landing place stands its chapter as a title board and one board (or plinth)
 * per card, each with a pad in front of it. Driving onto a pad shows the card on the HUD, as
 * the moon's places do; using it opens the card's link, or the written page at that world's
 * chapter, where the whole chapter is printed ('ui:chapter'). Under a placeholder the pad says
 * so: there is no story to read yet, only the chapter's place on the page.
 *
 *   const boards = makeChapterBoards(ctx, 'venus', { at: { x, z }, heading: 0 });   // inside the port's site
 *   return { update: boards.update, dispose: boards.dispose };
 *
 * THE WORDS come from the content and from nowhere else: `chapterCards(content, world)`, and
 * for the black hole the Now page (`content.now` and `nowCards`). A chapter the owner has not
 * written yet is a PLACEHOLDER: every board of it carries PLACEHOLDER_LABEL in a tag and is
 * drawn as a card set aside (dashed border, faint hatch), so it reads as waiting for its
 * text, never as broken. Nothing is filled in for them. Favourites are titles and names with
 * optional links: a board shows text only.
 *
 * COST. All the boards of a set share one text texture and one face mesh, their stands are
 * one painted mesh and one lit mesh, and their pads are the kit's pad row: about eight draw
 * calls however many cards the chapter has, with programs the kit has already compiled.
 *
 * `makeCardBoards` is the same thing for any list of cards (an activity's rules, a place's
 * notes); `makeChapterBoards` is that with a world's chapter.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PLACEHOLDER_LABEL, WORLDS, chapterCards, nowCards } from '../../config';
import type { CardData, GameContext, Interactable, System, WorldId } from '../../types';
import { KIT_COLORS as C, Sculpt, addStaticColliders, asProp, createPropSet, lit, makeBeaconPadRow, painted, type ColliderSpec } from '../props';
import { makeTextMaterial, makeTextPanelAtlas, type PanelAtlasCell } from '../text';

export interface CardBoardOptions {
  /**
   * Where the reader stands: the middle of the arc the boards are set round, or the spot a
   * row faces. Scene coordinates, on ground (a deck, on a world of decks).
   */
  at: { x: number; z: number };
  /** The way the reader looks at the boards (heading of types.ts: 0 looks north). Default 0. */
  heading?: number;
  /** 'arc': the boards stand on an arc round `at`. 'row': side by side on a straight line. Default 'arc'. */
  layout?: 'arc' | 'row';
  /** Distance from `at` to the boards, metres. Default: 9 for an arc (more for many cards), 8 for a row. */
  radius?: number;
  /** Metres between the middles of two neighbouring boards. Default 4.3. */
  spacing?: number;
  /** Small panels and pads for a tight arc between buildings. Keeps the text aspect ratio. */
  compact?: boolean;
  /** 'board': an upright panel on a post. 'plinth': a low lectern tilted back to be read from above. Default 'board'. */
  style?: 'board' | 'plinth';
  /** Colour of the trims, the pads and the cards. Default each card's own accent, else the kit's teal. */
  accent?: string;
  /** Prefix of the interactables' ids (unique across worlds). Default 'boards'. */
  id?: string;
  /** Every board is drawn as a card waiting for its text, with this word in its tag. */
  placeholder?: string;
  /** Verb on the HUD prompt of a card without a link. Default 'Read the full story'. */
  prompt?: string;
  /**
   * The world whose chapter these cards are: a card without a link then opens the written page
   * at that chapter ('ui:chapter'). Without it such a card opens the page at its top.
   */
  chapter?: WorldId;
  /** The stands are solid. Default true. */
  collide?: boolean;
  /** FOR REVIEW AIDS ONLY: the height the boards stand at, where that is not the terrain's (the gallery's deck). */
  y?: number;
}

export interface CardBoards extends System {
  /** Everything it drew, under `ctx.scene`. */
  readonly object: THREE.Group;
  /** The cards shown, in order: the first is on the title board. */
  readonly cards: readonly CardData[];
  /** Where each board stands and the way it faces, and where its pad lies. */
  readonly spots: readonly { x: number; z: number; heading: number; pad: { x: number; z: number } }[];
  /** Ids of the interactables, in the cards' order. */
  readonly ids: readonly string[];
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** A card board's panel, and the title board's, in metres. */
const CARD = { width: 2.7, height: 1.7 } as const;
const TITLE = { width: 4.6, height: 2.0 } as const;
/** The pad lies this far in front of its board. */
const PAD_OUT = 2.7;
/** What a pad offers where its card has no link of its own: the written page. */
const READ_PROMPT = 'Read the full story';
/**
 * The same pad under a chapter that is still a placeholder. There is no story to read yet: it
 * opens the page where that chapter stands, and the placeholder there says what is to come.
 */
const PLACEHOLDER_PROMPT = 'See this chapter on the page';

/**
 * The prompt of a pad that opens the written page at `world`'s chapter. For a pack that shows
 * a chapter's cards on something other than these boards (the black hole's pier panels).
 */
export function chapterPrompt(ctx: GameContext, world: WorldId): string {
  if (ctx.content.chapters[world].guide) return 'View world guide';
  const placeholder = world === 'blackhole' ? ctx.content.now.placeholder : ctx.content.chapters[world].placeholder;
  return placeholder ? PLACEHOLDER_PROMPT : READ_PROMPT;
}

/** A quad facing -Z with the atlas cell `uv` on it, appended to the arrays in the space `matrix` gives. */
function face(positions: number[], normals: number[], uvs: number[], indices: number[], matrix: THREE.Matrix4, w: number, h: number, uv: { u0: number; v0: number; u1: number; v1: number }): void {
  const base = positions.length / 3;
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 0, -1).transformDirection(matrix);
  // Seen from the -Z side the texture's left edge is at +X.
  const corners: [number, number, number, number][] = [
    [w / 2, -h / 2, uv.u0, uv.v0],
    [-w / 2, -h / 2, uv.u1, uv.v0],
    [-w / 2, h / 2, uv.u1, uv.v1],
    [w / 2, h / 2, uv.u0, uv.v1],
  ];
  for (const [x, y, u, v] of corners) {
    point.set(x, y, 0).applyMatrix4(matrix);
    positions.push(point.x, point.y, point.z);
    normals.push(normal.x, normal.y, normal.z);
    uvs.push(u, v);
  }
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * Stand a list of cards as boards. The first card goes on the larger title board, in the
 * middle (behind and above the others on an arc, with its pad on the reader's spot; first in
 * a row); the rest follow from the reader's left to right, each with its pad in front of it. A board whose spot has no ground under it is left out with a
 * warning: choose `at` so that the whole arc stands on ground.
 */
export function makeCardBoards(ctx: GameContext, cards: readonly CardData[], opts: CardBoardOptions): CardBoards {
  const props = createPropSet(ctx, `${opts.id ?? 'boards'}-boards`);
  const group = props.group;
  const heading = opts.heading ?? 0;
  const arc = (opts.layout ?? 'arc') === 'arc';
  const scale = opts.compact ? 0.68 : 1;
  const padOut = opts.compact ? 2.1 : PAD_OUT;
  const plinth = opts.style === 'plinth';
  const spacing = opts.spacing ?? 4.3;
  const rest = Math.max(0, cards.length - 1);
  const radius = opts.radius ?? (arc ? Math.max(9, (rest * spacing) / 2.2) : 8);
  const detail = ctx.quality.settings.detail;
  const prefix = opts.id ?? 'boards';
  const terrain = ctx.terrain;

  // The reader looks along `forward`; `right` is to the reader's right.
  const fx = -Math.sin(heading);
  const fz = -Math.cos(heading);
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);

  interface Board {
    card: CardData;
    title: boolean;
    x: number;
    z: number;
    /** Heading that turns its front towards the reader. */
    turn: number;
    pad: { x: number; z: number };
  }
  const boards: Board[] = [];
  cards.forEach((card, i) => {
    const title = i === 0;
    let x: number;
    let z: number;
    let turn: number;
    if (arc) {
      // The title stands in the middle, behind the cards; the cards fan out to both sides.
      const step = spacing / radius;
      const angle = title ? 0 : (i - 1 - (rest - 1) / 2) * step;
      const out = title ? radius + (rest > 0 ? 3.2 * scale : 0) : radius;
      const dx = fx * Math.cos(angle) + rx * Math.sin(angle);
      const dz = fz * Math.cos(angle) + rz * Math.sin(angle);
      x = opts.at.x + dx * out;
      z = opts.at.z + dz * out;
      turn = Math.atan2(dx, dz);
    } else {
      // Side by side: the title first, wider than the others.
      const along = title ? 0 : TITLE.width / 2 + 0.9 + (i - 1) * spacing + CARD.width / 2;
      const total = rest > 0 ? TITLE.width / 2 + 0.9 + (rest - 1) * spacing + CARD.width : TITLE.width / 2;
      const offset = along - (total - TITLE.width / 2) / 2;
      x = opts.at.x + fx * radius + rx * offset;
      z = opts.at.z + fz * radius + rz * offset;
      turn = Math.atan2(fx, fz);
    }
    // The pad lies in front of the board, towards the reader: forward(turn) points at them.
    // The title's, on an arc, is the reader's own spot: the cards stand between it and its board.
    const centred = arc && title && rest > 0;
    const px = centred ? opts.at.x : x - Math.sin(turn) * padOut;
    const pz = centred ? opts.at.z : z - Math.cos(turn) * padOut;
    if (opts.y === undefined && (terrain.surfaceAt(x, z) === 'void' || terrain.surfaceAt(px, pz) === 'void')) {
      console.warn(`[zemanister] ${prefix}: no ground for the board "${card.title}" at (${x.toFixed(1)}, ${z.toFixed(1)}); it is left out`);
      return;
    }
    boards.push({ card, title, x, z, turn, pad: { x: px, z: pz } });
  });

  /* ----------------------------------------------------------------- text */
  const cellWidth = detail >= 0.9 ? 640 : detail >= 0.6 ? 512 : 400;
  const cells: PanelAtlasCell[] = boards.map((board) => ({
    card: board.card,
    aspect: board.title ? TITLE.width / TITLE.height : CARD.width / CARD.height,
    width: board.title ? Math.round(cellWidth * 1.5) : undefined,
    style: { accent: opts.accent ?? board.card.accent, tag: opts.placeholder, draft: opts.placeholder !== undefined },
  }));
  const atlas = makeTextPanelAtlas(cells, { cellWidth });
  const textMaterial = makeTextMaterial(atlas.texture, { transparent: false, decal: true });

  /* --------------------------------------------------------------- stands */
  const solid = new Sculpt();
  const lights = new Sculpt();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const colliders: RAPIER.Collider[] = [];
  const matrix = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const origin = new THREE.Vector3();
  const tilt = plinth ? 0.62 : 0;

  boards.forEach((board, i) => {
    const w = (board.title ? TITLE.width : CARD.width) * scale;
    const h = (board.title ? TITLE.height : CARD.height) * scale;
    const accent = opts.accent ?? board.card.accent ?? C.teal;
    const y = opts.y ?? terrain.heightAt(board.x, board.z);
    // The board's own frame: its front (-Z) turned to the reader.
    const yaw = board.turn;
    quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    matrix.compose(origin.set(board.x, y, board.z), quaternion, one);
    solid.push({ p: [board.x, y, board.z], r: [0, yaw, 0] });
    lights.push({ p: [board.x, y, board.z], r: [0, yaw, 0] });
    const shapes: ColliderSpec[] = [];
    let cy: number;
    if (plinth && !board.title) {
      // A lectern: a block, and the panel leant back on it to be read from above.
      cy = 1.05;
      solid.box(w * 0.5, 0.16, 0.9, C.trim, { p: [0, 0.08, 0.1] });
      solid.box(w * 0.34, cy - 0.3, 0.5, C.hull, { p: [0, (cy - 0.3) / 2 + 0.1, 0.16] });
      solid.box(w * 0.38, 0.08, 0.56, accent, { p: [0, cy - 0.16, 0.16] });
      // From 3 cm up: on a deck nothing solid lies in the floor.
      shapes.push({ shape: 'box', half: [w * 0.25, 0.065, 0.45], at: [0, 0.095, 0.1] }, { shape: 'box', half: [w / 2, h / 2, 0.08], at: [0, cy, 0], rot: [tilt, 0, 0] });
    } else {
      // On an arc the title shows over the heads of the cards in front of it.
      const clear = board.title ? (arc && rest > 0 ? 2.55 : 1.05) : 0.95;
      cy = clear + h / 2;
      const legs = board.title ? [-w * 0.3, w * 0.3] : [0];
      for (const lx of legs) {
        solid.box(board.title ? 0.8 : 1.5, 0.14, 0.8, C.trim, { p: [lx, 0.07, 0.16] });
        solid.box(0.44, 0.1, 0.44, C.hull, { p: [lx, 0.19, 0.16] });
        solid.box(0.18, cy - 0.1, 0.18, C.trim, { p: [lx, (cy - 0.1) / 2 + 0.1, 0.16] });
        solid.beam([lx, 0.14, 0.5], [lx, clear + h * 0.2, 0.2], 0.08, 0.08, C.trimLight);
        // From 3 cm up: on a deck nothing solid lies in the floor.
        shapes.push({ shape: 'box', half: [0.4, 0.055, 0.4], at: [lx, 0.085, 0.16] }, { shape: 'box', half: [0.1, cy / 2 - 0.02, 0.1], at: [lx, cy / 2 + 0.02, 0.16] });
      }
      shapes.push({ shape: 'box', half: [w / 2 + 0.14, h / 2 + 0.14, 0.09], at: [0, cy, 0] });
    }
    // The panel: a hull frame, a dark back, an accent bar along its top edge.
    solid.push({ p: [0, cy, 0], r: [tilt, 0, 0] });
    lights.push({ p: [0, cy, 0], r: [tilt, 0, 0] });
    solid.box(w + 0.28, h + 0.28, 0.12, C.hull, { p: [0, 0, 0.02] });
    solid.box(w + 0.08, h + 0.08, 0.03, C.trim, { p: [0, 0, -0.045] });
    solid.box(w * 0.86, h * 0.76, 0.05, C.shade, { p: [0, 0, 0.09] });
    lights.box(w + 0.1, 0.05, 0.03, '#ffffff', { p: [0, h / 2 + 0.085, -0.05] });
    if (board.title) for (const side of [-1, 1]) lights.box(0.05, h + 0.1, 0.03, '#ffffff', { p: [side * (w / 2 + 0.085), 0, -0.05] });
    solid.pop().pop();
    lights.pop().pop();

    local.makeRotationX(tilt).setPosition(0, cy, 0);
    local.premultiply(matrix);
    // A hair in front of its backing plate.
    face(positions, normals, uvs, indices, local.multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.064)), w, h, atlas.cells[i]);

    if (opts.collide ?? true) {
      const stand = asProp(new THREE.Object3D(), 'card-board', shapes);
      stand.position.set(board.x, y, board.z);
      stand.rotation.y = yaw;
      colliders.push(...addStaticColliders(ctx, stand));
    }
  });

  const standGeometry = solid.build();
  const lightGeometry = lights.build();
  const faceGeometry = new THREE.BufferGeometry();
  faceGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  faceGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  faceGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  faceGeometry.setIndex(indices);
  faceGeometry.computeBoundingSphere();
  const stands = painted(standGeometry);
  stands.name = `${prefix}-stands`;
  const trims = lit(lightGeometry, opts.accent ?? boards[0]?.card.accent ?? C.teal, 1.6);
  trims.name = `${prefix}-trims`;
  const faces = new THREE.Mesh(faceGeometry, textMaterial);
  faces.name = `${prefix}-faces`;
  if (boards.length > 0) group.add(stands, trims, faces);

  /* ----------------------------------------------------------------- pads */
  const ids = boards.map((_board, i) => `${prefix}:${i}`);
  // The kit's pad row: every pad of the set in four draw calls, each lit while its card is up.
  const pads = boards.map((board) => new THREE.Vector3(board.pad.x, opts.y ?? terrain.heightAt(board.pad.x, board.pad.z), board.pad.z));
  const row = boards.length > 0 ? props.add(makeBeaconPadRow(pads, { radius: opts.compact ? 0.75 : 1.15, color: opts.accent ?? boards[0].card.accent ?? C.teal })) : null;
  // Without a link of its own a card leads to the written page: to its world's chapter there,
  // where the whole chapter is printed, when the cards are a chapter's.
  const chapter = opts.chapter;
  const openPage = chapter ? (): void => ctx.events.emit('ui:chapter', { world: chapter }) : (): void => ctx.events.emit('ui:page');
  boards.forEach((board, i) => {
    const link = board.card.links?.[0];
    const item: Interactable = {
      id: ids[i],
      position: pads[i],
      radius: opts.compact ? 1.8 : 2.3,
      prompt: link ? link.label : (opts.prompt ?? READ_PROMPT),
      card: board.card,
      href: link?.href,
      onActivate: link ? undefined : openPage,
      onFocus: () => row?.setActive(i, true),
      onBlur: () => row?.setActive(i, false),
    };
    ctx.interactions.add(item);
  });

  return {
    object: group,
    cards: boards.map((board) => board.card),
    spots: boards.map((board) => ({ x: board.x, z: board.z, heading: board.turn, pad: board.pad })),
    ids,
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      for (const id of ids) ctx.interactions.remove(id);
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      props.dispose();
      standGeometry.dispose();
      lightGeometry.dispose();
      faceGeometry.dispose();
      textMaterial.dispose();
      atlas.dispose();
    },
  };
}

export interface ChapterBoardOptions extends Omit<CardBoardOptions, 'placeholder' | 'accent' | 'id' | 'chapter'> {
  /** Default: the world's accent colour. */
  accent?: string;
  /** Default `<world>:chapter`. */
  id?: string;
}

/** A world's chapter as the cards its boards show: the first is the title board's. */
export function chapterBoardCards(ctx: GameContext, world: WorldId): { cards: CardData[]; placeholder: boolean } {
  const content = ctx.content;
  if (world !== 'blackhole') return { cards: chapterCards(content, world), placeholder: content.chapters[world].placeholder };
  // The black hole's chapter is the Now page: its headline and summary head the cards.
  const now = content.now;
  const name = content.chapters.blackhole.title;
  return {
    cards: [{ kicker: now.placeholder ? `${PLACEHOLDER_LABEL} · ${name}` : name, title: now.headline, body: now.summary }, ...nowCards(content)],
    placeholder: now.placeholder,
  };
}

/**
 * The chapter about the owner that is read at `world`'s landing place, as boards: a title
 * board (the chapter's title and intro) and one board per card, in the world's accent colour.
 * Build it inside the port's site, on the port's level ground, clear of the pad's ring and of
 * the lane (`makePort` names a spot for it). It shows every card of the chapter.
 */
export function makeChapterBoards(ctx: GameContext, world: WorldId, opts: ChapterBoardOptions): CardBoards {
  const { cards, placeholder } = chapterBoardCards(ctx, world);
  const accent = opts.accent ?? WORLDS[world].words.accent;
  return makeCardBoards(
    ctx,
    cards.map((card) => ({ ...card, accent })),
    {
      ...opts,
      accent,
      id: opts.id ?? `${world}:chapter`,
      placeholder: placeholder ? PLACEHOLDER_LABEL : undefined,
      chapter: world,
      prompt: opts.prompt ?? chapterPrompt(ctx, world),
    },
  );
}

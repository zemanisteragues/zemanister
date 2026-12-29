/**
 * THE PROJECT YARD: one stand per project, which the visitor switches on.
 *
 * The stands ring the yard, open towards the walk that leads in. Each is dark until the rover
 * is driven onto its pad and the pad is used: then its trims and the figure over it light up
 * in the project's own colour, the figure lifts off its emitter and turns, the screen on its
 * desk shows the project's card, and from then on the pad shows that card on the HUD and opens
 * the project's first link (the written portfolio, for a project with no page of its own, as
 * on the moon's Hangar Row; the stand of this site itself, while it has no link, points to the
 * workshop east of the landing pad instead). What was switched on stays on between visits
 * (store.ts) and goes dark again when the visitor clears the records while this yard is
 * built. A board by the way in keeps count: "n of N switched on".
 *
 * THE WORDS are the content's and nothing else: the title, kicker, summary, year, tags and
 * links of each `content.projects` entry. The figures illustrate nothing, because nothing in
 * the content says what a project looks like: three plain ones (rings that turn inside one
 * another, a column of slabs that rises, a round of lit panels) are dealt out in turn.
 *
 * COST. The stands are one painted mesh. Their trims are one self-lit mesh whose vertex
 * colours carry each stand's light. Their screens are one mesh over one atlas texture (a dark
 * stand's screen is left out of the index, so the dark glass behind it shows). The figures
 * are two instanced meshes, rings and blocks, with a colour each. The pads are the kit's pad
 * row. A dozen draw calls and a few more for the board and the mast, however many projects
 * there are, all with programs the kit has parked. Nothing is written to a buffer while
 * nothing changes: a figure's matrices only while its stand is on and the yard awake, colours
 * only while a stand is lighting up or going dark.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Project } from '../../../content';
import { CHECKLIST } from '../../../contract/checklist';
import { WORKSHOP } from '../../../contract/workshop';
import type { CardData, GameContext, Interactable, System } from '../../../types';
import type { Band, Beings, SpotDef } from '../../../world/life';
import { glow } from '../../../world/materials';
import {
  KIT_COLORS as C,
  Sculpt,
  addStaticColliders,
  asProp,
  createPropSet,
  headingTo,
  kitSeg,
  makeBeaconPadRow,
  makeBillboard,
  makeMast,
  painted,
  type ColliderSpec,
} from '../../../world/props';
import { makeTextMaterial, makeTextPanelAtlas } from '../../../world/text';
import { EXHIBITS, LIGHT, ringSpot } from './layout';
import { readSwitched, writeSwitched } from './store';
import { standUshers, type Footprint } from './ushers';

/**
 * More projects than this do not fit round the yard: the rest are left to the moon's Hangar Row and the written page.
 * The number lives in src/contract/checklist.ts (`CHECKLIST.shown.projects`): the reader's checklist counts exactly the stands that are stood.
 */
const MOST = CHECKLIST.shown.projects;
/** The stands stand on a ring of this radius, which is left open for this much of a turn towards the way in. */
const RING = 8.6;
const ENTRY = (100 * Math.PI) / 180;
/** A stand's pad lies this far in front of it, towards the middle of the yard. */
const PAD_OUT = 3.1;
/** The desk's screen: its size, where its middle is in the stand's own space (front is -Z), and how far it leans back. */
const SCREEN = { width: 2.4, height: 1.35, y: 1.02, z: -0.5, tilt: 0.55 } as const;
/** The column the figure floats over: its footprint, where it stands behind the desk, and the height of its top. */
const COLUMN = { width: 1, depth: 0.9, z: 0.45, top: 1.7 } as const;
/** The emitter's top above the column's, and how high over it a lit figure floats. */
const EMITTER = 0.2;
const FLOAT = 1.05;
/** Seconds a stand takes to light up or go dark, and the share of that at which its screen comes on. */
const RISE = 1.1;
const SCREEN_AT = 0.4;
/** What a dark stand's trims and figure are painted, and how far above the plain colour the lit ones are driven (HDR: they bloom). */
const TRIM_DARK = '#1b2130';
const FIGURE_DARK = '#2a3040';
const TRIM_GAIN = 1.7;
const FIGURE_GAIN = 1.5;

/** The three figures: rings (radii), slabs and panels (how many). */
const RINGS = [0.62, 0.47, 0.32] as const;
const SLABS = 5;
const PANELS = 4;
/** How fast each ring tumbles and swings, radians a second. */
const TUMBLE = [0.7, 1.1, -1.5] as const;
const SWING = [0.9, -1.3, 1.7] as const;

const SWITCH_PROMPT = 'Switch on';
/** What a lit stand's pad offers for a project with no page of its own: the written portfolio, as on Hangar Row. */
const READ_PROMPT = 'Read the full story';
/** What the lit stand of this very site offers while it has no link: the way to the workshop (pack/workshop.ts). */
const WORKSHOP_PROMPT = 'See how it is made';

/** Lying flat: how a ring and a panel rest on the emitter. */
const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
const UP = new THREE.Vector3(0, 1, 0);
const _matrix = new THREE.Matrix4();
const _at = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _spun = new THREE.Quaternion();
const _size = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

const ease = (k: number): number => k * k * (3 - 2 * k);
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** One stand, and where its parts lie in the shared meshes. */
interface Stand {
  readonly project: Project;
  /** What its screen and the HUD show once it is on. */
  readonly card: CardData;
  readonly item: Interactable;
  /** Where the figure rests: the top of the emitter. */
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  /** Which figure, and its first instance in that figure's mesh. */
  readonly kind: 0 | 1 | 2;
  readonly first: number;
  /** Its vertices in the trims' mesh: the first, and how many. */
  readonly from: number;
  readonly count: number;
  /** Its colour as the lit trims and the lit figure carry it. */
  readonly trim: THREE.Color;
  readonly figure: THREE.Color;
  on: boolean;
  /** 0 dark … 1 lit: follows `on` over RISE seconds. */
  level: number;
  /** Seconds its figure has turned for. */
  spin: number;
  /** Its screen is drawn. */
  screen: boolean;
}

/** What a test reads (`window.__zemanister.systems['ceres:projects']`). */
export interface Yard extends System {
  /** Stands there are, and how many of them are on. */
  readonly total: number;
  readonly on: number;
  /** Every stand in order: its project, where its pad lies, the id of its interactable and whether it is on. Allocates: not for per-frame use. */
  readonly stands: readonly { id: string; title: string; pad: { x: number; z: number }; interactable: string; on: boolean }[];
  /** How many Ushers stand by it. */
  readonly ushers: number;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** The solid parts of one stand, in its own space: a footing, the column with its emitter, and the desk. */
function sculptStand(s: Sculpt): void {
  s.box(2.7, 0.16, 2, C.trim, { p: [0, 0.08, -0.05] });
  s.box(COLUMN.width, COLUMN.top - 0.16, COLUMN.depth, C.hull, { p: [0, 0.16 + (COLUMN.top - 0.16) / 2, COLUMN.z] });
  s.box(COLUMN.width + 0.14, 0.1, COLUMN.depth + 0.14, C.trim, { p: [0, COLUMN.top + 0.05, COLUMN.z] });
  s.cyl(0.4, 0.48, EMITTER - 0.1, kitSeg(12, 8), C.trimLight, { p: [0, COLUMN.top + 0.1 + (EMITTER - 0.1) / 2, COLUMN.z] });
  // The desk: a framed dark glass leant back to be read from the rover, on two struts.
  for (const side of [-1, 1]) s.box(0.14, SCREEN.y, 0.14, C.trim, { p: [side * 0.8, 0.1 + SCREEN.y / 2, SCREEN.z + 0.12] });
  s.push({ p: [0, SCREEN.y, SCREEN.z], r: [SCREEN.tilt, 0, 0] });
  s.box(SCREEN.width + 0.24, SCREEN.height + 0.24, 0.1, C.hull, { p: [0, 0, 0.03] });
  s.box(SCREEN.width + 0.06, SCREEN.height + 0.06, 0.03, C.trim, { p: [0, 0, -0.035] });
  s.pop();
}

/** What lights up on one stand, in its own space: a line round the screen, a band and a ring where the figure stands, a line along the footing. */
function sculptTrims(l: Sculpt): void {
  l.push({ p: [0, SCREEN.y, SCREEN.z], r: [SCREEN.tilt, 0, 0] });
  for (const edge of [-1, 1]) l.box(SCREEN.width + 0.14, 0.05, 0.03, '#ffffff', { p: [0, edge * (SCREEN.height / 2 + 0.085), -0.04] });
  for (const side of [-1, 1]) l.box(0.05, SCREEN.height + 0.22, 0.03, '#ffffff', { p: [side * (SCREEN.width / 2 + 0.085), 0, -0.04] });
  l.pop();
  l.box(COLUMN.width + 0.04, 0.07, COLUMN.depth + 0.04, '#ffffff', { p: [0, COLUMN.top - 0.22, COLUMN.z] });
  l.torus(0.33, 0.035, 5, kitSeg(16, 8), '#ffffff', { p: [0, COLUMN.top + EMITTER + 0.015, COLUMN.z], r: [Math.PI / 2, 0, 0] });
  l.box(1.7, 0.04, 0.05, '#ffffff', { p: [0, 0.18, -1.02] });
}

/** What stops the rover: the footing, the column and the desk. */
const SHAPES: ColliderSpec[] = [
  { shape: 'box', half: [1.35, 0.08, 1], at: [0, 0.08, -0.05] },
  { shape: 'box', half: [COLUMN.width / 2, COLUMN.top / 2, COLUMN.depth / 2], at: [0, COLUMN.top / 2, COLUMN.z] },
  { shape: 'box', half: [SCREEN.width / 2 + 0.12, SCREEN.height / 2 + 0.12, 0.07], at: [0, SCREEN.y, SCREEN.z], rot: [SCREEN.tilt, 0, 0] },
];

/** The yard. `breath` is the slice point between its pieces (the site's own), told what comes next so that the loader can time each. */
export async function createYard(ctx: GameContext, folk: Beings | null, breath: (label?: string) => Promise<void>): Promise<Yard> {
  const place = EXHIBITS.projects;
  const props = createPropSet(ctx, 'ceres-yard');
  const terrain = ctx.terrain;
  const still = ctx.reducedMotion;
  const detail = ctx.quality.settings.detail;
  const projects = ctx.content.projects.slice(0, MOST);
  if (ctx.content.projects.length > MOST) console.warn(`[zemanister] ${place.site}: there is room for ${MOST} stands; ${ctx.content.projects.length - MOST} projects are left out`);
  const total = projects.length;
  const remembered = readSwitched();

  /* ------------------------------------------------------------- the ring */
  const step = total > 0 ? (Math.PI * 2 - ENTRY) / total : 0;
  /** Straight on is 0, the way in is half a turn: the stands go round from the left of the way in to its right. */
  const angleOf = (i: number): number => -(Math.PI - ENTRY / 2) + (i + 0.5) * step;
  // Many stands bring their pads close together: smaller pads then, each reaching no further than half way to the next.
  const pitch = total > 1 ? step * (RING - PAD_OUT) : Infinity;
  const padRadius = Math.min(1.25, pitch * 0.46);
  const reach = Math.min(2.2, Math.max(padRadius + 0.3, pitch * 0.55));

  const solid = new Sculpt();
  const lights = new Sculpt();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colliders: RAPIER.Collider[] = [];
  const footprints: Footprint[] = [];
  const stands: Stand[] = [];
  const pads: THREE.Vector3[] = [];
  const frame = new THREE.Matrix4();
  const desk = new THREE.Matrix4();
  const corner = new THREE.Vector3();
  const normal = new THREE.Vector3();
  let vertices = 0;
  let ringCount = 0;
  let blockCount = 0;

  projects.forEach((project, i) => {
    const angle = angleOf(i);
    const { x, z } = ringSpot(place, RING, angle);
    const y = terrain.heightAt(x, z);
    const yaw = headingTo(x, z, place.x, place.z);
    const pad = ringSpot(place, RING - PAD_OUT, angle);
    pads.push(new THREE.Vector3(pad.x, terrain.heightAt(pad.x, pad.z), pad.z));

    solid.push({ p: [x, y, z], r: [0, yaw, 0] });
    sculptStand(solid);
    solid.pop();

    // Its trims by themselves first: where they lie in the shared mesh is what lets one stand light up.
    const own = new Sculpt().push({ p: [x, y, z], r: [0, yaw, 0] });
    sculptTrims(own);
    const trims = own.build();
    const count = trims.getAttribute('position').count;
    lights.merge(trims);
    trims.dispose();

    // The screen: a quad a hair in front of the dark glass, the left edge of its card at +X (it is read from -Z).
    frame.makeRotationY(yaw).setPosition(x, y, z);
    desk.makeRotationX(SCREEN.tilt).setPosition(0, SCREEN.y, SCREEN.z).premultiply(frame);
    normal.set(0, 0, -1).transformDirection(desk);
    for (const [cx, cy] of [[1, -1], [-1, -1], [-1, 1], [1, 1]] as const) {
      corner.set((cx * SCREEN.width) / 2, (cy * SCREEN.height) / 2, -0.056).applyMatrix4(desk);
      positions.push(corner.x, corner.y, corner.z);
      normals.push(normal.x, normal.y, normal.z);
    }

    const body = asProp(new THREE.Object3D(), 'project-stand', SHAPES);
    body.position.set(x, y, z);
    body.rotation.y = yaw;
    colliders.push(...addStaticColliders(ctx, body));
    footprints.push([x, z, 1.6]);

    const accent = project.accent || LIGHT;
    const kind = (i % 3) as 0 | 1 | 2;
    const parts = kind === 0 ? RINGS.length : kind === 1 ? SLABS : PANELS;
    const first = kind === 0 ? ringCount : blockCount;
    if (kind === 0) ringCount += parts;
    else blockCount += parts;
    const on = remembered.has(project.id);
    stands.push({
      project,
      card: {
        kicker: project.kicker,
        title: project.title,
        body: project.summary,
        facts: [{ label: 'Timeline', value: project.year }],
        tags: project.tags,
        links: project.links,
        accent,
      },
      item: { id: `${place.site}:${i}`, position: pads[i], radius: reach, prompt: SWITCH_PROMPT },
      ax: x + Math.sin(yaw) * COLUMN.z,
      ay: y + COLUMN.top + EMITTER,
      az: z + Math.cos(yaw) * COLUMN.z,
      kind,
      first,
      from: vertices,
      count,
      trim: new THREE.Color(accent).multiplyScalar(TRIM_GAIN),
      figure: new THREE.Color(accent).multiplyScalar(FIGURE_GAIN),
      on,
      level: on ? 1 : 0,
      // Each starts somewhere else in its turn, so that no two move in step.
      spin: 0.9 + i * 1.7,
      screen: false,
    });
    vertices += count;
  });

  const standGeometry = solid.build();
  const trimGeometry = lights.build();
  // The kit's batch program: self-lit, the colour in the vertices.
  const trimMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const trimColors = trimGeometry.getAttribute('color') as THREE.BufferAttribute;
  const standMesh = painted(standGeometry);
  standMesh.name = 'ceres-yard-stands';
  const trimMesh = new THREE.Mesh(trimGeometry, trimMaterial);
  trimMesh.name = 'ceres-yard-trims';
  if (total > 0) props.group.add(standMesh, trimMesh);
  await breath('ceres:projects screens');

  /* ---------------------------------------------------------- the screens */
  // One texture for every card. What the screen prints is the card without its year and its links: those are the HUD's.
  const cellWidth = detail >= 0.9 ? 640 : detail >= 0.6 ? 512 : 400;
  const atlas = makeTextPanelAtlas(
    stands.map((stand, i) => ({
      card: { kicker: stand.card.kicker, title: stand.card.title, body: stand.card.body, tags: stand.card.tags },
      aspect: SCREEN.width / SCREEN.height,
      style: { accent: stand.card.accent, index: i + 1 },
    })),
    { cellWidth },
  );
  for (const cell of atlas.cells) uvs.push(cell.u0, cell.v0, cell.u1, cell.v0, cell.u1, cell.v1, cell.u0, cell.v1);
  const faceGeometry = new THREE.BufferGeometry();
  faceGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  faceGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  faceGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // Six indices a screen, all naught (two triangles of no size) while its stand is dark.
  const faceIndex = new THREE.BufferAttribute(new Uint16Array(Math.max(1, total) * 6), 1);
  faceGeometry.setIndex(faceIndex);
  if (total > 0) faceGeometry.computeBoundingSphere();
  const faceMaterial = makeTextMaterial(atlas.texture, { transparent: false, decal: true });
  const faces = new THREE.Mesh(faceGeometry, faceMaterial);
  faces.name = 'ceres-yard-screens';
  faces.visible = false;
  if (total > 0) props.group.add(faces);
  await breath('ceres:projects figures');

  /* ---------------------------------------------------------- the figures */
  const ringGeometry = new THREE.TorusGeometry(1, 0.09, 6, kitSeg(24, 12));
  const blockGeometry = new THREE.BoxGeometry(1, 1, 1);
  // Self-lit and white: each instance carries its own colour, as the pads' rings do.
  const rings = ringCount > 0 ? new THREE.InstancedMesh(ringGeometry, glow('#ffffff', 1), ringCount) : null;
  const blocks = blockCount > 0 ? new THREE.InstancedMesh(blockGeometry, glow('#ffffff', 1), blockCount) : null;
  if (rings) rings.name = 'ceres-yard-rings';
  if (blocks) blocks.name = 'ceres-yard-blocks';
  let ringsMoved = false;
  let blocksMoved = false;
  let ringsTinted = false;
  let blocksTinted = false;
  let trimsTinted = false;
  let screensChanged = false;
  const trimDark = new THREE.Color(TRIM_DARK);
  const figureDark = new THREE.Color(FIGURE_DARK);

  /** Put a stand's figure where its level and its turn have it: at rest on the emitter when dark, afloat and turning when lit. */
  function pose(stand: Stand): void {
    const k = ease(stand.level);
    const t = stand.spin;
    if (stand.kind === 0) {
      // Rings inside one another, each tumbling and swinging at its own rate.
      if (!rings) return;
      for (let j = 0; j < RINGS.length; j++) {
        _spun.setFromEuler(_euler.set(Math.PI / 2 + t * TUMBLE[j] + j * 0.7, t * SWING[j] + j * 1.1, 0, 'YXZ'));
        _turn.copy(FLAT).slerp(_spun, k);
        _at.set(stand.ax, stand.ay + mix(0.07 + j * 0.02, FLOAT, k), stand.az);
        rings.setMatrixAt(stand.first + j, _matrix.compose(_at, _turn, _size.setScalar(RINGS[j])));
      }
      ringsMoved = true;
      return;
    }
    if (!blocks) return;
    if (stand.kind === 1) {
      // A column of slabs: stacked on the emitter when dark, risen and turning against one another when lit.
      for (let j = 0; j < SLABS; j++) {
        const width = 0.66 - 0.08 * j;
        const lift = 0.3 + j * 0.36 + (still ? 0 : 0.05 * Math.sin(t * 1.4 + j * 0.9));
        _turn.setFromAxisAngle(UP, k * t * (0.5 + 0.2 * j) * (j % 2 === 0 ? 1 : -1));
        _at.set(stand.ax, stand.ay + mix(0.05 + j * 0.1, lift, k), stand.az);
        blocks.setMatrixAt(stand.first + j, _matrix.compose(_at, _turn, _size.set(width, 0.09, width)));
      }
    } else {
      // A round of panels: lying in a pile when dark, upright and going round when lit.
      for (let j = 0; j < PANELS; j++) {
        const round = t * 0.7 + (j * Math.PI) / 2;
        const out = 0.52 * k;
        const lift = FLOAT * 0.95 + (still ? 0 : 0.07 * Math.sin(t * 1.1 + j * 1.6));
        _turn.copy(FLAT).slerp(_spun.setFromAxisAngle(UP, round), k);
        _at.set(stand.ax + Math.sin(round) * out, stand.ay + mix(0.025 + j * 0.045, lift, k), stand.az + Math.cos(round) * out);
        blocks.setMatrixAt(stand.first + j, _matrix.compose(_at, _turn, _size.set(0.5, 0.7, 0.035)));
      }
    }
    blocksMoved = true;
  }

  /** Paint a stand as lit as its level says: its trims, its figure, and its screen once it is well on its way. */
  function paint(stand: Stand, index: number): void {
    const k = ease(stand.level);
    _color.copy(trimDark).lerp(stand.trim, k);
    for (let v = stand.from; v < stand.from + stand.count; v++) trimColors.setXYZ(v, _color.r, _color.g, _color.b);
    trimsTinted = true;
    _color.copy(figureDark).lerp(stand.figure, k);
    if (stand.kind === 0 && rings) {
      for (let j = 0; j < RINGS.length; j++) rings.setColorAt(stand.first + j, _color);
      ringsTinted = true;
    } else if (stand.kind !== 0 && blocks) {
      const parts = stand.kind === 1 ? SLABS : PANELS;
      for (let j = 0; j < parts; j++) blocks.setColorAt(stand.first + j, _color);
      blocksTinted = true;
    }
    const show = stand.level >= SCREEN_AT;
    if (show === stand.screen) return;
    stand.screen = show;
    const base = index * 4;
    const order = show ? [base, base + 1, base + 2, base, base + 2, base + 3] : [0, 0, 0, 0, 0, 0];
    for (let n = 0; n < 6; n++) faceIndex.setX(index * 6 + n, order[n]);
    screensChanged = true;
  }

  /** Hand what `pose` and `paint` wrote to the GPU. */
  function flush(): void {
    if (rings && ringsMoved) rings.instanceMatrix.needsUpdate = true;
    if (blocks && blocksMoved) blocks.instanceMatrix.needsUpdate = true;
    if (rings?.instanceColor && ringsTinted) rings.instanceColor.needsUpdate = true;
    if (blocks?.instanceColor && blocksTinted) blocks.instanceColor.needsUpdate = true;
    if (trimsTinted) trimColors.needsUpdate = true;
    if (screensChanged) {
      faceIndex.needsUpdate = true;
      faces.visible = stands.some((stand) => stand.screen);
    }
    ringsMoved = blocksMoved = ringsTinted = blocksTinted = trimsTinted = screensChanged = false;
  }

  // Bounds are taken once with every figure afloat, its widest; what moves afterwards stays inside.
  for (const stand of stands) {
    const level = stand.level;
    stand.level = 1;
    pose(stand);
    stand.level = level;
  }
  for (const mesh of [rings, blocks]) {
    if (!mesh) continue;
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 1;
    props.group.add(mesh);
  }
  stands.forEach((stand, i) => {
    pose(stand);
    paint(stand, i);
  });
  flush();
  await breath('ceres:projects pads');

  /* ------------------------------------------------- the pads and the count */
  const countOn = (): number => stands.reduce((sum, stand) => sum + (stand.on ? 1 : 0), 0);
  const countCard = (): CardData => {
    const on = countOn();
    const body = total === 0 ? 'There is nothing here to switch on yet.' : on === total ? 'Every project is switched on.' : 'Drive onto a pad and use it to switch its project on.';
    return { kicker: place.name, title: `${on} of ${total} switched on`, body, accent: LIGHT };
  };
  // By the way in, to the right of whoever arrives, turned to meet them.
  const boardAt = ringSpot(place, 10.2, Math.PI - 0.55);
  const board = makeBillboard({ width: 3.2, height: 1.8, clearance: 1.2, color: LIGHT, card: countCard() });
  props.place(board, { ...boardAt, heading: headingTo(boardAt.x, boardAt.z, place.gate.x, place.gate.z) });
  footprints.push([boardAt.x, boardAt.z, 2.1]);
  // The yard's mast, across the way in from the board: what shows of the place from the Commons.
  const mastAt = ringSpot(place, 10.4, -(Math.PI - 0.55));
  props.place(makeMast({ height: 9, color: LIGHT }), mastAt);
  footprints.push([mastAt.x, mastAt.z, 1.8]);

  const row = total > 0 ? props.add(makeBeaconPadRow(pads, { radius: padRadius, color: LIGHT })) : null;
  const openPage = (): void => ctx.events.emit('ui:page');
  /** The stand of this very site has no page to open: it points at the place that shows how it is built. */
  const pointToWorkshop = (): void => {
    ctx.audio?.play('ping');
    ctx.events.emit('ui:notice', { text: 'The Workshop is by the landing pad: look for the copper mast east of it.' });
  };

  /** Give a stand's pad what it offers now: the switch while dark, the card and the project's first link once lit. */
  function arm(stand: Stand): void {
    const item = stand.item;
    if (stand.on) {
      const link = stand.project.links[0];
      // A link the owner adds later wins, as for every project.
      const made = link === undefined && stand.project.id === WORKSHOP.project;
      item.card = stand.card;
      item.prompt = link ? link.label : made ? WORKSHOP_PROMPT : READ_PROMPT;
      item.href = link?.href;
      item.onActivate = link ? undefined : made ? pointToWorkshop : openPage;
    } else {
      item.card = undefined;
      item.prompt = SWITCH_PROMPT;
      item.href = undefined;
      item.onActivate = () => switchOn(stand);
    }
    // What the HUD shows is the pad as it read when the rover came onto it: show it again, as it reads now.
    if (ctx.interactions.focused === item) ctx.events.emit('interact:focus', { item });
  }

  function switchOn(stand: Stand): void {
    if (stand.on) return;
    stand.on = true;
    remembered.add(stand.project.id);
    writeSwitched(remembered);
    arm(stand);
    board.setCard(countCard());
    // A rising figure, a step higher for every stand that is on.
    const on = countOn();
    const root = 11 + Math.min(on, 8);
    ctx.audio?.tone(root, { voice: 'chime', volume: 0.55 });
    ctx.audio?.tone(root + 2, { voice: 'chime', volume: 0.5, delay: 0.14 });
    ctx.audio?.tone(root + 4, { voice: 'chime', volume: 0.55, delay: 0.28 });
    if (on === total) ctx.events.emit('ui:notice', { text: 'Every project in the yard is switched on' });
  }

  stands.forEach((stand, i) => {
    stand.item.onFocus = () => row?.setActive(i, true);
    stand.item.onBlur = () => row?.setActive(i, false);
    arm(stand);
    ctx.interactions.add(stand.item);
  });

  // The switches go with the records: dark again when those are cleared (the test the count of knocked-over props uses).
  const offRecords = ctx.events.on('activity:records', () => {
    if (!ctx.activities.defs.every((def) => ctx.activities.record(def.id).plays === 0)) return;
    if (remembered.size === 0 && countOn() === 0) return;
    remembered.clear();
    writeSwitched(remembered);
    for (const stand of stands) {
      if (!stand.on) continue;
      stand.on = false;
      arm(stand);
    }
    board.setCard(countCard());
  });
  await breath('ceres:projects ushers');

  /* ------------------------------------------------------------ the Ushers */
  const spots: SpotDef[] = [];
  // One across the way in from the board, to meet whoever arrives.
  const greet = ringSpot(place, 9.6, -(Math.PI - 0.3));
  spots.push({ ...greet, kind: 'idle', faceAt: [place.gate.x, place.gate.z] });
  // In the gaps between stands, off the pads: looking a stand over, or the whole round of them.
  const gaps = total >= 2 ? [...new Set([Math.floor((total - 2) / 2), 0, total - 2])] : [];
  gaps.forEach((gap, n) => {
    const at = ringSpot(place, RING + 0.2, angleOf(gap) + step / 2);
    const beside = ringSpot(place, RING, angleOf(n === 2 ? gap + 1 : gap));
    spots.push(n === 0 ? { ...at, kind: 'gaze', faceAt: [place.x, place.z] } : { ...at, kind: 'tend', faceAt: [beside.x, beside.z] });
  });
  // Somewhere to sit down, between the board and the first stand beyond it.
  spots.push({ ...ringSpot(place, 10.6, Math.PI - ENTRY / 2 - 0.02), kind: 'rest', faceAt: [place.x, place.z] });
  if (spots.length < 4) spots.push({ ...ringSpot(place, 7.4, 1.25), kind: 'gaze', faceAt: [place.x, place.z] }, { ...ringSpot(place, 7.4, -1.25), kind: 'idle', faceAt: [place.x, place.z] });
  let band: Band | null = standUshers(ctx, folk, place, { spots, footprints, seed: 6101 });

  return {
    total,
    get on() {
      return countOn();
    },
    get stands() {
      return stands.map((stand) => ({ id: stand.project.id, title: stand.project.title, pad: { x: stand.item.position.x, z: stand.item.position.z }, interactable: stand.item.id, on: stand.on }));
    },
    get ushers() {
      return band ? band.stats.members : 0;
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
      band?.update(dt, elapsed);
      for (let i = 0; i < stands.length; i++) {
        const stand = stands[i];
        const target = stand.on ? 1 : 0;
        const changing = stand.level !== target;
        if (changing) stand.level = target > stand.level ? Math.min(1, stand.level + dt / RISE) : Math.max(0, stand.level - dt / RISE);
        // A lit figure turns for as long as someone is near enough for the yard to be awake.
        const turning = !still && stand.level > 0;
        if (turning) stand.spin += dt * stand.level;
        if (changing) paint(stand, i);
        if (changing || turning) pose(stand);
      }
      flush();
    },
    dispose() {
      offRecords();
      band?.dispose();
      band = null;
      for (const stand of stands) ctx.interactions.remove(stand.item.id);
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      props.dispose();
      rings?.dispose();
      blocks?.dispose();
      standGeometry.dispose();
      trimGeometry.dispose();
      trimMaterial.dispose();
      faceGeometry.dispose();
      faceMaterial.dispose();
      atlas.dispose();
      ringGeometry.dispose();
      blockGeometry.dispose();
    },
  };
}

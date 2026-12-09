/**
 * One skill group as a crystal formation: a mother crystal with one tagged shard per skill,
 * and a hovering survey read-out (title plate, one tag per shard, a leader line from each tag
 * down to its shard) projected above it.
 *
 * Local space follows the kit: origin on the ground, front towards -Z. The reader stands on the
 * -Z side, so "reader's right" is local -X.
 */
import * as THREE from 'three';
import type { ColliderSpec } from '../../props';
import { addPlate, type AtlasRegion, type TextAtlas } from './atlas';
import { MeshBuilder, rng } from './build';
import { addCrust, addCrystal, addPool, addRock, crystalCollider, leanQuaternion, type CrystalPlacement, type Layers } from './parts';

/** Most shards (and tags) one formation shows; a longer list ends in a "+N more" tag. */
export const MAX_SHARDS = 10;
/** Distance from the formation's centre to its beacon pad, along its front. */
export const BEACON_DISTANCE = 5.4;
/** Radius of the circle a formation's solid parts stay inside. */
export const FOOTPRINT = 3;

export interface FormationInput {
  index: number;
  color: string;
  /** Tags to show, already cut to MAX_SHARDS (the last may be the "+N more" tag). */
  count: number;
  /** The group's name: one region, or two for a long name set on two lines. */
  titleRegions: readonly AtlasRegion[];
  tagRegions: readonly AtlasRegion[];
  titles: MeshBuilder;
  tags: MeshBuilder;
  titleAtlas: TextAtlas;
  tagAtlas: TextAtlas;
  layers: Layers;
  /** Optional detail (pebbles). */
  rich: boolean;
}

export interface FormationBuild {
  /** In formation-local space. */
  shell: THREE.BufferGeometry;
  core: THREE.BufferGeometry;
  colliders: ColliderSpec[];
  /** Top of the read-out, metres above the ground. */
  height: number;
}

const _tip = new THREE.Vector3();

/**
 * Build a formation. The shared layers must already be framed (`setFrame`) on the formation's
 * transform in zone space; the returned shell and core are local and go on their own meshes.
 */
export function buildFormation(input: FormationInput): FormationBuild {
  const { layers, color } = input;
  const { painted, lines, fx } = layers;
  const n = input.count;
  const rand = rng(input.index * 97 + 11);
  const shell = new MeshBuilder();
  const core = new MeshBuilder();
  const crystals = { shell, core, shade: layers.shade };
  const colliders: ColliderSpec[] = [];

  /* --------------------------------------------------------------- ground */
  addCrust(painted, [0, 0.02, 0.2], 3.05, 2.1, rand);
  addPool(fx, [0, 0.045, 0.1], 5.8, color, 1, 1.15);

  /* ------------------------------------------------------- mother crystal */
  const motherHeight = 2.9 + rand() * 0.35;
  const mother: CrystalPlacement = {
    // In line with the shards: a rover nosing in meets it before it can wedge between them.
    at: [0, 0, 0.02],
    radius: 0.56,
    height: motherHeight,
    tip: [0.25 - rand() * 0.5, 0.2],
    q: leanQuaternion((rand() - 0.5) * 0.08, 0.05, rand() * Math.PI),
    sink: 0.15,
  };
  addCrystal(crystals, mother);
  colliders.push(crystalCollider(mother, 0.06));
  for (const side of [-1, 1]) {
    const companion: CrystalPlacement = {
      at: [side * (0.52 + rand() * 0.12), 0, 0.62 + rand() * 0.2],
      radius: 0.3 + rand() * 0.06,
      height: motherHeight * (side === 1 ? 0.62 : 0.46) + rand() * 0.2,
      q: leanQuaternion(-side * (0.26 + rand() * 0.12), 0.2 + rand() * 0.12, rand() * Math.PI),
      sink: 0.2,
    };
    addCrystal(crystals, companion);
    colliders.push(crystalCollider(companion));
  }

  /* ------------------------------------------------------------- read-out */
  const pitch = THREE.MathUtils.clamp(3.4 / Math.max(1, n), 0.38, 0.56);
  const plateHeight = pitch - 0.07;
  const textHeight = plateHeight * 0.78;
  const stackBottom = motherHeight + 0.45;
  // The innermost shard stands just outside the plate, so its leader can drop past it.
  const firstColumn = 1.3;
  const plateWidthMax = 2 * (firstColumn - 0.17);
  let widest = 0;
  for (let i = 0; i < n; i++) widest = Math.max(widest, textHeight * input.tagRegions[i].aspect);
  const plateWidth = THREE.MathUtils.clamp(widest + 0.3, 1.5, plateWidthMax);
  const rowY = (i: number): number => stackBottom + (n - 1 - i) * pitch + plateHeight / 2;

  for (let i = 0; i < n; i++) {
    const region = input.tagRegions[i];
    const fit = Math.min(1, (plateWidth - 0.2) / (textHeight * region.aspect));
    addPlate(input.tags, input.tagAtlas, [{ region, height: textHeight * fit }], { at: [0, rowY(i), 0], width: plateWidth, height: plateHeight, chamfer: 0.07 });
  }

  const titleLines = input.titleRegions.length;
  const titleText = titleLines > 1 ? 0.5 : 0.6;
  const titleHeight = 0.26 + titleLines * titleText;
  let titleFit = 1;
  let titleSpan = 0;
  for (const region of input.titleRegions) titleFit = Math.min(titleFit, 4.2 / (titleText * region.aspect));
  for (const region of input.titleRegions) titleSpan = Math.max(titleSpan, titleText * titleFit * region.aspect);
  const titleWidth = Math.max(plateWidth + 0.5, titleSpan + 0.5);
  const titleY = stackBottom + n * pitch + 0.08 + titleHeight / 2;
  addPlate(
    input.titles,
    input.titleAtlas,
    input.titleRegions.map((region, k) => ({ region, height: titleText * titleFit, y: ((titleLines - 1) / 2 - k) * titleText * 0.96 })),
    { at: [0, titleY, 0], width: titleWidth, height: titleHeight, chamfer: 0.14, thickness: 0.07 },
  );
  // Holo dressing: corner brackets round the title, in the group's colour.
  const tw = titleWidth / 2 + 0.1;
  const th = titleHeight / 2 + 0.1;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      lines.beam([sx * tw, titleY + sy * th, 0], [sx * (tw - 0.42), titleY + sy * th, 0], 0.035, color, 1.6);
      lines.beam([sx * tw, titleY + sy * th, 0], [sx * tw, titleY + sy * (th - 0.3), 0], 0.035, color, 1.6);
    }
  }
  // The projection: a faint fan of light from the mother crystal's point up to the read-out.
  const beamTop = stackBottom - 0.04;
  fx.fan(
    [
      [0.07, motherHeight - 0.25, 0.04],
      [-0.07, motherHeight - 0.25, 0.04],
      [-plateWidth * 0.46, beamTop, 0.02],
      [plateWidth * 0.46, beamTop, 0.02],
    ],
    color,
    { gain: 0.9, shade: [1, 1, 0.3, 0.3] },
  );

  /* ---------------------------------------------------------- item shards */
  const perSide = [Math.ceil(n / 2), Math.floor(n / 2)];
  for (let i = 0; i < n; i++) {
    // Even rows hang their shard on the reader's left, odd rows on the right. The top row of
    // a side owns the outermost shard, so no leader ever crosses another.
    const side = i % 2 === 0 ? 1 : -1;
    const m = perSide[i % 2];
    const j = m - 1 - Math.floor(i / 2);
    const step = m > 1 ? Math.min(0.56, 1.3 / (m - 1)) : 0;
    const slim = m > 3 ? Math.max(0.62, step / 0.56) : 1;
    const shard: CrystalPlacement = {
      at: [side * (firstColumn + j * step - 0.08), 0, -0.2 - 0.07 * j + (rand() - 0.5) * 0.22],
      radius: (0.21 - 0.012 * j + rand() * 0.03) * slim,
      height: Math.max(0.95, 2.15 - j * Math.min(0.3, 1.1 / Math.max(1, m - 1)) + (rand() - 0.5) * 0.2),
      q: leanQuaternion(-side * (0.03 + 0.014 * j) + (rand() - 0.5) * 0.09 * slim, -0.02 - rand() * 0.08, rand() * Math.PI),
      sink: 0.12,
    };
    addCrystal(crystals, shard, _tip);
    colliders.push(crystalCollider(shard));

    const y = rowY(i);
    const edge = side * (plateWidth / 2);
    const column = _tip.x;
    // Bar on the plate's end, the run out to the shard's column, the drop to its point.
    lines.box(0.045, plateHeight - 0.06, 0.07, color, { p: [edge + side * 0.03, y, 0] }, 1.6);
    lines.beam([edge + side * 0.03, y, 0], [column, y, 0], 0.032, color, 1.5);
    lines.beam([column, y + 0.016, 0], [_tip.x, _tip.y + 0.2, _tip.z], 0.032, color, 1.5);
    lines.add(new THREE.OctahedronGeometry(0.085), color, { p: [_tip.x, _tip.y + 0.14, _tip.z] }, 1.9);
  }

  /* ---------------------------------------------------------------- rocks */
  // Behind the crystals only: the flanks stay slim so there is room to drive between formations.
  const rocks: [number, number, number][] = [
    [0.1, 1.45, 0.78],
    [-1.4, 1.05, 0.62],
    [1.5, 1.1, 0.56],
  ];
  rocks.forEach(([x, z, scale], k) => {
    addRock(painted, colliders, input.index * 5 + k, [x + (rand() - 0.5) * 0.2, 0, z + (rand() - 0.5) * 0.2], rand() * Math.PI * 2, scale * (0.9 + rand() * 0.25));
  });
  if (input.rich) {
    const pebbles: [number, number][] = [[-0.75, -0.75], [0.8, -0.8], [-1.9, -0.75], [1.95, -0.7], [0, -0.5], [-2.3, 0.75], [2.35, 0.7]];
    pebbles.forEach(([x, z], k) => {
      addRock(painted, null, input.index * 3 + k + 7, [x + (rand() - 0.5) * 0.3, 0, z + (rand() - 0.5) * 0.25], rand() * Math.PI * 2, 0.16 + rand() * 0.14);
    });
  }

  return { shell: shell.build(), core: core.build(), colliders, height: titleY + titleHeight / 2 };
}

/** Where the survey's pennant stands by a formation, in its local space: [x, z]. */
export const PENNANT_LOCAL: readonly [number, number] = [-2.35, -1.2];

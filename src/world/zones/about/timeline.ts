/**
 * The career timeline: one marker per experience entry, oldest first, riding the orbit round
 * the observatory like the planets of an orrery. Each marker is a roadside sign (period,
 * title, organisation) under a small ringed globe, with a beacon pad on the orbit beside it
 * whose card adds the note.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import type { ExperienceItem } from '../../../content';
import type { PropSet } from '../../props';
import type { CardData, Interactable } from '../../../types';
import { CAP_HEIGHT, fitText, roundRect, setFont, withAlpha, wrapText, type Cell, type Ctx2D, type TextAtlas } from './atlas';
import { C, DEG, ORBIT, headingOf, polar, type Site } from './layout';
import { bakePlate, tint } from './sculpt';

/** Prompt of a pad whose action opens the written portfolio. */
export const READ_ON = 'Read the full story';

/** More entries than this and only the most recent ones get a marker. */
const MAX_ENTRIES = 8;

/** Sign cell in the atlas, and the plate it is shown on (same proportions). */
export const SIGN_PX = { w: 512, h: 200 } as const;
const PLATE = { w: 2.4, h: 0.9375 } as const;

/** First marker, and the arc the whole timeline may use (the deck spur is just past its end). */
const FIRST_DEG = 32;
const ARC_DEG = 186;
const MIN_PITCH_DEG = 26;
const MAX_PITCH_DEG = 38;
/**
 * Height of a board's lower edge above the ground: the clearance the outpost asks of anything
 * a rover can pass under. The boards used to hang at rover height, and since each is turned
 * half-way outwards its outer end stood 14 cm from the side of a rover driving along the pads:
 * one that strayed inside the line caught its top on a board end and needed a three-point turn
 * to leave. Up here only the slim post is in a rover's way, more than a metre inside its path,
 * and the lettering sits level with the chase camera.
 */
const BOARD_CLEARANCE = 3.2;
/** Signs stand inside the orbit, a little ahead of their pad. */
const SIGN_RADIUS = 9.75;
const SIGN_LEAD_DEG = 12;
const PAD_RADIUS = 1.5;

/**
 * Oldest first. Periods are free text, so the order is taken from the first year in each
 * where every entry has one; otherwise the list is assumed to be a CV, newest first.
 */
export function chronological(items: readonly ExperienceItem[]): ExperienceItem[] {
  const years = items.map((item) => {
    const match = /\d{4}/.exec(item.period);
    return match ? Number(match[0]) : Number.NaN;
  });
  let ordered: ExperienceItem[];
  if (years.every((year) => Number.isFinite(year))) {
    ordered = items
      .map((item, index) => ({ item, year: years[index], index }))
      .sort((a, b) => a.year - b.year || b.index - a.index)
      .map((entry) => entry.item);
  } else {
    ordered = [...items].reverse();
  }
  return ordered.slice(-MAX_ENTRIES);
}

/** Angle on the orbit of marker `index` out of `count`. */
function markerDeg(index: number, count: number): number {
  const pitch = Math.min(MAX_PITCH_DEG, Math.max(MIN_PITCH_DEG, ARC_DEG / Math.max(1, count - 1)));
  return FIRST_DEG + index * pitch;
}

function drawSign(g: Ctx2D, w: number, h: number, item: ExperienceItem, index: number): void {
  const accent = C.violet;
  g.fillStyle = PALETTE.uiBg;
  g.fillRect(0, 0, w, h);
  const wash = g.createRadialGradient(w, 0, 0, w, 0, w * 0.7);
  wash.addColorStop(0, withAlpha(accent, 0.3));
  wash.addColorStop(1, withAlpha(accent, 0));
  g.fillStyle = wash;
  g.fillRect(0, 0, w, h);

  const pad = 22;
  g.fillStyle = accent;
  roundRect(g, pad, pad, 8, h - 2 * pad, 4);
  g.fill();
  const x0 = pad + 28;
  const x1 = w - pad;

  // Chapter numeral, outlined, top right.
  const numeral = String(index + 1).padStart(2, '0');
  setFont(g, 'display', 700, 62, -0.02);
  const numeralWidth = g.measureText(numeral).width;
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.strokeStyle = withAlpha(accent, 0.9);
  g.strokeText(numeral, Math.round(x1 - numeralWidth), Math.round(pad + CAP_HEIGHT * 62));

  setFont(g, 'mono', 600, 23, 0.12);
  g.fillStyle = accent;
  g.fillText(fitText(g, item.period.toUpperCase(), x1 - x0 - numeralWidth - 18), x0, pad + 24);

  // Title: one line if it fits at a good size, otherwise two smaller ones.
  const width = x1 - x0;
  let px = 52;
  let lines: string[] = [];
  for (; ; px -= 4) {
    setFont(g, 'display', 700, px, -0.015);
    lines = wrapText(g, item.title, width);
    const single = lines.length === 1 && px >= 40;
    const double = lines.length <= 2 && px <= 38;
    if (single || double || px <= 30) break;
  }
  if (lines.length > 2) lines = [lines[0], fitText(g, lines.slice(1).join(' '), width)];
  const two = lines.length > 1;
  const pitch = px * 1.08;
  let baseline = two ? 62 + px * 0.8 : 78 + px * 0.8;
  g.fillStyle = PALETTE.uiInk;
  for (const line of lines) {
    g.fillText(fitText(g, line, width), x0, Math.round(baseline));
    baseline += pitch;
  }

  const orgPx = two ? 24 : 27;
  setFont(g, 'display', 500, orgPx, 0);
  g.fillStyle = PALETTE.uiMuted;
  g.fillText(fitText(g, item.org, width), x0, Math.round(h - pad - 4));
}

/**
 * Build the markers. Returns where their pads sit on the orbit (the orbit line skips them); with
 * no entries nothing is built and the list is empty.
 */
export function buildTimeline(
  site: Site,
  props: PropSet,
  atlas: TextAtlas,
  entries: readonly ExperienceItem[],
  onRead: () => void,
): { x: number; z: number }[] {
  const { batch } = site;
  const s = batch.solid;
  const f = batch.flat;
  const g = batch.glow;
  const markers: { x: number; z: number }[] = [];
  const pads: Interactable[] = [];

  entries.forEach((item, index) => {
    const deg = markerDeg(index, entries.length);
    const [px, pz] = polar(ORBIT, deg);
    markers.push({ x: px, z: pz });

    // The sign faces back along the orbit, towards whoever is driving up to it, and is turned
    // half-way outwards so that it also reads from the pad beside it and from the road in.
    const at = (deg + SIGN_LEAD_DEG) * DEG;
    const [sx, sz] = polar(SIGN_RADIUS, deg + SIGN_LEAD_DEG);
    const nx = Math.sin(at) + 0.9 * Math.cos(at);
    const nz = -Math.cos(at) + 0.9 * Math.sin(at);
    const length = Math.hypot(nx, nz);
    const normal: [number, number, number] = [nx / length, 0, nz / length];
    const heading = headingOf(nx, nz);
    const cy = BOARD_CLEARANCE + PLATE.h / 2 + 0.12;

    s.push({ p: [sx, site.y, sz], r: [0, heading, 0] });
    f.push({ p: [sx, site.y, sz], r: [0, heading, 0] });
    g.push({ p: [sx, site.y, sz], r: [0, heading, 0] });
    s.box(0.62, 0.16, 0.62, C.trim, { p: [0, 0.08, 0] });
    f.box(0.32, 0.1, 0.32, C.hull, { p: [0, 0.21, 0] });
    // The post stops under the board and carries on above it, so it never crosses the text.
    const under = cy - PLATE.h / 2 - 0.1;
    const over = cy + PLATE.h / 2 + 0.1;
    const tip = over + 0.22;
    s.box(0.16, under, 0.16, C.trim, { p: [0, under / 2, 0] });
    s.box(0.12, tip - over, 0.12, C.trim, { p: [0, (tip + over) / 2, 0] });
    s.box(PLATE.w + 0.24, PLATE.h + 0.24, 0.1, C.hull, { p: [0, cy, 0] });
    f.box(PLATE.w + 0.06, PLATE.h + 0.06, 0.13, C.trim, { p: [0, cy, 0] });
    g.box(PLATE.w * 0.92, 0.045, 0.05, tint(C.violet, 1.6), { p: [0, cy - PLATE.h / 2 - 0.17, -0.04] });
    // The globe grows a little with every chapter.
    const globe = 0.27 + 0.022 * index;
    s.ball(globe, 8, 5, C.hull, { p: [0, tip + globe - 0.02, 0] });
    f.cyl(globe + 0.012, globe + 0.012, globe * 0.36, 8, C.violet, { p: [0, tip + globe - 0.02, 0] }, true);
    g.torus(globe + 0.24, 0.028, 4, site.rich ? 18 : 10, tint(C.violet, 1.7), { p: [0, tip + globe - 0.02, 0], r: [1.25, 0, 0.3] });
    s.pop();
    f.pop();
    g.pop();

    const cell: Cell = atlas.cell(SIGN_PX.w, SIGN_PX.h, (c, w, h) => drawSign(c, w, h, item, index));
    const right: [number, number, number] = [normal[2], 0, -normal[0]];
    for (const face of [1, -1]) {
      atlas.plate(
        cell,
        [sx + normal[0] * 0.07 * face, site.y + cy, sz + normal[2] * 0.07 * face],
        [normal[0] * face, 0, normal[2] * face],
        [right[0] * face, 0, right[2] * face],
        PLATE.w,
        PLATE.h,
      );
    }

    // Only the post is solid. The board is out of reach above it (see BOARD_CLEARANCE).
    batch.cylinder(sx, site.y, sz, 0.12, under);

    const card: CardData = {
      kicker: `${String(index + 1).padStart(2, '0')} · ${item.period}`,
      title: item.title,
      body: item.note,
      facts: [{ label: 'At', value: item.org }],
      accent: C.violet,
    };
    pads.push({
      id: `about-exp-${index}`,
      position: new THREE.Vector3(px, site.y, pz),
      radius: 2.7,
      prompt: READ_ON,
      card,
      onActivate: onRead,
    });
  });

  // One row for all the pads: a kit pad apiece was four draw calls a chapter, and a full
  // timeline has eight. (No floating markers: the ringed globes mark the spots from afar.)
  if (pads.length > 0) {
    const row = props.beacons(pads, { radius: PAD_RADIUS, color: C.violet });
    bakePlate(batch, row.plates);
  }
  return markers;
}

/** Radius a pad occupies on the orbit line. */
export const MARKER_CLEARANCE = PAD_RADIUS + 0.25;

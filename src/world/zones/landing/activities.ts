/**
 * The "things to do" desk: a low, sloping board that lists the activity places (the zones of
 * kind 'activity') and, last, where the rocket is built (kind 'port'), each in its own colour
 * with an arrow that points the real way there. It is a desk and not an upright board so that
 * the chase camera sees over it to the exit signs standing behind.
 *
 * Built in its own space: origin on the ground under the middle of the desk, the reader on the
 * -Z side, the face rising away from them. All its parts go into the pad's merged meshes and
 * its lettering into the pad's atlas, so it adds no draw call.
 */
import { PALETTE, ZONES, type ZoneDef } from '../../../config';
import { boxForCap, type AtlasEntry, type LabelBatch, type TextAtlas } from './signage';
import { hdr, type Sculpt, type V3 } from './sculpt';

/** The places a visitor can play at, in the order the world lists them. */
export const ACTIVITY_ZONES: readonly ZoneDef[] = ZONES.filter((zone) => zone.kind === 'activity');
/** The rows of the desk: the places to play at, then the way off this world. */
export const DESK_ZONES: readonly ZoneDef[] = [...ACTIVITY_ZONES, ...ZONES.filter((zone) => zone.kind === 'port')];

const HEADER = 0.44;
const ROW = 0.32;
const FOOTER = 0.18;
/** Angle of the face above the ground, radians. */
const SLOPE = (33 * Math.PI) / 180;
const SIN = Math.sin(SLOPE);
const COS = Math.cos(SLOPE);

export const DESK = {
  /** Size of the face: across, and up the slope. */
  width: 3.9,
  length: HEADER + ROW * Math.max(1, DESK_ZONES.length) + FOOTER,
  /** Height of the low (near) edge of the face. High enough that the rover cannot mount it. */
  low: 0.74,
} as const;

/** Height of the middle of the face. */
const CENTRE = DESK.low + (DESK.length / 2) * SIN;
/** Leaning a part that stands upright facing -Z back by this much lays it on the face. */
const LEAN = Math.PI / 2 - SLOPE;

/**
 * A point on the face in the desk's own space: `u` metres to the reader's right of the middle,
 * `v` metres up the slope from the middle, `lift` metres off the surface.
 */
function onFace(u: number, v: number, lift: number): V3 {
  // The reader's right is -X; the face looks up and towards -Z.
  return [-u, CENTRE + v * SIN + lift * COS, v * COS - lift * SIN];
}

/** Corner points of a solid that fills the space under the desk, for a convex-hull collider. */
export function deskHull(): V3[] {
  const half = DESK.width / 2 + 0.17;
  const near = -(DESK.length / 2 + 0.3) * COS;
  const far = (DESK.length / 2 + 0.17) * COS + 0.1;
  const top = CENTRE + (DESK.length / 2 + 0.17) * SIN + 0.1;
  const lip = CENTRE - (DESK.length / 2 + 0.3) * SIN + 0.1;
  const points: V3[] = [];
  for (const x of [-half, half]) points.push([x, 0, near], [x, lip, near], [x, top, far], [x, 0, far]);
  return points;
}

export interface DeskText {
  title: AtlasEntry;
  hint: AtlasEntry;
  rows: { zone: ZoneDef; what: AtlasEntry; where: AtlasEntry }[];
}

/** Queue the desk's strings in the pad's atlas. */
export function deskText(atlas: TextAtlas): DeskText {
  return {
    title: atlas.add('THINGS TO DO', { size: 84, weight: 700, tracking: 0.06, maxWidth: 640 }),
    hint: atlas.add('DRIVE ONTO A START PAD TO PLAY', { font: 'mono', weight: 500, size: 36, tracking: 0.1, maxWidth: 820 }),
    rows: DESK_ZONES.map((zone) => ({
      zone,
      what: atlas.add(zone.subtitle.trim().toUpperCase(), { size: 72, weight: 700, tracking: 0.04, maxWidth: 460 }),
      where: atlas.add(zone.name.trim().toUpperCase(), { font: 'mono', weight: 600, size: 50, tracking: 0.12, maxWidth: 480 }),
    })),
  };
}

/** The desk's place in the world: where it stands and which way its reader looks. */
export interface DeskFrame {
  /** Desk space to world. */
  point(lx: number, ly: number, lz: number): V3;
  dir(lx: number, lz: number): V3;
  /** World position of the desk, for working out the way to each place. */
  x: number;
  z: number;
}

/**
 * Solid parts and lamps, in desk space (push the desk's transform on both sculpts first), and
 * the lettering, in world space through `frame`.
 */
export function sculptDesk(solid: Sculpt, lamps: Sculpt, signs: LabelBatch, text: DeskText, frame: DeskFrame, color: string): void {
  const C = PALETTE;
  const { width: w, length: l } = DESK;
  const reach = (l / 2) * COS;
  // World directions of the reader's right and of straight ahead of them.
  const right = frame.dir(-1, 0);
  const away = frame.dir(0, 1);

  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.5);
    solid.box(0.5, 0.2, reach * 2 + 0.5, C.trim, { p: [x, 0.1, 0] });
    for (const end of [-1, 1]) {
      const z = end * (reach - 0.28);
      // Up into the underside of the slab.
      const height = CENTRE + (z / COS) * SIN - 0.32;
      solid.box(0.16, height, 0.16, C.trimLight, { p: [x, 0.2 + height / 2, z] });
    }
    solid.beam([x, 0.2, -reach + 0.28], [x, CENTRE + ((reach - 0.5) / COS) * SIN - 0.2, reach - 0.5], 0.1, 0.1, C.trimLight);
  }

  for (const sculpt of [solid, lamps]) sculpt.push({ p: [0, CENTRE, 0], r: [LEAN, 0, 0] });
  solid.box(w + 0.34, l + 0.34, 0.2, C.hull);
  solid.box(w + 0.1, l + 0.1, 0.04, C.trim, { p: [0, 0, -0.105] });
  solid.box(w * 0.86, l * 0.7, 0.06, C.hullShade, { p: [0, 0, 0.12] });
  solid.box(w + 0.36, 0.14, 0.26, color, { p: [0, -l / 2 - 0.2, 0] });
  solid.box(w + 0.46, 0.1, 0.4, C.trim, { p: [0, l / 2 + 0.22, -0.08] });
  // Header band, and a rule under each row.
  const face = -0.13;
  solid.box(w, HEADER - 0.08, 0.03, C.trimLight, { p: [0, l / 2 - HEADER / 2, face] });
  lamps.box(w - 0.1, 0.035, 0.04, hdr(C.accent3, 1.8), { p: [0, l / 2 - HEADER + 0.02, face - 0.01] });

  const left = -w / 2 + 0.2;
  text.rows.forEach(({ zone }, i) => {
    const v = l / 2 - HEADER - ROW * (i + 0.5);
    // In this leaned space the reader's right is -X and up the slope is +Y.
    solid.box(0.1, ROW - 0.1, 0.03, zone.color, { p: [-left, v, face] });
    if (i > 0) solid.box(w - 0.3, 0.014, 0.02, C.trimLight, { p: [0, v + ROW / 2, face + 0.005] });

    // The way to the place, as an arrow on the face: up the slope is straight ahead of the reader.
    const dx = zone.center[0] - frame.x;
    const dz = zone.center[1] - frame.z;
    const span = Math.hypot(dx, dz) || 1;
    const ax = (dx * right[0] + dz * right[2]) / span;
    const ay = (dx * away[0] + dz * away[2]) / span;
    const cu = left + 0.36;
    const tint = hdr(zone.color, 1.7);
    const at = (u: number, up: number): V3 => [-(cu + u), v + up, face - 0.02];
    lamps.beam(at(-ax * 0.13, -ay * 0.13), at(ax * 0.13, ay * 0.13), 0.045, 0.03, tint);
    for (const turn of [-1, 1]) {
      // Barbs swept back 40 degrees either side of the shaft.
      const bx = -ax * 0.766 + turn * ay * 0.643;
      const by = -ay * 0.766 - turn * ax * 0.643;
      lamps.beam(at(ax * 0.14, ay * 0.14), at(ax * 0.14 + bx * 0.12, ay * 0.14 + by * 0.12), 0.045, 0.03, tint);
    }
  });
  for (const sculpt of [solid, lamps]) sculpt.pop();

  // Lettering lies on the face: its "up" runs up the slope.
  const up: V3 = [away[0] * COS, SIN, away[2] * COS];
  const put = (u: number, v: number): V3 => {
    const p = onFace(u, v, 0.165);
    return frame.point(p[0], p[1], p[2]);
  };
  signs.add(text.title, { at: put(left, l / 2 - HEADER / 2), right, up, height: boxForCap(0.2), maxWidth: w * 0.6, color: '#ffffff', anchor: 'left' });
  signs.add(text.hint, { at: put(0, -l / 2 + FOOTER / 2), right, up, height: boxForCap(0.07), maxWidth: w - 0.4, color: C.hullShade });
  text.rows.forEach(({ zone, what, where }, i) => {
    const v = l / 2 - HEADER - ROW * (i + 0.5);
    signs.add(what, { at: put(left + 0.72, v), right, up, height: boxForCap(0.16), maxWidth: 1.5, color: '#ffffff', anchor: 'left' });
    signs.add(where, { at: put(w / 2 - 0.2, v), right, up, height: boxForCap(0.08), maxWidth: 1.3, color: hdr(zone.color, 1.2), anchor: 'right' });
  });
}

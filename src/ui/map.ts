/**
 * North-up map of one world on a 2D canvas: drivable boundary, landforms, roads, water, zones
 * and the rover. The static layer and minimap lettering are cached between redraws.
 *
 * Two views. The map dialog shows the whole world. The minimap follows the rover at a closer
 * zoom (a dozen places on a 164 px disc cannot all carry a label), and marks the places beyond
 * its edge as coloured pips on the rim, in the direction they lie.
 *
 * Every world is drawn from its DATA alone, loaded or not, with no code of its own here: a
 * 'field' world from its landforms, basins and roads (and the sea round an island from its
 * rim), a world of 'platforms' from its decks (a disc per place, a strip per road, its shapes
 * in their colours) over the stripes and the body its map hints name. Positions come in as
 * scene coordinates and the world's centre is taken off here.
 *
 * A world that ends in its own curve is driven round (src/contract/edge.ts): the rover goes on
 * past the radius over bare level ground and is carried to the far side. The map of the whole
 * world reaches that far and shows the ground out there as a paler ring outside the dashed
 * circle. The minimap would give the carry away (it follows the rover, so the world's edge and
 * every pip would change sides in one redraw): its world and its pips can be faded out instead
 * (`draw`'s `fade`), and the HUD fades them with the bend.
 *
 * A ring (src/contract/ring.ts) is drawn as it lies unrolled: a strip, wall to wall and end
 * to end, with a dashed line across each end. The two ends are one place, and the rover is
 * carried from one to the other where nothing can tell, so the minimap must not tell either:
 * its layer is laid end to end with itself (three blits at the most), the rover's place along
 * the ring is taken within one length, and the pips on the rim point the short way round.
 * A carry then redraws the picture that was there.
 *
 * Somebody else's marks (`setMapMarks`) are drawn on a world's map too: a ring round a place
 * that still holds something, faint and ticked once it holds none, and a hollow pip on the
 * minimap's rim for one beyond its edge.
 *
 * Where a world's people have settled (`life.settlement`) stands a small house: with their
 * name beside it on the map of the whole world, alone on the minimap. It is not a place to
 * travel to, so it is no dot and takes no click.
 */
import {
  FONTS,
  PALETTE,
  WORLDS,
  basinShoreRadius,
  type FieldWorldDef,
  type LandformDef,
  type PlatformWorldDef,
  type RoadDef,
  type WorldDef,
} from '../config';
import { EDGE, edgeFall } from '../contract/edge';
import { RING, ringLength } from '../contract/ring';
import { roadPaths, sampleRoad, type RoadPath } from '../world/roads';
import type { Interactable, WorldId, ZoneId } from '../types';
import { shortLabel } from './zone-info';

const TAU = Math.PI * 2;
/** The whole-world map reaches this much further than the drivable radius, to show the rim. */
const EXTENT_SCALE = 1.13;
/**
 * On a world that is driven round, the rover can be `EDGE.reach` metres past the radius. Its
 * whole-world map reaches that far and this much again, so that the arrow out there stands on
 * the sheet and is not held at its edge.
 */
const FAR_EXTENT_SCALE = 1.07;
/** How strongly the far side is washed with the ground's colour: under half of the plain's own 0.24. */
const FAR_SIDE_ALPHA = 0.11;
// The HUD follows the display's pixel ratio independently of the 3D render
// scale. Allow a 3× map and its labels even on the Wheel's wider static layer.
const MAX_DPR = 3;
const MAX_LAYER_PX = 1536;
/** Zones are easier to hit than their dot: at least this many CSS px around the centre. */
const MIN_HIT_PX = 18;
/** How solidly an island's land is filled with its ground colour (a deck is filled at 0.8). */
const SHORE_LAND_ALPHA = 0.8;

export type MapLabels = 'none' | 'short' | 'full';

export interface MapBaseOptions {
  /** The world to draw. */
  world: WorldDef;
  labels: MapLabels;
  /** Drawn as small ticks so the map shows where the things to visit are. */
  interactables?: readonly Interactable[];
  /** Ringed more strongly. */
  currentZone?: ZoneId | null;
  /** Places of a loaded world that are not built yet: their dots are drawn hollow. */
  waking?: ReadonlySet<string>;
  /**
   * Metres from the middle of the view to its edge. When given, the map follows the rover;
   * when omitted, it shows the whole world and the rover moves across it.
   */
  viewRadius?: number;
}

/**
 * A mark of somebody else's on a world's map: a ring round a place that still holds something
 * (the reader's checklist: an exhibit with cards unseen), faint and ticked once it holds none.
 */
export interface MapMark {
  /** Scene coordinates of its middle, and the radius of its ground, metres. */
  x: number;
  z: number;
  radius: number;
  color: string;
  done: boolean;
  /** Printed under it on the map of the whole world. */
  label?: string;
}

/** The marks on each world's map. Both maps read them when they draw their static layer. */
const MARKS = new Map<WorldId, readonly MapMark[]>();

/** Put marks on a world's map, or take them off (null). Whoever sets them asks for the maps to be drawn again. */
export function setMapMarks(world: WorldId, marks: readonly MapMark[] | null): void {
  if (marks && marks.length > 0) MARKS.set(world, marks);
  else MARKS.delete(world);
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

/** Start over the dot, then try a small nudge each way on a crowded map. */
const LABEL_SHIFTS = [0, -4, 4, -8, 8, -12, 12, -16, 16];

function fitsDisc(box: Box, radius: number): boolean {
  const dx = Math.max(radius - box.x0, box.x1 - radius);
  const dy = Math.max(radius - box.y0, box.y1 - radius);
  return dx * dx + dy * dy <= radius * radius;
}

/** Index of a road's control point in its sampled centre-line (`sampleRoad` at 1 m). */
function controlIndex(road: RoadDef, control: number, sampled: number): number {
  let index = 0;
  const last = Math.min(control, road.points.length - 1);
  for (let i = 0; i < last; i++) {
    const a = road.points[i];
    const b = road.points[i + 1];
    index += Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
  }
  return Math.min(index, sampled - 1);
}

/** Dry river beds, smoothed like roads; sampled once per bed. */
const channelPaths = new Map<string, RoadPath>();

function channelPath(form: Extract<LandformDef, { kind: 'channel' }>): RoadPath {
  let path = channelPaths.get(form.id);
  if (!path) {
    path = sampleRoad({ id: form.id, points: form.points, width: form.floorWidth }, 2);
    channelPaths.set(form.id, path);
  }
  return path;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** A closed road as one smooth loop through its control points, the last sample back on the first. */
function closedLoop(road: RoadDef): RoadPath {
  const control = road.points;
  const count = control.length;
  const points: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const p0 = control[(i + count - 1) % count];
    const p1 = control[i];
    const p2 = control[(i + 1) % count];
    const p3 = control[(i + 2) % count];
    const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      points.push([catmullRom(p0[0], p1[0], p2[0], p3[0], t), catmullRom(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  points.push([points[0][0], points[0][1]]);
  return { id: road.id, width: road.width, points, length: 0 };
}

const mapRoads = new Map<WorldId, readonly RoadPath[]>();

/**
 * A world's roads as the map draws them: the shared centre-lines, except that a road declared
 * closed is drawn as a loop even where the shared sampling leaves it open at its seam.
 */
function roadsOf(world: WorldDef): readonly RoadPath[] {
  let roads = mapRoads.get(world.id);
  if (!roads) {
    const paths = roadPaths(world.id);
    roads = world.roads.map((road, index) => {
      const path = paths[index];
      if (!road.closed || road.points.length < 3) return path;
      const first = path.points[0];
      const last = path.points[path.points.length - 1];
      return Math.hypot(first[0] - last[0], first[1] - last[1]) < 1.5 ? path : closedLoop(road);
    });
    mapRoads.set(world.id, roads);
  }
  return roads;
}

/** A named paint colour of a field world, as the terrain resolves it. */
function tintOf(world: FieldWorldDef, tint: string | undefined, fallback: string): string {
  if (!tint) return fallback;
  const named = world.paint.tints?.[tint];
  if (named) return named;
  if (tint === 'sand' && world.ground.sand) return world.ground.sand;
  if (tint === 'bed' && world.ground.bed) return world.ground.bed;
  return fallback;
}

/**
 * CSS px from the top of a map to its north mark. Close under the edge: the place due north
 * of a world's middle (the launch complex) has its label there.
 */
function northTop(size: number): number {
  return Math.min(Math.max(3, size * 0.022), 4);
}

/** Shared by the places and the settlement on the smaller sheets. */
function shortFontPx(size: number, following: boolean): number {
  // The minimap is zoomed in. The whole-world view must fit even the closest neighbours.
  return following
    ? Math.min(11, Math.max(9, Math.round(size / 17)))
    : Math.min(11, Math.max(8, Math.floor(size / 23)));
}

/** A steady 0 … 1 for a pair of whole numbers: the stipple must not shimmer between redraws. */
function hash(i: number, j: number): number {
  const n = Math.imul(i, 73856093) ^ Math.imul(j, 19349663);
  return ((Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) % 1000) / 1000;
}

export class MapCanvas {
  readonly canvas: HTMLCanvasElement;
  private readonly view: CanvasRenderingContext2D | null;
  private readonly base: HTMLCanvasElement;
  private readonly baseCtx: CanvasRenderingContext2D | null;
  /** Separate rows let the moving map omit clipped words without measuring or redrawing text. */
  private labelSheet?: HTMLCanvasElement;
  private readonly labels: { x: number; y: number; width: number; height: number }[] = [];
  private size = 0;
  private dpr = 1;
  /** Device px per CSS px of the static layer: `dpr`, or less where a large world would make it huge. */
  private baseDpr = 1;
  /** CSS px per world metre. */
  private scale = 1;
  /** View radius in metres while following the rover; 0 shows the whole world. */
  private follow = 0;
  /** CSS px from the static layer's corner to the middle of the world. */
  private origin = 0;
  private world: WorldDef = WORLDS.moon;
  /** Metres from the middle of the world to the edge of its whole-world map. */
  private extent = WORLDS.moon.radius * EXTENT_SCALE;
  /** The whole-world map of a world that is driven round: it shows the far side, past the radius. */
  private far = false;
  /** The middle of the world, scene coordinates. */
  private cx = 0;
  private cz = 0;
  /** Metres once round the world where it is a ring (contract/ring.ts); 0 for every other world. */
  private ring = 0;

  constructor(className: string) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = className;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.view = this.canvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.baseCtx = this.base.getContext('2d');
  }

  get cssSize(): number {
    return this.size;
  }

  /** Set the CSS size (square) and redraw the static layer for it. */
  render(cssSize: number, options: MapBaseOptions): void {
    const size = Math.max(16, Math.round(cssSize));
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR, MAX_LAYER_PX / size);
    this.size = size;
    this.dpr = dpr;
    this.world = options.world;
    this.cx = options.world.center[0];
    this.cz = options.world.center[1];
    this.ring = ringLength(options.world);
    this.follow = options.viewRadius ?? 0;
    const extent = options.world.map?.extent ?? options.world.radius * EXTENT_SCALE;
    // The far side is on the map of the whole world alone. The minimap is blank by the time
    // the rover is out there, and its layer holds what lies inside the radius, as on any world.
    this.far = this.follow === 0 && edgeFall(options.world) !== null;
    this.extent = this.far ? Math.max(extent, (options.world.radius + EDGE.reach) * FAR_EXTENT_SCALE) : extent;
    this.scale = size / 2 / (this.follow || this.extent);
    // Following, the static layer holds the whole world at the closer zoom and the view pans over it.
    const baseSize = this.follow ? Math.ceil(this.extent * 2 * this.scale) : size;
    this.origin = baseSize / 2;
    this.baseDpr = Math.min(dpr, MAX_LAYER_PX / baseSize);
    this.fit(this.canvas, Math.round(size * dpr));
    this.fit(this.base, Math.round(baseSize * this.baseDpr));
    this.drawBase(options, baseSize);
  }

  private fit(canvas: HTMLCanvasElement, pixels: number): void {
    if (canvas.width !== pixels) canvas.width = pixels;
    if (canvas.height !== pixels) canvas.height = pixels;
  }

  /**
   * Blit the static layer and draw the rover on top. Allocation-free. `marker` false leaves
   * the rover out: it is on another world than the one on show.
   *
   * `fade` (0 … 1, the following view only) takes the world and the pips on the rim away by
   * that much: at 1 there is the dark disc, the HUD's north mark and the rover's arrow, and nothing
   * that says where on the world the rover is. At 0 the map is drawn as it always was.
   */
  draw(x: number, z: number, heading: number, marker = true, fade = 0): void {
    const c = this.view;
    if (!c || this.size === 0) return;
    const { dpr, scale, size } = this;
    const half = size / 2;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);

    let mx = (x - this.cx) * scale;
    let mz = (z - this.cz) * scale;
    if (this.follow) {
      // How much of the world is left to see.
      const show = fade >= 1 ? 0 : fade > 0 ? 1 - fade : 1;
      // Space, then the world panned so the rover sits in the middle.
      c.globalAlpha = 0.9;
      c.fillStyle = PALETTE.uiBg;
      c.fillRect(0, 0, this.canvas.width, this.canvas.height);
      if (show > 0) {
        c.globalAlpha = show;
        // Round a ring the rover's place is taken within one length of the middle: carried from one end to the other, it is the same place.
        const lap = this.ring * scale;
        if (lap > 0) mz -= lap * Math.round(mz / lap);
        const left = Math.round((half - this.origin - mx) * dpr);
        const top = Math.round((half - this.origin - mz) * dpr);
        this.blit(c, left, top);
        if (lap > 0) {
          // The land across an end is the other end: the same layer one length on, wherever an
          // end lies within the view. (In whole device pixels, like the layer itself.)
          const step = Math.round(lap * dpr);
          if (mz + lap / 2 < half) this.blit(c, left, top - step);
          if (lap / 2 - mz < half) this.blit(c, left, top + step);
        }
      }
      this.drawRim(c, x, z, show);
      mx = 0;
      mz = 0;
    } else {
      c.drawImage(this.base, 0, 0);
      if (!marker) return;
      // Keep the arrow on the disc even when the rover strays past the rim.
      const reach = Math.hypot(mx, mz);
      const limit = half - 7;
      if (reach > limit) {
        mx *= limit / reach;
        mz *= limit / reach;
      }
    }

    // Heading 0 faces north (up) and positive turns left; canvas rotation is clockwise.
    const unit = Math.min(Math.max(size / 30, 4.2), 9) * dpr;
    const cos = Math.cos(-heading) * unit;
    const sin = Math.sin(-heading) * unit;
    c.setTransform(cos, sin, -sin, cos, (half + mx) * dpr, (half + mz) * dpr);

    c.globalAlpha = 0.3;
    c.fillStyle = PALETTE.accent;
    c.beginPath();
    c.arc(0, 0, 1.9, 0, TAU);
    c.fill();

    c.globalAlpha = 1;
    c.beginPath();
    c.moveTo(0, -1.35);
    c.lineTo(0.95, 1);
    c.lineTo(0, 0.5);
    c.lineTo(-0.95, 1);
    c.closePath();
    c.fillStyle = PALETTE.hull;
    c.fill();
    c.lineWidth = 0.3;
    c.lineJoin = 'round';
    c.strokeStyle = PALETTE.trim;
    c.stroke();
  }

  /** The static layer onto the view, its corner at (left, top) in device px. */
  private blit(c: CanvasRenderingContext2D, left: number, top: number): void {
    if (this.baseDpr === this.dpr) c.drawImage(this.base, left, top);
    else c.drawImage(this.base, left, top, this.origin * 2 * this.dpr, this.origin * 2 * this.dpr);
    if (!this.labelSheet || !this.labels.length) return;
    const half = this.canvas.width / 2;
    const radius = half - this.dpr * 2;
    for (let i = 0; i < this.labels.length; i++) {
      const { x, y, width, height } = this.labels[i];
      const offset = left + x + width / 2 - half;
      const dy = Math.abs(top + y + height / 2 - half);
      // Slide a long word slightly inward if its outer corner would be clipped.
      // Keep its dot under the middle of the word and leave the rover arrow clear.
      const edge = dy + height / 2;
      if (edge >= radius) continue;
      const reach = Math.sqrt(radius * radius - edge * edge) - width / 2;
      const shift = Math.max(0, Math.ceil(Math.abs(offset) - reach));
      if (reach < 0 || shift > width * 0.2) continue;
      if (Math.abs(offset) - shift < width / 2 + 6 * this.dpr && dy < height / 2 + 6 * this.dpr) continue;
      c.drawImage(this.labelSheet, 0, i * height, width, height, left + x - Math.sign(offset) * shift, top + y, width, height);
    }
  }

  /** Zone under a point given in CSS px relative to the canvas, if any. Whole-world view only. */
  zoneAt(px: number, py: number): ZoneId | null {
    if (this.size === 0 || this.follow) return null;
    const half = this.size / 2;
    const x = (px - half) / this.scale + this.cx;
    const z = (py - half) / this.scale + this.cz;
    let best: ZoneId | null = null;
    let bestDistance = Infinity;
    for (const zone of this.world.zones) {
      const distance = Math.hypot(zone.center[0] - x, zone.center[1] - z);
      const reach = Math.max(zone.radius, MIN_HIT_PX / this.scale);
      if (distance <= reach && distance < bestDistance) {
        best = zone.id;
        bestDistance = distance;
      }
    }
    return best;
  }

  /**
   * Following view: a pip on the rim for every place beyond the edge, drawn as strongly as
   * `show` says (1: as ever; 0: none). The HUD keeps north outside the moving layer.
   */
  private drawRim(c: CanvasRenderingContext2D, x: number, z: number, show: number): void {
    const { dpr, scale, size } = this;
    const half = size / 2;
    const pip = Math.max(2.4, size / 46);
    const ring = half - pip - 3;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const zones = this.world.zones;
    // Round a ring a place lies the short way round: its pip does not change sides at a carry.
    const lap = this.ring;
    c.globalAlpha = show;
    for (let i = 0; show > 0 && i < zones.length; i++) {
      const zone = zones[i];
      const dx = zone.center[0] - x;
      let dz = zone.center[1] - z;
      if (lap > 0) dz -= lap * Math.round(dz / lap);
      const distance = Math.hypot(dx, dz);
      if (distance * scale <= ring) continue;
      const px = half + (dx / distance) * ring;
      const py = half + (dz / distance) * ring;
      c.fillStyle = PALETTE.uiBg;
      c.beginPath();
      c.arc(px, py, pip + 1.5, 0, TAU);
      c.fill();
      c.fillStyle = zone.color;
      c.beginPath();
      c.arc(px, py, pip, 0, TAU);
      c.fill();
    }
    // A hollow pip for a mark beyond the edge that still holds something.
    const marks = MARKS.get(this.world.id);
    for (let i = 0; marks && show > 0 && i < marks.length; i++) {
      const mark = marks[i];
      if (mark.done) continue;
      const dx = mark.x - x;
      let dz = mark.z - z;
      if (lap > 0) dz -= lap * Math.round(dz / lap);
      const distance = Math.hypot(dx, dz);
      if (distance * scale <= ring) continue;
      c.strokeStyle = mark.color;
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(half + (dx / distance) * ring, half + (dz / distance) * ring, pip, 0, TAU);
      c.stroke();
    }
  }

  private drawNorth(c: CanvasRenderingContext2D, half: number, size: number, fontPx: number): void {
    const top = northTop(size);
    c.font = `700 ${fontPx}px "${FONTS.monoFamily}", monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.lineJoin = 'round';
    c.lineWidth = 3;
    c.strokeStyle = PALETTE.uiBg;
    c.globalAlpha = 1;
    c.strokeText('N', half, top);
    c.fillStyle = PALETTE.uiInk;
    c.fillText('N', half, top);
  }

  private drawBase(options: MapBaseOptions, baseSize: number): void {
    const c = this.baseCtx;
    if (!c) return;
    const { size, scale, origin, world } = this;
    const dpr = this.baseDpr;
    // Where scene (0, 0) falls on the layer: scene points are drawn from here, the world's own
    // disc from `origin`.
    const ox = origin - this.cx * scale;
    const oz = origin - this.cz * scale;
    const full = options.labels === 'full';
    const following = this.follow > 0;
    const decks = world.surface === 'platforms';
    /** Half the length of a ring's strip on the layer, CSS px; 0 for every other world. */
    const lapHalf = (this.ring / 2) * scale;

    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, baseSize, baseSize);
    c.save();
    if (!following) {
      c.beginPath();
      c.arc(origin, origin, origin, 0, TAU);
      c.clip();
      // Space outside the rim. (The following view paints it itself, under this layer.)
      c.globalAlpha = 0.9;
      c.fillStyle = PALETTE.uiBg;
      c.fillRect(0, 0, baseSize, baseSize);
    } else if (lapHalf > 0) {
      // A ring's layer is laid end to end with itself (`draw`): nothing may be painted past an
      // end, where the next copy has that land already.
      c.beginPath();
      c.rect(0, origin - lapHalf, baseSize, lapHalf * 2);
      c.clip();
    }

    const roads = roadsOf(world);
    if (world.surface === 'field') {
      this.drawField(c, world, roads, ox, oz);
    } else if (world.surface === 'platforms') {
      this.drawBackdrop(c, world);
      this.drawDecks(c, world, ox, oz, 'ring');
    } else if (lapHalf > 0) {
      // A ring (contract/ring.ts): the strip as it lies unrolled, wall to wall and end to end.
      const wide = (RING.width / 2) * scale;
      c.globalAlpha = 0.8;
      c.fillStyle = world.ground.ground;
      c.fillRect(origin - wide, origin - lapHalf, wide * 2, lapHalf * 2);
    } else {
      // A ground only its pack knows: the disc it lies in.
      c.globalAlpha = 0.24;
      c.fillStyle = world.ground.ground;
      c.beginPath();
      c.arc(origin, origin, world.radius * scale, 0, TAU);
      c.fill();
    }

    // Roads. On a world of decks a road is a strip of deck with square ends; so is one that runs out at the end of a ring's strip.
    c.globalAlpha = decks ? 0.82 : full ? 0.6 : 0.7;
    c.strokeStyle = world.ground.road;
    c.lineCap = decks || lapHalf > 0 ? 'butt' : 'round';
    c.lineJoin = 'round';
    for (const road of roads) {
      c.lineWidth = Math.max(full ? 2 : 1.4, road.width * scale);
      this.trace(c, road.points, 0, road.points.length - 1, ox, oz);
      c.stroke();
    }

    if (world.surface === 'platforms') this.drawDecks(c, world, ox, oz, 'disc');

    // Zone footprints.
    for (const zone of world.zones) {
      const px = ox + zone.center[0] * scale;
      const py = oz + zone.center[1] * scale;
      const current = options.currentZone === zone.id;
      c.fillStyle = zone.color;
      c.strokeStyle = zone.color;
      c.globalAlpha = current ? 0.4 : 0.26;
      c.beginPath();
      c.arc(px, py, zone.radius * scale, 0, TAU);
      c.fill();
      c.globalAlpha = current ? 1 : 0.75;
      c.lineWidth = current ? 2 : 1;
      c.stroke();
    }

    // Water.
    if (world.surface === 'field') {
      c.fillStyle = PALETTE.water;
      c.strokeStyle = PALETTE.uiInk;
      c.lineWidth = 1;
      for (const basin of world.basins) {
        c.beginPath();
        c.arc(ox + basin.center[0] * scale, oz + basin.center[1] * scale, basinShoreRadius(basin) * scale, 0, TAU);
        c.globalAlpha = 0.85;
        c.fill();
        c.globalAlpha = 0.35;
        c.stroke();
      }
    }

    // Things to drive up to. The list holds every world's: only this one's are on the sheet.
    if (options.interactables) {
      c.globalAlpha = 0.85;
      c.fillStyle = PALETTE.uiInk;
      for (const item of options.interactables) {
        // An offer that rides with the rover is no place: it is never ticked.
        if (item.yields === true) continue;
        if (Math.hypot(item.position.x - this.cx, item.position.z - this.cz) > this.extent) continue;
        c.beginPath();
        c.arc(ox + item.position.x * scale, oz + item.position.z * scale, 1.6, 0, TAU);
        c.fill();
      }
    }

    // Marks (see MapMark): a ring to the scale of the place's own ground, never smaller than 4 px.
    const marks = MARKS.get(world.id);
    if (marks) {
      c.lineCap = 'round';
      for (const mark of marks) {
        const px = ox + mark.x * scale;
        const py = oz + mark.z * scale;
        const r = Math.max(4, mark.radius * scale);
        c.strokeStyle = mark.color;
        c.globalAlpha = mark.done ? 0.4 : 0.95;
        c.lineWidth = mark.done ? 1 : 1.6;
        c.beginPath();
        c.arc(px, py, r, 0, TAU);
        c.stroke();
        if (mark.done) {
          c.globalAlpha = 0.8;
          c.lineWidth = 1.4;
          c.beginPath();
          c.moveTo(px - r * 0.4, py);
          c.lineTo(px - r * 0.1, py + r * 0.3);
          c.lineTo(px + r * 0.45, py - r * 0.35);
          c.stroke();
        }
        if (full && mark.label) {
          c.globalAlpha = 1;
          c.fillStyle = PALETTE.uiInk;
          c.font = `600 10px "${FONTS.monoFamily}", monospace`;
          c.textAlign = 'center';
          c.textBaseline = 'top';
          c.strokeStyle = PALETTE.uiBg;
          c.lineWidth = 3;
          c.strokeText(mark.label, px, py + r + 3);
          c.fillText(mark.label, px, py + r + 3);
        }
      }
    }

    // Drivable boundary. A world of decks has none to draw: its edges are its boundary. A
    // ring's walls are the sides of its strip; what is marked is its two ends, which are one
    // place: a dashed line across each, drawn just inside it.
    if (lapHalf > 0) {
      const wide = (RING.width / 2) * scale;
      const line = full ? 1.5 : 1;
      c.globalAlpha = 0.6;
      c.strokeStyle = PALETTE.uiInk;
      c.lineWidth = line;
      c.lineCap = 'butt';
      c.setLineDash(full ? [5, 6] : [2.5, 3.5]);
      c.beginPath();
      c.moveTo(origin - wide, origin - lapHalf + line / 2);
      c.lineTo(origin + wide, origin - lapHalf + line / 2);
      c.moveTo(origin - wide, origin + lapHalf - line / 2);
      c.lineTo(origin + wide, origin + lapHalf - line / 2);
      c.stroke();
      c.setLineDash([]);
    } else if (!decks) {
      c.globalAlpha = 0.6;
      c.strokeStyle = PALETTE.uiInk;
      c.lineWidth = full ? 1.5 : 1;
      c.setLineDash(full ? [5, 6] : [2.5, 3.5]);
      c.beginPath();
      c.arc(origin, origin, world.radius * scale, 0, TAU);
      c.stroke();
      c.setLineDash([]);
    }

    // Zone centres. A place that is not built yet is a ring, not a dot.
    c.globalAlpha = 1;
    const dot = full ? 4.5 : Math.min(Math.max(2.2, size / 52), 4);
    for (const zone of world.zones) {
      const px = ox + zone.center[0] * scale;
      const py = oz + zone.center[1] * scale;
      c.fillStyle = PALETTE.uiBg;
      c.beginPath();
      c.arc(px, py, dot + 1.5, 0, TAU);
      c.fill();
      c.fillStyle = zone.color;
      c.beginPath();
      c.arc(px, py, dot, 0, TAU);
      c.fill();
      if (options.waking?.has(zone.id)) {
        c.fillStyle = PALETTE.uiBg;
        c.beginPath();
        c.arc(px, py, dot * 0.56, 0, TAU);
        c.fill();
      }
    }

    // Who lives here: a small house where the world's people have settled.
    const home = world.life.settlement;
    const house = full ? 4.6 : Math.min(Math.max(3.2, size / 40), 4.2);
    const hx = home ? ox + home.center[0] * scale : 0;
    const hy = home ? oz + home.center[1] * scale : 0;
    const settled: Box | null = home
      ? { x0: hx - house * 1.15 - 1.5, y0: hy - house * 1.15 - 1.5, x1: hx + house * 1.15 + 1.5, y1: hy + house * 0.95 + 1.5 }
      : null;
    if (home) this.drawHouse(c, hx, hy, house);

    const northPx = full ? 10 : shortFontPx(size, following);
    this.labels.length = 0;
    let taken: Box[] | null = null;
    if (full) taken = this.drawFullLabels(c, dot, ox, oz, following ? 0 : northPx, settled);
    else if (options.labels === 'short') taken = this.drawShortLabels(c, dot, ox, oz, following ? 0 : northPx);
    // The people's name beside it, on the map of the whole world. (The minimap has the mark alone.)
    if (home && taken && !following) {
      this.drawSettlementName(c, world.life.people.name, hx, hy, house, taken, settled, full ? 10 : shortFontPx(size, false));
    }

    if (!following) this.drawNorth(c, origin, size, northPx);
    c.restore();
  }

  /** A heightfield: the lit ground (an island in its sea, where the rim is a shore), range rings and landforms. */
  private drawField(
    c: CanvasRenderingContext2D,
    world: FieldWorldDef,
    roads: readonly RoadPath[],
    ox: number,
    oz: number,
  ): void {
    const { scale, origin } = this;
    const rim = world.rim;
    // Where the dry ground ends: at the foot of the wall, or at the waterline.
    const land = rim.kind === 'shore' ? rim.coast : world.radius;

    if (rim.kind === 'shore') {
      // The sea, from the coast out to the edge of the sheet.
      c.globalAlpha = 0.5;
      c.fillStyle = PALETTE.water;
      c.beginPath();
      c.arc(origin, origin, this.extent * scale + 2, 0, TAU);
      c.moveTo(origin + land * scale, origin);
      c.arc(origin, origin, land * scale, 0, TAU, true);
      c.fill('evenodd');
    }

    // The lit ground inside the rim: a wash of its colour over the dark sheet. An island is
    // filled with it instead, or it would lie darker than the sea all round it.
    c.globalAlpha = rim.kind === 'shore' ? SHORE_LAND_ALPHA : 0.24;
    c.fillStyle = world.ground.ground;
    c.beginPath();
    c.arc(origin, origin, land * scale, 0, TAU);
    c.fill();

    if (this.far) {
      // The far side: the bare ground the rover drives over on its way round the world, out to
      // where it is carried from. Paler than the plain, and outside the dashed circle: it is
      // ground to drive on, with nothing on it to drive to.
      c.globalAlpha = FAR_SIDE_ALPHA;
      c.beginPath();
      c.arc(origin, origin, (world.radius + EDGE.reach) * scale, 0, TAU);
      c.moveTo(origin + world.radius * scale, origin);
      c.arc(origin, origin, world.radius * scale, 0, TAU, true);
      c.fill('evenodd');
    }

    if (rim.kind === 'shore') {
      // The beach, just inside the waterline.
      c.globalAlpha = 0.55;
      c.strokeStyle = world.ground.sand ?? world.ground.groundLight;
      c.lineWidth = Math.max(1.5, rim.beachRun * scale);
      c.beginPath();
      c.arc(origin, origin, Math.max(0, land - rim.beachRun / 2) * scale, 0, TAU);
      c.stroke();
    }

    // Range rings every 60 m.
    c.globalAlpha = 0.1;
    c.strokeStyle = PALETTE.uiInk;
    c.lineWidth = 1;
    for (let r = 60; r < land; r += 60) {
      c.beginPath();
      c.arc(origin, origin, r * scale, 0, TAU);
      c.stroke();
    }

    // What the ground does besides lying flat, under the roads that cross it. Only as far as
    // the rover can drive: a dune sea may run on under the rim.
    if (world.landforms.length > 0) {
      c.save();
      c.beginPath();
      c.arc(origin, origin, land * scale, 0, TAU);
      c.clip();
      for (const form of world.landforms) this.drawLandform(c, world, form, roads, ox, oz);
      c.restore();
    }
  }

  /** Behind a world of decks: the stripes its map hints name (cloud bands far below) and the body in its middle. */
  private drawBackdrop(c: CanvasRenderingContext2D, world: PlatformWorldDef): void {
    const { scale, origin } = this;
    const reach = this.extent * scale;
    const stripes = world.map?.backdrop;
    if (stripes && stripes.length > 0) {
      c.save();
      c.beginPath();
      c.arc(origin, origin, reach, 0, TAU);
      c.clip();
      c.globalAlpha = 0.3;
      const band = (reach * 2) / stripes.length;
      for (let i = 0; i < stripes.length; i++) {
        c.fillStyle = stripes[i];
        c.fillRect(origin - reach, origin - reach + band * i, reach * 2, band + 0.5);
      }
      c.restore();
    }

    const body = world.map?.body;
    if (!body) return;
    const radius = body.radius * scale;
    c.globalAlpha = 1;
    c.fillStyle = PALETTE.uiBg;
    c.beginPath();
    c.arc(origin, origin, radius, 0, TAU);
    c.fill();
    if (body.kind === 'hole') {
      // Nothing is lit: a dark disc and the light bent round its edge.
      c.fillStyle = body.color;
      c.fill();
      c.globalAlpha = 0.9;
      c.strokeStyle = world.words.glyph.hole?.glow ?? world.words.accent;
      c.lineWidth = Math.max(1.5, 2.5 * scale);
      c.stroke();
      return;
    }
    // A globe: its colour, its bands where the world's small picture has them, a shaded side.
    c.save();
    c.clip();
    c.globalAlpha = 0.8;
    c.fillStyle = body.color;
    c.fillRect(origin - radius, origin - radius, radius * 2, radius * 2);
    const bands = world.words.glyph.bands;
    if (bands && bands.length > 0) {
      c.globalAlpha = 0.34;
      const band = (radius * 2) / bands.length;
      for (let i = 0; i < bands.length; i++) {
        c.fillStyle = bands[i];
        c.fillRect(origin - radius, origin - radius + band * i, radius * 2, band + 0.5);
      }
    }
    c.globalAlpha = 0.42;
    c.fillStyle = PALETTE.uiBg;
    c.beginPath();
    c.rect(origin - radius * 2, origin - radius * 2, radius * 4, radius * 4);
    c.arc(origin - radius * 0.3, origin - radius * 0.24, radius * 1.02, 0, TAU, true);
    c.fill('evenodd');
    c.restore();
  }

  /**
   * The floors of a world of decks, in their colours. The wide rings go down first, the road
   * strips are laid over them (a pier across a disc of light), and the round decks, a disc
   * under every place among them, go on top with the strips' ends tucked under.
   */
  private drawDecks(c: CanvasRenderingContext2D, world: PlatformWorldDef, ox: number, oz: number, kind: 'ring' | 'disc'): void {
    const scale = this.scale;
    c.lineWidth = 1;
    c.strokeStyle = PALETTE.uiInk;
    for (const shape of world.shapes) {
      if (shape.kind !== kind) continue;
      const px = ox + shape.center[0] * scale;
      const py = oz + shape.center[1] * scale;
      c.fillStyle = shape.color ?? world.ground.ground;
      c.beginPath();
      if (shape.kind === 'ring') {
        c.arc(px, py, shape.outer * scale, 0, TAU);
        // A path of its own for the inner edge: no stroke from one edge across to the other.
        c.moveTo(px + shape.inner * scale, py);
        c.arc(px, py, shape.inner * scale, 0, TAU, true);
      } else {
        c.arc(px, py, shape.radius * scale, 0, TAU);
      }
      c.globalAlpha = 0.8;
      c.fill('evenodd');
      c.globalAlpha = 0.22;
      c.stroke();
    }
    if (kind !== 'disc') return;
    for (const zone of world.zones) {
      c.fillStyle = world.ground.ground;
      c.beginPath();
      c.arc(ox + zone.center[0] * scale, oz + zone.center[1] * scale, zone.radius * scale, 0, TAU);
      c.globalAlpha = 0.8;
      c.fill();
    }
  }

  /** Start a path along `points[from … to]` (scene coordinates). */
  private trace(
    c: CanvasRenderingContext2D,
    points: readonly (readonly [number, number])[],
    from: number,
    to: number,
    ox: number,
    oz: number,
  ): void {
    const scale = this.scale;
    c.beginPath();
    for (let i = from; i <= to; i++) {
      const px = ox + points[i][0] * scale;
      const py = oz + points[i][1] * scale;
      if (i === from) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
  }

  /**
   * One landform, as a driver needs to read it: a canyon is a dark cut, a mesa a raised table
   * with its ramp, a dune sea a stippled field, a channel a pale or a glowing line, a volcano
   * a cone with a hollow top, a scarp a line with ticks down its face, a bowl a hollow (in its
   * tint, where it has one: a lake), a plain its outline filled, a massif a block of rock.
   */
  private drawLandform(
    c: CanvasRenderingContext2D,
    world: FieldWorldDef,
    form: LandformDef,
    roads: readonly RoadPath[],
    ox: number,
    oz: number,
  ): void {
    const scale = this.scale;
    const ground = world.ground;
    c.lineJoin = 'round';

    switch (form.kind) {
      case 'canyon': {
        const path = roads.find((road) => road.id === form.road);
        const def = world.roads.find((road) => road.id === form.road);
        if (!path || !def) return;
        const from = controlIndex(def, form.from, path.points.length);
        const to = controlIndex(def, form.to, path.points.length);
        // The walls, lip to lip, then the floor between them in shadow.
        c.lineCap = 'round';
        c.globalAlpha = 0.95;
        c.strokeStyle = ground.rockDark;
        c.lineWidth = Math.max(3.5, (form.floorWidth + form.wallRun * 2) * scale);
        this.trace(c, path.points, from, to, ox, oz);
        c.stroke();
        c.globalAlpha = 0.6;
        c.strokeStyle = PALETTE.uiBg;
        c.lineWidth = Math.max(2, form.floorWidth * scale);
        this.trace(c, path.points, from, to, ox, oz);
        c.stroke();
        return;
      }

      case 'mesa': {
        const px = ox + form.center[0] * scale;
        const py = oz + form.center[1] * scale;
        const bearing = (form.ramp.bearing * Math.PI) / 180;
        // Unit vector down the ramp, and across it.
        const dx = Math.sin(bearing);
        const dz = -Math.cos(bearing);
        const half = (form.ramp.width / 2) * scale;
        // The cliff all round.
        c.globalAlpha = 0.95;
        c.fillStyle = ground.rockDark;
        c.beginPath();
        c.arc(px, py, (form.topRadius + form.cliffRun) * scale, 0, TAU);
        c.fill();
        // The ramp breaks the cliff, and fades as it comes down from the lip to the plain.
        const slices = 6;
        const start = form.topRadius - form.cliffRun;
        const run = form.ramp.length + form.cliffRun;
        c.fillStyle = ground.groundLight;
        for (let i = 0; i < slices; i++) {
          const a = (start + run * (i / slices)) * scale;
          const b = (start + run * ((i + 1) / slices)) * scale;
          c.globalAlpha = 0.85 - 0.65 * (i / (slices - 1));
          c.beginPath();
          c.moveTo(px + dx * a - dz * half, py + dz * a + dx * half);
          c.lineTo(px + dx * b - dz * half, py + dz * b + dx * half);
          c.lineTo(px + dx * b + dz * half, py + dz * b - dx * half);
          c.lineTo(px + dx * a + dz * half, py + dz * a - dx * half);
          c.closePath();
          c.fill();
        }
        // The level top, standing in the light.
        c.globalAlpha = 0.85;
        c.fillStyle = ground.groundLight;
        c.beginPath();
        c.arc(px, py, form.topRadius * scale, 0, TAU);
        c.fill();
        c.globalAlpha = 0.5;
        c.strokeStyle = PALETTE.uiInk;
        c.lineWidth = 1;
        c.stroke();
        return;
      }

      case 'dunes': {
        const sand = ground.sand ?? ground.groundLight;
        const px = ox + form.center[0] * scale;
        const py = oz + form.center[1] * scale;
        c.fillStyle = sand;
        c.globalAlpha = 0.14;
        c.beginPath();
        c.arc(px, py, form.radius * scale, 0, TAU);
        c.fill();
        // Dots in rows along the crests (east-west), thinning out towards the edge of the sand.
        const rowGap = form.wavelength / 2;
        const dotGap = Math.max(form.wavelength / 3, 3.2 / scale);
        const rows = Math.ceil(form.radius / rowGap);
        const columns = Math.ceil(form.radius / dotGap);
        const r = Math.min(Math.max(scale * 1.1, 0.7), 1.3);
        c.globalAlpha = 0.8;
        c.beginPath();
        for (let j = -rows; j <= rows; j++) {
          for (let i = -columns; i <= columns; i++) {
            const x = (i + (j & 1) * 0.5 + (hash(i, j) - 0.5) * 0.5) * dotGap;
            const z = (j + (hash(j, i) - 0.5) * 0.3) * rowGap;
            const reach = Math.hypot(x, z) / form.radius;
            if (reach > 1 || (reach > 0.72 && hash(i + 97, j - 31) < (reach - 0.72) / 0.28)) continue;
            const dotX = px + x * scale;
            const dotY = py + z * scale;
            c.moveTo(dotX + r, dotY);
            c.arc(dotX, dotY, r, 0, TAU);
          }
        }
        c.fill();
        return;
      }

      case 'channel': {
        // A dry bed is a pale line; a flow that glows is drawn in the colour of its glow.
        const path = channelPath(form);
        const bed = tintOf(world, form.tint, ground.bed ?? ground.groundLight);
        c.lineCap = 'round';
        c.globalAlpha = form.glow ? 0.9 : 0.45;
        c.strokeStyle = form.glow ? (world.paint.glow ?? bed) : bed;
        c.lineWidth = Math.max(1.5, form.floorWidth * scale);
        this.trace(c, path.points, 0, path.points.length - 1, ox, oz);
        c.stroke();
        return;
      }

      case 'volcano': {
        const px = ox + form.center[0] * scale;
        const py = oz + form.center[1] * scale;
        // The cone from its foot, two contours up the flank, the lip and the hollow inside it.
        c.globalAlpha = 0.6;
        c.fillStyle = tintOf(world, form.tint, ground.rockDark);
        c.beginPath();
        c.arc(px, py, form.radius * scale, 0, TAU);
        c.fill();
        c.strokeStyle = PALETTE.uiInk;
        c.lineWidth = 1;
        c.globalAlpha = 0.14;
        for (const share of [0.68, 0.36]) {
          c.beginPath();
          c.arc(px, py, (form.craterRadius + (form.radius - form.craterRadius) * share) * scale, 0, TAU);
          c.stroke();
        }
        c.globalAlpha = 0.7;
        c.fillStyle = PALETTE.uiBg;
        c.beginPath();
        c.arc(px, py, form.craterRadius * scale, 0, TAU);
        c.fill();
        c.globalAlpha = 0.6;
        c.strokeStyle = ground.peak;
        c.lineWidth = 1.25;
        c.stroke();
        return;
      }

      case 'scarp': {
        // The face as a dark line, with short ticks running down it to the low side (the
        // right of the line's direction).
        const points = form.points;
        if (points.length < 2) return;
        c.lineCap = 'round';
        c.globalAlpha = 0.8;
        c.strokeStyle = ground.rockDark;
        c.lineWidth = Math.max(1.6, form.faceRun * scale);
        this.trace(c, points, 0, points.length - 1, ox, oz);
        c.stroke();
        const tick = Math.max(2.5, (form.faceRun + 2) * scale);
        c.globalAlpha = 0.5;
        c.strokeStyle = ground.groundLight;
        c.lineWidth = 1;
        c.beginPath();
        for (let i = 0; i < points.length - 1; i++) {
          const ax = ox + points[i][0] * scale;
          const ay = oz + points[i][1] * scale;
          const bx = ox + points[i + 1][0] * scale;
          const by = oz + points[i + 1][1] * scale;
          const length = Math.hypot(bx - ax, by - ay);
          if (length < 1) continue;
          const ux = (bx - ax) / length;
          const uy = (by - ay) / length;
          const count = Math.max(1, Math.floor(length / 5));
          for (let k = 0; k <= count; k++) {
            const t = (k / count) * length;
            c.moveTo(ax + ux * t, ay + uy * t);
            c.lineTo(ax + ux * t - uy * tick, ay + uy * t + ux * tick);
          }
        }
        c.stroke();
        return;
      }

      case 'bowl': {
        const px = ox + form.center[0] * scale;
        const py = oz + form.center[1] * scale;
        // A hollow is darker than the ground round it.
        c.globalAlpha = 0.28;
        c.fillStyle = PALETTE.uiBg;
        c.beginPath();
        c.arc(px, py, form.radius * scale, 0, TAU);
        c.fill();
        c.strokeStyle = PALETTE.uiInk;
        c.lineWidth = 1;
        c.globalAlpha = 0.16;
        c.stroke();
        for (let i = 1; i <= (form.rings ?? 0); i++) {
          c.globalAlpha = 0.1;
          c.beginPath();
          c.arc(px, py, form.radius * (1 + i * 0.14) * scale, 0, TAU);
          c.stroke();
        }
        if (!form.tint) return;
        // What lies in it (ice, a lake a pack fills): its floor, and a wash up the sides.
        const tint = tintOf(world, form.tint, ground.groundLight);
        c.fillStyle = tint;
        c.globalAlpha = 0.3;
        c.beginPath();
        c.arc(px, py, form.radius * scale, 0, TAU);
        c.fill();
        c.globalAlpha = 0.85;
        c.beginPath();
        c.arc(px, py, Math.max(1.5, ((form.floorRadius + form.radius) / 2) * scale), 0, TAU);
        c.fill();
        c.globalAlpha = 0.35;
        c.stroke();
        return;
      }

      case 'shade': {
        // Paint only: the ground on the side that faces `bearing` is darker, with a soft edge.
        const px = ox + form.center[0] * scale;
        const py = oz + form.center[1] * scale;
        const turn = (form.bearing * Math.PI) / 180;
        const dx = Math.sin(turn);
        const dz = -Math.cos(turn);
        const soft = Math.max(1, form.blend * scale) / 2;
        const reach = (form.radius ?? this.extent * 2) * scale;
        const strength = Math.min(Math.max(form.strength, 0), 1) * 0.6;
        const gradient = c.createLinearGradient(px - dx * soft, py - dz * soft, px + dx * soft, py + dz * soft);
        gradient.addColorStop(0, 'rgba(10, 11, 30, 0)');
        gradient.addColorStop(1, `rgba(10, 11, 30, ${strength})`);
        c.save();
        if (form.radius !== undefined) {
          c.beginPath();
          c.arc(px, py, reach, 0, TAU);
          c.clip();
        }
        c.globalAlpha = 1;
        c.fillStyle = gradient;
        c.fillRect(px - reach, py - reach, reach * 2, reach * 2);
        c.restore();
        return;
      }

      case 'plain': {
        if (form.outline.length < 3) return;
        this.trace(c, form.outline, 0, form.outline.length - 1, ox, oz);
        c.closePath();
        c.globalAlpha = 0.5;
        c.fillStyle = tintOf(world, form.tint, ground.groundLight);
        c.fill();
        c.globalAlpha = 0.3;
        c.strokeStyle = PALETTE.uiInk;
        c.lineWidth = 1;
        c.stroke();
        return;
      }

      case 'massif': {
        const px = ox + form.center[0] * scale;
        const py = oz + form.center[1] * scale;
        // Rock in three steps: its foot, its shoulders, its peak.
        c.globalAlpha = 0.92;
        c.fillStyle = ground.rockDark;
        c.beginPath();
        c.arc(px, py, form.radius * scale, 0, TAU);
        c.fill();
        c.fillStyle = ground.rock;
        c.beginPath();
        c.arc(px, py, form.radius * 0.64 * scale, 0, TAU);
        c.fill();
        c.globalAlpha = 0.8;
        c.fillStyle = ground.peak;
        c.beginPath();
        c.arc(px, py, Math.max(1, form.radius * 0.26 * scale), 0, TAU);
        c.fill();
        return;
      }

      default: {
        // A kind added to the contract and not drawn here stops the build, not the map.
        const unknown: never = form;
        void unknown;
      }
    }
  }

  /** A small house: the mark of a settlement, unlike a place's dot or a pad's tick. `unit` is half its width, CSS px. */
  private drawHouse(c: CanvasRenderingContext2D, px: number, py: number, unit: number): void {
    // A roof with eaves over four walls.
    c.beginPath();
    c.moveTo(px, py - unit * 1.15);
    c.lineTo(px + unit * 1.15, py - unit * 0.05);
    c.lineTo(px + unit * 0.78, py - unit * 0.05);
    c.lineTo(px + unit * 0.78, py + unit * 0.95);
    c.lineTo(px - unit * 0.78, py + unit * 0.95);
    c.lineTo(px - unit * 0.78, py - unit * 0.05);
    c.lineTo(px - unit * 1.15, py - unit * 0.05);
    c.closePath();
    // A dark rim first: it must read on pale ice and on a ring of light as well as on dark rock.
    c.lineJoin = 'round';
    c.lineWidth = 3;
    c.globalAlpha = 0.9;
    c.strokeStyle = PALETTE.uiBg;
    c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = PALETTE.uiInk;
    c.fill();
    // Its door.
    c.fillStyle = PALETTE.uiBg;
    c.fillRect(px - unit * 0.24, py + unit * 0.3, unit * 0.48, unit * 0.65);
  }

  /**
   * The people's name beside their house, on the first side that is free: right, left, under,
   * over. It stays inside the disc of the sheet, and off what `taken` holds (the places' dots
   * and labels, the north mark) where it can.
   */
  private drawSettlementName(
    c: CanvasRenderingContext2D,
    name: string,
    px: number,
    py: number,
    house: number,
    taken: readonly Box[],
    own: Box | null,
    fontPx: number,
  ): void {
    const origin = this.origin;
    const label = name.toUpperCase();
    c.font = `600 ${fontPx}px "${FONTS.monoFamily}", monospace`;
    const width = c.measureText(label).width;
    const reach = house * 1.15 + 4;
    const limit = origin - 4;
    /** The row of text with its top at `y`: how far left and right of the middle it may run inside the disc. */
    const chord = (y: number): number => {
      const off = Math.max(Math.abs(y - origin), Math.abs(y + fontPx - origin));
      return off < limit ? Math.sqrt(limit * limit - off * off) : -1;
    };
    // Left edge and top of the text on each side, in the order tried. Under and over the house
    // the word slides along its row to stay on the sheet (a settlement at the rim).
    const beside = py - fontPx / 2;
    const under = py + house * 0.95 + 4;
    const over = py - house * 1.15 - 4 - fontPx;
    const slide = (y: number): number => {
      const half = chord(y);
      return Math.min(Math.max(px - width / 2, origin - half), origin + half - width);
    };
    const spots: readonly (readonly [number, number])[] = [
      [px + reach, beside],
      [px - reach - width, beside],
      [slide(under), under],
      [slide(over), over],
      [px + reach, under],
      [px - reach - width, under],
      [px + reach, over],
      [px - reach - width, over],
      [slide(under + fontPx), under + fontPx],
      [slide(over - fontPx), over - fontPx],
    ];
    let pick = -1;
    let fallback = -1;
    for (let i = 0; i < spots.length && pick < 0; i++) {
      const [x, y] = spots[i];
      const half = chord(y);
      if (half < 0 || x < origin - half - 0.5 || x + width > origin + half + 0.5) continue;
      if (fallback < 0) fallback = i;
      // With air round it: hard against a place's label the two would read as one.
      const box: Box = { x0: x - 4, y0: y - 4, x1: x + width + 4, y1: y + fontPx + 4 };
      if (!taken.some((other) => other !== own && overlaps(box, other))) pick = i;
    }
    const [x, top] = spots[pick >= 0 ? pick : Math.max(fallback, 0)];
    const y = Math.round(top * this.baseDpr) / this.baseDpr;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.lineJoin = 'round';
    c.lineWidth = 3;
    c.strokeStyle = PALETTE.uiBg;
    c.globalAlpha = 0.9;
    c.strokeText(label, x, y);
    c.globalAlpha = 1;
    c.fillStyle = PALETTE.uiInk;
    c.fillText(label, x, y);
  }

  /**
   * One word per place. The whole-world view reserves space for the settlement name.
   * The following view stores each word as a separate strip of device pixels.
   */
  private drawShortLabels(c: CanvasRenderingContext2D, dot: number, ox: number, oz: number, northPx: number): Box[] | null {
    const { size, scale, origin, dpr } = this;
    const fontPx = shortFontPx(size, this.follow > 0);
    const northBottom = northPx > 0 ? northTop(size) + northPx : 0;
    const taken: Box[] | null = this.follow ? null : [];
    const row = Math.ceil((fontPx + 5) * dpr);
    if (this.follow) {
      const sheet = this.labelSheet ??= document.createElement('canvas');
      const height = row * this.world.zones.length;
      if (sheet.width !== this.canvas.width) sheet.width = this.canvas.width;
      if (sheet.height !== height) sheet.height = height;
      const ink = sheet.getContext('2d');
      if (!ink) return null;
      ink.setTransform(dpr, 0, 0, dpr, 0, 0);
      ink.clearRect(0, 0, sheet.width / dpr, sheet.height / dpr);
      c = ink;
    }
    if (taken && northPx > 0) taken.push({ x0: origin - northPx, y0: 0, x1: origin + northPx, y1: northBottom });
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.lineJoin = 'round';
    c.strokeStyle = PALETTE.uiBg;
    c.font = `700 ${fontPx}px "${FONTS.monoFamily}", monospace`;
    c.lineWidth = 3;
    for (const zone of this.world.zones) {
      let px = ox + zone.center[0] * scale;
      const py = oz + zone.center[1] * scale;
      const label = shortLabel(zone).toUpperCase();
      const half = c.measureText(label).width / 2 + 2;
      // Fast travel drops the rover at the zone's spawn: label the other side of the dot.
      let top = zone.spawn.z >= zone.center[1] ? py - 6 - fontPx : py + 5;
      // Unless that side is where the north mark stands.
      if (northPx && top < northBottom + 1 && Math.abs(px - origin) < northPx + half) {
        top = northBottom + 1 + fontPx <= py - dot - 1 ? northBottom + 1 : py + 5;
      }
      if (taken) {
        top = Math.round(top * this.baseDpr) / this.baseDpr;
        taken.push({ x0: px - dot - 2, y0: py - dot - 2, x1: px + dot + 2, y1: py + dot + 2 }, { x0: px - half, y0: top - 1, x1: px + half, y1: top + fontPx + 1 });
      } else {
        const width = 2 * Math.ceil(half * dpr);
        const x = Math.round(px * dpr) - width / 2;
        const y = Math.round((top - 2) * dpr);
        px = width / (2 * dpr);
        top = (this.labels.length * row + Math.round(2 * dpr)) / dpr;
        this.labels.push({ x, y, width, height: row });
      }
      c.globalAlpha = 0.9;
      c.strokeText(label, px, top);
      c.globalAlpha = 1;
      c.fillStyle = PALETTE.uiInk;
      c.fillText(label, px, top);
    }
    return taken;
  }

  /**
   * Name and subtitle per place, each on whichever side of its dot is free. `northPx` is the
   * size of the north mark drawn at the top of this layer (0: none), which a label keeps off;
   * `settled` is the settlement's mark, kept off likewise. Returns what is now covered.
   */
  private drawFullLabels(c: CanvasRenderingContext2D, dot: number, ox: number, oz: number, northPx: number, settled: Box | null): Box[] {
    const { scale, origin, size } = this;
    const zones = this.world.zones;
    // Keep two lines clear of the rim on the smallest full maps.
    const namePx = size < 340 ? 12 : 13;
    const subPx = 10;
    const nameFont = `700 ${namePx}px "${FONTS.displayFamily}", sans-serif`;
    const subFont = `600 ${subPx}px "${FONTS.monoFamily}", monospace`;
    const lineStep = size < 340 ? 13 : 16;
    const height = lineStep + subPx;
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.lineJoin = 'round';
    c.strokeStyle = PALETTE.uiBg;

    // The dots are obstacles too: a label must not sit on a neighbour's marker.
    const taken: Box[] = zones.map((zone) => {
      const px = ox + zone.center[0] * scale;
      const py = oz + zone.center[1] * scale;
      return { x0: px - dot - 2, y0: py - dot - 2, x1: px + dot + 2, y1: py + dot + 2 };
    });
    const north: Box | null =
      northPx > 0 ? { x0: origin - northPx, y0: 0, x1: origin + northPx, y1: northTop(size) + northPx - 1 } : null;
    if (north) taken.push(north);
    if (settled) taken.push(settled);

    for (const zone of zones) {
      const px = ox + zone.center[0] * scale;
      const py = oz + zone.center[1] * scale;
      const sub = zone.subtitle.toUpperCase();
      c.font = nameFont;
      const nameHalf = c.measureText(zone.name).width / 2 + 2;
      c.font = subFont;
      const subHalf = c.measureText(sub).width / 2 + 2;

      // Prefer the side away from the spawn. In a tight group slide a little to
      // either side, keeping the dot under the title and both lines clear of neighbours.
      let above = py - dot - 5 - height;
      if (north && Math.abs(px - origin) < northPx + nameHalf) above = Math.max(above, north.y1 + 1);
      const below = py + dot + 5;
      const order = zone.spawn.z >= zone.center[1] ? [above, below] : [below, above];
      const name: Box = { x0: 0, y0: 0, x1: 0, y1: 0 };
      const detail: Box = { ...name };
      let x = px;
      let top = order[0];
      const place = (cx: number, y: number) => {
        x = cx;
        top = Math.round(y * this.baseDpr) / this.baseDpr;
        name.x0 = x - nameHalf;
        name.x1 = x + nameHalf;
        name.y0 = top;
        name.y1 = top + namePx;
        detail.x0 = x - subHalf;
        detail.x1 = x + subHalf;
        detail.y0 = top + lineStep;
        detail.y1 = top + height;
      };
      let clear = false;
      for (const dx of LABEL_SHIFTS) {
        if (clear || Math.abs(dx) > nameHalf / 2) break;
        for (const y of order) {
          place(px + dx, y);
          if (!fitsDisc(name, origin) || !fitsDisc(detail, origin)) continue;
          if (!taken.some((other) => overlaps(name, other) || overlaps(detail, other))) {
            clear = true;
            break;
          }
        }
      }
      if (!clear) place(px, order[0]);
      taken.push(name, detail);

      c.font = nameFont;
      c.lineWidth = 4;
      c.globalAlpha = 0.9;
      c.strokeText(zone.name, x, top);
      c.globalAlpha = 1;
      c.fillStyle = PALETTE.uiInk;
      c.fillText(zone.name, x, top);
      c.font = subFont;
      c.lineWidth = 3;
      c.globalAlpha = 0.9;
      c.strokeText(sub, x, top + lineStep);
      c.globalAlpha = 1;
      c.fillStyle = zone.color;
      c.fillText(sub, x, top + lineStep);
    }
    return taken;
  }
}

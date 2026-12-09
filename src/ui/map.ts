/**
 * North-up map of one world on a 2D canvas: drivable boundary, landforms, roads, water, zones
 * and the rover. The static part is rendered once into an offscreen layer; each redraw is one
 * blit plus the arrow.
 *
 * Two views. The map dialog shows the whole world. The minimap follows the rover at a closer
 * zoom (a dozen places on a 164 px disc cannot all carry a label), and marks the places beyond
 * its edge as coloured pips on the rim, in the direction they lie.
 *
 * Every world is drawn the same way from its WorldDef, around its own centre: positions come
 * in as scene coordinates and the world's centre is taken off here.
 */
import { FONTS, PALETTE, WORLDS, basinShoreRadius, type LandformDef, type RoadDef, type WorldDef } from '../config';
import { roadPaths, sampleRoad, type RoadPath } from '../world/roads';
import type { Interactable, ZoneId } from '../types';
import { shortLabel } from './zone-info';

const TAU = Math.PI * 2;
/** The whole-world map reaches this much further than the drivable radius, to show the rim. */
const EXTENT_SCALE = 1.13;
const MAX_DPR = 2;
/** Zones are easier to hit than their dot: at least this many CSS px around the centre. */
const MIN_HIT_PX = 18;

export type MapLabels = 'none' | 'short' | 'full';

export interface MapBaseOptions {
  /** The world to draw. */
  world: WorldDef;
  labels: MapLabels;
  /** Drawn as small ticks so the map shows where the things to visit are. */
  interactables?: readonly Interactable[];
  /** Ringed more strongly. */
  currentZone?: ZoneId | null;
  /**
   * Metres from the middle of the view to its edge. When given, the map follows the rover;
   * when omitted, it shows the whole world and the rover moves across it.
   */
  viewRadius?: number;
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

/**
 * CSS px from the top of a map to its north mark. Close under the edge: the place due north
 * of a world's middle (the launch complex) has its label there.
 */
function northTop(size: number): number {
  return Math.min(Math.max(3, size * 0.022), 4);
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
  private size = 0;
  private dpr = 1;
  /** CSS px per world metre. */
  private scale = 1;
  /** View radius in metres while following the rover; 0 shows the whole world. */
  private follow = 0;
  /** CSS px from the static layer's corner to the middle of the world. */
  private origin = 0;
  private world: WorldDef = WORLDS.moon;
  /** Metres from the middle of the world to the edge of its whole-world map. */
  private extent = WORLDS.moon.radius * EXTENT_SCALE;
  /** The middle of the world, scene coordinates. */
  private cx = 0;
  private cz = 0;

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
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    this.size = size;
    this.dpr = dpr;
    this.world = options.world;
    this.extent = options.world.radius * EXTENT_SCALE;
    this.cx = options.world.center[0];
    this.cz = options.world.center[1];
    this.follow = options.viewRadius ?? 0;
    this.scale = size / 2 / (this.follow || this.extent);
    // Following, the static layer holds the whole world at the closer zoom and the view pans over it.
    const baseSize = this.follow ? Math.ceil(this.extent * 2 * this.scale) : size;
    this.origin = baseSize / 2;
    this.fit(this.canvas, Math.round(size * dpr));
    this.fit(this.base, Math.round(baseSize * dpr));
    this.drawBase(options, baseSize);
  }

  private fit(canvas: HTMLCanvasElement, pixels: number): void {
    if (canvas.width !== pixels) canvas.width = pixels;
    if (canvas.height !== pixels) canvas.height = pixels;
  }

  /**
   * Blit the static layer and draw the rover on top. Allocation-free. `marker` false leaves
   * the rover out: it is on another world than the one on show.
   */
  draw(x: number, z: number, heading: number, marker = true): void {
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
      // Space, then the world panned so the rover sits in the middle.
      c.globalAlpha = 0.9;
      c.fillStyle = PALETTE.uiBg;
      c.fillRect(0, 0, this.canvas.width, this.canvas.height);
      c.globalAlpha = 1;
      c.drawImage(this.base, Math.round((half - this.origin - mx) * dpr), Math.round((half - this.origin - mz) * dpr));
      this.drawRim(c, x, z);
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

  /** Following view: a pip on the rim for every place beyond the edge, and the north mark. */
  private drawRim(c: CanvasRenderingContext2D, x: number, z: number): void {
    const { dpr, scale, size } = this;
    const half = size / 2;
    const pip = Math.max(2.4, size / 46);
    const ring = half - pip - 3;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const zones = this.world.zones;
    for (let i = 0; i < zones.length; i++) {
      const zone = zones[i];
      const dx = zone.center[0] - x;
      const dz = zone.center[1] - z;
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
    // The world slides under the north mark here: a dark tab keeps it apart from what passes.
    const fontPx = Math.max(8, size / 17);
    c.globalAlpha = 0.85;
    c.fillStyle = PALETTE.uiBg;
    c.beginPath();
    c.arc(half, northTop(size) + fontPx * 0.42, fontPx * 0.95, 0, TAU);
    c.fill();
    this.drawNorth(c, half, size, fontPx);
  }

  private drawNorth(c: CanvasRenderingContext2D, half: number, size: number, fontPx: number): void {
    const top = northTop(size);
    c.font = `600 ${fontPx}px "${FONTS.monoFamily}", monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.lineJoin = 'round';
    c.lineWidth = 3;
    c.strokeStyle = PALETTE.uiBg;
    c.globalAlpha = 0.9;
    c.strokeText('N', half, top);
    c.fillStyle = PALETTE.uiInk;
    c.fillText('N', half, top);
    c.globalAlpha = 1;
  }

  private drawBase(options: MapBaseOptions, baseSize: number): void {
    const c = this.baseCtx;
    if (!c) return;
    const { size, dpr, scale, origin, world } = this;
    // Where scene (0, 0) falls on the layer: scene points are drawn from here, the world's own
    // disc from `origin`.
    const ox = origin - this.cx * scale;
    const oz = origin - this.cz * scale;
    const full = options.labels === 'full';
    const following = this.follow > 0;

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
    }

    // The lit ground inside the rim.
    c.globalAlpha = 0.24;
    c.fillStyle = world.ground.ground;
    c.beginPath();
    c.arc(origin, origin, world.radius * scale, 0, TAU);
    c.fill();

    // Range rings every 60 m.
    c.globalAlpha = 0.1;
    c.strokeStyle = PALETTE.uiInk;
    c.lineWidth = 1;
    for (let r = 60; r < world.radius; r += 60) {
      c.beginPath();
      c.arc(origin, origin, r * scale, 0, TAU);
      c.stroke();
    }

    // What the ground does besides lying flat, under the roads that cross it. Only as far as
    // the rover can drive: a dune sea may run on under the rim.
    const roads = roadPaths(world.id);
    if (world.landforms.length > 0) {
      c.save();
      c.beginPath();
      c.arc(origin, origin, world.radius * scale, 0, TAU);
      c.clip();
      for (const form of world.landforms) this.drawLandform(c, form, roads, ox, oz);
      c.restore();
    }

    // Roads.
    c.globalAlpha = full ? 0.6 : 0.7;
    c.strokeStyle = world.ground.road;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const road of roads) {
      c.lineWidth = Math.max(full ? 2 : 1.4, road.width * scale);
      this.trace(c, road.points, 0, road.points.length - 1, ox, oz);
      c.stroke();
    }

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

    // Things to drive up to. The list holds every world's: only this one's are on the sheet.
    if (options.interactables) {
      c.globalAlpha = 0.85;
      c.fillStyle = PALETTE.uiInk;
      for (const item of options.interactables) {
        if (Math.hypot(item.position.x - this.cx, item.position.z - this.cz) > this.extent) continue;
        c.beginPath();
        c.arc(ox + item.position.x * scale, oz + item.position.z * scale, 1.6, 0, TAU);
        c.fill();
      }
    }

    // Drivable boundary.
    c.globalAlpha = 0.6;
    c.strokeStyle = PALETTE.uiInk;
    c.lineWidth = full ? 1.5 : 1;
    c.setLineDash(full ? [5, 6] : [2.5, 3.5]);
    c.beginPath();
    c.arc(origin, origin, world.radius * scale, 0, TAU);
    c.stroke();
    c.setLineDash([]);

    // Zone centres.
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
    }

    const northPx = full ? 10 : Math.min(Math.max(8, size / 17), 11);
    if (full) this.drawFullLabels(c, dot, ox, oz, following ? 0 : northPx);
    else if (options.labels === 'short') this.drawShortLabels(c, ox, oz, following ? 0 : northPx);

    if (!following) this.drawNorth(c, origin, size, northPx);
    c.restore();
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
   * with its ramp, a dune sea a stippled field, a dry channel a pale line.
   */
  private drawLandform(
    c: CanvasRenderingContext2D,
    form: LandformDef,
    roads: readonly RoadPath[],
    ox: number,
    oz: number,
  ): void {
    const { scale, world } = this;
    const ground = world.ground;
    c.lineJoin = 'round';

    if (form.kind === 'canyon') {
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

    if (form.kind === 'mesa') {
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

    if (form.kind === 'dunes') {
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

    // A dry channel.
    const path = channelPath(form);
    c.lineCap = 'round';
    c.globalAlpha = 0.45;
    c.strokeStyle = ground.bed ?? ground.groundLight;
    c.lineWidth = Math.max(1.5, form.floorWidth * scale);
    this.trace(c, path.points, 0, path.points.length - 1, ox, oz);
    c.stroke();
  }

  /** One word per place, e.g. "PROJECTS". `northPx` as for the full labels. */
  private drawShortLabels(c: CanvasRenderingContext2D, ox: number, oz: number, northPx: number): void {
    const { size, scale, origin } = this;
    const fontPx = Math.min(Math.max(7.5, size / 20), 10);
    const northBottom = northPx > 0 ? northTop(size) + northPx : 0;
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.lineJoin = 'round';
    c.strokeStyle = PALETTE.uiBg;
    c.font = `600 ${fontPx}px "${FONTS.monoFamily}", monospace`;
    c.lineWidth = 3;
    for (const zone of this.world.zones) {
      const px = ox + zone.center[0] * scale;
      const py = oz + zone.center[1] * scale;
      const label = shortLabel(zone).toUpperCase();
      // Fast travel drops the rover at the zone's spawn: label the other side of the dot.
      let top = zone.spawn.z >= zone.center[1] ? py - 6 - fontPx : py + 5;
      // Unless that side is where the north mark stands.
      if (top < northBottom && Math.abs(px - origin) < northPx + c.measureText(label).width / 2) top = py + 5;
      c.globalAlpha = 0.9;
      c.strokeText(label, px, top);
      c.globalAlpha = 1;
      c.fillStyle = PALETTE.uiInk;
      c.fillText(label, px, top);
    }
  }

  /**
   * Name and subtitle per place, each on whichever side of its dot is free. `northPx` is the
   * size of the north mark drawn at the top of this layer (0: none), which a label keeps off.
   */
  private drawFullLabels(c: CanvasRenderingContext2D, dot: number, ox: number, oz: number, northPx: number): void {
    const { scale, origin, size } = this;
    const zones = this.world.zones;
    const nameFont = `600 12.5px "${FONTS.displayFamily}", sans-serif`;
    const subFont = `500 9px "${FONTS.monoFamily}", monospace`;
    const height = 27;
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

    for (const zone of zones) {
      const px = ox + zone.center[0] * scale;
      const py = oz + zone.center[1] * scale;
      const sub = zone.subtitle.toUpperCase();
      c.font = nameFont;
      const nameWidth = c.measureText(zone.name).width;
      c.font = subFont;
      const halfWidth = Math.max(nameWidth, c.measureText(sub).width) / 2 + 2;
      const box = (top: number): Box => ({ x0: px - halfWidth, y0: top, x1: px + halfWidth, y1: top + height });

      // Fast travel drops the rover at the zone's spawn: prefer the other side of the dot.
      const above = py - dot - 5 - height;
      const below = py + dot + 5;
      const order = zone.spawn.z >= zone.center[1] ? [above, below] : [below, above];
      let place = box(order[0]);
      if (taken.some((other) => overlaps(place, other))) {
        const alternative = box(order[1]);
        if (!taken.some((other) => overlaps(alternative, other))) place = alternative;
      }
      // Right under the north mark the two would read as one word: the slack between a label
      // and its own dot goes to the mark instead.
      if (north && place.y0 === above && place.x0 < north.x1 && place.x1 > north.x0 && above < north.y1 + 3) {
        place = box(Math.min(above + 3, north.y1 + 3));
      }
      taken.push(place);

      const top = place.y0;
      c.font = nameFont;
      c.lineWidth = 4;
      c.globalAlpha = 0.9;
      c.strokeText(zone.name, px, top);
      c.globalAlpha = 1;
      c.fillStyle = PALETTE.uiInk;
      c.fillText(zone.name, px, top);
      c.font = subFont;
      c.lineWidth = 3;
      c.globalAlpha = 0.9;
      c.strokeText(sub, px, top + 16);
      c.globalAlpha = 1;
      c.fillStyle = zone.color;
      c.fillText(sub, px, top + 16);
    }
  }
}

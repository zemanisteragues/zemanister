/**
 * The built things of the canyon run: the two gantries, the stand of the results board, the
 * shelter at the trailhead, the lookout on the lip, and the paint on the ground. All of it is
 * sculpted into the site's merged meshes; each function leaves the colliders that match.
 *
 * Parts are laid out in the frame of the course where they stand: +X is the driver's right,
 * -Z the direction of travel.
 */
import * as THREE from 'three';
import { paintMaterial } from '../../props';
import { headingOf, poseAt, type Pose } from './course';
import { TINT, type Site } from './site';

const _pose: Pose = { x: 0, z: 0, tx: 0, tz: 1 };

export const GANTRY = { clearance: 5, postX: 5.7, header: 1.5, lightY: 4.55, lightSpacing: 0.95, lights: 5 } as const;

export interface Frame {
  x: number;
  y: number;
  z: number;
  heading: number;
}

/** A point given in a frame's own axes (x to its right, z towards its back), in world space. */
export function inFrame(frame: Frame, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const cos = Math.cos(frame.heading);
  const sin = Math.sin(frame.heading);
  return out.set(frame.x + x * cos + z * sin, frame.y + y, frame.z - x * sin + z * cos);
}

const _v = new THREE.Vector3();

/** An upright box collider given in a frame's own axes. */
function solid(site: Site, frame: Frame, x: number, y: number, z: number, hx: number, hy: number, hz: number): void {
  inFrame(frame, x, y, z, _v);
  site.post(_v.x, _v.y, _v.z, hx, hy, hz, frame.heading);
}

/**
 * A gantry across the course at `s`: two posts and a header, in the family of the kit's
 * gateway. `lights` hangs the panel for the start lights under it (the lamps themselves change
 * colour, so the place adds them); `chequer` gives the header a finish band. Returns its frame.
 */
export function gantry(site: Site, s: number, opts: { lights?: boolean; chequer?: boolean } = {}): Frame {
  poseAt(s, 0, _pose);
  const frame: Frame = { x: _pose.x, y: site.y(_pose.x, _pose.z), z: _pose.z, heading: headingOf(_pose.tx, _pose.tz) };
  const p = site.paint(s);
  const l = site.glow(s);
  const { clearance, postX, header } = GANTRY;
  const top = clearance + header;
  p.push({ p: [frame.x, frame.y, frame.z], r: [0, frame.heading, 0] });
  l.push({ p: [frame.x, frame.y, frame.z], r: [0, frame.heading, 0] });
  for (const side of [-1, 1]) {
    const x = side * postX;
    p.box(1.5, 0.45, 1.5, TINT.trim, { p: [x, 0.225, 0] });
    p.box(0.95, top - 0.45, 0.95, TINT.hull, { p: [x, 0.45 + (top - 0.45) / 2, 0] });
    p.box(1.03, 0.4, 1.03, TINT.zone, { p: [x, 1.5, 0] });
    p.box(1.03, 0.1, 1.03, TINT.trim, { p: [x, 1.76, 0] });
    p.box(1.2, 0.24, 1.2, TINT.trim, { p: [x, top + 0.12, 0] });
    for (const face of [-1, 1]) l.box(0.12, clearance - 2.9, 0.05, TINT.zone, { p: [x, 2.1 + (clearance - 2.9) / 2, face * 0.5] });
    l.box(0.3, 0.14, 0.3, TINT.zone, { p: [x, top + 0.31, 0] });
    solid(site, frame, x, top / 2, 0, 0.75, top / 2, 0.75);
  }
  // Header: a dark face between two hull rails.
  p.box(postX * 2 - 0.9, header, 0.8, TINT.hull, { p: [0, clearance + header / 2, 0] });
  for (const face of [-1, 1]) p.box(postX * 2 - 1.5, header - 0.42, 0.08, TINT.trim, { p: [0, clearance + header / 2, face * 0.41] });
  p.box(postX * 2 - 0.9, 0.16, 0.92, TINT.trim, { p: [0, clearance + 0.08, 0] });
  p.box(postX * 2 - 0.9, 0.16, 0.92, TINT.trim, { p: [0, top - 0.08, 0] });
  for (const face of [-1, 1]) l.box(postX * 2 - 1.4, 0.07, 0.08, TINT.zone, { p: [0, clearance - 0.035, face * 0.3] });
  if (opts.chequer) {
    // Two rows of squares under the header, on both faces.
    const squares = 22;
    const size = (postX * 2 - 1.6) / squares;
    for (const face of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < squares; i++) {
          if ((i + row) % 2 === 0) continue;
          p.box(size, size, 0.05, TINT.hull, { p: [-(postX - 0.8) + (i + 0.5) * size, clearance - 0.2 - (row + 0.5) * size, face * 0.44] });
        }
      }
      p.box(postX * 2 - 1.6, 2 * size + 0.08, 0.04, TINT.trim, { p: [0, clearance - 0.2 - size, face * 0.4] });
    }
    p.box(postX * 2 - 1.4, 2 * size + 0.3, 0.76, TINT.trimLight, { p: [0, clearance - 0.16 - size, 0] });
  }
  if (opts.lights) {
    // The light panel hangs under the header, facing the start mark (which is behind: +Z).
    const span = (GANTRY.lights - 1) * GANTRY.lightSpacing;
    p.box(span + 1.3, 0.86, 0.3, TINT.trim, { p: [0, GANTRY.lightY, 0] });
    p.box(span + 1.5, 0.08, 0.38, TINT.hull, { p: [0, GANTRY.lightY + 0.47, 0] });
    for (const side of [-1, 1]) p.box(0.1, 0.5, 0.1, TINT.trimLight, { p: [side * (span / 2 + 0.3), clearance - 0.1, 0] });
  }
  p.pop();
  l.pop();
  solid(site, frame, 0, clearance + header / 2, 0, postX, header / 2, 0.46);
  return frame;
}

export const BOARD = { width: 4.7, bottom: 1.25 } as const;

/**
 * The stand of the results board at (x, z), its screen facing `heading`. The screen itself is a
 * textured plane the place hangs on it; `height` is that plane's height.
 */
export function boardStand(site: Site, s: number, x: number, z: number, heading: number, height: number): Frame {
  const frame: Frame = { x, y: site.y(x, z), z, heading };
  const p = site.paint(s);
  const l = site.glow(s);
  const w = BOARD.width;
  const mid = BOARD.bottom + height / 2;
  p.push({ p: [x, frame.y, z], r: [0, heading, 0] });
  l.push({ p: [x, frame.y, z], r: [0, heading, 0] });
  p.box(w + 0.9, 0.3, 1.5, TINT.trim, { p: [0, 0.15, 0.1] });
  for (const side of [-1, 1]) {
    p.box(0.34, BOARD.bottom + height + 0.3, 0.34, TINT.hull, { p: [side * (w / 2 + 0.05), (BOARD.bottom + height + 0.3) / 2, 0.16] });
    p.box(0.42, 0.3, 0.42, TINT.zone, { p: [side * (w / 2 + 0.05), 0.75, 0.16] });
    p.beam([side * (w / 2 - 0.5), 0.3, 0.75], [side * (w / 2 - 0.1), BOARD.bottom + height * 0.55, 0.2], 0.12, 0.12, TINT.trimLight);
  }
  p.box(w + 0.44, height + 0.44, 0.2, TINT.hull, { p: [0, mid, 0.13] });
  p.box(w + 0.16, height + 0.16, 0.05, TINT.trim, { p: [0, mid, 0.01] });
  p.box(w + 0.8, 0.14, 0.5, TINT.trim, { p: [0, BOARD.bottom + height + 0.37, 0.1] });
  l.box(w + 0.3, 0.06, 0.05, TINT.zone, { p: [0, mid + height / 2 + 0.15, -0.01] });
  l.box(w + 0.3, 0.06, 0.05, TINT.zone, { p: [0, mid - height / 2 - 0.15, -0.01] });
  p.pop();
  l.pop();
  solid(site, frame, 0, (BOARD.bottom + height + 0.4) / 2, 0.15, w / 2 + 0.3, (BOARD.bottom + height + 0.4) / 2, 0.42);
  return frame;
}

/**
 * A small open shelter at (x, z), its open side facing `heading`: a roof on four posts with a
 * back screen, a bench and a strip of light under the eave.
 */
export function shelter(site: Site, s: number, x: number, z: number, heading: number): void {
  const frame: Frame = { x, y: site.y(x, z), z, heading };
  const p = site.paint(s);
  const l = site.glow(s);
  const W = 5.6;
  const D = 3.2;
  p.push({ p: [x, frame.y, z], r: [0, heading, 0] });
  l.push({ p: [x, frame.y, z], r: [0, heading, 0] });
  p.box(W + 0.5, 0.16, D + 0.5, TINT.trimLight, { p: [0, 0.08, 0] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const h = sz === -1 ? 3.1 : 2.6;
      p.box(0.22, h, 0.22, TINT.trim, { p: [sx * (W / 2 - 0.15), h / 2, sz * (D / 2 - 0.15)] });
      solid(site, frame, sx * (W / 2 - 0.15), h / 2, sz * (D / 2 - 0.15), 0.14, h / 2, 0.14);
    }
  }
  // Back screen with a band in the zone's colour, and a bench along it.
  p.box(W - 0.3, 1.9, 0.12, TINT.hull, { p: [0, 1.25, D / 2 - 0.15] });
  p.box(W - 0.3, 0.3, 0.14, TINT.zone, { p: [0, 1.9, D / 2 - 0.15] });
  p.box(W - 1.2, 0.12, 0.62, TINT.shade, { p: [0, 0.62, D / 2 - 0.6] });
  for (const sx of [-1, 1]) p.box(0.14, 0.46, 0.5, TINT.trim, { p: [sx * (W / 2 - 1.1), 0.39, D / 2 - 0.6] });
  // Roof, tipped up towards the open side.
  p.box(W + 0.9, 0.16, D + 1.3, TINT.hull, { p: [0, 2.98, -0.1], r: [0.155, 0, 0] });
  p.box(W + 0.9, 0.3, 0.14, TINT.zone, { p: [0, 3.28, -(D / 2 + 0.72)] });
  l.box(W - 0.6, 0.06, 0.1, TINT.lamp, { p: [0, 3.06, -(D / 2 + 0.5)] });
  p.pop();
  l.pop();
  solid(site, frame, 0, 1.1, D / 2 - 0.15, W / 2 - 0.15, 1.1, 0.1);
  solid(site, frame, 0, 0.36, D / 2 - 0.6, W / 2 - 0.6, 0.36, 0.33);
}

/**
 * The lookout: a railed deck standing out over the lip of the canyon. `s` and `sign` say where
 * (which side of the course); the deck is level with the plain behind it, the rover drives on
 * from that side, and three sides are railed. Returns the middle of the deck.
 */
export function lookout(site: Site, s: number, sign: number): { x: number; y: number; z: number; heading: number } {
  // The lip: where the ground, coming up out of the canyon, reaches the plain.
  const plain = site.floor(s, sign * 24);
  let lip = 12;
  for (let d = 8; d <= 24; d += 0.25) {
    if (site.floor(s, sign * d) >= plain - 0.35) {
      lip = d;
      break;
    }
  }
  const DEPTH = 5.2;
  const WIDTH = 6.4;
  const OVER = 2.6;
  // The deck's middle, and a frame that faces the canyon (its -Z looks at the course).
  poseAt(s, sign * (lip - OVER + DEPTH / 2), _pose);
  const heading = headingOf(_pose.tx, _pose.tz) + (sign > 0 ? Math.PI / 2 : -Math.PI / 2);
  const top = plain + 0.2;
  const frame: Frame = { x: _pose.x, y: top, z: _pose.z, heading };
  const p = site.paint(s);
  const l = site.glow(s);
  p.push({ p: [frame.x, top, frame.z], r: [0, heading, 0] });
  l.push({ p: [frame.x, top, frame.z], r: [0, heading, 0] });
  // Deck planks and frame; two struts down into the wall under the overhang.
  p.box(WIDTH, 0.2, DEPTH, TINT.shade, { p: [0, -0.1, 0] });
  for (let i = 0; i < 6; i++) p.box(WIDTH - 0.3, 0.03, 0.08, TINT.trimLight, { p: [0, 0.015, -DEPTH / 2 + 0.45 + i * 0.86] });
  p.box(WIDTH + 0.2, 0.3, 0.24, TINT.trim, { p: [0, -0.15, -DEPTH / 2] });
  for (const sx of [-1, 1]) {
    p.box(0.24, 0.3, DEPTH + 0.2, TINT.trim, { p: [sx * (WIDTH / 2), -0.15, 0] });
    p.beam([sx * (WIDTH / 2 - 0.4), -0.2, -DEPTH / 2 + 0.3], [sx * (WIDTH / 2 - 0.4), -3.4, -DEPTH / 2 + OVER + 1.2], 0.2, 0.2, TINT.trim);
  }
  // A ramp up from the plain at the back, the full width.
  p.box(WIDTH, 0.06, 1.5, TINT.trimLight, { p: [0, -0.1, DEPTH / 2 + 0.72], r: [0.135, 0, 0] });
  // Rails on three sides: posts, two bars and a band of colour.
  const rail = (ax: number, az: number, bx: number, bz: number): void => {
    const length = Math.hypot(bx - ax, bz - az);
    const posts = Math.max(2, Math.round(length / 1.6) + 1);
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1);
      p.box(0.12, 1.1, 0.12, TINT.trim, { p: [ax + (bx - ax) * t, 0.55, az + (bz - az) * t] });
    }
    p.beam([ax, 1.08, az], [bx, 1.08, bz], 0.1, 0.1, TINT.hull);
    p.beam([ax, 0.6, az], [bx, 0.6, bz], 0.07, 0.07, TINT.hull);
    p.beam([ax, 0.84, az], [bx, 0.84, bz], 0.05, 0.16, TINT.zone);
  };
  const hx = WIDTH / 2 - 0.1;
  const hz = DEPTH / 2 - 0.1;
  rail(-hx, -hz, hx, -hz);
  rail(-hx, -hz, -hx, hz);
  rail(hx, -hz, hx, hz);
  l.box(WIDTH - 0.5, 0.05, 0.06, TINT.lamp, { p: [0, 1.16, -hz] });
  for (const sx of [-1, 1]) l.box(0.16, 0.16, 0.16, TINT.lamp, { p: [sx * hx, 1.2, hz] });
  p.pop();
  l.pop();
  // The deck (a slab down to below the plain), the ramp, and the three rails.
  solid(site, frame, 0, -0.5, 0, WIDTH / 2, 0.5, DEPTH / 2);
  inFrame(frame, 0, 0, DEPTH / 2, _v);
  site.hull({
    at: [_v.x, _v.y, _v.z],
    points: turned([-WIDTH / 2, -0.3, 0, WIDTH / 2, -0.3, 0, -WIDTH / 2, 0, 0, WIDTH / 2, 0, 0, -WIDTH / 2, -0.3, 1.6, WIDTH / 2, -0.3, 1.6], heading),
  });
  solid(site, frame, 0, 0.55, -hz, hx + 0.06, 0.55, 0.07);
  solid(site, frame, -hx, 0.55, 0, 0.07, 0.55, hz + 0.06);
  solid(site, frame, hx, 0.55, 0, 0.07, 0.55, hz + 0.06);
  return { x: frame.x, y: top, z: frame.z, heading };
}

/** Points (x, y, z triples in a frame's own axes) turned about the vertical to `heading`. */
function turned(points: readonly number[], heading: number): Float32Array {
  const out = new Float32Array(points.length);
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  for (let i = 0; i < points.length; i += 3) {
    out[i] = points[i] * cos + points[i + 2] * sin;
    out[i + 1] = points[i + 1];
    out[i + 2] = -points[i] * sin + points[i + 2] * cos;
  }
  return out;
}

/* ------------------------------------------------------------ ground paint */

const _c = new THREE.Color();

/**
 * Flat paint that follows the ground: every corner sits on the terrain. One vertex-coloured
 * mesh that only receives shadows.
 */
export class GroundPaint {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private geometry: THREE.BufferGeometry | null = null;
  private material: THREE.Material | null = null;
  private mesh: THREE.Mesh | null = null;

  constructor(
    private readonly site: Site,
    private readonly lift = 0.05,
  ) {}

  /** One quad; corners in order round it, counter-clockwise seen from above. */
  quad(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number, color: string): void {
    const y = (x: number, z: number): number => this.site.y(x, z) + this.lift;
    // Turned to face up whichever way round the corners came.
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) >= 0) {
      this.pos.push(ax, y(ax, az), az, bx, y(bx, bz), bz, cx, y(cx, cz), cz, ax, y(ax, az), az, cx, y(cx, cz), cz, dx, y(dx, dz), dz);
    } else {
      this.pos.push(dx, y(dx, dz), dz, cx, y(cx, cz), cz, bx, y(bx, bz), bz, dx, y(dx, dz), dz, bx, y(bx, bz), bz, ax, y(ax, az), az);
    }
    _c.set(color);
    for (let i = 0; i < 6; i++) this.col.push(_c.r, _c.g, _c.b);
  }

  /** A band `width` wide from one point to the next. */
  band(ax: number, az: number, bx: number, bz: number, width: number, color: string): void {
    const length = Math.hypot(bx - ax, bz - az) || 1;
    const nx = (-(bz - az) / length) * (width / 2);
    const nz = ((bx - ax) / length) * (width / 2);
    this.quad(ax - nx, az - nz, ax + nx, az + nz, bx + nx, bz + nz, bx - nx, bz - nz, color);
  }

  build(parent: THREE.Object3D, name: string): void {
    if (this.mesh || this.pos.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    const count = this.pos.length / 3;
    const normals = new Float32Array(this.pos.length);
    for (let i = 0; i < count; i++) normals[i * 3 + 1] = 1;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geometry.computeBoundingSphere();
    const material = paintMaterial().clone();
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    material.polygonOffsetUnits = -2;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.geometry = geometry;
    this.material = material;
    this.mesh = mesh;
    this.pos.length = 0;
    this.col.length = 0;
  }

  dispose(): void {
    this.mesh?.removeFromParent();
    this.geometry?.dispose();
    this.material?.dispose();
    this.mesh = null;
  }
}

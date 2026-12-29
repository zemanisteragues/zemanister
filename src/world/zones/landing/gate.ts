/**
 * The Beacon Gate: two emitter pylons and a truss over the main road, holding a sheet of light
 * that carries the owner's name. Leaving the pad you read who built the place; arriving from
 * the road you read where you are. The sheet is light only, so nothing hangs in the rover's way.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import { fadeAsSheet, InkTexture } from '../../../render/lettering';
import { holo } from '../../materials';
import { makeTextMaterial } from '../../text';
import type { PortfolioContent } from '../../../content';
import { hdr, type Sculpt } from './sculpt';

/** Clear width between the pylons and height of the truss, metres. */
export const GATE = {
  halfSpan: 9,
  pylon: 1.3,
  top: 9.2,
  /** The sheet of light: bottom edge, height and half width. */
  sheetBottom: 4.3,
  sheetHeight: 4.85,
  sheetHalf: 8.15,
} as const;

// Lay out both faces in these units, then rasterize at double density so
// small curves and diagonals have enough samples even at the first mip.
const SHEET_PX = { width: 1024, height: 304, density: 2 };

/** Solid parts, in gate space: +Z towards the pad, -Z down the road. */
export function sculptGate(solid: Sculpt, glow: Sculpt, color: string, detail: number): void {
  const { halfSpan, pylon, top } = GATE;
  const foot = pylon / 2 / Math.cos(Math.PI / 4);
  const head = (pylon * 0.72) / 2 / Math.cos(Math.PI / 4);
  for (const side of [-1, 1]) {
    const x = side * halfSpan;
    solid.box(pylon + 0.7, 0.5, pylon + 0.7, PALETTE.trim, { p: [x, 0.25, 0] });
    solid.box(pylon + 0.3, 0.16, pylon + 0.3, PALETTE.hullShade, { p: [x, 0.58, 0] });
    // Tapered shaft: a four-sided frustum whose faces look along the road and across it.
    solid.cyl(head, foot, top - 0.66, 4, PALETTE.hull, { p: [x, 0.66 + (top - 0.66) / 2, 0] });
    solid.box(pylon * 0.95, 0.4, pylon * 0.95, color, { p: [x, 3.5, 0] });
    solid.box(pylon * 0.98, 0.1, pylon * 0.98, PALETTE.trim, { p: [x, 3.78, 0] });
    solid.box(pylon * 0.86, 0.22, pylon * 0.86, PALETTE.trim, { p: [x, 6.4, 0] });
    solid.box(pylon + 0.2, 0.46, pylon + 0.2, PALETTE.trim, { p: [x, top + 0.23, 0] });
    solid.box(0.6, 0.22, 0.6, PALETTE.hullShade, { p: [x, top + 0.57, 0] });
    // Signal fin on the outer flank: the zone colour, readable as a silhouette from the roads.
    solid.prism([[0, 5.2], [0.95, 6.1], [0.95, top - 0.3], [0, top - 0.3]], 0.14, color, { p: [x + side * pylon * 0.36, 0, 0], s: [side, 1, 1] });
    // Emitter rail on the inner flank, where the sheet of light is anchored.
    const rail = x - side * (pylon * 0.36 + 0.16);
    solid.box(0.2, GATE.sheetHeight + 0.2, 0.34, PALETTE.trimLight, { p: [rail, GATE.sheetBottom + GATE.sheetHeight / 2, 0] });
    glow.box(0.07, GATE.sheetHeight, 0.38, hdr(PALETTE.accent2, 1.5), { p: [rail - side * 0.1, GATE.sheetBottom + GATE.sheetHeight / 2, 0] });
    for (const face of [-1, 1]) {
      solid.box(pylon * 0.5, 2.1, 0.06, PALETTE.hullShade, { p: [x, 1.95, face * (pylon * 0.47)] });
      glow.box(0.13, 1.7, 0.05, hdr(color, 1.7), { p: [x, 1.95, face * (pylon * 0.47 + 0.03)] });
      if (detail >= 0.6) {
        // Shrouded feed to the projector, with a bank of cooling vanes above it.
        const conduit = x + side * 0.27;
        solid.box(0.24, 2.46, 0.17, PALETTE.trim, { p: [conduit, 5.07, face * 0.55] });
        solid.box(0.075, 2.46, 0.095, PALETTE.foil, { p: [conduit, 5.07, face * 0.64] });
        for (const y of [4.15, 5.92]) {
          solid.box(0.31, 0.12, 0.16, PALETTE.hullShade, { p: [conduit, y, face * 0.64] });
        }
        solid.box(0.68, 1.64, 0.16, PALETTE.trim, { p: [x, 7.87, face * 0.5] });
        for (let i = 0; i < 6; i++) {
          solid.box(0.58, 0.085, 0.14, PALETTE.trimLight, { p: [x, 7.23 + 0.22 * i, face * 0.61], r: [face * 0.45, 0, 0] });
        }
        glow.box(0.46, 0.065, 0.035, hdr(PALETTE.accent2, 2.2), { p: [x, 8.55, face * 0.59] });
      }
    }
    glow.box(0.34, 0.14, 0.34, hdr(color, 1.9), { p: [x, top + 0.75, 0] });
  }

  // Truss between the pylon heads: four chords, zig-zag bracing on both faces.
  const y0 = top + 0.02;
  const y1 = top + 0.62;
  const reach = halfSpan - pylon * 0.3;
  for (const face of [-1, 1]) {
    const z = face * 0.32;
    solid.box(reach * 2, 0.14, 0.14, PALETTE.hull, { p: [0, y1, z] });
    solid.box(reach * 2, 0.14, 0.14, PALETTE.trimLight, { p: [0, y0, z] });
    const bays = detail >= 0.9 ? 12 : 8;
    const pitch = (reach * 2) / bays;
    for (let i = 0; i < bays; i++) {
      const xa = -reach + i * pitch;
      const up = i % 2 === 0;
      solid.beam([xa, up ? y0 : y1, z], [xa + pitch, up ? y1 : y0, z], 0.08, 0.08, PALETTE.trimLight);
    }
  }
  for (let i = 0; i <= 6; i++) {
    const x = -reach + (i * reach * 2) / 6;
    solid.box(0.1, 0.1, 0.64, PALETTE.trimLight, { p: [x, y1, 0] });
    solid.box(0.1, 0.1, 0.64, PALETTE.trimLight, { p: [x, y0, 0] });
  }
  // Projector bar under the truss: the top edge of the sheet.
  solid.box(GATE.sheetHalf * 2 + 0.3, 0.12, 0.3, PALETTE.trim, { p: [0, top - 0.1, 0] });
  glow.box(GATE.sheetHalf * 2, 0.05, 0.34, hdr(PALETTE.accent2, 1.5), { p: [0, top - 0.185, 0] });
}

type G = CanvasRenderingContext2D;

function font(g: G, family: 'display' | 'mono', weight: number, px: number, tracking = 0): void {
  g.font = `${weight} ${px}px ${family === 'mono' ? FONTS.mono : FONTS.display}`;
  if ('letterSpacing' in g) g.letterSpacing = `${(tracking * px).toFixed(2)}px`;
  g.textBaseline = 'alphabetic';
}

function widthOf(g: G, text: string, px: number, tracking = 0): number {
  return Math.max(0, g.measureText(text).width - (text.length > 0 ? tracking * px : 0));
}

function centred(g: G, text: string, cx: number, baseline: number, px: number, tracking = 0): void {
  g.fillText(text, Math.round(cx - widthOf(g, text, px, tracking) / 2), Math.round(baseline));
}

/** Break a long tagline near its middle, keeping punctuation with the line it introduces. */
function taglineLines(g: G, text: string, maxWidth: number, px: number): string[] {
  if (!text) return [];
  if (widthOf(g, text, px) <= maxWidth) return [text];
  let best = [text];
  let widest = Infinity;
  const words = text.split(/\s+/);
  for (let i = 1; i < words.length; i++) {
    if (words[i - 1] === '—') continue;
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const width = Math.max(widthOf(g, a, px), widthOf(g, b, px));
    if (width < widest) {
      best = [a, b];
      widest = width;
    }
  }
  return best;
}

/**
 * The best way to set a name in a box: on one line, or broken in two at the space that
 * balances it, whichever lets the letters be larger.
 */
function fitName(g: G, name: string, boxWidth: number, boxHeight: number, tracking: number): { lines: string[]; px: number } {
  const measureAt = (lines: string[]): number => {
    font(g, 'display', 700, 100, tracking);
    let widest = 1;
    for (const line of lines) widest = Math.max(widest, widthOf(g, line, 100, tracking));
    const byWidth = (boxWidth / widest) * 100;
    const byHeight = boxHeight / (lines.length === 1 ? 0.78 : 0.78 + 0.98 * (lines.length - 1));
    return Math.min(byWidth, byHeight);
  };
  let best = { lines: [name], px: measureAt([name]) };
  const words = name.split(/\s+/).filter(Boolean);
  for (let cut = 1; cut < words.length; cut++) {
    const lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
    const px = measureAt(lines);
    // Two lines only when they are clearly bigger: one line reads faster.
    if (px > best.px * 1.12) best = { lines, px };
  }
  return best;
}

function drawFrame(g: G, y: number, W: number, H: number, accent: string): void {
  g.clearRect(0, y, W, H);
  g.fillStyle = '#08091c';
  g.fillRect(0, y, W, H);
  g.fillStyle = PALETTE.accent2;
  g.fillRect(0, y, W, 4);
  g.fillRect(0, y + H - 4, W, 4);
  // Corner brackets in the zone colour.
  g.fillStyle = accent;
  const arm = 46;
  const t = 8;
  for (const [cx, cy, sx, sy] of [[0, y, 1, 1], [W, y, -1, 1], [0, y + H, 1, -1], [W, y + H, -1, -1]] as const) {
    g.fillRect(sx === 1 ? cx : cx - arm, sy === 1 ? cy : cy - t, arm, t);
    g.fillRect(sx === 1 ? cx : cx - t, sy === 1 ? cy : cy - arm, t, arm);
  }
}

export interface Marquee {
  /** Both faces of the sheet and the scan bar; add it at the gate, in gate space. */
  object: THREE.Group;
  /** A burst of brightness (0 … 1) that fades by itself. */
  flash(amount?: number): void;
  /** The full salute: a flash, and the name throws off a shower of sparks. */
  celebrate(): void;
  /** `eye` is the camera's world position: the sheet thins out as the lens comes up to it. */
  update(dt: number, elapsed: number, eye: THREE.Vector3): void;
  dispose(): void;
}

/** The sheet is at full strength beyond FADE_FAR metres from the lens and gone inside FADE_NEAR. */
const FADE_NEAR = 4;
const FADE_FAR = 8.5;
const _eye = new THREE.Vector3();

export function makeMarquee(
  content: PortfolioContent,
  place: { name: string; subtitle: string; color: string },
  opts: { reducedMotion: boolean; scan: boolean },
): Marquee {
  const W = SHEET_PX.width;
  const H = SHEET_PX.height;
  const canvas = document.createElement('canvas');
  canvas.width = W * SHEET_PX.density;
  canvas.height = H * 2 * SHEET_PX.density;
  const g = canvas.getContext('2d', { alpha: false });
  if (!g) throw new Error('2D canvas is unavailable');
  g.scale(SHEET_PX.density, SHEET_PX.density);
  const owner = content.owner;
  const pad = 40;

  /* Front (top half of the canvas): who built this. */
  drawFrame(g, 0, W, H, place.color);
  const role = owner.role.trim();
  const tagline = owner.tagline.trim();
  const lineWidth = W - 2 * pad;
  // Mixed-case proportional lettering gives both roles room at reading size.
  font(g, 'display', 700, 40);
  const rolePx = 40 * lineWidth / Math.max(lineWidth, widthOf(g, role, 40));
  font(g, 'display', 600, 34);
  const tagLines = taglineLines(g, tagline, lineWidth, 34);
  const tagPx = 34 * lineWidth / Math.max(lineWidth, ...tagLines.map(line => widthOf(g, line, 34)));
  const below = (role ? rolePx + 22 : 0) + tagLines.length * tagPx * 1.18;
  const nameBox = H - 48 - below;
  const name = fitName(g, owner.name.trim().toUpperCase(), W - 2 * pad, nameBox, 0.02);
  const namePx = Math.min(name.px, 190);
  const blockHeight = namePx * (0.78 + 0.98 * (name.lines.length - 1));
  let y = 24 + (nameBox - blockHeight) / 2;
  font(g, 'display', 700, namePx, 0.02);
  g.fillStyle = '#ffffff';
  name.lines.forEach((line, i) => centred(g, line, W / 2, y + namePx * 0.75 + i * namePx * 0.98, namePx, 0.02));
  y = 24 + nameBox;
  if (role) {
    font(g, 'display', 700, rolePx);
    g.fillStyle = '#ffa361';
    centred(g, role, W / 2, y + rolePx, rolePx);
    y += rolePx + 22;
  }
  if (tagLines.length) {
    font(g, 'display', 600, tagPx);
    g.fillStyle = '#c5f2ff';
    tagLines.forEach((line, i) => centred(g, line, W / 2, y + tagPx * 0.82 + i * tagPx * 1.18, tagPx));
  }

  /* Back (bottom half): where you have arrived. */
  drawFrame(g, H, W, H, place.color);
  const world = content.site.worldName.trim().toUpperCase();
  font(g, 'mono', 600, 28, 0.2);
  g.fillStyle = PALETTE.glass;
  centred(g, world, W / 2, H + 62, 28, 0.2);
  const placeName = place.name.trim().toUpperCase();
  let placePx = 132;
  font(g, 'display', 700, placePx, 0.04);
  const placeWidth = widthOf(g, placeName, placePx, 0.04);
  if (placeWidth > W - 2 * pad) placePx = Math.floor((placePx * (W - 2 * pad)) / placeWidth);
  font(g, 'display', 700, placePx, 0.04);
  g.fillStyle = '#ffffff';
  centred(g, placeName, W / 2, H + 128 + placePx * 0.5, placePx, 0.04);
  font(g, 'mono', 600, 30, 0.16);
  g.fillStyle = place.color;
  centred(g, `${place.subtitle.trim().toUpperCase()}  ·  ${owner.name.trim().toUpperCase()}`, W / 2, H + 264, 30, 0.16);

  const texture = new InkTexture(canvas);
  const material = makeTextMaterial(texture, { transparent: true, decal: false });
  fadeAsSheet(material);
  const width = GATE.sheetHalf * 2;
  const height = GATE.sheetHeight;
  const face = (v0: number, v1: number): THREE.BufferGeometry => {
    const geometry = new THREE.PlaneGeometry(width, height);
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + (v1 - v0) * uv.getY(i));
    return geometry;
  };
  const frontGeometry = face(0.5, 1);
  const backGeometry = face(0, 0.5);
  const front = new THREE.Mesh(frontGeometry, material);
  const back = new THREE.Mesh(backGeometry, material);
  back.rotation.y = Math.PI;
  // Each face is seen from its own side only, so the two never blend over each other.
  front.position.z = 0.03;
  back.position.z = -0.03;
  const object = new THREE.Group();
  object.name = 'marquee';
  object.position.y = GATE.sheetBottom + height / 2;
  object.add(front, back);

  const scanGeometry = new THREE.PlaneGeometry(width, 0.16);
  const scanMaterial = holo(PALETTE.accent2, 0.5).clone();
  const scan = new THREE.Mesh(scanGeometry, scanMaterial);
  scan.visible = false;
  // Drawn just in front of whichever face the viewer is reading.
  scan.renderOrder = 1;
  const scanning = opts.scan && !opts.reducedMotion;
  if (scanning) object.add(scan);

  // Sparks for `celebrate`: points of light that leave the name, drift out over the pad and
  // sink in the low gravity. One draw call, and only while they are in the air.
  const SPARKS = opts.reducedMotion ? 0 : 120;
  const SPARK_LIFE = 2.6;
  const sparkPosition = new Float32Array(SPARKS * 3);
  const sparkVelocity = new Float32Array(SPARKS * 3);
  const sparkTint = new Float32Array(SPARKS * 3);
  const sparkColor = new Float32Array(SPARKS * 3);
  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute('position', new THREE.BufferAttribute(sparkPosition, 3));
  sparkGeometry.setAttribute('color', new THREE.BufferAttribute(sparkColor, 3));
  // They roam well outside the sheet; a fixed, generous bound saves recomputing it every frame.
  sparkGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 4), 18);
  const sparkCanvas = document.createElement('canvas');
  sparkCanvas.width = sparkCanvas.height = 32;
  const sg = sparkCanvas.getContext('2d');
  if (sg) {
    const gradient = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.3, 'rgba(255,255,255,0.6)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    sg.fillStyle = gradient;
    sg.fillRect(0, 0, 32, 32);
  }
  const sparkMap = new THREE.CanvasTexture(sparkCanvas);
  const sparkMaterial = new THREE.PointsMaterial({
    // three scales points by half the canvas height over the distance (the field of view is
    // not in it), so this is about 0.6 m across on screen with our lens.
    size: 1.5,
    map: sparkMap,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
  sparks.name = 'marquee-sparks';
  sparks.visible = false;
  sparks.renderOrder = 2;
  if (SPARKS > 0) object.add(sparks);
  const palette = [new THREE.Color('#ffffff'), new THREE.Color(PALETTE.accent2), new THREE.Color(place.color), new THREE.Color(PALETTE.accent3)];
  let sparkAge = SPARK_LIFE;

  let burst = 0;
  const SWEEP = 7;
  return {
    object,
    flash(amount = 1) {
      burst = Math.max(burst, amount);
    },
    celebrate() {
      burst = 1;
      if (SPARKS === 0) return;
      for (let i = 0; i < SPARKS; i++) {
        // Born across the name; thrown up and out on both sides of the sheet.
        const out = i % 2 === 0 ? 1 : -1;
        sparkPosition[i * 3] = (Math.random() - 0.5) * width * 0.9;
        sparkPosition[i * 3 + 1] = (Math.random() - 0.3) * height * 0.7;
        sparkPosition[i * 3 + 2] = out * 0.2;
        sparkVelocity[i * 3] = (Math.random() - 0.5) * 3.4;
        sparkVelocity[i * 3 + 1] = 0.8 + Math.random() * 3.4;
        sparkVelocity[i * 3 + 2] = out * (1.2 + Math.random() * 3.6);
        const tint = palette[i % palette.length];
        sparkTint[i * 3] = tint.r;
        sparkTint[i * 3 + 1] = tint.g;
        sparkTint[i * 3 + 2] = tint.b;
      }
      sparkAge = 0;
      sparks.visible = true;
    },
    update(dt, elapsed, eye) {
      // The chase camera follows the rover straight through the sheet. Up close the letters
      // would fill the screen, so the light gives way as the lens approaches.
      _eye.copy(eye);
      object.worldToLocal(_eye);
      const dx = Math.max(Math.abs(_eye.x) - width / 2, 0);
      const dy = Math.max(Math.abs(_eye.y) - height / 2, 0);
      const strength = THREE.MathUtils.smoothstep(Math.hypot(dx, dy, _eye.z), FADE_NEAR, FADE_FAR);
      front.visible = back.visible = strength > 0.01;

      burst = Math.max(0, burst - dt * 0.8);
      const breathe = opts.reducedMotion ? 0 : Math.sin(elapsed * 1.1) * 0.02;
      // Keep the lettering near display white. The frame and salute still bloom.
      material.color.setScalar(0.98 + breathe + burst * 0.52);
      material.blendAlpha = strength;
      material.depthWrite = strength === 1;
      if (sparkAge < SPARK_LIFE) {
        sparkAge += dt;
        const fade = Math.max(0, 1 - sparkAge / SPARK_LIFE);
        const level = 3.2 * fade * fade;
        const drag = Math.exp(-dt * 0.9);
        for (let i = 0; i < SPARKS * 3; i += 3) {
          sparkVelocity[i] *= drag;
          sparkVelocity[i + 1] = sparkVelocity[i + 1] * drag - 2.2 * dt;
          sparkVelocity[i + 2] *= drag;
          sparkPosition[i] += sparkVelocity[i] * dt;
          sparkPosition[i + 1] += sparkVelocity[i + 1] * dt;
          sparkPosition[i + 2] += sparkVelocity[i + 2] * dt;
          sparkColor[i] = sparkTint[i] * level;
          sparkColor[i + 1] = sparkTint[i + 1] * level;
          sparkColor[i + 2] = sparkTint[i + 2] * level;
        }
        sparkGeometry.attributes.position.needsUpdate = true;
        sparkGeometry.attributes.color.needsUpdate = true;
        if (sparkAge >= SPARK_LIFE) sparks.visible = false;
      }
      if (scanning) {
        // A bright line runs down the sheet every few seconds, then rests.
        const t = (elapsed % SWEEP) / SWEEP;
        const run = t / 0.42;
        scan.visible = run < 1 && strength > 0.01;
        if (scan.visible) {
          scan.position.z = _eye.z < 0 ? -0.045 : 0.045;
          scan.position.y = height / 2 - run * height;
          scanMaterial.opacity = 0.055 * Math.sin(run * Math.PI) * strength;
        }
      }
    },
    dispose() {
      frontGeometry.dispose();
      backGeometry.dispose();
      scanGeometry.dispose();
      sparkGeometry.dispose();
      material.dispose();
      scanMaterial.dispose();
      sparkMaterial.dispose();
      sparkMap.dispose();
      texture.dispose();
    },
  };
}

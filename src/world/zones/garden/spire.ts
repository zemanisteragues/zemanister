/**
 * The echo spire: the garden's landmark. A tall mast topped by a tuning fork, strung like a
 * harp from its crown down to a resonator ring. One string per note of the scale: whatever is
 * played anywhere in the garden lights its string, and the rings on the shaft carry the pulse up.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { KIT_COLORS as C, Sculpt } from '../../props';
import type { Xf } from '../../props';
import { SPIRE, VIOLET } from './layout';
import type { Garden } from './shared';

export interface Spire {
  /** Light the string of a scale degree, `delay` seconds from now. */
  ping(degree: number, delay?: number): void;
  /** Drop the strings that are waiting for their delay: their notes will not sound. */
  hush(): void;
  update(dt: number): void;
  dispose(): void;
}

const STRINGS = 25;
/** One colour per octave, from pink for the lowest strings to pale blue for the highest. */
const OCTAVES = [PALETTE.race, VIOLET, PALETTE.water, PALETTE.accent2, PALETTE.glass];
const RINGS = [5.4, 7.1, 8.8];
/** Notes waiting for their delay: enough for the densest thing the garden plays. */
const QUEUE = 48;

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;

function haloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.5)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

export function buildSpire(g: Garden): Spire {
  const sides = g.rich ? 10 : 8;
  // Turned so the two prongs of the fork stand side by side for someone arriving from the west.
  const xf: Xf = { p: [SPIRE.x, g.y, SPIRE.z], r: [0, 1.13, 0] };

  const y0 = 0.85;
  const yTop = 10.4;
  const radiusAt = (y: number): number => 0.5 - 0.26 * ((y - y0) / (yTop - y0));

  const s = g.statics.paint;
  s.push(xf);
  // Plinth.
  s.cyl(1.75, 1.95, 0.5, sides, C.trim, { p: [0, 0.25, 0] });
  s.cyl(1.35, 1.55, 0.3, sides, C.hull, { p: [0, 0.65, 0] });
  s.cyl(1.4, 1.4, 0.1, sides, VIOLET, { p: [0, 0.84, 0] });
  // Shaft: hull below, the zone's violet towards the top, a dark collar at every joint.
  const segments = 6;
  const step = (yTop - y0) / segments;
  for (let i = 0; i < segments; i++) {
    const ya = y0 + i * step;
    s.cyl(radiusAt(ya + step), radiusAt(ya), step, sides, i >= 3 ? VIOLET : C.hull, { p: [0, ya + step / 2, 0] });
    if (i > 0) s.cyl(radiusAt(ya) + 0.07, radiusAt(ya) + 0.07, 0.14, sides, C.trim, { p: [0, ya, 0] });
  }
  // Resonator ring, high enough to drive under, on five spokes.
  const ringY = 3.9;
  const ringR = 2.7;
  s.torus(ringR, 0.12, 5, g.rich ? 24 : 16, C.trim, { p: [0, ringY, 0], r: [HALF_PI, 0, 0] });
  s.cyl(0.66, 0.66, 0.3, sides, VIOLET, { p: [0, ringY - 0.6, 0] });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    s.beam([Math.cos(a) * 0.45, ringY - 0.6, Math.sin(a) * 0.45], [Math.cos(a) * ringR, ringY, Math.sin(a) * ringR], 0.09, 0.09, C.hull);
  }
  // Crown and tuning fork.
  const crownY = yTop + 0.05;
  const crownR = 0.82;
  s.cyl(crownR, 0.5, 0.34, sides, C.trim, { p: [0, yTop, 0] });
  s.cyl(crownR + 0.06, crownR + 0.06, 0.08, sides, VIOLET, { p: [0, yTop + 0.2, 0] });
  s.cyl(0.16, 0.2, 0.56, 6, C.trimLight, { p: [0, yTop + 0.5, 0] });
  const yokeY = yTop + 0.86;
  const prong = 2.4;
  s.box(1.34, 0.3, 0.32, VIOLET, { p: [0, yokeY, 0] });
  for (const side of [-1, 1]) {
    s.box(0.3, prong, 0.3, VIOLET, { p: [side * 0.52, yokeY + prong / 2, 0] });
    s.box(0.36, 0.1, 0.36, C.hull, { p: [side * 0.52, yokeY + prong + 0.05, 0] });
  }
  s.pop();

  const cell = (rest: number, rate: number, build: (sculpt: Sculpt) => void): number => {
    const sculpt = new Sculpt().push(xf);
    build(sculpt);
    return g.glow.add(sculpt.build(), rest, rate);
  };

  // Strings, twisted a little so the harp reads as a waisted cone.
  const strings: number[] = [];
  for (let i = 0; i < STRINGS; i++) {
    const top = (i / STRINGS) * TAU;
    const foot = top + 0.5;
    strings.push(
      cell(0.5, 2.6, (sculpt) =>
        sculpt.beam(
          [Math.cos(top) * crownR, crownY, Math.sin(top) * crownR],
          [Math.cos(foot) * ringR, ringY, Math.sin(foot) * ringR],
          0.06,
          0.06,
          OCTAVES[Math.floor(i / 5)],
        ),
      ),
    );
  }
  const rings = RINGS.map((y) =>
    cell(1.1, 4, (sculpt) => sculpt.torus(radiusAt(y) + 0.34, 0.07, 4, sides, VIOLET, { p: [0, y, 0], r: [HALF_PI, 0, 0] })),
  );
  const orbY = yokeY + 1.35;
  const orb = cell(1.5, 3, (sculpt) => sculpt.add(new THREE.OctahedronGeometry(0.3), VIOLET, { p: [0, orbY, 0], s: [1, 1.6, 1] }));
  // Lamps round the plinth.
  const plinthLamps = new Sculpt().push(xf);
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * TAU;
    plinthLamps.box(0.34, 0.1, 0.06, VIOLET, { p: [Math.sin(a) * 1.82, 0.3, Math.cos(a) * 1.82], r: [0, a, 0] });
  }
  g.lamps.add(plinthLamps.build(), 1.4);

  const haloMap = haloTexture();
  const haloMaterial = new THREE.SpriteMaterial({
    map: haloMap,
    color: VIOLET,
    opacity: 0.4,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const halo = new THREE.Sprite(haloMaterial);
  halo.position.set(SPIRE.x, g.y + orbY, SPIRE.z);
  halo.scale.setScalar(4);
  g.group.add(halo);

  g.solidPost(SPIRE.x, g.y + 0.45, SPIRE.z, 0.45, 1.95);
  // Kept under 0.4 m so the chase camera treats the shaft as a pole and does not lunge past it.
  g.solidPost(SPIRE.x, g.y + (yTop + 0.9) / 2, SPIRE.z, (yTop - 0.9) / 2, 0.39);

  const queueAt = new Float32Array(QUEUE).fill(-1);
  const queueString = new Uint8Array(QUEUE);
  const ringIn = new Float32Array(RINGS.length).fill(-1);
  let energy = 0;

  const strike = (index: number): void => {
    g.glow.flash(strings[index], 2.5);
    g.glow.flash(orb, 2.4);
    for (let i = 0; i < ringIn.length; i++) if (ringIn[i] < 0) ringIn[i] = i * 0.08;
    energy = 1;
  };

  return {
    ping(degree, delay = 0) {
      const index = ((Math.round(degree) % STRINGS) + STRINGS) % STRINGS;
      if (delay <= 0) {
        strike(index);
        return;
      }
      for (let i = 0; i < QUEUE; i++) {
        if (queueAt[i] >= 0) continue;
        queueAt[i] = delay;
        queueString[i] = index;
        return;
      }
    },
    hush() {
      queueAt.fill(-1);
    },
    update(dt) {
      for (let i = 0; i < QUEUE; i++) {
        if (queueAt[i] < 0) continue;
        queueAt[i] -= dt;
        if (queueAt[i] <= 0) {
          queueAt[i] = -1;
          strike(queueString[i]);
        }
      }
      for (let i = 0; i < ringIn.length; i++) {
        if (ringIn[i] < 0) continue;
        ringIn[i] -= dt;
        if (ringIn[i] <= 0) {
          ringIn[i] = -1;
          g.glow.flash(rings[i], 2.2);
        }
      }
      if (energy > 0) {
        energy = Math.max(0, energy - dt * (g.still ? 0.6 : 1.6));
        const lift = g.still ? energy * 0.4 : energy;
        haloMaterial.opacity = 0.4 + 0.35 * lift;
        halo.scale.setScalar(4 + 2.2 * lift);
      }
    },
    dispose() {
      halo.removeFromParent();
      haloMaterial.dispose();
      haloMap.dispose();
    },
  };
}

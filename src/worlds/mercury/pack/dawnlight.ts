/**
 * The light of the dawn run: what the visitor sees of the day sweeping round the Gnomon.
 *
 *   the curtain   a tall sheet of warm light along the dawn line, from the Gnomon out past the
 *                 rim, and a low violet one along the dusk line opposite: the two edges of
 *                 the night. One mesh, turned about the Gnomon.
 *   the ring      a band of light round the foot of the massif: the rock inside it is lit.
 *   the glow      the ground round the rover, lit where the day has reached it and glowing
 *                 ahead of the dawn line. The dawn comes from behind, where the camera does
 *                 not look: the ground brightening under the wheels is how it is seen coming.
 *
 * The glow is a square of the terrain's own lattice, laid a few centimetres over the ground
 * and moved with the rover a cell at a time: its corners are the ground's corners and it is
 * split along the ground's diagonal, so it never cuts through a crater's lip. Its colours are
 * worked out per corner each frame from the distance to the two lines.
 *
 * Everything draws with the kit's additive light with a colour per corner, a program the kit
 * parks with the world, so nothing compiles when the first run starts.
 */
import * as THREE from 'three';
import { holo } from '../../../world/materials';
import type { GameContext } from '../../../types';
import { AMBER, CX, CZ, MASSIF_LIT, TAU } from './layout';

/** Edge of one terrain cell, metres, and the corner of the lattice (the grid is 495 m square about the centre). */
const CELL = 1.71875;
const LATTICE_X = CX - 247.5;
const LATTICE_Z = CZ - 247.5;

/** The curtain reaches from just outside the Gnomon's plinth to beyond the rim wall's foot. */
const REACH = [5, 178] as const;
/** Its foot is sunk so that the ground, not its lower edge, is what ends it. */
const SUNK = 7;

export interface DawnLight {
  readonly object: THREE.Group;
  /** Where the dawn line stands (a clock angle) and how strongly the light shows, 0 … 1. */
  set(angle: number, level: number): void;
  /** Once a frame while it shows: lays the glow on the ground round `at`. */
  update(elapsed: number, at: Readonly<THREE.Vector3>): void;
  dispose(): void;
}

/** Deterministic 0 … 1 from an integer: the folds of the curtain are the same on every visit. */
function fold(n: number): number {
  const s = Math.sin(n * 91.7 + 13.3) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * One sheet of the curtain, along +Z or -Z from the origin, appended to the arrays. `side`
 * shifts it sideways so that two sheets give the light some depth seen end on.
 */
function sheet(
  positions: number[],
  colors: number[],
  index: number[],
  opts: { sign: 1 | -1; side: number; columns: number; rows: number; tall: (t: number) => number; tint: THREE.Color; gain: number; foot: number; salt: number },
): void {
  const base = positions.length / 3;
  const { columns, rows } = opts;
  for (let i = 0; i <= columns; i++) {
    const t = i / columns;
    const r = REACH[0] + (REACH[1] - REACH[0]) * t;
    const top = opts.tall(t);
    // Folds: brighter and dimmer bands along the sheet, softened so neighbours differ a little.
    const band = 0.62 + 0.38 * (0.5 * fold(i + opts.salt) + 0.5 * fold(Math.floor(i / 3) + opts.salt * 7));
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      // More rows near the ground, where the light is strongest.
      const y = -SUNK + (top + SUNK) * v * v;
      const height = Math.max(0, y) / top;
      // A veil that thins upwards, over a foot of stronger light a few metres deep.
      const fall = (1 - height) ** 1.8 + opts.foot * Math.exp(-Math.max(0, y) / 2.5);
      const level = opts.gain * band * fall * (j === rows ? 0 : 1);
      positions.push(opts.side, y, opts.sign * r);
      colors.push(opts.tint.r * level, opts.tint.g * level, opts.tint.b * level);
    }
  }
  const stride = rows + 1;
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const a = base + i * stride + j;
      const b = a + stride;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
}

export function createDawnLight(ctx: GameContext): DawnLight {
  const detail = ctx.quality.settings.detail;
  const still = ctx.reducedMotion;
  const group = new THREE.Group();
  group.name = 'mercury-dawn-light';
  group.visible = false;
  // It is one thing seen from the whole world: the far-cull must not hide its parts.
  group.userData.selfCulled = true;

  // Two of the same kind: the curtain's strength also follows how near the camera is to it.
  const curtainMaterial = holo('#ffffff', 1).clone();
  curtainMaterial.vertexColors = true;
  curtainMaterial.opacity = 0;
  const material = holo('#ffffff', 1).clone();
  material.vertexColors = true;
  material.opacity = 0;
  // The glow lies on the ground's own triangles: pulled towards the camera so it never fights them.
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
  material.polygonOffsetUnits = -6;

  /* ----------------------------------------------------------- the curtain */
  const warm = new THREE.Color(AMBER).lerp(new THREE.Color('#fff4dc'), 0.45);
  const violet = new THREE.Color('#7f6cff');
  const columns = detail >= 0.9 ? 72 : detail >= 0.6 ? 54 : 36;
  const positions: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  // The dawn: tallest at the Gnomon, two sheets a little apart.
  const dawnTall = (t: number): number => 58 - 22 * t;
  sheet(positions, colors, index, { sign: 1, side: -0.45, columns, rows: 6, tall: dawnTall, tint: warm, gain: 0.46, foot: 0.7, salt: 1 });
  sheet(positions, colors, index, { sign: 1, side: 0.45, columns, rows: 6, tall: dawnTall, tint: warm, gain: 0.38, foot: 0.7, salt: 5 });
  // The dusk: lower, cooler, dimmer.
  sheet(positions, colors, index, { sign: -1, side: 0, columns: Math.round(columns / 2), rows: 4, tall: () => 15, tint: violet, gain: 0.34, foot: 0.6, salt: 9 });
  const curtainGeometry = new THREE.BufferGeometry();
  curtainGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  curtainGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  curtainGeometry.setIndex(index);
  const curtain = new THREE.Mesh(curtainGeometry, curtainMaterial);
  curtain.name = 'mercury-dawn-curtain';
  curtain.position.set(CX, 0, CZ);
  curtain.frustumCulled = false;
  curtain.renderOrder = 3;
  group.add(curtain);

  /* -------------------------------------------------------------- the ring */
  const ringSegments = detail >= 0.6 ? 96 : 64;
  const ringPositions: number[] = [];
  const ringColors: number[] = [];
  const ringIndex: number[] = [];
  for (let i = 0; i <= ringSegments; i++) {
    const a = (i / ringSegments) * TAU;
    for (const [radius, level] of [[MASSIF_LIT - 0.9, 0], [MASSIF_LIT, 0.55], [MASSIF_LIT + 0.5, 0]] as const) {
      const x = CX - Math.sin(a) * radius;
      const z = CZ + Math.cos(a) * radius;
      ringPositions.push(x, ctx.terrain.heightAt(x, z) + 0.16, z);
      ringColors.push(warm.r * level, warm.g * level, warm.b * level);
    }
  }
  for (let i = 0; i < ringSegments; i++) {
    const a = i * 3;
    ringIndex.push(a, a + 3, a + 1, a + 3, a + 4, a + 1, a + 1, a + 4, a + 2, a + 4, a + 5, a + 2);
  }
  const ringGeometry = new THREE.BufferGeometry();
  ringGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ringPositions, 3));
  ringGeometry.setAttribute('color', new THREE.Float32BufferAttribute(ringColors, 3));
  ringGeometry.setIndex(ringIndex);
  const ring = new THREE.Mesh(ringGeometry, material);
  ring.name = 'mercury-dawn-ring';
  ring.frustumCulled = false;
  ring.renderOrder = 2;
  group.add(ring);

  /* -------------------------------------------------------------- the glow */
  const N = detail >= 0.6 ? 33 : 25;
  const half = ((N - 1) / 2) * CELL;
  const glowPositions = new Float32Array(N * N * 3);
  const glowColors = new Float32Array(N * N * 3);
  const glowIndex: number[] = [];
  for (let j = 0; j < N - 1; j++) {
    for (let i = 0; i < N - 1; i++) {
      const a = j * N + i;
      // Split as the ground is: along the diagonal from (x0, z1) to (x1, z0).
      glowIndex.push(a, a + N, a + 1, a + 1, a + N, a + N + 1);
    }
  }
  const glowGeometry = new THREE.BufferGeometry();
  const glowPositionAttribute = new THREE.BufferAttribute(glowPositions, 3);
  const glowColorAttribute = new THREE.BufferAttribute(glowColors, 3);
  glowPositionAttribute.setUsage(THREE.DynamicDrawUsage);
  glowColorAttribute.setUsage(THREE.DynamicDrawUsage);
  glowGeometry.setAttribute('position', glowPositionAttribute);
  glowGeometry.setAttribute('color', glowColorAttribute);
  glowGeometry.setIndex(glowIndex);
  const glow = new THREE.Mesh(glowGeometry, material);
  glow.name = 'mercury-dawn-glow';
  glow.frustumCulled = false;
  glow.renderOrder = 1;
  group.add(glow);

  ctx.scene.add(group);

  let angle = 0;
  let level = 0;
  /** Lattice indices of the glow's first corner; NaN until it is first laid. */
  let cornerI = NaN;
  let cornerJ = NaN;

  /** Lay the square on the ground with its middle at the lattice point nearest (x, z). */
  const lay = (x: number, z: number): void => {
    const i0 = Math.round((x - LATTICE_X) / CELL) - (N - 1) / 2;
    const j0 = Math.round((z - LATTICE_Z) / CELL) - (N - 1) / 2;
    if (i0 === cornerI && j0 === cornerJ) return;
    cornerI = i0;
    cornerJ = j0;
    let k = 0;
    for (let j = 0; j < N; j++) {
      const pz = LATTICE_Z + (j0 + j) * CELL;
      for (let i = 0; i < N; i++) {
        const px = LATTICE_X + (i0 + i) * CELL;
        glowPositions[k++] = px;
        glowPositions[k++] = ctx.terrain.heightAt(px, pz) + 0.05;
        glowPositions[k++] = pz;
      }
    }
    glowPositionAttribute.needsUpdate = true;
  };

  /** Colour every corner of the square from where it lies against the two lines. */
  const paint = (): void => {
    // Along the dawn line, and across it into the night.
    const alongX = -Math.sin(angle);
    const alongZ = Math.cos(angle);
    const nightX = -Math.cos(angle);
    const nightZ = -Math.sin(angle);
    const midX = LATTICE_X + (cornerI + (N - 1) / 2) * CELL;
    const midZ = LATTICE_Z + (cornerJ + (N - 1) / 2) * CELL;
    let k = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const px = glowPositions[k];
        const pz = glowPositions[k + 2];
        const dx = px - CX;
        const dz = pz - CZ;
        const across = dx * nightX + dz * nightZ;
        const along = dx * alongX + dz * alongZ;
        // 1 on the dawn's half of the line, 0 on the dusk's, blended over the massif.
        const dawnShare = along > 12 ? 1 : along < -12 ? 0 : (along + 12) / 24;
        let warmth: number;
        let cool: number;
        if (across <= 0) {
          // The day: lit, and brightest right behind the dawn.
          warmth = 0.1 + 0.2 * dawnShare * Math.exp(across / 7);
          cool = 0.06 * (1 - dawnShare) * Math.exp(across / 5);
        } else {
          // The night: the glow that runs ahead of the dawn, and a little of the dusk's.
          warmth = 0.3 * dawnShare * Math.exp(-across / 10);
          cool = 0.14 * (1 - dawnShare) * Math.exp(-across / 6);
        }
        // The Gnomon's rock is lit whichever way the hand points.
        if (dx * dx + dz * dz < MASSIF_LIT * MASSIF_LIT) warmth = Math.max(warmth, 0.18);
        // Fades out towards the edge of the square, so that it has none.
        const ex = Math.abs(px - midX) / half;
        const ez = Math.abs(pz - midZ) / half;
        const edge = Math.max(ex, ez);
        const fade = edge >= 1 ? 0 : edge <= 0.6 ? 1 : 1 - (edge - 0.6) / 0.4;
        glowColors[k] = (warm.r * warmth + violet.r * cool) * fade;
        glowColors[k + 1] = (warm.g * warmth + violet.g * cool) * fade;
        glowColors[k + 2] = (warm.b * warmth + violet.b * cool) * fade;
        k += 3;
      }
    }
    glowColorAttribute.needsUpdate = true;
  };

  return {
    object: group,
    set(nextAngle, nextLevel) {
      angle = nextAngle;
      level = Math.min(1, Math.max(0, nextLevel));
      group.visible = level > 0.002;
      // A clock angle runs clockwise seen from above; a turn about +Y runs the other way.
      curtain.rotation.y = -angle;
    },
    update(elapsed, at) {
      if (!group.visible) return;
      // The folds shimmer a little; they hold still for a visitor who asked for that.
      const shimmer = still ? 1 : 0.93 + 0.07 * Math.sin(elapsed * 5.3) * Math.sin(elapsed * 1.9);
      material.opacity = level;
      // From across the world the curtain is a wall of light. Close to, and above all when
      // the camera looks through it, it is a veil: at full strength it would white the view out.
      const eye = ctx.camera.position;
      const ex = eye.x - CX;
      const ez = eye.z - CZ;
      const along = ex * -Math.sin(angle) + ez * Math.cos(angle);
      const across = ex * -Math.cos(angle) + ez * -Math.sin(angle);
      const away = along > 0 ? Math.abs(across) : Math.hypot(ex, ez);
      const near = Math.min(1, Math.max(0, (away - 14) / 100));
      curtainMaterial.opacity = level * shimmer * (0.26 + 0.74 * near * (2 - near));
      lay(at.x, at.z);
      paint();
    },
    dispose() {
      group.removeFromParent();
      curtainGeometry.dispose();
      ringGeometry.dispose();
      glowGeometry.dispose();
      material.dispose();
      curtainMaterial.dispose();
    },
  };
}

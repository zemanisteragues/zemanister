/**
 * The five pastimes of the moon's activity places (a football, a swim buoy, a race flag, a
 * music crystal, a dumbbell), adrift on the disc and slowly spiralling into the hole: what the
 * work at the centre is taking the time from. Each rides a few metres over the glow, turning,
 * a little faster with every lap; near the edge it is drawn out towards the centre, goes
 * under, and starts again from the rim.
 *
 * Looks only: nothing to hit, nothing to collect. Five small painted meshes. They are the
 * first thing to go on a device that needs the frames (the brief cuts them at low quality).
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { KIT_COLORS as C, Sculpt, painted } from '../../../world/props';
import type { GameContext, System } from '../../../types';
import { CX, CZ, DISC, HOLE_RADIUS } from './layout';

const TAU = Math.PI * 2;
/** Where a lap of the spiral begins and where the hole has it, metres from the centre. */
const OUT = 168;
const IN = HOLE_RADIUS + 1;
/** Seconds from the rim to the hole. */
const LIFE = 150;
/** Height they ride at: over the rover's mast. */
const HEIGHT = 4.6;

function football(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.add(new THREE.IcosahedronGeometry(0.8, 1), C.hull);
  // Dark panels: a few flat caps on the ball.
  for (const [x, y, z] of [[0, 1, 0], [0, -1, 0], [0.9, 0.2, 0.4], [-0.9, 0.2, 0.4], [0.3, 0.2, -0.95], [-0.3, -0.3, 0.9]] as const) {
    const n = new THREE.Vector3(x, y, z).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    s.cyl(0.26, 0.3, 0.05, 5, C.trim, { p: [n.x * 0.78, n.y * 0.78, n.z * 0.78], q });
  }
  return s.build();
}

function buoy(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.torus(0.62, 0.24, 6, 12, C.hull, { r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    s.box(0.5, 0.5, 0.34, PALETTE.accent, { p: [Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62], r: [0, -a, 0] });
  }
  return s.build();
}

function flag(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.cyl(0.04, 0.05, 2, 6, C.trimLight, { p: [0, 0, 0] });
  // A chequered cloth, three squares by two.
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 2; j++) s.box(0.36, 0.36, 0.04, (i + j) % 2 === 0 ? C.hull : PALETTE.race, { p: [0.22 + i * 0.36, 0.78 - j * 0.36, 0] });
  }
  return s.build();
}

function crystal(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.add(new THREE.OctahedronGeometry(0.62, 0), PALETTE.accent2, { s: [0.7, 1.5, 0.7] });
  s.add(new THREE.OctahedronGeometry(0.36, 0), PALETTE.accent4, { p: [0.5, -0.3, 0.1], s: [0.7, 1.3, 0.7], r: [0, 0, -0.5] });
  return s.build();
}

function dumbbell(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.cyl(0.07, 0.07, 1.5, 6, C.trimLight, { r: [0, 0, Math.PI / 2] });
  for (const side of [-1, 1]) {
    s.cyl(0.42, 0.42, 0.2, 8, C.trim, { p: [side * 0.62, 0, 0], r: [0, 0, Math.PI / 2] });
    s.cyl(0.32, 0.32, 0.14, 8, PALETTE.accent3, { p: [side * 0.82, 0, 0], r: [0, 0, Math.PI / 2] });
  }
  return s.build();
}

export function createIcons(ctx: GameContext): System {
  // The brief's cut: none at low quality.
  if (ctx.quality.settings.detail < 0.6) return {};
  const still = ctx.reducedMotion;
  const group = new THREE.Group();
  group.name = 'blackhole-pastimes';
  group.userData.selfCulled = true;
  ctx.scene.add(group);
  // (The picture of this world leans: up here an icon is drawn a metre nearer the hole than it
  // rides where it sets out and 2.1 m from 102 m in, which is more than its own size. It is not
  // culled by where it rides for all that: src/core/lean.ts sees to every thing alike.)
  const geometries = [football(), buoy(), flag(), crystal(), dumbbell()];
  const meshes = geometries.map((geometry) => {
    const mesh = painted(geometry);
    mesh.receiveShadow = false;
    group.add(mesh);
    return mesh;
  });
  /** Each one's place in its descent, 0 at the rim … 1 at the hole, and its angle round it. */
  const along = meshes.map((_mesh, i) => (i * 0.2 + 0.07) % 1);
  const angle = meshes.map((_mesh, i) => i * 2.4);

  const place = (i: number, elapsed: number): void => {
    const t = along[i];
    // Slow at the rim, quick at the end: most of the descent is spent far out.
    const r = OUT - (OUT - IN) * (0.75 * t + 0.25 * t * t * t);
    const mesh = meshes[i];
    const last = THREE.MathUtils.clamp((DISC.inner + 8 - r) / (DISC.inner + 8 - IN), 0, 1);
    const grow = Math.min(1, t * 30);
    mesh.position.set(CX + Math.cos(angle[i]) * r, HEIGHT * (1 - last * 1.6) + (still ? 0 : Math.sin(elapsed * 0.8 + i * 1.7) * 0.25), CZ + Math.sin(angle[i]) * r);
    // Faces the hole and rolls about that line, so that the stretch at the end is drawn out towards it.
    mesh.rotation.set(0, Math.atan2(CX - mesh.position.x, CZ - mesh.position.z), still ? i : elapsed * 0.4 + i, 'YXZ');
    mesh.scale.set(grow * (1 - 0.5 * last), grow * (1 - 0.5 * last), grow * (1 + 2.4 * last));
  };
  meshes.forEach((_mesh, i) => place(i, 0));

  return {
    update(dt, elapsed) {
      // With motion reduced they hang where they are and only the day goes round them.
      if (still) return;
      for (let i = 0; i < meshes.length; i++) {
        along[i] += dt / LIFE;
        if (along[i] >= 1) along[i] -= 1;
        const r = OUT - (OUT - IN) * (0.75 * along[i] + 0.25 * along[i] ** 3);
        // Round the hole as the disc's bands go: the nearer, the faster.
        angle[i] += (dt * 30) / Math.pow(r, 1.5);
        place(i, elapsed);
      }
    },
    dispose() {
      group.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}

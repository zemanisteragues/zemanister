/**
 * Chime gates: a slender frame across each way into the garden, hung with tubes like a set of
 * pan pipes. The tubes have no colliders; a rover driving through swings the ones it brushes
 * (and, more gently, their neighbours) and each rings its note. The swing is a damped pendulum
 * per tube, animated here: all tubes of all gates are two instanced meshes.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { KIT_COLORS as C, Sculpt, paintMaterial } from '../../props';
import { GATES, VIOLET, headingOf } from './layout';
import type { Garden, Instrument } from './shared';

export interface ChimeGates extends Instrument {
  /** Number of times a gate has been rung, for tests. */
  readonly strikes: number;
}

/** Clear width between the posts: wide enough to count as open road. */
const SPAN = 8.4;
const HEIGHT = 4.75;
const TUBES = 9;
const PITCH = 0.8;
const TUBE_TOP = HEIGHT - 0.24;
/** The rover brushes tubes this far either side of its centre line. */
const REACH = 1.4;
/** Seconds before the same gate can be rung again. */
const COOLDOWN = 0.35;
const COLLAR_REST = 1.15;

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _c = new THREE.Color();
const ONE = new THREE.Vector3(1, 1, 1);

interface Gate {
  x: number;
  z: number;
  /** Unit direction of travel through the gate, and the unit vector to its right. */
  dx: number;
  dz: number;
  rx: number;
  rz: number;
  /** Signed distance of the rover in front of the gate last step; NaN before the first. */
  before: number;
  cooldown: number;
  swinging: boolean;
}

export function buildChimeGates(g: Garden): ChimeGates {
  const total = GATES.length * TUBES;
  const tubeSides = g.rich ? 6 : 5;

  const tubeGeometry = new Sculpt()
    .cyl(0.075, 0.075, 1, tubeSides, C.hull, { p: [0, -0.5, 0] })
    .cyl(0.09, 0.09, 0.05, tubeSides, C.trim, { p: [0, -0.025, 0] })
    .build();
  const tubes = new THREE.InstancedMesh(tubeGeometry, paintMaterial(), total);
  tubes.name = 'garden-chimes';
  tubes.castShadow = g.rich;
  tubes.receiveShadow = false;
  const collarGeometry = new THREE.CylinderGeometry(0.105, 0.105, 0.3, tubeSides, 1, false);
  collarGeometry.translate(0, 0.15, 0);
  const collarMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const collars = new THREE.InstancedMesh(collarGeometry, collarMaterial, total);
  collars.name = 'garden-chime-lights';

  const length = new Float32Array(total);
  const offset = new Float32Array(total);
  const angle = new Float32Array(total);
  const speed = new Float32Array(total);
  const level = new Float32Array(total).fill(COLLAR_REST);
  const tint: THREE.Color[] = [];
  const buds: number[] = [];
  const gates: Gate[] = [];
  let strikes = 0;

  const place = (gate: Gate, index: number): void => {
    const a = angle[index];
    const len = length[index];
    const hx = gate.x + gate.rx * offset[index];
    const hz = gate.z + gate.rz * offset[index];
    // Turning about the gate's right-hand axis swings the foot of the tube along the travel direction.
    _q.setFromAxisAngle(_axis.set(gate.rx, 0, gate.rz), a);
    tubes.setMatrixAt(index, _m.compose(_p.set(hx, g.y + TUBE_TOP, hz), _q, _s.set(1, len, 1)));
    const reach = Math.sin(a) * len;
    collars.setMatrixAt(index, _m.compose(_p.set(hx + gate.dx * reach, g.y + TUBE_TOP - Math.cos(a) * len, hz + gate.dz * reach), _q, ONE));
  };
  const paint = (index: number): void => {
    collars.setColorAt(index, _c.copy(tint[index]).multiplyScalar(level[index]));
  };

  GATES.forEach((def, k) => {
    const norm = Math.hypot(def.dx, def.dz);
    const dx = def.dx / norm;
    const dz = def.dz / norm;
    const gate: Gate = { x: def.center.x, z: def.center.z, dx, dz, rx: -dz, rz: dx, before: Number.NaN, cooldown: 0, swinging: false };
    gates.push(gate);

    const s = g.statics.paint;
    s.push({ p: [gate.x, g.y, gate.z], r: [0, headingOf(dx, dz), 0] });
    const post = SPAN / 2 + 0.17;
    for (const side of [-1, 1]) {
      const x = side * post;
      s.box(0.7, 0.24, 0.7, C.trim, { p: [x, 0.12, 0] });
      s.cyl(0.11, 0.16, HEIGHT - 0.24, 6, C.hull, { p: [x, 0.24 + (HEIGHT - 0.24) / 2, 0] });
      s.cyl(0.2, 0.2, 0.16, 6, VIOLET, { p: [x, 1.3, 0] });
      s.box(0.3, 0.32, 0.36, C.trim, { p: [side * (SPAN / 2 + 0.62), HEIGHT, 0] });
      s.cyl(0.03, 0.07, 1.1, 5, C.trimLight, { p: [x, HEIGHT + 0.65, 0] });
      g.solidPost(gate.x + gate.rx * x, g.y + HEIGHT / 2, gate.z + gate.rz * x, HEIGHT / 2, 0.2);
      g.solidBox(gate.x + gate.rx * x, g.y + 0.12, gate.z + gate.rz * x, 0.35, 0.12, 0.35, headingOf(dx, dz));
    }
    s.box(SPAN + 1.3, 0.2, 0.26, C.hull, { p: [0, HEIGHT, 0] });
    s.box(SPAN * 0.8, 0.06, 0.3, VIOLET, { p: [0, HEIGHT + 0.13, 0] });
    for (let i = 0; i < TUBES; i++) s.box(0.06, 0.14, 0.06, C.trim, { p: [(i - (TUBES - 1) / 2) * PITCH, HEIGHT - 0.17, 0] });
    s.pop();

    // A bud of light on top of each post: it flares when the gate rings.
    const bud = new Sculpt().push({ p: [gate.x, g.y, gate.z], r: [0, headingOf(dx, dz), 0] });
    for (const side of [-1, 1]) bud.add(new THREE.OctahedronGeometry(0.17), VIOLET, { p: [side * post, HEIGHT + 1.3, 0], s: [1, 1.5, 1] });
    buds.push(g.glow.add(bud.build(), 1.4, 2.5));

    const low = new THREE.Color(PALETTE.accent2);
    const high = new THREE.Color(VIOLET);
    for (let i = 0; i < TUBES; i++) {
      const index = k * TUBES + i;
      // Short to long across the gate, like pan pipes; the long ones hang lowest and sound lowest.
      length[index] = 2.55 + 0.085 * i;
      offset[index] = (i - (TUBES - 1) / 2) * PITCH;
      tint.push(high.clone().lerp(low, i / (TUBES - 1)));
      place(gate, index);
      paint(index);
    }
  });
  tubes.instanceMatrix.needsUpdate = true;
  collars.instanceMatrix.needsUpdate = true;
  if (collars.instanceColor) collars.instanceColor.needsUpdate = true;
  tubes.computeBoundingSphere();
  collars.computeBoundingSphere();
  g.group.add(tubes, collars);

  const ring = (k: number, across: number, direction: number, pace: number): void => {
    const gate = gates[k];
    const push = direction * (1.1 + Math.min(pace, 16) * 0.1) * (g.still ? 0.12 : 1);
    for (let i = 0; i < TUBES; i++) {
      const index = k * TUBES + i;
      const off = Math.abs(offset[index] - across);
      let kick: number;
      let delay: number;
      if (off < REACH) {
        kick = 1;
        delay = off * 0.05;
      } else if (off < REACH + 1.8) {
        // Neighbours are caught by the ones that were hit: softer, and a moment later.
        kick = 0.5 - 0.4 * ((off - REACH) / 1.8);
        delay = 0.1 + (off - REACH) * 0.12;
      } else {
        continue;
      }
      speed[index] = THREE.MathUtils.clamp(speed[index] + push * kick, -3, 3);
      level[index] = Math.max(level[index], 1.2 + (g.still ? 0.6 : 1.2) * kick);
      g.note(27 - i, 'chime', { volume: 0.2 + 0.45 * kick, duration: 1.4, delay });
    }
    gate.swinging = true;
    gate.cooldown = COOLDOWN;
    g.glow.flash(buds[k], 2.4);
    strikes++;
  };

  return {
    get strikes() {
      return strikes;
    },
    fixedUpdate(dt, rover) {
      const p = rover.position;
      const v = rover.velocity;
      for (let k = 0; k < gates.length; k++) {
        const gate = gates[k];
        if (gate.cooldown > 0) gate.cooldown -= dt;
        const along = (p.x - gate.x) * gate.dx + (p.z - gate.z) * gate.dz;
        const before = gate.before;
        gate.before = along;
        // Crossed the line of the gate since the last step (and was not carried there by a respawn).
        if (!(before * along < 0) || Math.abs(along - before) > 3 || gate.cooldown > 0) continue;
        const across = (p.x - gate.x) * gate.rx + (p.z - gate.z) * gate.rz;
        if (Math.abs(across) > SPAN / 2 + 0.2 || p.y - g.y > 3.5) continue;
        ring(k, across, along > before ? 1 : -1, Math.hypot(v.x, v.z));
      }
    },
    update(dt) {
      let moved = false;
      let glowing = false;
      const step = Math.min(dt, 0.05);
      for (let k = 0; k < gates.length; k++) {
        const gate = gates[k];
        if (!gate.swinging) continue;
        let alive = false;
        for (let i = 0; i < TUBES; i++) {
          const index = k * TUBES + i;
          speed[index] += (-(26 / length[index]) * angle[index] - 0.8 * speed[index]) * step;
          angle[index] = THREE.MathUtils.clamp(angle[index] + speed[index] * step, -1.2, 1.2);
          if (level[index] > COLLAR_REST) level[index] = Math.max(COLLAR_REST, level[index] - step * (g.still ? 0.8 : 2.2));
          if (Math.abs(angle[index]) < 0.002 && Math.abs(speed[index]) < 0.004 && level[index] === COLLAR_REST) {
            angle[index] = speed[index] = 0;
          } else {
            alive = true;
          }
          place(gate, index);
          paint(index);
        }
        gate.swinging = alive;
        moved = glowing = true;
      }
      if (moved) {
        tubes.instanceMatrix.needsUpdate = true;
        collars.instanceMatrix.needsUpdate = true;
      }
      if (glowing && collars.instanceColor) collars.instanceColor.needsUpdate = true;
    },
    dispose() {
      tubes.removeFromParent();
      collars.removeFromParent();
      tubes.dispose();
      collars.dispose();
      tubeGeometry.dispose();
      collarGeometry.dispose();
      collarMaterial.dispose();
    },
  };
}

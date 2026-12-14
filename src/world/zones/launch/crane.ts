/**
 * The moving parts of the crane: the head that turns on top of the mast (machinery deck, cab,
 * jib, counter-jib and cat-head), the trolley that runs along the jib, the two ropes, and the
 * lifting frame at the end of them: a ring on four slings that sits on the deck a section
 * offers the next one, or, on the lander's top section, round the upper shoulder of its dome.
 *
 * `setPose` is all it does; ops.ts decides where the hook goes. The mast and plinth are part
 * of the yard's merged mesh (yard.ts). The crane keeps the height it was built to for a taller
 * stack: over the lander's 16 m its ropes are long. The frame's slings and shoes stand on a
 * section's diagonals, so that on the top section they pass either side of the service
 * hatch's dormer and of the dish on the deck. Reckoned, not driven.
 */
import * as THREE from 'three';
import { KIT_COLORS as C, Sculpt, painted } from '../../props';
import { CRANE } from './layout';
import type { Pose } from './ops';
import { Signals } from './signals';

const HALF_PI = Math.PI / 2;
const WORK_LIGHT = '#fff1dc';

export interface CraneModel {
  /** Add to the yard's group (scene coordinates). Marked so that distance culling leaves its small parts alone. */
  readonly object: THREE.Group;
  /** The hook point in scene coordinates, as of the last `setPose`. */
  readonly hook: THREE.Vector3;
  setPose(pose: Pose): void;
  dispose(): void;
}

function sculptHead(rich: boolean): { body: THREE.BufferGeometry; lamps: Signals } {
  const s = new Sculpt();
  const l = new Signals();
  const { mastTop, jibY, jib, tail, apex } = CRANE;
  const Y = C.yellow;
  const chord = jibY + 0.11;
  const top = jibY + 1.5;

  // Turntable, machinery deck and the cab hung beside the jib's root.
  s.cyl(1.75, 1.75, 0.7, 12, C.trim, { p: [0, mastTop + 0.35, 0] });
  s.cyl(1.95, 1.95, 0.16, 12, C.hull, { p: [0, mastTop + 0.78, 0] });
  s.box(2.7, 0.24, 4.4, C.trim, { p: [0, mastTop + 0.98, 0.5] });
  s.box(1.5, 1.8, 2.0, C.hull, { p: [1.85, mastTop + 0.5, -1.3] });
  s.box(1.62, 0.14, 2.12, C.trim, { p: [1.85, mastTop + 1.47, -1.3] });
  s.box(1.62, 0.3, 2.12, C.orange, { p: [1.85, mastTop - 0.4, -1.3] });
  l.box(null, 1.2, 0.8, 0.05, 1.85, mastTop + 0.75, -2.32, 0, C.glass, 1.25);
  l.box(null, 0.05, 0.8, 1.5, 2.62, mastTop + 0.75, -1.3, 0, C.glass, 1.25);

  // The jib: two bottom chords the trolley runs on, one top chord, laced between.
  for (const side of [-1, 1]) s.box(0.22, 0.22, jib + 0.6, Y, { p: [side * 0.7, chord, (0.6 - jib) / 2] });
  s.box(0.22, 0.22, jib - 2.6, Y, { p: [0, top, -(jib - 2.6) / 2 - 0.2] });
  s.beam([0, top, -(jib - 2.4)], [0, chord + 0.25, -jib], 0.2, 0.2, Y);
  const bays = Math.round((jib - 2.4) / 1.5);
  const pitch = (jib - 2.4) / bays;
  for (let k = 0; k < bays; k++) {
    const z0 = -k * pitch;
    const z1 = z0 - pitch;
    const mid = (z0 + z1) / 2;
    // The last bays in orange and white, as the tip of anything tall is marked.
    const tint = k >= bays - 2 ? (k % 2 === 0 ? C.orange : C.hull) : Y;
    for (const side of [-1, 1]) {
      s.beam([side * 0.7, chord, z0], [0, top, mid], 0.11, 0.11, tint);
      s.beam([0, top, mid], [side * 0.7, chord, z1], 0.11, 0.11, tint);
    }
    if (rich || k % 2 === 0) s.box(1.4, 0.1, 0.1, C.trim, { p: [0, chord, z1] });
  }
  s.box(1.5, 0.3, 0.3, C.trim, { p: [0, chord, -jib + 0.1] });

  // The counter-jib with its winch house and the counterweights slung under its end.
  for (const side of [-1, 1]) s.box(0.22, 0.22, tail, Y, { p: [side * 0.7, chord, 0.3 + tail / 2] });
  s.box(1.5, 0.08, tail - 0.4, C.trim, { p: [0, chord + 0.15, 0.5 + tail / 2] });
  s.box(1.3, 1.1, 1.7, C.hull, { p: [0, chord + 0.75, 2.9] });
  s.cyl(0.42, 0.42, 1.2, 10, C.trimLight, { p: [0, chord + 0.62, 4.3], r: [0, 0, HALF_PI] });
  for (let i = 0; i < 3; i++) s.box(1.7, 1.5, 0.72, i % 2 === 0 ? C.shade : C.trim, { p: [0, chord - 0.86, tail - 0.5 - i * 0.8] });
  if (rich) for (const side of [-1, 1]) s.box(0.06, 0.9, tail - 0.6, Y, { p: [side * 0.78, chord + 0.6, 0.5 + tail / 2] });

  // The cat-head and its tie bars.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.beam([sx * 0.7, chord, sz * 0.9], [0, apex - 0.4, 0], 0.2, 0.2, Y);
  s.box(0.5, 0.4, 0.5, C.trim, { p: [0, apex - 0.2, 0] });
  s.beam([0, apex - 0.3, 0], [0, top, -(jib - 4)], 0.1, 0.1, C.trimLight);
  s.beam([0, apex - 0.3, 0], [0, top, -(jib * 0.45)], 0.1, 0.1, C.trimLight);
  s.beam([0, apex - 0.3, 0], [0, chord + 0.2, tail - 0.3], 0.1, 0.1, C.trimLight);

  // Lamps: a strip under the top chord, work lights under the jib, markers at both ends.
  l.box(null, 0.08, 0.08, jib - 4, 0, top - 0.17, -(jib - 4) / 2 - 0.4, 0, C.yellow, 1.5);
  for (const z of [-4.5, -10]) l.box(null, 0.9, 0.06, 0.5, 0, chord - 0.16, z, 0, WORK_LIGHT, 1.8);
  l.box(null, 0.28, 0.28, 0.28, 0, chord + 0.5, -jib + 0.05, 0, C.danger, 2.2);
  l.box(null, 0.24, 0.24, 0.24, 0, chord + 0.5, tail + 0.25, 0, C.danger, 2);
  return { body: s.build(), lamps: l };
}

function sculptTrolley(): THREE.BufferGeometry {
  const s = new Sculpt();
  const { jibY, ropeY } = CRANE;
  s.box(1.7, 0.2, 1.5, C.orange, { p: [0, jibY - 0.1, 0] });
  s.box(1.1, jibY - ropeY - 0.2, 1.0, C.trim, { p: [0, (jibY + ropeY - 0.2) / 2, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.box(0.24, 0.3, 0.34, C.trim, { p: [sx * 0.7, jibY + 0.2, sz * 0.5] });
  s.cyl(0.26, 0.26, 0.7, 8, C.trimLight, { p: [0, ropeY + 0.2, 0], r: [0, 0, HALF_PI] });
  return s.build();
}

/** The lifting frame, hanging from the hook point at its origin. */
function sculptFrame(rich: boolean): THREE.BufferGeometry {
  const s = new Sculpt();
  const { sling, ringRadius: R } = CRANE;
  // The block the ropes end in.
  s.box(0.9, 0.62, 0.5, C.orange, { p: [0, 0.39, 0] });
  s.cyl(0.3, 0.3, 0.56, 8, C.trim, { p: [0, 0.42, 0], r: [HALF_PI, 0, 0] });
  s.box(0.3, 0.16, 0.3, C.trim, { p: [0, 0.04, 0] });
  // Four slings down to the ring, on the diagonals, and a shoe under each that bears on the section.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * HALF_PI;
    const x = Math.sin(a) * R;
    const z = Math.cos(a) * R;
    s.beam([0, 0, 0], [x, -sling + 0.1, z], 0.075, 0.075, C.trim);
    s.box(0.5, 0.34, 0.56, C.orange, { p: [Math.sin(a) * (R - 0.12), -sling, Math.cos(a) * (R - 0.12)], r: [0, a, 0] });
    s.box(0.26, 0.3, 0.26, C.trim, { p: [x, -sling + 0.24, z], r: [0, a, 0] });
  }
  s.torus(R, 0.09, 6, rich ? 28 : 16, C.yellow, { p: [0, -sling, 0], r: [HALF_PI, 0, 0] });
  return s.build();
}

export function makeCrane(detail: number): CraneModel {
  const rich = detail >= 0.6;
  const { x, z, ropeY } = CRANE;

  const object = new THREE.Group();
  object.name = 'launch-crane';
  // The trolley, the ropes and the frame are small and must show from across the map.
  object.userData.selfCulled = true;

  const head = new THREE.Group();
  head.position.set(x, 0, z);
  const sculpted = sculptHead(rich);
  const headBody = painted(sculpted.body);
  const headLamps = sculpted.lamps.build('launch-crane-lamps');
  const trolleyGeometry = sculptTrolley();
  const trolley = painted(trolleyGeometry);
  trolley.castShadow = false;
  head.add(headBody, headLamps, trolley);

  // Two ropes: unit length, hanging down from their origin; stretched to the hook every frame.
  const ropes = new Sculpt();
  for (const side of [-1, 1]) ropes.box(0.05, 1, 0.05, C.trim, { p: [side * 0.24, -0.5, 0] });
  const ropeGeometry = ropes.build();
  const rope = painted(ropeGeometry);
  rope.castShadow = false;
  rope.receiveShadow = false;

  const frameGeometry = sculptFrame(rich);
  const frame = painted(frameGeometry);

  object.add(head, rope, frame);
  const hook = new THREE.Vector3();

  return {
    object,
    hook,
    setPose(pose) {
      head.rotation.y = pose.slew;
      trolley.position.z = -pose.reach;
      // forward(heading) = (-sin, 0, -cos): the jib lies along the head's -Z.
      hook.set(x - Math.sin(pose.slew) * pose.reach, pose.hook, z - Math.cos(pose.slew) * pose.reach);
      rope.position.set(hook.x, ropeY, hook.z);
      rope.rotation.y = pose.slew;
      rope.scale.y = Math.max(0.2, ropeY - pose.hook - 0.7);
      frame.position.copy(hook);
      frame.rotation.y = pose.yaw;
    },
    dispose() {
      object.removeFromParent();
      sculpted.body.dispose();
      sculpted.lamps.dispose();
      trolleyGeometry.dispose();
      ropeGeometry.dispose();
      frameGeometry.dispose();
    },
  };
}

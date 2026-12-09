/**
 * The checkpoints of a lap: ordered lines across the track, drawn as a strip of light on the
 * surface between two beams of light. They have no colliders, so the beams are thin, tapered and
 * see-through: a rover that cuts a corner drives through one, and it must not look like a post.
 * All of them share two instanced meshes whose colours say what each gate is: the next one,
 * passed, or still to come.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { holo } from '../../materials';
import { AT, HAIRPIN_RADIUS, LINE_S, SWEEPER_RADIUS, TRACK_HALF, headingOf, poseAt, type TrackPose } from './layout';
import { MARK_Y } from './paint';

/** A gate counts when the rover crosses its line within this distance of the centre-line. */
export const GATE_REACH = 8.5;

/** Distances round the lap of the checkpoints, in the order they must be passed. */
export const GATE_S: readonly number[] = [
  AT.pitHairpin + (Math.PI * HAIRPIN_RADIUS) / 2,
  AT.returnLeg + 19,
  AT.eastLoop + (Math.PI * HAIRPIN_RADIUS) / 2,
  AT.eastLeg + 7,
  AT.eastSweeper + (Math.PI * SWEEPER_RADIUS) / 4,
  AT.backStraight + 37,
  AT.westSweeper + (Math.PI * SWEEPER_RADIUS) / 4,
  AT.westLeg + 4,
  AT.westLoop + (Math.PI * HAIRPIN_RADIUS) / 2,
];

/** Gates (by index) that end a sector, and what the split is called. */
export const SECTORS: readonly { gate: number; label: string }[] = [
  { gate: 3, label: 'Sector 1' },
  { gate: 5, label: 'Sector 2' },
];

export type GateState = 'idle' | 'next' | 'passed' | 'ahead';

export interface Line {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

function lineAt(s: number): Line {
  const pose = poseAt(s, 0, { x: 0, z: 0, tx: 0, tz: 1, k: 0 });
  return { x: pose.x, z: pose.z, tx: pose.tx, tz: pose.tz };
}

/** The start and finish line, and every gate, as lines across the track. */
export const START_LINE: Line = lineAt(LINE_S);
export const GATE_LINES: readonly Line[] = GATE_S.map(lineAt);

/** Metres past a line (negative before it), measured along the direction of travel. */
export function along(line: Line, x: number, z: number): number {
  return (x - line.x) * line.tx + (z - line.z) * line.tz;
}

/** Metres to the driver's right of the middle of a line. */
export function across(line: Line, x: number, z: number): number {
  return -(x - line.x) * line.tz + (z - line.z) * line.tx;
}

const ROD_HEIGHT = 2.7;
const ROD_SIDE = TRACK_HALF + 1.5;
/** Radius of a beam at the ground and at its tip, and how much of what is behind it shows through. */
const ROD_FOOT = 0.055;
const ROD_TIP = 0.02;
const ROD_OPACITY = 0.5;
const TINT: Record<GateState, { color: string; level: number }> = {
  idle: { color: PALETTE.race, level: 0.55 },
  next: { color: PALETTE.race, level: 2.3 },
  passed: { color: PALETTE.accent2, level: 0.75 },
  ahead: { color: PALETTE.hull, level: 0.4 },
};

export class GateLights {
  private readonly rods: THREE.InstancedMesh;
  private readonly strips: THREE.InstancedMesh;
  private readonly curtain: THREE.Mesh;
  private readonly curtainMaterial: THREE.MeshBasicMaterial;
  // The strips lie on the painted track, which is itself pulled towards the camera: more of the same here.
  private readonly material = new THREE.MeshBasicMaterial({ toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  private readonly rodMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: ROD_OPACITY, depthWrite: false });
  private readonly states: GateState[] = [];
  private readonly color = new THREE.Color();
  private target = -1;
  private urgent = false;

  constructor(
    parent: THREE.Object3D,
    private readonly still: boolean,
  ) {
    const count = GATE_S.length;
    const rod = new THREE.CylinderGeometry(ROD_TIP, ROD_FOOT, ROD_HEIGHT, 6, 1, true);
    rod.translate(0, ROD_HEIGHT / 2, 0);
    const strip = new THREE.BoxGeometry(2 * TRACK_HALF - 0.6, 0.02, 0.36);
    this.rods = new THREE.InstancedMesh(rod, this.rodMaterial, count * 2);
    this.strips = new THREE.InstancedMesh(strip, this.material, count);
    this.rods.name = 'circuit-gate-rods';
    this.strips.name = 'circuit-gate-strips';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const pose: TrackPose = { x: 0, z: 0, tx: 0, tz: 1, k: 0 };
    for (let i = 0; i < count; i++) {
      poseAt(GATE_S[i], 0, pose);
      q.setFromAxisAngle(up, headingOf(pose.tx, pose.tz));
      this.strips.setMatrixAt(i, m.compose(p.set(pose.x, MARK_Y + 0.02, pose.z), q, one));
      for (const side of [-1, 1]) {
        poseAt(GATE_S[i], side * ROD_SIDE, pose);
        this.rods.setMatrixAt(i * 2 + (side === 1 ? 1 : 0), m.compose(p.set(pose.x, 0, pose.z), q, one));
      }
      this.states.push('idle');
    }
    this.rods.instanceMatrix.needsUpdate = true;
    this.strips.instanceMatrix.needsUpdate = true;
    // The instances are spread over the whole disc; one sphere round all of them.
    this.rods.computeBoundingSphere();
    this.strips.computeBoundingSphere();
    parent.add(this.rods, this.strips);

    // One sheet of light that stands in whichever gate is next.
    const sheet = new THREE.PlaneGeometry(2 * ROD_SIDE, ROD_HEIGHT);
    sheet.translate(0, ROD_HEIGHT / 2, 0);
    this.curtainMaterial = holo(PALETTE.race, 0.16).clone();
    this.curtain = new THREE.Mesh(sheet, this.curtainMaterial);
    this.curtain.name = 'circuit-gate-curtain';
    this.curtain.visible = false;
    parent.add(this.curtain);

    for (let i = 0; i < count; i++) this.paint(i);
    this.flush();
  }

  private paint(index: number): void {
    const { color, level } = TINT[this.states[index]];
    this.color.set(color).multiplyScalar(level);
    this.strips.setColorAt(index, this.color);
    this.rods.setColorAt(index * 2, this.color);
    this.rods.setColorAt(index * 2 + 1, this.color);
  }

  private flush(): void {
    if (this.strips.instanceColor) this.strips.instanceColor.needsUpdate = true;
    if (this.rods.instanceColor) this.rods.instanceColor.needsUpdate = true;
  }

  /** Free play: every gate at rest. */
  rest(): void {
    this.show(-1, false);
  }

  /**
   * A lap is on and gate `next` is the one to pass (`GATE_S.length` once all are done). With
   * `urgent` the gate was skipped: its sheet of light turns tall and bright so it can be found.
   */
  show(next: number, urgent: boolean): void {
    let changed = false;
    for (let i = 0; i < this.states.length; i++) {
      const state: GateState = next < 0 ? 'idle' : i < next ? 'passed' : i === next ? 'next' : 'ahead';
      if (state === this.states[i]) continue;
      this.states[i] = state;
      this.paint(i);
      changed = true;
    }
    if (changed) this.flush();
    const target = next >= 0 && next < GATE_S.length ? next : -1;
    if (target !== this.target || urgent !== this.urgent) {
      this.target = target;
      this.urgent = urgent;
      this.curtain.visible = target >= 0;
      if (target >= 0) {
        const line = GATE_LINES[target];
        this.curtain.position.set(line.x, 0, line.z);
        this.curtain.rotation.y = headingOf(line.tx, line.tz);
        this.curtain.scale.y = urgent ? 3 : 1;
      }
    }
  }

  update(elapsed: number): void {
    if (!this.curtain.visible) return;
    const base = this.urgent ? 0.34 : 0.17;
    this.curtainMaterial.opacity = this.still ? base : base * (0.75 + 0.25 * Math.sin(elapsed * (this.urgent ? 5 : 3)));
  }

  dispose(): void {
    this.rods.removeFromParent();
    this.strips.removeFromParent();
    this.curtain.removeFromParent();
    this.rods.geometry.dispose();
    this.strips.geometry.dispose();
    this.curtain.geometry.dispose();
    this.rods.dispose();
    this.strips.dispose();
    this.material.dispose();
    this.rodMaterial.dispose();
    this.curtainMaterial.dispose();
  }
}

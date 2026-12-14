/**
 * What "Play the ring" looks like: the groove, its notes, the playhead and the marks at the
 * two gaps. The run's rules are in record.ts; this only draws what it is told.
 *
 *   the groove     a lit line on the ice, 480 m of it, seen from across the ring
 *   the hops       a row of lit dots hung on the arc a hopping rover flies, a bar on the ice
 *                  where to hop and three chevrons before it, a ring where to come down
 *   the notes      a bead over the line and a ring on the ice under it; a landing's bass
 *                  note is a larger bead over the landing ring
 *   the playhead   a white ring that slides down the groove, a marker over it and a thin
 *                  column of light above that
 *   the end        a double bar across the groove, as at the end of a score
 *
 * A note's state is its colour and size: waiting (amber), coming (brighter as the playhead
 * nears), live (white, large), played (gone, its ring flaring out), missed (dull blue).
 * Everything is drawn with the kit's glow and its additive light: about nine draw calls.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import type { GameContext } from '../../../types';
import { glow, holo } from '../../../world/materials';
import { Sculpt } from '../../../world/props';
import { makeGroundText, type GroundText } from '../../../world/text';
import { groove, type Bead, type Groove } from './groove';
import { ribbon } from './shapes';

export type NoteState = 'waiting' | 'coming' | 'live' | 'played' | 'missed';

export interface RecordLook {
  readonly object: THREE.Group;
  /** Every note back to waiting, the playhead away: no run is on. */
  rest(): void;
  /** A run begins: the playhead on the start line. */
  arm(): void;
  setNote(index: number, state: NoteState): void;
  /** The playhead at `s` metres down the groove. */
  setPlayhead(s: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

const HOP_COLOR = '#7fe6dc';
/** A note that waits, and one the playhead is coming up to: ambers that hold against pale ice in full sun. */
const WAITING = new THREE.Color('#e08a1e');
const COMING = new THREE.Color('#ffb638').multiplyScalar(1.2);
const WHITE = new THREE.Color('#ffffff');
const MISSED = new THREE.Color('#3b4a6b');
/** Height of a bead's middle above the ice: the rover's hull drives through it. */
const BEAD_Y = 1.25;
/** Apex of the arc the dots hang on, metres above the bar: the hop's own. */
const ARC = 3;
/** Seconds the ring of a played note takes to flare out. */
const FLARE = 0.3;

interface NoteLook {
  state: NoteState;
  /** Seconds since it was played; negative when not flaring. */
  flare: number;
  scale: number;
}

export async function createRecordLook(ctx: GameContext, breath: () => Promise<void>, course: Groove = groove()): Promise<RecordLook> {
  const still = ctx.reducedMotion;
  const group = new THREE.Group();
  group.name = 'saturn-record';
  // The groove is meant to be seen from the raft and from across the ring: not the far-cull's to hide.
  group.userData.selfCulled = true;
  ctx.scene.add(group);
  const owned: { dispose(): void }[] = [];

  /* ------------------------------------------------------------ the groove */
  // One ribbon per stretch on a band, merged; the flights are dots.
  const runs: { x: number; z: number }[][] = [];
  let run: { x: number; z: number }[] = [];
  for (const point of course.points) {
    if (point.air) {
      if (run.length > 1) runs.push(run);
      run = [];
    } else run.push(point);
  }
  if (run.length > 1) runs.push(run);
  const line = new Sculpt();
  for (const points of runs) line.add(ribbon(points, 0.42, 0), '#ffffff');
  // The final double bar, square to the line's end.
  const last = course.points[course.points.length - 1];
  const before = course.points[course.points.length - 4];
  const endHeading = Math.atan2(-(last.x - before.x), -(last.z - before.z));
  line.box(5.2, 0.01, 0.5, '#ffffff', { p: [last.x, 0, last.z], r: [0, endHeading, 0] });
  line.box(5.2, 0.01, 0.16, '#ffffff', { p: [last.x + Math.sin(endHeading) * 0.75, 0, last.z + Math.cos(endHeading) * 0.75], r: [0, endHeading, 0] });
  const lineGeometry = line.build();
  const lineMaterial = glow(WORLDS.saturn.words.accent, 1.2).clone();
  lineMaterial.polygonOffset = true;
  lineMaterial.polygonOffsetFactor = -4;
  lineMaterial.polygonOffsetUnits = -8;
  const lineMesh = new THREE.Mesh(lineGeometry, lineMaterial);
  lineMesh.name = 'groove-line';
  lineMesh.position.y = 0.03;
  group.add(lineMesh);
  owned.push(lineGeometry, lineMaterial);

  await breath();

  /* -------------------------------------------------------------- the hops */
  const marks = new Sculpt();
  const dotSpots: THREE.Vector3[] = [];
  const labels: GroundText = makeGroundText(HOP_COLOR, { lift: 0.05, name: 'groove-words' });
  for (const hop of course.hops) {
    const heading = Math.atan2(-hop.dx, -hop.dz);
    const length = Math.hypot(hop.landing.x - hop.takeoff.x, hop.landing.z - hop.takeoff.z);
    // The bar, and three chevrons on the way up to it.
    marks.box(4.6, 0.01, 0.55, '#ffffff', { p: [hop.takeoff.x, 0, hop.takeoff.z], r: [0, heading, 0] });
    for (let k = 1; k <= 3; k++) {
      const back = 2.2 + k * 2.6;
      const cx = hop.takeoff.x - hop.dx * back;
      const cz = hop.takeoff.z - hop.dz * back;
      for (const side of [-1, 1]) {
        // Two arms that meet ahead: the point of the chevron shows the way.
        marks.box(1.5, 0.01, 0.34, '#ffffff', {
          p: [cx + side * Math.cos(heading) * 0.62, 0, cz - side * Math.sin(heading) * 0.62],
          r: [0, heading - side * 0.62, 0],
        });
      }
    }
    labels.add('HOP', { x: hop.takeoff.x - hop.dx * 13.4, z: hop.takeoff.z - hop.dz * 13.4, heading, length: 3 });
    // The landing ring.
    marks.push({ p: [hop.landing.x, 0, hop.landing.z] });
    marks.sector(4.4, 4.9, 0, Math.PI * 2, '#ffffff', 0);
    marks.sector(2.1, 2.3, 0, Math.PI * 2, '#ffffff', 0);
    marks.pop();
    // Dots on the arc of the flight.
    const count = Math.max(6, Math.round(length / 2.4));
    for (let i = 1; i < count; i++) {
      const t = i / count;
      dotSpots.push(new THREE.Vector3(hop.takeoff.x + hop.dx * length * t, 0.9 + 4 * ARC * t * (1 - t), hop.takeoff.z + hop.dz * length * t));
    }
  }
  const markGeometry = marks.build();
  const markMaterial = glow(HOP_COLOR, 1.25).clone();
  markMaterial.polygonOffset = true;
  markMaterial.polygonOffsetFactor = -4;
  markMaterial.polygonOffsetUnits = -8;
  const markMesh = new THREE.Mesh(markGeometry, markMaterial);
  markMesh.name = 'groove-marks';
  markMesh.position.y = 0.035;
  group.add(markMesh);
  owned.push(markGeometry, markMaterial);
  labels.build(group);

  const dotGeometry = new THREE.OctahedronGeometry(0.16);
  const dots = new THREE.InstancedMesh(dotGeometry, glow(HOP_COLOR, 1.25), dotSpots.length);
  dots.name = 'groove-arc';
  const matrix = new THREE.Matrix4();
  dotSpots.forEach((spot, i) => dots.setMatrixAt(i, matrix.makeTranslation(spot.x, spot.y, spot.z)));
  dots.instanceMatrix.needsUpdate = true;
  dots.computeBoundingSphere();
  group.add(dots);
  owned.push(dotGeometry, dots);

  await breath();

  /* ------------------------------------------------------------- the notes */
  const beads: readonly Bead[] = course.beads;
  const count = beads.length;
  const beadGeometry = new THREE.OctahedronGeometry(0.4);
  const ringGeometry = new THREE.RingGeometry(1.15, 1.45, still ? 14 : 18);
  ringGeometry.rotateX(-Math.PI / 2);
  // One colour each: white paint, tinted per instance.
  const beadMesh = new THREE.InstancedMesh(beadGeometry, glow('#ffffff', 1.3), count);
  const ringMesh = new THREE.InstancedMesh(ringGeometry, glow('#ffffff', 1.3), count);
  beadMesh.name = 'groove-beads';
  ringMesh.name = 'groove-rings';
  group.add(beadMesh, ringMesh);
  owned.push(beadGeometry, ringGeometry, beadMesh, ringMesh);

  const notes: NoteLook[] = beads.map(() => ({ state: 'waiting', flare: -1, scale: 1 }));
  const tint = new THREE.Color();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  let dirty = false;

  /** A bass note is the landing itself: its bead hangs higher and its ring is the landing ring's heart. */
  const big = (index: number): number => (beads[index].kind === 'bass' ? 1.7 : 1);

  const paint = (index: number, spin: number, pulse: number): void => {
    const note = notes[index];
    const bead = beads[index];
    const size = big(index);
    let beadScale = note.scale * size;
    let ringScale = size;
    switch (note.state) {
      case 'waiting':
        tint.copy(WAITING);
        break;
      case 'coming':
        tint.copy(COMING);
        break;
      case 'live':
        tint.copy(WHITE).multiplyScalar(1.25);
        beadScale *= 1.25 + 0.2 * pulse;
        ringScale *= 1.12 + 0.1 * pulse;
        break;
      case 'missed':
        tint.copy(MISSED);
        beadScale *= 0.7;
        break;
      case 'played': {
        // The bead is taken; its ring flares out and is gone. (It cannot fade: it is not see-through.)
        const t = note.flare < 0 ? 1 : Math.min(1, note.flare / FLARE);
        tint.copy(WHITE).multiplyScalar(1.3);
        beadScale = 0;
        ringScale = t >= 1 ? 0 : size * (1 + 1.5 * t);
        break;
      }
    }
    quaternion.setFromAxisAngle(UP, spin + index * 0.7);
    position.set(bead.x, BEAD_Y + (bead.kind === 'bass' ? 0.5 : 0), bead.z);
    beadMesh.setMatrixAt(index, matrix.compose(position, quaternion, scale.setScalar(beadScale)));
    beadMesh.setColorAt(index, tint);
    position.set(bead.x, 0.06, bead.z);
    quaternion.identity();
    ringMesh.setMatrixAt(index, matrix.compose(position, quaternion, scale.set(ringScale, 1, ringScale)));
    ringMesh.setColorAt(index, tint);
    dirty = true;
  };
  const flush = (): void => {
    if (!dirty) return;
    dirty = false;
    beadMesh.instanceMatrix.needsUpdate = true;
    ringMesh.instanceMatrix.needsUpdate = true;
    if (beadMesh.instanceColor) beadMesh.instanceColor.needsUpdate = true;
    if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;
  };
  for (let i = 0; i < count; i++) paint(i, 0, 0);
  flush();
  beadMesh.computeBoundingSphere();
  ringMesh.computeBoundingSphere();

  /* ---------------------------------------------------------- the playhead */
  const head = new THREE.Group();
  head.name = 'groove-playhead';
  head.visible = false;
  const haloShape = new Sculpt();
  haloShape.sector(1.75, 2.2, 0, Math.PI * 2, '#ffffff', 0.07);
  haloShape.sector(0.25, 0.5, 0, Math.PI * 2, '#ffffff', 0.07);
  // A marker over it, above the rover's mast, so the rover that rides the playhead is not hidden by it.
  haloShape.add(new THREE.OctahedronGeometry(0.34), '#ffffff', { p: [0, 3.5, 0], s: [1, 1.5, 1] });
  const haloGeometry = haloShape.build();
  // And a thin column of light from there up: where the music is, seen from across the ring.
  const beamShape = new Sculpt();
  beamShape.cyl(0.02, 0.14, 10, 6, '#ffffff', { p: [0, 9.3, 0] }, true);
  beamShape.fade((_x, y) => Math.max(0, 1 - (y - 4.3) / 10.4) ** 1.4);
  const beamGeometry = beamShape.build();
  const beamMaterial = holo('#fff3d0', 0.5).clone();
  beamMaterial.vertexColors = true;
  head.add(new THREE.Mesh(haloGeometry, glow('#ffffff', 1.5)), new THREE.Mesh(beamGeometry, beamMaterial));
  group.add(head);
  owned.push(haloGeometry, beamGeometry, beamMaterial);

  /** Where the playhead is, by index into the line (its points lie a metre apart). */
  const spacing = course.length / (course.points.length - 1);
  const placeHead = (s: number): void => {
    const clamped = Math.min(course.length, Math.max(0, s));
    const at = clamped / spacing;
    const i = Math.min(course.points.length - 2, Math.floor(at));
    const t = at - i;
    const a = course.points[i];
    const b = course.points[i + 1];
    let y = 0;
    for (const hop of course.hops) {
      if (clamped > hop.takeoff.s && clamped < hop.landing.s) {
        const u = (clamped - hop.takeoff.s) / (hop.landing.s - hop.takeoff.s);
        y = 4 * ARC * u * (1 - u);
      }
    }
    head.position.set(a.x + (b.x - a.x) * t, y, a.z + (b.z - a.z) * t);
  };

  let time = 0;

  return {
    object: group,
    rest() {
      head.visible = false;
      for (let i = 0; i < count; i++) {
        notes[i].state = 'waiting';
        notes[i].flare = -1;
        paint(i, 0, 0);
      }
      flush();
    },
    arm() {
      head.visible = true;
      placeHead(0);
    },
    setNote(index, state) {
      const note = notes[index];
      if (note.state === state) return;
      note.state = state;
      note.flare = state === 'played' ? 0 : -1;
      paint(index, time * 1.4, 0);
    },
    setPlayhead(s) {
      placeHead(s);
    },
    update(dt, elapsed) {
      time = elapsed;
      const pulse = still ? 0 : Math.sin(elapsed * 9);
      // Only what moves is touched: a live note pulses, a played one flares out.
      for (let i = 0; i < count; i++) {
        const note = notes[i];
        if (note.state === 'live') {
          paint(i, still ? 0 : elapsed * 1.4, pulse);
        } else if (note.state === 'played' && note.flare >= 0) {
          note.flare += dt;
          paint(i, 0, 0);
          if (note.flare >= FLARE) note.flare = -1;
        }
      }
      flush();
      if (head.visible && !still) head.rotation.y = elapsed * 0.8;
    },
    dispose() {
      group.removeFromParent();
      labels.dispose();
      for (const item of owned) item.dispose();
    },
  };
}

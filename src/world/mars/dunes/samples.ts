/**
 * The sample canisters and their beacons.
 *
 * All nine are drawn by three meshes: the canisters (lit paint), everything that glows solidly
 * (the ring round each canister, laid on the sand as it lies, the thin core of the beam and the
 * marker at its top) and the soft sleeve of light round each beam (additive, fading into the
 * haze). One sample is a run of triangles in each mesh; taking it collapses those runs, so it
 * vanishes without anything being added to or removed from the scene.
 *
 * The three meshes and the burst use materials whose shader programs the camp already draws
 * (the kit's paint, a plain glow, a hologram with and without vertex colours), and they are
 * drawn empty for the first frames on Mars in any case. Between runs they are switched off.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow, holo } from '../../materials';
import { Sculpt, makeCanister, paintMaterial } from '../../props';
import type { GameContext } from '../../../types';
import { BEAM_HEIGHT, RING_RADIUS, type SampleSpot } from './layout';

/** Frames the meshes are drawn empty for, so that their programs exist before the first run. */
const WARM_FRAMES = 8;
const POP_SECONDS = 0.5;

/** A run of triangles of one sample in one mesh, hidden by collapsing it onto its first corner. */
class Runs {
  private readonly original: Uint16Array | Uint32Array;
  private readonly shown: boolean[];

  constructor(
    private readonly index: THREE.BufferAttribute,
    private readonly ranges: readonly (readonly [start: number, count: number])[],
  ) {
    const array = index.array as Uint16Array | Uint32Array;
    this.original = array.slice();
    this.shown = ranges.map(() => true);
  }

  set(i: number, shown: boolean): void {
    if (this.shown[i] === shown) return;
    this.shown[i] = shown;
    const [start, count] = this.ranges[i];
    const array = this.index.array as Uint16Array | Uint32Array;
    if (shown) array.set(this.original.subarray(start, start + count), start);
    else array.fill(this.original[start], start, start + count);
    this.index.needsUpdate = true;
  }
}

export interface SampleSet {
  /** Show or hide one sample: canister, ring and beam. */
  setShown(index: number, shown: boolean): void;
  setAllShown(shown: boolean): void;
  /** The burst where sample `index` was taken. */
  pop(index: number): void;
  /** Height of the ground under sample `index`. */
  ground(index: number): number;
  /** Call every frame while the world is drawn. */
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export function createSamples(ctx: GameContext, parent: THREE.Object3D, spots: readonly SampleSpot[], color: string): SampleSet {
  const detail = ctx.quality.settings.detail;
  const still = ctx.reducedMotion;
  const ringSides = detail >= 0.9 ? 40 : detail >= 0.6 ? 32 : 24;
  const beamSides = detail >= 0.6 ? 8 : 6;

  const solid = new Sculpt();
  const lamp = new Sculpt();
  const sleeve = new Sculpt();
  const solidRuns: [number, number][] = [];
  const lampRuns: [number, number][] = [];
  const sleeveRuns: [number, number][] = [];
  const grounds: number[] = [];

  // The kit's canister, a little larger than life so it reads from the rover's camera.
  const canister = makeCanister({ color });
  const canisterGeometry = (canister.children[0] as THREE.Mesh).geometry;
  const CANISTER_SCALE = 1.2;
  const CANISTER_TOP = 1.08 * CANISTER_SCALE;
  const matrix = new THREE.Matrix4();
  const lift = new THREE.Vector3();
  const upright = new THREE.Quaternion();
  const size = new THREE.Vector3();

  spots.forEach((spot, i) => {
    const y = ctx.terrain.heightAt(spot.x, spot.z);
    grounds.push(y);

    // Canister on a foot plate sunk into the sand, so it stands level on a slope.
    let from = solid.triangles;
    solid.cyl(0.55, 0.62, 0.34, 8, PALETTE.trim, { p: [spot.x, y - 0.05, spot.z] });
    solid.cyl(0.5, 0.5, 0.05, 8, color, { p: [spot.x, y + 0.13, spot.z] });
    matrix.compose(lift.set(spot.x, y + 0.14, spot.z), upright.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, i * 1.7), size.setScalar(CANISTER_SCALE));
    solid.merge(canisterGeometry, matrix);
    solidRuns.push([from * 3, (solid.triangles - from) * 3]);

    // The ring, laid on the ground corner by corner, the beam's core, its marker, and the canister's cap.
    from = lamp.triangles;
    const ring = new THREE.BufferGeometry();
    const corners: number[] = [];
    const faces: number[] = [];
    for (let k = 0; k < ringSides; k++) {
      const a = (k / ringSides) * Math.PI * 2;
      for (const r of [RING_RADIUS - 0.14, RING_RADIUS + 0.14]) {
        const x = spot.x + Math.cos(a) * r;
        const z = spot.z + Math.sin(a) * r;
        corners.push(x, ctx.terrain.heightAt(x, z) + 0.07, z);
      }
      const a0 = k * 2;
      const b0 = ((k + 1) % ringSides) * 2;
      // Counter-clockwise seen from above.
      faces.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
    }
    ring.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    ring.setIndex(faces);
    ring.computeVertexNormals();
    // Wound either way round it must face up: flip it if its first face does not.
    lamp.add(ring, '#ffffff', undefined, ring.getAttribute('normal').getY(0) < 0);
    const top = y + 0.14 + CANISTER_TOP;
    lamp.cyl(0.2, 0.2, 0.07, 8, '#ffffff', { p: [spot.x, top + 0.02, spot.z] });
    lamp.cyl(0.035, 0.07, BEAM_HEIGHT, 4, '#ffffff', { p: [spot.x, top + BEAM_HEIGHT / 2, spot.z] });
    const marker = new THREE.OctahedronGeometry(0.42, 0);
    marker.scale(1, 1.6, 1);
    lamp.add(marker, '#ffffff', { p: [spot.x, top + BEAM_HEIGHT + 0.5, spot.z] });
    lampRuns.push([from * 3, (lamp.triangles - from) * 3]);

    // The sleeve: bright at the foot, thin at the top.
    from = sleeve.triangles;
    const tube = new Sculpt();
    tube.cyl(0.22, 0.62, BEAM_HEIGHT, beamSides, '#ffffff', { p: [0, BEAM_HEIGHT / 2, 0] }, true);
    tube.fade((_x, h) => 0.22 + 0.78 * (1 - h / BEAM_HEIGHT) ** 2);
    matrix.makeTranslation(spot.x, top - 0.2, spot.z);
    sleeve.add(tube.build(), null, matrix);
    sleeveRuns.push([from * 3, (sleeve.triangles - from) * 3]);
  });

  const tint = new THREE.Color(color);
  const lampMaterial = glow(color, 1.9).clone();
  const sleeveMaterial = holo(color, 0.5).clone();
  sleeveMaterial.vertexColors = true;
  const popMaterial = holo(color, 0.7).clone();

  const make = (sculpt: Sculpt, material: THREE.Material, name: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(sculpt.build(), material);
    mesh.name = name;
    // They span the whole field, and must be drawn (empty) from the first frame on Mars.
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  };
  const solidMesh = make(solid, paintMaterial(), 'dune-samples');
  solidMesh.castShadow = detail >= 0.6;
  solidMesh.receiveShadow = true;
  const lampMesh = make(lamp, lampMaterial, 'dune-sample-lights');
  const sleeveMesh = make(sleeve, sleeveMaterial, 'dune-sample-beams');
  const meshes = [solidMesh, lampMesh, sleeveMesh];
  const index = (mesh: THREE.Mesh): THREE.BufferAttribute => mesh.geometry.getIndex() as THREE.BufferAttribute;
  const runs = [new Runs(index(solidMesh), solidRuns), new Runs(index(lampMesh), lampRuns), new Runs(index(sleeveMesh), sleeveRuns)];

  // The burst: a ring that spreads over the sand and a short column, one mesh moved to wherever it is needed.
  const burst = new Sculpt();
  burst.sector(0.82, 1, 0, Math.PI * 2, '#ffffff', 0.1);
  burst.cyl(0.5, 0.36, 2.6, beamSides, '#ffffff', { p: [0, 1.5, 0] }, true);
  const popGeometry = burst.build();
  const popMesh = new THREE.Mesh(popGeometry, popMaterial);
  popMesh.name = 'dune-sample-pop';
  popMesh.frustumCulled = false;
  popMesh.scale.setScalar(0.001);
  parent.add(popMesh);

  const shown = spots.map(() => false);
  let lit = 0;
  let warm = 0;
  let popLeft = 0;
  for (const run of runs) for (let i = 0; i < spots.length; i++) run.set(i, false);

  const refresh = (): void => {
    // Warm, and nothing to show: not drawn at all.
    const on = lit > 0 || warm < WARM_FRAMES;
    for (const mesh of meshes) mesh.visible = on;
    popMesh.visible = popLeft > 0 || warm < WARM_FRAMES;
  };

  return {
    setShown(i, on) {
      if (shown[i] === on) return;
      shown[i] = on;
      lit += on ? 1 : -1;
      for (const run of runs) run.set(i, on);
      refresh();
    },
    setAllShown(on) {
      for (let i = 0; i < spots.length; i++) this.setShown(i, on);
    },
    pop(i) {
      const spot = spots[i];
      popMesh.position.set(spot.x, grounds[i], spot.z);
      popLeft = POP_SECONDS;
      popMesh.scale.setScalar(still ? RING_RADIUS : 0.6);
      popMaterial.opacity = 0.7;
      refresh();
    },
    ground: (i) => grounds[i],
    update(dt, elapsed) {
      // Only frames in which Mars is drawn count: during a landing its ground may still be hidden.
      if (warm < WARM_FRAMES && ctx.worlds.shown === 'mars') {
        warm++;
        if (warm === WARM_FRAMES) refresh();
      }
      if (lit > 0) {
        // One slow breath for all of them: a uniform each, nothing per sample.
        const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(elapsed * 2.4);
        lampMaterial.color.copy(tint).multiplyScalar(1.7 + 0.5 * pulse);
        sleeveMaterial.opacity = 0.42 + 0.2 * pulse;
      }
      if (popLeft > 0) {
        popLeft = Math.max(0, popLeft - dt);
        const t = 1 - popLeft / POP_SECONDS;
        // With reduced motion the ring only fades where it lies.
        if (!still) popMesh.scale.set(0.6 + 2.6 * t, 1 + 1.4 * t, 0.6 + 2.6 * t);
        popMaterial.opacity = 0.7 * (1 - t) ** 2;
        if (popLeft === 0) {
          popMesh.scale.setScalar(0.001);
          refresh();
        }
      }
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.removeFromParent();
      }
      popGeometry.dispose();
      popMesh.removeFromParent();
      lampMaterial.dispose();
      sleeveMaterial.dispose();
      popMaterial.dispose();
    },
  };
}

/**
 * Sector batching: what keeps the open ground cheap on a map this size.
 *
 * The world is cut into a coarse grid. Everything static that the scatter puts down goes into
 * the batch of the sector it stands in, so a view only pays for the sectors inside its frustum:
 *
 *   solid   one merged, painted, shadow-casting mesh per sector (lamp posts, sign frames, boulders)
 *   light   one merged self-lit mesh per sector (lanterns, studs, sign bars)
 *   near    instanced small things (pebbles, pools of lamp light) that are only drawn while the
 *           camera is close to their sector: at a distance they are smaller than a pixel
 *
 * From the ground, a sector far across the map is not drawn at all (its lamps still show as
 * glints), and only the sectors round the camera go into the shadow pass. A camera high above
 * the outpost (the opening sweep, the map view) sees and shadows everything.
 *
 * A merged batch cannot lose one item, so the items that must come and go (a lamp post that
 * is knocked over) are added as pieces: a piece remembers which triangles of the batch are
 * its own and can take them out of the picture and put them back, without a rebuild.
 *
 * The grid lies round the centre it is given, so each world has its own set of sectors.
 *
 * On a ring (contract/ring.ts) the land across an end is the other end, drawn beside the
 * rover while it stands one length away: a sector is judged by its image nearest the camera
 * (`ringNear`), so no lamp, lit part or pool of light comes or goes in the frame of a carry.
 * Off a ring the distance is the one it always was.
 */
import * as THREE from 'three';
import { WORLDS } from '../../config';
import { ringNear } from '../../contract/ring';
import { paintMaterial } from '../props';
import { Bin, IndexRun, Mold, instanced } from './shared';

/**
 * Edge of a sector. Small enough that a ground-level view leaves most sectors outside its
 * frustum, large enough that the ones inside are still only a few draw calls.
 */
const CELL = 104;
/** From the ground, self-lit and solid batches are drawn out to these distances, and cast shadows within the last. */
const LIGHT_RANGE = 220;
const SOLID_RANGE = 330;
/**
 * Below the top tier both reach less far: four fifths on the medium tier, half on the low
 * one. What is given up is a few pixels of far roadside. MEASURED in the Moon's heaviest view
 * (from the garden's spawn, across the map): the low tier draws 14,500 triangles fewer than
 * at three quarters, which it had until the Moon outgrew its rows in src/contract/budget.ts.
 */
const TIER_REACH = { medium: 0.8, low: 0.5 } as const;
/** The reach at a detail level (QualitySettings.detail: 1 on the top tier, 0.7 on the medium, 0.35 on the low). */
const reachAt = (detail: number): number => (detail >= 0.9 ? 1 : detail >= 0.6 ? TIER_REACH.medium : TIER_REACH.low);
/** The sun's shadow box reaches about 80 m from a driving camera; tall things just outside still throw shadows into it. */
const SHADOW_RANGE = 115;
/** A camera above this height is looking at the whole map: nothing far is hidden from it. */
const HIGH_VIEW = 70;

/** A kind of small instanced thing that is only worth drawing from nearby. */
export interface NearKind {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Drawn while the camera is within this many metres of the sector's instances. */
  range: number;
  receive?: boolean;
  /** Share of the instances drawn at a detail level; add them in shuffled order so any share thins evenly. */
  share?(detail: number): number;
}

interface NearBatch {
  kind: NearKind;
  matrices: number[];
  tints: number[];
  /** Set by `build`. */
  mesh: THREE.InstancedMesh | null;
}

/** The index buffers a sector's batches were built into; what its pieces hide and show in. */
interface Built {
  solid: THREE.BufferAttribute | null;
  light: THREE.BufferAttribute | null;
}

interface Cell {
  solid: Mold;
  /** Self-lit parts: [always drawn, dropped on the low tier]. */
  lights: [Mold, Mold];
  near: NearBatch[];
  built: Built;
}

/**
 * One item inside a sector's batches (a lamp post, a sign) that can be taken out of the
 * picture and put back by itself. It costs nothing while it stands, and nothing about it
 * depends on the quality tier.
 */
export interface SectorPiece {
  readonly shown: boolean;
  /** May be called before `build` too: a piece hidden then is built hidden. */
  setShown(shown: boolean): void;
}

/** One instance of a near-only kind. */
export interface NearRef {
  /** Hide or show that one instance. For use after `build`. */
  setShown(shown: boolean): void;
}

interface Ranged {
  mesh: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  radius: number;
  range: number;
  /** Still drawn beyond `range` by a camera high above the map. */
  landmark: boolean;
  /** Casts shadows only within this distance (0: never casts). */
  shadow: number;
}

export interface Sectors {
  /** Material of the solid batches: what a part taken out of one should be drawn with. */
  readonly paint: THREE.Material;
  /** The painted, shadow-casting batch of the sector at (x, z). Add parts in world coordinates. */
  solid(x: number, z: number): Mold;
  /** The self-lit batch there. `optional` parts are left out on the low tier. */
  light(x: number, z: number, optional?: boolean): Mold;
  /**
   * Add an item that can be hidden and shown by itself. `build` is called at once with the
   * solid batch and the always-drawn self-lit batch of the sector at (x, z); whatever it adds
   * to the two is the piece.
   */
  piece(x: number, z: number, build: (solid: Mold, light: Mold) => void): SectorPiece;
  /** One instance of a near-only kind. `tint` multiplies the kind's own colours. */
  near(kind: NearKind, x: number, z: number, matrix: THREE.Matrix4, tint: THREE.Color): NearRef;
  /** Turn what was collected into meshes under `parent`. Call once, after the last add. */
  build(parent: THREE.Object3D): void;
  applyDetail(detail: number): void;
  /** Show, hide and shadow the batches by how far their sector is from the camera. */
  update(camera: THREE.Camera): void;
  dispose(): void;
}

export interface SectorOptions {
  /** Centre [x, z] of the ground the grid covers, and its radius. Default: the moon's. A `Ground` fits. */
  center?: readonly [number, number];
  radius?: number;
  /** Material of the solid batches. Default: the kit's paint. A tinted clone recolours a whole world's batches. */
  paint?: THREE.Material;
}

export function createSectors(detail: number, opts: SectorOptions = {}): Sectors {
  const [centerX, centerZ] = opts.center ?? WORLDS.moon.center;
  const span = Math.ceil(((opts.radius ?? WORLDS.moon.radius) * 2 + 16) / CELL);
  const edge = (span * CELL) / 2;
  const paint = opts.paint ?? paintMaterial();
  const bin = new Bin();
  const cells = new Map<number, Cell>();
  const ranged: Ranged[] = [];
  const lights: { geometry: THREE.BufferGeometry; always: number; all: number }[] = [];
  const nears: { mesh: THREE.InstancedMesh; kind: NearKind; total: number }[] = [];
  const lightMaterial = bin.own(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  let reach = reachAt(detail);

  const cellAt = (x: number, z: number): Cell => {
    const ix = Math.min(span - 1, Math.max(0, Math.floor((x - centerX + edge) / CELL)));
    const iz = Math.min(span - 1, Math.max(0, Math.floor((z - centerZ + edge) / CELL)));
    const key = iz * span + ix;
    let cell = cells.get(key);
    if (!cell) {
      cell = { solid: new Mold(), lights: [new Mold(), new Mold()], near: [], built: { solid: null, light: null } };
      cells.set(key, cell);
    }
    return cell;
  };

  /** Pieces hidden before the batches exist; `build` hides them. */
  let pending: (() => void)[] | null = [];

  const applyDetail = (level: number): void => {
    reach = reachAt(level);
    for (const light of lights) light.geometry.setDrawRange(0, level >= 0.6 ? light.all : light.always);
    for (const near of nears) near.mesh.count = Math.ceil(near.total * (near.kind.share?.(level) ?? 1));
  };

  return {
    paint,
    solid: (x, z) => cellAt(x, z).solid,
    light: (x, z, optional = false) => cellAt(x, z).lights[optional ? 1 : 0],
    piece(x, z, build) {
      const cell = cellAt(x, z);
      const { solid, built } = cell;
      const light = cell.lights[0];
      const solidStart = solid.mark;
      const lightStart = light.mark;
      build(solid, light);
      const solidCount = solid.mark - solidStart;
      const lightCount = light.mark - lightStart;
      // The always-drawn lights come first in the built geometry, so both runs keep their place.
      let solidRun: IndexRun | null = null;
      let lightRun: IndexRun | null = null;
      let shown = true;
      const apply = (): void => {
        if (!solidRun && built.solid && solidCount > 0) solidRun = new IndexRun(built.solid, solidStart, solidCount);
        if (!lightRun && built.light && lightCount > 0) lightRun = new IndexRun(built.light, lightStart, lightCount);
        solidRun?.setShown(shown);
        lightRun?.setShown(shown);
      };
      return {
        get shown() {
          return shown;
        },
        setShown(next) {
          if (next === shown) return;
          shown = next;
          if (pending) pending.push(apply);
          else apply();
        },
      };
    },
    near(kind, x, z, matrix, tint) {
      const cell = cellAt(x, z);
      let batch = cell.near.find((candidate) => candidate.kind === kind);
      if (!batch) {
        batch = { kind, matrices: [], tints: [], mesh: null };
        cell.near.push(batch);
      }
      const at = batch.tints.length / 3;
      for (let i = 0; i < 16; i++) batch.matrices.push(matrix.elements[i]);
      batch.tints.push(tint.r, tint.g, tint.b);
      const owner = batch;
      let stash: Float32Array | null = null;
      let shown = true;
      return {
        setShown(next) {
          const mesh = owner.mesh;
          if (next === shown || !mesh) return;
          shown = next;
          // A matrix of zeros: the instance is still in the batch, at any tier, but has no size.
          const matrices = mesh.instanceMatrix;
          const array = matrices.array as Float32Array;
          if (shown) {
            if (stash) array.set(stash, at * 16);
          } else {
            stash ??= array.slice(at * 16, at * 16 + 16);
            array.fill(0, at * 16, at * 16 + 16);
          }
          matrices.addUpdateRange(at * 16, 16);
          matrices.needsUpdate = true;
        },
      };
    },
    build(parent) {
      const color = new THREE.Color();
      const range = (mesh: THREE.Mesh, limit: number, landmark: boolean, shadow: number): void => {
        const sphere = mesh instanceof THREE.InstancedMesh ? mesh.boundingSphere : mesh.geometry.boundingSphere;
        if (sphere) ranged.push({ mesh, x: sphere.center.x, y: sphere.center.y, z: sphere.center.z, radius: sphere.radius, range: limit, landmark, shadow });
      };
      for (const cell of cells.values()) {
        if (!cell.solid.empty) {
          const geometry = bin.own(cell.solid.build());
          cell.built.solid = geometry.getIndex();
          const mesh = new THREE.Mesh(geometry, paint);
          mesh.name = 'scatter-solid';
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          parent.add(bin.hold(mesh));
          range(mesh, SOLID_RANGE, true, SHADOW_RANGE);
        }
        const [always, optional] = cell.lights;
        if (!always.empty || !optional.empty) {
          const mark = always.mark;
          const geometry = bin.own(always.append(optional).build());
          cell.built.light = geometry.getIndex();
          const mesh = new THREE.Mesh(geometry, lightMaterial);
          mesh.name = 'scatter-lights';
          parent.add(bin.hold(mesh));
          range(mesh, LIGHT_RANGE, true, 0);
          lights.push({ geometry, always: mark, all: always.mark });
        }
        for (const batch of cell.near) {
          const total = batch.tints.length / 3;
          const mesh = instanced(batch.kind.geometry, batch.kind.material, total, { receive: batch.kind.receive, name: batch.kind.name });
          mesh.instanceMatrix.array.set(batch.matrices);
          for (let i = 0; i < total; i++) mesh.setColorAt(i, color.fromArray(batch.tints, i * 3));
          mesh.computeBoundingSphere();
          range(mesh, batch.kind.range, false, 0);
          nears.push({ mesh, kind: batch.kind, total });
          parent.add(bin.hold(mesh));
          bin.own(mesh);
          batch.mesh = mesh;
          // The instances are in the mesh now; what the refs still hold on to should be small.
          batch.matrices = [];
          batch.tints = [];
        }
      }
      cells.clear();
      const hidden = pending ?? [];
      pending = null;
      for (const apply of hidden) apply();
      applyDetail(detail);
    },
    applyDetail,
    update(camera) {
      const p = camera.position;
      const high = p.y > HIGH_VIEW;
      for (let i = 0; i < ranged.length; i++) {
        const item = ranged[i];
        const distance = Math.hypot(p.x - item.x, p.y - item.y, p.z - ringNear(item.z, p.z)) - item.radius;
        item.mesh.visible = (high && item.landmark) || distance < (item.landmark ? item.range * reach : item.range);
        if (item.shadow > 0) item.mesh.castShadow = high || distance < item.shadow;
      }
    },
    dispose() {
      ranged.length = lights.length = nears.length = 0;
      bin.dispose();
    },
  };
}

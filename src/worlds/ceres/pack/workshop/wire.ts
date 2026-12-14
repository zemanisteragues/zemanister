/**
 * WIREFRAME: every triangle of the picture drawn as three lines, and everything that must be
 * made ahead so that throwing the lever links, builds and uploads nothing.
 *
 * WHAT IS FLAGGED. The PICTURE, not a group: one walk from the top scene into every visible
 * object but the sky's group and the workshop's own furniture. Every material found on a
 * mesh that has a `wireframe` flag, and is not one the furniture draws with (the KEPT set),
 * is flagged; back, unflagged. The whole picture and not this world's group alone, because
 * the kit's materials are shared objects: the world's paint also draws the ship on the pad,
 * the companion and broken pieces, which hang at the scene root. Each material keeps its own
 * vertex stage in lines: the bend, the lean, the plants' sway.
 *
 * WHAT A WIREFRAME COSTS IN THREE (0.187, read in its source), and what is done about each:
 *  - A PROGRAM. `flatShading` is part of a program's key and is false for a wireframe draw:
 *    every flat-shaded material (and every lit one on a geometry without normals) needs a
 *    variant of its program, one per KIND of mesh that draws with it (`kindOf` in
 *    src/render/prewarm.ts: instanced or not, instance colours, morphs, skinned, normals; and
 *    here one letter more for four-part vertex colours). A pair (material, kind) is ACQUIRED
 *    by flagging the material, compiling a stand-in as the scene draws it, and unflagging it
 *    again: three starts the link and the material keeps both programs from then on.
 *  - THE LINK. Acquired is not linked. The programs taken are asked `isReady()` (the warm-up
 *    waits on that, not on `compileAsync`'s promise, which resolves early once the flag is
 *    back), and then USED ONCE (`getUniforms()`: three reads a program's uniforms and
 *    attributes on first use, some dozens of synchronous queries).
 *  - THE INDEX. Six indices a triangle, built and uploaded inside the first wireframe draw of
 *    each geometry and kept by geometry whatever material drew it. So every geometry of the
 *    walk is drawn once ahead, as a plain mesh with a throwaway wireframe material, into a
 *    one-pixel target of the workshop's own, some thousands of triangles a step. The shadow
 *    map is left alone, the target is put back, and so are the renderer's four counts: a step
 *    runs ahead of the systems' updates, where the meters read the frame before.
 * What the frame of a throw then pays is one lookup a pair and one vertex array a geometry.
 *
 * WHILE IT IS ON the walk is repeated once a second for what has come into the picture since
 * (a cell built, a place that finished building). A newcomer's material is warmed first and
 * flagged after. A new KIND for a material that is already flagged links in its first frame:
 * none is expected near the yard, and it is counted (`late`).
 *
 * This module is the one account of the programs the workshop takes: the wireframe's
 * variants, the line program of the collider outlines, the throwaway's own, and whatever the
 * canvas needs that the post chain's buffer did not (the glow's lever: expected none).
 *
 * The sizes of its steps (WIRE in plan.ts) and the count of pairs it expects in Ceres's
 * picture (ten to sixteen) are reckoned, not driven: `stats` says what was found.
 *
 * RULES IT KEEPS. The set that was flagged is the set that is unflagged, at once, from any
 * event. Nothing of the kit's is disposed, recoloured or replaced. The walk fills sets that
 * are reused. IT LEANS ON THREE'S INTERNALS (a material keeping every program it acquired,
 * `isReady`, `getUniforms`, the index kept by geometry): if a later three changes one, a
 * throw links or builds in its own frame and the script's check of the throw fails loudly.
 */
import * as THREE from 'three';
import type { LeverId } from '../../../../contract/workshop';
import { compileAsDrawn, kindOf, standInObject, type Caster } from '../../../../render/prewarm';
import type { GameContext } from '../../../../types';
import { WIRE } from './plan';

/** The parts of the warm-up, in the order they must come. */
export type WarmStage = 'parts' | 'wire' | 'first use' | 'indices';
/** Whose part a piece of the warm-up is: the lever that waits for it (the seed dial's specimens wait for nobody). */
export type WarmOwner = LeverId | 'seed';
/** One piece of the warm-up: a few milliseconds at the most. `ready`: it cannot run before this says so (a link is awaited). */
export interface WarmTask {
  readonly stage: WarmStage;
  readonly owner: WarmOwner;
  ready?(): boolean;
  run(): void;
}

/** A program as three keeps it: what the warm-up asks of it (`isReady` is not in three's types). */
interface Linked {
  isReady(): boolean;
  getUniforms(): unknown;
}
interface Taken {
  readonly program: Linked;
  readonly owner: WarmOwner;
  linked: boolean;
  used: boolean;
}
/** A material of the picture, and what its lines still wait for. */
interface Known {
  readonly material: THREE.Material & { wireframe: boolean };
  /** The kinds of mesh it was seen on. */
  readonly kinds: Set<string>;
  /** Variants of it that are not acquired yet. */
  pending: number;
  /** The programs it gained for its lines. */
  readonly programs: Taken[];
  flagged: boolean;
}
type Bucket = 'variants' | 'own' | 'post';
type Programs = { programs?: Map<string, Linked> };

export interface WireStats {
  materials: number;
  flagged: number;
  kept: number;
  variants: number;
  geometries: number;
  indexSteps: number;
  late: number;
  throwMs: number;
  programsBefore: number;
  programsAfter: number;
}

export interface Wire {
  /** Pairs seen and not yet acquired; geometries seen whose index is not yet drawn. */
  readonly pairs: number;
  readonly geometries: number;
  /** Programs the warm-up added to the renderer's: the wireframe's variants, the workshop's own, what the canvas needed. */
  readonly added: Readonly<Record<Bucket, number>>;
  /** Walk the picture and note what is new in it: pairs to acquire, geometries to index. */
  collect(): void;
  /** Acquire the throwaway's own programs (and make what the index draws need). */
  acquireOwn(): void;
  /** Acquire the next pair's variant. Returns how many are left. */
  acquirePair(): number;
  /** Acquire the program a material of the workshop's own draws `sample` with (the collider outlines' line program). */
  acquire(material: THREE.Material, sample: THREE.Object3D, owner: WarmOwner): void;
  /** Compile `root` for the canvas, where the post chain's buffer is what the scene is drawn into: whatever that adds is taken for `owner`. */
  acquireCanvas(root: THREE.Object3D, owner: WarmOwner): void;
  /** Programs taken for `owner` that are not linked yet. */
  unlinked(owner: WarmOwner): number;
  /** Programs taken for `owner` that are linked and have not been used. */
  unused(owner: WarmOwner): number;
  /** Use one of them once. */
  use(owner: WarmOwner): void;
  /** Every program taken for `owner` is linked and has been used. */
  ready(owner: WarmOwner): boolean;
  /** Programs taken, of every owner, that are not linked yet. */
  readonly linking: number;
  /** Draw the next geometries' wireframe index. Returns how many geometries are left. */
  index(): number;
  set(on: boolean): void;
  /** Every frame. While on: what is warm is flagged, and once a second the picture is walked again. True when that walk found something to warm. */
  tick(dt: number): boolean;
  /** Unflag everything and forget what was warmed (a change of tier changes every program). The indices, which are kept by geometry, stay. */
  forget(): void;
  readonly stats: Readonly<WireStats>;
  dispose(): void;
}

/**
 * `furniture`: the workshop's own group, which is never walked. `kept`: every material it
 * draws with, never flagged.
 */
export function createWire(ctx: GameContext, furniture: THREE.Object3D, kept: ReadonlySet<THREE.Material>): Wire {
  const renderer = ctx.renderer;
  const stats: WireStats = { materials: 0, flagged: 0, kept: kept.size, variants: 0, geometries: 0, indexSteps: 0, late: 0, throwMs: 0, programsBefore: 0, programsAfter: 0 };
  const added: Record<Bucket, number> = { variants: 0, own: 0, post: 0 };

  const known = new Map<THREE.Material, Known>();
  const list: Known[] = [];
  /** Pairs to acquire, in the order they were seen. */
  const queue: { known: Known; sample: Caster }[] = [];
  const taken: Taken[] = [];
  const takenBy = new Map<Linked, Taken>();
  /** Geometries whose index is to be drawn, each with a mesh it was seen on. */
  const toIndex: { geometry: THREE.BufferGeometry; owner: THREE.Object3D }[] = [];
  const waiting = new Set<THREE.BufferGeometry>();
  const indexed = new WeakSet<THREE.BufferGeometry>();
  const stack: THREE.Object3D[] = [];
  const before = new Set<Linked>();

  let on = false;
  let passClock = 0;
  /** Materials known and not flagged. */
  let unflagged = 0;
  /** The update that last set flags, and whether the next one is still to measure from it. */
  let flaggedAt = 0;
  let measuring = false;
  let counted = false;

  /* What the index draws are made with: made by `acquireOwn`. */
  let target: THREE.WebGLRenderTarget | null = null;
  let stage: THREE.Scene | null = null;
  let lens: THREE.PerspectiveCamera | null = null;
  let throwaway: THREE.MeshBasicMaterial | null = null;
  let plain: THREE.BufferGeometry | null = null;
  let bare: THREE.BufferGeometry | null = null;
  const proxies: THREE.Mesh[] = [];

  const topScene = (): THREE.Object3D => {
    let top: THREE.Object3D = ctx.scene;
    while (top.parent) top = top.parent;
    return top;
  };
  const programCount = (): number => renderer.info.programs?.length ?? 0;
  const programsOf = (material: THREE.Material): Map<string, Linked> | undefined => (renderer.properties.get(material) as Programs).programs;

  function note(program: Linked, owner: WarmOwner): Taken {
    let entry = takenBy.get(program);
    if (!entry) {
      entry = { program, owner, linked: false, used: false };
      takenBy.set(program, entry);
      taken.push(entry);
    }
    return entry;
  }

  /** The programs counted before the first of this warm-up, and after the last so far. */
  function count(): void {
    if (!counted) {
      counted = true;
      stats.programsBefore = programCount();
    }
  }

  /**
   * Compile `sample` as the scene draws it with `material` (in lines, where `wire`) and take
   * the programs the material gained by it.
   */
  function compile(material: THREE.Material, sample: Caster, owner: WarmOwner, bucket: Bucket, wire: boolean, into?: Taken[]): void {
    count();
    before.clear();
    const held = programsOf(material);
    if (held) for (const program of held.values()) before.add(program);
    const programs = programCount();
    const flagged = material as THREE.Material & { wireframe: boolean };
    // No frame is drawn between the two flags: the material keeps both variants from here on.
    const flag = wire && flagged.wireframe !== true;
    if (flag) {
      flagged.wireframe = true;
      material.needsUpdate = true;
    }
    void compileAsDrawn(ctx, standInObject(sample, material));
    const gained = programsOf(material);
    if (gained) {
      for (const program of gained.values()) {
        if (before.has(program)) continue;
        const entry = note(program, owner);
        if (into && !into.includes(entry)) into.push(entry);
      }
    }
    added[bucket] += programCount() - programs;
    if (flag) {
      flagged.wireframe = false;
      material.needsUpdate = true;
    }
    stats.programsAfter = programCount();
  }

  /** What else three keys a program on that `kindOf` does not say: four-part vertex colours. */
  const keyOf = (mesh: Caster, material: THREE.Material): string => `${kindOf(mesh)}${material.vertexColors && mesh.geometry.attributes.color?.itemSize === 4 ? 'a' : ''}`;

  /** Does this pair draw its lines with another program than its triangles? Where `flatShading` is in its key. */
  function needsVariant(mesh: Caster, material: THREE.Material): boolean {
    const m = material as THREE.MeshStandardMaterial & { isMeshLambertMaterial?: boolean; isMeshPhongMaterial?: boolean; isMeshPhysicalMaterial?: boolean };
    if (m.flatShading === true) return true;
    if (mesh.geometry.attributes.normal) return false;
    return m.isMeshLambertMaterial === true || m.isMeshPhongMaterial === true || m.isMeshStandardMaterial === true || m.isMeshPhysicalMaterial === true;
  }

  function see(mesh: Caster, material: THREE.Material): boolean {
    if (!('wireframe' in material) || kept.has(material)) return false;
    let entry = known.get(material);
    if (!entry) {
      entry = { material: material as Known['material'], kinds: new Set(), pending: 0, programs: [], flagged: false };
      known.set(material, entry);
      list.push(entry);
      unflagged++;
      stats.materials = list.length;
    }
    const kind = keyOf(mesh, material);
    if (entry.kinds.has(kind)) return true;
    entry.kinds.add(kind);
    if (!needsVariant(mesh, material)) return true;
    stats.variants++;
    // Seen first with its material already in lines: its variant links in the frame it is drawn.
    if (entry.flagged) stats.late++;
    entry.pending++;
    queue.push({ known: entry, sample: mesh });
    return true;
  }

  function collect(): void {
    stack.length = 0;
    stack.push(topScene());
    while (stack.length > 0) {
      const object = stack.pop() as THREE.Object3D;
      // A world that is not shown and a place that is still building are hidden groups; the sky stays a sky; the furniture stays solid.
      if (!object.visible || object === furniture || object.name === 'sky') continue;
      const mesh = object as Caster;
      if (mesh.isMesh === true && mesh.geometry && mesh.material) {
        const material = mesh.material as THREE.Material | THREE.Material[];
        let lines = false;
        if (Array.isArray(material)) {
          for (let i = 0; i < material.length; i++) lines = see(mesh, material[i]) || lines;
        } else {
          lines = see(mesh, material);
        }
        const geometry = mesh.geometry;
        if (lines && !indexed.has(geometry) && !waiting.has(geometry) && geometry.attributes.position) {
          waiting.add(geometry);
          toIndex.push({ geometry, owner: mesh });
        }
      }
      const children = object.children;
      for (let i = 0; i < children.length; i++) stack.push(children[i]);
    }
  }

  const warm = (entry: Known): boolean => {
    if (entry.pending > 0) return false;
    for (let i = 0; i < entry.programs.length; i++) if (!entry.programs[i].used) return false;
    return true;
  };

  /** Flag every material that is warm and not yet in lines. */
  function flagWarm(): void {
    if (unflagged === 0) return;
    let any = false;
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      if (entry.flagged || !warm(entry)) continue;
      entry.material.wireframe = true;
      entry.material.needsUpdate = true;
      entry.flagged = true;
      unflagged--;
      stats.flagged++;
      any = true;
    }
    if (any) {
      flaggedAt = performance.now();
      measuring = true;
    }
  }

  function unflag(): void {
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      if (!entry.flagged) continue;
      entry.material.wireframe = false;
      entry.material.needsUpdate = true;
      entry.flagged = false;
      unflagged++;
    }
    stats.flagged = 0;
    measuring = false;
  }

  /** Is this object still in the picture's tree? */
  const attached = (object: THREE.Object3D, top: THREE.Object3D): boolean => {
    let node = object;
    while (node.parent) node = node.parent;
    return node === top;
  };

  const proxy = (index: number): THREE.Mesh => {
    let mesh = proxies[index];
    if (!mesh) {
      mesh = new THREE.Mesh(plain ?? undefined, throwaway ?? undefined);
      mesh.frustumCulled = false;
      proxies[index] = mesh;
      stage?.add(mesh);
    }
    return mesh;
  };

  /** Draw what the proxies hold into the one-pixel target, and leave no trace of it: not on the target of the frame, not in its shadows, not in its counts. */
  function draw(): void {
    if (!target || !stage || !lens) return;
    const info = renderer.info.render;
    const calls = info.calls;
    const triangles = info.triangles;
    const lines = info.lines;
    const points = info.points;
    const shadows = renderer.shadowMap;
    const auto = shadows.autoUpdate;
    const due = shadows.needsUpdate;
    shadows.autoUpdate = false;
    shadows.needsUpdate = false;
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(stage, lens);
    } catch (err) {
      console.warn('[zemanister] ceres:workshop: an index draw failed; that index is built when it is first drawn', err);
    } finally {
      renderer.setRenderTarget(previous);
      shadows.autoUpdate = auto;
      shadows.needsUpdate = due;
      info.calls = calls;
      info.triangles = triangles;
      info.lines = lines;
      info.points = points;
    }
  }

  return {
    get pairs() {
      return queue.length;
    },
    get geometries() {
      return toIndex.length;
    },
    added,
    collect,
    acquireOwn() {
      count();
      if (!target) {
        target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
        stage = new THREE.Scene();
        lens = new THREE.PerspectiveCamera();
        throwaway = new THREE.MeshBasicMaterial({ wireframe: true });
        // The two kinds of geometry there are to a program: with normals, and without.
        plain = new THREE.BufferGeometry();
        plain.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
        plain.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));
        bare = new THREE.BufferGeometry();
        bare.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      }
      if (!stage || !lens || !throwaway || !plain || !bare) return;
      proxy(0).geometry = plain;
      proxy(1).geometry = bare;
      for (let i = 0; i < proxies.length; i++) proxies[i].visible = i < 2;
      const programs = programCount();
      const previous = renderer.getRenderTarget();
      try {
        // Under the very conditions of an index draw: that target, that scene, no lights.
        renderer.setRenderTarget(target);
        renderer.compile(stage, lens);
      } catch (err) {
        console.warn('[zemanister] ceres:workshop: could not compile the index draws ahead of time', err);
      } finally {
        renderer.setRenderTarget(previous);
      }
      const gained = programsOf(throwaway);
      if (gained) for (const program of gained.values()) note(program, 'wire');
      added.own += programCount() - programs;
      proxy(1).geometry = plain;
      stats.programsAfter = programCount();
    },
    acquirePair() {
      const pair = queue.shift();
      if (!pair) return 0;
      compile(pair.known.material, pair.sample, 'wire', 'variants', true, pair.known.programs);
      pair.known.pending--;
      return queue.length;
    },
    acquire(material, sample, owner) {
      compile(material, sample as Caster, owner, 'own', false);
    },
    acquireCanvas(root, owner) {
      count();
      const top = topScene() as THREE.Scene;
      if (top.isScene !== true) return;
      const programs = programCount();
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(null);
        renderer.compile(root, ctx.camera, top);
      } catch (err) {
        console.warn('[zemanister] ceres:workshop: could not compile for the canvas ahead of time', err);
      } finally {
        renderer.setRenderTarget(previous);
      }
      const all = renderer.info.programs;
      if (all) for (let i = programs; i < all.length; i++) note(all[i] as unknown as Linked, owner);
      added.post += programCount() - programs;
      stats.programsAfter = programCount();
    },
    unlinked(owner) {
      let waitingFor = 0;
      for (let i = 0; i < taken.length; i++) {
        const entry = taken[i];
        if (entry.owner !== owner) continue;
        if (!entry.linked) entry.linked = entry.program.isReady();
        if (!entry.linked) waitingFor++;
      }
      return waitingFor;
    },
    unused(owner) {
      let left = 0;
      for (let i = 0; i < taken.length; i++) if (taken[i].owner === owner && taken[i].linked && !taken[i].used) left++;
      return left;
    },
    use(owner) {
      for (let i = 0; i < taken.length; i++) {
        const entry = taken[i];
        if (entry.owner !== owner || entry.used || !entry.linked) continue;
        try {
          entry.program.getUniforms();
        } catch (err) {
          console.warn('[zemanister] ceres:workshop: a program could not be used ahead of its first draw', err);
        }
        entry.used = true;
        return;
      }
    },
    ready(owner) {
      for (let i = 0; i < taken.length; i++) if (taken[i].owner === owner && !taken[i].used) return false;
      return true;
    },
    get linking() {
      let waitingFor = 0;
      for (let i = 0; i < taken.length; i++) {
        const entry = taken[i];
        if (!entry.linked) entry.linked = entry.program.isReady();
        if (!entry.linked) waitingFor++;
      }
      return waitingFor;
    },
    index() {
      if (!plain) {
        // Nothing to draw them with (`acquireOwn` has not run): each index is then built when it is first drawn.
        toIndex.length = 0;
        waiting.clear();
        return 0;
      }
      const top = topScene();
      let triangles = 0;
      let used = 0;
      while (toIndex.length > 0 && used < WIRE.indexMost) {
        const next = toIndex[toIndex.length - 1];
        const geometry = next.geometry;
        const index = geometry.getIndex();
        const size = (index ? index.count : (geometry.getAttribute('position')?.count ?? 0)) / 3;
        // A step holds some thousands of triangles; a larger geometry goes by itself.
        if (used > 0 && triangles + size > WIRE.indexStep) break;
        toIndex.pop();
        waiting.delete(geometry);
        // Gone since it was seen (a cell released, a mesh given another geometry): nothing to draw.
        if ((next.owner as THREE.Mesh).geometry !== geometry || !attached(next.owner, top)) continue;
        const mesh = proxy(used);
        mesh.geometry = geometry;
        mesh.visible = true;
        indexed.add(geometry);
        triangles += size;
        used++;
      }
      for (let i = used; i < proxies.length; i++) proxies[i].visible = false;
      if (used > 0) {
        draw();
        // The proxies let go of what they drew: a released cell's geometry must not be held here.
        for (let i = 0; i < used; i++) proxies[i].geometry = plain;
        stats.geometries += used;
        stats.indexSteps++;
      }
      return toIndex.length;
    },
    set(next) {
      if (next === on) return;
      on = next;
      passClock = 0;
      // Thrown, the flags are set by the next update (`tick`), which is where the frame of the throw is measured from. Back, at once.
      if (!on) unflag();
    },
    tick(dt) {
      if (measuring) {
        // The update after the one that set the flags: what lies between them is the frame of the throw.
        stats.throwMs = performance.now() - flaggedAt;
        measuring = false;
      }
      if (!on) return false;
      let found = false;
      passClock += dt;
      if (passClock >= WIRE.pass) {
        passClock = 0;
        const had = queue.length + toIndex.length;
        collect();
        found = queue.length + toIndex.length > had;
      }
      // A newcomer is warmed first (its pair, its link, its first use, its index) and flagged after.
      if (queue.length === 0 && toIndex.length === 0) flagWarm();
      return found;
    },
    forget() {
      unflag();
      known.clear();
      list.length = 0;
      queue.length = 0;
      taken.length = 0;
      takenBy.clear();
      toIndex.length = 0;
      waiting.clear();
      unflagged = 0;
      counted = false;
      added.variants = added.own = added.post = 0;
      stats.materials = stats.variants = stats.late = 0;
    },
    stats,
    dispose() {
      unflag();
      known.clear();
      list.length = 0;
      queue.length = 0;
      taken.length = 0;
      takenBy.clear();
      toIndex.length = 0;
      waiting.clear();
      for (const mesh of proxies) mesh.removeFromParent();
      proxies.length = 0;
      target?.dispose();
      throwaway?.dispose();
      plain?.dispose();
      bare?.dispose();
      target = null;
      stage = null;
      lens = null;
      throwaway = null;
      plain = bare = null;
      on = false;
    },
  };
}

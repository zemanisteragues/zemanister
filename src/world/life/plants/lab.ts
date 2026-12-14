/**
 * The plants' half of the life lab (?lifelab=1): the moon's plants, to look at, to measure and
 * to drive through.
 *
 * WHAT STANDS. The moon's pack plants the moon's own species ('moon:plants'). The lab plants
 * nothing over them: it reads that planting (`stats`, `audit`, `regrow`) and plants a layer
 * of its own only for what the pack does not: another world's species (`use('venus')`, which
 * then stand among the moon's). On a moon whose pack planted nothing (`?skip=moon:plants`) the
 * lab plants the moon's species itself, as it did before the pack did, and `dense` and `clear`
 * work on that planting.
 *
 *   ?plants=<world>      start with another world's species set (default moon)
 *   ?dense=<number>      scale every density of the lab's own planting (the budget test uses 3)
 *   ?lifestream=own      drive the lab's layers with its own cell loop instead of ctx.stream
 *   ?lifestream=core     use ctx.stream, whatever it does
 *
 * By default the lab's layers are handed to `ctx.stream`; if that has built no cell after a
 * second the lab takes them back and drives them itself, so the lab works whichever is in place.
 *
 * `window.__plantlab` is the handle for the console and the harness:
 *   use('venus')          plant another world's species on the moon; use('moon') goes back to the moon's own
 *   dense(3)              change the density of the lab's own planting
 *   orchard('venus')      stand that world's species in a row by the rover, full and simple shapes side by side; orchard(null) clears it
 *   stats()               what is drawn, what a cell costs, what the touch tests cost
 *   bench(60)             plan sixty cells across the moon and time each
 *   regrow()              stand every snapped plant up again
 *   visit('venus')        go to another world and read its plants: the ones its pack planted, or, on a
 *                         world whose pack planted none, its species planted by the lab; home() comes back
 */
import * as THREE from 'three';
import { NO_GROUND, ROCKET, STREAM, WORLDS, WORLD_IDS } from '../../../config';
import { distanceToRoad, roadPaths } from '../../roads';
import type { GameContext, StreamCell, StreamLayer, System, WorldId } from '../../../types';
import { makeFence, type Fence } from '../fence';
import { FULL, LIGHT, SIMPLE, shapeGeometry } from './archetypes';
import { WORLD_PLANTS } from './catalog';
import { createCellDriver, type CellDriver } from './driver';
import { plantLayers, type PlantLayers } from './layers';
import { plantMaterial, plantSetUniforms } from './material';
import { hash3, hashString } from './rand';
import type { PlantSpecies } from './species';
import { NEPTUNE_WIND } from './worlds/neptune';

const HOME: WorldId = 'moon';

/** Every system the game installed, by the name it was installed under (the game's debug handle). */
function installedSystems(): Record<string, System> {
  return (window as unknown as { __zemanister?: { systems: Record<string, System> } }).__zemanister?.systems ?? {};
}

/** The plants a world's pack installed ('<world>:plants'), or null: the lab reads them and never plants them a second time. */
function packPlants(world: WorldId): PlantLayers | null {
  const system = installedSystems()[`${world}:plants`] as Partial<PlantLayers> | undefined;
  return system && typeof system.forEach === 'function' && Array.isArray(system.layers) ? (system as PlantLayers) : null;
}

/** A pack has built this world: its water is poured and its ground is spoken for. */
function packed(world: WorldId): boolean {
  return Object.keys(installedSystems()).some((name) => name.startsWith(`${world}:`));
}

/**
 * Another world's species, made to grow on the moon: the rules that name that world's own
 * ground (its landforms, its beach, its lava) are dropped, the rest is kept.
 */
function transplant(species: PlantSpecies): PlantSpecies {
  if (!species.where) return { ...species, spots: undefined, where: { density: 1 } };
  const { density, clumps, margin, slope } = species.where;
  return { ...species, spots: undefined, where: { density, clumps, margin, slope } };
}

/** One species standing in the orchard: where its row is and how large its plants are. */
export interface OrchardRow {
  id: string;
  z: number;
  x0: number;
  x1: number;
  tall: number;
  wide: number;
}

export interface PlantLab extends System {
  /** The species set on show, and who drives the layers: the core's stream or the lab's own loop. */
  readonly set: WorldId;
  readonly mode: 'core' | 'own';
  /** The planting on show: the lab's own, or the moon's pack's (`planted` false). */
  readonly plants: PlantLayers;
  /** The planting on show is the lab's own. False: it is the pack's, read and left alone. */
  readonly planted: boolean;
  readonly fence: Fence;
  use(world: WorldId): void;
  dense(scale: number): void;
  /** Take every plant away (the picture without them, for comparison); `use` or `dense` plants again. */
  clear(): void;
  orchard(world: WorldId | null, at?: { x: number; z: number }): OrchardRow[] | null;
  stats(): Record<string, unknown>;
  bench(count?: number): Record<string, number>;
  /**
   * Check every standing plant of the planting on show (the visit's, if there is one) against
   * the world's data, measured afresh and exactly: none may stand on a zone's disc, a road,
   * the pad's apron, a bare strip or the settlement, beyond the radius, over a void, on lava
   * or in water. Returns how many were checked and how many broke each rule.
   */
  audit(): Record<string, number>;
  /** Every world's species with the triangles of its near and its far shape. */
  census(): { world: WorldId; id: string; kind: string; near: number; far: number; tall: number }[];
  regrow(): void;
  /** The lab's own cell loop, when it is the one driving. */
  readonly driver: CellDriver | null;
  /**
   * Go to another world (it must be loadable: `?bare=1` loads a world that has no pack as bare
   * ground) and plant its own species there, by its own rules, through `ctx.stream`. Where the
   * pack will add a sea or a lava lake, the lab pours a plain stand-in so the fence sees it.
   */
  visit(world: WorldId): Promise<boolean>;
  /** Back to the moon. */
  home(): void;
  /** The plants of the world being visited, if any. */
  readonly visiting: PlantLayers | null;
}

export function createPlantLab(ctx: GameContext): PlantLab {
  const fence = makeFence(ctx, HOME);
  const wanted = ctx.params.get('lifestream');
  const asked = ctx.params.get('plants');
  let set: WorldId = (WORLD_IDS as readonly string[]).includes(asked ?? '') ? (asked as WorldId) : HOME;
  let density = Number(ctx.params.get('dense')) > 0 ? Number(ctx.params.get('dense')) : 1;
  let mode: 'core' | 'own' = wanted === 'own' ? 'own' : 'core';

  let driver: CellDriver | null = null;
  let plants: PlantLayers;
  /** `plants` is a planting of the lab's own: registered, stepped and disposed of here. */
  let own = false;
  /** What the moon's pack planted, if it did. */
  const theirs = packPlants(HOME);
  let remove: (() => void)[] = [];
  /** Cells the layers were asked to build since they were registered. */
  let builds = 0;
  let waited = 0;

  const counted = (layer: StreamLayer): StreamLayer => ({
    ...layer,
    build(cell: StreamCell) {
      builds++;
      return layer.build(cell);
    },
  });

  function register(): void {
    builds = 0;
    waited = 0;
    if (mode === 'own') {
      driver ??= createCellDriver(ctx, HOME);
      const own = driver;
      remove = plants.layers.map((layer) => own.add(counted(layer)));
    } else {
      remove = plants.layers.map((layer) => ctx.stream.add(counted(layer)));
    }
  }

  function unregister(): void {
    for (const stop of remove) stop();
    remove = [];
  }

  const speciesOf = (world: WorldId): readonly PlantSpecies[] => (world === HOME ? WORLD_PLANTS[HOME] : WORLD_PLANTS[world].map(transplant));

  function plant(): void {
    // The moon's own species stand already where its pack planted them: a second layer of the
    // same would grow in the very same places.
    if (set === HOME && theirs) {
      plants = theirs;
      own = false;
      return;
    }
    plants = plantLayers(ctx, HOME, speciesOf(set), {
      fence,
      density,
      id: `lab:${set}:plants`,
      reach: () => (mode === 'own' && driver ? driver.reach : ctx.stream.stats().reach),
    });
    own = true;
    register();
  }

  function replant(): void {
    unregister();
    if (own) plants.dispose();
    plant();
  }

  /** Said once, where the lab is asked for what only a planting of its own can do. */
  const theirsNote = (asked: string): void =>
    console.info(`[zemanister] plantlab: the moon is planted by its pack; ${asked} works on a planting of the lab's own (use('<world>'), or load with ?skip=moon:plants)`);

  plant();
  if (!own && density !== 1) theirsNote('?dense');

  /* -------------------------------------------------------------- a visit */

  let visiting: { world: WorldId; plants: PlantLayers; own: boolean; remove: (() => void)[]; water: { remove(): void }[]; frame: number } | null = null;

  function leave(): void {
    if (!visiting) return;
    cancelAnimationFrame(visiting.frame);
    for (const stop of visiting.remove) stop();
    if (visiting.own) visiting.plants.dispose();
    for (const body of visiting.water) body.remove();
    visiting = null;
  }

  async function visit(world: WorldId): Promise<boolean> {
    leave();
    if (world === HOME) return true;
    if (!(await ctx.worlds.load(world))) return false;
    const def = WORLDS[world];
    const port = def.zones.find((zone) => zone.id === def.port) ?? def.zones[0];
    // What its pack planted is what there is to see: read, never planted again.
    const planted = packPlants(world);
    if (planted) {
      ctx.rover.teleport(port.spawn.x, port.spawn.z, port.spawn.heading);
      visiting = { world, plants: planted, own: false, remove: [], water: [], frame: 0 };
      return true;
    }
    const water: { remove(): void }[] = [];
    if (def.surface === 'field' && !packed(world)) {
      // What the pack will pour: the sea round an island, the lava in a bowl painted as lava.
      if (def.rim.kind === 'shore') water.push(ctx.water.add({ id: 'lab:sea', x: def.center[0], z: def.center[1], radius: def.recallRadius + 60, level: def.rim.level }));
      for (const form of def.landforms) {
        if (form.kind === 'bowl' && form.tint === 'lava') {
          water.push(ctx.water.add({ id: `lab:${form.id}`, x: form.center[0], z: form.center[1], radius: form.radius, level: -form.depth + 1.4, color: '#ff6a1c', swimmable: false, sound: 'none' }));
        }
      }
    }
    ctx.rover.teleport(port.spawn.x, port.spawn.z, port.spawn.heading);
    const there = plantLayers(ctx, world, WORLD_PLANTS[world], { fence: makeFence(ctx, world), density, wind: world === 'neptune' ? NEPTUNE_WIND : undefined });
    const remove = there.layers.map((layer) => ctx.stream.add(layer));
    // The lab is a system of the moon and rests while the rover is elsewhere: the visit steps itself.
    let last = performance.now();
    const step = (now: number): void => {
      if (!visiting) return;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (!ctx.state.paused) {
        there.update(dt, now / 1000);
        // An orchard stood here sways too: the lab itself rests while the rover is off the moon.
        if (!ctx.reducedMotion) orchardUniforms.uTime.value += dt;
      }
      visiting.frame = requestAnimationFrame(step);
    };
    visiting = { world, plants: there, own: true, remove, water, frame: requestAnimationFrame(step) };
    return true;
  }

  /* ----------------------------------------------------------- the orchard */

  const orchardRoot = new THREE.Group();
  orchardRoot.name = 'plants:orchard';
  orchardRoot.userData.selfCulled = true;
  ctx.worlds.root(HOME).add(orchardRoot);
  const orchardUniforms = plantSetUniforms();
  let orchardOwned: { dispose(): void }[] = [];

  function clearOrchard(): void {
    for (const child of [...orchardRoot.children]) child.removeFromParent();
    for (const item of orchardOwned) item.dispose();
    orchardOwned = [];
  }

  /**
   * Stand each species of a world three times in its near shape (smallest, middling, largest)
   * and once in its far shape, in rows running east from `at`: the first species at the back,
   * each next one a row nearer the viewer, who stands to the south.
   */
  function orchard(world: WorldId | null, at?: { x: number; z: number }): OrchardRow[] | null {
    clearOrchard();
    if (!world) return null;
    // By the rover, on whichever world it stands (a visit): only the shown world's group is drawn.
    ctx.worlds.root(ctx.worlds.current.id).add(orchardRoot);
    const rover = ctx.rover;
    const origin = at ?? { x: rover.position.x + 4, z: rover.position.z - 14 };
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const white = new THREE.Color('#ffffff');
    const rows: OrchardRow[] = [];
    let z = origin.z;
    for (const species of WORLD_PLANTS[world]) {
      const shape = species.shape;
      const salt = hashString(`${world}:${species.id}`);
      const material = plantMaterial(
        orchardUniforms,
        {
          height: shape.height,
          swayAmount: species.sway?.amount ?? shape.sway * 0.075 * Math.max(0.6, shape.height),
          swaySpeed: species.sway?.speed ?? shape.swaySpeed ?? Math.min(3.2, Math.max(0.8, 2.4 / Math.sqrt(Math.max(0.2, shape.height)))),
          swayBias: species.sway?.bias ?? shape.swayBias ?? 0.15,
          swayMix: species.sway?.mix ?? shape.swayMix ?? [1, 0.35, 0.1],
          fold: species.give === 'fold',
          head: shape.head ?? 0.7,
          glow: species.finish?.glow ?? 1,
          roughness: species.finish?.roughness ?? 0.85,
          metalness: species.finish?.metalness ?? 0,
        },
        ctx.reducedMotion,
      );
      orchardOwned.push(material);
      const sizes = [species.size[0], (species.size[0] + species.size[1]) / 2, species.size[1]];
      const wide = shape.spread * species.size[1];
      const gap = Math.max(1.2, wide * 2.3);
      const depth = Math.max(1.4, wide * 1.3 + 0.8);
      z += rows.length === 0 ? 0 : depth;
      const stand = (geometry: THREE.BufferGeometry, count: number, firstX: number, shrink: (n: number) => number): void => {
        geometry.setAttribute('aTouch', new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
        for (let n = 0; n < count; n++) {
          const x = firstX + n * gap;
          position.set(x, ctx.terrain.heightAt(x, z), z);
          // The front of a shape is -Z; the viewer stands to the south. Plants that point one way are shown side on.
          turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, typeof species.face === 'number' || species.face === 'wind' ? Math.PI / 2 : Math.PI);
          scale.setScalar(shrink(n));
          mesh.setMatrixAt(n, matrix.compose(position, turn, scale));
          const tint = species.tints ? new THREE.Color(species.tints[n % species.tints.length]) : white;
          mesh.setColorAt(n, tint);
        }
        mesh.frustumCulled = false;
        mesh.castShadow = ctx.quality.settings.shadows;
        mesh.receiveShadow = true;
        mesh.name = `orchard:${species.id}`;
        orchardRoot.add(mesh);
        orchardOwned.push(geometry);
      };
      const tall = shape.height * sizes[1];
      const near = (species.detail ?? (tall >= 1.6 ? 'full' : 'light')) === 'full' ? FULL : LIGHT;
      stand(shapeGeometry(shape, near, salt), 3, origin.x, (n) => sizes[n]);
      stand(shapeGeometry(shape, SIMPLE, salt), 1, origin.x + gap * 3.4, () => sizes[1]);
      rows.push({ id: species.id, z, x0: origin.x, x1: origin.x + gap * 3.4, tall: shape.height * species.size[1], wide });
      z += depth;
    }
    return rows;
  }

  /* ---------------------------------------------------------------- bench */

  /** Plan `count` cells spread over the moon, one after another, and time each. */
  function bench(count = 60): Record<string, number> {
    const def = WORLDS[HOME];
    const size = STREAM.cell;
    const span = Math.ceil(def.radius / size);
    const wide = span * 2 + 1;
    const times: number[] = [];
    let total = 0;
    let filled = 0;
    let standing = 0;
    // Planned on layers nobody else builds from: a cell built here and thrown away again must
    // not be one the stream holds.
    const bench = own ? plants : plantLayers(ctx, HOME, speciesOf(set), { fence, density, id: `lab:${set}:bench` });
    const before = bench.stats().standing;
    for (let n = 0; n < count; n++) {
      // A fixed walk over the whole grid, scattered: the same cells every run, each once before any comes twice.
      const index = (n * 37) % (wide * wide);
      const ix = (index % wide) - span;
      const iz = Math.floor(index / wide) - span;
      const cell: StreamCell = { world: HOME, ix, iz, x: def.center[0] + ix * size, z: def.center[1] + iz * size, size, seed: hash3(def.seed, ix, iz) };
      const started = performance.now();
      let chunk = bench.layers[0].build(cell);
      // The layers answer with a generator: run it to its end, as the lab's driver does.
      while (chunk && !('dispose' in chunk)) {
        const step = chunk.next();
        if (step.done) chunk = step.value;
      }
      times.push(performance.now() - started);
      if (chunk) {
        filled++;
        standing += bench.stats().standing - before;
        chunk.dispose();
      }
      total++;
    }
    if (bench !== plants) bench.dispose();
    times.sort((a, b) => a - b);
    const round = (value: number): number => Math.round(value * 1000) / 1000;
    return {
      cells: total,
      planted: filled,
      meanMs: round(times.reduce((sum, t) => sum + t, 0) / times.length),
      medianMs: round(times[Math.floor(times.length / 2)]),
      p95Ms: round(times[Math.floor(times.length * 0.95)]),
      worstMs: round(times[times.length - 1]),
      plantsPerCell: filled ? Math.round(standing / filled) : 0,
    };
  }

  const lab: PlantLab = {
    get set() {
      return set;
    },
    get mode() {
      return mode;
    },
    get plants() {
      return plants;
    },
    get planted() {
      return own;
    },
    fence,
    use(world) {
      set = world;
      replant();
    },
    dense(scale) {
      density = Math.max(0.01, scale);
      if (set === HOME && theirs) theirsNote('dense()');
      replant();
    },
    clear() {
      if (!own) {
        theirsNote('clear()');
        return;
      }
      const keep = density;
      // A planting so thin that nothing grows: every mesh stays, empty.
      density = 1e-9;
      replant();
      density = keep;
    },
    orchard,
    stats() {
      const info = ctx.renderer.info;
      const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return {
        set,
        mode,
        density,
        builds,
        plants: plants.stats(),
        fence: { tiles: fence.stats.tiles, worstMs: Math.round(fence.stats.worstMs * 1000) / 1000 },
        driver: driver ? driver.stats() : null,
        stream: ctx.stream.stats(),
        programs: info.programs?.length ?? 0,
        // Programs that are the plants' own: there should be exactly one per way the scene is drawn.
        plantPrograms: (info.programs ?? []).filter((program) => program.cacheKey.includes('zemanister-plant')).length,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        colliders: ctx.physics.world.colliders.len(),
        heapMB: heap ? Math.round(heap.usedJSHeapSize / 1e5) / 10 : null,
      };
    },
    bench,
    audit() {
      const set = visiting ? visiting.plants : plants;
      const def = WORLDS[set.world];
      const paths = roadPaths(set.world);
      const settlement = def.life.settlement;
      const out = { checked: 0, spots: 0, zone: 0, road: 0, apron: 0, strip: 0, settlement: 0, radius: 0, void: 0, lava: 0, water: 0, nearestZone: Infinity, nearestRoad: Infinity };
      set.forEach((species, x, y, z) => {
        // Plants stood by hand are the pack's word and are not fenced.
        const byHand = species.spots?.some((spot) => Math.abs(spot.x - x) < 0.01 && Math.abs(spot.z - z) < 0.01) === true;
        if (byHand) {
          out.spots++;
          return;
        }
        out.checked++;
        for (const zone of def.zones) {
          const gap = Math.hypot(x - zone.center[0], z - zone.center[1]) - zone.radius;
          if (gap < out.nearestZone) out.nearestZone = gap;
          if (gap < 0) out.zone++;
        }
        for (const path of paths) {
          const gap = distanceToRoad(path, x, z) - path.width / 2;
          if (gap < out.nearestRoad) out.nearestRoad = gap;
          if (gap < 0) out.road++;
        }
        if (Math.hypot(x - def.pad.x, z - def.pad.z) < ROCKET.apron) out.apron++;
        for (const strip of def.clear) {
          const abx = strip.to[0] - strip.from[0];
          const abz = strip.to[1] - strip.from[1];
          const lengthSq = abx * abx + abz * abz;
          const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - strip.from[0]) * abx + (z - strip.from[1]) * abz) / lengthSq)) : 0;
          if (Math.hypot(x - strip.from[0] - abx * t, z - strip.from[1] - abz * t) < strip.halfWidth) out.strip++;
        }
        if (settlement && Math.hypot(x - settlement.center[0], z - settlement.center[1]) < settlement.radius) out.settlement++;
        if (Math.hypot(x - def.center[0], z - def.center[1]) > def.radius) out.radius++;
        const kind = ctx.terrain.surfaceAt(x, z);
        if (kind === 'void' || !(ctx.terrain.heightAt(x, z) > NO_GROUND + 1)) out.void++;
        if (kind === 'lava') out.lava++;
        // Any liquid, lava included: `levelAt` answers only for water a thing can float in.
        const body = ctx.water.bodyAt(x, z);
        if (body && body.level > y + 0.02) out.water++;
      });
      out.nearestZone = Math.round(out.nearestZone * 100) / 100;
      out.nearestRoad = Math.round(out.nearestRoad * 100) / 100;
      return out;
    },
    census() {
      const out: { world: WorldId; id: string; kind: string; near: number; far: number; tall: number }[] = [];
      for (const world of WORLD_IDS) {
        for (const species of WORLD_PLANTS[world]) {
          const tall = species.shape.height * (species.size[0] + species.size[1]) * 0.5;
          const near = shapeGeometry(species.shape, (species.detail ?? (tall >= 1.6 ? 'full' : 'light')) === 'full' ? FULL : LIGHT, 1);
          const far = shapeGeometry(species.shape, SIMPLE, 1);
          out.push({
            world,
            id: species.id,
            kind: species.shape.kind,
            near: (near.getIndex()?.count ?? 0) / 3,
            far: (species.far ?? tall >= 1) ? (far.getIndex()?.count ?? 0) / 3 : 0,
            tall: Math.round(tall * 100) / 100,
          });
          near.dispose();
          far.dispose();
        }
      }
      return out;
    },
    regrow() {
      plants.regrow();
    },
    get driver() {
      return driver;
    },
    visit,
    home() {
      leave();
      const landing = WORLDS[HOME].zones[0];
      ctx.rover.teleport(landing.spawn.x, landing.spawn.z, landing.spawn.heading);
    },
    get visiting() {
      return visiting ? visiting.plants : null;
    },
    update(dt, elapsed) {
      // The pack's planting is stepped by the game, with the pack's other systems.
      if (own) {
        // The core's stream is still being written: if it has built nothing for us after a
        // second on the ground, the lab drives the layers itself.
        if (mode === 'core' && wanted !== 'core' && builds === 0 && ctx.state.started) {
          waited += dt;
          if (waited > 1) {
            unregister();
            mode = 'own';
            register();
          }
        }
        if (mode === 'own' && driver) driver.update();
        plants.update(dt, elapsed);
      }
      if (!ctx.reducedMotion) orchardUniforms.uTime.value += dt;
    },
    dispose() {
      leave();
      unregister();
      if (own) plants.dispose();
      driver?.dispose();
      clearOrchard();
      orchardRoot.removeFromParent();
      delete (window as unknown as { __plantlab?: PlantLab }).__plantlab;
    },
  };
  (window as unknown as { __plantlab?: PlantLab }).__plantlab = lab;
  return lab;
}

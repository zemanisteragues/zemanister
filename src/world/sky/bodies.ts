/**
 * Everything round that hangs in a sky: the bodies each world's own look lists (the Earth
 * over the moon, the moon over Earth, the two small moons of Mars, Pluto's big moon, and in
 * every sky the two neighbouring worlds …), and the worlds themselves as the flight sees
 * them from space.
 *
 * A neighbour is a world's `space` body hung up small. It is lit by the one sun of the sky it
 * hangs in, from where that sun stands: less than 90 degrees from the sun it turns its night
 * side to the visitor (a black disc in an airless sky, next to nothing in a day sky), so the
 * neighbours hang in the north-west and west, across the sky from the sun (`checkWorlds`
 * holds them there). One of the two stands left of north, where the rover faces when it
 * arrives, and low; the other further round, for whoever turns. Low is 15 degrees up on most
 * worlds: kept over whatever stands on the ground, and so just over the top of the resting
 * chase view, which looks 8 degrees down and on level ground ends 13 degrees up
 * (src/core/camera.ts: PITCH less FRAME_DROP of the field of view; 16.5 while the boost widens
 * the view, 20 on an upright phone, 11 on one held sideways). Such a body comes half into the
 * picture on boost, and wholly with the view tipped up a little. Each is a draw call only
 * while it can be in the picture (`cull`).
 *
 * Five families, one shader each, every one driven by data (`SkyBodyDef`): rock, gas (with
 * optional rings), hole, lump, wheel. So every world and all their moons cost five programs,
 * and a body of a family already on screen costs none. Two of the five are real meshes with a
 * geometry of their own, because their shape is their data: the lump (a speck) and the wheel
 * (a ring habitat, bodies/wheel.ts: open in the middle, stood by how far it is opened, or by
 * the bearing of its axis where its owner gives one: `SkyBody.axis`).
 *
 * UNDER A SKY THAT TURNS (shared.ts, SKY_TURN: over a world that spins) every body turns with
 * the stars, the worlds a trip has hung as much as the sky's own: a globe the flight puts on
 * the spot of one of the sky's bodies is then on that spot, turned or not, and the two are one
 * body to the eye while the looks blend. Each stands, is lit and is covered where the sky
 * STANDS; the turn comes last. The one that does not turn is the ring habitat itself: it is
 * what turns (see its file). While the sky is turned nothing is culled by the view (`cull`).
 */
import * as THREE from 'three';
import { HOME_WORLD, WORLDS, WORLD_IDS } from '../../config';
import type { GasBodyDef, SkyBody, SkyBodyDef, SkyFixtureDef, Vec3Like, WorldId } from '../../types';
import { BODY_VERTEX, bodyUniforms } from './bodies/common';
import { GAS_FRAGMENT, GAS_GLOW_REACH, GAS_TIP, configureGas, gasUniforms, orientGas } from './bodies/gas';
import { HOLE_FRAGMENT, HOLE_SWIRL, configureHole, holeUniforms, orientHole } from './bodies/hole';
import { LUMP_FRAGMENT, LUMP_VERTEX, configureLump, lumpGeometry, lumpUniforms } from './bodies/lump';
import { ROCK_FRAGMENT, ROCK_POLE, configureRock, rockUniforms } from './bodies/rock';
import { WHEEL_FRAGMENT, WHEEL_VERTEX, configureWheel, orientWheel, wheelGeometry, wheelReach, wheelUniforms } from './bodies/wheel';
import { SKY_DISTANCE, SKY_FADE_BLENDING, SKY_ORDER, SUN_DIRECTION, skyDirection } from './shared';

type Family = SkyBodyDef['family'];
/** The two families that are a real mesh: no square to fit, no face to roll, no horizon to sink into. */
const meshed = (family: Family): boolean => family === 'lump' || family === 'wheel';

/** Largest angular radius a body can be given, degrees: from the ground itself it would be 90. */
const MAX_RADIUS = 89;
/** Past this half-angle a body is drawn on the whole cube round the camera instead of one square. */
const MAX_SQUARE = THREE.MathUtils.degToRad(78);
/** How far past the limb a rocky body's air may glow, in radii (the shader's own reach). */
const ROCK_GLOW_REACH = 0.09;
/**
 * How many bodies a cloud layer parts for (the length of the cloud shader's array): as many
 * as the fullest sky under a cloud hangs up, which is Jupiter's (its four moons and its two
 * neighbours).
 */
export const CLEARINGS = 6;

interface Entry {
  readonly family: Family;
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  /** What it draws; null while it waits in the pool. */
  def: SkyBodyDef | null;
  /** Handed out by `add` and not yet disposed, or one of a world's own. */
  taken: boolean;
  /** Its owner wants it drawn. */
  wanted: boolean;
  /** The world whose sky it hangs in; null for a body handed out by `add`. */
  fixture: WorldId | null;
  /** How much of it shows, 0 … 1. */
  presence: number;
  /** The direction it was last placed at; zero until first placed. */
  readonly direction: THREE.Vector3;
  /** Its angular radius, degrees. */
  radius: number;
  /** Degrees its rings or disc are opened towards the viewer; a ring habitat's own plane. */
  open: number;
  /** A ring habitat's roll about the line of sight, degrees (a fixture's `roll`: a round body's is a turn of its mesh's face). */
  roll: number;
  /** A ring habitat's level axis as a compass bearing, degrees (`SkyBody.axis`: its owner knows how it really stands); NaN: none, it stands by `open` and `roll`. */
  axis: number;
  /** Radians a second about its own axis. */
  spin: number;
  daylight: number;
  /** A lump's shape (its seed and stretch) or a ring habitat's (its width): one waiting in the pool only serves the same shape again. */
  shape: string;
  /** Half the angle its picture reaches across, rings, disc and glow included, radians (pi: all round the camera). Set by `fit`. */
  extent: number;
}

export interface SkyBodies {
  readonly group: THREE.Group;
  /**
   * The discs of sky the two largest solid bodies on show cover (unit direction; `w` is the
   * cosine of the angular radius, or 2 for none), kept up to date: the stars go out behind them.
   */
  readonly covers: readonly [THREE.Vector4, THREE.Vector4];
  /**
   * Where the bodies of the sky on show hang (unit direction; `w` is the cosine of the angle
   * round each that a cloud layer keeps clear, or 2 for none), kept up to date: a layer that
   * never moves must not hide a moon for good.
   */
  readonly clearings: readonly THREE.Vector4[];
  /**
   * `clear` 0 … 1: how clearly worlds seen from space show (0 under a sky). `horizon`: the
   * colour a body low in the sky sinks into.
   */
  setLook(clear: number, horizon: THREE.Color): void;
  /** Show the bodies of `from`'s own sky at 1 - t and of `to`'s at t; every other world's are hidden. Null: space, which has none. */
  setFixtures(from: WorldId | null, to: WorldId | null, t: number): void;
  setDetail(detail: number): void;
  setTime(seconds: number): void;
  /**
   * Leave out of the frame what cannot be in the picture: every body that shows is one draw
   * call, in a sky that may hang six, and a view takes in a fifth of the sky. `forward` is the
   * way the camera looks (a unit vector), `halfAngle` the half-angle of a cone that holds its
   * whole picture with room to spare, radians. A body is kept while any of what it draws (its
   * `extent`) is inside that cone. Allocates nothing. (While the sky is turned the caller hands
   * in pi, which keeps them all: a body stands where the sky stands and is seen turned.)
   */
  cull(forward: THREE.Vector3, halfAngle: number): void;
  add(kind: WorldId | SkyBodyDef): SkyBody;
  /**
   * Build, without showing, what the sky needs for `world`: the bodies of its own sky and one
   * of its family for the flight. True if anything was built that is not compiled yet.
   */
  prepare(world: WorldId): boolean;
  /**
   * The black hole on show, if there is one: writes where it stands (xyz, a unit vector) and
   * its shadow's angular radius in radians (w) into `out`, and returns how much of it shows
   * (0: there is none). One seen from space comes before one that hangs in a world's own sky.
   */
  hole(out: THREE.Vector4): number;
  /**
   * DEBUG: what hangs in the sky on show (the bodies of a world's own sky, while that sky is
   * at least half of the blend), as its data hangs it: for a scripted browser to point a
   * camera at each. Also `group.userData.fixtures`. A new list at every call.
   */
  fixtures(): SkyFixtureInfo[];
  dispose(): void;
}

/** One body of the sky on show: the world it is (or its family and place in the list), and where it hangs, degrees. */
export interface SkyFixtureInfo {
  name: string;
  bearing: number;
  elevation: number;
  radius: number;
}

function shapeOf(def: SkyBodyDef): string {
  if (def.family === 'lump') return `${def.seed}:${def.stretch.join(',')}`;
  return def.family === 'wheel' ? String(def.width) : '';
}

function writeCover(cover: THREE.Vector4, entry: Entry | null): void {
  if (entry) cover.set(entry.direction.x, entry.direction.y, entry.direction.z, entry.material.uniforms.uCos.value as number);
  else cover.set(0, 0, 0, 2);
}

/** Stands in where the lump family must exist before anyone has asked for a lump. */
const ANY_LUMP: SkyBodyDef = { family: 'lump', color: '#808080', stretch: [1, 1, 1], spin: 0, seed: 1 };

export function createSkyBodies(): SkyBodies {
  const group = new THREE.Group();
  group.name = 'sky-bodies';

  const cube = new THREE.BoxGeometry(2, 2, 2);
  /** The geometries the meshed families keep for themselves: a lump's, a ring habitat's. */
  const ownGeometries: THREE.BufferGeometry[] = [];
  // Shared by every body: one write reaches all.
  const horizon = { value: new THREE.Color() };
  const detail = { value: 1 };

  const entries: Entry[] = [];
  const fixtures = new Map<WorldId, Entry[]>();
  const compiled = new Set<Family>();
  const covers: [THREE.Vector4, THREE.Vector4] = [new THREE.Vector4(0, 0, 0, 2), new THREE.Vector4(0, 0, 0, 2)];
  const clearings = Array.from({ length: CLEARINGS }, () => new THREE.Vector4(0, 0, 0, 2));
  let clear = 0;
  let time = 0;
  /** How much of each world's own sky shows. */
  const weights = Object.fromEntries(WORLD_IDS.map((id) => [id, 0])) as Record<WorldId, number>;

  const fragments: Record<Exclude<Family, 'lump' | 'wheel'>, string> = { rock: ROCK_FRAGMENT, gas: GAS_FRAGMENT, hole: HOLE_FRAGMENT };
  const names: Record<Family, string> = {
    rock: 'ZemanisterRockBody',
    gas: 'ZemanisterGasBody',
    hole: 'ZemanisterHoleBody',
    lump: 'ZemanisterLumpBody',
    wheel: 'ZemanisterWheelBody',
  };

  const createEntry = (family: Family, def: SkyBodyDef): Entry => {
    let material: THREE.ShaderMaterial;
    let mesh: THREE.Mesh;
    if (family === 'lump') {
      material = new THREE.ShaderMaterial({
        name: names.lump,
        vertexShader: LUMP_VERTEX,
        fragmentShader: LUMP_FRAGMENT,
        uniforms: lumpUniforms(),
        ...SKY_FADE_BLENDING,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      // A family whose shape is its data: a lump keeps its own geometry.
      const lump = def.family === 'lump' ? def : (ANY_LUMP as typeof ANY_LUMP & { family: 'lump' });
      const geometry = lumpGeometry(lump.seed, lump.stretch);
      ownGeometries.push(geometry);
      mesh = new THREE.Mesh(geometry, material);
    } else if (family === 'wheel') {
      material = new THREE.ShaderMaterial({
        name: names.wheel,
        vertexShader: WHEEL_VERTEX,
        fragmentShader: WHEEL_FRAGMENT,
        uniforms: wheelUniforms(),
        ...SKY_FADE_BLENDING,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      // The other: a ring habitat keeps a geometry of its own width. (It is only ever made from a ring's own data: the 1 is for the typing alone.)
      const geometry = wheelGeometry(def.family === 'wheel' ? def.width : 1);
      ownGeometries.push(geometry);
      mesh = new THREE.Mesh(geometry, material);
    } else {
      const own = family === 'rock' ? rockUniforms() : family === 'gas' ? gasUniforms() : holeUniforms();
      material = new THREE.ShaderMaterial({
        name: names[family],
        vertexShader: BODY_VERTEX,
        fragmentShader: fragments[family],
        uniforms: { ...bodyUniforms(horizon, detail), ...own },
        side: THREE.BackSide,
        ...SKY_FADE_BLENDING,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      mesh = new THREE.Mesh(cube, material);
    }
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = SKY_ORDER.world;
    const entry: Entry = {
      family,
      mesh,
      material,
      def: null,
      taken: false,
      wanted: false,
      fixture: null,
      presence: 0,
      direction: new THREE.Vector3(),
      radius: 1,
      open: 0,
      roll: 0,
      axis: NaN,
      spin: 0,
      daylight: 0,
      shape: shapeOf(def),
      extent: Math.PI,
    };
    group.add(mesh);
    entries.push(entry);
    return entry;
  };

  const turn = new THREE.Matrix4();
  const inverse = new THREE.Quaternion();
  const sunLocal = new THREE.Vector3();

  /** Whatever of a body moves by itself: its turn about its axis, the swirl of a disc. */
  const animate = (entry: Entry): void => {
    const uniforms = entry.material.uniforms;
    const def = entry.def;
    if (!def) return;
    if (def.family === 'rock') {
      // The surface is looked up in the body's own axes: the opposite turn brings a point of the view there.
      const matrix = uniforms.uTurn.value as THREE.Matrix3;
      if (entry.spin !== 0) matrix.setFromMatrix4(turn.makeRotationAxis(ROCK_POLE, -entry.spin * time));
      else matrix.identity();
      (uniforms.uSunBody.value as THREE.Vector3).copy(uniforms.uSunDirection.value as THREE.Vector3).applyMatrix3(matrix);
    } else if (def.family === 'gas') {
      orientGas(uniforms, def.axis ?? 0, def.rings ? entry.open : GAS_TIP, entry.spin * time);
    } else if (def.family === 'hole') {
      orientHole(uniforms, entry.open);
      uniforms.uSwirl.value = HOLE_SWIRL * time;
    } else if (def.family === 'wheel') {
      // Stood afresh from where it hangs and how far it is opened, or by its axis where one is given (nothing is kept): not before it has a place.
      if (entry.direction.lengthSq() > 0) orientWheel(entry.mesh, entry.direction, entry.open, entry.roll, time * entry.spin, entry.axis);
    } else {
      entry.mesh.rotation.y = 0.9 + time * entry.spin;
    }
  };

  /** Give an entry its data: colours, features, and what it starts with. */
  const configure = (entry: Entry, def: SkyBodyDef): void => {
    const uniforms = entry.material.uniforms;
    entry.def = def;
    entry.open = 0;
    entry.spin = 0;
    if (def.family === 'rock') {
      configureRock(uniforms, def);
      entry.spin = def.spin ?? 0;
    } else if (def.family === 'gas') {
      configureGas(uniforms, def);
      entry.open = def.rings?.open ?? 0;
      entry.spin = def.spin ?? 0;
    } else if (def.family === 'hole') {
      configureHole(uniforms, def);
      entry.open = def.open;
    } else if (def.family === 'wheel') {
      configureWheel(uniforms, def);
      entry.open = def.open;
      entry.spin = def.spin ?? 0;
    } else {
      configureLump(uniforms, def);
      entry.spin = def.spin;
      entry.mesh.rotation.set(0.5 + def.seed, 0.9, 0.3);
    }
    animate(entry);
  };

  /** A free body of a family, or a new one. A lump or a ring habitat waiting in the pool serves only the same shape again. */
  const acquire = (def: SkyBodyDef): Entry => {
    const shape = shapeOf(def);
    const free = entries.find((entry) => entry.family === def.family && !entry.taken && entry.shape === shape);
    const entry = free ?? createEntry(def.family, def);
    entry.taken = true;
    entry.direction.set(0, 0, 0);
    entry.roll = 0;
    entry.axis = NaN;
    entry.daylight = 0;
    entry.material.uniforms.uDaylight.value = 0;
    if (!meshed(entry.family)) entry.material.uniforms.uSink.value = 0;
    configure(entry, def);
    return entry;
  };

  const updateCovers = (): void => {
    let first: Entry | null = null;
    let second: Entry | null = null;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      // A lump is a speck, a ring habitat is open in the middle, and a body in a day sky lets the sky through its dark side.
      if (entry.presence <= 0 || meshed(entry.family) || entry.daylight > 0.5) continue;
      if (!first || entry.radius > first.radius) {
        second = first;
        first = entry;
      } else if (!second || entry.radius > second.radius) second = entry;
    }
    writeCover(covers[0], first);
    writeCover(covers[1], second);
    // The clouds part round the bodies of the sky that is mostly on show.
    let used = 0;
    for (let i = 0; i < entries.length && used < CLEARINGS; i++) {
      const entry = entries[i];
      if (!entry.fixture || entry.presence < 0.5) continue;
      const open = THREE.MathUtils.degToRad(entry.radius * 1.5 + 3.5);
      clearings[used++].set(entry.direction.x, entry.direction.y, entry.direction.z, Math.cos(open));
    }
    for (; used < CLEARINGS; used++) clearings[used].set(0, 0, 0, 2);
  };

  const refresh = (entry: Entry): void => {
    // Not before its owner has said where it hangs. And a ring habitat at the widest a body can be is not drawn: that size
    // is what an eye INSIDE the sphere that holds its floor circle is answered, where the mesh would be a ring as large
    // as the eye is far from its middle and not the ring, whose own land is all round the eye there (`place`).
    const placed = entry.taken && entry.wanted && entry.direction.lengthSq() > 0 && !(entry.family === 'wheel' && entry.radius >= MAX_RADIUS);
    const amount = entry.fixture ? weights[entry.fixture] : clear;
    entry.presence = placed ? amount : 0;
    entry.mesh.visible = entry.presence > 0.002;
    entry.material.uniforms.uShow.value = entry.presence;
  };
  const refreshAll = (): void => {
    for (let i = 0; i < entries.length; i++) refresh(entries[i]);
    updateCovers();
  };

  // The two small families exist from the start, so they are compiled with the rest of the sky
  // at boot: the Earth over the moon is a rock, and the first flight must not wait for either.
  createEntry('rock', WORLDS[HOME_WORLD].sky.space);
  createEntry('lump', ANY_LUMP);
  compiled.add('rock');
  compiled.add('lump');

  const aim = new THREE.Vector3();
  const back = new THREE.Vector3();
  const reference = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const swing = new THREE.Quaternion();

  /** The square (or the whole cube) a body is drawn on: wide enough for its rings, its disc, its glow. */
  const fit = (entry: Entry): void => {
    const def = entry.def;
    if (!def) return;
    if (def.family === 'lump') {
      // A lump has no square to fit; twice its radius covers the longest of its stretches.
      entry.extent = THREE.MathUtils.degToRad(entry.radius) * 2;
      return;
    }
    if (def.family === 'wheel') {
      // No square either. Its floor circle is the sine of its radius away from its middle (`place`), the corner of its hull a little more.
      const sine = Math.sin(THREE.MathUtils.degToRad(entry.radius)) * wheelReach(def.width);
      entry.extent = sine < 0.999 ? Math.asin(sine) : Math.PI;
      return;
    }
    let reach = 1;
    if (def.family === 'rock') reach = def.air?.glow ? 1 + ROCK_GLOW_REACH : 1;
    else if (def.family === 'gas') reach = Math.max(1 + GAS_GLOW_REACH, def.rings && def.rings.drawn !== false ? def.rings.outer : 0);
    // The far side of a hole's disc is bent into view a little beyond where the disc itself ends.
    else reach = def.outer * 1.25;
    // Air is a thin skin: from close by its glow must not swell with the globe.
    const thin = THREE.MathUtils.lerp(1, 0.3, THREE.MathUtils.smoothstep(entry.radius, 25, 60));
    entry.material.uniforms.uReach.value = (def.family === 'rock' ? ROCK_GLOW_REACH : GAS_GLOW_REACH) * thin;
    const sine = Math.sin(THREE.MathUtils.degToRad(entry.radius)) * reach;
    // A few pixels to spare for the smoothed edge.
    const half = sine < 0.999 ? Math.asin(sine) * 1.01 + 0.006 : Math.PI;
    entry.material.uniforms.uExtent.value = half < MAX_SQUARE ? Math.tan(half) : 0;
    entry.extent = half;
  };

  const place = (entry: Entry, direction: Vec3Like, angularRadiusDeg: number): void => {
    aim.set(direction.x, direction.y, direction.z);
    const length = aim.length();
    // A direction of no length, or a size that is not a number, says nothing: keep what it had.
    if (!(length > 1e-9) || !Number.isFinite(length) || !Number.isFinite(angularRadiusDeg)) return;
    aim.divideScalar(length);
    const mesh = entry.mesh;
    const first = entry.direction.lengthSq() === 0;
    /** It stood at the widest a body can be, where a ring habitat is not drawn (`refresh`). */
    const widest = entry.radius >= MAX_RADIUS;
    entry.radius = THREE.MathUtils.clamp(angularRadiusDeg, 0.01, MAX_RADIUS);
    const radius = THREE.MathUtils.degToRad(entry.radius);
    const uniforms = entry.material.uniforms;

    if (entry.family === 'lump') {
      // A real mesh, far enough out that only its angular size matters.
      mesh.position.copy(aim).multiplyScalar(SKY_DISTANCE);
      mesh.scale.setScalar(SKY_DISTANCE * Math.tan(radius));
      entry.direction.copy(aim);
      // How much of the sky it takes, so that the view can leave it out (`cull`). Reckoned, not driven: nobody has yet turned away from a lump and back.
      fit(entry);
      if (first) refresh(entry);
      updateCovers();
      return;
    }
    if (entry.family === 'wheel') {
      // A real mesh too, and not a speck: its radius is that of the sphere that holds its floor
      // circle (the sine, not the tangent), which makes it the true picture of a ring that far
      // off at any size short of the widest. At the widest the eye is inside that sphere and no
      // size is the ring's picture: it is not drawn there, so `refresh` is asked again whenever
      // it comes to that size or leaves it (and at no other time: it would undo the view's cull).
      // Where it hangs is also how it stands and how much of the sky it takes.
      mesh.position.copy(aim).multiplyScalar(SKY_DISTANCE);
      mesh.scale.setScalar(SKY_DISTANCE * Math.sin(radius));
      entry.direction.copy(aim);
      fit(entry);
      animate(entry);
      if (first || widest !== entry.radius >= MAX_RADIUS) refresh(entry);
      updateCovers();
      return;
    }

    if (first) {
      // First placed: the face turned to the camera stands upright. Straight above or below,
      // "up" on the disc is north.
      if (Math.abs(aim.y) > 0.8) reference.set(0, 0, -1);
      else reference.set(0, 1, 0);
      // Local +Z looks back at the camera, +X is to its right, +Y up.
      back.copy(aim).negate();
      right.crossVectors(aim, reference).normalize();
      up.crossVectors(back, right);
      basis.makeBasis(right, up, back);
      mesh.quaternion.setFromRotationMatrix(basis);
    } else {
      // Moved: carry the same face along by the shortest turn, so it neither spins nor flips.
      swing.setFromUnitVectors(entry.direction, aim);
      mesh.quaternion.premultiply(swing).normalize();
    }
    entry.direction.copy(aim);

    const sine = Math.sin(radius);
    uniforms.uSin.value = sine;
    uniforms.uCos.value = Math.cos(radius);
    // Height above the surface in radii: what one pixel's angle spans on the ground straight below.
    uniforms.uNear.value = 1 / sine - 1;
    // A far disc keeps one facet size all over; close up, the ground towards the limb is far coarser per pixel.
    uniforms.uSpread.value = THREE.MathUtils.lerp(1, 64, THREE.MathUtils.smoothstep(entry.radius, 25, 50));
    inverse.copy(mesh.quaternion).invert();
    (uniforms.uSunDirection.value as THREE.Vector3).copy(sunLocal.copy(SUN_DIRECTION).applyQuaternion(inverse));
    fit(entry);
    animate(entry);
    // It was held back until it had a place.
    if (first) refresh(entry);
    updateCovers();
  };

  const release = (entry: Entry): void => {
    entry.taken = false;
    entry.wanted = false;
    entry.def = null;
    entry.direction.set(0, 0, 0);
    refresh(entry);
    updateCovers();
  };

  const bodyOf = (kind: WorldId | SkyBodyDef): SkyBodyDef => (typeof kind === 'string' ? WORLDS[kind].sky.space : kind);

  /** The bodies of a world's own sky, hung where its look says; built the first time they are asked for. */
  const fixturesOf = (world: WorldId): Entry[] => {
    let list = fixtures.get(world);
    if (list) return list;
    list = [];
    fixtures.set(world, list);
    const defs: readonly SkyFixtureDef[] = WORLDS[world].sky.bodies ?? [];
    defs.forEach((fixture, index) => {
      const entry = acquire(bodyOf(fixture.body));
      entry.fixture = world;
      entry.wanted = true;
      entry.mesh.name = `sky-fixture:${world}:${index}`;
      entry.mesh.renderOrder = SKY_ORDER.fixture + index;
      entry.daylight = fixture.daylight ?? 0;
      entry.material.uniforms.uDaylight.value = entry.daylight;
      if (!meshed(entry.family)) entry.material.uniforms.uSink.value = fixture.sink ?? 0;
      // A ring habitat's roll is part of how it is stood (bodies/wheel.ts); a round body's is a turn of its face, below.
      if (entry.family === 'wheel') entry.roll = fixture.roll ?? 0;
      place(entry, skyDirection(fixture.bearing, fixture.elevation), fixture.radius);
      if (fixture.roll && !meshed(entry.family)) {
        entry.mesh.rotateZ(THREE.MathUtils.degToRad(fixture.roll));
        // The sun is kept in the body's own axes, which have just turned.
        place(entry, entry.direction, fixture.radius);
      }
      list!.push(entry);
    });
    return list;
  };

  const shown = (): SkyFixtureInfo[] => {
    const list: SkyFixtureInfo[] = [];
    for (const [world, hung] of fixtures) {
      if (weights[world] < 0.5) continue;
      const defs: readonly SkyFixtureDef[] = WORLDS[world].sky.bodies ?? [];
      for (let index = 0; index < hung.length; index++) {
        const { body, bearing, elevation, radius } = defs[index];
        list.push({ name: typeof body === 'string' ? body : `${body.family}:${index}`, bearing, elevation, radius });
      }
    }
    return list;
  };
  // DEBUG: read by a test through the scene, which the sky's own system object does not offer:
  // `__zemanister.ctx.scene.getObjectByName('sky-bodies').userData.fixtures`. Not enumerable: a
  // copy or a dump of the group's userData never meets it.
  Object.defineProperty(group.userData, 'fixtures', { get: shown });

  return {
    group,
    covers,
    clearings,
    setLook(clearAmount, horizonColor) {
      horizon.value.copy(horizonColor);
      // Worlds resolve out of the sky early in a blend, so few stars are ever seen through them.
      const next = THREE.MathUtils.smoothstep(clearAmount, 0, 0.6);
      if (next === clear) return;
      clear = next;
      refreshAll();
    },
    setFixtures(from, to, t) {
      for (let i = 0; i < WORLD_IDS.length; i++) weights[WORLD_IDS[i]] = 0;
      if (from) weights[from] = from === to ? 1 : 1 - t;
      if (to && to !== from) weights[to] = t;
      // First sight of a sky nobody prepared: its bodies are built here, and compile as they are drawn.
      if (from && weights[from] > 0) fixturesOf(from);
      if (to && weights[to] > 0) fixturesOf(to);
      refreshAll();
    },
    setDetail(value) {
      detail.value = value;
    },
    cull(forward, halfAngle) {
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        // What `refresh` has hidden stays hidden: it is not on show at all.
        if (entry.presence <= 0.002) continue;
        const limit = halfAngle + entry.extent;
        entry.mesh.visible = limit >= Math.PI || forward.dot(entry.direction) > Math.cos(limit);
      }
    },
    setTime(seconds) {
      time = seconds;
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (entry.presence > 0 && (entry.spin !== 0 || entry.family === 'hole')) animate(entry);
      }
    },
    add(kind) {
      const entry = acquire(bodyOf(kind));
      entry.fixture = null;
      entry.wanted = true;
      entry.mesh.name = `sky-world:${typeof kind === 'string' ? kind : kind.family}`;
      entry.mesh.renderOrder = SKY_ORDER.world;
      refresh(entry);
      let alive = true;
      return {
        object: entry.mesh,
        set(direction, angularRadiusDeg) {
          if (alive) place(entry, direction, angularRadiusDeg);
        },
        get open() {
          return alive ? entry.open : 0;
        },
        set open(value: number) {
          const def = entry.def;
          // Only rings, a hole's disc and a ring habitat open; on anything else the number means nothing.
          if (!alive || !def || !Number.isFinite(value)) return;
          if (!(def.family === 'hole' || def.family === 'wheel' || (def.family === 'gas' && (def as GasBodyDef).rings))) return;
          entry.open = THREE.MathUtils.clamp(value, 0, 90);
          animate(entry);
        },
        get axis() {
          return alive ? entry.axis : NaN;
        },
        set axis(value: number) {
          // Only a ring habitat has an axis to be told; anything that is not a number means none.
          if (!alive || entry.family !== 'wheel') return;
          entry.axis = Number.isFinite(value) ? value : NaN;
          animate(entry);
        },
        get visible() {
          return alive && entry.wanted;
        },
        set visible(value: boolean) {
          if (!alive) return;
          entry.wanted = value;
          refresh(entry);
          updateCovers();
        },
        dispose() {
          if (!alive) return;
          alive = false;
          release(entry);
        },
      };
    },
    prepare(world) {
      const needed = new Set<Family>();
      for (const entry of fixturesOf(world)) needed.add(entry.family);
      const space = WORLDS[world].sky.space;
      needed.add(space.family);
      // One of the world's own family (and, for a ring habitat, of its own shape) waits in the pool, so the flight's body is compiled too.
      const shape = shapeOf(space);
      if (space.family !== 'lump' && !entries.some((entry) => entry.family === space.family && !entry.fixture && entry.shape === shape)) {
        createEntry(space.family, space);
      }
      let fresh = false;
      for (const family of needed) {
        if (compiled.has(family)) continue;
        compiled.add(family);
        fresh = true;
      }
      return fresh;
    },
    hole(out) {
      // The hole a flight is bound for comes before the small one that hangs in Pluto's sky:
      // leaving Pluto for the hole, the stars bend round the one ahead as soon as it shows.
      let found: Entry | null = null;
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (entry.family !== 'hole' || entry.presence <= 0) continue;
        if (!found || !entry.fixture) found = entry;
        if (!entry.fixture) break;
      }
      if (!found) return 0;
      out.set(found.direction.x, found.direction.y, found.direction.z, THREE.MathUtils.degToRad(found.radius));
      return found.presence;
    },
    fixtures: shown,
    dispose() {
      cube.dispose();
      for (const geometry of ownGeometries) geometry.dispose();
      for (const entry of entries) entry.material.dispose();
    },
  };
}

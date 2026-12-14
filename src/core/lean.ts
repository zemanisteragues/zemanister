/**
 * The lean of the picture, worked out once a frame: whether the world on show leans, towards
 * what and how strongly, and the twelve numbers the shaders lean it by (src/render/bend.ts,
 * slots 2 to 4). What the lean is and how far it goes is written down in src/contract/lean.ts.
 *
 * WHY THE CORE OWNS IT. A world's systems are updated only while their world is shown. A pack
 * that wrote the uniform itself could never take its lean away again: the visitor flies off,
 * the pack's `update` stops, and the next world is drawn leaning towards a hole that is not
 * there. So a pack only ASKS (`claimLean`), and this system, which has its turn on every
 * frame whatever is shown, writes zeros unless the world in the picture has a claim.
 *
 * It runs after the rover and the camera, whose frame it reads, and after the edge system
 * (src/core/edge.ts), which owns the first eight floats of the same array. Where the bend
 * could not be put into three's shaders the edge system fills the whole array with zeros;
 * this one follows with zeros of its own, and nothing leans.
 *
 * THE STRENGTH is eased (LEAN.rise up, LEAN.fall down): a lean that comes or goes while the
 * visitor is looking is seen to come and go. It is CUT, taken as the claim gives it there and
 * then, wherever the picture is cut anyway: when the rover is put somewhere ('rover:teleport',
 * 'rover:respawn'), on 'world:change', when another world comes into the picture, when the
 * claim says so (`LeanClaim.cut`), and always with reduced motion. A world's systems have
 * their turn before this one, so a cut asked for in a pack's `update` or `fixedUpdate` is in
 * the very next picture: a pack whose rover has left its decks for somewhere of the pack's
 * own (a fall, a room far off) answers 0 and cuts, and nothing leans where the rover is put,
 * not for one frame. Paused, and in photo mode, the lean is frozen as it stands.
 *
 * WHAT IS IN VIEW. three leaves a thing out of the picture when its bounding sphere is out of
 * view, and the sphere is where the thing STANDS. What leans is DRAWN aside of that: the
 * rocket's nose by 7.4 m at a crest of the surge, the ring of light on the Watchers' gnomon,
 * which is 3 m across, by 3.5 m, the hand of a clock at the Safe Line, 1.3 m long, by 2.5 m.
 * Judged by where it stands, such a thing goes out at the edge of the screen while it is
 * still in the picture, and the smaller it is the surer. So for as long as this system is
 * there, three's one test of a sphere against a view (`Frustum.intersectsSphere`, which its
 * tests of a mesh, of a batch of instances and of a sprite all come down to) takes every
 * sphere larger by `leanReach` (src/contract/lean.ts): the most that anything inside it is
 * drawn outside it. That is every thing of every place, the kit's and the packs' alike, with
 * nothing asked of whoever built it; and the far-cull, which judges a thing by its size, still
 * sees each the size it is. While nothing leans the test is three's own, to the letter. The
 * shadow pass asks the same test and is the more generous for it; so are the tests the game
 * makes itself (core/breakables.ts: could the camera see a broken thing being put back?),
 * which is right, since it is the leaning picture the camera sees. This leans on three's
 * internals: `widenView` checks that a mesh and a sprite still come through that one test,
 * and says so, changing nothing, if they ever do not.
 */
import * as THREE from 'three';
import { LEAN, leanAt, leanReach, type LeanState } from '../contract/lean';
import { BEND, bendReady } from '../render/bend';
import type { GameContext, System, WorldId } from '../types';

/** What a world's pack says about its lean. Read every frame while its world is shown. */
export interface LeanSource {
  /** The axis everything leans towards, scene x and z. */
  readonly x: number;
  readonly z: number;
  /** Nothing within this many metres of the axis leans. */
  readonly inner: number;
  /** Only what stands above this height leans, metres. */
  readonly floor: number;
  /** How much of the lean is wanted now, 0 … 1. Asked once a frame while the world is shown, and when the rover is put somewhere. Must not throw or allocate. */
  strength(): number;
}

export interface LeanClaim {
  /** The world leans no more (the pack is going away). */
  release(): void;
  /** Take the strength as `strength()` gives it on the next frame, without easing (the picture is cut there anyway). */
  cut(): void;
}

/** Who has asked, by world. Module state, like `lean`: a pack claims before or after the system is built. */
const sources = new Map<WorldId, LeanSource>();
/** The next measure takes the strength as it is asked for, without easing. */
let cutDue = true;

/** The one state: what the shaders were last given. Read-only for everyone but this module. */
export const lean: LeanState & { strength: number; world: WorldId | null } = {
  x: 0,
  z: 0,
  inner: 0,
  gain: 0,
  roverX: 0,
  roverY: 1e6,
  roverZ: 0,
  floor: 0,
  phase: 0,
  depth: 0,
  swell: 0,
  strength: 0,
  world: null,
};

/** A world's picture leans as `source` says, for as long as that world is shown. One claim a world; a later one replaces it. */
export function claimLean(world: WorldId, source: LeanSource): LeanClaim {
  sources.set(world, source);
  cutDue = true;
  return {
    release() {
      if (sources.get(world) === source) sources.delete(world);
    },
    cut() {
      // A claim that was released or replaced has no say any more.
      if (sources.get(world) === source) cutDue = true;
    },
  };
}

export interface LeanSystem extends System {
  readonly debug: {
    readonly state: Readonly<LeanState>;
    /** The eased strength in force, 0 … 1, and the world it is in force on (null: nothing leans). */
    readonly strength: number;
    readonly world: WorldId | null;
    /** The uniform's array itself (render/bend.ts `BEND`). */
    readonly uniform: Float32Array;
    /** `leanAt` with the state in force. Allocates: for checks. */
    at(x: number, y: number, z: number): { x: number; z: number };
    /** `leanReach` with the state in force: what the test of a view adds to a sphere of `radius` round (x, y, z). */
    reach(x: number, y: number, z: number, radius: number): number;
    /** three's test of a sphere against a view is this system's (false: three is not shaped as expected, and what leans is judged by where it stands). */
    readonly widened: boolean;
    /** `claimLean`, for a check on any world. */
    claim(world: WorldId, source: LeanSource): LeanClaim;
  };
}

const TAU = Math.PI * 2;

type SphereTest = (this: THREE.Frustum, sphere: THREE.Sphere) => boolean;
/** three's own test of a sphere against a view, while this module's stands in its place. null: three's is where it was. */
let plainTest: SphereTest | null = null;

/**
 * Put the lean into three's test of a sphere against a view (see the head of this file): a
 * sphere is taken larger by what the picture leans it, and as it is where nothing leans.
 * Changes nothing, and says so, if three's tests of a mesh and of a sprite no longer come
 * through that one test. Allocates nothing once it stands: it is asked for every thing in the
 * picture, every frame.
 */
function widenView(): void {
  if (plainTest !== null) return;
  const proto = THREE.Frustum.prototype;
  const plain: SphereTest = proto.intersectsSphere;
  // Ask as the renderer asks, with a test that only counts: a mesh by its geometry's sphere, a sprite by its own.
  let through = 0;
  const geometry = new THREE.BufferGeometry();
  geometry.boundingSphere = new THREE.Sphere();
  try {
    proto.intersectsSphere = () => {
      through++;
      return true;
    };
    const view = new THREE.Frustum();
    new THREE.Mesh(geometry).intersectsFrustum(view);
    new THREE.Sprite().intersectsFrustum(view);
  } catch {
    through = 0;
  } finally {
    proto.intersectsSphere = plain;
  }
  if (through !== 2) {
    console.error('[zemanister] the lean was not put into the test of what is in view: three is not shaped as expected, and what leans may go out at the edge of the screen');
    return;
  }
  proto.intersectsSphere = function (this: THREE.Frustum, sphere: THREE.Sphere): boolean {
    const center = sphere.center;
    const more = leanReach(lean, center.x, center.y, center.z, sphere.radius);
    if (more <= 0) return plain.call(this, sphere);
    // three's own test with the sphere that much larger. (The sphere is the caller's: it is left as it is.)
    const outside = -(sphere.radius + more);
    const planes = this.planes;
    for (let i = 0; i < 6; i++) {
      if (planes[i].distanceToPoint(center) < outside) return false;
    }
    return true;
  };
  plainTest = plain;
}

/** three's test is three's own again. */
function narrowView(): void {
  if (plainTest === null) return;
  THREE.Frustum.prototype.intersectsSphere = plainTest;
  plainTest = null;
}

/** Nothing leans: the uniform's twelve floats and the state, as they are before the first claim. */
function rest(): void {
  BEND.fill(0, 8, 20);
  lean.x = 0;
  lean.z = 0;
  lean.inner = 0;
  lean.gain = 0;
  lean.roverX = 0;
  lean.roverY = 1e6;
  lean.roverZ = 0;
  lean.floor = 0;
  lean.phase = 0;
  lean.depth = 0;
  lean.swell = 0;
  lean.strength = 0;
  lean.world = null;
}

export function createLean(ctx: GameContext): LeanSystem {
  /** Seconds the surge has run. It stands still with reduced motion and while nothing leans. */
  let clock = 0;
  let complained = false;

  /** A claim that cannot be read leans nothing, and says so once. */
  const complain = (world: WorldId, why: unknown): void => {
    if (complained) return;
    complained = true;
    console.error(`[zemanister] the lean of "${world}" could not be read: nothing leans there`, why);
  };

  const measure = (dt: number): void => {
    // The world in the picture: during a flight that is not always the one the rover is on.
    const shown = ctx.worlds.shown;
    const source = shown !== null && bendReady() ? sources.get(shown) : undefined;
    if (shown === null || source === undefined) {
      rest();
      return;
    }

    // One number that is not a number would take every vertex of the world out of the picture:
    // such a claim is no claim.
    if (!Number.isFinite(source.x + source.z + source.inner + source.floor)) {
      complain(shown, 'its axis, its radius or its floor is not a number');
      rest();
      return;
    }

    let want = 0;
    try {
      const asked = source.strength();
      if (Number.isFinite(asked)) want = asked < 0 ? 0 : asked > 1 ? 1 : asked;
      else complain(shown, 'its strength is not a number');
    } catch (err) {
      complain(shown, err);
    }
    if (ctx.reducedMotion || cutDue || lean.world !== shown) {
      lean.strength = want;
    } else {
      const gap = want - lean.strength;
      const step = dt / (gap > 0 ? LEAN.rise : LEAN.fall);
      lean.strength = Math.abs(gap) <= step ? want : lean.strength + Math.sign(gap) * step;
    }
    lean.world = shown;

    if (ctx.reducedMotion) {
      lean.phase = 0;
      lean.depth = 0;
      lean.swell = 0;
    } else {
      clock += dt;
      lean.phase = ((clock * TAU) / LEAN.period) % TAU;
      lean.depth = LEAN.surge * (0.75 + 0.25 * Math.sin(clock / LEAN.breath));
      lean.swell = 0.75 + 0.25 * Math.sin(clock / LEAN.breath + 1.3);
    }

    // The rover is drawn where the physics has it, and so is what it touches. Put away in the
    // rocket, or on another world than the one in the picture, it exempts nothing.
    const rover = ctx.rover;
    if (rover && !rover.stowed && ctx.worlds.current.id === shown) {
      const p = rover.position;
      lean.roverX = p.x;
      lean.roverY = p.y;
      lean.roverZ = p.z;
    } else {
      lean.roverX = 0;
      lean.roverY = 1e6;
      lean.roverZ = 0;
    }

    lean.x = source.x;
    lean.z = source.z;
    // The shaders divide by the distance to the axis wherever it is more than this: never under 0.
    lean.inner = Math.max(0, source.inner);
    lean.floor = source.floor;
    lean.gain = LEAN.gain * lean.strength;

    BEND[8] = lean.x;
    BEND[9] = lean.z;
    BEND[10] = lean.inner;
    BEND[11] = lean.gain;
    BEND[12] = lean.roverX;
    BEND[13] = lean.roverY;
    BEND[14] = lean.roverZ;
    BEND[15] = lean.floor;
    BEND[16] = lean.phase;
    BEND[17] = lean.depth;
    BEND[18] = lean.swell;
    BEND[19] = 0;
  };

  // Put somewhere at once (a reset, a recall, a quick trip, another world): the picture is cut
  // there, and so is the lean. Measured there and then, as the edge is, and taken once more
  // by the next update, by when whoever moved the rover has made up its mind.
  const cut = (): void => {
    cutDue = true;
    measure(0);
  };
  const offs = [ctx.events.on('rover:teleport', cut), ctx.events.on('rover:respawn', cut), ctx.events.on('world:change', cut)];
  widenView();

  return {
    update(dt) {
      measure(dt);
      cutDue = false;
    },
    dispose() {
      for (const off of offs) off();
      narrowView();
      rest();
      cutDue = true;
    },
    debug: {
      state: lean,
      get strength() {
        return lean.strength;
      },
      get world() {
        return lean.world;
      },
      uniform: BEND,
      at(x, y, z) {
        const out = { x: 0, z: 0 };
        leanAt(lean, x, y, z, out);
        return out;
      },
      reach(x, y, z, radius) {
        return leanReach(lean, x, y, z, radius);
      },
      get widened() {
        return plainTest !== null;
      },
      claim: claimLean,
    },
  };
}

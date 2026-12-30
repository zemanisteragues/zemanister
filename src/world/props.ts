/**
 * The prop kit: every building block the zones are made of.
 *
 * HOW TO USE IT (a whole zone in a few lines)
 *
 *   const props = createPropSet(ctx, 'projects');                    // one per zone
 *   props.place(makeHabitat({ label: 'HAB 02' }), { x: 12, z: -90, heading: 0.4 });   // static + colliders
 *   props.spawn(makeCrate({ size: 'large' }), { x: 3, z: -80 });                      // loose, simulated
 *   const dish = props.place(makeDish(), { x: -8, z: -96 });                          // animated: driven by props.update
 *   const pad = props.beacon({ id: 'p1', position, radius: 4, prompt: 'Open project', card }, { color });
 *   return { update: (dt, t) => props.update(dt, t), dispose: () => props.dispose() };
 *
 * THE KIT
 *   Loose toys (spawn)   makeCrate · makeBarrel · makeCanister · makePylon (makeCone) · makeBall · makeDomino · makeSupplyPod
 *   Nature               makeRock · makeBoulders · makeCrystal* · makeCrystalCluster*
 *   Infrastructure       makeLampPost · makeLightStrip · makeSignpost · makeGateway · makeFlag* · makeBarrier · makeCableRun
 *   Architecture         makeHabitat · makeDome · makeTank · makeLandingPad · makeDish* · makeMast* · makeSolarArray ·
 *                        makeTelescope* · makeHangar
 *   Affordances          makeBeaconPad* · makeBeaconPadRow* (many pads, four draw calls) · makeHoloScreen* · makeBillboard
 *   Driving              makeRamp · makeKicker · makeHalfPipe · makeBankedCurve · makeBumpStrip
 *   (* returns `{ object, update, … }`; see `?gallery=1` for all of them, captioned.)
 *   For another world   rockTones(world) for makeRock / makeBoulders / pebbleGeometry; and in world/dress:
 *                        deck pieces, the standard port, chapter boards and `dressWorld`
 *
 * BREAKING
 *   Lamp posts, signposts, flags, banners, barriers and cones that are `place`d break when the
 *   rover rams them at speed (see `BreakSpec`): the place does nothing. `breakable(prop, …)`
 *   changes that for one prop, `place(prop, at, { breakable: false })` switches it off, and
 *   `PropSet.row` stands many of one prop as a few instanced batches that still break one by
 *   one. For a place's own meshes see breakage.ts (`breakLive`, `carveBreakable`).
 *
 * FOR A PLACE'S OWN STRUCTURES
 *   asProp(object, kind, colliders)   make your own object a prop: `place` builds its colliders, `dispose` removes them
 *   StaticBatch                       bake placed props and your own static parts into one mesh per material
 *   Sculpt · painted · lit            the merging and material helpers the kit itself is built with
 *   (painted floor lettering: `makeGroundText` in text.ts)
 *
 * CONVENTIONS
 *  - Builders are plain functions `makeX(opts)`. They return a fresh THREE.Group, or for props that
 *    move or have state an object `{ object, update(dt, elapsed), … }`. Both are accepted everywhere.
 *  - Origin at the ground-contact centre, +Y up, metres. A prop with a front FACES -Z, so
 *    `heading` (types.ts) turns it to face `forward(heading)`; use `headingTo` to face a point.
 *    Things you drive along (ramp, kicker, half-pipe, banked curve, bump strip, light strip) run
 *    along -Z: their heading is the direction of travel.
 *  - Geometry and materials are built once per variant and shared; instances are only Object3Ds.
 *    Never mutate a shared material or geometry. Per-instance resources (text, cloth, animated
 *    materials) are released by `disposeProp` / `PropSet.dispose`.
 *  - Colliders are described next to the visuals (`propMeta(object).colliders`), so
 *    `place` / `spawn` / `addStaticColliders` / `spawnProp` always match what you see.
 *    Root scale may be uniform only.
 *  - Motion honours `ctx.reducedMotion` and detail follows `ctx.quality.settings.detail`; both are
 *    read when a PropSet is created (or call `configureProps(ctx)` yourself before building).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE, WORLDS } from '../config';
import { PaintedLetteringMaterial } from '../render/lettering';
import { livePieces } from './breakage';
import { boxForMerge } from './box';
import type { LiveBreakOptions, LivePieces } from './breakage';
import { glow, HaloMaterial, holo, HoloMaterial, mat } from './materials';
import { makeLabel, makeTextMaterial, makeTextPanelTexture, makeTextTexture } from './text';
import type { PanelTexture, TextPanelTheme } from './text';
import type {
  BreakableHandle,
  BreakKind,
  CardData,
  DynamicHandle,
  DynamicOptions,
  GameContext,
  ImpactKind,
  Interactable,
  Vec3Like,
  WorldId,
} from '../types';

/* ================================================================== tokens */

/** The kit's colour roles. Everything is painted from these so the family stays coherent. */
export const KIT_COLORS = {
  hull: PALETTE.hull,
  shade: PALETTE.hullShade,
  trim: PALETTE.trim,
  trimLight: PALETTE.trimLight,
  glass: PALETTE.glass,
  foil: PALETTE.foil,
  orange: PALETTE.accent,
  teal: PALETTE.accent2,
  yellow: PALETTE.accent3,
  violet: PALETTE.accent4,
  danger: PALETTE.danger,
  rock: PALETTE.rock,
  rockDark: PALETTE.rockDark,
  dust: PALETTE.groundLight,
  floor: PALETTE.groundDark,
} as const;
const C = KIT_COLORS;

const KIT = {
  /** 0 low, 1 medium, 2 high: picks segment counts and optional trim. */
  lod: 2 as 0 | 1 | 2,
  // Same rule as Game.create, so props built before any PropSet exists already behave.
  reducedMotion:
    typeof window !== 'undefined' &&
    (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      new URLSearchParams(window.location.search).get('motion') === 'reduced'),
};

/** Take detail level and motion preference from the game. `createPropSet` calls this for you. */
export function configureProps(ctx: GameContext): void {
  const detail = ctx.quality.settings.detail;
  KIT.lod = detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0;
  KIT.reducedMotion = ctx.reducedMotion;
}

/** Even segment count scaled by the detail level. */
function seg(high: number, min = 6): number {
  const scaled = high * (KIT.lod === 2 ? 1 : KIT.lod === 1 ? 0.75 : 0.5);
  return Math.max(min, Math.round(scaled / 2) * 2);
}

/** Small deterministic generator (mulberry32) for seeded shapes. */
function rng(seed: number): () => number {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

/* ================================================================= sculpting */

type V3 = readonly [number, number, number];

/** Transform of one part: position, XYZ euler (or quaternion), scale. */
export interface Xf {
  p?: V3;
  r?: V3;
  q?: THREE.Quaternion;
  s?: V3 | number;
}

const _xm = new THREE.Matrix4();
const _xp = new THREE.Vector3();
const _xq = new THREE.Quaternion();
const _xs = new THREE.Vector3();
const _xe = new THREE.Euler();
const _sm = new THREE.Matrix4();
const _sn = new THREE.Matrix3();
const _sv = new THREE.Vector3();
const _sc = new THREE.Color();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _look = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3();

function matrixOf(xf: Xf): THREE.Matrix4 {
  if (xf.p) _xp.set(xf.p[0], xf.p[1], xf.p[2]);
  else _xp.set(0, 0, 0);
  if (xf.q) _xq.copy(xf.q);
  else if (xf.r) _xq.setFromEuler(_xe.set(xf.r[0], xf.r[1], xf.r[2]));
  else _xq.identity();
  if (xf.s === undefined) _xs.set(1, 1, 1);
  else if (typeof xf.s === 'number') _xs.setScalar(xf.s);
  else _xs.set(xf.s[0], xf.s[1], xf.s[2]);
  return _xm.compose(_xp, _xq, _xs);
}

/** Orientation whose local +Z points along `dir` with local +Y as close to world up as possible. */
function facing(dx: number, dy: number, dz: number): THREE.Quaternion {
  _a.set(dx, dy, dz).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(_look.lookAt(_a, ORIGIN, UP));
}

/**
 * Merges many small parts into ONE vertex-coloured geometry, so a whole prop is a single draw
 * call. Parts are consumed (disposed) as they are added.
 */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Everything added until the matching `pop` is placed inside this transform. */
  push(xf: Xf): this {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(matrixOf(xf)));
    return this;
  }

  pop(): this {
    if (this.stack.length > 1) this.stack.pop();
    return this;
  }

  /** Triangles added so far. */
  get triangles(): number {
    return this.idx.length / 3;
  }

  /**
   * Add a geometry, which is consumed (disposed). `color` null keeps its own vertex colours;
   * `xf` may also be a ready-made matrix; `flip` turns the faces inside out.
   */
  add(geometry: THREE.BufferGeometry, color: string | null, xf?: Xf | THREE.Matrix4, flip = false): this {
    this.append(geometry, color, xf, flip);
    geometry.dispose();
    return this;
  }

  /**
   * Copy a geometry in under a matrix, keeping its own vertex colours and leaving it alone:
   * for geometry that is shared, such as the parts of a kit prop standing in the world.
   */
  merge(geometry: THREE.BufferGeometry, matrix?: THREE.Matrix4): this {
    return this.append(geometry, null, matrix, false);
  }

  private append(geometry: THREE.BufferGeometry, color: string | null, xf: Xf | THREE.Matrix4 | undefined, flip: boolean): this {
    _sm.copy(this.stack[this.stack.length - 1]);
    if (xf instanceof THREE.Matrix4) _sm.multiply(xf);
    else if (xf) _sm.multiply(matrixOf(xf));
    _sn.getNormalMatrix(_sm);
    const reverse = _sm.determinant() < 0 !== flip;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const own = color === null ? geometry.getAttribute('color') : undefined;
    if (color !== null) _sc.set(color);
    else _sc.set('#ffffff');
    const base = this.pos.length / 3;
    for (let i = 0; i < position.count; i++) {
      _sv.fromBufferAttribute(position, i).applyMatrix4(_sm);
      this.pos.push(_sv.x, _sv.y, _sv.z);
      if (normal) {
        _sv.fromBufferAttribute(normal, i).applyMatrix3(_sn).normalize();
        if (flip) _sv.negate();
      } else {
        _sv.set(0, 1, 0);
      }
      this.nor.push(_sv.x, _sv.y, _sv.z);
      if (own) this.col.push(own.getX(i), own.getY(i), own.getZ(i));
      else this.col.push(_sc.r, _sc.g, _sc.b);
    }
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = base + (index ? index.getX(i) : i);
      const b = base + (index ? index.getX(i + 1) : i + 1);
      const c = base + (index ? index.getX(i + 2) : i + 2);
      if (reverse) this.idx.push(a, c, b);
      else this.idx.push(a, b, c);
    }
    return this;
  }

  box(w: number, h: number, d: number, color: string, xf?: Xf): this {
    return this.append(boxForMerge(w, h, d), color, xf, false);
  }

  /** Upright cylinder / frustum. Facets (not edges) face ±Z, so flat things can sit on them. */
  cyl(rTop: number, rBottom: number, h: number, sides: number, color: string, xf?: Xf, open = false): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides, 1, open, Math.PI / sides), color, xf);
  }

  /** Sphere, or the band of it between two polar angles (0 = top, π = bottom). */
  ball(r: number, around: number, rows: number, color: string, xf?: Xf, from = 0, span = Math.PI): this {
    return this.add(new THREE.SphereGeometry(r, around, rows, 0, TAU, from, span), color, xf);
  }

  /**
   * Surface of revolution about +Y from [radius, y] points. A profile that runs outwards and
   * upwards gives the OUTSIDE of a bowl; `flip` turns the faces to give the inside.
   */
  lathe(profile: readonly (readonly [number, number])[], sides: number, color: string, xf?: Xf, flip = false): this {
    const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
    return this.add(new THREE.LatheGeometry(points, sides), color, xf, flip);
  }

  torus(radius: number, tube: number, tubeSides: number, around: number, color: string, xf?: Xf): this {
    return this.add(new THREE.TorusGeometry(radius, tube, tubeSides, around), color, xf);
  }

  /** Extruded outline: [x, y] points (counter-clockwise), `depth` along Z, centred on Z. */
  prism(outline: readonly (readonly [number, number])[], depth: number, color: string, xf?: Xf): this {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
    geometry.translate(0, 0, -depth / 2);
    return this.add(geometry, color, xf);
  }

  /** Flat ring sector lying in the XZ plane at height `y`, facing up. Angle 0 is +X, 90° is -Z. */
  sector(r0: number, r1: number, from: number, to: number, color: string, y = 0): this {
    const steps = Math.max(1, Math.ceil(((to - from) / TAU) * seg(32, 12)));
    const geometry = new THREE.RingGeometry(r0, r1, steps, 1, from, to - from);
    return this.add(geometry, color, { p: [0, y, 0], r: [-HALF_PI, 0, 0] });
  }

  /** A box running from `a` to `b` with cross-section `w` × `d`. */
  beam(a: V3, b: V3, w: number, d: number, color: string): this {
    _a.set(a[0], a[1], a[2]);
    _b.set(b[0], b[1], b[2]);
    const length = _a.distanceTo(_b);
    if (length < 1e-5) return this;
    _c.subVectors(_b, _a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, _c);
    return this.box(w, length, d, color, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q });
  }

  /** Single quad, corners counter-clockwise seen from its front. */
  quad(a: V3, b: V3, c: V3, d: V3, color: string): this {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    return this.add(geometry, color);
  }

  tri(a: V3, b: V3, c: V3, color: string): this {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
    geometry.setIndex([0, 1, 2]);
    geometry.computeVertexNormals();
    return this.add(geometry, color);
  }

  /** Multiply every vertex colour by `f(x, y, z)`: gradients for additive beams and pools. */
  fade(f: (x: number, y: number, z: number) => number): this {
    for (let i = 0; i < this.pos.length; i += 3) {
      const k = f(this.pos[i], this.pos[i + 1], this.pos[i + 2]);
      this.col[i] *= k;
      this.col[i + 1] *= k;
      this.col[i + 2] *= k;
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geometry.setIndex(this.idx);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/* ========================================================= shared resources */

type Parts = Record<string, THREE.BufferGeometry>;

const partCache = new Map<string, Parts>();
const ownMaterials = new Map<string, THREE.Material>();
let haloMap: THREE.CanvasTexture | null = null;
let scanMap: THREE.CanvasTexture | null = null;

/** Build the geometry of a prop variant once; later calls with the same key reuse it. */
function parts<T extends Parts>(key: string, build: () => T): T {
  const full = `${key}@${KIT.lod}`;
  let found = partCache.get(full) as T | undefined;
  if (!found) {
    found = build();
    partCache.set(full, found);
  }
  return found;
}

/**
 * The kit's own geometry cache and segment rule, for kit pieces written outside this file
 * (world/dress): a variant is built once per detail level and shared, like every prop here.
 */
export function kitParts<T extends Record<string, THREE.BufferGeometry>>(key: string, build: () => T): T {
  return parts(key, build);
}

/** Even segment count for a round part at the kit's detail level (see `configureProps`). */
export function kitSeg(high: number, min = 6): number {
  return seg(high, min);
}

/** The kit's detail level: 0 low, 1 medium, 2 high. */
export function kitLod(): 0 | 1 | 2 {
  return KIT.lod;
}

/** True when the visitor asked for reduced motion (as `configureProps` last read it). */
export function kitStill(): boolean {
  return KIT.reducedMotion;
}

function ownMaterial<T extends THREE.Material>(key: string, create: () => T): T {
  let material = ownMaterials.get(key) as T | undefined;
  if (!material) {
    material = create();
    ownMaterials.set(key, material);
  }
  return material;
}

// The kit is welded by colour. Recover each hardware finish from the original,
// linear vertex paint before an instance, livery or lighting tints it. Unrelated
// colours keep the ordinary matte finish. No extra buffers or material groups.
const HARDWARE = [
  [C.foil, 0.29, 0.73],
  [C.trim, 0.43, 0.32],
  [C.trimLight, 0.35, 0.5],
  [C.hull, 0.46, 0.13],
  [C.shade, 0.38, 0.26],
  [C.glass, 0.19, 0.18],
  [C.orange, 0.4, 0.1],
] as const;

/** The one lit material shared by the kit's solids. Flat markings use a plain clone. */
export function paintMaterial(): THREE.MeshStandardMaterial {
  return ownMaterial('paint', () => {
    const material = mat('#ffffff').clone();
    material.vertexColors = true;
    const finishes = HARDWARE.map(([hex, rough, metal]) => {
      const rgb = new THREE.Color(hex).toArray().map((v) => v.toFixed(6)).join(', ');
      return `if (all(lessThan(abs(color.rgb - vec3(${rgb})), vec3(0.0021)))) vHardware = vec2(${rough}, ${metal});`;
    }).join('\n');
    material.customProgramCacheKey = () => 'zemanister-hardware';
    material.onBeforeCompile = (shader) => {
      const declaration = 'varying vec2 vHardware;\n';
      shader.vertexShader = declaration + shader.vertexShader.replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vHardware = vec2(0.85, 0.0);
        ${finishes}`,
      );
      shader.fragmentShader = declaration + shader.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        roughnessFactor = vHardware.x;
        metalnessFactor = vHardware.y;`,
      );
    };
    return material;
  });
}

/** Soft round sprite texture for light halos. */
function haloTexture(): THREE.CanvasTexture {
  if (haloMap) return haloMap;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  haloMap = new THREE.CanvasTexture(canvas);
  return haloMap;
}

/** Horizontal scanlines, tiled vertically, for holo screens. */
function scanTexture(): THREE.CanvasTexture {
  if (scanMap) return scanMap;
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 32;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = '#000000';
    g.fillRect(0, 0, 4, 32);
    for (let y = 0; y < 32; y += 8) {
      g.fillStyle = '#ffffff';
      g.fillRect(0, y, 4, 3);
    }
  }
  scanMap = new THREE.CanvasTexture(canvas);
  scanMap.wrapS = scanMap.wrapT = THREE.RepeatWrapping;
  scanMap.anisotropy = 4;
  return scanMap;
}

/** A light halo that always faces the camera. `size` is its diameter in metres. */
function halo(color: string, size: number, opacity: number): THREE.Sprite {
  const material = ownMaterial(
    `halo|${color}|${opacity}`,
    () =>
      new HaloMaterial({
        map: haloTexture(),
        color,
        opacity,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
  );
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(size);
  return sprite;
}

/** Text colour that stays readable on a painted surface of `color`. */
function inkOn(color: string, threshold = 0.3): string {
  _sc.set(color);
  return 0.2126 * _sc.r + 0.7152 * _sc.g + 0.0722 * _sc.b > threshold ? C.trim : C.hull;
}

/** Lit, vertex-coloured mesh that casts and receives shadows. */
export function painted(geometry: THREE.BufferGeometry): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, paintMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Self-lit mesh (lamps, windows, strips). Above 1 the colour is HDR and blooms. */
export function lit(geometry: THREE.BufferGeometry, color: string, intensity = 1.6): THREE.Mesh {
  return new THREE.Mesh(geometry, glow(color, intensity));
}

/**
 * Release the shared geometry, materials and textures of the kit. Safe at any time: anything
 * still on screen is simply re-uploaded. Meant for tearing the whole world down.
 */
export function disposePropCache(): void {
  for (const set of partCache.values()) for (const geometry of Object.values(set)) geometry.dispose();
  partCache.clear();
  for (const material of ownMaterials.values()) material.dispose();
  ownMaterials.clear();
  haloMap?.dispose();
  scanMap?.dispose();
  haloMap = scanMap = null;
}

/* ============================================================ prop metadata */

interface Disposable {
  dispose(): void;
}

/** One collision shape in the prop's local space. `rot` is an XYZ euler. */
export type ColliderSpec = (
  | { shape: 'box'; half: V3 }
  | { shape: 'cylinder'; halfHeight: number; radius: number }
  | { shape: 'ball'; radius: number }
  | { shape: 'hull'; points: ArrayLike<number> }
) & { at?: V3; rot?: V3; friction?: number; restitution?: number };

/** Defaults used when a prop is spawned as a dynamic body. */
export interface BodySpec extends DynamicOptions {
  mass: number;
  impact: ImpactKind;
  /**
   * The PropSet that spawned it puts it to sleep once it has been all but still for two
   * seconds. For drums: on rough ground one rocks on its side just hard enough, for ever, to
   * stay awake.
   */
  settle?: boolean;
}

/**
 * How a prop breaks when the rover rams it (the rules are the service's: see `ctx.breakables`).
 * A prop that carries one is registered by `PropSet.place`; with no hooks the whole prop falls
 * as one body shaped like its `colliders`.
 */
export interface BreakSpec {
  /** What it is, for the sound, the effect and the defaults below. */
  kind: BreakKind;
  /** Speed (m/s) at which it gives way, and the share of its speed the rover keeps. Defaults by kind. */
  speed?: number;
  carry?: number;
  /** It carries a lamp: glass and sparks in the sound and the effect. */
  lit?: boolean;
  /**
   * The part the rover can strike: radius about the prop's origin, top and bottom above it.
   * Defaults: measured from the colliders it stands on.
   */
  radius?: number;
  height?: number;
  base?: number;
  /** Shapes of the body that falls, in the prop's own space. Default: its `colliders`. */
  shapes?: ColliderSpec[];
  /** Mass and landing sound of that body. Defaults: the prop's `body`, else by kind and 'metal'. */
  mass?: number;
  impact?: ImpactKind;
  /**
   * Called as it gives way, still standing: go dark, stop moving, swap to the broken look.
   * What it returns (a stump, in the prop's own space) stays behind until the prop is put back.
   */
  onBreak?(prop: THREE.Object3D): THREE.Object3D | void;
  /** Called once the prop stands again: undo `onBreak`. */
  onRestore?(prop: THREE.Object3D): void;
}

export interface PropMeta {
  /** Which builder made it, e.g. 'crate'. */
  kind: string;
  colliders: ColliderSpec[];
  /** Shapes used in place of `colliders` when the prop stands still (placed, not spawned). */
  fixed?: ColliderSpec[];
  body?: BodySpec;
  /** Set: `PropSet.place` makes the prop breakable (see `breakable`). */
  breakable?: BreakSpec;
  /** The builder's own way of breaking, switched off: what `breakable(prop, {})` turns on (mast, billboard). */
  dormant?: BreakSpec;
  /** Per-instance resources released by `disposeProp`. */
  owned: Disposable[];
}

/** The metadata a builder attached to its root object (undefined for foreign objects). */
export function propMeta(object: THREE.Object3D): PropMeta | undefined {
  return object.userData.prop as PropMeta | undefined;
}

function finish(group: THREE.Group, kind: string, colliders: ColliderSpec[] = [], body?: BodySpec, breakable?: BreakSpec): THREE.Group {
  group.name = kind;
  group.userData.prop = { kind, colliders, body, breakable, owned: [] } satisfies PropMeta;
  return group;
}

/**
 * Say how ONE prop breaks, before it is placed. A spec is laid over what the prop already has
 * (its builder's default, or the dormant one of a mast or a billboard), so `{}` switches a
 * dormant break on, `{ speed: 9 }` only makes it tougher, and `false` makes it unbreakable.
 * A prop with no break of its own (a tank, your own `asProp` object) needs at least `kind`;
 * the whole of it then falls as one body.
 *
 *   props.place(breakable(makeMast({ height: 6 }), {}), at);              // a small mast that topples
 *   props.place(breakable(makeLampPost(), false), at);                    // a lamp that never breaks
 *   props.place(breakable(asProp(sign, 'sign', shapes), { kind: 'sign' }), at);
 */
export function breakable<T extends PropLike>(prop: T, spec: Partial<BreakSpec> | false): T {
  const meta = propMeta(objectOf(prop));
  if (!meta) return prop;
  if (spec === false) {
    meta.dormant = meta.breakable ?? meta.dormant;
    meta.breakable = undefined;
  } else {
    meta.breakable = { kind: 'post', ...(meta.breakable ?? meta.dormant), ...spec };
  }
  return prop;
}

/**
 * Make a place's own structure a prop of the kit, so that it is handled like one:
 * `PropSet.place` (or `addStaticColliders`) builds `colliders` where the object stands,
 * `PropSet.spawn` turns it into a loose body using `body`, and `PropSet.dispose` removes the
 * colliders and releases everything in `owned` (geometries, materials, textures).
 * Colliders are in the object's own space, like a kit prop's; the object keeps its name.
 *
 *   const tower = asProp(buildTower(), 'dive-tower', [{ shape: 'box', half: [2, 6, 2], at: [0, 6, 0] }], { owned: [geometry] });
 *   props.place(tower, { x, z, heading });
 */
export function asProp<T extends THREE.Object3D>(
  object: T,
  kind: string,
  colliders: ColliderSpec[] = [],
  opts: { body?: BodySpec; owned?: { dispose(): void }[] } = {},
): T {
  object.userData.prop = { kind, colliders, body: opts.body, owned: [...(opts.owned ?? [])] } satisfies PropMeta;
  return object;
}

/** Tie per-instance resources to a prop so `disposeProp` releases them. */
function own(group: THREE.Object3D, ...items: Disposable[]): void {
  const meta = propMeta(group);
  if (meta) meta.owned.push(...items);
}

/** Release the per-instance resources of a prop (and of props nested inside it). */
export function disposeProp(object: THREE.Object3D): void {
  object.traverse((node) => {
    const meta = propMeta(node);
    if (!meta) return;
    for (const item of meta.owned) item.dispose();
    meta.owned.length = 0;
  });
}

const cBox = (hx: number, hy: number, hz: number, at: V3, rot?: V3): ColliderSpec => ({ shape: 'box', half: [hx, hy, hz], at, rot });
const cCyl = (halfHeight: number, radius: number, at: V3, rot?: V3): ColliderSpec => ({ shape: 'cylinder', halfHeight, radius, at, rot });
const cBall = (radius: number, at: V3): ColliderSpec => ({ shape: 'ball', radius, at });
const cHull = (points: ArrayLike<number>, friction?: number): ColliderSpec => ({ shape: 'hull', points, friction });

/** Points of a regular ring of `count` corners, appended to `out`. */
function ringPoints(out: number[], radius: number, y: number, count: number, phase = 0): void {
  for (let i = 0; i < count; i++) {
    const a = phase + (i / count) * TAU;
    out.push(Math.sin(a) * radius, y, Math.cos(a) * radius);
  }
}

/**
 * An upright drum as a many-sided prism standing on the origin. Loose drums get this and not a
 * true cylinder: a cylinder on its side touches the ground along a line, never quite stops
 * rolling and so never falls asleep, while a prism comes to rest on a flat and sleeps like a crate.
 */
function cDrum(radius: number, height: number, sides: number): ColliderSpec {
  return cPrism(radius, 0, height, sides);
}

/** An upright many-sided prism between two heights: the shaft of something that falls over and must come to rest. */
function cPrism(radius: number, y0: number, y1: number, sides: number): ColliderSpec {
  const points: number[] = [];
  ringPoints(points, radius, y0, sides, Math.PI / sides);
  ringPoints(points, radius, y1, sides, Math.PI / sides);
  return cHull(points);
}

/* ======================================================= placement & physics */

export interface Placement {
  x: number;
  z: number;
  /** Metres above the terrain at (x, z). Default 0. */
  y?: number;
  /** Direction the prop's front faces (or travel direction for ramps); heading convention of types.ts. */
  heading?: number;
  /** Uniform scale. Default 1. */
  scale?: number;
}

/** A static object, or a prop with behaviour wrapped around its object. */
export type PropLike =
  | THREE.Object3D
  | { readonly object: THREE.Object3D; update?(dt: number, elapsed: number): void; dispose?(): void };

function objectOf(prop: PropLike): THREE.Object3D {
  return prop instanceof THREE.Object3D ? prop : prop.object;
}

/** Heading that makes something at (x, z) face the point (tx, tz). */
export function headingTo(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - x), -(tz - z));
}

/** Put `object` on the terrain at a placement (sets position, heading and scale; nothing else). */
export function setOnGround(ctx: GameContext, object: THREE.Object3D, at: Placement): void {
  const ground = ctx.terrain ? ctx.terrain.heightAt(at.x, at.z) : 0;
  object.position.set(at.x, ground + (at.y ?? 0), at.z);
  object.rotation.set(0, at.heading ?? 0, 0);
  if (at.scale !== undefined) object.scale.setScalar(at.scale);
}

/**
 * Lay a label / panel from text.ts flat on the ground so that someone travelling along
 * `heading` reads it the right way up.
 */
export function layFlat(object: THREE.Object3D, heading = 0): void {
  object.rotation.set(HALF_PI, heading, Math.PI, 'YXZ');
}

const _wm = new THREE.Matrix4();
const _wp = new THREE.Vector3();
const _wq = new THREE.Quaternion();
const _ws = new THREE.Vector3();
const _lp = new THREE.Vector3();
const _lq = new THREE.Quaternion();
const _le = new THREE.Euler();
const _one = new THREE.Vector3(1, 1, 1);
const _box = new THREE.Box3();
/** Offset of the fallback shape when a convex hull could not be built. */
const _hullOffset = new THREE.Vector3();

function shapeDesc(R: typeof RAPIER, spec: ColliderSpec, scale: THREE.Vector3): RAPIER.ColliderDesc {
  _hullOffset.set(0, 0, 0);
  switch (spec.shape) {
    case 'box':
      return R.ColliderDesc.cuboid(spec.half[0] * scale.x, spec.half[1] * scale.y, spec.half[2] * scale.z);
    case 'cylinder':
      return R.ColliderDesc.cylinder(spec.halfHeight * scale.y, spec.radius * Math.max(scale.x, scale.z));
    case 'ball':
      return R.ColliderDesc.ball(spec.radius * Math.max(scale.x, scale.y, scale.z));
    case 'hull': {
      const points = new Float32Array(spec.points.length);
      _box.makeEmpty();
      for (let i = 0; i < points.length; i += 3) {
        points[i] = spec.points[i] * scale.x;
        points[i + 1] = spec.points[i + 1] * scale.y;
        points[i + 2] = spec.points[i + 2] * scale.z;
        _box.expandByPoint(_lp.set(points[i], points[i + 1], points[i + 2]));
      }
      const hull = R.ColliderDesc.convexHull(points);
      if (hull) return hull;
      _box.getCenter(_hullOffset);
      _box.getSize(_lp);
      return R.ColliderDesc.cuboid(Math.max(0.01, _lp.x / 2), Math.max(0.01, _lp.y / 2), Math.max(0.01, _lp.z / 2));
    }
  }
}

/**
 * Create the static colliders of a prop (and of props nested in it) where it currently stands.
 * Add the object to the scene and position it first. Returns the colliders so they can be
 * removed with `ctx.physics.removeStatic(collider)`. `each` is told which of them belong to
 * which prop.
 */
export function addStaticColliders(
  ctx: GameContext,
  object: THREE.Object3D,
  each?: (node: THREE.Object3D, meta: PropMeta, colliders: RAPIER.Collider[]) => void,
): RAPIER.Collider[] {
  const out: RAPIER.Collider[] = [];
  object.updateWorldMatrix(true, true);
  object.traverse((node) => {
    const meta = propMeta(node);
    if (!meta) return;
    const first = out.length;
    for (const spec of meta.fixed ?? meta.colliders) {
      if (spec.at) _lp.set(spec.at[0], spec.at[1], spec.at[2]);
      else _lp.set(0, 0, 0);
      if (spec.rot) _lq.setFromEuler(_le.set(spec.rot[0], spec.rot[1], spec.rot[2]));
      else _lq.identity();
      _wm.compose(_lp, _lq, _one).premultiply(node.matrixWorld);
      _wm.decompose(_wp, _wq, _ws);
      const desc = shapeDesc(ctx.rapier, spec, _ws);
      if (_hullOffset.lengthSq() > 0) _wp.add(_hullOffset.applyQuaternion(_wq));
      out.push(
        ctx.physics.addStatic(desc, {
          position: _wp,
          rotation: _wq,
          friction: spec.friction ?? 0.8,
          restitution: spec.restitution,
        }),
      );
    }
    each?.(node, meta, out.slice(first));
  });
  return out;
}

/** Collider descriptions for `specs` in a body's own space, at `scale`. */
function descsOf(ctx: GameContext, specs: readonly ColliderSpec[], scale: THREE.Vector3): RAPIER.ColliderDesc[] {
  const descs: RAPIER.ColliderDesc[] = [];
  for (const spec of specs) {
    const desc = shapeDesc(ctx.rapier, spec, scale);
    const at = spec.at ?? [0, 0, 0];
    desc.setTranslation(at[0] * scale.x + _hullOffset.x, at[1] * scale.y + _hullOffset.y, at[2] * scale.z + _hullOffset.z);
    if (spec.rot) {
      _lq.setFromEuler(_le.set(spec.rot[0], spec.rot[1], spec.rot[2]));
      desc.setRotation({ x: _lq.x, y: _lq.y, z: _lq.z, w: _lq.w });
    }
    descs.push(desc);
  }
  return descs;
}

/**
 * Turn a prop into a simulated body where it currently stands (position it first). Mass,
 * friction, restitution and impact sound come from the prop; `opts` overrides them.
 * Bodies start asleep, so a resting prop costs nothing until something touches it.
 */
export function spawnProp(ctx: GameContext, object: THREE.Object3D, opts: DynamicOptions = {}): DynamicHandle {
  const meta = propMeta(object);
  object.updateWorldMatrix(true, false);
  object.getWorldScale(_ws);
  const descs = descsOf(ctx, meta?.colliders ?? [], _ws);
  if (descs.length === 0) {
    // Foreign object: fall back to its bounding box.
    const inverse = _wm.copy(object.matrixWorld).invert();
    _box.setFromObject(object).applyMatrix4(inverse);
    _box.getCenter(_lp);
    _box.getSize(_wp);
    descs.push(
      ctx.rapier.ColliderDesc.cuboid(
        Math.max(0.02, (_wp.x * _ws.x) / 2),
        Math.max(0.02, (_wp.y * _ws.y) / 2),
        Math.max(0.02, (_wp.z * _ws.z) / 2),
      ).setTranslation(_lp.x * _ws.x, _lp.y * _ws.y, _lp.z * _ws.z),
    );
  }
  return ctx.physics.addDynamic(object, descs, { mass: 12, impact: 'crate', ...meta?.body, ...opts });
}

/* ---------------------------------------------------------------- breaking */

/** How far a set of shapes reaches from the origin across the ground, and its top and bottom above it. */
function reachOf(specs: readonly ColliderSpec[]): { radius: number; top: number; bottom: number } {
  let radius = 0;
  let top = -Infinity;
  let bottom = Infinity;
  for (const spec of specs) {
    const at = spec.at ?? [0, 0, 0];
    if (spec.shape === 'hull') {
      for (let i = 0; i < spec.points.length; i += 3) {
        radius = Math.max(radius, Math.hypot(spec.points[i] + at[0], spec.points[i + 2] + at[2]));
        top = Math.max(top, spec.points[i + 1] + at[1]);
        bottom = Math.min(bottom, spec.points[i + 1] + at[1]);
      }
      continue;
    }
    let across: number;
    let up: number;
    if (spec.shape === 'box') {
      // A turned box is taken by its bounding ball: only a bound is wanted.
      const ball = Math.hypot(spec.half[0], spec.half[1], spec.half[2]);
      across = spec.rot ? Math.hypot(at[0], at[2]) + ball : Math.hypot(Math.abs(at[0]) + spec.half[0], Math.abs(at[2]) + spec.half[2]);
      up = spec.rot ? ball : spec.half[1];
    } else if (spec.shape === 'cylinder') {
      const ball = Math.hypot(spec.halfHeight, spec.radius);
      across = Math.hypot(at[0], at[2]) + (spec.rot ? ball : spec.radius);
      up = spec.rot ? ball : spec.halfHeight;
    } else {
      across = Math.hypot(at[0], at[2]) + spec.radius;
      up = spec.radius;
    }
    radius = Math.max(radius, across);
    top = Math.max(top, at[1] + up);
    bottom = Math.min(bottom, at[1] - up);
  }
  if (top === -Infinity) return { radius: 0.3, top: 1, bottom: 0 };
  return { radius, top, bottom };
}

/** What `livePieces` needs to topple a kit prop standing at `scale`. */
function liveOptions(ctx: GameContext, meta: PropMeta, spec: BreakSpec, colliders: readonly RAPIER.Collider[], scale: number): LiveBreakOptions {
  const falling = spec.shapes ?? meta.colliders;
  const stands = reachOf(meta.fixed ?? meta.colliders);
  const falls = reachOf(falling);
  const size = new THREE.Vector3(scale, scale, scale);
  return {
    kind: spec.kind,
    colliders,
    shapes: () => descsOf(ctx, falling, size),
    middle: ((falls.bottom + falls.top) / 2) * scale,
    mass: spec.mass ?? meta.body?.mass,
    impact: spec.impact ?? meta.body?.impact,
    speed: spec.speed,
    carry: spec.carry,
    lit: spec.lit,
    radius: (spec.radius ?? stands.radius) * scale,
    height: (spec.height ?? stands.top) * scale,
    base: Math.max(0, spec.base ?? stands.bottom) * scale,
    onBreak: spec.onBreak,
    onRestore: spec.onRestore,
  };
}

function meshCount(object: THREE.Object3D): number {
  let count = 0;
  object.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) count++;
  });
  return count;
}

const breakHandles = new WeakMap<THREE.Object3D, BreakableHandle>();

/** The handle of a placed prop that can break (to break it or put it back by hand), if it has one. */
export function breakHandle(prop: PropLike): BreakableHandle | undefined {
  return breakHandles.get(objectOf(prop));
}

/** Register a prop that stands where it belongs, with the colliders just made for it, as breakable. */
function registerBreakable(ctx: GameContext, node: THREE.Object3D, meta: PropMeta, spec: BreakSpec, colliders: RAPIER.Collider[]): BreakableHandle {
  node.updateWorldMatrix(true, false);
  node.matrixWorld.decompose(_wp, _wq, _ws);
  const opts = liveOptions(ctx, meta, spec, colliders, _ws.x);
  const live = livePieces(ctx, node, opts);
  const meshes = meshCount(node);
  const handle = ctx.breakables.add({
    kind: opts.kind,
    position: { x: _wp.x, y: _wp.y, z: _wp.z },
    radius: opts.radius ?? 0.3,
    height: opts.height ?? 1,
    base: opts.base,
    colliders,
    speed: opts.speed,
    carry: opts.carry,
    lit: opts.lit,
    // A place that has since merged the prop's meshes into a batch of its own has left nothing
    // here to topple: it says so, and stays whole.
    shatter: (hit) => (meshCount(node) < meshes ? [] : live.shatter(hit)),
    restore: live.restore,
  });
  breakHandles.set(node, handle);
  return handle;
}

/** Many of one prop, drawn together (see `PropSet.row`). */
export interface PropRow {
  /** The instanced batches, one per mesh of the prop. */
  readonly object: THREE.Group;
  readonly count: number;
  /** One per spot, in order; empty when the prop does not break. */
  readonly handles: readonly BreakableHandle[];
}

export interface PropSet {
  /** Everything placed through this set hangs off this group (already in the scene). */
  readonly group: THREE.Group;
  /**
   * Stand a prop on the terrain and give it its static colliders (`collide: false` skips them).
   * A prop that says how it breaks (lamp post, signpost, flag, barrier, cone: see `BreakSpec`)
   * is registered with `ctx.breakables`, unless `breakable: false` or it has no collider.
   */
  place<T extends PropLike>(prop: T, at: Placement, opts?: { collide?: boolean; breakable?: boolean }): T;
  /**
   * Many of one prop for the price of one: every mesh of the prop `make` returns becomes one
   * instanced batch over all `spots`, each spot gets the prop's colliders, and each breaks by
   * itself (its instance vanishes and a real prop from `make` falls in its place, until it is
   * put back). Halos are drawn per spot; ask the builder for none (`makeLampPost({ halo: false,
   * pool: false })` is two draw calls for the whole row). `make` must return the same prop
   * every time.
   */
  row(make: () => PropLike, spots: readonly Placement[], opts?: { collide?: boolean; breakable?: boolean }): PropRow;
  /**
   * Drop a prop into the simulation as a loose body. Returns its handle (`reset()` sends it
   * home). Call `update` every frame: it is what lets drums come to rest (see `BodySpec.settle`).
   */
  spawn(prop: PropLike, at: Placement, opts?: DynamicOptions): DynamicHandle;
  /** Adopt something you positioned yourself (a label, a panel, a prop): parented, updated and disposed with the set. */
  add<T extends PropLike>(prop: T, parent?: THREE.Object3D): T;
  /**
   * A beacon pad plus its interactable: the pad lights up while the item is focused. The
   * handle can take the pad out of play and put it back (`setListed`), e.g. during a run.
   */
  beacon(item: Interactable, opts?: BeaconPadOptions): PlacedBeacon;
  /**
   * `beacon` for several items of one size and colour at once, drawn together (see
   * `makeBeaconPadRow`): for a place with many pads of a kind. No floating markers.
   */
  beacons(items: readonly Interactable[], opts?: { radius?: number; color?: string; focusGlow?: number }): BeaconPadRow;
  /** A cable lying on the terrain through the given [x, z] points. */
  cable(points: readonly (readonly [number, number])[], opts?: CableOptions): THREE.Group;
  /** Call from your system's `update`. */
  update(dt: number, elapsed: number): void;
  /** Send every loose prop back to where it was spawned. */
  reset(): void;
  /** Remove everything this set created: objects, colliders, bodies, interactables, textures. */
  dispose(): void;
}

/** Owns the props of one zone: placement, colliders, bodies, animation and clean-up. */
export function createPropSet(ctx: GameContext, name = 'props'): PropSet {
  configureProps(ctx);
  const group = new THREE.Group();
  group.name = name;
  ctx.scene.add(group);

  const items: PropLike[] = [];
  const animated: { update(dt: number, elapsed: number): void }[] = [];
  const colliders: RAPIER.Collider[] = [];
  const handles: DynamicHandle[] = [];
  const breaks: BreakableHandle[] = [];
  const interactables: string[] = [];
  /** Loose props that ask to be settled (`BodySpec.settle`), and how long each has been nearly still. */
  const settling: { body: RAPIER.RigidBody; still: number }[] = [];

  function adopt(prop: PropLike): void {
    items.push(prop);
    if (!(prop instanceof THREE.Object3D) && prop.update) animated.push(prop as { update(dt: number, elapsed: number): void });
  }

  const set: PropSet = {
    group,
    place(prop, at, opts) {
      const object = objectOf(prop);
      setOnGround(ctx, object, at);
      group.add(object);
      if (opts?.collide ?? true) {
        const breaking = opts?.breakable ?? true;
        colliders.push(
          ...addStaticColliders(ctx, object, (node, meta, made) => {
            if (breaking && meta.breakable && made.length > 0) breaks.push(registerBreakable(ctx, node, meta, meta.breakable, made));
          }),
        );
      }
      adopt(prop);
      return prop;
    },
    row(make, spots, opts) {
      const template = make();
      const root = objectOf(template);
      const meta = propMeta(root);
      const holder = new THREE.Group();
      holder.name = `${meta?.kind ?? 'prop'}-row`;
      group.add(holder);
      group.updateWorldMatrix(true, false);
      const fromWorld = new THREE.Matrix4().copy(group.matrixWorld).invert();

      // The prop at the origin: the world matrices of its parts are then their places in it.
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
      root.scale.setScalar(1);
      root.updateMatrixWorld(true);
      const batches: { mesh: THREE.InstancedMesh; local: THREE.Matrix4 }[] = [];
      const glints: { source: THREE.Sprite; local: THREE.Vector3; each: THREE.Sprite[] }[] = [];
      root.traverse((node) => {
        if (node instanceof THREE.Sprite) {
          glints.push({ source: node, local: node.getWorldPosition(new THREE.Vector3()), each: [] });
        } else if (node instanceof THREE.Mesh && !(node instanceof THREE.InstancedMesh) && !Array.isArray(node.material)) {
          const mesh = keepLive(new THREE.InstancedMesh(node.geometry as THREE.BufferGeometry, node.material as THREE.Material, spots.length));
          mesh.name = holder.name;
          mesh.castShadow = node.castShadow;
          mesh.receiveShadow = node.receiveShadow;
          mesh.renderOrder = node.renderOrder;
          holder.add(mesh);
          batches.push({ mesh, local: node.matrixWorld.clone() });
        }
      });

      const standing: THREE.Matrix4[] = [];
      const made: RAPIER.Collider[][] = [];
      const feet: THREE.Vector3[] = [];
      const collide = opts?.collide ?? true;
      spots.forEach((spot, i) => {
        // The prop itself stands on each spot in turn, to be measured and to leave its colliders.
        setOnGround(ctx, root, spot);
        root.updateMatrixWorld(true);
        const matrix = new THREE.Matrix4().multiplyMatrices(fromWorld, root.matrixWorld);
        standing.push(matrix);
        feet.push(root.position.clone());
        for (const batch of batches) batch.mesh.setMatrixAt(i, _rowMatrix.multiplyMatrices(matrix, batch.local));
        for (const glint of glints) {
          const sprite = new THREE.Sprite(glint.source.material);
          sprite.scale.copy(glint.source.scale).multiplyScalar(spot.scale ?? 1);
          sprite.position.copy(glint.local).applyMatrix4(matrix);
          holder.add(sprite);
          glint.each.push(sprite);
        }
        const mine = collide ? addStaticColliders(ctx, root) : [];
        colliders.push(...mine);
        made.push(mine);
      });
      for (const batch of batches) {
        batch.mesh.instanceMatrix.needsUpdate = true;
        batch.mesh.computeBoundingSphere();
      }

      const show = (i: number, on: boolean): void => {
        for (const batch of batches) {
          if (on) batch.mesh.setMatrixAt(i, _rowMatrix.multiplyMatrices(standing[i], batch.local));
          else batch.mesh.setMatrixAt(i, _rowMatrix.makeScale(0, 0, 0));
          batch.mesh.instanceMatrix.needsUpdate = true;
        }
        for (const glint of glints) glint.each[i].visible = on;
      };

      const rowBreaks: BreakableHandle[] = [];
      const spec = meta?.breakable;
      if (meta && spec && (opts?.breakable ?? true)) {
        spots.forEach((spot, i) => {
          if (made[i].length === 0) return;
          const scale = spot.scale ?? 1;
          const bounds = liveOptions(ctx, meta, spec, made[i], scale);
          let copy: PropLike | null = null;
          let live: LivePieces | null = null;
          const handle = ctx.breakables.add({
            kind: spec.kind,
            position: { x: feet[i].x, y: feet[i].y, z: feet[i].z },
            radius: bounds.radius ?? 0.3,
            height: bounds.height ?? 1,
            base: bounds.base,
            colliders: made[i],
            speed: spec.speed,
            carry: spec.carry,
            lit: spec.lit,
            shatter(hit) {
              // A real prop takes the instance's place for as long as it lies broken.
              copy = make();
              const object = objectOf(copy);
              const own = propMeta(object);
              if (!own?.breakable) return [];
              setOnGround(ctx, object, spot);
              group.add(object);
              live = livePieces(ctx, object, liveOptions(ctx, own, own.breakable, made[i], scale));
              show(i, false);
              return live.shatter(hit);
            },
            restore() {
              live?.restore();
              if (copy) {
                const object = objectOf(copy);
                object.removeFromParent();
                if (!(copy instanceof THREE.Object3D)) copy.dispose?.();
                disposeProp(object);
              }
              copy = live = null;
              show(i, true);
            },
          });
          rowBreaks.push(handle);
          breaks.push(handle);
        });
      }

      // Disposed with the set: the batches' instance buffers and whatever the prop itself owns.
      adopt({
        object: holder,
        update: template instanceof THREE.Object3D || !template.update ? undefined : (dt, elapsed) => template.update?.(dt, elapsed),
        dispose() {
          for (const batch of batches) batch.mesh.dispose();
          if (!(template instanceof THREE.Object3D)) template.dispose?.();
          disposeProp(root);
        },
      });
      return { object: holder, count: spots.length, handles: rowBreaks };
    },
    spawn(prop, at, opts) {
      const object = objectOf(prop);
      // A hair above the ground so the body does not start in contact and wake up.
      setOnGround(ctx, object, { ...at, y: (at.y ?? 0) + 0.02 });
      group.add(object);
      const handle = spawnProp(ctx, object, opts);
      handles.push(handle);
      if (propMeta(object)?.body?.settle) settling.push({ body: handle.body, still: 0 });
      adopt(prop);
      return handle;
    },
    add(prop, parent) {
      (parent ?? group).add(objectOf(prop));
      adopt(prop);
      return prop;
    },
    beacon(item, opts) {
      const pad = makeBeaconPad(opts);
      set.place(pad, { x: item.position.x, z: item.position.z }, { collide: false });
      const entry: Interactable = {
        ...item,
        onFocus: () => {
          pad.setActive(true);
          item.onFocus?.();
        },
        onBlur: () => {
          pad.setActive(false);
          item.onBlur?.();
        },
      };
      ctx.interactions.add(entry);
      interactables.push(item.id);
      let listed = true;
      return {
        object: pad.object,
        get active() {
          return pad.active;
        },
        setActive: pad.setActive,
        update: pad.update,
        get listed() {
          return listed;
        },
        setListed(on) {
          if (on === listed) return;
          listed = on;
          pad.object.visible = on;
          if (on) {
            ctx.interactions.add(entry);
          } else {
            ctx.interactions.remove(item.id);
            pad.setActive(false);
          }
        },
      };
    },
    beacons(list, opts) {
      const row = makeBeaconPadRow(
        list.map((item) => ({ x: item.position.x, y: ctx.terrain.heightAt(item.position.x, item.position.z), z: item.position.z })),
        opts,
      );
      group.add(row.object);
      adopt(row);
      list.forEach((item, index) => {
        ctx.interactions.add({
          ...item,
          onFocus: () => {
            row.setActive(index, true);
            item.onFocus?.();
          },
          onBlur: () => {
            row.setActive(index, false);
            item.onBlur?.();
          },
        });
        interactables.push(item.id);
      });
      return row;
    },
    cable(points, opts) {
      const radius = opts?.radius ?? 0.06;
      // Resample so the cable follows the ground between the given points.
      const path: Vec3Like[] = [];
      for (let i = 0; i < points.length; i++) {
        const [x, z] = points[i];
        if (i > 0) {
          const [px, pz] = points[i - 1];
          const steps = Math.max(1, Math.round(Math.hypot(x - px, z - pz) / 2));
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            const sx = px + (x - px) * t;
            const sz = pz + (z - pz) * t;
            path.push({ x: sx, y: ctx.terrain.heightAt(sx, sz) + radius, z: sz });
          }
        }
        path.push({ x, y: ctx.terrain.heightAt(x, z) + radius, z });
      }
      const cable = makeCableRun(path, opts);
      group.add(cable);
      adopt(cable);
      return cable;
    },
    update(dt, elapsed) {
      for (let i = 0; i < animated.length; i++) animated[i].update(dt, elapsed);
      for (let i = 0; i < settling.length; i++) {
        const item = settling[i];
        if (item.body.isSleeping()) {
          item.still = 0;
          continue;
        }
        const v = item.body.linvel();
        const w = item.body.angvel();
        // Slower than a drum can roll over one of its own edges: it is only rocking.
        const quiet = v.x * v.x + v.y * v.y + v.z * v.z < 0.0225 && w.x * w.x + w.y * w.y + w.z * w.z < 0.16;
        item.still = quiet ? item.still + dt : 0;
        if (item.still > 2) {
          item.body.sleep();
          item.still = 0;
        }
      }
    },
    reset() {
      for (const handle of handles) handle.reset();
    },
    dispose() {
      // First, while the colliders still exist: a broken prop is put back before it is forgotten.
      for (const handle of breaks) handle.remove();
      for (const id of interactables) ctx.interactions.remove(id);
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      for (const handle of handles) {
        ctx.physics.remove(handle);
        handle.object.removeFromParent();
      }
      for (const prop of items) {
        if (!(prop instanceof THREE.Object3D)) prop.dispose?.();
        disposeProp(objectOf(prop));
      }
      group.removeFromParent();
      items.length = animated.length = colliders.length = handles.length = breaks.length = interactables.length = settling.length = 0;
    },
  };
  return set;
}

/* =========================================================== static batching */

/** Mark an object so `StaticBatch.bake` leaves it and everything under it alone (it moves, or something animates it). */
export function keepLive<T extends THREE.Object3D>(object: T): T {
  object.userData.live = true;
  return object;
}

/**
 * What can be merged: the kit's lit paint and plain glow, which never change. Anything with a
 * texture, with transparency, with a decal offset or seen from both sides is per-instance
 * (labels, screens, light pools, cloth) and stays as it is.
 */
function bakeable(node: THREE.Object3D): node is THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh || !node.visible) return false;
  const material = node.material as THREE.Material | THREE.Material[];
  if (Array.isArray(material) || material.transparent || material.polygonOffset || material.side !== THREE.FrontSide) return false;
  if (material instanceof THREE.MeshStandardMaterial) return material.vertexColors && !material.map;
  return material instanceof THREE.MeshBasicMaterial && !material.map;
}

const _bake = new THREE.Matrix4();

/**
 * Merges everything in a place that stands still into one mesh per material, so that a dozen
 * props cost a handful of draw calls instead of two or three each.
 *
 *   const batch = new StaticBatch(props.group);
 *   batch.bake(props.place(makeGateway({ label }), at));   // place first: colliders come from the prop
 *   batch.sculpt(paintMaterial()).box(1, 2, 1, color);      // the place's own parts, in the parent's space
 *   batch.build();                                          // once, when everything is in
 *   …
 *   batch.dispose();                                        // from the system's dispose
 *
 * `bake` moves a placed prop's plain meshes into the batch and leaves the rest of it where it
 * is: its colliders, labels, screens, halos and the moving parts of animated props (the kit
 * marks those with `keepLive`; mark your own). Never bake a prop that was `spawn`ed.
 */
export class StaticBatch {
  private readonly buckets = new Map<string, { material: THREE.Material; cast: boolean; sculpt: Sculpt }>();
  private readonly meshes: THREE.Mesh[] = [];

  /** The merged meshes are added to `parent` and named `name`. */
  constructor(
    private readonly parent: THREE.Object3D,
    private readonly name = 'static-batch',
  ) {}

  /** The merged geometry under construction for a material, in the parent's space. `cast`: it throws shadows. */
  sculpt(material: THREE.Material, cast = true): Sculpt {
    const key = `${material.uuid}|${cast ? 1 : 0}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { material, cast, sculpt: new Sculpt() };
      this.buckets.set(key, bucket);
    }
    return bucket.sculpt;
  }

  /** Move the plain meshes of something that already stands where it belongs into the batch. */
  bake(prop: PropLike): void {
    const object = objectOf(prop);
    this.parent.updateWorldMatrix(true, false);
    object.updateWorldMatrix(true, true);
    const taken: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];
    const visit = (node: THREE.Object3D): void => {
      if (node.userData.live) return;
      if (bakeable(node)) taken.push(node);
      for (const child of node.children) visit(child);
    };
    visit(object);
    for (const mesh of taken) {
      _bake.copy(this.parent.matrixWorld).invert().multiply(mesh.matrixWorld);
      // The geometry belongs to the kit's shared cache: it is copied, never consumed.
      this.sculpt(mesh.material, mesh.castShadow).merge(mesh.geometry, _bake);
      mesh.removeFromParent();
    }
  }

  /** Create the merged meshes. Call once, after everything was added. */
  build(): void {
    for (const { material, cast, sculpt } of this.buckets.values()) {
      if (sculpt.triangles === 0) continue;
      const mesh = new THREE.Mesh(sculpt.build(), material);
      mesh.name = this.name;
      mesh.castShadow = cast;
      mesh.receiveShadow = material instanceof THREE.MeshStandardMaterial;
      this.parent.add(mesh);
      this.meshes.push(mesh);
    }
    this.buckets.clear();
  }

  /** Remove the merged meshes and release their geometry (the materials are shared and stay). */
  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.meshes.length = 0;
    this.buckets.clear();
  }
}

/* ============================================================== loose toys */
/* Light things the rover can shove around. `spawn` them; each is one draw call. */

export type CrateSize = 'small' | 'medium' | 'large';
export type CrateTone = 'hull' | 'orange' | 'teal' | 'dark';

const CRATE = {
  small: { edge: 0.7, mass: 5 },
  medium: { edge: 1, mass: 12 },
  large: { edge: 1.4, mass: 28 },
} as const;

/** Cargo crate: a framed cube with a strap over the lid. Edge 0.7 / 1.0 / 1.4 m. */
export function makeCrate(opts: { size?: CrateSize; tone?: CrateTone } = {}): THREE.Group {
  const size = opts.size ?? 'medium';
  const tone = opts.tone ?? 'hull';
  const { edge: e, mass } = CRATE[size];
  const { body } = parts(`crate|${size}|${tone}`, () => {
    const s = new Sculpt();
    const face = tone === 'hull' ? C.hull : tone === 'orange' ? C.orange : tone === 'teal' ? C.teal : C.trimLight;
    const strap = tone === 'hull' || tone === 'dark' ? C.orange : C.hull;
    const t = 0.11 * e;
    const inner = 0.95 * e;
    s.box(inner, inner, inner, face, { p: [0, e / 2, 0] });
    const o = (e - t) / 2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.box(t, e, t, C.trim, { p: [sx * o, e / 2, sz * o] });
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) s.box(e - 2 * t, t, t, C.trim, { p: [0, e / 2 + sy * o, sz * o] });
      for (const sx of [-1, 1]) s.box(t, t, e - 2 * t, C.trim, { p: [sx * o, e / 2 + sy * o, 0] });
    }
    const proud = inner / 2 + 0.008 * e;
    s.box(0.24 * e, 0.03 * e, e - 2 * t, strap, { p: [0, e / 2 + proud, 0] });
    for (const sz of [-1, 1]) s.box(0.24 * e, e - 2 * t, 0.03 * e, strap, { p: [0, e / 2, sz * proud] });
    for (const sx of [-1, 1]) s.box(0.03 * e, 0.1 * e, 0.36 * e, C.trim, { p: [sx * proud, e * 0.62, 0] });
    return { body: s.build() };
  });
  const group = new THREE.Group();
  group.add(painted(body));
  return finish(group, 'crate', [cBox(e / 2, e / 2, e / 2, [0, e / 2, 0])], {
    mass,
    friction: 0.7,
    restitution: 0.12,
    impact: 'crate',
  });
}

/** Fuel barrel, 0.84 m across and 1.15 m tall. Rolls when knocked over. */
export function makeBarrel(opts: { color?: string } = {}): THREE.Group {
  const color = opts.color ?? C.orange;
  const r = 0.42;
  const h = 1.15;
  const { body } = parts(`barrel|${color}`, () => {
    const s = new Sculpt();
    const n = seg(12, 8);
    s.cyl(r, r, h - 0.1, n, color, { p: [0, h / 2, 0] });
    s.cyl(r + 0.035, r + 0.035, 0.09, n, C.trim, { p: [0, 0.045, 0] });
    s.cyl(r + 0.035, r + 0.035, 0.09, n, C.trim, { p: [0, h - 0.045, 0] });
    s.cyl(r + 0.03, r + 0.03, 0.06, n, C.trim, { p: [0, h * 0.34, 0] });
    s.cyl(r + 0.03, r + 0.03, 0.06, n, C.trim, { p: [0, h * 0.66, 0] });
    s.cyl(r + 0.014, r + 0.014, h * 0.2, n, color === C.hull ? C.orange : C.hull, { p: [0, h * 0.5, 0] });
    s.cyl(r - 0.07, r - 0.07, 0.02, n, C.trimLight, { p: [0, h + 0.004, 0] });
    s.cyl(0.075, 0.075, 0.06, 6, C.hull, { p: [r * 0.5, h + 0.03, 0] });
    return { body: s.build() };
  });
  const group = new THREE.Group();
  group.add(painted(body));
  return finish(group, 'barrel', [cDrum(r + 0.03, h, 16)], {
    mass: 9,
    friction: 0.6,
    restitution: 0.2,
    angularDamping: 1,
    linearDamping: 0.12,
    impact: 'metal',
    settle: true,
  });
}

/** Gas canister with a valve guard, 0.6 m across and 1.05 m tall. */
export function makeCanister(opts: { color?: string } = {}): THREE.Group {
  const color = opts.color ?? C.teal;
  const r = 0.29;
  const { body } = parts(`canister|${color}`, () => {
    const s = new Sculpt();
    const n = seg(10, 8);
    s.cyl(r + 0.025, r + 0.025, 0.08, n, C.trim, { p: [0, 0.04, 0] });
    s.cyl(r, r, 0.62, n, C.hull, { p: [0, 0.39, 0] });
    s.cyl(r + 0.014, r + 0.014, 0.22, n, color, { p: [0, 0.42, 0] });
    s.cyl(r * 0.5, r, 0.2, n, color, { p: [0, 0.8, 0] });
    s.cyl(r * 0.36, r * 0.36, 0.08, n, C.trim, { p: [0, 0.93, 0] });
    s.cyl(r * 0.5, r * 0.5, 0.06, 6, C.foil, { p: [0, 0.99, 0] });
    for (const sx of [-1, 1]) s.box(0.045, 0.2, 0.045, C.trimLight, { p: [sx * r * 0.74, 0.96, 0] });
    s.box(r * 1.48 + 0.045, 0.045, 0.045, C.trimLight, { p: [0, 1.06, 0] });
    return { body: s.build() };
  });
  const group = new THREE.Group();
  group.add(painted(body));
  return finish(group, 'canister', [cDrum(r + 0.02, 1.06, 12)], {
    mass: 5,
    friction: 0.6,
    restitution: 0.22,
    angularDamping: 1,
    linearDamping: 0.12,
    impact: 'metal',
    settle: true,
  });
}

/**
 * Marker pylon: a 0.9 m banded cone on a square foot. Light enough to send flying. `spawn` it
 * as a loose toy, or `place` it as a marker that costs nothing until it is hit: it stands
 * still, is punted by anything faster than a crawl and is put back later (a breakable 'cone').
 */
export function makePylon(opts: { color?: string } = {}): THREE.Group {
  const color = opts.color ?? C.orange;
  const { body } = parts(`pylon|${color}`, () => {
    const s = new Sculpt();
    const n = seg(8, 6);
    s.box(0.6, 0.07, 0.6, C.trim, { p: [0, 0.035, 0] });
    s.cyl(0.165, 0.215, 0.28, n, color, { p: [0, 0.21, 0] });
    s.cyl(0.115, 0.165, 0.26, n, C.hull, { p: [0, 0.48, 0] });
    s.cyl(0.07, 0.115, 0.24, n, color, { p: [0, 0.73, 0] });
    s.cyl(0.08, 0.08, 0.05, n, C.trim, { p: [0, 0.875, 0] });
    return { body: s.build() };
  });
  const hull: number[] = [];
  for (const y of [0, 0.07]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) hull.push(sx * 0.3, y, sz * 0.3);
  ringPoints(hull, 0.08, 0.9, 4);
  const group = new THREE.Group();
  group.add(painted(body));
  return finish(
    group,
    'pylon',
    [cHull(hull)],
    {
      mass: 2.5,
      friction: 0.7,
      restitution: 0.3,
      angularDamping: 0.3,
      impact: 'soft',
    },
    { kind: 'cone' },
  );
}

/** A traffic cone to `place`: the pylon under the name of what it is used for. */
export const makeCone = makePylon;

/** Two-tone ball with a dark equator. Bouncy; default radius 0.55 m. */
export function makeBall(opts: { radius?: number; color?: string; color2?: string } = {}): THREE.Group {
  const r = opts.radius ?? 0.55;
  const top = opts.color ?? C.orange;
  const bottom = opts.color2 ?? C.hull;
  const { body } = parts(`ball|${top}|${bottom}`, () => {
    const s = new Sculpt();
    const n = seg(12, 8);
    // Nine rows: four per colour and one straddling the equator.
    const row = Math.PI / 9;
    s.ball(1, n, 4, top, undefined, 0, row * 4);
    s.ball(1, n, 1, C.trim, undefined, row * 4, row);
    s.ball(1, n, 4, bottom, undefined, row * 5, row * 4);
    return { body: s.build() };
  });
  const mesh = painted(body);
  mesh.scale.setScalar(r);
  mesh.position.y = r;
  const group = new THREE.Group();
  group.add(mesh);
  return finish(group, 'ball', [cBall(r, [0, r, 0])], {
    mass: Math.max(0.8, 2.5 * (r / 0.55) ** 3),
    friction: 0.6,
    restitution: 0.72,
    // Nothing else slows a rolling sphere; without this it wanders for half a minute before it sleeps.
    angularDamping: 0.9,
    linearDamping: 0.22,
    impact: 'ball',
  });
}

/** Where the pips of a domino half go, on a 3 × 3 grid, for 0 … 6. */
const PIPS: readonly (readonly (readonly [number, number])[])[] = [
  [],
  [[0, 0]],
  [[-1, 1], [1, -1]],
  [[-1, 1], [0, 0], [1, -1]],
  [[-1, 1], [1, 1], [-1, -1], [1, -1]],
  [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]],
  [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]],
];

/**
 * Domino slab, 0.62 × 1.24 × 0.2 m, with pips front and back. It topples along its heading,
 * so a run of them set ~0.8 m apart along a path falls like dominoes should.
 */
export function makeDomino(opts: { pips?: readonly [number, number] } = {}): THREE.Group {
  const upper = Math.min(6, Math.max(0, Math.round(opts.pips?.[0] ?? 3)));
  const lower = Math.min(6, Math.max(0, Math.round(opts.pips?.[1] ?? 5)));
  const w = 0.62;
  const h = 1.24;
  const d = 0.2;
  const { body } = parts(`domino|${upper}|${lower}`, () => {
    const s = new Sculpt();
    s.box(w, h, d, C.trim, { p: [0, h / 2, 0] });
    s.box(w - 0.08, h - 0.08, d + 0.024, C.hull, { p: [0, h / 2, 0] });
    s.box(w - 0.08, 0.04, d + 0.04, C.trim, { p: [0, h / 2, 0] });
    // A pip is one painted square, 4 mm proud of the face plate, not a raised block: a run of
    // 54 slabs carried 560 blocks (6,720 triangles a pass, and the Moon's lower tiers were over
    // their rows); as squares they are 1,120, and from a rover's distance nothing else changes.
    for (const side of [-1, 1]) {
      const z = side * ((d + 0.024) / 2 + 0.004);
      const r: [number, number, number] = [0, side < 0 ? Math.PI : 0, 0];
      for (const [x, y] of PIPS[upper]) s.add(new THREE.PlaneGeometry(0.09, 0.09), C.orange, { p: [x * 0.155 * side, h * 0.75 + y * 0.155, z], r });
      for (const [x, y] of PIPS[lower]) s.add(new THREE.PlaneGeometry(0.09, 0.09), C.teal, { p: [x * 0.155 * side, h * 0.25 + y * 0.155, z], r });
    }
    return { body: s.build() };
  });
  const group = new THREE.Group();
  group.add(painted(body));
  return finish(group, 'domino', [cBox(w / 2, h / 2, d / 2, [0, h / 2, 0])], {
    mass: 4,
    friction: 0.55,
    restitution: 0.05,
    angularDamping: 0.15,
    impact: 'crate',
  });
}

/** Supply pod: a stubby drop capsule with a foil belt and status lights. 1.25 m across, 1.5 m tall. */
export function makeSupplyPod(opts: { color?: string } = {}): THREE.Group {
  const color = opts.color ?? C.orange;
  const R = 0.62;
  const sides = 8;
  const geo = parts(`pod|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const apothem = R * Math.cos(Math.PI / sides);
    s.cyl(R, 0.42, 0.26, sides, C.trim, { p: [0, 0.13, 0] });
    s.cyl(R, R, 0.66, sides, C.hull, { p: [0, 0.59, 0] });
    s.cyl(R + 0.016, R + 0.016, 0.2, sides, C.foil, { p: [0, 0.42, 0] });
    s.cyl(0.36, R, 0.34, sides, color, { p: [0, 1.09, 0] });
    s.cyl(0.3, 0.36, 0.1, sides, C.trim, { p: [0, 1.31, 0] });
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      s.box(0.09, 0.62, 0.07, C.shade, { p: [Math.sin(a) * (apothem + 0.02), 0.6, Math.cos(a) * (apothem + 0.02)], r: [0, a, 0] });
    }
    for (const side of [-1, 1]) {
      s.box(0.36, 0.34, 0.05, C.shade, { p: [0, 0.68, side * (apothem + 0.012)] });
      s.box(0.05, 0.16, 0.05, C.trim, { p: [0.1, 0.68, side * (apothem + 0.04)] });
      l.box(0.22, 0.05, 0.04, '#ffffff', { p: [0, 0.89, side * (apothem + 0.012)] });
    }
    for (const sx of [-1, 1]) s.box(0.045, 0.16, 0.045, C.trimLight, { p: [sx * 0.15, 1.43, 0] });
    s.box(0.345, 0.045, 0.045, C.trimLight, { p: [0, 1.5, 0] });
    return { body: s.build(), lights: l.build() };
  });
  const hull: number[] = [];
  ringPoints(hull, 0.42, 0, sides, Math.PI / sides);
  ringPoints(hull, R, 0.26, sides, Math.PI / sides);
  ringPoints(hull, R, 0.92, sides, Math.PI / sides);
  ringPoints(hull, 0.3, 1.36, sides, Math.PI / sides);
  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.lights, C.teal, 1.5));
  return finish(group, 'supply-pod', [cHull(hull)], { mass: 22, friction: 0.7, restitution: 0.15, impact: 'metal' });
}

/* ================================================================== nature */

/** How many rock shapes there are: a seed picks one of them (the workshop on Ceres says so on its seed dial). */
export const ROCK_VARIANTS = 12;
const variantOf = (seed: number | undefined): number => (((seed ?? 0) % ROCK_VARIANTS) + ROCK_VARIANTS) % ROCK_VARIANTS;

/** The colours a rock is painted in. The kit's own are the moon's. */
export interface RockTones {
  /** The rock itself, and its undersides and clefts. */
  base: string;
  dark: string;
  /** The dust lying on its top. Default: the base colour, a little paler. */
  dust?: string;
}

const tonesKey = (tones: RockTones | undefined): string => (tones ? `|${tones.base}|${tones.dark}|${tones.dust ?? ''}` : '');

const worldTones = new Map<WorldId, RockTones>();

/**
 * This world's rock colours, from its ground palette: rock, its dark clefts, and the pale
 * ground as the dust on top. Hand them to `makeRock`, `makeBoulders` and the dressing, and a
 * pack gets "this world's rocks" without naming a colour. Undefined for the moon, whose rocks
 * are the kit's own (so its geometry and its cache keys stay what they were). The same object
 * on every call. Tones are part of the geometry (vertex colours): one material, one program,
 * about 105 kB of cached shapes per world that uses them.
 */
export function rockTones(world: WorldId): RockTones | undefined {
  if (world === 'moon') return undefined;
  let tones = worldTones.get(world);
  if (!tones) {
    const ground = WORLDS[world].ground;
    tones = { base: ground.rock, dark: ground.rockDark, dust: ground.groundLight };
    worldTones.set(world, tones);
  }
  return tones;
}

/**
 * A pebble: the rock recipe on a 20-face solid, since nobody sees more on a thing this small.
 * Unit size, flat-bottomed, in a world's `tones` (the moon's without). Cached like the rocks;
 * meant to be instanced, with the instance colour as a gain on its own colours.
 */
export function pebbleGeometry(variant = 0, tones?: RockTones): THREE.BufferGeometry {
  return parts(`pebble|${variant}${tonesKey(tones)}`, () => {
    const rand = rng(variant * 131 + 7);
    const geometry = new THREE.IcosahedronGeometry(1, 0);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const sx = 0.8 + rand() * 0.5;
    const sy = 0.5 + rand() * 0.3;
    const sz = 0.8 + rand() * 0.5;
    const phase = rand() * 40;
    for (let i = 0; i < position.count; i++) {
      _a.fromBufferAttribute(position, i);
      // Hash the corner itself so the copies of a shared corner move together.
      const h = Math.sin(Math.round(_a.x * 100) * 0.129 + Math.round(_a.y * 100) * 0.782 + Math.round(_a.z * 100) * 0.377 + phase) * 43758.5453;
      _a.multiplyScalar(0.8 + (h - Math.floor(h)) * 0.4);
      position.setXYZ(i, _a.x * sx, Math.max(_a.y * sy, -0.2) + 0.16, _a.z * sz);
    }
    geometry.computeVertexNormals();
    const normal = geometry.getAttribute('normal');
    const colors = new Float32Array(position.count * 3);
    const base = new THREE.Color(tones?.base ?? C.rock);
    const dark = new THREE.Color(tones?.dark ?? C.rockDark);
    const dust = tones ? (tones.dust ? new THREE.Color(tones.dust) : base.clone().lerp(new THREE.Color('#ffffff'), 0.3)) : new THREE.Color(C.dust);
    for (let face = 0; face < position.count; face += 3) {
      const up = normal.getY(face);
      _sc.copy(base).lerp(dark, THREE.MathUtils.clamp(0.32 - up * 0.55, 0, 0.8));
      if (up > 0.5) _sc.lerp(dust, (up - 0.5) * 0.8);
      _sc.multiplyScalar(0.94 + rand() * 0.12);
      for (let k = 0; k < 3; k++) colors.set([_sc.r, _sc.g, _sc.b], (face + k) * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.deleteAttribute('uv');
    geometry.computeBoundingSphere();
    return { body: geometry };
  }).body;
}

/** Unit-size irregular rock, flat-bottomed and sunk a little into the ground; hull points in userData.hull. */
function rockGeometry(variant: number, tones?: RockTones): THREE.BufferGeometry {
  return parts(`rock|${variant}${tonesKey(tones)}`, () => {
    const rand = rng(variant * 31 + 5);
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const sx = 0.8 + rand() * 0.45;
    const sy = 0.55 + rand() * 0.3;
    const sz = 0.8 + rand() * 0.45;
    const phase = rand() * 40;
    const unique = new Map<string, number[]>();
    for (let i = 0; i < position.count; i++) {
      _a.fromBufferAttribute(position, i);
      // Hash the rounded corner so the copies of a shared corner move together (no cracks).
      const kx = Math.round(_a.x * 1000);
      const ky = Math.round(_a.y * 1000);
      const kz = Math.round(_a.z * 1000);
      const h = Math.sin(kx * 0.0129898 + ky * 0.078233 + kz * 0.037719 + phase) * 43758.5453;
      _a.multiplyScalar(0.78 + (h - Math.floor(h)) * 0.44);
      const x = _a.x * sx;
      const y = Math.max(_a.y * sy, -0.28) + 0.22;
      const z = _a.z * sz;
      position.setXYZ(i, x, y, z);
      unique.set(`${kx},${ky},${kz}`, [x, y, z]);
    }
    geometry.computeVertexNormals();
    const normal = geometry.getAttribute('normal');
    const colors = new Float32Array(position.count * 3);
    const base = new THREE.Color(tones?.base ?? C.rock);
    const dark = new THREE.Color(tones?.dark ?? C.rockDark);
    const dust = tones ? (tones.dust ? new THREE.Color(tones.dust) : base.clone().lerp(new THREE.Color('#ffffff'), 0.3)) : new THREE.Color(C.dust);
    for (let face = 0; face < position.count; face += 3) {
      const up = normal.getY(face);
      _sc.copy(base).lerp(dark, THREE.MathUtils.clamp(0.32 - up * 0.55, 0, 0.8));
      if (up > 0.5) _sc.lerp(dust, (up - 0.5) * 0.8);
      _sc.multiplyScalar(0.94 + rand() * 0.12);
      for (let k = 0; k < 3; k++) colors.set([_sc.r, _sc.g, _sc.b], (face + k) * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.deleteAttribute('uv');
    geometry.userData.hull = new Float32Array([...unique.values()].flat());
    geometry.computeBoundingSphere();
    return { body: geometry };
  }).body;
}

export const ROCK_SIZE = { small: 0.45, medium: 1, large: 2 } as const;

/** A standing rock lower than this (metres) passes under the rover or is rolled over; a taller one can carry it. */
const ROCK_CARRIES = 0.5;

/**
 * Collider of a rock that stands still, from its hull points at their real size. A hull that
 * follows the rock is a dome: the rover's wheels ride up one about a metre across and it comes
 * to rest on top with its wheels in the air, and a bigger one is a launch ramp. So a rock tall
 * enough for that stands on a sheer wall of its own outline, at least 0.9 m tall, like the
 * rocks of a pile (see `pileColliders`): it stops the rover and never carries it. Lower rocks
 * keep the dome, and so do loose rocks of any size, which are pushed along, not climbed.
 */
function standingRock(points: Float32Array): ColliderSpec {
  let top = 0;
  for (let k = 1; k < points.length; k += 3) top = Math.max(top, points[k]);
  if (top < ROCK_CARRIES) return cHull(points);
  const wall = Math.max(top * 0.62, 0.9);
  const hull: number[] = [];
  // Down into the ground: rocks are sunk a little and stand on slopes.
  for (const [x, z] of outlineOf(points)) hull.push(x, -0.3 * top, z, x, wall, z);
  for (let k = 0; k < points.length; k += 3) {
    if (points[k + 1] > wall) hull.push(points[k], points[k + 1], points[k + 2]);
  }
  return cHull(new Float32Array(hull));
}

/**
 * Irregular low-poly rock. `size` is roughly its radius in metres (or 'small' | 'medium' | 'large');
 * `seed` picks one of twelve shapes. `place` it as scenery or `spawn` it as a loose rock. Placed,
 * a rock half a metre tall or more is an obstacle with sheer sides (see `standingRock`).
 * `tones` paints it for another world: `makeRock({ tones: rockTones('venus') })`.
 */
export function makeRock(opts: { size?: number | keyof typeof ROCK_SIZE; seed?: number; tones?: RockTones } = {}): THREE.Group {
  const size = typeof opts.size === 'string' ? ROCK_SIZE[opts.size] : (opts.size ?? 1);
  const geometry = rockGeometry(variantOf(opts.seed), opts.tones);
  const mesh = painted(geometry);
  mesh.scale.setScalar(size);
  const group = new THREE.Group();
  group.add(mesh);
  const hull = Float32Array.from(geometry.userData.hull as Float32Array, (v) => v * size);
  finish(group, 'rock', [cHull(hull)], {
    mass: THREE.MathUtils.clamp(30 * size ** 3, 1.5, 600),
    friction: 0.85,
    restitution: 0.08,
    impact: 'rock',
  });
  const meta = propMeta(group);
  if (meta) meta.fixed = [standingRock(hull)];
  return group;
}

/** Corners of the convex outline of `points` (x, y, z triples) seen from above, as [x, z]. */
function outlineOf(points: ArrayLike<number>): [number, number][] {
  const flat: [number, number][] = [];
  for (let i = 0; i < points.length; i += 3) flat.push([points[i], points[i + 2]]);
  flat.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const turn = (o: [number, number], p: [number, number], q: [number, number]): number => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const outline: [number, number][] = [];
  // Andrew's monotone chain: the lower run, then the upper run.
  for (const run of [flat, [...flat].reverse()]) {
    const start = outline.length;
    for (const point of run) {
      while (outline.length >= start + 2 && turn(outline[outline.length - 2], outline[outline.length - 1], point) <= 0) outline.pop();
      outline.push(point);
    }
    outline.pop();
  }
  return outline;
}

/** One rock of a pile, at size 1 and in the pile's space. The first rock is the big one in the middle. */
interface PileRock {
  points: Float32Array;
  outline: [number, number][];
  top: number;
}

/**
 * Colliders of a boulder pile: one per rock, shaped to stop a vehicle and never to carry one.
 * Hulls that followed the rocks were domes; the rover's wheels rode up the small ones, and it
 * came down across two of them with its wheels in the air. So every rock stands on a sheer
 * wall of its own outline, tall enough to meet the rover's nose whatever the size of the pile,
 * and the gap between each small rock and the big one is roofed over up to the big one's crown:
 * nothing to climb, and nowhere on top to settle except a slope with the wheels on it.
 */
function pileColliders(rocks: readonly PileRock[], size: number): ColliderSpec[] {
  const minWall = 0.9 / size;
  const middle = rocks[0];
  const crown: number[] = [];
  for (let k = 0; k < middle.points.length; k += 3) {
    if (middle.points[k + 1] >= middle.top * 0.8) crown.push(middle.points[k], middle.points[k + 1], middle.points[k + 2]);
  }
  return rocks.map((rock, i) => {
    const wall = Math.max(rock.top * 0.62, minWall);
    const hull: number[] = [];
    // Down into the ground: piles are sunk a little and stand on slopes.
    for (const [x, z] of rock.outline) hull.push(x, -0.3, z, x, wall, z);
    for (let k = 0; k < rock.points.length; k += 3) {
      if (rock.points[k + 1] > wall) hull.push(rock.points[k], rock.points[k + 1], rock.points[k + 2]);
    }
    if (i > 0) hull.push(...crown);
    return cHull(Float32Array.from(hull, (v) => v * size));
  });
}

/**
 * A pile of four or five boulders around a big one, about 5 m across at size 1. One draw call.
 * It is an obstacle: its colliders are sheer (see `pileColliders`), so a rover that drives into
 * it is stopped or turned aside, at any size. `tones` as for `makeRock`.
 */
export function makeBoulders(opts: { seed?: number; size?: number; tones?: RockTones } = {}): THREE.Group {
  const variant = variantOf(opts.seed);
  const size = opts.size ?? 1;
  const tones = opts.tones;
  const { body } = parts(`boulders|${variant}${tonesKey(tones)}`, () => {
    const rand = rng(variant * 17 + 3);
    const s = new Sculpt();
    const rocks: PileRock[] = [];
    const count = 4 + (rand() < 0.5 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const centre = i === 0;
      const angle = (i / (count - 1)) * TAU + rand() * 0.8;
      const reach = centre ? 0 : 1.45 + rand() * 0.75;
      const scale = centre ? 1.3 + rand() * 0.35 : 0.45 + rand() * 0.5;
      const yaw = rand() * TAU;
      const x = Math.cos(angle) * reach;
      const z = Math.sin(angle) * reach;
      const rock = rockGeometry((variant + i * 5 + 1) % ROCK_VARIANTS, tones);
      const source = rock.userData.hull as Float32Array;
      const points = new Float32Array(source.length);
      let top = 0;
      for (let k = 0; k < source.length; k += 3) {
        _a.set(source[k], source[k + 1], source[k + 2]).multiplyScalar(scale).applyAxisAngle(UP, yaw);
        points[k] = _a.x + x;
        points[k + 1] = _a.y;
        points[k + 2] = _a.z + z;
        top = Math.max(top, _a.y);
      }
      rocks.push({ points, outline: outlineOf(points), top });
      s.add(rock.clone(), null, { p: [x, 0, z], r: [0, yaw, 0], s: scale });
    }
    const geometry = s.build();
    geometry.userData.rocks = rocks;
    return { body: geometry };
  });
  const mesh = painted(body);
  mesh.scale.setScalar(size);
  const group = new THREE.Group();
  group.add(mesh);
  return finish(group, 'boulders', pileColliders(body.userData.rocks as PileRock[], size));
}

export interface Crystal {
  object: THREE.Group;
  /** Idle shimmer of the core; brighter while active. */
  update(dt: number, elapsed: number): void;
  /** Light the crystal up (e.g. while its interactable is focused). */
  setActive(on: boolean): void;
}

interface CrystalOptions {
  /** Glow colour. Default hologram teal. */
  color?: string;
  /** Height of the tallest shard in metres. */
  height?: number;
  /** Picks one of eight arrangements. */
  seed?: number;
}

function crystal(kind: string, shards: number, spread: number, opts: CrystalOptions, defaultHeight: number): Crystal {
  const color = opts.color ?? C.teal;
  const height = opts.height ?? defaultHeight;
  const variant = (((opts.seed ?? 0) % 8) + 8) % 8;
  // Built at unit height and scaled, so every height shares the same geometry.
  const geo = parts(`${kind}|${variant}`, () => {
    const rand = rng(variant * 13 + shards);
    const shell = new Sculpt();
    const core = new Sculpt();
    const base = new Sculpt();
    const sides = 6;
    for (let i = 0; i < shards; i++) {
      const main = i === 0;
      const angle = (i / Math.max(1, shards - 1)) * TAU + rand() * 0.9;
      const reach = main ? 0 : spread * (0.45 + 0.55 * rand());
      const h = main ? 1 : 0.26 + 0.4 * rand();
      const r = h * (main ? 0.15 : 0.17 + 0.06 * rand());
      const lean = main ? 0.06 : 0.22 + 0.4 * rand();
      const xf: Xf = {
        p: [Math.sin(angle) * reach, 0, Math.cos(angle) * reach],
        r: [lean * Math.cos(angle), rand() * TAU, -lean * Math.sin(angle)],
      };
      shell.lathe([[r * 0.7, -0.08], [r, h * 0.56], [r * 0.6, h * 0.84], [0.0005, h]], sides, '#ffffff', xf);
      core.lathe([[r * 0.3, 0], [r * 0.46, h * 0.5], [r * 0.24, h * 0.72], [0.0005, h * 0.86]], sides, '#ffffff', xf);
    }
    const stones = shards > 3 ? 6 : 3;
    for (let i = 0; i < stones; i++) {
      const angle = (i / stones) * TAU + rand();
      const reach = spread * (0.75 + rand() * 0.5);
      const scale = (0.1 + rand() * 0.09) * (shards > 3 ? 1.25 : 1);
      base.add(rockGeometry((variant + i * 3) % ROCK_VARIANTS).clone(), null, {
        p: [Math.sin(angle) * reach, -0.01, Math.cos(angle) * reach],
        r: [0, rand() * TAU, 0],
        s: scale,
      });
    }
    return { shell: shell.build(), core: core.build(), base: base.build() };
  });

  const shellMesh = new THREE.Mesh(
    geo.shell,
    mat(color, { transparent: true, opacity: 0.6, roughness: 0.25, emissive: color, emissiveIntensity: 0.5 }),
  );
  shellMesh.castShadow = true;
  const coreMaterial = glow(color, 1).clone();
  const coreMesh = new THREE.Mesh(geo.core, coreMaterial);
  const inner = new THREE.Group();
  inner.add(painted(geo.base), coreMesh, shellMesh);
  inner.scale.setScalar(height);
  const group = new THREE.Group();
  group.add(inner);

  const colliders: ColliderSpec[] = [cCyl(height * 0.46, height * 0.15, [0, height * 0.46, 0])];
  if (shards > 3) colliders.push(cCyl(height * 0.14, height * spread * 0.8, [0, height * 0.14, 0]));
  finish(group, kind, colliders);
  own(group, coreMaterial);

  const tint = new THREE.Color(color);
  const phase = variant * 1.7 + shards;
  let active = 0;
  let target = 0;
  coreMaterial.color.copy(tint).multiplyScalar(1.7);
  return {
    object: group,
    setActive(on) {
      target = on ? 1 : 0;
    },
    update(dt, elapsed) {
      active += (target - active) * (1 - Math.exp(-dt * 6));
      const shimmer = KIT.reducedMotion ? 0 : Math.sin(elapsed * 1.3 + phase) * 0.3;
      coreMaterial.color.copy(tint).multiplyScalar(1.7 + shimmer + active * 1.6);
    },
  };
}

/** A single glowing crystal with a couple of small shards at its foot. Default 2.2 m tall. */
export function makeCrystal(opts: CrystalOptions = {}): Crystal {
  return crystal('crystal', 3, 0.17, opts, 2.2);
}

/** A cluster of seven crystals leaning out of a ring of stones. Default 3.2 m tall, ~3 m across. */
export function makeCrystalCluster(opts: CrystalOptions = {}): Crystal {
  return crystal('crystal-cluster', 7, 0.42, opts, 3.2);
}

/* ========================================================== infrastructure */

/** Soft pool of light on the ground under a lamp (additive, unit radius). */
function poolMesh(color: string, radius: number, opacity: number): THREE.Mesh {
  const { disc } = parts('pool', () => {
    const s = new Sculpt();
    s.sector(0, 0.4, 0, TAU, '#ffffff').sector(0.4, 1, 0, TAU, '#ffffff');
    s.fade((x, _y, z) => (1 - Math.min(1, Math.hypot(x, z))) ** 2);
    return { disc: s.build() };
  });
  const material = ownMaterial(`pool|${color}|${opacity}`, () => {
    const m = holo(color, opacity).clone();
    m.vertexColors = true;
    // The pool lies on the ground: keep it from z-fighting with the terrain.
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
    return m;
  });
  const mesh = new THREE.Mesh(disc, material);
  mesh.scale.set(radius, 1, radius);
  mesh.position.y = 0.04;
  return mesh;
}

/**
 * The lamp post's halo and its pool of light, for a lamp of your own: the same sprite and the
 * same disc, so they draw with what the kit's lamps already draw with. `size` is the halo's
 * diameter and `radius` the pool's, in metres. Neither has a collider; both are shared-material
 * objects, so hide them (never tint them) when the lamp goes out.
 */
export function makeHalo(color: string, size = 1.7, opacity = 0.42): THREE.Sprite {
  return halo(color, size, opacity);
}

export function makeLightPool(color: string, radius = 2.8, opacity = 0.26): THREE.Mesh {
  return poolMesh(color, radius, opacity);
}

/** What a lit part is swapped to when its lamp is broken: the same colour, all but out. */
const DARK = 0.1;

/**
 * Lamp post with a glowing lantern head (no real light: the glow, a halo and a pool on the
 * ground sell it). Default 4.6 m tall. `halo: false` and `pool: false` leave those two out.
 * Rammed, it snaps just above its foot: the stump stays, the shaft and head fall as one and
 * the lantern goes dark.
 */
export function makeLampPost(opts: { height?: number; color?: string; pool?: boolean; halo?: boolean } = {}): THREE.Group {
  const H = opts.height ?? 4.6;
  const color = opts.color ?? C.yellow;
  const geo = parts(`lamp|${H}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    s.box(0.46, 0.24, 0.46, C.trim, { p: [0, 0.12, 0] });
    s.box(0.3, 0.1, 0.3, C.hull, { p: [0, 0.29, 0] });
    s.cyl(0.06, 0.085, H - 0.84, 6, C.trimLight, { p: [0, 0.34 + (H - 0.84) / 2, 0] });
    s.cyl(0.105, 0.105, 0.14, 6, C.orange, { p: [0, 1.25, 0] });
    s.cyl(0.13, 0.09, 0.14, 8, C.trim, { p: [0, H - 0.43, 0] });
    s.cyl(0.14, 0.4, 0.17, 8, C.hull, { p: [0, H - 0.025, 0] });
    s.cyl(0.43, 0.43, 0.045, 8, C.trim, { p: [0, H - 0.115, 0] });
    s.cyl(0.015, 0.03, 0.32, 4, C.trim, { p: [0, H + 0.21, 0] });
    l.cyl(0.21, 0.16, 0.25, 8, '#ffffff', { p: [0, H - 0.26, 0] });
    return { body: s.build(), lamp: l.build() };
  });
  const group = new THREE.Group();
  const body = painted(geo.body);
  const lantern = lit(geo.lamp, color, 1.9);
  group.add(body, lantern);
  const glare = (opts.halo ?? true) ? halo(color, 1.7, 0.42) : null;
  if (glare) {
    glare.position.y = H - 0.26;
    group.add(glare);
  }
  const pool = (opts.pool ?? KIT.lod > 0) ? poolMesh(color, 2.8, 0.26) : null;
  if (pool) group.add(pool);
  let stump: THREE.Mesh | null = null;
  return finish(group, 'lamp-post', [cCyl(H / 2, 0.12, [0, H / 2, 0]), cBox(0.23, 0.12, 0.23, [0, 0.12, 0])], undefined, {
    kind: 'post',
    lit: true,
    mass: 14,
    // The shaft, and the hood that keeps the fallen head off the ground.
    shapes: [cPrism(0.09, 0.44, H - 0.45, 6), cPrism(0.4, H - 0.42, H + 0.06, 8)],
    onBreak() {
      const broken = parts(`lamp-broken|${H}`, () => {
        const foot = new Sculpt();
        foot.box(0.46, 0.24, 0.46, C.trim, { p: [0, 0.12, 0] });
        foot.box(0.3, 0.1, 0.3, C.hull, { p: [0, 0.29, 0] });
        foot.cyl(0.075, 0.085, 0.09, 6, C.trimLight, { p: [0, 0.385, 0] });
        foot.cyl(0.02, 0.06, 0.07, 5, C.trim, { p: [0.012, 0.45, 0.008], r: [0.3, 0, 0.35] });
        const pole = new Sculpt();
        pole.cyl(0.03, 0.07, 0.07, 5, C.trim, { p: [0, 0.42, 0] });
        pole.cyl(0.06, 0.084, H - 0.95, 6, C.trimLight, { p: [0, 0.45 + (H - 0.95) / 2, 0] });
        pole.cyl(0.105, 0.105, 0.14, 6, C.orange, { p: [0, 1.25, 0] });
        pole.cyl(0.13, 0.09, 0.14, 8, C.trim, { p: [0, H - 0.43, 0] });
        pole.cyl(0.14, 0.4, 0.17, 8, C.hull, { p: [0, H - 0.025, 0] });
        pole.cyl(0.43, 0.43, 0.045, 8, C.trim, { p: [0, H - 0.115, 0] });
        pole.cyl(0.015, 0.03, 0.32, 4, C.trim, { p: [0, H + 0.21, 0] });
        return { stump: foot.build(), pole: pole.build() };
      });
      body.geometry = broken.pole;
      // The shared glow materials are never touched: the lantern is handed a dark one.
      lantern.material = glow(color, DARK);
      if (glare) glare.visible = false;
      if (pool) pool.visible = false;
      stump ??= painted(broken.stump);
      return stump;
    },
    onRestore() {
      body.geometry = geo.body;
      lantern.material = glow(color, 1.9);
      if (glare) glare.visible = true;
      if (pool) pool.visible = true;
    },
  });
}

/**
 * Low light strip for lining a path or a pad edge. Runs along Z (its heading is the direction
 * of the run), 7 cm high, no collider: drive straight over it.
 */
export function makeLightStrip(opts: { length?: number; color?: string; width?: number; dashes?: number } = {}): THREE.Group {
  const length = opts.length ?? 3;
  const width = opts.width ?? 0.24;
  const dashes = Math.max(0, Math.round(opts.dashes ?? 0));
  const geo = parts(`strip|${length}|${width}|${dashes}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    s.box(width, 0.07, length, C.trim, { p: [0, 0.035, 0] });
    for (const end of [-1, 1]) s.box(width + 0.05, 0.09, 0.12, C.hull, { p: [0, 0.045, end * (length / 2 - 0.06)] });
    const run = length - 0.36;
    if (dashes > 1) {
      const pitch = run / dashes;
      for (let i = 0; i < dashes; i++) l.box(width * 0.46, 0.03, pitch * 0.62, '#ffffff', { p: [0, 0.082, -run / 2 + (i + 0.5) * pitch] });
    } else {
      l.box(width * 0.46, 0.03, run, '#ffffff', { p: [0, 0.082, 0] });
    }
    return { body: s.build(), lamp: l.build() };
  });
  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.lamp, opts.color ?? C.teal, 1.7));
  return finish(group, 'light-strip');
}

export interface SignBoard {
  text: string;
  /** Where the arrow points: a heading relative to the post's own front. Default 0 (straight ahead, -Z). */
  direction?: number;
  /** Board colour. Default hull white. */
  color?: string;
}

/**
 * Fingerpost: a pole carrying one arrow board per entry, each pointing its own way and readable
 * from both sides. Leave the post unrotated and `direction` is simply `headingTo(post, target)`.
 * Rammed, it snaps above its foot and falls with its boards.
 */
export function makeSignpost(opts: { boards: readonly SignBoard[]; height?: number }): THREE.Group {
  const H = opts.height ?? Math.max(3, 2.3 + opts.boards.length * 0.76);
  const pole = parts(`signpost|${H}`, () => {
    const s = new Sculpt();
    s.box(0.5, 0.22, 0.5, C.trim, { p: [0, 0.11, 0] });
    s.box(0.32, 0.1, 0.32, C.hull, { p: [0, 0.27, 0] });
    s.cyl(0.07, 0.085, H - 0.22, 6, C.trimLight, { p: [0, 0.22 + (H - 0.22) / 2, 0] });
    s.cyl(0.11, 0.11, 0.08, 6, C.orange, { p: [0, H + 0.04, 0] });
    s.cyl(0.002, 0.085, 0.16, 6, C.orange, { p: [0, H + 0.16, 0] });
    return { body: s.build() };
  });
  const group = new THREE.Group();
  const body = painted(pole.body);
  group.add(body);
  // The falling body: the shaft, and a thin slab per board so that it comes to rest on the flat of them.
  const falling: ColliderSpec[] = [cPrism(0.1, 0.44, H + 0.2, 6)];
  let stump: THREE.Mesh | null = null;
  finish(group, 'signpost', [cCyl(H / 2, 0.1, [0, H / 2, 0]), cBox(0.25, 0.11, 0.25, [0, 0.11, 0])], undefined, {
    kind: 'sign',
    mass: 16,
    shapes: falling,
    onBreak() {
      const broken = parts(`signpost-broken|${H}`, () => {
        const foot = new Sculpt();
        foot.box(0.5, 0.22, 0.5, C.trim, { p: [0, 0.11, 0] });
        foot.box(0.32, 0.1, 0.32, C.hull, { p: [0, 0.27, 0] });
        foot.cyl(0.08, 0.085, 0.07, 6, C.trimLight, { p: [0, 0.355, 0] });
        foot.cyl(0.02, 0.06, 0.07, 5, C.trim, { p: [0.012, 0.42, 0.008], r: [0.3, 0, 0.35] });
        const shaft = new Sculpt();
        shaft.cyl(0.03, 0.07, 0.07, 5, C.trim, { p: [0, 0.42, 0] });
        shaft.cyl(0.07, 0.084, H - 0.45, 6, C.trimLight, { p: [0, 0.45 + (H - 0.45) / 2, 0] });
        shaft.cyl(0.11, 0.11, 0.08, 6, C.orange, { p: [0, H + 0.04, 0] });
        shaft.cyl(0.002, 0.085, 0.16, 6, C.orange, { p: [0, H + 0.16, 0] });
        return { stump: foot.build(), pole: shaft.build() };
      });
      body.geometry = broken.pole;
      stump ??= painted(broken.stump);
      return stump;
    },
    onRestore() {
      body.geometry = pole.body;
    },
  });

  opts.boards.forEach((board, i) => {
    const color = board.color ?? C.hull;
    const plate = parts(`signboard|${color}`, () => {
      const s = new Sculpt();
      s.prism([[-0.45, -0.33], [1.82, -0.33], [2.25, 0], [1.82, 0.33], [-0.45, 0.33]], 0.06, C.trim);
      s.prism([[-0.39, -0.27], [1.79, -0.27], [2.14, 0], [1.79, 0.27], [-0.39, 0.27]], 0.1, color);
      s.box(0.24, 0.5, 0.2, C.trim);
      return { body: s.build() };
    });
    const arm = new THREE.Group();
    arm.position.y = H - 0.5 - i * 0.76;
    arm.rotation.y = (board.direction ?? 0) + HALF_PI;
    arm.add(painted(plate.body));
    falling.push(cBox(1.35, 0.33, 0.06, [0.9 * Math.cos(arm.rotation.y), arm.position.y, -0.9 * Math.sin(arm.rotation.y)], [0, arm.rotation.y, 0]));
    const label = makeLabel(board.text, { height: 0.36, weight: 700, color: inkOn(color), fontSize: 72 });
    const fit = Math.min(1, 1.56 / label.width);
    label.object.scale.setScalar(fit);
    label.object.position.set(0.95, 0, -0.056);
    const back = new THREE.Mesh(label.object.geometry, label.material);
    back.scale.setScalar(fit);
    back.position.set(0.95, 0, 0.056);
    back.rotation.y = Math.PI;
    arm.add(label.object, back);
    group.add(arm);
    own(group, label);
  });
  return group;
}

/**
 * Zone gateway: two pylons and a header carrying the place name on both faces, with glowing
 * strips in the zone colour. `span` is the clear width to drive through, `height` the clearance.
 * A name too long for the header is scaled down to fit it; its texture is never wider than 1024 px.
 */
export function makeGateway(opts: { label: string; sublabel?: string; color?: string; span?: number; height?: number }): THREE.Group {
  const S = opts.span ?? 10;
  const Hc = opts.height ?? 5.5;
  const color = opts.color ?? C.orange;
  const pw = 1.3;
  const pd = 1.5;
  const hh = 1.8;
  const hd = 1.1;
  const px = S / 2 + pw / 2;
  const top = Hc + hh;
  const geo = parts(`gateway|${S}|${Hc}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    for (const side of [-1, 1]) {
      const x = side * px;
      s.box(pw + 0.4, 0.5, pd + 0.4, C.trim, { p: [x, 0.25, 0] });
      s.box(pw, top - 0.5, pd, C.hull, { p: [x, 0.5 + (top - 0.5) / 2, 0] });
      s.box(pw + 0.08, 0.36, pd + 0.08, color, { p: [x, Hc - 0.45, 0] });
      s.box(pw + 0.08, 0.1, pd + 0.08, C.trim, { p: [x, Hc - 0.2, 0] });
      s.box(pw + 0.24, 0.26, pd + 0.24, C.trim, { p: [x, top + 0.13, 0] });
      s.box(0.5, 0.2, 0.5, C.shade, { p: [x, top + 0.36, 0] });
      for (const face of [-1, 1]) {
        s.box(pw - 0.44, Hc - 2.3, 0.06, C.shade, { p: [x, 0.9 + (Hc - 2.3) / 2, face * (pd / 2 + 0.01)] });
        l.box(0.12, Hc - 2.9, 0.05, '#ffffff', { p: [x, 1.2 + (Hc - 2.9) / 2, face * (pd / 2 + 0.05)] });
      }
      l.box(0.3, 0.12, 0.3, '#ffffff', { p: [x, top + 0.52, 0] });
    }
    s.box(S + 0.2, hh, hd, C.hull, { p: [0, Hc + hh / 2, 0] });
    s.box(S, 0.18, hd + 0.12, C.trim, { p: [0, Hc + 0.09, 0] });
    s.box(S, 0.18, hd + 0.12, C.trim, { p: [0, top - 0.09, 0] });
    for (const face of [-1, 1]) {
      s.box(S * 0.84, hh - 0.52, 0.08, C.trim, { p: [0, Hc + hh / 2, face * (hd / 2 + 0.03)] });
      l.box(S - 0.5, 0.07, 0.1, '#ffffff', { p: [0, Hc - 0.035, face * (hd / 2 - 0.12)] });
    }
    return { body: s.build(), lamp: l.build() };
  });
  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.lamp, color, 1.7));
  finish(group, 'gateway', [
    cBox(pw / 2 + 0.2, top / 2, pd / 2 + 0.2, [-px, top / 2, 0]),
    cBox(pw / 2 + 0.2, top / 2, pd / 2 + 0.2, [px, top / 2, 0]),
    cBox(S / 2, hh / 2, hd / 2, [0, Hc + hh / 2, 0]),
  ]);

  // Name (and optional line under it) on both faces of the header.
  const maxWidth = S * 0.84 - 0.6;
  const name = makeLabel(opts.label.toUpperCase(), { height: opts.sublabel ? 0.86 : 1, weight: 700, color: C.hull, letterSpacing: 0.06, fontSize: 128, maxSize: 1024 });
  const nameFit = Math.min(1, maxWidth / name.width);
  own(group, name);
  const sub = opts.sublabel
    ? makeLabel(opts.sublabel.toUpperCase(), { height: 0.3, font: 'mono', weight: 600, color, letterSpacing: 0.16, intensity: 1.35, fontSize: 64, maxSize: 1024 })
    : null;
  if (sub) own(group, sub);
  for (const face of [-1, 1]) {
    const z = face * (hd / 2 + 0.075);
    const turn = face === 1 ? Math.PI : 0;
    const title = face === -1 ? name.object : new THREE.Mesh(name.object.geometry, name.material);
    title.scale.setScalar(nameFit);
    title.position.set(0, Hc + hh / 2 + (sub ? 0.17 : 0), z);
    title.rotation.y = turn;
    group.add(title);
    if (sub) {
      const line = face === -1 ? sub.object : new THREE.Mesh(sub.object.geometry, sub.material);
      line.scale.setScalar(Math.min(1, maxWidth / sub.width));
      line.position.set(0, Hc + hh / 2 - 0.4, z);
      line.rotation.y = turn;
      group.add(line);
    }
  }
  return group;
}

export interface Flag {
  object: THREE.Group;
  /** Sways the cloth (static when reduced motion is on). */
  update(dt: number, elapsed: number): void;
}

/**
 * A flag held out on a rod (there is no wind here) or a tall hanging banner, on a pole.
 * `label` is printed on the cloth: across a flag, running up a banner. It reads the right way
 * round from both sides, so flags can face any way and stand in mirrored pairs. Rammed, the
 * pole snaps above its foot and falls with rod and cloth.
 */
export function makeFlag(opts: { height?: number; color?: string; label?: string; style?: 'flag' | 'banner' } = {}): Flag {
  const banner = opts.style === 'banner';
  const H = opts.height ?? (banner ? 5.4 : 5);
  const color = opts.color ?? C.orange;
  const w = banner ? 0.95 : 1.9;
  const h = banner ? 2.7 : 1.15;
  const x0 = banner ? 0.16 : 0.09;
  const top = H - 0.2;
  const pole = parts(`flagpole|${H}|${banner}`, () => {
    const s = new Sculpt();
    s.box(0.44, 0.2, 0.44, C.trim, { p: [0, 0.1, 0] });
    s.box(0.28, 0.1, 0.28, C.hull, { p: [0, 0.25, 0] });
    s.cyl(0.045, 0.065, H - 0.2, 6, C.hull, { p: [0, 0.2 + (H - 0.2) / 2, 0] });
    s.ball(0.1, 6, 4, C.orange, { p: [0, H + 0.08, 0] });
    s.box(w + x0 + 0.1, 0.05, 0.05, C.trimLight, { p: [(w + x0 + 0.1) / 2, top + 0.035, 0] });
    s.box(0.07, 0.12, 0.07, C.trim, { p: [w + x0 + 0.1, top + 0.035, 0] });
    return { body: s.build() };
  });

  // The cloth is two sheets back to back, each seen from its own side only. One double-sided
  // sheet would show mirror writing on its back, and its back would shadow itself in stripes
  // whenever it faced the sun (the shadow bias follows the sheet's one normal, into the cloth).
  const across = KIT.lod === 2 ? (banner ? 3 : 9) : banner ? 2 : 6;
  const down = KIT.lod === 2 ? (banner ? 9 : 3) : banner ? 6 : 2;
  const sheet = new THREE.PlaneGeometry(w, h, across, down);
  sheet.translate(x0 + w / 2, top - h / 2, 0);
  const sheetPosition = sheet.getAttribute('position');
  const sheetUv = sheet.getAttribute('uv');
  const sheetIndex = sheet.getIndex();
  const count = sheetPosition.count;
  const rest = new Float32Array(count * 6);
  const normals = new Float32Array(count * 6);
  const uvs = new Float32Array(count * 4);
  const indices: number[] = [];
  for (let i = 0; i < count; i++) {
    const u = sheetUv.getX(i);
    const v = sheetUv.getY(i);
    for (const side of [0, 1]) {
      const k = i + side * count;
      rest.set([sheetPosition.getX(i), sheetPosition.getY(i), 0], k * 3);
      // The first sheet looks towards +Z, the second towards -Z.
      normals[k * 3 + 2] = side === 0 ? 1 : -1;
      // A flag's print runs away from the pole on one side and towards it on the other; a
      // banner's runs upwards with the tops of its letters to the reader's left.
      if (banner) uvs.set([v, side === 0 ? 1 - u : u], k * 2);
      else uvs.set([side === 0 ? u : 1 - u, v], k * 2);
    }
  }
  if (sheetIndex) {
    for (let i = 0; i < sheetIndex.count; i += 3) {
      const a = sheetIndex.getX(i);
      const b = sheetIndex.getX(i + 1);
      const c = sheetIndex.getX(i + 2);
      indices.push(a, b, c, count + a, count + c, count + b);
    }
  }
  sheet.dispose();
  const cloth = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(rest.slice(), 3);
  cloth.setAttribute('position', position);
  cloth.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  cloth.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  cloth.setIndex(indices);
  const live = position.array as Float32Array;

  const group = new THREE.Group();
  const staff = painted(pole.body);
  let stump: THREE.Mesh | null = null;
  /** Lying broken: the cloth holds the shape it had. */
  let frozen = false;
  finish(group, banner ? 'banner' : 'flag', [cCyl(H / 2, 0.08, [0, H / 2, 0]), cBox(0.22, 0.1, 0.22, [0, 0.1, 0])], undefined, {
    kind: 'post',
    mass: 9,
    // The pole, and the cloth as a thin slab: it lands on its flat and keeps the pole from rolling.
    shapes: [cPrism(0.07, 0.4, H + 0.12, 6), cBox(w / 2, h / 2, 0.04, [x0 + w / 2, top - h / 2, 0])],
    onBreak() {
      const broken = parts(`flagpole-broken|${H}|${banner}`, () => {
        const foot = new Sculpt();
        foot.box(0.44, 0.2, 0.44, C.trim, { p: [0, 0.1, 0] });
        foot.box(0.28, 0.1, 0.28, C.hull, { p: [0, 0.25, 0] });
        foot.cyl(0.06, 0.065, 0.07, 6, C.hull, { p: [0, 0.335, 0] });
        foot.cyl(0.015, 0.05, 0.06, 5, C.trim, { p: [0.01, 0.395, 0.006], r: [0.3, 0, 0.35] });
        const shaft = new Sculpt();
        shaft.cyl(0.025, 0.055, 0.06, 5, C.trim, { p: [0, 0.39, 0] });
        shaft.cyl(0.045, 0.064, H - 0.42, 6, C.hull, { p: [0, 0.42 + (H - 0.42) / 2, 0] });
        shaft.ball(0.1, 6, 4, C.orange, { p: [0, H + 0.08, 0] });
        shaft.box(w + x0 + 0.1, 0.05, 0.05, C.trimLight, { p: [(w + x0 + 0.1) / 2, top + 0.035, 0] });
        shaft.box(0.07, 0.12, 0.07, C.trim, { p: [w + x0 + 0.1, top + 0.035, 0] });
        return { stump: foot.build(), pole: shaft.build() };
      });
      staff.geometry = broken.pole;
      frozen = true;
      stump ??= painted(broken.stump);
      return stump;
    },
    onRestore() {
      staff.geometry = pole.body;
      frozen = false;
    },
  });
  let material: THREE.MeshStandardMaterial;
  if (opts.label) {
    const print = makeTextTexture(opts.label, {
      background: color,
      color: inkOn(color, 0.5),
      weight: 700,
      letterSpacing: 0.04,
      padding: 0.32,
      aspect: banner ? h / w : w / h,
      fontSize: 80,
    });
    material = new PaintedLetteringMaterial().copy(mat('#ffffff'));
    material.map = print.texture;
    own(group, material, print);
  } else {
    material = mat(color);
  }
  const clothMesh = new THREE.Mesh(cloth, material);
  clothMesh.castShadow = true;
  clothMesh.receiveShadow = true;
  group.add(staff, clothMesh);
  own(group, cloth);

  const phase = (H * 7.3 + w * 3.1) % TAU;
  const wave = (t: number): void => {
    for (let i = 0; i < position.count; i++) {
      const u = (rest[i * 3] - x0) / w;
      const v = (top - rest[i * 3 + 1]) / h;
      live[i * 3 + 2] = banner
        ? Math.sin(t * 1.2 + phase) * 0.2 * v * v + Math.sin(v * 5 - t * 2.1 + phase) * 0.035 * v
        : Math.sin(u * 4.2 - t * 2.4 + phase) * 0.16 * u * (0.3 + 0.7 * v) + Math.sin(u * 9 - t * 3.7) * 0.025 * u;
    }
    position.needsUpdate = true;
  };
  wave(0.6);
  cloth.computeBoundingSphere();
  if (cloth.boundingSphere) cloth.boundingSphere.radius += 0.3;

  return {
    object: group,
    update(_dt, elapsed) {
      if (!KIT.reducedMotion && !frozen) wave(elapsed);
    },
  };
}

/**
 * Barrier segment, running along X and facing -Z like a wall. 'block' is a chunky kerb-like
 * block, 'rail' a light two-bar fence. `place` it, or `spawn` it to let the rover knock it over.
 * Placed, a rail is knocked flat by a rover at speed; a block holds until it is rammed flat
 * out, and then only shifts.
 */
export function makeBarrier(opts: { length?: number; style?: 'block' | 'rail' } = {}): THREE.Group {
  const length = opts.length ?? 3;
  const style = opts.style ?? 'block';
  const { body } = parts(`barrier|${style}|${length}`, () => {
    const s = new Sculpt();
    if (style === 'block') {
      const outline: [number, number][] = [[-0.3, 0], [0.3, 0], [0.3, 0.2], [0.15, 0.46], [0.15, 0.82], [-0.15, 0.82], [-0.15, 0.46], [-0.3, 0.2]];
      s.prism(outline, length, C.hull, { r: [0, HALF_PI, 0] });
      s.box(length + 0.02, 0.05, 0.34, C.trim, { p: [0, 0.845, 0] });
      const slashes = Math.max(2, Math.round(length / 0.5));
      const pitch = (length - 0.3) / slashes;
      for (const face of [-1, 1]) {
        s.box(length - 0.3, 0.24, 0.02, C.orange, { p: [0, 0.64, face * 0.16] });
        for (let i = 0; i < slashes; i++) {
          s.box(pitch * 0.34, 0.3, 0.024, C.trim, { p: [-(length - 0.3) / 2 + (i + 0.5) * pitch, 0.64, face * 0.165], r: [0, 0, face * 0.55] });
        }
      }
    } else {
      for (const end of [-1, 1]) {
        const x = end * (length / 2 - 0.12);
        s.box(0.4, 0.06, 0.4, C.trim, { p: [x, 0.03, 0] });
        s.box(0.14, 0.94, 0.14, C.trim, { p: [x, 0.5, 0] });
        s.box(0.19, 0.07, 0.19, C.orange, { p: [x, 1.0, 0] });
      }
      s.box(length - 0.24, 0.11, 0.08, C.hull, { p: [0, 0.82, 0] });
      s.box(length - 0.24, 0.11, 0.08, C.hull, { p: [0, 0.42, 0] });
      s.box(length * 0.36, 0.3, 0.05, C.orange, { p: [0, 0.62, 0] });
      for (const dx of [-1, 0, 1]) s.box(0.1, 0.36, 0.06, C.trim, { p: [dx * length * 0.11, 0.62, 0], r: [0, 0, 0.6] });
    }
    return { body: s.build() };
  });
  const group = new THREE.Group();
  group.add(painted(body));
  if (style === 'block') {
    return finish(
      group,
      'barrier',
      [cBox(length / 2, 0.12, 0.3, [0, 0.12, 0]), cBox(length / 2, 0.32, 0.16, [0, 0.55, 0])],
      { mass: 16 * length, friction: 0.8, restitution: 0.05, impact: 'rock' },
      { kind: 'rail', speed: 10, carry: 0.62 },
    );
  }
  return finish(
    group,
    'barrier',
    [cBox(length / 2, 0.52, 0.1, [0, 0.52, 0])],
    {
      mass: 5 * length,
      friction: 0.7,
      restitution: 0.1,
      impact: 'metal',
    },
    { kind: 'rail' },
  );
}

export interface CableOptions {
  /** Cable radius in metres. Default 0.06. */
  radius?: number;
  /** Default dark trim. */
  color?: string;
  /** Droop in metres between consecutive points, for cables strung between posts. Default 0. */
  sag?: number;
  /** Orange sleeves at the given points. Default true. */
  couplings?: boolean;
}

/**
 * A cable through `points` (in the returned group's local space). For one that lies on the
 * terrain use `PropSet.cable`, which samples the ground height for you. No collider.
 */
export function makeCableRun(points: readonly Vec3Like[], opts: CableOptions = {}): THREE.Group {
  const radius = opts.radius ?? 0.06;
  const group = new THREE.Group();
  finish(group, 'cable');
  if (points.length < 2) return group;

  const path: THREE.Vector3[] = [];
  points.forEach((point, i) => {
    path.push(new THREE.Vector3(point.x, point.y, point.z));
    const next = points[i + 1];
    if (next && opts.sag) path.push(new THREE.Vector3((point.x + next.x) / 2, (point.y + next.y) / 2 - opts.sag, (point.z + next.z) / 2));
  });
  const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal');
  const s = new Sculpt();
  const steps = Math.max(4, Math.ceil(curve.getLength() * (KIT.lod === 2 ? 2 : 1.2)));
  s.add(new THREE.TubeGeometry(curve, steps, radius, 5, false), opts.color ?? C.trim);
  points.forEach((point, i) => {
    const end = i === 0 || i === points.length - 1;
    if (!end && opts.couplings === false) return;
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    _c.set(after.x - before.x, after.y - before.y, after.z - before.z).normalize().multiplyScalar(radius * (end ? 2 : 3));
    const size = radius * (end ? 4.4 : 3.4);
    s.beam([point.x - _c.x, point.y - _c.y, point.z - _c.z], [point.x + _c.x, point.y + _c.y, point.z + _c.z], size, size, end ? C.trimLight : C.orange);
  });
  const geometry = s.build();
  group.add(painted(geometry));
  own(group, geometry);
  return group;
}

/* ====================================================== outpost architecture */

/**
 * Habitat module: a horizontal pressure cylinder on saddles with tilted windows along both
 * sides and an airlock door with steps at the front (-Z). Default 8 m long, 4.2 m across.
 * `label` (e.g. "HAB 02") is stencilled on both flanks.
 */
export function makeHabitat(opts: { length?: number; radius?: number; windows?: number; color?: string; label?: string } = {}): THREE.Group {
  const L = opts.length ?? 8;
  const r = opts.radius ?? 2.1;
  const windows = Math.max(0, Math.round(opts.windows ?? 3));
  const color = opts.color ?? C.orange;
  const sides = KIT.lod === 0 ? 8 : 12;
  const facet = TAU / sides;
  const apothem = r * Math.cos(facet / 2);
  const cap = Math.min(0.9, L * 0.14);
  const Ls = L - 2 * cap;
  const cy = r + 0.3;
  const doorY = cy - 0.85;
  const geo = parts(`habitat|${L}|${r}|${windows}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const lie: V3 = [HALF_PI, 0, 0];
    for (const end of [-1, 1]) {
      s.box(r * 1.7, cy - 0.5, 0.7, C.trim, { p: [0, (cy - 0.5) / 2, end * Ls * 0.3] });
      s.box(r * 1.7 + 0.06, 0.14, 0.76, C.shade, { p: [0, 0.42, end * Ls * 0.3] });
    }
    s.cyl(r, r, Ls, sides, C.hull, { p: [0, cy, 0], r: lie });
    for (const end of [-1, 1]) s.cyl(r + 0.07, r + 0.07, 0.18, sides, C.trim, { p: [0, cy, end * Ls * 0.5], r: lie });
    s.cyl(r + 0.03, r + 0.03, 0.42, sides, color, { p: [0, cy, -Ls / 2 + 0.72], r: lie });
    s.cyl(r + 0.03, r + 0.03, Math.min(0.9, Ls * 0.16), sides, C.foil, { p: [0, cy, Ls / 2 - 0.95], r: lie });
    s.cyl(r * 0.62, r, cap, sides, C.shade, { p: [0, cy, -(Ls + cap) / 2], r: [-HALF_PI, 0, 0] });
    s.cyl(r * 0.62, r, cap, sides, C.shade, { p: [0, cy, (Ls + cap) / 2], r: lie });

    // Airlock door and its steps.
    const zf = -L / 2;
    s.box(1.3, 1.75, 0.16, C.trim, { p: [0, cy - 0.05, zf - 0.04] });
    s.box(0.96, 1.42, 0.1, color, { p: [0, cy - 0.12, zf - 0.1] });
    s.box(0.07, 0.3, 0.06, C.trim, { p: [-0.32, cy - 0.2, zf - 0.17] });
    l.cyl(0.2, 0.2, 0.05, 8, '#ffffff', { p: [0, cy + 0.22, zf - 0.15], r: lie });
    l.box(0.56, 0.08, 0.05, '#ffffff', { p: [0, cy + 0.96, zf - 0.06] });
    for (let k = 0; k < 3; k++) {
      const hgt = doorY * (1 - k / 3);
      const z = zf - 0.5 - k * 0.5 - (k === 0 ? 0 : 0.25);
      const depth = k === 0 ? 1 : 0.5;
      s.box(1.6, hgt, depth, C.trim, { p: [0, hgt / 2, z] });
      s.box(1.5, 0.05, depth - 0.08, C.hull, { p: [0, hgt + 0.025, z] });
    }
    for (const side of [-1, 1]) {
      const x = side * 0.76;
      s.beam([x, doorY, zf - 0.12], [x, doorY + 0.9, zf - 0.12], 0.06, 0.06, C.trimLight);
      s.beam([x, doorY + 0.9, zf - 0.12], [x, doorY + 0.9, zf - 0.95], 0.06, 0.06, C.trimLight);
      s.beam([x, doorY + 0.9, zf - 0.95], [x, doorY / 3 + 0.9, zf - 1.95], 0.06, 0.06, C.trimLight);
      s.beam([x, doorY / 3, zf - 1.95], [x, doorY / 3 + 0.9, zf - 1.95], 0.06, 0.06, C.trimLight);
    }

    // Tilted windows on the first facet above the waist, both sides.
    for (let i = 0; i < windows; i++) {
      const z = windows === 1 ? 0.3 : -Ls / 2 + 1.7 + (i * (Ls - 3.2)) / (windows - 1);
      for (const side of [-1, 1]) {
        const tilt = side === 1 ? facet : Math.PI - facet;
        const dx = Math.cos(tilt);
        const dy = Math.sin(tilt);
        s.box(0.14, 0.7, 1.04, C.trim, { p: [dx * apothem, cy + dy * apothem, z], r: [0, 0, tilt] });
        l.box(0.1, 0.5, 0.82, '#ffffff', { p: [dx * (apothem + 0.04), cy + dy * (apothem + 0.04), z], r: [0, 0, tilt] });
      }
    }

    // Roof spine, a vent and a whip aerial; a docking collar on the back.
    s.box(0.5, 0.12, Ls * 0.72, C.trimLight, { p: [0, cy + apothem + 0.05, 0] });
    s.box(0.8, 0.3, 0.8, C.shade, { p: [0, cy + apothem + 0.2, Ls * 0.2] });
    s.box(0.9, 0.06, 0.9, C.trim, { p: [0, cy + apothem + 0.38, Ls * 0.2] });
    s.cyl(0.015, 0.035, 1.5, 4, C.trim, { p: [0.0, cy + apothem + 0.85, Ls * 0.42] });
    s.cyl(0.78, 0.78, 0.1, 8, C.foil, { p: [0, cy, L / 2 + 0.02], r: lie });
    s.cyl(0.6, 0.6, 0.22, 8, C.trim, { p: [0, cy, L / 2 + 0.08], r: lie });
    l.cyl(0.16, 0.16, 0.05, 6, '#ffffff', { p: [0, cy, L / 2 + 0.2], r: lie });
    return { body: s.build(), glass: l.build() };
  });

  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.glass, C.glass, 1.25));
  finish(group, 'habitat', [
    cCyl(Ls / 2, r, [0, cy, 0], [HALF_PI, 0, 0]),
    cCyl(cap / 2, r * 0.82, [0, cy, -(Ls + cap) / 2], [HALF_PI, 0, 0]),
    cCyl(cap / 2, r * 0.82, [0, cy, (Ls + cap) / 2], [HALF_PI, 0, 0]),
    cBox(r * 0.85, cy / 2, Ls * 0.42, [0, cy / 2, 0]),
    cBox(0.8, doorY / 2, 0.5, [0, doorY / 2, -L / 2 - 0.5]),
    cBox(0.8, doorY / 3, 0.5, [0, doorY / 3, -L / 2 - 1.5]),
  ]);
  if (opts.label) {
    const label = makeLabel(opts.label, { height: 0.46, weight: 700, color: C.trim, letterSpacing: 0.06, fontSize: 80 });
    const fit = Math.min(1, 2.2 / label.width);
    const z = -Ls / 2 + 0.72 + 0.4 + (label.width * fit) / 2 + 0.2;
    label.object.scale.setScalar(fit);
    label.object.position.set(-(apothem + 0.012), cy, z);
    label.object.rotation.y = HALF_PI;
    const other = new THREE.Mesh(label.object.geometry, label.material);
    other.scale.setScalar(fit);
    other.position.set(apothem + 0.012, cy, z);
    other.rotation.y = -HALF_PI;
    group.add(label.object, other);
    own(group, label);
  }
  return group;
}

/**
 * Dome on a ring foundation, with lit window panes and an airlock tunnel at the front (-Z).
 * `slit` adds an observatory shutter running from the front over the zenith. Default radius 4 m.
 */
export function makeDome(opts: { radius?: number; color?: string; door?: boolean; slit?: boolean } = {}): THREE.Group {
  const R = opts.radius ?? 4;
  const color = opts.color ?? C.orange;
  const door = opts.door ?? true;
  const slit = opts.slit ?? false;
  const sides = seg(16, 10);
  const y0 = 0.45;
  const reach = Math.sqrt(Math.max(0.1, R * R - 2.3 * 2.3));
  const geo = parts(`dome|${R}|${color}|${door}|${slit}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const deg = Math.PI / 180;
    s.cyl(R + 0.2, R + 0.28, y0, sides, C.trim, { p: [0, y0 / 2, 0] });
    s.cyl(R + 0.09, R + 0.09, 0.2, sides, color, { p: [0, y0 + 0.1, 0] });
    const at: Xf = { p: [0, y0, 0] };
    s.ball(R, sides, 1, C.shade, at, 0, 24 * deg);
    s.ball(R, sides, 2, C.hull, at, 24 * deg, 46 * deg);
    s.ball(R, sides, 1, C.shade, at, 70 * deg, 20 * deg);
    s.cyl(0.5, 0.75, 0.3, 8, C.trim, { p: [0, y0 + R + 0.06, 0] });
    s.cyl(0.2, 0.2, 0.3, 6, color, { p: [0, y0 + R + 0.36, 0] });

    // Window panes on every other facet of the lower hull row.
    const step = TAU / sides;
    const polar = 58.5 * deg;
    const paneW = 2 * R * Math.sin(polar) * Math.sin(step / 2) * 0.62;
    const paneH = R * 23 * deg * 0.58;
    for (let j = 0; j < sides; j += 2) {
      const phi = (j + 0.5) * step;
      const dx = -Math.cos(phi) * Math.sin(polar);
      const dy = Math.cos(polar);
      const dz = Math.sin(phi) * Math.sin(polar);
      // Keep the front clear for the airlock and the shutter.
      if ((door || slit) && dz < -0.55 * Math.sin(polar)) continue;
      const q = facing(dx, dy, dz);
      const d = R * 0.962;
      s.box(paneW + 0.18, paneH + 0.18, 0.1, C.trim, { p: [dx * d, y0 + dy * d, dz * d], q });
      l.box(paneW, paneH, 0.1, '#ffffff', { p: [dx * (d + 0.03), y0 + dy * (d + 0.03), dz * (d + 0.03)], q });
    }

    if (door) {
      const zc = -(reach + 0.75);
      s.box(2, 2.3, 2.3, C.hull, { p: [0, 1.15, zc + 0.2] });
      s.box(2.24, 0.16, 2.4, C.trim, { p: [0, 2.38, zc + 0.2] });
      s.box(2.1, 2.3, 0.16, C.trim, { p: [0, 1.15, zc - 0.95] });
      s.box(1.3, 1.8, 0.1, color, { p: [0, 0.95, zc - 1.02] });
      s.box(0.07, 0.3, 0.06, C.trim, { p: [-0.45, 0.95, zc - 1.09] });
      s.box(1.9, 0.1, 0.6, C.trim, { p: [0, 0.05, zc - 1.3] });
      l.cyl(0.22, 0.22, 0.05, 8, '#ffffff', { p: [0, 1.4, zc - 1.07], r: [HALF_PI, 0, 0] });
      l.box(0.9, 0.09, 0.05, '#ffffff', { p: [0, 2.08, zc - 1.04] });
    }

    if (slit) {
      const arc = 12 * deg;
      for (let polarDeg = -18; polarDeg <= 66; polarDeg += 12) {
        const p = polarDeg * deg;
        const tilt = Math.atan2(-Math.cos(p), -Math.sin(p));
        const dy = Math.cos(p);
        const dz = -Math.sin(p);
        const d = R + 0.02;
        s.box(1.25, R * arc + 0.06, 0.14, C.trim, { p: [0, y0 + dy * d, dz * d], r: [tilt, 0, 0] });
        for (const side of [-1, 1]) s.box(0.16, R * arc + 0.06, 0.24, C.hull, { p: [side * 0.72, y0 + dy * d, dz * d], r: [tilt, 0, 0] });
      }
    }
    return { body: s.build(), glass: l.build() };
  });

  const hull: number[] = [];
  ringPoints(hull, R + 0.28, 0, 12);
  ringPoints(hull, R + 0.2, y0, 12);
  ringPoints(hull, R * Math.sin(Math.PI / 3), y0 + R * Math.cos(Math.PI / 3), 12);
  ringPoints(hull, R * Math.sin(Math.PI / 6), y0 + R * Math.cos(Math.PI / 6), 8);
  hull.push(0, y0 + R, 0);
  const colliders: ColliderSpec[] = [cHull(hull)];
  if (door) colliders.push(cBox(1.05, 1.2, 1.2, [0, 1.2, -(reach + 0.55)]));
  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.glass, C.glass, 1.25));
  return finish(group, 'dome', colliders);
}

/**
 * Storage tank: an upright cylinder with a domed cap, hoops, a ladder up the front (-Z), a
 * feed pipe and a glowing level gauge. Default 3 m across and 4.2 m tall.
 */
export function makeTank(opts: { radius?: number; height?: number; color?: string } = {}): THREE.Group {
  const R = opts.radius ?? 1.5;
  const H = opts.height ?? 4.2;
  const color = opts.color ?? C.orange;
  const sides = KIT.lod === 0 ? 8 : 12;
  const crown = R * 0.45;
  const Hb = H - 0.3 - crown;
  const apothem = R * Math.cos(Math.PI / sides);
  const geo = parts(`tank|${R}|${H}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    s.cyl(R * 0.94, R, 0.3, sides, C.trim, { p: [0, 0.15, 0] });
    s.cyl(R, R, Hb, sides, C.hull, { p: [0, 0.3 + Hb / 2, 0] });
    s.cyl(R + 0.05, R + 0.05, 0.1, sides, C.trim, { p: [0, 0.3 + Hb * 0.3, 0] });
    s.cyl(R + 0.05, R + 0.05, 0.1, sides, C.trim, { p: [0, 0.3 + Hb * 0.62, 0] });
    s.cyl(R + 0.03, R + 0.03, 0.5, sides, color, { p: [0, 0.3 + Hb * 0.82, 0] });
    s.cyl(R + 0.05, R + 0.05, 0.1, sides, C.trim, { p: [0, 0.3 + Hb - 0.05, 0] });
    s.ball(R, sides, 3, C.shade, { p: [0, 0.3 + Hb, 0], s: [1, 0.45, 1] }, 0, HALF_PI);
    s.cyl(0.22, 0.28, 0.26, 6, C.trim, { p: [0, H + 0.08, 0] });
    s.box(0.5, 0.08, 0.14, C.hull, { p: [0, H + 0.25, 0] });

    // Ladder on the front facet.
    const zl = -(apothem + 0.1);
    for (const side of [-1, 1]) s.box(0.05, Hb, 0.05, C.trimLight, { p: [side * 0.22, 0.3 + Hb / 2, zl] });
    for (let y = 0.6; y < 0.3 + Hb - 0.1; y += 0.42) s.box(0.44, 0.045, 0.045, C.trimLight, { p: [0, y, zl] });

    // Feed pipe down the flank.
    const xp = apothem + 0.2;
    s.cyl(0.09, 0.09, Hb * 0.72, 6, C.trimLight, { p: [xp, 0.2 + Hb * 0.36, 0.25] });
    s.cyl(0.115, 0.115, 0.5, 6, C.foil, { p: [xp, Hb * 0.36, 0.25] });
    s.box(0.34, 0.2, 0.34, C.trim, { p: [xp, 0.1, 0.25] });
    s.beam([xp, 0.2 + Hb * 0.72, 0.25], [apothem - 0.1, 0.2 + Hb * 0.72, 0.25], 0.18, 0.18, C.trimLight);

    // Level gauge on the facet next to the ladder.
    const a = Math.PI - TAU / sides;
    s.box(0.24, Hb * 0.56, 0.06, C.trim, { p: [Math.sin(a) * (apothem + 0.02), 0.3 + Hb * 0.42, Math.cos(a) * (apothem + 0.02)], r: [0, a, 0] });
    l.box(0.11, Hb * 0.36, 0.05, '#ffffff', { p: [Math.sin(a) * (apothem + 0.045), 0.3 + Hb * 0.34, Math.cos(a) * (apothem + 0.045)], r: [0, a, 0] });
    return { body: s.build(), gauge: l.build() };
  });
  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.gauge, C.teal, 1.6));
  return finish(group, 'tank', [cCyl(H / 2, R + 0.05, [0, H / 2, 0])]);
}

/**
 * Landing pad: a low disc with a bevelled edge you can drive onto, ring markings, a zone-coloured
 * centre and north (-Z) marker, hazard dashes and edge lights. `label` is painted on the south side.
 */
export function makeLandingPad(opts: { radius?: number; color?: string; lights?: string; label?: string } = {}): THREE.Group {
  const R = opts.radius ?? 8;
  const color = opts.color ?? C.orange;
  const h = 0.14;
  const bevel = 0.5;
  const Rt = R - bevel;
  const geo = parts(`pad|${R}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const sides = seg(32, 16);
    s.cyl(Rt, R, h, sides, C.trim, { p: [0, h / 2, 0] }, true);
    const ring = (from: number, to: number, tint: string): void => {
      s.sector(Rt * from, Rt * to, 0, TAU, tint, h);
    };
    ring(0, 0.16, color);
    ring(0.16, 0.22, C.trim);
    ring(0.22, 0.3, C.hull);
    // Field with four diagonal bars.
    const bar = 0.07;
    for (let q = 0; q < 4; q++) {
      const mid = Math.PI / 4 + q * HALF_PI;
      s.sector(Rt * 0.3, Rt * 0.62, mid - bar, mid + bar, C.hull, h);
      s.sector(Rt * 0.3, Rt * 0.62, mid + bar, mid + HALF_PI - bar, C.trimLight, h);
    }
    ring(0.62, 0.7, C.hull);
    // Outer field with the north marker.
    const wedge = 0.13;
    s.sector(Rt * 0.7, Rt * 0.9, HALF_PI - wedge, HALF_PI + wedge, color, h);
    s.sector(Rt * 0.7, Rt * 0.9, HALF_PI + wedge, HALF_PI + TAU - wedge, C.trimLight, h);
    // Hazard dashes round the rim.
    const dashes = 24;
    for (let i = 0; i < dashes * 2; i++) {
      const from = (i / (dashes * 2)) * TAU;
      s.sector(Rt * 0.9, Rt, from, from + TAU / (dashes * 2), i % 2 === 0 ? color : C.trim, h);
    }
    const lamps = 12;
    for (let i = 0; i < lamps; i++) {
      const a = (i / lamps) * TAU;
      const d = R - bevel * 0.5;
      l.cyl(0.11, 0.14, 0.07, 6, '#ffffff', { p: [Math.sin(a) * d, h * 0.5 + 0.035, Math.cos(a) * d] });
    }
    return { body: s.build(), lamps: l.build() };
  });
  const hull: number[] = [];
  ringPoints(hull, R, 0, 20);
  ringPoints(hull, Rt, h, 20);
  const group = new THREE.Group();
  const deck = painted(geo.body);
  deck.castShadow = false;
  group.add(deck, lit(geo.lamps, opts.lights ?? C.teal, 1.7));
  finish(group, 'landing-pad', [cHull(hull, 0.9)]);
  if (opts.label) {
    const label = makeLabel(opts.label.toUpperCase(), { height: Rt * 0.13, weight: 700, color: C.hull, letterSpacing: 0.1, fontSize: 96 });
    label.object.position.set(0, h + 0.012, Rt * 0.8);
    layFlat(label.object, 0);
    group.add(label.object);
    own(group, label);
  }
  return group;
}

/** Something on a yaw/pitch mount that can be pointed. */
export interface Aimable {
  object: THREE.Group;
  /** Eases towards the current target, or plays the idle motion while released. */
  update(dt: number, elapsed: number): void;
  /** Point at a heading (0 = the prop's own front, positive = left) and elevation, in radians. */
  aim(yaw: number, pitch: number): void;
  /** Point at a world position, e.g. the rover. Call as often as you like; it does not allocate. */
  aimAt(point: Vec3Like): void;
  /** Go back to the idle motion. */
  release(): void;
}

function aimable(
  object: THREE.Group,
  yawNode: THREE.Object3D,
  pitchNode: THREE.Object3D,
  pivotY: number,
  rest: { yaw: number; pitch: number },
  idle: 'scan' | 'drift' | 'none',
  phase: number,
): Aimable {
  let yaw = rest.yaw;
  let pitch = rest.pitch;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let manual = false;
  yawNode.rotation.y = yaw;
  pitchNode.rotation.x = pitch;
  const clampPitch = (value: number): number => THREE.MathUtils.clamp(value, -0.15, 1.45);
  return {
    object,
    aim(toYaw, toPitch) {
      targetYaw = toYaw;
      targetPitch = clampPitch(toPitch);
      manual = true;
    },
    aimAt(point) {
      _a.set(point.x, point.y, point.z);
      object.worldToLocal(_a);
      targetYaw = Math.atan2(-_a.x, -_a.z);
      targetPitch = clampPitch(Math.atan2(_a.y - pivotY, Math.hypot(_a.x, _a.z)));
      manual = true;
    },
    release() {
      manual = false;
    },
    update(dt, elapsed) {
      if (!manual) {
        targetPitch = rest.pitch;
        if (KIT.reducedMotion || idle === 'none') {
          targetYaw = rest.yaw;
        } else if (idle === 'scan') {
          targetYaw = rest.yaw + Math.sin(elapsed * 0.23 + phase) * 0.75;
          targetPitch = rest.pitch + Math.sin(elapsed * 0.31 + phase * 2) * 0.1;
        } else {
          targetYaw = rest.yaw + elapsed * 0.03;
        }
      }
      const k = 1 - Math.exp(-dt * 2.2);
      const turn = targetYaw - yaw;
      yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
      pitch += (targetPitch - pitch) * k;
      yawNode.rotation.y = yaw;
      pitchNode.rotation.x = pitch;
    },
  };
}

/**
 * Antenna dish on a pedestal with a yaw/pitch mount. Idle it sweeps slowly; `aim` / `aimAt`
 * take over until `release`. Default dish 3.6 m across with its pivot 3.1 m up. The plinth,
 * column and service cabinet are in proportion to the dish (2.4 m across the plinth by default).
 */
export function makeDish(opts: { diameter?: number; height?: number; color?: string; idle?: boolean } = {}): Aimable {
  const D = opts.diameter ?? 3.6;
  const R = D / 2;
  const hp = opts.height ?? Math.max(2.4, R + 1.3);
  const color = opts.color ?? C.orange;
  const k = R / 1.8;
  // How much wider than the default the foot is: in step with the dish, within reason.
  const p = THREE.MathUtils.clamp(k, 0.7, 2.4);
  const lift = 1.1;
  const geo = parts(`dish|${D}|${hp}|${color}`, () => {
    const base = new Sculpt();
    const baseLamp = new Sculpt();
    const yoke = new Sculpt();
    const head = new Sculpt();
    const headLamp = new Sculpt();
    const col = hp - lift - 0.3;
    base.cyl(1.05 * p, 1.18 * p, 0.3, 8, C.trim, { p: [0, 0.15, 0] });
    base.cyl(0.3 * p, 0.42 * p, col, 8, C.hull, { p: [0, 0.3 + col / 2, 0] });
    base.cyl(0.46 * p, 0.46 * p, 0.16, 8, color, { p: [0, 0.3 + col * 0.42, 0] });
    // The cabinet stands against the column, wholly on the plinth's eight-sided top: any
    // bigger or further out and its outer corner hangs in the air over the plinth's bevel.
    base.box(0.52 * p, 0.8 * p, 0.44 * p, C.shade, { p: [0.7 * p, 0.3 + 0.4 * p, 0.16 * p] });
    base.box(0.6 * p, 0.07, 0.52 * p, C.trim, { p: [0.7 * p, 0.33 + 0.8 * p, 0.16 * p] });
    for (const side of [-1, 1]) baseLamp.box(0.14 * p, 0.14 * p, 0.04, '#ffffff', { p: [(0.7 + side * 0.11) * p, 0.3 + 0.58 * p, -0.06 * p - 0.01] });

    const half = 0.5 * k + 0.2;
    yoke.cyl(Math.max(0.56, 0.3 * p + 0.2), Math.max(0.56, 0.3 * p + 0.2), 0.16, 8, C.trim, { p: [0, 0.08, 0] });
    yoke.box(half * 2 + 0.2, 0.22, 0.56, C.hull, { p: [0, 0.27, 0] });
    for (const side of [-1, 1]) {
      yoke.box(0.18, lift - 0.1, 0.46, C.hull, { p: [side * half, 0.38 + (lift - 0.1) / 2, 0] });
      yoke.cyl(0.14, 0.14, 0.1, 8, color, { p: [side * (half + 0.13), lift, 0], r: [0, 0, HALF_PI] });
    }

    // Bowl: opening towards -Z, vertex just in front of the pivot.
    const depth = D * 0.2;
    const zv = -0.18;
    const rings = 5;
    const profile: [number, number][] = [];
    for (let i = 0; i <= rings; i++) {
      const rr = Math.max(0.0005, (R * i) / rings);
      profile.push([rr, depth * (rr / R) ** 2]);
    }
    const sides = seg(14, 8);
    const open: Xf = { p: [0, 0, zv], r: [-HALF_PI, 0, 0] };
    head.lathe(profile, sides, C.hull, open);
    head.lathe(profile, sides, C.shade, { p: [0, 0, zv - 0.03], r: [-HALF_PI, 0, 0] }, true);
    head.torus(R, 0.055, 4, sides, color, { p: [0, 0, zv - depth - 0.01] });
    head.box(half * 2 - 0.22, 0.5, 0.46, C.shade, { p: [0, 0, 0.12] });
    head.box(0.6, 0.42, 0.34, C.trim, { p: [0, 0, 0.44] });
    head.cyl(0.2, 0.3, 0.3, 8, C.trim, { p: [0, 0, zv + 0.06], r: [HALF_PI, 0, 0] });
    const focus = zv - (R * R) / (4 * depth);
    for (let i = 0; i < 3; i++) {
      const a = HALF_PI + (i * TAU) / 3;
      const rr = R * 0.9;
      head.beam([Math.cos(a) * rr, Math.sin(a) * rr, zv - depth * 0.81], [0, 0, focus], 0.05, 0.05, C.trimLight);
    }
    head.cyl(0.1, 0.17, 0.3, 6, color, { p: [0, 0, focus + 0.02], r: [HALF_PI, 0, 0] });
    headLamp.ball(0.1, 6, 4, '#ffffff', { p: [0, 0, focus + 0.2] });
    return { base: base.build(), baseLamp: baseLamp.build(), yoke: yoke.build(), head: head.build(), headLamp: headLamp.build() };
  });

  const group = new THREE.Group();
  const yawNode = new THREE.Group();
  const pitchNode = new THREE.Group();
  yawNode.position.y = hp - lift;
  pitchNode.position.y = lift;
  pitchNode.add(painted(geo.head), lit(geo.headLamp, C.teal, 1.8));
  yawNode.add(painted(geo.yoke), pitchNode);
  group.add(painted(geo.base), lit(geo.baseLamp, C.teal, 1.5), keepLive(yawNode));
  finish(group, 'dish', [
    cCyl(0.15, 1.15 * p, [0, 0.15, 0]),
    cCyl((hp - 0.3) / 2, 0.5 * p, [0, 0.3 + (hp - 0.3) / 2, 0]),
    cBox(0.28 * p, 0.45 * p, 0.24 * p, [0.7 * p, 0.25 + 0.45 * p, 0.16 * p]),
    cBall(R * 0.8, [0, hp, 0]),
  ]);
  return aimable(group, yawNode, pitchNode, hp, { yaw: 0, pitch: 0.6 }, opts.idle === false ? 'none' : 'scan', D * 3.7 + hp);
}

export interface Mast {
  object: THREE.Group;
  /** Blinks the warning beacon (a slow fade when reduced motion is on). */
  update(dt: number, elapsed: number): void;
}

/**
 * Lattice radio mast with drum antennas and a blinking beacon on top. Default 14 m tall.
 * It does not break unless asked: `breakable(makeMast({ height: 6 }), {})` makes a small one
 * that comes off its footing and topples, its beacon out.
 */
export function makeMast(opts: { height?: number; color?: string } = {}): Mast {
  const H = opts.height ?? 14;
  const color = opts.color ?? C.danger;
  const b0 = 0.78;
  const b1 = 0.2;
  const y0 = 0.4;
  const yTop = H - 1;
  const half = (y: number): number => b0 + ((b1 - b0) * (y - y0)) / (yTop - y0);
  const footing = (s: Sculpt): Sculpt => s.box(2.3, 0.4, 2.3, C.trim, { p: [0, 0.2, 0] });
  /** Everything above the footing: what comes down when a mast is broken. `l` takes its lamps. */
  const tower = (s: Sculpt, l: Sculpt | null): void => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.box(0.4, 0.2, 0.4, C.hull, { p: [sx * b0, 0.5, sz * b0] });
    const bays = Math.max(3, Math.round((yTop - y0) / 1.8));
    const bay = (yTop - y0) / bays;
    const corners: readonly (readonly [number, number])[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < bays; i++) {
      const ya = y0 + i * bay;
      const yb = ya + bay;
      const wa = half(ya);
      const wb = half(yb);
      const tint = i % 2 === 0 ? C.hull : C.orange;
      for (let c = 0; c < 4; c++) {
        const [cx, cz] = corners[c];
        const [nx, nz] = corners[(c + 1) % 4];
        s.beam([cx * wa, ya, cz * wa], [cx * wb, yb, cz * wb], 0.075, 0.075, tint);
        s.beam([cx * wb, yb, cz * wb], [nx * wb, yb, nz * wb], 0.05, 0.05, C.trimLight);
        // Zig-zag bracing; a full cross on the highest detail level.
        if (i % 2 === 0 || KIT.lod === 2) s.beam([cx * wa, ya, cz * wa], [nx * wb, yb, nz * wb], 0.04, 0.04, C.trimLight);
        if (i % 2 === 1 || KIT.lod === 2) s.beam([nx * wa, ya, nz * wa], [cx * wb, yb, cz * wb], 0.04, 0.04, C.trimLight);
      }
    }
    // Service platform with two drum antennas, whips and the beacon stalk.
    const yp = y0 + Math.round(bays * 0.62) * bay;
    const wp = half(yp);
    s.box(wp * 2 + 0.6, 0.08, wp * 2 + 0.6, C.trim, { p: [0, yp, 0] });
    for (const side of [-1, 1]) {
      s.cyl(0.42, 0.42, 0.2, seg(10, 8), C.hull, { p: [side * (wp + 0.42), yp + 0.62, 0], r: [0, 0, HALF_PI] });
      s.cyl(0.3, 0.3, 0.06, seg(10, 8), C.trim, { p: [side * (wp + 0.54), yp + 0.62, 0], r: [0, 0, HALF_PI] });
      s.box(0.3, 0.08, 0.08, C.trimLight, { p: [side * (wp + 0.2), yp + 0.62, 0] });
      l?.box(0.1, 0.1, 0.1, '#ffffff', { p: [side * half(y0 + 2 * bay), y0 + 2 * bay, side * half(y0 + 2 * bay)] });
    }
    s.cyl(0.05, 0.075, 1.25, 6, C.trimLight, { p: [0, yTop + 0.6, 0] });
    s.cyl(0.13, 0.13, 0.1, 6, C.trim, { p: [0, H + 0.2, 0] });
    s.cyl(0.012, 0.025, 1.6, 4, C.trim, { p: [b1 * 0.9, yTop + 0.8, b1 * 0.9] });
    s.cyl(0.012, 0.025, 1.1, 4, C.trim, { p: [-b1 * 0.9, yTop + 0.55, -b1 * 0.9] });
  };
  const geo = parts(`mast|${H}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    footing(s);
    tower(s, l);
    const beacon = new Sculpt().ball(0.17, 8, 5, '#ffffff', { p: [0, H + 0.38, 0] });
    return { body: s.build(), lamps: l.build(), beacon: beacon.build() };
  });

  const beaconMaterial = glow(color, 1).clone();
  const flare = new HaloMaterial({
    map: haloTexture(),
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(flare);
  sprite.position.y = H + 0.38;
  const group = new THREE.Group();
  const body = painted(geo.body);
  group.add(body, lit(geo.lamps, C.orange, 1.6), new THREE.Mesh(geo.beacon, beaconMaterial), sprite);
  const hull: number[] = [];
  const fallen: number[] = [];
  for (const [y, w] of [[0, b0 + 0.1], [yTop, b1 + 0.05]] as const) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        hull.push(sx * w, y, sz * w);
        // The lattice alone, from the top of the footing: a base narrow enough to go over.
        fallen.push(sx * w, Math.max(y, y0), sz * w);
      }
    }
  }
  finish(group, 'mast', [cHull(hull), cBox(1.15, 0.2, 1.15, [0, 0.2, 0])]);
  own(group, beaconMaterial, flare);

  const tint = new THREE.Color(color);
  const setLevel = (level: number): void => {
    beaconMaterial.color.copy(tint).multiplyScalar(0.35 + level * 2.6);
    flare.opacity = 0.12 + level * 0.7;
    sprite.scale.setScalar(1.2 + level * 2.6);
  };
  setLevel(0.4);
  /** Lying broken: the beacon is out. */
  let dead = false;
  let stump: THREE.Mesh | null = null;
  const meta = propMeta(group);
  if (meta) {
    meta.dormant = {
      kind: 'mast',
      mass: Math.max(40, 9 * H),
      shapes: [cHull(fallen)],
      onBreak() {
        const broken = parts(`mast-broken|${H}`, () => {
          const top = new Sculpt();
          tower(top, null);
          return { stump: footing(new Sculpt()).build(), tower: top.build() };
        });
        body.geometry = broken.tower;
        dead = true;
        beaconMaterial.color.copy(tint).multiplyScalar(DARK);
        sprite.visible = false;
        stump ??= painted(broken.stump);
        return stump;
      },
      onRestore() {
        body.geometry = geo.body;
        dead = false;
        sprite.visible = true;
      },
    };
  }
  return {
    object: group,
    update(_dt, elapsed) {
      if (dead) return;
      if (KIT.reducedMotion) {
        setLevel(0.45 + 0.2 * Math.sin(elapsed * 0.8));
        return;
      }
      // Double flash every 2.4 s.
      const t = (elapsed % 2.4) / 2.4;
      setLevel(t < 0.06 || (t > 0.13 && t < 0.19) ? 1 : 0);
    },
  };
}

/**
 * Row of solar panels on a torque tube, tilted towards the front (-Z). Default three panels,
 * each 1.9 × 2.8 m, 6.4 m wide overall.
 */
export function makeSolarArray(opts: { panels?: number; tilt?: number; height?: number } = {}): THREE.Group {
  const count = Math.max(1, Math.round(opts.panels ?? 3));
  const tilt = opts.tilt ?? 0.6;
  const hp = opts.height ?? 1.9;
  const pw = 1.9;
  const ph = 2.8;
  const gap = 0.14;
  const total = count * pw + (count - 1) * gap;
  const postX = total / 2 - 0.7;
  const geo = parts(`solar|${count}|${tilt}|${hp}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    s.box(total + 0.3, 0.15, 0.15, C.trimLight, { p: [0, hp - 0.16, 0] });
    for (const side of count > 1 ? [-1, 1] : [0]) {
      const x = side * postX;
      s.box(0.56, 0.16, 0.56, C.trim, { p: [x, 0.08, 0] });
      s.box(0.17, hp - 0.3, 0.17, C.trimLight, { p: [x, 0.16 + (hp - 0.3) / 2, 0] });
      s.beam([x, 0.2, 0.7], [x, hp - 0.5, 0.05], 0.08, 0.08, C.trimLight);
      s.box(0.3, 0.1, 0.3, C.trim, { p: [x, 0.05, 0.7] });
    }
    s.box(0.44, 0.52, 0.3, C.hull, { p: [postX, 0.95, -0.2] });
    s.box(0.5, 0.06, 0.36, C.trim, { p: [postX, 1.24, -0.2] });
    l.box(0.12, 0.08, 0.04, '#ffffff', { p: [postX, 1.02, -0.36] });

    s.push({ p: [0, hp, 0], r: [-tilt, 0, 0] });
    const cols = 2;
    const rows = 4;
    const cw = (pw - 0.12) / cols;
    const ch = (ph - 0.12) / rows;
    for (let i = 0; i < count; i++) {
      const x = -total / 2 + pw / 2 + i * (pw + gap);
      s.box(pw, 0.1, ph, C.hull, { p: [x, 0, 0] });
      s.box(pw * 0.86, 0.07, ph * 0.86, C.shade, { p: [x, -0.08, 0] });
      s.box(0.34, 0.12, 0.34, C.foil, { p: [x, -0.16, ph * 0.2] });
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          // A few lighter cells suggest the sky reflecting off the glass.
          const sheen = (c + r + i) % 3 === 0;
          s.box(cw - 0.06, 0.03, ch - 0.06, sheen ? C.trimLight : C.trim, {
            p: [x - pw / 2 + 0.06 + (c + 0.5) * cw, 0.055, -ph / 2 + 0.06 + (r + 0.5) * ch],
          });
        }
      }
    }
    s.pop();
    return { body: s.build(), lamp: l.build() };
  });
  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.lamp, C.teal, 1.6));
  const colliders: ColliderSpec[] = [cBox(total / 2, 0.09, ph / 2, [0, hp, 0], [-tilt, 0, 0])];
  for (const side of count > 1 ? [-1, 1] : [0]) colliders.push(cBox(0.14, hp / 2, 0.4, [side * postX, hp / 2, 0.3]));
  return finish(group, 'solar-array', colliders);
}

/**
 * Telescope on a fork mount. Idle it drifts slowly round as if tracking; `aim` / `aimAt` point it.
 * Default tube 4.2 m long with a 1.1 m aperture; the pivot height follows from the tube.
 */
export function makeTelescope(opts: { length?: number; aperture?: number; height?: number; color?: string; idle?: boolean } = {}): Aimable {
  const L = opts.length ?? 4.2;
  const r = (opts.aperture ?? 1.1) / 2;
  const color = opts.color ?? C.orange;
  // The tube pivots a fifth of the way along; the fork is tall enough for its tail to swing through.
  const rear = 0.2 * L;
  const front = rear - L;
  const lift = Math.hypot(rear + 0.28, r + 0.08) + 0.36;
  const hp = opts.height ?? lift + 1.5;
  const half = r + 0.22;
  const geo = parts(`telescope|${L}|${r}|${hp}|${color}`, () => {
    const base = new Sculpt();
    const fork = new Sculpt();
    const tube = new Sculpt();
    const lamp = new Sculpt();
    const lens = new Sculpt();
    const col = hp - lift - 0.3;
    base.cyl(1.15, 1.28, 0.3, 8, C.trim, { p: [0, 0.15, 0] });
    base.cyl(0.42, 0.54, col, 8, C.hull, { p: [0, 0.3 + col / 2, 0] });
    base.cyl(0.58, 0.58, 0.16, 8, color, { p: [0, 0.3 + col - 0.12, 0] });

    fork.cyl(0.64, 0.64, 0.16, 8, C.trim, { p: [0, 0.08, 0] });
    fork.box(half * 2 + 0.24, 0.14, 0.72, C.hull, { p: [0, 0.23, 0] });
    for (const side of [-1, 1]) {
      fork.box(0.22, lift - 0.12, 0.6, C.hull, { p: [side * half, 0.3 + (lift - 0.12) / 2, 0] });
      fork.box(0.24, 0.5, 0.36, C.shade, { p: [side * half, 0.55, 0] });
      fork.cyl(0.17, 0.17, 0.1, 8, color, { p: [side * (half + 0.15), lift, 0], r: [0, 0, HALF_PI] });
    }

    const sides = seg(12, 8);
    const lie: V3 = [HALF_PI, 0, 0];
    tube.cyl(r, r, L, sides, C.hull, { p: [0, 0, (front + rear) / 2], r: lie });
    tube.cyl(r + 0.08, r + 0.08, 0.5, sides, C.trim, { p: [0, 0, rear - 0.2], r: lie });
    tube.cyl(r + 0.07, r + 0.07, 1, sides, C.shade, { p: [0, 0, front + 0.45], r: lie });
    tube.cyl(r + 0.1, r + 0.1, 0.18, sides, color, { p: [0, 0, front + 1.08], r: lie });
    tube.cyl(r - 0.05, r - 0.05, 0.04, sides, C.trim, { p: [0, 0, front - 0.06], r: lie });
    for (const side of [-1, 1]) tube.box(0.2, 0.46, 0.56, C.trim, { p: [side * (r + 0.04), 0, 0] });
    tube.box(0.5, 0.46, 0.26, C.shade, { p: [0, 0, rear + 0.14] });
    tube.cyl(0.1, 0.1, 1.3, 6, C.trim, { p: [0, r + 0.2, front * 0.45], r: lie });
    for (const dz of [-0.45, 0.45]) tube.box(0.1, 0.24, 0.1, C.trimLight, { p: [0, r + 0.1, front * 0.45 + dz] });
    lamp.box(0.12, 0.12, 0.04, '#ffffff', { p: [0.12, 0.08, rear + 0.275] });
    lens.cyl(r * 0.72, r * 0.72, 0.03, sides, '#ffffff', { p: [0, 0, front - 0.08], r: lie });
    return { base: base.build(), fork: fork.build(), tube: tube.build(), lamp: lamp.build(), lens: lens.build() };
  });

  const group = new THREE.Group();
  const yawNode = new THREE.Group();
  const pitchNode = new THREE.Group();
  yawNode.position.y = hp - lift;
  pitchNode.position.y = lift;
  pitchNode.add(painted(geo.tube), lit(geo.lamp, C.teal, 1.6), lit(geo.lens, C.glass, 0.95));
  yawNode.add(painted(geo.fork), pitchNode);
  group.add(painted(geo.base), keepLive(yawNode));
  finish(group, 'telescope', [
    cCyl(0.15, 1.25, [0, 0.15, 0]),
    cCyl((hp - lift - 0.3) / 2, 0.58, [0, 0.3 + (hp - lift - 0.3) / 2, 0]),
    // The fork turns, so it gets a drum; the tube swings, so it gets a ball.
    cCyl(lift / 2, half + 0.15, [0, hp - lift / 2, 0]),
    cBall(Math.max(1, L * 0.34), [0, hp, 0]),
  ]);
  return aimable(group, yawNode, pitchNode, hp, { yaw: 0, pitch: 0.7 }, opts.idle === false ? 'none' : 'drift', L + r);
}

/**
 * Hangar bay: a ribbed shell open at the front (-Z) that the rover can drive into, with a dark
 * floor, a hazard threshold, lit roof strips and a name on the fascia.
 * `width` is the clear inside width. Default 9 × 8 m and 5 m to the ridge.
 * `height` is the ridge, NOT the door: the fascia hangs 1.5 m below it, so the door is
 * `height - 1.5` high (3.5 m by default). Pass `clearance` to set the door height itself;
 * the fascia keeps at least 0.9 m for the name.
 */
export function makeHangar(opts: { width?: number; depth?: number; height?: number; clearance?: number; label?: string; color?: string } = {}): THREE.Group {
  const W = opts.width ?? 9;
  const D = opts.depth ?? 8;
  const H = opts.height ?? 5;
  const color = opts.color ?? C.teal;
  const t = 0.3;
  const hw = H * 0.56;
  const ch = Math.min(2, W * 0.24);
  const xo = W / 2 + t;
  const clear = Math.min(opts.clearance ?? H - 1.5, H - 0.9);
  /** Outer x of the shell at height y (on the sloping shoulder above the wall). */
  const edge = (y: number): number => (y <= hw ? xo : xo - (ch * (y - hw)) / (H - hw));
  const slope = Math.hypot(ch, H - hw);
  const pitch = Math.atan2(H - hw, ch);
  const geo = parts(`hangar|${W}|${D}|${H}|${clear}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const strip = new Sculpt();
    // Skin.
    for (const side of [-1, 1]) {
      s.box(t, hw, D - 0.06, C.hull, { p: [side * (xo - t / 2), hw / 2, 0] });
      s.beam([side * (xo - t / 2), hw - 0.05, 0], [side * (xo - ch - t / 2 + 0.12), H - t / 2, 0], t, D - 0.06, C.hull);
      s.box(0.05, hw - 1.1, D - 1.6, C.shade, { p: [side * (xo + 0.02), hw / 2 + 0.1, 0] });
      for (const z of [-D * 0.25, D * 0.25]) l.box(0.06, 0.26, 0.9, '#ffffff', { p: [side * (xo + 0.04), hw * 0.62, z] });
    }
    s.box((xo - ch) * 2 + 0.2, t, D - 0.06, C.hull, { p: [0, H - t / 2, 0] });
    s.prism([[-xo, 0], [xo, 0], [xo, hw], [xo - ch, H], [-xo + ch, H], [-xo, hw]], t, C.shade, { p: [0, 0, D / 2 - t / 2 - 0.03] });
    // Ribs, proud of the skin.
    for (const z of [-D / 2 + 0.22, 0, D / 2 - 0.22]) {
      for (const side of [-1, 1]) {
        s.box(t + 0.18, hw, 0.44, C.trim, { p: [side * (xo - t / 2), hw / 2, z] });
        s.beam([side * (xo - t / 2), hw - 0.05, z], [side * (xo - ch - t / 2 + 0.12), H - t / 2, z], t + 0.18, 0.44, C.trim);
      }
      s.box((xo - ch) * 2 + 0.2, t + 0.18, 0.44, C.trim, { p: [0, H - t / 2, z] });
    }
    // Fascia over the opening.
    const xc = edge(clear);
    s.prism([[-xc, clear], [xc, clear], [xo - ch, H], [-xo + ch, H]], 0.36, C.trim, { p: [0, 0, -D / 2 + 0.16] });
    strip.box(xc * 2 - 0.5, 0.08, 0.12, '#ffffff', { p: [0, clear - 0.04, -D / 2 + 0.12] });
    // Floor, threshold and guide line.
    s.box(W, 0.05, D, C.floor, { p: [0, 0.025, 0] });
    const tiles = Math.max(4, Math.round(W / 0.75));
    for (let i = 0; i < tiles; i++) {
      s.box(W / tiles, 0.06, 0.5, i % 2 === 0 ? C.orange : C.trim, { p: [-W / 2 + (i + 0.5) * (W / tiles), 0.03, -D / 2 + 0.25] });
    }
    s.box(0.16, 0.06, D - 1.6, C.hull, { p: [0, 0.03, 0.3] });
    // Back wall dressing and interior lights.
    s.box(W * 0.62, 0.5, 0.06, color, { p: [0, hw * 0.72, D / 2 - t - 0.03] });
    s.box(W * 0.62, 0.12, 0.06, C.trim, { p: [0, hw * 0.72 - 0.4, D / 2 - t - 0.03] });
    for (const side of [-1, 1]) l.box(0.14, 0.06, D - 1.4, '#ffffff', { p: [side * (xo - ch) * 0.55, H - t - 0.03, 0] });
    return { body: s.build(), lamps: l.build(), strip: strip.build() };
  });

  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.lamps, C.yellow, 1.5), lit(geo.strip, color, 1.8));
  const shoulder = xo - ch / 2 - t / 2;
  finish(group, 'hangar', [
    cBox(t / 2, hw / 2, D / 2, [-(xo - t / 2), hw / 2, 0]),
    cBox(t / 2, hw / 2, D / 2, [xo - t / 2, hw / 2, 0]),
    cBox(slope / 2, t / 2, D / 2, [-shoulder, (hw + H) / 2 - t / 2, 0], [0, 0, pitch]),
    cBox(slope / 2, t / 2, D / 2, [shoulder, (hw + H) / 2 - t / 2, 0], [0, 0, -pitch]),
    cBox(xo - ch, t / 2, D / 2, [0, H - t / 2, 0]),
    cBox(xo, hw / 2, t / 2, [0, hw / 2, D / 2 - t / 2]),
    cBox(xo - ch * 0.5, (H - hw) / 2, t / 2, [0, (H + hw) / 2, D / 2 - t / 2]),
    cBox(xo - ch, (H - clear) / 2, 0.18, [0, (H + clear) / 2, -D / 2 + 0.18]),
  ]);
  if (opts.label) {
    const label = makeLabel(opts.label.toUpperCase(), { height: 0.8, weight: 700, color: C.hull, letterSpacing: 0.08, fontSize: 112, maxSize: 1024 });
    label.object.scale.setScalar(Math.min(1, ((xo - ch) * 2 - 0.4) / label.width, (H - clear - 0.5) / label.height));
    label.object.position.set(0, (H + clear) / 2 + 0.05, -D / 2 - 0.032);
    group.add(label.object);
    own(group, label);
  }
  return group;
}

/* ==================================================== interactive affordances */

export interface BeaconPadOptions {
  /** Outer radius of the ring in metres. Default 1.8. */
  radius?: number;
  /** Default hologram teal. */
  color?: string;
  /** Floating diamond above the pad, visible from far away. Default true. */
  marker?: boolean;
  /** Idle height of the diamond's centre. Lower it in front of a readable screen. */
  markerHeight?: number;
  /** Multiplies what a focused pad adds to its light column. Default 1; about 0.5 on bright ground, where the full column hides what stands behind it. */
  focusGlow?: number;
}

export interface BeaconPad {
  object: THREE.Group;
  readonly active: boolean;
  /** Idle: a slow pulse and ripple. Active (e.g. focused): bright ring, tall light column. */
  setActive(on: boolean): void;
  update(dt: number, elapsed: number): void;
}

/** A beacon pad placed by `PropSet.beacon`, together with its interactable. */
export interface PlacedBeacon extends BeaconPad {
  /** False while the pad is out of play. */
  readonly listed: boolean;
  /**
   * Take the pad out of play or put it back. Unlisted, the pad is hidden and its interactable
   * is removed from `ctx.interactions`, so it can neither be focused nor used.
   */
  setListed(listed: boolean): void;
}

/** The parts of a beacon pad of radius 1, shared by every pad. */
function beaconParts(): { casing: THREE.BufferGeometry; ring: THREE.BufferGeometry; column: THREE.BufferGeometry; ripple: THREE.BufferGeometry; marker: THREE.BufferGeometry } {
  return parts('beacon', () => {
    const sides = seg(32, 16);
    // A dark plate, so the lit ring reads against sunlit regolith.
    const casing = new Sculpt();
    casing.sector(0, 0.8, 0, TAU, C.floor, 0.018);
    casing.sector(0.8, 1, 0, TAU, C.trim, 0.05);
    casing.cyl(1, 1.06, 0.05, sides, C.trim, { p: [0, 0.025, 0] }, true);
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4;
      casing.box(0.2, 0.08, 0.1, C.hull, { p: [Math.sin(a) * 1.01, 0.04, Math.cos(a) * 1.01], r: [0, a, 0] });
    }
    const ring = new Sculpt();
    ring.sector(0.86, 0.94, 0, TAU, '#ffffff', 0.056);
    ring.sector(0.3, 0.34, 0, TAU, '#ffffff', 0.024);
    for (let i = 0; i < 4; i++) {
      // Arrowheads pointing at the middle: "park here".
      const a = Math.PI / 4 + (i * TAU) / 4;
      const tip: V3 = [Math.sin(a) * 0.44, 0.024, Math.cos(a) * 0.44];
      const left: V3 = [Math.sin(a + 0.16) * 0.7, 0.024, Math.cos(a + 0.16) * 0.7];
      const right: V3 = [Math.sin(a - 0.16) * 0.7, 0.024, Math.cos(a - 0.16) * 0.7];
      ring.tri(tip, right, left, '#ffffff');
    }
    const column = new Sculpt();
    column.cyl(0.86, 0.86, 1, sides, '#ffffff', { p: [0, 0.55, 0] }, true);
    column.fade((_x, y) => (1 - (y - 0.05)) ** 2);
    const ripple = new Sculpt().sector(0.72, 0.8, 0, TAU, '#ffffff', 0.026);
    const marker = new THREE.OctahedronGeometry(0.2);
    marker.scale(1, 1.55, 1);
    return { casing: casing.build(), ring: ring.build(), column: column.build(), ripple: ripple.build(), marker };
  });
}

/**
 * Beacon pad: the glowing ground ring that says "you can do something here". Flat and without
 * a collider, so the rover parks right on it. `PropSet.beacon` wires one to an interactable.
 */
export function makeBeaconPad(opts: BeaconPadOptions = {}): BeaconPad {
  const R = opts.radius ?? 1.8;
  const color = opts.color ?? C.teal;
  const glowGain = opts.focusGlow ?? 1;
  const geo = beaconParts();

  const tint = new THREE.Color(color);
  const ringMaterial = glow(color, 1).clone();
  const columnMaterial = holo(color, 0.15).clone();
  columnMaterial.vertexColors = true;
  const rippleMaterial = holo(color, 0.4).clone();

  const flat = new THREE.Group();
  flat.scale.set(R, 1, R);
  const casing = painted(geo.casing);
  casing.castShadow = false;
  const column = new THREE.Mesh(geo.column, columnMaterial);
  const ripple = new THREE.Mesh(geo.ripple, rippleMaterial);
  flat.add(casing, keepLive(new THREE.Mesh(geo.ring, ringMaterial)), column);
  const rich = KIT.lod > 0;
  if (rich) flat.add(ripple);
  const group = new THREE.Group();
  group.add(flat);
  let marker: THREE.Mesh | null = null;
  const markerHeight = opts.markerHeight ?? 1.7;
  if (opts.marker ?? true) {
    marker = keepLive(new THREE.Mesh(geo.marker, ringMaterial));
    marker.position.y = markerHeight;
    group.add(marker);
  }
  finish(group, 'beacon-pad');
  own(group, ringMaterial, columnMaterial, rippleMaterial);

  const phase = (R * 5.1) % TAU;
  let target = 0;
  let k = 0;
  let wave = 0;
  const apply = (pulse: number): void => {
    ringMaterial.color.copy(tint).multiplyScalar(1.05 + 0.35 * pulse + 0.7 * k);
    columnMaterial.opacity = 0.1 + 0.05 * pulse + 0.14 * glowGain * k;
    column.scale.y = 0.6 + 1.6 * k;
  };
  apply(0.5);
  ripple.visible = false;

  return {
    object: group,
    get active() {
      return target === 1;
    },
    setActive(on) {
      target = on ? 1 : 0;
    },
    update(dt, elapsed) {
      k += (target - k) * (1 - Math.exp(-dt * 7));
      if (KIT.reducedMotion) {
        apply(0.5);
        return;
      }
      apply(0.5 + 0.5 * Math.sin(elapsed * 2.2 + phase));
      if (rich) {
        wave = (wave + dt / (2.6 - 1.4 * k)) % 1;
        const grow = 0.2 + 0.8 * (1 - (1 - wave) ** 2);
        ripple.visible = true;
        ripple.scale.set(grow, 1, grow);
        rippleMaterial.opacity = (1 - wave) * (0.45 + 0.4 * k);
      }
      if (marker) {
        marker.rotation.y += dt * (0.9 + 2.6 * k);
        marker.position.y = markerHeight + Math.sin(elapsed * 1.7 + phase) * 0.12 + 0.3 * k;
      }
    },
  };
}

export interface BeaconPadRow {
  object: THREE.Group;
  /** The dark plates of all the pads as one static mesh. A place that merges its statics can bake this and remove it. */
  readonly plates: THREE.Mesh;
  /** Pad `index` bright with a tall light column (focused), or back to its idle pulse. */
  setActive(index: number, on: boolean): void;
  update(dt: number, elapsed: number): void;
}

const _rowMatrix = new THREE.Matrix4();
const _rowColor = new THREE.Color();

/**
 * Several beacon pads of one size and colour, drawn together: the plates are one mesh and the
 * rings, light columns and ripples one instanced mesh each, so a row of any length costs four
 * draw calls where single pads cost four apiece. Each pad looks and moves like
 * `makeBeaconPad({ marker: false })`. `spots` are in the object's own space.
 * `PropSet.beacons` wires a row to its interactables.
 */
export function makeBeaconPadRow(spots: readonly Vec3Like[], opts: { radius?: number; color?: string; focusGlow?: number } = {}): BeaconPadRow {
  const R = opts.radius ?? 1.8;
  const glowGain = opts.focusGlow ?? 1;
  const count = spots.length;
  const geo = beaconParts();
  const tint = new THREE.Color(opts.color ?? C.teal);

  const merged = new Sculpt();
  for (const spot of spots) merged.merge(geo.casing, _rowMatrix.makeScale(R, 1, R).setPosition(spot.x, spot.y, spot.z));
  const plateGeometry = merged.build();
  const plates = painted(plateGeometry);
  plates.castShadow = false;

  // The pads differ only in brightness, so that is carried per instance: the materials stay
  // white, and for the additive parts opacity and colour are the same thing.
  const ringMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const lightMaterial = holo('#ffffff', 1).clone();
  lightMaterial.vertexColors = true;
  const rings = keepLive(new THREE.InstancedMesh(geo.ring, ringMaterial, count));
  const columns = keepLive(new THREE.InstancedMesh(geo.column, lightMaterial, count));
  const ripples = KIT.lod > 0 ? keepLive(new THREE.InstancedMesh(geo.ripple, lightMaterial, count)) : null;

  const group = new THREE.Group();
  group.add(plates, rings, columns);
  if (ripples) group.add(ripples);
  finish(group, 'beacon-pad-row');
  own(group, plateGeometry, ringMaterial, lightMaterial, rings, columns);
  if (ripples) own(group, ripples);

  const phase = (R * 5.1) % TAU;
  const target = new Float32Array(count);
  const level = new Float32Array(count);
  const wave = new Float32Array(count);
  let settled = false;
  const place = (mesh: THREE.InstancedMesh, i: number, across: number, up: number): void => {
    const spot = spots[i];
    mesh.setMatrixAt(i, _rowMatrix.makeScale(R * across, up, R * across).setPosition(spot.x, spot.y, spot.z));
  };
  const apply = (pulse: number): void => {
    for (let i = 0; i < count; i++) {
      const k = level[i];
      rings.setColorAt(i, _rowColor.copy(tint).multiplyScalar(1.05 + 0.35 * pulse + 0.7 * k));
      columns.setColorAt(i, _rowColor.copy(tint).multiplyScalar(0.1 + 0.05 * pulse + 0.14 * glowGain * k));
      place(columns, i, 1, 0.6 + 1.6 * k);
    }
    columns.instanceMatrix.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    if (columns.instanceColor) columns.instanceColor.needsUpdate = true;
  };
  // Bounds are taken once, with every part at its largest; what moves afterwards stays inside.
  for (let i = 0; i < count; i++) {
    place(rings, i, 1, 1);
    place(columns, i, 1, 2.2);
    if (ripples) {
      place(ripples, i, 1, 1);
      ripples.setColorAt(i, _rowColor.setScalar(0));
    }
  }
  rings.computeBoundingSphere();
  columns.computeBoundingSphere();
  if (ripples) {
    ripples.computeBoundingSphere();
    ripples.visible = false;
  }
  apply(0.5);

  return {
    object: group,
    plates,
    setActive(index, on) {
      if (index >= 0 && index < count) target[index] = on ? 1 : 0;
    },
    update(dt, elapsed) {
      const ease = 1 - Math.exp(-dt * 7);
      let moving = false;
      for (let i = 0; i < count; i++) {
        level[i] += (target[i] - level[i]) * ease;
        if (Math.abs(target[i] - level[i]) > 0.002) moving = true;
      }
      if (KIT.reducedMotion) {
        // Nothing pulses, so the buffers are only written while a pad is lighting up or settling.
        if (moving || !settled) apply(0.5);
        settled = !moving;
        return;
      }
      apply(0.5 + 0.5 * Math.sin(elapsed * 2.2 + phase));
      if (!ripples) return;
      for (let i = 0; i < count; i++) {
        const k = level[i];
        wave[i] = (wave[i] + dt / (2.6 - 1.4 * k)) % 1;
        place(ripples, i, 0.2 + 0.8 * (1 - (1 - wave[i]) ** 2), 1);
        ripples.setColorAt(i, _rowColor.copy(tint).multiplyScalar((1 - wave[i]) * (0.45 + 0.4 * k)));
      }
      ripples.visible = true;
      ripples.instanceMatrix.needsUpdate = true;
      if (ripples.instanceColor) ripples.instanceColor.needsUpdate = true;
    },
  };
}

/** A rectangle facing -Z whose texture reads left to right from the -Z side. `tile` repeats V. */
function screenPlane(w: number, h: number, tile = 1): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(w, h);
  geometry.rotateY(Math.PI);
  if (tile !== 1) {
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * tile);
  }
  return geometry;
}

interface ScreenContent {
  /** A card to print on the screen (the prop makes and owns the texture). */
  card?: CardData;
  /** Large numeral on the card, e.g. the project number. */
  index?: string | number;
  /** Call to action pill on the card. */
  footer?: string;
  /** Card theme. */
  theme?: TextPanelTheme;
  /** Or bring your own texture (you dispose it). Must be opaque or premultiplied. */
  texture?: THREE.Texture;
}

/** Shared by the holo screen and the billboard: the slot a texture or a card goes into. */
function contentSlot(
  owner: THREE.Group,
  screen: THREE.Mesh,
  material: THREE.MeshBasicMaterial,
  aspect: number,
  style: { theme: TextPanelTheme; accent: string; index?: string | number; footer?: string },
): { setTexture(texture: THREE.Texture | null): void; setCard(card: CardData): void } {
  let panel: PanelTexture | null = null;
  const show = (texture: THREE.Texture | null): void => {
    material.map = texture;
    material.needsUpdate = true;
    screen.visible = texture !== null;
  };
  // The card texture is created on first use and then redrawn in place.
  own(owner, { dispose: () => panel?.dispose() });
  return {
    setTexture: show,
    setCard(card) {
      if (panel) panel.redraw(card);
      else panel = makeTextPanelTexture(card, { aspect, theme: style.theme, accent: card.accent ?? style.accent, index: style.index, footer: style.footer });
      show(panel.texture);
    },
  };
}

export interface HoloScreenOptions extends ScreenContent {
  /** Keep small text still and omit the moving scan lines. */
  steady?: boolean;
  /** Panel size in metres. Default 4 × 2.25. */
  width?: number;
  height?: number;
  /** Height of the panel's bottom edge above the ground. Default 1.3. */
  elevation?: number;
  /** Default hologram teal. */
  color?: string;
}

export interface HoloScreen {
  object: THREE.Group;
  /** The mesh showing the content (faces -Z). */
  screen: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly width: number;
  readonly height: number;
  setTexture(texture: THREE.Texture | null): void;
  setCard(card: CardData): void;
  /** Brighten the projection, e.g. while its interactable is focused. */
  setActive(on: boolean): void;
  update(dt: number, elapsed: number): void;
}

/**
 * Holo screen: a panel of light floating above a small projector, with a glowing frame and
 * drifting scanlines. Content reads from the -Z side. Only the projector has a collider, so
 * the rover can drive through the image.
 */
export function makeHoloScreen(opts: HoloScreenOptions = {}): HoloScreen {
  const w = opts.width ?? 4;
  const h = opts.height ?? 2.25;
  const elevation = opts.elevation ?? 1.3;
  const color = opts.color ?? C.teal;
  const geo = parts(`holo|${w}|${h}|${elevation}`, () => {
    const base = new Sculpt();
    base.cyl(0.42, 0.52, 0.16, 8, C.trim, { p: [0, 0.08, 0] });
    base.cyl(0.3, 0.36, 0.07, 8, C.hull, { p: [0, 0.195, 0] });
    for (const side of [-1, 1]) base.box(0.1, 0.24, 0.56, C.trim, { p: [side * 0.44, 0.12, 0] });
    base.box(0.3, 0.05, 0.12, C.orange, { p: [0, 0.14, -0.5] });

    const beam = new Sculpt();
    beam.sector(0, 0.25, 0, TAU, '#ffffff', 0.235);
    const top = elevation - 0.1;
    beam.quad([0.14, 0.24, 0], [-0.14, 0.24, 0], [-w * 0.48, top, 0], [w * 0.48, top, 0], '#ffffff');
    beam.fade((_x, y) => (y < 0.25 ? 1 : 0.5 - 0.44 * ((y - 0.24) / (top - 0.24))));

    const frame = new Sculpt();
    const fx = w / 2 + 0.07;
    const fy = h / 2 + 0.07;
    frame.box(w + 0.2, 0.05, 0.05, '#ffffff', { p: [0, fy, 0] });
    frame.box(w + 0.2, 0.05, 0.05, '#ffffff', { p: [0, -fy, 0] });
    frame.box(w * 0.3, 0.1, 0.07, '#ffffff', { p: [0, -fy - 0.03, 0] });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) frame.box(0.05, h * 0.24, 0.05, '#ffffff', { p: [sx * fx, sy * (fy - h * 0.12), 0] });

    return {
      base: base.build(),
      beam: beam.build(),
      frame: frame.build(),
      back: new THREE.PlaneGeometry(w, h),
      screen: screenPlane(w, h),
      scan: screenPlane(w, h, h * 6),
    };
  });

  const group = new THREE.Group();
  const beamMat = holo(color, 0.3).clone();
  beamMat.vertexColors = true;
  const panel = keepLive(new THREE.Group());
  const centre = elevation + h / 2;
  panel.position.y = centre;
  const backdrop = new THREE.Mesh(
    geo.back,
    ownMaterial(
      'holo-backdrop',
      () =>
        new THREE.MeshBasicMaterial({
          color: PALETTE.uiBg,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        }),
    ),
  );
  const contentMaterial = makeTextMaterial(null, { transparent: true, decal: false });
  const screen = new THREE.Mesh(geo.screen, contentMaterial);
  // Offsets (not renderOrder) put content over backdrop, so things in front still sort properly.
  screen.position.z = -0.03;
  screen.visible = false;
  panel.add(backdrop, screen, lit(geo.frame, color, 1.6));
  if (KIT.lod > 0 && !opts.steady) {
    const scan = new THREE.Mesh(
      geo.scan,
      ownMaterial(
        `holo-scan|${color}`,
        () =>
          new HoloMaterial({
            map: scanTexture(),
            color,
            transparent: true,
            opacity: 0.09,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          }),
      ),
    );
    scan.position.z = -0.06;
    panel.add(scan);
  }
  group.add(painted(geo.base), new THREE.Mesh(geo.beam, beamMat), panel);
  finish(group, 'holo-screen', [cCyl(0.11, 0.52, [0, 0.11, 0])]);
  own(group, beamMat, contentMaterial);

  const slot = contentSlot(group, screen, contentMaterial, w / h, {
    theme: opts.theme ?? 'holo',
    accent: color,
    index: opts.index,
    footer: opts.footer,
  });
  if (opts.card) slot.setCard(opts.card);
  else if (opts.texture) slot.setTexture(opts.texture);

  const phase = (w * 2.3 + elevation) % TAU;
  let target = 0;
  let k = 0;
  return {
    object: group,
    screen,
    width: w,
    height: h,
    setTexture: slot.setTexture,
    setCard: slot.setCard,
    setActive(on) {
      target = on ? 1 : 0;
    },
    update(dt, elapsed) {
      k += (target - k) * (1 - Math.exp(-dt * 6));
      beamMat.opacity = 0.3 + 0.35 * k;
      panel.scale.setScalar(1 + 0.03 * k);
      if (KIT.reducedMotion || opts.steady) return;
      panel.position.y = centre + Math.sin(elapsed * 0.9 + phase) * 0.045;
      // One shared texture: every screen writes the same value, so the lines drift in step.
      scanTexture().offset.y = elapsed * 0.11;
    },
  };
}

export interface BillboardOptions extends ScreenContent {
  /** Screen size in metres. Default 6 × 3.4. */
  width?: number;
  height?: number;
  /** Height of the screen's bottom edge above the ground. Default 1.7. */
  clearance?: number;
  /** Colour of the lit frame. Default signal orange. */
  color?: string;
}

export interface Billboard {
  object: THREE.Group;
  /** The mesh showing the content (faces -Z). */
  screen: THREE.Mesh;
  readonly width: number;
  readonly height: number;
  setTexture(texture: THREE.Texture | null): void;
  setCard(card: CardData): void;
}

/**
 * Billboard on two braced legs: a hull-framed screen with a glowing border and down-lights,
 * showing a card (dark theme by default) or your own texture. Reads from the -Z side.
 * It does not break unless asked (`breakable(board, {})`): it then comes off its feet and goes
 * over, lights out.
 */
export function makeBillboard(opts: BillboardOptions = {}): Billboard {
  const w = opts.width ?? 6;
  const h = opts.height ?? 3.4;
  const clear = opts.clearance ?? 1.7;
  const color = opts.color ?? C.orange;
  const cy = clear + h / 2;
  const lx = w * 0.3;
  const top = cy + h / 2 + 0.23;
  const downLights = Math.max(2, Math.round(w / 2.2));
  const feet = (s: Sculpt): Sculpt => {
    for (const side of [-1, 1]) {
      const x = side * lx;
      s.box(0.9, 0.2, 0.9, C.trim, { p: [x, 0.1, 0.24] });
      s.box(0.5, 0.12, 0.5, C.hull, { p: [x, 0.26, 0.24] });
      s.box(0.5, 0.14, 0.5, C.trim, { p: [x, 0.07, 1.5] });
    }
    return s;
  };
  /** Legs, braces, panel and lamp arms: what comes down when a billboard is broken. */
  const stand = (s: Sculpt): Sculpt => {
    for (const side of [-1, 1]) {
      const x = side * lx;
      s.box(0.26, cy + h * 0.2, 0.26, C.trim, { p: [x, (cy + h * 0.2) / 2, 0.24] });
      s.beam([x, 0.1, 1.5], [x, cy, 0.3], 0.13, 0.13, C.trimLight);
    }
    s.box(w + 0.46, h + 0.46, 0.2, C.hull, { p: [0, cy, 0] });
    s.box(w + 0.14, h + 0.14, 0.04, C.trim, { p: [0, cy, -0.105] });
    s.box(w * 0.9, h * 0.8, 0.06, C.shade, { p: [0, cy, 0.12] });
    for (const dy of [-1, 1]) s.box(w + 0.3, 0.14, 0.1, C.trim, { p: [0, cy + dy * h * 0.3, 0.16] });
    for (let i = 0; i < downLights; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / downLights;
      s.beam([x, top - 0.05, -0.02], [x, top + 0.32, -0.5], 0.06, 0.06, C.trimLight);
      s.box(0.44, 0.08, 0.24, C.hull, { p: [x, top + 0.34, -0.56] });
    }
    return s;
  };
  const geo = parts(`billboard|${w}|${h}|${clear}`, () => {
    const s = stand(feet(new Sculpt()));
    const frame = new Sculpt();
    const lamps = new Sculpt();
    frame.box(w + 0.2, 0.06, 0.03, '#ffffff', { p: [0, cy + h / 2 + 0.07, -0.125] });
    frame.box(w + 0.2, 0.06, 0.03, '#ffffff', { p: [0, cy - h / 2 - 0.07, -0.125] });
    for (const side of [-1, 1]) frame.box(0.06, h + 0.2, 0.03, '#ffffff', { p: [side * (w / 2 + 0.07), cy, -0.125] });
    for (let i = 0; i < downLights; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / downLights;
      lamps.box(0.34, 0.03, 0.16, '#ffffff', { p: [x, top + 0.285, -0.56] });
    }
    return { body: s.build(), frame: frame.build(), lamps: lamps.build(), screen: screenPlane(w, h) };
  });

  const group = new THREE.Group();
  const contentMaterial = makeTextMaterial(null, { transparent: false, decal: true });
  const screen = new THREE.Mesh(geo.screen, contentMaterial);
  screen.position.set(0, cy, -0.13);
  screen.visible = false;
  const body = painted(geo.body);
  const frame = lit(geo.frame, color, 1.7);
  const lamps = lit(geo.lamps, C.yellow, 1.8);
  group.add(body, frame, lamps, screen);
  finish(group, 'billboard', [
    cBox(0.45, 0.1, 0.45, [-lx, 0.1, 0.24]),
    cBox(0.45, 0.1, 0.45, [lx, 0.1, 0.24]),
    cBox(0.13, cy / 2, 0.13, [-lx, cy / 2, 0.24]),
    cBox(0.13, cy / 2, 0.13, [lx, cy / 2, 0.24]),
    cBox(w / 2 + 0.23, h / 2 + 0.23, 0.13, [0, cy, 0]),
  ]);
  own(group, contentMaterial);
  let stump: THREE.Mesh | null = null;
  const meta = propMeta(group);
  if (meta) {
    meta.dormant = {
      kind: 'panel',
      lit: true,
      mass: 14 * w,
      // The legs above the feet, and the panel.
      shapes: [
        cBox(0.13, (cy - 0.32) / 2, 0.13, [-lx, (cy + 0.32) / 2, 0.24]),
        cBox(0.13, (cy - 0.32) / 2, 0.13, [lx, (cy + 0.32) / 2, 0.24]),
        cBox(w / 2 + 0.23, h / 2 + 0.23, 0.13, [0, cy, 0]),
      ],
      onBreak() {
        const broken = parts(`billboard-broken|${w}|${h}|${clear}`, () => ({ stump: feet(new Sculpt()).build(), stand: stand(new Sculpt()).build() }));
        body.geometry = broken.stand;
        frame.material = glow(color, DARK);
        lamps.material = glow(C.yellow, DARK);
        stump ??= painted(broken.stump);
        return stump;
      },
      onRestore() {
        body.geometry = geo.body;
        frame.material = glow(color, 1.7);
        lamps.material = glow(C.yellow, 1.8);
      },
    };
  }
  const slot = contentSlot(group, screen, contentMaterial, w / h, {
    theme: opts.theme ?? 'dark',
    accent: color,
    index: opts.index,
    footer: opts.footer,
  });
  if (opts.card) slot.setCard(opts.card);
  else if (opts.texture) slot.setTexture(opts.texture);
  return { object: group, screen, width: w, height: h, setTexture: slot.setTexture, setCard: slot.setCard };
}

/* ========================================================= driving features */

/**
 * Shared by the ramp and the kicker. `profile` is the deck seen from the side as [z, y] points
 * from the foot (+Z, on the ground) to the lip (-Z); the rover drives up it heading -Z.
 */
function rampLike(kind: string, W: number, profile: readonly (readonly [number, number])[], color: string, banded: boolean): THREE.Group {
  const n = profile.length - 1;
  const lip = profile[n];
  const lengths: number[] = [0];
  for (let i = 0; i < n; i++) lengths.push(lengths[i] + Math.hypot(profile[i + 1][0] - profile[i][0], profile[i + 1][1] - profile[i][1]));
  const total = lengths[n];
  /** Point on the deck `f` metres up from the foot, `x` across, lifted a little off the surface. */
  const onDeck = (x: number, f: number, lift: number): V3 => {
    const clamped = Math.min(total, Math.max(0, f));
    let i = 0;
    while (i < n - 1 && lengths[i + 1] < clamped) i++;
    const t = (clamped - lengths[i]) / Math.max(1e-6, lengths[i + 1] - lengths[i]);
    const z = profile[i][0] + (profile[i + 1][0] - profile[i][0]) * t;
    const y = profile[i][1] + (profile[i + 1][1] - profile[i][1]) * t;
    return [x, y + lift, z];
  };
  const geo = parts(`${kind}|${W}|${profile.map((p) => p.join(',')).join(';')}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const half = W / 2;
    const kerb = 0.3;
    for (let i = 0; i < n; i++) {
      const [z0, y0] = profile[i];
      const [z1, y1] = profile[i + 1];
      const tint = banded && i % 2 === 1 ? C.shade : C.hull;
      s.quad([-half + kerb, y0, z0], [half - kerb, y0, z0], [half - kerb, y1, z1], [-half + kerb, y1, z1], tint);
      for (const side of [-1, 1]) {
        const xa = side === -1 ? -half : half - kerb;
        s.quad([xa, y0, z0], [xa + kerb, y0, z0], [xa + kerb, y1, z1], [xa, y1, z1], color);
        // Side walls.
        if (side === -1) s.quad([-half, 0, z0], [-half, y0, z0], [-half, y1, z1], [-half, 0, z1], C.trim);
        else s.quad([half, 0, z1], [half, y1, z1], [half, y0, z0], [half, 0, z0], C.trim);
        const xl = side * (half - kerb - 0.1);
        l.quad([xl - 0.035, y0 + 0.02, z0], [xl + 0.035, y0 + 0.02, z0], [xl + 0.035, y1 + 0.02, z1], [xl - 0.035, y1 + 0.02, z1], '#ffffff');
      }
    }
    // Back wall under the lip, with a stripe and two reflectors.
    s.quad([half, 0, lip[0]], [-half, 0, lip[0]], [-half, lip[1], lip[0]], [half, lip[1], lip[0]], C.trim);
    s.box(W, 0.1, 0.16, color, { p: [0, lip[1] - 0.05, lip[0] + 0.06] });
    s.box(W * 0.8, Math.min(0.2, lip[1] * 0.2), 0.04, C.hull, { p: [0, lip[1] * 0.6, lip[0] - 0.02] });
    for (const side of [-1, 1]) l.box(0.34, 0.12, 0.05, '#ffffff', { p: [side * W * 0.3, lip[1] * 0.3, lip[0] - 0.025] });
    // Chevrons pointing up the slope.
    const arms = Math.min(1.1, half - kerb - 0.5);
    const count = Math.max(1, Math.min(3, Math.floor(total / 1.7)));
    for (let c = 0; c < count; c++) {
      const f = total * 0.16 + (c * total * 0.62) / Math.max(1, count - 0.4);
      const rise = 0.55;
      const thick = 0.26;
      s.quad(onDeck(-arms, f, 0.014), onDeck(0, f + rise, 0.014), onDeck(0, f + rise + thick, 0.014), onDeck(-arms, f + thick, 0.014), color);
      s.quad(onDeck(arms, f, 0.014), onDeck(arms, f + thick, 0.014), onDeck(0, f + rise + thick, 0.014), onDeck(0, f + rise, 0.014), color);
    }
    return { body: s.build(), lamps: l.build() };
  });

  const colliders: ColliderSpec[] = [];
  for (let i = 0; i < n; i++) {
    const [z0, y0] = profile[i];
    const [z1, y1] = profile[i + 1];
    const points: number[] = [];
    for (const x of [-W / 2, W / 2]) points.push(x, -0.02, z0, x, -0.02, z1, x, y0, z0, x, y1, z1);
    colliders.push(cHull(points, 0.95));
  }
  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.lamps, C.teal, 1.6));
  return finish(group, kind, colliders);
}

/**
 * Straight ramp (a wedge). The rover drives up it travelling along its heading (-Z) and leaves
 * over the lip. Default 4 m wide, 6 m long, 1.5 m high: a gentle 14° launch.
 */
export function makeRamp(opts: { width?: number; length?: number; height?: number; color?: string } = {}): THREE.Group {
  const L = opts.length ?? 6;
  const H = opts.height ?? 1.5;
  return rampLike('ramp', opts.width ?? 4, [[L / 2, 0], [-L / 2, H]], opts.color ?? C.orange, false);
}

/**
 * Kicker: a short ramp that curves up to a steep lip, for proper air. Same orientation as the
 * ramp. Default 4 m wide, 3.4 m long, 1.2 m high (about 39° at the lip).
 */
export function makeKicker(opts: { width?: number; length?: number; height?: number; color?: string } = {}): THREE.Group {
  const L = opts.length ?? 3.4;
  const H = opts.height ?? 1.2;
  const sweep = 2 * Math.atan(H / L);
  const radius = L / Math.sin(sweep);
  const steps = KIT.lod === 2 ? 6 : KIT.lod === 1 ? 5 : 4;
  const profile: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (sweep * i) / steps;
    profile.push([L / 2 - radius * Math.sin(a), radius * (1 - Math.cos(a))]);
  }
  return rampLike('kicker', opts.width ?? 4, profile, opts.color ?? C.orange, true);
}

/**
 * Half-pipe segment: two curved walls with a deck on top, open at both ends, running along Z.
 * `width` is the distance between the two copings. The ground between the walls stays bare.
 * Default 12 m between copings, 8 m long, walls 2.6 m high.
 */
export function makeHalfPipe(opts: { width?: number; length?: number; height?: number; color?: string } = {}): THREE.Group {
  const W = opts.width ?? 12;
  const L = opts.length ?? 8;
  const H = opts.height ?? 2.6;
  const color = opts.color ?? C.orange;
  const sweep = (70 * Math.PI) / 180;
  const radius = H / (1 - Math.cos(sweep));
  const foot = W / 2 - radius * Math.sin(sweep);
  const deck = 0.9;
  const steps = KIT.lod === 2 ? 7 : KIT.lod === 1 ? 6 : 5;
  const profile: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (sweep * i) / steps;
    profile.push([foot + radius * Math.sin(a), radius * (1 - Math.cos(a))]);
  }
  const geo = parts(`halfpipe|${W}|${L}|${H}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const z0 = L / 2;
    for (const side of [1, -1]) {
      // Built for the +X wall; the -X wall is its mirror image.
      s.push({ s: [side, 1, 1] });
      for (let i = 0; i < steps; i++) {
        const [xa, ya] = profile[i];
        const [xb, yb] = profile[i + 1];
        s.quad([xa, ya, z0], [xb, yb, z0], [xb, yb, -z0], [xa, ya, -z0], i % 2 === 0 ? C.hull : C.shade);
        s.quad([xa, 0, z0], [xb, 0, z0], [xb, yb, z0], [xa, ya, z0], C.trim);
        s.quad([xb, 0, -z0], [xa, 0, -z0], [xa, ya, -z0], [xb, yb, -z0], C.trim);
      }
      const xe = W / 2;
      s.box(0.2, 0.14, L, color, { p: [xe + 0.02, H - 0.02, 0] });
      s.box(deck, 0.12, L, C.shade, { p: [xe + deck / 2, H - 0.06, 0] });
      s.box(0.14, H - 0.13, L, C.trim, { p: [xe + deck - 0.07, (H - 0.13) / 2, 0] });
      s.box(0.05, 0.3, L - 0.8, C.hull, { p: [xe + deck + 0.01, H * 0.62, 0] });
      for (const end of [-1, 1]) s.box(deck - 0.14, H - 0.13, 0.14, C.trim, { p: [xe + (deck - 0.14) / 2, (H - 0.13) / 2, end * (z0 - 0.07)] });
      s.pop();
      l.box(0.1, 0.03, L - 0.6, '#ffffff', { p: [side * (foot - 0.2), 0.03, 0] });
    }
    return { body: s.build(), lamps: l.build() };
  });

  const colliders: ColliderSpec[] = [];
  for (const side of [1, -1]) {
    for (let i = 0; i < steps; i++) {
      const [xa, ya] = profile[i];
      const [xb, yb] = profile[i + 1];
      const points: number[] = [];
      for (const z of [-L / 2, L / 2]) points.push(side * xa, -0.02, z, side * xb, -0.02, z, side * xa, ya, z, side * xb, yb, z);
      colliders.push(cHull(points, 0.95));
    }
    colliders.push(cBox(deck / 2, H / 2, L / 2, [side * (W / 2 + deck / 2), H / 2, 0]));
  }
  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.lamps, C.teal, 1.6));
  return finish(group, 'half-pipe', colliders);
}

/**
 * Banked curve: a strip of track turning through `angle` with its outer edge raised. The origin
 * is where the centre-line ENTERS, travelling along the heading (-Z); the bank eases in and
 * out so both ends are flush with the ground. Default radius 14 m, 6 m wide, 90° to the left.
 * At the rover's 14 m/s the default bank holds a line only down to a radius of about 19 m:
 * a tighter curve is a corner to brake for (or raise `bank`), not one to take flat out.
 */
export function makeBankedCurve(opts: { radius?: number; width?: number; angle?: number; bank?: number; turn?: 'left' | 'right'; color?: string } = {}): THREE.Group {
  const R = opts.radius ?? 14;
  const W = opts.width ?? 6;
  const A = opts.angle ?? HALF_PI;
  const bank = opts.bank ?? 0.38;
  const mirror = opts.turn === 'right' ? -1 : 1;
  const color = opts.color ?? C.orange;
  const steps = Math.max(3, Math.ceil(A / ((KIT.lod === 2 ? 9 : 12) * (Math.PI / 180))));
  const ri = R - W / 2;
  const smooth = (t: number): number => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
  };
  /** Inner edge, outer edge (raised) and the ground under the outer edge at arc angle `a`, for a left turn. */
  const section = (a: number): { inner: V3; outer: V3; ground: V3 } => {
    const tilt = bank * Math.min(smooth(a / (A * 0.28)), smooth((A - a) / (A * 0.28)));
    const ro = ri + W * Math.cos(tilt);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    return {
      inner: [-R + ri * cos, 0, -ri * sin],
      outer: [-R + ro * cos, W * Math.sin(tilt), -ro * sin],
      ground: [-R + ro * cos, 0, -ro * sin],
    };
  };
  const mix = (p: V3, q: V3, t: number, lift = 0): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + lift, p[2] + (q[2] - p[2]) * t];
  const geo = parts(`banked|${R}|${W}|${A}|${bank}|${mirror}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    s.push({ s: [mirror, 1, 1] });
    l.push({ s: [mirror, 1, 1] });
    const kerb = 0.34 / W;
    const line = 0.1 / W;
    // The deck sits a few centimetres proud so it never z-fights with the ground at its flat ends.
    const lift = 0.03;
    for (let i = 0; i < steps; i++) {
      const a = section((A * i) / steps);
      const b = section((A * (i + 1)) / steps);
      const strip = (from: number, to: number, tint: string, target = s, up = lift): void => {
        target.quad(mix(a.inner, a.outer, from, up), mix(a.inner, a.outer, to, up), mix(b.inner, b.outer, to, up), mix(b.inner, b.outer, from, up), tint);
      };
      strip(0, kerb, color);
      strip(kerb, 1 - kerb, i % 2 === 0 ? C.hull : C.shade);
      strip(1 - kerb, 1, color);
      strip(kerb + line, kerb + 2 * line, '#ffffff', l, lift + 0.02);
      strip(1 - kerb - 2 * line, 1 - kerb - line, '#ffffff', l, lift + 0.02);
      s.quad(mix(a.inner, a.outer, 1, lift), a.ground, b.ground, mix(b.inner, b.outer, 1, lift), C.trim);
      s.quad(mix(a.inner, a.outer, 0, lift), mix(b.inner, b.outer, 0, lift), b.inner, a.inner, C.trim);
    }
    s.pop();
    l.pop();
    return { body: s.build(), lamps: l.build() };
  });

  const colliders: ColliderSpec[] = [];
  for (let i = 0; i < steps; i++) {
    const a = section((A * i) / steps);
    const b = section((A * (i + 1)) / steps);
    const points: number[] = [];
    for (const sec of [a, b]) {
      points.push(mirror * sec.inner[0], -0.05, sec.inner[2], mirror * sec.inner[0], 0.03, sec.inner[2]);
      points.push(mirror * sec.outer[0], sec.outer[1] + 0.03, sec.outer[2], mirror * sec.ground[0], -0.05, sec.ground[2]);
    }
    colliders.push(cHull(points, 1));
  }
  const group = new THREE.Group();
  group.add(painted(geo.body), lit(geo.lamps, C.teal, 1.6));
  return finish(group, 'banked-curve', colliders);
}

/**
 * Bump strip: a row of rounded, striped bumps across the track. Travel along the heading (-Z)
 * crosses them one after another. Default four bumps, 4 m wide, 14 cm high, 1.2 m apart.
 */
export function makeBumpStrip(opts: { width?: number; count?: number; spacing?: number; height?: number; color?: string } = {}): THREE.Group {
  const W = opts.width ?? 4;
  const count = Math.max(1, Math.round(opts.count ?? 4));
  const spacing = opts.spacing ?? 1.2;
  const h = opts.height ?? 0.14;
  const color = opts.color ?? C.orange;
  const chord = 0.34;
  // A bump is the cap of a big cylinder lying across the track, mostly buried.
  const radius = (chord * chord + h * h) / (2 * h);
  const spread = Math.asin(chord / radius);
  const geo = parts(`bumps|${W}|${count}|${spacing}|${h}|${color}`, () => {
    const s = new Sculpt();
    const arcs = KIT.lod === 0 ? 3 : 4;
    const blocks = Math.max(2, Math.round(W / 0.5));
    for (let k = 0; k < count; k++) {
      const zc = (k - (count - 1) / 2) * spacing;
      for (let j = 0; j < arcs; j++) {
        const a0 = -spread + (2 * spread * j) / arcs;
        const a1 = -spread + (2 * spread * (j + 1)) / arcs;
        const y0 = h - radius + radius * Math.cos(a0);
        const y1 = h - radius + radius * Math.cos(a1);
        const z0 = zc + radius * Math.sin(a0);
        const z1 = zc + radius * Math.sin(a1);
        for (let b = 0; b < blocks; b++) {
          const x0 = -W / 2 + (b * W) / blocks;
          const x1 = x0 + W / blocks;
          s.quad([x0, y0, z0], [x0, y1, z1], [x1, y1, z1], [x1, y0, z0], (b + k) % 2 === 0 ? color : C.trim);
        }
        for (const side of [-1, 1]) {
          const x = (side * W) / 2;
          if (side === 1) s.tri([x, 0, zc], [x, y1, z1], [x, y0, z0], C.trim);
          else s.tri([x, 0, zc], [x, y0, z0], [x, y1, z1], C.trim);
        }
      }
    }
    return { body: s.build() };
  });
  const colliders: ColliderSpec[] = [];
  for (let k = 0; k < count; k++) {
    const spec = cCyl(W / 2, radius, [0, h - radius, (k - (count - 1) / 2) * spacing], [0, 0, HALF_PI]);
    spec.friction = 0.9;
    colliders.push(spec);
  }
  const group = new THREE.Group();
  const mesh = painted(geo.body);
  mesh.castShadow = false;
  group.add(mesh);
  return finish(group, 'bump-strip', colliders);
}


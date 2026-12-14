/**
 * What the Earth pack stands on the island: beach furniture, the fishing village's huts and
 * tackle, dry-stone walls, the bench at the lookout. Each is a prop in the kit's own style
 * (merged, vertex-coloured, drawn with the kit's paint and glow), front towards -Z, origin on
 * the ground.
 *
 * Geometry is built once per variant and kept in a `Shapes` cache that belongs to whoever
 * made it (a site's system) and is disposed with it, so nothing here outlives its world.
 */
import * as THREE from 'three';
import { Sculpt, asProp, breakable, lit, paintMaterial, painted, propMeta, type ColliderSpec } from '../../../world/props';

type V3 = readonly [number, number, number];

export const WOOD = '#b98f5f';
export const WOOD_DARK = '#6b4a34';
export const WOOD_PALE = '#d8c09a';
export const WHITE = '#f4f1e8';
export const RED = '#e0503a';
export const BLUE = '#3f8fd0';
export const YELLOW = '#ffd166';
export const THATCH = '#cfae6a';
export const WARM = '#ffd08a';
export const STONE = ['#8f8f86', '#77776e', '#a3a297', '#84847a'] as const;
const MOSS = '#6f9a54';

/** A cache of built geometry: one per site, disposed with it. */
export interface Shapes {
  get(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry;
  dispose(): void;
}

export function createShapes(): Shapes {
  const kept = new Map<string, THREE.BufferGeometry>();
  return {
    get(key, build) {
      let geometry = kept.get(key);
      if (!geometry) {
        geometry = build();
        kept.set(key, geometry);
      }
      return geometry;
    },
    dispose() {
      for (const geometry of kept.values()) geometry.dispose();
      kept.clear();
    },
  };
}

/** Deterministic 0 … 1 from two integers: stones must lie the same on every visit. */
export function hash2(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** A panel seen from both sides: the paint is one-sided, so the back is laid as well, a shade darker. */
function sheet(s: Sculpt, a: V3, b: V3, c: V3, d: V3, front: string, back: string): void {
  s.quad(a, b, c, d, front);
  s.quad(d, c, b, a, back);
}

/**
 * A panel of three or four corners, drawn from both sides: `outer` on the side that faces
 * `towards`, `inner` on the other. Saves working out which way round a hull's planks go.
 */
function skin(s: Sculpt, corners: readonly V3[], towards: V3, outer: string, inner: string): void {
  const [a, b, c] = corners;
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const facing = (uy * vz - uz * vy) * towards[0] + (uz * vx - ux * vz) * towards[1] + (ux * vy - uy * vx) * towards[2] > 0;
  const front = facing ? corners : [...corners].reverse();
  const back = facing ? [...corners].reverse() : corners;
  if (front.length === 3) {
    s.tri(front[0], front[1], front[2], outer);
    s.tri(back[0], back[1], back[2], inner);
  } else {
    s.quad(front[0], front[1], front[2], front[3], outer);
    s.quad(back[0], back[1], back[2], back[3], inner);
  }
}

function group(...meshes: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.add(...meshes);
  return g;
}

/* ------------------------------------------------------------------ beach */

/** A deck chair: a folding frame and a striped sling. Light: the rover knocks it over. */
export function makeDeckChair(shapes: Shapes, color: string): THREE.Group {
  const body = shapes.get(`deck-chair|${color}`, () => {
    const s = new Sculpt();
    for (const x of [-0.34, 0.34]) {
      s.beam([x, 0.03, -0.62], [x, 0.98, 0.42], 0.045, 0.045, WOOD);
      s.beam([x, 0.03, 0.46], [x, 0.5, -0.3], 0.045, 0.045, WOOD);
    }
    s.box(0.74, 0.045, 0.045, WOOD, { p: [0, 0.98, 0.42] });
    s.box(0.74, 0.045, 0.045, WOOD, { p: [0, 0.2, -0.44] });
    // The sling: three stripes from the front rail up to the head rail, sagging in the middle.
    for (let i = 0; i < 3; i++) {
      const x0 = -0.3 + i * 0.2;
      const x1 = x0 + 0.2;
      const tone = i === 1 ? WHITE : color;
      sheet(s, [x0, 0.2, -0.44], [x1, 0.2, -0.44], [x1, 0.26, 0.02], [x0, 0.26, 0.02], tone, tone);
      sheet(s, [x0, 0.26, 0.02], [x1, 0.26, 0.02], [x1, 0.96, 0.41], [x0, 0.96, 0.41], tone, tone);
    }
    return s.build();
  });
  const chair = asProp(group(painted(body)), 'deck-chair', [{ shape: 'box', half: [0.36, 0.3, 0.5], at: [0, 0.34, 0] }]);
  return breakable(chair, { kind: 'cone', mass: 6, impact: 'crate' });
}

/** A parasol: a leaning pole under a canopy of eight gores in two colours. It snaps when rammed. */
export function makeParasol(shapes: Shapes, color: string): THREE.Group {
  const body = shapes.get(`parasol|${color}`, () => {
    const s = new Sculpt();
    const lean = 0.1;
    s.push({ r: [0, 0, lean] });
    s.cyl(0.035, 0.04, 2.3, 6, WOOD_PALE, { p: [0, 1.15, 0] });
    s.ball(0.06, 6, 3, color, { p: [0, 2.56, 0] });
    const R = 1.45;
    const rim = 2.08;
    const top = 2.5;
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2;
      const a1 = ((i + 1) / 8) * Math.PI * 2;
      const p0: V3 = [Math.sin(a0) * R, rim, Math.cos(a0) * R];
      const p1: V3 = [Math.sin(a1) * R, rim, Math.cos(a1) * R];
      s.tri([0, top, 0], p0, p1, i % 2 === 0 ? color : WHITE);
      s.tri([0, top - 0.03, 0], p1, p0, i % 2 === 0 ? WOOD_PALE : '#d9d4c6');
    }
    s.pop();
    return s.build();
  });
  const parasol = asProp(group(painted(body)), 'parasol', [{ shape: 'cylinder', halfHeight: 1.15, radius: 0.07, at: [0, 1.15, 0] }]);
  return breakable(parasol, { kind: 'post', mass: 9, impact: 'crate' });
}

/** A changing hut: planks in two colours under a pitched roof, its door towards -Z. */
export function makeBeachHut(shapes: Shapes, color: string): THREE.Group {
  const body = shapes.get(`beach-hut|${color}`, () => {
    const s = new Sculpt();
    const W = 2.1;
    const D = 2.2;
    const H = 2.1;
    s.box(W + 0.3, 0.14, D + 0.3, WOOD_DARK, { p: [0, 0.07, 0] });
    for (let i = 0; i < 6; i++) {
      const x = -W / 2 + (i + 0.5) * (W / 6);
      s.box(W / 6, H, D, i % 2 === 0 ? color : WHITE, { p: [x, 0.14 + H / 2, 0] });
    }
    // The roof: a ridge running front to back, with a board along each gable.
    s.prism([[-W / 2 - 0.25, 0], [W / 2 + 0.25, 0], [0, 0.85]], D + 0.5, WOOD_PALE, { p: [0, 0.14 + H, 0] });
    s.box(0.12, 0.12, D + 0.6, color, { p: [0, 0.14 + H + 0.85, 0] });
    // The door, a step and a porthole.
    s.box(0.8, 1.6, 0.06, WOOD_DARK, { p: [0, 0.94, -D / 2 - 0.02] });
    s.box(0.1, 0.1, 0.06, YELLOW, { p: [0.28, 0.95, -D / 2 - 0.06] });
    s.box(1.0, 0.1, 0.4, WOOD, { p: [0, 0.05, -D / 2 - 0.3] });
    s.cyl(0.2, 0.2, 0.06, 8, '#9fd8ee', { p: [0, 2.5, -D / 2 - 0.23], r: [Math.PI / 2, 0, 0] });
    return s.build();
  });
  return asProp(group(painted(body)), 'beach-hut', [{ shape: 'box', half: [1.15, 1.3, 1.2], at: [0, 1.3, 0] }]);
}

/** The opening of the notice board's frame, and the height of its middle: the notice hung in it is cut to this. */
export const NOTICE = { width: 2.5, height: 1.5, centre: 1.6 } as const;

/**
 * A notice board: an open frame on two posts under a small ridge. Whoever stands it hangs the
 * notice in the frame; with nothing behind it the notice reads from both sides.
 */
export function makeNoticeBoard(shapes: Shapes): THREE.Group {
  const { width, height, centre } = NOTICE;
  const body = shapes.get('notice-board', () => {
    const s = new Sculpt();
    const x = width / 2 + 0.07;
    const top = centre + height / 2;
    for (const side of [-1, 1]) {
      s.box(0.3, 0.12, 0.3, STONE[1], { p: [side * x, 0.06, 0] });
      s.box(0.14, top + 0.1, 0.14, WOOD_DARK, { p: [side * x, (top + 0.1) / 2, 0] });
    }
    s.box(width + 0.28, 0.1, 0.12, WOOD_DARK, { p: [0, centre - height / 2 - 0.05, 0] });
    s.box(width + 0.28, 0.1, 0.12, WOOD_DARK, { p: [0, top + 0.05, 0] });
    s.prism([[-x - 0.3, 0], [x + 0.3, 0], [0, 0.34]], 0.5, WOOD_PALE, { p: [0, top + 0.1, 0] });
    s.box(0.1, 0.1, 0.56, BLUE, { p: [0, top + 0.45, 0] });
    return s.build();
  });
  return asProp(group(painted(body)), 'notice-board', [{ shape: 'box', half: [width / 2 + 0.14, (centre + height / 2) / 2, 0.1], at: [0, (centre + height / 2) / 2, 0] }]);
}

/* ------------------------------------------------------- fewer draw calls */

const _join = new THREE.Matrix4();
const _turned = new THREE.Matrix3();
const _corner = new THREE.Vector3();

/** One textured plane of several that are to be one mesh: where it stands, and the part of the shared texture that is its own. */
interface Face {
  geometry: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  /** Its texture coordinates 0 … 1 are laid onto [from, to] of the shared texture, across and up. Default: left as they are. */
  u?: readonly [number, number];
  v?: readonly [number, number];
}

/** Planes that are drawn with one material, as ONE geometry: each copied in where it stands. The planes are left as they were. */
function joinFaces(faces: readonly Face[]): THREE.BufferGeometry {
  let count = 0;
  let corners = 0;
  for (const { geometry } of faces) {
    const points = geometry.getAttribute('position').count;
    count += points;
    corners += geometry.getIndex()?.count ?? points;
  }
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const index = new Uint16Array(corners);
  let at = 0;
  let into = 0;
  for (const face of faces) {
    const position = face.geometry.getAttribute('position');
    const normal = face.geometry.getAttribute('normal');
    const uv = face.geometry.getAttribute('uv');
    const own = face.geometry.getIndex();
    const [u0, u1] = face.u ?? [0, 1];
    const [v0, v1] = face.v ?? [0, 1];
    _turned.getNormalMatrix(face.matrix);
    for (let i = 0; i < position.count; i++) {
      const o = (at + i) * 3;
      _corner.fromBufferAttribute(position, i).applyMatrix4(face.matrix);
      positions[o] = _corner.x;
      positions[o + 1] = _corner.y;
      positions[o + 2] = _corner.z;
      if (normal) _corner.fromBufferAttribute(normal, i).applyMatrix3(_turned).normalize();
      else _corner.set(0, 0, -1);
      normals[o] = _corner.x;
      normals[o + 1] = _corner.y;
      normals[o + 2] = _corner.z;
      uvs[(at + i) * 2] = u0 + (uv ? uv.getX(i) : 0) * (u1 - u0);
      uvs[(at + i) * 2 + 1] = v0 + (uv ? uv.getY(i) : 0) * (v1 - v0);
    }
    const run = own ? own.count : position.count;
    for (let i = 0; i < run; i++) index[into++] = at + (own ? own.getX(i) : i);
    at += position.count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/**
 * A plane that reads from both sides (the text kit's `doubleSided`: the plane, and the same
 * plane again turned about as its child) as ONE mesh: the back is laid into a geometry with
 * the front, and the child goes. One draw call fewer, and nothing looks different. Returns
 * the geometry it made, which is the caller's to dispose after the plane's own; null where
 * the plane has no such back (it is left alone).
 */
export function foldBack(plane: THREE.Mesh): THREE.BufferGeometry | null {
  const back = plane.children[0];
  if (plane.children.length !== 1 || !(back instanceof THREE.Mesh) || back.geometry !== plane.geometry || back.material !== plane.material) return null;
  back.updateMatrix();
  const both = joinFaces([
    { geometry: plane.geometry, matrix: _join.identity() },
    { geometry: plane.geometry, matrix: back.matrix },
  ]);
  plane.geometry = both;
  back.removeFromParent();
  return both;
}

/** Clear texels between two boards' words in their shared texture, pixels: no board's ink reaches its neighbour's in a small mip. */
const WORD_GUTTER = 8;
/** One face of a board's words, as the kit's label draws it. */
type Lettered = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

/**
 * The kit's fingerpost (world/props.ts `makeSignpost`) drawn in two pieces. As the kit makes
 * it, a post is one mesh and every board three more (its plate, and its words once for each
 * side, with a texture a board): thirteen draw calls for a post of four boards, and five of
 * them again in the shadow pass. That was a tenth of what the low tier may draw, in the view
 * north from Home Shore's spawn, the island's busiest (scripts/perf.mjs: 136 of 130 there on
 * low, 195 of 180 on medium). Here the plates are laid into the post's own mesh, and all the
 * words become one mesh with one texture: two draw calls, and one in the shadow pass.
 * Reckoned, not driven.
 *
 * NOTHING LOOKS DIFFERENT: every vertex is where the kit put it, the words are the kit's own
 * pictures copied texel for texel, and the materials are the kit's. IT BREAKS AS IT DID: the
 * kit swaps the post's geometry for the snapped shaft when it gives way and back when it is
 * stood up again; the two hooks are wrapped, and whichever shaft the kit has put on is given
 * its boards. The colliders, the falling body and the stump are the kit's, untouched.
 *
 * Call it before the post is placed. A prop that is not the kit's fingerpost as it is known
 * here (a painted post, then an arm a board holding a plate and two faces of words) is handed
 * back as it came.
 */
export function weldSignpost(sign: THREE.Group): THREE.Group {
  const meta = propMeta(sign);
  const post = sign.children[0];
  const arms = sign.children.slice(1);
  if (!meta || !(post instanceof THREE.Mesh) || post.material !== paintMaterial() || arms.length === 0) return sign;
  const plates: THREE.Mesh[] = [];
  const words: Lettered[] = [];
  for (const arm of arms) {
    const [plate, front, back] = arm.children;
    if (!(arm instanceof THREE.Group) || arm.children.length !== 3) return sign;
    if (!(plate instanceof THREE.Mesh) || plate.material !== post.material) return sign;
    if (!(front instanceof THREE.Mesh) || !(back instanceof THREE.Mesh) || !(front.material instanceof THREE.MeshBasicMaterial)) return sign;
    if (back.material !== front.material || back.geometry !== front.geometry || !front.material.map) return sign;
    plates.push(plate);
    words.push(front as Lettered, back as Lettered);
  }

  // The plates, in the post's own space (the post hangs in the prop unturned).
  const boards = new Sculpt();
  for (const plate of plates) {
    const arm = plate.parent;
    if (!arm) continue;
    arm.updateMatrix();
    plate.updateMatrix();
    boards.merge(plate.geometry, _join.multiplyMatrices(arm.matrix, plate.matrix));
    plate.removeFromParent();
  }
  const boardGeometry = boards.build();
  /** The kit's shafts (whole, snapped) by the geometry made of each with the boards on it. */
  const dressed = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  const made = new Set<THREE.BufferGeometry>();
  const dress = (): void => {
    const shaft = post.geometry;
    if (made.has(shaft)) return;
    let whole = dressed.get(shaft);
    if (!whole) {
      whole = new Sculpt().merge(shaft).merge(boardGeometry).build();
      dressed.set(shaft, whole);
      made.add(whole);
    }
    post.geometry = whole;
  };
  dress();
  const spec = meta.breakable;
  if (spec) {
    const { onBreak, onRestore } = spec;
    spec.onBreak = (prop) => {
      const stump = onBreak?.call(spec, prop);
      dress();
      return stump;
    };
    spec.onRestore = (prop) => {
      onRestore?.call(spec, prop);
      dress();
    };
  }

  // The words: every board's picture copied into one, row under row, and its two faces laid where they hung.
  const pictures = plates.map((_, i) => words[i * 2].material.map?.image as HTMLCanvasElement | undefined);
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  let lettering: THREE.Mesh | null = null;
  let texture: THREE.CanvasTexture | null = null;
  if (g && pictures.every((picture) => picture !== undefined && picture.width > 0 && picture.height > 0)) {
    const rows: number[] = [];
    let width = 2;
    let height = WORD_GUTTER;
    for (const picture of pictures as HTMLCanvasElement[]) {
      rows.push(height);
      width = Math.max(width, picture.width);
      height += picture.height + WORD_GUTTER;
    }
    canvas.width = width;
    canvas.height = height;
    const faces: Face[] = [];
    (pictures as HTMLCanvasElement[]).forEach((picture, i) => {
      g.drawImage(picture, 0, rows[i]);
      // A texture's v runs up from the picture's bottom row.
      const v = [1 - (rows[i] + picture.height) / height, 1 - rows[i] / height] as const;
      for (const face of [words[i * 2], words[i * 2 + 1]]) {
        const arm = face.parent;
        if (!arm) continue;
        face.updateMatrix();
        faces.push({ geometry: face.geometry, matrix: new THREE.Matrix4().multiplyMatrices(arm.matrix, face.matrix), u: [0, picture.width / width], v });
      }
    });
    const first = words[0];
    const like = first.material.map as THREE.Texture;
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = like.colorSpace;
    texture.anisotropy = like.anisotropy;
    texture.generateMipmaps = like.generateMipmaps;
    texture.minFilter = like.minFilter;
    texture.magFilter = like.magFilter;
    texture.premultiplyAlpha = like.premultiplyAlpha;
    const material = first.material.clone();
    material.map = texture;
    lettering = new THREE.Mesh(joinFaces(faces), material);
    lettering.name = 'signpost-words';
    lettering.renderOrder = first.renderOrder;
    // The kit's own labels have given their pictures: they go, and so does what each held.
    for (const face of words) face.removeFromParent();
    for (let i = meta.owned.length - 1; i >= 0; i--) {
      const held: { dispose(): void; object?: THREE.Object3D } = meta.owned[i];
      if (!held.object || !words.some((face) => face === held.object)) continue;
      held.dispose();
      meta.owned.splice(i, 1);
    }
  }
  for (const arm of arms) if (arm.children.length === 0) arm.removeFromParent();
  if (lettering) sign.add(lettering);

  meta.owned.push({
    dispose() {
      boardGeometry.dispose();
      for (const geometry of made) geometry.dispose();
      if (lettering) {
        lettering.geometry.dispose();
        (lettering.material as THREE.Material).dispose();
      }
      texture?.dispose();
    },
  });
  return sign;
}

/** What lies about on the sand, in one merged piece: a towel, a cooler, a sand castle with a flag. */
export function makeBeachSet(shapes: Shapes, variant: number): THREE.Group {
  const body = shapes.get(`beach-set|${variant % 3}`, () => {
    const s = new Sculpt();
    const tones = [RED, BLUE, YELLOW] as const;
    const a = tones[variant % 3];
    const b = tones[(variant + 1) % 3];
    // The towel, in three bands.
    for (let i = 0; i < 3; i++) s.box(0.9, 0.03, 0.6, i === 1 ? WHITE : a, { p: [0, 0.02, -0.6 + i * 0.6] });
    // The cooler.
    s.box(0.6, 0.38, 0.4, b, { p: [1.0, 0.19, 0.5] });
    s.box(0.64, 0.08, 0.44, WHITE, { p: [1.0, 0.42, 0.5] });
    // The castle: a mound, four towers and a keep.
    s.cyl(0.55, 0.75, 0.26, 8, '#e3cc94', { p: [-1.3, 0.13, 0.2] });
    for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]] as const) {
      s.cyl(0.11, 0.14, 0.34, 6, '#d8be84', { p: [-1.3 + x, 0.4, 0.2 + z] });
    }
    s.cyl(0.16, 0.2, 0.42, 6, '#e3cc94', { p: [-1.3, 0.47, 0.2] });
    s.box(0.02, 0.36, 0.02, WOOD_DARK, { p: [-1.3, 0.84, 0.2] });
    s.box(0.2, 0.12, 0.02, a, { p: [-1.2, 0.94, 0.2] });
    return s.build();
  });
  return asProp(group(painted(body)), 'beach-set', []);
}

/* ---------------------------------------------------------------- village */

/** A fisher's hut: timber on short stilts under thatch, a warm window beside the door (-Z), a float hung by it. */
export function makeFisherHut(shapes: Shapes, variant: number): THREE.Group {
  const v = variant % 3;
  const W = v === 0 ? 3.6 : 3.1;
  const D = 3.0;
  const H = 1.9;
  const trim = [BLUE, RED, '#3f9a7a'][v];
  const body = shapes.get(`fisher-hut|${v}`, () => {
    const s = new Sculpt();
    const floor = 0.5;
    for (const x of [-W / 2 + 0.25, W / 2 - 0.25]) for (const z of [-D / 2 + 0.25, D / 2 - 0.25]) s.cyl(0.11, 0.13, floor, 6, WOOD_DARK, { p: [x, floor / 2, z] });
    s.box(W + 0.5, 0.12, D + 1.3, WOOD, { p: [0, floor, -0.4] });
    // Walls of upright boards, two tones.
    const boards = 8;
    for (let i = 0; i < boards; i++) {
      const x = -W / 2 + (i + 0.5) * (W / boards);
      s.box(W / boards, H, D, i % 2 === 0 ? WOOD_PALE : '#c9ad82', { p: [x, floor + 0.06 + H / 2, 0] });
    }
    // The thatch: a deep roof with a ridge pole.
    const eave = floor + 0.06 + H;
    s.prism([[-W / 2 - 0.5, -0.12], [W / 2 + 0.5, -0.12], [0, 1.35]], D + 0.9, THATCH, { p: [0, eave, -0.1] });
    s.box(0.14, 0.14, D + 1.1, WOOD_DARK, { p: [0, eave + 1.38, -0.1] });
    for (const side of [-1, 1]) s.box(0.12, 0.1, D + 1.0, '#b8964f', { p: [side * (W / 2 + 0.48), eave - 0.1, -0.1] });
    // Door and its frame, the step down to the sand.
    s.box(0.9, 1.5, 0.08, WOOD_DARK, { p: [-0.5, floor + 0.81, -D / 2 - 0.03] });
    s.box(1.06, 0.1, 0.1, trim, { p: [-0.5, floor + 1.6, -D / 2 - 0.05] });
    s.box(1.0, 0.1, 0.5, WOOD, { p: [-0.5, 0.25, -D / 2 - 1.15] });
    // The window's frame and a shutter.
    s.box(0.8, 0.08, 0.1, trim, { p: [0.85, floor + 0.86, -D / 2 - 0.05] });
    s.box(0.8, 0.08, 0.1, trim, { p: [0.85, floor + 1.5, -D / 2 - 0.05] });
    s.box(0.3, 0.6, 0.05, trim, { p: [1.42, floor + 1.18, -D / 2 - 0.05] });
    // A float on a peg, and an oar leaning by the door.
    s.ball(0.17, 6, 4, RED, { p: [-1.35, floor + 1.2, -D / 2 - 0.16] });
    s.ball(0.171, 6, 2, WHITE, { p: [-1.35, floor + 1.2, -D / 2 - 0.16] }, 1.2, 0.7);
    s.beam([W / 2 - 0.3, floor + 0.1, -D / 2 - 0.2], [W / 2 - 0.15, floor + 2.0, -D / 2 - 0.06], 0.06, 0.06, WOOD);
    s.box(0.22, 0.5, 0.04, WOOD, { p: [W / 2 - 0.13, floor + 2.2, -D / 2 - 0.05], r: [0, 0, -0.07] });
    return s.build();
  });
  const glass = shapes.get(`fisher-hut-glass|${v}`, () => {
    const l = new Sculpt();
    l.box(0.66, 0.56, 0.05, '#ffffff', { p: [0.85, 0.5 + 1.18, -D / 2 - 0.03] });
    return l.build();
  });
  return asProp(group(painted(body), lit(glass, WARM, 1.25)), 'fisher-hut', [{ shape: 'box', half: [W / 2 + 0.1, 1.5, D / 2 + 0.1], at: [0, 1.5, 0] }]);
}

/** A rowing boat. `afloat` leaves out the chocks it rests on when hauled up the beach. */
export function makeBoat(shapes: Shapes, color: string, afloat = false): THREE.Group {
  const body = shapes.get(`boat|${color}|${afloat ? 1 : 0}`, () => {
    const s = new Sculpt();
    const inner = WOOD_PALE;
    const y = afloat ? -0.12 : 0.1;
    // The bow's tip and the foot of the stem; then, each side, gunwale and chine at the widest
    // point and at the transom; and the keel line between the two sides.
    const bow: V3 = [0, y + 0.62, -1.7];
    const stem: V3 = [0, y + 0.02, -1.25];
    const keel1: V3 = [0, y - 0.03, -0.2];
    const keel2: V3 = [0, y + 0.03, 1.3];
    for (const side of [-1, 1]) {
      const g1: V3 = [side * 0.66, y + 0.52, -0.2];
      const g2: V3 = [side * 0.52, y + 0.52, 1.3];
      const c1: V3 = [side * 0.3, y, -0.2];
      const c2: V3 = [side * 0.24, y + 0.06, 1.3];
      skin(s, [bow, stem, c1, g1], [side, 0, -0.4], color, inner);
      skin(s, [g1, c1, c2, g2], [side, 0, 0], color, inner);
      skin(s, [stem, keel1, c1], [0, -1, 0], color, inner);
      skin(s, [c1, keel1, keel2, c2], [0, -1, 0], color, inner);
      s.beam([0, y + 0.64, -1.7], [side * 0.68, y + 0.54, -0.2], 0.06, 0.05, WHITE);
      s.beam([side * 0.68, y + 0.54, -0.2], [side * 0.54, y + 0.54, 1.3], 0.06, 0.05, WHITE);
    }
    // Transom and two thwarts.
    skin(s, [[-0.52, y + 0.52, 1.3], [0.52, y + 0.52, 1.3], [0.24, y + 0.06, 1.3], [-0.24, y + 0.06, 1.3]], [0, 0, 1], color, inner);
    s.box(1.16, 0.05, 0.24, WOOD, { p: [0, y + 0.36, -0.1] });
    s.box(0.98, 0.05, 0.24, WOOD, { p: [0, y + 0.36, 0.85] });
    if (!afloat) {
      s.box(1.0, 0.1, 0.16, WOOD_DARK, { p: [0, 0.05, -0.5] });
      s.box(0.9, 0.1, 0.16, WOOD_DARK, { p: [0, 0.05, 0.9] });
    }
    return s.build();
  });
  return asProp(group(painted(body)), 'boat', afloat ? [] : [{ shape: 'box', half: [0.62, 0.32, 1.45], at: [0, 0.36, -0.15] }]);
}

/** A drying rack: two trestles, a pole, and the catch hung along it. */
export function makeDryingRack(shapes: Shapes): THREE.Group {
  const body = shapes.get('drying-rack', () => {
    const s = new Sculpt();
    for (const x of [-1.1, 1.1]) {
      s.beam([x, 0, -0.4], [x, 1.7, 0], 0.07, 0.07, WOOD_DARK);
      s.beam([x, 0, 0.4], [x, 1.7, 0], 0.07, 0.07, WOOD_DARK);
    }
    s.box(2.5, 0.07, 0.07, WOOD, { p: [0, 1.7, 0] });
    const fish = ['#9fb8c8', '#c8d4dc', '#8aa4b8'];
    for (let i = 0; i < 6; i++) {
      const x = -0.9 + i * 0.36;
      const drop = 0.3 + hash2(i, 3) * 0.2;
      s.box(0.015, drop, 0.015, WOOD_DARK, { p: [x, 1.66 - drop / 2, 0] });
      s.box(0.07, 0.42, 0.18, fish[i % 3], { p: [x, 1.66 - drop - 0.2, 0], r: [0, 0, 0] });
      s.box(0.05, 0.12, 0.22, fish[i % 3], { p: [x, 1.66 - drop - 0.46, 0] });
    }
    return s.build();
  });
  return asProp(group(painted(body)), 'drying-rack', [{ shape: 'box', half: [1.2, 0.85, 0.3], at: [0, 0.85, 0] }]);
}

/** Lobster pots and a coil of rope with its floats. */
export function makePots(shapes: Shapes, variant: number): THREE.Group {
  const body = shapes.get(`pots|${variant % 2}`, () => {
    const s = new Sculpt();
    const at: readonly V3[] = variant % 2 === 0 ? [[-0.36, 0, 0], [0.38, 0, 0.08], [0, 0.44, 0.04]] : [[-0.3, 0, 0.1], [0.34, 0, -0.06]];
    for (const [x, y, z] of at) {
      s.cyl(0.32, 0.32, 0.44, 7, '#8a7250', { p: [x, y + 0.22, z], r: [0, 0, Math.PI / 2], s: [1, 1, 1] });
      s.torus(0.33, 0.035, 3, 7, WOOD_DARK, { p: [x - 0.2, y + 0.22, z], r: [0, Math.PI / 2, 0] });
      s.torus(0.33, 0.035, 3, 7, WOOD_DARK, { p: [x + 0.2, y + 0.22, z], r: [0, Math.PI / 2, 0] });
    }
    s.torus(0.26, 0.06, 4, 8, '#d8c9a0', { p: [0.1, 0.06, 0.7], r: [Math.PI / 2, 0, 0] });
    s.ball(0.13, 6, 4, RED, { p: [-0.45, 0.13, 0.66] });
    s.ball(0.13, 6, 4, YELLOW, { p: [0.62, 0.13, 0.6] });
    return s.build();
  });
  return asProp(group(painted(body)), 'pots', [{ shape: 'cylinder', halfHeight: 0.3, radius: 0.62, at: [0, 0.3, 0.1] }]);
}

/** A net stretched between two posts to be mended. */
export function makeNetFrame(shapes: Shapes): THREE.Group {
  const body = shapes.get('net-frame', () => {
    const s = new Sculpt();
    for (const x of [-1.0, 1.0]) s.cyl(0.05, 0.06, 1.5, 6, WOOD_DARK, { p: [x, 0.75, 0] });
    for (let i = 0; i < 5; i++) s.box(2.0, 0.02, 0.02, '#d8c9a0', { p: [0, 0.4 + i * 0.24, 0] });
    for (let i = 0; i < 8; i++) s.box(0.02, 1.0, 0.02, '#d8c9a0', { p: [-0.88 + i * 0.25, 0.88, 0] });
    for (let i = 0; i < 4; i++) s.ball(0.08, 5, 3, i % 2 === 0 ? RED : WHITE, { p: [-0.75 + i * 0.5, 1.42, 0] });
    return s.build();
  });
  return asProp(group(painted(body)), 'net-frame', [{ shape: 'box', half: [1.05, 0.75, 0.1], at: [0, 0.75, 0] }]);
}

/** The village's signal mast: floats on a yard, a fish for a weather vane and a lamp at the top. Seen from the lane. */
export function makeSignalMast(shapes: Shapes): THREE.Group {
  const H = 8.5;
  const body = shapes.get('signal-mast', () => {
    const s = new Sculpt();
    s.cyl(0.5, 0.62, 0.36, 8, STONE[1], { p: [0, 0.18, 0] });
    s.cyl(0.1, 0.15, H, 6, WOOD_PALE, { p: [0, H / 2, 0] });
    s.box(3.0, 0.09, 0.09, WOOD, { p: [0, H * 0.72, 0] });
    for (const [x, color, drop] of [[-1.3, RED, 0.7], [-0.6, WHITE, 1.1], [0.6, YELLOW, 0.9], [1.3, RED, 0.6]] as const) {
      s.box(0.02, drop, 0.02, WOOD_DARK, { p: [x, H * 0.72 - drop / 2, 0] });
      s.ball(0.2, 6, 4, color, { p: [x, H * 0.72 - drop - 0.18, 0] });
    }
    // The fish: a body, a tail and a fin, on a spike.
    s.prism([[-0.7, 0], [-0.25, 0.26], [0.45, 0.14], [0.45, -0.14], [-0.25, -0.26]], 0.07, BLUE, { p: [0, H + 0.55, 0] });
    s.prism([[0.4, 0], [0.8, 0.3], [0.8, -0.3]], 0.06, BLUE, { p: [0, H + 0.55, 0] });
    s.box(0.03, 0.3, 0.03, WOOD_DARK, { p: [0, H + 0.2, 0] });
    return s.build();
  });
  const lamp = shapes.get('signal-mast-lamp', () => {
    const l = new Sculpt();
    l.cyl(0.14, 0.14, 0.3, 6, '#ffffff', { p: [0, H * 0.72 + 0.3, 0] });
    return l.build();
  });
  return asProp(group(painted(body), lit(lamp, WARM, 1.5)), 'signal-mast', [
    { shape: 'cylinder', halfHeight: 0.2, radius: 0.6, at: [0, 0.2, 0] },
    { shape: 'cylinder', halfHeight: H / 2, radius: 0.16, at: [0, H / 2, 0] },
  ]);
}

/* ------------------------------------------------------------------ stone */

/**
 * Lay a dry-stone course into `s`: two rows of unequal stones from x0 to x1 along X, `thick`
 * deep, `height` tall, standing on y = `base`. `seed` varies the stones.
 */
export function layStones(s: Sculpt, x0: number, x1: number, base: number, height: number, thick: number, seed: number): void {
  const rows = 2;
  const rowHeight = height / rows;
  for (let row = 0; row < rows; row++) {
    let x = x0;
    let i = 0;
    while (x < x1 - 0.05) {
      const want = 0.36 + hash2(seed + row * 17, i) * 0.34;
      const length = Math.min(want, x1 - x);
      const tall = rowHeight * (0.86 + hash2(seed + row * 31, i + 5) * 0.26);
      const deep = thick * (0.84 + hash2(seed + row * 7, i + 9) * 0.3);
      const tone = STONE[Math.floor(hash2(seed + row, i + 13) * STONE.length)];
      s.box(length * 0.96, tall, deep, tone, { p: [x + length / 2, base + row * rowHeight + tall / 2, (hash2(seed, i + row * 3) - 0.5) * 0.08], r: [0, (hash2(seed + 3, i) - 0.5) * 0.1, 0] });
      // A little moss on some of the cap stones.
      if (row === rows - 1 && hash2(seed + 11, i) > 0.62) s.box(length * 0.6, 0.05, deep * 0.6, MOSS, { p: [x + length / 2, base + row * rowHeight + tall + 0.01, 0] });
      x += length;
      i++;
    }
  }
}

/** One length of dry-stone field wall, running along X. It tumbles when rammed hard. */
export const WALL_PIECE = { length: 1.7, height: 0.9, thick: 0.6 } as const;

export function makeWallPiece(shapes: Shapes): THREE.Group {
  const { length, height, thick } = WALL_PIECE;
  const body = shapes.get('wall-piece', () => {
    const s = new Sculpt();
    // Let a little into the ground, so that it does not hang over a slope.
    layStones(s, -length / 2, length / 2, -0.14, height + 0.14, thick, 5);
    return s.build();
  });
  const shape: ColliderSpec = { shape: 'box', half: [length / 2, height / 2, thick / 2], at: [0, height / 2, 0] };
  const piece = asProp(group(painted(body)), 'dry-stone', [shape]);
  return breakable(piece, { kind: 'rail', speed: 7, carry: 0.72, mass: 45, impact: 'rock' });
}

/* ---------------------------------------------------------------- lookout */

/** A bench of two planks on stone feet, its back towards +Z. */
export function makeBench(shapes: Shapes): THREE.Group {
  const body = shapes.get('bench', () => {
    const s = new Sculpt();
    for (const x of [-0.8, 0.8]) s.box(0.22, 0.42, 0.5, STONE[1], { p: [x, 0.21, 0] });
    s.box(2.0, 0.07, 0.26, WOOD, { p: [0, 0.46, -0.12] });
    s.box(2.0, 0.07, 0.26, WOOD, { p: [0, 0.46, 0.16] });
    s.box(2.0, 0.3, 0.06, WOOD, { p: [0, 0.86, 0.3], r: [-0.14, 0, 0] });
    for (const x of [-0.8, 0.8]) s.box(0.07, 0.6, 0.07, WOOD_DARK, { p: [x, 0.74, 0.3], r: [-0.14, 0, 0] });
    return s.build();
  });
  return asProp(group(painted(body)), 'bench', [{ shape: 'box', half: [1.0, 0.45, 0.3], at: [0, 0.45, 0.05] }]);
}

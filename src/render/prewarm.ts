/**
 * Compile programs before anything is drawn with them, so that showing a world (or a body in
 * the sky) for the first time links nothing.
 *
 * three keys a program on more than its source: the output colour space and tone mapping of
 * the target being drawn into, the fog, the lights and their shadows, and what kind of object
 * draws it (instanced or not). A program compiled under other conditions is simply never used,
 * and the real one still stalls the first frame. So everything here compiles under the very
 * conditions of a frame: the scene's own lights and fog, and the target the scene is really
 * drawn into (the post chain's buffer while it runs, the canvas otherwise).
 *
 * Programs only. Vertex buffers and textures still upload on first draw.
 *
 * `kindOf` and `standInObject` are also what the workshop on Ceres makes its wireframe variants
 * with (worlds/ceres/pack/workshop/wire.ts): one account of what three keys a program on.
 */
import * as THREE from 'three';

interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Object3D;
  camera: THREE.Camera;
}

/** Where the scene is drawn right now: set by the post chain, null for the canvas. */
let sceneTarget: () => THREE.WebGLRenderTarget | null = () => null;

/** The post chain says which buffer the scene goes into; pass null when it is gone. */
export function setSceneTarget(get: (() => THREE.WebGLRenderTarget | null) | null): void {
  sceneTarget = get ?? (() => null);
}

/** `ctx.scene` of a world's pack is that world's group: the real scene is at the top. */
function topScene(object: THREE.Object3D): THREE.Scene | null {
  let top = object;
  while (top.parent) top = top.parent;
  return (top as THREE.Scene).isScene ? (top as THREE.Scene) : null;
}

/**
 * Compile every program the objects under `root` need for the main pass (hidden ones too),
 * exactly as a frame will draw them. Call it between frames. Never rejects; resolves when the
 * programs are linked (at once where the browser cannot link in the background).
 */
export function compileAsDrawn(stage: Stage, root: THREE.Object3D): Promise<void> {
  const { renderer, camera } = stage;
  const scene = topScene(stage.scene);
  if (!scene) return Promise.resolve();
  const previous = renderer.getRenderTarget();
  let compiling: Promise<unknown> = Promise.resolve();
  try {
    renderer.setRenderTarget(sceneTarget());
    compiling = renderer.compileAsync(root, camera, scene);
  } catch (err) {
    console.warn('[zemanister] could not compile ahead of time; programs will link on first draw', err);
  } finally {
    renderer.setRenderTarget(previous);
  }
  return compiling.then(
    () => undefined,
    () => undefined,
  );
}

/* ------------------------------------------------------------ shadow pass */

/**
 * The shadow pass draws every caster with a depth material of three's own, which it dresses
 * for each caster in turn (its side, its maps, its alpha test) and for which it picks a
 * program whenever the kind of object changes. That program is keyed by all of it: the kind
 * of object, whether its geometry has normals, the side, which set of uvs each of the
 * caster's maps reads (a map counts even where no alpha test looks at it), and whether there
 * is an alpha test. Which caster follows which depends on what the sun's frustum holds as the
 * rover moves, so any caster may be the one that asks.
 *
 * Programs are found by their key, whichever material asked first: so stand-in depth
 * materials, dressed the same way and compiled here under the shadow pass's conditions, leave
 * the pass nothing to link. Kept for good: a program lives only as long as a material holds it.
 */
const standIns = new Map<string, THREE.Material>();
const standInTextures = new Map<number, THREE.Texture>();
const SIDES = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide] as const;
let plainTarget: THREE.WebGLRenderTarget | null = null;

export type Caster = THREE.Mesh & {
  isInstancedMesh?: boolean;
  isSkinnedMesh?: boolean;
  instanceColor?: unknown;
  morphTexture?: unknown;
  customDepthMaterial?: THREE.Material;
};

/** What decides the depth program of a caster, apart from its material. */
export function kindOf(object: Caster): string {
  const morph = object.geometry?.morphAttributes;
  const morphs = morph ? `${morph.position?.length ?? 0}.${morph.normal?.length ?? 0}.${morph.color?.length ?? 0}` : '0';
  const instanced = object.isInstancedMesh ? `i${object.instanceColor ? 'c' : ''}${object.morphTexture ? 'm' : ''}` : '';
  const points = (object as unknown as THREE.Points).isPoints === true;
  const type = points ? 'p' : (object as unknown as THREE.Line).isLine ? 'l' : 'm';
  const attributes = object.geometry?.attributes;
  const vertices = `${attributes?.position ? '' : 'x'}${attributes?.normal ? 'n' : ''}${points && attributes?.uv ? 'u' : ''}`;
  return `${type}${instanced}${object.isSkinnedMesh ? 's' : ''}:${morphs}:${vertices}`;
}

/** The set of uvs a map reads, or -1 where there is no map: all a program takes from one. */
function channelOf(texture: THREE.Texture | null | undefined): number {
  if (!texture) return -1;
  return typeof texture.channel === 'number' ? texture.channel : 0;
}

/**
 * What three copies from a caster's material onto the depth material that draws it, as far
 * as the program is keyed by it (WebGLShadowMap.getDepthMaterial, WebGLPrograms.getParameters).
 */
function lookOf(material: THREE.Material): string {
  const m = material as THREE.MeshStandardMaterial;
  const tested = m.alphaToCoverage === true || m.alphaTest > 0;
  return `${channelOf(m.map)}.${channelOf(m.alphaMap)}.${channelOf(m.displacementMap)}.${tested ? 't' : ''}`;
}

/** A texture that reads the given set of uvs. Never drawn with: it stands for any map that does. */
function standInTexture(channel: number): THREE.Texture | null {
  if (channel < 0) return null;
  let texture = standInTextures.get(channel);
  if (!texture) {
    texture = new THREE.Texture();
    texture.channel = channel;
    standInTextures.set(channel, texture);
  }
  return texture;
}

/** The depth material as the shadow pass dresses it for `material`, drawn on `side`. */
function standInDepth(material: THREE.Material, look: string, side: THREE.Side): THREE.Material {
  const key = `${look}|${side}`;
  let depth = standIns.get(key);
  if (!depth) {
    const m = material as THREE.MeshStandardMaterial;
    const made = new THREE.MeshDepthMaterial();
    made.side = side;
    made.map = standInTexture(channelOf(m.map));
    made.alphaMap = standInTexture(channelOf(m.alphaMap));
    made.displacementMap = standInTexture(channelOf(m.displacementMap));
    // Any threshold gives the same program.
    made.alphaTest = m.alphaToCoverage === true || m.alphaTest > 0 ? 0.5 : 0;
    depth = made;
    standIns.set(key, depth);
  }
  return depth;
}

/** An object that looks, to the program cache, like `source` drawn with `material`. */
export function standInObject(source: Caster, material: THREE.Material): THREE.Object3D {
  const proxy = new THREE.Mesh(source.geometry, material);
  // Only the flags the program cache reads: this object is never drawn.
  const flags = proxy as unknown as Record<string, unknown>;
  if ((source as unknown as THREE.Points).isPoints) {
    flags.isMesh = false;
    flags.isPoints = true;
  } else if ((source as unknown as THREE.Line).isLine) {
    flags.isMesh = false;
    flags.isLine = true;
  }
  if (source.isInstancedMesh) {
    flags.isInstancedMesh = true;
    flags.instanceColor = source.instanceColor ?? null;
    flags.morphTexture = source.morphTexture ?? null;
  }
  if (source.isSkinnedMesh) flags.isSkinnedMesh = true;
  return proxy;
}

/**
 * Compile the depth programs the sun's shadow pass will want for the casters under `root`.
 * Nothing to do while no light casts shadows (the low tier).
 */
export function compileShadowCasters(stage: Stage, root: THREE.Object3D): Promise<void> {
  const { renderer, camera } = stage;
  const scene = topScene(stage.scene);
  if (!scene || !renderer.shadowMap.enabled) return Promise.resolve();
  let casting = false;
  scene.traverseVisible((object) => {
    const light = object as THREE.DirectionalLight;
    if (light.isLight && light.castShadow) casting = true;
  });
  if (!casting) return Promise.resolve();

  const proxies = new THREE.Group();
  const seen = new Set<string>();
  root.traverse((object) => {
    const caster = object as Caster;
    if (!caster.castShadow || !caster.geometry || !caster.material) return;
    const kind = kindOf(caster);
    const materials = Array.isArray(caster.material) ? caster.material : [caster.material];
    for (const material of materials) {
      const custom = caster.customDepthMaterial;
      const look = custom ? `c${custom.uuid}` : lookOf(material);
      if (seen.has(`${look}|${kind}`)) continue;
      seen.add(`${look}|${kind}`);
      if (custom) {
        proxies.add(standInObject(caster, custom));
        continue;
      }
      // Every side, not only this caster's: one made later (a broken piece, a prop set down)
      // may be of a kind and a look seen here and drawn on another side.
      for (const side of SIDES) proxies.add(standInObject(caster, standInDepth(material, look, side)));
    }
  });
  if (proxies.children.length === 0) return Promise.resolve();

  // The shadow pass draws into a plain target (no tone mapping, the working colour space) and
  // hands the renderer no scene, so no fog. The lights are the scene's.
  plainTarget ??= new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const previous = renderer.getRenderTarget();
  const fog = scene.fog;
  let compiling: Promise<unknown> = Promise.resolve();
  try {
    scene.fog = null;
    renderer.setRenderTarget(plainTarget);
    compiling = renderer.compileAsync(proxies, camera, scene);
  } catch (err) {
    console.warn('[zemanister] could not compile the shadow pass ahead of time', err);
  } finally {
    scene.fog = fog;
    renderer.setRenderTarget(previous);
  }
  return compiling.then(
    () => undefined,
    () => undefined,
  );
}

/** Everything a first frame with `root` on show would link: the main pass and the shadow pass. */
export function prewarmRoot(stage: Stage, root: THREE.Object3D): Promise<void> {
  return Promise.all([compileAsDrawn(stage, root), compileShadowCasters(stage, root)]).then(() => undefined);
}

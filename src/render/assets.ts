/**
 * On-demand accounting for the scene, including hidden, parked and pooled objects. Buffer
 * capacity counts even when a draw range is short. Only the measured frame is judged against
 * the view budget. These estimates exclude driver overhead, MSAA and off-scene post targets.
 */
import * as THREE from 'three';
import { viewBudget, type FrameBudget } from '../contract/budget';
import type { GameContext } from '../types';

const LIMIT = 8;
const MIB = 1024 * 1024;
// Advisory threshold only. A single 2048² RGBA8 image costs this much before mipmaps.
const LARGE_TEXTURE = 16 * MIB;

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Buffer = THREE.BufferAttribute | THREE.InterleavedBuffer;
type Uniforms = Record<string, THREE.IUniform>;
type RendererData = { uniforms?: Uniforms; __webglTexture?: WebGLTexture };

function triangleCount(geometry: THREE.BufferGeometry, group?: { start: number; count: number }): number {
  const range = geometry.drawRange;
  const elements = geometry.index?.count ?? geometry.attributes.position?.count ?? 0;
  const start = Math.max(0, range.start, group?.start ?? 0);
  const end = Math.min(elements, range.start + range.count, group ? group.start + group.count : Infinity);
  return Math.max(0, Math.floor((end - start) / 3));
}

function geometryData(geometry: THREE.BufferGeometry, name: string, buffers: Set<Buffer>) {
  const local = new Set<Buffer>();
  let bytes = 0;
  let capacity = Infinity;
  const add = (attribute: Attribute): void => {
    // Three uploads one buffer per attribute, or one for all views of an interleaved buffer.
    const buffer = 'data' in attribute ? attribute.data : attribute;
    if (local.has(buffer)) return;
    local.add(buffer);
    buffers.add(buffer);
    bytes += buffer.array.byteLength;
    if (buffer instanceof THREE.InstancedBufferAttribute || buffer instanceof THREE.InstancedInterleavedBuffer) {
      capacity = Math.min(capacity, buffer.count * buffer.meshPerAttribute);
    }
  };
  if (geometry.index) add(geometry.index);
  for (const attribute of Object.values(geometry.attributes)) add(attribute);
  for (const attributes of Object.values(geometry.morphAttributes)) attributes?.forEach(add);
  const vertices = geometry.attributes.position?.count ?? 0;
  const triangles = triangleCount(geometry);
  return { name: geometry.name || name, id: geometry.id, bytes, vertices, triangles, capacity: Number.isFinite(capacity) ? capacity : 0, uses: 0 };
}

function textureData(texture: THREE.Texture, owner: string, slot: string) {
  // Compressed and depth cube textures have six images too, despite separate base classes.
  const faces = Array.isArray(texture.image) ? texture.image : null;
  const image = faces ? faces[0] : texture;
  const width = image?.width ?? 0;
  const height = image?.height ?? 0;
  const layers = faces ? 6 : texture.depth || 1;
  const volume = texture instanceof THREE.Data3DTexture;
  const extent = Math.max(width, height, volume ? layers : 1);
  const explicit: number = texture.mipmaps.length || faces?.[0]?.mipmaps?.length || 1;
  const levels = texture.generateMipmaps ? Math.floor(Math.log2(extent)) + 1 : explicit;
  const target = texture.isRenderTargetTexture || texture instanceof THREE.DepthTexture;
  const mipFilter = texture.minFilter !== THREE.NearestFilter && texture.minFilter !== THREE.LinearFilter;
  let bytes = 0;
  let base = 0;
  if (width && height) {
    for (let i = 0; i < levels; i++) {
      const w = Math.max(1, width >> i);
      const h = Math.max(1, height >> i);
      // Array slices and cube faces stay independent. A 3D volume shrinks on all axes.
      const depth = volume ? Math.max(1, layers >> i) : layers;
      let slice: number;
      if (texture.format === THREE.DepthFormat || texture.format === THREE.DepthStencilFormat) {
        slice = w * h * (texture.type === THREE.UnsignedShortType ? 2 : 4);
      } else {
        slice = THREE.TextureUtils.getByteLength(w, h, texture.format, texture.type);
      }
      bytes += slice * depth;
      if (i === 0) base = bytes;
    }
  }
  const name = texture.name || `${owner}.${slot}`;
  return { name, id: texture.id, owner, slot, width, height, layers, levels, mipFilter, target, bytes, mipBytes: bytes - base };
}

function largest<T>(items: Iterable<T>, score: (item: T) => number): T[] {
  return Array.from(items).sort((a, b) => score(b) - score(a)).slice(0, LIMIT);
}

export function assetInventory(ctx: GameContext, drawn: FrameBudget) {
  const { scene, renderer } = ctx;
  const world = ctx.worlds.current.id;
  const { tier, detail } = ctx.quality.settings;
  const budget = { ...viewBudget(world, tier) };
  const frame = { calls: drawn.calls, triangles: drawn.triangles };
  const warnings: string[] = [];
  const errors: string[] = [];
  if (frame.calls > budget.calls) errors.push(`Draw calls ${frame.calls} > ${budget.calls}`);
  if (frame.triangles > budget.triangles) errors.push(`Triangles ${frame.triangles} > ${budget.triangles}`);

  const buffers = new Set<Buffer>();
  const geometries = new Map<THREE.BufferGeometry, ReturnType<typeof geometryData>>();
  const textures = new Map<object, ReturnType<typeof textureData>>();
  const materials = new Map<THREE.Material, { name: string; type: string; id: number; uses: number; triangles: number; textures: number }>();
  const meshes: { name: string; id: number; triangles: number; instances: number; capacity: number; instanced: boolean; visible: boolean }[] = [];
  const bytes = { geometry: 0, textures: 0, total: 0, instanceBuffers: 0, mipmaps: 0, renderTargets: 0 };
  const lod = { detail, groups: 0, levels: 0, nearInstances: 0, farInstances: 0, masked: 0 };
  const counts = { meshes: 0, instancedMeshes: 0, instances: 0, geometries: 0, buffers: 0, materials: 0, textures: 0, mipmapped: 0 };
  // Never create a renderer entry for a material or texture that has yet to be uploaded.
  const data = (item: object): RendererData | undefined =>
    renderer.properties.has(item) ? renderer.properties.get(item) as RendererData : undefined;
  function recordTexture(texture: THREE.Texture, owner: string, slot: string): void {
    // Clones can share the same GPU allocation. They can also use different samplers and
    // be uploaded separately, so prefer the actual WebGL handle over the image source.
    const key = data(texture)?.__webglTexture ?? texture;
    if (textures.has(key)) return;
    const row = textureData(texture, owner, slot);
    textures.set(key, row);
    bytes.textures += row.bytes;
    bytes.mipmaps += row.mipBytes;
    if (row.target) bytes.renderTargets += row.bytes;
    if (row.levels > 1) counts.mipmapped++;
    const max = Array.isArray(texture.image) ? renderer.capabilities.maxCubemapSize : renderer.capabilities.maxTextureSize;
    if (Math.max(row.width, row.height) > max) errors.push(`${row.name} ${row.width}×${row.height} exceeds GPU limit ${max}`);
    if (row.target) return;
    if (row.bytes >= LARGE_TEXTURE) warnings.push(`${row.name} uses ${(row.bytes / MIB).toFixed(1)} MiB`);
    if (row.width * row.height < MIB) return;
    if (row.levels > 1 && !row.mipFilter) warnings.push(`${row.name} stores unused mipmaps`);
    if (row.levels === 1 && row.mipFilter) warnings.push(`${row.name} requests mip filtering without mipmaps`);
  }

  function recordMaterial(material: THREE.Material, owner: string, triangles: number): void {
    let row = materials.get(material);
    if (!row) {
      const used = new Set<THREE.Texture>();
      const inspect = (slot: string, value: unknown): void => {
        if (!(value instanceof THREE.Texture) || used.has(value)) return;
        used.add(value);
        recordTexture(value, owner, slot);
      };
      for (const [slot, value] of Object.entries(material)) inspect(slot, value);
      // Include onBeforeCompile uniforms, e.g. the terrain paint and erosion maps.
      const uniforms = material instanceof THREE.ShaderMaterial ? material.uniforms : data(material)?.uniforms;
      for (const [slot, uniform] of Object.entries(uniforms ?? {})) {
        const value = uniform.value;
        if (Array.isArray(value)) value.forEach((item) => inspect(slot, item));
        else inspect(slot, value);
      }
      row = { name: material.name || owner, type: material.type, id: material.id, uses: 0, triangles: 0, textures: used.size };
      materials.set(material, row);
    }
    row.uses++;
    row.triangles += triangles;
  }

  if (scene.background instanceof THREE.Texture) recordTexture(scene.background, 'scene', 'background');
  if (scene.environment) recordTexture(scene.environment, 'scene', 'environment');
  scene.traverse((object) => {
    if (object instanceof THREE.LOD) {
      lod.groups++;
      lod.levels += object.levels.length;
    }
    if ((object instanceof THREE.DirectionalLight || object instanceof THREE.SpotLight || object instanceof THREE.PointLight) && object.shadow.map) {
      const map = object.shadow.map;
      recordTexture(map.texture, object.name || object.type, 'shadow');
      if (map.depthTexture) recordTexture(map.depthTexture, object.name || object.type, 'shadowDepth');
    }
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points || object instanceof THREE.Sprite)) return;
    const geometry = object.geometry;
    let name = object.name || geometry.name;
    // The far culler keeps the object in the tree, but clears its layer mask.
    if (object.layers.mask === 0) lod.masked++;
    let visible = object.visible && object.layers.mask !== 0;
    for (let parent = object.parent; parent; parent = parent.parent) {
      name ||= parent.name;
      visible &&= parent.visible;
    }
    name ||= `${object.type} #${object.id}`;
    let row = geometries.get(geometry);
    if (!row) {
      row = geometryData(geometry, name, buffers);
      geometries.set(geometry, row);
    }
    row.uses++;
    const instanced = object instanceof THREE.InstancedMesh || geometry instanceof THREE.InstancedBufferGeometry;
    let instances = 1;
    let capacity = row.capacity;
    if (object instanceof THREE.InstancedMesh) {
      instances = object.count;
      capacity = object.instanceMatrix.count;
      buffers.add(object.instanceMatrix);
      if (object.instanceColor) buffers.add(object.instanceColor);
      if (object.morphTexture) recordTexture(object.morphTexture, name, 'morphTexture');
    } else if (geometry instanceof THREE.InstancedBufferGeometry) {
      instances = Math.min(geometry.instanceCount, capacity);
    }
    if (instanced) {
      counts.instancedMeshes++;
      counts.instances += instances;
      // Plant pools use separate named batches for their two detail levels.
      if (name.endsWith(':near')) lod.nearInstances += instances;
      if (name.endsWith(':far')) lod.farInstances += instances;
    }
    const faces = object instanceof THREE.Mesh || object instanceof THREE.Sprite;
    let triangles = faces ? row.triangles * instances : 0;
    if (Array.isArray(object.material)) {
      triangles = 0;
      for (const group of geometry.groups) {
        const material = object.material[group.materialIndex ?? 0];
        if (!material) continue;
        const part = faces ? triangleCount(geometry, group) * instances : 0;
        triangles += part;
        recordMaterial(material, name, part);
      }
    } else recordMaterial(object.material, name, triangles);
    meshes.push({ name, id: object.id, triangles, instances, capacity, instanced, visible });
  });
  for (const buffer of buffers) {
    bytes.geometry += buffer.array.byteLength;
    if (buffer instanceof THREE.InstancedBufferAttribute || buffer instanceof THREE.InstancedInterleavedBuffer) bytes.instanceBuffers += buffer.array.byteLength;
  }
  bytes.total = bytes.geometry + bytes.textures;
  counts.meshes = meshes.length;
  counts.geometries = geometries.size;
  counts.buffers = buffers.size;
  counts.materials = materials.size;
  counts.textures = textures.size;
  return {
    world, tier, frame, budget, bytes, counts, lod,
    uploaded: { ...renderer.info.memory, programs: renderer.info.programs?.length ?? 0 },
    largest: {
      meshes: largest(meshes, (row) => row.triangles),
      instances: largest(meshes.filter((row) => row.instanced), (row) => row.capacity),
      geometries: largest(geometries.values(), (row) => row.bytes),
      textures: largest(textures.values(), (row) => row.bytes),
      materials: largest(materials.values(), (row) => row.triangles),
    },
    warnings, errors,
  };
}

/**
 * The Mars ship's steel: its colours, and the two ways its steel half is drawn.
 *
 *   'paint'  flat cool grey in ring bands: the kit's one lit material, nothing else. Each ring
 *            is one of three tones from a fixed table, never its neighbour's, and that
 *            patchwork is what has to say "welded from rings".
 *   'sheen'  the same bands, and over them what a polished hull would show of the world it
 *            stands on: a small generated picture of a mirror ball (that world's sky above,
 *            its ground below, a bright band where they meet) read by the direction each
 *            facet faces the eye, as a matcap is.
 *
 * WHY BOTH. Nobody has seen either on screen: there is no environment map in this project,
 * and whether grey paint reads as metal at 200 m is for an eye to say. `LINER.steel`
 * (src/worlds/liner.ts) picks one when the hull is built; the other is made and compiled with
 * it all the same (it hangs beside the hull on a mesh that is never drawn), so the choice is
 * one constant and switching it links nothing. `Steel.setWay` swaps them in place for a
 * picture of each.
 *
 * RULES. One draw call either way: 'sheen' is ONE material for the whole hull mesh, which
 * knows the steel by a vertex attribute (`zemanisterSheen`, 1 on the steel skin, 0 on the
 * tiles and everything else) and leaves what is not steel exactly as the paint draws it. One
 * more program, compiled with the ship. The picture is 64 by 64 and is painted again only when
 * the ship comes to stand on another world. Nothing here is allocated per frame.
 *
 * DEBUG: `…flight.debug.ships.liner.steel` says which way is on; `setSteel(way)` there swaps it.
 */
import * as THREE from 'three';
import { LINER, WORLDS, type SkyColor } from '../../config';
import { paintMaterial } from '../props';
import type { WorldId } from '../../types';

/** The three tones of the rings, the weld lines, the two tones of the heat shield and its scuffs, and the plaque's rim. */
export const STEEL = { a: '#c5c9d8', b: '#b7bccd', c: '#d3d6e3', seam: '#8589a3' } as const;
export const TILE = { a: '#1c1b29', b: '#232234', worn: '#3b3a52' } as const;
export const BRASS = '#d9a441';

/** Which tone each ring of the barrel is, bottom to top: no two neighbours alike, the pale one every fourth or fifth. */
const RING_TONES = 'abacbabcababcabacbab';

/** The steel of ring `ring` (0 … 19 the barrel, 20 and up the bands of the nose). */
export function steelTone(ring: number): string {
  if (ring >= RING_TONES.length) return ring % 2 === 0 ? STEEL.c : STEEL.a;
  return STEEL[RING_TONES[ring] as 'a' | 'b' | 'c'];
}

/** The heat shield of that ring: two tones that barely differ. */
export function tileTone(ring: number): string {
  return ring % 2 === 0 ? TILE.a : TILE.b;
}

export type SteelWay = 'paint' | 'sheen';

/** The vertex attribute the sheen knows the steel by: 1 on steel, 0 on everything else. */
export const SHEEN_MASK = 'zemanisterSheen';
const MASK = SHEEN_MASK;
/** How much of the steel's own lit colour the mirrored picture takes the place of. */
const AMOUNT = 0.72;
const SIZE = 64;

/**
 * The picture is looked up as a matcap is: by where the facet's normal points across the
 * view. What it holds is the mirror image of sky and ground in a ball, so a facet tipped up
 * shows sky and one tipped down shows ground, tinted by the ring's own tone.
 */
const SHEEN_FRAGMENT = /* glsl */ `
{
	vec3 zemanisterEye = normalize( vViewPosition );
	vec3 zemanisterAcross = normalize( vec3( zemanisterEye.z, 0.0, - zemanisterEye.x ) );
	vec3 zemanisterUp = cross( zemanisterEye, zemanisterAcross );
	vec2 zemanisterAt = vec2( dot( zemanisterAcross, normal ), dot( zemanisterUp, normal ) ) * 0.495 + 0.5;
	vec3 zemanisterMirror = texture2D( zemanisterSheenMap, zemanisterAt ).rgb;
	outgoingLight = mix( outgoingLight, zemanisterMirror * diffuseColor.rgb, vZemanisterSheen * ${AMOUNT.toFixed(2)} );
}
`;

/** A class of its own, not a patched instance: one program, whoever makes one. */
class SheenMaterial extends THREE.MeshStandardMaterial {
  /** The generated picture, as the program's uniform. */
  readonly picture: { value: THREE.Texture | null } = { value: null };

  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.uniforms.zemanisterSheenMap = this.picture;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float ${MASK};\nvarying float vZemanisterSheen;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvZemanisterSheen = ${MASK};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D zemanisterSheenMap;\nvarying float vZemanisterSheen;')
      .replace('#include <opaque_fragment>', `${SHEEN_FRAGMENT}\n#include <opaque_fragment>`);
  }

  override customProgramCacheKey(): string {
    return 'zemanister-liner-sheen';
  }
}

export interface Steel {
  /** The way the steel is drawn now. */
  readonly way: SteelWay;
  /**
   * Give a mesh of the ship the material of the way in force, its first `steel` vertices
   * marked as steel (the rest is drawn as the paint draws it), or marked as a whole mask says.
   * The hull and the four flaps.
   */
  dress(mesh: THREE.Mesh, steel: number | Float32Array): void;
  /**
   * A mesh that holds the way NOT in force, on the geometry of the first mesh dressed: hang it
   * beside the hull. It is never drawn; it is there to be compiled with the ship. Null until
   * something is dressed.
   */
  readonly spare: THREE.Mesh | null;
  /** Draw the steel the other way. Both are compiled: nothing links. */
  setWay(way: SteelWay): void;
  /** The ship stands on this world now: the picture takes its sky and its ground. Paints only on a change. */
  setWorld(world: WorldId): void;
  dispose(): void;
}

const _zenith = new THREE.Color();
const _horizon = new THREE.Color();
const _ground = new THREE.Color();
const _pixel = new THREE.Color();

function linear(color: SkyColor, out: THREE.Color): THREE.Color {
  return typeof color === 'string' ? out.set(color) : out.setRGB(color[0], color[1], color[2]);
}

export function makeSteel(): Steel {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  const image = g ? g.createImageData(SIZE, SIZE) : null;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  // The paint's own numbers (world/materials.ts `mat`): what is not steel must come out as the paint draws it.
  const sheen = new SheenMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0, flatShading: true, vertexColors: true });
  sheen.picture.value = texture;

  let way: SteelWay = LINER.steel;
  const dressed: THREE.Mesh[] = [];
  let spare: THREE.Mesh | null = null;
  let world: WorldId | null = null;

  const materialOf = (of: SteelWay): THREE.Material => (of === 'sheen' ? sheen : paintMaterial());

  /**
   * The mirror ball: for each point of the disc, the direction a ray from the eye leaves it
   * in, and what lies that way. Above the level: the sky, from its horizon to its zenith.
   * Below: the ground. Along the level: a bright band, which is what makes a round hull read
   * as polished. Worked in linear light and written as sRGB.
   */
  const paint = (id: WorldId): void => {
    if (!g || !image) return;
    const def = WORLDS[id];
    linear(def.sky.top, _zenith);
    linear(def.sky.horizon ?? def.ground.horizon, _horizon);
    _ground.set(def.ground.ground);
    const data = image.data;
    for (let py = 0; py < SIZE; py++) {
      const y = 1 - (py + 0.5) / (SIZE / 2);
      for (let px = 0; px < SIZE; px++) {
        const x = (px + 0.5) / (SIZE / 2) - 1;
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        // The sine of the elevation of the mirrored ray: 2 (n.v) n - v with the eye along +z.
        const up = 2 * y * z;
        if (up >= 0) _pixel.copy(_horizon).lerp(_zenith, Math.min(1, up * 1.4));
        else _pixel.copy(_horizon).lerp(_ground, Math.min(1, -up * 3)).multiplyScalar(0.8);
        const band = Math.exp(-(up * up) / 0.02);
        // Darker towards the rim, where a real hull shows what is behind the viewer.
        const k = 0.78 + 0.22 * z;
        _pixel.r = Math.min(1, (_pixel.r + band * 0.55) * k);
        _pixel.g = Math.min(1, (_pixel.g + band * 0.57) * k);
        _pixel.b = Math.min(1, (_pixel.b + band * 0.62) * k);
        _pixel.convertLinearToSRGB();
        const at = (py * SIZE + px) * 4;
        data[at] = Math.round(_pixel.r * 255);
        data[at + 1] = Math.round(_pixel.g * 255);
        data[at + 2] = Math.round(_pixel.b * 255);
        data[at + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
    texture.needsUpdate = true;
  };

  return {
    get way() {
      return way;
    },
    dress(mesh, steel) {
      const geometry = mesh.geometry;
      let mask = steel;
      if (typeof mask === 'number') {
        mask = new Float32Array(geometry.getAttribute('position').count);
        mask.fill(1, 0, steel as number);
      }
      geometry.setAttribute(MASK, new THREE.BufferAttribute(mask, 1));
      mesh.material = materialOf(way);
      dressed.push(mesh);
      if (spare) return;
      spare = new THREE.Mesh(geometry, materialOf(way === 'sheen' ? 'paint' : 'sheen'));
      spare.name = 'liner-steel-spare';
      spare.visible = false;
    },
    get spare() {
      return spare;
    },
    setWay(next) {
      if (next === way) return;
      way = next;
      for (const mesh of dressed) mesh.material = materialOf(way);
      if (spare) spare.material = materialOf(way === 'sheen' ? 'paint' : 'sheen');
    },
    setWorld(next) {
      if (next === world) return;
      world = next;
      paint(next);
    },
    dispose() {
      spare?.removeFromParent();
      dressed.length = 0;
      spare = null;
      sheen.dispose();
      texture.dispose();
    },
  };
}

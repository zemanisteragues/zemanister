/**
 * Shared material factories — use these so the whole world reads as one piece.
 *
 * Materials returned here are CACHED AND SHARED. Never mutate one (colour, opacity,
 * emissive …); if you need to animate a material, `.clone()` it first.
 */
import * as THREE from 'three';

export interface MatOptions {
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  /** Faceted low-poly shading. Default true. */
  flatShading?: boolean;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
}

const cache = new Map<string, THREE.Material>();

function cached<T extends THREE.Material>(key: string, create: () => T): T {
  let material = cache.get(key) as T | undefined;
  if (!material) {
    material = create();
    cache.set(key, material);
  }
  return material;
}

/** Lit, flat-shaded surface — the default for every solid object. */
export function mat(color: string, opts: MatOptions = {}): THREE.MeshStandardMaterial {
  const key = `mat|${color}|${JSON.stringify(opts)}`;
  return cached(
    key,
    () =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: opts.roughness ?? 0.85,
        metalness: opts.metalness ?? 0,
        emissive: opts.emissive ?? '#000000',
        emissiveIntensity: opts.emissiveIntensity ?? 1,
        flatShading: opts.flatShading ?? true,
        transparent: opts.transparent ?? false,
        opacity: opts.opacity ?? 1,
        side: opts.side ?? THREE.FrontSide,
      }),
  );
}

/**
 * Unlit, self-illuminated surface for lamps, screens and beacons. Values above 1 are
 * HDR and get picked up by the bloom pass.
 *
 * Bloom looks for anything brighter than display white (threshold 0.95 on the largest colour
 * channel). `mat()` surfaces, emissive ones included, are tone-mapped below white and never
 * bloom, so this is the factory for everything that should. Dim hues need an intensity of
 * about 1.3 or more to glow visibly: teal at the default 1.6 only reaches 1.19.
 */
export function glow(color: string, intensity = 1.6): THREE.MeshBasicMaterial {
  const key = `glow|${color}|${intensity}`;
  return cached(
    key,
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity),
        toneMapped: false,
      }),
  );
}

/**
 * Light has no colour of its own to lose to haze. Stock fog mixes a surface towards the fog
 * colour; for an additive layer that means adding the fog colour to whatever is behind it, so
 * under a pale haze a distant light cone would turn into a pale slab. These fade out instead.
 */
const HOLO_FOG = /* glsl */ `
#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb *= 1.0 - fogFactor;
#endif
`;

/**
 * A class of its own, not a patched instance: `clone()` must hand back the same behaviour.
 * Exported for additive surfaces that need options `holo()` does not offer (a map, say).
 */
export class HoloMaterial extends THREE.MeshBasicMaterial {
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', HOLO_FOG);
  }

  /** One program for every hologram, whatever its colour. */
  override customProgramCacheKey(): string {
    return 'zemanister-holo';
  }
}

/**
 * The same for sprites: an additive halo or flare that fades into the haze with distance
 * instead of taking on its colour (which, under the pale haze of Mars, made far lamps brighter).
 * Use it for every additive `THREE.Sprite`.
 */
export class HaloMaterial extends THREE.SpriteMaterial {
  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', HOLO_FOG);
  }

  override customProgramCacheKey(): string {
    return 'zemanister-halo';
  }
}

/**
 * Additive, translucent surface for holograms, light cones and force fields. Layers add up,
 * so a few of them over a bright surface cross the bloom threshold and glow. With distance
 * they fade into the haze rather than take on its colour.
 */
export function holo(color: string, opacity = 0.35): THREE.MeshBasicMaterial {
  const key = `holo|${color}|${opacity}`;
  return cached(
    key,
    () =>
      new HoloMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        // Additive and unsorted, so both faces can go in one draw call instead of three.js's two.
        forceSinglePass: true,
        toneMapped: false,
      }),
  );
}

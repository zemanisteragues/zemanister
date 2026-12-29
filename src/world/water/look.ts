/**
 * How one body of water is drawn, worked out once when it is added: its own look (or the
 * lake's, in the body's tint) and the light of the world it lies on.
 *
 * Everything here ends up as a uniform of the one water shader, so a sea, a lava lake and the
 * moon's lake share a program and adding a body never compiles one.
 */
import * as THREE from 'three';
import { HOME_PLANET, HOME_WORLD, PALETTE, SUN, WORLDS, type SkyColor, type WorldDef } from '../../config';
import type { WaterBodyDef } from '../../types';

/** Brightness of the sun's glint on the home world's water; other suns scale it by their light. */
const SUN_GLINT = 2.6;
/** The second light's glint: its colour is pulled this far towards white, then dimmed to this. */
const SHINE_WHITEN = 0.55;
const SHINE_GLINT = 0.9;
/** What `SkyLookDef.bloomThreshold` defaults to (contract/sky.ts). */
const BLOOM_THRESHOLD = 0.95;
/** A glowing body stops this far short of its world's bloom threshold. */
const CEILING_SHARE = 0.94;
/** Stands for "no ceiling" in a uniform. */
const NO_CEILING = 1e9;

export interface WaterShade {
  readonly shallow: THREE.Color;
  readonly deep: THREE.Color;
  readonly sheen: THREE.Color;
  readonly skyTop: THREE.Color;
  readonly foam: THREE.Color;
  /** Opacity over no depth, over deep water, at a grazing angle, and under foam. */
  readonly alpha: THREE.Vector4;
  /** Added after the tone curve; black for a body that does not glow. */
  readonly glow: THREE.Color;
  /** No channel leaves the shader brighter than this (linear light, after the tone curve). */
  readonly ceiling: number;
  /** Scale of the swell's height and of its clock. */
  readonly swell: number;
  readonly pace: number;
  /** Largest facet of the sheet, metres. */
  readonly maxSpacing: number;
  /** Breakers at the shore, 0 … 1. */
  readonly surf: number;
  readonly sunDirection: THREE.Vector3;
  readonly sunGlint: THREE.Color;
  readonly shineDirection: THREE.Vector3;
  readonly shineGlint: THREE.Color;
  /** Colour of what it throws up: ripple rings and droplets. */
  readonly spray: THREE.Color;
}

/** Unit vector for a compass bearing (degrees clockwise from north, which is -Z) and an elevation. */
function direction(bearingDeg: number, elevationDeg: number): THREE.Vector3 {
  const bearing = THREE.MathUtils.degToRad(bearingDeg);
  const elevation = THREE.MathUtils.degToRad(elevationDeg);
  const flat = Math.cos(elevation);
  return new THREE.Vector3(Math.sin(bearing) * flat, Math.sin(elevation), -Math.cos(bearing) * flat);
}

/** A sky colour as three keeps it: a hex string is sRGB, a triple is already linear. */
function skyColor(value: SkyColor): THREE.Color {
  return typeof value === 'string' ? new THREE.Color(value) : new THREE.Color().setRGB(value[0], value[1], value[2]);
}

/** What the spray of plain water looks like: nearly white, a breath of glass in it. */
export const WATER_SPRAY: Readonly<THREE.Color> = new THREE.Color(PALETTE.hull).lerp(new THREE.Color(PALETTE.glass), 0.25);

export function waterShade(def: WaterBodyDef, world: WorldDef): WaterShade {
  const sky = world.sky;
  const home = WORLDS[HOME_WORLD].sky;
  const look = def.look;
  const hull = new THREE.Color(PALETTE.hull);

  // Glints are the sky seen in the water. Something that glows by itself (lava) shows none:
  // near-white facets would only wash its colour out.
  const mirror = look?.glow ? 0 : 1;
  // A sun that shows no disc (an overcast) leaves no glint; a weaker sun leaves a weaker one.
  const sunShare = sky.sunRadius > 0 ? (mirror * sky.sunIntensity) / home.sunIntensity : 0;
  const sunGlint = skyColor(sky.sunColor).multiplyScalar(SUN_GLINT * sunShare);

  // The broad path of light under whatever lights this world a second time (the planet over
  // the moon). The lake keeps the tint it always had; a body with a look of its own takes the
  // colour of its world's second light.
  const shineShare = (mirror * (sky.shineIntensity ?? 0)) / (home.shineIntensity ?? 1);
  const shineTint = look && sky.shineColor ? skyColor(sky.shineColor) : new THREE.Color(PALETTE.accent2);
  const shineGlint = shineTint.lerp(hull, SHINE_WHITEN).multiplyScalar(SHINE_GLINT * shineShare);
  const [shineBearing, shineElevation] = sky.shineFrom ?? [HOME_PLANET.bearing, HOME_PLANET.elevation];

  // A sea (a ring round an island, or anything with a skirt) is seen from far off and may be cut coarser.
  const sea = def.horizon !== undefined || (def.innerRadius ?? 0) > 0;
  const common = {
    skyTop: skyColor(sky.top),
    swell: look?.swell ?? 1,
    pace: look?.pace ?? 1,
    maxSpacing: look?.maxSpacing ?? (sea ? 8 : 4),
    surf: THREE.MathUtils.clamp(def.surf ?? 0, 0, 1),
    sunDirection: direction(SUN.bearing, SUN.elevation),
    sunGlint,
    shineDirection: direction(shineBearing, shineElevation),
    shineGlint,
  };

  if (!look) {
    const base = new THREE.Color(def.color ?? PALETTE.water);
    return {
      ...common,
      shallow: base.clone().lerp(new THREE.Color(PALETTE.glass), 0.4),
      deep: base.clone().multiplyScalar(0.42).lerp(new THREE.Color(PALETTE.skyMid), 0.3),
      sheen: base.clone().lerp(hull, 0.25),
      foam: hull,
      alpha: new THREE.Vector4(0.34, 0.9, 0.96, 0.92),
      glow: new THREE.Color(0, 0, 0),
      ceiling: NO_CEILING,
      spray: WATER_SPRAY.clone(),
    };
  }

  const [thin, full] = look.alpha;
  return {
    ...common,
    shallow: new THREE.Color(look.shallow),
    deep: new THREE.Color(look.deep),
    sheen: new THREE.Color(look.sheen),
    foam: new THREE.Color(look.foam),
    // Sheen and foam hide what lies under the water; they never make an opaque body see-through.
    alpha: new THREE.Vector4(thin, full, Math.max(0.96, full), Math.max(0.92, Math.min(thin, full))),
    glow: look.glow ? new THREE.Color(look.glow) : new THREE.Color(0, 0, 0),
    // The glow lifts the body towards white but never over its world's bloom threshold: a whole
    // lake above it would smear the screen.
    ceiling: look.glow ? (sky.bloomThreshold ?? BLOOM_THRESHOLD) * CEILING_SHARE : NO_CEILING,
    spray: new THREE.Color(look.foam),
  };
}

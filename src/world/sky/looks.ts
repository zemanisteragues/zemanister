/**
 * The looks of the sky: one per world, compiled from that world's data, and the space near
 * each world for the flights between them.
 *
 * A look is every colour, light level and haze distance the sky owns. The sky shows one look
 * or a blend of two; nothing here is read per frame except through `mixLook`.
 *
 * Colours are in three's linear working space, ready for uniforms and lights. The sky skips
 * tone mapping. SKY_CEILING keeps its broad gradients below the midpoint of the default
 * bloom knee, leaving room for brilliant highlights such as the sun's disc.
 */
import * as THREE from 'three';
import { HOME_PLANET, HOME_WORLD, WORLDS, WORLD_IDS } from '../../config';
import type { SkyLookDef, WorldId } from '../../types';
import { skyColor, skyDirection } from './shared';

export interface SkyLook {
  /** The gradient: zenith, a third of the way up, the horizon, and what lies under the horizon. */
  top: THREE.Color;
  mid: THREE.Color;
  horizon: THREE.Color;
  below: THREE.Color;
  /** A thin bright band on the horizon: its colour, strength and width (a sine of elevation). */
  rim: THREE.Color;
  rimAmount: number;
  rimWidth: number;
  /** Colour of the glow around the sun and of the warm side of the horizon under it. */
  sunGlow: THREE.Color;
  /** The disc itself; above 1 so it blooms. */
  sunCore: THREE.Color;
  /** Angular radius of the disc, degrees. 0: no disc. */
  sunRadius: number;
  /** Strength of the warm side of the horizon, and of the corona around the disc and its width. */
  warmth: number;
  corona: number;
  coronaSize: number;
  /** Degrees from the sun inside which the stars go out. */
  sunGlare: number;
  /** The dusty river along the star band: its tint and strength. */
  bandHaze: THREE.Color;
  bandHazeAmount: number;
  /** Star brightness, 0 … 1; the height (sine of the elevation) below which they dim into the horizon; the smallest star that shows. */
  stars: number;
  starFade: number;
  starCut: number;
  /** 0: a sky over a ground. 1: stars and star haze all the way round. */
  sphere: number;
  /** Radians a second the whole sky turns about the world's east-west axis (a habitat that spins); 0 everywhere else, and in space. */
  turn: number;
  /** How clearly a world seen from space (`SkySystem.addBody`) shows: 0 under a sky, 1 in space. */
  bodies: number;
  /** Distance haze: its colour, and where it starts and ends, metres from the camera. */
  fog: THREE.Color;
  fogNear: number;
  fogFar: number;
  /** The sun as a light, and how dark its shadows are (0 … 1). */
  sunColor: THREE.Color;
  sunIntensity: number;
  shadow: number;
  /** Fill from the sky above and from the ground below. */
  fillSky: THREE.Color;
  fillGround: THREE.Color;
  fillIntensity: number;
  /** A faint second light, and the unit vector towards it. */
  shineColor: THREE.Color;
  shineIntensity: number;
  shineDirection: THREE.Vector3;
  /** Dust motes near the camera: their colour, how strongly they show (0 … 1) and their drift, m/s. */
  moteColor: THREE.Color;
  motes: number;
  moteDrift: THREE.Vector3;
  /** One cloud layer: cover 0 … 1, lit and shaded colours, size, stretch along the drift, drift in m/s over the ground. */
  cloudCover: number;
  /** How much of that layer shows, 0 … 1: all of it in every look of the table, less in a blend with a look that has none. */
  cloudFade: number;
  cloudLit: THREE.Color;
  cloudShade: THREE.Color;
  cloudScale: number;
  cloudStretch: number;
  cloudDrift: THREE.Vector2;
  /** Shooting stars, and flashes of lightning. There or not: a blend switches half way. */
  meteors: boolean;
  lightning: boolean;
  /** What is bright enough to glow, and how strongly the glow is added back. */
  bloomThreshold: number;
  bloomStrength: number;
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  /** Star lensing 0 … 1, and the radius (metres) of the sphere at the world's centre the stars bend round. */
  lens: number;
  lensRadius: number;
}

/** What a look's data may leave out (the defaults written in contract/sky.ts). */
const DEFAULTS = {
  rimWidth: 0.02,
  corona: 1,
  coronaSize: 1,
  sunGlare: 16,
  starFade: 0.1,
  shadow: 1,
  // The drift the motes always had.
  moteDrift: [0.16, 0.035, 0.11],
  cloudLit: '#dcdcdc',
  cloudShade: '#8f98a8',
  bloomThreshold: 0.95,
  bloomStrength: 0.9,
  grade: { exposure: 0, contrast: 0.16, saturation: 1, temperature: 0 },
} as const;

/** One world's look, from its data. */
function compileLook(id: WorldId): SkyLook {
  const def: SkyLookDef = WORLDS[id].sky;
  // The far ground fades to this, so the sky and the haze meet it exactly.
  const horizon = skyColor(def.horizon ?? WORLDS[id].ground.horizon);
  const shine = def.shineFrom ?? [HOME_PLANET.bearing, HOME_PLANET.elevation];
  const moteDrift = def.moteDrift ?? DEFAULTS.moteDrift;
  const cloudDrift = def.cloudDrift ?? [0, 0];
  const grade = def.grade ?? DEFAULTS.grade;
  return {
    top: skyColor(def.top),
    mid: skyColor(def.mid),
    horizon,
    below: def.below ? skyColor(def.below) : horizon.clone(),
    rim: def.rim ? skyColor(def.rim) : horizon.clone(),
    rimAmount: def.rim ? (def.rimAmount ?? 0) : 0,
    rimWidth: def.rimWidth ?? DEFAULTS.rimWidth,
    sunGlow: skyColor(def.sunGlow),
    sunCore: skyColor(def.sunCore),
    sunRadius: def.sunRadius,
    warmth: def.warmth ?? 0,
    corona: def.corona ?? DEFAULTS.corona,
    coronaSize: def.coronaSize ?? DEFAULTS.coronaSize,
    sunGlare: def.sunGlare ?? DEFAULTS.sunGlare,
    bandHaze: def.bandHaze ? skyColor(def.bandHaze) : new THREE.Color(0, 0, 0),
    bandHazeAmount: def.bandHaze ? (def.bandHazeAmount ?? 0) : 0,
    stars: def.stars,
    starFade: def.starFade ?? DEFAULTS.starFade,
    starCut: def.starCut ?? 0,
    sphere: def.sphere ?? 0,
    turn: def.turn ?? 0,
    bodies: 0,
    fog: def.fog ? skyColor(def.fog) : horizon.clone(),
    fogNear: def.fogNear,
    fogFar: def.fogFar,
    sunColor: skyColor(def.sunColor),
    sunIntensity: def.sunIntensity,
    shadow: def.shadow ?? DEFAULTS.shadow,
    fillSky: skyColor(def.fillSky),
    fillGround: skyColor(def.fillGround),
    fillIntensity: def.fillIntensity,
    shineColor: def.shineColor ? skyColor(def.shineColor) : new THREE.Color(0, 0, 0),
    shineIntensity: def.shineColor ? (def.shineIntensity ?? 0) : 0,
    shineDirection: skyDirection(shine[0], shine[1]),
    moteColor: def.moteColor ? skyColor(def.moteColor) : new THREE.Color(0, 0, 0),
    motes: def.moteColor ? (def.motes ?? 0) : 0,
    moteDrift: new THREE.Vector3(moteDrift[0], moteDrift[1], moteDrift[2]),
    cloudCover: def.cloudCover ?? 0,
    cloudFade: 1,
    cloudLit: skyColor(def.cloudLit ?? DEFAULTS.cloudLit),
    cloudShade: skyColor(def.cloudShade ?? DEFAULTS.cloudShade),
    cloudScale: def.cloudScale ?? 1,
    cloudStretch: def.cloudStretch ?? 1,
    cloudDrift: new THREE.Vector2(cloudDrift[0], cloudDrift[1]),
    meteors: def.meteors ?? false,
    lightning: def.lightning ?? false,
    bloomThreshold: def.bloomThreshold ?? DEFAULTS.bloomThreshold,
    bloomStrength: def.bloomStrength ?? DEFAULTS.bloomStrength,
    ...grade,
    lens: def.lens ?? 0,
    lensRadius: def.lensRadius ?? 0,
  };
}

/** Space is the same black everywhere; what little fill there is comes from nowhere in particular. */
const SPACE_BLACK = '#020309';
const SPACE_FILL_GROUND = '#4a4470';
/** Out here nothing bounces light back: a world's fill and second light, thinned. */
const SPACE_FILL = 0.5;
const SPACE_SHINE = 0.6;

/**
 * The space near a world: black, stars all round, with that world's sun and light. A world
 * whose own sky veils the sun (a glare with no disc) shows the home world's sun out here; a
 * world with no sun at all (no disc and no glare) has none in space either.
 */
function compileSpace(world: SkyLook, home: SkyLook): SkyLook {
  const veiled = world.sunRadius <= 0 && world.corona > 0;
  const sun = veiled ? home : world;
  const band = world.bandHazeAmount > 0 ? world : home;
  const black = skyColor(SPACE_BLACK);
  return {
    ...cloneLook(world),
    top: black,
    mid: black.clone(),
    horizon: black.clone(),
    // No ground down there: the sky is the same all the way round.
    below: black.clone(),
    rimAmount: 0,
    sunGlow: sun.sunGlow.clone(),
    sunCore: sun.sunCore.clone(),
    sunRadius: sun.sunRadius,
    warmth: 0,
    corona: sun.corona,
    coronaSize: sun.coronaSize,
    sunGlare: sun.sunGlare,
    bandHaze: band.bandHaze.clone(),
    bandHazeAmount: band.bandHazeAmount,
    stars: 1,
    starFade: DEFAULTS.starFade,
    starCut: 0,
    sphere: 1,
    // Out here nothing turns: it is the world left behind that does (its body from space spins).
    turn: 0,
    bodies: 1,
    // Pushed out of reach rather than switched off: the fog object must stay.
    fog: black.clone(),
    fogNear: 1e5,
    fogFar: 2e5,
    sunColor: sun.sunColor.clone(),
    sunIntensity: sun.sunIntensity,
    shadow: 1,
    // Just enough fill that the far side of a hull is not a hole.
    fillGround: skyColor(SPACE_FILL_GROUND),
    fillIntensity: world.fillIntensity * SPACE_FILL,
    shineIntensity: world.shineIntensity * SPACE_SHINE,
    motes: 0,
    cloudCover: 0,
    meteors: false,
    lightning: false,
    bloomThreshold: DEFAULTS.bloomThreshold,
    bloomStrength: DEFAULTS.bloomStrength,
    ...DEFAULTS.grade,
    // The stars bend round a hole seen from space through the body the flight hangs there.
    lens: 0,
  };
}

type ColorKey = { [K in keyof SkyLook]: SkyLook[K] extends THREE.Color ? K : never }[keyof SkyLook];
type NumberKey = { [K in keyof SkyLook]: SkyLook[K] extends number ? K : never }[keyof SkyLook];

const COLOR_KEYS: readonly ColorKey[] = [
  'top',
  'mid',
  'horizon',
  'below',
  'rim',
  'sunGlow',
  'sunCore',
  'bandHaze',
  'fog',
  'sunColor',
  'fillSky',
  'fillGround',
  'shineColor',
  'moteColor',
  'cloudLit',
  'cloudShade',
];
/** Blended straight. The haze distances, the star brightness and the lens radius have rules of their own. */
const NUMBER_KEYS: readonly NumberKey[] = [
  'rimAmount',
  'rimWidth',
  'sunRadius',
  'warmth',
  'corona',
  'coronaSize',
  'sunGlare',
  'bandHazeAmount',
  'starFade',
  'starCut',
  'sphere',
  'turn',
  'bodies',
  'sunIntensity',
  'shadow',
  'fillIntensity',
  'shineIntensity',
  'motes',
  'cloudCover',
  'cloudFade',
  'cloudScale',
  'cloudStretch',
  'bloomThreshold',
  'bloomStrength',
  'exposure',
  'contrast',
  'saturation',
  'temperature',
  'lens',
];

/** A look of one's own to blend into. */
export function cloneLook(look: Readonly<SkyLook>): SkyLook {
  const copy = { ...look };
  for (const key of COLOR_KEYS) copy[key] = look[key].clone();
  copy.shineDirection = look.shineDirection.clone();
  copy.moteDrift = look.moteDrift.clone();
  copy.cloudDrift = look.cloudDrift.clone();
  return copy;
}

const worldLooks = new Map<WorldId, SkyLook>();
const spaceLooks = new Map<WorldId, SkyLook>();
for (const id of WORLD_IDS) worldLooks.set(id, compileLook(id));
{
  const home = worldLooks.get(HOME_WORLD)!;
  for (const id of WORLD_IDS) {
    const look = worldLooks.get(id)!;
    // A look with no star haze of its own takes the home sky's tint at no strength, so a blend
    // towards space brings the river in by its strength alone.
    if (!WORLDS[id].sky.bandHaze) look.bandHaze.copy(home.bandHaze);
    spaceLooks.set(id, compileSpace(look, home));
  }
}

/** The look of a world. Read-only: the sky blends into its own scratch copy. */
export function lookOf(id: WorldId): Readonly<SkyLook> {
  return worldLooks.get(id)!;
}

/** The look of the space near a world. */
export function spaceNear(id: WorldId): Readonly<SkyLook> {
  return spaceLooks.get(id)!;
}

/** A haze distance between two, blended as densities. A distance of nought (haze from the eye on) is a density with no end: held finite. */
function mixDistance(from: number, to: number, t: number): number {
  const a = 1 / Math.max(from, 1e-3);
  const b = 1 / Math.max(to, 1e-3);
  return 1 / (a + (b - a) * t);
}

/** How far into a blend with a look that has no cloud the other's layer has thinned to nothing. */
const CLOUD_GONE = 0.3;

/**
 * Write the blend of two looks into `out`: `t` 0 is `from`, 1 is `to`. Allocates nothing.
 * At either end the values are copied, not computed, so a plain look is exact.
 */
export function mixLook(from: Readonly<SkyLook>, to: Readonly<SkyLook>, t: number, out: SkyLook): SkyLook {
  const pure = t <= 0 ? from : t >= 1 || from === to ? to : null;
  if (pure) {
    for (let i = 0; i < COLOR_KEYS.length; i++) out[COLOR_KEYS[i]].copy(pure[COLOR_KEYS[i]]);
    for (let i = 0; i < NUMBER_KEYS.length; i++) out[NUMBER_KEYS[i]] = pure[NUMBER_KEYS[i]];
    out.fogNear = pure.fogNear;
    out.fogFar = pure.fogFar;
    out.stars = pure.stars;
    out.lensRadius = pure.lensRadius;
    out.shineDirection.copy(pure.shineDirection);
    out.moteDrift.copy(pure.moteDrift);
    out.cloudDrift.copy(pure.cloudDrift);
    out.meteors = pure.meteors;
    out.lightning = pure.lightning;
    return out;
  }
  for (let i = 0; i < COLOR_KEYS.length; i++) {
    const key = COLOR_KEYS[i];
    out[key].lerpColors(from[key], to[key], t);
  }
  for (let i = 0; i < NUMBER_KEYS.length; i++) {
    const key = NUMBER_KEYS[i];
    out[key] = from[key] + (to[key] - from[key]) * t;
  }
  // Haze is felt as a density, the inverse of its distance: blended that way it thins evenly
  // on the way up to space instead of vanishing in the first tenth of the climb.
  out.fogNear = mixDistance(from.fogNear, to.fogNear, t);
  out.fogFar = mixDistance(from.fogFar, to.fogFar, t);
  // Clouds keep the colours, the size and the drift of whichever look has them: a look with
  // none would otherwise bring the other's in tinted and sized by values it never shows.
  const cloudsFrom = from.cloudCover * (1 - t);
  const cloudsTo = to.cloudCover * t;
  if (cloudsFrom + cloudsTo > 0) {
    const share = cloudsTo / (cloudsFrom + cloudsTo);
    out.cloudLit.lerpColors(from.cloudLit, to.cloudLit, share);
    out.cloudShade.lerpColors(from.cloudShade, to.cloudShade, share);
    out.cloudScale = from.cloudScale + (to.cloudScale - from.cloudScale) * share;
    out.cloudStretch = from.cloudStretch + (to.cloudStretch - from.cloudStretch) * share;
    out.cloudDrift.lerpVectors(from.cloudDrift, to.cloudDrift, share);
  } else out.cloudDrift.lerpVectors(from.cloudDrift, to.cloudDrift, t);
  // A look with no cloud takes the other's layer away by thinning it where it stands, and has
  // it gone CLOUD_GONE of the way there. Shrunk towards no cover instead, its last heaps are
  // lone soft slabs high overhead, and so is any heap under the long lens that follows a
  // ship up: the layer must be out of the sky before the climb looks straight up through it.
  if (from.cloudCover > 0 !== to.cloudCover > 0) {
    const has = from.cloudCover > 0 ? from : to;
    const gone = THREE.MathUtils.smoothstep(has === from ? t : 1 - t, 0, CLOUD_GONE);
    out.cloudCover = has.cloudCover;
    out.cloudFade = has.cloudFade * (1 - gone);
  }
  // Stars go out quickly as a sky brightens: blended as a ratio, half way to a daytime sky
  // they are already faint, where a straight blend would leave white dots on a tan sky.
  const dim = Math.max(from.stars, 1e-3);
  out.stars = dim * Math.pow(Math.max(to.stars, 1e-3) / dim, t);
  // The lens keeps the size of whichever look has one; only its strength fades.
  const lensFrom = from.lens * (1 - t);
  const lensTo = to.lens * t;
  out.lensRadius = lensFrom + lensTo > 0 ? (from.lensRadius * lensFrom + to.lensRadius * lensTo) / (lensFrom + lensTo) : 0;
  out.shineDirection.lerpVectors(from.shineDirection, to.shineDirection, t);
  if (out.shineDirection.lengthSq() > 1e-8) out.shineDirection.normalize();
  else out.shineDirection.copy(to.shineDirection);
  out.moteDrift.lerpVectors(from.moteDrift, to.moteDrift, t);
  out.meteors = t < 0.5 ? from.meteors : to.meteors;
  out.lightning = t < 0.5 ? from.lightning : to.lightning;
  return out;
}

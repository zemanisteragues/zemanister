/**
 * The looks of the sky: one per world, and one for the flight between them.
 *
 * A look is every colour, light level and haze distance the sky owns. The sky shows one look
 * or a blend of two; nothing here is read per frame except through `mixLook`.
 *
 * Colours are in three's linear working space, ready for uniforms and lights; some are scaled
 * above 1 (the sun disc), which is what the bloom pass picks up. The sky itself is drawn
 * without tone mapping, so keep every sky colour under about 0.75 on its largest channel: the
 * bloom threshold is 0.95 and the glow near the sun is added on top.
 */
import * as THREE from 'three';
import { PALETTE, WORLDS } from '../../config';
import type { SkyLookId } from '../../types';
import { linear } from './shared';

export interface SkyLook {
  /** The gradient: zenith, a third of the way up, the horizon, and what lies under the horizon. */
  top: THREE.Color;
  mid: THREE.Color;
  horizon: THREE.Color;
  below: THREE.Color;
  /** Colour of the glow around the sun and of the warm side of the horizon under it. */
  sunGlow: THREE.Color;
  /** The disc itself; above 1 so it blooms. */
  sunCore: THREE.Color;
  /** Angular radius of the disc, degrees. */
  sunRadius: number;
  /** Strength of the warm side of the horizon, and of the corona around the disc. */
  warmth: number;
  corona: number;
  /** The dusty river along the star band: its tint and strength. */
  bandHaze: THREE.Color;
  bandHazeAmount: number;
  /** Star brightness, 0 … 1, and the height (sine of the elevation) below which they dim into the horizon. */
  stars: number;
  starFade: number;
  /** 0: a sky over a ground. 1: space, with stars and star haze all the way round. */
  sphere: number;
  /** How much of the home planet shows, 0 … 1, and of the two small moons of Mars. */
  home: number;
  moons: number;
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
  /** A faint second light from the north, where the home planet hangs. */
  shineColor: THREE.Color;
  shineIntensity: number;
  /** Dust motes near the camera: their colour and how strongly they show, 0 … 1. */
  moteColor: THREE.Color;
  motes: number;
  /** Shooting stars. There or not: a blend switches half way. */
  meteors: boolean;
}

const moonHorizon = linear(PALETTE.skyHorizon);

const moon: SkyLook = {
  top: linear(PALETTE.skyTop),
  mid: linear(PALETTE.skyMid),
  horizon: moonHorizon,
  // The same as the fog, so the far ground melts into the sky.
  below: moonHorizon.clone(),
  sunGlow: linear(PALETTE.sunGlow),
  sunCore: new THREE.Color(1, 0.94, 0.82).multiplyScalar(2.6),
  // Far larger than a real sun: it has to read at a glance.
  sunRadius: 2.1,
  warmth: 0.2,
  corona: 1,
  bandHaze: linear(PALETTE.accent4).lerp(linear(PALETTE.accent2), 0.35),
  bandHazeAmount: 0.075,
  stars: 1,
  starFade: 0.1,
  sphere: 0,
  home: 1,
  moons: 0,
  bodies: 0,
  // Nothing until the mid-ground is behind us, then the far rim sinks into the horizon colour.
  fog: moonHorizon.clone(),
  fogNear: 195,
  fogFar: 930,
  sunColor: new THREE.Color('#fff1dc'),
  sunIntensity: 4.5,
  shadow: 1,
  // Violet from above, and from below the lavender the sunlit ground throws back up at walls and undersides.
  fillSky: new THREE.Color(PALETTE.accent4).lerp(new THREE.Color(PALETTE.glass), 0.1),
  fillGround: new THREE.Color(PALETTE.groundLight),
  fillIntensity: 1,
  // Light bounced off the home planet: gives the faces turned away from the sun some shape.
  shineColor: new THREE.Color(PALETTE.accent2).lerp(new THREE.Color(PALETTE.glass), 0.5),
  shineIntensity: 0.5,
  moteColor: linear(PALETTE.accent3).lerp(linear(PALETTE.hull), 0.45),
  motes: 1,
  meteors: true,
};

// What the terrain fades the far rim of Mars to: the sky and the haze must meet it exactly.
const marsHorizon = linear(WORLDS.mars.ground.horizon);

const mars: SkyLook = {
  // A dusty day: tawny overhead, butterscotch a third of the way up, pale at the horizon.
  top: linear('#8a5a3c'),
  mid: linear('#c08c5e'),
  horizon: marsHorizon,
  below: marsHorizon.clone(),
  // The dust scatters the sunlight forward: a pale glare around a small sun, not an orange one.
  sunGlow: linear('#ffe9cf'),
  sunCore: new THREE.Color(1, 0.95, 0.86).multiplyScalar(2.3),
  sunRadius: 1.4,
  warmth: 0.05,
  corona: 0.5,
  bandHaze: moon.bandHaze.clone(),
  bandHazeAmount: 0,
  // By day only the brightest few show, faintly, high up where the sky is darkest. (Stars are
  // added to the picture after it is encoded for the display, so a little goes a long way.)
  stars: 0.014,
  starFade: 0.6,
  sphere: 0,
  home: 0,
  moons: 1,
  bodies: 0,
  // Dust in the air from close by: the far rim is all but gone.
  fog: marsHorizon.clone(),
  fogNear: 55,
  fogFar: 480,
  sunColor: new THREE.Color('#fff0dc'),
  sunIntensity: 3.6,
  // The dusty sky lights the shadows up.
  shadow: 0.86,
  fillSky: new THREE.Color('#e9b98e'),
  fillGround: new THREE.Color('#c0764c'),
  fillIntensity: 1.2,
  // No planet here: a soft orange bounce off the dust, from the side away from the sun.
  shineColor: new THREE.Color('#ffa46e'),
  shineIntensity: 0.3,
  // Pale dust against a pale sky: kept low, or the motes read as sparks.
  moteColor: linear('#ffdcb8').multiplyScalar(0.3),
  motes: 1,
  meteors: false,
};

const black = linear('#020309');

const space: SkyLook = {
  top: black,
  mid: black.clone(),
  horizon: black.clone(),
  // No ground down there: the sky is the same all the way round.
  below: black.clone(),
  sunGlow: moon.sunGlow.clone(),
  sunCore: moon.sunCore.clone(),
  sunRadius: 2.1,
  warmth: 0,
  corona: 1,
  bandHaze: moon.bandHaze.clone(),
  bandHazeAmount: 0.075,
  stars: 1,
  starFade: 0.1,
  sphere: 1,
  home: 0,
  moons: 0,
  bodies: 1,
  // Pushed out of reach rather than switched off: the fog object must stay.
  fog: black.clone(),
  fogNear: 1e5,
  fogFar: 2e5,
  sunColor: new THREE.Color('#fff6ea'),
  sunIntensity: 4.5,
  shadow: 1,
  // Nothing bounces light back out here; just enough fill that the far side of a hull is not a hole.
  fillSky: moon.fillSky.clone(),
  fillGround: new THREE.Color('#4a4470'),
  fillIntensity: 0.5,
  shineColor: moon.shineColor.clone(),
  shineIntensity: 0.3,
  moteColor: moon.moteColor.clone(),
  motes: 0,
  meteors: false,
};

/** The look of each world and of space. Read-only: the sky blends into its own scratch copy. */
export const SKY_LOOKS: Readonly<Record<SkyLookId, Readonly<SkyLook>>> = { moon, mars, space };

type ColorKey = { [K in keyof SkyLook]: SkyLook[K] extends THREE.Color ? K : never }[keyof SkyLook];
type NumberKey = { [K in keyof SkyLook]: SkyLook[K] extends number ? K : never }[keyof SkyLook];

const COLOR_KEYS: readonly ColorKey[] = [
  'top',
  'mid',
  'horizon',
  'below',
  'sunGlow',
  'sunCore',
  'bandHaze',
  'fog',
  'sunColor',
  'fillSky',
  'fillGround',
  'shineColor',
  'moteColor',
];
const NUMBER_KEYS: readonly NumberKey[] = [
  'sunRadius',
  'warmth',
  'corona',
  'bandHazeAmount',
  'stars',
  'starFade',
  'sphere',
  'home',
  'moons',
  'bodies',
  'sunIntensity',
  'shadow',
  'fillIntensity',
  'shineIntensity',
  'motes',
];

/** A look of one's own to blend into. */
export function cloneLook(look: Readonly<SkyLook>): SkyLook {
  const copy = { ...look };
  for (const key of COLOR_KEYS) copy[key] = look[key].clone();
  return copy;
}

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
    out.meteors = pure.meteors;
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
  out.fogNear = 1 / (1 / from.fogNear + (1 / to.fogNear - 1 / from.fogNear) * t);
  out.fogFar = 1 / (1 / from.fogFar + (1 / to.fogFar - 1 / from.fogFar) * t);
  // Stars go out quickly as a sky brightens: blended as a ratio, half way to a daytime sky
  // they are already faint, where a straight blend would leave white dots on a tan sky.
  const dim = Math.max(from.stars, 1e-3);
  out.stars = dim * Math.pow(Math.max(to.stars, 1e-3) / dim, t);
  out.meteors = t < 0.5 ? from.meteors : to.meteors;
  return out;
}

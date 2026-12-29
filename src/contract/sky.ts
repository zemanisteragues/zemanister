/**
 * The sky of a world, as data: its look (colours, light, haze), the bodies that hang in it,
 * and what the world itself looks like from space.
 *
 * OWNER: the sky subsystem (src/world/sky*, src/render) owns these types and the moon's and
 * Mars's values. The table of looks is complete at boot, because every world's data is.
 *
 * RULES
 *  - The sun's DIRECTION is the same on every world (SUN in src/worlds/layout.ts). A look sets
 *    its size, its colour and whether its disc shows, never where it stands.
 *  - A look never adds a light, swaps the fog or changes tone mapping: every value here ends up
 *    as a uniform or as a property of a light that already exists.
 *  - Nothing is painted under the horizon. A world with no ground builds a real deck far below
 *    that fades into the fog colour.
 *  - Sky colours are drawn without tone mapping: keep every sky colour at or under '#e0' per
 *    channel (0.75 linear) to stay clear of the default bloom knee.
 *
 * Pure data: nothing here needs WebGL or three.
 */
import type { WorldId } from './ids';

/** '#rrggbb' (sRGB), or [r, g, b] in linear light: above 1 is HDR and blooms. */
export type SkyColor = string | readonly [number, number, number];

/** Vertical optical depths in RGB, the forward scattering coefficient of the
 * suspended particles, the incident light level and the share of sky from air. */
export interface AtmosphereDef {
  molecular: readonly [number, number, number];
  aerosol: readonly [number, number, number];
  forward: number;
  sunlight: number;
  amount: number;
}

/**
 * One world's look. Whatever is left out takes the default written beside it. The values blend
 * linearly between two looks, except: haze distances blend as densities, star brightness as a
 * ratio, and `meteors` and `lightning` switch half way.
 */
export interface SkyLookDef {
  /** Atmospheric scattering above the horizon. Omit in vacuum. */
  atmosphere?: AtmosphereDef;
  /** Final image adjustments. Exposure in stops, contrast around mid-grey, saturation
   * multiplier and a warm (+) or cool (−) shift concentrated in the midtones. */
  grade?: { exposure: number; contrast: number; saturation: number; temperature: number };
  /** The gradient: zenith, a third of the way up, the horizon, and the one flat colour under the horizon. */
  top: SkyColor;
  mid: SkyColor;
  /** Default: the world's `ground.horizon`, so the far ground melts into the sky. */
  horizon?: SkyColor;
  /** Default: `horizon`. */
  below?: SkyColor;
  /** A thin bright band on the horizon (the far rings, a far glow): colour, strength 0 … 1, width as a sine of elevation. Default none. */
  rim?: SkyColor;
  rimAmount?: number;
  rimWidth?: number;

  /** Colour of the glow around the sun and of the warm side of the horizon under it. */
  sunGlow: SkyColor;
  /** The disc itself; above 1 so it blooms. */
  sunCore: SkyColor;
  /** Angular radius of the disc, degrees. 0 hides the disc (overcast; the black hole). */
  sunRadius: number;
  /** Strength of the warm side of the horizon. Default 0. */
  warmth?: number;
  /** Strength of the corona round the disc. Default 1. */
  corona?: number;
  /** Scales the three widths of the corona. Default 1. */
  coronaSize?: number;
  /** Degrees: stars fade between 0.45 and 1.6 times this from the sun. Default 16. */
  sunGlare?: number;

  /** The dusty river along the star band: its tint and strength. Default: none (amount 0). */
  bandHaze?: SkyColor;
  bandHazeAmount?: number;
  /** Star brightness, 0 … 1. */
  stars: number;
  /** Height (sine of the elevation) below which stars dim into the horizon. Default 0.1. */
  starFade?: number;
  /** Only stars at least this large show (a day sky keeps the brightest few). Default 0. */
  starCut?: number;
  /** 0: a sky over a ground. 1: stars and star haze all the way round (space, a ring, a void). Default 0. */
  sphere?: number;
  /**
   * Radians a second the whole sky turns about the world's east-west axis (a habitat that spins):
   * stars, star band, bodies and the sun's disc as one. The lights stay where they are. Blends
   * like any number; the sky stands as it is wherever this is 0. Still with reduced motion. Default 0.
   */
  turn?: number;

  /** Distance haze: its colour (default: `horizon`), and where it starts and ends, metres from the camera. */
  fog?: SkyColor;
  fogNear: number;
  fogFar: number;

  /** The sun as a light, and how dark its shadows are, 0 … 1 (default 1). */
  sunColor: SkyColor;
  sunIntensity: number;
  shadow?: number;
  /** Fill from the sky above and from the ground below. */
  fillSky: SkyColor;
  fillGround: SkyColor;
  fillIntensity: number;
  /** A faint second directional light (bounce off a planet, off dust). Default: off (intensity 0). */
  shineColor?: SkyColor;
  shineIntensity?: number;
  /** Where it comes from: [bearing, elevation] in degrees. Default: HOME_PLANET's, as on the moon and Mars today. */
  shineFrom?: readonly [bearing: number, elevation: number];

  /** Dust motes near the camera: colour, how strongly they show (0 … 1, default 0) and their drift in m/s [x, y, z]. */
  moteColor?: SkyColor;
  motes?: number;
  moteDrift?: readonly [number, number, number];

  /** One cloud layer above the horizon: cover 0 … 1 (default 0: none), its lit and shaded colours, size, stretch along the drift, and drift [x, z]. */
  cloudCover?: number;
  cloudLit?: SkyColor;
  cloudShade?: SkyColor;
  cloudScale?: number;
  cloudStretch?: number;
  cloudDrift?: readonly [number, number];

  /** Shooting stars. Default false. */
  meteors?: boolean;
  /**
   * The sky flashes by itself now and then (`ctx.sky.flash` on its own clock, 'sky:flash'
   * each time). Silent: whoever wants thunder answers 'sky:flash'. Default false.
   */
  lightning?: boolean;

  /** Midpoint of the soft bloom threshold (default 0.95) and strength of the glow (default 0.9). */
  bloomThreshold?: number;
  bloomStrength?: number;

  /**
   * Star lensing, 0 … 1 (default 0): stars bend outward round a black hole. Round the first
   * 'hole' body among `bodies` if there is one; otherwise round the world's centre as the
   * camera sees it, taken as a sphere of `lensRadius` metres standing there (the black hole
   * world, whose hole is real geometry).
   */
  lens?: number;
  lensRadius?: number;

  /** What hangs in this world's own sky. Each shows as far as this look is in the blend. Default none. */
  bodies?: readonly SkyFixtureDef[];
}

/**
 * A rocky world or moon: flat facets, pits, and optional features, each behind its own amount
 * so one shader draws them all. Compiled at boot.
 */
export interface RockBodyDef {
  family: 'rock';
  /** Mid tone, dark country, pale country, crater floors, and the unlit side. */
  ground: SkyColor;
  dark: SkyColor;
  light: SkyColor;
  pit: SkyColor;
  night: SkyColor;
  /** How far facets tip out of round. The moon 0.42, Mars 0.26. Default 0.3. */
  facetTilt?: number;
  /** Craters, 0 … 1. Default 1. */
  pits?: number;
  /** Pale dust patches. */
  sand?: { color: SkyColor; amount: number };
  /** One long dry canyon across the face, 0 … 1. Default 0. */
  canyon?: number;
  /** Polar caps: each begins where the sine of the latitude passes `north` / `south` (above 1: no cap). */
  caps?: { color: SkyColor; north: number; south: number };
  /** Air seen edge-on at the limb, and (glow) outside it. */
  air?: { color: SkyColor; amount: number; glow?: number };
  /** Seas below `level` (0 … 1 of the lie of the land). */
  sea?: { level: number; deep: SkyColor; shallow: SkyColor };
  /** A swirl of cloud: cover 0 … 1. */
  clouds?: { color: SkyColor; cover: number };
  /** One pale heart-shaped plain (Pluto): its size as a share of the disc. */
  heart?: { color: SkyColor; size: number };
  /**
   * The lie of the land: the size of its patches, where the pattern is cut from, the two
   * thresholds of dark and of pale country, and how pale. Defaults are the moon's: 1.7, 5,
   * [0.38, 0.5], [0.56, 0.7], 0.7. Give at least an `offset` of your own, so that two rock
   * worlds do not share the moon's continents.
   */
  country?: { scale?: number; offset?: number; dark?: readonly [number, number]; pale?: readonly [number, number]; paleAmount?: number };
  /** Radians per second about its own axis. Default 0. */
  spin?: number;
}

/** A banded giant, with optional storm and rings. Compiled on first need (`ctx.sky.prepare`). */
export interface GasBodyDef {
  family: 'gas';
  deep: SkyColor;
  mid: SkyColor;
  bright: SkyColor;
  pale: SkyColor;
  night: SkyColor;
  /** The thin glow of air at the limb. */
  rim: SkyColor;
  /** Number of cloud bands, how far they churn (0 … 1), and pale storm streaks (0 … 1). */
  bands: number;
  turbulence: number;
  streaks: number;
  /** One oval storm with a dark collar: size as a share of the disc, latitude -1 (south) … 1. */
  storm?: { color: SkyColor; collar: SkyColor; size: number; latitude: number };
  /**
   * Rings: radii in body radii, an optional gap, opacity, and how far the ring plane is opened
   * towards the viewer in degrees (0 edge-on, 90 face-on). `drawn: false` draws only their
   * shadow on the globe (the viewer stands in them).
   */
  rings?: {
    inner: number;
    outer: number;
    color: SkyColor;
    gap?: readonly [number, number];
    opacity: number;
    open: number;
    drawn?: boolean;
  };
  /** Tilt of the axis against the screen's up, degrees. Default 0. */
  axis?: number;
  spin?: number;
}

/** A black hole: a shadow, a thin bright ring, a tilted disc arched over the top. Compiled on first need. */
export interface HoleBodyDef {
  family: 'hole';
  /** The photon ring (HDR), and the disc from its hot inner edge to its cool rim. */
  ring: SkyColor;
  hot: SkyColor;
  cool: SkyColor;
  /** Disc radii, in shadow radii. */
  inner: number;
  outer: number;
  /** Degrees the disc is opened towards the viewer. */
  open: number;
  /** One-sided brightening of the approaching side, 0 … 1. */
  beaming: number;
}

/** A small lumpy moon (the two of Mars): an icosahedron pulled out of round, the same every visit. */
export interface LumpBodyDef {
  family: 'lump';
  color: SkyColor;
  stretch: readonly [number, number, number];
  /** Radians per second. */
  spin: number;
  seed: number;
}

/** A ring habitat seen from outside: an open band, land inside, hull outside. Compiled on first need. */
export interface WheelBodyDef {
  family: 'wheel';
  hull: SkyColor;
  land: SkyColor;
  /** The line of light on its rims (HDR allowed). */
  light: SkyColor;
  night: SkyColor;
  /** Width of the band as a share of its radius. */
  width: number;
  /** Degrees its plane is opened towards the viewer (0 edge-on, 90 face-on). */
  open: number;
  /** Radians a second about its own axis. */
  spin?: number;
}

export type SkyBodyDef = RockBodyDef | GasBodyDef | HoleBodyDef | LumpBodyDef | WheelBodyDef;

/** A body that hangs in a world's own sky, at infinity: it has no parallax and everything draws over it. */
export interface SkyFixtureDef {
  /** A world as it is seen from space (`WORLDS[id].sky.space`), or a body of its own. */
  body: WorldId | SkyBodyDef;
  /** Where it hangs and how large: degrees clockwise from north, degrees above the horizon, angular radius in degrees. */
  bearing: number;
  elevation: number;
  radius: number;
  /** Roll about the line of sight, degrees. Default 0. */
  roll?: number;
  /** 0 (default): airless, the night side is dark. 1: a day sky, only the lit side shows and the rest is sky. */
  daylight?: number;
  /** How far the lower limb sinks into the horizon haze, 0 … 1. Default 0. */
  sink?: number;
}

/**
 * One world's sky block: its look (every `SkyLookDef` field, the bodies in its sky included)
 * and `space`, the world itself as the flight and other worlds' skies show it.
 */
export interface WorldSkyDef extends SkyLookDef {
  space: SkyBodyDef;
}

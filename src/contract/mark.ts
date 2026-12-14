/**
 * Leave your mark, as numbers, shapes and one law: what a visitor plants (a seed on any open
 * ground, of the kind that ground grows), how many, how the offer is made and how it takes no
 * for an answer, how a planted thing grows by the visitor's own clock between visits, when it
 * is tender and when it is a tree, what is kept in the browser and under which key, and the
 * singular name of every species that can take root.
 *
 * WHY. The keeper (src/core/marks.ts, which the interface and the page view read where there is
 * no game), the system that offers, stands and grows (src/world/mark.ts with its ring of light,
 * world/mark/collars.ts), the passport's panel (src/ui/mark.ts) and the check script
 * (scripts/mark.mjs) must agree on these before any of them exists. The law is here, pure, so
 * that the panel can say how tall a plant is on a world whose species are not loaded.
 *
 * RULES. A leaf module: one type import. Nothing here is about the owner: plant names are this
 * feature's own words for the worlds' species (a species with no entry is a "plant", and the
 * system's `debug.audit()` lists it). No count of worlds is written: whoever needs one reads
 * `WORLD_IDS.length`. The storage key begins with "zemanister.". Ages are 24-hour days since
 * the moment of planting by the visitor's clock, never calendar days: there is no time zone to
 * get wrong. The law is continuous and never falls. When a tree gets its collider is NOT
 * here: that is SAPLING and SAPLING_TALL in src/world/life/plants/layers.ts, asked through
 * `PlantByHand.firmAt`. Every number is reckoned, not driven.
 *
 * DEBUG: none of its own. The system that reads it has one
 * (`window.__zemanister.systems.mark.debug`).
 */
import type { WorldId } from './ids';

export const MARK = {
  /** Seeds a world: a grove one can still name. No more than a species' hand block holds (BY_HAND, 8, in plants/layers.ts). */
  perWorld: 5,
  /**
   * The rover is at rest while its whole velocity is under `still` m/s; an offer comes after
   * `rest` seconds of that: the companion's own STILL_SPEED and REST_DELAY (world/companion.ts),
   * so the offer comes as it drifts round to the front and looks back.
   */
  still: 0.6,
  rest: 1.4,
  /** After `ignoredAfter` offers in a row that the rover drove away from, an offer takes a stop of `restIgnored` seconds. */
  restIgnored: 4,
  ignoredAfter: 3,
  /** After `quietAfter`: a stop of `restQuiet` seconds (the companion's own idle time), for the rest of the visit. Never shut off: whoever changes their mind stops and waits. */
  restQuiet: 20,
  quietAfter: 6,
  /** The offer is a full card, not a chip, until it has been shown this often or something has been planted. */
  explain: 3,
  /**
   * The spot: this far ahead of the rover's centre, metres. 1.9 m beyond the nose (half length
   * 1.30 m): outside the largest touch radius of a plant (1.6 m), beside the companion's 2.9 m.
   * What drives over it next is the rover, which is why what is planted is tender.
   */
  ahead: 3.2,
  /** The offer's disc reaches this far beyond the spot, metres: the rover stands inside it, so its head turns to the ring by its own rule. */
  slack: 0.6,
  /** No two planted things nearer than this, metres: two rings of light (radius 1.5 at most) never touch, two trunks never share a berth. */
  apart: 4,
  /** Metres driven since the last planting before another seed is offered: driving straight on, the next spot is this far from the last. */
  again: 6,
  /** The spot's ground lies within this of the rover's wheels, metres up or down: not a ledge, not another deck. */
  level: 1.2,
  /** No seed within this of any interactable's disc, metres. */
  item: 1,
  /** An offer goes when the rover is this far from where it came to rest, metres. */
  drift: 0.5,
  /** No offer for this long after the rover was placed (a teleport, a reset, a recall), seconds. */
  placed: 4,
  /** The spot is asked again, and what stands is looked at (sizes, the snapped, the rings), this often, seconds. */
  look: 0.5,
  /** Full grown in this many days: plain the next day, most of it in a week, done in two. */
  days: 14,
  /** A sprout is this share of the grown plant, and never lower than `sprout` metres: a tree starts knee-high, nothing starts too small to see from the chase view. */
  first: 0.08,
  sprout: 0.32,
  /**
   * In its first `spurt` minutes it shoots up by as much again as it went in at, but by no more
   * than `spurtShare` of what it has left to grow: the visit that plants it sees it grow, and a
   * small plant's two weeks still have something to show. `spurt` 0: no spurt.
   */
  spurt: 10,
  spurtShare: 0.25,
  /** Full grown it is this much larger than the largest wild one of its species: a second way to know it. Inside the 1.2 a cell's box allows for a crown. */
  over: 1.15,
  /** For this many days it gives way under the rover whatever its species does: the visit that planted it cannot break it. */
  tender: 1,
  /** A snapped one comes up again once the rover is this far from it, metres: behind a rover that drove on, on the same visit. */
  mend: 30,
  /** It is laid again when the law's size differs from the size it stands at by this share: a centimetre or two on a sprout, not seen as a jump. */
  step: 0.02,
  /** A size that has or brings a collider is not renewed while the rover is nearer than this, metres. */
  clear: 8,
  /** A planted thing's ring of light is drawn within this of the rover, metres: a 1 m ring there is 16 px wide and 2 high at 1080p, so it appears unseen. */
  collarFar: 90,
  /** A planted thing's card reaches this far, metres, plus its trunk: a rover against a full trunk (0.5 m) with its 0.93 m half width is inside it. */
  reach: 2.8,
  /** A second press within this many seconds digs it up: long enough to read the line, short enough to be one intent. */
  confirm: 4,
  /** A dug-up plant can be put back for this many seconds (a pause stops the clock), or until the rover is `undoFar` metres off; its prompt reaches `undoReach` times the card's reach. */
  undo: 60,
  undoFar: 30,
  undoReach: 1.2,
  /**
   * A dug-up tree is not put back while the hull's box stands further than this inside the trunk
   * it goes back with, metres: a rover resting against the bark is let through (a mashed button
   * still toggles), one that drove onto the spot is asked to back up. Also how far a rover may
   * have crept since it dug and still be where it dug from. Reckoned, not driven.
   */
  inHull: 0.05,
  /** Seconds of free time in a visit before "welcome back" (after the home stamp's line at 2.4 s and the companion's hello at 7 s), and after a landing before "Yours on …". */
  welcome: 9,
  arrive: 5,
  /** Under this many hours since the last visit began, "welcome back" is not said. */
  away: 6,
  /** A saved spot is built over when the fence is not clear this far round it, metres; it is then moved to the nearest clear spot within `moveWithin` metres, or sleeps. */
  onFence: 0.5,
  moveWithin: 12,
  /** The rise of a planting, a putting-back and a mending: `steps` sizes over `seconds`, from `from` of the size to all of it. One step under reduced motion. */
  rise: { seconds: 0.5, steps: 6, from: 0.35 },
  /**
   * The ring of light on the ground: a band `high` metres high whose radius is `base` +
   * `perMetre` x the plant's height, between `least` and `most`, in the world's accent x
   * `gain` (above display white: it blooms on medium and high). The seed's ring is white,
   * `seed` metres in radius, and breathes by `breath` at `hertz`. A band sinks into the ground
   * and rises out of it over `sink` seconds.
   */
  collar: { high: 0.14, base: 0.5, perMetre: 0.12, least: 0.55, most: 1.5, seed: 0.6, breath: 0.08, hertz: 1.2, gain: 1.5, sink: 0.4, segments: 20 },
  /** The worlds with next to no draw call to spare from a place (BATCH2-PLAN M9): there the rings are not drawn while the rover is in a place, and what was planted opens no shadow caster. */
  tight: ['moon'] as readonly WorldId[],
} as const;

/** Where what was planted is kept: one JSON value, `StoredMarks`. */
export const MARK_KEY = 'zemanister.mark.v1';

/**
 * One planted thing as it is stored: world, species id, centimetres east of the world's centre
 * and south of it (so a world may be moved in the scene), seconds since 1970 when planted, its
 * heading in whole degrees, and the full-grown height of its kind in centimetres (so that a
 * plant's height can be said on a world whose species are not loaded). The size is NOT stored:
 * it follows from the age.
 */
export type MarkRecord = [world: string, species: string, east: number, south: number, planted: number, heading: number, full: number];

/** What is kept under MARK_KEY. `seen`: when the last visit began, seconds since 1970 (0: never). `told`: how often the explaining card has been shown, at most MARK.explain. */
export interface StoredMarks {
  v: 1;
  p: MarkRecord[];
  seen: number;
  told: number;
}

/** One planted thing as the game and the interface read it. The keeper (core/marks.ts) alone writes it. */
export interface Mark {
  /** '<world>:<the second it was planted>': unique, and the same for as long as the page lives. */
  readonly id: string;
  readonly world: WorldId;
  /** The species' id among its world's plants. */
  readonly species: string;
  /** Metres east (+x) and south (+z) of its world's centre. */
  readonly east: number;
  readonly south: number;
  /** Seconds since 1970 when it was planted. */
  readonly planted: number;
  /** Radians. */
  readonly heading: number;
  /** The height it grows to, metres. */
  readonly full: number;
  /**
   * It is kept but does not stand: its spot was built over with no clear ground near, or
   * nothing of its world's grows there any more. Known only for a world the rover has been on
   * in this visit, and not stored: it is asked again on every arrival.
   */
  readonly asleep: boolean;
}

const DAY_MS = 86_400_000;

/** Its age in days: 24-hour days since the moment of planting. A clock that reads earlier than the planting gives 0. */
export function markDays(planted: number, nowMs: number): number {
  const days = (nowMs - planted * 1000) / DAY_MS;
  return days > 0 ? days : 0;
}

/** The two weeks, 0 … 1: fast at first, then easing; 1 from MARK.days on. */
export function markGrowth(days: number): number {
  const left = 1 - Math.min(1, Math.max(0, days) / MARK.days);
  return 1 - left * left;
}

/** The share of its full height a plant of `fullMetres` goes in at: MARK.first of it, and never under MARK.sprout metres. */
export function markFirst(fullMetres: number): number {
  return fullMetres > 0 ? Math.max(MARK.first, Math.min(1, MARK.sprout / fullMetres)) : 1;
}

/** The first share with its spurt: what the plant would stand at if the two weeks added nothing. Fastest in the first minute, flat at the last, so the law has no kink there. */
export function markStart(fullMetres: number, days: number): number {
  const first = markFirst(fullMetres);
  if (!(MARK.spurt > 0)) return first;
  const spurt = Math.min(first, MARK.spurtShare * (1 - first));
  const left = 1 - Math.min(1, (Math.max(0, days) * 1440) / MARK.spurt);
  return first + spurt * (1 - left * left);
}

/** The share of its full height it stands at on the day, 0 … 1. Continuous; it never falls. */
export function markShare(fullMetres: number, days: number): number {
  const start = markStart(fullMetres, days);
  return start + (1 - start) * markGrowth(days);
}

/** Its height on the day, metres. */
export function markHeight(fullMetres: number, days: number): number {
  return fullMetres * markShare(fullMetres, days);
}

/** Its stage in words' terms: 0 just planted (its first day), 1 taking root (under 4 days), 2 growing well (under 9.5), 3 nearly full grown (under MARK.days), 4 full grown. */
export function markStage(days: number): 0 | 1 | 2 | 3 | 4 {
  if (days < 1) return 0;
  if (days < 4) return 1;
  if (days < 9.5) return 2;
  if (days < MARK.days) return 3;
  return 4;
}

/**
 * The singular of every species that grows by itself (has a `where`), by its id: the worlds'
 * data names them in the plural only. Kept by hand beside the species files
 * (src/world/life/plants/worlds/): a new species with a `where` needs a line here.
 */
export const MARK_NAMES: Readonly<Record<string, string>> = {
  // The Moon.
  'moonshroom-elder': 'elder moonshroom',
  moonshroom: 'moonshroom',
  'glass-lily': 'glass lily',
  // Mars.
  'bottle-tree': 'bottle tree',
  'rust-thorn': 'rust thorn',
  // Mercury: one cactus, open on the night side and shut on the day side.
  'spike-cactus': 'spike cactus',
  'spike-cactus-shut': 'spike cactus',
  shutterbloom: 'shutterbloom',
  // Venus.
  'ember-tree': 'ember tree',
  'ember-shoot': 'ember shoot',
  'chimney-coral': 'chimney coral',
  // Earth.
  palm: 'palm',
  oak: 'oak',
  pine: 'pine',
  bush: 'bush',
  flower: 'flower',
  grass: 'tuft of grass',
  marram: 'tuft of marram',
  // Jupiter.
  'anvil-moss': 'cushion of anvil moss',
  // Saturn.
  'snowflake-tree': 'snowflake tree',
  'frost-fern': 'frost fern',
  'rime-tuft': 'rime tuft',
  // Uranus.
  'flat-pine': 'flat pine',
  'combed-frost': 'tuft of combed frost',
  // Neptune.
  'streamer-tree': 'streamer tree',
  'wind-grass': 'tuft of wind grass',
  // Pluto.
  'frost-puff': 'frost puff',
  'heart-moss': 'cushion of heart moss',
  // Ceres.
  'salt-lantern': 'salt lantern',
  'brine-moss': 'cushion of brine moss',
  // The black hole.
  'spiral-vine': 'spiral vine',
  'glass-reed': 'clump of glass reeds',
  // The Wheel.
  'wheel-grass': 'tuft of meadow grass',
  'wheel-bloom': 'ring bloom',
};

/** What one plant of a species is called: "ember tree". A species with no entry is a "plant". */
export function markName(species: string): string {
  return Object.prototype.hasOwnProperty.call(MARK_NAMES, species) ? MARK_NAMES[species] : 'plant';
}

/** "an ember tree", "a palm". */
export function withArticle(name: string): string {
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
}

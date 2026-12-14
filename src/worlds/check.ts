/**
 * A check of the world data against the rules the rest of the code leans on. Pure: it returns
 * the problems it finds, one line each, and an empty list when the data is sound. Run it in
 * debug builds at boot and in the layout script; it costs well under a millisecond.
 *
 * Besides each world's own data it holds what several features lean on together: a score
 * that a small speaker can play (contract/score.ts), the Grand Tour's dial on every landing
 * lane (contract/tour.ts), the grounds and the tables of the meteor showers
 * (contract/meteors.ts, the worlds' own showers.ts), the ring's numbers (contract/ring.ts) and
 * the outfit's counts (contract/outfit.ts).
 *
 * ONE IMPORT REACHES OUT OF src/worlds AND src/contract: `CRATER_REACH`, a plain number of
 * world/terrain/craters.ts, which the showers' contract must equal. That module imports the
 * roads, which import src/config.ts, which imports this file: a ring of imports. It holds
 * because nothing here or there reads the other while the modules load (this file only inside
 * `checkWorlds`; the roads only the Moon's places, which the worlds' table has loaded first).
 * Import nothing more from outside the two folders.
 *
 * DEBUG: none of its own; the game prints each line as "[zemanister] world data: …" on a dev
 * server and with ?debug=1 (core/game.ts).
 */
import { EDGE } from '../contract/edge';
import { WORLD_IDS, ZONE_IDS, type WorldId } from '../contract/ids';
import { FRESH, freshShape } from '../contract/meteors';
import { LIVERIES, OUTFIT, STOCK } from '../contract/outfit';
import { RING } from '../contract/ring';
import { checkScore } from '../contract/score';
import type { SkyBodyDef } from '../contract/sky';
import { FIELD, SPACE } from '../contract/space';
import { TOUR } from '../contract/tour';
import { WORMHOLE, wormholePoint } from '../contract/wormhole';
import type { PlatformWorldDef, WorldDef } from '../contract/world';
import { CRATER_REACH } from '../world/terrain/craters';
import { WORLDS, WORLD_LIST, worldAt, worldHalfExtent } from './index';
import { CENTERS, HOME_PLANET, LATTICE, MAX_COORDINATE, MAX_GROUND, SUN } from './layout';
import { SHOWERS as MERCURY_SHOWERS } from './mercury/showers';
import { SHOWERS as MOON_SHOWERS } from './moon/showers';
import { PALETTE } from './palette';
import { ROCKET_APRON, ROCKET_PAD_RADIUS } from './rocket';

/** Edge of one terrain cell on every field world, metres. */
const CELL = 1.71875;
/** What a 'wall' rim needs beyond the drivable radius, metres. */
const WALL_MARGIN = 60.5;
/**
 * A 'curve' rim (contract/edge.ts). The rover drives on level ground to `EDGE.reach` past the
 * radius, where it is carried round, and one found up to `EDGE.slack` further out is still
 * taken for driven there: the grid, which is the collider, must hold that much at every
 * bearing, and this much more, so that a rover out there has ground under all of it and a
 * few cells besides.
 */
const EDGE_SPARE = 6;
/**
 * And the ground must be DRAWN this far beyond where the rover is carried round. 22 m from
 * the rover its dome draws the ground 22 m down (`roverDrop`): behind the dome's own horizon
 * in any view the camera takes of the rover, so nothing further off shows. That holds on both
 * sides of the carry: the picture just before it and the picture just after it have ground
 * wherever they have a horizon.
 */
const EDGE_DRAWN = 22;
/** No two worlds' grounds may be nearer than this, metres. */
const MIN_GAP = 100;
/** The worlds that were finished before the rule of one landing place applied. */
const FOUNDING: readonly WorldId[] = ['moon', 'mars'];
/**
 * What hangs in a sky keeps this far from whatever else hangs there, edge to edge, and at
 * least this far from the sun's disc, degrees: nearer, two bodies read as one thing.
 */
const SKY_GAP = 6;
/** No body hangs smaller than this (angular radius, degrees): under it, it is a point. None is larger than the Earth over the Moon. */
const SKY_SMALLEST = 0.2;
/** The sun's glare where a look names none, degrees: the default of `sunGlare` (contract/sky.ts). */
const SUN_GLARE = 16;
/**
 * A world hung in another's sky is lit by that sky's sun, from where the sun stands there.
 * Fewer degrees than this from the sun it turns less than half a lit face to the visitor, and
 * beside the sun none: a black disc in an airless sky, next to nothing in a day sky.
 */
const LIT_FROM = 90;
const RAD = Math.PI / 180;

const distance = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * Is (x, z) on a deck of a world of decks? Its zone discs, its shapes and a square-ended strip
 * along each road. (The strips are tested along the control points; the terrain lays them
 * along the smoothed path, which differs by centimetres on the straight piers there are.)
 */
export function onDeck(world: PlatformWorldDef, x: number, z: number): boolean {
  for (const zone of world.zones) if (Math.hypot(x - zone.center[0], z - zone.center[1]) <= zone.radius) return true;
  for (const shape of world.shapes) {
    const d = Math.hypot(x - shape.center[0], z - shape.center[1]);
    if (shape.kind === 'disc' ? d <= shape.radius : d >= shape.inner && d <= shape.outer) return true;
  }
  for (const road of world.roads) {
    const points = road.closed ? [...road.points, road.points[0]] : road.points;
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, az] = points[i];
      const [bx, bz] = points[i + 1];
      const lengthSq = (bx - ax) * (bx - ax) + (bz - az) * (bz - az);
      if (lengthSq === 0) continue;
      const t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / lengthSq;
      if (t < 0 || t > 1) continue;
      if (Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t)) <= road.width / 2) return true;
    }
  }
  return false;
}

/** Every point of the disc of `radius` round (x, z) is on a deck (sampled on rings half a metre apart). */
function deckCovers(world: PlatformWorldDef, x: number, z: number, radius: number): boolean {
  for (let r = 0; r <= radius; r += 0.5) {
    const count = Math.max(1, Math.ceil((2 * Math.PI * r) / 0.5));
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      if (!onDeck(world, x + Math.cos(angle) * r, z + Math.sin(angle) * r)) return false;
    }
  }
  return true;
}

type SkyPoint = readonly [number, number, number];

/** The unit vector of a place in the sky: degrees clockwise from north (-Z), degrees above the horizon. As `skyDirection` in src/world/sky/shared.ts. */
function skyAt(bearing: number, elevation: number): SkyPoint {
  const flat = Math.cos(elevation * RAD);
  return [Math.sin(bearing * RAD) * flat, Math.sin(elevation * RAD), -Math.cos(bearing * RAD) * flat];
}

/** Degrees between two places in the sky. */
function skyAngle(a: SkyPoint, b: SkyPoint): number {
  return Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / RAD;
}

/** How far a body reaches from its middle, in its own radii: a giant's rings, a hole's disc and a lump's long axis go further than its `radius`. */
function bodyReach(body: SkyBodyDef): number {
  if (body.family === 'gas') return body.rings && body.rings.drawn !== false ? Math.max(1, body.rings.outer) : 1;
  if (body.family === 'hole') return Math.max(1, body.outer);
  if (body.family === 'lump') return Math.max(1, ...body.stretch);
  // A ring habitat's `radius` is that of its floor's circle: the band and its walls stand inside it but for a hair.
  if (body.family === 'wheel') return 1;
  return 1;
}

/**
 * The bodies of a world's own sky (`sky.bodies`): each of a sane size, wholly above the
 * horizon, clear of the sun and its glare and of every other body; and a world hung there is
 * another world, on the side of the sky where the sun lights the face it shows.
 */
function checkSky(world: WorldDef, fail: (text: string) => void): void {
  const sky = world.sky;
  const sun = skyAt(SUN.bearing, SUN.elevation);
  // A sky with no sun in it (no disc and no glare, as round the black hole) has no glare to stand clear of.
  const glare = sky.sunRadius > 0 || (sky.corona ?? 1) > 0 ? Math.max(SKY_GAP, sky.sunGlare ?? SUN_GLARE) : SKY_GAP;
  const hung: { name: string; at: SkyPoint; reach: number }[] = [];
  (sky.bodies ?? []).forEach((fixture, index) => {
    const body = typeof fixture.body === 'string' ? WORLDS[fixture.body].sky.space : fixture.body;
    const name = typeof fixture.body === 'string' ? `"${fixture.body}" in its sky` : `body ${index} of its sky`;
    if (fixture.body === world.id) fail('its sky hangs up the world itself');
    if (!(fixture.radius >= SKY_SMALLEST && fixture.radius <= HOME_PLANET.angularRadius)) {
      fail(`${name} has an angular radius of ${fixture.radius}, outside ${SKY_SMALLEST} … ${HOME_PLANET.angularRadius}`);
    }
    // Nothing is painted under the horizon (contract/sky.ts): the whole globe stands above it.
    if (!(fixture.elevation - fixture.radius >= 0 && fixture.elevation <= 90)) {
      fail(`${name} hangs ${fixture.elevation} degrees up with a radius of ${fixture.radius}: not wholly above the horizon`);
    }
    // The stars bend round the first hole among the bodies, and only failing one round the world's own centre.
    if (body.family === 'hole' && (sky.lensRadius ?? 0) > 0) fail(`${name} is a second hole: the stars of this sky bend round the world's own centre`);
    const at = skyAt(fixture.bearing, fixture.elevation);
    const reach = fixture.radius * bodyReach(body);
    const fromSun = skyAngle(at, sun);
    if (!(fromSun - sky.sunRadius - reach >= glare)) {
      fail(`${name} hangs ${(fromSun - sky.sunRadius - reach).toFixed(1)} degrees off the sun's disc, less than the ${glare} of its glare`);
    }
    // A hole is its own light. (A moon of the sky's own may hang where its sky likes: two of Jupiter's are on the sun's side.)
    if (typeof fixture.body === 'string' && body.family !== 'hole' && !(fromSun >= LIT_FROM)) {
      fail(`${name} hangs ${fromSun.toFixed(1)} degrees from the sun, nearer than ${LIT_FROM}: it shows less than half a lit face`);
    }
    for (const other of hung) {
      const gap = skyAngle(at, other.at) - reach - other.reach;
      if (!(gap >= SKY_GAP)) fail(`${name} and ${other.name} hang ${gap.toFixed(1)} degrees apart, less than ${SKY_GAP}`);
    }
    hung.push({ name, at, reach });
  });
}

function checkWorld(world: WorldDef, problems: string[]): void {
  const fail = (text: string): void => {
    problems.push(`${world.id}: ${text}`);
  };
  const center = world.center;
  const half = worldHalfExtent(world);

  if (center[0] !== CENTERS[world.id][0] || center[1] !== CENTERS[world.id][1]) fail('its centre is not the one in CENTERS');
  if (center[0] % LATTICE !== 0 || center[1] % LATTICE !== 0) fail('its centre is not on the lattice');
  if (half * 2 > MAX_GROUND) fail(`its ground is ${half * 2} m square, more than ${MAX_GROUND}`);
  if (Math.abs(center[0]) + half >= MAX_COORDINATE || Math.abs(center[1]) + half >= MAX_COORDINATE) fail(`it reaches past ${MAX_COORDINATE} m`);
  if (!(world.recallRadius > world.radius)) fail('its recall radius is not beyond its radius');
  if (world.gravity > -3.5 || world.gravity < -22) fail(`gravity ${world.gravity} is outside the proven range -3.5 … -22`);
  if (world.fallY > -20 || world.fallY < -35) fail(`fallY ${world.fallY} is outside -20 … -35`);

  if (world.surface === 'field') {
    if (world.cells % 48 !== 0) fail('cells is not a multiple of 48');
    if (Math.abs(world.size / world.cells - CELL) > 1e-9) fail(`its cell is ${world.size / world.cells} m, not ${CELL}`);
    // A carry round a curve world is counted in steps of two cells: the step must be the grid's.
    if (Math.abs(EDGE.lattice - 2 * CELL) > 1e-9) fail(`EDGE.lattice is ${EDGE.lattice} m, not two of the grid's cells of ${CELL}`);
    if (world.rimEnd > world.size / 2 + 1e-9) fail('rimEnd lies outside the grid');
    if (world.rim.kind === 'wall' && world.radius + WALL_MARGIN > world.size / 2 + 1e-9) fail('the grid is too small for its radius and a wall');
    if (world.rim.kind === 'curve') {
      // The grid is a square: its nearest edge to the centre is half its size away.
      const solid = world.radius + EDGE.reach + EDGE.slack + EDGE_SPARE;
      if (solid > world.size / 2 + 1e-9) fail(`the grid ends ${world.size / 2} m from the centre, short of the ${solid} m of ground it is driven round on`);
      const drawn = world.radius + EDGE.reach + EDGE_DRAWN;
      if (world.rimEnd < drawn - 1e-9) fail(`rimEnd is ${world.rimEnd}, short of the ${drawn} m the far side is drawn to`);
    }
    if (world.rim.kind === 'shore') {
      if (world.rim.coast + world.rim.wander >= world.radius) fail('the coast lies outside its radius');
      if (world.recallRadius + 20 > world.size / 2) fail('the grid is too small for its recall radius');
      if (world.rim.level >= 0) fail('the sea level is not below the zone discs');
    }
    for (const basin of world.basins) {
      if (!world.zones.some((zone) => distance(zone.center, basin.center) + basin.radius <= zone.radius)) fail(`basin "${basin.id}" is not inside a zone disc`);
    }
    if (world.rim.kind === 'shore') {
      // Every place stands on dry land, inside the top of the beach.
      const dry = world.rim.coast - world.rim.wander - world.rim.beachRun;
      for (const zone of world.zones) {
        if (distance(center, zone.center) + zone.radius > dry) fail(`the disc of "${zone.id}" reaches the beach (dry land ends at ${dry} m)`);
      }
    }
    for (const landform of world.landforms) {
      // The slopes each kind is limited to (see LandformDef). The moon and Mars are as built.
      if (landform.kind === 'volcano') {
        const flank = landform.height / (landform.radius - landform.craterRadius);
        const wall = landform.craterDepth / (landform.craterRadius - landform.floorRadius);
        if (flank > 0.35 + 1e-9) fail(`volcano "${landform.id}" has a flank of ${flank.toFixed(2)}, steeper than 0.35`);
        if (!(landform.floorRadius < landform.craterRadius) || wall > 0.5 + 1e-9) fail(`volcano "${landform.id}" has a crater wall of ${wall.toFixed(2)}, steeper than 0.5`);
      } else if (landform.kind === 'bowl') {
        const slope = landform.depth / (landform.radius - landform.floorRadius);
        if (!(landform.floorRadius < landform.radius) || slope > 0.3 + 1e-9) fail(`bowl "${landform.id}" has a slope of ${slope.toFixed(2)}, steeper than 0.3`);
      } else if (landform.kind === 'mesa') {
        const ramp = landform.height / landform.ramp.length;
        if (ramp > 0.35) fail(`the ramp of mesa "${landform.id}" has a slope of ${ramp.toFixed(2)}, steeper than 0.35`);
      } else if (landform.kind === 'scarp') {
        for (const ramp of landform.ramps) {
          if (landform.height / ramp.length > 0.35) fail(`a ramp of scarp "${landform.id}" is too short to climb`);
        }
      } else if (landform.kind === 'plain') {
        if (landform.outline.length < 3) fail(`plain "${landform.id}" has no outline`);
      }
      const tint = 'tint' in landform ? landform.tint : undefined;
      if (tint && !(world.paint.tints && tint in world.paint.tints) && !(tint in world.ground)) fail(`landform "${landform.id}" paints with "${tint}", which is neither in paint.tints nor in the palette`);
      if (landform.kind === 'channel' && landform.glow && !world.paint.glow) fail(`channel "${landform.id}" glows but paint.glow is not set`);
    }
    // A ground that meteors dig (contract/meteors.ts): how many of its fresh bowls are kept between visits (0: none, they last for the visit), and room to dig them in.
    if (world.craters.fresh) {
      const keep = world.craters.fresh.keep;
      if (!(Number.isInteger(keep) && keep >= 0 && keep <= 24)) fail('craters.fresh.keep is not a whole number from 0 to 24');
      if (!(world.radius - FRESH.edge >= 60)) fail('too small a ground to dig fresh craters in');
    }
  } else if (world.surface === 'platforms') {
    if (world.recall !== 'last-safe') fail('a world of decks must recall the rover to where it last stood safely');
    for (const shape of world.shapes) {
      const reach = distance(center, shape.center) + (shape.kind === 'disc' ? shape.radius : shape.outer);
      if (reach > world.radius) fail(`deck "${shape.id}" reaches ${reach.toFixed(1)} m, past the radius`);
      if (Math.abs(shape.y ?? 0) > 20) fail(`deck "${shape.id}" is more than 20 m from y = 0`);
      if (shape.kind === 'ring' && !(shape.inner < shape.outer)) fail(`ring "${shape.id}" has no width`);
    }
  }

  const founding = FOUNDING.includes(world.id);
  if (!founding && (world.zones.length !== 1 || world.zones[0].kind !== 'port')) fail('it must have exactly one zone, of kind "port"');
  for (const zone of world.zones) {
    if (zone.world !== world.id) fail(`zone "${zone.id}" names another world`);
    if (distance(center, zone.center) + zone.radius > world.radius) fail(`the disc of "${zone.id}" is not inside the radius`);
    if (distance([zone.spawn.x, zone.spawn.z], zone.center) > zone.radius) fail(`the spawn of "${zone.id}" is off its disc`);
    if (worldAt(zone.center[0], zone.center[1]) !== world) fail(`"${zone.id}" lies nearer another world's centre`);
    if (!founding && (zone.radius < 26 || zone.radius > 34)) fail(`the radius of "${zone.id}" is outside 26 … 34`);
  }
  const home = world.zones.find((zone) => zone.id === world.home);
  const port = world.zones.find((zone) => zone.id === world.port);
  if (!home) fail('its home is not one of its zones');
  if (!port) fail('its port is not one of its zones');
  else {
    if (port.kind !== 'port') fail('its port is not of kind "port"');
    const pad: readonly [number, number] = [world.pad.x, world.pad.z];
    const room = port.radius - distance(pad, port.center);
    if (room < ROCKET_PAD_RADIUS) fail('the pad is not inside the port disc with its own radius to spare');
    // On a world of decks the decks together must carry the whole apron (tested point by point).
    if (world.surface === 'platforms' && !deckCovers(world, world.pad.x, world.pad.z, ROCKET_APRON)) fail(`the decks are not solid for ${ROCKET_APRON} m round the pad`);
    // The lander's ramp and the Mars ship's lift come down to the south: the spawn stands due south of the pad, clear of it, and faces north.
    if (!(port.spawn.z >= world.pad.z + ROCKET_PAD_RADIUS + 6)) fail('the port spawn is not at least 16 m south of the pad');
    // The launch plate of a rover that flies itself lies on the lane between the two (contract/space.ts): a rover put on the spawn must not stand on it.
    if (!(port.spawn.z >= world.pad.z + SPACE.plate.z + SPACE.plate.radius + 1.8)) fail('the port spawn is not clear of the launch plate (20 m south of the pad)');
    // A rover that lifts off from the plate is inside the funnel that keeps it over its world from the first metre.
    if (Math.hypot(world.pad.x - world.center[0], world.pad.z + SPACE.plate.z - world.center[1]) > SPACE.funnel.wide * world.radius - 2) fail('the launch plate is outside the funnel a flying rover is kept in');
    if (!founding && (port.spawn.heading !== 0 || port.spawn.x !== world.pad.x)) fail('the port spawn is not due south of the pad, facing north');
    // The Grand Tour's ring is centred `lead` metres up the lane from the port's spawn (TOUR.dial.ahead, or the world's own
    // where its lane has something of its own there: core/tour/route.ts `tourMark` reckons the same point): all of it is on
    // the port's level disc, clear of the launch plate, and where a rover that flies itself can come down on it.
    const lead = TOUR.dial.aheadAt[world.id] ?? TOUR.dial.ahead;
    const ahead = Math.hypot(pad[0] - port.spawn.x, pad[1] - port.spawn.z) || 1;
    const dial: readonly [number, number] = [port.spawn.x + ((pad[0] - port.spawn.x) / ahead) * lead, port.spawn.z + ((pad[1] - port.spawn.z) / ahead) * lead];
    if (distance(dial, port.center) + TOUR.dial.touch > port.radius - 1) fail('the Grand Tour dial by the port spawn does not lie on the port disc');
    if (port.spawn.z - lead - TOUR.dial.radius - 0.5 < world.pad.z + SPACE.plate.z + SPACE.plate.radius) fail('the Grand Tour dial reaches the launch plate');
    if (distance(dial, world.center) - TOUR.dial.touch + 2 > SPACE.funnel.wide * world.radius) fail('a rover that flies itself cannot come down on the Grand Tour dial');
  }
  // Every world staged in open space lies under the band a rover flies in: any of them can be come down on, none can be flown into.
  if (FIELD[world.id].top > SPACE.floor - 40) fail('a staged globe reaches into the band a rover flies in');
  if (world.surface === 'platforms') {
    for (const zone of world.zones) {
      if (!onDeck(world, zone.spawn.x, zone.spawn.z)) fail(`the spawn of "${zone.id}" stands on no deck`);
    }
    // A bridge with a loose end is a fall: every road starts and ends on some other deck.
    for (const road of world.roads) {
      const others: PlatformWorldDef = { ...world, roads: world.roads.filter((other) => other !== road) };
      for (const end of [road.points[0], road.points[road.points.length - 1]]) {
        if (!road.closed && !onDeck(others, end[0], end[1])) fail(`road "${road.id}" ends on no other deck`);
      }
    }
  }

  const roadIds = new Set<string>();
  for (const road of world.roads) {
    if (roadIds.has(road.id)) fail(`two roads are called "${road.id}"`);
    roadIds.add(road.id);
    if (road.points.length < (road.closed ? 3 : 2)) fail(`road "${road.id}" has too few points`);
    for (const point of road.points) {
      if (distance(center, point) > world.radius) fail(`road "${road.id}" leaves the radius`);
    }
  }
  for (const activity of world.activities) {
    if (!world.zones.some((zone) => zone.id === activity.zone)) fail(`activity "${activity.id}" belongs to a zone of another world`);
    if (activity.ghost && !(Number.isInteger(activity.ghost.course) && activity.ghost.course >= 1)) fail(`the ghost of activity "${activity.id}" has a course stamp that is not a whole number of at least 1`);
  }

  const settlement = world.life.settlement;
  if (settlement) {
    if (distance(center, settlement.center) + settlement.radius > world.radius) fail('the settlement is not inside the radius');
    for (const zone of world.zones) {
      if (distance(zone.center, settlement.center) < zone.radius + settlement.radius) fail(`the settlement overlaps the disc of "${zone.id}"`);
    }
    if (world.surface === 'platforms') {
      for (let i = 0; i < 32; i++) {
        const angle = (i / 32) * Math.PI * 2;
        if (!onDeck(world, settlement.center[0] + Math.cos(angle) * settlement.radius, settlement.center[1] + Math.sin(angle) * settlement.radius)) {
          fail('the settlement does not stand wholly on a deck');
          break;
        }
      }
    }
  }

  const chord = world.sound.bed.pad.chord;
  if (chord.some((degree) => !Number.isInteger(degree))) fail('its chord has a degree that is not a whole number');
  for (let i = 1; i < chord.length; i++) {
    if (chord[i] < 10 && chord[i] - chord[i - 1] === 1) fail('its chord has two neighbouring degrees below degree 10');
  }
  // The score under the bed (contract/score.ts), against the bed's own low notes: its chord, root first, then its sub.
  const low = [...chord, world.sound.bed.pad.sub ?? chord[0] - 5];
  for (const problem of checkScore(world.sound.score, low, world.zones.map((zone) => zone.id), world.activities.map((activity) => activity.id))) fail(`its score: ${problem}`);
  if (typeof world.sky.horizon === 'string' && world.sky.horizon.toLowerCase() !== world.ground.horizon.toLowerCase()) {
    fail('the horizon of its sky is not the horizon of its ground');
  }
  checkSky(world, fail);
}

/** Every problem in the world data, one line each. Empty: sound. */
export function checkWorlds(): string[] {
  const problems: string[] = [];

  for (const id of WORLD_IDS) {
    if (WORLDS[id].id !== id) problems.push(`${id}: its def carries the id "${WORLDS[id].id}"`);
  }
  if (WORLD_LIST.length !== WORLD_IDS.length) problems.push('WORLD_LIST does not hold every world');

  for (const world of WORLD_LIST) checkWorld(world, problems);

  // No two worlds' grounds within 100 m of each other (as axis-aligned squares).
  for (let i = 0; i < WORLD_LIST.length; i++) {
    for (let j = i + 1; j < WORLD_LIST.length; j++) {
      const a = WORLD_LIST[i];
      const b = WORLD_LIST[j];
      const reach = worldHalfExtent(a) + worldHalfExtent(b);
      const gap = Math.max(Math.abs(a.center[0] - b.center[0]) - reach, Math.abs(a.center[1] - b.center[1]) - reach);
      if (gap < MIN_GAP) problems.push(`${a.id} and ${b.id}: their grounds are ${gap.toFixed(1)} m apart, less than ${MIN_GAP}`);
    }
  }

  // Ids are global: zones, activities, roads, landforms and basins, decks, seeds.
  const seen = (kind: string): ((id: string, world: WorldId) => void) => {
    const owners = new Map<string, WorldId>();
    return (id, world) => {
      const owner = owners.get(id);
      if (owner) problems.push(`${kind} "${id}" is declared on ${owner} and on ${world}`);
      owners.set(id, world);
    };
  };
  const zone = seen('zone');
  const activity = seen('activity');
  const landform = seen('landform');
  const road = seen('road');
  const deck = seen('deck');
  const seed = seen('seed');
  const zoneIds = new Set<string>();
  for (const world of WORLD_LIST) {
    seed(String(world.seed), world.id);
    for (const def of world.zones) {
      zone(def.id, world.id);
      zoneIds.add(def.id);
    }
    for (const def of world.activities) activity(def.id, world.id);
    for (const def of world.roads) road(def.id, world.id);
    if (world.surface === 'field') {
      for (const def of world.landforms) landform(def.id, world.id);
      for (const def of world.basins) landform(def.id, world.id);
    } else if (world.surface === 'platforms') {
      for (const def of world.shapes) deck(def.id, world.id);
    }
  }
  for (const id of ZONE_IDS) {
    if (!zoneIds.has(id)) problems.push(`zone "${id}" is in ZONE_IDS and on no world`);
  }
  if (zoneIds.size !== ZONE_IDS.length) problems.push('a world declares a zone that is not in ZONE_IDS');

  // The wormhole (contract/wormhole.ts), each end: its lip is a deck of its world, a rover is taken while it still stands
  // on it, one that comes out stands on a deck clear of the ship's apron, the amber line is on a deck, its far side
  // leads back, and its throat hangs in its own world's cell, clear of every deck.
  for (const end of Object.values(WORMHOLE.ends)) {
    const world = WORLDS[end.world];
    const wrong = (text: string): void => {
      problems.push(`wormhole at ${end.world}: ${text}`);
    };
    if (world.surface !== 'platforms') {
      wrong('it is not a world of decks');
      continue;
    }
    const at = (r: number): [number, number] => wormholePoint(world.center, end.bearing, r);
    // The rover's centre rides about 0.9 m up.
    const taken = at(end.mouth.r - Math.sqrt(end.capture ** 2 - (end.mouth.y - 0.9) ** 2));
    const out = at(end.out.r);
    const amber = at(end.amber);
    const hang: [number, number] = [world.center[0] + end.throat.dx, world.center[1] + end.throat.dz];
    const far = Object.values(WORMHOLE.ends).find((other) => other.world === end.to);
    if (!far || far.to !== end.world) wrong('its far side does not lead back');
    if (!world.shapes.some((shape) => shape.id === end.lip.id)) wrong(`there is no deck "${end.lip.id}"`);
    if (!onDeck(world, taken[0], taken[1])) wrong('the point a rover is taken at is on no deck');
    if (!onDeck(world, out[0], out[1])) wrong('a rover would come out on no deck');
    if (!onDeck(world, amber[0], amber[1])) wrong('the amber line is on no deck');
    if (!(end.out.r < end.amber && end.amber < end.mouth.r - end.capture)) wrong('out, amber line and capture are not in that order');
    if (distance(out, [world.pad.x, world.pad.z]) < ROCKET_APRON) wrong("a rover would come out on the ship's apron");
    if (worldAt(hang[0] + Math.sign(end.throat.dx) * end.throat.shell, hang[1]) !== world) wrong("the throat reaches into another world's cell");
    if (distance(world.center, hang) - end.throat.shell < world.radius + 20) wrong('the throat hangs within 20 m of the decks');
  }
  // The rover's stock paint is the palette's own three (the contract keeps them as literals), and it is the home world's.
  if (STOCK.hull !== PALETTE.hull || STOCK.shade !== PALETTE.hullShade || STOCK.accent !== PALETTE.accent) problems.push("outfit: STOCK is not the palette's hull, hullShade and accent");
  if (LIVERIES.moon !== STOCK) problems.push('outfit: the home world does not wear the stock paint');
  // The pennant has a span and the ring a light for every world, and the lights are earned with the last stamp (the contract keeps the three as literals).
  const worldCount: number = WORLD_IDS.length;
  if (OUTFIT.lights.count !== worldCount || OUTFIT.pennant.spans !== worldCount || OUTFIT.lightsAt !== worldCount) problems.push('outfit: the lights and the pennant do not count the worlds');
  // A paint stands off the world that awards it (contract/outfit.ts): the newest stamp repaints the rover on arrival.
  {
    const channel = (hex: string, from: number): number => parseInt(hex.slice(from, from + 2), 16) / 255;
    const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = (hex: string): number => 0.2126 * linear(channel(hex, 1)) + 0.7152 * linear(channel(hex, 3)) + 0.0722 * linear(channel(hex, 5));
    const apart = (a: string, b: string): number => Math.hypot(channel(a, 1) - channel(b, 1), channel(a, 3) - channel(b, 3), channel(a, 5) - channel(b, 5));
    const standsOff = (a: string, b: string): boolean => {
      const la = luminance(a);
      const lb = luminance(b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05) >= 2 || apart(a, b) >= 0.45;
    };
    for (const world of WORLD_LIST) {
      const livery = LIVERIES[world.id];
      if (livery === STOCK) continue;
      for (const tone of [world.ground.ground, world.ground.groundDark, world.ground.groundLight]) {
        if (!standsOff(livery.hull, tone)) problems.push(`outfit: the hull of ${world.id}'s paint (${livery.hull}) does not stand off its ground (${tone})`);
        if (livery.hull.toLowerCase() === tone.toLowerCase() || livery.accent.toLowerCase() === tone.toLowerCase()) problems.push(`outfit: ${world.id}'s paint uses a ground colour of its own world (${tone}) for its hull or accent`);
      }
    }
  }

  // The meteor showers (contract/meteors.ts; each world's table is its own showers.ts): the contract's reach is the seeded
  // craters' own, and each table falls on a ground that is dug and ends in a curve or a wall, never in the first minute of
  // an arrival, with bowls the ground's own craters allow and the store keeps.
  if ((FRESH.reach as number) !== CRATER_REACH) problems.push('meteors: FRESH.reach is not CRATER_REACH');
  for (const shower of [MOON_SHOWERS, MERCURY_SHOWERS]) {
    const world = WORLDS[shower.world];
    const wrong = (text: string): void => {
      problems.push(`meteors on ${shower.world}: ${text}`);
    };
    if (world.surface !== 'field' || !world.craters.fresh || (world.rim.kind !== 'curve' && world.rim.kind !== 'wall')) {
      wrong('its ground is not a field with craters.fresh that ends in a curve or a wall');
      continue;
    }
    if (!(shower.first[0] >= 60)) wrong('a shower could come in the first minute of an arrival');
    if (!(shower.every[0] >= shower.first[0])) wrong('a shower could follow another sooner than the first follows an arrival');
    if (!(Number.isInteger(shower.big) && shower.big >= 1 && shower.big <= 4)) wrong('big is not a whole number from 1 to 4');
    if (!(Number.isInteger(shower.small) && shower.small >= 0 && shower.small <= 8)) wrong('small is not a whole number from 0 to 8');
    if (!(shower.dig >= shower.big)) wrong('a visit may dig fewer craters than one shower has big rocks');
    for (const radius of shower.radius) {
      const least = world.craters.minRadius * 0.9;
      if (!(radius >= least && radius <= FRESH.radius[1])) wrong(`a crater of radius ${radius} m is outside ${least} … ${FRESH.radius[1]}`);
      const shape = freshShape(radius, 0.5, 0.5);
      if (!(shape.depth >= FRESH.depth[0] && shape.depth <= FRESH.depth[1] && shape.rim >= FRESH.rim[0] && shape.rim <= FRESH.rim[1])) wrong(`a crater of radius ${radius} m has a depth or a lip the store would drop`);
    }
  }

  // The ring (contract/ring.ts): its numbers agree with each other and with the ground's step, the strip with its
  // margins lies inside the recall radius and the cell, the port and the pad's apron lie between the walls and clear
  // of both ends, the sky turns as fast as the land, and no fog can reach a flat depth the far sheet may have.
  {
    const world = WORLDS[RING.world];
    const wrong = (text: string): void => {
      problems.push(`ring: ${text}`);
    };
    if (world.surface !== 'custom') wrong(`${world.id} does not provide its own ground`);
    if (RING.lattice !== EDGE.lattice) wrong('its step is not EDGE.lattice');
    if (Math.abs(RING.steps * RING.lattice - RING.length) > 1e-9) wrong('its length is not a whole number of steps');
    if (Math.abs(RING.radius * 2 * Math.PI - RING.length) > 1e-9) wrong('its radius is not its length over two pi');
    if (Math.abs(RING.spin * RING.spin * RING.radius + world.gravity) > 0.01) wrong(`gravity ${world.gravity} is not the spin's ${(RING.spin ** 2 * RING.radius).toFixed(2)}`);
    if (Math.abs((world.sky.turn ?? 0) + RING.spin) > 1e-9) wrong('its sky does not turn against its spin');
    // A vertex of the other sheet is drawn beside the rover and stands one length away: a flat depth reaches the length and the lens's reach.
    if (!(world.sky.fogNear > RING.length + 60)) wrong(`its fog starts at ${world.sky.fogNear} m, inside a flat depth the far sheet can have (${RING.length} m and the lens's reach)`);
    const end = RING.length / 2;
    if (Math.hypot(RING.width / 2, end + RING.margin) > world.recallRadius) wrong('the strip and its margins reach past the recall radius');
    if (Math.hypot(RING.width / 2, end + RING.hold + RING.slack) > world.radius) wrong('a rover in the hold would be past the radius');
    if (end + RING.margin >= LATTICE / 2) wrong("the strip reaches into another world's cell");
    for (const zone of world.zones) {
      if (Math.abs(zone.center[0] - world.center[0]) + zone.radius > RING.width / 2) wrong(`the disc of "${zone.id}" reaches a wall`);
      if (Math.abs(zone.center[1] - world.center[1]) + zone.radius > end - RING.clear) wrong(`the disc of "${zone.id}" reaches an end`);
    }
    if (Math.abs(world.pad.x - world.center[0]) + ROCKET_APRON > RING.width / 2) wrong('the apron reaches a wall');
    for (const road of world.roads) {
      for (const [x, z] of road.points) {
        if (Math.abs(x - world.center[0]) > RING.width / 2 || Math.abs(z - world.center[1]) > end) wrong(`road "${road.id}" leaves the strip`);
      }
    }
    if (!(RING.draught < RING.wall)) wrong('the band a flying rover is kept in begins above the walls');
    if (!(RING.stand > RING.clear && RING.margin > RING.stand)) wrong('the margins do not cover what the lens trails over');
  }

  return problems;
}

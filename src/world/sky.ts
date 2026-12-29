/**
 * Sky, lighting, fog and tone mapping, as a "look" that can be switched and cross-faded.
 *
 * Every world's look is data (`WORLDS[id].sky`): the moon's near-black violet dusk full of
 * stars with the Earth hanging in the north, the dusty butterscotch day of Mars, an amber
 * overcast, a blue day with fat clouds, black space over a ring. 'space', for the flights
 * between them, is the space near whichever world is at the other end of the blend: black,
 * stars all the way round, that world's sun.
 *
 * The sun stands in the same place in every look (a dozen modules aim things at it). A look
 * only ever changes uniforms and the properties of the lights and the fog that are already
 * there, so switching or blending never makes three rebuild a shader; and what a world's sky
 * needs that is not compiled yet (a ringed giant, a black hole, a ring habitat) is compiled
 * ahead of time by `prepare`, not when it first shows.
 *
 * Over a rover driven out past the edge of a world that ends in its own curve the whole sky
 * comes down to meet the bent ground (`SKY_SINK` in sky/shared.ts) and the sun's shadows fade
 * (sky/lighting.ts), both by the bend's weight. The sky itself is the same over both sides of
 * the carry round such a world; the one thing up here that hangs at a place in the world, the
 * dust in the air, is carried with the camera ('rover:shift').
 *
 * The satellite train (sky/train.ts) is the sky's too: its passes over the ground of the two
 * worlds that have one and the one point of the ship that waits above the home world run by
 * themselves, told only which looks are on show; its ring round a globe seen from space is
 * asked for through `ctx.sky.train`.
 *
 * THE TURN. Over a world that spins (a look with a `turn`, radians a second: the ring habitat,
 * src/contract/ring.ts) the whole sky wheels about the world's east-west axis: stars, star
 * band, the bodies of the sky, the sun's disc and its glare as one (`SKY_TURN` in
 * sky/shared.ts; the lights hold still). The rate is the look's, blended like any number, and
 * space has none; the angle is kept here and wrapped to half a turn either way.
 *  - On the ground the angle goes on at the look's rate.
 *  - A TRIP BEGINS ('flight:trip', active): the angle reached is held and RUNS DOWN to nothing,
 *    evenly, over RUN_DOWN seconds, by the short way: half a turn in twelve seconds is 15
 *    degrees a second at most, where the look's own blend (under four seconds of a climb)
 *    would have unwound the sky by up to half a turn in that time. It then stands, for as long
 *    as the look still turns and while the trip has not yet stood in open space: a ship's
 *    countdown that outlasts it sits under a still sky.
 *  - It COMES UP WITH THE LOOK ON ARRIVAL, from an angle of 0: once it has stood under a look
 *    with no turn (open space), the next look that turns winds it up at its own blended rate.
 *    A rover that flies itself can climb back out of that blend (Rise held on the way down, or
 *    a climb let fall and taken up again): it takes the angle wound up there into open space,
 *    where it runs down from where it stands at the same pace, 15 degrees a second. A run-down
 *    that is not yet out when such a rover is back under the blend (that one, or the trip's
 *    own if it reached open space that soon) finishes there, and the sky then comes up from 0
 *    with the look, as on any arrival.
 *  - A trip that ends under a sky that turns (called off on the plate, ended where it began)
 *    goes on turning from the angle it stands at. One that ends elsewhere while the angle is
 *    still running down was ended by a placement (a quick trip from the map, a reset, a flight
 *    skipped by a script: nothing flown reaches another world's ground that soon), and the
 *    angle goes with that cut: no other world's sky is seen turned. Nothing jumps but under a
 *    cut of looks (a quick trip off such a world), which is a cut anyway.
 * WHAT TURNS: everything that hangs in the sky, the globes a trip has hung (`addBody`) and the
 * train's ring round one as much as the sky's own bodies, so that a globe put on the spot of
 * one of the sky's bodies is on it while the two change places. So for the seconds a sky is
 * still running down in open space, the worlds ahead are seen that much off their places and
 * settle onto them with the stars. WHAT DOES NOT: the ring habitat's own body (bodies/wheel.ts):
 * it is the thing that turns, and it is handed over exactly where its land was.
 * While the sky is turned nothing up here is culled by the view (the bodies and the train's
 * string stand where the sky stands and are seen turned), and what must meet the sky from the
 * scene is turned back first (the centre the stars bend round, where a shooting star starts).
 * With reduced motion the sky stands still, the sun where the light says it is.
 *
 * DEBUG (`window.__zemanister.systems.sky.debug`): `nebula` tracks the cache width, ray steps,
 * total bakes and the strength in the current look. `train`, the train's own (what is on show,
 * how many points shine, how far through; see sky/train.ts); `fixtures()`, what hangs in the
 * sky on show as its data hangs it (a new list at every call; under a sky that turns each is
 * SEEN turned by `turn.angle` about the east-west axis); `turn`, read live: `angle` (radians
 * applied, within half a turn either way: a reader that follows it unwraps it), `rate`
 * (radians a second in force: the look's, 0 while held or run down), `leaving` (a trip has
 * it held or running down) and `left` (seconds of the run-down to go). The same angle and
 * rate are on `SKY_TURN` (sky/shared.ts) for a world's own debug.
 */
import * as THREE from 'three';
import { CONFIG, HOME_WORLD, WORLDS } from '../config';
import { SUNK } from '../contract/space';
import { edge } from '../core/edge';
import { GLOW, GRADE } from '../render/bloom';
import { compileAsDrawn } from '../render/prewarm';
import { SOLAR_COVER, SUN_IMAGE } from '../render/screen';
import { installToneMapping } from '../render/tonemap';
import type { GameContext, QualitySettings, SkyLookId, SkySystem, WorldId } from '../types';
import { createSkyBodies, type SkyFixtureInfo } from './sky/bodies';
import { STORM_COVER } from './sky/cloudCache';
import { createClouds } from './sky/clouds';
import { createDome, type SkyDome } from './sky/dome';
import { createEclipse } from './sky/eclipse';
import { createDustMotes, createLightning, createMeteors } from './sky/extras';
import { createLighting } from './sky/lighting';
import { cloneLook, lookOf, mixLook, spaceNear, type SkyLook } from './sky/looks';
import { SKY_TURN, SUN_DIRECTION, createRandom, sinkSky, turnSky, unturnSky } from './sky/shared';
import { createStars } from './sky/stars';
import { createTrain, type TrainDebug } from './sky/train';

export { lookOf, spaceNear, type SkyLook } from './sky/looks';

/** How long a flash lasts when its caller does not say, seconds. */
const FLASH_SECONDS = 0.35;
/** Seconds the sky's turn takes to run down once a trip begins (THE TURN): half a turn in this is 15 degrees a second, the pace an angle taken back out into open space runs down at too. Reckoned, not driven. */
const RUN_DOWN = 12;

/** What a script reads of the sky (see DEBUG above). */
export interface SkyDebug {
  readonly eclipse: ReturnType<typeof createEclipse>['debug'];
  readonly nebula: SkyDome['nebula'];
  readonly atmosphere: SkyDome['atmosphere']['debug'];
  readonly clouds: ReturnType<typeof createClouds>['debug'];
  readonly grade: { readonly gain: number; readonly contrast: number; readonly saturation: number; readonly temperature: number };
  readonly lighting: ReturnType<typeof createLighting>['debug'];
  readonly train: TrainDebug;
  fixtures(): SkyFixtureInfo[];
  readonly turn: { readonly angle: number; readonly rate: number; readonly leaving: boolean; readonly left: number };
}

export function createSky(ctx: GameContext): SkySystem & { readonly debug: SkyDebug } {
  const { scene, renderer, camera, events, quality } = ctx;

  installToneMapping(renderer);
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // Never visible behind the dome; only there so a failed sky shader leaves a plain sky instead of a void.
  const previousBackground = scene.background;
  const background = new THREE.Color();
  scene.background = background;

  const lighting = createLighting(ctx);
  const bodies = createSkyBodies();
  const clouds = createClouds(bodies.clearings, renderer);
  const stars = createStars(bodies.covers);
  const dome = createDome(renderer, stars.lens);
  const eclipse = createEclipse(SUN_DIRECTION, ctx.reducedMotion);
  const meteors = createMeteors();
  const motes = createDustMotes();
  const lightning = createLightning();
  // The satellite train: its string goes out behind the same two discs as the stars, and the
  // ship that waits above the home world is the stars' one spare vertex.
  const train = createTrain(ctx, stars, bodies.covers);

  const sky = new THREE.Group();
  sky.name = 'sky';
  sky.add(dome.mesh, stars.points, stars.under, train.points, bodies.group, clouds.mesh, meteors.mesh, motes.points);

  // A body in the sky costs a draw call only while it can be in the picture, and so does the
  // train's string. Asked as the dome is drawn, which is every frame, paused or not: a camera
  // turned in photo mode is followed as well as one that drives. What is found holds from the
  // next frame on, which is what the margin is for (a view cannot turn that far in a frame).
  const VIEW_MARGIN = THREE.MathUtils.degToRad(12);
  const lookingAt = new THREE.Vector3();
  dome.mesh.onBeforeRender = (_renderer, _scene, viewer) => {
    if (viewer !== camera) return;
    dome.projectSun(camera);
    camera.getWorldDirection(lookingAt);
    const halfAngle = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * Math.hypot(1, camera.aspect)) + VIEW_MARGIN;
    // While the sky is turned (THE TURN) what hangs in it is seen elsewhere than it stands: nothing is left out then.
    const cone = SKY_TURN.value.y !== 0 ? Math.PI : halfAngle;
    bodies.cull(lookingAt, cone);
    train.cull(lookingAt, cone);
  };
  scene.add(sky);

  // The look on show: one of the table's, or a blend of two written into this scratch copy.
  const look = cloneLook(lookOf(HOME_WORLD));
  const overcast = cloneLook(look);
  function applyEclipse() {
    const cover = eclipse.apply(look.sunRadius, look.sphere);
    dome.setEclipse(eclipse.disc, eclipse.fade);
    if (cover === SOLAR_COVER.value) return;
    SOLAR_COVER.value = cover;
    lighting.setEclipse();
  }
  // Keep the world's look intact so the front can ease out without accumulating tint.
  function setWeather(strength: number, haze: THREE.Color) {
    if (ctx.worlds.travelling) return;
    const amount = THREE.MathUtils.clamp(strength, 0, 1);
    const sky = mixLook(look, look, 0, overcast);
    sky.mid.lerp(haze, amount);
    sky.top.lerp(haze, amount).multiplyScalar(1 - amount * 0.68);
    sky.horizon.lerp(haze, amount);
    sky.rimAmount *= 1 - amount;
    sky.warmth *= 1 - amount;
    sky.stars *= 1 - amount;
    sky.sunCore.lerp(haze, amount);
    sky.corona *= 1 - amount;
    sky.sunIntensity *= 1 - 0.62 * amount;
    sky.shadow *= 1 - 0.75 * amount;
    sky.fillSky.lerp(haze, 0.4 * amount);
    sky.fog.lerp(haze, amount);
    sky.fogNear *= 1 - amount * 0.9;
    sky.fogFar *= 1 - amount * 0.72;
    if (sky.cloudCover > 0) {
      sky.cloudCover += (STORM_COVER - sky.cloudCover) * amount;
      sky.cloudShade.lerp(haze, amount).multiplyScalar(1 - 0.6 * amount);
      sky.cloudLit.lerp(haze, amount * 0.85);
    }
    dome.atmosphere.setWeather(amount);
    dome.apply(sky);
    clouds.apply(sky, !ctx.reducedMotion, look.cloudCover);
    lighting.apply(sky);
  }
  /** The world whose centre the stars bend round, where a look asks for that and no hole hangs in the sky. */
  let lensWorld: WorldId = HOME_WORLD;

  // 'space' is the space near the world at the other end of the blend; alone, near the world the rover is on.
  const worldOf = (id: SkyLookId, other: SkyLookId): WorldId => (id !== 'space' ? id : other !== 'space' ? other : ctx.worlds.current.id);

  const setLook = (from: SkyLookId, to: SkyLookId = from, t = 1): void => {
    const blend = Number.isFinite(t) ? t : 1;
    const fromWorld = worldOf(from, to);
    const toWorld = worldOf(to, from);
    const fromLook = from === 'space' ? spaceNear(fromWorld) : lookOf(fromWorld);
    const toLook = to === 'space' ? spaceNear(toWorld) : lookOf(toWorld);
    mixLook(fromLook, toLook, blend, look);
    applyEclipse();
    background.copy(look.top);
    dome.atmosphere.setLook(from, to, blend);
    dome.apply(look);
    clouds.apply(look, !ctx.reducedMotion);
    // A sky with no sun in it at all (no disc and no glare) has nothing for the stars to go out in.
    const sunShows = THREE.MathUtils.clamp(look.sunRadius / 0.1 + look.corona, 0, 1);
    stars.setLook(look.stars, look.starFade, look.sphere, look.sunGlare * sunShows, look.starCut);
    bodies.setLook(look.bodies, look.horizon);
    // Each world's own bodies show as far as its look is in the blend; space has none.
    bodies.setFixtures(from === 'space' ? null : fromWorld, to === 'space' ? null : toWorld, THREE.MathUtils.clamp(blend, 0, 1));
    // What crosses a world's sky (a pass of the train, the ship that waits) belongs to that
    // look as its bodies do; the train's ring round a globe shows as far as the globe does.
    train.setSky(from === 'space' ? null : fromWorld, to === 'space' ? null : toWorld, THREE.MathUtils.clamp(blend, 0, 1), look.bodies);
    lighting.apply(look);
    motes.setLook(look.moteColor, look.motes, look.moteDrift);
    meteors.setActive(look.meteors);
    lightning.setActive(look.lightning && !ctx.reducedMotion);
    GLOW.threshold = look.bloomThreshold;
    GLOW.strength = look.bloomStrength;
    GRADE.set(2 ** look.exposure, look.contrast, look.saturation, look.temperature);
    lensWorld = toLook.lens * blend >= fromLook.lens * (1 - blend) ? toWorld : fromWorld;
  };

  const applyQuality = (settings: Readonly<QualitySettings>): void => {
    const detail = settings.detail;
    lighting.applyQuality(settings);
    dome.setQuality(settings.tier);
    stars.setDetail(detail);
    stars.setPixelRatio(settings.pixelRatio);
    train.setDetail(detail);
    train.setPixelRatio(settings.pixelRatio);
    bodies.setDetail(detail);
    clouds.setDetail(detail);
    motes.setDetail(detail);
    meteors.setDetail(ctx.reducedMotion ? 0 : detail);
  };
  const applyViewport = (): void => {
    stars.setPixelRatio(quality.settings.pixelRatio);
    train.setPixelRatio(quality.settings.pixelRatio);
    motes.setProjection(renderer.domElement.height, CONFIG.camera.fov);
  };
  applyQuality(quality.settings);
  applyViewport();
  setLook(ctx.worlds.current.id);

  // Everything up here is compiled now, hidden things included (the far side of the stars,
  // the streak of a shooting star, the clouds), so nothing of the sky waits for its first frame.
  let compiling = compileAsDrawn(ctx, sky);

  /* Lightning: the sky and the fill brighten and die away. Uniforms and a light's level only. */
  const random = createRandom(31337);
  const flashDirection = new THREE.Vector3(0, 1, 0);
  const forward = new THREE.Vector3();
  let flashPeak = 0;
  let flashAge = 0;
  let flashLife = FLASH_SECONDS;
  let flashNow = 0;

  const showFlash = (amount: number): void => {
    flashNow = amount;
    dome.setFlash(amount, flashDirection);
    clouds.setFlash(amount);
    lighting.setFlash(amount);
  };

  const strike = (strength: number, seconds: number, direction: THREE.Vector3 | null): void => {
    // With reduced motion the sky does not flash at all.
    if (ctx.reducedMotion) return;
    const peak = THREE.MathUtils.clamp(strength, 0, 1);
    if (!(peak > 0)) return;
    if (direction) flashDirection.copy(direction);
    else {
      // Somewhere in the part of the sky the camera faces.
      camera.getWorldDirection(forward);
      const bearing = Math.atan2(forward.x, -forward.z) + (random() - 0.5) * 2;
      const elevation = THREE.MathUtils.degToRad(10 + random() * 30);
      flashDirection.set(Math.sin(bearing) * Math.cos(elevation), Math.sin(elevation), -Math.cos(bearing) * Math.cos(elevation));
    }
    // A stroke on top of one still fading starts from the brighter of the two.
    flashPeak = Math.max(peak, flashNow);
    flashAge = 0;
    flashLife = Math.max(0.05, Number.isFinite(seconds) ? seconds : FLASH_SECONDS);
    showFlash(flashPeak);
    events.emit('sky:flash', { strength: peak });
  };
  const onStroke = (strength: number, seconds: number, direction: THREE.Vector3): void => strike(strength, seconds, direction);

  /*
   * Star lensing: round a black hole hanging in the sky, or round the centre of the world that
   * asks for it, where that world is drawn (SUNK: under a ship that climbs or lands, its world
   * is sunk and slid in the picture, and the hole in its middle with it).
   */
  const lens = new THREE.Vector4(0, 1, 0, 0);
  const updateLens = (): void => {
    const hole = bodies.hole(lens);
    if (hole > 0) {
      // A hole seen from space bends the stars as far as it shows. Over the hole's own world the look's bend is the
      // least there is: the flight's globe of it comes in on the very spot the look bent the stars round, and its
      // first faint frames must not let them spring straight and bend again.
      stars.setLens(lens, Math.max(look.lens, hole * Math.min(1, look.bodies * 2)));
      return;
    }
    if (look.lens > 0 && look.lensRadius > 0) {
      const center = WORLDS[lensWorld].center;
      const x = center[0] + SUNK[0] - camera.position.x;
      const y = SUNK[1] - camera.position.y;
      const z = center[1] + SUNK[2] - camera.position.z;
      const distance = Math.hypot(x, y, z);
      // From inside the sphere there is no outside to bend.
      if (distance > look.lensRadius * 1.02) {
        lens.set(x / distance, y / distance, z / distance, Math.asin(look.lensRadius / distance));
        // A place of the scene, and the stars bend where the sky STANDS: under a sky that is still running down it is turned back.
        unturnSky(lens);
        stars.setLens(lens, look.lens);
        return;
      }
    }
    stars.setLens(lens, 0);
  };

  /*
   * The sky's turn (THE TURN in the header). `turned`: the angle applied, radians, within half a turn either way.
   * `trip`: a trip between worlds is on. `leaving`: the angle is a trip's to hold or run down
   * (one has begun, or a rover in one has climbed back out of a look that turns), and the sky
   * has not since stood, run down, under a look with no turn, nor under any look once the trip
   * has been under one with none. `beyond`: that it has: the trip that is on has stood under a
   * look with no turn (open space, or the still sky of the world it left), and a look that
   * turns from then on is an arrival's. `ranFrom` and `runLeft`: the angle a run-down of the
   * whole RUN_DOWN seconds would have begun at and the seconds of it to go (the angle applied
   * is `ranFrom` times the share of RUN_DOWN that is left).
   */
  let turned = 0;
  let trip = false;
  let leaving = false;
  let beyond = false;
  let ranFrom = 0;
  let runLeft = 0;
  const turnBy = (dt: number): void => {
    const rate = ctx.reducedMotion ? 0 : look.turn;
    if (trip && rate === 0) beyond = true;
    // The trip is over. Under a sky that turns (it was called off, or ended where it began) the angle goes on from where it
    // stands. Under one that does not, a placement ended it, and the angle goes with that cut in the arm of a still sky below.
    if (leaving && !trip) {
      leaving = false;
      runLeft = 0;
    }
    if (ctx.reducedMotion) {
      turned = 0;
      leaving = false;
      runLeft = 0;
    } else if (leaving) {
      if (runLeft > 0) {
        runLeft = Math.max(0, runLeft - (dt > 0 ? dt : 0));
        turned = ranFrom * (runLeft / RUN_DOWN);
      } else if (rate === 0 || beyond) {
        // It stands. Under a look that does not turn, the next that does brings it up (an arrival). Under one that turns, once
        // the trip has been under one that does not, this is that arrival already: a rover that climbed back out of the blend
        // and came down into it before its angle had run out, or one that reached open space inside the trip's own run-down.
        leaving = false;
      }
    } else if (rate === 0) {
      if (trip && turned !== 0) {
        // Inside a trip a look stops turning only by a motion: a rover that flies itself has climbed back out of the blend
        // with the angle it wound up there. It runs down from where it stands, at the run-down's own pace (half a turn in
        // RUN_DOWN seconds: `ranFrom` times the share left is `turned` as it stands in this frame).
        leaving = true;
        ranFrom = turned < 0 ? -Math.PI : Math.PI;
        runLeft = (RUN_DOWN * Math.abs(turned)) / Math.PI;
      } else {
        // A sky that does not turn stands as it is on every other world.
        turned = 0;
      }
    } else {
      turned += rate * (dt > 0 ? dt : 0);
      turned -= Math.PI * 2 * Math.round(turned / (Math.PI * 2));
    }
    turnSky(turned, leaving ? 0 : rate);
  };
  const turnDebug: SkyDebug['turn'] = {
    get angle() {
      return turned;
    },
    get rate() {
      return SKY_TURN.rate;
    },
    get leaving() {
      return leaving;
    },
    get left() {
      return runLeft;
    },
  };

  // A flight in the air blends the looks itself, frame by frame. Its own teleport to the other
  // world must not cut to that world's sky in the middle of it; the sky settles on the world
  // the rover is on as soon as the flight is over.
  let travelling = ctx.worlds.travelling;

  const unsubscribe = [
    events.on('sky:eclipse', command => {
      eclipse.start(command);
      applyEclipse();
    }),
    events.on('quality:change', ({ settings }) => applyQuality(settings)),
    events.on('resize', applyViewport),
    events.on('world:change', ({ to }) => {
      if (!ctx.worlds.travelling) setLook(to);
    }),
    // A paused game does not update the sky: a flash must not stand frozen over the menu.
    events.on('pause', ({ paused }) => {
      if (!paused || flashPeak <= 0) return;
      flashPeak = 0;
      showFlash(0);
    }),
    // The rover was carried round its world and the camera with it (the rig moves it in this
    // same step, unless the view is somebody else's and stays put): so is the dust round it.
    events.on('rover:shift', ({ dx, dz }) => {
      const rig = ctx.cameraRig as GameContext['cameraRig'] | undefined;
      if (rig && !rig.away) motes.carry(dx, dz);
    }),
    // A trip between worlds begins: whatever angle the sky has reached runs down from here (THE TURN). Its end is read in `turnBy`.
    events.on('flight:trip', ({ active }) => {
      trip = active;
      if (!active) return;
      leaving = true;
      beyond = false;
      ranFrom = turned;
      runLeft = turned !== 0 ? RUN_DOWN : 0;
    }),
  ];

  return {
    setLook,
    setWeather,
    setFocus: lighting.setFocus,
    addBody: bodies.add,
    prepare(world) {
      dome.atmosphere.prepare(world);
      if (lookOf(world).cloudCover > 0) clouds.prepare(lookOf(world));
      // Build what that sky hangs up and what the flight shows of that world, hidden; compile
      // whatever of it is a family nobody has drawn yet.
      if (bodies.prepare(world)) compiling = compileAsDrawn(ctx, bodies.group);
      return compiling;
    },
    flash(strength, seconds = FLASH_SECONDS) {
      strike(strength, seconds, null);
    },
    light: lighting.light,
    train: train.api,
    debug: {
      eclipse: eclipse.debug,
      nebula: dome.nebula, atmosphere: dome.atmosphere.debug, clouds: clouds.debug,
      grade: {
        get gain() { return GRADE.x; }, get contrast() { return GRADE.y; },
        get saturation() { return GRADE.z; }, get temperature() { return GRADE.w; },
      },
      lighting: lighting.debug, train: train.api.debug, fixtures: bodies.fixtures, turn: turnDebug,
    },
    update(dt, elapsed) {
      if (travelling !== ctx.worlds.travelling) {
        travelling = ctx.worlds.travelling;
        if (!travelling) setLook(ctx.worlds.current.id);
      }
      // After the look has settled: a pass begins under a sky that is wholly a world's own.
      train.update(dt);
      // Down to meet the ground where the rover is on its own dome; nothing on the plain.
      sinkSky(edge.weight);
      // Round with a world that spins; standing everywhere else.
      turnBy(dt);
      eclipse.update(dt, !travelling && ctx.state.started && look.sunRadius > 0);
      applyEclipse();
      lighting.update();
      // With reduced motion the sky holds still: no twinkle, no drift, no streaks, no flashes.
      const time = ctx.reducedMotion ? 0 : elapsed;
      stars.setTime(time);
      bodies.setTime(time);
      clouds.setTime(time);
      motes.setTime(time);
      meteors.update(dt, camera);
      lightning.update(dt, onStroke);
      if (flashPeak > 0) {
        flashAge += dt;
        const left = 1 - flashAge / flashLife;
        if (left <= 0) flashPeak = 0;
        showFlash(left > 0 ? flashPeak * left * left : 0);
      }
      updateLens();
    },
    dispose() {
      for (const off of unsubscribe) off();
      sinkSky(0);
      turnSky(0);
      SOLAR_COVER.value = SUN_IMAGE.z = 0;
      scene.remove(sky);
      scene.background = previousBackground;
      lighting.dispose();
      dome.dispose();
      clouds.dispose();
      // Before the stars: it puts the ship's vertex away.
      train.dispose();
      stars.dispose();
      bodies.dispose();
      meteors.dispose();
      motes.dispose();
    },
  };
}

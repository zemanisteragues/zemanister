// First, before anything reads the browser's storage: what was saved under the old names is moved to the new.
import './core/migrate';
import { Game } from './core/game';
import { COLLEGE_ZONE, adoptCollegeLink } from './core/college';
import { createCameraRig } from './core/camera';
import { createEdge } from './core/edge';
import { createGhosts } from './core/ghosts';
import { createLean } from './core/lean';
import { createOutfit } from './core/outfit';
import { createRing } from './core/ring';
import { createTour } from './core/tour';
import { sampleVitals } from './core/vitals';
import { createInput } from './input/input';
import { createAudio } from './audio/audio';
import { createPostFX } from './render/postfx';
import { createGarage } from './ui/garage';
import { createRoute } from './ui/route';
import { createHunt } from './ui/hunt';
import { createProjectDemos } from './ui/projectDemos';
import { createStudio } from './ui/studio';
import { createAlbum } from './ui/album';
import { createExpedition } from './expedition';
import { createWeather } from './world/weather';
import { createUI, showUnsupported } from './ui';
import { createRover } from './vehicle/rover';
import { createCompanion } from './world/companion';
import { createFlight } from './world/flight';
import { createSolo } from './world/flight/solo';
import { makeLiner } from './world/liner';
import { createMark } from './world/mark';
import { createPadEffects, makeLander } from './world/rocket';
import { createSpace } from './world/space';
import { createSky } from './world/sky';
import { createTerrain, prepareHomeTerrain } from './world/terrain';
import { createWater } from './world/water';
import MOON_PACK from './worlds/moon/pack';
import { FONTS, HOME_WORLD, isZoneId, zoneById } from './config';
import type { GameContext } from './types';

/** In-world text is drawn to canvases, so the fonts must be loaded before the world is built. */
async function loadFonts(): Promise<void> {
  if (!document.fonts) return;
  const wanted = [
    `500 32px "${FONTS.displayFamily}"`,
    `700 32px "${FONTS.displayFamily}"`,
    `500 32px "${FONTS.monoFamily}"`,
  ];
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 2500));
  // A font that fails to load must not reject the race: the world then builds on the fallback face.
  await Promise.race([Promise.all(wanted.map((font) => document.fonts.load(font).catch(() => []))).then(() => undefined), timeout]);
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('scene');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing <canvas id="scene">');
  const params = new URLSearchParams(window.location.search);
  // The college link (?for=college, #college): an admissions reader, whose visit starts on
  // Ceres with the Mars ship standing there (core/college). Before the game is made: it reads these.
  const college = adoptCollegeLink(params);

  // Font downloads can overlap the physics module and its WebAssembly startup.
  const fonts = loadFonts();
  let game: Game;
  let ground: Awaited<ReturnType<typeof prepareHomeTerrain>>;
  try {
    const renderer = Game.createRenderer(canvas);
    // The home grid and its meshes do not depend on physics. Only the collider does.
    [game, ground] = await Promise.all([Game.create(renderer, params), prepareHomeTerrain(renderer)]);
  } catch (err) {
    console.error('[zemanister] could not start the 3D world', err);
    showUnsupported(err instanceof Error ? err.message : String(err));
    return;
  }
  const { ctx } = game;

  // The UI goes first so it can show loading progress while the world is built.
  game.add('ui', createUI(ctx));
  await fonts;

  // The systems every world shares, then the home world's pack, then the rover and what follows
  // it. Every other world's code is fetched and built when the visitor first goes there
  // (`ctx.worlds.load`), and its systems join the update order where the home pack's are.
  const home = { world: HOME_WORLD } as const;
  game.setTotalSteps(16 + MOON_PACK.steps);
  await game.install('input', 'Wiring the controls', createInput, 'input');
  await game.install('sky', 'Lighting the sky', createSky, 'sky');
  await game.install('terrain', 'Shaping the regolith', ctx => createTerrain(ctx, ground), 'terrain');
  await game.install('water', 'Filling the lake', createWater, 'water');
  try {
    const pipeline = createPostFX(ctx);
    game.setPipeline(pipeline);
    // The light rig and render target are settled. Let the GPU link sky, water
    // and terrain programs during construction of the ships and landing sites.
    // The first frame still warms the complete scene, including hidden objects.
    if (ctx.renderer.extensions.has('KHR_parallel_shader_compile')) void pipeline.prewarm?.(ctx.scene);
  } catch (err) {
    console.error('[zemanister] post-processing failed to initialise', err);
  }

  // The two ships, on whichever pads they stand, and every trip between worlds. Before the places, which ask how far the lander is built; on no world's list.
  await game.install(
    'flight',
    'Fuelling the ships',
    (c) => createFlight(c, { lander: makeLander(c), liner: makeLiner(c), space: createSpace(c), effects: createPadEffects(c), solo: createSolo }),
    'flight',
  );
  await game.home(MOON_PACK);
  await game.install('rover', 'Assembling the rover', createRover, 'rover');
  await game.install('camera', 'Pointing the camera', createCameraRig, 'cameraRig');
  // How far past its world's edge the rover is, and the bend the picture is drawn with: after the two it reads.
  await game.install('edge', 'Rounding the horizon', createEdge);
  // Whether the world in the picture leans towards something, and by how much: after the edge, whose array
  // it shares, and the game's own, so that a world's lean ends when that world leaves the picture.
  await game.install('lean', 'Squaring the uprights', createLean);
  // Whether the world in the picture is a ring, and the roll it is drawn with: after the lean, whose array it shares,
  // and the game's own, so that the roll ends when the Wheel leaves the picture.
  await game.install('ring', 'Rolling up the land', createRing);
  await game.install('audio', 'Tuning the radio', createAudio, 'audio');
  // The ghost of the visitor's best run in each race: after the rover, whose shape it borrows, and the camera, which it keeps clear of.
  await game.install('ghosts', 'Calling back your best runs', createGhosts);
  // The creature that travels with the rover on every world: after what it follows, looks through and chirps with.
  await game.install('companion', 'Waking the companion', createCompanion);
  // What the visitor planted, and the offer of a seed: after the rover it watches, the audio it plays through and the companion that cheers it.
  await game.install('mark', 'Sorting the seeds', createMark);
  // What the stamps have earned the rover and what the visitor has it wear: after the rover it dresses.
  await game.install('outfit', 'Painting the rover', createOutfit);
  // The Grand Tour: one clock over every landing place. After the rover it watches and the audio it sounds through; it draws nothing until a tour is armed.
  await game.install('tour', 'Winding the tour clock', createTour);
  // Tool registration is cheap. Screens, photo exports and the storm cloud are built on demand.
  game.add('route', createRoute(ctx));
  game.add('expedition', createExpedition(ctx));
  game.add('demos', createProjectDemos(ctx));
  game.add('album', createAlbum(ctx));
  game.add('garage', createGarage(ctx));
  game.add('studio', createStudio(ctx));
  game.add('weather', createWeather(ctx));
  game.add('hunt', createHunt(ctx));
  // Review aids: ?gallery=1 lays out every prop from the kit next to the landing pad;
  // ?rocketlab=1 stands a Moon lander on the moon pad (?rocketlab=mars: on Mars's, which is loaded for it).
  if (params.has('gallery')) {
    const { createPropGallery } = await import('./world/props-gallery');
    await game.install('gallery', 'Unpacking the prop kit', createPropGallery, home);
  }
  if (params.has('rocketlab')) {
    const { createRocketLab } = await import('./world/rocket/lab');
    if (params.get('rocketlab') === 'mars') await ctx.worlds.load('mars');
    await game.install('rocketlab', 'Rolling out the lander', createRocketLab);
  }
  // ?lifelab=1 plants the shared plants and beings beside the landing pad. Fetched only then:
  // it knows every world's species, which no visitor's first page should carry.
  if (params.has('lifelab')) {
    const { createLifeLab } = await import('./world/life/lab');
    await game.install('lifelab', 'Waking the neighbours', createLifeLab, home);
  }
  // ?soundlab=1 opens the mixing desk: a meter and a trim for every bus, the score's energy by hand,
  // every sound on a button. Fetched only then.
  if (params.has('soundlab')) {
    const { createSoundLab } = await import('./audio/lab');
    await game.install('soundlab', 'Opening the mixing desk', createSoundLab);
  }

  // Test hooks: ?zone=projects starts there (a place on another world has that world loaded
  // first, behind the loading card), ?cam=yaw,pitch,distance pins the camera, ?mute=1 silences.
  // Read elsewhere: ?autostart=1 (core/game), ?q=low|medium|high (core/quality), ?motion=reduced,
  // ?debug=1, ?physdebug=1, ?skip=zone:gym,mars:canyon (core/game), ?view=page (ui), ?rocket=0..3
  // (world/flight: lander sections already stacked), ?nofx=1 renders without the post chain and
  // ?aa=msaa|fxaa pins its anti-aliasing mode (render/postfx), ?stream=0 builds every place
  // with its world, ?bare=1 loads a world that has no pack yet as bare ground and sky,
  // ?lazy=1 builds no place with its world but its port (core/worlds), ?lens=0|1 (the black
  // hole's light-bending), ?wormhole=0 (both mouths shut), ?wave=0 (no wave by itself),
  // ?ghost=0 (ghosts hidden for the visit), ?outfit=all|stock (the rover's outfit forced for
  // the visit), ?finale=directed (the black hole's finale as a cinematic), ?ring=flat (core/ring:
  // the Wheel drawn as a level strip, for comparison), ?spin=0 (the Wheel's spin: its pushes and
  // the grip's floor stilled), ?seat=0|1 (core/camera/seat: the cockpit view on or off for this
  // visit, without touching what is kept), ?seatfov=42..60 (the same: the seat's lens at rest,
  // for a measurement), ?music=0..3 (audio/score: the score's level for this visit),
  // ?soundlab=1 (audio/lab: the mixing desk), ?skip=tour (leaves the Grand Tour out), ?mark=0
  // (world/mark: nothing planted is stood and no seed is offered, for one visit),
  // ?checklist=drafts (core/checklist: placeholders count on the reader's checklist too),
  // ?message=0 (the tesseract's loose shelf left inert), ?meteors=0|now (world/meteors: no
  // showers; or every wait five seconds, for a review) and ?craters=0 (showers dig nothing and
  // leave no stones).
  // The college link starts at the Commons the same way, so Ceres is built behind the loading
  // card and the Moon is never seen on the way; a ?zone beside it still has the last word.
  const zone = params.get('zone') ?? (college ? COLLEGE_ZONE : null);
  if (zone && ctx.rover) await startAt(ctx, zone);
  const cam = params.get('cam')?.split(',').map(Number);
  if (cam && cam.length === 3 && cam.every(Number.isFinite) && ctx.cameraRig) {
    ctx.cameraRig.setDebugView({ yaw: cam[0], pitch: cam[1], distance: cam[2] });
  }
  if (params.has('mute') && ctx.audio) ctx.audio.setMuted(true);

  if (import.meta.env.PROD && import.meta.env.VITE_VITALS_SAMPLE_RATE) {
    sampleVitals(ctx, Number(import.meta.env.VITE_VITALS_SAMPLE_RATE));
  }
  game.start();
}

/**
 * ?zone=<place>: the visit starts there. The place's world is loaded if it is another one, the
 * place itself is built, and the dressing round it, all behind the loading card.
 */
async function startAt(ctx: GameContext, id: string): Promise<void> {
  try {
    if (!isZoneId(id)) throw new Error(`Unknown zone: ${id}`);
    const zone = zoneById(id);
    const { spawn } = zone;
    const loaded = await ctx.worlds.load(zone.world, {
      onProgress: (_progress, label) => ctx.events.emit('load:progress', { progress: 1, label }),
    });
    if (!loaded) throw new Error(`"${zone.world}" could not be loaded`);
    await ctx.worlds.site(id)?.ensure();
    await ctx.stream.warm({ world: zone.world, x: spawn.x, z: spawn.z });
    ctx.rover.teleport(spawn.x, spawn.z, spawn.heading);
  } catch (err) {
    console.warn('[zemanister] ignoring ?zone', err);
  }
}

void boot();

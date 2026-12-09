import { Game } from './core/game';
import { createCameraRig } from './core/camera';
import { createInput } from './input/input';
import { createAudio } from './audio/audio';
import { createPostFX } from './render/postfx';
import { createUI, showUnsupported } from './ui';
import { createRover } from './vehicle/rover';
import { createFlight } from './world/flight';
import { createMarsBase } from './world/mars/base';
import { createCanyon } from './world/mars/canyon';
import { createMarsDressing } from './world/mars/dressing';
import { createDunes } from './world/mars/dunes';
import { createMesa } from './world/mars/mesa';
import { createPropGallery } from './world/props-gallery';
import { createRocketLab } from './world/rocket/lab';
import { createScatter } from './world/scatter';
import { createSky } from './world/sky';
import { createTerrain } from './world/terrain';
import { createWater } from './world/water';
import { createAboutZone } from './world/zones/about';
import { createCircuitZone } from './world/zones/circuit';
import { createContactZone } from './world/zones/contact';
import { createGardenZone } from './world/zones/garden';
import { createGymZone } from './world/zones/gym';
import { createLakeZone } from './world/zones/lake';
import { createLandingZone } from './world/zones/landing';
import { createLaunchZone } from './world/zones/launch';
import { createPlaygroundZone } from './world/zones/playground';
import { createProjectsZone } from './world/zones/projects';
import { createSkillsZone } from './world/zones/skills';
import { createStadiumZone } from './world/zones/stadium';
import { FONTS, zoneById } from './config';
import type { ZoneId } from './types';

import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';

/** In-world text is drawn to canvases, so the fonts must be loaded before the world is built. */
async function loadFonts(): Promise<void> {
  if (!document.fonts) return;
  const wanted = [
    `500 32px "${FONTS.displayFamily}"`,
    `700 32px "${FONTS.displayFamily}"`,
    `500 32px "${FONTS.monoFamily}"`,
  ];
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 2500));
  await Promise.race([Promise.all(wanted.map((font) => document.fonts.load(font))).then(() => undefined), timeout]);
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('scene');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing <canvas id="scene">');
  const params = new URLSearchParams(window.location.search);

  let game: Game;
  try {
    game = await Game.create(canvas, params);
  } catch (err) {
    console.error('[outpost] could not start the 3D world', err);
    showUnsupported(err instanceof Error ? err.message : String(err));
    return;
  }
  const { ctx } = game;

  // The UI goes first so it can show loading progress while the world is built.
  game.add('ui', createUI(ctx));
  await loadFonts();

  // Systems given a `world` belong to it: they are only drawn and updated while the rover is there.
  const moon = { world: 'moon' } as const;
  const mars = { world: 'mars' } as const;
  game.setTotalSteps(27);
  await game.install('input', 'Wiring the controls', createInput, 'input');
  await game.install('sky', 'Lighting the sky', createSky, 'sky');
  // Both worlds' ground: every later system can ask for heights on Mars as well.
  await game.install('terrain', 'Shaping the regolith', createTerrain, 'terrain');
  await game.install('water', 'Filling the lake', createWater, 'water');
  await game.install('scatter', 'Scattering rocks', createScatter, moon);
  // The one rocket, on whichever pad it stands. Before the places, which ask it how far it is built;
  // on no world's list, because it flies between them.
  await game.install('flight', 'Fuelling the rocket', createFlight, 'flight');
  await game.install('zone:landing', 'Clearing the landing pad', createLandingZone, moon);
  await game.install('zone:projects', 'Raising Hangar Row', createProjectsZone, moon);
  await game.install('zone:about', 'Opening the observatory', createAboutZone, moon);
  await game.install('zone:skills', 'Growing the crystal field', createSkillsZone, moon);
  await game.install('zone:contact', 'Aligning the comms array', createContactZone, moon);
  await game.install('zone:playground', 'Digging Crater Park', createPlaygroundZone, moon);
  await game.install('zone:stadium', 'Marking out the pitch', createStadiumZone, moon);
  await game.install('zone:lake', 'Roping off the swim lanes', createLakeZone, moon);
  await game.install('zone:circuit', 'Laying out the circuit', createCircuitZone, moon);
  await game.install('zone:garden', 'Tuning the echo garden', createGardenZone, moon);
  await game.install('zone:gym', 'Racking the weights', createGymZone, moon);
  await game.install('zone:launch', 'Raising the launch tower', createLaunchZone, moon);
  await game.install('mars:dressing', 'Dusting off Mars', createMarsDressing, mars);
  await game.install('mars:base', 'Pitching Touchdown Base', createMarsBase, mars);
  await game.install('mars:canyon', 'Surveying the canyon', createCanyon, mars);
  await game.install('mars:mesa', 'Grading the mesa ramp', createMesa, mars);
  await game.install('mars:dunes', 'Burying samples in the dunes', createDunes, mars);
  await game.install('rover', 'Assembling the rover', createRover, 'rover');
  await game.install('camera', 'Pointing the camera', createCameraRig, 'cameraRig');
  await game.install('audio', 'Tuning the radio', createAudio, 'audio');
  // Review aids: ?gallery=1 lays out every prop from the kit next to the landing pad;
  // ?rocketlab=1 stands the rocket on the moon pad.
  if (params.has('gallery')) await game.install('gallery', 'Unpacking the prop kit', createPropGallery, moon);
  if (params.has('rocketlab')) await game.install('rocketlab', 'Rolling out the rocket', createRocketLab);

  try {
    game.setPipeline(createPostFX(ctx));
  } catch (err) {
    console.error('[outpost] post-processing failed to initialise', err);
  }

  // Test hooks: ?zone=projects starts there (a place on Mars starts on Mars), ?cam=yaw,pitch,distance
  // pins the camera, ?mute=1 silences.
  // Read elsewhere: ?autostart=1 (core/game), ?q=low|medium|high (core/quality), ?motion=reduced,
  // ?debug=1, ?physdebug=1, ?skip=zone:gym,mars:canyon (core/game), ?view=page (ui), ?rocket=0..3
  // (world/flight: sections already stacked), ?nofx=1 renders without the post chain and
  // ?aa=msaa|fxaa pins its anti-aliasing mode (render/postfx).
  const zone = params.get('zone') as ZoneId | null;
  if (zone && ctx.rover) {
    try {
      const { spawn } = zoneById(zone);
      ctx.rover.teleport(spawn.x, spawn.z, spawn.heading);
    } catch (err) {
      console.warn('[outpost] ignoring ?zone', err);
    }
  }
  const cam = params.get('cam')?.split(',').map(Number);
  if (cam && cam.length === 3 && cam.every(Number.isFinite) && ctx.cameraRig) {
    ctx.cameraRig.setDebugView({ yaw: cam[0], pitch: cam[1], distance: cam[2] });
  }
  if (params.has('mute') && ctx.audio) ctx.audio.setMuted(true);

  game.start();
}

void boot();

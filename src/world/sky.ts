/**
 * Sky, lighting, fog and tone mapping, as a "look" that can be switched and cross-faded.
 *
 * The moon: a near-black violet sky with a horizon band, crisp stars, the home planet hanging
 * in the north and a low sun in the east-south-east; hard warm sunlight with long shadows and
 * a cool violet fill, so the ground is bright under a dark sky and nothing goes pitch black.
 * Mars: a dusty butterscotch day under a smaller sun, haze that swallows the far rim, two
 * small moons. Space, for the flight between them: black, with stars all the way round.
 *
 * The sun stands in the same place in every look (a dozen modules aim things at it). A look
 * only ever changes uniforms and the properties of the lights and the fog that are already
 * there, so switching or blending never makes three rebuild a shader.
 */
import * as THREE from 'three';
import { CONFIG } from '../config';
import { installToneMapping } from '../render/tonemap';
import type { GameContext, QualitySettings, SkyLookId, SkySystem } from '../types';
import { createSkyBodies } from './sky/bodies';
import { createDome } from './sky/dome';
import { createDustMotes, createMeteors } from './sky/extras';
import { createLighting } from './sky/lighting';
import { SKY_LOOKS, cloneLook, mixLook } from './sky/looks';
import { createPlanet } from './sky/planet';
import { createStars } from './sky/stars';

export { SKY_LOOKS, type SkyLook } from './sky/looks';

export function createSky(ctx: GameContext): SkySystem {
  const { scene, renderer, camera, events, quality } = ctx;

  installToneMapping(renderer);
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // Never visible behind the dome; only there so a failed sky shader leaves a plain sky instead of a void.
  const previousBackground = scene.background;
  const background = new THREE.Color();
  scene.background = background;

  const lighting = createLighting(ctx);
  const dome = createDome();
  const bodies = createSkyBodies();
  const stars = createStars(bodies.covers);
  const planet = createPlanet();
  const meteors = createMeteors();
  const motes = createDustMotes();

  const sky = new THREE.Group();
  sky.name = 'sky';
  sky.add(dome.mesh, stars.points, stars.under, planet.group, bodies.group, meteors.mesh, motes.points);
  scene.add(sky);

  // The look on show: one of the table's, or a blend of two written into this scratch copy.
  const look = cloneLook(SKY_LOOKS.moon);

  const setLook = (from: SkyLookId, to: SkyLookId = from, t = 1): void => {
    mixLook(SKY_LOOKS[from], SKY_LOOKS[to], Number.isFinite(t) ? t : 1, look);
    background.copy(look.top);
    dome.apply(look);
    stars.setLook(look.stars, look.starFade, look.sphere);
    planet.setLook(look.home, look.horizon);
    bodies.setLook(look.moons, look.bodies);
    lighting.apply(look);
    motes.setLook(look.moteColor, look.motes);
    meteors.setActive(look.meteors);
  };

  const applyQuality = (settings: Readonly<QualitySettings>): void => {
    const detail = settings.detail;
    lighting.applyQuality(settings);
    stars.setDetail(detail);
    stars.setPixelRatio(settings.pixelRatio);
    bodies.setDetail(detail);
    motes.setDetail(detail);
    meteors.setDetail(ctx.reducedMotion ? 0 : detail);
  };
  const applyViewport = (): void => {
    motes.setProjection(renderer.domElement.height, CONFIG.camera.fov);
  };
  applyQuality(quality.settings);
  applyViewport();
  setLook(ctx.worlds.current.id);

  // A flight in the air blends the looks itself, frame by frame. Its own teleport to the other
  // world must not cut to that world's sky in the middle of it; the sky settles on the world
  // the rover is on as soon as the flight is over.
  let travelling = ctx.worlds.travelling;

  const unsubscribe = [
    events.on('quality:change', ({ settings }) => applyQuality(settings)),
    events.on('resize', applyViewport),
    events.on('world:change', ({ to }) => {
      if (!ctx.worlds.travelling) setLook(to);
    }),
  ];

  return {
    setLook,
    setFocus: lighting.setFocus,
    addBody: bodies.add,
    update(dt, elapsed) {
      if (travelling !== ctx.worlds.travelling) {
        travelling = ctx.worlds.travelling;
        if (!travelling) setLook(ctx.worlds.current.id);
      }
      lighting.update();
      // With reduced motion the sky holds still: no twinkle, no drift, no streaks.
      const time = ctx.reducedMotion ? 0 : elapsed;
      stars.setTime(time);
      planet.setTime(time);
      bodies.setTime(time);
      motes.setTime(time);
      meteors.update(dt, camera);
    },
    dispose() {
      for (const off of unsubscribe) off();
      scene.remove(sky);
      scene.background = previousBackground;
      lighting.dispose();
      dome.dispose();
      stars.dispose();
      planet.dispose();
      bodies.dispose();
      meteors.dispose();
      motes.dispose();
    },
  };
}

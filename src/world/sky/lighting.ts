/**
 * The light rig: one shadow-casting sun, a cool hemisphere fill and a faint planet-shine
 * from the north, plus the distance fog.
 *
 * The sun's shadow box follows the rover. It moves in whole shadow-map texels (so edges do
 * not crawl while driving) and grows in two discrete steps when the camera pulls far away,
 * so the intro sweep and overview shots still have shadows everywhere they look.
 */
import * as THREE from 'three';
import type { GameContext, QualitySettings, Vec3Like } from '../../types';
import { SKY_LOOKS, type SkyLook } from './looks';
import { PLANET_DIRECTION, SUN_DIRECTION } from './shared';

/** Edge length of the shadow box per coverage level, metres. Level 0 is the driving view. */
const SHADOW_SPANS = [110, 220, 660] as const;
/** Camera-to-rover distance above which the next level takes over, and the factor for dropping back. */
const LEVEL_UP = [58, 150] as const;
const LEVEL_HYSTERESIS = 0.8;
/** Distance from the followed point to the light, and the depth range that covers the biggest box. */
const SUN_DISTANCE = 495;
const SHADOW_NEAR = 10;
const SHADOW_FAR = 990;

/**
 * Fog is measured from the camera, so a camera high above the outpost (the intro sweep, the
 * map view) would see the whole world through haze. Above this height the fog backs off.
 */
const FOG_LIFT_FROM = 20;

/** Marker so the shader patch is applied once, even across hot reloads. */
const FADE_MARK = 'outpostShadowEdge';

/**
 * Fade the sun's shadows out towards the border of the shadow box. Without this the box
 * edge is a hard line that slides across long shadows as the rover moves.
 */
function installShadowEdgeFade(): void {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (chunk.includes(FADE_MARK)) return;
  const stock = 'return mix( 1.0, shadow, shadowIntensity );';
  if (!chunk.includes(stock)) return; // three changed its shader: keep the hard edge rather than break lighting
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk.replace(
    stock,
    /* glsl */ `vec2 ${FADE_MARK} = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
			return mix( 1.0, shadow, shadowIntensity * smoothstep( 0.0, 0.07, min( ${FADE_MARK}.x, ${FADE_MARK}.y ) ) );`,
  );
}

export interface Lighting {
  update(): void;
  applyQuality(settings: Readonly<QualitySettings>): void;
  /**
   * Take the light colours, levels and haze of a look. Only properties of the lights and the
   * fog that are already there change: adding, removing or hiding a light, or replacing the
   * fog, would make three rebuild every lit program.
   */
  apply(look: Readonly<SkyLook>): void;
  /** Centre the shadows on `point` (read every frame, so a moving object is followed); null follows the rover. */
  setFocus(point: Vec3Like | null): void;
  dispose(): void;
}

export function createLighting(ctx: GameContext): Lighting {
  const { scene, camera } = ctx;
  installShadowEdgeFade();

  // Intensities are in three's physical units: a white surface facing a light of intensity π renders as 1.
  // The colours and levels come from the look (see looks.ts); the three lights themselves never change.
  const sun = new THREE.DirectionalLight();
  sun.name = 'sun';
  const hemisphere = new THREE.HemisphereLight();
  hemisphere.name = 'sky-fill';
  // From where the home planet hangs: gives the faces turned away from the sun some shape.
  const planetShine = new THREE.DirectionalLight();
  planetShine.name = 'planet-shine';
  planetShine.position.copy(PLANET_DIRECTION).multiplyScalar(100);

  // Somewhere sensible until the first update() moves the rig onto the rover.
  sun.position.copy(SUN_DIRECTION).multiplyScalar(SUN_DISTANCE);

  const shadow = sun.shadow;
  shadow.camera.near = SHADOW_NEAR;
  shadow.camera.far = SHADOW_FAR;
  shadow.radius = 1.3;

  const previousFog = scene.fog;
  const fog = new THREE.Fog(0x000000);
  scene.fog = fog;
  let fogNear = 0;
  let fogFar = 1;
  /** Metres the camera stands above FOG_LIFT_FROM: the haze backs off by that much. */
  let lift = 0;
  const placeFog = (): void => {
    fog.near = fogNear + lift * 1.1;
    fog.far = fogFar + lift * 1.5;
  };
  scene.add(sun, sun.target, hemisphere, planetShine);

  // Axes of the shadow camera. They must match what LightShadow derives through lookAt().
  const lightRight = new THREE.Vector3(0, 1, 0).cross(SUN_DIRECTION).normalize();
  const lightUp = new THREE.Vector3().crossVectors(SUN_DIRECTION, lightRight);

  const focus = new THREE.Vector3();
  const forward = new THREE.Vector3();
  let focusPoint: Vec3Like | null = null;
  let level = -1;
  let texel = 1;

  const setLevel = (next: number): void => {
    level = next;
    const half = SHADOW_SPANS[level] / 2;
    const shadowCamera = shadow.camera;
    shadowCamera.left = -half;
    shadowCamera.right = half;
    shadowCamera.top = half;
    shadowCamera.bottom = -half;
    shadowCamera.updateProjectionMatrix();

    texel = SHADOW_SPANS[level] / shadow.mapSize.x;
    // Both biases scale with the texel: enough to stop acne under a low sun, no more.
    shadow.normalBias = texel * 1.7 + 0.008;
    shadow.bias = -(texel * 1.3 + 0.01) / (SHADOW_FAR - SHADOW_NEAR);
  };

  const pickLevel = (distance: number): number => {
    let next = Math.max(level, 0);
    while (next < LEVEL_UP.length && distance > LEVEL_UP[next]) next++;
    while (next > 0 && distance < LEVEL_UP[next - 1] * LEVEL_HYSTERESIS) next--;
    return next;
  };

  const applyQuality = (settings: Readonly<QualitySettings>): void => {
    // Toggling castShadow (not just renderer.shadowMap.enabled) is what makes three rebuild the lit programs.
    sun.castShadow = settings.shadows;
    if (settings.shadows) {
      if (shadow.mapSize.x !== settings.shadowMapSize) shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
    } else if (shadow.map) {
      shadow.map.dispose();
    }
    setLevel(Math.max(level, 0));
  };
  applyQuality(ctx.quality.settings);

  const apply = (look: Readonly<SkyLook>): void => {
    sun.color.copy(look.sunColor);
    sun.intensity = look.sunIntensity;
    shadow.intensity = look.shadow;
    hemisphere.color.copy(look.fillSky);
    hemisphere.groundColor.copy(look.fillGround);
    hemisphere.intensity = look.fillIntensity;
    planetShine.color.copy(look.shineColor);
    planetShine.intensity = look.shineIntensity;
    fog.color.copy(look.fog);
    fogNear = look.fogNear;
    fogFar = look.fogFar;
    // At once, not at the next update: a look can change while the game is paused.
    placeFog();
  };
  apply(SKY_LOOKS.moon);

  return {
    applyQuality,
    apply,
    setFocus(point) {
      focusPoint = point;
    },
    update() {
      // The rover is installed after the sky; until then (or if it failed) follow the ground ahead of the camera.
      const rover = ctx.rover as GameContext['rover'] | undefined;
      if (focusPoint) {
        focus.set(focusPoint.x, focusPoint.y, focusPoint.z);
      } else if (rover) {
        focus.copy(rover.position);
      } else {
        camera.getWorldDirection(forward);
        focus.copy(camera.position).addScaledVector(forward, 30);
        focus.y = 0;
      }

      const next = pickLevel(camera.position.distanceTo(focus));
      if (next !== level) setLevel(next);

      lift = Math.max(0, camera.position.y - FOG_LIFT_FROM);
      placeFog();

      // Snap the box to whole texels along the light's own axes.
      const right = Math.round(focus.dot(lightRight) / texel) * texel;
      const up = Math.round(focus.dot(lightUp) / texel) * texel;
      const depth = focus.dot(SUN_DIRECTION);
      sun.target.position
        .copy(lightRight)
        .multiplyScalar(right)
        .addScaledVector(lightUp, up)
        .addScaledVector(SUN_DIRECTION, depth);
      sun.position.copy(sun.target.position).addScaledVector(SUN_DIRECTION, SUN_DISTANCE);
    },
    dispose() {
      scene.remove(sun, sun.target, hemisphere, planetShine);
      scene.fog = previousFog;
      sun.dispose();
      hemisphere.dispose();
      planetShine.dispose();
    },
  };
}

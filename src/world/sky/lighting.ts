/**
 * The light rig: one shadow-casting sun, a filtered HDR sky probe, a hemisphere fill and a second light from
 * wherever the look says (the Earth over the moon, a big moon, a glow), plus the distance fog.
 *
 * The sun's shadow box follows the rover. It moves in whole shadow-map texels (so edges do
 * not crawl while driving) and grows in two discrete steps when the camera pulls far away,
 * so the intro sweep and overview shots still have shadows everywhere they look.
 *
 * Driven out over a world that ends in its own curve (src/contract/edge.ts) the sun's shadows
 * fade with the bend's weight and are gone where the rover is on its own dome: shadows are
 * cast in the world as it stands, and the long ones of what stands near the rim reach the
 * bare ground out there at one bearing and not at the opposite one. With none, the two sides
 * of the carry are lit alike. (The lights themselves stay where they are: see `SKY_SINK`.)
 */
import * as THREE from 'three';
import { edge } from '../../core/edge';
import { SOLAR_COVER } from '../../render/screen';
import type { GameContext, QualitySettings, SkyLight, Vec3Like } from '../../types';
import { bakeEnvironment } from './environment';
import type { SkyLook } from './looks';
import { PLANET_DIRECTION, SUN_DIRECTION } from './shared';

/** Edge length of the shadow box per coverage level, metres. Level 0 is the driving view. */
const SHADOW_SPANS = [94, 220, 660] as const;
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
const FADE_MARK = 'zemanisterShadowEdge';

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
  readonly debug: {
    readonly environment: boolean;
    readonly radiance: number;
    readonly shadowResolution: number;
    readonly shadowTexel: number;
  };
  update(): void;
  applyQuality(settings: Readonly<QualitySettings>): void;
  /**
   * Take the light colours, levels and haze of a look. Only properties of the lights and the
   * fog that are already there change: adding, removing or hiding a light, or replacing the
   * fog, would make three rebuild every lit program.
   */
  apply(look: Readonly<SkyLook>): void;
  /**
   * Lightning: the fill brightens by `amount` (0: as the look has it). The fill's level only:
   * no light is added, so nothing is recompiled.
   */
  setFlash(amount: number): void;
  setEclipse(): void;
  /** The lights as they are now: live objects, for shaders that light themselves. */
  readonly light: SkyLight;
  /** Centre the shadows on `point` (read every frame, so a moving object is followed); null follows the rover. */
  setFocus(point: Vec3Like | null): void;
  dispose(): void;
}

/** How much brighter the fill is at the height of a full flash. */
const FLASH_FILL = 1.8;
/** The second light stands this far out along its direction: only the direction matters. */
const SHINE_DISTANCE = 100;

export function createLighting(ctx: GameContext): Lighting {
  const { scene, camera } = ctx;
  installShadowEdgeFade();

  // Intensities are in three's physical units: a white surface facing a light of intensity π renders as 1.
  // The colours and levels come from the look (see looks.ts); the three lights themselves never change.
  const sun = new THREE.DirectionalLight();
  sun.name = 'sun';
  const hemisphere = new THREE.HemisphereLight();
  hemisphere.name = 'sky-fill';
  // From wherever the look says (over the moon: where the Earth hangs): gives the faces turned
  // away from the sun some shape.
  const planetShine = new THREE.DirectionalLight();
  planetShine.name = 'planet-shine';
  const shineDirection = PLANET_DIRECTION.clone();
  planetShine.position.copy(shineDirection).multiplyScalar(SHINE_DISTANCE);

  // Somewhere sensible until the first update() moves the rig onto the rover.
  sun.position.copy(SUN_DIRECTION).multiplyScalar(SUN_DISTANCE);

  const shadow = sun.shadow;
  shadow.camera.near = SHADOW_NEAR;
  shadow.camera.far = SHADOW_FAR;
  const previousEnvironment = scene.environment;
  const previousIntensity = scene.environmentIntensity;
  let reflection: THREE.WebGLCubeRenderTarget | null = null;
  let probeTried = false;
  let fill = 1;
  let sunPower = 1;
  const fogColor = new THREE.Color();
  let flash = 0;
  let reflected = false;
  function updateFill(): void {
    // Split the indirect light between the coloured sky fill and the HDR probe.
    // Switching to a tier without the probe gives that energy back to the fill.
    const strength = fill * (1 + FLASH_FILL * flash) * (1 - 0.47 * SOLAR_COVER.value);
    // The probe contains a solar glint. As the sun fades, leave the local sky
    // and ground colours in charge, particularly around the black hole.
    const share = reflected ? THREE.MathUtils.smoothstep(sun.intensity, 1.1, 3.4) : 0;
    hemisphere.intensity = strength * (1 - 0.52 * share);
    scene.environmentIntensity = reflected ? 0.28 * strength * share : previousIntensity;
  }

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
    shadow.normalBias = texel * 1.28 + 0.004;
    shadow.bias = -(texel * 0.92 + 0.004) / (SHADOW_FAR - SHADOW_NEAR);
  };

  const pickLevel = (distance: number): number => {
    let next = Math.max(level, 0);
    while (next < LEVEL_UP.length && distance > LEVEL_UP[next]) next++;
    while (next > 0 && distance < LEVEL_UP[next - 1] * LEVEL_HYSTERESIS) next--;
    return next;
  };

  const applyQuality = (settings: Readonly<QualitySettings>): void => {
    if (!probeTried && settings.tier !== 'low') {
      probeTried = true;
      reflection = bakeEnvironment(ctx.renderer);
    }
    const probe = settings.tier === 'low' ? null : reflection;
    reflected = probe !== null;
    scene.environment = probe?.texture ?? previousEnvironment;
    updateFill();
    // Toggling castShadow (not just renderer.shadowMap.enabled) is what makes three rebuild the lit programs.
    sun.castShadow = settings.shadows;
    if (settings.shadows) {
      const size = Math.min(settings.shadowMapSize, ctx.renderer.capabilities.maxTextureSize);
      shadow.mapSize.set(size, size);
      // Keep the penumbra about the same size in metres at driving distance.
      shadow.radius = THREE.MathUtils.clamp(size / 1850, 1, 2.2);
    } else if (shadow.map) {
      shadow.map.dispose();
      shadow.map = null;
    }
    setLevel(Math.max(level, 0));
  };
  applyQuality(ctx.quality.settings);
  const restore = (): void => {
    // The reflection has no CPU image to re-upload after a context loss.
    reflection?.dispose();
    reflection = null;
    probeTried = false;
    applyQuality(ctx.quality.settings);
  };
  ctx.canvas.addEventListener('webglcontextrestored', restore);

  /** How dark the look's shadows are; what is drawn is this less the bend's weight (see the header). */
  let shadowStrength = 1;
  /** 1 on the plain, 0 where the rover is on its own dome. (A weight that is no number takes nothing away.) */
  const shadowShare = (): number => (edge.weight > 0 ? 1 - Math.min(edge.weight, 1) : 1);
  function setEclipse(): void {
    sun.intensity = sunPower * (1 - 0.966 * SOLAR_COVER.value);
    fog.color.copy(fogColor).multiplyScalar(1 - 0.80 * SOLAR_COVER.value);
    updateFill();
  }
  const apply = (look: Readonly<SkyLook>): void => {
    sun.color.copy(look.sunColor);
    sunPower = look.sunIntensity;
    shadowStrength = look.shadow;
    shadow.intensity = shadowStrength * shadowShare();
    hemisphere.color.copy(look.fillSky);
    hemisphere.groundColor.copy(look.fillGround);
    fill = look.fillIntensity;
    fogColor.copy(look.fog);
    setEclipse();
    planetShine.color.copy(look.shineColor);
    planetShine.intensity = look.shineIntensity;
    shineDirection.copy(look.shineDirection);
    planetShine.position.copy(shineDirection).multiplyScalar(SHINE_DISTANCE);
    fogNear = look.fogNear;
    fogFar = look.fogFar;
    // At once, not at the next update: a look can change while the game is paused.
    placeFog();
  };

  const light: SkyLight = {
    sunColor: sun.color,
    get sunIntensity() {
      return sun.intensity;
    },
    shineDirection,
    shineColor: planetShine.color,
    get shineIntensity() {
      return planetShine.intensity;
    },
    fogColor: fog.color,
  };

  return {
    debug: {
      get environment() { return reflected; },
      get radiance() { return reflected ? scene.environmentIntensity : 0; },
      get shadowResolution() { return shadow.map?.width ?? 0; },
      get shadowTexel() { return sun.castShadow ? texel : 0; },
    },
    applyQuality,
    apply,
    setEclipse,
    setFlash(amount) {
      flash = amount;
      updateFill();
    },
    light,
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

      // (A rover carried round its world takes the camera with it in the same step, so this
      // distance is the one it was: the level does not change for the frame of a carry.)
      const next = pickLevel(camera.position.distanceTo(focus));
      if (next !== level) setLevel(next);

      // A level of the shadow only: nothing is recompiled. Times 1 on the plain: the look's own.
      shadow.intensity = shadowStrength * shadowShare();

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
      ctx.canvas.removeEventListener('webglcontextrestored', restore);
      scene.remove(sun, sun.target, hemisphere, planetShine);
      scene.fog = previousFog;
      scene.environment = previousEnvironment;
      scene.environmentIntensity = previousIntensity;
      reflection?.dispose();
      sun.dispose();
      hemisphere.dispose();
      planetShine.dispose();
    },
  };
}

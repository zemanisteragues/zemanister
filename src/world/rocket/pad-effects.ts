/**
 * What a ship's engines do to the ground and the air around them: smoke and dust rolling out
 * across the pad at ignition and at touchdown, and the short trail a burn leaves below it.
 *
 * One pool of soft camera-facing puffs, drawn in a single call. Each puff carries its own tint
 * (grey regolith on the moon, rust on Mars: the caller says) and its own heat: a hot puff is
 * drawn as fire-lit glow that adds to the picture, and turns into ordinary smoke as it cools.
 *
 *   const fx = createPadEffects(ctx);
 *   fx.burst(groundPoint, { color: WORLDS.moon.dust });                  // ignition, touchdown
 *   fx.stream(groundPoint, dt, { color, strength: thrust * nearness });   // every frame near the ground
 *   fx.trail(nozzlePoint, dt, { strength: thrust });                      // every frame under thrust
 *   fx.setGround(-h);                                                     // every frame the world is sunk under a ship
 *   fx.update(dt);                                                        // every frame
 *
 * WHY `setGround`. A ship never climbs: the world leaves in the picture (contract/space.ts).
 * Smoke belongs to the world, not to the ship, so every puff in the air goes down with the
 * ground it rolled out on; left where it was thrown, it would hang beside the cabin's windows
 * and seem to climb with the ship.
 *
 * RULES. One draw call, only while a puff is alive; nothing allocated after it is made (the
 * options are read at once and not kept: a caller that streams every frame keeps one options
 * object and rewrites it, as the lab does). Counts follow `quality.settings.detail`; under
 * reduced motion there is half as much of it, moving half as fast. It hangs in the scene
 * itself and touches nothing of the rover, the camera or the audio: it can be made before they are.
 *
 * DEBUG: `alive` (puffs in the air). The flight's own is reached through its trips;
 * `window.__zemanister.systems.rocketlab.effects` is the review aid's, with `lab.burst()`.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { BEND_PARS, BEND_UNIFORM } from '../../render/bend';
import type { GameContext, System, Vec3Like } from '../../types';

/** Most puffs alive at once, at full detail. */
const MAX_PUFFS = 420;
/** Floats per puff: position, velocity, life left, life, size, growth, floor, heat, cooling, drag, tint, opacity. */
const STRIDE = 18;
const LIFE = 6;
const TOTAL = 7;
const SIZE = 8;
const GROW = 9;
const FLOOR = 10;
const HEAT = 11;
const COOL = 12;
const DRAG = 13;
const TINT = 14;

const VERTEX = /* glsl */ `
attribute vec4 aPuff; // world centre, radius
attribute vec4 aLook; // tint, opacity
attribute float aHeat;
varying vec2 vUv;
varying vec4 vLook;
varying float vHeat;
#include <fog_pars_vertex>
${BEND_PARS}
void main() {
	vUv = position.xy;
	vLook = aLook;
	vHeat = aHeat;
	vec4 centre = viewMatrix * vec4( aPuff.xyz, 1.0 );
	vec4 mvPosition = centre;
	mvPosition.xy += position.xy * aPuff.w;
	// The world's bend lowers the whole puff by the drop at its centre: it stays round. The haze is that of where it is.
	gl_Position = projectionMatrix * zemanisterBentAt( mvPosition, centre );
	#include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uFire;
varying vec2 vUv;
varying vec4 vLook;
varying float vHeat;
#include <fog_pars_fragment>
void main() {
	float r = length( vUv );
	float alpha = vLook.a * ( 1.0 - smoothstep( 0.5, 1.0, r ) );
	if ( alpha < 0.004 ) discard;
	// Sunlit crown, shaded underside: enough to give a puff some body.
	vec3 smoke = vLook.rgb * mix( 0.5, 1.0, clamp( vUv.y * 0.5 + 0.6, 0.0, 1.0 ) );
	vec3 color = mix( smoke, uFire * ( 1.25 - 0.55 * r ), vHeat );
	gl_FragColor = vec4( color, alpha );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	// Premultiplied: smoke covers what is behind it, and the hotter a puff the more it only adds.
	gl_FragColor.rgb *= gl_FragColor.a;
	gl_FragColor.a *= 1.0 - 0.85 * vHeat;
}
`;

export interface PadBurstOptions {
  /** Colour of the dust: the ground's (`WORLDS[id].dust`). Default the moon's. */
  color?: string;
  /** 0 … 1: how much, how fast. Default 1. */
  strength?: number;
  /** Radius of the ring it starts from, metres. Default 4.5 (out from under the Moon lander's 3.1 m hull, among its feet; the Mars ship's 6 m hull wants about 7.5). */
  radius?: number;
}

export interface PadTrailOptions {
  /** Colour of the smoke once it has cooled. Default a pale grey. */
  color?: string;
  /** 0 … 1: the throttle. Default 1. */
  strength?: number;
  /** Radius of the cluster of nozzles the trail comes from. Default 4 (the Moon lander's three bells stand within 1.5 m of its axis, the Mars ship's six within 5.5 m). */
  radius?: number;
  /** Velocity of whatever lays the trail, m/s: the puffs are left behind by it. */
  velocity?: Vec3Like;
  /** Height of the ground below, if it is near: the trail stays above it. */
  ground?: number;
}

export interface PadEffects extends System {
  /** One wave of smoke and dust thrown out along the ground from the point `at` on it. */
  burst(at: Vec3Like, opts?: PadBurstOptions): void;
  /** Call every frame while the engines blast the ground at `at`: smoke that keeps rolling out. */
  stream(at: Vec3Like, dt: number, opts?: PadBurstOptions): void;
  /** Call every frame while the engines burn, with the middle of the nozzle plane: a short-lived trail. */
  trail(at: Vec3Like, dt: number, opts?: PadTrailOptions): void;
  /**
   * Scene y of the ground the smoke lies on (0 until told otherwise). When it changes, every
   * puff in the air and the floor it rests on go by as much: the smoke sinks with a world that
   * is sunk under a ship, and comes back up with it. Call it with what the ship's `setGround` is given.
   */
  setGround(y: number): void;
  /** Puffs in the air right now. */
  readonly alive: number;
  /** Remove every puff at once (a trip cut short behind its curtain). */
  clear(): void;
  update(dt: number, elapsed?: number): void;
  dispose(): void;
}

const NO_OPTIONS = {};

export function createPadEffects(ctx: GameContext): PadEffects {
  const gentle = ctx.reducedMotion;
  const data = new Float32Array(MAX_PUFFS * STRIDE);
  let cursor = 0;
  let alive = 0;
  let streamDebt = 0;
  let trailDebt = 0;
  /** Where the ground under the smoke stands, as `setGround` last said. */
  let groundY = 0;

  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  quad.setIndex([0, 1, 2, 2, 1, 3]);
  const centres = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 4), 4);
  const looks = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 4), 4);
  const heats = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS), 1);
  for (const attribute of [centres, looks, heats]) attribute.setUsage(THREE.DynamicDrawUsage);
  quad.setAttribute('aPuff', centres);
  quad.setAttribute('aLook', looks);
  quad.setAttribute('aHeat', heats);
  quad.instanceCount = 1;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uFire: { value: new THREE.Color('#ff6a1e').multiplyScalar(1.7) } }]),
      // Outside the merge, which copies what it is given: this one is shared with every program.
      zemanisterBend: BEND_UNIFORM,
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    fog: true,
  });
  const mesh = new THREE.Mesh(quad, material);
  mesh.name = 'pad-effects';
  // Puffs are placed in scene coordinates by the shader: no bound would be right.
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  ctx.scene.add(mesh);
  // One empty puff is drawn for the first frames, so the program is compiled before it is needed.
  let warm = 0;
  mesh.onBeforeRender = () => {
    if (++warm >= 3) mesh.onBeforeRender = () => {};
  };

  // Colours arrive as strings every frame: each is parsed once.
  const tints = new Map<string, THREE.Color>();
  const tintOf = (color: string): THREE.Color => {
    let tint = tints.get(color);
    if (!tint) {
      tint = new THREE.Color(color);
      tints.set(color, tint);
    }
    return tint;
  };
  const pale = new THREE.Color(PALETTE.hull);
  const defaultDust = PALETTE.groundLight;
  const defaultSmoke = PALETTE.hullShade;

  /** How much of everything there is: detail, halved when motion is to be gentle. */
  const amount = (): number => Math.max(0.2, ctx.quality.settings.detail) * (gentle ? 0.5 : 1);
  const pace = gentle ? 0.5 : 1;

  const emit = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    grow: number,
    floor: number,
    heat: number,
    cool: number,
    drag: number,
    tint: THREE.Color,
    whiten: number,
    opacity: number,
  ): void => {
    // The pool shrinks with the detail level; the oldest puff makes way.
    const capacity = Math.max(48, Math.round(MAX_PUFFS * Math.min(1, ctx.quality.settings.detail)));
    if (cursor >= capacity) cursor = 0;
    const i = cursor * STRIDE;
    cursor++;
    if (data[i + LIFE] <= 0) alive++;
    data[i] = x;
    data[i + 1] = y;
    data[i + 2] = z;
    data[i + 3] = vx;
    data[i + 4] = vy;
    data[i + 5] = vz;
    data[i + LIFE] = life;
    data[i + TOTAL] = life;
    data[i + SIZE] = size;
    data[i + GROW] = grow;
    data[i + FLOOR] = floor;
    data[i + HEAT] = heat;
    data[i + COOL] = cool;
    data[i + DRAG] = drag;
    data[i + TINT] = tint.r + (pale.r - tint.r) * whiten;
    data[i + TINT + 1] = tint.g + (pale.g - tint.g) * whiten;
    data[i + TINT + 2] = tint.b + (pale.b - tint.b) * whiten;
    data[i + TINT + 3] = opacity;
  };

  /** One puff of the wave that rolls out along the ground. */
  const roll = (at: Vec3Like, radius: number, strength: number, tint: THREE.Color, hot: number): void => {
    const angle = Math.random() * 6.2832;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const r = radius * (0.35 + Math.random() * 0.75);
    const speed = (7 + Math.random() * 11) * (0.45 + 0.55 * strength) * pace;
    const size = (0.9 + Math.random() * 0.9) * (0.7 + 0.3 * strength);
    emit(
      at.x + c * r,
      at.y + size * 0.5,
      at.z + s * r,
      c * speed,
      (0.3 + Math.random() * 1.6) * pace,
      s * speed,
      2.6 + Math.random() * 2.6,
      size,
      1.6 + Math.random() * 1.3,
      at.y,
      hot * (0.45 + Math.random() * 0.45),
      1.1,
      1.1,
      tint,
      0.05 + Math.random() * 0.25,
      0.5 + Math.random() * 0.22,
    );
  };

  const sim = (dt: number): void => {
    const centre = centres.array as Float32Array;
    const look = looks.array as Float32Array;
    const heat = heats.array as Float32Array;
    let n = 0;
    for (let slot = 0; slot < MAX_PUFFS; slot++) {
      const i = slot * STRIDE;
      if (data[i + LIFE] <= 0) continue;
      data[i + LIFE] -= dt;
      if (data[i + LIFE] <= 0) {
        alive--;
        continue;
      }
      const drag = Math.exp(-data[i + DRAG] * dt);
      data[i + 3] *= drag;
      data[i + 4] *= drag;
      data[i + 5] *= drag;
      data[i] += data[i + 3] * dt;
      data[i + 1] += data[i + 4] * dt;
      data[i + 2] += data[i + 5] * dt;
      data[i + HEAT] = Math.max(0, data[i + HEAT] - data[i + COOL] * dt);

      const age = 1 - data[i + LIFE] / data[i + TOTAL];
      // Thrown out small and dense, it billows to several times its size while it thins.
      const size = data[i + SIZE] * (1 + data[i + GROW] * Math.sqrt(age));
      const floor = data[i + FLOOR] + size * 0.45;
      if (data[i + 1] < floor) {
        data[i + 1] = floor;
        if (data[i + 4] < 0) data[i + 4] = 0;
      }
      const thin = 1 - age;
      // The drawn puffs are packed to the front, so only the live ones are sent and drawn.
      centre[n * 4] = data[i];
      centre[n * 4 + 1] = data[i + 1];
      centre[n * 4 + 2] = data[i + 2];
      centre[n * 4 + 3] = size;
      look[n * 4] = data[i + TINT];
      look[n * 4 + 1] = data[i + TINT + 1];
      look[n * 4 + 2] = data[i + TINT + 2];
      look[n * 4 + 3] = data[i + TINT + 3] * Math.min(1, age / 0.06) * thin * Math.sqrt(thin);
      heat[n] = data[i + HEAT];
      n++;
    }
    centres.needsUpdate = true;
    looks.needsUpdate = true;
    heats.needsUpdate = true;
    quad.instanceCount = Math.max(1, n);
    if (n === 0) centre[3] = 0;
  };

  return {
    get alive() {
      return alive;
    },
    burst(at, opts = NO_OPTIONS as PadBurstOptions) {
      const strength = Math.min(1, Math.max(0, opts.strength ?? 1));
      const tint = tintOf(opts.color ?? defaultDust);
      const count = Math.max(6, Math.round(72 * strength * amount()));
      for (let i = 0; i < count; i++) roll(at, opts.radius ?? 4.5, strength, tint, 1);
    },
    stream(at, dt, opts = NO_OPTIONS as PadBurstOptions) {
      const strength = Math.min(1, Math.max(0, opts.strength ?? 1));
      if (strength <= 0.01) return;
      const tint = tintOf(opts.color ?? defaultDust);
      streamDebt = Math.min(12, streamDebt + 44 * strength * amount() * dt);
      while (streamDebt >= 1) {
        streamDebt--;
        roll(at, opts.radius ?? 4.5, strength, tint, 0.7);
      }
    },
    trail(at, dt, opts = NO_OPTIONS as PadTrailOptions) {
      const strength = Math.min(1, Math.max(0, opts.strength ?? 1));
      if (strength <= 0.01) return;
      const tint = tintOf(opts.color ?? defaultSmoke);
      const radius = opts.radius ?? 4;
      const v = opts.velocity;
      const floor = opts.ground ?? -1e5;
      trailDebt = Math.min(12, trailDebt + 30 * (0.4 + 0.6 * strength) * amount() * dt);
      while (trailDebt >= 1) {
        trailDebt--;
        const angle = Math.random() * 6.2832;
        const r = radius * Math.sqrt(Math.random());
        // Left behind by the ship, and blown down and outwards by the flames.
        const blast = (5 + Math.random() * 9) * (0.4 + 0.6 * strength) * pace;
        emit(
          at.x + Math.cos(angle) * r,
          // Further below a ship that is coming down, so that it does not sink into its own smoke.
          Math.max(floor + 1, at.y - 1.5 - Math.random() * 4 + Math.min(0, v ? v.y : 0) * 0.3),
          at.z + Math.sin(angle) * r,
          (v ? v.x * 0.25 : 0) + Math.cos(angle) * blast * 0.22,
          (v ? v.y * 0.25 : 0) - blast,
          (v ? v.z * 0.25 : 0) + Math.sin(angle) * blast * 0.22,
          1.1 + Math.random() * 0.9,
          1.5 + Math.random() * 1.1,
          1.9 + Math.random() * 0.9,
          floor,
          0.75 + Math.random() * 0.25,
          1.6,
          1.5,
          tint,
          0.35,
          0.28,
        );
      }
    },
    setGround(y) {
      const by = y - groundY;
      if (!Number.isFinite(by) || by === 0) return;
      groundY = y;
      if (alive === 0) return;
      for (let slot = 0; slot < MAX_PUFFS; slot++) {
        const i = slot * STRIDE;
        if (data[i + LIFE] <= 0) continue;
        data[i + 1] += by;
        data[i + FLOOR] += by;
      }
    },
    clear() {
      for (let slot = 0; slot < MAX_PUFFS; slot++) data[slot * STRIDE + LIFE] = 0;
      alive = 0;
      streamDebt = trailDebt = 0;
    },
    update(dt) {
      if (alive > 0) sim(dt);
      else if (quad.instanceCount !== 1 || (centres.array as Float32Array)[3] !== 0) {
        (centres.array as Float32Array)[3] = 0;
        centres.needsUpdate = true;
        quad.instanceCount = 1;
      }
      mesh.visible = alive > 0 || warm < 3;
    },
    dispose() {
      mesh.removeFromParent();
      quad.dispose();
      material.dispose();
      tints.clear();
    },
  };
}

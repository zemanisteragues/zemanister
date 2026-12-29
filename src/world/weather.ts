/**
 * Passing fronts on Earth, Mars and Pluto. The same gust bends the airborne grains,
 * pushes the chassis and feeds the wind bed. Displacement is integrated in world space,
 * then wrapped around the rover. The first world with a forecast prewarms a single
 * shared point cloud. Races and flights keep their own weather.
 */
import * as THREE from 'three';
import { WORLDS } from '../config';
import { tour } from '../core/tour';
import { compileAsDrawn } from '../render/prewarm';
import type { GameContext, WorldId } from '../types';
import { h } from '../ui/dom';
import { registerTool } from '../ui/tools';

const CLIMATES = {
  mars: { title: 'Sandstorm', color: new THREE.Color('#faad69'), haze: new THREE.Color('#cb774b'), fall: 1.6, size: 1.2, gust: 17 },
  earth: {
    title: 'Thunderstorm',
    color: new THREE.Color('#cee5ff'),
    haze: new THREE.Color('#627895'),
    fall: 18,
    size: 0.78,
    gust: -11,
  },
  pluto: { title: 'Snowfall', color: new THREE.Color('#fbfeff'), haze: new THREE.Color('#566087'), fall: 1.8, size: 0.13, gust: 6 },
};
type Climate = keyof typeof CLIMATES;
type Mode = 'auto' | 'off' | 'on';
const KEY = 'zemanister.weather.v1';
function climate(id: WorldId): Climate | null {
  return id === 'mars' || id === 'earth' || id === 'pluto' ? id : null;
}

function makeCloud(ctx: GameContext) {
  const geometry = new THREE.BufferGeometry();
  const count = 1800;
  const positions = new Float32Array(count * 3);
  let seed = 94;
  for (let i = 0; i < positions.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    positions[i] = (seed >>> 0) / 4294967296;
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const uniforms = {
    offset: { value: new THREE.Vector3() },
    tint: { value: new THREE.Color() },
    strength: { value: 0 },
    scale: { value: 1 },
    slant: { value: 0 },
    shape: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      uniform vec3 offset;
      uniform float scale, shape;
      varying float fade;
      varying float grain;
      void main(){
        vec3 span=vec3(44.,22.,44.);
        vec3 anchor=modelMatrix[3].xyz;
        vec3 local=mod(position*span+offset-anchor,span)-span*.5;
        vec4 eye=modelViewMatrix*vec4(local,1.);
        gl_Position=projectionMatrix*eye;
        // Mix sparse clouds with small grains in the same draw on Mars.
        grain=shape==2. && position.x<0.56 ? 1. : 0.;
        float size=mix(0.65+position.z*0.62,0.046,grain);
        gl_PointSize=clamp(size*scale/max(1.,-eye.z),1.,130.);
        fade=(1.-smoothstep(14.,22.,length(local)))*smoothstep(1.,4.,-eye.z);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float strength, shape, slant;
      varying float fade;
      varying float grain;
      void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        if (shape==1.) uv.x=(uv.x-uv.y*slant)*11.;
        float r=length(uv);
        if(r>1.)discard;
        float a=1.-smoothstep(shape==2.?0.:0.35,1.,r);
        gl_FragColor=vec4(tint,strength*fade*a*(1.+grain));
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.visible = false;
  points.frustumCulled = false;
  points.name = 'passing-weather';
  ctx.scene.add(points);
  void compileAsDrawn(ctx, points);
  return {
    points,
    uniforms,
    setCount(n: number) {
      geometry.setDrawRange(0, n);
    },
    dispose() {
      points.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

export function createWeather(ctx: GameContext) {
  const modes: Record<Climate, Mode> = { earth: 'auto', mars: 'auto', pluto: 'auto' };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    for (const key of Object.keys(modes) as Climate[]) if (['auto', 'on', 'off'].includes(saved[key])) modes[key] = saved[key];
  } catch {
    /* Defaults. */
  }
  let cloud: ReturnType<typeof makeCloud> | undefined;
  const debug = { modes, world: null as Climate | null, age: 0, strength: 0, wind: 0, thunder: 0 };
  let nextThunder = 0;
  let flashed = false;
  const wind = ctx.rover.addPush({
    grounded: 0.51,
    steer: 0.66,
    lever: 0.32,
    whip: 0.027,
    sample(_p, v, out) {
      if (debug.strength <= 0 || debug.world !== ctx.worlds.current.id || ctx.flight?.busy || ctx.activities.current || tour.on) return;
      const drag = 0.45 * debug.strength;
      out.x = drag * (debug.wind - v.x);
      out.z = drag * (0.35 * debug.wind - v.z);
    },
  });
  const remove = registerTool(ctx, {
    id: 'weather',
    title: 'Weather',
    kicker: 'Local forecast',
    description: 'Follow the forecast or bring in rain, blowing sand and snow.',
    mount(body, options) {
      body.append(
        h('p', {
          text: 'Auto brings a front through about every two minutes. Gusts turn the rover and push it in the air. Timed runs and flights keep their usual conditions.',
        }),
      );
      for (const key of Object.keys(modes) as Climate[]) {
        const world = WORLDS[key];
        const row = h('div', 'forecast-row', h('strong', { text: world.name + ' · ' + CLIMATES[key].title }));
        const choices = (['auto', 'off', 'on'] as const).map((mode, index) => {
          const button = h('button', {
            class: 'btn btn-ghost',
            text: ['Auto', 'Clear', 'Storm'][index],
            attrs: { type: 'button', 'data-weather': key + '-' + mode, 'aria-pressed': modes[key] === mode },
          });
          button.onclick = () => {
            modes[key] = mode;
            choices.forEach((b) => b.setAttribute('aria-pressed', String(button === b)));
            options.announce(world.name + ' · ' + button.textContent);
            try {
              localStorage.setItem(KEY, JSON.stringify(modes));
            } catch {
              /* Session only. */
            }
          };
          return button;
        });
        const here = ctx.worlds.current.id === key;
        const go = h('button', { class: 'btn btn-ghost', text: here ? 'Resume' : 'Visit ' + world.name });
        go.onclick = () => (here ? options.close() : ctx.events.emit('ui:travel', { id: world.port }));
        row.append(...choices);
        if (here || (ctx.worlds.canQuickTravel(key) && !ctx.flight?.busy)) row.append(go);
        else row.append(h('small', { text: 'Reach by flight' }));
        body.append(row);
      }
    },
  });
  function clear() {
    if (debug.strength && debug.world) ctx.sky.setWeather(0, CLIMATES[debug.world].haze);
    flashed = false;
    debug.strength = debug.wind = nextThunder = 0;
    if (cloud) cloud.points.visible = false;
  }
  function prepare(world: WorldId) {
    const id = climate(world);
    if (!cloud && id && modes[id] !== 'off') cloud = makeCloud(ctx);
  }
  prepare(ctx.worlds.current.id);
  const reset = ctx.events.on('world:change', ({ to }) => {
    clear();
    debug.age = 0;
    debug.world = null;
    prepare(to);
  });
  const windTone = { tone: 0 };
  const thunder = { volume: 0.55 };
  return {
    debug,
    update(dt: number) {
      const id = climate(ctx.worlds.current.id);
      debug.world = id;
      if (
        !id ||
        !ctx.state.started ||
        ctx.state.cinematic ||
        ctx.state.transit ||
        ctx.flight?.busy ||
        ctx.activities.current ||
        tour.on
      ) {
        if (debug.strength) clear();
        return;
      }
      const t = (debug.age += dt);
      const phase = t % 112;
      const target = modes[id] === 'on' ? 1 : modes[id] === 'off' ? 0 : Math.max(0, Math.min(1, (phase - 38) / 9, (86 - phase) / 12));
      const power = THREE.MathUtils.clamp(target, Math.max(0, debug.strength - dt), Math.min(1, debug.strength + dt * 0.6));
      if (!power) {
        clear();
        return;
      }
      if (!cloud) cloud = makeCloud(ctx);
      const cfg = CLIMATES[id];
      if (power !== debug.strength) ctx.sky.setWeather(power, cfg.haze);
      debug.strength = power;
      const dust = id === 'mars',
        rain = id === 'earth';
      const gust = (debug.wind = cfg.gust * (0.94 + 0.34 * Math.sin(t * 0.72) + 0.19 * Math.cos(t * 2.3)));
      const { points, uniforms: u } = cloud;
      const low = ctx.quality.settings.tier === 'low';
      const calm = ctx.reducedMotion;
      points.visible = true;
      points.position.copy(ctx.rover.position);
      points.position.y += 4;
      cloud.setCount(calm ? 420 : low ? 840 : 1800);
      const step = calm ? dt * 0.45 : dt;
      u.offset.value.x += step * gust;
      u.offset.value.z += step * gust * 0.35;
      u.offset.value.y -= step * cfg.fall;
      u.strength.value = (dust ? 0.33 : rain ? 0.62 : 0.9) * power;
      u.scale.value = cfg.size * ctx.canvas.height * (dust ? 2.2 : 1);
      u.shape.value = rain ? 1 : dust ? 2 : 0;
      u.slant.value = ((ctx.camera.matrixWorld.elements[0] + ctx.camera.matrixWorld.elements[2] * 0.35) * gust) / cfg.fall;
      u.tint.value.copy(cfg.color);
      windTone.tone = Math.abs(gust) / 24;
      ctx.audio.loop('wind', power * 0.95, windTone);
      if (!nextThunder) {
        nextThunder = t + 4;
        ctx.events.emit('ui:notice', { text: cfg.title + ' · Crosswind from the ' + (gust > 0 ? 'west' : 'east') });
      }
      if (rain && !calm && !flashed && power > 0.5 && nextThunder - t < 0.55) {
        ctx.sky.flash(0.32, 0.45);
        flashed = true;
      }
      if (rain && power > 0.5 && t > nextThunder) {
        ctx.audio.play('thunder', thunder);
        debug.thunder++;
        nextThunder = t + 7.5 + Math.sin(t) * 2;
        flashed = false;
      }
    },
    dispose() {
      clear();
      reset();
      remove();
      wind.remove();
      cloud?.dispose();
    },
  };
}

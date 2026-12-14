/**
 * Everything in the comms array that moves or changes brightness.
 *
 * Idle, the big dishes track the home planet and the station dishes sit tilted back, waiting.
 * Opening a channel (parking at a station) sends it out: the station's dish swings round to the
 * planet and a beam leaves it, pulses of light run down the station's cable to the mast, climb
 * its ladder of rungs, flash the three hoops, and rings of signal spread out from them.
 *
 * It is all drawn in a fixed handful of draw calls whatever the number of stations: one
 * instanced box mesh for every light, two instanced meshes for every dish, and (only while a
 * channel is open) the beam and the rings.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow, holo } from '../../materials';
import {
  DISH_FOCUS,
  DISH_LIFT,
  LIGHT,
  MAST,
  SIGNAL_BARS,
  STATION_DISH,
  buildDishHead,
  buildDishYoke,
  type Build,
} from './build';
import type { Layout } from './layout';
import { BAND_LINE, makeBandTexture, makeHaloTexture } from './signs';

/** Metres per second a pulse travels along a cable and up the mast. */
const SPEED = 20;
/** Metres from one pulse to the next. */
const WAVE = 16;
/** Elevation of a station dish while it waits. */
const STOW_PITCH = 1;
const BEAM_LENGTH = 48;
/** Metres between the pulses that travel out along the beam, and how fast they go. */
const BEAM_PULSE = 9;
const BEAM_SPEED = 16;
/** Width of the rings of signal that spread from the mast. */
const RING_REACH = 6.5;

export interface SignalState {
  /** Station whose channel is open, or -1. */
  focused: number;
  /** The rover is on the "say hello" beacon. */
  hello: boolean;
  /** The rover is inside the zone. */
  inZone: boolean;
}

export interface Signal {
  readonly object: THREE.Group;
  /** How open each station's channel is, 0 … 1, eased. */
  readonly levels: Float32Array;
  update(dt: number, elapsed: number, state: SignalState): void;
  /** Put out (or light again) the halo of lantern `index` of `build.lamps`: it was knocked off, or put back. */
  setLampLit(index: number, lit: boolean): void;
  dispose(): void;
}

export interface SignalOptions {
  /** Unit vector towards the home planet, in the zone frame. */
  planet: THREE.Vector3;
  /** The lit, vertex-coloured material the structures use. */
  paint: THREE.Material;
  reducedMotion: boolean;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _offset = new THREE.Vector3();
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);

const ease = (rate: number, dt: number): number => 1 - Math.exp(-dt * rate);

/**
 * three draws a double-sided transparent mesh twice, back faces then front, so that the two
 * blend in the right order. Additive light has no order, so one draw gives the same picture.
 */
export function singlePass<T extends THREE.Material>(material: T): T {
  material.forceSinglePass = true;
  return material;
}

/** Brightness left behind by the pulse that passed `reach` metres ago: full at its head, then a fading tail. */
function pulse(reach: number): number {
  const x = reach / WAVE;
  return (1 - (x - Math.floor(x))) ** 3;
}

/** A flat ring whose V runs from its inner to its outer edge, fading out towards the rim. */
function ringGeometry(inner: number, outer: number, segments: number): THREE.BufferGeometry {
  const geometry = new THREE.RingGeometry(inner, outer, segments, 4);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const color = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const v = (Math.hypot(position.getX(i), position.getZ(i)) - inner) / (outer - inner);
    uv.setXY(i, 0.5, v);
    // Clamped: a rim vertex a hair past 1 would raise a negative number to a power and paint NaN.
    color.fill(Math.max(0, 1 - v) ** 1.4, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geometry;
}

export function createSignal(build: Build, layout: Layout, options: SignalOptions): Signal {
  const { reducedMotion, planet } = options;
  const group = new THREE.Group();
  group.name = 'signal';
  const owned: { dispose(): void }[] = [];
  const stationCount = layout.stations.length;

  /* ----------------------------------------------------------- lights */

  // Dish lamps first and in dish order, so lamp `d` belongs to dish `d`.
  const specs = [...build.lights].sort((a, b) => a.kind - b.kind);
  const count = specs.length;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const lights = new THREE.InstancedMesh(box, glow('#ffffff', 1), count);
  lights.name = 'signal-lights';
  lights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const colors = new Float32Array(count * 3);
  lights.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
  lights.instanceColor.setUsage(THREE.DynamicDrawUsage);
  const kinds = new Uint8Array(count);
  const owners = new Int16Array(count);
  const along = new Float32Array(count);
  const shown = new Float32Array(count).fill(-1);
  specs.forEach((spec, i) => {
    kinds[i] = spec.kind;
    owners[i] = spec.owner;
    along[i] = spec.along;
    _q.setFromAxisAngle(Y_AXIS, spec.rotationY);
    lights.setMatrixAt(i, _m.compose(_p.set(...spec.position), _q, _s.set(...spec.scale)));
  });
  group.add(lights);
  owned.push(box, lights);

  const teal = new THREE.Color(PALETTE.accent2);
  const orange = new THREE.Color(PALETTE.accent);

  /* ----------------------------------------------------------- dishes */

  const dishes = build.dishes;
  const dishCount = dishes.length;
  const yokeGeometry = buildDishYoke().build();
  const headGeometry = buildDishHead(build.lod).build();
  const yokes = new THREE.InstancedMesh(yokeGeometry, options.paint, dishCount);
  const heads = new THREE.InstancedMesh(headGeometry, options.paint, dishCount);
  for (const mesh of [yokes, heads]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  yokes.name = 'dish-yokes';
  heads.name = 'dish-heads';
  owned.push(yokeGeometry, headGeometry, yokes, heads);

  const planetYaw = Math.atan2(-planet.x, -planet.z);
  const planetPitch = Math.atan2(planet.y, Math.hypot(planet.x, planet.z));
  const yaw = new Float32Array(dishCount);
  const pitch = new Float32Array(dishCount);
  const restYaw = new Float32Array(dishCount);
  /** Which dish stands on which station. */
  const dishOf = new Int16Array(Math.max(1, stationCount)).fill(-1);
  dishes.forEach((dish, d) => {
    if (dish.station >= 0) {
      dishOf[dish.station] = d;
      restYaw[d] = layout.stations[dish.station].frame.heading;
      yaw[d] = restYaw[d];
      pitch[d] = STOW_PITCH;
    } else {
      yaw[d] = planetYaw;
      pitch[d] = planetPitch;
    }
  });

  /** Write dish `d`'s yoke, head and lamp where its angles put them. */
  function poseDish(d: number): void {
    const dish = dishes[d];
    const scale = dish.scale;
    _qYaw.setFromAxisAngle(Y_AXIS, yaw[d]);
    _s.setScalar(scale);
    yokes.setMatrixAt(d, _m.compose(_p.set(dish.x, dish.pivot - DISH_LIFT * scale, dish.z), _qYaw, _s));
    _q.copy(_qYaw).multiply(_qPitch.setFromAxisAngle(X_AXIS, pitch[d]));
    heads.setMatrixAt(d, _m.compose(_p.set(dish.x, dish.pivot, dish.z), _q, _s));
    _offset.set(0, 0, (DISH_FOCUS + 0.2) * scale).applyQuaternion(_q);
    _s.setScalar(0.22 * scale);
    lights.setMatrixAt(d, _m.compose(_p.add(_offset), _q, _s));
  }
  for (let d = 0; d < dishCount; d++) poseDish(d);
  // Instances never leave their mounts, so the bounds taken now hold for good.
  yokes.computeBoundingSphere();
  heads.computeBoundingSphere();
  lights.computeBoundingSphere();

  // Only the lamps move among the lights: upload their part of the buffer, not all of it.
  const lampRange = { start: 0, count: dishCount * 16 };

  /* ------------------------------------------------- beam and signal rings */

  // A pencil of light down the dish's axis inside a faint sleeve. One scrolling texture puts
  // travelling pulses on the pencil and rings on the sleeve, so the signal visibly leaves.
  const beamBand = makeBandTexture(0.05, 0.42);
  beamBand.repeat.set(1, BEAM_LENGTH / BEAM_PULSE);
  const beamMaterial = singlePass(holo(PALETTE.accent2, 1).clone());
  beamMaterial.map = beamBand;
  beamMaterial.vertexColors = true;
  const beamNear = -DISH_FOCUS * STATION_DISH.scale;
  const beamGeometry = (() => {
    const core = new THREE.CylinderGeometry(0.3, 0.07, BEAM_LENGTH, 6, 12, true);
    const sleeve = new THREE.CylinderGeometry(1.9, 0.7, BEAM_LENGTH, 20, 12, true);
    const parts = [core, sleeve];
    const total = core.getAttribute('position').count + sleeve.getAttribute('position').count;
    const position = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2);
    const color = new Float32Array(total * 3);
    const index: number[] = [];
    let base = 0;
    parts.forEach((part, n) => {
      part.rotateX(-Math.PI / 2);
      part.translate(0, 0, -BEAM_LENGTH / 2 - beamNear);
      const p = part.getAttribute('position');
      const t = part.getAttribute('uv');
      position.set(p.array as Float32Array, base * 3);
      uv.set(t.array as Float32Array, base * 2);
      for (let i = 0; i < p.count; i++) {
        // The pencil is driven hard so it still shows between pulses; both fade out with distance.
        const fade = Math.max(0, 1 - t.getY(i)) ** 1.5 * (n === 0 ? 6 : 1);
        color.fill(fade, (base + i) * 3, (base + i) * 3 + 3);
      }
      for (const i of part.getIndex()?.array ?? []) index.push(base + i);
      base += p.count;
      part.dispose();
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setIndex(index);
    return geometry;
  })();
  const beam = new THREE.Mesh(beamGeometry, beamMaterial);
  beam.name = 'signal-beam';
  beam.visible = false;
  group.add(beam);
  owned.push(beamBand, beamMaterial, beamGeometry);

  interface Ripple {
    mesh: THREE.Mesh;
    material: THREE.MeshBasicMaterial;
    band: THREE.Texture;
    /** Height above the mast's foot at which a pulse sets this ring off. */
    climb: number;
    strength: number;
  }
  const ripples: Ripple[] = [];
  function addRipple(inner: number, y: number, climb: number, segments: number, strength: number): void {
    const band = makeBandTexture(0, 0.16);
    const material = singlePass(holo(PALETTE.accent2, 1).clone());
    material.map = band;
    material.vertexColors = true;
    const geometry = ringGeometry(inner, inner + RING_REACH, segments);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(layout.mast.x, y, layout.mast.z);
    mesh.visible = false;
    mesh.name = 'signal-ring';
    group.add(mesh);
    ripples.push({ mesh, material, band, climb, strength });
    owned.push(band, material, geometry);
  }
  if (!reducedMotion) {
    // Along the ground from the foot of the mast, where it is always in the driver's view …
    addRipple(2.6, 0.11, 0, build.lod === 0 ? 32 : 48, 0.5);
    // … and from the hoops, as many as the detail level affords.
    const hoops = build.lod === 2 ? [0, 1, 2] : build.lod === 1 ? [1, 2] : [2];
    for (const j of hoops) addRipple(MAST.rings[j].radius + 0.15, MAST.rings[j].y, MAST.rings[j].y - MAST.foot, 40, 0.75);
  }

  /* ------------------------------------------------- beacon flare and halos */

  const halo = makeHaloTexture();
  const flareMaterial = new THREE.SpriteMaterial({
    map: halo,
    color: PALETTE.accent,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const flare = new THREE.Sprite(flareMaterial);
  flare.position.set(layout.mast.x, MAST.height, layout.mast.z);
  group.add(flare);
  owned.push(halo, flareMaterial);

  /** One point per lantern; a lantern that is out has its point parked far under the ground. */
  let haloAt: THREE.BufferAttribute | null = null;
  if (build.lamps.length > 0 && build.lod > 0) {
    const geometry = new THREE.BufferGeometry();
    haloAt = new THREE.Float32BufferAttribute(build.lamps.flatMap((lamp) => [lamp.x, lamp.y, lamp.z]), 3);
    geometry.setAttribute('position', haloAt);
    // Fixed now, round the lanterns as they stand: a parked point must not stretch it.
    geometry.computeBoundingSphere();
    const material = new THREE.PointsMaterial({
      map: halo,
      color: PALETTE.accent3,
      // Point sizes are in units of a 90° field of view; this comes out about 1.7 m across in ours.
      size: 4.4,
      sizeAttenuation: true,
      opacity: 0.42,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const points = new THREE.Points(geometry, material);
    points.name = 'lamp-halos';
    group.add(points);
    owned.push(geometry, material);
  }

  /* ------------------------------------------------------------ state */

  const levels = new Float32Array(Math.max(1, stationCount));
  /** Seconds each channel has been open. */
  const since = new Float32Array(Math.max(1, stationCount));
  const cableLength = Float32Array.from(layout.stations, (station) => station.cableLength);
  const bars = new Float32Array(SIGNAL_BARS).fill(0.3);
  let focused = -1;
  /** The station whose signal the mast is carrying: the open channel, or the last one while it fades. */
  let lead = -1;
  let hello = 0;
  let fill = 0;
  let beamLevel = 0;
  let aligned = false;

  function setLight(i: number, tint: THREE.Color, intensity: number): boolean {
    if (Math.abs(intensity - shown[i]) < 0.004) return false;
    shown[i] = intensity;
    colors[i * 3] = tint.r * intensity;
    colors[i * 3 + 1] = tint.g * intensity;
    colors[i * 3 + 2] = tint.b * intensity;
    return true;
  }

  function update(dt: number, elapsed: number, state: SignalState): void {
    /* Channels. */
    if (state.focused !== focused) {
      focused = state.focused < stationCount ? state.focused : -1;
      if (focused >= 0) {
        since[focused] = 0;
        if (lead !== focused) beamLevel = 0;
        lead = focused;
      }
    }
    const k = ease(4.5, dt);
    for (let i = 0; i < stationCount; i++) {
      const target = i === focused ? 1 : 0;
      levels[i] += (target - levels[i]) * k;
      if (Math.abs(target - levels[i]) < 0.002) levels[i] = target;
      if (levels[i] > 0) since[i] += dt;
    }
    hello += ((state.hello ? 1 : 0) - hello) * k;
    if (hello < 0.002) hello = 0;
    fill = state.inZone ? Math.min(SIGNAL_BARS, fill + dt * 7) : 0;

    const leadLevel = lead >= 0 ? levels[lead] : 0;
    if (leadLevel === 0 && lead !== focused) lead = -1;
    /** How far the first pulse has got past the foot of the mast; negative while it is still on its way. */
    const arrived = lead >= 0 ? SPEED * since[lead] - cableLength[lead] : -1;
    const searching = Math.floor((elapsed * 1.1) % (SIGNAL_BARS + 1));
    // The warning beacon: a double flash every 2.4 s, or a slow swell when motion is reduced.
    const beat = (elapsed % 2.4) / 2.4;
    const flash = reducedMotion ? 0.45 + 0.2 * Math.sin(elapsed * 0.8) : beat < 0.06 || (beat > 0.13 && beat < 0.19) ? 1 : 0;

    /* Lights. */
    let dirty = false;
    let beacon = 0;
    for (let i = 0; i < count; i++) {
      const owner = owners[i];
      switch (kinds[i]) {
        case LIGHT.dish: {
          const level = owner >= 0 ? 1.25 + levels[owner] * 2.4 : 1.4 + leadLevel * 0.9;
          dirty = setLight(i, teal, level) || dirty;
          break;
        }
        case LIGHT.trace: {
          const level = levels[owner];
          let value = 0.3;
          if (level > 0) {
            const reach = SPEED * since[owner] - along[i];
            if (reducedMotion) value += level * 1.3;
            else if (reach >= 0) value += level * (0.3 + 2.4 * pulse(reach));
          }
          dirty = setLight(i, teal, value) || dirty;
          break;
        }
        case LIGHT.rung: {
          let value = 0.22;
          if (leadLevel > 0) {
            const reach = arrived - (along[i] - MAST.foot);
            if (reducedMotion) value += leadLevel * 1.3;
            else if (reach >= 0) value += leadLevel * (0.25 + 2.5 * pulse(reach));
          }
          dirty = setLight(i, teal, value) || dirty;
          break;
        }
        case LIGHT.ring: {
          let value = 1.45 + (reducedMotion ? 0 : 0.1 * Math.sin(elapsed * 0.8 - owner * 0.9));
          if (leadLevel > 0) {
            const reach = arrived - (along[i] - MAST.foot);
            if (reducedMotion) value += leadLevel * 0.9;
            else if (reach >= 0) value += leadLevel * 2.2 * pulse(reach);
          }
          dirty = setLight(i, orange, value) || dirty;
          break;
        }
        case LIGHT.strip: {
          let value = 1.05 + (reducedMotion ? 0 : 0.1 * Math.sin(elapsed * 1.1 - owner * 0.7));
          value += levels[owner] * (1.5 + (reducedMotion ? 0 : 0.25 * Math.sin(elapsed * 7)));
          // At the hello beacon the stations beckon in turn, left to right.
          if (hello > 0) value += hello * (reducedMotion ? 0.5 : 1.3 * Math.max(0, Math.sin(elapsed * 3.2 - owner * 0.9)) ** 2);
          dirty = setLight(i, orange, value) || dirty;
          break;
        }
        case LIGHT.bar: {
          // Full signal inside the zone; outside, the bars count up over and over, searching.
          const lit = state.inZone ? fill > owner : reducedMotion || owner < searching;
          const target = lit ? (state.inZone ? 1.75 : 1.4) : 0.24;
          bars[owner] += (target - bars[owner]) * ease(12, dt);
          dirty = setLight(i, orange, bars[owner]) || dirty;
          break;
        }
        default: {
          beacon = 0.35 + 2.6 * flash;
          if (leadLevel > 0 && !reducedMotion) {
            const reach = arrived - (along[i] - MAST.foot);
            if (reach >= 0) beacon = Math.max(beacon, 0.35 + leadLevel * 3 * pulse(reach));
          }
          dirty = setLight(i, orange, beacon) || dirty;
        }
      }
    }
    if (dirty && lights.instanceColor) lights.instanceColor.needsUpdate = true;
    const glare = Math.min(1, beacon / 2.95);
    flareMaterial.opacity = 0.12 + glare * 0.7;
    flare.scale.setScalar(1.3 + glare * 2.8);

    /* Dishes. */
    const turn = ease(2.4, dt);
    let moved = false;
    for (let d = 0; d < dishCount; d++) {
      const station = dishes[d].station;
      let toYaw: number;
      let toPitch: number;
      if (station >= 0 && station !== focused) {
        toYaw = restYaw[d] + (reducedMotion ? 0 : 0.3 * Math.sin(elapsed * 0.21 + d * 1.9));
        toPitch = STOW_PITCH + (reducedMotion ? 0 : 0.07 * Math.sin(elapsed * 0.33 + d * 2.6));
      } else if (station >= 0 || focused >= 0 || reducedMotion) {
        toYaw = planetYaw;
        toPitch = planetPitch;
      } else {
        // Tracking: a slow hunt around the planet.
        toYaw = planetYaw + 0.2 * Math.sin(elapsed * 0.13 + d * 2.3);
        toPitch = planetPitch + 0.06 * Math.sin(elapsed * 0.19 + d * 1.1);
      }
      const swing = toYaw - yaw[d];
      const dYaw = Math.atan2(Math.sin(swing), Math.cos(swing));
      const dPitch = toPitch - pitch[d];
      if (station === focused && station >= 0) aligned = Math.abs(dYaw) + Math.abs(dPitch) < 0.16;
      if (Math.abs(dYaw) + Math.abs(dPitch) < 1e-4) continue;
      yaw[d] += dYaw * turn;
      pitch[d] += dPitch * turn;
      poseDish(d);
      moved = true;
    }
    if (moved) {
      yokes.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
      if (lights.instanceMatrix.updateRanges.length === 0) lights.instanceMatrix.updateRanges.push(lampRange);
      lights.instanceMatrix.needsUpdate = true;
    }

    /* Beam: on once the dish has come round, off the moment the channel closes. */
    beamLevel += ((focused >= 0 && aligned ? 1 : 0) - beamLevel) * ease(focused >= 0 ? 3 : 7, dt);
    const leadDish = lead >= 0 ? dishOf[lead] : -1;
    beam.visible = beamLevel > 0.004 && leadDish >= 0;
    if (beam.visible) {
      const dish = dishes[leadDish];
      beam.position.set(dish.x, dish.pivot, dish.z);
      beam.quaternion.setFromAxisAngle(Y_AXIS, yaw[leadDish]).multiply(_qPitch.setFromAxisAngle(X_AXIS, pitch[leadDish]));
      beamMaterial.opacity = 0.55 * beamLevel;
      beamBand.offset.y = reducedMotion ? 0.3 : 1 - ((elapsed * (BEAM_SPEED / BEAM_PULSE)) % 1);
    }

    /* Rings of signal, each set off as a pulse passes its height on the mast. */
    for (let r = 0; r < ripples.length; r++) {
      const ripple = ripples[r];
      const reach = arrived - ripple.climb;
      ripple.mesh.visible = leadLevel > 0.004 && reach >= 0;
      if (!ripple.mesh.visible) continue;
      const x = reach / WAVE;
      ripple.band.offset.y = BAND_LINE - (x - Math.floor(x));
      ripple.material.opacity = ripple.strength * leadLevel * Math.min(1, reach / 3);
    }
  }

  return {
    object: group,
    levels,
    update,
    setLampLit(index, lit) {
      const lamp = build.lamps[index];
      if (!haloAt || !lamp) return;
      haloAt.setY(index, lit ? lamp.y : -1e4);
      haloAt.needsUpdate = true;
    },
    dispose() {
      for (const item of owned) item.dispose();
      owned.length = 0;
    },
  };
}

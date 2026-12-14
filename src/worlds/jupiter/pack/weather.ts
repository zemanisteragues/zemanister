/**
 * What lies under and round the decks: the cloud sea, the cloud tops that drift past below
 * the kerbs, the Red Storm, its lightning and the thunder.
 *
 * The sky paints nothing under the horizon, so all of it is real geometry:
 *  - THE SEA: one flat disc far below, drawn by a small shader of its own. Bands of cream,
 *    ochre and rust slide east and west past one another, and round the storm's eye they are
 *    wound into a spiral. It fades into the haze long before its edge.
 *  - THE CLOUD TOPS: low-poly heaps in the kit's paint, one instanced mesh. Lanes of them
 *    drift in opposite directions between the sea and the decks, which is what gives the
 *    depth its parallax; a tuft stands still under every stalk of sky kelp, so the kelp rises
 *    out of cloud and not out of nothing.
 *  - THE STORM: heaps along three trailing arms round a dark eye, turning as one group.
 *  - LIGHTNING: the sky flashes by its own clock ('sky:flash'). Each flash shows a bolt in
 *    the storm's eye and lights it from inside, and the thunder follows. With reduced motion
 *    the sky does not flash: the eye then glows slowly now and then, with a distant roll.
 *
 * World level: it is seen from every deck and it feeds the weather loops of the sound bed,
 * which a sleeping site would let go of.
 */
import * as THREE from 'three';
import type { AudioSystem, GameContext, System } from '../../../types';
import { glow, holo } from '../../../world/materials';
import { Sculpt, paintMaterial } from '../../../world/props';
import { CENTER, SEA_Y, STORM, TONE, WORLD } from './layout';

const TAU = Math.PI * 2;

/** Half the length of a drifting lane, metres: a heap that leaves one end comes back at the other, deep in the haze. */
const SPAN = 640;
/** Where a heap starts to shrink before it wraps. */
const FADE = 70;
/** Seconds for the storm to turn once. */
export const STORM_TURN = 260;
/** How tightly its arms are wound: radians per e-fold of radius. The sea's shader winds its own spiral by the same number. */
const WIND = 2.3;
const EYE = 0.2;

const SEA_VERTEX = /* glsl */ `
  varying vec2 vAt;
  #include <fog_pars_vertex>
  void main() {
    // Metres from the world's centre: small numbers, a thousand metres from the scene's origin.
    vAt = position.xz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const SEA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCream;
  uniform vec3 uOchre;
  uniform vec3 uRust;
  uniform vec3 uUmber;
  uniform vec3 uStormTone;
  uniform vec3 uStormDeep;
  uniform vec4 uStorm; // x, z from the centre; radius; how far it has turned
  uniform vec4 uBolt;  // x, z from the centre; reach; strength
  uniform float uFlash;
  varying vec2 vAt;
  #include <fog_pars_fragment>

  float hash(vec2 p) {
    p = fract(p * vec2(0.1031, 0.1030));
    p += dot(p, p.yx + 33.33);
    return fract((p.x + p.y) * p.x);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // Three flat tones, like the clouds overhead.
  float tones(float v) {
    float s = clamp(v, 0.0, 0.999) * 3.0;
    return (floor(s) + smoothstep(0.38, 0.62, fract(s))) / 2.5;
  }

  void main() {
    // Bands lie east to west; their edges wander.
    float wander = (noise(vAt * 0.0042) - 0.5) * 150.0 + (noise(vAt * 0.013 + 7.3) - 0.5) * 36.0;
    float lane = (vAt.y + wander) / 118.0;
    float k = floor(lane);
    float across = fract(lane);
    // Neighbours slide opposite ways, each at its own pace.
    float way = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
    float along = vAt.x - way * (2.6 + 3.4 * hash(vec2(k, 3.7))) * uTime;
    float streak = noise(vec2(along * 0.0052, lane * 2.6)) * 0.62 + noise(vec2(along * 0.017, lane * 7.0 + 4.0)) * 0.38;
    float tone = tones(streak + 0.14 * sin(across * 6.2832));
    float pick = mod(k, 4.0);
    vec3 dark = pick < 0.5 ? uOchre : pick < 1.5 ? uRust : pick < 2.5 ? uOchre : uUmber;
    vec3 pale = pick < 0.5 ? uCream : pick < 1.5 ? uOchre : pick < 2.5 ? uCream : uRust;
    vec3 color = mix(dark, pale, tone);
    // A thin shear line where two bands meet.
    color *= 0.86 + 0.14 * smoothstep(0.0, 0.07, min(across, 1.0 - across));

    // The storm: the bands are wound round its eye.
    vec2 q = vAt - uStorm.xy;
    float r = length(q) / uStorm.z;
    float inside = 1.0 - smoothstep(0.82, 1.12, r + (noise(vAt * 0.011) - 0.5) * 0.22);
    if (inside > 0.0) {
      float angle = atan(q.y, q.x) + uStorm.w - ${WIND.toFixed(2)} * log(max(r, 0.04) / ${EYE.toFixed(2)});
      float arm = 0.5 + 0.5 * cos(angle * 3.0);
      arm = tones(arm * 0.8 + 0.2 * noise(vec2(angle * 2.0, r * 9.0)));
      vec3 swirl = mix(uStormDeep, uStormTone, arm);
      swirl = mix(swirl, uRust, smoothstep(0.55, 1.0, r) * 0.6);
      // The eye itself: dark, with a pale collar.
      swirl = mix(swirl, uStormDeep * 0.5, 1.0 - smoothstep(${(EYE * 0.75).toFixed(3)}, ${EYE.toFixed(3)}, r));
      swirl = mix(swirl, uCream, 0.35 * (1.0 - smoothstep(0.0, 0.035, abs(r - ${(EYE * 1.12).toFixed(3)}))));
      color = mix(color, swirl, inside);
    }

    // Lightning: the whole sea answers the sky's flash a little, the eye a lot.
    vec2 d = vAt - uBolt.xy;
    color *= 1.0 + 0.35 * uFlash;
    color += vec3(0.82, 0.93, 1.0) * (uBolt.w * exp(-dot(d, d) / (uBolt.z * uBolt.z)));

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/**
 * One heap of cloud: a wide low lump with smaller ones crowding its top and its flanks, flat
 * underneath like a cumulus. White, to be tinted by instance. About 170 triangles.
 */
function heapGeometry(): THREE.BufferGeometry {
  const s = new Sculpt();
  const lumps: readonly (readonly [number, number, number, number, number])[] = [
    [0, 0, 0, 0.5, 1],
    [0.34, 0.02, 0.12, 0.3, 0],
    [-0.33, 0.0, -0.1, 0.28, 0],
    [0.05, 0.02, -0.33, 0.25, 0],
    [-0.1, 0.03, 0.34, 0.24, 0],
    [0.12, 0.2, 0.02, 0.26, 0],
  ];
  for (const [x, y, z, radius, detail] of lumps) s.add(new THREE.IcosahedronGeometry(radius, detail), '#ffffff', { p: [x, y, z], s: [1, 0.62, 1] });
  return s.build();
}

/** A jagged stroke from `top` down to the sea, thick enough to read from the balcony. */
function boltGeometry(seed: number, top: number): THREE.BufferGeometry {
  const s = new Sculpt();
  let state = seed;
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const steps = 6;
  let x = 0;
  let z = 0;
  for (let i = 0; i < steps; i++) {
    const y0 = top + ((SEA_Y - top) * i) / steps;
    const y1 = top + ((SEA_Y - top) * (i + 1)) / steps;
    const nx = x + (random() - 0.5) * 16;
    const nz = z + (random() - 0.5) * 16;
    const width = 2.6 - i * 0.25;
    s.beam([x, y0, z], [nx, y1, nz], width, width, '#ffffff');
    // A short fork off every second kink.
    if (i % 2 === 1) s.beam([nx, y1, nz], [nx + (random() - 0.5) * 22, y1 - 7, nz + (random() - 0.5) * 22], 1.2, 1.2, '#ffffff');
    x = nx;
    z = nz;
  }
  return s.build();
}

export interface Weather extends System {
  /** For checks: heaps drawn now (drifting and still), heaps of the storm, and flashes answered so far. */
  readonly counts: { heaps: number; storm: number; flashes: number };
  /**
   * Ask the storm for a stroke now (the bell on the Eye Balcony). The sky flashes, which is
   * answered like any other flash; with reduced motion the eye glows instead. Not more often
   * than every few seconds. Answers whether it struck.
   */
  call(): boolean;
}

/**
 * `tufts`: where a still heap stands (under each stalk of sky kelp): scene x and z, and the
 * height of its middle.
 */
export function createWeather(ctx: GameContext, tufts: readonly { x: number; z: number; y: number }[]): Weather {
  const still = ctx.reducedMotion;
  const root = new THREE.Group();
  root.name = 'jupiter-weather';
  // Seen from every deck and far larger than anything the far-cull judges.
  root.userData.selfCulled = true;
  ctx.scene.add(root);

  /* ------------------------------------------------------------------ sea */
  const seaGeometry = new THREE.CircleGeometry(1500, 40);
  seaGeometry.rotateX(-Math.PI / 2);
  const bolt = new THREE.Vector4(STORM.x - CENTER.x, STORM.z - CENTER.z, 62, 0);
  const storm = new THREE.Vector4(STORM.x - CENTER.x, STORM.z - CENTER.z, STORM.radius, 0);
  const seaMaterial = new THREE.ShaderMaterial({
    name: 'JupiterCloudSea',
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uCream: { value: new THREE.Color(TONE.cream) },
        uOchre: { value: new THREE.Color(TONE.ochre) },
        uRust: { value: new THREE.Color(TONE.rust) },
        uUmber: { value: new THREE.Color(TONE.umber) },
        uStormTone: { value: new THREE.Color(TONE.storm) },
        uStormDeep: { value: new THREE.Color(TONE.stormDeep) },
        uStorm: { value: storm },
        uBolt: { value: bolt },
        uFlash: { value: 0 },
      },
    ]),
    vertexShader: SEA_VERTEX,
    fragmentShader: SEA_FRAGMENT,
    fog: true,
  });
  // `merge` clones what it is given: the vectors the frame writes to are these.
  const seaUniforms = seaMaterial.uniforms;
  const seaStorm = seaUniforms.uStorm.value as THREE.Vector4;
  const seaBolt = seaUniforms.uBolt.value as THREE.Vector4;
  const sea = new THREE.Mesh(seaGeometry, seaMaterial);
  sea.name = 'jupiter-cloud-sea';
  sea.position.set(CENTER.x, SEA_Y, CENTER.z);
  root.add(sea);

  /* ---------------------------------------------------------------- heaps */
  const heap = heapGeometry();
  const paint = paintMaterial();
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();
  let seed = 90210;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const bandTones = [TONE.cream, TONE.ochre, TONE.cream, TONE.rust, TONE.ochre, TONE.umber];

  // Lanes of drifting heaps, each lane its own way, pace and tone.
  const LANES = 13;
  const PER_LANE = 13;
  const drifting = LANES * PER_LANE;
  const total = drifting + tufts.length;
  const heaps = new THREE.InstancedMesh(heap, paint, total);
  heaps.name = 'jupiter-cloud-tops';
  heaps.frustumCulled = false;
  /** Per drifting heap: where it starts along its lane, its pace, and the five numbers of its turned, scaled basis. */
  const drift = new Float32Array(drifting * 7);
  const order: number[] = [];
  for (let i = 0; i < drifting; i++) order.push(i);
  // Shuffled, so that drawing fewer of them at lower detail thins every lane alike.
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let lane = 0; lane < LANES; lane++) {
    const way = lane % 2 === 0 ? 1 : -1;
    const pace = way * (1.6 + 2.6 * random());
    const z = (lane - (LANES - 1) / 2) * 92;
    for (let n = 0; n < PER_LANE; n++) {
      const slot = order[lane * PER_LANE + n];
      const wide = 18 + 24 * random();
      const turn = random() * TAU;
      const sx = wide * (0.8 + 0.5 * random());
      const sz = wide * (0.8 + 0.5 * random());
      const o = slot * 7;
      drift[o] = ((n + random() * 0.8) / PER_LANE) * SPAN * 2 - SPAN;
      drift[o + 1] = pace * (0.85 + 0.3 * random());
      drift[o + 2] = Math.cos(turn) * sx;
      drift[o + 3] = -Math.sin(turn) * sx;
      drift[o + 4] = wide * (0.22 + 0.14 * random());
      drift[o + 5] = Math.sin(turn) * sz;
      drift[o + 6] = Math.cos(turn) * sz;
      // Deep enough that the tallest stays under the kelp tufts and well under the decks.
      const y = -30 - 34 * random();
      matrix.set(drift[o + 2], 0, drift[o + 5], CENTER.x + drift[o], 0, drift[o + 4], 0, y, drift[o + 3], 0, drift[o + 6], CENTER.z + z + (random() - 0.5) * 60, 0, 0, 0, 1);
      heaps.setMatrixAt(slot, matrix);
      color.set(bandTones[lane % bandTones.length]).multiplyScalar(0.82 + 0.3 * random());
      heaps.setColorAt(slot, color);
    }
  }
  tufts.forEach((tuft, i) => {
    const wide = 8 + 4 * random();
    const turn = random() * TAU;
    matrix.makeRotationY(turn).scale(new THREE.Vector3(wide, 5.5 + 2 * random(), wide * (0.8 + 0.4 * random()))).setPosition(tuft.x, tuft.y, tuft.z);
    heaps.setMatrixAt(drifting + i, matrix);
    // A shade under the drifting heaps' cream: these stand in full sun right beside the kerbs.
    color.set(i % 3 === 0 ? TONE.ochre : TONE.cream).multiplyScalar(0.72 + 0.16 * random());
    heaps.setColorAt(drifting + i, color);
  });
  heaps.instanceMatrix.needsUpdate = true;
  if (heaps.instanceColor) heaps.instanceColor.needsUpdate = true;
  root.add(heaps);

  /* ---------------------------------------------------------------- storm */
  const pivot = new THREE.Group();
  pivot.name = 'jupiter-red-storm';
  pivot.position.set(STORM.x, 0, STORM.z);
  root.add(pivot);
  const ARMS = 3;
  const PER_ARM = 17;
  const WALL = 11;
  const stormCount = ARMS * PER_ARM + WALL;
  const swirl = new THREE.InstancedMesh(heap, paint, stormCount);
  swirl.name = 'jupiter-storm-heaps';
  swirl.frustumCulled = false;
  const deep = new THREE.Color(TONE.storm);
  const outer = new THREE.Color(TONE.ochre);
  const scale = new THREE.Vector3();
  let placed = 0;
  // The wall round the eye: the tallest heaps of the storm.
  for (let i = 0; i < WALL; i++) {
    const a = (i / WALL) * TAU + random() * 0.2;
    const r = STORM.radius * (EYE * 1.45 + 0.05 * random());
    const wide = 40 + 12 * random();
    matrix.makeRotationY(random() * TAU).scale(scale.set(wide, 19 + 6 * random(), wide)).setPosition(Math.cos(a) * r, SEA_Y + 10, Math.sin(a) * r);
    swirl.setMatrixAt(placed, matrix);
    swirl.setColorAt(placed++, color.copy(deep).multiplyScalar(0.8 + 0.3 * random()));
  }
  for (let arm = 0; arm < ARMS; arm++) {
    for (let n = 0; n < PER_ARM; n++) {
      const t = (n + 0.5) / PER_ARM;
      const r = EYE * 1.9 + (1.02 - EYE * 1.9) * t;
      // A trailing arm: further out, further behind the way the storm turns.
      const a = (arm / ARMS) * TAU + WIND * Math.log(r / EYE) + (random() - 0.5) * 0.16;
      const wide = 50 - 20 * t + 10 * random();
      matrix
        .makeRotationY(random() * TAU)
        .scale(scale.set(wide, wide * (0.42 - 0.14 * t), wide * (0.8 + 0.3 * random())))
        .setPosition(Math.cos(a) * r * STORM.radius, SEA_Y + 14 - 9 * t, Math.sin(a) * r * STORM.radius);
      swirl.setMatrixAt(placed, matrix);
      swirl.setColorAt(placed++, color.copy(deep).lerp(outer, t * t).multiplyScalar(0.84 + 0.26 * random()));
    }
  }
  swirl.instanceMatrix.needsUpdate = true;
  if (swirl.instanceColor) swirl.instanceColor.needsUpdate = true;
  pivot.add(swirl);

  /* ------------------------------------------------------------ lightning */
  const boltMaterial = glow(TONE.sparkHot, 2.6);
  const boltGeometries = [boltGeometry(11, SEA_Y + 44), boltGeometry(47, SEA_Y + 40), boltGeometry(83, SEA_Y + 48)];
  const bolts = boltGeometries.map((geometry, i) => {
    const mesh = new THREE.Mesh(geometry, boltMaterial);
    mesh.name = 'jupiter-bolt';
    // In the eye, a different place for each.
    const a = (i / 3) * TAU + 0.6;
    mesh.position.set(STORM.x + Math.cos(a) * 16, 0, STORM.z + Math.sin(a) * 16);
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  });
  // The eye lit from inside: an additive ball that is only there while it flashes.
  const flareMaterial = holo('#cfe8ff', 0.26).clone();
  flareMaterial.opacity = 0;
  const flareGeometry = new THREE.IcosahedronGeometry(1, 1);
  const flare = new THREE.Mesh(flareGeometry, flareMaterial);
  flare.name = 'jupiter-storm-flare';
  flare.position.set(STORM.x, SEA_Y + 24, STORM.z);
  flare.scale.set(54, 26, 54);
  flare.visible = false;
  root.add(flare);

  const counts = { heaps: total, storm: stormCount, flashes: 0 };
  let time = 0;
  /** The eye's own light, 0 … 1, and how fast it dies. */
  let lit = 0;
  let fade = 3;
  let shown = -1;
  let boltLeft = 0;
  let next = 0;
  /** Seconds until the thunder of the last flash, or -1. */
  let thunderIn = -1;
  let thunderSize = 0;
  /** With reduced motion: seconds until the eye next glows. */
  let glowIn = 6;
  let glowing = 0;

  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  // Fed every frame: the same two objects each time.
  const stormTone = { tone: 0 };
  const windTone = { tone: 0 };

  /** Drifting heaps left out at lower detail. The still tufts are always kept: the kelp stands in them. */
  const hidden = new Uint8Array(drifting);
  const m = heaps.instanceMatrix.array as Float32Array;

  /** Write every drifting heap's place along its lane; one that nears the end of the lane shrinks away before it wraps. */
  function placeDrift(seconds: number): void {
    for (let i = 0; i < drifting; i++) {
      const o = i * 7;
      const e = i * 16;
      let x = drift[o] + drift[o + 1] * seconds;
      x = ((((x + SPAN) % (SPAN * 2)) + SPAN * 2) % (SPAN * 2)) - SPAN;
      const edge = SPAN - Math.abs(x);
      const f = hidden[i] === 1 ? 0 : edge >= FADE ? 1 : edge / FADE;
      m[e] = drift[o + 2] * f;
      m[e + 2] = drift[o + 3] * f;
      m[e + 5] = drift[o + 4] * f;
      m[e + 8] = drift[o + 5] * f;
      m[e + 10] = drift[o + 6] * f;
      m[e + 12] = CENTER.x + x;
    }
    heaps.instanceMatrix.needsUpdate = true;
  }

  const applyDetail = (detail: number): void => {
    const share = detail >= 0.9 ? 1 : detail >= 0.6 ? 0.72 : 0.45;
    const kept = Math.round(drifting * share);
    // The slots were shuffled when the lanes were laid out, so this thins every lane alike.
    for (let i = 0; i < drifting; i++) hidden[i] = i >= kept ? 1 : 0;
    counts.heaps = kept + tufts.length;
    placeDrift(time);
  };
  applyDetail(ctx.quality.settings.detail);

  const strike = (strength: number): void => {
    counts.flashes++;
    lit = Math.max(lit, 0.45 + 0.55 * strength);
    fade = 3;
    if (shown >= 0) bolts[shown].visible = false;
    shown = next;
    next = (next + 1) % bolts.length;
    bolts[shown].visible = true;
    boltLeft = 0.16;
    seaBolt.x = bolts[shown].position.x - CENTER.x;
    seaBolt.y = bolts[shown].position.z - CENTER.z;
    // The storm is a few hundred metres off: its thunder comes a moment after its light.
    if (thunderIn < 0) {
      thunderIn = 0.45;
      thunderSize = strength;
    }
  };

  /** With reduced motion: the eye glows for a couple of seconds and rolls. */
  const breathe = (): void => {
    glowing = 2.4;
    counts.flashes++;
    thunderIn = 0.8;
    thunderSize = 0.4;
  };
  /** Seconds before the storm may be called again. */
  let rest = 0;

  const offs = [
    ctx.events.on('sky:flash', ({ strength }) => {
      if (ctx.worlds.current.id !== WORLD && ctx.worlds.shown !== WORLD) return;
      strike(strength);
    }),
    ctx.events.on('quality:change', ({ settings }) => applyDetail(settings.detail)),
  ];

  return {
    counts,
    call() {
      if (rest > 0) return false;
      rest = 3;
      if (still) breathe();
      else ctx.sky.flash(0.85, 0.4);
      return true;
    },
    update(dt) {
      if (rest > 0) rest -= dt;
      if (!still) {
        time += dt;
        seaUniforms.uTime.value = time;
        pivot.rotation.y = (time / STORM_TURN) * TAU;
        seaStorm.w = pivot.rotation.y;
        placeDrift(time);
      } else {
        // No flash in a still sky: the eye breathes now and then instead, slowly, and rolls.
        glowIn -= dt;
        if (glowIn <= 0) {
          glowIn = 11 + ((counts.flashes * 7) % 9);
          breathe();
        }
        if (glowing > 0) {
          glowing = Math.max(0, glowing - dt);
          lit = 0.55 * Math.sin((1 - glowing / 2.4) * Math.PI);
          fade = 0;
        }
      }

      if (boltLeft > 0) {
        boltLeft -= dt;
        if (boltLeft <= 0 && shown >= 0) bolts[shown].visible = false;
      }
      if (lit > 0) lit = Math.max(0, lit - lit * fade * dt - (fade > 0 ? 0.25 * dt : 0));
      flare.visible = lit > 0.01;
      // Kept low: the ball is additive over pale cloud, and at full strength the eye was one white blot.
      flareMaterial.opacity = 0.26 * lit;
      seaBolt.w = 0.55 * lit;
      seaUniforms.uFlash.value = lit;

      if (thunderIn >= 0) {
        thunderIn -= dt;
        if (thunderIn < 0) audio()?.play('thunder', { volume: 0.3 + 0.4 * thunderSize, rate: 0.55 });
      }

      // The bed's own rumble and wind, pushed by where the rover is: the storm is louder from
      // the balcony, the wind with speed.
      const rover = ctx.rover;
      if (rover) {
        const away = Math.hypot(rover.position.x - STORM.x, rover.position.z - STORM.z);
        const near = Math.min(1, Math.max(0, 1 - (away - 250) / 230));
        stormTone.tone = near;
        audio()?.loop('storm', 0.05 + 0.6 * near, stormTone);
        const pace = Math.min(1, Math.abs(rover.speed) / 18);
        windTone.tone = pace;
        audio()?.loop('wind', 0.08 + 0.3 * pace, windTone);
      }
    },
    dispose() {
      for (const off of offs) off();
      root.removeFromParent();
      heaps.dispose();
      swirl.dispose();
      heap.dispose();
      seaGeometry.dispose();
      seaMaterial.dispose();
      for (const geometry of boltGeometries) geometry.dispose();
      flareGeometry.dispose();
      flareMaterial.dispose();
    },
  };
}

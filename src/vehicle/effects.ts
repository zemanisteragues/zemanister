/**
 * Everything the rover leaves behind: dust puffs, tyre tracks, the boost trail and a soft
 * contact shadow; in the water, a foam wake, paddle spray and the drips after climbing out.
 * All of it is pooled: fixed-size buffers written in place, nothing allocated per frame.
 *
 * All of it lies in the world, so all of it is drawn bent with the world (src/render/bend.ts):
 * the dust, ribbons and lit contact shadow all using the same bend uniform. And when
 * the rover is carried round a world that ends in its own curve, all of it goes with the rover
 * (`shift`): the tracks still run out from under the wheels and the dust still hangs behind.
 */
import * as THREE from 'three';
import { PALETTE, WORLDS, type WorldDef } from '../config';
import { edge } from '../core/edge';
import { BEND_PARS, BEND_UNIFORM } from '../render/bend';
import type { GameContext } from '../types';
import { waterFx } from '../world/water';
import { TUNING, WHEELS, WHEEL_COUNT } from './tuning';

const MAX_PUFFS = 200;
const PUFF_STRIDE = 10;
/** Dust barely feels gravity: it hangs, then settles. Its fall as a share of the world's gravity. */
const PUFF_WEIGHT = 0.07;
const PUFF_DRAG = 1.9;
/** How far the sunlit crown of a puff is paled: on the dust's own colour it would vanish against the ground. */
const PUFF_PALE = 0.45;

// A wheel retains its last 320 prints, even while parked. The moving end
// updates only the spans it touched, independent of this history length.
const TRACK_SEGMENTS = 320;
const TRAIL_SEGMENTS = 30;
const TRAIL_LIFE = 0.24;

/** Foam streaks behind the rear wheels of a swimming rover. */
const WAKE_SEGMENTS = 44;
const WAKE_LIFE = 1.7;
const WAKE_HALF_WIDTH = 0.26;
/** Metres swum between two ripples of the wake, and seconds between the rings of a rover bobbing at rest. */
const WAKE_RIPPLE_STEP = 1.15;
const IDLE_RIPPLE_SECONDS = 2.4;

/** Peak opacity of a dust puff. */
const PUFF_OPACITY = 0.62;

/** Strips the contact shadow is cut into each way (see where it is built). */
const BLOB_CUTS = 6;
/** Opacity of the contact shadow under a rover on the ground: beside real shadows, and where it is the only one. */
const BLOB_BESIDE = 0.22;
const BLOB_ALONE = 0.5;

const _quat = new THREE.Quaternion();
const _yaw = new THREE.Quaternion();
const _drip = new THREE.Vector3();
const _color = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * The track ink, the contact shadow and the white that pales the dust were chosen against the
 * moon's dust. On another world they keep their lightness and take that world's cast: each
 * channel is scaled by how the world's dust differs from the moon's (so on the moon they come
 * out untouched).
 */
const HOME_DUST = new THREE.Color(WORLDS.moon.dust);
const TRACK_INK = new THREE.Color(PALETTE.trim);
const SHADOW_INK = new THREE.Color(PALETTE.skyTop);
const PUFF_WHITE = new THREE.Color(PALETTE.hull);
const _ink = new THREE.Color();

function castOf(ink: THREE.Color, dust: THREE.Color, target: THREE.Color): THREE.Color {
  return target.setRGB(
    Math.min(1, ink.r * (dust.r / HOME_DUST.r)),
    Math.min(1, ink.g * (dust.g / HOME_DUST.g)),
    Math.min(1, ink.b * (dust.b / HOME_DUST.b)),
  );
}

/**
 * Camera-facing soft discs: the one thing on the rover that is not faceted, because dust is not.
 * A disc is lowered whole with the ground under its centre (the bend), so it stays a disc.
 * (world/mars/dressing/twister-look.ts keeps a copy of both texts, to the letter: change both.)
 */
const PUFF_VERTEX = /* glsl */ `
  attribute vec4 aPuff; // world centre, radius
  attribute float aFade;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_vertex>
  ${BEND_PARS}
  void main() {
    vUv = position.xy;
    vFade = aFade;
    vec4 mvCentre = viewMatrix * vec4(aPuff.xyz, 1.0);
    vec4 mvPosition = mvCentre;
    mvPosition.xy += position.xy * aPuff.w;
    gl_Position = projectionMatrix * zemanisterBentAt(mvPosition, mvCentre);
    #include <fog_vertex>
  }
`;

const PUFF_FRAGMENT = /* glsl */ `
  uniform vec3 uLit;
  uniform vec3 uShade;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_fragment>
  void main() {
    float r = length(vUv);
    // Soft rim, and a soft underside so the puff melts into the ground it sits on.
    float alpha = vFade * (1.0 - smoothstep(0.45, 1.0, r)) * smoothstep(-0.95, -0.2, vUv.y);
    if (alpha < 0.004) discard;
    // Sunlit crown, shaded underside: enough to give the puff some body.
    gl_FragColor = vec4(mix(uShade, uLit, clamp(vUv.y * 0.55 + 0.6, 0.0, 1.0)), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const RIBBON_VERTEX = /* glsl */ `
  attribute vec4 aInfo; // birth time, strength, across 0..1, distance along the ribbon
  uniform float uTime;
  uniform float uLife;
  uniform float uFade;
  varying float vAlpha;
  varying vec2 vUv;
  #include <fog_pars_vertex>
  ${BEND_PARS}
  void main() {
    float age = uLife > 0.0 ? (uTime - aInfo.x) / uLife : 0.0;
    vAlpha = aInfo.y * clamp((1.0 - age) / uFade, 0.0, 1.0);
    vUv = aInfo.zw;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    // Corner by corner, like the ground it is laid on (the bend).
    gl_Position = projectionMatrix * zemanisterBent(mvPosition);
    #include <fog_vertex>
  }
`;

const RIBBON_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTread;
  varying float vAlpha;
  varying vec2 vUv;
  #include <fog_pars_fragment>
  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;
    // Chevron lugs pressed into the regolith, or a soft-edged streak when uTread is 0.
    float chevron = fract(vUv.y * 2.4 + across * 0.8);
    float lug = smoothstep(0.0, 0.1, chevron) * (1.0 - smoothstep(0.52, 0.62, chevron));
    float tread = mix(0.5, 1.0, lug) * (1.0 - smoothstep(0.8, 1.0, across));
    float streak = 1.0 - across * across;
    float alpha = vAlpha * uOpacity * mix(streak, tread, uTread);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

interface RibbonStyle {
  color: THREE.Color;
  opacity: number;
  life: number;
  /** Fraction of the life over which a segment fades out. */
  fade: number;
  tread: boolean;
  additive: boolean;
}

/** Floats per ribbon in `anchor`: left xyz, right xyz, birth, strength, distance. */
const ANCHOR = 9;

/**
 * A set of world-space ribbons sharing one mesh. Each ribbon owns a ring of quads; the newest
 * quad stretches from the last committed edge to the live edge, so the ribbon always reaches
 * whatever is laying it.
 */
class Ribbons {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly position: THREE.BufferAttribute;
  private readonly info: THREE.BufferAttribute;
  private readonly cursor: Int32Array;
  private readonly live: Uint8Array;
  private readonly anchor: Float32Array;
  private readonly spans: { first: number; end: number; xyz: {start:number;count:number}; data: {start:number;count:number} }[];
  private whole = true;
  private dirty = false;

  constructor(
    count: number,
    private readonly segments: number,
    style: RibbonStyle,
  ) {
    const quads = count * segments;
    this.spans = Array.from({length: count}, () => ({
      first: Infinity, end: 0, xyz: {start:0, count:0}, data: {start:0, count:0},
    }));
    this.position = new THREE.BufferAttribute(new Float32Array(quads * 4 * 3), 3);
    this.info = new THREE.BufferAttribute(new Float32Array(quads * 4 * 4), 4);
    this.position.setUsage(THREE.DynamicDrawUsage);
    this.info.setUsage(THREE.DynamicDrawUsage);
    // A hidden mesh may miss a frame. Retain every dirty span until an upload
    // really took place. Both attributes are sent together on the same draw.
    this.info.onUpload(() => {
      this.whole = false;
      for (let i=0; i<this.spans.length; i++) {
        this.spans[i].first = Infinity;
        this.spans[i].end = 0;
      }
    });
    const index = new Uint16Array(quads * 6);
    for (let q = 0; q < quads; q++) {
      const v = q * 4;
      index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], q * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('aInfo', this.info);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.merge([
          THREE.UniformsLib.fog,
          {
            uTime: { value: 0 },
            uLife: { value: style.life },
            uFade: { value: style.fade },
            uColor: { value: style.color },
            uOpacity: { value: style.opacity },
            uTread: { value: style.tread ? 1 : 0 },
          },
        ]),
        // (Outside the merge: the one object every program shares, not a copy of it.)
        zemanisterBend: BEND_UNIFORM,
      },
      vertexShader: RIBBON_VERTEX,
      fragmentShader: RIBBON_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      blending: style.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: !style.additive,
      // Laid a few centimetres above the ground; the offset keeps distant tracks from z-fighting it.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    // World-space geometry that changes every frame: a fixed bound would cull it wrongly.
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.cursor = new Int32Array(count);
    this.live = new Uint8Array(count);
    this.anchor = new Float32Array(count * ANCHOR);
  }

  /** Move the leading edge of ribbon `r`; a new quad is committed every `spacing` metres. */
  extend(
    r: number,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    time: number,
    strength: number,
    spacing: number,
  ): void {
    const A = this.anchor;
    const a = r * ANCHOR;
    if (!this.live[r]) {
      this.live[r] = 1;
      // Leave the quad that ended the previous run where it is.
      this.cursor[r] = (this.cursor[r] + 1) % this.segments;
      this.setAnchor(a, lx, ly, lz, rx, ry, rz, time, strength, 0);
      return;
    }
    const dx = (lx + rx - A[a] - A[a + 3]) * 0.5;
    const dy = (ly + ry - A[a + 1] - A[a + 4]) * 0.5;
    const dz = (lz + rz - A[a + 2] - A[a + 5]) * 0.5;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const along = A[a + 8] + distance;

    const v = (r * this.segments + this.cursor[r]) * 4;
    const span = this.spans[r];
    span.first = Math.min(span.first,v);
    span.end = Math.max(span.end,v+4);
    const position = this.position;
    const info = this.info;
    position.setXYZ(v, A[a], A[a + 1], A[a + 2]);
    position.setXYZ(v + 1, A[a + 3], A[a + 4], A[a + 5]);
    position.setXYZ(v + 2, lx, ly, lz);
    position.setXYZ(v + 3, rx, ry, rz);
    info.setXYZW(v, A[a + 6], A[a + 7], 0, A[a + 8]);
    info.setXYZW(v + 1, A[a + 6], A[a + 7], 1, A[a + 8]);
    info.setXYZW(v + 2, time, strength, 0, along);
    info.setXYZW(v + 3, time, strength, 1, along);
    this.dirty = true;

    if (distance >= spacing) {
      this.setAnchor(a, lx, ly, lz, rx, ry, rz, time, strength, along);
      this.cursor[r] = (this.cursor[r] + 1) % this.segments;
    }
  }

  /** End the current run of ribbon `r` (wheel off the ground, boost released …). */
  cut(r: number): void {
    this.live[r] = 0;
  }

  /** Recolour every ribbon, laid and to come. */
  setColor(color: THREE.Color): void {
    // The material holds its own copy (the uniforms were merged), so write that one.
    (this.material.uniforms.uColor.value as THREE.Color).copy(color);
  }

  /** Forget everything, e.g. after a teleport. */
  clear(): void {
    (this.position.array as Float32Array).fill(0);
    (this.info.array as Float32Array).fill(0);
    this.live.fill(0);
    this.whole = true;
    this.dirty = true;
  }

  /**
   * Move everything laid, and the edge each live run is laid from, by (dx, dz): whatever lays
   * these ribbons was carried that far and goes on laying them without a break. (Quads never
   * laid are four corners on one spot, and stay that.)
   */
  shift(dx: number, dz: number): void {
    const position = this.position.array as Float32Array;
    for (let i = 0; i < position.length; i += 3) {
      position[i] += dx;
      position[i + 2] += dz;
    }
    const A = this.anchor;
    for (let a = 0; a < A.length; a += ANCHOR) {
      A[a] += dx;
      A[a + 2] += dz;
      A[a + 3] += dx;
      A[a + 5] += dz;
    }
    this.whole = true;
    this.dirty = true;
  }

  flush(time: number): void {
    this.material.uniforms.uTime.value = time;
    if (!this.dirty) return;
    this.position.clearUpdateRanges();
    this.info.clearUpdateRanges();
    if (!this.whole) {
      for (let i=0; i<this.spans.length; i++) {
        const {first,end,xyz,data} = this.spans[i];
        if (end <= first) continue;
        xyz.start = first * 3;
        xyz.count = (end-first)*3;
        data.start = first * 4;
        data.count = (end-first)*4;
        this.position.updateRanges.push(xyz);
        this.info.updateRanges.push(data);
      }
    }
    this.position.needsUpdate = true;
    this.info.needsUpdate = true;
    this.dirty = false;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }

  private setAnchor(
    a: number,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    time: number,
    strength: number,
    along: number,
  ): void {
    const A = this.anchor;
    A[a] = lx;
    A[a + 1] = ly;
    A[a + 2] = lz;
    A[a + 3] = rx;
    A[a + 4] = ry;
    A[a + 5] = rz;
    A[a + 6] = time;
    A[a + 7] = strength;
    A[a + 8] = along;
  }
}

/**
 * The patch under the rover extends aft by half a length to catch light from the
 * boosters. With premultiplied blending the shadow takes away the same amount of
 * light as before, then the jets add theirs, all in the one draw. Local +Z is aft.
 */
const CONTACT_VERTEX = /* glsl */ `
  varying vec2 vPatch;
  #include <fog_pars_vertex>
  ${BEND_PARS}
  void main() {
    vPatch = position.xz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * zemanisterBent(mvPosition);
    #include <fog_vertex>
  }
`;

const CONTACT_FRAGMENT = /* glsl */ `
  uniform vec3 uInk;
  uniform vec3 uBoostSpill;
  uniform vec3 uHopSpill;
  uniform float uOpacity;
  uniform float uStrength;
  varying vec2 vPatch;
  #include <fog_pars_fragment>
  float pool(vec2 p) {
    float weight = max(0.0, 1.0 - dot(p, p));
    return weight * weight;
  }
  void main() {
    gl_FragColor = vec4(uInk, pool(vPatch * 2.0) * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    float rear = pool((vPatch - vec2(0.0, 0.55)) * vec2(2.6, 2.33));
    float belly = pool(vPatch * vec2(2.16, 2.48));
    vec3 reflected = 0.29 * rear * uBoostSpill + 0.38 * belly * uHopSpill;
    gl_FragColor.rgb = gl_FragColor.rgb * gl_FragColor.a + reflected * uStrength;
  }
`;

export class RoverEffects {
  private readonly ctx: GameContext;

  private readonly puffs: THREE.Mesh;
  private readonly puffMaterial: THREE.ShaderMaterial;
  private readonly puffCentres: THREE.InstancedBufferAttribute;
  private readonly puffFades: THREE.InstancedBufferAttribute;
  /** Per puff: px py pz, vx vy vz, life, span, size, floor. */
  private readonly puff = new Float32Array(MAX_PUFFS * PUFF_STRIDE);
  private puffCursor = 0;
  private puffsAlive = 0;

  private readonly tracks: Ribbons;
  private readonly trail: Ribbons;
  private readonly foam: Ribbons;
  private readonly sprayDebt = new Float32Array(WHEEL_COUNT);
  private dripDebt = 0;
  private jetDebt = 0;
  private wakeX = 0;
  private wakeZ = 0;
  private wakeIdle = 0;
  private wakeLive = false;
  /** When the last foam laid will have faded; the mesh is not drawn after that. */
  private foamUntil = 0;

  private readonly blob: THREE.Mesh;
  private readonly blobMaterial: THREE.ShaderMaterial;

  private time = 0;
  /** How fast a puff falls, m/s²: follows the world (see `setWorld`). */
  private puffGravity = Math.abs(WORLDS.moon.gravity) * PUFF_WEIGHT;
  /** Put away with the rover (see `setHidden`). */
  private hidden = false;

  constructor(ctx: GameContext, boostSpill: THREE.Color, hopSpill: THREE.Color) {
    this.ctx = ctx;

    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 2, 1, 3]);
    this.puffCentres = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 4), 4);
    this.puffFades = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS), 1);
    this.puffCentres.setUsage(THREE.DynamicDrawUsage);
    this.puffFades.setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('aPuff', this.puffCentres);
    quad.setAttribute('aFade', this.puffFades);
    quad.instanceCount = MAX_PUFFS;
    this.puffMaterial = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.merge([
          THREE.UniformsLib.fog,
          {
            // Paler than the ground it rises from, or it would vanish against it. Set by `setWorld`.
            uLit: { value: new THREE.Color() },
            uShade: { value: new THREE.Color() },
          },
        ]),
        zemanisterBend: BEND_UNIFORM,
      },
      vertexShader: PUFF_VERTEX,
      fragmentShader: PUFF_FRAGMENT,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.puffs = new THREE.Mesh(quad, this.puffMaterial);
    this.puffs.frustumCulled = false;
    this.puffs.renderOrder = 3;
    this.puffs.name = 'rover-dust';

    this.tracks = new Ribbons(WHEEL_COUNT, TRACK_SEGMENTS, {
      color: TRACK_INK.clone(),
      opacity: 0.34,
      life: 0,
      fade: 0.45,
      tread: true,
      additive: false,
    });
    this.tracks.mesh.name = 'rover-tracks';
    this.trail = new Ribbons(2, TRAIL_SEGMENTS, {
      color: new THREE.Color(PALETTE.accent2),
      opacity: 0.2,
      life: TRAIL_LIFE,
      fade: 1,
      tread: false,
      additive: true,
    });
    this.trail.mesh.name = 'rover-boost-trail';
    this.foam = new Ribbons(2, WAKE_SEGMENTS, {
      color: new THREE.Color(PALETTE.hull),
      opacity: 0.62,
      life: WAKE_LIFE,
      fade: 1,
      tread: false,
      additive: false,
    });
    this.foam.mesh.name = 'rover-wake';
    this.foam.mesh.visible = false;

    this.blobMaterial = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        zemanisterBend: BEND_UNIFORM,
        uInk: { value: SHADOW_INK.clone() },
        uBoostSpill: { value: boostSpill },
        uHopSpill: { value: hopSpill },
        uOpacity: { value: 0 },
        uStrength: { value: 0 },
      },
      vertexShader: CONTACT_VERTEX,
      fragmentShader: CONTACT_FRAGMENT,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    });
    // Cut into strips both ways: bent corner by corner, a single quad would lie flat across
    // ground that curves away under it, and its middle would sink into the world's curve.
    const patch = new THREE.PlaneGeometry(1, 1.5, BLOB_CUTS, BLOB_CUTS * 1.5).rotateX(-Math.PI / 2).translate(0, 0, 0.25);
    this.blob = new THREE.Mesh(patch, this.blobMaterial);
    this.blob.renderOrder = 2;
    this.blob.name = 'rover-contact-shadow';
    // It goes wherever the rover goes, in the same step: the far-cull, which judges a thing
    // from where it was drawn last frame, must not hide it for the frame in which the rover is
    // carried round its world (it did: the shadow blinked off for one frame).
    this.blob.userData.selfCulled = true;

    ctx.scene.add(this.tracks.mesh, this.trail.mesh, this.foam.mesh, this.blob, this.puffs);
    this.setWorld(WORLDS.moon);
  }

  /**
   * Take on a world's dust: the colour of the puffs, the cast of the tracks and of the contact
   * shadow, and how fast the dust settles. Uniforms and colours only, so nothing recompiles.
   * What was in the air or on the ground belongs to the world just left and is dropped.
   */
  setWorld(world: WorldDef): void {
    const dust = _color.set(world.dust);
    const uniforms = this.puffMaterial.uniforms;
    (uniforms.uShade.value as THREE.Color).copy(dust);
    (uniforms.uLit.value as THREE.Color).copy(dust).lerp(castOf(PUFF_WHITE, dust, _ink), PUFF_PALE);
    this.tracks.setColor(castOf(TRACK_INK, dust, _ink));
    castOf(SHADOW_INK, dust, this.blobMaterial.uniforms.uInk.value);
    this.puffGravity = Math.abs(world.gravity) * PUFF_WEIGHT;
    this.clear();
  }

  /**
   * Hide everything the rover leaves behind, or show it again. Hiding also forgets what was
   * laid: a rover that is put away and brought out elsewhere starts clean.
   */
  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    if (hidden) this.clear();
    this.tracks.mesh.visible = !hidden;
    this.trail.mesh.visible = !hidden;
    this.puffs.visible = !hidden;
    // The wake and the shadow show themselves again when there is something to draw.
    this.foam.mesh.visible = false;
    this.blob.visible = false;
  }

  /** Drop every track, trail, streak of foam and puff of dust at once. */
  private clear(): void {
    this.reset();
    this.tracks.clear();
    this.trail.clear();
    this.foam.clear();
    this.foam.mesh.visible = false;
    this.puff.fill(0);
    this.puffsAlive = 0;
    (this.puffCentres.array as Float32Array).fill(0);
    (this.puffFades.array as Float32Array).fill(0);
    this.puffCentres.needsUpdate = true;
    this.puffFades.needsUpdate = true;
  }

  /**
   * The wake of a rover in the water: foam streaks off the rear wheels, ripples spreading from
   * where it has been, and the odd ring around it while it bobs at rest. `wet` is how far the
   * hull is in the water, 0 … 1.
   */
  wake(
    dt: number,
    position: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    level: number,
    pace: number,
    wet: number,
  ): void {
    const fx = waterFx(this.ctx.water);
    if (!fx || wet < 0.25) {
      this.endWake();
      return;
    }
    if (!this.wakeLive) {
      this.wakeLive = true;
      this.wakeX = position.x;
      this.wakeZ = position.z;
      this.wakeIdle = 0;
    }

    const strength = wet * Math.min(1, Math.max(0, (pace - 0.7) / 2.5));
    if (strength > 0.02) {
      this.foam.mesh.visible = true;
      this.foamUntil = this.time + WAKE_LIFE;
      const { halfTrack, halfBase } = TUNING.wheel;
      const y = level + 0.045;
      for (let i = 0; i < 2; i++) {
        const out = (i === 0 ? -1 : 1) * halfTrack;
        const cx = position.x + right.x * out - forward.x * halfBase;
        const cz = position.z + right.z * out - forward.z * halfBase;
        this.foam.extend(
          i,
          cx - right.x * WAKE_HALF_WIDTH,
          y,
          cz - right.z * WAKE_HALF_WIDTH,
          cx + right.x * WAKE_HALF_WIDTH,
          y,
          cz + right.z * WAKE_HALF_WIDTH,
          this.time,
          strength,
          0.4,
        );
      }
    } else {
      this.foam.cut(0);
      this.foam.cut(1);
    }

    const dx = position.x - this.wakeX;
    const dz = position.z - this.wakeZ;
    if (dx * dx + dz * dz > WAKE_RIPPLE_STEP * WAKE_RIPPLE_STEP) {
      this.wakeX = position.x;
      this.wakeZ = position.z;
      this.wakeIdle = 0;
      fx.ripple(position.x - forward.x * 0.7, position.z - forward.z * 0.7, 1.7 + pace * 0.28, 0.2 + 0.035 * pace);
    } else if (!this.ctx.reducedMotion) {
      this.wakeIdle += dt;
      if (this.wakeIdle > IDLE_RIPPLE_SECONDS) {
        this.wakeIdle = 0;
        fx.ripple(position.x, position.z, 2.3, 0.17);
      }
    }
  }

  endWake(): void {
    if (!this.wakeLive) return;
    this.wakeLive = false;
    this.foam.cut(0);
    this.foam.cut(1);
  }

  /** Spray thrown up and back by wheel `i` turning in the surface at (x, level, z). `churn` is its rim speed, m/s. */
  paddleSpray(
    dt: number,
    i: number,
    x: number,
    level: number,
    z: number,
    forward: THREE.Vector3,
    churn: number,
    detail: number,
  ): void {
    const fx = waterFx(this.ctx.water);
    if (!fx) return;
    this.sprayDebt[i] = Math.min(3, this.sprayDebt[i] + Math.min(churn, 9) * 2.6 * detail * dt);
    while (this.sprayDebt[i] >= 1) {
      this.sprayDebt[i] -= 1;
      const back = 0.25 + Math.random() * 0.35;
      const out = WHEELS[i].side * (0.3 + Math.random() * 0.9);
      fx.droplet(
        x + (Math.random() - 0.5) * 0.4,
        level + 0.06,
        z + (Math.random() - 0.5) * 0.4,
        -forward.x * churn * back - forward.z * out,
        1.3 + Math.random() * 1.6 + churn * 0.14,
        -forward.z * churn * back + forward.x * out,
        0.04 + Math.random() * 0.05,
        0.9,
        level,
      );
    }
  }

  /** The boost, afloat: water thrown up and back from the stern at (x, level, z) in a rooster tail. */
  jet(dt: number, x: number, level: number, z: number, forward: THREE.Vector3, amount: number): void {
    const fx = waterFx(this.ctx.water);
    if (!fx) return;
    this.jetDebt = Math.min(4, this.jetDebt + 44 * amount * dt);
    while (this.jetDebt >= 1) {
      this.jetDebt -= 1;
      const back = 1.8 + Math.random() * 2.6;
      const out = (Math.random() - 0.5) * 1.5;
      fx.droplet(
        x + (Math.random() - 0.5) * 0.5,
        level + 0.05,
        z + (Math.random() - 0.5) * 0.5,
        -forward.x * back - forward.z * out,
        2.2 + Math.random() * 2.4,
        -forward.z * back + forward.x * out,
        0.05 + Math.random() * 0.06,
        1.1,
        level,
      );
    }
  }

  /** Water running off the chassis after a swim. `amount` falls from 1 to 0 as it dries. */
  drip(
    dt: number,
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
    velocity: THREE.Vector3,
    floor: number,
    amount: number,
  ): void {
    const fx = waterFx(this.ctx.water);
    if (!fx) return;
    this.dripDebt = Math.min(3, this.dripDebt + 34 * amount * dt);
    while (this.dripDebt >= 1) {
      this.dripDebt -= 1;
      // Off the sills and bumpers, where it shows, rather than from under the belly.
      const side = Math.random() < 0.5 ? -1 : 1;
      if (Math.random() < 0.65) _drip.set(side * 0.62, -0.12, (Math.random() - 0.5) * 2.2);
      else _drip.set((Math.random() - 0.5) * 1.1, -0.3, side * 1.25);
      _drip.applyQuaternion(quaternion).add(position);
      fx.droplet(
        _drip.x,
        _drip.y,
        _drip.z,
        velocity.x * 0.6 + (Math.random() - 0.5) * 0.5,
        Math.random() * 0.4,
        velocity.z * 0.6 + (Math.random() - 0.5) * 0.5,
        0.045 + Math.random() * 0.04,
        0.9,
        floor,
      );
    }
  }

  /** One dust puff. `floor` is the ground height it settles on. */
  dust(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    floor: number,
  ): void {
    const p = this.puff;
    const i = this.puffCursor * PUFF_STRIDE;
    this.puffCursor = (this.puffCursor + 1) % MAX_PUFFS;
    if (p[i + 6] <= 0) this.puffsAlive++;
    p[i] = x;
    p[i + 1] = y;
    p[i + 2] = z;
    p[i + 3] = vx;
    p[i + 4] = vy;
    p[i + 5] = vz;
    p[i + 6] = life;
    p[i + 7] = life;
    p[i + 8] = size;
    p[i + 9] = floor;
  }

  /** A ring of dust thrown outwards along the ground: landings, hops, respawns. */
  burst(x: number, y: number, z: number, count: number, speed: number, size: number): void {
    const n = Math.max(3, Math.round(count * this.ctx.quality.settings.detail));
    const phase = Math.random() * 6.283;
    for (let i = 0; i < n; i++) {
      const angle = phase + (i / n) * 6.283 + (Math.random() - 0.5) * 0.5;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const v = speed * (0.6 + Math.random() * 0.7);
      const r = 0.5 + Math.random() * 0.5;
      this.dust(
        x + c * r,
        y + 0.1,
        z + s * r,
        c * v,
        0.5 + Math.random() * 0.9,
        s * v,
        size * (0.7 + Math.random() * 0.6),
        1.3 + Math.random() * 1.1,
        y,
      );
    }
  }

  /** Lay tyre track for wheel `i` between the tread's left and right edge. */
  track(
    i: number,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    strength: number,
    spacing: number,
  ): void {
    this.tracks.extend(i, lx, ly, lz, rx, ry, rz, this.time, strength, spacing);
  }

  liftTrack(i: number): void {
    this.tracks.cut(i);
  }

  /** The garage's exhaust colour belongs to this rover's two ribbons only. */
  setExhaust(colour: string): void {
    this.trail.setColor(_ink.set(colour));
  }

  /** Extend the glowing streak behind boost nozzle `i`. */
  boostTrail(i: number, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, strength: number): void {
    this.trail.extend(i, lx, ly, lz, rx, ry, rz, this.time, strength, 0.3);
  }

  endBoostTrail(i: number): void {
    this.trail.cut(i);
  }

  /**
   * Soft shadow under the rover. With real shadows on it only adds a little weight;
   * without them it is what keeps the rover on the ground. That is also so out past the radius
   * of a world that ends in its own curve, where the real shadows fade as the rover's dome
   * takes over (`edge.weight`, src/core/edge.ts): this one grows to stand in for them.
   */
  contactShadow(x: number, groundY: number, z: number, heading: number, normal: THREE.Vector3, height: number): void {
    const beside = this.ctx.quality.settings.shadows ? BLOB_BESIDE : BLOB_ALONE;
    const base = beside + (BLOB_ALONE - beside) * edge.weight;
    const lift = Math.max(0, height);
    const opacity = base * Math.max(0, 1 - lift / 5);
    this.blob.visible = opacity > 0.01;
    if (!this.blob.visible) return;
    this.blobMaterial.uniforms.uOpacity.value = opacity;
    this.blobMaterial.uniforms.uStrength.value = Math.max(0, 1 - lift / 2) ** 2;
    this.blob.position.set(x, groundY + 0.035, z);
    _quat.setFromUnitVectors(UP, normal);
    this.blob.quaternion.copy(_quat).multiply(_yaw.setFromAxisAngle(UP, heading));
    const spread = 1 + lift * 0.18;
    this.blob.scale.set(2.7 * spread, 1, 3.6 * spread);
  }

  /** Drop tracks and trails (after a teleport: nothing should streak across the map). */
  reset(): void {
    for (let i = 0; i < WHEEL_COUNT; i++) this.tracks.cut(i);
    this.trail.cut(0);
    this.trail.cut(1);
    this.endWake();
  }

  /**
   * The rover was carried round its world by (dx, dz) (src/contract/edge.ts): everything it
   * has laid and thrown goes with it, by the same vector in the same step. The tracks and the
   * boost trail stay joined to the wheels and the nozzles and go on being laid, the dust in
   * the air stays behind the rover, the shadow stays under it. Nothing is cut and nothing is
   * dropped, so the picture round the rover is the one it was. (What was laid long ago and far
   * behind comes too: it lands out past the far rim, under the rover's dome, and fades there.)
   */
  shift(dx: number, dz: number): void {
    this.tracks.shift(dx, dz);
    this.trail.shift(dx, dz);
    this.foam.shift(dx, dz);
    this.wakeX += dx;
    this.wakeZ += dz;
    this.blob.position.x += dx;
    this.blob.position.z += dz;
    if (this.puffsAlive === 0) return;
    // The table the dust is stepped in, and the copy the shader reads: this frame's draw must
    // not wait for the next step of the dust to find it moved.
    const p = this.puff;
    const centres = this.puffCentres.array as Float32Array;
    for (let n = 0; n < MAX_PUFFS; n++) {
      const i = n * PUFF_STRIDE;
      if (p[i + 6] <= 0) continue;
      p[i] += dx;
      p[i + 2] += dz;
      centres[n * 4] += dx;
      centres[n * 4 + 2] += dz;
    }
    this.puffCentres.needsUpdate = true;
  }

  /** Call first each frame: everything laid afterwards is stamped with this time. */
  begin(elapsed: number): void {
    this.time = elapsed;
  }

  /** Call last each frame: uploads what was laid and moves the dust along. */
  update(dt: number): void {
    this.tracks.flush(this.time);
    this.trail.flush(this.time);
    if (this.foam.mesh.visible) {
      this.foam.flush(this.time);
      if (this.time > this.foamUntil) this.foam.mesh.visible = false;
    }
    if (this.puffsAlive > 0) this.stepPuffs(dt);
  }

  dispose(): void {
    this.tracks.dispose();
    this.trail.dispose();
    this.foam.dispose();
    this.puffs.removeFromParent();
    this.puffs.geometry.dispose();
    this.puffMaterial.dispose();
    this.blob.removeFromParent();
    this.blob.geometry.dispose();
    this.blobMaterial.dispose();
  }

  private stepPuffs(dt: number): void {
    const p = this.puff;
    const centres = this.puffCentres.array as Float32Array;
    const fades = this.puffFades.array as Float32Array;
    const drag = Math.exp(-PUFF_DRAG * dt);
    const gravity = this.puffGravity;
    for (let n = 0; n < MAX_PUFFS; n++) {
      const i = n * PUFF_STRIDE;
      if (p[i + 6] <= 0) continue;
      p[i + 6] -= dt;
      if (p[i + 6] <= 0) {
        this.puffsAlive--;
        centres[n * 4 + 3] = 0;
        fades[n] = 0;
        continue;
      }
      p[i + 3] *= drag;
      p[i + 4] = p[i + 4] * drag - gravity * dt;
      p[i + 5] *= drag;
      p[i] += p[i + 3] * dt;
      p[i + 1] += p[i + 4] * dt;
      p[i + 2] += p[i + 5] * dt;

      const age = 1 - p[i + 6] / p[i + 7];
      // Kicked up small and dense, it billows out to a few times its size while thinning to nothing.
      const size = p[i + 8] * (1 + age * 2.6);
      const thin = 1 - age;
      const floor = p[i + 9] + size * 0.7;
      if (p[i + 1] < floor) {
        p[i + 1] = floor;
        p[i + 4] = 0;
      }
      centres[n * 4] = p[i];
      centres[n * 4 + 1] = p[i + 1];
      centres[n * 4 + 2] = p[i + 2];
      centres[n * 4 + 3] = size;
      fades[n] = PUFF_OPACITY * Math.min(1, age / 0.05) * thin * Math.sqrt(Math.sqrt(thin));
    }
    this.puffCentres.needsUpdate = true;
    this.puffFades.needsUpdate = true;
  }
}

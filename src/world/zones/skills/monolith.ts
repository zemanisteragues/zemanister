/**
 * The landmark of the Crystal Field: a giant crystal with a crown of leaning satellites on a
 * collar of rock, a slow pulse in its heart, loose fragments circling its upper half and a
 * survey ring sweeping up and down it. With reduced motion everything holds still.
 */
import * as THREE from 'three';
import { glow, holo, mat } from '../../materials';
import type { ColliderSpec } from '../../props';
import { MeshBuilder, crystalGeometry, rng } from './build';
import { addCrust, addCrystal, addPool, addRock, crystalCollider, type CrystalPlacement, type Layers } from './parts';

export const MONOLITH_HEIGHT = 11.6;
const SHAFT_HEIGHT = 26;

export interface Monolith {
  /** Shell, heart, fragments, ring and halo. Local space: origin at the foot, world axes. */
  object: THREE.Group;
  colliders: ColliderSpec[];
  /** Brighten for a moment (a formation was scanned). */
  flash(): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export interface MonolithOptions {
  color: string;
  scanColor: string;
  /** Shared layers, framed on the monolith's foot. */
  layers: Layers;
  reducedMotion: boolean;
  /** 0 … 1 from the quality tier. */
  detail: number;
}

/** The translucent skin every crystal of the field wears (the kit's own recipe, so they match). */
export function crystalShell(color: string): THREE.MeshStandardMaterial {
  return mat(color, { transparent: true, opacity: 0.6, roughness: 0.25, emissive: color, emissiveIntensity: 0.5 });
}

const Y = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _twist = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);

/** Orientation of a crystal leaning `lean` radians outwards along the bearing `angle` (0 = +X, 90° = -Z). */
function outward(angle: number, lean: number, twist: number): THREE.Quaternion {
  _dir.set(Math.cos(angle) * Math.sin(lean), Math.cos(lean), -Math.sin(angle) * Math.sin(lean));
  return new THREE.Quaternion().setFromUnitVectors(Y, _dir).multiply(_twist.setFromAxisAngle(Y, twist));
}

function haloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.3, 'rgba(255,255,255,0.45)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

export function buildMonolith(opts: MonolithOptions): Monolith {
  const { color, layers } = opts;
  const rand = rng(4242);
  const shell = new MeshBuilder();
  const core = new MeshBuilder();
  const crystals = { shell, core, shade: layers.shade };
  const colliders: ColliderSpec[] = [];
  const DEG = Math.PI / 180;

  /* ---------------------------------------------------------------- stone */
  addCrust(layers.painted, [0, 0.02, 0], 5.4, 5.4, rand);
  addPool(layers.fx, [0, 0.05, 0], 11, color, 0.7);
  const collar = 11;
  for (let i = 0; i < collar; i++) {
    const a = (i / collar) * Math.PI * 2 + rand() * 0.3;
    const d = 3.05 + rand() * 0.55;
    addRock(layers.painted, colliders, i + 1, [Math.cos(a) * d, 0, -Math.sin(a) * d], rand() * Math.PI * 2, 0.8 + rand() * 0.55);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5 + rand() * 0.4;
    const d = 1.9 + rand() * 0.4;
    addRock(layers.painted, colliders, i + 5, [Math.cos(a) * d, 0, -Math.sin(a) * d], rand() * Math.PI * 2, 0.95 + rand() * 0.5);
  }

  /* ------------------------------------------------------------- crystals */
  const main: CrystalPlacement = {
    at: [0, 0, 0],
    radius: 1.32,
    height: MONOLITH_HEIGHT,
    tip: [0.28, -0.18],
    q: outward(200 * DEG, 0.035, 0.3),
    sink: 0.4,
  };
  addCrystal(crystals, main);
  colliders.push({ shape: 'cylinder', halfHeight: MONOLITH_HEIGHT * 0.46, radius: 1.22, at: [0, MONOLITH_HEIGHT * 0.46, 0] });
  // Bearing, distance from the axis, height, radius, lean. North and south carry the tall
  // ones, so the crown is at its widest seen along the road from the west.
  const crown: [number, number, number, number, number][] = [
    [98, 1.5, 7.3, 0.84, 0.2],
    [-84, 1.55, 5.7, 0.72, 0.27],
    [188, 1.6, 3.7, 0.56, 0.36],
    [14, 1.55, 4.9, 0.62, 0.3],
    [142, 1.95, 2.7, 0.42, 0.5],
    [-136, 1.9, 3.1, 0.46, 0.44],
    [-32, 2.0, 2.4, 0.4, 0.52],
  ];
  for (const [bearing, distance, height, radius, lean] of crown) {
    const a = bearing * DEG;
    const satellite: CrystalPlacement = {
      at: [Math.cos(a) * distance, 0, -Math.sin(a) * distance],
      radius,
      height,
      tip: [rand() * 0.4 - 0.2, rand() * 0.4 - 0.2],
      q: outward(a, lean, rand() * Math.PI),
      sink: 0.5,
    };
    addCrystal(crystals, satellite);
    colliders.push(crystalCollider(satellite, 0.05));
  }

  const object = new THREE.Group();
  object.name = 'monolith';
  const shellGeometry = shell.build();
  const coreGeometry = core.build();
  const shellMesh = new THREE.Mesh(shellGeometry, crystalShell(color));
  const coreMaterial = glow(color, 1).clone();
  const coreMesh = new THREE.Mesh(coreGeometry, coreMaterial);
  object.add(coreMesh, shellMesh);

  /* ----------------------------------------------------------------- halo */
  const haloMap = haloTexture();
  const haloMaterial = new THREE.SpriteMaterial({
    map: haloMap,
    color,
    opacity: 0.2,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const halo = new THREE.Sprite(haloMaterial);
  halo.position.y = MONOLITH_HEIGHT * 0.62;
  halo.scale.setScalar(17);
  object.add(halo);

  /* ---------------------------------------------------------------- shaft */
  // A faint column of light off the point, so the field can be picked out from the landing pad.
  const shaftGeometry = new THREE.CylinderGeometry(0.08, 0.5, SHAFT_HEIGHT, 8, 1, true);
  shaftGeometry.translate(0, MONOLITH_HEIGHT - 2 + SHAFT_HEIGHT / 2, 0);
  const shaftPosition = shaftGeometry.getAttribute('position');
  const shaftShade = new Float32Array(shaftPosition.count * 3);
  for (let i = 0; i < shaftPosition.count; i++) shaftShade.fill(shaftPosition.getY(i) < MONOLITH_HEIGHT ? 1 : 0, i * 3, i * 3 + 3);
  shaftGeometry.setAttribute('color', new THREE.BufferAttribute(shaftShade, 3));
  const shaftMaterial = holo(color, 0.2).clone();
  shaftMaterial.vertexColors = true;
  // Additive light adds up the same in any order: no need for three's back-then-front double draw.
  shaftMaterial.forceSinglePass = true;
  object.add(new THREE.Mesh(shaftGeometry, shaftMaterial));

  /* ------------------------------------------------------------ fragments */
  const count = Math.max(3, Math.round(8 * opts.detail));
  const fragmentGeometry = crystalGeometry({ radius: 0.17, height: 0.86, sink: 0 });
  fragmentGeometry.translate(0, -0.43, 0);
  const fragments = new THREE.InstancedMesh(fragmentGeometry, crystalShell(color), count);
  fragments.frustumCulled = false;
  const orbit = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    orbit[i * 6] = 3.3 + rand() * 1.5; // radius
    orbit[i * 6 + 1] = 5.6 + (i / Math.max(1, count - 1)) * 4.6 + rand() * 0.5; // height
    orbit[i * 6 + 2] = (i / count) * Math.PI * 2 * 1.618 + rand(); // phase
    orbit[i * 6 + 3] = 0.1 + rand() * 0.07; // rad/s
    orbit[i * 6 + 4] = 0.7 + rand() * 0.9; // size
    orbit[i * 6 + 5] = rand() * 6; // tumble phase
  }
  const placeFragments = (elapsed: number): void => {
    for (let i = 0; i < count; i++) {
      const k = i * 6;
      const a = orbit[k + 2] + elapsed * orbit[k + 3];
      _p.set(Math.cos(a) * orbit[k], orbit[k + 1] + Math.sin(elapsed * 0.5 + orbit[k + 5]) * 0.28, Math.sin(a) * orbit[k]);
      _q.setFromEuler(_e.set(0.5 + elapsed * 0.21 + orbit[k + 5], a, 0.35 + elapsed * 0.13));
      _m.compose(_p, _q, _s.setScalar(orbit[k + 4]));
      fragments.setMatrixAt(i, _m);
    }
    fragments.instanceMatrix.needsUpdate = true;
  };
  placeFragments(0);
  object.add(fragments);

  /* ------------------------------------------------------------ scan ring */
  const ringGeometry = new THREE.RingGeometry(2.4, 2.5, 36, 1);
  ringGeometry.rotateX(-Math.PI / 2);
  const ringMaterial = glow(opts.scanColor, 1.5).clone();
  ringMaterial.side = THREE.DoubleSide;
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  // A fainter echo trailing just below it.
  const echoMaterial = holo(opts.scanColor, 0.5).clone();
  echoMaterial.forceSinglePass = true;
  const echo = new THREE.Mesh(ringGeometry, echoMaterial);
  echo.position.y = -0.32;
  echo.scale.set(0.95, 1, 0.95);
  ring.add(echo);
  const placeRing = (elapsed: number): void => {
    const sweep = opts.reducedMotion ? 0.36 : 0.5 - 0.5 * Math.cos(elapsed * 0.42);
    const y = 1.3 + sweep * (MONOLITH_HEIGHT - 3.6);
    // Snug to the crystal: wide round the crown, narrow near the point.
    const fit = 1.28 - 0.62 * (y / MONOLITH_HEIGHT) ** 1.6;
    ring.position.y = y;
    ring.scale.set(fit, 1, fit);
  };
  placeRing(0);
  object.add(ring);

  const tint = new THREE.Color(color);
  let boost = 0;
  const setGlow = (level: number): void => {
    coreMaterial.color.copy(tint).multiplyScalar(1.7 + 0.45 * level + 0.9 * boost);
    haloMaterial.opacity = 0.15 + 0.1 * level + 0.12 * boost;
    shaftMaterial.opacity = 0.12 + 0.07 * level + 0.15 * boost;
    halo.scale.setScalar(16 + 2.5 * level);
  };
  setGlow(0.5);

  return {
    object,
    colliders,
    flash() {
      boost = opts.reducedMotion ? 0.35 : 1;
    },
    update(dt, elapsed) {
      boost *= Math.exp(-dt * 2.2);
      if (opts.reducedMotion) {
        setGlow(0.5);
        return;
      }
      setGlow(0.5 + 0.5 * Math.sin(elapsed * 0.9));
      placeFragments(elapsed);
      placeRing(elapsed);
    },
    dispose() {
      shellGeometry.dispose();
      coreGeometry.dispose();
      coreMaterial.dispose();
      haloMaterial.dispose();
      haloMap.dispose();
      shaftGeometry.dispose();
      shaftMaterial.dispose();
      fragmentGeometry.dispose();
      fragments.dispose();
      ringGeometry.dispose();
      ringMaterial.dispose();
      echoMaterial.dispose();
    },
  };
}

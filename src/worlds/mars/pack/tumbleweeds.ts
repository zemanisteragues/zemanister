/**
 * Tumbleweeds: dry balls of rust thorn that roll with the dust devils.
 *
 * A few circle the foot of each devil, the way its wind goes: drawn in, let out again,
 * bouncing as they roll. They are the weather's litter, not plants: nothing solid, one
 * instanced mesh in the kit's paint for all of them (one draw call, one more for their
 * shadows), and they hop over a rover that stands in their way instead of rolling through it.
 *
 * The devils are the dressing's: where each one is right now is read from the weather it hangs
 * in the scene ('mars-weather'). Under reduced motion they keep the devils' slow clock.
 */
import * as THREE from 'three';
import type { GameContext, System } from '../../../types';
import type { Weather } from '../../../world/mars/dressing/weather';
import { Sculpt, paintMaterial } from '../../../world/props';

/** How many roll with a small devil and with the big one, at full detail. */
const PER_SMALL = 4;
const PER_BIG = 6;
/** Radius of a weed, metres: smallest and largest. */
const SIZE = [0.34, 0.62] as const;
/** They roll at about this pace over the ground, m/s. */
const PACE = [3.2, 5.4] as const;
/** Nearest and furthest they come to a devil's axis, as shares of its core and of its pull. */
const NEAR = 1.5;
const FAR = 0.55;
/** A weed this close to the rover is over it; it starts to rise from RISE_FROM. */
const CLEAR = 2.6;
const RISE_FROM = 4.4;
/**
 * Only a rover on the ground is hopped over. One that a devil carries is far above the weeds:
 * they stay where they roll, and let go of it between these heights of the rover over their
 * own ground, metres.
 */
const ROVER_LOW = [2.5, 4] as const;
/** With no devil within this of the camera the whole mesh is left out, metres: a weed is a speck long before. */
const SEEN = 95;

interface Weed {
  /** Index of its devil in the weather's list. */
  devil: number;
  size: number;
  pace: number;
  /** Angle round the devil, and how it breathes in and out and bounces. */
  angle: number;
  swing: number;
  swingPace: number;
  hop: number;
  hopPace: number;
  /** Radians rolled so far. */
  roll: number;
}

/** A ball of twigs: three hoops and a few spokes, pale at the tips. */
function weedGeometry(): THREE.BufferGeometry {
  const s = new Sculpt();
  const twig = '#7a4a30';
  const pale = '#e0a56a';
  const dark = '#5f3524';
  s.torus(1, 0.1, 3, 7, twig);
  s.torus(0.97, 0.1, 3, 7, twig, { r: [Math.PI / 2, 0.5, 0] });
  s.torus(0.94, 0.1, 3, 7, dark, { r: [0.6, Math.PI / 2, 0.3] });
  s.torus(0.9, 0.09, 3, 7, dark, { r: [1.1, 0.4, 1.2] });
  s.torus(0.72, 0.09, 3, 6, twig, { r: [0.3, 1.0, 2.0] });
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4;
    const b = i * 1.3 + 0.6;
    s.beam([0, 0, 0], [Math.sin(a) * Math.cos(b) * 1.1, Math.sin(b) * 1.1, Math.cos(a) * Math.cos(b) * 1.1], 0.09, 0.09, i % 2 === 0 ? pale : twig);
  }
  return s.build();
}

const _matrix = new THREE.Matrix4();
const _quaternion = new THREE.Quaternion();
const _position = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _axis = new THREE.Vector3();

export function createTumbleweeds(ctx: GameContext): System {
  const weather = ctx.scene.getObjectByName('mars-weather')?.userData.weather as Weather | undefined;
  // No weather (Mars did not build, or it was skipped): nothing rolls.
  if (!weather || weather.devils.length === 0) return {};
  const devils = weather.devils;
  const detail = ctx.quality.settings.detail;
  const share = detail >= 0.9 ? 1 : detail >= 0.6 ? 0.75 : 0.5;

  // Seeded by hand: the same weeds every visit.
  let seed = 0x5eed;
  const random = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const weeds: Weed[] = [];
  devils.forEach((devil, k) => {
    const count = Math.max(2, Math.round((devil.big ? PER_BIG : PER_SMALL) * share));
    for (let i = 0; i < count; i++) {
      weeds.push({
        devil: k,
        size: SIZE[0] + (SIZE[1] - SIZE[0]) * random() * (devil.big ? 1 : 0.8),
        pace: PACE[0] + (PACE[1] - PACE[0]) * random(),
        angle: (i / count) * Math.PI * 2 + random(),
        swing: random() * Math.PI * 2,
        swingPace: 0.25 + 0.3 * random(),
        hop: random() * Math.PI * 2,
        hopPace: 2.2 + 1.8 * random(),
        roll: random() * 6,
      });
    }
  });

  const geometry = weedGeometry();
  const mesh = new THREE.InstancedMesh(geometry, paintMaterial(), weeds.length);
  mesh.name = 'mars-tumbleweeds';
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  // They are spread over three patches of the plain: one box would be the whole world.
  mesh.frustumCulled = false;
  mesh.userData.selfCulled = true;
  ctx.scene.add(mesh);

  const place = (dt: number): void => {
    const rover = ctx.rover?.position;
    for (let i = 0; i < weeds.length; i++) {
      const weed = weeds[i];
      const devil = devils[weed.devil];
      if (!devil) continue;
      const step = dt * devil.pace;
      weed.swing += weed.swingPace * step;
      weed.hop += weed.hopPace * step;
      const near = devil.core * NEAR + weed.size;
      const far = Math.max(near + 2, devil.pull * FAR);
      const radius = near + (far - near) * (0.5 + 0.5 * Math.sin(weed.swing));
      // The same pace over the ground wherever it is: quicker round when it is close in.
      weed.angle += (devil.dir * weed.pace * step) / radius;
      weed.roll += (weed.pace * step) / weed.size;
      const cos = Math.cos(weed.angle);
      const sin = Math.sin(weed.angle);
      const x = devil.px + cos * radius;
      const z = devil.pz + sin * radius;
      const bounce = Math.sin(weed.hop);
      const ground = ctx.terrain.heightAt(x, z);
      let y = ground + weed.size * 0.92 + bounce * bounce * weed.size * 0.9;
      if (rover) {
        const gap = Math.hypot(x - rover.x, z - rover.z);
        const low = (ROVER_LOW[1] - (rover.y - ground)) / (ROVER_LOW[1] - ROVER_LOW[0]);
        if (gap < RISE_FROM && low > 0) {
          // Eased up as it comes near and down as it leaves, not thrown there in one frame.
          const near = Math.min(1, (RISE_FROM - gap) / (RISE_FROM - CLEAR));
          const share = near * near * (3 - 2 * near) * Math.min(1, low);
          const over = rover.y + 1.2 + Math.max(0, CLEAR - gap) * 0.5 + weed.size;
          if (over > y) y += (over - y) * share;
        }
      }
      // It rolls about the line from the devil to itself, the way it travels.
      _axis.set(cos, 0, sin);
      _quaternion.setFromAxisAngle(_axis, -devil.dir * weed.roll);
      _matrix.compose(_position.set(x, y, z), _quaternion, _scale.setScalar(weed.size));
      mesh.setMatrixAt(i, _matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  place(0);

  return {
    update(dt) {
      // Out of sight of every devil: nothing to move, nothing to draw.
      const eye = ctx.camera.position;
      let nearest = Infinity;
      for (let k = 0; k < devils.length; k++) nearest = Math.min(nearest, Math.hypot(eye.x - devils[k].px, eye.z - devils[k].pz));
      mesh.visible = nearest < SEEN;
      if (mesh.visible) place(dt);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
    },
  };
}

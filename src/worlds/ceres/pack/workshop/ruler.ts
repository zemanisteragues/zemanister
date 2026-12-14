/**
 * The bend's ruler: a copper ribbon laid on the ground from the bend's pad straight out of
 * the world, for the eye to follow when the planet's curve is rolled out flat.
 *
 * WHY. What the bend's lever changes is real and small: the horizon lifts by a seventh of the
 * screen, and what comes into view is bare grey ground fading to a near-black sky, with
 * nothing standing past the radius to rise with it. So a ribbon lies out there: from 2 m past
 * the pad, along the bearing from the world's centre through the pad, to 160 m from the
 * centre (the drawn ground ends at 162), with a cross tick at every 10 m of radius from 120
 * out and a wide one at the radius itself. It has a vertex every half ground cell, so the
 * picture bends it with the ground under it to millimetres. Bent, it runs over the brow a few
 * metres past the radius and is gone; flat, its far end comes up over the horizon and it lies
 * straight to the end of the ground. Reckoned, not driven.
 *
 * WHEN IT SHOWS. While the rover is on the bend's pad (so the BEFORE is seen first), while the
 * lever is thrown, and until the roll is back at nothing (`edge.flat`), for a rover inside the
 * radius. A rover at the radius or beyond never sees it: the pad is some 11 m inside the
 * radius, the lever falls 16 m from the yard's middle, and `edge.flat` is nothing at the
 * radius whatever was asked. That number is a frame old where this is updated (the edge has
 * its turn after the rover and the camera), so the radius is also asked of where the rover
 * stands, which is this frame's: not one frame of it is drawn from the radius on. So the carry
 * round the world never meets it.
 *
 * RULES IT KEEPS. Not built with the place (the warm-up makes it, or the first drive onto the
 * pad). One mesh in the workshop's self-lit material: one draw call, and only while it shows.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../../config';
import { edge } from '../../../../core/edge';
import type { GameContext } from '../../../../types';
import { hdrGain } from '../../../../world/scatter/shared';
import { COPPER } from '../layout';
import { ribbon, ribbonArrays, ribbonMesh } from './cells';
import { RULER } from './plan';

const WORLD = 'ceres';

export interface Ruler {
  readonly built: boolean;
  readonly shown: boolean;
  build(): void;
  /** Every frame. `onPad`: the rover is on the bend's pad. `thrown`: the bend's lever is. */
  update(onPad: boolean, thrown: boolean): void;
  dispose(): void;
}

/** `parent`: the furniture's group. `material`: the workshop's self-lit material. `pad`: the bend's pad. */
export function createRuler(ctx: GameContext, parent: THREE.Object3D, material: THREE.Material, pad: { x: number; z: number }): Ruler {
  const def = WORLDS[WORLD];
  let mesh: THREE.Mesh | null = null;

  return {
    get built() {
      return mesh !== null;
    },
    get shown() {
      return mesh !== null && mesh.visible;
    },
    build() {
      if (mesh || def.surface !== 'field' || !ctx.terrain.has(WORLD)) return;
      const ground = ctx.terrain.of(WORLD);
      const heightAt = (x: number, z: number): number => ground.heightAt(x, z);
      const [cx, cz] = def.center;
      const out = Math.hypot(pad.x - cx, pad.z - cz);
      if (out < 1e-3) return;
      // Straight out of the world, through the pad.
      const dx = (pad.x - cx) / out;
      const dz = (pad.z - cz) / out;
      const step = def.size / def.cells / 2;
      const arrays = ribbonArrays();
      const at = (radius: number): [number, number] => [cx + dx * radius, cz + dz * radius];
      const [ax, az] = at(out + RULER.start);
      const [bx, bz] = at(RULER.end);
      ribbon(arrays, heightAt, ax, az, bx, bz, RULER.width, step, RULER.lift);
      // A tick lies across the ruler: a short ribbon as thick as the ruler is wide.
      const tick = (radius: number, width: number): void => {
        const [x, z] = at(radius);
        ribbon(arrays, heightAt, x + (dz * width) / 2, z - (dx * width) / 2, x - (dz * width) / 2, z + (dx * width) / 2, RULER.width, step, RULER.lift + 0.01);
      };
      tick(def.radius, RULER.radiusWidth);
      for (let radius = RULER.from; radius <= RULER.end; radius += RULER.tick) tick(radius, RULER.tickWidth);
      // Copper, a little past white so that it reads on the pale ground and against the dark far side.
      const color = new THREE.Color(COPPER).multiplyScalar(hdrGain(COPPER, 1.3));
      for (let i = 0; i < arrays.colors.length; i += 3) {
        arrays.colors[i] = color.r;
        arrays.colors[i + 1] = color.g;
        arrays.colors[i + 2] = color.b;
      }
      mesh = ribbonMesh(arrays, material, 'ceres-workshop-ruler');
      // It runs past where the world's own curve draws the ground lower than it stands: never judged by where it stands.
      mesh.frustumCulled = false;
      mesh.visible = false;
      parent.add(mesh);
    },
    update(onPad, thrown) {
      if (!mesh) return;
      // `edge.flat` is a frame old here: a place's update has its turn before the rover's, the
      // camera's and the edge's, so in the first frame at the radius it still holds the little
      // that was left just inside it. Where the rover stands is this frame's (the physics has
      // placed it), and it is what the edge reckons `past` from later in the same frame.
      const p = ctx.rover?.position;
      const inside = p !== undefined && Math.hypot(p.x - def.center[0], p.z - def.center[1]) < def.radius;
      mesh.visible = onPad || thrown || (inside && edge.flat > 0);
    },
    dispose() {
      if (!mesh) return;
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh = null;
    },
  };
}

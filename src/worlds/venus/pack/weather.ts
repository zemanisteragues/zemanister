/**
 * The air of Venus: thick enough to lean on.
 *
 *   drag        The air takes speed off the rover all the time. On its wheels that is what
 *               sets its top speed (the engine of `feel` against the drag: about 10.5 m/s,
 *               15 on boost) and what stops it within a few metres of lifting off the
 *               throttle.
 *   the paddle  With no wheel on the ground the rover can still be driven: the throttle
 *               paddles it through the air the way its nose points, to 4.5 m/s forwards
 *               or back, and without it the air stops a hop in about a second. So a hop is
 *               two seconds of flight that the throttle lengthens or cuts short and the
 *               wheel steers: held, it carries about 10 m from a slow run-up and 14 m from
 *               top speed; let go, 4 to 8 m.
 *   the crust   Everything a rover can stand on in the lava lake (the slabs and the islets)
 *               is soft underwheel and holds it to about 6 m/s, and to less in the few
 *               metres a slab gives: no run-up on the crust is long enough to overshoot
 *               by much.
 *   the volcano Lightning is silent here and the haze hides the cone from the port. For the
 *               length of a flash the summit is drawn through the haze as a pale shape, so
 *               the visitor learns where it stands.
 *   sound       The bed's hiss rises and falls a little with slow gusts, and its rumble
 *               swells near lava.
 */
import * as THREE from 'three';
import { edge } from '../../../core/edge';
import type { GameContext, System } from '../../../types';
import { CONE, LAKE, WORLD } from './layout';

/**
 * Share of its speed the rover loses each second: on its wheels (against the engine of `feel`
 * this is the world's top speed, see feel.ts), on the crust of the lake (whatever stands in
 * the lava, a metre in from the shore), and with no wheel on the ground.
 */
export const GROUND_DRAG = 0.9;
export const CRUST_DRAG = 1.8;
export const AIR_DRAG = 1.2;
/** What full throttle adds in the air, m/s² along the nose: against the drag, 4.5 m/s. */
export const PADDLE = 5.4;
const CRUST_REACH = -1;

/** Seconds the summit stays lit after a stroke. */
const FLASH_FADE = 0.6;

export interface Weather extends System {
  /** How brightly the summit is lit right now, 0 … 1 (for tests). */
  readonly lit: number;
}

export function createWeather(ctx: GameContext): Weather {
  const crust = LAKE.shore + CRUST_REACH;
  const drag = ctx.rover.addPush({
    world: WORLD,
    sample(position, velocity, out) {
      const rover = ctx.rover;
      if (rover.grounded) {
        const dx = position.x - LAKE.x;
        const dz = position.z - LAKE.z;
        const k = dx * dx + dz * dz < crust * crust ? CRUST_DRAG : GROUND_DRAG;
        out.x = -k * velocity.x;
        out.z = -k * velocity.z;
        return;
      }
      // In the air: the drag, and the paddle along the nose for as much throttle as is held.
      const paddle = PADDLE * Math.max(-1, Math.min(1, ctx.input ? ctx.input.state.throttle : 0));
      const heading = rover.heading;
      out.x = -AIR_DRAG * velocity.x - Math.sin(heading) * paddle;
      out.z = -AIR_DRAG * velocity.z - Math.cos(heading) * paddle;
    },
  });

  // The summit, as a shell just over the cone's flank and its lip: bright at the lip, nothing by mid-slope.
  const foot = CONE.radius * 0.72;
  const lipY = ctx.terrain.heightAt(CONE.x + CONE.lip, CONE.z);
  const footY = ctx.terrain.heightAt(CONE.x + foot, CONE.z);
  const floorY = ctx.terrain.heightAt(CONE.x, CONE.z);
  const profile = [new THREE.Vector2(CONE.floor, floorY + 0.4), new THREE.Vector2(CONE.lip, lipY + 0.4), new THREE.Vector2(foot, footY + 0.4)];
  const geometry = new THREE.LatheGeometry(profile, 28);
  const shade = new Float32Array(geometry.getAttribute('position').count * 3);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getZ(i));
    const k = r <= CONE.lip ? 0.55 : Math.max(0, 1 - (r - CONE.lip) / (foot - CONE.lip)) ** 1.5;
    shade[i * 3] = k;
    shade[i * 3 + 1] = k * 0.86;
    shade[i * 3 + 2] = k * 0.55;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  // Not fogged: for a moment the light reaches the eye through the haze.
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  const summit = new THREE.Mesh(geometry, material);
  summit.name = 'venus-summit-flash';
  summit.position.set(CONE.x, 0, CONE.z);
  summit.visible = false;
  // Not the far-cull's to show: it is hidden except during a flash.
  summit.userData.selfCulled = true;
  ctx.scene.add(summit);

  let lit = 0;
  /** The first hop of a visit says what this air does to it. */
  let told = false;
  const offs = [
    ctx.events.on('sky:flash', ({ strength }) => {
      if (ctx.worlds.current.id !== WORLD) return;
      lit = Math.max(lit, Math.min(1, strength));
    }),
    ctx.events.on('rover:hop', () => {
      if (told || ctx.worlds.current.id !== WORLD || ctx.activities.current) return;
      told = true;
      ctx.events.emit('ui:notice', { text: 'Thick air: a hop floats. The throttle carries it, the wheel steers it.' });
    }),
    ctx.events.on('world:change', ({ to }) => {
      if (to !== WORLD) told = false;
    }),
  ];

  const lakeX = LAKE.x;
  const lakeZ = LAKE.z;
  // Reused every frame: the loops are fed without making anything.
  const windTone = { tone: 0.2 };
  const stormTone = { tone: 0 };

  return {
    get lit() {
      return lit;
    },
    update(dt, elapsed) {
      if (lit > 0) {
        lit = Math.max(0, lit - dt / FLASH_FADE);
        summit.visible = lit > 0;
        material.opacity = 0.5 * lit * lit;
      }
      // Slow gusts in the hiss; the rumble grows towards the lake and the cone.
      const gust = ctx.reducedMotion ? 0.12 : 0.12 + 0.1 * Math.sin(elapsed * 0.31) * Math.sin(elapsed * 0.13 + 1.7);
      ctx.audio?.loop('wind', Math.max(0, gust), windTone);
      const rover = ctx.rover;
      if (rover) {
        const p = rover.position;
        const toLake = Math.max(0, Math.hypot(p.x - lakeX, p.z - lakeZ) - LAKE.shore);
        const toCone = Math.max(0, Math.hypot(p.x - CONE.x, p.z - CONE.z) - CONE.lip);
        // Heard by where the rover is, and a rover carried round the world is somewhere else in
        // one step (src/contract/edge.ts): the lake's shore is 47 m from where that happens on
        // its own side and 250 m on the other. So the rumble dies away as the rover drives out
        // over the horizon, and is silent on both sides of the carry.
        const near = Math.max(0, 1 - Math.min(toLake, toCone) / 60) * (1 - edge.weight);
        if (near > 0) {
          stormTone.tone = 0.3 * near;
          ctx.audio?.loop('storm', 0.35 * near, stormTone);
        }
      }
    },
    dispose() {
      for (const off of offs) off();
      drag.remove();
      summit.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

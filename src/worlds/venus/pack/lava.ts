/**
 * The lava of Venus: the lake, the pond in the volcano's crater, and what lava does to a rover.
 *
 * THE BODIES are water bodies with a lava look that nothing floats in. The lake fills the bowl
 * of ground.ts to its level; the pond lies on the crater's floor. Both are heard (a low
 * seethe) and both light the haze above them: additive cards standing on the surface, which
 * fade out with distance as the haze does.
 *
 * THE RULE. Lava is not driven through. A rover whose wheels go under the surface of a body,
 * or that stands on the glowing floor of a channel, is put back where it last stood on cool
 * ground, at rest. Should it go in again from the same place within a few seconds it is
 * recalled to the port instead, so nobody is left bouncing between a bank and the lava. The
 * crossing takes the rule over while one of its runs is on (`intercept`): there a dip costs
 * time and the rover goes back to the last islet.
 */
import * as THREE from 'three';
import type { GameContext, System, WaterBodyDef } from '../../../types';
import { holo } from '../../../world/materials';
import { waterReady } from '../../../world/water';
import { CONE, ISLET_FREEBOARD, LAKE, STONES, TONE, WORLD } from './layout';

/** Height of the chassis above the wheels' undersides, as the rover rides. */
const RIDE = 0.87;
/** The wheels are this far under the surface before the lava has the rover: a splash at the edge is forgiven. */
const DIP = 0.25;
/** Seconds on a channel's floor before it counts (a wheel may clip the edge of the glow). */
const SCORCH = 0.12;
/** The wheels are on a channel's floor when they are no higher than this above it (the rover pitches on its banks). */
const FLOOR_REACH = 0.35;
/** Cool spots are remembered this often, and this many of them: the oldest is where the rover goes back to. */
const NOTE_EVERY = 0.2;
const NOTES = 5;
/**
 * In again within this many seconds, within this many metres of the last dip: recalled to the
 * port. Short: it is for a throttle that was never lifted (in again after 1.3 s), not for a
 * second try at a hop (4 s or more), which is put back like the first.
 */
const AGAIN = { seconds: 3, metres: 16 } as const;

const LAVA_LOOK = { shallow: '#ffb040', deep: '#e0500c', sheen: '#5a1608', foam: '#ffe08a', alpha: [1, 1], glow: '#ff5a14', swell: 0.45, pace: 0.3 } as const;

/** The lake, as the water system knows it. The same object `ctx.water.bodyAt` answers with. */
export const LAKE_BODY: WaterBodyDef = {
  id: 'venus:lava',
  x: LAKE.x,
  z: LAKE.z,
  radius: LAKE.radius,
  level: LAKE.level,
  swimmable: false,
  sound: 'lava',
  look: LAVA_LOOK,
};

/** What a dip was into, for whoever takes the rule over. */
export type DipKind = 'lake' | 'pond' | 'channel';

export interface Lava extends System {
  readonly lake: WaterBodyDef;
  /** The pond in the crater; null when the crater's floor could not be found. */
  readonly pond: WaterBodyDef | null;
  /**
   * Set by the crossing while a run is on: asked first when the rover goes into the lava;
   * true means it has dealt with it (the rover was moved).
   */
  intercept: ((kind: DipKind) => boolean) | null;
  /** How many times the rule has put the rover back, and how many of those were recalls to the port. */
  readonly counts: { readonly dips: number; readonly recalls: number };
}

interface Note {
  x: number;
  z: number;
  heading: number;
  /** Height of what it stood on, where that is not the terrain (an islet). */
  surface: number | null;
  set: boolean;
}

/**
 * Light standing in the haze over a body: low upright fans scattered across its surface, each
 * brightest at its foot in the middle and dark all round its edge, so that from any side they
 * run together into a glow with no outline. `count` of them, each two crossed fans. Faint:
 * a dozen overlap along a line of sight across the lake, and the lava under them is already
 * as bright as the sky allows.
 */
function glowCards(x: number, z: number, level: number, radius: number, width: number, height: number, count: number): { mesh: THREE.Mesh; dispose(): void } {
  const positions: number[] = [];
  const colors: number[] = [];
  const tint = new THREE.Color(TONE.lava);
  const golden = 2.399963229728653;
  const RIM = 6;
  for (let i = 0; i < count; i++) {
    // A sunflower's seeds: even cover, no rows.
    const r = radius * Math.sqrt((i + 0.5) / count);
    const a = i * golden;
    const cx = x + Math.cos(a) * r;
    const cz = z + Math.sin(a) * r;
    const size = 0.75 + (0.5 * ((i * 7) % 5)) / 4;
    const foot = level + 0.05;
    for (const turn of [a * 1.7, a * 1.7 + Math.PI / 2]) {
      const ux = Math.cos(turn) * (width / 2) * size;
      const uz = Math.sin(turn) * (width / 2) * size;
      // A fan from the middle of the foot (lit) to a half-ellipse above it (dark).
      for (let k = 0; k < RIM; k++) {
        const a0 = (k / RIM) * Math.PI;
        const a1 = ((k + 1) / RIM) * Math.PI;
        positions.push(cx, foot, cz, cx + Math.cos(a0) * ux, foot + Math.sin(a0) * height * size, cz + Math.cos(a0) * uz, cx + Math.cos(a1) * ux, foot + Math.sin(a1) * height * size, cz + Math.cos(a1) * uz);
        colors.push(tint.r, tint.g, tint.b, 0, 0, 0, 0, 0, 0);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(positions.length).fill(0), 3));
  geometry.computeBoundingSphere();
  // A copy of the kit's additive light, so that its vertex colours can shape it.
  const material = holo('#ffffff', 0.055).clone();
  material.vertexColors = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'venus-lava-glow';
  // Drawn after the lava it stands on.
  mesh.renderOrder = 2;
  return {
    mesh,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

export async function createLava(ctx: GameContext): Promise<Lava> {
  const detail = ctx.quality.settings.detail;
  const lake = ctx.water.add(LAKE_BODY);

  // The pond: on the crater's level floor, up to where the wall has risen a little under a metre.
  const floorY = ctx.terrain.heightAt(CONE.x, CONE.z);
  const pondRadius = CONE.floor + 4;
  const rimY = Math.min(
    ctx.terrain.heightAt(CONE.x + pondRadius, CONE.z),
    ctx.terrain.heightAt(CONE.x - pondRadius, CONE.z),
    ctx.terrain.heightAt(CONE.x, CONE.z + pondRadius),
    ctx.terrain.heightAt(CONE.x, CONE.z - pondRadius),
  );
  const pondBody: WaterBodyDef | null =
    rimY > floorY + 1.1
      ? { id: 'venus:crater-pond', x: CONE.x, z: CONE.z, radius: pondRadius, level: floorY + 0.85, swimmable: false, sound: 'lava', look: { ...LAVA_LOOK, swell: 0.3 } }
      : null;
  const pond = pondBody ? ctx.water.add(pondBody) : null;
  await waterReady(lake);
  if (pond) await waterReady(pond);

  const lakeGlow = glowCards(LAKE_BODY.x, LAKE_BODY.z, LAKE_BODY.level, LAKE.shore * 0.9, 36, 10, detail >= 0.9 ? 16 : 10);
  ctx.scene.add(lakeGlow.mesh);
  const pondGlow = pondBody ? glowCards(pondBody.x, pondBody.z, pondBody.level, CONE.floor, 16, 9, 4) : null;
  if (pondGlow) ctx.scene.add(pondGlow.mesh);

  /* ------------------------------------------------------------- the rule */

  const notes: Note[] = Array.from({ length: NOTES }, () => ({ x: 0, z: 0, heading: 0, surface: null, set: false }));
  let noteAt = 0;
  let sinceNote = 0;
  let scorch = 0;
  let dips = 0;
  let recalls = 0;
  /** Where and how long ago the rule last put the rover back. */
  const last = { x: 0, z: 0, ago: Infinity };

  /** The lava body whose surface lies over the ground at (x, z), if any. */
  const bodyOver = (x: number, z: number): WaterBodyDef | null => {
    const body = ctx.water.bodyAt(x, z);
    if (body !== LAKE_BODY && body !== pondBody) return null;
    return body && ctx.terrain.heightAt(x, z) < body.level ? body : null;
  };
  /** The top of the islet the point stands on, with a metre to spare from its edge; null off the islets. */
  const isletUnder = (x: number, z: number): number | null => {
    for (const stone of STONES) {
      if (!stone.islet) continue;
      const dx = x - stone.x;
      const dz = z - stone.z;
      if (dx * dx + dz * dz < (stone.radius - 1.2) ** 2) return LAKE.level + ISLET_FREEBOARD;
    }
    return null;
  };
  const cool = (x: number, z: number): boolean => ctx.terrain.surfaceAt(x, z) !== 'lava' && bodyOver(x, z) === null;

  const forget = (): void => {
    for (const note of notes) note.set = false;
    sinceNote = 0;
    scorch = 0;
  };

  /** Remember where the rover stands, if that is cool ground with room round it. */
  const note = (x: number, z: number, y: number, heading: number): void => {
    let surface: number | null = null;
    if (bodyOver(x, z)) {
      surface = isletUnder(x, z);
      // Over the lava and not on an islet: on a slab, which will not be there to come back to.
      if (surface === null || y - RIDE < surface - 0.3) return;
    } else if (!(cool(x, z) && cool(x + 1.6, z) && cool(x - 1.6, z) && cool(x, z + 1.6) && cool(x, z - 1.6))) {
      return;
    }
    const slot = notes[noteAt];
    noteAt = (noteAt + 1) % NOTES;
    slot.x = x;
    slot.z = z;
    slot.heading = heading;
    slot.surface = surface;
    slot.set = true;
  };

  const putBack = (kind: DipKind): void => {
    const rover = ctx.rover;
    const p = rover.position;
    if (kind !== 'channel') ctx.water.splash(p.x, p.z, 0.8);
    dips++;
    if (system.intercept?.(kind)) {
      forget();
      return;
    }
    // The oldest spot remembered: a second or so back from the edge.
    let spot: Note | null = null;
    for (let i = 0; i < NOTES; i++) {
      const candidate = notes[(noteAt + i) % NOTES];
      if (candidate.set) {
        spot = candidate;
        break;
      }
    }
    const again = last.ago < AGAIN.seconds && Math.hypot(p.x - last.x, p.z - last.z) < AGAIN.metres;
    last.x = p.x;
    last.z = p.z;
    last.ago = 0;
    if (!spot || again) {
      recalls++;
      forget();
      ctx.events.emit('ui:notice', { text: 'Too hot to stay. Recalled to Cinder Rest.' });
      rover.respawn();
      return;
    }
    const { x, z, heading, surface } = spot;
    forget();
    ctx.events.emit('ui:notice', { text: kind === 'channel' ? 'Lava underfoot. Back on cool ground: hop it.' : 'Into the lava. Back on cool ground.' });
    if (surface === null) rover.teleport(x, z, heading);
    else rover.teleport(x, z, heading, surface);
  };

  const offs = [
    // Wherever the rover was put (a reset, a quick trip, a flight), what was remembered is stale.
    ctx.events.on('rover:respawn', forget),
    ctx.events.on('rover:teleport', forget),
    // Carried round the world (src/contract/edge.ts): the spots remembered lie on the far side
    // now, or, moved along with the rover, beyond where it is carried from. Either way a dip
    // would put it back half a world away. Forgotten; new ones are noted within the second.
    ctx.events.on('rover:shift', forget),
    ctx.events.on('world:change', forget),
  ];

  const system: Lava = {
    lake: LAKE_BODY,
    pond: pondBody,
    intercept: null,
    get counts() {
      return { dips, recalls };
    },
    fixedUpdate(dt) {
      const rover = ctx.rover;
      if (!rover || ctx.worlds.current.id !== WORLD) return;
      last.ago += dt;
      // Inside the rocket, on its ramp, or carried: not the rule's to move.
      if (rover.stowed || rover.held || ctx.state.cinematic || ctx.flight?.busy) return;
      const p = rover.position;

      const body = bodyOver(p.x, p.z);
      if (body && p.y - RIDE < body.level - DIP) {
        // Not on an islet's flank: the rock there stands under the surface too.
        const islet = body === LAKE_BODY ? isletUnder(p.x, p.z) : null;
        if (islet === null) {
          putBack(body === LAKE_BODY ? 'lake' : 'pond');
          return;
        }
      }
      // On a channel's floor: on its wheels there, or lying in it. By height, not by what the wheels
      // touch: the arch's deck stands over the same floor, and a hop passes well above it.
      if (!body && ctx.terrain.surfaceAt(p.x, p.z) === 'lava' && p.y - RIDE < ctx.terrain.heightAt(p.x, p.z) + FLOOR_REACH) {
        scorch += dt;
        if (scorch > SCORCH) {
          putBack('channel');
          return;
        }
      } else {
        scorch = 0;
      }

      sinceNote += dt;
      if (sinceNote >= NOTE_EVERY && rover.grounded) {
        sinceNote = 0;
        note(p.x, p.z, p.y, rover.heading);
      }
    },
    dispose() {
      for (const off of offs) off();
      lakeGlow.dispose();
      pondGlow?.dispose();
      lake.remove();
      pond?.remove();
    },
  };
  return system;
}

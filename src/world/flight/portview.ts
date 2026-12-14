/**
 * The resting view for ports: while the rover stands on the ground near the ship on a pad and
 * faces it, the chase view rests looking up at it.
 *
 * WHY. The driving view ends 13 degrees above level. From a port's spawn that shows the
 * lowest 12 m of a ship that stands 68 m tall: the one thing a port is for would be cut off
 * at the knees every time a visitor arrives. So the look is raised, the lens widened and the
 * pitch lowered, by how far off the ship is: its top is in the resting view from 62 m, its
 * middle from a port's spawn; the 16 m lander is whole from its approach mark.
 *
 * HOW (`CameraApi.setRest`, three numbers; a drag wins, as with every rest):
 *  - The lens rests about 13 m behind the rover and 3 m up. From there the ship's top stands
 *    `E` degrees above level.
 *  - What the picture shows above level is `fov / 2 + 9 + lift - pitch` (half the field of
 *    view, plus the 9 degrees the rover sits below the middle: 0.215 of the rig's OWN 42 degree
 *    lens, which a wider rest does not change; plus the lift, less the camera's elevation about
 *    the rover). The rig's own: fov 42, pitch 17, no lift: 13. The pitch the rig rests at is
 *    the WORLD's where the world names one (`WorldDef.view.pitch`: 9 on a ring, whose picture
 *    then ends 21 degrees up), and it is read in every frame, where it is used: the rest is
 *    lowered from THAT, and is no rest at all while it would be the world's own.
 *  - First the lens is widened, to 60 at most; then the pitch is lowered, to 7 at least (the
 *    rover stays in the picture: a lower lens needs less lift; a world that rests lower than
 *    that keeps its own); then the look is lifted, by
 *    13 at most (more, and the rover leaves the bottom of a 60 degree picture: it sits 9 degrees
 *    under the middle and the look's lift comes on top). Each only as far as it takes to bring `E` and 3 degrees of sky into view.
 *  - It comes on with the facing (in full within 35 degrees of the ship, not at all past 50)
 *    and with the distance (in full within 130 m, not at all past 150): turning away gives
 *    the rig's own rest back.
 *
 * RULES. It speaks only while the flight says so (a whole ship parked on the world in the
 * picture, the rover on the ground and not aboard, nobody else's view) and gives the rest back
 * ONCE when that ends. It keeps out of two more things by itself. A RUN has the view: while
 * an activity is on it says nothing (a run that hints its own rest only with motion, or not
 * at all, was raised and widened for two or three seconds a lap wherever it passed within
 * 150 m of a ship). And a rover more than HIGH metres over the terrain is not at a port,
 * however near the ship it is in plan (a rock in the air 66 m up and 143 m from the pad is
 * no place to look up at the ship from). The rig keeps ONE rest, and another place may set its own where this
 * one speaks (the black hole's played finale, at its port, on wheels). So before it sends or
 * clears, it reads what the rig holds: a hint that is neither the rig's own rest nor what was
 * last sent from here is somebody else's, and is neither replaced nor cleared; and only what
 * was sent from here is taken back. (The rig gives the rest it holds as `CameraApi.rest`. With
 * no rig yet, this module goes by what it sent.) One rest object, reused, sent only when a
 * number has moved by half a degree (a degree of lens). After anything placed the rover the
 * rig has dropped the hint: `placed` has it sent again. Reckoned, not driven: the lens's place
 * and the rig's own pitch and frame drop are read off core/camera.ts by hand.
 *
 * DEBUG: `on`, `fov`, `pitch`, `lift` (degrees) show as `portview` of the flight's
 * (`window.__zemanister.systems.flight.debug`).
 */
import * as THREE from 'three';
import { CONFIG } from '../../config';
import type { CameraSystem, GameContext, Ship } from '../../types';
import { smoothstep } from './plan';

/** The rest the rig holds, as it gives it (`CameraApi.rest`): the pitch in radians (null: the rig's own), the lens and the lift in degrees (0: none). */
type StandingRest = CameraSystem['rest'];

const DEG = Math.PI / 180;
/** The rig's own resting view (core/camera.ts): the camera's elevation about the rover, degrees, on a world that names none of its own (`WorldDef.view.pitch`), and the share of the field of view the rover sits below the middle of the picture. */
const RIG = { pitch: 17, drop: 0.215 } as const;
/** A rover more than this far over the terrain is not at a port, metres. */
const HIGH = 20;
/** Where the resting lens stands from the rover, metres. */
const LENS = { behind: 13, up: 3 } as const;
/** How far each of the three may go: the widest lens, the lowest pitch and the most lift, degrees. */
const MOST = { fov: 60, pitch: 7, lift: 13 } as const;
/** Sky kept above the ship's top, degrees. */
const MARGIN = 3;
/** It comes on between these angles off the ship (degrees) and these distances from it (metres). */
const FACING = { full: 35, none: 50 } as const;
const REACH = { full: 130, none: 150 } as const;

export interface PortViewDebug {
  readonly on: boolean;
  readonly fov: number;
  readonly pitch: number;
  readonly lift: number;
}

export interface PortView {
  /** One frame. `ship`: the ship parked on the world in the picture, when the rover is on the ground there and the view is the rover's own; else null. */
  update(ship: Ship | null): void;
  /** Something placed the rover (the rig has dropped the hint): it is sent again. */
  placed(): void;
  readonly debug: PortViewDebug;
  dispose(): void;
}

export function makePortView(ctx: GameContext): PortView {
  const top = new THREE.Vector3();
  const rest = { pitch: 0, fov: 0, lift: 0 };
  /** A rest of this module's is on; what it was last sent as (degrees); and it must be sent again. */
  let on = false;
  let fovAt = 0;
  let pitchAt = 0;
  let liftAt = 0;
  let stale = false;
  const ownFov = CONFIG.camera.fov;
  /** How far below the middle of the picture the rover sits, degrees: a share of the rig's OWN lens (core/camera.ts frameDrop goes by its base field of view), whatever lens a rest asks for. */
  const sits = RIG.drop * ownFov;
  /** The pitch the rig rests at on the world the rover is on, degrees: the world's own where it names one. */
  const rigPitch = (): number => ctx.worlds.current.view?.pitch ?? RIG.pitch;

  /** The rest the rig holds now; undefined before there is a rig. */
  const standing = (): StandingRest | undefined => (ctx.cameraRig as CameraSystem | undefined)?.rest;
  /** `held` is what this module last sent. (With no rig to ask, it is taken to be.) */
  const mine = (held: StandingRest | undefined): boolean =>
    held === undefined || (held.pitch !== null && Math.abs(held.pitch - rest.pitch) < 1e-6 && Math.abs(held.fov - rest.fov) < 0.01 && Math.abs(held.lift - rest.lift) < 0.01);

  const drop = (): void => {
    if (!on) return;
    on = false;
    // Only what was sent from here is taken back: a hint somebody else has set since stands.
    if (mine(standing())) ctx.cameraRig?.setRest(null);
  };

  return {
    update(ship) {
      const rig = ctx.cameraRig;
      const rover = ctx.rover;
      if (!ship || !rig || !rover || rig.subject || rig.scripted || rover.weightless || rover.stowed) {
        drop();
        return;
      }
      // Whose rest the rig holds: what was sent from here, the rig's own (a placement, or a hint taken back, has
      // cleared it: nothing of this module's is on), or somebody else's, which stands until they take it back.
      const held = standing();
      if (held !== undefined && !(on && mine(held))) {
        on = false;
        if (held.pitch !== null || held.fov !== 0 || held.lift !== 0) return;
      }
      ship.anchor('top', top);
      const p = rover.position;
      // A run has the view; and a rover that high over the terrain (a void counts as bottomless) is not at a port.
      if (ctx.activities.current !== null || p.y - ctx.terrain.heightAt(p.x, p.z) > HIGH) {
        drop();
        return;
      }
      const dx = top.x - p.x;
      const dz = top.z - p.z;
      const distance = Math.hypot(dx, dz);
      const forward = rover.forward;
      const facing = distance > 0.01 ? Math.acos(Math.max(-1, Math.min(1, (forward.x * dx + forward.z * dz) / distance))) / DEG : 180;
      const share = (1 - smoothstep(facing, FACING.full, FACING.none)) * (1 - smoothstep(distance, REACH.full, REACH.none));
      // The ship's top above level from where the lens rests, as far as the rover faces it.
      const rise = (Math.atan2(top.y - (p.y + LENS.up), distance + LENS.behind) / DEG) * share + MARGIN;
      // First a wider lens, then a lower one, then the look lifted: each from what the rig rests at on this world.
      const own = rigPitch();
      const fov = Math.min(MOST.fov, Math.max(ownFov, 2 * (rise + own - sits)));
      const short = rise - (fov / 2 + sits);
      const pitch = Math.min(own, Math.max(MOST.pitch, -short));
      const lift = Math.min(MOST.lift, Math.max(0, short + pitch));
      if (fov < ownFov + 0.5 && pitch > own - 0.25 && lift < 0.25) {
        drop();
        return;
      }
      const fovNow = Math.round(fov);
      const pitchNow = Math.round(pitch * 2) / 2;
      const liftNow = Math.round(lift * 2) / 2;
      if (on && !stale && fovNow === fovAt && pitchNow === pitchAt && liftNow === liftAt) return;
      on = true;
      stale = false;
      fovAt = fovNow;
      pitchAt = pitchNow;
      liftAt = liftNow;
      rest.fov = fovNow;
      rest.pitch = pitchNow * DEG;
      rest.lift = liftNow;
      rig.setRest(rest);
    },
    placed() {
      stale = true;
    },
    debug: {
      get on() {
        return on;
      },
      get fov() {
        return on ? fovAt : ownFov;
      },
      get pitch() {
        return on ? pitchAt : rigPitch();
      },
      get lift() {
        return on ? liftAt : 0;
      },
    },
    dispose: drop,
  };
}

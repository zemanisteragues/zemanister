/**
 * The edge of the world the rover is on, worked out once a frame: how far past the radius the
 * rover is, how much of the bend is its own dome, and the numbers the shaders bend the picture
 * by (src/render/bend.ts). What all of it is for is written down in src/contract/edge.ts.
 *
 * `edge` is read by whatever must behave differently out there (the shadows fade, the minimap
 * blanks, located sounds duck, the stream keeps the far side built). It is last frame's until
 * this system has had its turn, which is after the rover and the camera. A frame's lag shows
 * nowhere on a drive (the rover is carried round inside a fixed step, where the weight has
 * long been 1 on both sides), and where the rover is put somewhere at once ('rover:respawn',
 * 'rover:teleport') it is measured again in that event, before anything draws.
 *
 * The weight is 0, whatever the rover's place, while the picture is not the rover's own: the
 * rover put away, a cinematic, a free or scripted view or a subject's (`CameraApi.setSubject`),
 * and a trip between worlds from wheels up to wheels down (`ctx.worlds.travelling`: the rover
 * rides in a ship or flies itself, and the world is seen from the air). A view from somewhere
 * else then sees the world's own curve and nothing sunk. (Photo mode is the rover's own
 * picture: it turns round the rover, on its dome.)
 *
 * A TRIP BETWEEN WORLDS changes two more things. With NO world on show (open space) nothing is
 * bent at all: fall and weight are 0 and `edge.active` is false. And a world that a ship's
 * climb or landing has sunk and slid in the picture (`SUNK`, src/contract/space.ts) is bent
 * round where it is DRAWN: the bend's centre is the world's own plus that vector, so the
 * curve goes with the world. `SUNK` is zero at every other time, and the centre is then the
 * world's own, bit for bit.
 *
 * 'rover:shift' comes from two things. Only the carry round a world (`by: 'edge'`) is counted
 * in `wraps` and kept in `shiftX`, `shiftZ`; the dome's centre follows every shift (a lift's
 * platform, a ship carried with the rover inside: `by: 'carry'`).
 *
 * THE WORLD'S OWN CURVE CAN BE ROLLED OUT OF THE PICTURE where a place has asked for it
 * (`claimFlat`: the workshop on Ceres, which shows how the bend works). The radius the shaders
 * count the world's drop from (`BEND[6]`) is moved outward, past the end of the drawn ground,
 * over EDGE.flatten seconds, and back the same way: the horizon runs away and comes back. Of
 * the whole array only that one float moves, and nothing else reads it (the terrain's far-side
 * paint goes by the weight and by a radius of its own). What is asked is given only to a rover
 * well inside the radius (`edgeFlatGuard`: nothing of it at the radius), so the dome comes on
 * over the true world and a carry never meets a flattened one. It is CUT, taken as asked there
 * and then, wherever the picture is cut anyway: when the rover is put somewhere, when another
 * world comes into the picture, while the picture is not the rover's own, and always with
 * reduced motion. `edge.flat` says how far it is rolled out; 0 for every visit in which
 * nobody asked.
 */
import { EDGE, edgeFall, edgeFlatGuard, edgeTail, edgeWeight } from '../contract/edge';
import { SUNK } from '../contract/space';
import { worldById } from '../config';
import { BEND, bendReady } from '../render/bend';
import type { GameContext, System, WorldId } from '../types';

export interface EdgeState {
  /** The world on show ends in its own curve. False with no world on show (open space). */
  active: boolean;
  /** 0 … 1: how much of the bend is the rover's dome (0 on the plain, 1 from EDGE.ramp past the radius). */
  weight: number;
  /** The dome's far slope, drop per metre (contract/edge.ts `edgeTail`); 0 whenever the weight is. */
  tail: number;
  /** Metres the rover is past the radius (negative inside it). -Infinity where the world has no such edge, and where the world on show is not the rover's or is none. */
  past: number;
  /** Times the rover has been carried round since the page was opened. */
  wraps: number;
  /** The vector of the last carry, scene axes; zero before the first. */
  shiftX: number;
  shiftZ: number;
  /** 0 … 1: how far the world's own curve is rolled out of the picture (`claimFlat`). 0 for every visit in which nobody asked. */
  flat: number;
}

/** The one state. Read-only for everyone but this module. */
export const edge: EdgeState = { active: false, weight: 0, tail: 0, past: -Infinity, wraps: 0, shiftX: 0, shiftZ: 0, flat: 0 };

/** Who has asked for the world's own curve to be laid flat, by world. Module state, as the lean's claims are. */
const flats = new Map<WorldId, () => boolean>();

/**
 * Lay `world`'s own curve flat for as long as `wanted()` says so, that world is the rover's
 * own picture and the rover is well inside its radius (EDGE.flatGuard). One claim a world; a
 * later one replaces it. Returns its release. THE CORE OWNS IT for the reason src/core/lean.ts
 * gives: a pack's systems stop when their world is not shown, and could never take it back.
 * `wanted` is asked once a frame: it must not throw or allocate, and should be a plain
 * function of where the rover stands.
 */
export function claimFlat(world: WorldId, wanted: () => boolean): () => void {
  flats.set(world, wanted);
  return () => {
    if (flats.get(world) === wanted) flats.delete(world);
  };
}

export function createEdge(ctx: GameContext): System {
  /** How far the roll has come, 0 … 1, before its easing and the guard. */
  let roll = 0;
  /** The next measure takes what is asked as it stands, without the roll. */
  let cut = true;
  /** The world that was in the picture at the last measure. */
  let last: WorldId | null = null;

  const measure = (dt: number): void => {
    const worlds = ctx.worlds;
    // The world in the picture: during a trip that is not always the one the rover is on, and
    // in open space it is none. Then nothing is bent (fall 0, weight 0, `active` false): the
    // world the rover is on is not drawn, and its curve would draw what is (a rover that flies
    // itself, a ship, the satellites that pass it) tens of metres to kilometres low, by x and
    // z alone, at any height.
    const id = worlds.shown;
    const shown = id === null ? null : worldById(id);
    const fall = shown === null ? null : edgeFall(shown);
    // Another world in the picture (or none): whatever was rolled out is not rolled back in sight.
    if (id !== last) {
      last = id;
      cut = true;
    }
    if (shown !== null) {
      // Where that world is DRAWN: a ship's climb or landing sinks and slides it (SUNK, zero at
      // every other time), and a world that is slid takes its curve with it.
      BEND[4] = shown.center[0] + SUNK[0];
      BEND[5] = shown.center[1] + SUNK[2];
    }
    BEND[7] = fall ?? 0;

    const rover = ctx.rover;
    let weight = 0;
    let past = -Infinity;
    // The picture is not the rover's own (false where there is no rover or no such edge).
    let away = false;
    // (A place that is no number, a physics blow-up, says nothing of where the rover is: the
    // place the uniform holds stays, with no weight. A NaN in its first slot makes the renderer
    // throw on every frame after.)
    if (shown !== null && fall !== null && rover && shown === worlds.current && Number.isFinite(rover.position.x + rover.position.z)) {
      const p = rover.position;
      past = Math.hypot(p.x - shown.center[0], p.z - shown.center[1]) - shown.radius;
      BEND[0] = p.x;
      BEND[1] = p.z;
      const rig = ctx.cameraRig;
      // (Not `transit`: a quick trip is under its curtain and paused until the rover has moved,
      // and one that fails leaves the rover where it was, on its dome. A trip between worlds
      // is away from wheels up to wheels down: the world is seen from the air.)
      away = rover.stowed || ctx.state.cinematic || worlds.travelling || (rig !== undefined && rig.away);
      if (!away) weight = edgeWeight(past);
    }
    const tail = weight > 0 ? edgeTail(past) : 0;
    BEND[2] = weight;
    BEND[3] = tail;

    // The world's own curve, rolled out of the picture where a place has asked (claimFlat).
    const asked = shown !== null && fall !== null && rover && shown === worlds.current && !away ? flats.get(shown.id) : undefined;
    let want = 0;
    if (asked) {
      try {
        want = asked() ? 1 : 0;
      } catch {
        want = 0;
      }
    }
    // Taken as asked, without the roll, wherever the picture is cut anyway or is not the rover's own.
    if (cut || away || ctx.reducedMotion) roll = want;
    else roll = want > roll ? Math.min(want, roll + dt / EDGE.flatten) : Math.max(want, roll - dt / EDGE.flatten);
    cut = false;
    const flat = roll * roll * (3 - 2 * roll) * edgeFlatGuard(past);
    // The radius the shaders count the world's drop from: the world's own, or as far past the
    // end of its drawn ground as the roll has come. Nothing else in the array moves for it.
    if (shown !== null) BEND[6] = shown.radius + (shown.surface === 'field' ? flat * (shown.rimEnd - shown.radius + EDGE.flatSpare) : 0);
    edge.flat = flat;
    // Could the bend not be put into three's shaders, nothing is bent: the hand-written
    // shaders, which read the same array, must not sink away from a world that stands still.
    if (!bendReady()) BEND.fill(0);
    edge.active = fall !== null;
    edge.weight = weight;
    edge.tail = tail;
    edge.past = past;
  };

  /** Put somewhere at once: measured there and then, and what is asked of the roll is taken as it stands. */
  const placed = (): void => {
    cut = true;
    measure(0);
  };

  const offs = [
    ctx.events.on('rover:shift', ({ dx, dz, by }) => {
      // Carried round its world: counted, and the vector kept. (A lift's platform under the
      // wheels and a ship put somewhere else with the rover inside send the same event, `by:
      // 'carry'`: no carry round a world.)
      if (by === 'edge') {
        edge.wraps++;
        edge.shiftX = dx;
        edge.shiftZ = dz;
      }
      // The dome goes with the rover in the same step, whoever moved it: nothing drawn before
      // this system's next turn may find it where the rover was.
      BEND[0] += dx;
      BEND[1] += dz;
    }),
    // Put somewhere at once (a reset, a recall, a quick trip): measured there and then, so the
    // sky, the shadows and the minimap, which have their turn before this system's, draw the
    // first frame at the new place with the new weight and not with last frame's.
    ctx.events.on('rover:respawn', placed),
    ctx.events.on('rover:teleport', placed),
  ];

  return {
    update: measure,
    dispose() {
      for (const off of offs) off();
      BEND.fill(0);
      edge.active = false;
      edge.weight = 0;
      edge.tail = 0;
      edge.past = -Infinity;
      edge.flat = 0;
    },
  };
}

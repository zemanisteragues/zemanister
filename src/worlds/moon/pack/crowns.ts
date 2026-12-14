/**
 * The elders' caps, for the camera.
 *
 * The plant kit makes a tree solid as its trunk alone, and a trunk is a rod too thin for the
 * chase camera to mind (core/camera/occlusion.ts lets anything under 0.4 m pass). An elder's
 * cap is four metres across and hangs at the height the camera rides at: when the rover
 * passed close by one, or stopped a dozen metres beyond it, the lens went into the cap and
 * the picture was its lit underside seen from within, the rover gone.
 *
 * So every cap standing round the rover gets a collider that belongs to no collision group.
 * Nothing touches it: the rover passes under a cap and through its edge as it did. But a ray
 * finds it, and the camera keeps in front of it as it does of a wall (so does the flight,
 * which picks its camera places by ray).
 *
 * The rover's wheels feel for the ground by ray as well, down from the chassis. A solid
 * collider caught the rover that hopped beside a low elder by its wheels and held it up in
 * the cap, and a wall alone, struck from inside by a wheel's ray, tipped it over. So the
 * collider is a shell (the cap's side and its top) that begins above what a hop lifts a wheel
 * to, with a floor only above what a hop lifts the roof to. The camera rides higher than
 * either: on level ground, what of a low cap is left without a shell is under the lens. (Not
 * where an elder stands a metre above the rover: there the lens can still enter a low cap.)
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameContext, System } from '../../../types';
import type { PlantLayers, PlantSpecies } from '../../../world/life/plants';

/** Seconds between two looks at what stands round the rover. */
const EVERY = 0.25;
/** Colliders made in one look: an arrival's worth is spread over a few. */
const PER_LOOK = 40;
/**
 * A plant's width is not told, only its height, and the two differ by up to the kit's squash
 * (an eighth either way); the stalk's bend also stands the cap a little off its root. The
 * shell is the cap of a plant a little wider than its height says, upright over the root:
 * what of a real cap reaches past it is less than the gap the camera keeps to anything solid.
 */
const WIDER = 1.06;
/** Room over and under the cap, metres. */
const ROOM = 0.1;
/**
 * Metres above an elder's root that a hopping rover does not reach: with its wheels' rays
 * (a hop lifts it 2.3 m; they start under a metre above the wheels, a little more when it
 * tilts), and with its roof (1.6 m above the wheels). The shell begins at the first and has
 * a floor from the second.
 */
const OVER_THE_WHEELS = 3.6;
const OVER_A_HOP = 3.9;
/** A shell lower than this is not worth having, metres. */
const THINNEST = 0.3;
/** Corners of the shell seen from above. */
const SIDES = 10;

/** What the kit's `cap` shape says of a species' crown, in shares of a plant's height. */
interface Crown {
  /** Where the cap begins. */
  readonly from: number;
  readonly radius: number;
}

interface Held {
  collider: RAPIER.Collider;
  seen: number;
}

/** The shell's triangles: the side and the top, and with `floor` the floor as well. */
function triangles(floor: boolean): Uint32Array {
  const list: number[] = [];
  const top = SIDES * 2;
  for (let i = 0; i < SIDES; i++) {
    const next = (i + 1) % SIDES;
    list.push(i, next, SIDES + i, SIDES + i, next, SIDES + next);
    list.push(top, SIDES + i, SIDES + next);
    if (floor) list.push(top + 1, next, i);
  }
  return Uint32Array.from(list);
}

const OPEN = triangles(false);
const CLOSED = triangles(true);

/**
 * Colliders for the caps of `species` (the 'solid' ones whose shape is a cap), kept in step
 * with the plants that stand in the cells built round the rover; none while the rover is on
 * another world.
 */
export function createCrowns(ctx: GameContext, plants: PlantLayers, species: readonly PlantSpecies[]): System {
  const crowns = new Map<string, Crown>();
  for (const one of species) {
    if (one.touch !== 'solid' || one.shape.kind !== 'cap') continue;
    crowns.set(one.id, { from: one.shape.head ?? 0.7, radius: (one.shape.spread * WIDER) / one.shape.height });
  }

  const held = new Map<number, Held>();
  let look = 0;
  let made = 0;
  let wait = 0;

  /** A cap whose plant was not seen at the last look: its cell was released. */
  const sweep = (one: Held, key: number): void => {
    if (one.seen === look) return;
    ctx.physics.removeStatic(one.collider);
    held.delete(key);
  };

  const visit = (one: PlantSpecies, x: number, y: number, z: number, _reach: number, tall: number): void => {
    const crown = crowns.get(one.id);
    if (!crown) return;
    const low = Math.max(tall * crown.from - ROOM, OVER_THE_WHEELS);
    const high = tall + ROOM;
    if (high - low < THINNEST) return;
    // An eighth of a metre tells any two trunks apart.
    const key = (Math.round(x * 8) + 1048576) * 2097152 + Math.round(z * 8) + 1048576;
    const have = held.get(key);
    if (have) {
      have.seen = look;
      return;
    }
    if (made >= PER_LOOK) return;
    made++;
    const radius = crown.radius * tall;
    // The shell's corners: the lower ring, the upper ring, the middle of the top, the middle of the floor.
    const corners = new Float32Array((SIDES * 2 + 2) * 3);
    for (let i = 0; i < SIDES; i++) {
      const turn = (i / SIDES) * Math.PI * 2;
      const o = i * 3;
      const up = (SIDES + i) * 3;
      corners[o] = corners[up] = Math.cos(turn) * radius;
      corners[o + 1] = low;
      corners[up + 1] = high;
      corners[o + 2] = corners[up + 2] = Math.sin(turn) * radius;
    }
    corners[SIDES * 6 + 1] = high;
    corners[SIDES * 6 + 4] = low;
    const desc = ctx.rapier.ColliderDesc.trimesh(corners, low >= OVER_A_HOP ? CLOSED : OPEN).setCollisionGroups(0);
    held.set(key, { collider: ctx.physics.addStatic(desc, { position: { x, y, z } }), seen: look });
  };

  const drop = (): void => {
    for (const one of held.values()) ctx.physics.removeStatic(one.collider);
    held.clear();
  };
  // The plants' cells are released when the rover leaves, and this is not updated while it is away.
  const off = ctx.events.on('world:change', ({ from }) => {
    if (from === plants.world) drop();
  });

  return {
    update(dt) {
      wait -= dt;
      if (wait > 0) return;
      wait = EVERY;
      look++;
      made = 0;
      plants.forEach(visit);
      held.forEach(sweep);
    },
    dispose() {
      off();
      drop();
    },
  };
}

/**
 * Where everything in Hangar Row stands, for any number of projects (1 to 12).
 *
 * The bays form a horseshoe open to the south: a north arc, plus one bay on each flank once there
 * are five or more. Seen from the zone spawn (the chase camera sits about 14 m south of it and
 * shows roughly 34° either side) every screen gets its own slice of the view, and the slipway in
 * the middle hides none of them. Because the slipway stands on the centre line, the row always
 * has an even number of slots; with an odd number of projects the last (eastern) slot is spare.
 *
 * Up to six projects the bays are full size with drive-through gaps between them. Beyond that the
 * north arc closes up into a terrace of narrower docks that share their side walls.
 *
 * The west and east roads arrive on a diagonal. Their lanes run between the flank bay and the
 * end of the north arc and are kept at least 8 m wide.
 */
import { zoneById } from '../../../config';
import { ROAD_PATHS } from '../../roads';
import { headingTo } from '../../props';

export interface BaySlot {
  /** Centre of the dock floor. */
  x: number;
  z: number;
  /** Direction the dock opens towards (heading convention of types.ts). */
  heading: number;
  /** Centre of the beacon pad in front of it. */
  padX: number;
  padZ: number;
}

export interface Lane {
  /** Where the road meets the disc. */
  x: number;
  z: number;
  /** Unit direction of travel into the zone. */
  dx: number;
  dz: number;
  /** Metres of lane to mark. */
  length: number;
  /** The road from the landing pad. */
  main: boolean;
}

export interface RowLayout {
  center: { x: number; z: number };
  radius: number;
  /** One per project, west to east. */
  slots: BaySlot[];
  /** The unused slot when the number of projects is odd. */
  spare: BaySlot | null;
  /** Outer width of every dock, metres. */
  dockWidth: number;
  screenWidth: number;
  screenHeight: number;
  /** Radius of the beacon pad ring and of the trigger around it. */
  padRadius: number;
  padReach: number;
  /** Docks share side walls (no gaps between them on the north arc). */
  terrace: boolean;
  /** The landmark: its front faces the spawn. */
  slipway: { x: number; z: number; heading: number };
  gate: { x: number; z: number; heading: number };
  /** The service yards in the south-west and south-east corners; their fronts face the plaza. */
  fuelYard: { x: number; z: number; heading: number };
  powerYard: { x: number; z: number; heading: number };
  lanes: Lane[];
}

const DEG = Math.PI / 180;

/** Distance from a dock's centre to its threshold; the terrace is measured along this line. */
const DOCK_FRONT = 2.6;
const FULL_WIDTH = 9.2;

function slot(x: number, z: number, aimX: number, aimZ: number, padGap: number): BaySlot {
  const heading = headingTo(x, z, aimX, aimZ);
  return { x, z, heading, padX: x - Math.sin(heading) * padGap, padZ: z - Math.cos(heading) * padGap };
}

export function layoutRow(count: number): RowLayout {
  const zone = zoneById('projects');
  const [cx, cz] = zone.center;
  const projects = Math.min(12, Math.max(1, Math.round(count)));
  const total = projects + (projects % 2);
  const flanks = total >= 6;
  const north = total - (flanks ? 2 : 0);
  const terrace = north > 4;

  let ring = 27;
  let pitch = 28.5 * DEG;
  // Half the opening left in the middle of the arc, behind the slipway.
  let centre = pitch / 2;
  let dockWidth = FULL_WIDTH;
  let padGap = 7.4;
  let padRadius = 1.8;
  if (terrace) {
    // Two wings of docks with a drive-through gap between them: seen from the entrance the ship
    // stands in that gap, so it covers no screen. The arc may not reach further round than
    // `reach`: beyond it the flank bay hides the last screen and the dock crowds the side lane.
    const half = north / 2;
    const reach = (north === 6 ? 47 : north === 8 ? 48 : 50) * DEG;
    const opening = (north === 6 ? 8 : 6.5) * DEG;
    pitch = (reach - opening) / (half - 0.5);
    centre = opening + pitch / 2;
    ring = north === 6 ? 29 : north === 8 ? 29.5 : 30;
    dockWidth = 2 * (ring - DOCK_FRONT) * Math.tan(pitch / 2) - 0.06;
    padGap = north === 6 ? 6.4 : north === 8 ? 5.4 : 4.9;
    padRadius = north === 6 ? 1.8 : north === 8 ? 1.6 : 1.45;
  }

  const slots: BaySlot[] = [];
  // Gapped bays toe in towards the visitor; terrace docks must face the arc's centre to line up.
  const aimZ = terrace ? cz : cz + 12;
  if (flanks) slots.push(slot(cx - 18.5, cz + 5, cx, cz + 24, padGap));
  for (let i = 0; i < north; i++) {
    const step = i - (north - 1) / 2;
    const bearing = Math.sign(step) * (centre + (Math.abs(step) - 0.5) * pitch);
    slots.push(slot(cx + Math.sin(bearing) * ring, cz - Math.cos(bearing) * ring, cx, aimZ, padGap));
  }
  if (flanks) slots.push(slot(cx + 18.5, cz + 5, cx, cz + 24, padGap));

  const spare = projects < total ? (slots.pop() ?? null) : null;
  const screenWidth = dockWidth - 0.8;
  const screenHeight = Math.min(4.2, screenWidth / 1.25);

  const slipway = { x: cx, z: cz - 4, heading: headingTo(cx, cz - 4, zone.spawn.x, zone.spawn.z) };

  // Roads that end at this disc, with the direction they arrive from.
  const lanes: Lane[] = [];
  for (const path of ROAD_PATHS) {
    const points = path.points;
    if (points.length < 6) continue;
    const [ex, ez] = points[points.length - 1];
    if (Math.hypot(ex - cx, ez - cz) > zone.radius + 2) continue;
    const [px, pz] = points[points.length - 6];
    const length = Math.hypot(ex - px, ez - pz) || 1;
    lanes.push({ x: ex, z: ez, dx: (ex - px) / length, dz: (ez - pz) / length, length: 13, main: false });
  }
  // The main road is the one that arrives at the spawn; its lane runs straight to the slipway.
  let main: Lane | null = null;
  for (const lane of lanes) {
    if (!main || Math.hypot(lane.x - zone.spawn.x, lane.z - zone.spawn.z) < Math.hypot(main.x - zone.spawn.x, main.z - zone.spawn.z)) main = lane;
  }
  if (main) {
    const reach = Math.hypot(slipway.x - main.x, slipway.z - main.z) || 1;
    main.main = true;
    main.dx = (slipway.x - main.x) / reach;
    main.dz = (slipway.z - main.z) / reach;
    main.length = reach - 8.6;
  }

  // The gate stands across the main road just inside the disc. It is wide and tall enough to stay
  // out of the arrival view (the camera looks through it from behind the spawn), and far enough
  // north that the shadow of its east pillar falls in front of a freshly arrived rover, not on it.
  const gateZ = cz + zone.radius - 5;
  const gate = { x: cx, z: gateZ, heading: headingTo(cx, gateZ, cx, cz) };

  const yard = (side: number): { x: number; z: number; heading: number } => {
    const x = cx + side * 21.5;
    const z = cz + 18.5;
    return { x, z, heading: headingTo(x, z, cx, cz + 10) };
  };

  return {
    center: { x: cx, z: cz },
    radius: zone.radius,
    slots,
    spare,
    dockWidth,
    screenWidth,
    screenHeight,
    padRadius,
    padReach: padRadius + 1.3,
    terrace,
    slipway,
    gate,
    fuelYard: yard(-1),
    powerYard: yard(1),
    lanes,
  };
}

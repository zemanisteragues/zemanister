/**
 * The furniture of the decks, for the whole world: it is what tells a slab in the sky from a
 * stage set, and it is seen from every other deck.
 *
 *   kerbs      low kerbs round every deck, with gaps (rims.ts). A kerb holds a rover that
 *              bumps it and gives way to one going flat out, which then goes over the edge:
 *              the fall is two seconds long and ends where it began, so it is the joke of
 *              this world and not a punishment.
 *   rails      along both sides of the bridges and the balcony.
 *   lamps      a mast every eighth kerb, and along the bridges, in the world's warm light.
 *   planters   troughs against the kerbs; the moss in them is the plant kit's (same list).
 *   floats     the gas cells the decks hang from, under every slab: seen from the next deck
 *              over, and on the way down.
 *   names      at each end of every bridge, what lies ahead, painted on the plating.
 *
 * Every piece that repeats is one instanced row of the prop kit, so the lot is about ten
 * draw calls, and each kerb, rail and lamp still breaks by itself.
 */
import * as THREE from 'three';
import type { BreakableHandle, GameContext, System } from '../../../types';
import { makeDeckLamp, makeKerb, makeRailing, onDeck } from '../../../world/dress';
import { Sculpt, asProp, breakable, createPropSet, paintMaterial, painted, type Placement } from '../../../world/props';
import { makeGroundText } from '../../../world/text';
import { TONE } from './layout';
import { PLANTER, balconyRailSpots, discs, kerbSpots, planterSpots, railSpots, rimSlots, roadMouths } from './rims';

/** What is painted at each end of a bridge: the place ahead for whoever leaves the main deck, and the main deck for whoever comes back. */
const AHEAD: Readonly<Record<string, string>> = { 'bridge-east': 'MOORINGS', 'bridge-west': 'WEIGH STATION', 'eye-balcony': 'EYE BALCONY' };
const BACK = 'MAIN DECK';
/** The speed at which a kerb gives way, m/s: over the rover's top speed on this world (12), under its boost (18). */
const KERB_HOLDS = 13.5;
/** The fallen kerb: its mass, kg, and the share of its speed the rover keeps as it goes through. */
const KERB_PIECE = { mass: 20, carry: 0.8 } as const;
/** Height a planter is solid to, metres: its trough and the moss in it. */
const PLANTER_SOLID = 0.9;

/** A trough of dark plate with a pale lip, full of soil. Runs along X. Solid. */
function makePlanter(): THREE.Group {
  const s = new Sculpt();
  const L = PLANTER.halfLength * 2;
  const D = PLANTER.halfDepth * 2;
  const H = PLANTER.soil + 0.06;
  // Feet, so that nothing solid lies in the deck's own floor.
  for (const x of [-L * 0.36, L * 0.36]) s.box(0.3, 0.06, D * 0.8, '#2a2f3a', { p: [x, 0.03, 0] });
  s.box(L, H - 0.06, D, '#3d4658', { p: [0, 0.06 + (H - 0.06) / 2, 0] });
  // The lip, and the soil just under it.
  s.box(L + 0.1, 0.07, 0.1, TONE.canvas, { p: [0, H + 0.01, D / 2 - 0.03] });
  s.box(L + 0.1, 0.07, 0.1, TONE.canvas, { p: [0, H + 0.01, -D / 2 + 0.03] });
  for (const x of [-L / 2 + 0.02, L / 2 - 0.02]) s.box(0.1, 0.07, D, TONE.canvas, { p: [x, H + 0.01, 0] });
  s.box(L - 0.12, 0.04, D - 0.12, '#4a3526', { p: [0, PLANTER.soil - 0.02, 0] });
  // A stencilled band in the mark colour on the inward face.
  s.box(L * 0.34, 0.12, 0.02, TONE.mark, { p: [0, H * 0.55, -D / 2 - 0.005] });
  const body = s.build();
  const group = new THREE.Group();
  group.name = 'jupiter-planter';
  group.add(painted(body));
  // Solid to the top of the moss, not of the trough: a block as low as the trough is a step
  // the wheels climb, and from its top the rover went over the kerb behind it at walking pace.
  return asProp(group, 'jupiter-planter', [{ shape: 'box', half: [L / 2, (PLANTER_SOLID - 0.03) / 2, D / 2], at: [0, 0.03 + (PLANTER_SOLID - 0.03) / 2, 0] }], { owned: [body] });
}

/** One gas cell: a squashed ball with a belt and a valve, white, to be tinted by instance. */
function floatGeometry(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.add(new THREE.IcosahedronGeometry(1, 1), '#ffffff', { s: [1, 0.66, 1] });
  s.cyl(1.01, 1.01, 0.1, 10, '#5a5048', { p: [0, 0, 0] }, true);
  s.cyl(0.16, 0.22, 0.2, 6, '#5a5048', { p: [0, -0.68, 0] });
  // The strop it hangs the deck from.
  s.cyl(0.05, 0.05, 0.5, 4, '#5a5048', { p: [0, 0.84, 0] });
  return s.build();
}

export interface Decks extends System {
  /** For checks: what was stood up. */
  readonly counts: { kerbs: number; rails: number; lamps: number; planters: number; floats: number };
  /** Put back every kerb, rail and lamp that lies broken (a run of the stomp starts on a whole deck). */
  restore(): void;
}

export async function createDecks(ctx: GameContext): Promise<Decks> {
  const props = createPropSet(ctx, 'jupiter-decks');
  const counts = { kerbs: 0, rails: 0, lamps: 0, planters: 0, floats: 0 };

  // The data says where the floor is; the built ground has the last word on every spot.
  const standing = <T extends { x: number; z: number }>(spots: readonly T[], reach: number): T[] => spots.filter((spot) => onDeck(ctx, spot.x, spot.z, reach));

  const handles: BreakableHandle[] = [];
  const kerbs = standing(kerbSpots(), 0.25);
  // The kit's kerb gives way at 10 m/s, under this rover's top speed here: every kerb would
  // be a paper one. These hold a rover that is merely driving and give way to one on boost.
  // A kerb that gives way is light and takes little of the rover's speed: the kit's 66 kg
  // piece, at this weight, lay where it fell and a rover that struck it on the slant was
  // left astride it at the edge, too slow to go over and not hung low enough to be fetched.
  handles.push(...props.row(() => breakable(makeKerb({ length: 3, color: TONE.mark, light: TONE.lamp }), { speed: KERB_HOLDS, mass: KERB_PIECE.mass, carry: KERB_PIECE.carry }), kerbs).handles);
  counts.kerbs = kerbs.length;
  await ctx.stream.breath('jupiter:decks rails');

  // Along the bridges and the balcony, and all round the balcony's end.
  const rails = [...standing(railSpots(), 0.15), ...standing(balconyRailSpots(), 0.15)];
  handles.push(...props.row(() => makeRailing({ length: 3, color: TONE.mark }), rails).handles);
  counts.rails = rails.length;
  await ctx.stream.breath('jupiter:decks lamps');

  // A mast behind the first kerb of every run, and one beside every fifth rail, side about.
  const lamps: Placement[] = [];
  for (const slot of rimSlots()) {
    if (slot.index % 8 !== 0 || slot.gap) continue;
    lamps.push({ x: slot.edgeX - slot.outX * 1.5, z: slot.edgeZ - slot.outZ * 1.5, heading: slot.heading });
  }
  let n = 0;
  for (const rail of railSpots()) {
    if (n++ % 10 !== (rail.road.length % 2 === 0 ? 3 : 8)) continue;
    // A step in from the rail, towards the middle of the strip.
    lamps.push({ x: rail.x - Math.sin(rail.heading) * 0.55, z: rail.z - Math.cos(rail.heading) * 0.55, heading: rail.heading });
  }
  const masts = standing(lamps, 0.3);
  handles.push(...props.row(() => makeDeckLamp({ color: TONE.lamp, halo: false, pool: false }), masts).handles);
  counts.lamps = masts.length;
  await ctx.stream.breath('jupiter:decks planters');

  const planters = standing(planterSpots(), 0.6);
  props.row(() => makePlanter(), planters, { breakable: false });
  counts.planters = planters.length;
  await ctx.stream.breath('jupiter:decks floats');

  // The gas cells: a ring of them under every deck and one large one under its middle.
  const float = floatGeometry();
  const cells: { x: number; z: number; r: number }[] = [];
  for (const disc of discs()) {
    const ring = disc.radius >= 30 ? 8 : disc.radius >= 16 ? 5 : 3;
    const r = disc.radius >= 30 ? 7.5 : disc.radius >= 16 ? 5 : 3.6;
    cells.push({ x: disc.x, z: disc.z, r: r * 1.5 });
    for (let i = 0; i < ring; i++) {
      const a = ((i + 0.5) / ring) * Math.PI * 2;
      cells.push({ x: disc.x + Math.sin(a) * (disc.radius - r - 1.5), z: disc.z - Math.cos(a) * (disc.radius - r - 1.5), r });
    }
  }
  const floats = new THREE.InstancedMesh(float, paintMaterial(), cells.length);
  floats.name = 'jupiter-floats';
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();
  cells.forEach((cell, i) => {
    // Hung just under the slab (1.2 m thick): the strop reaches up to it.
    matrix.makeRotationY(i * 1.7).scale(scale.setScalar(cell.r)).setPosition(cell.x, -1.3 - cell.r * 1.02, cell.z);
    floats.setMatrixAt(i, matrix);
    floats.setColorAt(i, tint.set(i % 3 === 0 ? TONE.suit : TONE.canvas));
  });
  floats.instanceMatrix.needsUpdate = true;
  if (floats.instanceColor) floats.instanceColor.needsUpdate = true;
  floats.computeBoundingSphere();
  props.group.add(floats);
  counts.floats = cells.length;

  // One atlas and one mesh for every name.
  const names = makeGroundText(TONE.markPale, { lift: 0.035, name: 'jupiter-deck-names' });
  for (const mouth of roadMouths()) {
    names.add(mouth.end === 'start' ? (AHEAD[mouth.road] ?? BACK) : BACK, { x: mouth.x, z: mouth.z, heading: mouth.heading, length: 0.95 });
  }
  names.build(props.group);

  return {
    counts,
    restore() {
      for (const handle of handles) if (handle.broken) handle.restore();
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      handles.length = 0;
      names.dispose();
      floats.removeFromParent();
      floats.dispose();
      float.dispose();
      props.dispose();
    },
  };
}

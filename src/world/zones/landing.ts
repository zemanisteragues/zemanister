/**
 * LANDING PAD: where every visit starts.
 *
 * Looking north from the spawn: the Beacon Gate spans the main road and holds the owner's name
 * in a sheet of light under the home planet; the cargo lander that brought the rover down stands
 * to the right with the pad's beacon on its antenna; the tank farm and its fuel hose are on the
 * left. Round the spawn a painted compass sends one coloured lane to each road, with the name of
 * what is at the end of it written on the ground and on a sign by the road mouth. Two beacon
 * pads flank the way ahead (who built this, how it works), a sloping desk by the habitat lists
 * the things to do out on the ring, and the cargo stacked beside the lane is there to be driven into.
 *
 * Everything that is not a kit prop is merged into a few meshes (see ./landing/sculpt.ts). The
 * street furniture among it (the marker lights at the road mouths, the exit signs, the flag and
 * the banner) gives way when the rover rams it: each is cut out of those meshes for as long as
 * it lies broken (`carveBreakable`), so standing whole it costs nothing extra to draw.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG, PALETTE, ZONES } from '../../config';
import { fadeAsSheet } from '../../render/lettering';
import { carveBreakable, type CarveDef } from '../breakage';
import { mat } from '../materials';
import {
  createPropSet,
  headingTo,
  makeBall,
  makeBarrel,
  makeCanister,
  makeCrate,
  makeDish,
  makeHabitat,
  makeHoloScreen,
  makePylon,
  makeSolarArray,
  makeSupplyPod,
  makeTank,
  paintMaterial as hardware,
} from '../props';
import type { BreakableHandle, CardData, GameContext, InputDevice, System } from '../../types';
import { DESK_ZONES, deskHull, deskText, sculptDesk } from './landing/activities';
import { GATE, makeMarquee, sculptGate } from './landing/gate';
import { BOARD, makeHowToScreen, sculptBoard } from './landing/howto';
import { LANDER, LEG_ANGLES, makeLanderBeacon, sculptLander } from './landing/lander';
import { LIMIT, PAD, SPAWN, SPOTS, findLanes, headingOf, mouthLights, onLane, signSpot, type Lane } from './landing/layout';
import { LANE, paintCompass, paintRim, paintThreshold, paintTouchdown } from './landing/markings';
import { Sculpt, TAU, hdr, type V3 } from './landing/sculpt';
import { LabelBatch, TextAtlas, boxForCap, paintTextMaterial, signMaterial } from './landing/signage';
import { makeWelcomeTexture } from './landing/welcome';

/**
 * Exit sign: a slab on two feet with the destination on both faces. Built facing -Z. Rammed,
 * the slab comes off its feet (everything above `feet`) and the feet stay.
 */
const SIGN = { width: 3.8, depth: 0.3, top: 2.75, feet: 0.45 } as const;

function sculptSign(solid: Sculpt, lamps: Sculpt, color: string, roadSide: 1 | -1): void {
  const { width: w, depth: d } = SIGN;
  for (const side of [-1, 1]) solid.box(0.55, SIGN.feet, 0.95, PALETTE.trim, { p: [side * 1.3, SIGN.feet / 2, 0] });
  // The slab starts a few millimetres above the feet, so the two can be told apart by height.
  solid.box(w, SIGN.top - SIGN.feet - 0.004, d, PALETTE.hull, { p: [0, (SIGN.top + SIGN.feet + 0.004) / 2, 0] });
  solid.box(w + 0.14, 0.12, d + 0.14, PALETTE.trim, { p: [0, SIGN.top + 0.06, 0] });
  // Seen from the front the reader's right is -X, so the road lies towards -X * roadSide.
  const towards = -roadSide;
  for (const face of [-1, 1]) {
    const z = face * (d / 2 + 0.012);
    solid.box(w - 0.3, 1.45, 0.05, PALETTE.trim, { p: [0, 1.325, z] });
    solid.box(w - 0.3, 0.42, 0.05, color, { p: [0, 2.38, z] });
    // Three raised chevrons on the colour band, pointing at the road.
    for (let i = 0; i < 3; i++) {
      const x = towards * (0.72 + i * 0.4);
      const zc = face * (d / 2 + 0.06);
      for (const arm of [-1, 1]) {
        lamps.beam([x + towards * 0.13, 2.38, zc], [x - towards * 0.07, 2.38 + arm * 0.14, zc], 0.07, 0.07, hdr('#ffffff', 1.25));
      }
    }
  }
}

/**
 * A flag held out on a rod, or a hanging banner, built facing -Z with the cloth on +X. Stiff
 * on purpose (there is no wind here), which lets the print read the right way round from both
 * sides; a cloth with one shared print would show mirror writing to half the pad.
 */
const FLAG = { height: 5, width: 1.9, drop: 1.15 } as const;
const BANNER = { height: 5.6, width: 0.95, drop: 2.8 } as const;
/** Gap between the pole and the cloth, and the top of the two-step foot that stays when the pole snaps. */
const CLOTH_GAP = 0.12;
const FLAG_FOOT = 0.3;
/** A road-mouth marker light: where it is cut from its foot, and its top. */
const MARKER = { foot: 0.16, top: 1.81 } as const;

function sculptFlag(solid: Sculpt, spec: { height: number; width: number; drop: number }, color: string): { x: number; y: number } {
  const { height: h, width: w, drop } = spec;
  const top = h - 0.2;
  const x0 = CLOTH_GAP;
  solid.box(0.44, 0.2, 0.44, PALETTE.trim, { p: [0, 0.1, 0] });
  solid.box(0.28, FLAG_FOOT - 0.2, 0.28, PALETTE.hull, { p: [0, (FLAG_FOOT + 0.2) / 2, 0] });
  solid.cyl(0.045, 0.065, h - 0.2, 6, PALETTE.hull, { p: [0, 0.2 + (h - 0.2) / 2, 0] });
  solid.ball(0.1, 6, 4, PALETTE.accent, { p: [0, h + 0.08, 0] });
  solid.box(w + x0 + 0.1, 0.05, 0.05, PALETTE.trimLight, { p: [(w + x0 + 0.1) / 2, top + 0.035, 0] });
  solid.box(0.07, 0.12, 0.07, PALETTE.trim, { p: [w + x0 + 0.1, top + 0.035, 0] });
  solid.box(w, drop, 0.03, color, { p: [x0 + w / 2, top - drop / 2, 0] });
  // A weighted hem keeps the cloth hanging square.
  solid.box(w, 0.06, 0.05, PALETTE.trim, { p: [x0 + w / 2, top - drop + 0.03, 0] });
  return { x: x0 + w / 2, y: top - drop / 2 };
}

export function createLandingZone(ctx: GameContext): System {
  const props = createPropSet(ctx, 'zone-landing');
  const content = ctx.content;
  const owner = content.owner;
  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const full = detail >= 0.9;
  const color = PAD.color;
  const teal = PALETTE.accent2;
  const R = ctx.rapier;

  const lanes = findLanes();
  const mainLane: Lane | undefined = lanes.find((lane) => lane.zone.id === 'projects') ?? lanes[0];

  const owned: { dispose(): void }[] = [];
  const colliders: RAPIER.Collider[] = [];
  /** What gives way when rammed, noted while it is sculpted and cut loose once the merged meshes exist. */
  const breaks: (Omit<CarveDef, 'meshes'> & { name: string })[] = [];
  const fragile: { name: string; x: number; z: number; handle: BreakableHandle }[] = [];
  const solid = new Sculpt();
  const lamps = new Sculpt();
  const paint = new Sculpt();
  const atlas = new TextAtlas();
  const signs = new LabelBatch();
  const words = new LabelBatch();

  /** Local → world for something standing at (x, z) and turned to `heading`. */
  const frame = (x: number, z: number, heading: number) => {
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    return {
      point: (lx: number, ly: number, lz: number): V3 => [x + lx * cos + lz * sin, ly, z - lx * sin + lz * cos],
      dir: (lx: number, lz: number): V3 => [lx * cos + lz * sin, 0, -lx * sin + lz * cos],
    };
  };
  const box = (centre: V3, half: V3, heading = 0): RAPIER.Collider => {
    const collider = ctx.physics.addStaticBox({ x: centre[0], y: centre[1], z: centre[2] }, { x: half[0], y: half[1], z: half[2] }, heading);
    colliders.push(collider);
    return collider;
  };
  const drum = (centre: V3, halfHeight: number, radius: number): RAPIER.Collider => {
    const collider = ctx.physics.addStatic(R.ColliderDesc.cylinder(halfHeight, radius), { position: { x: centre[0], y: centre[1], z: centre[2] }, friction: 0.8 });
    colliders.push(collider);
    return collider;
  };
  /**
   * The shaft of something that falls over, as a six-sided prism from `y0` to `y1` standing
   * `x` metres along its own X: a true cylinder on its side never quite stops rolling.
   */
  const shaft = (radius: number, y0: number, y1: number, x = 0): RAPIER.ColliderDesc => {
    const points = new Float32Array(36);
    for (let i = 0; i < 12; i++) {
      const a = ((i % 6) + 0.5) * (Math.PI / 3);
      points.set([x + Math.sin(a) * radius, i < 6 ? y0 : y1, Math.cos(a) * radius], i * 3);
    }
    return R.ColliderDesc.convexHull(points) ?? R.ColliderDesc.cuboid(radius, (y1 - y0) / 2, radius).setTranslation(x, (y0 + y1) / 2, 0);
  };
  /**
   * A flag or banner snaps above its foot and falls with rod, cloth and print. The cloth hangs
   * to one side of the pole, so the box that is cut out is centred between the two and kept
   * thin: nothing else on the pad fits inside it.
   */
  const breakFlag = (name: string, spec: { height: number; width: number; drop: number }, x: number, z: number, heading: number, pole: RAPIER.Collider): void => {
    const far = CLOTH_GAP + spec.width + 0.15;
    const centre = (far - 0.12) / 2;
    const at = frame(x, z, heading).point(centre, 0, 0);
    const top = spec.height + 0.22;
    // Heights of the falling body are measured from the middle of what falls.
    const middle = (FLAG_FOOT + top) / 2;
    breaks.push({
      name,
      kind: 'post',
      region: { x: at[0], z: at[2], halfX: (far + 0.12) / 2, halfZ: 0.13, heading, y0: -0.05, y1: top },
      stumpTop: FLAG_FOOT,
      colliders: [pole],
      mass: 9,
      // The pole, and the cloth as a thin slab: it lands on its flat and keeps the pole from rolling.
      shapes: () => [
        shaft(0.06, FLAG_FOOT + 0.06 - middle, spec.height + 0.12 - middle, -centre),
        R.ColliderDesc.cuboid(spec.width / 2, spec.drop / 2, 0.04).setTranslation(CLOTH_GAP + spec.width / 2 - centre, spec.height - 0.2 - spec.drop / 2 - middle, 0),
      ],
    });
  };
  const both = (x: number, z: number, heading: number, build: () => void): void => {
    solid.pushAt(x, z, heading);
    lamps.pushAt(x, z, heading);
    build();
    solid.pop();
    lamps.pop();
  };

  /* ------------------------------------------------------------ pad paint */
  paintCompass(paint, lanes);
  paintRim(paint, lanes, color, detail);
  paintTouchdown(paint, SPOTS.lander.x, SPOTS.lander.z, color, detail);

  /* ------------------------------------------------------- the Beacon Gate */
  let marquee: ReturnType<typeof makeMarquee> | null = null;
  if (mainLane) {
    const gx = mainLane.mouth[0] - mainLane.dir[0];
    const gz = mainLane.mouth[1] - mainLane.dir[1];
    const heading = mainLane.heading;
    const at = frame(gx, gz, heading);
    both(gx, gz, heading, () => sculptGate(solid, lamps, color, detail));
    paint.pushAt(gx, gz, heading);
    paintThreshold(paint, GATE.halfSpan - GATE.pylon / 2 - 0.25, color);
    paint.pop();
    const tall = GATE.top + 0.7;
    for (const side of [-1, 1]) box(at.point(side * GATE.halfSpan, tall / 2, 0), [GATE.pylon / 2 + 0.2, tall / 2, GATE.pylon / 2 + 0.2], heading);
    box(at.point(0, GATE.top + 0.3, 0), [GATE.halfSpan, 0.42, 0.45], heading);

    marquee = makeMarquee(content, { name: PAD.name, subtitle: PAD.subtitle, color }, { reducedMotion: ctx.reducedMotion, scan: rich });
    const holder = new THREE.Group();
    holder.position.set(gx, ctx.terrain.heightAt(gx, gz), gz);
    holder.rotation.y = heading;
    holder.add(marquee.object);
    props.group.add(holder);
    owned.push(marquee);
  }

  /* -------------------------------------------------------------- lander */
  const lander = SPOTS.lander;
  const landerHeading = headingOf(SPAWN.x - lander.x, SPAWN.z - lander.z);
  const landerAt = frame(lander.x, lander.z, landerHeading);
  both(lander.x, lander.z, landerHeading, () => sculptLander(solid, lamps, color, detail));
  drum([lander.x, 1.9, lander.z], 1.9, LANDER.bodyRadius + 0.12);
  drum([lander.x, 6.75, lander.z], 2.95, 1.85);
  for (const angle of LEG_ANGLES) {
    // A wedge under each leg: the struts leave no gap the rover could use.
    const points: number[] = [];
    for (const [r, y] of [[2.2, 0], [2.2, 2.8], [3.5, 0], [3.5, 0.6]] as const) {
      for (const side of [-0.3, 0.3]) {
        const p = landerAt.point(Math.sin(angle) * r + Math.cos(angle) * side, y, Math.cos(angle) * r - Math.sin(angle) * side);
        points.push(p[0], p[1], p[2]);
      }
    }
    const hull = R.ColliderDesc.convexHull(new Float32Array(points));
    if (hull) colliders.push(ctx.physics.addStatic(hull, { friction: 0.8 }));
    drum(landerAt.point(Math.sin(angle) * LANDER.footRadius, 0.13, Math.cos(angle) * LANDER.footRadius), 0.13, 0.68);
  }
  // The foot of the ladder.
  box(landerAt.point(0, 0.9, -LANDER.cabinApothem - 1.45), [0.34, 0.9, 0.45], landerHeading);
  const beacon = makeLanderBeacon(color, ctx.reducedMotion);
  beacon.object.position.set(lander.x, LANDER.beaconY, lander.z);
  props.group.add(beacon.object);
  owned.push(beacon);

  // Hull stencil either side of the hatch: the owner's own ship.
  const stencil = atlas.add(`${owner.initials.trim().toUpperCase()}-01`, { size: 84, weight: 700, tracking: 0.06, maxWidth: 420 });
  for (const angle of [(3 * Math.PI) / 4, (5 * Math.PI) / 4]) {
    const out = LANDER.cabinApothem + 0.02;
    signs.add(stencil, {
      at: landerAt.point(Math.sin(angle) * out, LANDER.stencilY, Math.cos(angle) * out),
      right: landerAt.dir(Math.cos(angle), -Math.sin(angle)),
      up: [0, 1, 0],
      height: Math.min(boxForCap(0.27), 1.16 / stencil.aspect),
      color: PALETTE.trim,
    });
  }

  /* -------------------------------------------- lanes: words, signs, lights */
  for (const lane of lanes) {
    const zone = lane.zone;
    const what = atlas.add(zone.subtitle.trim().toUpperCase(), { size: 112, weight: 700, tracking: 0.04, maxWidth: 820 });
    const where = atlas.add(zone.name.trim().toUpperCase(), { font: 'mono', weight: 600, size: 50, tracking: 0.12, maxWidth: 480 });

    // The destination written on the lane, stretched the way road markings are so that it
    // reads from a rover's-eye view.
    const [wx, wz] = onLane(lane, LANE.wordAt);
    const wordHeight = Math.min(boxForCap(0.5), LANE.wordWidth / what.aspect);
    words.add(what, {
      at: [wx, 0.03, wz],
      right: [lane.right[0], 0, lane.right[1]],
      up: [lane.dir[0], 0, lane.dir[1]],
      height: wordHeight,
      stretch: LANE.wordLength / wordHeight,
      color: PALETTE.trim,
    });

    // Exit sign beside the road mouth, facing the spawn; both faces carry the destination.
    const spot = signSpot(lane);
    const at = frame(spot.x, spot.z, spot.heading);
    both(spot.x, spot.z, spot.heading, () => sculptSign(solid, lamps, zone.color, spot.roadSide));
    const slab = box(at.point(0, SIGN.top / 2, 0), [SIGN.width / 2, SIGN.top / 2, SIGN.depth / 2 + 0.1], spot.heading);
    {
      // Rammed, the slab comes off its feet with its chevrons and its lettering, and lands flat.
      const top = SIGN.top + 0.15;
      const middle = (SIGN.feet + top) / 2;
      breaks.push({
        name: `sign-${zone.id}`,
        kind: 'panel',
        region: { x: spot.x, z: spot.z, halfX: SIGN.width / 2 + 0.1, halfZ: SIGN.depth / 2 + 0.13, heading: spot.heading, y0: -0.05, y1: top },
        stumpTop: SIGN.feet,
        colliders: [slab],
        shapes: () => [R.ColliderDesc.cuboid(SIGN.width / 2 + 0.05, (SIGN.top + 0.12 - SIGN.feet) / 2, SIGN.depth / 2 + 0.03).setTranslation(0, (SIGN.top + 0.12 + SIGN.feet) / 2 - middle, 0)],
      });
    }
    const textWidth = SIGN.width - 0.74;
    for (const face of [-1, 1]) {
      const z = face * (SIGN.depth / 2 + 0.045);
      // Front (-Z): the reader's left is +X. Back: mirrored.
      const left = -face * (textWidth / 2);
      const right = at.dir(face, 0);
      signs.add(where, { at: at.point(left, 1.84, z), right, up: [0, 1, 0], height: Math.min(boxForCap(0.20), textWidth / where.aspect), color: hdr(zone.color, 1.2), anchor: 'left' });
      signs.add(what, { at: at.point(left, 1.2, z), right, up: [0, 1, 0], height: Math.min(boxForCap(0.47), textWidth / what.aspect), color: '#ffffff', anchor: 'left' });
    }

    // A pair of marker lights in the destination's colour either side of the road mouth
    // (the main road has the gate instead).
    if (lane !== mainLane) {
      for (const [x, z] of mouthLights(lane)) {
        solid.box(0.44, MARKER.foot, 0.44, PALETTE.trim, { p: [x, MARKER.foot / 2, z] });
        solid.cyl(0.07, 0.09, 1.25, 6, PALETTE.trimLight, { p: [x, 0.78, z] });
        solid.cyl(0.17, 0.17, 0.08, 6, PALETTE.trim, { p: [x, 1.42, z] });
        lamps.cyl(0.13, 0.15, 0.3, 6, hdr(zone.color, 1.8), { p: [x, 1.6, z] });
        solid.cyl(0.17, 0.17, 0.06, 6, PALETTE.trim, { p: [x, 1.78, z] });
        // Rammed, the post snaps off its foot and its lamp goes dark.
        breaks.push({
          name: `marker-${zone.id}`,
          kind: 'post',
          lit: true,
          region: { x, z, halfX: 0.26, halfZ: 0.26, y0: -0.05, y1: MARKER.top + 0.04 },
          stumpTop: MARKER.foot,
          colliders: [drum([x, 0.9, z], 0.9, 0.16)],
          mass: 8,
        });
      }
    }
  }

  // Flush studs round the rim, between the hazard dashes and the open ground.
  if (rich) {
    const [cx, cz] = PAD.center;
    const count = full ? 36 : 24;
    for (let i = 0; i < count; i++) {
      const bearing = ((i + 0.5) / count) * TAU;
      const x = cx + Math.sin(bearing) * (LIMIT - 1.5);
      const z = cz - Math.cos(bearing) * (LIMIT - 1.5);
      // Not where a lane runs out.
      if (lanes.some((lane) => Math.abs((x - SPAWN.x) * lane.dir[1] - (z - SPAWN.z) * lane.dir[0]) < 4.4 && (x - SPAWN.x) * lane.dir[0] + (z - SPAWN.z) * lane.dir[1] > 0)) continue;
      solid.cyl(0.2, 0.24, 0.05, 6, PALETTE.trim, { p: [x, 0.025, z] });
      lamps.cyl(0.11, 0.13, 0.05, 6, hdr(teal, 1.6), { p: [x, 0.07, z] });
    }
  }

  /* ---------------------------------------------------------------- flags */
  // The owner's flag planted beside the lander, and the outpost's banner at the habitat door.
  const initials = atlas.add(owner.initials.trim().toUpperCase(), { size: 150, weight: 700, tracking: 0.04, maxWidth: 300 });
  const flagHeading = Math.PI;
  const flagAt = frame(SPOTS.flag.x, SPOTS.flag.z, flagHeading);
  let cloth = { x: 0, y: 0 };
  solid.pushAt(SPOTS.flag.x, SPOTS.flag.z, flagHeading);
  cloth = sculptFlag(solid, FLAG, color);
  solid.pop();
  breakFlag('flag', FLAG, SPOTS.flag.x, SPOTS.flag.z, flagHeading, drum([SPOTS.flag.x, FLAG.height / 2, SPOTS.flag.z], FLAG.height / 2, 0.09));
  for (const face of [-1, 1]) {
    signs.add(initials, {
      at: flagAt.point(cloth.x, cloth.y, face * 0.03),
      right: flagAt.dir(face, 0),
      up: [0, 1, 0],
      height: Math.min(FLAG.drop * 0.74, (FLAG.width - 0.36) / initials.aspect),
      color: PALETTE.trim,
    });
  }
  if (rich) {
    const worldName = atlas.add(content.site.worldName.trim().toUpperCase(), { size: 96, weight: 700, tracking: 0.08, maxWidth: 520 });
    // Turned so the cloth hangs away from the road that comes in beside the habitat.
    const bannerHeading = Math.PI / 2;
    const bannerAt = frame(SPOTS.banner.x, SPOTS.banner.z, bannerHeading);
    solid.pushAt(SPOTS.banner.x, SPOTS.banner.z, bannerHeading);
    cloth = sculptFlag(solid, BANNER, teal);
    solid.pop();
    breakFlag('banner', BANNER, SPOTS.banner.x, SPOTS.banner.z, bannerHeading, drum([SPOTS.banner.x, BANNER.height / 2, SPOTS.banner.z], BANNER.height / 2, 0.09));
    for (const face of [-1, 1]) {
      // The name runs up the banner: the text's "right" is up, its "up" is the reader's left.
      const readerRight = bannerAt.dir(face, 0);
      signs.add(worldName, {
        at: bannerAt.point(cloth.x, cloth.y, face * 0.03),
        right: [0, 1, 0],
        up: [-readerRight[0], 0, -readerRight[2]],
        height: Math.min(BANNER.width * 0.62, (BANNER.drop - 0.5) / worldName.aspect),
        color: PALETTE.trim,
      });
    }
  }

  /* ------------------------------------------------- things-to-do desk */
  if (DESK_ZONES.length > 0) {
    const desk = SPOTS.activities;
    const deskHeading = headingTo(desk.x, desk.z, SPAWN.x, SPAWN.z);
    const deskAt = frame(desk.x, desk.z, deskHeading);
    both(desk.x, desk.z, deskHeading, () => sculptDesk(solid, lamps, signs, deskText(atlas), { ...deskAt, x: desk.x, z: desk.z }, color));
    // Filled underneath: nothing can drive in under the slope and stick there.
    const corners = deskHull().flatMap(([lx, ly, lz]) => deskAt.point(lx, ly, lz));
    const hull = R.ColliderDesc.convexHull(new Float32Array(corners));
    if (hull) colliders.push(ctx.physics.addStatic(hull, { friction: 0.8 }));
  }

  /* ----------------------------------------------- how-to board (custom) */
  const device: InputDevice = ctx.isTouch ? 'touch' : 'keyboard';
  const board = SPOTS.guideBoard;
  const boardHeading = headingTo(board.x, board.z, SPOTS.guidePad.x, SPOTS.guidePad.z);
  const boardAt = frame(board.x, board.z, boardHeading);
  both(board.x, board.z, boardHeading, () => sculptBoard(solid, lamps, color));
  box(boardAt.point(0, 1.45, 0.2), [BOARD.width / 2 + 0.2, 1.45, 0.5], boardHeading);
  const howTo = makeHowToScreen(device, color);
  const boardHolder = new THREE.Group();
  boardHolder.position.set(board.x, ctx.terrain.heightAt(board.x, board.z), board.z);
  boardHolder.rotation.y = boardHeading;
  boardHolder.add(howTo.object);
  props.group.add(boardHolder);
  owned.push(howTo);

  /* ----------------------------------------------------- merged meshes */
  const paintMaterial = mat('#ffffff').clone();
  paintMaterial.vertexColors = true;
  paintMaterial.polygonOffset = true;
  paintMaterial.polygonOffsetFactor = -1;
  paintMaterial.polygonOffsetUnits = -2;
  const lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const atlasTexture = atlas.finish();
  const signsMaterial = signMaterial(atlasTexture);
  const wordsMaterial = paintTextMaterial(atlasTexture);

  const solidGeometry = solid.build();
  const lampGeometry = lamps.build();
  const paintGeometry = paint.build();
  const signGeometry = signs.build();
  const wordGeometry = words.build();
  const structures = new THREE.Mesh(solidGeometry, hardware());
  structures.name = 'landing-structures';
  structures.castShadow = true;
  structures.receiveShadow = true;
  const lights = new THREE.Mesh(lampGeometry, lampMaterial);
  lights.name = 'landing-lights';
  const markings = new THREE.Mesh(paintGeometry, paintMaterial);
  markings.name = 'landing-markings';
  markings.receiveShadow = true;
  const lettering = new THREE.Mesh(signGeometry, signsMaterial);
  lettering.name = 'landing-signs';
  // All of it lies on something solid, so it can go first: a hologram in front then covers it
  // instead of being sorted behind it (the whole pad's lettering is one mesh with one depth).
  lettering.renderOrder = -1;
  const groundWords = new THREE.Mesh(wordGeometry, wordsMaterial);
  groundWords.name = 'landing-words';
  groundWords.receiveShadow = true;
  // Paint is drawn before the other transparent things standing on it.
  groundWords.renderOrder = -1;
  props.group.add(markings, groundWords, structures, lights, lettering);
  owned.push(solidGeometry, lampGeometry, paintGeometry, signGeometry, wordGeometry, paintMaterial, lampMaterial, signsMaterial, wordsMaterial, atlas);

  // The street furniture, now that the meshes it is part of exist.
  for (const { name, ...def } of breaks) {
    const at = def.colliders[0].translation();
    fragile.push({ name, x: at.x, z: at.z, handle: carveBreakable(ctx, { ...def, meshes: [structures, lights, lettering] }) });
  }
  // For tests and the console: `scene.getObjectByName('zone-landing').userData.breakables` (each with where its solid part stands).
  props.group.userData.breakables = fragile;

  /* ---------------------------------------------------- kit architecture */
  const [cx, cz] = PAD.center;
  props.place(makeHabitat({ length: 6, radius: 1.9, windows: 2, color, label: 'HAB 01' }), { ...SPOTS.habitat, heading: Math.PI });
  props.place(makeTank({ color }), { ...SPOTS.tankA, heading: headingTo(SPOTS.tankA.x, SPOTS.tankA.z, cx, cz) });
  props.place(makeTank({ radius: 1.1, height: 3.1, color: teal }), { ...SPOTS.tankB, heading: headingTo(SPOTS.tankB.x, SPOTS.tankB.z, cx, cz) + 0.5 });
  // The fuel hose from the tank farm to the lander lies across the main road; drive over it.
  props.cable(
    [
      [SPOTS.tankA.x + 1.5, SPOTS.tankA.z + 1.1],
      [-7.4, -11.9],
      [-2.4, -12.9],
      [3.2, -12.1],
      [7.4, -12.9],
      [lander.x - 2.6, lander.z + 0.2],
    ],
    { radius: 0.08 },
  );
  if (rich) {
    // Facing the sun, with a power line to the board.
    props.place(makeSolarArray({ panels: 2 }), { ...SPOTS.solar, heading: (-CONFIG.sky.sunBearing * Math.PI) / 180 });
    props.cable(
      [
        [SPOTS.solar.x - 1.3, SPOTS.solar.z + 0.2],
        [14.6, 1.6],
        [10.4, -1.6],
        [board.x + 1.0, board.z + 0.7],
      ],
      { radius: 0.05 },
    );
  }
  // The tank farm's dish keeps its eye on the rover.
  const tracker = rich ? props.place(makeDish({ diameter: 2.6, color }), SPOTS.dish) : null;

  /* ------------------------------------------------------- runway lights */
  // Flush studs down both edges of the main lane; a pulse runs along them towards the gate.
  let runway: THREE.InstancedMesh | null = null;
  const RUNWAY_ROWS = full ? 7 : 5;
  const runwayColor = new THREE.Color();
  const runwayTint = new THREE.Color(mainLane ? mainLane.zone.color : teal);
  if (mainLane && rich) {
    const studGeometry = new THREE.CylinderGeometry(0.12, 0.15, 0.06, 6);
    const studMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
    runway = new THREE.InstancedMesh(studGeometry, studMaterial, RUNWAY_ROWS * 2);
    runway.name = 'landing-runway';
    const matrix = new THREE.Matrix4();
    const from = 17.6;
    const to = Math.min(mainLane.reach, mainLane.length - 2.2);
    for (let row = 0; row < RUNWAY_ROWS; row++) {
      const along = from + ((to - from) * row) / (RUNWAY_ROWS - 1);
      for (const side of [0, 1]) {
        const [x, z] = onLane(mainLane, along, side === 0 ? -2.5 : 2.5);
        solid.cyl(0.22, 0.26, 0.05, 6, PALETTE.trim, { p: [x, 0.025, z] });
        runway.setMatrixAt(row * 2 + side, matrix.makeTranslation(x, 0.075, z));
        runway.setColorAt(row * 2 + side, runwayColor.copy(runwayTint).multiplyScalar(1.5));
      }
    }
    runway.instanceMatrix.needsUpdate = true;
    props.group.add(runway);
    owned.push(studGeometry, studMaterial, runway);
  }

  /* ---------------------------------------------------------- interactables */
  const intro: CardData = {
    kicker: `Welcome to ${content.site.worldName}`,
    title: owner.name,
    body: owner.bio[0] ?? owner.tagline,
    facts: [
      { label: 'Role', value: owner.role },
      { label: 'Based', value: owner.location },
      { label: 'Status', value: owner.status },
    ].filter((fact) => fact.value.trim().length > 0),
    accent: color,
  };
  const welcomeTexture = makeWelcomeTexture(owner);
  owned.push(welcomeTexture);
  const screen = props.place(
    makeHoloScreen({
      width: 3,
      height: 1.7,
      elevation: 1.15,
      color: teal,
      steady: true,
      texture: welcomeTexture,
    }),
    { ...SPOTS.welcomeScreen, heading: headingTo(SPOTS.welcomeScreen.x, SPOTS.welcomeScreen.z, SPOTS.welcomePad.x, SPOTS.welcomePad.z) },
  );
  screen.screen.name = 'welcome-screen';
  fadeAsSheet(screen.screen.material);
  props.beacon(
    {
      id: 'landing-welcome',
      position: new THREE.Vector3(SPOTS.welcomePad.x, 0, SPOTS.welcomePad.z),
      radius: 2.6,
      prompt: 'Say hello',
      card: intro,
      onFocus: () => screen.setActive(true),
      onBlur: () => screen.setActive(false),
      // The pad answers: the name on the gate flares and throws sparks, the lander's beacon salutes.
      onActivate: () => {
        marquee?.celebrate();
        beacon.salute();
        ctx.audio?.play('ping');
      },
    },
    { color, markerHeight: 0.78 },
  );

  const use = ctx.isTouch ? 'tap Use' : 'press Enter';
  // Every place but this one: the portfolio places as tags, the activities named as a group.
  const elsewhere = ZONES.filter((zone) => zone.id !== PAD.id);
  const places = elsewhere.filter((zone) => zone.kind === 'portfolio').map((zone) => zone.subtitle);
  const activities = elsewhere.filter((zone) => zone.kind === 'activity').map((zone) => zone.subtitle);
  // Where the lander is built and the rover's launch plate lies: the way to the other worlds.
  const port = elsewhere.some((zone) => zone.kind === 'port');
  let helpTimer = 0;
  const guide: CardData = {
    kicker: 'Field guide',
    title: 'How this works',
    body: `Drive onto a glowing pad to read its card, then ${use} to open it. Each road leads to a place.${
      activities.length > 0 ? ` At the activity places, drive onto a start pad and ${use} to begin.` : ''
    } The map button fast-travels, and the help menu has every control and a plain page view.`,
    facts: [
      { label: 'Pads', value: ctx.isTouch ? 'Drive on, tap Use' : 'Drive on, press Enter' },
      { label: 'Stuck', value: ctx.isTouch ? 'Help has a recall' : 'R recalls the rover' },
      { label: 'Things to do', value: activities.join(', ') },
      { label: 'Further out', value: port ? 'Build the lander or fly the rover to the other worlds' : '' },
    ].filter((fact) => fact.value.length > 0),
    tags: places,
    accent: teal,
  };
  props.beacon(
    {
      id: 'landing-guide',
      position: new THREE.Vector3(SPOTS.guidePad.x, 0, SPOTS.guidePad.z),
      radius: 2.6,
      prompt: 'Open help and map',
      card: guide,
      onActivate: () => {
        // Deferred: opening a dialog inside the key press that asked for it would hand the same
        // press to the dialog's first button.
        window.clearTimeout(helpTimer);
        helpTimer = window.setTimeout(() => ctx.events.emit('action:pause'), 0);
      },
    },
    { color: teal, markerHeight: 0.78 },
  );

  /* ------------------------------------------------------------- loose toys */
  // Cargo beside the lane north of the pads: close enough to the line of travel to clip.
  props.spawn(makeCrate({ size: 'large', tone: 'teal' }), { x: 3.7, z: -4.6, heading: 0.12 });
  props.spawn(makeCrate({ size: 'medium', tone: 'orange' }), { x: 3.75, z: -4.55, y: 1.42, heading: 0.5 });
  props.spawn(makeCrate({ size: 'medium', tone: 'hull' }), { x: 3.5, z: -6.3, heading: -0.2 });
  props.spawn(makeCrate({ size: 'small', tone: 'dark' }), { x: 3.45, z: -6.25, y: 1.02, heading: 0.35 });
  props.spawn(makeCanister(), { x: 5.0, z: -6.0 });
  props.spawn(makeCanister({ color: PALETTE.accent3 }), { x: 4.9, z: -7.2, heading: 1.1 });
  props.spawn(makeBarrel(), { x: 3.2, z: -8.0, heading: 0.7 });
  // Things that roll, either side of the spawn and up the left of the lane.
  props.spawn(makeBall(), { x: -5.6, z: 6.7 });
  props.spawn(makeBall({ radius: 0.42, color: teal, color2: PALETTE.trimLight }), { x: 5.9, z: 7.3 });
  props.spawn(makeBall({ radius: 0.75, color: PALETTE.accent4 }), { x: -3.7, z: -5.2 });
  props.spawn(makeBall({ radius: 0.42, color: PALETTE.accent3, color2: PALETTE.hull }), { x: -4.7, z: -6.9 });
  if (rich) {
    for (const [x, z] of [[-2.75, 3.3], [2.75, 3.3], [-2.75, -2.4], [2.75, -1.9]] as const) props.spawn(makePylon(), { x, z });
    // Freight waiting at the foot of the lander's ladder.
    const drop = landerAt.point(1.9, 0, -5.4);
    const crate = landerAt.point(-1.7, 0, -5.0);
    props.spawn(makeSupplyPod({ color }), { x: drop[0], z: drop[2], heading: 0.4 });
    props.spawn(makeCrate({ size: 'medium', tone: 'hull' }), { x: crate[0], z: crate[2], heading: landerHeading + 0.3 });
  }

  // The name lights up as the visit begins.
  const offStart = ctx.events.on('start', () => marquee?.flash(0.8));

  return {
    update(dt, elapsed) {
      if (tracker && ctx.rover) tracker.aimAt(ctx.rover.position);
      props.update(dt, elapsed);
      marquee?.update(dt, elapsed, ctx.camera.position);
      beacon.update(dt, elapsed);
      if (runway?.instanceColor) {
        for (let row = 0; row < RUNWAY_ROWS; row++) {
          // A bright crest travels outwards; with reduced motion the studs simply stay lit.
          const phase = ctx.reducedMotion ? 0.5 : (((elapsed * 0.9 - row / RUNWAY_ROWS) % 1) + 1) % 1;
          const level = ctx.reducedMotion ? 1.5 : 0.75 + 1.9 * Math.max(0, 1 - phase * 3.2);
          runwayColor.copy(runwayTint).multiplyScalar(level);
          runway.setColorAt(row * 2, runwayColor);
          runway.setColorAt(row * 2 + 1, runwayColor);
        }
        runway.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      offStart();
      window.clearTimeout(helpTimer);
      // First, while the colliders and the meshes still exist: what lies broken is put back.
      for (const { handle } of fragile) handle.remove();
      fragile.length = 0;
      delete props.group.userData.breakables;
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      props.dispose();
      for (const item of owned) item.dispose();
      owned.length = 0;
    },
  };
}

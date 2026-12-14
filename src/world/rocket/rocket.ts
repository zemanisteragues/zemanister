/**
 * The Moon lander, as a ship with moving parts: nothing here decides when anything happens.
 * The flight flies it (world/flight), the launch complex stacks it (world/zones/launch).
 *
 *   const lander = makeLander(ctx);                  // built whole, standing on the home pad, at the scene's root
 *   lander.setStages(3); lander.set('ramp', 1);      // 0 … 3 sections; the ramp down
 *   lander.moveTo(x, y, z);                          // model, body and the loose crate, by one vector
 *   lander.setThrust(0.8, 0); lander.setGround(-h);  // the world leaves in the picture: the lander never climbs
 *   lander.fixedUpdate(dt); lander.update(dt, elapsed);
 *
 * `makeSection(id)` is one loose section (origin at the centre of its base) for the crane: the
 * same shared geometry and materials as the stack, so setting it down is seamless.
 *
 * WHAT IT IS. This site's own model, shaped after a real crew Moon lander, as a homage: a
 * white drum on four gold legs with its cabin at the very bottom. The cabin is a
 * drive-through: up the ramp on the +Z side heading north, out by the mating hatch on the -Z
 * side onto the Mars ship's gangway (and the other way round coming home), never turning
 * round in a room 5.7 m across. Its two doors and four side windows are really open and
 * glazed (model.ts), because every visitor's first launch is seen from in there.
 *
 * RULES IT KEEPS.
 *  - Built at boot, in this call: its rooms are part of its hull, so `ensure` has nothing to
 *    build (it resolves once the programs are compiled) and `finish` nothing to finish.
 *  - Everything solid hangs on ONE fixed body (colliders.ts); the lander is put somewhere only
 *    by `moveTo`, never tilted, and it never moves while it climbs or lands.
 *  - A door never begins to shut through a rover: `set` leaves the ramp or the mating shutter
 *    where it is while the rover is in that doorway, and `get` says so.
 *  - No more draw calls standing than the rocket it replaces had (13): 12 in the main pass
 *    (three sections of 2, the ramp 2, the shutter, every pane of glass as one instanced mesh,
 *    the legs' rods, the beacon's halo), 7 of them casting; the flames only while they burn;
 *    the printed boards and the loose crate (one each) only while the rover is within 12 m.
 *  - Names. The maker this model is after is named in ONE string, the plaque's body, which its
 *    card reuses; no vehicle is named anywhere. (It is not sent as a readout's `say`: the
 *    interface's live region keeps a line until the next one, and the name would stay on the
 *    page after the card had closed. A screen reader is given the card.)
 *  - Nothing is allocated per frame; nothing here touches the rover, the camera or the audio
 *    while it is built (the flight is installed before they are).
 *
 * DEBUG: `lander.debug` (`ShipDebug`), shown as
 * `window.__zemanister.systems.flight.debug.ships.lander`: what is built, solid and parked,
 * how far each part is open, what lies loose and how much of it rests, the draw calls,
 * casters, triangles and solids as they stand, and `spotOn(deck)` for a place to put a rover.
 * Besides it `glass()`: every pane of the cabin as it stands (the forward one in the mating
 * shutter, the aft one in the ramp, the four side windows), each as four corners in the scene,
 * for a check that projects them (scripts/ships.mjs, `view`). `?rocketlab=1` (lab.ts) stands
 * one by itself.
 */
import * as THREE from 'three';
import { FONTS, HOME_WORLD, LANDER, PALETTE, ROCKET, WORLDS, arrivalFigure, type RocketStageId } from '../../config';
import { compileAsDrawn } from '../../render/prewarm';
import { HaloMaterial } from '../materials';
import { KIT_COLORS as C, paintMaterial, painted } from '../props';
import { makeTextMaterial, makeTextPanelAtlas } from '../text';
import type {
  AudioSystem,
  CardData,
  GameContext,
  Interactable,
  Lander,
  RoverSystem,
  ShipAnchor,
  ShipDebug,
  ShipPart,
  ShipSpot,
  ShipTrip,
  Vec3Like,
  WorldId,
} from '../../types';
import { makeLanderSolids } from './colliders';
import { makeLoose } from './loose';
import { NOSE_BEACON_Y, disposeSectionGeometry, sectionGeometry } from './model';
import { makePlume } from './plume';
import {
  CABIN,
  INNER,
  INNER_APOTHEM,
  LANDER_NOZZLES,
  LEG_ANGLES,
  LEG_SPLAY,
  RAMP_FOOT_Z,
  RAMP_PANE_HALF,
  SHUTTER_PANE_HALF,
  SIDES,
  STACK_HEIGHT,
  STAGE_BASE,
  STEP,
  WINDOW_HALF_ANGLE,
  WINDOW_PANE_DEPTH,
  WINDOW_PANE_HALF,
  clamp01,
  configureRocket,
  disposeGlassPaint,
  disposeHaloTexture,
  disposeLampPaint,
  glassPaint,
  haloTexture,
  lampPaint,
  mateHalfAngle,
  rampAngle,
  rocketReducedMotion,
  shutterLift,
  smooth,
  stageIndex,
} from './shared';

/* ----------------------------------------------------------------- anchors */

/** What the facets beside a side window lose to it, metres of the inner wall (0 for a window no wider than its own facet). */
const WINDOW_TAKES = Math.max(0, INNER * Math.sin(Math.PI / SIDES) - INNER_APOTHEM * Math.tan(Math.max(0, STEP - WINDOW_HALF_ANGLE)));
/**
 * What the facets beside the ramp's doorway (two round from south) lose to its portal, metres
 * of the inner wall: the portal's cheeks stand into the cabin as far as CABIN.portal.back, in
 * front of the last 16 cm of the wall on that side. Reckoned, not driven.
 */
const CHEEK_TAKES = Math.max(0, INNER * Math.sin(Math.PI / SIDES) - (CABIN.portal.back - Math.cos(2 * STEP) * INNER_APOTHEM) / Math.sin(2 * STEP));
/**
 * The plaque's facet, north-west, beside the mating hatch: what is left of its inner wall
 * between the hatch's post and the window next to it (metres along the facet, from its
 * middle). The post stands into the cabin as far as CABIN.mate.back, so it hides 10 cm more
 * of the wall than the doorway's own side cuts off: the free wall begins at whichever of the
 * two is further from the hatch. Reckoned, not driven.
 */
const PLAQUE_FACET = 10;
const PLAQUE_FROM = Math.max(
  INNER_APOTHEM * Math.tan(Math.PI + mateHalfAngle(INNER) - PLAQUE_FACET * STEP),
  (Math.cos(PLAQUE_FACET * STEP) * INNER_APOTHEM + CABIN.mate.back) / Math.sin(PLAQUE_FACET * STEP),
);
const PLAQUE_TO = INNER * Math.sin(Math.PI / SIDES) - WINDOW_TAKES;
const PLAQUE_Y = LANDER.floor + 1.5;

/** A point on the cabin's inner wall: `u` metres along facet `i` from its middle, `off` metres in from the wall. */
function onWall(i: number, u: number, off: number, y: number): Vec3Like {
  const a = i * STEP;
  const r = INNER_APOTHEM - off;
  return { x: Math.sin(a) * r + Math.cos(a) * u, y, z: Math.cos(a) * r - Math.sin(a) * u };
}

/**
 * Named points in the lander's own space (metres; origin at the pad centre on the ground, the
 * ramp towards +Z). `Lander.anchor` gives any of them in scene coordinates.
 */
const ROCKET_ANCHORS = {
  /** On the ramp's line, a rover's length out from its foot: where the rover waits to board, facing -Z. */
  approach: { x: 0, y: 0, z: LANDER.approach },
  /** Where the lowered ramp meets the ground. */
  foot: { x: 0, y: 0, z: RAMP_FOOT_Z },
  /** The lip of the cabin at the top of the ramp. */
  sill: { x: 0, y: LANDER.floor, z: LANDER.portal },
  /** The helm pad in the middle of the cabin, where the rover rides: `y` is the height its wheels stand at. */
  helm: { x: LANDER.helm.x, y: LANDER.floor, z: LANDER.helm.z },
  /** The mating hatch's threshold: where the Mars ship's gangway comes up to it. */
  mate: { x: 0, y: LANDER.floor, z: -LANDER.portal },
  /** The plaque, on the wall beside the mating hatch. */
  plaque: onWall(PLAQUE_FACET, (PLAQUE_FROM + PLAQUE_TO) / 2, 0, PLAQUE_Y),
  /** Centre of the plane the exhaust leaves from. */
  nozzles: { x: 0, y: CABIN.nozzle.y, z: 0 },
  /** Half way up the whole stack: what a view should keep in the middle of the picture. */
  middle: { x: 0, y: LANDER.subject.middle, z: 0 },
  /** The beacon on the tip of the whole stack. */
  top: { x: 0, y: STACK_HEIGHT, z: 0 },
} as const satisfies Record<string, Vec3Like>;

/** Every anchor a ship can be asked for. The lander has one pad and one hatch: the Mars ship's other places answer with those. */
const ANCHORS: Readonly<Record<ShipAnchor, Vec3Like>> = {
  approach: ROCKET_ANCHORS.approach,
  foot: ROCKET_ANCHORS.foot,
  sill: ROCKET_ANCHORS.sill,
  well: ROCKET_ANCHORS.helm,
  berth: ROCKET_ANCHORS.helm,
  helm: ROCKET_ANCHORS.helm,
  watch: ROCKET_ANCHORS.helm,
  mate: ROCKET_ANCHORS.mate,
  gangway: ROCKET_ANCHORS.mate,
  plaque: ROCKET_ANCHORS.plaque,
  nozzles: ROCKET_ANCHORS.nozzles,
  middle: ROCKET_ANCHORS.middle,
  top: ROCKET_ANCHORS.top,
};

export interface RocketShot {
  /** Camera position and what it looks at, both in the lander's space. */
  position: Vec3Like;
  target: Vec3Like;
  /** Vertical field of view, degrees, where the game's own is too narrow. */
  fov?: number;
  /** True for a view that should stay where it was when the lander left; false for one that rides along. */
  grounded: boolean;
}

/**
 * One pane of the cabin's glass as it stands, for a check that measures how much of a view is
 * glass (`debug.glass()`): made for the call, not kept. The shutter's pane stands 2.5 m north
 * of the axis (CABIN.mate.shutter), not at the portal's face.
 */
export interface LanderPane {
  /** 'forward': the pane in the mating shutter (north: ahead of a rover that drove up the ramp). 'aft': the pane in the ramp, which is the outer hatch when raised. 'side': a side window. */
  readonly id: 'forward' | 'aft' | 'side';
  /** The bearing of its middle from the lander's axis, radians from +Z towards +X. */
  readonly bearing: number;
  /** Its four corners, scene coordinates, in order round it. */
  readonly corners: readonly Vec3Like[];
}

/** Views that frame the 16 m lander well, for the review aid (lab.ts). Reckoned, not driven. */
export const ROCKET_SHOTS = {
  /** Three-quarter view of the open cabin with the rover at the foot of the ramp. */
  boarding: { position: { x: 8.5, y: 3.2, z: 16.5 }, target: { x: 0, y: 2.2, z: 5 }, grounded: true },
  /** Low and close, looking up the whole stack. */
  hero: { position: { x: -10, y: 1.5, z: 16 }, target: { x: 0, y: 7.5, z: 0 }, fov: 50, grounded: true },
  /** Beside the pad at engine height, for the ignition. */
  ignition: { position: { x: 11, y: 1.2, z: 14 }, target: { x: 0, y: 3, z: 0 }, fov: 50, grounded: true },
  /** Well back, the whole lift-off in frame: keep the target on the `middle` anchor as it climbs. */
  wide: { position: { x: 24, y: 3, z: 40 }, target: { x: 0, y: 8, z: 0 }, grounded: true },
  /** Rides with the lander, looking down its flank at the engines and the ground falling away. */
  ride: { position: { x: 7, y: 13, z: 9 }, target: { x: 0, y: 1, z: 0 }, fov: 55, grounded: false },
  /** Rides below and behind the engines, looking up into the fire. */
  chase: { position: { x: 9, y: -6, z: 12 }, target: { x: 0, y: 5, z: 0 }, fov: 50, grounded: false },
} as const satisfies Record<string, RocketShot>;

/* ---------------------------------------------------------------- sections */

export interface RocketSection {
  readonly id: RocketStageId;
  /** Origin at the centre of its base. */
  readonly object: THREE.Group;
  readonly height: number;
  /** The bay's moving parts, 0 … 1 (the ramp, the mating shutter, the legs' rods); the other sections ignore them. */
  setRamp(t: number): void;
  setDoor(t: number): void;
  setLegs(t: number): void;
  /** The blinking light (the top's beacon); steady lamps always burn. */
  setLights(on: boolean): void;
  /** Blinks the light. A loose section in a crane needs it only if its beacon should flash. */
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

const _matrix = new THREE.Matrix4();
const _turn = new THREE.Matrix4();
const _slide = new THREE.Matrix4();
const _scale = new THREE.Vector3();

/** Whatever the far-culling would do to a part this size, the lander is a landmark: all of it always shows. */
function landmark<T extends THREE.Object3D>(object: T): T {
  object.userData.selfCulled = true;
  return object;
}

/**
 * One section of the lander by itself, standing on the centre of its base: for the launch
 * complex's crane to carry and set down. Pass `ctx` once (or build the lander first) so that
 * it takes its detail level from the game.
 */
export function makeSection(id: RocketStageId, ctx?: GameContext): RocketSection {
  if (ctx) configureRocket(ctx);
  const geo = sectionGeometry(id);
  const height = ROCKET.stages[stageIndex(id)].height;
  const object = landmark(new THREE.Group());
  object.name = `rocket-${id}`;
  const lamps = new THREE.Mesh(geo.lamps, lampPaint());
  // The cabin's walls and ceiling are lamps: they keep the sun off its floor, but for what comes in by the glass.
  lamps.castShadow = id === 'bay';
  object.add(painted(geo.body), lamps);

  let setRamp = (_t: number): void => {};
  let setDoor = (_t: number): void => {};
  let setLegs = (_t: number): void => {};
  let setLights = (_on: boolean): void => {};
  let update = (_dt: number, _elapsed: number): void => {};
  const owned: { dispose(): void }[] = [];

  if (id === 'bay' && geo.ramp && geo.rampLamps && geo.door && geo.glass && geo.legRod) {
    const ramp = new THREE.Group();
    ramp.position.set(0, LANDER.floor, LANDER.portal);
    ramp.add(painted(geo.ramp), new THREE.Mesh(geo.rampLamps, lampPaint()));
    const door = painted(geo.door);
    door.position.set(0, LANDER.floor, -CABIN.mate.shutter);
    const rods = new THREE.InstancedMesh(geo.legRod, paintMaterial(), LEG_ANGLES.length);
    rods.castShadow = true;
    rods.receiveShadow = true;
    // Every pane as one mesh: the four side windows, which never move, then the ramp's and the shutter's, which go with their doors.
    const windows = CABIN.windowFacets.length;
    const glass = new THREE.InstancedMesh(geo.glass, glassPaint(), windows + 2);
    glass.name = 'lander-glass';
    object.add(ramp, door, rods, glass);
    owned.push(rods, glass);

    const { pane } = LANDER;
    const paneHeight = pane.to - pane.from;
    const paneMiddle = (pane.to + pane.from) / 2;
    const sill = LANDER.floor + LANDER.window.sill;
    const head = LANDER.floor + LANDER.window.head;
    CABIN.windowFacets.forEach((facet, n) => {
      const a = facet * STEP;
      _matrix
        .makeRotationY(a)
        .setPosition(Math.sin(a) * WINDOW_PANE_DEPTH, (sill + head) / 2, Math.cos(a) * WINDOW_PANE_DEPTH)
        .scale(_scale.set(WINDOW_PANE_HALF * 2, head - sill, 1));
      glass.setMatrixAt(n, _matrix);
    });
    const glazed = (): void => {
      glass.instanceMatrix.needsUpdate = true;
      glass.computeBoundingSphere();
    };

    setRamp = (t) => {
      const angle = rampAngle(t);
      ramp.rotation.x = angle;
      // Its pane lies half way through its thickness, and swings with it.
      _matrix
        .makeRotationX(angle)
        .setPosition(0, LANDER.floor, LANDER.portal)
        .multiply(_slide.makeTranslation(0, paneMiddle, CABIN.ramp.thickness / 2))
        .scale(_scale.set(RAMP_PANE_HALF * 2, paneHeight, 1));
      glass.setMatrixAt(windows, _matrix);
      glazed();
    };
    setDoor = (t) => {
      const lift = shutterLift(t);
      door.position.y = LANDER.floor + lift;
      _matrix.makeTranslation(0, LANDER.floor + lift + paneMiddle, -CABIN.mate.shutter).scale(_scale.set(SHUTTER_PANE_HALF * 2, paneHeight, 1));
      glass.setMatrixAt(windows + 1, _matrix);
      glazed();
    };
    setLegs = (t) => {
      const { ring, y, stroke } = CABIN.leg;
      // The rod slides up into its sleeve, along the strut.
      _slide.makeTranslation(0, stroke * (1 - smooth(t)), 0);
      _turn.makeRotationX(-LEG_SPLAY);
      for (let i = 0; i < LEG_ANGLES.length; i++) {
        const angle = LEG_ANGLES[i];
        _matrix.makeRotationY(angle).setPosition(Math.sin(angle) * ring, y, Math.cos(angle) * ring).multiply(_turn).multiply(_slide);
        rods.setMatrixAt(i, _matrix);
      }
      rods.instanceMatrix.needsUpdate = true;
      rods.computeBoundingSphere();
    };
    setRamp(0);
    setDoor(0);
    setLegs(1);
  }

  if (id === 'nose') {
    // The beacon's lamp burns steadily in the section's lamps; what blinks is this halo round it.
    const flare = new HaloMaterial({
      map: haloTexture(),
      color: C.danger,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const halo = new THREE.Sprite(flare);
    halo.position.y = NOSE_BEACON_Y;
    object.add(halo);
    owned.push(flare);

    const gentle = rocketReducedMotion();
    let lit = true;
    const setLevel = (level: number): void => {
      flare.opacity = 0.12 + level * 0.7;
      halo.scale.setScalar(1.4 + level * 3.2);
    };
    setLevel(0.4);
    setLights = (on) => {
      lit = on;
      halo.visible = on;
    };
    update = (_dt, elapsed) => {
      if (!lit) return;
      if (gentle) {
        setLevel(0.45 + 0.25 * Math.sin(elapsed * 0.9));
        return;
      }
      // A double flash, then dark.
      const t = (elapsed % 2.4) / 2.4;
      setLevel(t < 0.06 || (t > 0.13 && t < 0.19) ? 1 : 0);
    };
  }

  return {
    id,
    object,
    height,
    setRamp: (t) => setRamp(clamp01(t)),
    setDoor: (t) => setDoor(clamp01(t)),
    setLegs: (t) => setLegs(clamp01(t)),
    setLights: (on) => setLights(on),
    update: (dt, elapsed) => update(dt, elapsed),
    dispose() {
      object.removeFromParent();
      for (const item of owned) item.dispose();
      owned.length = 0;
    },
  };
}

/* --------------------------------------------------------- what is printed */

/**
 * The plaque's words: the one place the maker this model is after is named, in this module
 * and (with the Mars ship's) on the whole site. ONE string: the plaque's print and its card
 * are both made from it.
 */
export const LANDER_PLAQUE_BODY =
  "This lander is this site's own model, shaped after the crew Moon lander built by Blue Origin, as a homage. Nothing of Blue Origin's is used here, and this site is not affiliated with, sponsored by or endorsed by Blue Origin.";

const BRASS = '#d9a441';
const PLAQUE_CARD: CardData = { kicker: 'A homage', title: 'The Moon lander', body: LANDER_PLAQUE_BODY, accent: BRASS };
/** How near the plaque's wall a rover's middle has to come for its card, metres: the helm pad in the middle of the cabin is out of its reach. */
const PLAQUE_REACH = 1.3;

/** What a board shows while the lander is parked. */
const BLANK = '–';
/** Between two worlds on the route board. */
const THEN = '  ›  ';
/** On the route board, where worlds of a long route are left out. */
const MORE = '…';
/**
 * The most worlds the route board prints whole: an ordinary trip has five at most (its two
 * ends and the nearest three that pass). The long way round has all twelve, which a strip 3 m
 * long could only print too small to read: of a longer route it prints a window.
 */
const ROUTE_WHOLE = 5;

/** The printed things, in the atlas's order, and the bit each is marked stale with. */
const DESTINATION = 0;
const CLOCK = 1;
const ROUTE = 2;
const IN_VIEW = 3;
const PLAQUE = 4;
const ALL_BOARDS = (1 << DESTINATION) | (1 << CLOCK) | (1 << ROUTE) | (1 << IN_VIEW);

/**
 * Where each is, metres. Two portrait boards on the free facets beside the ramp's doorway
 * (as wide as the window on one side of them and the portal's cheek on the other leave, less
 * 4 cm at each end), a strip over each doorway, and the plaque.
 */
const WALL_BOARD_WIDTH = Math.min(0.9, 2 * INNER * Math.sin(Math.PI / SIDES) - WINDOW_TAKES - CHEEK_TAKES - 0.08);
const BOARD = {
  wall: { width: WALL_BOARD_WIDTH, height: WALL_BOARD_WIDTH * 1.5, y: LANDER.floor + 1.75 },
  route: { width: 3, height: 0.5, y: (LANDER.door.top + LANDER.ceiling) / 2 },
  inView: { width: 3.4, height: 0.42, y: (LANDER.mate.top + LANDER.ceiling) / 2 },
  plaque: { width: Math.min(0.66, PLAQUE_TO - PLAQUE_FROM - 0.06), height: Math.min(0.66, PLAQUE_TO - PLAQUE_FROM - 0.06) * (4 / 3), y: PLAQUE_Y },
} as const;

interface Boards {
  /** One mesh, one texture: four boards and the plaque. */
  readonly mesh: THREE.Mesh;
  /** What the boards should say (null: parked). Nothing is painted here. */
  setTrip(trip: ShipTrip | null): void;
  /** The ship's clock runs on between two `setTrip`s. */
  tick(dt: number): void;
  /** Paint whatever has changed since it was last painted. Called only while the boards can be seen. */
  refresh(): void;
  dispose(): void;
}

/** Set the largest font of `px` or under in which `text` is no wider than `room`. */
function fit(g: CanvasRenderingContext2D, text: string, weight: number, family: string, px: number, room: number): void {
  let size = px;
  for (;;) {
    g.font = `${weight} ${Math.round(size)}px ${family}`;
    if (size <= 10 || g.measureText(text).width <= room) return;
    size *= 0.9;
  }
}

function makeBoards(): Boards {
  const atlas = makeTextPanelAtlas(
    [
      { card: { title: '' }, aspect: BOARD.wall.width / BOARD.wall.height, width: 256 },
      { card: { title: '' }, aspect: BOARD.wall.width / BOARD.wall.height, width: 256 },
      { card: { title: '' }, aspect: BOARD.route.width / BOARD.route.height, width: 768 },
      { card: { title: '' }, aspect: BOARD.inView.width / BOARD.inView.height, width: 768 },
      { card: PLAQUE_CARD, aspect: BOARD.plaque.width / BOARD.plaque.height, width: 384, style: { accent: BRASS } },
    ],
    { cellWidth: 384 },
  );
  // The atlas's texture is its canvas: the boards are painted into their cells, again whenever they change.
  const canvas = atlas.texture.image as HTMLCanvasElement;
  const g = canvas.getContext('2d');
  const boxes = atlas.cells.map((uv) => ({
    x: Math.round(uv.u0 * canvas.width - 0.5),
    y: Math.round((1 - uv.v1) * canvas.height - 0.5),
    w: Math.round((uv.u1 - uv.u0) * canvas.width + 1),
    h: Math.round((uv.v1 - uv.v0) * canvas.height + 1),
  }));
  if (g) {
    // The plaque's brass rim is part of its print.
    const at = boxes[PLAQUE];
    const rim = Math.max(4, Math.round(at.w * 0.03));
    g.strokeStyle = BRASS;
    g.lineWidth = rim;
    g.strokeRect(at.x + rim / 2, at.y + rim / 2, at.w - rim, at.h - rim);
  }

  /* The faces: each a quad a hair in front of its wall, looking into the cabin. */
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  /** A face `width` by `height` centred on `at`, looking along (nx, nz). */
  const face = (cell: number, at: Vec3Like, nx: number, nz: number, width: number, height: number): void => {
    const uv = atlas.cells[cell];
    // To the right of someone who looks at it: the way they look, crossed with up.
    const rx = nz;
    const rz = -nx;
    const base = positions.length / 3;
    for (const [sx, sy, u, v] of [[-1, -1, uv.u0, uv.v0], [1, -1, uv.u1, uv.v0], [1, 1, uv.u1, uv.v1], [-1, 1, uv.u0, uv.v1]] as const) {
      positions.push(at.x + (rx * sx * width) / 2, at.y + (sy * height) / 2, at.z + (rz * sx * width) / 2);
      normals.push(nx, 0, nz);
      uvs.push(u, v);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  /** A face on the cabin's wall, on facet `i`, `u` metres along it from its middle. */
  const onFacet = (cell: number, i: number, u: number, y: number, width: number, height: number): void => {
    const a = i * STEP;
    face(cell, onWall(i, u, 0.012, y), -Math.sin(a), -Math.cos(a), width, height);
  };
  // Destination south-west and the clock south-east, each between a window and a cheek of the
  // ramp's portal: moved along their facet to the middle of what the two leave of it.
  onFacet(DESTINATION, 14, (WINDOW_TAKES - CHEEK_TAKES) / 2, BOARD.wall.y, BOARD.wall.width, BOARD.wall.height);
  onFacet(CLOCK, 2, (CHEEK_TAKES - WINDOW_TAKES) / 2, BOARD.wall.y, BOARD.wall.width, BOARD.wall.height);
  // The route over the ramp's doorway (it looks north, into the cabin), what is in view over the mating hatch (it looks south).
  face(ROUTE, { x: 0, y: BOARD.route.y, z: CABIN.portal.back - 0.016 }, 0, -1, BOARD.route.width, BOARD.route.height);
  face(IN_VIEW, { x: 0, y: BOARD.inView.y, z: -CABIN.mate.back + 0.016 }, 0, 1, BOARD.inView.width, BOARD.inView.height);
  onFacet(PLAQUE, PLAQUE_FACET, (PLAQUE_FROM + PLAQUE_TO) / 2, BOARD.plaque.y, BOARD.plaque.width, BOARD.plaque.height);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const material = makeTextMaterial(atlas.texture, { transparent: false, decal: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'lander-boards';

  /* What they say. */
  let on = false;
  let from: WorldId = HOME_WORLD;
  let to: WorldId = HOME_WORLD;
  const route: WorldId[] = [];
  /** What the route board prints, in order: indices into `route`, and -1 where worlds are left out. Filled as it is printed. */
  const printed: number[] = [];
  let leg = 0;
  let words = '';
  let inView = '';
  let clock = 0;
  let second = -1;
  let stale = ALL_BOARDS;

  /** A cell wiped, ready to be printed on. */
  const wipe = (cell: number, ctx2d: CanvasRenderingContext2D): { x: number; y: number; w: number; h: number } => {
    const at = boxes[cell];
    ctx2d.beginPath();
    ctx2d.rect(at.x, at.y, at.w, at.h);
    ctx2d.clip();
    ctx2d.fillStyle = PALETTE.uiBg;
    ctx2d.fillRect(at.x, at.y, at.w, at.h);
    ctx2d.textAlign = 'left';
    ctx2d.textBaseline = 'alphabetic';
    return at;
  };
  /** A portrait board: a small label, one large value, a line under it. */
  const tall = (ctx2d: CanvasRenderingContext2D, cell: number, label: string, value: string, fine: string): void => {
    ctx2d.save();
    const at = wipe(cell, ctx2d);
    const pad = at.w * 0.09;
    const room = at.w - 2 * pad;
    ctx2d.fillStyle = PALETTE.accent2;
    ctx2d.fillRect(at.x + pad, at.y + pad, at.w * 0.16, Math.max(3, at.w * 0.02));
    fit(ctx2d, label, 600, FONTS.mono, at.w * 0.085, room);
    ctx2d.fillStyle = PALETTE.uiMuted;
    ctx2d.fillText(label, at.x + pad, at.y + pad + at.w * 0.17);
    fit(ctx2d, value, 700, FONTS.display, at.w * 0.27, room);
    ctx2d.fillStyle = PALETTE.uiInk;
    ctx2d.fillText(value, at.x + pad, at.y + at.h * 0.55);
    if (fine !== '') {
      fit(ctx2d, fine, 500, FONTS.display, at.w * 0.1, room);
      ctx2d.fillStyle = PALETTE.uiMuted;
      ctx2d.fillText(fine, at.x + pad, at.y + at.h * 0.55 + at.w * 0.17);
    }
    ctx2d.restore();
  };
  /** A strip: its label at the left, and where the value begins and how much room it has. */
  const strip = (ctx2d: CanvasRenderingContext2D, cell: number, label: string): { x: number; y: number; room: number; size: number } => {
    const at = wipe(cell, ctx2d);
    const pad = at.h * 0.32;
    fit(ctx2d, label, 600, FONTS.mono, at.h * 0.28, at.w * 0.25);
    ctx2d.fillStyle = PALETTE.accent2;
    ctx2d.fillText(label, at.x + pad, at.y + at.h * 0.63);
    const x = at.x + pad + ctx2d.measureText(label).width + pad;
    return { x, y: at.y + at.h * 0.66, room: at.x + at.w - pad - x, size: at.h * 0.44 };
  };

  return {
    mesh,
    setTrip(trip) {
      if (trip === null) {
        if (on) stale = ALL_BOARDS;
        on = false;
        return;
      }
      if (!on) stale = ALL_BOARDS;
      on = true;
      if (trip.from !== from || trip.to !== to) stale |= 1 << DESTINATION;
      from = trip.from;
      to = trip.to;
      if (trip.words !== words) stale |= 1 << CLOCK;
      words = trip.words;
      if (trip.inView !== inView) stale |= 1 << IN_VIEW;
      inView = trip.inView;
      let same = trip.leg === leg && trip.route.length === route.length;
      for (let i = 0; same && i < route.length; i++) same = trip.route[i] === route[i];
      if (!same) {
        route.length = 0;
        for (const world of trip.route) route.push(world);
        leg = trip.leg;
        stale |= 1 << ROUTE;
      }
      clock = trip.seconds;
    },
    tick(dt) {
      if (on) clock += dt;
    },
    refresh() {
      if (!g) return;
      // The clock is reprinted once a second.
      const now = on && Number.isFinite(clock) ? Math.max(0, Math.floor(clock)) : -1;
      if (now !== second) stale |= 1 << CLOCK;
      if (stale === 0) return;
      if (stale & (1 << DESTINATION)) tall(g, DESTINATION, 'DESTINATION', on ? WORLDS[to].name : BLANK, on ? `From ${WORLDS[from].words.inSentence}` : '');
      if (stale & (1 << CLOCK)) {
        second = now;
        const text = now < 0 ? BLANK : `${String(Math.floor(now / 60)).padStart(2, '0')}:${String(now % 60).padStart(2, '0')}`;
        tall(g, CLOCK, "SHIP'S CLOCK", text, on ? words : '');
      }
      if (stale & (1 << ROUTE)) {
        g.save();
        const at = strip(g, ROUTE, 'ROUTE');
        if (!on || route.length === 0) {
          fit(g, BLANK, 700, FONTS.display, at.size, at.room);
          g.fillStyle = PALETTE.uiInk;
          g.fillText(BLANK, at.x, at.y);
        } else {
          // The worlds in the order they are met, by their short names. `ShipTrip.leg` is the
          // index in `route` of the world next ahead (world/flight/stage.ts `ahead`; 0, the
          // world it stands on, until it is afloat): that one lit, those before it dimmed, as
          // liner/boards.ts reads it.
          const last = route.length - 1;
          const next = Math.min(last, Math.max(0, Math.floor(leg)));
          // A route of ROUTE_WHOLE worlds or fewer is printed whole. Of a longer one, a window:
          // the world before the one ahead, the one ahead, the one after it and the
          // destination, with a mark wherever worlds are left out.
          const whole = route.length <= ROUTE_WHOLE;
          const first = whole ? 0 : Math.max(0, next - 1);
          const until = whole ? last : Math.min(last, next + 1);
          printed.length = 0;
          if (first > 0) printed.push(-1);
          for (let i = first; i <= until; i++) printed.push(i);
          if (until < last - 1) printed.push(-1);
          if (until < last) printed.push(last);
          let line = '';
          for (let n = 0; n < printed.length; n++) line += (n > 0 ? THEN : '') + (printed[n] < 0 ? MORE : WORLDS[route[printed[n]]].words.short);
          fit(g, line, 700, FONTS.display, at.size, at.room);
          let x = at.x;
          for (let n = 0; n < printed.length; n++) {
            if (n > 0) {
              g.fillStyle = PALETTE.uiMuted;
              g.fillText(THEN, x, at.y);
              x += g.measureText(THEN).width;
            }
            const i = printed[n];
            const name = i < 0 ? MORE : WORLDS[route[i]].words.short;
            // What is left out before the window is behind the ship, as the worlds before the one ahead are.
            g.fillStyle = i === next ? PALETTE.accent3 : (i < 0 ? n === 0 : i < next) ? PALETTE.uiMuted : PALETTE.uiInk;
            g.fillText(name, x, at.y);
            x += g.measureText(name).width;
          }
        }
        g.restore();
      }
      if (stale & (1 << IN_VIEW)) {
        g.save();
        const at = strip(g, IN_VIEW, 'IN VIEW');
        const text = on && inView !== '' ? inView : BLANK;
        fit(g, text, 700, FONTS.display, at.size, at.room);
        g.fillStyle = PALETTE.uiInk;
        g.fillText(text, at.x, at.y);
        g.restore();
      }
      stale = 0;
      atlas.texture.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      atlas.dispose();
    },
  };
}

/* ------------------------------------------------------------------ lander */

/** A rover's middle this far from the lander's axis (and no more than a few metres above or below its cabin) sees in: the boards and the crate are drawn. */
const NEAR = 12;
/**
 * How far along the cabin a rover's middle may be with a door shutting behind or ahead of
 * it, metres from the axis: the hatch stands at 3.35 m and the shutter at 2.5 m, and a rover
 * that is askew reaches 1.61 m from its own middle.
 */
const CLEAR = { south: 1.7, north: 0.78 } as const;
/** Half the width of what counts as being on the ramp: out to the guides' mouth. */
const RAMP_REACH = 2.3;

/** Made so far: the first lander's plaque has the plain id, a second one (the review aid's) its own. */
let made = 0;

export function makeLander(ctx: GameContext): Lander {
  configureRocket(ctx);
  const total = ROCKET.stages.length;
  const object = landmark(new THREE.Group());
  object.name = 'lander';

  const sections = ROCKET.stages.map((stage, i) => {
    const section = makeSection(stage.id);
    section.object.position.y = STAGE_BASE[i];
    object.add(section.object);
    return section;
  });
  const bay = sections[0];
  const plume = makePlume(LANDER_NOZZLES);
  plume.mesh.position.y = CABIN.nozzle.y;
  object.add(plume.mesh);

  // It stands on the home world's pad until it is put somewhere else.
  const pad = ROCKET.pads[HOME_WORLD];
  object.position.set(pad.x, 0, pad.z);
  ctx.scene.add(object);
  const solids = makeLanderSolids(ctx);
  solids.moveTo(pad.x, 0, pad.z);

  // What only a rover that is near enough to see in is shown: the printed boards and the crate.
  const aboard = new THREE.Group();
  aboard.name = 'lander-aboard';
  aboard.visible = false;
  object.add(aboard);
  const boards = makeBoards();
  // Printed once now (parked), so that the first rover to come near does not wait for it.
  boards.refresh();
  aboard.add(boards.mesh);
  const loose = makeLoose(ctx, aboard, [{ kind: 'crate', x: CABIN.crate.x, y: LANDER.floor, z: CABIN.crate.z }], {
    // The cabin and the two portals' tunnels: a crate shoved out over a doorway's lip goes back to its place.
    within: (x, y, z) =>
      y > LANDER.floor - 0.6 &&
      y < LANDER.ceiling + 0.4 &&
      (x * x + z * z < (INNER + 0.4) * (INNER + 0.4) || (Math.abs(x) < CABIN.mate.halfWidth && Math.abs(z) < LANDER.portal + 0.3)),
  });

  let stages: number = total;
  let ramp = 0;
  let mate = 0;
  let legs = 1;
  let thrust = 0;
  let vacuum = 0;
  let ground = 0;
  let solid = true;
  let shown = true;
  let rooms = true;
  let parked = true;
  /** What a trip says presses the crate down, m/s²: used while not parked. */
  let weight = 0;
  let compiled: Promise<void> | null = null;
  let warmed = false;

  const rover = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const gravityHere = (): number => Math.abs(ctx.physics.gravityAt(object.position.x, object.position.z));
  const syncLoose = (): void => loose.setEnabled(solid && shown && stages >= 1);

  /** The doorway a point of the lander's own space is in: on the ramp or in its doorway, or in the mating hatch's. */
  const doorway = (x: number, y: number, z: number): 'ramp' | 'mate' | null => {
    if (y < -0.5 || y > LANDER.ceiling + 0.5) return null;
    if (Math.abs(x) < RAMP_REACH && z > CLEAR.south && z < RAMP_FOOT_Z + 0.4) return 'ramp';
    if (Math.abs(x) < CABIN.mate.halfWidth && z < -CLEAR.north && z > -(LANDER.portal + 1.61)) return 'mate';
    return null;
  };
  /** The rover is in that doorway: the door stays where it is. */
  const blocked = (door: 'ramp' | 'mate'): boolean => {
    const r = rover();
    if (!r || r.stowed || !solid || stages < 1) return false;
    return doorway(r.position.x - object.position.x, r.position.y - object.position.y, r.position.z - object.position.z) === door;
  };

  const spot: ShipSpot = { deck: 0, floor: 0, name: 'Cabin', well: false, portal: false, glass: true, view: null };

  /* The plaque's card: offered only to a rover in the cabin, beside the plaque. */
  const plaqueId = made++ === 0 ? 'lander:plaque' : `lander:plaque:${made}`;
  const plaqueSpot = onWall(PLAQUE_FACET, (PLAQUE_FROM + PLAQUE_TO) / 2, 0.9, LANDER.floor);
  const note = arrivalFigure(WORLDS[HOME_WORLD].sound).notes[0];
  const plaqueItem: Interactable = {
    id: plaqueId,
    position: new THREE.Vector3(),
    radius: PLAQUE_REACH,
    prompt: 'Sound a note',
    card: PLAQUE_CARD,
    aboard: true,
    // Nothing to open: one note of the home world's own figure, low.
    onActivate: () => (ctx.audio as AudioSystem | undefined)?.tone(note, { voice: 'pad', volume: 0.3, duration: 2.6 }),
  };
  let listed = false;
  const list = (want: boolean): void => {
    if (want === listed) return;
    listed = want;
    if (want) ctx.interactions.add(plaqueItem);
    else ctx.interactions.remove(plaqueId);
  };

  /* Counts, for the debug object: what is drawn of it right now. */
  const counts = { calls: 0, casters: 0, inside: 0, triangles: 0, solids: 0 };
  const tally = (node: THREE.Object3D, all: boolean): void => {
    if (!all && !node.visible) return;
    const mesh = node as THREE.Mesh & { isInstancedMesh?: boolean; count?: number; isSprite?: boolean };
    if (mesh.isMesh || mesh.isSprite) {
      if (all) {
        counts.inside++;
      } else {
        counts.calls++;
        if (mesh.castShadow) counts.casters++;
        const geometry = mesh.geometry;
        const corners = geometry.index ? geometry.index.count : geometry.getAttribute('position').count;
        counts.triangles += (corners / 3) * (mesh.isInstancedMesh ? (mesh.count ?? 1) : 1);
      }
    }
    for (const child of node.children) tally(child, all);
  };
  const BUILT = { outside: true, inside: true } as const;
  const parts: Record<ShipPart, number> = { ramp: 0, mate: 0, cargo: 0, gangway: 0, legs: 1 };
  const lying = { count: 0, resting: 0 };
  /** One pane as `debug.glass()` gives it: its middle, half its width as a vector along it and half its height as a vector up it, in the lander's own space. */
  const paneOf = (id: LanderPane['id'], bearing: number, cx: number, cy: number, cz: number, ux: number, uz: number, vy: number, vz: number): LanderPane => {
    const at = object.position;
    const corner = (u: number, v: number): Vec3Like => ({ x: at.x + cx + u * ux, y: at.y + cy + v * vy, z: at.z + cz + u * uz + v * vz });
    return { id, bearing, corners: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] };
  };
  const debug: ShipDebug & { glass(): LanderPane[] } = {
    get built() {
      return BUILT;
    },
    get solid() {
      return solid;
    },
    get parked() {
      return parked;
    },
    get parts() {
      parts.ramp = ramp;
      parts.mate = mate;
      parts.legs = legs;
      return parts;
    },
    lifts: null,
    get loose() {
      lying.count = loose.count;
      lying.resting = loose.resting;
      return lying;
    },
    get counts() {
      counts.calls = counts.casters = counts.inside = counts.triangles = 0;
      // What is drawn of it as it stands, then what its cabin adds while a rover is near enough to see in.
      tally(object, false);
      tally(aboard, true);
      counts.triangles = Math.round(counts.triangles);
      counts.solids = solids.active;
      return counts;
    },
    spotOn(deck) {
      const at = object.position;
      // Deck 0: the helm pad, facing the mating hatch. Anything else: half way up the ramp, facing up it.
      if (deck === 0) return { x: at.x + LANDER.helm.x, y: at.y + LANDER.floor, z: at.z + LANDER.helm.z, heading: 0 };
      return { x: at.x, y: at.y + LANDER.floor / 2, z: at.z + (LANDER.portal + RAMP_FOOT_Z) / 2, heading: 0 };
    },
    glass() {
      const { pane } = LANDER;
      const half = (pane.to - pane.from) / 2;
      const middle = (pane.to + pane.from) / 2;
      const sill = LANDER.floor + LANDER.window.sill;
      const head = LANDER.floor + LANDER.window.head;
      // The mating shutter's pane rises with it; the ramp's swings with the ramp about its hinge, half way through its thickness (as `setRamp` and `setDoor` lay them).
      const angle = rampAngle(ramp);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const depth = CABIN.ramp.thickness / 2;
      return [
        paneOf('forward', Math.PI, 0, LANDER.floor + shutterLift(mate) + middle, -CABIN.mate.shutter, SHUTTER_PANE_HALF, 0, half, 0),
        paneOf('aft', 0, 0, LANDER.floor + middle * cos - depth * sin, LANDER.portal + middle * sin + depth * cos, RAMP_PANE_HALF, 0, half * cos, half * sin),
        ...CABIN.windowFacets.map((facet) => {
          const a = facet * STEP;
          return paneOf('side', a, Math.sin(a) * WINDOW_PANE_DEPTH, (sill + head) / 2, Math.cos(a) * WINDOW_PANE_DEPTH, Math.cos(a) * WINDOW_PANE_HALF, -Math.sin(a) * WINDOW_PANE_HALF, (head - sill) / 2, 0);
        }),
      ];
    },
  };

  const lander: Lander = {
    id: 'lander',
    object,
    get body() {
      return solids.body;
    },
    get position() {
      return object.position;
    },
    get stages() {
      return stages;
    },
    setStages(count) {
      const next = Math.min(total, Math.max(0, Math.round(count)));
      if (next === stages) return;
      stages = next;
      sections.forEach((section, i) => {
        section.object.visible = i < stages;
      });
      solids.setStages(stages);
      syncLoose();
    },
    ensure() {
      return (compiled ??= compileAsDrawn(ctx, object));
    },
    finish() {
      // Its rooms are part of its hull, and the whole of it was built when it was made.
    },
    moveTo(x, y, z) {
      const dx = x - object.position.x;
      const dy = y - object.position.y;
      const dz = z - object.position.z;
      if (!Number.isFinite(dx + dy + dz) || (dx === 0 && dy === 0 && dz === 0)) return;
      object.position.set(x, y, z);
      solids.moveTo(x, y, z);
      loose.shift(dx, dy, dz);
    },
    setSolid(on) {
      solid = on;
      solids.setEnabled(on);
      syncLoose();
    },
    setShown(outside, inside) {
      shown = outside;
      rooms = inside;
      object.visible = outside;
      // Hidden, what lies loose is put back on its mark.
      if (!outside) loose.home();
      syncLoose();
    },
    setParked(on) {
      if (on === parked) return;
      parked = on;
      // Until the trip says what the crate weighs, it weighs what it did on the pad.
      if (!on) weight = gravityHere();
    },
    set(part, t) {
      const next = clamp01(t);
      if (part === 'ramp') {
        if (next === ramp || (next < ramp && blocked('ramp'))) return;
        ramp = next;
        bay.setRamp(ramp);
        solids.setRamp(ramp);
      } else if (part === 'mate') {
        if (next === mate || (next < mate && blocked('mate'))) return;
        mate = next;
        bay.setDoor(mate);
        solids.setMate(mate);
      } else if (part === 'legs') {
        if (next === legs) return;
        legs = next;
        // Only the rods move: the legs stay solid, as their sleeves and braces stay drawn (colliders.ts).
        bay.setLegs(legs);
      }
    },
    get(part) {
      return part === 'ramp' ? ramp : part === 'mate' ? mate : part === 'legs' ? legs : 0;
    },
    setThrust(level, vac = vacuum) {
      thrust = clamp01(level);
      vacuum = clamp01(vac);
    },
    setLean(x, z) {
      plume.lean(x, z);
    },
    setGround(y) {
      ground = y;
    },
    setLights(on) {
      for (const section of sections) section.setLights(on);
    },
    setWeight(g) {
      weight = Number.isFinite(g) ? Math.max(0, g) : 0;
    },
    anchor(name, out) {
      const point = ANCHORS[name];
      return out.set(point.x, point.y, point.z).add(object.position);
    },
    locate(point) {
      if (stages < 1 || !solid || !shown) return null;
      const x = point.x - object.position.x;
      const y = point.y - object.position.y;
      const z = point.z - object.position.z;
      // The cabin, and the two portals' tunnels out to their faces: from 0.2 m above the floor,
      // which a rover's middle on that floor always is (0.56 m and more), and one parked on the
      // ground under the hull, 0.86 m up, is not.
      if (y > LANDER.floor + 0.2 && y < LANDER.ceiling + 0.2 && (x * x + z * z < INNER * INNER || (Math.abs(x) < CABIN.mate.halfWidth && Math.abs(z) < LANDER.portal))) {
        spot.deck = 0;
        spot.floor = object.position.y + LANDER.floor;
        spot.name = 'Cabin';
        // In a doorway whose door could still shut through it: one that is shut already is a wall.
        spot.portal = (z > CLEAR.south && ramp > 0) || (z < -CLEAR.north && mate > 0);
        spot.glass = true;
        spot.view = parked ? LANDER.view : LANDER.flightView;
        return spot;
      }
      // The lowered ramp, where its deck is more than half a metre up.
      if (ramp > 0.5 && Math.abs(x) < RAMP_REACH && z >= LANDER.portal && z < RAMP_FOOT_Z) {
        const deck = (LANDER.floor * (RAMP_FOOT_Z - z)) / (RAMP_FOOT_Z - LANDER.portal);
        if (deck > 0.5 && y > deck - 0.2 && y < deck + 2.6) {
          spot.deck = -1;
          spot.floor = object.position.y + deck;
          spot.name = 'Ramp';
          spot.portal = true;
          spot.glass = false;
          spot.view = null;
          return spot;
        }
      }
      return null;
    },
    setTrip(trip) {
      boards.setTrip(trip);
    },
    fixedUpdate(dt) {
      // Parked, the crate weighs what things weigh on the world the lander stands on.
      loose.setWeight(parked ? gravityHere() : weight);
      loose.fixedUpdate(dt);
    },
    update(dt, elapsed) {
      for (let i = 0; i < stages; i++) sections[i].update(dt, elapsed);
      // No cabin, no engines: nothing burns.
      plume.set(stages > 0 ? thrust : 0, vacuum);
      plume.update(elapsed, object.position.y + CABIN.nozzle.y - ground);
      boards.tick(dt);

      // Who can see in, and who is in.
      const r = rover();
      let near = false;
      let inside = false;
      if (r && !r.stowed && shown && rooms && stages >= 1) {
        const dx = r.position.x - object.position.x;
        const dy = r.position.y - object.position.y;
        const dz = r.position.z - object.position.z;
        near = dx * dx + dz * dz < NEAR * NEAR && dy > -3 && dy < LANDER.ceiling + 4;
        if (near) {
          const at = lander.locate(r.position);
          inside = at !== null && at.deck === 0;
        }
      }
      aboard.visible = near;
      if (near) boards.refresh();
      // The plaque's card goes where the lander is, and is offered only from inside the cabin.
      if (inside) plaqueItem.position.set(object.position.x + plaqueSpot.x, object.position.y + LANDER.floor, object.position.z + plaqueSpot.z);
      list(inside);
      loose.update();

      // Once, in the first frame the game draws: every program of it, the hidden ones too, compiled as a frame will draw them.
      if (!warmed) {
        warmed = true;
        compiled = compileAsDrawn(ctx, object);
      }
    },
    dispose() {
      list(false);
      loose.dispose();
      boards.dispose();
      solids.dispose();
      plume.dispose();
      for (const section of sections) section.dispose();
      object.removeFromParent();
      // The module's shared caches (also used by the launch complex's loose sections and its
      // tower, which three simply uploads again should they outlive this).
      disposeSectionGeometry();
      disposeLampPaint();
      disposeGlassPaint();
      disposeHaloTexture();
    },
    debug,
  };
  return lander;
}

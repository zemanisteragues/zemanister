/**
 * HANGAR ROW: the projects.
 *
 * A horseshoe of docks, open to the south, around the Slipway: a ship standing half-built
 * beside its service tower, with the index of the row turning round it as a ring of light. Each
 * project has a bay in its own colour: a dock with a craft in the works, a big screen over the
 * roof, a beacon pad in front (drive onto it for the card and the links) and a loose prop or two.
 *
 * Everything static is sculpted into four shared meshes (painted, self-lit, additive, ground
 * markings) and the screens share atlas textures, so the docks, the slipway and the yards cost
 * the same dozen draw calls however many projects there are. What grows with the row is the
 * kit's part: a beacon pad and a loose prop or two per bay. The work light of each service yard
 * gives way when the rover rams its mast: it is cut out of the shared meshes for as long as it
 * lies broken, and costs nothing extra while it stands.
 *
 * Each of the six original bays offers a local demo. The card keeps its links. This site's bay
 * keeps the quick trip to the workshop on Ceres first and offers the hop simulator alongside.
 * WORKSHOP_CALL points the visitor at the workshop on arrival.
 *
 * Review aid: `?bays=9` previews the row with nine projects (the owner's list repeated or cut
 * short), `?bays=stress` gives the first bay a very long title and every tag, `?bays=9-stress`
 * does both. Nothing is invented: the preview only recombines `ctx.content.projects`.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG, zoneById } from '../../config';
import { tour } from '../../core/tour';
import type { Project } from '../../content';
import { WORKSHOP, WORKSHOP_CALL } from '../../contract/workshop';
import type { BreakableHandle, CardData, GameContext, System } from '../../types';
import { hasProjectDemo } from '../../ui/projectDemos';
import { carveBreakable } from '../breakage';
import { glow, holo, mat } from '../materials';
import {
  createPropSet,
  makeBall,
  makeBarrel,
  makeCanister,
  makeCrate,
  makeDish,
  makeGateway,
  makePylon,
  makeSolarArray,
  makeSupplyPod,
  makeTank,
} from '../props';
import type { BeaconPad, PropSet } from '../props';
import { buildCraft } from './projects/crafts';
import { DOCK, buildDock } from './projects/dock';
import { buildGround } from './projects/ground';
import { layoutRow } from './projects/layout';
import type { BaySlot, RowLayout } from './projects/layout';
import { bayNumber, buildBayScreens } from './projects/panels';
import type { ScreenSpec } from './projects/panels';
import { Sculpt, createStage, drum, placed } from './projects/sculpt';
import { SLIPWAY, buildSlipway, buildTicker, buildWelder, tickerRings } from './projects/slipway';
import { C } from './projects/tones';
import { WORK_LIGHT, YARD, buildFuelFarm, buildPowerYard } from './projects/yards';
import type { WorkLight } from './projects/yards';

const MAX_BAYS = 12;

/** The projects to build bays for: the owner's list, or a recombination of it for `?bays=`. */
function listProjects(ctx: GameContext): Project[] {
  const source = ctx.content.projects.slice(0, MAX_BAYS);
  const preview = ctx.params.get('bays');
  if (!preview || source.length === 0) return source;
  const count = Number.parseInt(preview, 10);
  const list: Project[] = [];
  const wanted = Number.isFinite(count) ? Math.min(MAX_BAYS, Math.max(1, count)) : source.length;
  for (let i = 0; i < wanted; i++) {
    const base = source[i % source.length];
    list.push(i < source.length ? base : { ...base, id: `${base.id}-${Math.floor(i / source.length) + 1}` });
  }
  if (preview.includes('stress')) {
    list[0] = {
      ...list[0],
      title: source.map((project) => project.title).join(' and '),
      kicker: source.map((project) => project.kicker).join(' / '),
      tags: source.flatMap((project) => project.tags),
    };
  }
  return list;
}

function cardFor(project: Project, index: number): CardData {
  return {
    kicker: project.kicker,
    title: project.title,
    body: project.summary,
    facts: [
      { label: 'Timeline', value: project.year },
      { label: 'Bay', value: bayNumber(index) },
    ],
    tags: project.tags,
    links: project.links,
    accent: project.accent,
  };
}

/** Local coordinates of a dock or yard (x across, z along, front is -z) to world. */
function fromDock(slot: { x: number; z: number; heading: number }, x: number, z: number): { x: number; z: number } {
  const cos = Math.cos(slot.heading);
  const sin = Math.sin(slot.heading);
  return { x: slot.x + x * cos + z * sin, z: slot.z - x * sin + z * cos };
}

/**
 * Additive light needs no back-to-front order, but three draws a double-sided transparent mesh
 * twice (back faces, then front) unless told otherwise. The kit's pad gives each instance its
 * own clones of these materials, so switching the second pass off here touches nothing shared;
 * it saves two draw calls per pad.
 */
function singlePass(pad: BeaconPad): void {
  pad.object.traverse((node) => {
    const material = (node as THREE.Mesh).material as THREE.Material | undefined;
    if (material && material.transparent && material.side === THREE.DoubleSide && material.blending === THREE.AdditiveBlending) {
      material.forceSinglePass = true;
    }
  });
}

/** Small props never cast a shadow worth its draw call. */
function noShadow<T extends THREE.Object3D>(object: T): T {
  object.traverse((node) => {
    node.castShadow = false;
  });
  return object;
}

/** One or two loose props in the bay's colour beside its threshold; which ones depends on the bay. */
function spawnBayToys(props: PropSet, slot: BaySlot, layout: RowLayout, index: number, accent: string, detail: number): void {
  const hw = layout.dockWidth / 2;
  // The power cable leaves from the corner nearer the slipway; the toys stand at the other one.
  const cos = Math.cos(slot.heading);
  const sin = Math.sin(slot.heading);
  const side = (layout.slipway.x - slot.x) * cos - (layout.slipway.z - slot.z) * sin >= 0 ? -1 : 1;
  const a = { ...fromDock(slot, side * (hw - 0.45), DOCK.front - 1.05), heading: slot.heading + index * 0.7 };
  const b = { ...fromDock(slot, side * (hw - 1.35), DOCK.front - 0.75), heading: slot.heading - index * 1.1 };
  const pair = detail >= 0.6 && !layout.terrace;
  switch (index % 6) {
    case 0:
      props.spawn(makeBarrel({ color: accent }), a);
      if (pair) props.spawn(noShadow(makeCanister({ color: accent })), b);
      break;
    case 1:
      props.spawn(makeCrate({ size: 'medium', tone: 'hull' }), a);
      if (pair) props.spawn(noShadow(makePylon({ color: accent })), b);
      break;
    case 2:
      props.spawn(makeSupplyPod({ color: accent }), a);
      break;
    case 3:
      props.spawn(noShadow(makeBall({ radius: 0.5, color: accent })), a);
      if (pair) props.spawn(makeCrate({ size: 'small', tone: 'dark' }), b);
      break;
    case 4:
      props.spawn(noShadow(makeCanister({ color: accent })), a);
      if (pair) props.spawn(noShadow(makeCanister({ color: C.hull })), b);
      break;
    default:
      props.spawn(noShadow(makePylon({ color: accent })), a);
      if (pair) props.spawn(makeBarrel({ color: C.hull }), b);
      break;
  }
}

function haloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

export function createProjectsZone(ctx: GameContext): System {
  const zone = zoneById('projects');
  const detail = ctx.quality.settings.detail;
  const still = ctx.reducedMotion;
  const projects = listProjects(ctx);
  const layout = layoutRow(projects.length);
  const ground = ctx.terrain ? ctx.terrain.heightAt(layout.center.x, layout.center.z) : 0;

  const props = createPropSet(ctx, 'zone-projects');
  const stage = createStage();
  const disposables: { dispose(): void }[] = [];
  const colliders: RAPIER.Collider[] = [];

  /* ------------------------------------------------------------------ bays */
  const screens: ScreenSpec[] = [];
  const accents: THREE.Color[] = [];
  const docks: THREE.Matrix4[] = [];
  /** Where the screen sits inside a dock: the same for every bay of the row. */
  const screenInDock = new THREE.Matrix4();
  projects.forEach((project, i) => {
    const slot = layout.slots[i];
    const accent = project.accent || zone.color;
    accents.push(new THREE.Color(accent));
    placed(stage, { p: [slot.x, ground, slot.z], r: [0, slot.heading, 0] }, () => {
      const matrix = buildDock(stage, { width: layout.dockWidth, accent, screenWidth: layout.screenWidth, screenHeight: layout.screenHeight });
      const dock = stage.paint.matrix();
      docks.push(dock);
      if (i === 0) screenInDock.copy(dock).invert().multiply(matrix);
      screens.push({ project, matrix });
      placed(stage, { p: [0, 0.06, 0.45] }, () => {
        const bounds = buildCraft(stage, i, accent);
        drum(stage, [0, bounds.height / 2, 0], bounds.height / 2, bounds.radius);
      });
    });
    spawnBayToys(props, slot, layout, i, accent, detail);
  });

  /* -------------------------------------------------- slipway, ground, gate */
  const rings = tickerRings(projects.length);
  const slip = layout.slipway;
  const beaconAt = new THREE.Vector3();
  placed(stage, { p: [slip.x, ground, slip.z], r: [0, slip.heading, 0] }, () => {
    buildSlipway(stage, projects.length > 0 ? rings : 0, detail);
    stage.paint.point(0, SLIPWAY.beacon, SLIPWAY.tower, beaconAt);
  });
  buildGround(stage, layout, ground, detail);

  props.place(makeGateway({ label: zone.name, sublabel: zone.subtitle, color: zone.color, span: 17.5, height: 8 }), layout.gate);

  // Marker pylons just outside the lights of the main lane: the first things a new arrival can bump.
  const mainLane = layout.lanes.find((lane) => lane.main);
  if (mainLane && detail >= 0.9) {
    for (const along of [13.5, 21.5]) {
      for (const side of [-1, 1]) {
        props.spawn(makePylon(), {
          x: mainLane.x + mainLane.dx * along - mainLane.dz * side * 5.7,
          z: mainLane.z + mainLane.dz * along + mainLane.dx * side * 5.7,
          heading: along * side,
        });
      }
    }
  }

  // Service yards in the southern corners: kit tank and solar array, local pipework around them.
  const fuel = layout.fuelYard;
  const power = layout.powerYard;
  const workLights: { yard: { x: number; z: number; heading: number }; light: WorkLight }[] = [];
  placed(stage, { p: [fuel.x, ground, fuel.z], r: [0, fuel.heading, 0] }, () => workLights.push({ yard: fuel, light: buildFuelFarm(stage) }));
  placed(stage, { p: [power.x, ground, power.z], r: [0, power.heading, 0] }, () => workLights.push({ yard: power, light: buildPowerYard(stage) }));
  props.place(makeTank({ color: zone.color }), { ...fromDock(fuel, YARD.tank[0], YARD.tank[1]), heading: fuel.heading });
  // The array looks at the sun, whichever way the yard itself is turned.
  props.place(makeSolarArray({ panels: 3 }), { ...fromDock(power, YARD.solar[0], YARD.solar[1]), heading: -THREE.MathUtils.degToRad(CONFIG.sky.sunBearing) });
  if (detail >= 0.6) props.spawn(makeBarrel({ color: C.hull }), { ...fromDock(fuel, YARD.barrel[0], YARD.barrel[1]), heading: 0.4 });

  // With an odd number of projects the last slot of the row is a service yard instead of a bay.
  if (layout.spare) {
    const spare = layout.spare;
    props.place(makeTank({ color: zone.color }), { ...fromDock(spare, -1.9, 0.6), heading: spare.heading });
    props.place(makeDish({ diameter: 2.6, color: zone.color }), { ...fromDock(spare, 1.9, 0.2), heading: spare.heading });
  }

  /* ----------------------------------------------------------------- meshes */
  const paintMaterial = mat('#ffffff').clone();
  paintMaterial.vertexColors = true;
  const decalMaterial = paintMaterial.clone();
  // Markings lie a few centimetres over the regolith: keep them from z-fighting far away.
  decalMaterial.polygonOffset = true;
  decalMaterial.polygonOffsetFactor = -2;
  decalMaterial.polygonOffsetUnits = -2;
  const glowMaterial = glow('#ffffff', 1).clone();
  glowMaterial.vertexColors = true;
  const holoMaterial = holo('#ffffff', 1).clone();
  holoMaterial.vertexColors = true;
  holoMaterial.forceSinglePass = true;
  disposables.push(paintMaterial, decalMaterial, glowMaterial, holoMaterial);

  const addMesh = (sculpt: Sculpt, material: THREE.Material, name: string, cast: boolean, receive: boolean): THREE.Mesh | null => {
    if (sculpt.empty) return null;
    const geometry = sculpt.build();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    props.add(mesh);
    disposables.push(geometry);
    return mesh;
  };
  const structures = addMesh(stage.paint, paintMaterial, 'hangar-row', true, true);
  addMesh(stage.decal, decalMaterial, 'hangar-row-markings', false, true);
  const lights = addMesh(stage.glow, glowMaterial, 'hangar-row-lights', false, false);
  addMesh(stage.holo, holoMaterial, 'hangar-row-beams', false, false);

  const bayScreens = buildBayScreens(screens, layout.screenWidth, layout.screenHeight);
  for (const mesh of bayScreens.meshes) props.add(mesh);
  disposables.push(bayScreens);

  /* -------------------------------------------------------------- colliders */
  /** In step with `stage.solids`: the collider made from each (null where a hull could not be built). */
  const solidColliders: (RAPIER.Collider | null)[] = [];
  for (const solid of stage.solids) {
    let collider: RAPIER.Collider | null = null;
    if (solid.kind === 'cylinder') {
      collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(solid.halfHeight, solid.radius), {
        position: { x: solid.x, y: solid.y, z: solid.z },
        friction: 0.8,
      });
    } else {
      const desc = ctx.rapier.ColliderDesc.convexHull(new Float32Array(solid.points));
      if (desc) collider = ctx.physics.addStatic(desc, { friction: 0.8 });
    }
    solidColliders.push(collider);
    if (collider) colliders.push(collider);
  }

  /* ----------------------------------------------------------- work lights */
  // Rammed, a work light snaps off its foot and comes down with arm and lamp, the lamp dark.
  const fragile: { name: string; x: number; z: number; handle: BreakableHandle }[] = [];
  for (const { yard, light } of workLights) {
    const mast = solidColliders[light.solid];
    if (!mast || !structures || !lights) continue;
    const at = fromDock(yard, light.x, light.z);
    const { height: H, foot, top, head, headHalf } = WORK_LIGHT;
    // The box that is cut out stands on the mast and lies along the lamp arm, which leaves the
    // mast at an angle: only that narrow strip, because the yard's other equipment stands
    // within a metre. The mast being its middle also keeps the origin of what falls inside it.
    const armX = light.lean * head[0];
    const armZ = head[2];
    const arm = Math.hypot(armX, armZ);
    const turn = Math.atan2(-armZ, armX);
    const cos = Math.abs(armX) / arm;
    const sin = Math.abs(armZ) / arm;
    const halfAlong = arm + headHalf[0] * cos + headHalf[2] * sin + 0.06;
    const halfAcross = headHalf[0] * sin + headHalf[2] * cos + 0.05;
    const middle = (foot + top + 0.06) / 2;
    const R = ctx.rapier;
    fragile.push({
      name: `work-light-${yard === fuel ? 'fuel' : 'power'}`,
      x: at.x,
      z: at.z,
      handle: carveBreakable(ctx, {
        kind: 'post',
        lit: true,
        meshes: [structures, lights],
        region: { x: at.x, z: at.z, halfX: halfAlong, halfZ: halfAcross, heading: yard.heading + turn, y0: ground - 0.05, y1: ground + top + 0.06 },
        stumpTop: ground + foot,
        colliders: [mast],
        mass: 18,
        // What may be struck is the mast, not the lamp out on its arm.
        radius: 0.3,
        shapes: () => {
          // The mast as a six-sided prism (a true cylinder never stops rolling) and the lamp
          // housing, which lies along the box's own X and is square to the yard, not to the box.
          const points = new Float32Array(36);
          for (let i = 0; i < 12; i++) {
            const a = ((i % 6) + 0.5) * (Math.PI / 3);
            points.set([Math.sin(a) * 0.1, (i < 6 ? foot + 0.06 : H) - middle, Math.cos(a) * 0.1], i * 3);
          }
          const shaft = R.ColliderDesc.convexHull(points) ?? R.ColliderDesc.cuboid(0.1, (H - foot) / 2, 0.1).setTranslation(0, (H + foot) / 2 - middle, 0);
          const housing = R.ColliderDesc.cuboid(headHalf[0], headHalf[1], headHalf[2])
            .setTranslation(arm, head[1] - middle, 0)
            .setRotation({ x: 0, y: Math.sin(-turn / 2), z: 0, w: Math.cos(-turn / 2) });
          return [shaft, housing];
        },
      }),
    });
  }
  // For tests and the console: `scene.getObjectByName('zone-projects').userData.breakables`.
  props.group.userData.breakables = fragile;

  /* ------------------------------------------------- pads and their cards */
  // The bay the rover is parked at answers: a frame of light round its screen and a spotlight
  // on the craft in the dock. One mesh in dock space, moved to whichever bay has the focus.
  const focusSculpt = new Sculpt();
  const fw = layout.screenWidth;
  const fh = layout.screenHeight;
  const framePosition = new THREE.Vector3();
  const frameTurn = new THREE.Quaternion();
  screenInDock.decompose(framePosition, frameTurn, new THREE.Vector3());
  focusSculpt.push({ p: [framePosition.x, framePosition.y, framePosition.z], q: frameTurn });
  focusSculpt.box(fw + 0.62, 0.14, 0.06, '#ffffff', { p: [0, fh / 2 + 0.24, -0.02] });
  focusSculpt.box(fw + 0.62, 0.14, 0.06, '#ffffff', { p: [0, -fh / 2 - 0.24, -0.02] });
  for (const side of [-1, 1]) focusSculpt.box(0.14, fh + 0.34, 0.06, '#ffffff', { p: [side * (fw / 2 + 0.24), 0, -0.02] });
  focusSculpt.pop();
  const cone = focusSculpt.mark();
  focusSculpt.cyl(0.45, Math.min(2.5, layout.dockWidth / 2 - 0.7), DOCK.wall - 0.12, 20, '#ffffff', { p: [0, (DOCK.wall - 0.12) / 2 + 0.06, 0.45] }, true);
  focusSculpt.fade((_x, y) => 0.04 + 0.24 * (y / DOCK.wall) ** 2, cone);
  const focusGeometry = focusSculpt.build();
  const focusMaterial = holo('#ffffff', 1).clone();
  focusMaterial.vertexColors = true;
  focusMaterial.forceSinglePass = true;
  focusMaterial.color.setScalar(0);
  const focusFrame = new THREE.Mesh(focusGeometry, focusMaterial);
  focusFrame.name = 'bay-focus';
  focusFrame.matrixAutoUpdate = false;
  focusFrame.visible = false;
  props.add(focusFrame);
  disposables.push(focusGeometry, focusMaterial);
  let focusBay = -1;
  let focusLevel = 0;
  let focusTarget = 0;

  /** This very site's bay has no page to open: it offers the trip to the place that shows how the site is built. The prompt says it is a trip; this says so if it cannot be taken. */
  const toWorkshop = (): void => {
    WORKSHOP_CALL.due = true;
    ctx.events.emit('ui:travel', { id: WORKSHOP.zone });
    // The UI refuses a trip without a word (photo mode, a transit, a ship's trip), but for a running Grand Tour, which it speaks for. One to another world that it takes has set `state.transit` by now.
    if (ctx.state.transit) return;
    WORKSHOP_CALL.due = false;
    // A Grand Tour's clock runs: the interface has said why itself.
    if (tour.running) return;
    ctx.audio?.play('buzzer');
    ctx.events.emit('ui:notice', { text: 'Not now.' });
  };
  // A trip whose load failed leaves no call standing.
  const offTransit = ctx.events.on('ui:transit', ({ active, arrived }) => {
    if (!active && !arrived) WORKSHOP_CALL.due = false;
  });

  projects.forEach((project, i) => {
    const slot = layout.slots[i];
    const accent = project.accent || zone.color;
    const primary = project.links[0];
    const workshop = project.id === WORKSHOP.project && !primary;
    const demo = hasProjectDemo(project.id) ? () => ctx.events.emit('ui:tool', { id: 'demos', detail: project.id }) : undefined;
    const pad = props.beacon(
      {
        id: `projects-${project.id}`,
        position: new THREE.Vector3(slot.padX, ground, slot.padZ),
        radius: layout.padReach,
        prompt: workshop ? 'Quick trip: the Workshop on Ceres' : demo ? 'Try demo' : primary ? 'Open project' : 'Read the full story',
        card: cardFor(project, i),
        href: demo ? undefined : primary?.href,
        onActivate: workshop ? toWorkshop : demo ?? (primary ? undefined : () => ctx.events.emit('ui:page')),
        secondary: workshop && demo ? { label: 'Try demo', activate: demo } :
          demo && !primary ? { label: 'Read the full story', activate: () => ctx.events.emit('ui:page') } : undefined,
        onFocus: () => {
          focusBay = i;
          focusTarget = 1;
          focusFrame.matrix.copy(docks[i]);
          focusFrame.matrixWorldNeedsUpdate = true;
        },
        onBlur: () => {
          if (focusBay === i) focusTarget = 0;
        },
      },
      { radius: layout.padRadius, color: accent, marker: false },
    );
    singlePass(pad);
  });

  /* ------------------------------------------------------- index and lights */
  const ticker = projects.length > 0 ? buildTicker(projects, still, detail) : null;
  if (ticker) {
    ticker.object.position.set(slip.x, ground, slip.z);
    ticker.object.rotation.y = slip.heading;
    props.add(ticker.object);
    disposables.push(ticker);
  }

  const halo = haloTexture();
  const beaconMaterial = new THREE.SpriteMaterial({
    map: halo,
    color: zone.color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const beacon = new THREE.Sprite(beaconMaterial);
  beacon.position.copy(beaconAt);
  beacon.scale.setScalar(3);
  const sparkMaterial = beaconMaterial.clone();
  sparkMaterial.color.set(C.yellow).multiplyScalar(1.6);
  const spark = new THREE.Sprite(sparkMaterial);
  spark.scale.setScalar(1.1);
  props.add(beacon);
  props.add(spark);
  disposables.push(halo, beaconMaterial, sparkMaterial);

  // The welder drone on the open nose cone, and the spark at the tip of its torch.
  const welderGeometry = buildWelder();
  const welder = new THREE.Mesh(welderGeometry, paintMaterial);
  welder.name = 'slipway-welder';
  props.add(welder);
  disposables.push(welderGeometry);
  const slipCos = Math.cos(slip.heading);
  const slipSin = Math.sin(slip.heading);
  const { y: beatY, radius: beatRadius, reach: torch, arc: beatArc, sweep: beatSweep } = SLIPWAY.welder;
  const placeWelder = (angle: number, height: number): void => {
    // Slipway-local polar position about the ship's axis, carried into the world.
    const lx = Math.sin(angle);
    const lz = Math.cos(angle);
    const wx = lx * slipCos + lz * slipSin;
    const wz = -lx * slipSin + lz * slipCos;
    welder.position.set(slip.x + wx * beatRadius, ground + height, slip.z + wz * beatRadius);
    // Torch (-Z) towards the axis.
    welder.rotation.y = Math.atan2(wx, wz);
    spark.position.set(slip.x + wx * (beatRadius - torch), ground + height - 0.24, slip.z + wz * (beatRadius - torch));
  };
  placeWelder(beatArc, beatY);

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      ticker?.update(dt, ctx.camera.position);

      // Beacon: a slow breath. Welder: bursts of flicker with pauses between them.
      const breath = still ? 0.55 : 0.5 + 0.5 * Math.sin(elapsed * 1.5);
      beacon.scale.setScalar(2.6 + 1.6 * breath);
      beaconMaterial.opacity = 0.4 + 0.45 * breath;
      if (still) {
        sparkMaterial.opacity = 0.5;
      } else {
        placeWelder(beatArc + beatSweep * Math.sin(elapsed * 0.19), beatY + 0.4 * Math.sin(elapsed * 0.33));
        const burst = elapsed % 4.6 < 2.7 ? 1 : 0;
        const flicker = 0.55 + 0.45 * Math.sin(elapsed * 61) * Math.sin(elapsed * 37.3);
        sparkMaterial.opacity = burst * flicker;
        spark.scale.setScalar(0.8 + 0.9 * burst * flicker);
      }

      focusLevel += (focusTarget - focusLevel) * (1 - Math.exp(-dt * 8));
      if (focusLevel > 0.01 && focusBay >= 0) {
        focusFrame.visible = true;
        const shimmer = still ? 1 : 0.85 + 0.15 * Math.sin(elapsed * 3.2);
        focusMaterial.color.copy(accents[focusBay]).multiplyScalar(0.75 * focusLevel * shimmer);
      } else {
        focusFrame.visible = false;
      }
    },
    dispose() {
      offTransit();
      // First, while the colliders and the meshes still exist: what lies broken is put back.
      for (const { handle } of fragile) handle.remove();
      fragile.length = 0;
      delete props.group.userData.breakables;
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      props.dispose();
      for (const item of disposables) item.dispose();
      disposables.length = 0;
    },
  };
}

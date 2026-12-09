/**
 * COMMS ARRAY — the contact zone: the outpost's link home.
 *
 * A bank of transmitter stations curves round the arriving visitor, one per contact entry, each
 * a console under a screen (a plain glyph, the label, the handle) with its own dish. Behind them
 * stands the mast, the zone's landmark: a lattice tower carrying three glowing hoops that widen
 * towards the top, flanked by two big dishes that track the home planet.
 *
 * Parking at a station opens its channel, and the place answers: the station's dish swings round
 * to the planet and a beam leaves it, pulses run down its cable to the mast and up the mast's
 * ladder of lights, the hoops flash and rings of signal spread out. See contact/signal.ts.
 *
 * The whole place is a few merged and instanced meshes hanging off one root group whose frame
 * is described in contact/layout.ts; the kit supplies the beacon pads, the loose equipment and
 * the solar array.
 */
import * as THREE from 'three';
import { PALETTE, zoneById } from '../../config';
import type { ContactLink } from '../../content';
import { holo } from '../materials';
import { createPropSet, makeBarrel, makeCanister, makeCrate, makeSolarArray, type PropMeta } from '../props';
import { PLANET_DIRECTION, SUN_DIRECTION } from '../sky/shared';
import { makeLabel } from '../text';
import type { CardData, GameContext, System } from '../../types';
import {
  NAME_SLAB,
  POST_TOP,
  SCREEN_PROUD,
  buildBigDish,
  buildCables,
  buildGroundMarks,
  buildHut,
  buildLamp,
  buildMast,
  buildNameSlab,
  buildPools,
  buildPost,
  buildSignalBars,
  buildStation,
  createBuild,
  signCentre,
} from './contact/build';
import { planLayout } from './contact/layout';
import { fromFrame, lightMaterial, paintMaterial } from './contact/sculpt';
import { createSignal, singlePass, type SignalState } from './contact/signal';
import { glyphFor, makeNameBoard, makeStationSigns, type StationSign } from './contact/signs';

const ZONE_ID = 'contact';
/** The bank is laid out for this many stations at most; entries beyond that are left to the plain page view. */
const MAX_STATIONS = 8;
/** The floating greeting shows while the rover is within this distance of the spawn point (its beacon is 8.7 m in). */
const GREETING_REACH = 10.4;
/** Height of the greeting's lower edge (it bobs a few centimetres either way). */
const GREETING_CLEARANCE = 3.3;

function opensIn(href: string): { where: string; verb: string } {
  if (/^mailto:/i.test(href)) return { where: 'In your mail app', verb: 'Write' };
  if (/^tel:/i.test(href)) return { where: 'In your phone app', verb: 'Call' };
  return { where: 'In a new tab', verb: 'Open' };
}

/** What the interact key will do with a link, as a short verb phrase. */
function promptFor(link: ContactLink): string {
  if (/^mailto:/i.test(link.href)) return 'Write an email';
  if (/^tel:/i.test(link.href)) return 'Make a call';
  return `Open ${link.label}`;
}

export function createContactZone(ctx: GameContext): System {
  const zone = zoneById(ZONE_ID);
  const accent = zone.color;
  const links = ctx.content.contact.slice(0, MAX_STATIONS);
  const owner = ctx.content.owner;
  const detail = ctx.quality.settings.detail;
  const layout = planLayout(zone, links.length);
  const props = createPropSet(ctx, `zone-${ZONE_ID}`);

  /* ------------------------------------------------------------ hardware */

  const build = createBuild(detail);
  buildMast(build, layout);
  for (const station of layout.stations) buildStation(build, layout, station);
  for (const post of layout.posts) buildPost(build, layout, post, layout.lampPosts.includes(post));
  for (const [x, z] of layout.bigDishes) buildBigDish(build, x, z);
  buildHut(build, layout.hut);
  for (const post of layout.lampPosts) {
    const [x, z] = fromFrame(post, 0, -0.3);
    buildLamp(build, x, z, POST_TOP, 4.6);
  }
  buildNameSlab(build, layout.nameSlab);
  buildSignalBars(build, layout.signalBars);
  buildCables(build, layout);
  buildGroundMarks(build, layout);

  const root = new THREE.Group();
  root.name = 'comms-array';
  const owned: { dispose(): void }[] = [];

  const paint = paintMaterial();
  const lamps = lightMaterial();
  const structureGeometry = build.structure.build();
  const groundGeometry = build.ground.build();
  const glowGeometry = build.glow.build();
  const structure = new THREE.Mesh(structureGeometry, paint);
  structure.name = 'structures';
  structure.castShadow = true;
  structure.receiveShadow = true;
  const ground = new THREE.Mesh(groundGeometry, paint);
  ground.name = 'ground-marks';
  ground.receiveShadow = true;
  const glowMesh = new THREE.Mesh(glowGeometry, lamps);
  glowMesh.name = 'lamps';
  root.add(structure, ground, glowMesh);
  owned.push(paint, lamps, structureGeometry, groundGeometry, glowGeometry);

  if (build.lod > 0) {
    const poolGeometry = buildPools(build.lamps, 2.8).build();
    const poolMaterial = singlePass(holo(PALETTE.accent3, 0.26).clone());
    poolMaterial.vertexColors = true;
    // The pools lie on the ground: keep them from z-fighting with it.
    poolMaterial.polygonOffset = true;
    poolMaterial.polygonOffsetFactor = -2;
    poolMaterial.polygonOffsetUnits = -2;
    const pools = new THREE.Mesh(poolGeometry, poolMaterial);
    pools.name = 'lamp-pools';
    root.add(pools);
    owned.push(poolGeometry, poolMaterial);
  }

  /* --------------------------------------------------------------- signs */

  const resolution = build.lod === 0 ? 512 : links.length > 4 ? 768 : 1024;
  const pad = (n: number): string => String(n).padStart(2, '0');
  const signs = makeStationSigns(
    links.map(
      (link, i): StationSign => ({
        glyph: glyphFor(link.icon),
        label: link.label,
        handle: link.handle,
        kicker: `CH ${pad(i + 1)}`,
        action: `${opensIn(link.href).verb} ↗`,
      }),
    ),
    layout.signWidth,
    layout.signHeight,
    accent,
    resolution,
  );
  signs.forEach((sign, i) => {
    const frame = layout.stations[i].frame;
    const [x, z] = fromFrame(frame, 0, -SCREEN_PROUD);
    sign.mesh.position.set(x, signCentre(layout), z);
    sign.mesh.rotation.y = frame.heading;
    root.add(sign.mesh);
    owned.push(sign);
  });

  const board = makeNameBoard(zone.name, zone.subtitle, NAME_SLAB.faceWidth, NAME_SLAB.faceHeight, NAME_SLAB.depth + 0.06, accent, build.lod === 0 ? 512 : 1024);
  board.mesh.position.set(layout.nameSlab.x, NAME_SLAB.centre, layout.nameSlab.z);
  board.mesh.rotation.y = layout.nameSlab.heading;
  root.add(board.mesh);
  owned.push(board);

  // A greeting hanging over the first beacon the visitor meets, high enough to drive under.
  // Only where the bank leaves the axis open: with a station dead ahead it would hang across
  // that station's screen.
  const hello = layout.aisle ? makeLabel('SAY HELLO', { height: 0.5, weight: 700, letterSpacing: 0.12, plate: true, doubleSided: true, fontSize: 96 }) : null;
  const helloHeight = hello ? GREETING_CLEARANCE + hello.height / 2 : 0;
  if (hello) {
    hello.object.position.set(layout.hello[0], helloHeight, layout.hello[1]);
    hello.object.rotation.y = Math.PI;
    root.add(hello.object);
    owned.push(hello);
  }

  /* ------------------------------------------------------- moving parts */

  // The zone frame is the world turned about Y, so directions convert with the opposite turn.
  const planet = PLANET_DIRECTION.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -layout.heading);
  const signal = createSignal(build, layout, { planet, paint, reducedMotion: ctx.reducedMotion });
  root.add(signal.object);
  owned.push(signal);

  const state: SignalState = { focused: -1, hello: false, inZone: false };
  const signLevel = new Float32Array(Math.max(1, signs.length)).fill(-1);
  const toLocal = new THREE.Matrix4();
  const roverLocal = new THREE.Vector3();
  let helloLevel = 0;
  let helloShown = 1;
  /** The diamond the kit floats over the hello pad. */
  let helloMarker: THREE.Object3D | undefined;

  function animate(dt: number, elapsed: number): void {
    state.inZone = ctx.state.zone === zone.id;
    signal.update(dt, elapsed, state);
    // The screen of an open channel burns a little brighter than the rest.
    for (let i = 0; i < signs.length; i++) {
      const level = signal.levels[i];
      if (Math.abs(level - signLevel[i]) < 0.004) continue;
      signLevel[i] = level;
      signs[i].material.color.setScalar(0.94 + 0.36 * level);
    }
    // The hello beacon's floating signs are for the way in. Past the beacon the chase camera
    // hangs about where they float, so they fold away rather than fill the view of whoever
    // is parked at a station.
    let greeting = 1;
    if (ctx.rover && state.inZone) {
      roverLocal.copy(ctx.rover.position).applyMatrix4(toLocal);
      const fromSpawn = Math.hypot(roverLocal.x, roverLocal.z - layout.spawnZ);
      greeting = state.focused < 0 && fromSpawn < GREETING_REACH ? 1 : 0;
    }
    helloShown += (greeting - helloShown) * (1 - Math.exp(-dt * 9));
    helloLevel += ((state.hello ? 1 : 0) - helloLevel) * (1 - Math.exp(-dt * 6));
    const shown = helloShown > 0.02;
    if (helloMarker) {
      helloMarker.visible = shown;
      helloMarker.scale.setScalar(helloShown);
    }
    if (hello) {
      hello.object.visible = shown;
      if (shown) {
        const size = 1 + 0.14 * helloLevel;
        hello.object.position.y = helloHeight + (ctx.reducedMotion ? 0 : Math.sin(elapsed * 1.3) * 0.07);
        hello.object.scale.set(size, size * helloShown, size);
      }
    }
  }

  root.userData.prop = { kind: 'comms-array', colliders: build.solids.specs, owned } satisfies PropMeta;
  props.place({ object: root, update: animate }, { x: zone.center[0], z: zone.center[1], heading: layout.heading });

  /* ------------------------------------------------- kit props, in the world */

  root.updateWorldMatrix(true, false);
  toLocal.copy(root.matrixWorld).invert();
  const toWorld = (x: number, z: number): THREE.Vector3 => new THREE.Vector3(x, 0, z).applyMatrix4(root.matrixWorld);
  const at = (x: number, z: number, heading = 0, y = 0): { x: number; z: number; heading: number; y: number } => {
    const p = toWorld(x, z);
    return { x: p.x, z: p.z, heading: layout.heading + heading, y };
  };

  // Power for the array: panels turned square to the sun.
  const solar = toWorld(layout.solar[0], layout.solar[1]);
  props.place(makeSolarArray({ panels: 3 }), { x: solar.x, z: solar.z, heading: Math.atan2(-SUN_DIRECTION.x, -SUN_DIRECTION.z) });

  // Loose equipment: spares by the hut, gas by the solar array, a drum by the left-hand dish.
  props.spawn(makeCrate({ size: 'large' }), at(11.6, -13.1, 0.25));
  props.spawn(makeCrate({ size: 'medium', tone: 'orange' }), at(12.9, -11.9, -0.3));
  props.spawn(makeCanister(), at(-4.6, -15.7, 0.4));
  props.spawn(makeBarrel(), at(-10.3, -6.7, 1.1));
  if (build.lod > 0) {
    props.spawn(makeCrate({ size: 'small', tone: 'teal' }), at(11.6, -13.1, 0.7, 1.42));
    props.spawn(makeCanister({ color: PALETTE.accent3 }), at(-5.4, -16.3, 1.8));
  }

  /* -------------------------------------------------------- interactables */

  /**
   * A kit beacon pad wired to an interactable. The pad's light column and ripple are its own
   * double-sided additive materials, each drawn twice by default; with up to nine pads here
   * that is worth halving (see `singlePass`).
   */
  const beacon: typeof props.beacon = (item, opts) => {
    const pad = props.beacon(item, opts);
    pad.object.traverse((node) => {
      const material = (node as THREE.Mesh).material;
      if (material instanceof THREE.Material && material.blending === THREE.AdditiveBlending) singlePass(material);
    });
    return pad;
  };

  const seen = new Set<string>();
  links.forEach((link, i) => {
    const station = layout.stations[i];
    let id = `${ZONE_ID}-${link.id}`;
    if (seen.has(id)) id = `${id}-${i + 1}`;
    seen.add(id);
    const { where, verb } = opensIn(link.href);
    const card: CardData = {
      kicker: `${zone.subtitle} · channel ${pad(i + 1)}`,
      title: link.label,
      body: link.handle,
      facts: [{ label: 'Opens', value: where }],
      links: [{ label: verb, href: link.href }],
      accent,
    };
    beacon(
      {
        id,
        position: toWorld(station.pad[0], station.pad[1]),
        radius: layout.focusRadius,
        prompt: promptFor(link),
        card,
        href: link.href,
        onFocus: () => {
          state.focused = i;
        },
        onBlur: () => {
          if (state.focused === i) state.focused = -1;
        },
      },
      { radius: layout.padRadius, color: accent, marker: false },
    );
  });

  const first = links[0];
  const helloPad = beacon(
    {
      id: `${ZONE_ID}-hello`,
      position: toWorld(layout.hello[0], layout.hello[1]),
      radius: 3,
      prompt: first ? promptFor(first) : 'Say hello',
      card: {
        kicker: zone.name,
        title: 'Say hello',
        body: first
          ? `Open a channel to ${owner.name}: pull up at a station ahead, or start right here.`
          : `This is where to reach ${owner.name}.`,
        facts: [
          { label: 'Status', value: owner.status },
          { label: 'Based', value: owner.location },
        ],
        links: links.slice(0, 4).map((link) => ({ label: link.label, href: link.href })),
        accent: PALETTE.accent2,
      },
      href: first?.href,
      onFocus: () => {
        state.hello = true;
      },
      onBlur: () => {
        state.hello = false;
      },
    },
    { radius: 1.6, color: PALETTE.accent2 },
  );
  // The pad itself is a group of flat parts; the one mesh directly under its root is the marker.
  helloMarker = helloPad.object.children.find((child) => (child as THREE.Mesh).isMesh);

  return {
    update: (dt, elapsed) => props.update(dt, elapsed),
    dispose: () => props.dispose(),
  };
}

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
 * the solar array. The lanterns on the joint posts and on the mast plinth are the one thing
 * here that breaks: a rover that reaches one (off a hop, or by ramming what it stands on flat
 * out) knocks it off, and it is cut out of the merged meshes for as long as it lies broken.
 *
 * DRAW CALLS. The view from this place's spawn is where the Moon draws most, and it stood
 * within three calls of the budget scripts/perf.mjs holds it to. So what the kit stands here
 * is drawn with the place, not beside it. The stations' pads are one row (`PropSet.beacons`:
 * rings, columns and ripples instanced, three calls for any number of stations where a pad
 * apiece is four each). What stands still of the kit's props is poured into the place's own
 * three merged meshes before they are built (`absorb` in contact/build.ts): the plates of
 * every pad, and the solar array with its lamp. The greeting is read from both sides as one
 * mesh, not two. Left as they are: the six loose props (each a body of its own), the dishes
 * and the lights (instanced already), the hello pad's ring, column, ripple and marker (they
 * pulse; the marker is shown and hidden by itself), and the screens (a texture each). On the
 * high tier that is 28 calls in the main pass and 9 more in the shadow pass with the whole
 * place in view and no channel open, where it was 45 and 10. Reckoned, not driven.
 *
 * DEBUG. `__zemanister.systems['zone:contact'].debug.draws`: what the place hands the renderer
 * as it stands, counted when read: `main`, the draw calls of the main pass, and `casters`,
 * those of them the shadow pass draws again.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE, zoneById } from '../../config';
import type { ContactLink } from '../../content';
import { carveBreakable } from '../breakage';
import { holo } from '../materials';
import { createPropSet, makeBarrel, makeCanister, makeCrate, makeSolarArray, type PropMeta } from '../props';
import { PLANET_DIRECTION, SUN_DIRECTION } from '../sky/shared';
import { makeLabel } from '../text';
import type { BreakableHandle, CardData, GameContext, Interactable, System } from '../../types';
import {
  LANTERN,
  NAME_SLAB,
  POST_TOP,
  SCREEN_PROUD,
  absorb,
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
  shadePools,
  signCentre,
} from './contact/build';
import { planLayout } from './contact/layout';
import { fromFrame, lightMaterial, paintMaterial } from './contact/sculpt';
import { createSignal, singlePass, type SignalState } from './contact/signal';
import { faceBothWays, glyphFor, makeNameBoard, makeStationSigns, type StationSign } from './contact/signs';

const ZONE_ID = 'contact';
/** The bank is laid out for this many stations at most; entries beyond that are left to the plain page view. */
const MAX_STATIONS = 8;
/** The floating greeting shows while the rover is within this distance of the spawn point (its beacon is 8.7 m in). */
const GREETING_REACH = 10.4;
/** Height of the greeting's lower edge (it bobs a few centimetres either way). */
const GREETING_CLEARANCE = 3.3;
/** Radius of the pool of light under a lantern. */
const POOL_RADIUS = 2.8;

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

export function createContactZone(ctx: GameContext): System & { readonly debug: { readonly draws: { main: number; casters: number } } } {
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

  // The three merged meshes these draw are made further down ("merged meshes"), once the kit
  // props that stand in the array have given them their still parts.
  const paint = paintMaterial();
  const lamps = lightMaterial();
  owned.push(paint, lamps);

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
  const hello = layout.aisle ? makeLabel('SAY HELLO', { height: 0.5, weight: 700, letterSpacing: 0.12, plate: true, fontSize: 96 }) : null;
  const helloHeight = hello ? GREETING_CLEARANCE + hello.height / 2 : 0;
  if (hello) {
    // Read from behind as well, on the way out: both faces in the one mesh, where the kit's
    // two-sided label is two meshes.
    faceBothWays(hello.object.geometry);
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

  // Power for the array: panels turned square to the sun. It stands still and does not break,
  // so its frame and panels join the structures and its lamp the lamps; its colliders stay
  // the kit's.
  const solar = toWorld(layout.solar[0], layout.solar[1]);
  absorb(build, props.place(makeSolarArray({ panels: 3 }), { x: solar.x, z: solar.z, heading: Math.atan2(-SUN_DIRECTION.x, -SUN_DIRECTION.z) }), toLocal);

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

  // The stations' pads are one row: a kit pad apiece is four draw calls (plate, ring, column,
  // ripple), a row of any length is three once its plates lie in the ground markings. Each
  // pad of the row looks and moves like a pad of its own without a marker.
  const seen = new Set<string>();
  const channels = links.map((link, i): Interactable => {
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
    return {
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
    };
  });
  if (channels.length > 0) absorb(build, props.beacons(channels, { radius: layout.padRadius, color: accent }).object, toLocal);

  // The hello pad is a pad of its own: another size, another colour, and a marker that this
  // place shows and hides. Only its plate joins the ground markings.
  const first = links[0];
  const helloPad = props.beacon(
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
  absorb(build, helloPad.object, toLocal);

  /* --------------------------------------------------------- merged meshes */

  // Built last of the hardware: by now the solar array and the plate of every pad are in.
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
  owned.push(structureGeometry, groundGeometry, glowGeometry);

  let poolGeometry: THREE.BufferGeometry | null = null;
  if (build.lod > 0) {
    poolGeometry = buildPools(build.lamps, POOL_RADIUS).build();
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

  /* ------------------------------------------------------------ lanterns */

  // One collider per lantern, in the world, so that each can be knocked off by itself: the
  // post and the head fall as one with the lamp dark, the little plinth stays on what the
  // lantern stood on, and its halo and its pool of light go out with it.
  const lanternColliders: RAPIER.Collider[] = [];
  const fragile: { name: string; x: number; z: number; handle: BreakableHandle }[] = [];
  const lampOut = build.lamps.map(() => false);
  /** The pools as built, with every lantern lit: written back as they were once none is out. */
  const poolColour = poolGeometry ? (poolGeometry.getAttribute('color') as THREE.BufferAttribute) : null;
  const poolWhole = poolColour ? (poolColour.array as Float32Array).slice() : null;
  const setLantern = (index: number, lit: boolean): void => {
    lampOut[index] = !lit;
    signal.setLampLit(index, lit);
    if (!poolGeometry || !poolColour || !poolWhole) return;
    if (lampOut.some((out) => out)) {
      shadePools(poolGeometry, build.lamps, POOL_RADIUS, lampOut);
    } else {
      (poolColour.array as Float32Array).set(poolWhole);
      poolColour.needsUpdate = true;
    }
  };
  const R = ctx.rapier;
  build.lamps.forEach((lamp, index) => {
    const foot = toWorld(lamp.x, lamp.z);
    const { foot: base, top } = lamp;
    const collider = ctx.physics.addStatic(R.ColliderDesc.cylinder((top - base) / 2, LANTERN.radius), {
      position: { x: foot.x, y: foot.y + (top + base) / 2, z: foot.z },
      friction: 0.8,
    });
    lanternColliders.push(collider);
    const cut = base + LANTERN.plinth;
    const middle = (cut + top + LANTERN.finial) / 2;
    /** An upright many-sided prism: a true cylinder on its side never quite stops rolling. */
    const prism = (radius: number, y0: number, y1: number, sides: number): RAPIER.ColliderDesc => {
      const points = new Float32Array(sides * 6);
      for (let i = 0; i < sides * 2; i++) {
        const a = ((i % sides) + 0.5) * ((Math.PI * 2) / sides);
        points.set([Math.sin(a) * radius, (i < sides ? y0 : y1) - middle, Math.cos(a) * radius], i * 3);
      }
      return R.ColliderDesc.convexHull(points) ?? R.ColliderDesc.cuboid(radius, (y1 - y0) / 2, radius).setTranslation(0, (y0 + y1) / 2 - middle, 0);
    };
    fragile.push({
      name: base > 1 ? 'post-lantern' : 'plinth-lantern',
      x: foot.x,
      z: foot.z,
      handle: carveBreakable(ctx, {
        kind: 'post',
        lit: true,
        meshes: [structure, glowMesh],
        // Just wide enough for the hood (an octagon 0.4 m across the flats, square to the
        // zone's frame), and only from the lantern's own foot up: what it stands on stays.
        region: { x: foot.x, z: foot.z, halfX: 0.41, halfZ: 0.41, heading: layout.heading, y0: foot.y + base - 0.02, y1: foot.y + top + LANTERN.finial },
        stumpTop: foot.y + cut,
        colliders: [collider],
        mass: 12,
        // The shaft, and the hood that keeps the fallen head off the ground.
        shapes: () => [prism(0.09, cut + 0.06, top - 0.45, 6), prism(0.4, top - 0.42, top + 0.06, 8)],
        onBreak: () => setLantern(index, false),
        onRestore: () => setLantern(index, true),
      }),
    });
  });
  // For tests and the console: `scene.getObjectByName('zone-contact').userData.breakables`.
  props.group.userData.breakables = fragile;

  /* ---------------------------------------------------------------- debug */

  const draws = { main: 0, casters: 0 };
  /** Count what the place hands the renderer as it stands (see DEBUG in the header). On request only, never in a frame. */
  const census = (): { main: number; casters: number } => {
    draws.main = draws.casters = 0;
    props.group.traverseVisible((node) => {
      const drawn = (node as THREE.Mesh).isMesh || (node as THREE.Points).isPoints || (node as THREE.Sprite).isSprite;
      // What the far-cull has left out (a layer mask of nothing) and an empty batch are not drawn.
      if (!drawn || !node.layers.test(ctx.camera.layers) || (node as THREE.InstancedMesh).count === 0) return;
      draws.main++;
      if (node.castShadow && ctx.quality.settings.shadows) draws.casters++;
    });
    return draws;
  };

  return {
    debug: {
      get draws() {
        return census();
      },
    },
    update: (dt, elapsed) => props.update(dt, elapsed),
    dispose() {
      // First, while the colliders and the meshes still exist: what lies broken is put back.
      for (const { handle } of fragile) handle.remove();
      fragile.length = 0;
      delete props.group.userData.breakables;
      for (const collider of lanternColliders) ctx.physics.removeStatic(collider);
      lanternColliders.length = 0;
      props.dispose();
    },
  };
}

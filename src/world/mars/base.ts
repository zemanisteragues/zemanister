/**
 * TOUCHDOWN BASE: the port on Mars, and the hub of what there is to do there.
 *
 * A small camp pitched round the Mars ship's pad. Its lift comes down on the south side, onto a
 * lane that runs to the spawn; west of the lane stands the arrivals board (welcome on the face the
 * lift sees, the records of Mars on the face the spawn sees), and where the lane ends there is
 * a flag to plant and a kiosk to send a postcard from. The camp fills the wedges between the
 * roads: the habitat, its airlock and the greenhouse to the south-west, the fuel farm and the
 * comms mast to the north-west, the cargo yard to the north-east, the solar field to the east.
 * Each road out has a sign and pennants in the colour of the place it leads to. Outside the
 * disc, to the north-east, stands the colony row: a place of its own (./colony.ts).
 *
 * Everything that is not a loose toy is merged into a few meshes (see ./base/site.ts), and the
 * street furniture is cut out of them when it is rammed (./base/furniture.ts).
 */
import * as THREE from 'three';
import { PALETTE, WORLDS, zoneById } from '../../config';
import { formatResult } from '../../core/activities';
import { carveBreakable } from '../breakage';
import { mat } from '../materials';
import { addStaticColliders, createPropSet, makeBall, makeBarrel, makeCrate, makeRock, paintMaterial, setOnGround } from '../props';
import type { BreakableHandle, CardData, GameContext, System, ZoneId } from '../../types';
import { sculptCargoYard, sculptFuelFarm, sculptHabitat, sculptMast, sculptSolarField } from './base/camp';
import { makePlantedFlag } from './base/flag';
import { sculptCone, sculptKiosk, sculptLamp, sculptRail, sculptWeatherStation } from './base/furniture';
import { BASE, headingOf, KIT, PAD, spot, SPOTS } from './base/layout';
import { makePadLights, paintPad, type PadMode } from './base/pad';
import { makeScreens, type RecordRow } from './base/screens';
import { frameAt, paintTextMaterial, signMaterial, TEXT } from './base/signage';
import { createSite } from './base/site';
import { paintWayfinding, sculptArrivalsBoard, sculptRoadMouths } from './base/wayfinding';

const STORAGE_KEY = 'zemanister.base.v1';

/** What the board lists: the three activities of Mars, by the ids their places register them under. */
const BOARD_ROWS: readonly { id: string; zone: ZoneId }[] = [
  { id: 'canyon.run', zone: 'canyon' },
  { id: 'mesa.leap', zone: 'mesa' },
  { id: 'dunes.samples', zone: 'dunes' },
];

interface Saved {
  /** The flag has been planted, and the day it was. */
  flag: boolean;
  when: string;
}

function readSaved(): Saved {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      const { flag, when } = parsed as Partial<Saved>;
      return { flag: flag === true, when: typeof when === 'string' ? when : '' };
    }
  } catch {
    // Storage blocked or corrupt: the flag is simply planted again.
  }
  return { flag: false, when: '' };
}

function writeSaved(saved: Saved): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    /* see readSaved */
  }
}

export function createMarsBase(ctx: GameContext): System {
  const props = createPropSet(ctx, 'mars-base');
  const site = createSite(ctx);
  const content = ctx.content;
  const owner = content.owner;
  const color = BASE.color;
  const owned: { dispose(): void }[] = [];
  const offs: (() => void)[] = [];
  const notice = (text: string): void => ctx.events.emit('ui:notice', { text });

  /* ------------------------------------------------------------ sculpting */
  paintPad(site.paint, site.detail);
  const mastTop = sculptMast(site);
  sculptHabitat(site);
  sculptFuelFarm(site);
  const yard = sculptCargoYard(site);
  sculptSolarField(site);
  const recordsQuad = sculptArrivalsBoard(site);
  sculptRoadMouths(site);
  paintWayfinding(site);
  const kiosk = sculptKiosk(site);
  let rotor: THREE.Mesh | null = null;
  const station = sculptWeatherStation(site, {
    onBreak: () => {
      if (rotor) rotor.visible = false;
    },
    onRestore: () => {
      if (rotor) rotor.visible = true;
    },
  });

  // Work lamps: (east, south) of the disc centre, each turned towards what it lights.
  const lamp = (east: number, south: number, towards: readonly [number, number]): void => {
    const at = spot(east, south);
    const to = spot(towards[0], towards[1]);
    sculptLamp(site, at.x, at.z, headingOf(to.x - at.x, to.z - at.z));
  };
  const padAt: readonly [number, number] = [PAD.x - BASE.center[0], PAD.z - BASE.center[1]];
  lamp(-8.7, -19.4, padAt);
  lamp(8.7, -19.4, padAt);
  lamp(-16.4, 14.6, [-14, 22]);
  lamp(22.8, -4.4, padAt);
  if (site.rich) {
    lamp(6.5, 31.4, [SPOTS.kioskPad.east, SPOTS.kioskPad.south]);
    lamp(-20.4, -9.0, [-12, -2]);
    lamp(-29.0, 5.6, [-20, 1]);
  }

  // Cones: round the north of the pad (off the lines the rover takes from the lift to the roads),
  // either side of the hose, and along the west edge of the lane.
  const cone = (x: number, z: number, turn: number): void => sculptCone(site, x, z, turn);
  const rim = site.rich ? [-78, -62, -28, 28, 48] : [-62, 28];
  rim.forEach((degrees, i) => {
    const a = (degrees * Math.PI) / 180;
    cone(PAD.x + Math.sin(a) * (PAD.radius + 1.15), PAD.z - Math.cos(a) * (PAD.radius + 1.15), i * 0.7);
  });
  const fuel = spot(SPOTS.fuel.east, SPOTS.fuel.south);
  const hose = Math.atan2(fuel.x - PAD.x, -(fuel.z - PAD.z));
  for (const side of [-1, 1]) {
    const a = hose + side * 0.12;
    cone(PAD.x + Math.sin(a) * (PAD.radius + 1.9), PAD.z - Math.cos(a) * (PAD.radius + 1.9), side);
  }
  // South of where the canyon run's run-off crosses the lane: a rover that held a wide line
  // from the finish used to take the nearer ones with it.
  for (const south of site.rich ? [11.3, 13.7] : [12.5]) {
    const at = spot(-5.8, south);
    cone(at.x, at.z, south);
  }

  // Rails: along the front of the fuel farm (leaving the hose its gap) and down one side of the cargo yard.
  const fuelHeading = headingOf(PAD.x - fuel.x, PAD.z - fuel.z);
  const fuelFrame = frameAt(fuel.x, fuel.z, fuelHeading);
  for (const x of [-4.9, -1.5]) {
    const p = fuelFrame.point(x, 0, -3.15);
    sculptRail(site, p[0], p[2], fuelHeading, 3);
  }
  const cargo = spot(SPOTS.cargo.east, SPOTS.cargo.south);
  const cargoHeading = headingOf(PAD.x - cargo.x, PAD.z - cargo.z);
  const cargoFrame = frameAt(cargo.x, cargo.z, cargoHeading);
  for (const z of site.rich ? [0.2, 3.5] : [1.8]) {
    const p = cargoFrame.point(-5.9, 0, z);
    sculptRail(site, p[0], p[2], cargoHeading + Math.PI / 2, 3);
  }

  // A few rocks of the place on the rim, merged with the rest. The kit shapes them and says
  // what stops the rover; the rock itself never enters the scene.
  // The pair on the west rim stands behind the work lamp there, 6 m clear of the habitat's
  // free end: any nearer, a rover that ran onto that end had a rock at its tail and was held.
  const tones = { base: WORLDS.mars.ground.rock, dark: WORLDS.mars.ground.rockDark };
  const rocks: readonly (readonly [number, number, number])[] = site.rich
    ? [
        [-31.4, 5.9, 1.1],
        [-31.9, 7.4, 0.6],
        [-15.6, 28.5, 0.8],
        [11.8, 30.2, 0.8],
        [30.4, -8.4, 0.9],
        [-26.2, -19.4, 0.7],
      ]
    : [
        [-31.4, 5.9, 1.1],
        [11.8, 30.2, 0.8],
        [30.4, -8.4, 0.9],
      ];
  rocks.forEach(([east, south, size], i) => {
    const at = spot(east, south);
    const rock = makeRock({ size, seed: i * 5 + 2, tones });
    setOnGround(ctx, rock, { x: at.x, z: at.z, y: -0.06 * size, heading: i * 1.7 });
    site.colliders.push(...addStaticColliders(ctx, rock));
    rock.traverse((node) => {
      if (node instanceof THREE.Mesh) site.solid.add(node.geometry as THREE.BufferGeometry, null, node.matrixWorld, false, true);
    });
    site.claim('rock', at.x, at.z, size);
  });

  // The flag's emblem goes into the atlas with everything else, before it is laid out.
  const emblemText = owner.initials.trim().toUpperCase() || owner.name.trim().charAt(0).toUpperCase() || 'M';
  const emblem = site.atlas.add(emblemText, TEXT.big);

  site.settle();
  const lights = makePadLights(site.paint, { mast: mastTop, kiosk: kiosk.lamp }, site.detail, ctx.reducedMotion);

  /* --------------------------------------------------------- merged meshes */
  const solidMaterial = paintMaterial();
  const paintSurface = solidMaterial.clone();
  paintSurface.polygonOffset = true;
  paintSurface.polygonOffsetFactor = -1;
  paintSurface.polygonOffsetUnits = -2;
  const lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const glassMaterial = mat('#c6ecd9', { transparent: true, opacity: 0.3, roughness: 0.25 }).clone();
  glassMaterial.depthWrite = false;
  const atlasTexture = site.atlas.finish();
  const signsMaterial = signMaterial(atlasTexture);
  const wordsMaterial = paintTextMaterial(atlasTexture);

  const solidGeometry = site.solid.build();
  const lampGeometry = site.lamps.build();
  const paintGeometry = site.paint.build();
  const glassGeometry = site.glass.build();
  const signGeometry = site.signs.build();
  const wordGeometry = site.words.build();

  const structures = new THREE.Mesh(solidGeometry, solidMaterial);
  structures.name = 'base-structures';
  structures.castShadow = true;
  structures.receiveShadow = true;
  const glows = new THREE.Mesh(lampGeometry, lampMaterial);
  glows.name = 'base-lamps';
  const markings = new THREE.Mesh(paintGeometry, paintSurface);
  markings.name = 'base-markings';
  markings.receiveShadow = true;
  const panes = new THREE.Mesh(glassGeometry, glassMaterial);
  panes.name = 'base-greenhouse-glass';
  panes.renderOrder = 1;
  const lettering = new THREE.Mesh(signGeometry, signsMaterial);
  lettering.name = 'base-signs';
  // All of it lies on something solid, so it goes first: whatever glows in front then covers it.
  lettering.renderOrder = -1;
  const groundWords = new THREE.Mesh(wordGeometry, wordsMaterial);
  groundWords.name = 'base-words';
  groundWords.receiveShadow = true;
  groundWords.renderOrder = -1;
  props.group.add(markings, groundWords, structures, glows, lettering, panes, lights.object);
  owned.push(solidGeometry, lampGeometry, paintGeometry, glassGeometry, signGeometry, wordGeometry, paintSurface, lampMaterial, glassMaterial, signsMaterial, wordsMaterial, site.atlas, lights);

  // The anemometer's rotor: the one part of the camp that turns.
  rotor = new THREE.Mesh(station.rotor, solidMaterial);
  rotor.name = 'base-anemometer';
  rotor.position.set(station.hub[0], station.hub[1], station.hub[2]);
  props.group.add(rotor);
  owned.push(station.rotor);

  // Street furniture breaks: it is cut out of the merged meshes when it is rammed.
  const breaks: BreakableHandle[] = site.carves.map((def) => carveBreakable(ctx, { ...def, meshes: [structures, glows, lettering] }));
  /** For the test harness: what breaks here and where it stands. */
  const furniture = site.carves.map((def, i) => ({ kind: def.kind, lit: def.lit === true, x: def.region.x, z: def.region.z, handle: breaks[i] }));

  if (ctx.debug) for (const line of site.trespass) console.warn(`[zemanister] base: ${line}`);

  /* -------------------------------------------------------------- screens */
  const zoneName = BASE.name;
  const screens = makeScreens(
    recordsQuad,
    kiosk.screen,
    {
      caption: 'GREETINGS FROM MARS',
      to: content.site.worldName,
      where: 'THE MOON',
      message: 'Landed in one piece. The dust gets into everything, and the view is worth the trip.',
      signature: owner.name,
    },
    color,
  );
  props.group.add(screens.mesh);
  owned.push(screens);

  const rows: RecordRow[] = BOARD_ROWS.map(({ zone }) => {
    const def = zoneById(zone);
    return { title: def.subtitle, place: def.name.toUpperCase(), color: def.color, value: null, medal: null };
  });
  const refreshRecords = (): void => {
    BOARD_ROWS.forEach(({ id, zone }, i) => {
      // The places register these as they are built, after this one: look them up every time.
      const def = ctx.activities.defs.find((candidate) => candidate.id === id);
      const record = def ? ctx.activities.record(id) : null;
      rows[i].title = def?.title ?? zoneById(zone).subtitle;
      rows[i].value = def && record && record.best !== null ? formatResult(def, record.best) : null;
      rows[i].medal = record ? record.medal : null;
    });
    screens.showRecords(rows);
  };
  refreshRecords();

  /* ----------------------------------------------------------------- flag */
  const saved = readSaved();
  const flagAt = spot(SPOTS.flag.east, SPOTS.flag.south);
  const flag = makePlantedFlag(ctx, {
    x: flagAt.x,
    z: flagAt.z,
    // Square to the lane, the cloth flying west, away from it: it reads from the lift.
    heading: Math.PI,
    color,
    emblem,
    lettering: signsMaterial,
    paint: solidMaterial,
    parent: props.group,
  });
  owned.push(flag);
  if (saved.flag) flag.plant(false);

  /* -------------------------------------------------------- interactables */
  const plantedOn = (): string => {
    if (!saved.when) return '';
    const day = new Date(saved.when);
    return Number.isNaN(day.getTime()) ? '' : day.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const flagCard: CardData = { title: '', accent: color };
  const describeFlag = (): void => {
    if (flag.planted) {
      flagCard.kicker = zoneName;
      flagCard.title = `The ${content.site.worldName} flag`;
      flagCard.body = 'You planted this one. It will be standing here the next time you come.';
      const day = plantedOn();
      flagCard.facts = day ? [{ label: 'Planted', value: day }] : undefined;
    } else {
      flagCard.kicker = 'First landing';
      flagCard.title = 'Plant the flag';
      flagCard.body = 'Mark the spot. It stays planted for your next visit.';
      flagCard.facts = undefined;
    }
  };
  describeFlag();
  const setPrompt = (id: string, prompt: string): void => {
    const item = ctx.interactions.all.find((candidate) => candidate.id === id);
    if (item) item.prompt = prompt;
  };

  const use = ctx.isTouch ? 'tap Use' : 'press Enter';
  // The way home is the ship's lift while a ship stands on this pad. A rover that flew itself
  // here before the lander was whole finds the pad empty: its way off is the launch plate.
  const homeCard: CardData = { kicker: zoneName, title: 'The way home', accent: color };
  let homeNotice = '';
  const describeHome = (): void => {
    if (ctx.flight?.at === 'mars') {
      homeCard.body = `The ship flies on to any world. Ride its lift up to the cargo door and ${use} at the berth inside, or take the lift on up to the bridge.`;
      homeCard.facts = [
        { label: 'Lift', value: 'South side of the pad' },
        { label: 'For the Moon', value: 'Change to the lander above it' },
      ];
      homeNotice = 'Follow the lane lights to the lift, on the south side of the pad.';
    } else {
      homeCard.body = 'No ship stands on the pad. The rover flies itself from the launch plate on the lane, south of the pad: drive onto it and pick a world.';
      homeCard.facts = [{ label: 'Launch plate', value: 'On the lane, south of the pad' }];
      homeNotice = 'Follow the lane lights to the launch plate, south of the pad.';
    }
  };
  describeHome();
  const flagPad = spot(SPOTS.flagPad.east, SPOTS.flagPad.south);
  const kioskPad = spot(SPOTS.kioskPad.east, SPOTS.kioskPad.south);
  const homePad = spot(SPOTS.homePad.east, SPOTS.homePad.south);
  props.beacons(
    [
      {
        id: 'base-flag',
        position: new THREE.Vector3(flagPad.x, 0, flagPad.z),
        radius: 2.5,
        prompt: flag.planted ? 'Salute the flag' : 'Plant the flag',
        card: flagCard,
        onActivate: () => {
          if (!flag.planted) {
            flag.plant(true);
            saved.flag = true;
            saved.when = new Date().toISOString();
            writeSaved(saved);
            describeFlag();
            setPrompt('base-flag', 'Salute the flag');
            ctx.audio?.play('latch', { at: { x: flagAt.x, y: 1, z: flagAt.z } });
            notice('Flag planted. It will be here when you come back.');
            // The card on screen is the old one: show it again, as it reads now.
            const item = ctx.interactions.focused;
            if (item && item.id === 'base-flag') ctx.events.emit('interact:focus', { item });
          }
          lights.salute();
          // A rising figure, in tune with whatever is playing.
          ctx.audio?.tone(13, { voice: 'chime', volume: 0.5 });
          ctx.audio?.tone(15, { voice: 'chime', volume: 0.5, delay: 0.16 });
          ctx.audio?.tone(18, { voice: 'chime', volume: 0.55, delay: 0.32 });
        },
      },
      {
        id: 'base-postcard',
        position: new THREE.Vector3(kioskPad.x, 0, kioskPad.z),
        radius: 2.5,
        prompt: 'Send a postcard',
        card: {
          kicker: 'Postcard from Mars',
          title: 'Wish you were here',
          // In the owner's voice (it is signed From, with their name): the words stand as the owner left them, whatever now flies here.
          body: 'Stacked a rocket on the moon, flew it here and put it down in one piece. The dust gets into everything, and the view is worth the trip.',
          facts: [
            { label: 'From', value: owner.name },
            { label: 'To', value: `${content.site.worldName}, the Moon` },
            { label: 'Back home', value: owner.status },
          ].filter((fact) => fact.value.trim().length > 0),
          accent: PALETTE.accent2,
        },
        onActivate: () => {
          lights.transmit();
          ctx.audio?.play('ping');
          notice(`Postcard sent to ${content.site.worldName}.`);
        },
      },
      {
        id: 'base-home',
        position: new THREE.Vector3(homePad.x, 0, homePad.z),
        // A little tighter than the other two: three lines driven at speed pass 3.5 m from it.
        radius: 2.2,
        prompt: 'Show the way home',
        card: homeCard,
        onActivate: () => {
          lights.lead('home', 6);
          ctx.audio?.play('ping');
          // The studs are small and may be behind the camera: say it as well.
          notice(homeNotice);
        },
      },
    ],
    // Half the focused glow: on this bright ground the full column hides what stands behind the pad.
    { radius: 1.7, color, focusGlow: 0.5 },
  );

  /* ------------------------------------------------------------ loose toys */
  const toys = [
    () => makeCrate({ size: 'medium', tone: 'orange' }),
    () => makeBarrel({ color: KIT.amber }),
    () => makeBall({ radius: 0.5, color, color2: PALETTE.hull }),
    () => makeCrate({ size: 'small', tone: 'hull' }),
    () => makeBarrel(),
  ];
  const count = site.full ? toys.length : site.rich ? 4 : 3;
  for (let i = 0; i < count; i++) props.spawn(toys[i](), yard.loose[i]);

  /* --------------------------------------------------------------- events */
  const padMode = (): PadMode => (ctx.flight?.at === 'mars' ? 'standing' : 'waiting');
  lights.setMode(padMode());
  offs.push(
    ctx.events.on('flight:phase', ({ phase, from, to }) => {
      if (to === 'mars') {
        if (phase === 'space' || phase === 'descent') lights.setMode('inbound');
        else if (phase === 'touchdown') {
          lights.setMode('standing');
          // Lead the way out along the lane.
          lights.lead('out', 10);
        }
      } else if (from === 'mars') {
        if (phase === 'countdown' || phase === 'ascent') lights.setMode('leaving');
        else if (phase === 'space') lights.setMode('waiting');
      }
    }),
    ctx.events.on('rocket:pad', ({ world }) => {
      lights.setMode(world === 'mars' ? 'standing' : 'waiting');
      describeHome();
    }),
    ctx.events.on('world:change', ({ to }) => {
      if (to !== 'mars') return;
      if (!ctx.flight?.busy) lights.setMode(padMode());
      describeHome();
      refreshRecords();
    }),
    ctx.events.on('ready', refreshRecords),
    ctx.events.on('activity:finish', refreshRecords),
    ctx.events.on('activity:records', refreshRecords),
    // A run may pass through here (the canyon run ends at the west gate): everything stands again for it.
    ctx.events.on('activity:start', () => {
      for (const handle of breaks) if (handle.broken) handle.restore();
      flag.restore();
    }),
  );

  let spin = 0;
  const system: System & { furniture: typeof furniture; flag: typeof flag; lights: typeof lights } = {
    furniture,
    flag,
    lights,
    update(dt, elapsed) {
      props.update(dt, elapsed);
      lights.update(dt, elapsed);
      flag.update(dt);
      if (rotor && rotor.visible && !ctx.reducedMotion) {
        // Light airs: it turns, and now and then picks up.
        spin += dt * (2.2 + 1.6 * Math.sin(elapsed * 0.31));
        rotor.rotation.y = spin;
      }
    },
    dispose() {
      for (const off of offs) off();
      offs.length = 0;
      for (const handle of breaks) handle.remove();
      breaks.length = 0;
      for (const collider of site.colliders) ctx.physics.removeStatic(collider);
      site.colliders.length = 0;
      rotor?.removeFromParent();
      rotor = null;
      for (const item of owned) item.dispose();
      owned.length = 0;
      props.dispose();
    },
  };
  return system;
}

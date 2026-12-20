/**
 * CRYSTAL FIELD: the skills zone.
 *
 * A field of glowing crystals that grew around the outpost, and the survey team's kit left
 * among them. In the middle stands the monolith (the landmark). Around it, in two wings that
 * open towards the entrance, stands one formation per skill group: a mother crystal with one
 * tagged shard per skill and a projected read-out above it (title, one tag per shard, a leader
 * line from each tag to its shard). A beacon pad in front of each formation shows the group
 * as a card; the interact key "scans" the formation.
 *
 * How it is put together (see ./skills/):
 *  - layout.ts     the frame tied to the entrance, the slots, the corridors that stay clear
 *  - formation.ts  one formation, written into the shared layers
 *  - monolith.ts   the landmark and its motion
 *  - entrance.ts   name sign and crystal gateposts
 *  - loose.ts      shards and pennants to knock about (kit bodies, drawn instanced)
 *  - atlas.ts      all the tags in two textures
 *  - parts.ts, build.ts, motes.ts   small pieces and the geometry tools
 *
 * Nearly everything static is merged into a handful of meshes in zone space (origin at the
 * zone centre): one painted, one glowing, one additive, two text layers, the wild crystals
 * and one unseen mesh that casts every crystal's shadow. Each formation adds its crystal skin
 * and heart (so it can light up on its own) and its kit beacon pad. The survey team's four
 * scanner tripods are part of the merged meshes too; the rover can knock one over, and it is
 * then cut out of them (and its beam switched off) for as long as it lies broken.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE, zoneById } from '../../config';
import { carveBreakable } from '../breakage';
import { glow, holo, mat } from '../materials';
import { createPropSet, headingTo, makeCanister, makeCrate, type ColliderSpec, type PropMeta } from '../props';
import type { BreakableHandle, CardData, GameContext, System } from '../../types';
import { makeTextAtlas, type AtlasText } from './skills/atlas';
import { MeshBuilder, rangeSwitch, rng } from './skills/build';
import { SIGN_POST, SIGN_WIDTH, addGatepost, addSign } from './skills/entrance';
import { BEACON_DISTANCE, FOOTPRINT, MAX_SHARDS, PENNANT_LOCAL, buildFormation } from './skills/formation';
import { MAX_FORMATIONS, createFieldFrame, distanceToCorridor, formationSpots, isClear, settle } from './skills/layout';
import { MONOLITH_HEIGHT, buildMonolith, crystalShell } from './skills/monolith';
import { createMotes, type MoteSource } from './skills/motes';
import { createLooseShards, createPennants, type PennantSpot, type ShardSpot } from './skills/loose';
import { TRIPOD, addScanBeam, addStud, addTripod, tripodShapes, type Layers } from './skills/parts';

/** Formation colours, left to right as seen on arrival. Neighbours always differ; yellow is kept for the monolith. */
const HUES = [PALETTE.accent2, PALETTE.accent, PALETTE.accent4, PALETTE.danger, PALETTE.glass, PALETTE.accent, PALETTE.accent2, PALETTE.accent4] as const;

/**
 * How bright each hue's heart burns. Seen through the skin about 40 % of it arrives, so these
 * land a little above display white: enough to bloom, not enough to wash the hue out to white.
 */
const HEART_GAIN: Record<string, number> = {
  [PALETTE.accent2]: 1.75,
  [PALETTE.accent]: 2,
  [PALETTE.accent4]: 1.8,
  [PALETTE.danger]: 1.9,
  [PALETTE.glass]: 1.4,
};

/** A tag longer than this (in em) is cut with an ellipsis; the card still shows the whole name. */
const TAG_MAX_EM = 9.6;

const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** Scan text for a group without a project example. */
function describeFormation(n: number): string {
  if (!n) return 'A formation the survey has not tagged yet.';
  if (n > MAX_SHARDS) return `${n} skills in this group; the survey has tagged a shard for the first ${NUMBER_WORDS[MAX_SHARDS - 1].toLowerCase()}.`;
  return `${NUMBER_WORDS[n] ?? String(n)} ${n === 1 ? 'shard' : 'shards'} in this formation, one for every skill in the group.`;
}

/** A long group name is set on two lines, broken at the space nearest its middle. */
function splitTitle(title: string): string[] {
  if (title.length <= 16) return [title];
  let best = -1;
  for (let i = title.indexOf(' '); i >= 0; i = title.indexOf(' ', i + 1)) {
    if (best < 0 || Math.abs(i - title.length / 2) < Math.abs(best - title.length / 2)) best = i;
  }
  return best < 0 ? [title] : [title.slice(0, best), title.slice(best + 1)];
}

interface Formation {
  x: number;
  z: number;
  heading: number;
  /** Top of its read-out, metres. */
  top: number;
  heart: THREE.MeshBasicMaterial;
  tint: THREE.Color;
  gain: number;
  phase: number;
  /** 0 … 1, eased towards `target` (1 while the beacon is focused). */
  active: number;
  target: number;
  /** Decaying flash after a scan. */
  pulse: number;
}

export function createSkillsZone(ctx: GameContext): System {
  const zone = zoneById('skills');
  const [cx, cz] = zone.center;
  const frame = createFieldFrame(zone);
  const props = createPropSet(ctx, 'zone-skills');
  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const rand = rng(77);
  const ground = ctx.terrain.heightAt(cx, cz);

  /** World (x, z) as a point of the zone-space layers. */
  const local = (x: number, z: number, y = 0): [number, number, number] => [x - cx, y, z - cz];

  /* -------------------------------------------------------------- content */
  const groups = ctx.content.skills
    .map((group) => ({ ...group, title: group.title.trim() || zone.subtitle, items: group.items.map((item) => item.trim()).filter(Boolean) }))
    .slice(0, MAX_FORMATIONS);
  if (ctx.content.skills.length > MAX_FORMATIONS) {
    console.warn(`[zemanister] the Crystal Field shows the first ${MAX_FORMATIONS} skill groups of ${ctx.content.skills.length}`);
  }
  const hueOf = (i: number): string => HUES[i % HUES.length];
  /** What each formation's tags say: every skill, or the first few and a "+N more". */
  const shown = groups.map((group) => {
    if (group.items.length <= MAX_SHARDS) return group.items;
    const kept = group.items.slice(0, MAX_SHARDS - 1);
    return [...kept, `+${group.items.length - kept.length} more`];
  });

  /* ---------------------------------------------------------------- text */
  const titleEntries: AtlasText[] = [
    { text: zone.name.toUpperCase(), color: PALETTE.hull, px: 124, weight: 700, tracking: 0.06 },
    { text: zone.subtitle.toUpperCase(), color: zone.color, px: 50, font: 'mono', weight: 600, tracking: 0.16 },
  ];
  const titleStart: number[] = [];
  const titleLines = groups.map((group) => splitTitle(group.title.toUpperCase()));
  titleLines.forEach((lines, i) => {
    titleStart.push(titleEntries.length);
    for (const text of lines) titleEntries.push({ text, color: hueOf(i), px: 78, weight: 700, tracking: 0.06 });
  });
  const tagEntries: AtlasText[] = [];
  const tagStart: number[] = [];
  shown.forEach((items, i) => {
    tagStart.push(tagEntries.length);
    for (const item of items) tagEntries.push({ text: item, color: PALETTE.uiInk, px: 46, weight: 600, chip: hueOf(i), maxEm: TAG_MAX_EM });
  });
  // Titles a touch over display white so the coloured names glow like the kit's holo signage.
  const titleAtlas = makeTextAtlas(titleEntries, PALETTE.trim, 1.22);
  const tagAtlas = makeTextAtlas(tagEntries.length > 0 ? tagEntries : [{ text: ' ', color: PALETTE.uiInk, px: 16 }], PALETTE.trim);

  /* -------------------------------------------------------------- layers */
  const layers: Layers = { painted: new MeshBuilder(), lines: new MeshBuilder(), fx: new MeshBuilder(), shade: new MeshBuilder() };
  const titles = new MeshBuilder(true);
  const tags = new MeshBuilder(true);
  const smallCrystals = { shell: new MeshBuilder(), core: new MeshBuilder(), shade: layers.shade };
  const fieldColliders: ColliderSpec[] = [];
  /** World-space circles the loose shards must keep out of: [x, z, radius]. */
  const obstacles: [number, number, number][] = [];
  const pennants: PennantSpot[] = [];
  const matrix = new THREE.Matrix4();
  const framed = (x: number, z: number, heading: number): THREE.Matrix4 => matrix.makeRotationY(heading).setPosition(x - cx, 0, z - cz);
  const setFrames = (m: THREE.Matrix4 | null): void => {
    for (const builder of [layers.painted, layers.lines, layers.fx, layers.shade, titles, tags, smallCrystals.shell, smallCrystals.core]) builder.setFrame(m);
  };

  /* ------------------------------------------------------------ monolith */
  setFrames(framed(frame.monolith.x, frame.monolith.z, 0));
  const monolith = buildMonolith({ color: zone.color, scanColor: PALETTE.accent2, layers, reducedMotion: ctx.reducedMotion, detail });
  monolith.object.userData.prop = { kind: 'crystal-monolith', colliders: monolith.colliders, owned: [] } satisfies PropMeta;
  props.place(monolith, { x: frame.monolith.x, z: frame.monolith.z });
  setFrames(null);

  // Three scanners trained on it: two by the forecourt, one round the back.
  /**
   * The scanner tripods as they stand, for making them breakable once the merged meshes exist:
   * where, which way the head looks, and the stretch of the additive and of the glowing layer
   * that its beam and the beam's end marker were written to ([first index entry, count]).
   */
  const tripods: { x: number; z: number; yaw: number; pitch: number; beam?: readonly [number, number]; marker?: readonly [number, number] }[] = [];
  const lens = new THREE.Vector3();
  const hit = new THREE.Vector3();
  const mono = local(frame.monolith.x, frame.monolith.z);
  for (const [f, l] of [[-3.1, 5.1], [-3.1, -5.1], [9.4, 0.6]] as const) {
    const at = frame.at(f, l);
    const reach = Math.hypot(at.x - frame.monolith.x, at.z - frame.monolith.z);
    const aim = 4.4 + rand() * 1.2;
    const yaw = headingTo(at.x, at.z, frame.monolith.x, frame.monolith.z);
    const pitch = Math.atan2(aim - TRIPOD.head, reach);
    addTripod(layers, local(at.x, at.z), yaw, pitch, lens);
    obstacles.push([at.x, at.z, 1.3]);
    hit.set(mono[0], aim, mono[2]);
    hit.addScaledVector(lens.clone().sub(hit).normalize(), 1.15);
    const beamFrom = layers.fx.indexCount;
    addScanBeam(layers.fx, lens, hit, PALETTE.accent2);
    const markerFrom = layers.lines.indexCount;
    layers.lines.add(new THREE.OctahedronGeometry(0.1), PALETTE.accent2, { p: [hit.x, hit.y, hit.z] }, 1.8);
    tripods.push({ x: at.x, z: at.z, yaw, pitch, beam: [beamFrom, layers.fx.indexCount - beamFrom], marker: [markerFrom, layers.lines.indexCount - markerFrom] });
  }

  /**
   * three draws a double-sided transparent mesh twice (back faces, then front) to sort it.
   * Additive light adds up the same in any order, so for those materials the second draw
   * buys nothing: this halves the cost of every light column and ripple of the beacon pads.
   */
  const singlePass = (node: THREE.Object3D): void => {
    const material = (node as THREE.Mesh).material;
    if (material && !Array.isArray(material) && material.transparent && material.side === THREE.DoubleSide && material.blending === THREE.AdditiveBlending) {
      material.forceSinglePass = true;
    }
  };

  /* ---------------------------------------------------------- scan sweep */
  // What the interact key does here: a sheet of light climbs through the formation and its
  // read-out. One shared pair of meshes, drawn only for the second the sweep lasts.
  const sweepRing = new THREE.RingGeometry(0.95, 1, 48).rotateX(-Math.PI / 2);
  const sweepDisc = new THREE.CircleGeometry(0.95, 48).rotateX(-Math.PI / 2);
  const sweepEdge = glow('#ffffff', 1).clone();
  sweepEdge.side = THREE.DoubleSide;
  const sweepSheet = holo('#ffffff', 0.2).clone();
  sweepSheet.forceSinglePass = true;
  const sweep = new THREE.Group();
  sweep.name = 'scan-sweep';
  sweep.add(new THREE.Mesh(sweepRing, sweepEdge), new THREE.Mesh(sweepDisc, sweepSheet));
  sweep.scale.set(3.7, 1, 2.5);
  sweep.visible = false;
  props.add({
    object: sweep,
    dispose() {
      sweepRing.dispose();
      sweepDisc.dispose();
      sweepEdge.dispose();
      sweepSheet.dispose();
    },
  });
  const sweepTint = new THREE.Color();
  let sweepTime = 1;
  let sweepTop = 0;
  const startSweep = (target: Formation): void => {
    if (ctx.reducedMotion) return;
    sweep.position.set(target.x, ground, target.z);
    sweep.rotation.y = target.heading;
    sweepTint.copy(target.tint);
    sweepTop = target.top + 0.3;
    sweepTime = 0;
    sweep.visible = true;
  };

  /* ---------------------------------------------------------- formations */
  const spots = formationSpots(frame, groups.length);
  const formations: Formation[] = [];
  const beacons: { x: number; z: number }[] = [];
  const withMarker = groups.length <= 6;
  groups.forEach((group, i) => {
    const spot = spots[i];
    const color = hueOf(i);
    setFrames(framed(spot.x, spot.z, spot.heading));
    const built = buildFormation({
      index: i,
      color,
      count: shown[i].length,
      titleRegions: titleAtlas.regions.slice(titleStart[i], titleStart[i] + titleLines[i].length),
      tagRegions: tagAtlas.regions.slice(tagStart[i], tagStart[i] + shown[i].length),
      titles,
      tags,
      titleAtlas,
      tagAtlas,
      layers,
      rich,
    });

    const heart = glow(color, 1).clone();
    const object = new THREE.Group();
    object.name = `formation-${i + 1}`;
    object.add(new THREE.Mesh(built.core, heart), new THREE.Mesh(built.shell, crystalShell(color)));
    object.userData.prop = { kind: 'crystal-formation', colliders: built.colliders, owned: [built.shell, built.core, heart] } satisfies PropMeta;
    props.place(object, { x: spot.x, z: spot.z, heading: spot.heading });

    const formation: Formation = { x: spot.x, z: spot.z, heading: spot.heading, top: built.height, heart, tint: new THREE.Color(color), gain: HEART_GAIN[color] ?? 1.75, phase: i * 1.9, active: 0, target: 0, pulse: 0 };
    formations.push(formation);

    const bx = spot.x - Math.sin(spot.heading) * BEACON_DISTANCE;
    const bz = spot.z - Math.cos(spot.heading) * BEACON_DISTANCE;
    beacons.push({ x: bx, z: bz });
    if (rich) {
      const c = Math.cos(spot.heading);
      const s = Math.sin(spot.heading);
      pennants.push({
        x: spot.x + PENNANT_LOCAL[0] * c + PENNANT_LOCAL[1] * s,
        z: spot.z - PENNANT_LOCAL[0] * s + PENNANT_LOCAL[1] * c,
        color: PALETTE.accent,
        yaw: spot.heading + 0.5 + rand(),
        height: 1.3 + rand() * 0.35,
      });
    }
    const card: CardData = {
      kicker: `${zone.subtitle} · ${i + 1} of ${groups.length}`,
      title: group.title,
      body: group.example || describeFormation(group.items.length),
      tags: group.items,
      accent: color,
    };
    props.beacon(
      {
        id: `skills-group-${i + 1}`,
        position: new THREE.Vector3(bx, 0, bz),
        radius: 3.4,
        prompt: 'Scan formation',
        card,
        onFocus: () => {
          formation.target = 1;
        },
        onBlur: () => {
          formation.target = 0;
        },
        onActivate: () => {
          formation.pulse = 1;
          monolith.flash();
          startSweep(formation);
        },
      },
      { color, radius: 1.5, marker: withMarker },
    ).object.traverse(singlePass);
  });
  setFrames(null);

  /* ------------------------------------------------------------ entrance */
  const { entrance } = frame;
  const half = entrance.width / 2;
  // Name sign, on the right of the road, turned towards whoever is driving in.
  const signAt = settle(frame, frame.at(-18, 8.7), SIGN_WIDTH / 2 + 0.6);
  const toward = frame.at(-(zone.radius + 11), 1);
  const signHeading = headingTo(signAt.x, signAt.z, toward.x, toward.z);
  setFrames(framed(signAt.x, signAt.z, signHeading));
  const signColliders = addSign({
    layers,
    crystals: smallCrystals,
    plates: titles,
    atlas: titleAtlas,
    name: titleAtlas.regions[0],
    sub: zone.subtitle ? titleAtlas.regions[1] : null,
    color: zone.color,
    rand,
  });
  setFrames(null);
  const signAnchor = new THREE.Object3D();
  signAnchor.userData.prop = { kind: 'crystal-field-sign', colliders: signColliders, owned: [] } satisfies PropMeta;
  props.place(signAnchor, { x: signAt.x, z: signAt.z, heading: signHeading });
  obstacles.push([signAt.x, signAt.z, SIGN_WIDTH / 2 + 1.6]);

  // Gateposts: a tall crystal either side of the road. On the sign's side it stands at the
  // sign's outer end, so that from the road the sign is never behind it.
  const signPost = {
    x: signAt.x + SIGN_POST[0] * Math.cos(signHeading) + SIGN_POST[1] * Math.sin(signHeading),
    z: signAt.z - SIGN_POST[0] * Math.sin(signHeading) + SIGN_POST[1] * Math.cos(signHeading),
  };
  const gateposts = [settle(frame, signPost, 0.9), settle(frame, frame.at(-(zone.radius - 3.2), -7.2), 0.9)];
  gateposts.forEach((post, i) => {
    addGatepost(layers, smallCrystals, fieldColliders, rand, post.x - cx, post.z - cz, zone.color, 4.6 - i * 0.5, rand() * 6);
    obstacles.push([post.x, post.z, 2.2]);
  });
  // Studs carry the road's edge lights on to the monolith's collar.
  for (let f = -(zone.radius - 2.2); f <= -6; f += 3.4) {
    for (const side of [-1, 1]) {
      const at = frame.at(f, side * (half + 0.4));
      if (Math.hypot(at.x - zone.spawn.x, at.z - zone.spawn.z) < 5.3) continue;
      addStud(layers, local(at.x, at.z), frame.inward, zone.color);
    }
  }
  // The other roads get a smaller pair of crystals and a few studs of their own.
  for (const end of frame.others) {
    const inward = headingTo(0, 0, end.dx, end.dz);
    for (const side of [-1, 1]) {
      const px = -end.dz * side;
      const pz = end.dx * side;
      const post = settle(frame, { x: end.x + end.dx * 3.4 + px * 5.6, z: end.z + end.dz * 3.4 + pz * 5.6 }, 0.7);
      addGatepost(layers, smallCrystals, fieldColliders, rand, post.x - cx, post.z - cz, zone.color, 2.6 + rand() * 0.5, rand() * 6);
      obstacles.push([post.x, post.z, 1.5]);
      for (const step of [1.6, 5, 8.4]) {
        const sx = end.x + end.dx * step + px * (end.width / 2 + 0.4);
        const sz = end.z + end.dz * step + pz * (end.width / 2 + 0.4);
        if (Math.hypot(sx - cx, sz - cz) < zone.radius - 1.2) addStud(layers, local(sx, sz), inward, zone.color);
      }
    }
  }

  /* --------------------------------------------------------- survey camp */
  // Where the team works from: a row of kit along the left of the run-in from the road, across
  // from the sign. `along` is metres past the entrance, `out` metres from the road's line.
  const crowded = groups.length >= MAX_FORMATIONS;
  const campStart = crowded ? 6 : 9.5;
  const camp = (along: number, out: number, reach: number): { x: number; z: number } =>
    settle(frame, { x: entrance.x + entrance.dx * (campStart + along) + entrance.dz * out, z: entrance.z + entrance.dz * (campStart + along) - entrance.dx * out }, reach);
  const campAt = camp(2.5, 6.8, 0);
  obstacles.push([campAt.x, campAt.z, 4.6]);
  const bigCrate = camp(2.3, 6.9, 1.1);
  props.spawn(makeCrate({ size: 'large', tone: 'teal' }), { ...bigCrate, heading: 0.35 });
  props.spawn(makeCrate({ size: 'small', tone: 'orange' }), { ...bigCrate, heading: 0.9, y: 1.42 });
  props.spawn(makeCrate({ size: 'medium', tone: 'hull' }), { ...camp(0.5, 6.5, 0.8), heading: -0.3 });
  props.spawn(makeCanister({ color: zone.color }), camp(3.7, 7.8, 0.4));
  const campScanner = camp(3.9, 5.5, 0.5);
  {
    const yaw = headingTo(campScanner.x, campScanner.z, frame.monolith.x, frame.monolith.z);
    const pitch = Math.atan2(MONOLITH_HEIGHT * 0.7, Math.hypot(campScanner.x - frame.monolith.x, campScanner.z - frame.monolith.z));
    addTripod(layers, local(campScanner.x, campScanner.z), yaw, pitch, lens);
    tripods.push({ x: campScanner.x, z: campScanner.z, yaw, pitch });
  }
  if (rich) {
    for (const [along, out, turn] of [[-1.1, 5.4, 0.4], [6.6, 7.6, 2.2]] as const) {
      pennants.push({ ...camp(along, out, 0.2), color: PALETTE.accent, yaw: turn, height: 1.5 });
    }
    // Pennants round the monolith's collar, where the team took its samples.
    for (const [bearing, reach] of [[2.5, 5], [3.9, 5.2], [0.9, 4.9], [5.4, 5.1]] as const) {
      pennants.push({
        x: frame.monolith.x + Math.cos(bearing) * reach,
        z: frame.monolith.z + Math.sin(bearing) * reach,
        color: PALETTE.accent2,
        yaw: bearing,
        height: 1.2 + rand() * 0.5,
      });
    }
  }

  /* -------------------------------------------------------- wild crystals */
  // The field itself: small untagged clumps in the zone's own colour wherever nothing else
  // stands, so the place reads as overgrown rather than as an exhibition.
  const clumps: { x: number; z: number }[] = [];
  const wanted = Math.round(13 * detail);
  for (let k = 0; k < 90 && clumps.length < wanted; k++) {
    const a = k * 2.399963 + 0.7;
    const reach = [zone.radius - 3.6, zone.radius - 9.5, zone.radius - 5.8, zone.radius - 13][k % 4] + (rand() - 0.5) * 2;
    const x = cx + Math.cos(a) * reach;
    const z = cz + Math.sin(a) * reach;
    if (!isClear(frame, x, z, 1.6)) continue;
    // The ring round the monolith is the way to every formation: it stays open.
    if (Math.hypot(x - frame.monolith.x, z - frame.monolith.z) < 13.5) continue;
    // Never in the gaps between formations, on a beacon, …
    if (spots.some((spot) => Math.hypot(x - spot.x, z - spot.z) < FOOTPRINT + 2.7)) continue;
    if (beacons.some((beacon) => Math.hypot(x - beacon.x, z - beacon.z) < 4.5)) continue;
    // … on the straight run from the forecourt to a beacon
    if (beacons.some((beacon) => distanceToCorridor({ ax: frame.focus.x, az: frame.focus.z, bx: beacon.x, bz: beacon.z, half: 0 }, x, z) < 3.4)) continue;
    // … in the way out through a gap between two neighbours
    if (
      spots.some((spot, i) => {
        const next = spots[i + 1];
        if (!next || Math.hypot(next.x - spot.x, next.z - spot.z) > 14) return false;
        const mx = (spot.x + next.x) / 2;
        const mz = (spot.z + next.z) / 2;
        const bx = (beacons[i].x + beacons[i + 1].x) / 2;
        const bz = (beacons[i].z + beacons[i + 1].z) / 2;
        const run = Math.hypot(mx - bx, mz - bz) || 1;
        return distanceToCorridor({ ax: bx, az: bz, bx: mx + ((mx - bx) / run) * 9, bz: mz + ((mz - bz) / run) * 9, half: 0 }, x, z) < 3.4;
      })
    ) {
      continue;
    }
    // … or in the view of a formation from the arrival point.
    if (spots.some((spot) => distanceToCorridor({ ax: zone.spawn.x, az: zone.spawn.z, bx: spot.x, bz: spot.z, half: 0 }, x, z) < 3)) continue;
    if (obstacles.some(([ox, oz, r]) => Math.hypot(x - ox, z - oz) < r + 1.2)) continue;
    if (clumps.some((clump) => Math.hypot(x - clump.x, z - clump.z) < 5)) continue;
    clumps.push({ x, z });
    addGatepost(layers, smallCrystals, fieldColliders, rand, x - cx, z - cz, zone.color, 1.3 + rand() * 1.5, rand() * 6);
    obstacles.push([x, z, 1.3]);
  }

  /* ---------------------------------------------------------- field mesh */
  const field = new THREE.Group();
  field.name = 'crystal-field';
  const owned: { dispose(): void }[] = [titleAtlas, tagAtlas];
  const layer = <T extends THREE.Material>(builder: MeshBuilder, material: T, ownsMaterial: boolean): THREE.Mesh | null => {
    if (builder.empty) {
      if (ownsMaterial) material.dispose();
      return null;
    }
    const geometry = builder.build();
    owned.push(geometry);
    if (ownsMaterial) owned.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    field.add(mesh);
    return mesh;
  };
  const paint = mat('#ffffff').clone();
  paint.vertexColors = true;
  const painted = layer(layers.painted, paint, true);
  if (painted) painted.castShadow = painted.receiveShadow = true;
  const lineMaterial = glow('#ffffff', 1).clone();
  lineMaterial.vertexColors = true;
  const lines = layer(layers.lines, lineMaterial, true);
  const fxMaterial = holo('#ffffff', 0.34).clone();
  fxMaterial.vertexColors = true;
  fxMaterial.forceSinglePass = true;
  // Pools lie on the ground: keep them from z-fighting with the terrain.
  fxMaterial.polygonOffset = true;
  fxMaterial.polygonOffsetFactor = -2;
  fxMaterial.polygonOffsetUnits = -2;
  const fx = layer(layers.fx, fxMaterial, true);
  layer(titles, titleAtlas.material, false);
  layer(tags, tagAtlas.material, false);
  const postHeart = glow(zone.color, 1.8);
  layer(smallCrystals.core, postHeart, false);
  layer(smallCrystals.shell, crystalShell(zone.color), false);
  // Draws nothing itself; it is only there for the shadow pass (see Layers.shade). So the main
  // pass is handed none of its triangles (its draw range is opened by three's own hooks for the
  // length of its draw in the shadow pass and shut again), and on a tier with no shadows it is
  // not drawn at all: a copy of every crystal was some 2,800 triangles a frame for nothing.
  const shade = layer(layers.shade, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), true);
  let offShadows: (() => void) | null = null;
  if (shade) {
    const corners = shade.geometry.getIndex()?.count ?? 0;
    shade.castShadow = true;
    shade.geometry.setDrawRange(0, 0);
    shade.onBeforeShadow = () => shade.geometry.setDrawRange(0, corners);
    shade.onAfterShadow = () => shade.geometry.setDrawRange(0, 0);
    shade.visible = ctx.quality.settings.shadows;
    offShadows = ctx.events.on('quality:change', ({ settings }) => {
      shade.visible = settings.shadows;
    });
  }

  field.userData.prop = { kind: 'crystal-field', colliders: fieldColliders, owned } satisfies PropMeta;
  props.place(field, { x: cx, z: cz });

  /* ------------------------------------------------------ scanner tripods */
  // Each has a collider of its own, so that it can be knocked over: the legs and the head fall
  // as one, the lens dark, the battery pack and the foot pads stay, and the beam it threw at
  // the monolith goes out with it.
  const tripodColliders: RAPIER.Collider[] = [];
  const fragile: { name: string; x: number; z: number; handle: BreakableHandle }[] = [];
  if (painted && lines) {
    const middle = (TRIPOD.stump + TRIPOD.top) / 2;
    for (const tripod of tripods) {
      const collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(TRIPOD.halfHeight, TRIPOD.radius), {
        position: { x: tripod.x, y: ground + TRIPOD.halfHeight, z: tripod.z },
        friction: 0.8,
      });
      tripodColliders.push(collider);
      const beam = fx && tripod.beam ? rangeSwitch(fx, tripod.beam[0], tripod.beam[1]) : null;
      const marker = tripod.marker ? rangeSwitch(lines, tripod.marker[0], tripod.marker[1]) : null;
      fragile.push({
        name: tripod.beam ? 'scanner' : 'camp-scanner',
        x: tripod.x,
        z: tripod.z,
        handle: carveBreakable(ctx, {
          kind: 'post',
          lit: true,
          meshes: [painted, lines],
          region: { x: tripod.x, z: tripod.z, halfX: TRIPOD.reach, halfZ: TRIPOD.reach, y0: ground - 0.05, y1: ground + TRIPOD.top },
          stumpTop: ground + TRIPOD.stump,
          colliders: [collider],
          mass: 9,
          shapes: () => tripodShapes(ctx.rapier, tripod.yaw, tripod.pitch, middle),
          onBreak: () => {
            beam?.(false);
            marker?.(false);
          },
          onRestore: () => {
            beam?.(true);
            marker?.(true);
          },
        }),
      });
    }
  }
  // For tests and the console: `scene.getObjectByName('zone-skills').userData.breakables`.
  props.group.userData.breakables = fragile;

  /* --------------------------------------------------------------- motes */
  if (rich) {
    const sources: MoteSource[] = [{ x: mono[0], z: mono[2], inner: 1.6, outer: 5.5, bottom: 0.8, top: MONOLITH_HEIGHT + 1.5, color: zone.color, count: Math.round(64 * detail) }];
    const each = Math.max(4, Math.round((56 * detail) / Math.max(1, groups.length)));
    spots.forEach((spot, i) => sources.push({ x: spot.x - cx, z: spot.z - cz, inner: 0.4, outer: 2.6, bottom: 0.5, top: 4.2, color: hueOf(i), count: each }));
    const motes = createMotes(sources, rand, ctx.reducedMotion);
    motes.object.position.set(cx, ground, cz);
    props.add(motes);
  }

  /* -------------------------------------------------------- loose shards */
  for (const pennant of pennants) obstacles.push([pennant.x, pennant.z, 0.8]);
  const candidates: ShardSpot[] = [];
  const offer = (x: number, z: number, color: string): void => {
    if (!isClear(frame, x, z, 0.6)) return;
    for (const beacon of beacons) if (Math.hypot(x - beacon.x, z - beacon.z) < 2.4) return;
    for (const spot of spots) if (Math.hypot(x - spot.x, z - spot.z) < FOOTPRINT + 0.3) return;
    if (Math.hypot(x - frame.monolith.x, z - frame.monolith.z) < 4.9) return;
    for (const [ox, oz, reach] of obstacles) if (Math.hypot(x - ox, z - oz) < reach) return;
    candidates.push({ x, z, color, size: 0.85 + rand() * 0.75, pose: rand() < 0.3 ? 'standing' : 'lying', yaw: rand() * Math.PI * 2 });
  };
  // Round the monolith, in front of every formation, by the gateposts; taken in turn so a
  // lower quality tier thins the whole field instead of emptying one corner.
  const ring = [2.75, 3.6, 2.2, 4.3, 1.2, 5.2, 0.4];
  for (let round = 0; round < ring.length; round++) {
    const reach = 5.6 + rand() * 1.3;
    offer(frame.monolith.x + Math.cos(ring[round]) * reach, frame.monolith.z + Math.sin(ring[round]) * reach, zone.color);
    if (round < 2) {
      spots.forEach((spot, i) => {
        // Front corners, clear of the straight run from the beacon to the formation.
        const along = round === 0 ? 2.9 : -3.1;
        const out = 2.5 + rand() * 0.9;
        const c = Math.cos(spot.heading);
        const s = Math.sin(spot.heading);
        offer(spot.x + along * c - out * s, spot.z - along * s - out * c, hueOf(i));
      });
      const gate = frame.at(-(zone.radius - 6.5), (round === 0 ? 1 : -1) * 8.4);
      offer(gate.x + rand() - 0.5, gate.z + rand() - 0.5, zone.color);
    }
  }
  const shards = candidates.length > 0 ? createLooseShards(ctx, candidates.slice(0, Math.max(6, Math.round(24 * detail)))) : null;
  if (shards) props.group.add(shards.object);
  const flags = pennants.length > 0 ? createPennants(ctx, pennants) : null;
  if (flags) props.group.add(flags.object);

  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
      shards?.update();
      flags?.update();
      if (sweep.visible) {
        sweepTime += dt / 1.15;
        if (sweepTime >= 1) {
          sweep.visible = false;
        } else {
          const fade = Math.min(1, (1 - sweepTime) * 2.5);
          sweep.position.y = ground + 0.12 + (1 - (1 - sweepTime) ** 2) * sweepTop;
          sweepEdge.color.copy(sweepTint).multiplyScalar(1.9 * fade);
          sweepSheet.color.copy(sweepTint);
          sweepSheet.opacity = 0.24 * fade;
        }
      }
      const ease = 1 - Math.exp(-dt * 6);
      const fade = Math.exp(-dt * 2.4);
      for (let i = 0; i < formations.length; i++) {
        const f = formations[i];
        f.active += (f.target - f.active) * ease;
        f.pulse *= fade;
        const shimmer = ctx.reducedMotion ? 0 : Math.sin(elapsed * 1.1 + f.phase) * 0.12;
        f.heart.color.copy(f.tint).multiplyScalar(f.gain + shimmer + f.active * 0.7 + f.pulse * (ctx.reducedMotion ? 0.4 : 1.3));
      }
    },
    dispose() {
      offShadows?.();
      // First, while the colliders and the meshes still exist: what lies broken is put back.
      for (const { handle } of fragile) handle.remove();
      fragile.length = 0;
      delete props.group.userData.breakables;
      for (const collider of tripodColliders) ctx.physics.removeStatic(collider);
      tripodColliders.length = 0;
      shards?.dispose();
      flags?.dispose();
      props.dispose();
    },
  };
}

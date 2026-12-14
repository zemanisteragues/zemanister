/**
 * THE MEMORY TRAIL: the early-life milestones of the content (`college.milestones`), read by
 * driving. An exploration: no clock, no score.
 *
 * It starts at a sign just outside the station, beyond the chapter boards, and runs north
 * round the east side of the station's disc, past the mirror field, to a cairn at the edge of
 * the dial (the line and the spots are pack/trail-course.ts). Each milestone is a waystone:
 * a standing stone of the dial's own family with a pad in front of it. Driving onto the pad
 * shows the milestone's card, lights the stone for good and lights the file of ground lights
 * that leads to the next one, so the trail shows itself a stone at a time. The cairn at the
 * end lights when every stone does.
 *
 * THE WORDS on the stones' cards are the content's and nothing else: a milestone's title and
 * body, its `when` over them, its link on the pad's key. While the section is a placeholder
 * every card says so (PLACEHOLDER_LABEL leads its kicker). What a stone is read as is kept
 * between visits (pack/trail-store.ts).
 *
 * COST. The stones and the cairn are one painted mesh, their lamps one instanced mesh with a
 * colour each, the ground lights another, the pads the kit's pad row: about a dozen draw
 * calls however many milestones there are, all with programs the kit has parked. Nothing is
 * written per frame except while a lamp or a file of lights is coming on.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PLACEHOLDER_LABEL } from '../../../config';
import type { Entry } from '../../../content';
import type { AudioSystem, CardData, GameContext, Interactable, System } from '../../../types';
import { glow } from '../../../world/materials';
import { Sculpt, addStaticColliders, asProp, createPropSet, lit, makeBeaconPadRow, painted, type ColliderSpec } from '../../../world/props';
import { makeLabel } from '../../../world/text';
import { trailLayout, type TrailStand } from './trail-course';
import { forgetMilestones, markMilestone, milestonesRead } from './trail-store';

const STONE = '#4a443d';
const STONE_LIGHT = '#7d7468';
const STONE_DARK = '#3a3632';
/** The trail's own light: the pale gold of the mirrors' glint, so its lights are not taken for a ray's amber studs. */
const LIGHT = '#fff1d6';
/** The sign's lettering: pale and self-lit, on a dark slab (half of every board here faces away from a low sun). */
const INK = '#f4ead8';

/** How bright a stone's lamp is before it was read and after, and a ground light before its file is lit and after. */
const LAMP = { dark: 0.14, lit: 1.7 } as const;
const STUD = { dark: 0.07, lit: 1.35 } as const;
/** Seconds a lamp takes to come on, and how many ground lights of a file come on in a second. */
const LAMP_RISE = 0.45;
const CHASE = 14;
/** A pad is read from this near its middle, metres. */
const REACH = 2.3;
/** The first stone's note (a degree of the outpost's scale): each stone further on sounds one step higher. */
const FIRST_NOTE = 11;

/** Deterministic 0 … 1 from an integer: the small stones lie the same on every visit. */
function chance(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** A waystone, in its own space (front towards -Z): a cut slab on a foot, a few loose stones against it. */
function sculptStone(s: Sculpt, seed: number): void {
  s.cyl(0.5, 0.62, 0.2, 6, STONE_DARK, { p: [0, 0.1, 0] });
  // Four-sided and flattened: a slab that narrows a little towards its top.
  s.cyl(0.36, 0.46, 1.5, 4, STONE, { p: [0, 0.95, 0], s: [1, 1, 0.48] });
  s.box(0.6, 0.1, 0.3, STONE_LIGHT, { p: [0, 1.75, 0] });
  for (let i = 0; i < 3; i++) {
    const a = chance(seed * 7 + i) * Math.PI * 2;
    const r = 0.52 + chance(seed * 7 + i + 3) * 0.2;
    const size = 0.13 + chance(seed * 7 + i + 5) * 0.09;
    s.cyl(size * 0.7, size, size * 1.1, 5, i === 1 ? STONE_LIGHT : STONE, { p: [Math.sin(a) * r, size * 0.5, Math.cos(a) * r], r: [0, a, 0] });
  }
}

/** The lamp of a waystone, in the stone's space: a slot down each face (the back one shows from the station) and a bar on the cap. */
function stoneLamp(): THREE.BufferGeometry {
  const l = new Sculpt();
  for (const face of [-1, 1]) l.box(0.11, 0.84, 0.04, '#ffffff', { p: [0, 1.0, face * 0.168] });
  l.box(0.44, 0.05, 0.2, '#ffffff', { p: [0, 1.825, 0] });
  return l.build();
}

const STONE_SHAPES: ColliderSpec[] = [
  { shape: 'cylinder', halfHeight: 0.1, radius: 0.6, at: [0, 0.1, 0] },
  { shape: 'box', half: [0.32, 0.8, 0.16], at: [0, 1.0, 0] },
];

/** The closing cairn, in its own space: flat stones stacked to a point, loose ones round its foot. */
function sculptCairn(s: Sculpt): void {
  const tiers: readonly (readonly [number, number, string])[] = [
    [0.62, 0.3, STONE_DARK],
    [0.5, 0.26, STONE],
    [0.4, 0.24, STONE_LIGHT],
    [0.3, 0.22, STONE],
    [0.2, 0.2, STONE_DARK],
  ];
  let y = 0;
  tiers.forEach(([radius, height, color], i) => {
    s.cyl(radius * 0.86, radius, height, 6, color, { p: [(chance(i + 31) - 0.5) * 0.08, y + height / 2, (chance(i + 37) - 0.5) * 0.08], r: [0, chance(i + 41) * Math.PI, 0] });
    y += height - 0.02;
  });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const size = 0.14 + chance(i + 51) * 0.08;
    s.cyl(size * 0.7, size, size, 5, i % 2 === 0 ? STONE : STONE_LIGHT, { p: [Math.sin(a) * 0.86, size * 0.5, Math.cos(a) * 0.86], r: [0, a, 0] });
  }
}

/** Height of the cairn's lamp above its foot. */
const CAIRN_TOP = 1.14;
const CAIRN_SHAPES: ColliderSpec[] = [{ shape: 'cylinder', halfHeight: 0.56, radius: 0.6, at: [0, 0.56, 0] }];

/** The sign at the start: a dark slab between two standing stones, lettered on both faces, lit along its foot. */
function makeTrailSign(text: string): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  const half = 1.75;
  for (const side of [-1, 1]) {
    s.cyl(0.26, 0.34, 0.16, 5, STONE_DARK, { p: [side * half, 0.08, 0] });
    s.cyl(0.19, 0.27, 2.0, 5, STONE, { p: [side * half, 1.1, 0] });
    s.cyl(0.24, 0.21, 0.1, 5, STONE_LIGHT, { p: [side * half, 2.15, 0] });
    l.cyl(0.11, 0.15, 0.07, 5, '#ffffff', { p: [side * half, 2.235, 0] });
  }
  s.box(half * 2 - 0.3, 0.86, 0.14, STONE_DARK, { p: [0, 1.5, 0] });
  s.box(half * 2 - 0.2, 0.09, 0.22, STONE_LIGHT, { p: [0, 1.975, 0] });
  for (const face of [-1, 1]) l.box(half * 2 - 0.7, 0.045, 0.04, '#ffffff', { p: [0, 1.04, face * 0.075] });
  const body = s.build();
  const lamp = l.build();
  const label = makeLabel(text, { height: 0.34, weight: 700, color: INK, letterSpacing: 0.03 });
  const fit = Math.min(1, (half * 2 - 0.7) / label.width);
  label.object.scale.setScalar(fit);
  label.object.position.set(0, 1.5, -0.078);
  // The same words on the back, for whoever comes the other way.
  const back = new THREE.Mesh(label.object.geometry, label.material);
  back.scale.setScalar(fit);
  back.position.set(0, 1.5, 0.078);
  back.rotation.y = Math.PI;
  const group = new THREE.Group();
  group.add(painted(body), lit(lamp, LIGHT, 1.5), label.object, back);
  return asProp(
    group,
    'trail-sign',
    [
      { shape: 'cylinder', halfHeight: 1.1, radius: 0.28, at: [-half, 1.1, 0] },
      { shape: 'cylinder', halfHeight: 1.1, radius: 0.28, at: [half, 1.1, 0] },
      { shape: 'box', half: [half - 0.15, 0.48, 0.09], at: [0, 1.52, 0] },
    ],
    { owned: [body, lamp, label] },
  );
}

/** A milestone as the card its pad shows: its own words, its date over them, its link if it has one. */
function milestoneCard(entry: Entry, index: number, total: number, placeholder: boolean): CardData {
  const kicker = entry.when ?? `Milestone ${index + 1} of ${total}`;
  return {
    kicker: placeholder ? `${PLACEHOLDER_LABEL} · ${kicker}` : kicker,
    title: entry.title,
    body: entry.body,
    ...(entry.link ? { links: [{ label: entry.link.label, href: entry.link.href }] } : {}),
    accent: LIGHT,
  };
}

export interface TrailDebug {
  readonly total: number;
  /** Stones lit. */
  readonly visited: number;
  /** Which stones are lit, in the trail's order. */
  readonly lit: readonly boolean[];
  /** Where the pad of each stone lies, the trailhead's and the closing cairn's: for a teleport. */
  readonly pads: readonly { x: number; z: number }[];
  readonly head: { x: number; z: number };
  readonly end: { x: number; z: number };
  /** Ground lights lit so far, of how many. */
  readonly lights: { lit: number; total: number };
  /** Read a stone as driving onto its pad does. */
  visit(index: number): void;
  /** Every stone dark again, and forgotten. */
  reset(): void;
}

export interface Trail extends System {
  readonly debug: TrailDebug;
}

/** A file of ground lights: where its lights lie in the batch, whether it is lit, and how many are on. */
interface Run {
  first: number;
  count: number;
  lit: boolean;
  shown: number;
}

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** `breath` is the site's slice point (`host.breath`). */
export async function createTrail(ctx: GameContext, breath: () => Promise<void>): Promise<Trail> {
  const section = ctx.content.college.milestones;
  const items = section.items;
  const total = items.length;
  const layout = trailLayout(total);
  const terrain = ctx.terrain;
  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const still = ctx.reducedMotion;
  const tint = new THREE.Color(LIGHT);
  const read = milestonesRead(ctx.content);
  const allRead = (): boolean => total > 0 && read.every(Boolean);
  const countRead = (): number => read.reduce((sum, on) => sum + (on ? 1 : 0), 0);

  const props = createPropSet(ctx, 'mercury-trail');
  const group = props.group;

  /* ----------------------------------------------------------------- sign */
  const word = total === 1 ? 'milestone' : 'milestones';
  props.place(makeTrailSign(`Memory trail · ${total} ${word}`), { x: layout.sign.x, z: layout.sign.z, heading: layout.sign.heading }, { breakable: false });
  await breath();

  /* ------------------------------------------------- stones and the cairn */
  const colliders: RAPIER.Collider[] = [];
  const solid = new Sculpt();
  const stand = (at: TrailStand, shapes: ColliderSpec[], sculpt: (s: Sculpt) => void): number => {
    const y = terrain.heightAt(at.x, at.z);
    solid.push({ p: [at.x, y, at.z], r: [0, at.heading, 0] });
    sculpt(solid);
    solid.pop();
    const foot = asProp(new THREE.Object3D(), 'waystone', shapes);
    foot.position.set(at.x, y, at.z);
    foot.rotation.y = at.heading;
    colliders.push(...addStaticColliders(ctx, foot));
    return y;
  };
  const lampGeometry = stoneLamp();
  // White, with a colour per instance: the kit's own way of lighting many lamps differently.
  const lightMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const lamps = total > 0 ? new THREE.InstancedMesh(lampGeometry, lightMaterial, total) : null;
  /** How far on each lamp is, 0 … 1, and where it is going. */
  const level = new Float32Array(total);
  const paintLamp = (index: number): void => {
    lamps?.setColorAt(index, _color.copy(tint).multiplyScalar(LAMP.dark + (LAMP.lit - LAMP.dark) * level[index]));
  };
  layout.stops.forEach((stop, i) => {
    const y = stand(stop.stone, STONE_SHAPES, (s) => sculptStone(s, i));
    _quaternion.setFromAxisAngle(UP, stop.stone.heading);
    lamps?.setMatrixAt(i, _matrix.compose(_position.set(stop.stone.x, y, stop.stone.z), _quaternion, _one));
    level[i] = read[i] ? 1 : 0;
    paintLamp(i);
  });
  const cairnY = stand(layout.end.stone, CAIRN_SHAPES, sculptCairn);
  const stonesGeometry = solid.build();
  const stones = painted(stonesGeometry);
  stones.name = 'trail-stones';
  group.add(stones);
  if (lamps) {
    lamps.name = 'trail-lamps';
    lamps.instanceMatrix.needsUpdate = true;
    if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
    lamps.computeBoundingSphere();
    group.add(lamps);
  }
  // The cairn's lamp is one of a kind and changes brightness: its own copy of the glow.
  const cairnGeometry = new THREE.CylinderGeometry(0.1, 0.16, 0.12, 6);
  const cairnGlow = glow(LIGHT, 1).clone();
  let cairnLevel = allRead() ? 1 : 0;
  const paintCairn = (): void => {
    cairnGlow.color.copy(tint).multiplyScalar(LAMP.dark + (LAMP.lit - LAMP.dark) * cairnLevel);
  };
  paintCairn();
  const cairnLamp = new THREE.Mesh(cairnGeometry, cairnGlow);
  cairnLamp.name = 'trail-cairn-lamp';
  cairnLamp.position.set(layout.end.stone.x, cairnY + CAIRN_TOP + 0.05, layout.end.stone.z);
  group.add(cairnLamp);
  await breath();

  /* -------------------------------------------------------- ground lights */
  const runs: Run[] = [];
  let studCount = 0;
  for (const run of layout.runs) {
    // The first file leads to the first stone from the start; each other one is lit by the stone it leaves.
    const litNow = runs.length === 0 || read[runs.length - 1] === true;
    runs.push({ first: studCount, count: run.length, lit: litNow, shown: litNow ? run.length : 0 });
    studCount += run.length;
  }
  const studGeometry = new THREE.CylinderGeometry(0.16, 0.2, 0.05, 6);
  const studs = studCount > 0 ? new THREE.InstancedMesh(studGeometry, lightMaterial, studCount) : null;
  if (studs) {
    studs.name = 'trail-lights';
    layout.runs.forEach((run, r) => {
      run.forEach((spot, k) => {
        const index = runs[r].first + k;
        studs.setMatrixAt(index, _matrix.makeTranslation(spot.x, terrain.heightAt(spot.x, spot.z) + 0.04, spot.z));
        studs.setColorAt(index, _color.copy(tint).multiplyScalar(runs[r].lit ? STUD.lit : STUD.dark));
      });
    });
    studs.instanceMatrix.needsUpdate = true;
    if (studs.instanceColor) studs.instanceColor.needsUpdate = true;
    studs.computeBoundingSphere();
    group.add(studs);
  }

  /* ----------------------------------------------------------------- pads */
  // Slot 0 is the trailhead, then one per stone, then the closing cairn.
  const padSpots = [layout.head, ...layout.stops.map((stop) => stop.pad), layout.end.pad].map((spot) => new THREE.Vector3(spot.x, terrain.heightAt(spot.x, spot.z), spot.z));
  // Stones stood closer than the kit stands its boards get a smaller pad, so that two never touch.
  const pads = props.add(makeBeaconPadRow(padSpots, { radius: layout.spacing < 4.6 ? 0.85 : 1.1, color: LIGHT, focusGlow: 0.6 }));

  const tag = section.placeholder ? [PLACEHOLDER_LABEL] : undefined;
  const headCard: CardData = {
    kicker: 'Mercury · the day side',
    title: 'The memory trail',
    body: 'A line of waystones runs from here round the station to the edge of the dial. Drive up to a stone to read it: it stays lit, and lights the way to the next.',
    tags: tag,
    accent: LIGHT,
  };
  const endCard: CardData = { kicker: 'Mercury · the memory trail', title: 'The end of the trail', tags: tag, accent: LIGHT };
  const writeCards = (): void => {
    const count = `${countRead()} of ${total}`;
    headCard.facts = [{ label: 'Stones lit', value: count }];
    endCard.body = allRead() ? 'Every stone on the trail is lit, and the cairn with them.' : 'The trail ends here, where the dial begins. The cairn lights when every stone behind it does.';
    endCard.facts = [{ label: 'Stones lit', value: count }];
  };
  writeCards();

  /** The notes of the stones that are lit, one after another: up the trail, or back down it. */
  const ring = (down: boolean): void => {
    const lit: number[] = [];
    read.forEach((on, i) => {
      if (on) lit.push(i);
    });
    if (down) lit.reverse();
    if (lit.length === 0) audio()?.tone(FIRST_NOTE, { voice: 'pluck', volume: 0.5 });
    lit.forEach((i, k) => audio()?.tone(FIRST_NOTE + Math.min(i, 14), { voice: 'chime', volume: 0.6, delay: k * 0.14 }));
  };

  let lampsMoving = false;
  let chasing = false;
  const visit = (index: number): void => {
    if (index < 0 || index >= total || read[index]) return;
    read[index] = true;
    markMilestone(ctx.content, index);
    lampsMoving = true;
    const next = runs[index + 1];
    if (next && !next.lit) {
      next.lit = true;
      chasing = true;
    }
    const note = FIRST_NOTE + Math.min(index, 14);
    audio()?.tone(note, { voice: 'chime', volume: 0.7 });
    audio()?.tone(note + 3, { voice: 'chime', volume: 0.45, delay: 0.16 });
    writeCards();
    if (allRead()) {
      ctx.events.emit('ui:notice', { text: total === 1 ? 'The memory trail is lit.' : `The memory trail is lit: all ${total} stones.` });
      audio()?.tone(note + 5, { voice: 'chime', volume: 0.6, delay: 0.5, duration: 3.5 });
    }
  };

  const ids: string[] = [];
  const add = (item: Interactable): void => {
    ctx.interactions.add(item);
    ids.push(item.id);
  };
  add({
    id: 'mercury-trail-head',
    position: padSpots[0],
    radius: REACH,
    prompt: 'Ring the trail',
    card: headCard,
    onActivate: () => ring(false),
    onFocus: () => pads.setActive(0, true),
    onBlur: () => pads.setActive(0, false),
  });
  items.forEach((entry, i) => {
    const link = entry.link;
    add({
      id: `mercury-trail-${i}`,
      position: padSpots[i + 1],
      radius: REACH,
      prompt: link ? link.label : 'Sound the stone',
      card: milestoneCard(entry, i, total, section.placeholder),
      href: link?.href,
      onActivate: link ? undefined : () => audio()?.tone(FIRST_NOTE + Math.min(i, 14), { voice: 'chime', volume: 0.7 }),
      onFocus: () => {
        pads.setActive(i + 1, true);
        // A rover that crosses the trail in the middle of a run has not come to read.
        if (!ctx.activities.current) visit(i);
      },
      onBlur: () => pads.setActive(i + 1, false),
    });
  });
  add({
    id: 'mercury-trail-end',
    position: padSpots[total + 1],
    radius: REACH,
    prompt: 'Sound the cairn',
    card: endCard,
    onActivate: () => ring(true),
    onFocus: () => pads.setActive(total + 1, true),
    onBlur: () => pads.setActive(total + 1, false),
  });

  return {
    debug: {
      total,
      get visited() {
        return countRead();
      },
      get lit() {
        return read.slice();
      },
      pads: layout.stops.map((stop) => ({ x: stop.pad.x, z: stop.pad.z })),
      head: { x: layout.head.x, z: layout.head.z },
      end: { x: layout.end.pad.x, z: layout.end.pad.z },
      get lights() {
        return { lit: runs.reduce((sum, run) => sum + Math.floor(run.shown), 0), total: studCount };
      },
      visit,
      reset() {
        forgetMilestones();
        read.fill(false);
        level.fill(0);
        for (let i = 0; i < total; i++) paintLamp(i);
        if (lamps?.instanceColor) lamps.instanceColor.needsUpdate = true;
        cairnLevel = 0;
        paintCairn();
        runs.forEach((run, r) => {
          run.lit = r === 0;
          run.shown = run.lit ? run.count : 0;
          for (let k = 0; k < run.count; k++) studs?.setColorAt(run.first + k, _color.copy(tint).multiplyScalar(run.lit ? STUD.lit : STUD.dark));
        });
        if (studs?.instanceColor) studs.instanceColor.needsUpdate = true;
        lampsMoving = chasing = false;
        writeCards();
      },
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
      if (lampsMoving) {
        // Each lamp towards what its stone is; the cairn's with them once all are lit.
        const step = still ? 1 : dt / LAMP_RISE;
        let moving = false;
        for (let i = 0; i < total; i++) {
          const want = read[i] ? 1 : 0;
          if (level[i] === want) continue;
          level[i] = want > level[i] ? Math.min(want, level[i] + step) : Math.max(want, level[i] - step);
          paintLamp(i);
          if (level[i] !== want) moving = true;
        }
        if (lamps?.instanceColor) lamps.instanceColor.needsUpdate = true;
        const cairnWant = allRead() ? 1 : 0;
        if (cairnLevel !== cairnWant) {
          cairnLevel = cairnWant > cairnLevel ? Math.min(cairnWant, cairnLevel + step * 0.5) : Math.max(cairnWant, cairnLevel - step);
          paintCairn();
          if (cairnLevel !== cairnWant) moving = true;
        }
        lampsMoving = moving;
      }
      if (chasing && studs) {
        // A file comes on light by light, from the stone that lit it towards the next.
        let moving = false;
        for (let r = 0; r < runs.length; r++) {
          const run = runs[r];
          if (!run.lit || run.shown >= run.count) continue;
          const before = Math.floor(run.shown);
          run.shown = still ? run.count : Math.min(run.count, run.shown + dt * CHASE);
          const now = Math.floor(run.shown);
          for (let k = before; k < now; k++) studs.setColorAt(run.first + k, _color.copy(tint).multiplyScalar(STUD.lit));
          if (run.shown < run.count) moving = true;
        }
        if (studs.instanceColor) studs.instanceColor.needsUpdate = true;
        chasing = moving;
      }
    },
    dispose() {
      for (const id of ids) ctx.interactions.remove(id);
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      stones.removeFromParent();
      lamps?.removeFromParent();
      lamps?.dispose();
      studs?.removeFromParent();
      studs?.dispose();
      cairnLamp.removeFromParent();
      props.dispose();
      stonesGeometry.dispose();
      lampGeometry.dispose();
      studGeometry.dispose();
      cairnGeometry.dispose();
      lightMaterial.dispose();
      cairnGlow.dispose();
    },
  };
}

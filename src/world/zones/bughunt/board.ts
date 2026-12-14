/**
 * The bug board: a slab by the gate of Crater Park with a lamp for every bug of the hunt (red
 * while it is at large, teal once it is filed), the count written across its head, and a pad in
 * front whose card gives a line on where each of the missing ones hides. The interact key reads
 * out one lead at a time, for the screens on which a card shows only its first lines. When the
 * last bug is filed the bar along its top lights up.
 *
 * Three draw calls, pad and all (the moon has few to spare): the slab is one painted mesh; the
 * lamps, the bar and the pad's plate and ring are one self-lit mesh, rebuilt when the count
 * changes, which is at most ten times a visit; the count is one label. So the pad is paint,
 * not the kit's beacon: it does not light up under the rover, the card does the talking. Like
 * the exit signs of the landing pad the slab is solid from the ground up, so there is nothing
 * under it for a rover to wedge in, and it is too tall to be hopped onto.
 */
import * as THREE from 'three';
import { PALETTE, zoneById } from '../../../config';
import { formatResult } from '../../../core/activities';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable } from '../../../types';
import { Sculpt, asProp, painted, type PropSet } from '../../props';
import { Mold, hdrGain } from '../../scatter/shared';
import { makeLabel, type Label } from '../../text';
import { BUGS, FIXED, WILD } from './bugs';
import type { BoardSpot } from './plan';

/** The slab: width, depth, its top, and the top of the feet it stands on. */
const SLAB = { width: 3.6, depth: 0.3, top: 2.9, feet: 0.45 } as const;
/** The lamps: five to a row, their size and their pitch. */
const LAMP = { size: 0.44, pitch: 0.62, rows: [1.74, 1.12] } as const;
const ID = 'bughunt-board';
/** Seconds the lamps blink for when the board is asked for a lead. */
const BLINK = 0.7;
/** The pad in front of it: radius of its plate, and how near the rover has to be for the card. */
const PAD = { radius: 1.6, reach: 2.8 } as const;

/** What the board needs to know of the hunt. */
export interface BoardSource {
  readonly total: number;
  readonly count: number;
  caught(id: string): boolean;
  /** The lines on the bugs still at large, in the board's order. */
  leads(): string[];
  /** The hunt as the records list it: for its medal marks. */
  readonly def: ActivityDef;
  /** The self-lit material of the hunt. */
  readonly light: THREE.Material;
}

export interface BugBoard {
  /** The hunt changed: show it as it stands now. */
  refresh(): void;
  update(dt: number): void;
  dispose(): void;
}

export function makeBugBoard(ctx: GameContext, props: PropSet, hunt: BoardSource, spot: BoardSpot): BugBoard {
  const park = zoneById('playground');
  const still = ctx.reducedMotion;
  const { width: W, depth: D, top: TOP, feet: FEET } = SLAB;
  const face = -(D / 2 + 0.012);
  /** The board faces its pad: so far in front of it, along its own -Z. */
  const out = Math.hypot(spot.pad.x - spot.x, spot.pad.z - spot.z);

  const s = new Sculpt();
  for (const side of [-1, 1]) s.box(0.55, FEET, 0.95, PALETTE.trim, { p: [side * 1.25, FEET / 2, 0] });
  s.box(W, TOP - FEET, D, PALETTE.hull, { p: [0, (TOP + FEET) / 2, 0] });
  s.box(W + 0.14, 0.12, D + 0.14, PALETTE.trim, { p: [0, TOP + 0.06, 0] });
  // The face: a dark panel the lamps sit on, the band the count is written on, a line of the hunt's red between them.
  s.box(W - 0.3, 1.42, 0.05, PALETTE.trim, { p: [0, 1.43, face] });
  s.box(W - 0.3, 0.05, 0.06, WILD, { p: [0, 2.19, face] });
  s.box(W - 0.3, 0.46, 0.05, PALETTE.trim, { p: [0, 2.5, face] });
  s.box(W - 0.3, 1.9, 0.05, PALETTE.hullShade, { p: [0, 1.65, -face] });
  const body = s.build();

  const group = new THREE.Group();
  group.name = 'bug-board';
  group.add(painted(body));
  const lamps = new THREE.Mesh(new THREE.BufferGeometry(), hunt.light);
  lamps.name = 'bug-board-lamps';
  group.add(lamps);
  // One box, from the ground to the cap: no gap to drive into.
  asProp(group, 'bug-board', [{ shape: 'box', half: [W / 2 + 0.07, (TOP + 0.12) / 2, D / 2 + 0.1], at: [0, (TOP + 0.12) / 2, 0] }], { owned: [body] });
  props.place(group, { x: spot.x, z: spot.z, heading: spot.heading }, { breakable: false });

  let label: Label | null = null;
  /** The lamps as they stand: bug by bug, red or teal; and the bar, which only the full board lights. */
  const light = (): void => {
    const l = new Mold();
    const done = hunt.count >= hunt.total;
    BUGS.forEach((bug, i) => {
      const filed = hunt.caught(bug.id);
      // Front is -Z, so the reader's left is +X: the list runs left to right, top row first.
      const x = (2 - (i % 5)) * LAMP.pitch;
      const y = LAMP.rows[Math.floor(i / 5) % LAMP.rows.length];
      l.box(LAMP.size, LAMP.size, 0.05, filed ? FIXED : WILD, { p: [x, y, face - 0.04] }, filed ? hdrGain(FIXED, 1.5) : 0.42);
    });
    l.box(W - 0.2, 0.07, 0.07, done ? PALETTE.accent3 : PALETTE.trimLight, { p: [0, TOP + 0.16, 0] }, done ? hdrGain(PALETTE.accent3, 1.8) : 1);
    // The pad: a dark plate flat on the ground and a ring of the hunt's teal round it.
    l.cyl(PAD.radius, PAD.radius, 0.05, 20, PALETTE.trim, { p: [0, 0.025, -out] });
    l.add(new THREE.TorusGeometry(PAD.radius - 0.12, 0.05, 4, 28), FIXED, { p: [0, 0.07, -out], r: [Math.PI / 2, 0, 0] }, hdrGain(FIXED, done ? 1.7 : 1.4));
    lamps.geometry.dispose();
    lamps.geometry = l.build();
  };
  const write = (): void => {
    if (label) {
      label.object.removeFromParent();
      label.dispose();
    }
    const done = hunt.count >= hunt.total;
    label = makeLabel(done ? `ALL CLEAR  ${hunt.count} / ${hunt.total}` : `BUGS FILED  ${hunt.count} / ${hunt.total}`, {
      height: 0.3,
      weight: 700,
      letterSpacing: 0.08,
      color: done ? PALETTE.accent3 : PALETTE.uiInk,
    });
    label.object.position.set(0, 2.5, face - 0.03);
    label.object.scale.setScalar(Math.min(1, (W - 0.7) / label.width));
    group.add(label.object);
  };

  const medals = hunt.def.medals;
  const card: CardData = { kicker: `${park.name} · Bug hunt`, title: '', accent: FIXED };
  const fill = (): void => {
    const done = hunt.count >= hunt.total;
    const leads = hunt.leads();
    card.title = done ? 'All clear' : hunt.count === 0 ? 'Bugs on the loose' : `${hunt.count} of ${hunt.total} bugs filed`;
    card.body = done
      ? 'Every bug on the Moon is filed and fixed. The build is green, the board is lit, and nobody is to touch anything until Monday.'
      : `${hunt.total} bugs got loose from somebody's build and are hiding round the outpost. Drive into one, or stop beside it and use it, to file it. Still at large: ${leads.join(' ')}`;
    card.facts = [{ label: 'Filed', value: `${hunt.count} of ${hunt.total}` }];
    if (medals) card.facts.push({ label: 'Gold · Silver · Bronze', value: `${medals[0]} · ${medals[1]} · ${formatResult(hunt.def, medals[2])}` });
    card.tags = BUGS.filter((bug) => hunt.caught(bug.id)).map((bug) => bug.title);
  };

  /** Which lead the interact key gives next. */
  let turn = 0;
  let blink = 0;
  fill();
  const item: Interactable = {
    id: ID,
    position: new THREE.Vector3(spot.pad.x, ctx.terrain.heightAt(spot.pad.x, spot.pad.z), spot.pad.z),
    radius: PAD.reach,
    prompt: 'Ask for a lead',
    card,
    onActivate: () => {
      const leads = hunt.leads();
      const audio = ctx.audio as AudioSystem | undefined;
      audio?.play('ping');
      blink = BLINK;
      ctx.events.emit('ui:notice', {
        text: leads.length > 0 ? `Lead ${(turn % leads.length) + 1} of ${leads.length}: ${leads[turn % leads.length]}` : `All ${hunt.total} bugs are filed. Nothing left to hunt.`,
      });
      turn++;
    },
  };
  ctx.interactions.add(item);

  light();
  write();

  return {
    refresh() {
      light();
      write();
      fill();
      // The card on screen is the old one: show it again, as it reads now.
      if (ctx.interactions.focused === item) ctx.events.emit('interact:focus', { item });
    },
    update(dt) {
      if (blink <= 0) return;
      blink = Math.max(0, blink - dt);
      // With reduced motion the lamps simply stay lit.
      lamps.visible = still || blink === 0 || Math.floor(blink * 9) % 2 === 0;
    },
    dispose() {
      ctx.interactions.remove(ID);
      if (label) {
        label.object.removeFromParent();
        label.dispose();
        label = null;
      }
      // The slab's geometry goes with the prop set; the lamps' is the board's own.
      lamps.geometry.dispose();
    },
  };
}

/**
 * Solid objects beside the chapter boards. A pack supplies the shapes, the card each
 * illustrates (zero is the introduction) and surveyed offsets from its landing pad.
 * Both the text and the page destination belong to the chapter. An inspection uses the
 * same interaction, announcement and audio paths as the other pads.
 *
 * One PropSet owns the art, the fixed shapes and the prompts. With two objects the pads
 * share one row and the art is baked together after the individual shapes are placed.
 * All measurements and allocations here are made once, when the site is built.
 */
import * as THREE from 'three';
import type { GameContext, InspectSound, Interactable, System, WorldId } from '../../types';
import { KIT_COLORS, Sculpt, StaticBatch, asProp, createPropSet, lit, painted, type ColliderSpec } from '../props';
import type { CardBoards } from './boards';
import type { Port } from './port';

/** A site which builds the port and its chapter in the same installation step. */
export interface ChapterSite extends System {
  port: Port;
  boards: CardBoards;
}

interface Landing {
  world: WorldId;
  pad: { x: number; z: number };
  blocked(x: number, z: number, radius: number): string | null;
}

interface Exhibit {
  sound: InspectSound;
  card: number;
  east: number;
  south: number;
  /** Front is local -Z. */
  heading: number;
  make(body: Sculpt, lights: Sculpt): ColliderSpec[];
}

const PAD_RADIUS = 1.5;
const REACH = 3.6;

export function makeExhibit(ctx: GameContext, port: Landing, boards: CardBoards, pieces: readonly Exhibit[], light?: string) {
  const { world } = port;
  const props = createPropSet(ctx, `${world}:exhibit`);
  const batch = pieces.length > 1 ? new StaticBatch(props.group, `${world}:objects`) : null;
  const color = boards.cards[0]?.accent ?? KIT_COLORS.teal;
  const items: Interactable[] = [];
  const debug = {
    focused: null as InspectSound | null,
    inspected: 0,
    spots: [] as { sound: InspectSound; x: number; z: number; heading: number; inspected: number }[],
  };

  for (const piece of pieces) {
    const { sound, heading } = piece;
    const x = port.pad.x + piece.east;
    const z = port.pad.z + piece.south;
    const card = boards.cards[piece.card];
    const ground = port.blocked(x, z, PAD_RADIUS * 1.06);
    // Include the width of the title, the full pad rims and the focus release margin.
    const nearBoard = boards.spots.some((b, i) => Math.hypot(x - b.x, z - b.z) < (i ? 6.2 : 7.1) || Math.hypot(x - b.pad.x, z - b.pad.z) < 6.5);
    const nearItem = debug.spots.some((s) => Math.hypot(x - s.x, z - s.z) < 8);
    if (!card || ground || nearBoard || nearItem) {
      console.warn(`[zemanister] ${world} cannot stand ${sound}: ${ground ?? (!card ? 'missing card' : 'too close to another stand')}`);
      continue;
    }

    const body = new Sculpt();
    const lights = new Sculpt();
    const shapes = piece.make(body, lights);
    const solid = body.build();
    const glow = lights.build();
    const object = new THREE.Group();
    object.name = sound;
    object.add(painted(solid), lit(glow, light ?? color));
    props.place(asProp(object, sound, shapes, { owned: [solid, glow] }), { x, z, heading, y: 0.018 }, { breakable: false });
    batch?.bake(object);

    const spot = { sound, x, z, heading, inspected: 0 };
    debug.spots.push(spot);
    items.push({
      id: `${world}:exhibit:${sound}`,
      position: new THREE.Vector3(x, ctx.terrain.heightAt(x, z), z),
      radius: REACH,
      prompt: 'Inspect',
      card: { kicker: card.kicker, title: card.title, body: card.body, accent: color },
      inspectSound: sound,
      secondary: sound === 'camera'
        ? { label: 'Photo missions', activate: () => ctx.events.emit('ui:tool', { id: 'album', detail: sound }) }
        : sound === 'guitar' || sound === 'turntable'
          ? { label: sound === 'guitar' ? 'Play guitar' : 'Scratch vinyl', activate: () => ctx.events.emit('ui:tool', { id: 'music', detail: sound }) }
          : undefined,
      onFocus() { debug.focused = sound; },
      onBlur() { debug.focused = null; },
      onActivate() {
        spot.inspected++;
        debug.inspected++;
        ctx.events.emit('ui:chapter', { world });
      },
    });
  }
  batch?.build();
  const pad = { radius: PAD_RADIUS, color, focusGlow: 0.32 };
  if (items.length === 1) props.beacon(items[0], { ...pad, marker: false });
  else if (items.length) props.beacons(items, pad);

  return {
    debug,
    update: props.update,
    dispose() {
      batch?.dispose();
      props.dispose();
    },
  } satisfies System & { debug: typeof debug };
}

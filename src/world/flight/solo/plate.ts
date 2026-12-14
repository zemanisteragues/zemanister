/**
 * The launch plate: where the rover's own flight begins. A dark round plate with a painted
 * ring, flush with the lane SPACE.plate.z metres south of the pad of the world the rover is on,
 * and a column of light over it while it can be used. Driven onto, it offers "Fly the rover".
 *
 * WHY. The rover flies itself from one place and by one gesture, as a ship is boarded at one
 * place: never from a held key while driving. The plate is that place, the same on every world
 * and from the first minute (it does not wait for the lander: the rover may fly itself before
 * a ship exists).
 *
 * ONE PLATE, moved. It hangs in the scene itself, like the ships, and lies on the pad of
 * `ctx.worlds.current`; it is drawn while that world is the one on show, and goes down with a
 * world that a ship's climb sinks (it adds SUNK to where it lies). It has no collider: the
 * rover parks on it.
 *
 * WHAT IT COSTS. Two meshes of its own: the casing with its ring, one vertex-coloured mesh in
 * the kit's paint (no caster), and the column, additive. One draw call dark, two lit. Both are
 * small enough for the far-cull to leave out by distance (the column's sphere is 3.8 m, under
 * the 4.5 m that is never hidden), and both are frustum-culled: from the Moon's busiest view,
 * which looks away from the pad, it costs nothing. The paint and the hologram are programs the
 * kit already draws with; they are compiled here all the same, before the plate first shows.
 *
 * RULES. No word here is about the owner, and none says the plate waits for anything. Nothing
 * is allocated per frame. Built inside the flight's install, before the rover exists: nothing
 * here reads `ctx.rover`. `dispose` takes all of it back.
 *
 * DEBUG: `window.__zemanister.systems.flight.debug.solo.plate`: `x`, `z` (where it lies),
 * `shown`, `lit` (it can be used now: the column is up and the prompt is offered).
 */
import * as THREE from 'three';
import { NO_GROUND, PALETTE, ROCKET, WORLDS, zoneById } from '../../../config';
import { SPACE, SUNK } from '../../../contract/space';
import { compileAsDrawn } from '../../../render/prewarm';
import type { CardData, GameContext, Interactable, WorldId } from '../../../types';
import { holo } from '../../materials';
import { KIT_COLORS as C, Sculpt, paintMaterial } from '../../props';

export const PLATE_ID = 'flight:plate';
const PROMPT = 'Fly the rover';
const KICKER = 'Launch plate';
const BODY = 'The rover can fly itself to any other world from here. Pick one, then hold Rise to lift off; thrust takes it across, and Sink brings it down.';

/** The picture, metres: the rim's width, the painted ring inside it, the column's height and how strongly it shows (its pulse on top). */
const LOOK = { rim: 0.24, lift: 0.05, column: 7, glow: 0.13, pulse: 0.05, rate: 2.2 } as const;
const TAU = Math.PI * 2;

export interface Plate {
  /** Once a frame: lie where the rover's world has its pad, show with that world, and be lit and offered while `usable`. */
  update(usable: boolean, elapsed: number): void;
  readonly debug: { readonly x: number; readonly z: number; readonly shown: boolean; readonly lit: boolean };
  dispose(): void;
}

/** `use`: the prompt was taken. */
export function makePlate(ctx: GameContext, use: () => void): Plate {
  const R = SPACE.plate.radius;
  const detail = ctx.quality.settings.detail;
  const sides = detail >= 0.9 ? 32 : detail >= 0.6 ? 24 : 16;
  const ink = PALETTE.accent2;

  // The casing, with its ring painted on: a dark plate, so the ring reads against sunlit ground.
  const casing = new Sculpt();
  casing.sector(0, R - LOOK.rim, 0, TAU, C.floor, 0.018);
  casing.sector(R - LOOK.rim, R, 0, TAU, C.trim, LOOK.lift);
  casing.cyl(R, R + 0.06, LOOK.lift, sides, C.trim, { p: [0, LOOK.lift / 2, 0] }, true);
  casing.sector(R - 0.19, R - 0.07, 0, TAU, ink, LOOK.lift + 0.006);
  casing.sector(0.52, 0.6, 0, TAU, ink, 0.024);
  for (let i = 0; i < 4; i++) {
    // Arrowheads pointing away from the middle: "up and out", where a beacon pad's point in.
    const a = Math.PI / 4 + (i * TAU) / 4;
    casing.tri(
      [Math.sin(a) * 1.14, 0.024, Math.cos(a) * 1.14],
      [Math.sin(a + 0.2) * 0.78, 0.024, Math.cos(a + 0.2) * 0.78],
      [Math.sin(a - 0.2) * 0.78, 0.024, Math.cos(a - 0.2) * 0.78],
      ink,
    );
  }
  const casingGeometry = casing.build();
  const plate = new THREE.Mesh(casingGeometry, paintMaterial());
  plate.castShadow = false;
  plate.receiveShadow = true;

  // The column of light: bright at the plate, gone at its top.
  const beam = new Sculpt();
  beam.cyl(R - 0.13, R - 0.13, LOOK.column, sides, '#ffffff', { p: [0, LOOK.lift + LOOK.column / 2, 0] }, true);
  beam.fade((_x, y) => (1 - (y - LOOK.lift) / LOOK.column) ** 2);
  const columnGeometry = beam.build();
  const columnMaterial = holo(ink, LOOK.glow).clone();
  columnMaterial.vertexColors = true;
  const column = new THREE.Mesh(columnGeometry, columnMaterial);
  column.visible = false;

  const group = new THREE.Group();
  group.name = 'launch-plate';
  group.add(plate, column);
  group.visible = false;
  ctx.scene.add(group);
  void compileAsDrawn(ctx, group);

  const still = ctx.reducedMotion;
  /** The world whose pad it lies by, and where that is (before SUNK). */
  let at: WorldId | null = null;
  let x = 0;
  let y = 0;
  let z = 0;
  let lit = false;

  const cards: Partial<Record<WorldId, CardData>> = {};
  const cardFor = (world: WorldId): CardData => {
    const def = WORLDS[world];
    return (cards[world] ??= { kicker: KICKER, title: PROMPT, body: BODY, facts: [{ label: 'From', value: `${zoneById(def.port).name}, ${def.name}` }], accent: ink });
  };
  const item: Interactable = { id: PLATE_ID, position: new THREE.Vector3(), radius: R, prompt: PROMPT, onActivate: use };

  const lay = (world: WorldId): void => {
    at = world;
    const pad = ROCKET.pads[world];
    x = pad.x;
    z = pad.z + SPACE.plate.z;
    // A port's lane is level on its disc; where the ground says otherwise the plate lies on it.
    const ground = ctx.terrain.has(world) ? ctx.terrain.heightAt(x, z) : 0;
    y = ground > NO_GROUND + 1 ? ground : 0;
    item.position.set(x, y, z);
    item.card = cardFor(world);
  };

  return {
    update(usable, elapsed) {
      const world = ctx.worlds.current.id;
      if (world !== at) lay(world);
      const shown = ctx.worlds.shown === world;
      if (group.visible !== shown) group.visible = shown;
      if (shown) group.position.set(x + SUNK[0], y + SUNK[1], z + SUNK[2]);
      const on = usable && shown;
      if (on !== lit) {
        lit = on;
        column.visible = on;
        if (on) ctx.interactions.add(item);
        else ctx.interactions.remove(PLATE_ID);
      }
      if (lit && !still) columnMaterial.opacity = LOOK.glow + LOOK.pulse * Math.sin(elapsed * LOOK.rate);
    },
    debug: {
      get x() {
        return x;
      },
      get z() {
        return z;
      },
      get shown() {
        return group.visible;
      },
      get lit() {
        return lit;
      },
    },
    dispose() {
      ctx.interactions.remove(PLATE_ID);
      group.removeFromParent();
      casingGeometry.dispose();
      columnGeometry.dispose();
      columnMaterial.dispose();
    },
  };
}

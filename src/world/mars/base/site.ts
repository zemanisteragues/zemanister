/**
 * What every part of the camp is sculpted into: the merged geometry under construction, the
 * lettering, the static colliders, and the list of things that will break.
 *
 * The parts (camp.ts, furniture.ts, wayfinding.ts) only describe shapes; base.ts turns the
 * site into a handful of meshes once everything is in, and only then can the street furniture
 * be registered as breakable, because it is cut out of those meshes (`carveBreakable`).
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import type { CarveDef } from '../../breakage';
import type { GameContext } from '../../../types';
import { blockedBy, KIT } from './layout';
import { LabelBatch, TextAtlas } from './signage';
import { Sculpt, type V3 } from './sculpt';

/** A breakable item sculpted into the merged meshes; the meshes are filled in when they exist. */
export type Carve = Omit<CarveDef, 'meshes'>;

export interface Site {
  readonly ctx: GameContext;
  readonly detail: number;
  /** Medium quality and up, and high quality only: dressing thins out below them. */
  readonly rich: boolean;
  readonly full: boolean;
  /** Lit and vertex-coloured; self-lit; flat ground paint; the greenhouse's panes. */
  readonly solid: Sculpt;
  readonly lamps: Sculpt;
  readonly paint: Sculpt;
  readonly glass: Sculpt;
  readonly atlas: TextAtlas;
  /** Unlit lettering on signs and hulls, and lit lettering painted on the ground. */
  readonly signs: LabelBatch;
  readonly words: LabelBatch;
  readonly colliders: RAPIER.Collider[];
  readonly carves: Carve[];
  /** Immovable box, optionally turned about Y. */
  box(centre: V3, half: V3, heading?: number): RAPIER.Collider;
  /** Immovable upright cylinder. */
  drum(centre: V3, halfHeight: number, radius: number): RAPIER.Collider;
  /** Immovable convex hull of scene-space points; null if they do not span a volume. */
  hull(points: readonly V3[]): RAPIER.Collider | null;
  /** Sculpt something standing at (x, z) turned to `heading`: solid, lamps and glass share the transform. */
  stand(x: number, z: number, heading: number, build: () => void): void;
  /** Queue an item to become breakable once the merged meshes exist. */
  carve(def: Carve): void;
  /** Note where something solid stands (a disc of `radius`), for the layout check. */
  claim(name: string, x: number, z: number, radius: number): void;
  /** What the layout check found: solid things standing on ground that must stay clear. */
  readonly trespass: string[];
  /** Sculpt something that is under cover (inside the greenhouse): no dust settles on it. */
  indoors(build: () => void): void;
  /** Settle dust on everything solid sculpted so far. */
  settle(): void;
}

export function createSite(ctx: GameContext): Site {
  const detail = ctx.quality.settings.detail;
  const R = ctx.rapier;
  const solid = new Sculpt();
  const lamps = new Sculpt();
  const glass = new Sculpt();
  const colliders: RAPIER.Collider[] = [];
  const carves: Carve[] = [];
  const trespass: string[] = [];
  /** Vertex ranges of the solid sculpt that stay clean, in the order they were sculpted. */
  const sealed: [number, number][] = [];

  const site: Site = {
    ctx,
    detail,
    rich: detail >= 0.6,
    full: detail >= 0.9,
    solid,
    lamps,
    paint: new Sculpt(),
    glass,
    atlas: new TextAtlas(),
    signs: new LabelBatch(),
    words: new LabelBatch(),
    colliders,
    carves,
    trespass,
    box(centre, half, heading = 0) {
      const collider = ctx.physics.addStaticBox({ x: centre[0], y: centre[1], z: centre[2] }, { x: half[0], y: half[1], z: half[2] }, heading);
      colliders.push(collider);
      return collider;
    },
    drum(centre, halfHeight, radius) {
      const collider = ctx.physics.addStatic(R.ColliderDesc.cylinder(halfHeight, radius), { position: { x: centre[0], y: centre[1], z: centre[2] }, friction: 0.8 });
      colliders.push(collider);
      return collider;
    },
    hull(points) {
      const flat = new Float32Array(points.length * 3);
      points.forEach((p, i) => flat.set(p, i * 3));
      const desc = R.ColliderDesc.convexHull(flat);
      if (!desc) return null;
      const collider = ctx.physics.addStatic(desc, { friction: 0.8 });
      colliders.push(collider);
      return collider;
    },
    stand(x, z, heading, build) {
      solid.pushAt(x, z, heading);
      lamps.pushAt(x, z, heading);
      glass.pushAt(x, z, heading);
      build();
      solid.pop();
      lamps.pop();
      glass.pop();
    },
    carve(def) {
      carves.push(def);
    },
    claim(name, x, z, radius) {
      const why = blockedBy(x, z, radius);
      if (why) trespass.push(`${name} at (${x.toFixed(1)}, ${z.toFixed(1)}) stands on the ${why}`);
    },
    indoors(build) {
      const from = solid.vertices;
      build();
      sealed.push([from, solid.vertices]);
    },
    settle() {
      // Thick near the ground, a film on anything that faces up, a trace everywhere else.
      solid.dust(
        KIT.dust,
        (_x, y, _z, ny) => {
          const low = 1 - Math.min(1, Math.max(0, y / 1.5));
          return 0.07 + 0.42 * low * low + 0.2 * Math.max(0, ny);
        },
        sealed,
      );
    },
  };
  return site;
}
